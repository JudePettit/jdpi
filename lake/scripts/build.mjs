// Builds the JDP-I entity layer ("data lake") behind the Master Index.
//   node lake/scripts/build.mjs [--retro ../hp-retrospective] [--allow-drop] [--only <adapter,…>]
//   --only adds the named adapters' mentions to the committed lake between full builds (below, at ONLY).
// 1. Collect mentions from every module (adapters.mjs).
// 2. Resolve each mention's key to a Wikidata ID.
// 3. Fetch facts from Wikidata, plus one level of related entities (party, ideology, country, conflicts),
//    so parties and philosophies get pages too.
// 4. Add a plain-text summary per entity (Wikipedia REST API, CC BY-SA; cached in summary-cache.json).
// 5. Write static shards to lake/data/:
//    e/<n>.json   entities by Wikidata number % 512    t/<n>.json   English Wikipedia title → QID
//    index.json   compact search index                 keys.json    module keys (e.g. congress:P000197) → QID
//    manifest.json counts, sources, build time
// Guard: the build stops when a module's adapter fails, or a module's mentions halve, or the entities fall by a tenth
// against the committed manifest; --allow-drop goes on anyway. The new lake/data is written beside the old one and
// swapped in at the end, so a build that fails part-way leaves the committed files whole.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADAPTERS, ADAPTER_MODULES, ADAPTER_TAG_GROUPS, mentionTags } from './adapters.mjs';
import { recordAliases, mulKept, dropsAlias, ALIAS_DROP, ALIAS_OVERRIDE } from './aliases.mjs';
import { positionTags, unfiledAlignments, referenceItems, POSITION_GROUP, PARLGOV_SOURCE } from './positions.mjs';
import { wikidataDate, datedFacts, bestClaim, centuryTag } from './dates.mjs';
import { wikidataPoint } from './coords.mjs';
import { shortCounts, recount } from './counts.mjs';
import { isDisambiguation, getBatched, entityLabel, nameOf, otherLabel, shownName, uniqueNames, titleAlias, summaryFor, restSummary, isQid, REDIRECT_BADGES, shortDesc } from './resolve.mjs';
import { CANON_BY_QID, CANON_LABELS } from './canon.mjs';
import { lostCounts, refuseIfLost } from '../../calendar/scripts/guard.mjs';
import { typeOf, TYPE_NAMES } from './types.mjs';
import { schoolSelfTags } from './thinkers.mjs';
import { applySourceLinks, readSourceLinks } from './source-links.mjs';
import { beliefTags, branchTags, spans, living, floruitClaim, FLORUIT_NOTE } from './beliefs.mjs';
import { indexNote } from './index-notes.mjs';
import { applySeeAlso, applyBroader } from './relations.mjs';
import { KEEP, KEEP_DEMONYM, trimAnswer, trimSummary, wbCache, kindOf, summaryKind, guardClaims, guardSummary } from './wbstore.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const jdpiDir = resolve(here, '../..');
const retroArg = process.argv.indexOf('--retro');
const retroDir = resolve(retroArg > 0 ? process.argv[retroArg + 1] : join(jdpiDir, '../hp-retrospective'));
const OUT = join(jdpiDir, 'lake/data');
// VM_UA: a run by hand names itself (a check run: "VM build check (https://jdpi.pages.dev)").
const UA = { 'User-Agent': process.env.VM_UA || 'JDP-I Master Index (https://jdpi.pages.dev)' };
const E_SHARDS = 512, T_SHARDS = 256;
// --only <adapter,…>: the named adapters' mentions added to the committed lake/data, so a module's new entities (a
// Bibliotheca book's cast) reach the Master Index before the monthly build, which makes the same records from scratch.
// Only their entities, and the related entities the lake lacks, are fetched, a request a second at most. An entity
// only these modules mention is made again, or goes with its last mention unless an entity with mentions relates to it;
// an entity other modules mention too keeps its record, with these modules' mentions, names and "Appears in" tags
// replaced; every other record, title and key stays as committed. Wikipedia summaries: --only fetches those of the
// entities it fetches whose titles the cache lacks (until November 2026 it fetched none, so 91 entities it brought in
// had no summary until the next full build); a record other modules mention too keeps its own. The modules a run
// speaks for are its adapters' own (ADAPTER_MODULES in adapters.mjs: --only kino is Kino's six submodules), and any
// module they report. A record made before `n` (counts.mjs) whose total exceeds its places is not recounted by a run
// that cannot tell whose the extra mentions are (counts.mjs canRecount): the run stops, naming them, unless --allow-drop
// (then they stay as committed).
const onlyAt = process.argv.indexOf('--only');
const ONLY = onlyAt > 0 ? new Set(String(process.argv[onlyAt + 1] || '').split(',').filter(Boolean)) : null;
if (ONLY) for (const n of ONLY) if (!ADAPTERS[n]) { console.error(`--only ${n}: adapters.mjs has no such adapter (${Object.keys(ADAPTERS).join(', ')})`); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ONLY ? Math.max(ms, 1000) : ms));
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export const normTitle = t => String(t).replace(/_/g, ' ').trim().replace(/^./, c => c.toUpperCase());
export function titleShard(t) { let h = 2166136261; for (const c of normTitle(t)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h % T_SHARDS; }
const entityShard = qid => +qid.slice(1) % E_SHARDS;

// A web failure is tried five times over about 15 seconds, as before. After that, when the server gave no answer or
// said it was down or busy (429, 5xx), and while the build's outage allowance lasts (ten minutes for the whole
// build), the same request is tried five more times over about five minutes: on 23 December 2026 Wikimedia answered
// 503 "No server is available" for some three minutes, which the short tries could not outlast, and an index build
// was lost with them. A request the server refuses (another 4xx) ends after the short tries, and once the allowance
// is spent every request does, so one page that fails for good cannot hold a build for long.
const SHORT_WAITS = [1500, 3000, 4500, 6000], LONG_WAITS = [20000, 40000, 60000, 80000, 80000];
let outageLeft = 10 * 60e3;
async function getJson(url, init = {}) {
  const waits = [...SHORT_WAITS, ...LONG_WAITS];
  let status = 0; // 0: no answer at all (a refused connection, a body cut off mid-read)
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { ...init, headers: { ...UA, ...(init.headers || {}) } });
      if (res.ok) return await res.json();
      if (res.status === 404) return null;
      status = res.status;
    } catch { status = 0; } // tried again like an HTTP error
    if (i >= waits.length) break; // the last try has failed
    if (i >= SHORT_WAITS.length) {
      if (!(status === 0 || status === 429 || status >= 500) || outageLeft < waits[i]) break;
      outageLeft -= waits[i];
    }
    await sleep(waits[i]);
  }
  throw new Error(`HTTP failure: ${url.slice(0, 120)}`);
}
const wbget = params => getJson('https://www.wikidata.org/w/api.php?' + new URLSearchParams({ action: 'wbgetentities', format: 'json', ...params }));
// The day cache of Wikidata's answers (wbstore.mjs): off unless VM_WB_CACHE names a folder, as on GitHub.
const wbcache = wbCache();
// Its count is the last line of every build that uses it (also of one that stops part-way).
if (wbcache) process.on('exit', () => console.log(wbcache.line()));

// ---- 1. Mentions. An adapter that throws (a module's file missing or re-shaped) would drop all of that module's
// mentions, thousands of them, and a module whose mentions halve against the committed manifest has lost its links.
// Either stops the build here, before an hour of Wikidata and Wikipedia requests. The Realtime Calendar's mentions
// (its last 180 days) pass into the Historical Calendar as they age, so the two calendars are counted together.
// Every module an adapter reports is listed (tests/master-index.test.mjs): the order of an entity's appearances on its
// Master Index page, so a country's profile pages (National Analysis, Volatility) follow its Retrospective entry.
const MODULE_ORDER = ['retrospective', 'pestle', 'volatility', 'historical-calendar', 'calendar', 'battlefield-history', 'war-focus', 'battlefield', 'monthly', 'kardashev', 'traders', 'learning', 'learning-politics', 'progress', 'neo-classic',
  'kino-political-events', 'kino-political-figures', 'kino-political-parties', 'kino-wars', 'kino-geopolitical-events', 'kino-great-thinkers', 'encyclopedia'];
// The new lake is written beside the old one and swapped in at the end (below). A build interrupted between the two
// renames leaves the old data as lake/data.old: it is put back first, so this build compares against it rather than
// against nothing. With no previous manifest at all (a first build), the guards have nothing to compare with, and only
// --allow-drop goes on.
const NEW = `${OUT}.new`, OLD = `${OUT}.old`;
if (!existsSync(OUT) && existsSync(OLD)) renameSync(OLD, OUT);
if (!existsSync(join(OUT, 'manifest.json'))) refuseIfLost(['the previous lake/data/manifest.json (nothing to compare this build with)']);
const prevManifest = existsSync(join(OUT, 'manifest.json')) ? JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8')) : {};
// The labels the last build gave (its index), which a name falls back to before it is ever shown as a bare QID
// (resolve.mjs nameOf; the sweep of 15 November 2026 found Donald Trump shown as "Q22686" where a label batch failed).
// (The index's second column is the shown name, which is what a related name shows as too.)
const committedLabel = new Map();
try { for (const r of JSON.parse(readFileSync(join(OUT, 'index.json'), 'utf8')).rows || []) if (r[1] && !isQid(r[1])) committedLabel.set(r[0], r[1]); } catch {}
// The names the last build's records kept, so a name Wikidata has since moved to its multilingual aliases stays
// (aliases.mjs mulKept: Latin script only, and only a name the record held).
const committedAliases = new Map();
try { const m = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8')); for (let i = 0; i < (m.shards?.entities || 0); i++) for (const [q, r] of Object.entries(JSON.parse(readFileSync(join(OUT, `e/${i}.json`), 'utf8')))) committedAliases.set(q, r.aliases || []); } catch {}
// ParlGov's left–right scores, one fixed snapshot of its release 2024 (positions.mjs; parlgov-2024.json), by Wikidata ID.
const PARLGOV = JSON.parse(readFileSync(join(here, 'parlgov-2024.json'), 'utf8'));
const parlgov = new Map(PARLGOV.rows.map(([id, q, , , v]) => [q, { v, id }]));
// The day this build read Wikidata, which a position's note gives (positions.mjs).
const READ_DAY = new Date().toISOString().slice(0, 10);
const mentions = [], failed = [];
for (const [name, adapter] of Object.entries(ADAPTERS)) {
  if (ONLY && !ONLY.has(name)) continue;
  try { const m = await adapter({ jdpiDir, retroDir }); mentions.push(...m); console.log(`${name}: ${m.length} mentions`); }
  catch (e) { failed.push(`the ${name} adapter (${e.message})`); console.warn(`${name}: skipped (${e.message})`); }
}
const moduleCounts = mentions.reduce((n, m) => { n[m.module] = (n[m.module] || 0) + 1; return n; }, {});
// --only: the modules this run speaks for (the named adapters' own, and any module they report), so a submodule an
// adapter has stopped reporting (a Kino category with no film left) loses its mentions rather than keeping them.
const MODS = ONLY ? new Set([...[...ONLY].flatMap(n => ADAPTER_MODULES[n] || [n]), ...Object.keys(moduleCounts)]) : null;
// --only: whether these modules give entities names of their own (a mention's `aliases`; only Bibliotheca does yet).
const NAMED = mentions.some(m => m.aliases?.length);
const calendarsTogether = ({ calendar = 0, 'historical-calendar': history = 0, ...rest }) => ({ ...rest, calendars: calendar + history });
// A module taken out of MODULE_ORDER is a decision, not a loss: only the ones still listed are compared.
const prevModules = Object.fromEntries(Object.entries(prevManifest.modules || {}).filter(([m]) => MODULE_ORDER.includes(m) && (!MODS || MODS.has(m))));
refuseIfLost([...failed, ...lostCounts(calendarsTogether(prevModules), calendarsTogether(moduleCounts))]);

// ---- 2. Resolve keys → QIDs
const titleToQid = new Map(), bioguideToQid = new Map();
const titles = [...new Set(mentions.filter(m => m.key.title).map(m => normTitle(m.key.title)))];
for (const batch of chunks(titles, 50)) {
  const r = await wbget({ sites: 'enwiki', titles: batch.join('|'), props: 'sitelinks', sitefilter: 'enwiki', redirects: 'yes' });
  for (const e of Object.values(r?.entities || {})) if (e.id && e.sitelinks?.enwiki) titleToQid.set(normTitle(e.sitelinks.enwiki.title), e.id);
  await sleep(150);
}
// Titles that redirect resolve to the target's sitelink; map any unresolved requested title by asking Wikipedia.
const unresolved = titles.filter(t => !titleToQid.has(t));
for (const batch of chunks(unresolved, 50)) {
  const r = await getJson('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', titles: batch.join('|'), redirects: '1', prop: 'pageprops', ppprop: 'wikibase_item' }));
  const back = new Map();
  for (const x of [...(r?.query?.normalized || []), ...(r?.query?.redirects || [])]) back.set(x.to, [...(back.get(x.from) || [x.from])]);
  for (const p of Object.values(r?.query?.pages || {})) {
    const q = p.pageprops?.wikibase_item;
    if (!q) continue;
    titleToQid.set(normTitle(p.title), q);
    for (const orig of back.get(p.title) || []) titleToQid.set(normTitle(orig), q);
  }
  await sleep(150);
}
const bioguides = [...new Set(mentions.filter(m => m.key.bioguide).map(m => m.key.bioguide))];
if (bioguides.length) {
  const q = `SELECT ?item ?id WHERE { VALUES ?id { ${bioguides.map(b => `"${b}"`).join(' ')} } ?item wdt:P1157 ?id. }`;
  const r = await getJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { headers: { Accept: 'application/sparql-results+json' } });
  for (const b of r?.results?.bindings || []) bioguideToQid.set(b.id.value, b.item.value.split('/').pop());
}
const qidOf = k => k.qid || (k.title && titleToQid.get(normTitle(k.title))) || (k.bioguide && bioguideToQid.get(k.bioguide)) || null;
const byQid = new Map(), keys = {};
let unmatched = 0;
for (const m of mentions) {
  const q = qidOf(m.key);
  if (!q) { unmatched++; continue; }
  if (m.entityKey) keys[m.entityKey] = q;
  (byQid.get(q) || byQid.set(q, []).get(q)).push(m);
}
console.log(`resolved ${byQid.size} entities; ${unmatched} mentions unmatched`);
// --only: the committed records, and the entities these modules mentioned before (they are made again, or go).
const committed = new Map(), before = new Set();
if (ONLY) {
  for (let i = 0; i < E_SHARDS; i++) for (const [q, r] of Object.entries(JSON.parse(readFileSync(join(OUT, `e/${i}.json`), 'utf8')))) committed.set(q, r);
  for (const r of committed.values()) if (r.mentions.some(m => MODS.has(m.m))) before.add(r.q);
}

// ---- 3. Facts from Wikidata
// P1317 floruit since 4 December 2026 (beliefs.mjs: only inside a known life), shown as "Active".
const PROPS = { P569: 'born', P570: 'died', P571: 'founded', P576: 'dissolved', P580: 'start', P582: 'end', P585: 'date', P1317: 'floruit' };
// P140 religion or worldview and P112 founded by since 4 December 2026 (stage IP-0 of VM-IDEOLOGY-PATTERNS-ASSESSMENT.md,
// lake/scripts/beliefs.mjs); a party's and a religion's years ride beside the value (DATED_REL).
const REL = { P27: 'Citizenship', P17: 'Country', P102: 'Party', P1142: 'Ideology', P135: 'Movement', P106: 'Occupation', P101: 'Field of work', P39: 'Positions held', P607: 'Conflicts', P710: 'Participants', P1001: 'Jurisdiction', P737: 'Influenced by', P463: 'Member of', P140: 'Religion or worldview', P112: 'Founded by' };
const DATED_REL = ['P102', 'P140'];
// Facets for the Explorer's tag filters: Wikidata relations shown as tags.
const TAG_FACETS = { P106: 'Occupation', P101: 'Field', P135: 'Movement', P1142: 'Ideology', P102: 'Party', P39: 'Position held', P607: 'Conflict', P463: 'Member of' };
const PAGE_RELATIONS = ['P102', 'P1142', 'P135', 'P17', 'P27', 'P607', 'P737']; // related entities that get their own pages
// The entity types (person, place, war…) from Wikidata's P31: lake/scripts/types.mjs.
// A date at its precision, the year first and signed: "-0356-07-20" is 20 July 356 BC (dates.mjs). Cut to ten
// characters, as it was until November 2026, a date BC lost its last digit ("-0356-07-2"), which the page read as 1929.
const time = c => wikidataDate(c)?.v ?? null;
// Wikidata statements not shown: each rests on no real source, as read on Wikidata on the day given (the canon review
// of 17 November 2026, fault 9). Nothing is added here without its reason and the day it was read; a statement that
// gains a real source on Wikidata is taken off the list. Not shown means neither a tag, nor a fact, nor a related entry.
const HIDDEN_STATEMENTS = [
  { q: 'Q461830', p: 'P1142', v: 'Q189280', what: 'John Mearsheimer, political ideology: democratic socialism', why: 'its one reference is "stated in: YouTube" with a video id', read: '2026-11-18' },
  { q: 'Q7747', p: 'P1142', v: 'Q472246', what: 'Vladimir Putin, political ideology: Machiavellianism', why: 'its references are Machiavelli’s The Prince, given as its "main regulatory text", and a page on a site of student essays', read: '2026-11-18' },
  { q: 'Q6527', p: 'P135', v: 'Q8361', what: 'Jean-Jacques Rousseau, movement: Baroque music', why: 'it has no reference', read: '2026-11-18' },
];
const hidden = new Set(HIDDEN_STATEMENTS.map(h => `${h.q} ${h.p} ${h.v}`));
const refIds = (e, p) => (e.claims?.[p] || []).filter(c => c.rank !== 'deprecated').map(c => c.mainsnak.datavalue?.value?.id).filter(v => v && !hidden.has(`${e.id} ${p} ${v}`));

// Every wbgetentities of IDs goes through getBatched (resolve.mjs): a batch Wikidata answers with an error (one ID it
// refuses fails all fifty) is split and asked again, so one bad ID no longer leaves fifty names unread.
// An answer's entities are trimmed as they arrive (wbstore.mjs trimEntity: `claims` cut to the properties of `keep`, each
// whole); with the day cache, the IDs it holds are taken from it and only the rest asked for, in the same batches.
// Each ID is asked once: under --only the committed records' keys (`before`) are the module's own keys again, and until
// 24 December 2026 every entity was asked for twice, in two batches (Wikidata's answer is the same; the first place kept).
// A trimmed entity's claims carry a guard (wbstore.mjs guardClaims): a read of a property the trim dropped is recorded
// in lostReads, and the build stops before it writes anything (stopOnLostReads, before each write below).
const lostReads = new Map();
const stopOnLostReads = () => {
  if (lostReads.size) throw new Error(`the trim (wbstore.mjs) dropped what this build read, so it would read as absent: ${[...lostReads].map(([p, at]) => `${p} (first read ${at})`).join('; ')}. Add it to KEEP (a summary field to SUMMARY_FIELDS), with where it is read; nothing was written.`);
};
const wbgetIds = async (ids, params, pause, { word, keep = null }) => {
  const list = [...new Set(ids)];
  // keepBatch (the day cache): each answered batch kept as it arrives, so a build the network stops keeps what came.
  const ask = (need, keepBatch) => getBatched(need, async batch => {
    const r = await wbget({ ids: batch.join('|'), ...params }), a = keep ? trimAnswer(r, keep) : r;
    if (keepBatch && a?.entities && !a.error) keepBatch(a.entities);
    await sleep(pause);
    return a;
  });
  const got = await (wbcache ? wbcache.ids(kindOf(word, params, keep), list, ask) : ask(list));
  if (keep) for (const e of Object.values(got)) guardClaims(e, keep, lostReads);
  return got;
};
// Every property the build reads from a full entity is one the trim keeps (tests/lake-wbstore.test.mjs holds the
// helper modules to KEEP the same way): a property added here and not to KEEP would read as absent on every entity.
{ const lost = [...new Set([...Object.keys(PROPS), ...Object.keys(REL), ...Object.keys(TAG_FACETS), ...PAGE_RELATIONS, ...DATED_REL, 'P18', 'P625', 'P31', 'P36', 'P1387', 'P279', 'P361'])].filter(p => !KEEP.includes(p));
  if (lost.length) throw new Error(`wbstore.mjs KEEP lacks ${lost.join(', ')}, which build.mjs reads`); }
const raw = new Map(), disambiguation = new Set();
// Labels in English and the multilingual "mul" (an item Wikidata labels once for every language), for entityLabel.
const ENTITY_PARAMS = { props: 'labels|descriptions|aliases|claims|sitelinks', languages: 'en|mul', sitefilter: 'enwiki' };
const ENTITY_KIND = kindOf('entity', ENTITY_PARAMS, KEEP), fetchedDay = new WeakMap();
// The day an entity's answer was read: the day of this build, or with the day cache the day the answer was fetched.
const readDay = e => fetchedDay.get(e) || READ_DAY;
// A Wikimedia disambiguation page is no entity (resolve.mjs isDisambiguation): a related item that is one gets no
// page (its name stays text where it is named), and a module key that resolves to one is left out below.
async function fetchEntities(ids) {
  const got = await wbgetIds(ids.filter(q => !raw.has(q)), ENTITY_PARAMS, 200, { word: 'entity', keep: KEEP });
  // With the day cache, the day each answer was fetched, which a political position's note gives as the day read.
  if (wbcache) for (const [q, e] of Object.entries(got)) { const t = wbcache.fetchedAt(ENTITY_KIND, q); if (t) fetchedDay.set(e, new Date(t).toISOString().slice(0, 10)); }
  for (const [q, e] of Object.entries(got)) { if (e.missing) continue; if (isDisambiguation(e)) { disambiguation.add(q); continue; } raw.set(q, e); }
}
await fetchEntities([...byQid.keys(), ...before]);
// The module keys that resolve to a disambiguation page ("David Einhorn", the Retrospective's "Juan Bosch" until it
// linked the politician's article): left out, with a warning naming the module and key, so the module can link the
// right article; until then the entity has no entry rather than one about a list of namesakes.
for (const q of [...byQid.keys()].filter(x => disambiguation.has(x))) {
  for (const m of byQid.get(q)) console.warn(`${m.module} ${JSON.stringify(m.key)} → ${q} is a Wikimedia disambiguation page; left out`);
  unmatched += byQid.get(q).length;
  byQid.delete(q);
  for (const [k, v] of Object.entries(keys)) if (v === q) delete keys[k];
}
// One level of related entities with their own pages (parties, ideologies, countries, conflicts, influences).
const related = new Set();
for (const q of byQid.keys()) { const e = raw.get(q); if (e) for (const p of PAGE_RELATIONS) refIds(e, p).forEach(x => related.add(x)); }
await fetchEntities([...related].filter(q => !committed.has(q)));
for (const q of disambiguation) related.delete(q);
// Labels for everything referenced in facts (positions held etc.), so facts read as names.
const labelOnly = new Set();
for (const e of raw.values()) for (const p of Object.keys(REL)) refIds(e, p).forEach(x => { if (!raw.has(x)) labelOnly.add(x); });
// The entries a document of VM's canon list belongs to (canon.mjs belongsTo), named in its "Document of" relation.
for (const q of byQid.keys()) for (const x of CANON_BY_QID.get(q)?.belongsTo || []) if (!raw.has(x)) labelOnly.add(x);
// The projects and works a political alignment's reference names (positions.mjs referenceItems), so its note reads as names.
for (const e of raw.values()) for (const x of referenceItems(e)) if (!raw.has(x)) labelOnly.add(x);
const fetchedLabel = new Map();
for (const [q, e] of Object.entries(await wbgetIds([...labelOnly], { props: 'labels', languages: 'en|mul' }, 150, { word: 'labels' }))) { const l = e.labels?.en?.value || e.labels?.mul?.value; if (l) fetchedLabel.set(q, l); }
// An item with neither an English nor a multilingual label (the Retrospective's parties named by their QID): its label
// in another language (resolve.mjs otherLabel), asked for those few alone, so its name is never a bare QID.
const foreign = new Map();
const unnamed = [...[...raw].filter(([, e]) => !e.labels?.en && !e.labels?.mul).map(([q]) => q), ...[...labelOnly].filter(q => !fetchedLabel.has(q) && !committedLabel.has(q))];
for (const [q, e] of Object.entries(await wbgetIds(unnamed, { props: 'labels' }, 150, { word: 'labels-all' }))) { const l = otherLabel(e.labels); if (l) foreign.set(q, l); }
const labels = new Map([...raw].map(([q, e]) => [q, entityLabel(e, { title: e.sitelinks?.enwiki?.title, committed: committedLabel.get(q), other: foreign.get(q), q })]));
for (const q of labelOnly) { const n = nameOf(q, { fetched: fetchedLabel, committed: committedLabel }); labels.set(q, n !== q ? n : foreign.get(q) || q); }
// Names Wikidata gives today that are not what its statements meant, each with its reason and the day it was read. An
// item leaves the list once Wikidata names it rightly again.
const LABEL_OVERRIDES = [
  { q: 'Q1227195', label: 'political economist', why: 'its English label "political economist" was removed on 10 November 2026 and a multilingual label "Master’s Degree in Economics" added on 13 November, so seventeen economists, Adam Smith and Ricardo among them, read as holding a degree as their occupation (the item’s history)', read: '2026-11-18' },
  { q: 'Q3366745', label: 'Spanish Socialist Workers\' Party of the Community of Madrid', why: 'its English label is "Vox", another party, while its Spanish label (Partido Socialista Obrero Español de la Comunidad de Madrid), its alias PSM and its English description ("territorial organization of the PSOE in the Community of Madrid") say PSOE, so Pedro Sánchez was tagged "Member of:Vox"; the name is the one the last full build had (review D1)', read: '2026-11-21' },
  { q: 'Q296718', label: 'Lázaro Cárdenas', why: 'its English label is "Lázaro Cárdenas segundo", while its Spanish and multilingual labels and its English Wikipedia article are "Lázaro Cárdenas", the 51st President of Mexico (review D1)', read: '2026-11-21' },
  // Three English labels found vandalised by the second reader of the refresh mend of 3 December 2026; each name is the
  // one the last full build had.
  { q: 'Q47616', label: 'incandescent light bulb', why: 'its English label is "la bombilla", Spanish, while its English aliases, its English description and its English Wikipedia article ("Incandescent light bulb") are the light bulb\'s English name', read: '2026-12-03' },
  { q: 'Q18071930', label: 'Siege of Kobanî', why: 'its English label is "عين العرب", Arabic (the town\'s name), while its English description ("2014 battle in the Syrian Civil War") and its English Wikipedia article ("Siege of Kobanî") name the siege', read: '2026-12-03' },
  { q: 'Q15055256', label: 'Poujadisme', why: 'its English label is "oujadisme", its first letter cut off, while its French label is "poujadisme" and its English Wikipedia article "Poujadism"', read: '2026-12-03' },
  // Not vandalised but lagging: the name War Focus shows for the battle (battlefield/focus/scripts/names-kept.mjs NAMES),
  // so the Master Index and War Focus agree (the second readers of War Focus's build, 4 December 2026).
  { q: 'Q26257653', label: 'Rif Dimashq offensive (June–October 2016)', why: 'the Rif Dimashq offensive of 2016: its English label is still "Rif Dimashq offensive (June–July 2016)", while its English Wikipedia article, its enwiki sitelink, has moved to "Rif Dimashq offensive (June–October 2016)" and the article\'s infobox at revision 1370728571 gives "21 June – 30 October 2016"; War Focus shows the battle by the article\'s name and dates (names-kept.mjs NAMES, build.mjs DATE_FIXES), which the label\'s "June–July" contradicts', read: '2026-12-04' },
  // Read on 24 December 2026, when a builder's proof showed the "Barbary" of Gibbon renamed in two volumes: the name is
  // the one the item had until that day's edit, which the last build had too.
  { q: 'Q28227', label: 'Maghreb', why: 'its English label was changed from "Maghreb" to "Morocco", another entry (Q1028), on 24 December 2026 (revision 2586483985, which also set its French and Spanish labels to "le Maroc" and "morocco"), while its German and multilingual labels ("Maghreb"), its English aliases (The Maghreb, Barbary, Berbery), its English description ("part of North Africa") and its English Wikipedia article ("Maghreb") still name the region, so the "Barbary" of Gibbon would have read "Morocco"', read: '2026-12-24' },
  // Read on 25 December 2026, when Grant's Memoirs brought the general in (Bibliotheca, step 8).
  { q: 'Q6135209', label: 'James H. Ledlie', why: 'its English label is "James pp", while its English alias is "James Hewett Ledlie", its description ("Union United States Army general (1832–1882)") is his, and its English Wikipedia article is "James H. Ledlie"', read: '2026-12-25' },
  // Read on 2 January 2027, when MacNutt's Letters of Cortes brought the chronicler in (Bibliotheca, step 8).
  { q: 'Q315795', label: 'Bernal Díaz del Castillo', why: 'its English label is "Bernal Díaz del Brawl", while its English alias is "Bernal Diaz del Castillo", its description ("Spanish conquistador") is his, and its English Wikipedia article is "Bernal Díaz del Castillo"', read: '2027-01-02' },
];
// VM's canon list holds three more, each with its reason there (canon.mjs CANON_LABELS: Wikidata's English label is
// cut short or misspelt, or names another entry).
const LABEL_HOLD = new Map([...LABEL_OVERRIDES, ...CANON_LABELS].map(({ q, label }) => [q, label]));
// English descriptions Wikidata gives today that are about something else, each with the description shown instead (an
// empty one shows none), the wrong description as read (`wd`), its source, why, and the day it was read. War Focus holds
// the same (battlefield/focus/scripts/names-kept.mjs DESCRIPTIONS). The description is held only while Wikidata's is
// still `wd`; once Wikidata changes it, its own is shown and the build says the entry can go (descOf).
const DESC_OVERRIDES = [
  { q: 'Q4677308', desc: 'Major air battle during the Vietnam War', wd: 'Minor naval engagement during the French Revolutionary Wars', source: 'English Wikipedia, "Action of 23 August 1967", its short description (revision 1370426311 of 21 August 2026)', why: 'the action of 23 August 1967: its English description reads "Minor naval engagement during the French Revolutionary Wars" (so since 28 July 2021), while its English Wikipedia article is about an air battle over North Vietnam in 1967 (the second reader of the War Focus build of 3 December 2026)', read: '2026-12-03' },
];
const DESC_HOLD = new Map(DESC_OVERRIDES.map(d => [d.q, d])), descSaid = new Set();
const descOf = (q, wd) => {
  const h = DESC_HOLD.get(q);
  if (!h || h.wd === wd) return h ? h.desc : wd;
  if (!descSaid.has(q)) { descSaid.add(q); console.log(`DESC_OVERRIDES ${q}: Wikidata's English description is now "${wd}", so the entry can go`); }
  return wd;
};
for (const [q, label] of LABEL_HOLD) if (labels.has(q)) labels.set(q, label);
// English names Wikidata has moved to its multilingual aliases (`mul`): a name the last build's record held that Wikidata
// now gives only as a mul alias, in Latin script, is kept (aliases.mjs mulKept, the small points of 4 December 2026,
// C17). It replaced ALIAS_HOLD, which kept Carl Linnaeus's six names and "The Origin of Species" by hand from 26
// November 2026: they come by the rule now. No other mul alias is read (a new name is a new term to the tagger).
const mulNames = (q, e) => mulKept((e.aliases?.en || []).map(a => a.value), (e.aliases?.mul || []).map(a => a.value), committedAliases.get(q) || []).filter(a => !dropsAlias(q, a));
// English aliases Wikidata holds vandalised (aliases.mjs ALIAS_OVERRIDES, moved there on 5 December 2026 so the
// Bibliotheca cast keeps the same names): the record keeps the names given there instead of Wikidata's first six.
const aliasOverride = ALIAS_OVERRIDE;
// Nationality tags read better as demonyms ("American" rather than "United States of America").
const demonym = new Map();
const citizenships = [...new Set([...raw.values()].flatMap(e => refIds(e, 'P27')))];
// Each answer trimmed to its demonyms (wbstore.mjs KEEP_DEMONYM); a batch Wikidata answers with an error gives none, as
// before; with the day cache, only the citizenships it lacks are asked for.
const DEMONYM_PARAMS = { props: 'claims' };
const askDemonyms = async (list, keepBatch) => {
  const out = {};
  for (const batch of chunks(list, 50)) {
    const r = await wbget({ ids: batch.join('|'), ...DEMONYM_PARAMS });
    const got = trimAnswer(r, KEEP_DEMONYM)?.entities || {};
    keepBatch?.(got);
    Object.assign(out, got);
    await sleep(150);
  }
  return out;
};
for (const [q, e] of Object.entries(wbcache ? await wbcache.ids(kindOf('demonym', DEMONYM_PARAMS, KEEP_DEMONYM), citizenships, askDemonyms) : await askDemonyms(citizenships))) {
  guardClaims(e, KEEP_DEMONYM, lostReads);
  const d = (e.claims?.P1549 || []).map(c => c.mainsnak.datavalue?.value).find(v => v?.language === 'en');
  if (d) demonym.set(q, d.text.replace(/^./, c => c.toUpperCase()));
}
console.log(`fetched ${raw.size} entities (${related.size} related), ${labelOnly.size} labels, ${demonym.size} demonyms`);
// Wikidata batches that come back empty (an error object read as no entities, a title lookup that failed) leave
// fewer entities; a tenth fewer than the committed manifest is not a month's ordinary change.
if (!ONLY) refuseIfLost(lostCounts({ entities: prevManifest.entities || 0, 'entities with mentions': prevManifest.withMentions || 0 },
  { entities: raw.size, 'entities with mentions': byQid.size }, { keep: 0.9 }));

// ---- 4. Summaries (cache shared with the calendar's)
const cachePath = join(here, 'summary-cache.json');
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const calCache = join(jdpiDir, 'calendar/scripts/summary-cache.json');
if (existsSync(calCache)) for (const [k, v] of Object.entries(JSON.parse(readFileSync(calCache, 'utf8')))) if (!(normTitle(k) in cache)) cache[normTitle(k)] = v;
const shorten = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (t.length <= 600) return t; const c = t.slice(0, 600), e = c.lastIndexOf('. '); return e > 200 ? c.slice(0, e + 1) : c + '…'; };
// Every entity fetched whose title the cache lacks, in a full build and in --only alike (fix 6 of the sweep: --only
// fetched none, so the entities it brought in waited a month for theirs). A title whose sitelink Wikidata marks as a
// redirect is not asked for: its summary would be another article's (resolve.mjs summaryFor).
const needSummary = [...new Set([...raw.values()].filter(e => e.sitelinks?.enwiki?.title && !(e.sitelinks.enwiki.badges || []).some(b => REDIRECT_BADGES.has(b))).map(e => e.sitelinks.enwiki.title))].filter(t => !(normTitle(t) in cache));
const fetchedNow = new Set();
const SUMMARY_KIND = summaryKind();
let done = 0, unfetched = 0;
const queue = [...needSummary];
await Promise.all(Array.from({ length: ONLY ? 2 : 8 }, async () => {
  for (let t; (t = queue.shift());) {
    // A missing article (404, null) is cached as no summary; a request that failed is left out of the cache, so the
    // next build asks again rather than keeping '' for good. No redirect is followed to another article: an answer
    // whose title is not the one asked for (a redirect's target), or a disambiguation page, is cached as no summary
    // (resolve.mjs restSummary). Until November 2026 the request asked for ?redirect=true, and First Phase Offensive's
    // summary was the Korean War's.
    // With the day cache (wbstore.mjs), an answer it holds for the title (cut to what restSummary reads) is taken, and
    // no pause follows it; a failed request is not kept there either.
    const ask = () => getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, '_'))}`).catch(() => undefined);
    // A trimmed summary carries a guard (wbstore.mjs guardSummary): a read of a field the trim dropped stops the build.
    const { v: r, cached } = wbcache ? await wbcache.one(SUMMARY_KIND, t, () => ask().then(trimSummary)).then(x => ({ ...x, v: guardSummary(x.v, lostReads) })) : { v: await ask(), cached: false };
    if (r === undefined) unfetched++; else { cache[normTitle(t)] = shorten(restSummary(r, t)); fetchedNow.add(normTitle(t)); }
    if (++done % 500 === 0 && !ONLY) { console.log(`summaries ${done}/${needSummary.length}`); stopOnLostReads(); writeFileSync(cachePath, JSON.stringify(cache)); }
    if (ONLY && !cached) await sleep(500);
  }
}));
if (needSummary.length) console.log(`summaries: ${done} asked for, ${fetchedNow.size} answered`);
// A full build writes the cache it used (the calendar's entries in it); --only adds only what it fetched to the lake's
// own file, so a small run leaves the rest of the file as it was.
stopOnLostReads();
if (!ONLY) writeFileSync(cachePath, JSON.stringify(cache));
else if (fetchedNow.size) { const own = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {}; for (const t of fetchedNow) own[t] = cache[t]; writeFileSync(cachePath, JSON.stringify(own)); }
if (unfetched) console.warn(`${unfetched} of ${needSummary.length} summaries could not be fetched; the next build tries them again`);

// ---- 5. Entity records and shards
// The names "Appears in" shows; a Kino category's carries the suite's name, since "Wars" alone would be anyone's.
const MODULE_NAMES = { retrospective: 'Political Retrospective', pestle: 'National Analysis', volatility: 'Geopolitical Volatility', 'historical-calendar': 'Historical Calendar', calendar: 'Realtime Calendar', 'battlefield-history': 'Retrospective Battlefield', 'war-focus': 'War Focus', battlefield: 'Realtime Battlefield', monthly: 'Month by Month', kardashev: 'Kardashev Tracker', traders: 'Investor Impersonator', learning: 'Learning · Finance & Economics', 'learning-politics': 'Learning · Politics', progress: 'Invention Timeline', 'science-briefing': 'Scientific Briefing', 'osint-training': 'Intel Training', 'neo-classic': 'Bibliotheca',
  'kino-political-events': 'Kino · Political Events', 'kino-political-figures': 'Kino · Political Figures', 'kino-political-parties': 'Kino · Political Parties', 'kino-wars': 'Kino · Wars', 'kino-geopolitical-events': 'Kino · Geopolitical Events', 'kino-great-thinkers': 'Kino · Great Thinkers', encyclopedia: 'Master Index' };
// The type's name in the "Type:" tag: TYPE_NAMES in types.mjs, beside the rules, so a new type is never "Type:undefined".
// `notes` gathers the notes a module gives a tag (adapters.mjs mentionTags: Learning's positions, VM's own placement),
// which the record keeps as `tn` and the page shows beside the tag.
const offList = [];
function tagsFor(e, type, ms, notes = {}) {
  const READ_DAY = readDay(e); // the day this entity's answer was read (fetchedDay, above)
  const tags = new Set([`Type:${TYPE_NAMES[type]}`]);
  for (const q of refIds(e, 'P27')) tags.add(`Nationality:${demonym.get(q) || labels.get(q) || q}`);
  // A party membership's years, where Wikidata gives them, are the Party tag's note (beliefs.mjs spans).
  const partyYears = spans(e, 'P102');
  for (const [p, facet] of Object.entries(TAG_FACETS)) for (const q of refIds(e, p).slice(0, 15)) {
    const l = labels.get(q);
    if (!l || /^Q\d+$/.test(l)) continue;
    const t = `${facet}:${l.replace(/^./, c => c.toUpperCase())}`;
    tags.add(t);
    if (p === 'P102' && partyYears.has(q)) notes[t] = `Wikidata, member of political party (P102), ${partyYears.get(q)}`;
  }
  // Religion or worldview (never a living person's), Founded by, Influenced by, each with where it comes from, and an
  // idea's or a religion's Branch of: each entry of VM's canon list it reaches up P279 (and P361 from a religion of the
  // list), by Wikidata ID (beliefs.mjs; stage IP-0 of VM-IDEOLOGY-PATTERNS-ASSESSMENT.md, 4 December 2026).
  const entityOf = x => raw.get(x), labelOf = x => labels.get(x) || null;
  const mine = [...beliefTags(e, type, labelOf)];
  const canonItem = CANON_BY_QID.get(e.id);
  if (type === 'idea' || canonItem?.list === 'religions') mine.push(...branchTags(e.id, entityOf, labelOf, { isTarget: x => x !== e.id && CANON_BY_QID.has(x) && byQid.has(x), p361: canonItem?.list === 'religions' }));
  for (const [t, note] of mine) if (!tags.has(t)) { tags.add(t); notes[t] = note; }
  // The first of birth, date, start and inception that Wikidata gives, by its best statement; none from a date coarser
  // than a century (dates.mjs centuryTag: Moses's 2nd millennium BC is no "20th century BC"); else a floruit inside a
  // known life (beliefs.mjs floruitClaim: Vyasa's 15th century BC).
  const century = centuryTag([e.claims?.P569, e.claims?.P585, e.claims?.P580, e.claims?.P571].map(bestClaim).find(c => wikidataDate(c)));
  const fl = century ? null : centuryTag(floruitClaim(e));
  if (century) tags.add(century);
  else if (fl) { tags.add(fl); notes[fl] = FLORUIT_NOTE; }
  for (const m of ms) tags.add(`Appears in:${MODULE_NAMES[m.module] || m.module}`);
  // A Wikidata value a hand-made one repeats goes (mentionTags `drop`): a value is shown once.
  const drop = new Set();
  for (const t of mentionTags(ms, tags, notes, drop)) tags.add(t);
  for (const t of drop) tags.delete(t);
  // Political positions from Wikidata's political alignment (P1387), each with its word, years, reference and the day
  // read, beside VM's own placement, which stays and is marked as VM's (positions.mjs; F7, 4 December 2026).
  const vmTag = [...tags].find(t => t.startsWith(`${POSITION_GROUP}:`) && notes[t]);
  for (const [t, note] of positionTags(e, type, { labelOf, read: READ_DAY, vm: vmTag ? vmTag.slice(POSITION_GROUP.length + 1) : null, vmNote: vmTag ? notes[vmTag] : '', offList })) { tags.add(t); notes[t] = note; }
  return [...tags];
}
function record(q) {
  const e = raw.get(q), title = e.sitelinks?.enwiki?.title || null, READ_DAY = readDay(e);
  // Each date at its precision; `fp` keeps the precisions coarser than a year (a decade, a century) and `fc` the dates
  // the source marks circa, so the page shows "15th century" or "c. 1500", not a year Wikidata does not give (dates.mjs).
  // A floruit only inside a known life (beliefs.mjs floruitClaim).
  const fl = floruitClaim(e);
  const { facts, fp, fc, fcal = [], fd = {} } = datedFacts({ ...e.claims, P1317: fl ? [fl] : undefined }, PROPS);
  const rel = {}, alive = typeOf(e) === 'person' && living(e);
  for (const [p, name] of Object.entries(REL)) {
    // A living person's religion is not shown (beliefs.mjs, the assessment's rule 7).
    if (p === 'P140' && alive) continue;
    const ids = [...new Set(refIds(e, p))].slice(0, 12), years = DATED_REL.includes(p) ? spans(e, p) : new Map();
    if (ids.length) rel[name] = ids.map(x => { const n = nameOf(x, { fetched: labels, committed: committedLabel }); return years.has(x) ? [x, n, years.get(x)] : [x, n]; });
  }
  // A document of VM's canon list: the entries it belongs to (canon.mjs belongsTo, from VM-PRIMARY-SOURCES-SUGGESTIONS.md C12).
  const doc = CANON_BY_QID.get(q);
  if (doc?.belongsTo?.length) rel['Document of'] = doc.belongsTo.map(x => [x, nameOf(x, { fetched: labels, committed: committedLabel })]);
  const img = e.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
  // Its point, from the best P625 statement (coords.mjs): [lon, lat] as Wikidata gives it, with its precision in degrees
  // as `ptp`, so the Omni-Map can place it (PRP-SCHOLAR-USP-DESIGN.md 2.1 rule 5, stage S1; first written by the full
  // build of 18 November 2026). A record with no coordinates on the Earth has neither.
  const point = wikidataPoint(bestClaim(e.claims?.P625));
  const ms = (byQid.get(q) || []).sort((a, b) => MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module) || String(a.date || '').localeCompare(String(b.date || '')));
  // Keep each place once (some modules mention the same entity many times on one page). A book's mention keeps where in
  // the book the name occurs (`w`: [chapter number, its first tagged paragraph, times, chapter heading], adapters.mjs
  // bibliotheca), which the page lists under the book's line.
  const seen = new Set(), mentionsOut = [];
  for (const m of ms) { const k = m.module + m.url; if (seen.has(k)) continue; seen.add(k); mentionsOut.push({ m: m.module, u: m.url, c: m.context, d: m.date || null, ...(m.where?.length ? { w: m.where } : {}) }); if (mentionsOut.length >= 300) break; }
  // The places it appears in: what the page's header "Appears in Vitruvian Manager · N" counts, a book being one place
  // however often it names the entity (Jude, 15 November 2026, BI-19 and MI-10). The list holds them all up to 300;
  // `places` is kept only beyond that, where the list stops short.
  const places = new Set(ms.map(m => m.module + m.url)).size;
  // Wikidata's first six aliases, tidied (an item of VM's canon list: its reviewed names instead, canon.mjs), then the
  // names a module's own text uses (a mention's `aliases`: a book's
  // "Duke Valentino" for Cesare Borgia), so Bibliotheca's tagger finds the entity in the book (aliases.mjs). Only a
  // trailing comma or space, or the full stop after a regnal number ("Alexander VI."), goes: an abbreviation keeps its
  // stop, or William Withering's "With." would be "With", a term at every sentence that opens with the word in every
  // book the monthly refresh re-tags.
  // The label: English, else the multilingual label, the article's title, a module's own name for it, the last build's,
  // another language's; a bare QID only with none of them (resolve.mjs entityLabel; eight entries were "Q4887122" and
  // the like until November 2026). `name`, only where it differs, is what the page shows: a person's label without the
  // realm after a regnal number or a comma title ("Frederik X", label "Frederik X of Denmark", resolve.mjs shownName).
  // A held name (LABEL_OVERRIDES) is the entry's own label too, not only a related entry's.
  const label = LABEL_HOLD.get(q) || entityLabel(e, { title, names: ms.map(m => m.label), committed: committedLabel.get(q), other: foreign.get(q), q });
  // Short only where Wikipedia's title is the short name, or with no article (the second reader's F1; uniqueNames below
  // takes back one that another entry would show too); Wikipedia's title kept among a person's aliases (titleAlias).
  const type = typeOf(e), name = shownName(label, type, { title });
  // The summary only where it is the article's own; else `ns` says why there is none (resolve.mjs summaryFor).
  const { summary, ns } = summaryFor(e.sitelinks?.enwiki, title ? cache[normTitle(title)] : undefined);
  // `n`: the modules the kept list shows short (a place named twice, or past the 300th), so --only can recount (counts.mjs).
  const n = shortCounts(ms, mentionsOut);
  const tn = {}, tags = tagsFor(e, type, ms, tn);
  return {
    q, label, ...(name !== label ? { name } : {}), desc: descOf(q, e.descriptions?.en?.value || ''), type,
    aliases: titleAlias(recordAliases((e.aliases?.en || []).map(a => a.value), label, [...mulNames(q, e), ...ms.flatMap(m => m.aliases || [])], CANON_BY_QID.get(q)?.aliases ?? aliasOverride.get(q), q), { label, name, title, type }), wiki: title, img: img || null,
    summary, ...(ns ? { ns } : {}), facts, ...(Object.keys(fp).length ? { fp } : {}), ...(point ? { pt: point.pt, ...(point.p ? { ptp: point.p } : {}) } : {}), ...(fc.length ? { fc } : {}), ...(fcal.length ? { fcal } : {}), ...(Object.keys(fd).length ? { fd } : {}), rel, mentions: mentionsOut, total: ms.length, ...(places !== mentionsOut.length ? { places } : {}), ...(Object.keys(n).length ? { n } : {}),
    tags, ...(Object.keys(tn).length ? { tn } : {}),
    // A work VM cites and holds no text of (canon.mjs cite): its citation, shown on the page.
    ...(doc?.cite ? { cite: doc.cite } : {}),
    // Wikidata's political alignments filed under none of the five positions ("big tent"), each with its note
    // (positions.mjs unfiledAlignments): shown beside the positions, never as one.
    ...((pa => pa.length ? { pa } : {})(unfiledAlignments(e, type, { labelOf: x => labels.get(x) || null, read: READ_DAY }))),
    // A party's left–right score from ParlGov 2024, as given (positions.mjs): never turned into a position.
    ...(type === 'party' && parlgov.has(q) ? { lr: { v: parlgov.get(q).v, id: parlgov.get(q).id, src: PARLGOV_SOURCE } } : {}),
  };
}
// --only: the committed records with these modules' entities made again (ONLY, at the top). An entity only they
// mention is made from scratch; one other modules mention too keeps its record, with these modules' mentions, names
// and "Appears in" tags replaced, and the tag groups only these adapters give (ADAPTER_TAG_GROUPS) made again (any
// other tag a mention gave of its own waits for the full build to go), the tags it keeps in their order; an entity left with
// no mention stays only if one with mentions relates to it, as the full build would fetch it, and the related entities
// it brought go with it on the same terms; the related entities the lake lacked are made as the full build makes them.
// Names: a record keeps no note of which module gave which, so modules that give names (NAMED: Bibliotheca) have the
// record's made again from Wikidata and their mentions, as before; modules that give none (Kino, National Analysis,
// Volatility) leave them as committed, or Cesare Borgia would lose the Prince's "Duke Valentino" to a Kino portrait,
// and the books their terms.
function onlyMerge() {
  const out = new Map(committed), gone = new Set(), own = m => MODS.has(m.m), mine = q => byQid.get(q) || [];
  const ownGroups = new Set([...ONLY].flatMap(n => ADAPTER_TAG_GROUPS[n] || []));
  const touched = new Set([...byQid.keys(), ...before]);
  for (const q of touched) {
    const old = committed.get(q), others = (old?.mentions || []).filter(m => !own(m));
    // A disambiguation page these modules mentioned (resolve.mjs): it goes with their mentions, or, where other modules
    // mention it too, stays as committed until the full build leaves it out.
    if (disambiguation.has(q)) { if (!others.length) gone.add(q); else console.warn(`--only: ${q} is a disambiguation page that other modules mention; it stays as committed until the full build`); continue; }
    if (!raw.has(q)) { console.warn(`--only: Wikidata did not return ${q}; its record stays as committed`); continue; }
    if (!others.length) { out.set(q, record(q)); continue; }
    const fresh = record(q);
    const ms = [...others, ...fresh.mentions].sort((a, b) => MODULE_ORDER.indexOf(a.m) - MODULE_ORDER.indexOf(b.m) || String(a.d || '').localeCompare(String(b.d || ''))).slice(0, 300);
    const appears = new Set([...MODS].map(m => `Appears in:${MODULE_NAMES[m] || m}`));
    const drop = new Set(), notes = {}, kept0 = old.tags.filter(t => !appears.has(t) && !ownGroups.has(t.split(':')[0]));
    const made = mentionTags(mine(q), kept0, notes, drop), base = kept0.filter(t => !drop.has(t));
    // A run whose adapters give Political position (Learning: VM's placement) makes the group again as record() does,
    // VM's placement beside Wikidata's political alignment, with their notes (positions.mjs).
    const freshPositions = ownGroups.has(POSITION_GROUP) ? fresh.tags.filter(t => t.startsWith(`${POSITION_GROUP}:`)) : [];
    for (const t of freshPositions) if (fresh.tn?.[t]) notes[t] = fresh.tn[t];
    const add = [...mine(q).map(m => `Appears in:${MODULE_NAMES[m.module] || m.module}`), ...made, ...freshPositions];
    const next = new Set([...base, ...add]);
    // The tags' notes: the committed ones on the tags kept from other groups, and these modules' own anew.
    const tn = Object.fromEntries([...Object.entries(old.tn || {}).filter(([t]) => base.includes(t)), ...Object.entries(notes)].filter(([t]) => next.has(t)));
    // The total less these modules' old share, counted from `n` where the list showed it short, plus their new one; a
    // record whose list cannot show that share (counts.mjs canRecount) is refused, and stays as committed.
    let counted;
    try { counted = recount(old, MODS, mine(q), ms, { adapters: ONLY }); } catch (e) { if (!e.record) throw e; refused.push(e.message); continue; }
    const { total, n } = counted, { n: _, name: __, places: ___, tn: ____, ...kept } = old;
    // The places: those of the other modules (all of them when the list was not cut at 300) and these modules' anew.
    const placesNow = (old.places ?? old.mentions.length) - old.mentions.filter(own).length + (fresh.places ?? fresh.mentions.length);
    const shown = shownName(kept.label, kept.type, { title: kept.wiki });
    out.set(q, { q: kept.q, label: kept.label, ...(shown !== kept.label ? { name: shown } : {}), ...kept, aliases: NAMED ? fresh.aliases : old.aliases, mentions: ms, total,
      ...(placesNow !== ms.length ? { places: placesNow } : {}), ...(Object.keys(n).length ? { n } : {}),
      tags: [...old.tags.filter(t => next.has(t)), ...[...next].filter(t => !old.tags.includes(t))], ...(Object.keys(tn).length ? { tn } : {}) });
  }
  const pageRel = new Set(PAGE_RELATIONS.map(p => REL[p]));
  const relOf = r => Object.entries(r?.rel || {}).filter(([k]) => pageRel.has(k)).flatMap(([, list]) => list.map(([x]) => x));
  const kept = new Set([...out.values()].filter(r => r.mentions.length).flatMap(relOf));
  for (const q of touched) {
    const r = out.get(q);
    if (!r || r.mentions.length || kept.has(q)) continue;
    for (const x of relOf(committed.get(q) || r)) if (out.get(x) && !out.get(x).mentions.length && !kept.has(x)) gone.add(x);
    gone.add(q);
  }
  for (const q of gone) out.delete(q);
  for (const q of related) if (raw.has(q) && !out.has(q)) out.set(q, record(q));
  return { out, gone, touched };
}
const refused = [];
const only = ONLY ? onlyMerge() : null;
// counts.mjs canRecount: the records this run could not recount, named; the build stops unless --allow-drop.
refuseIfLost(refused.length ? [`${refused.length} records this --only run cannot recount (${refused.slice(0, 5).join('; ')}${refused.length > 5 ? '; …' : ''})`] : []);
const records = only ? only.out : new Map([...raw.keys()].map(q => [q, record(q)]));
// The aliases ALIAS_DROP takes that Wikidata no longer holds on the entry (aliases.mjs): the row can go.
for (const { q, alias } of ALIAS_DROP) { const e = raw.get(q); if (e && !(e.aliases?.en || []).some(a => a.value.toLowerCase() === alias.toLowerCase())) console.log(`ALIAS_DROP ${q} "${alias}": Wikidata no longer holds it, so the row can go`); }
// Political alignments outside the table (positions.mjs ALIGNMENT): not shown, named here so the table can be read again.
if (offList.length) console.log(`${offList.length} political alignment statements outside positions.mjs ALIGNMENT, not shown: ${[...new Set(offList)].slice(0, 12).join(', ')}`);
// No two entries shown by one name (the second reader's F1: Albert II of Monaco and Albert II of Belgium were both
// "Albert II"): a short name another entry also shows, or has as its label, is taken back, on every record written.
const namesBack = uniqueNames(records);
if (namesBack.length) console.log(`${namesBack.length} short names kept as labels, another entry being shown by them (${namesBack.slice(0, 8).join(', ')}${namesBack.length > 8 ? ', …' : ''})`);
// "See also" between two entries, from the hand-kept, sourced table (relations.mjs SEE_ALSO; the owner's decision of 10
// December 2026, WR-35): a final pass over every record about to be written, in a full build and in --only alike, so a
// record --only keeps as committed (an entry that is only someone's related entry, as laissez-faire is) has it too. It
// runs after onlyMerge's "no mentions and nobody's page relation" rule and adds no relation that rule reads, so it
// keeps and drops nothing; a row whose entry the lake does not hold is named here and skipped.
const seeAlso = applySeeAlso(records);
console.log(`See also: ${seeAlso.on.length} entries (${seeAlso.on.join(', ') || 'none'})`);
for (const s of seeAlso.skipped) console.log(`See also skipped: ${s}`);
// "Broader idea" and "Narrower ideas" between two ideas, from the hand-kept, sourced table beside it (relations.mjs
// BROADER; the IDEAS build of 17 December 2026), in the same final pass and on the same terms: it keeps and drops nothing.
const broader = applyBroader(records);
console.log(`Broader idea: ${broader.on.length} entries`);
for (const s of broader.skipped) console.log(`Broader idea skipped: ${s}`);
// A school's entry carries its own School value, also when it is in the lake only as a thinker's related entry
// (thinkers.mjs schoolSelfTags), in a full build and in --only alike.
const ownSchools = schoolSelfTags(records);
if (ownSchools.length) console.log(`${ownSchools.length} schools given their own School value (${ownSchools.join(', ')})`);
// Primary and secondary sources (MI-14): the shown links of bibliotheca/data/source-links.json on the entries of their
// subjects and of their works (source-links.mjs), made again from the file on every build, full or --only.
const srcLinks = applySourceLinks(records, readSourceLinks(jdpiDir));
console.log(`source links: ${srcLinks.on} on subjects' entries, ${srcLinks.from} on works' entries, ${srcLinks.waiting} waiting for an entry`);
const readOut = f => JSON.parse(readFileSync(join(OUT, f), 'utf8'));
// Everything is written into lake/data.new; only when all of it is there does it replace lake/data.
stopOnLostReads();
rmSync(NEW, { recursive: true, force: true });
mkdirSync(join(NEW, 'e'), { recursive: true }); mkdirSync(join(NEW, 't'), { recursive: true });
// --only starts from the committed titles (the redirects the last full build found stay), less the entities that go.
const eShards = Array.from({ length: E_SHARDS }, () => ({}));
const tShards = Array.from({ length: T_SHARDS }, (_, i) => (only ? Object.fromEntries(Object.entries(readOut(`t/${i}.json`)).filter(([, q]) => !only.gone.has(q))) : {}));
const index = [], typeCounts = {};
// A tag's id is its place in the sorted list of every tag, so the same records give the same index.json whatever
// order Wikidata answered in or --only met them (numbered as they came, an identical rerun renumbered them all).
const tagList = [...new Set([...records.values()].flatMap(r => r.tags))].sort();
const tagIds = new Map(tagList.map((t, i) => [t, i]));
// The notes records give their tags (`tn`: Learning's positions, VM's own placement), so the Explorer can say so beside
// the tag in its rows and in the filter's heading: index.json `notes`, { texts: [note], at: { qid: { tagId: note's place } } }.
// A note that differs on each entry (a party's or a religion's years, a political alignment's reference) is carried
// condensed, the entry page reading it in full from the shards (index-notes.mjs, 5 December 2026).
const noteTexts = [], notesAt = {}, noteAt = new Map();
for (const [q, r] of records) for (const [t, full] of Object.entries(r.tn || {})) {
  if (!tagIds.has(t)) continue;
  const text = indexNote(full);
  let i = noteAt.get(text);
  if (i === undefined) { i = noteTexts.push(text) - 1; noteAt.set(text, i); }
  (notesAt[q] ||= {})[tagIds.get(t)] = i;
}
for (const [q, r] of records) {
  eShards[entityShard(q)][q] = r;
  if (r.wiki) tShards[titleShard(r.wiki)][normTitle(r.wiki)] = q;
  // Per module: [module, first place it appears, number of places] — lets search results link straight in.
  const perModule = new Map();
  for (const m of r.mentions) { const x = perModule.get(m.m); if (x) x[2]++; else perModule.set(m.m, [m.m, m.u, 1]); }
  // The row shows the record's shown name; where that differs from the label, the label leads its aliases, so a search
  // for "Frederik X of Denmark" still finds "Frederik X".
  index.push([q, r.name || r.label, r.type, shortDesc(r.desc, 80), r.total, (r.name ? [r.label, ...r.aliases] : r.aliases).slice(0, 3), r.tags.map(t => tagIds.get(t)), [...perModule.values()]]);
  typeCounts[r.type] = (typeCounts[r.type] || 0) + 1;
}
// Requested titles that were redirects also map to their entity.
for (const [t, q] of titleToQid) if (records.has(q)) tShards[titleShard(t)][t] = q;
eShards.forEach((s, i) => writeFileSync(join(NEW, `e/${i}.json`), JSON.stringify(s)));
tShards.forEach((s, i) => writeFileSync(join(NEW, `t/${i}.json`), JSON.stringify(s)));
index.sort((a, b) => b[4] - a[4] || a[1].localeCompare(b[1]));
// index.json: { tags: ["Facet:Value", …], modules: {id: name}, rows: [[qid, label, type, desc, mentions, aliases, tagIds, [[module, url, count]]]], notes: { texts, at } }
// --only keeps the committed module names (and adds its own), and the committed keys of the entities that stay.
const modulesOut = only ? { ...readOut('index.json').modules, ...Object.fromEntries([...MODS].map(m => [m, MODULE_NAMES[m] || m])) } : MODULE_NAMES;
writeFileSync(join(NEW, 'index.json'), JSON.stringify({ tags: tagList, modules: modulesOut, rows: index, notes: { texts: noteTexts, at: notesAt } }));
writeFileSync(join(NEW, 'keys.json'), JSON.stringify(only ? { ...Object.fromEntries(Object.entries(readOut('keys.json')).filter(([, q]) => !only.gone.has(q))), ...keys } : keys));
// --only counts the mentions as committed less these modules' then, plus theirs now (their keys are Wikidata IDs, all
// resolved), and the entities with mentions anew.
const priorOwn = [...(MODS || [])].reduce((n, m) => n + (prevManifest.modules?.[m] || 0), 0);
// `fullBuild`: when the last full build ran (a full build writes it, --only keeps it), since `generated` is any run's
// time. The tests that hold the data to rules only a full build can bring in (every record made again, with `n`)
// bind from it (tests/master-index.test.mjs).
const stamp = new Date().toISOString();
writeFileSync(join(NEW, 'manifest.json'), JSON.stringify({
  generated: stamp, ...(ONLY ? (prevManifest.fullBuild ? { fullBuild: prevManifest.fullBuild } : {}) : { fullBuild: stamp }), entities: records.size,
  withMentions: only ? [...records.values()].filter(r => r.mentions.length).length : byQid.size,
  mentions: only ? (prevManifest.mentions || 0) - priorOwn + mentions.length - unmatched : mentions.length - unmatched,
  types: typeCounts, shards: { entities: E_SHARDS, titles: T_SHARDS },
  modules: Object.fromEntries(MODULE_ORDER.map(m => [m, MODS && !MODS.has(m) ? prevManifest.modules?.[m] || 0 : moduleCounts[m] || 0])),
  sources: ['Wikidata (CC0)', 'Wikipedia summaries (CC BY-SA 4.0)', 'JDP-I modules'],
}, null, 1));
// The swap: the old lake/data steps aside, the new one takes its name, and the old one goes. If the second rename
// fails, the old one is put back; if even that fails (a file held open on Windows), it stays in lake/data.old, where the
// next build finds it.
rmSync(OLD, { recursive: true, force: true });
if (existsSync(OUT)) renameSync(OUT, OLD);
try { renameSync(NEW, OUT); } catch (e) {
  try { if (existsSync(OLD)) renameSync(OLD, OUT); } catch (e2) { console.error(`Putting lake/data back failed too (${e2.message}); the previous data is in lake/data.old.`); }
  throw e;
}
rmSync(OLD, { recursive: true, force: true });
console.log(`wrote ${records.size} entities${only ? ` (--only ${[...ONLY].join(', ')}: ${only.touched.size} of theirs made again or kept, ${records.size - committed.size + only.gone.size} new, ${only.gone.size} gone)` : ''}`, typeCounts);
