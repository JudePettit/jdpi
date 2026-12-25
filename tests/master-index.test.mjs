// The Master Index standard (lake/README.md), enforced. Every live submodule in registry.json reports what it mentions
// to the Master Index through an adapter in lake/scripts/adapters.mjs (ADAPTERS, with the submodules each one files
// its mentions under in ADAPTER_MODULES), or is exempt below with its reason. Every submodule an adapter reports is
// named for the Master Index (MODULE_NAMES in lake/scripts/build.mjs), ordered and counted by the build (MODULE_ORDER),
// opened in its own suite (MODULE_SUITE in encyclopedia/index.html), and in the committed lake. Then the adapters of
// Kino, National Analysis and Geopolitical Volatility against their submodules' data, and an entry's links to them on
// the Master Index page. The page test needs a site (JDPI_URL; npm run test:e2e serves one), the rest no browser and no
// network:   npm run test:unit -- tests/master-index.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { ADAPTERS, ADAPTER_MODULES, JDPI, kino, pestle, volatility } from '../lake/scripts/adapters.mjs';
import { wikidataDate, datedFacts, formatDate, centuryTag } from '../lake/scripts/dates.mjs';
import { shortCounts, countOf, recount, canRecount } from '../lake/scripts/counts.mjs';
import { bestClaim } from '../lake/scripts/dates.mjs';
import * as resolveRules from '../lake/scripts/resolve.mjs';
import { traders, retrospective } from '../lake/scripts/adapters.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { CATEGORY_IDS, flatScenes } from '../kino/lib/format.js';
import { readAt, onOwnPage } from '../kino/lib/links.js';
import { pageTest, launch } from './tools/pages.mjs';
import { groupBattles, figureLine } from '../battlefield/focus/figures.mjs';
import { CANON, CANON_REFS, CANON_TYPES, CANON_LABELS, CANON_BY_QID, canonNote, canonContext } from '../lake/scripts/canon.mjs';
import { TAG_GROUPS } from '../lake/scripts/thinkers.mjs';
import { recordAliases } from '../lake/scripts/aliases.mjs';
import { expandBook } from '../bibliotheca/lib/terms.js'; // a book file's terms in the full form

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const text = p => readFileSync(join(ROOT, p), 'utf8');
const read = p => JSON.parse(text(p));
const QID = /^Q[1-9]\d*$/;
const registry = read('registry.json');
const LIVE = registry.suites.flatMap(s => s.modules.filter(m => m.status === 'live').map(m => ({ ...m, suite: s.id })));
const SUBMODULE = new Map(registry.suites.flatMap(s => s.modules.map(m => [m.id, { ...m, suite: s.id }])));

// The live submodules no adapter reports, each with the reason. A new submodule in neither an adapter's list
// (ADAPTER_MODULES) nor here fails the first test, which says what to do.
// The page linker (design/jdpi-entities.js) badges only a Wikipedia link, a data-qid or a data-entity-key, and the
// stories carry none of them: their names are a publisher's text, not entities with IDs.
const STORIES = 'stories, not entities: news items whose names carry no Wikidata ID or Wikipedia link, so the page linker has '
  + 'nothing to badge yet; marking the countries each story is filed under with data-qid is to come';
const EXEMPT = {
  dashboard: 'the shell’s own page (the Home module’s, once the Workspace): a few lines from other submodules’ data over every module and submodule, with no entities of its own',
  // The Master Index itself was exempt here, as the page that reads the lake, until 25 November 2026: it now reports
  // VM's canon list through the canon adapter (OWN_LIST below).
  briefing: STORIES, 'econ-briefing': STORIES, 'science-briefing': STORIES, 'digital-briefing': STORIES, headlines: STORIES,
  highbrowse: 'a view of the four briefings’ stories (exempt above): its stories, topics and search are theirs, with no entities of its own',
  'daily-synopsis': 'the Political Briefing’s stories of each day (exempt above), grouped and laid out by side, with a short checked digest of their headlines: no entities of its own',
  atlas: 'another repository (political-atlas), whose leaders, parties and countries have no Wikidata IDs yet: its adapter, by Wikipedia title, is queued',
  markets: 'another repository (trade-desk): its tickers become company items (Wikidata P414 and P249) later',
  osint: 'a workbench of search tools and a case notebook, with few names of its own',
  sigint: 'live signals (aircraft, ships, satellites, the spectrum), with few names of its own',
  geoint: 'satellite imagery, maps and measuring tools, with few names of its own',
  'osint-training': 'courses in tradecraft, which name few entities; the Learning adapter reads only the Finance, Economics and Politics courses',
  'data-analytics': 'a tool over the other submodules’ datasets, with no entities of its own',
  'integration-hub': 'a catalogue and API of the other submodules’ datasets (the Master Index’s among them), with no entities of its own',
  // Month by Month was exempt here from 15 November 2026 until its adapter (lake/scripts/adapters.mjs, monthly) came on
  // 17 November; its mentions reached the lake with the full build of 18 November 2026 (MI-12).
  'iot-connect': 'Controls the user’s own devices through the local bridge; names no people, places or events',
  // The Omni-Map (S1, 17 November 2026): its outlines are Cliopatria's rows, named as the source names them, not Master Index
  // entities; its battles are the Master Index's own (read from the lake), and its click comes from Augmented Books, which reports.
  'omni-map': 'a map of other sources’ dated borders and of battles the Master Index already holds, opened from Augmented Books’ tagged names; names no entities of its own',
  // Tally Stick and Algo Trader were exempt here (private) until 15 November 2026, when they became views of Auto
  // Trader (Omni Trade and Algo Trader); the traders adapter reports Auto Trader's public part, Investor Impersonator.
};

// A constant as a file writes it (`const NAME = {…}` or `[…]`), read without running the file: build.mjs builds the
// lake when it runs, and encyclopedia/index.html is a page. The literal is evaluated on its own, so it names nothing
// else; it comes back as plain JSON (an object from another context would fail a deep comparison).
function constant(file, name) {
  const src = text(file), at = src.indexOf(`const ${name} = `);
  assert.ok(at >= 0, `${file} defines ${name}`);
  const from = src.indexOf('=', at) + 2;
  let depth = 0, quote = null, i = from;
  for (; i < src.length; i++) {
    const c = src[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; }
    else if (c === "'" || c === '"' || c === '`') quote = c;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) break;
  }
  return JSON.parse(JSON.stringify(vm.runInNewContext(`(${src.slice(from, i + 1)})`)));
}

const declared = new Map(Object.entries(ADAPTER_MODULES).flatMap(([adapter, mods]) => mods.map(m => [m, adapter])));
// The rule's one written exception. The lake makes its entries only from what a submodule's page mentions (lake/README.md);
// the canon adapter alone reports a list instead of a page: VM's canon list (lake/scripts/canon.mjs), one hand-kept and
// reviewed file of the entries the canon review's references name (ledger MI-12, step F4), filed under the Master Index
// itself, so those entries exist although no other submodule mentions them yet, and the bodies named in "Member of" tags
// have entries to link to (F5). Its mentions are honest about it: each says it is VM's canon list, names its references,
// and links to the list on the Master Index's own page (the tests of the canon below).
const OWN_LIST = { encyclopedia: { adapter: 'canon', why: 'VM’s canon list, a reviewed list rather than a page: the entries the canon review’s references name, and the bodies the "Member of" tags name (MI-12, F4 and F5)' } };
// A submodule whose adapter is new and whose mentions wait for the lake's next full build (one with the network:
// lake-refresh.yml, on the 3rd of each month), with the date that build is due (a note: the test does not read the
// clock). Once the committed lake holds the submodule, the test below fails until its line here is taken out.
// Month by Month waited here from 17 November until the full build of 18 November 2026 put it in the lake.
const AWAITING_BUILD = {};

test('registry: every live submodule reports to the Master Index through an adapter, or is exempt with its reason', () => {
  const missing = LIVE.filter(m => !declared.has(m.id) && !(m.id in EXEMPT)).map(m => `${m.suite}/${m.id} (${m.name})`);
  assert.deepEqual(missing, [], `Not in the Master Index: ${missing.join('; ')}. Give each an adapter in lake/scripts/adapters.mjs `
    + '(in ADAPTERS, and its submodules in ADAPTER_MODULES), name them in MODULE_NAMES and MODULE_ORDER (lake/scripts/build.mjs) and '
    + 'MODULE_SUITE (encyclopedia/index.html), and run node lake/scripts/build.mjs --only <adapter> (lake/README.md, "Adding a module"); '
    + 'or, if it names no entities of its own, add it to EXEMPT in tests/master-index.test.mjs with the reason.');
  const live = new Set(LIVE.map(m => m.id));
  for (const [id, why] of Object.entries(EXEMPT)) {
    assert.ok(live.has(id), `EXEMPT ${id}: registry.json has no live submodule of that id; take it out`);
    assert.ok(!declared.has(id), `EXEMPT ${id}: the ${declared.get(id)} adapter reports it now; take the exemption out`);
    assert.ok(typeof why === 'string' && why.length >= 20, `EXEMPT ${id}: say why`);
  }
  for (const [m, adapter] of declared) assert.ok(SUBMODULE.has(m), `ADAPTER_MODULES.${adapter}: registry.json has no submodule ${m}`);
  assert.equal(declared.size, Object.values(ADAPTER_MODULES).flat().length, 'each submodule is one adapter’s');
  // The exception to "made only from module mentions", with its reason: the one adapter that reports a list.
  for (const [m, { adapter, why }] of Object.entries(OWN_LIST)) {
    assert.equal(declared.get(m), adapter, `${m}: the ${adapter} adapter reports it`);
    assert.deepEqual(ADAPTER_MODULES[adapter], [m], `${adapter}: files under ${m} alone`);
    assert.ok(why.length >= 40, `${m}: say why`);
  }
});

test('adapters: each reports the submodules it declares and no other, with keys, and links the shell opens', async t => {
  assert.deepEqual(Object.keys(ADAPTER_MODULES).sort(), Object.keys(ADAPTERS).sort(), 'ADAPTER_MODULES lists the submodules of every adapter in ADAPTERS');
  // The Retrospective adapter reads its own repository (../hp-retrospective, which the lake refresh checks out beside
  // this one and CI does not): there its submodules are as declared.
  const retroDir = join(ROOT, '../hp-retrospective');
  for (const [name, adapter] of Object.entries(ADAPTERS)) {
    if (name === 'retrospective' && !existsSync(join(retroDir, 'data/countries.json'))) { t.diagnostic('retrospective: ../hp-retrospective is not here, so its adapter is not run'); continue; }
    const mentions = await adapter({ jdpiDir: ROOT, retroDir }), seen = new Set(mentions.map(m => m.module));
    assert.deepEqual([...seen].filter(m => !ADAPTER_MODULES[name].includes(m)), [], `${name}: submodules its mentions carry that ADAPTER_MODULES.${name} does not list`);
    assert.deepEqual(ADAPTER_MODULES[name].filter(m => !seen.has(m)), [], `${name}: declared submodules it reports nothing for`);
    const bad = [];
    for (const m of mentions) {
      const k = m.key || {}, mod = SUBMODULE.get(m.module);
      if (!mod) { bad.push(`${m.url}: registry.json has no submodule ${m.module}`); continue; }
      if (!(QID.test(k.qid || '') || (k.title && !k.qid) || (k.bioguide && !k.qid))) bad.push(`${m.url}: key ${JSON.stringify(k)} is a Wikidata ID, a Wikipedia title or a Bioguide ID`);
      if (!m.label || !m.context) bad.push(`${m.url}: a label and a context`);
      // The Master Index opens a mention through the shell (#/<suite>/<module>?at=<url>), which frames only the
      // submodule's own page (shell.js, deepLink).
      if (!/^https:\/\//.test(m.url || '') || !onOwnPage({ at: m.url }, mod.url, JDPI)) bad.push(`${m.url}: not on ${mod.name}'s page (${mod.url})`);
      if (bad.length > 20) break;
    }
    assert.deepEqual(bad, [], `${name}: ${bad.slice(0, 5).join('; ')}`);
  }
});

test('build and page: every submodule an adapter reports is named, counted, opened in its suite, and in the lake', () => {
  const NAMES = constant('lake/scripts/build.mjs', 'MODULE_NAMES'), ORDER = constant('lake/scripts/build.mjs', 'MODULE_ORDER');
  const SUITE = constant('encyclopedia/index.html', 'MODULE_SUITE'), SHOWN = constant('encyclopedia/index.html', 'MODULE_NAME');
  const manifest = read('lake/data/manifest.json'), index = read('lake/data/index.json');
  const problems = [];
  for (const [m, adapter] of declared) {
    const sub = SUBMODULE.get(m);
    if (!NAMES[m]) problems.push(`${m}: no name in MODULE_NAMES (lake/scripts/build.mjs)`);
    if (!ORDER.includes(m)) problems.push(`${m}: not in MODULE_ORDER (lake/scripts/build.mjs), so the build neither counts nor guards it`);
    if (SUITE[m] !== sub?.suite) problems.push(`${m}: MODULE_SUITE (encyclopedia/index.html) has ${SUITE[m]}, registry.json ${sub?.suite}`);
    if (SHOWN[m] && SHOWN[m] !== NAMES[m]) problems.push(`${m}: the Master Index page shows "${SHOWN[m]}", the build names it "${NAMES[m]}"`);
    const inLake = manifest.modules?.[m] > 0 && index.modules?.[m];
    if (m in AWAITING_BUILD) { if (inLake) problems.push(`${m}: in the committed lake now; take it out of AWAITING_BUILD`); }
    else if (!inLake) problems.push(`${m}: not in the committed lake; run node lake/scripts/build.mjs --only ${adapter}`);
  }
  for (const m of ORDER) if (!declared.has(m)) problems.push(`MODULE_ORDER ${m}: no adapter reports it`);
  // The committed index names submodules only: --only <adapter> speaks for the adapter's submodules (ADAPTER_MODULES),
  // and never files the adapter's own name ("kino" is a suite, not a submodule) among the Master Index's modules.
  for (const m of Object.keys(index.modules || {})) if (!SUBMODULE.has(m)) problems.push(`lake/data/index.json names a module ${m}, which registry.json has no submodule of`);
  // A link the Master Index opens in the shell goes to the suite registry.json has the submodule in.
  for (const [m, s] of Object.entries(SUITE)) if (SUBMODULE.get(m)?.suite !== s) problems.push(`MODULE_SUITE ${m}: ${s}, but registry.json has ${SUBMODULE.has(m) ? `it in ${SUBMODULE.get(m).suite}` : 'no such submodule'}`);
  assert.deepEqual(problems, []);
});

/* ---------------------------------------------------------------- Kino */
const scripts = CATEGORY_IDS.flatMap(category => {
  const dir = join(ROOT, 'kino/data', category);
  return existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => ({ category, doc: read(`kino/data/${category}/${f}`) })) : [];
});
const focusWars = new Map(read('battlefield/focus/data/index.json').wars.map(w => [w.id, w]));
const nationalIndex = read('national/data/index.json'), countries = new Map(nationalIndex.countries.map(c => [c.iso3, c]));
const breakthroughs = new Map(read('science/progress/data/events.json').events.map(e => [e.id, e]));
// The Wikidata IDs a scene names (the oracle for the adapter): its Master Index link, its portrait, and a link to a
// War Focus war, a National Analysis or Political Atlas country or an Invention Timeline breakthrough, by their data.
function sceneQids(s) {
  const out = new Set();
  if (s.visual?.kind === 'portrait' && s.visual.qid) out.add(s.visual.qid);
  if (!s.link) return out;
  const at = readAt(s.link);
  const q = { encyclopedia: () => at.qid, 'war-focus': () => focusWars.get(at.war)?.qid, pestle: () => countries.get(at.country)?.qid,
    atlas: () => countries.get(at.country)?.qid, progress: () => breakthroughs.get(at.e)?.q }[s.link.module]?.();
  if (q) out.add(q);
  return out;
}

test('Kino adapter: one mention per film and entity it names, under its category, at the first scene that names it', () => {
  const mentions = kino({ jdpiDir: ROOT });
  assert.ok(scripts.length >= 18 && mentions.length >= 100, `${scripts.length} films, ${mentions.length} mentions`);
  const byDoc = new Map();
  for (const m of mentions) {
    const u = new URL(m.url), h = new URLSearchParams(u.hash.slice(1));
    assert.equal(u.origin + u.pathname, `${JDPI}kino/index.html`, m.url);
    const doc = h.get('doc');
    (byDoc.get(doc) || byDoc.set(doc, []).get(doc)).push({ ...m, cat: u.searchParams.get('cat'), scene: h.get('s') });
  }
  assert.deepEqual([...byDoc.keys()].sort(), scripts.map(x => x.doc.id).sort(), 'every film, and only films');
  for (const { category, doc } of scripts) {
    const ms = byDoc.get(doc.id), scenes = flatScenes(doc), at = `${category}/${doc.id}`;
    assert.equal(new Set(ms.map(m => m.key.qid)).size, ms.length, `${at}: one mention per entity`);
    for (const m of ms) {
      assert.match(m.key.qid, QID, at);
      assert.equal(m.module, `kino-${category}`, at);
      assert.equal(SUBMODULE.get(m.module)?.suite, 'kino', `${at}: ${m.module} is a Kino submodule`);
      assert.equal(m.cat, category, `${at}: on its category's page`);
      assert.equal(m.context, doc.title, at);
      assert.equal(m.date, String(doc.era[0]), at);
      if (m.scene) {
        const k = scenes.findIndex(s => s.id === m.scene);
        assert.ok(k >= 0, `${at}: no scene ${m.scene}`);
        assert.ok(sceneQids(scenes[k]).has(m.key.qid), `${at} ${m.scene} names ${m.key.qid}`);
        assert.ok(scenes.slice(0, k).every(s => !sceneQids(s).has(m.key.qid)), `${at}: ${m.key.qid} at the first scene that names it`);
      }
    }
    const of = q => ms.find(m => m.key.qid === q);
    // A subject is what the whole film is about: its mention opens the film at the start.
    for (const s of doc.subjects) assert.equal(of(s.qid)?.scene, null, `${at}: subject ${s.qid} ${s.label} at the start`);
    // Everything a scene names is there, and nothing else: an item only the Wikidata sources list (where the facts come
    // from, works among them whose names are common words) is not fed.
    const named = new Set([...doc.subjects.map(s => s.qid), ...scenes.flatMap(s => [...sceneQids(s)])]);
    for (const q of named) assert.ok(of(q), `${at}: ${q}`);
    assert.deepEqual(ms.filter(m => !named.has(m.key.qid)).map(m => m.key.qid), [], `${at}: only what it names`);
  }
  // A few by name: a subject, a person a scene links to, a war and a country through their submodules' data, and a
  // breakthrough on the Invention Timeline; and the Prince, which Machiavelli's course lists only among its sources.
  const url = (cat, doc, s) => `${JDPI}kino/index.html?cat=${cat}#doc=${doc}${s ? `&s=${s}` : ''}`;
  const has = (q, u) => mentions.some(m => m.key.qid === q && m.url === u);
  assert.ok(has('Q8016', url('political-figures', 'winston-churchill')), 'Churchill: his film, from the start');
  assert.ok(has('Q11613', url('wars', 'korean-war', 'united-nations')), 'Truman: the Korean War at the scene that links to him');
  assert.ok(has('Q8663', url('political-parties', 'chinese-communist-party', 'party-state')), 'the Korean War through War Focus, in the Communist Party’s film');
  assert.ok(has('Q117', url('geopolitical-events', 'end-of-empire-in-africa', 'legacy')), 'Ghana through National Analysis');
  assert.ok(has('Q80811', url('geopolitical-events', 'cuban-missile-crisis', 'balance')), 'Sputnik 1 through the Invention Timeline');
  assert.ok(!mentions.some(m => m.key.qid === 'Q131719' || m.key.qid === 'Q58784'), 'not the Prince or Capital, which would be the words "Prince" and "Capital" in every book');
});

/* ---------------------------------------------------------------- National Analysis and Volatility */
// The deep links are the pages' own: #country=<ISO3> opens a country's profile on q/national.html and on
// q/volatility.html (each reads it in readHash; tests/national.test.mjs and tests/volatility.test.mjs open them).

test('National Analysis adapter: every country with its Wikidata ID, linked to its profile', () => {
  const mentions = pestle({ jdpiDir: ROOT }), withId = nationalIndex.countries.filter(c => c.qid);
  assert.ok(withId.length >= 200 && withId.every(c => QID.test(c.qid)), 'Wikidata IDs');
  // A country without one (the World Bank's Channel Islands and Kosovo) is left out: its name taken for a title is no key.
  assert.equal(mentions.length, withId.length);
  for (const c of withId) {
    const m = mentions.filter(x => x.url === `${JDPI}q/national.html#country=${c.iso3}`);
    assert.equal(m.length, 1, c.iso3);
    assert.equal(m[0].module, 'pestle');
    assert.deepEqual(m[0].key, { qid: c.qid }, c.iso3);
    assert.match(m[0].context, /^Country profile: \d+ political, economic, social, technological, legal and environmental indicators, \d{4}–\d{4}$/);
  }
});

test('Volatility adapter: every country scored on a day the index holds, by National Analysis’s Wikidata ID, linked to it', () => {
  const v = read('volatility/data/index.json'), qid = new Map(read('national/data/brief.json').countries.map(c => [c.iso3, c.qid]));
  const mentions = volatility({ jdpiDir: ROOT });
  const scored = Object.entries(v.countries).filter(([, c]) => c.days.some(d => d[1] != null)), withId = scored.filter(([iso3]) => qid.get(iso3));
  assert.ok(scored.length >= 50 && scored.length < Object.keys(v.countries).length, `${scored.length} of ${Object.keys(v.countries).length} countries scored`);
  // The few National Analysis gives no ID (Taiwan, Jersey, Vatican City) are left out, with the countries never scored.
  assert.ok(withId.length >= scored.length - 10, `${scored.length - withId.length} scored countries without a Wikidata ID`);
  assert.equal(mentions.length, withId.length, 'a mention for each scored country with an ID, none for the others');
  for (const [iso3, c] of withId) {
    const m = mentions.filter(x => x.url === `${JDPI}q/volatility.html#country=${iso3}`);
    assert.equal(m.length, 1, iso3);
    assert.equal(m[0].module, 'volatility');
    assert.deepEqual(m[0].key, { qid: qid.get(iso3) }, iso3);
    const last = c.days.filter(d => d[1] != null).at(-1);
    assert.equal(m[0].date, last[0], `${iso3}: dated by its latest score`);
    assert.ok(m[0].context.includes(last[1].toFixed(1)), `${iso3}: ${m[0].context}`);
  }
});

test('Month by Month adapter: each mark its Marks tab shows, by its Wikidata ID or its war’s article, linked to it there', () => {
  // A fixture as monthly/scripts/build.mjs writes marks.json: a War Focus war with a mark, the Realtime Battlefield war
  // marked for the same fighting (its primaryUnit is the War Focus one; the page shows both), a Realtime Battlefield war
  // of its own (no Wikidata ID, its article), an ended War Focus war (no mark, not on the page), a country with an ID
  // and no mark, and a unit with neither key.
  const dir = mkdtempSync(join(tmpdir(), 'mi-monthly-'));
  try {
    mkdirSync(join(dir, 'monthly/data'), { recursive: true });
    const unit = (id, extra) => ({ id, kind: id.split(':')[0], name: id, qid: null, wiki: null, iso3: null, primary: true, primaryUnit: id, countries: [], ...extra });
    writeFileSync(join(dir, 'monthly/data/marks.json'), JSON.stringify({ month: '2026-09', units: [
      unit('focus:yemen', { name: 'Yemeni civil war', qid: 'Q19686631', wiki: 'Yemeni civil war (2014–present)', fighting: { month: '2026-09', direction: 'worse', words: 'More deaths recorded', confidence: 'low' } }),
      unit('war:yemen', { name: 'Yemen', wiki: 'Yemeni_civil_war_(2014–present)', primary: false, primaryUnit: 'focus:yemen', fighting: { direction: 'worse', words: 'More deaths recorded', confidence: 'low' } }),
      unit('war:haiti', { name: 'Haiti: gangs and the state', wiki: 'Haitian_crisis_(2018–present)', fighting: { direction: 'same', words: 'No large change by this rule', confidence: 'medium' } }),
      unit('focus:chaco', { name: 'Chaco War', qid: 'Q223126', primary: false, fighting: { month: '2026-09', direction: 'none', words: 'No mark', why: { code: 'ended', text: 'This war ended on 12 June 1935, so it has no mark for September 2026. Its months are in its year strip on War Focus.' } } }),
      unit('country:SDN', { kind: 'country', name: 'Sudan', qid: 'Q1049', iso3: 'SDN', fighting: { direction: 'none', words: 'No mark', why: { code: 'uncertain', text: 'Too uncertain to mark: 3 of the rule\'s checks lower its confidence (listed below).' } } }),
      unit('war:nameless', { fighting: { direction: 'same', words: 'No large change by this rule' } }),
    ] }));
    const at = id => `${JDPI}q/monthly.html#tab=marks&month=2026-09&unit=${encodeURIComponent(id)}`;
    assert.deepEqual(ADAPTERS.monthly({ jdpiDir: dir }).map(m => [m.key, m.label, m.module, m.url, m.date, m.context]), [
      [{ qid: 'Q19686631' }, 'Yemeni civil war', 'monthly', at('focus:yemen'), '2026-09', 'Monthly mark for September 2026: More deaths recorded (low confidence).'],
      [{ title: 'Yemeni civil war (2014–present)' }, 'Yemen', 'monthly', at('war:yemen'), '2026-09', 'Monthly mark for September 2026: More deaths recorded (low confidence).'],
      [{ title: 'Haitian crisis (2018–present)' }, 'Haiti: gangs and the state', 'monthly', at('war:haiti'), '2026-09', 'Monthly mark for September 2026: No large change by this rule (medium confidence).'],
      [{ qid: 'Q1049' }, 'Sudan', 'monthly', at('country:SDN'), '2026-09', 'Monthly mark for September 2026: No mark. Too uncertain to mark: 3 of the rule\'s checks lower its confidence.'],
    ]);
    assert.deepEqual(ADAPTERS.monthly({ jdpiDir: join(dir, 'none') }), [], 'no marks file: no mentions');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // On the committed data: a mention for each unit block the Marks tab draws (q/monthly.html's three lists: Realtime
  // Battlefield's wars, War Focus's wars marked this month, the countries), keyed, and no other.
  const marks = read('monthly/data/marks.json');
  const drawn = marks.units.filter(u => u.kind === 'war' || u.kind === 'country' || (u.kind === 'focus' && u.primary && u.fighting.month === marks.month));
  assert.match(text('q/monthly.html'), /M\.units\.filter\(u => u\.kind === 'focus' && u\.primary && u\.fighting\.month === M\.month\)/, 'the page still lists War Focus’s wars by that rule');
  const mentions = ADAPTERS.monthly({ jdpiDir: ROOT });
  assert.ok(mentions.length >= 15 && mentions.every(m => m.module === 'monthly' && (QID.test(m.key.qid || '') || m.key.title)));
  assert.deepEqual(mentions.map(m => decodeURIComponent(new URL(m.url).hash.match(/unit=([^&]+)/)[1])), drawn.filter(u => u.qid || u.wiki).map(u => u.id));
});

/* ---------------------------------------------------------------- the committed lake */
test('committed lake: the new submodules’ mentions where their adapters put them, and the books’ names kept', () => {
  const shards = new Map(), entity = q => { const i = +q.slice(1) % 512; if (!shards.has(i)) shards.set(i, read(`lake/data/e/${i}.json`)); return shards.get(i)[q]; };
  const linked = (q, m, u) => entity(q)?.mentions.some(x => x.m === m && x.u === u);
  assert.ok(linked('Q8016', 'kino-political-figures', `${JDPI}kino/index.html?cat=political-figures#doc=winston-churchill`), 'Churchill in Kino');
  assert.ok(linked('Q117', 'pestle', `${JDPI}q/national.html#country=GHA`), 'Ghana in National Analysis');
  assert.ok(entity('Q117').tags.includes('Appears in:National Analysis') && entity('Q8016').tags.includes('Appears in:Kino · Political Figures'), '"Appears in" tags');
  assert.ok(entity('Q30').mentions.some(x => x.m === 'volatility' && x.u === `${JDPI}q/volatility.html#country=USA`), 'the United States in Volatility');
  // Kino names Cesare Borgia (a portrait in Machiavelli's course), whom the Prince names "Duke Valentino": a module
  // that gives no names leaves the record's as they were (build.mjs, onlyMerge), the book's among them.
  const borgia = entity('Q187998');
  assert.ok(borgia.mentions.some(x => x.m === 'kino-great-thinkers') && borgia.mentions.some(x => x.m === 'neo-classic'), 'Cesare Borgia in Kino and the Bibliotheca (its reader, Augmented Books)');
  assert.ok(borgia.aliases.includes('Duke Valentino'), `the Prince's name for him: ${borgia.aliases.join(', ')}`);
});

// ---- Dates (ledger MI-08). Wikidata's times are signed years with a precision; until November 2026 the build cut a
// date BC to ten characters ("-0356-07-20" to "-0356-07-2") and the page read it through a JS Date, so Alexander the
// Great was "Born 7 August 1929"; a century or a decade was shown as a year.
const wd = (time, precision, circa) => ({ mainsnak: { datavalue: { value: { time, precision } } }, ...(circa ? { qualifiers: { P1480: [{ datavalue: { value: { id: 'Q5727902' } } }] } } : {}) });
// The page's own fmtDate, read out of encyclopedia/index.html, so the page and dates.mjs are held to the same answers.
function pageFmtDate() {
  const src = text('encyclopedia/index.html'), at = src.indexOf('const fmtDate = ');
  assert.ok(at >= 0, 'encyclopedia/index.html defines fmtDate');
  const end = src.slice(at).search(/\r?\n\};/);
  return vm.runInNewContext(`(${src.slice(at + 'const fmtDate = '.length, at + end).trim()}\n})`);
}
test('dates: a Wikidata time kept and shown at its precision: a date BC, a year, a century, a full date', () => {
  assert.deepEqual(wikidataDate(wd('-0356-07-20T00:00:00Z', 11)), { v: '-0356-07-20', p: 11, c: false }, 'a day BC, whole');
  assert.deepEqual(wikidataDate(wd('-0323-00-00T00:00:00Z', 9)), { v: '-0323', p: 9, c: false }, 'a year BC');
  assert.deepEqual(wikidataDate(wd('+1513-12-10T00:00:00Z', 11)), { v: '1513-12-10', p: 11, c: false }, 'a full date');
  assert.deepEqual(wikidataDate(wd('+1500-00-00T00:00:00Z', 7, true)), { v: '1500', p: 7, c: true }, 'a century, circa');
  assert.deepEqual(wikidataDate(wd('+0476-09-04T00:00:00Z', 10)), { v: '0476-09', p: 10, c: false }, 'a month');
  assert.equal(wikidataDate({ mainsnak: { snaktype: 'somevalue' } }), null, 'an unknown value');
  assert.deepEqual(datedFacts({ P569: [wd('+1500-00-00T00:00:00Z', 7, true)], P570: [wd('-0323-06-10T00:00:00Z', 11)] }, { P569: 'born', P570: 'died' }),
    { facts: { born: '1500', died: '-0323-06-10' }, fp: { born: 7 }, fc: ['born'] });
  const page = pageFmtDate();
  for (const [args, want] of [
    [['-0356-07-20'], '20 July 356 BC'], [['-0323'], '323 BC'], [['-0356-07'], 'July 356 BC'], [['1513-12-10'], '10 December 1513'], [['1513-12'], 'December 1513'],
    [['1532'], '1532'], [['0476'], '476'], [['0050-03-15'], '15 March 50'], [['1500', 7], '15th century'], [['1501', 7], '16th century'], [['-0500', 7], '5th century BC'],
    [['1560', 8], '1560s'], [['1500', 9, true], 'c. 1500'], [['1000', 6], '1st millennium'], [['-13798000000', 3], 'c. 13,798,000,000 BC'], [['2024-03-05'], '5 March 2024'],
  ]) {
    assert.equal(formatDate(...args), want, `dates.mjs ${JSON.stringify(args)}`);
    assert.equal(page(...args), want, `the page ${JSON.stringify(args)}`);
  }
});
test('committed lake: Alexander the Great was born in 356 BC and died in 323 BC; no date is cut short', () => {
  const alexander = read(`lake/data/e/${8409 % 512}.json`).Q8409;
  assert.deepEqual([alexander.facts.born, alexander.facts.died], ['-0356-07-20', '-0323-06-10']);
  assert.deepEqual([formatDate(alexander.facts.born), formatDate(alexander.facts.died)], ['20 July 356 BC', '10 June 323 BC']);
  const cut = [];
  for (let i = 0; i < 512; i++) for (const r of Object.values(read(`lake/data/e/${i}.json`))) {
    for (const [k, v] of Object.entries(r.facts)) if (!/^-?\d{4,}(-\d\d(-\d\d)?)?$/.test(v)) cut.push(`${r.q} ${k} ${v}`);
    for (const [k, p] of Object.entries(r.fp || {})) if (!(k in r.facts) || !(p < 9)) cut.push(`${r.q} fp ${k} ${p}`);
    for (const k of r.fc || []) if (!(k in r.facts)) cut.push(`${r.q} fc ${k}`);
  }
  assert.deepEqual(cut, [], 'every date a whole year, month or day, its precision and circa only for its dates');
});

// ---- A tag visible in a book is an appearance (ledger BI-19). Until November 2026 the Bibliotheca adapter read only
// the books' casts, so an entity the reader tags that the lake knew from elsewhere (the Prince's "Milan", the Duchy of
// Milan) showed "Appears in Vitruvian Manager · 0 — Not mentioned directly" beside the tag.
test('committed lake: every entity a book is tagged with appears in that book, as often as it is tagged (the Prince’s Milan never 0)', () => {
  const shards = new Map(), entity = q => { const i = +q.slice(1) % 512; if (!shards.has(i)) shards.set(i, read(`lake/data/e/${i}.json`)); return shards.get(i)[q]; };
  const missing = [];
  for (const f of readdirSync(join(ROOT, 'bibliotheca/data/books')).filter(x => x.endsWith('.json'))) {
    const book = expandBook(read(`bibliotheca/data/books/${f}`)), counts = new Map();
    for (const c of book.chapters) for (const p of c.paragraphs) for (const t of p.terms || []) counts.set(t.qid, (counts.get(t.qid) || 0) + 1);
    for (const [q, n] of counts) {
      const r = entity(q);
      if (!r || !r.total) { missing.push(`${book.slug} ${q}: ${r ? 'total 0' : 'not in the lake'}`); continue; }
      const m = r.mentions.find(x => x.m === 'neo-classic' && x.u.includes(`#book=${book.slug}&`));
      // A record keeps its first 300 places, in module order (build.mjs), so a country the Retrospective names
      // hundreds of times may hold its book mention only in its total.
      if (!m) { if (r.mentions.length < 300) missing.push(`${book.slug} ${q} ${r.label}: no mention of the book`); continue; }
      if (!m.c.includes(`, ${n} time${n === 1 ? '' : 's'}, as `)) missing.push(`${book.slug} ${q} ${r.label}: tagged ${n} times, the lake says "${m.c}"`);
    }
  }
  assert.deepEqual(missing, []);
  const milan = entity('Q153529'), inPrince = milan.mentions.filter(x => x.m === 'neo-classic' && x.u.includes('#book=the-prince&'));
  assert.equal(inPrince.length, 1, 'the Duchy of Milan in The Prince');
  assert.match(inPrince[0].c, /^Named in The Prince \(Niccolò Machiavelli, 1532\), \d+ times, as Milan/);
  assert.ok(milan.total > 0 && milan.tags.includes('Appears in:Bibliotheca'), 'counted, and filed under Bibliotheca');
});

// ---- The recount (--only, after the monthly refresh re-tags the books) gives the total the full build gives. Until
// November 2026 it took out only the book share the kept list showed, and a record keeps 300 places: with 300 earlier
// appearances and one in a book, the full build said 301 and the recount 302.
test('recount: --only gives the full build’s total whatever the 300-place cap, or a place named twice', () => {
  const at = (module, i) => ({ module, url: `${JDPI}${module}#${i}`, context: '', date: null });
  // The full build's record (build.mjs, record): each place once, the first 300 in module order, `n` for the short ones.
  const full = all => {
    const seen = new Set(), mentions = [];
    for (const x of all) { if (seen.has(x.module + x.url)) continue; seen.add(x.module + x.url); mentions.push({ m: x.module, u: x.url, c: x.context, d: x.date }); if (mentions.length >= 300) break; }
    const n = shortCounts(all, mentions);
    return { mentions, total: all.length, ...(Object.keys(n).length ? { n } : {}) };
  };
  const own = new Set(['neo-classic']), merge = (old, mine) => {
    const kept = [...old.mentions.filter(x => !own.has(x.m)), ...full(mine).mentions].slice(0, 300);
    return { ...recount(old, own, mine, kept), kept };
  };
  const retro = Array.from({ length: 300 }, (_, i) => at('retrospective', i)), book = [at('neo-classic', 'the-prince')];
  const old = full([...retro, ...book]);
  assert.equal(old.total, 301);
  assert.equal(old.mentions.length, 300, 'the book mention past the cap');
  assert.deepEqual(old.n, { 'neo-classic': 1 }, 'the book share kept beside the list');
  const same = merge(old, book);
  assert.equal(same.total, 301, 'the same tags recounted: the full build’s 301, not 302');
  assert.deepEqual(same.n, { 'neo-classic': 1 });
  const two = [...book, at('neo-classic', 'the-discourses')], more = merge(old, two);
  assert.equal(more.total, full([...retro, ...two]).total, 'a second book: 302, as the full build');
  assert.deepEqual(more.n, { 'neo-classic': 2 });
  assert.equal(merge(old, []).total, 300, 'the book untagged: the Retrospective’s 300');
  // 299 earlier places: the book mention is the 300th, shown, and no `n`; a second book goes past the cap.
  const under = full([...retro.slice(0, 299), ...book]);
  assert.equal(under.n, undefined);
  const past = merge(under, two);
  assert.deepEqual([past.total, past.n], [301, { 'neo-classic': 2 }], 'the second book past the cap, counted');
  assert.equal(merge(full([...retro.slice(0, 299), ...two]), book).total, 300, 'and recounted back to one');
  // A place named twice by another module (the Retrospective names a country many times on one page) stays counted.
  const twice = full([at('retrospective', 0), at('retrospective', 0), ...book]);
  assert.deepEqual([twice.total, twice.n], [3, { retrospective: 2 }]);
  assert.deepEqual(merge(twice, book), { total: 3, n: { retrospective: 2 }, kept: twice.mentions });
  // A record committed before `n` (the list in full, each place once) is recounted as before.
  const plain = { mentions: [{ m: 'retrospective', u: 'a' }, { m: 'neo-classic', u: 'b' }], total: 2 };
  assert.equal(recount(plain, own, [...book, ...book.map(x => ({ ...x, url: 'c' }))], []).total, 3);
  assert.equal(countOf(old, 'retrospective'), 300);
});

/* ---------------------------------------------------------------- the sweep's ten fixes (MI-10) */
// The Master Index sweep of 15 November 2026 (PRP-MASTER-INDEX-SWEEP.md) read all 14,064 records and named ten fixes,
// each made at its builder (lake/scripts/resolve.mjs, dates.mjs, counts.mjs, build.mjs, adapters.mjs; Bibliotheca's era
// and shelf; the Master Index page). Each test below holds the builder's rule now, as a unit case. Where the data can
// only be brought in line by a full build (every record made again: the disambiguation pages left out, dates by rank,
// `n` on every short record, the summaries checked), its data check binds from the manifest's `fullBuild` stamp, which
// only a full build by the corrected builder writes (the gate has been open since the full build of 21 November 2026,
// manifest.fullBuild 2026-11-21T06:19:25Z); LAKE_RULES=all runs those checks on any data, as a check of a scratch full
// build. The rest bind on the data as committed. (Some of these checks name Wikidata's values; this file runs in
// lake-refresh.yml's own test step and in warfocus-refresh.yml's lake step, which puts lake/data back when it fails, so
// a Wikidata edit they catch stops that refresh, not the site.)
const resolveFns = resolveRules;
const lakeManifest = read('lake/data/manifest.json');
const FULL = Boolean(lakeManifest.fullBuild) || process.env.LAKE_RULES === 'all';
const afterFullBuild = t => { if (!FULL) t.diagnostic('the data check binds from the first full build by the corrected builder (lake-refresh, 3 December 2026; manifest.fullBuild)'); return FULL; };
// The types Polity, Period, Site and Series came on 21 November 2026 (types.mjs): their data checks bind from the first
// full build made after that day, which types every record again from Wikidata's classes.
const TYPES_BUILD = (FULL && String(lakeManifest.fullBuild || '') >= '2026-11-21') || process.env.LAKE_RULES === 'all';
const afterTypesBuild = t => { if (!TYPES_BUILD) t.diagnostic('the data check binds from the first full build after the four types came (21 November 2026; manifest.fullBuild)'); return TYPES_BUILD; };
let allRecords = null;
const lakeRecords = () => {
  if (!allRecords) { allRecords = new Map(); for (let i = 0; i < 512; i++) for (const [q, r] of Object.entries(read(`lake/data/e/${i}.json`))) allRecords.set(q, r); }
  return allRecords;
};
const yearIn = d => (d ? parseInt(String(d), 10) : null);

// ---- Fix 1. A Wikimedia disambiguation page is no entity (sweep 4b): eight were entries, five of them human name
// disambiguation pages (Q22808320), which a test on Q4167410 alone misses.
test('resolve: an item that is a Wikimedia disambiguation page, of any kind, is no entity', () => {
  const p31 = (...ids) => ({ claims: { P31: ids.map(id => ({ rank: 'normal', mainsnak: { datavalue: { value: { id } } } })) } });
  for (const q of ['Q4167410', 'Q22808320', 'Q66480449', 'Q141143653']) assert.equal(resolveFns.isDisambiguation(p31(q)), true, q);
  assert.equal(resolveFns.isDisambiguation(p31('Q5')), false, 'a human');
  assert.equal(resolveFns.isDisambiguation({ claims: { P31: [{ rank: 'deprecated', mainsnak: { datavalue: { value: { id: 'Q4167410' } } } }, { mainsnak: { datavalue: { value: { id: 'Q5' } } } }] } }), false, 'a deprecated class is not its class');
  // The build leaves such a key out with a warning naming the module and key, and gives such a related item no page.
  const src = text('lake/scripts/build.mjs');
  assert.match(src, /isDisambiguation\(e\)\) \{ disambiguation\.add\(q\); continue; \}/, 'fetchEntities keeps no disambiguation page');
  assert.match(src, /console\.warn\(`\$\{m\.module\} \$\{JSON\.stringify\(m\.key\)\} → \$\{q\} is a Wikimedia disambiguation page; left out`\)/, 'and says which module and key');
});
test('traders adapter: an investor is keyed by his own article where his name is a disambiguation page (David Einhorn)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mi10-'));
  try {
    mkdirSync(join(dir, 'traders/data'), { recursive: true });
    writeFileSync(join(dir, 'traders/data/congress.json'), JSON.stringify({ members: [] }));
    writeFileSync(join(dir, 'traders/data/investors.json'), JSON.stringify({ investors: [
      { cik: 1489933, person: 'David Einhorn', wiki: 'David Einhorn (hedge fund manager)', fund: 'Greenlight Capital', style: 'Value', period: '2026-06-30' },
      { cik: 1067983, person: 'Warren Buffett', fund: 'Berkshire Hathaway', style: 'Value', period: '2026-06-30' }] }));
    const ms = traders({ jdpiDir: dir });
    assert.deepEqual(ms.map(m => [m.key.title, m.label]), [['David Einhorn (hedge fund manager)', 'David Einhorn'], ['Warren Buffett', 'Warren Buffett']]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // The Auto Trader's builder gives him that article (traders/scripts/build-13f.mjs), so its refresh writes it.
  assert.match(text('traders/scripts/build-13f.mjs'), /\{ cik: 1489933, person: 'David Einhorn', wiki: 'David Einhorn \(hedge fund manager\)'/);
});
test('committed lake: no entry with mentions is a disambiguation page, and no "Led" term starts before 16 or after death', t => {
  if (!afterFullBuild(t)) return;
  const bad = [];
  for (const r of lakeRecords().values()) {
    if (r.mentions.length && (/disambiguation page/i.test(r.desc) || resolveFns.DISAMBIGUATION_TEXT.test(r.summary || ''))) bad.push(`${r.q} ${r.label}: a disambiguation page`);
    const born = yearIn(r.facts.born), died = yearIn(r.facts.died);
    for (const m of r.mentions) {
      const led = m.m === 'retrospective' && String(m.c).match(/^Led .+, (\d{4})–/);
      if (!led) continue;
      const y = +led[1];
      if ((born !== null && y < born + 16) || (died !== null && y > died)) bad.push(`${r.q} ${r.label} (${r.facts.born || '?'}–${r.facts.died || ''}): "${m.c}"`);
    }
  }
  assert.deepEqual(bad, []);
});

// ---- Fix 2. Each date from Wikidata's best statement (sweep 1b): the 2026 South Sudanese general election showed its
// first P585, a deprecated 2018-07.
test('dates: the preferred statement, else the first normal one, never a deprecated one', () => {
  const at = (rank, time, precision = 11) => ({ rank, ...wd(time, precision) });
  assert.deepEqual(datedFacts({ P585: [at('deprecated', '+2018-07-00T00:00:00Z', 10), at('normal', '+2027-02-11T00:00:00Z')] }, { P585: 'date' }).facts, { date: '2027-02-11' }, 'the South Sudanese election');
  assert.deepEqual(datedFacts({ P569: [at('normal', '+1900-01-01T00:00:00Z'), at('preferred', '+1901-05-02T00:00:00Z')] }, { P569: 'born' }).facts, { born: '1901-05-02' }, 'a preferred after a normal wins');
  assert.deepEqual(datedFacts({ P570: [at('deprecated', '+1950-00-00T00:00:00Z', 9)] }, { P570: 'died' }).facts, {}, 'only a deprecated statement: no fact');
  assert.equal(bestClaim([]), null);
  assert.equal(bestClaim(undefined), null);
  // The Century tag reads the same statement (build.mjs tagsFor, dates.mjs centuryTag).
  assert.match(text('lake/scripts/build.mjs'), /centuryTag\(\[e\.claims\?\.P569, e\.claims\?\.P585, e\.claims\?\.P580, e\.claims\?\.P571\]\.map\(bestClaim\)\.find\(c => wikidataDate\(c\)\)\)/);
});

// S0 (16 November 2026), "dates.mjs keeps disputes and calendars": a date Wikidata gives in the Julian calendar was
// kept and shown as if Gregorian (Alexander the Great's birth, -0356-07-20, is Julian there), and where Wikidata gives
// two best-rank values for a date (all preferred, or all normal with none preferred) only the first was kept, so a
// disputed date read as settled. The lake keeps `fcal` (the facts in the Julian calendar) and `fd` (each disputed
// fact's other values with their precisions); the page says both.
test('dates: a Julian date says so, and a date with two best-rank values in Wikidata keeps both', async () => {
  const { factText } = await import('../lake/scripts/dates.mjs');
  const JUL = 'http://www.wikidata.org/entity/Q1985786', GRE = 'http://www.wikidata.org/entity/Q1985727';
  const c = (time, precision, calendarmodel = GRE, rank = 'normal') => ({ rank, mainsnak: { datavalue: { value: { time, precision, calendarmodel } } } });
  assert.deepEqual(wikidataDate(c('-0356-07-20T00:00:00Z', 11, JUL)), { v: '-0356-07-20', p: 11, c: false, cal: 'julian' });
  assert.deepEqual(wikidataDate(c('+1952-02-06T00:00:00Z', 11)), { v: '1952-02-06', p: 11, c: false }, 'Gregorian is the default, unmarked');
  const facts = claims => datedFacts(claims, { P569: 'born', P570: 'died' });
  assert.deepEqual(facts({ P569: [c('+1452-04-15T00:00:00Z', 11, JUL), c('+1452-04-14T00:00:00Z', 11, JUL)] }),
    { facts: { born: '1452-04-15' }, fp: {}, fc: [], fcal: ['born'], fd: { born: [['1452-04-14', 11]] } }, 'two normal values, none preferred: disputed');
  assert.equal(facts({ P569: [c('+1452-04-15T00:00:00Z', 11, GRE, 'preferred'), c('+1452-04-14T00:00:00Z', 11)] }).fd, undefined, 'a preferred value settles it');
  assert.equal(facts({ P569: [c('+1452-04-15T00:00:00Z', 11), c('+1452-00-00T00:00:00Z', 9)] }).fd, undefined, 'the same year, less precise: no dispute');
  assert.equal(facts({ P569: [c('+1500-00-00T00:00:00Z', 7), c('+1452-04-15T00:00:00Z', 11)] }).fd, undefined, 'a year within the century given: no dispute');
  assert.equal(facts({ P569: [c('+1452-04-15T00:00:00Z', 11), { ...c('+1460-00-00T00:00:00Z', 9), rank: 'deprecated' }] }).fd, undefined, 'a deprecated value is never a dispute');
  assert.deepEqual(facts({ P570: [c('+1519-05-02T00:00:00Z', 11, JUL, 'preferred'), c('+1519-05-03T00:00:00Z', 11, JUL, 'preferred'), c('+1520-00-00T00:00:00Z', 9)] }).fd, { died: [['1519-05-03', 11]] }, 'among the preferred only');
  // Shown: the calendar beside the date, and every value of a disputed one (dates.mjs and the page, the same answers).
  const page = pageFmtDate(), src = text('encyclopedia/index.html'), at = src.indexOf('const factText = ');
  assert.ok(at >= 0, 'encyclopedia/index.html defines factText');
  const pageFact = vm.runInNewContext(`(${src.slice(at + 'const factText = '.length, at + src.slice(at).search(/\r?\n\};/)).trim()}\n})`, { fmtDate: page });
  for (const [args, want] of [[['-0356-07-20', undefined, false, 'julian'], '20 July 356 BC (Julian calendar)'], [['1500', 7, false, 'julian'], '15th century (Julian calendar)'], [['1952-02-06', undefined, false, undefined], '6 February 1952']]) {
    assert.equal(formatDate(...args), want); assert.equal(page(...args), want);
  }
  const rec = { facts: { born: '1452-04-15' }, fcal: ['born'], fd: { born: [['1452-04-14', 11]] } };
  assert.equal(factText(rec, 'born'), '15 April 1452 or 14 April 1452 (Julian calendar; Wikidata gives both)');
  assert.equal(pageFact(rec, 'born'), factText(rec, 'born'));
  assert.equal(factText({ facts: { died: '1945' }, fp: {} }, 'died'), '1945');
  assert.match(src, /esc\(factText\(e, f\)\)/, 'the entry\'s facts are written by factText');
  // The builder keeps them on the record.
  // The record's claims, with the floruit (P1317) only where beliefs.mjs floruitClaim keeps it (4 December 2026).
  assert.match(text('lake/scripts/build.mjs'), /const \{ facts, fp, fc, fcal = \[\], fd = \{\} \} = datedFacts\(\{ \.\.\.e\.claims, P1317: fl \? \[fl\] : undefined \}, PROPS\);/);
  assert.match(text('lake/scripts/build.mjs'), /\.\.\.\(fcal\.length \? \{ fcal \} : \{\}\), \.\.\.\(Object\.keys\(fd\)\.length \? \{ fd \} : \{\}\)/);
});
// The second reviewer (17 November 2026, X2): each other value keeps its own calendar. The October Revolution's 25
// October 1917 (Julian) and 7 November 1917 (Gregorian) are one day, so no dispute; two values that are different
// days in different calendars each say which calendar they are in, on the page as in dates.mjs.
test('dates: a second value in the other calendar keeps its calendar, and the same day in both is no dispute', async () => {
  const { factText } = await import('../lake/scripts/dates.mjs');
  const JUL = 'http://www.wikidata.org/entity/Q1985786', GRE = 'http://www.wikidata.org/entity/Q1985727';
  const c = (time, precision, calendarmodel = GRE, rank = 'normal') => ({ rank, mainsnak: { datavalue: { value: { time, precision, calendarmodel } } } });
  const facts = claims => datedFacts(claims, { P585: 'date', P569: 'born' });
  const src = text('encyclopedia/index.html'), at = src.indexOf('const factText = ');
  const pageFact = vm.runInNewContext(`(${src.slice(at + 'const factText = '.length, at + src.slice(at).search(/\r?\n\};/)).trim()}\n})`, { fmtDate: pageFmtDate() });
  const both = (rec, f, want) => { assert.equal(factText(rec, f), want); assert.equal(pageFact(rec, f), want, 'the page gives the same'); };
  // The same day, in either order: one date, its own calendar named.
  const oct = facts({ P585: [c('+1917-10-25T00:00:00Z', 11, JUL), c('+1917-11-07T00:00:00Z', 11, GRE)] });
  assert.deepEqual(oct, { facts: { date: '1917-10-25' }, fp: {}, fc: [], fcal: ['date'] }, 'Julian first: the same day');
  both(oct, 'date', '25 October 1917 (Julian calendar)');
  const nov = facts({ P585: [c('+1917-11-07T00:00:00Z', 11, GRE), c('+1917-10-25T00:00:00Z', 11, JUL)] });
  assert.deepEqual(nov, { facts: { date: '1917-11-07' }, fp: {}, fc: [] }, 'Gregorian first: the same day');
  both(nov, 'date', '7 November 1917');
  assert.equal(facts({ P585: [c('+1917-10-25T00:00:00Z', 11, JUL), c('+1917-11-00T00:00:00Z', 10, GRE)] }).fd, undefined, 'the month that day falls in, in the other calendar');
  assert.equal(facts({ P569: [c('-0356-07-20T00:00:00Z', 11, JUL), c('-0356-07-15T00:00:00Z', 11, GRE)] }).fd, undefined, 'a day BC, the same in both (five days apart then)');
  // Different days in different calendars: each value says its calendar.
  const jg = facts({ P569: [c('+1452-04-15T00:00:00Z', 11, JUL), c('+1452-04-14T00:00:00Z', 11, GRE)] });
  assert.deepEqual(jg.fd, { born: [['1452-04-14', 11, 'gregorian']] });
  both(jg, 'born', '15 April 1452 (Julian calendar) or 14 April 1452 (Gregorian calendar); Wikidata gives both');
  const gj = facts({ P569: [c('+1452-04-24T00:00:00Z', 11, GRE), c('+1452-04-15T00:00:00Z', 11, JUL), c('+1452-04-20T00:00:00Z', 11, JUL)] });
  assert.deepEqual(gj.fd, { born: [['1452-04-20', 11, 'julian']] }, 'Julian 15 April 1452 is Gregorian 24 April: no dispute; Julian 20 April is');
  both(gj, 'born', '24 April 1452 (Gregorian calendar) or 20 April 1452 (Julian calendar); Wikidata gives both');
  assert.deepEqual(facts({ P569: [c('+1452-04-15T00:00:00Z', 11, JUL), c('+1452-04-15T00:00:00Z', 11, GRE)] }).fd, { born: [['1452-04-15', 11, 'gregorian']] }, 'one value written in both calendars is two days');
  // In one calendar, as before: the calendar once for them all, and no third element.
  both({ facts: { born: '1452-04-15' }, fcal: ['born'], fd: { born: [['1452-04-14', 11]] } }, 'born', '15 April 1452 or 14 April 1452 (Julian calendar; Wikidata gives both)');
});
test('committed lake, after the full build: Alexander the Great\'s birth is in the Julian calendar, and every disputed date differs', t => {
  if (!afterFullBuild(t)) return;
  assert.ok((lakeRecords().get('Q8409')?.fcal || []).includes('born'), 'Alexander the Great: born in the Julian calendar (Wikidata, read 16 November 2026)');
  for (const r of lakeRecords().values()) {
    for (const f of r.fcal || []) assert.ok(r.facts[f], `${r.q}: fcal ${f} is a fact`);
    for (const [f, alts] of Object.entries(r.fd || {})) { assert.ok(r.facts[f] && alts.length, `${r.q}: fd ${f}`); for (const [v, , k] of alts) assert.ok(v !== r.facts[f] || k, `${r.q} ${f}: the same value, unless in the other calendar`); }
  }
});

// S0 (16 November 2026): Sparta (Q5690) was typed a topic: Wikidata makes it a polis (Q148837) and an ancient city
// (Q15661340), neither among the place types, and it has no capital (P36). The type rules live in lake/scripts/types.mjs.
// Since 21 November 2026 a polis is a polity, a state that no longer exists (the four new types, below); an ancient city
// that is neither a polis nor a city-state, nor an archaeological site, stays a place.
// A dated statement as Wikidata gives one (a year, normal rank): what a date sign needs to count (typeOf's dated).
const STATED = { rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { time: '+1900-00-00T00:00:00Z', precision: 9 } } } };
test('types: a polis is a polity, and an ancient city a place (Sparta)', async () => {
  const { typeOf, PLACE } = await import('../lake/scripts/types.mjs');
  const e = (label, p31, more = {}) => ({ labels: { en: { value: label } }, claims: { P31: p31.map(id => ({ mainsnak: { datavalue: { value: { id } } } })), ...more } });
  assert.equal(typeOf(e('Sparta', ['Q15661340', 'Q148837', 'Q93342462'])), 'polity');
  assert.equal(typeOf(e('Athens', ['Q148837'])), 'polity');
  assert.equal(typeOf(e('An ancient city', ['Q15661340'])), 'place');
  assert.ok(PLACE.has('Q6256') && PLACE.has('Q148837') && PLACE.has('Q15661340'));
  // The rest as before: a person, an election, a war by its label, a party, an idea, a country, an event, a topic.
  assert.equal(typeOf(e('Niccolò Machiavelli', ['Q5'])), 'person');
  assert.equal(typeOf(e('2026 South Sudanese general election', ['Q40231'])), 'election');
  assert.equal(typeOf(e('Peloponnesian War', ['Q180684'])), 'conflict');
  assert.equal(typeOf(e('Italy', ['Q6256'])), 'place');
  assert.equal(typeOf(e('Something', [], { P585: [{}] })), 'event');
  assert.equal(typeOf(e('Something', [])), 'topic');
  assert.match(text('lake/scripts/build.mjs'), /import \{ typeOf\b[^}]*\} from '\.\/types\.mjs';/);
});
test('committed lake, after the full build: Sparta is a polity', t => {
  if (!afterTypesBuild(t)) return;
  assert.equal(lakeRecords().get('Q5690')?.type, 'polity');
});

// The organisation classes of the canon review's open points (mi-block-decisions.json, orgClasses, decided 4 December
// 2026), each label read from Wikidata that day: an entity whose only class is one of them is an organisation without a
// CANON_TYPES row (the Mecca Defence Alliance was an event, the U.S.-Japan Caucus a topic), and a treaty that is also a
// military alliance stays an event (a treaty comes first).
const ORG_CLASSES_4DEC = {
  Q1194093: 'international non-governmental organization', Q1345691: 'international financial institution',
  Q15925165: 'specialized agency of the United Nations', Q105758271: 'multilateral development bank', Q2716508: 'political international',
  Q15899789: 'principal organ of the United Nations', Q1262438: 'international court', Q137290726: 'language-based geopolitical organization',
  Q1470641: 'international parliamentary assembly', Q309118: 'politburo', Q2943071: 'congressional caucus', Q1127126: 'military alliance',
  Q15285626: 'organization established by the United Nations', Q155271: 'think tank',
};
test('types: the fourteen organisation classes of 4 December 2026 make an organisation, with no CANON_TYPES row', async () => {
  const { typeOf, ORG } = await import('../lake/scripts/types.mjs');
  const e = (id, label, p31, more = []) => ({ id, labels: { en: { value: label } }, claims: { P31: p31.map(x => ({ mainsnak: { datavalue: { value: { id: x } } } })), ...Object.fromEntries(more.map(p => [p, [STATED]])) } });
  for (const [cls, label] of Object.entries(ORG_CLASSES_4DEC)) {
    assert.ok(ORG.has(cls), `${cls} ${label} in ORG`);
    assert.equal(typeOf(e('Q1', `a body (${label})`, [cls])), 'organisation', label);
  }
  // As read on 4 December 2026: the Mecca Defence Alliance (defense pact, military alliance, multinational military
  // coalition, founded) and the U.S.-Japan Caucus (congressional caucus).
  assert.equal(typeOf(e('Q140932341', 'Mecca Defence Alliance', ['Q6944158', 'Q1127126', 'Q100906234'], ['P571', 'P585'])), 'organisation');
  assert.equal(typeOf(e('Q28154497', 'U.S.-Japan Caucus', ['Q2943071'], ['P571'])), 'organisation');
  assert.equal(typeOf(e('Q2', 'a treaty of alliance', ['Q131569', 'Q1127126'], ['P585'])), 'event', 'a treaty first');
});

// MI-12, step F3 of VM-MASTER-INDEX-CANON-REVIEW.md (fault 7), and row 10 of VM-ATLAS-TOPICS-SUGGESTIONS.md part D
// (18 November 2026). Each entity below is given the P31 classes, the dates and the capital Wikidata gave it that day
// (wbgetentities, read-only), so each line fails on the rule that typed it wrong.
test('types: the review’s corrections: schools of economics, the Nazi Party, the EU, treaties, just war theory, the non-ideas', async () => {
  const { typeOf } = await import('../lake/scripts/types.mjs');
  const e = (label, p31, more = []) => ({ labels: { en: { value: label } }, claims: { P31: p31.map(id => ({ mainsnak: { datavalue: { value: { id } } } })), ...Object.fromEntries(more.map(p => [p, [STATED]])) } });
  // Schools of economic thought (Q3048444) were topics.
  for (const l of ['Keynesian economics', 'Austrian school', 'Chicago school of economics', 'post-Keynesian economics', 'New Keynesian economics', 'Neo-Keynesian economics']) assert.equal(typeOf(e(l, ['Q3048444'])), 'idea', l);
  assert.equal(typeOf(e('classical economics', ['Q3048444', 'Q137189000'])), 'idea');
  // The Nazi Party: a political party in Germany, a defunct party, a state party; none was a party class.
  assert.equal(typeOf(e('Nazi Party', ['Q15811108', 'Q2023214', 'Q40482169', 'Q1469680'], ['P571'])), 'party');
  // The European Union: an international organisation before a place, though it has a capital (P36).
  assert.equal(typeOf(e('European Union', ['Q4120211', 'Q120121699', 'Q1335818', 'Q170156'], ['P36', 'P571'])), 'organisation');
  // A treaty (Q131569) was a place; it is an event, with or without its date.
  assert.equal(typeOf(e('Paris Agreement', ['Q131569', 'Q5381350', 'Q5133412'], ['P585'])), 'event');
  assert.equal(typeOf(e('Schengen Agreement', ['Q131569'], ['P585'])), 'event');
  assert.equal(typeOf(e('START II', ['Q131569'], ['P585'])), 'event');
  assert.equal(typeOf(e('A treaty with no date', ['Q131569'])), 'event');
  // "war" in a doctrine's label does not make it a conflict.
  assert.equal(typeOf(e('just war theory', ['Q117850'])), 'idea');
  // Not ideas: a label ending in "mechanism" or "magnetism", software, a group of philosophers.
  assert.equal(typeOf(e('Antikythera mechanism', ['Q220659', 'Q211586', 'Q5275'], ['P580'])), 'topic');
  assert.equal(typeOf(e('Higgs mechanism', ['Q517596'])), 'topic');
  assert.equal(typeOf(e('electromagnetism', ['Q4162444'])), 'topic');
  assert.equal(typeOf(e('AlphaFold', ['Q7397', 'Q117349473', 'Q11660'], ['P571'])), 'topic');
  assert.equal(typeOf({ id: 'Q208238', ...e('Vienna Circle', ['Q1387659'], ['P571']) }), 'organisation');
  // The atlas's row 10: the Zhou dynasty is a state as the Shang is (a polity since 21 November 2026); the partition of
  // India an event, not a war.
  assert.equal(typeOf(e('Zhou dynasty', ['Q12857432', 'Q836688', 'Q11514315'], ['P571'])), 'polity');
  assert.equal(typeOf(e('Shang dynasty', ['Q836688', 'Q12857432', 'Q11042', 'Q1292119', 'Q11514315'], ['P36', 'P571'])), 'polity');
  assert.equal(typeOf(e('partition of India', ['Q8465', 'Q518554', 'Q198'], ['P585'])), 'event');
  // Unchanged: the party named Renaissance, a war, a school of thought, an -ism, a country, a person.
  assert.equal(typeOf(e('Renaissance', ['Q7278'], ['P571'])), 'party');
  assert.equal(typeOf(e('Peloponnesian War', ['Q180684'])), 'conflict');
  assert.equal(typeOf(e('Frankfurt School', ['Q1387659'], ['P571'])), 'idea');
  assert.equal(typeOf(e('liberalism', [])), 'idea');
  assert.equal(typeOf(e('Italy', ['Q6256'], ['P36'])), 'place');
  // A country that Wikidata also makes a supranational union is no organisation: a place, and since 21 November 2026,
  // as a historical country dissolved in 1991 (P576, read 21 November 2026), a polity.
  assert.equal(typeOf(e('Soviet Union', ['Q512187', 'Q842112', 'Q3024240', 'Q3624078', 'Q1335818', 'Q7275', 'Q6256'], ['P36', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('John Mearsheimer', ['Q5'], ['P569'])), 'person');
});
// The fixer's pass (18 November 2026): the parties whose only class is a kind of party below political party (each a
// subclass of Q7278 in Wikidata that day), the Virginia school (no class at all), and entries a war word in the label
// made conflicts though their class is no war. Each is given the classes and dates Wikidata gave it that day.
test('types: every kind of party is a party; a war word does not make a protest, a sanction or a ceasefire a war', async () => {
  const { typeOf } = await import('../lake/scripts/types.mjs');
  const e = (label, p31, more = []) => ({ labels: { en: { value: label } }, claims: { P31: p31.map(id => ({ mainsnak: { datavalue: { value: { id } } } })), ...Object.fromEntries(more.map(p => [p, [STATED]])) } });
  const parties = [['Norwegian Labour Party', ['Q108564724']], ['Progressive Party', ['Q3282509']], ['Democratic Party', ['Q23702035']],
    ['Union of the Democratic Centre', ['Q6065085', 'Q388602']], ['Communist Party of Ukraine', ['Q115326462']], ['We Continue the Change', ['Q43791339', 'Q388602']],
    ['Croatian Independent Democrats', ['Q43639983']], ['European People\'s Party', ['Q24649']], ['Green Party of Canada', ['Q3778417']]];
  for (const [l, p31] of parties) assert.equal(typeOf(e(l, p31, ['P571'])), 'party', l);
  assert.equal(typeOf(e('Ottoman Liberal People\'s Party', ['Q136193351'])), 'party');
  assert.equal(typeOf({ id: 'Q3482308', ...e('Virginia school of political economy', []) }), 'idea');
  // No war: a protest and an international reaction with dates are events; a sanction, an arrest warrant, aid and a list
  // are topics; a ceasefire with its date is an event.
  assert.equal(typeOf(e('protests against the 2026 Iran war', ['Q273120'], ['P580'])), 'event');
  assert.equal(typeOf(e('Gaza war protests', ['Q175331', 'Q273120'], ['P585', 'P580'])), 'event');
  assert.equal(typeOf(e('international reactions to the Gaza war', ['Q100886746'], ['P585', 'P580'])), 'event');
  assert.equal(typeOf(e('Twelve-Day War ceasefire', ['Q208383'], ['P585'])), 'event');
  assert.equal(typeOf(e('international sanctions during the Russo-Ukrainian war', ['Q2061202'])), 'topic');
  assert.equal(typeOf(e('International Criminal Court arrest warrants for Israel–Hamas war figures', ['Q584041'])), 'topic');
  assert.equal(typeOf(e('Humanitarian aid during the Gaza war', ['Q826745'])), 'topic');
  assert.equal(typeOf(e('list of attacks in Iraq during Iraq War and after', ['Q13406463'])), 'topic');
  // Unchanged: a massacre, a coup and an invasion are still conflicts by the word in their label.
  assert.equal(typeOf(e('Srebrenica massacre', ['Q135010', 'Q173462', 'Q41397', 'Q3199915'], ['P580'])), 'conflict');
  assert.equal(typeOf(e('2023 Gabon coup d\'état', ['Q3449092'], ['P585'])), 'conflict');
  assert.equal(typeOf(e('2003 invasion of Iraq', ['Q467011'], ['P580'])), 'conflict');
  // A parliamentary group and a political movement are not parties.
  assert.equal(typeOf(e('A parliamentary group', ['Q36378425'])), 'topic');
});

// MI-12, MI-13 and MI-07 (21 November 2026): the types Polity, Period, Site and Series (VM-ATLAS-TOPICS-SUGGESTIONS.md
// part D and question 3 of part E; PRP-SCHOLAR-USP-DESIGN.md 7.1). Each entity is given the P31 classes and the signs
// Wikidata gave it on 21 November 2026 (wbgetentities, read-only), so each line fails on the rule that types it.
test('types: a state that no longer exists is a polity; a country, a city lived in today and a region stay places', async () => {
  const { typeOf } = await import('../lake/scripts/types.mjs');
  const e = (label, p31, more = []) => ({ labels: { en: { value: label } }, claims: { P31: p31.map(id => ({ mainsnak: { datavalue: { value: { id } } } })), ...Object.fromEntries(more.map(p => [p, [STATED]])) } });
  // The owner's examples of a polity: dynasties, empires, ancient Egypt, a city republic.
  assert.equal(typeOf(e('Zhou dynasty', ['Q12857432', 'Q836688', 'Q11514315'], ['P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Shang dynasty', ['Q836688', 'Q12857432', 'Q11042', 'Q1292119', 'Q11514315'], ['P36', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Achaemenid Empire', ['Q3024240', 'Q11514315'], ['P36', 'P580', 'P582', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('ancient Egypt', ['Q28171280', 'Q3502482', 'Q3024240', 'Q1620908'], ['P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Neo-Assyrian Empire', ['Q3024240', 'Q11514315', 'Q1292119', 'Q48349'], ['P36', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Republic of Florence', ['Q3624078', 'Q3024240'], ['P36', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Inca Empire', ['Q3024240'], ['P36', 'P580', 'P582', 'P571', 'P576'])), 'polity');
  // A dynasty that is also a historical period is a polity (a state before a period); so is a sovereign state that is
  // also a historical country (Ming, the Soviet Union), and a city-state that is also an archaeological site.
  assert.equal(typeOf(e('Ming dynasty', ['Q50068795', 'Q3624078', 'Q11042', 'Q11514315', 'Q1292119'], ['P36', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Classical Athens', ['Q148837', 'Q839954', 'Q133442', 'Q102202066'], ['P36', 'P571'])), 'polity');
  assert.equal(typeOf(e('Kingdom of Pergamon', ['Q3932025'], ['P36', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Latvian Soviet Socialist Republic', ['Q236036'], ['P36', 'P571', 'P576'])), 'polity');
  // A colony, a confederation, an empire or a republic with a date it was dissolved (P576): a polity.
  assert.equal(typeOf(e('Italian Libya', ['Q133156'], ['P36', 'P571', 'P576', 'P582'])), 'polity');
  assert.equal(typeOf(e('Crown Colony of Malta', ['Q1351282'], ['P36', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Confederation of the Rhine', ['Q170156'], ['P36', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('British Empire', ['Q1790360', 'Q1620908'], ['P36', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Independent Albania', ['Q7270'], ['P36', 'P571', 'P576'])), 'polity');
  // Review D4: Wikidata records the end of a military occupation as its end time (P582), not a date of dissolution; the
  // Ukrainian occupation of Kursk Oblast (Q129167851, read 21 November 2026) has P582 May 2025 and no P576.
  assert.equal(typeOf(e('Ukrainian occupation of Kursk Oblast', ['Q188686'], ['P36', 'P580', 'P582', 'P571'])), 'polity');
  // Second review X1 (21 November 2026): a date is a sign only when Wikidata's best statement states one. A dissolution
  // stated as 'no value' or 'unknown value', or only a deprecated date, ends nothing: the record would show no date.
  const noValue = { rank: 'normal', mainsnak: { snaktype: 'novalue' } }, unknown = { rank: 'normal', mainsnak: { snaktype: 'somevalue' } };
  const deprecated = { ...STATED, rank: 'deprecated' };
  const withP = (ent, p, claims) => ({ ...ent, claims: { ...ent.claims, [p]: claims } });
  const libya = e('Italian Libya', ['Q133156'], ['P36', 'P571']), sovereign = e('A state of today', ['Q6256', 'Q3624078', 'Q3024240'], ['P36', 'P571']);
  for (const claims of [[noValue], [unknown], [deprecated], []]) {
    assert.equal(typeOf(withP(libya, 'P576', claims)), 'place', 'a colony with no stated date of dissolution stays a place');
    assert.equal(typeOf(withP(sovereign, 'P576', claims)), 'place', 'a state of today with no stated date of dissolution stays a place');
    assert.equal(typeOf(withP(e('An occupation', ['Q188686'], ['P36', 'P580', 'P571']), 'P582', claims)), 'place', 'an occupation with no stated end stays a place');
  }
  assert.equal(typeOf(withP(libya, 'P576', [deprecated, STATED])), 'polity', 'a stated date beside a deprecated one counts');
  assert.equal(typeOf(withP(sovereign, 'P576', [STATED])), 'polity', 'a historical country with a stated dissolution is a polity');
  // An end time makes no state that exists today a polity, and no territory without one.
  assert.equal(typeOf(e('India', ['Q6256', 'Q3624078', 'Q223832'], ['P36', 'P571', 'P582'])), 'place');
  // A period's end time is not a dissolution: Ottoman Palestine (Q2909425, read 21 November 2026) stays a period.
  assert.equal(typeOf(e('Ottoman Palestine', ['Q11514315', 'Q1620908', 'Q161243'], ['P580', 'P582', 'P625'])), 'period');
  // States that exist today stay places, a former dominion (India) and a colonial power (France) among them; so do a
  // territory with no date it was dissolved, a region, and a city lived in today, whatever its old classes: Rome, Venice
  // (an Italian city-state), Hong Kong (a city-state), the island of Samos (a polis), Byblos (an archaeological site).
  assert.equal(typeOf(e('France', ['Q3624078', 'Q20181813', 'Q51576574', 'Q7270', 'Q6256'], ['P36', 'P571'])), 'place');
  assert.equal(typeOf(e('India', ['Q6256', 'Q3624078', 'Q223832'], ['P36', 'P571'])), 'place');
  assert.equal(typeOf(e('Greenland', ['Q66724388', 'Q192611', 'Q112099', 'Q161243', 'Q788176'], ['P36'])), 'place');
  assert.equal(typeOf(e('Tuscany', ['Q16110'], ['P36'])), 'place');
  assert.equal(typeOf(e('Rome', ['Q902814', 'Q3685476', 'Q1200957', 'Q200250', 'Q51929311', 'Q1187811', 'Q1549591', 'Q747074', 'Q108178728', 'Q5119'], ['P571'])), 'place');
  assert.equal(typeOf(e('Venice', ['Q747074', 'Q581830', 'Q2264924', 'Q515', 'Q1549591', 'Q4115680'], ['P571'])), 'place');
  assert.equal(typeOf(e('Hong Kong', ['Q779415', 'Q515', 'Q1549591', 'Q200250', 'Q208511', 'Q161243', 'Q133442'], ['P36', 'P571'])), 'place');
  assert.equal(typeOf(e('Samos', ['Q23442', 'Q148837'], ['P36'])), 'place');
  assert.equal(typeOf(e('Byblos', ['Q486972', 'Q839954', 'Q515', 'Q133442'], ['P571'])), 'place');
  // A sovereign state or a country with no date of dissolution exists today, whatever older class Wikidata also gives it.
  assert.equal(typeOf(e('United States', ['Q3624078', 'Q1489259', 'Q6256', 'Q99541706', 'Q1520223', 'Q5035794'], ['P36', 'P571'])), 'place');
  assert.equal(typeOf(e('Indonesia', ['Q3624078', 'Q11815167', 'Q1520223', 'Q112099', 'Q6256', 'Q99541706', 'Q179164'], ['P36', 'P571'])), 'place');
  assert.equal(typeOf(e('Georgia', ['Q6256', 'Q3624078', 'Q179164', 'Q7270', 'Q4209223', 'Q236036', 'Q140892892'], ['P36', 'P571'])), 'place');
  assert.equal(typeOf(e('Liechtenstein', ['Q3624078', 'Q208500', 'Q179164', 'Q136361597', 'Q26879769', 'Q244381', 'Q6256'], ['P36', 'P571'])), 'place');
  assert.equal(typeOf(e('Monaco', ['Q3624078', 'Q179164', 'Q208500', 'Q133442', 'Q902814', 'Q6256'], ['P36', 'P571'])), 'place');
  assert.equal(typeOf(e('Vatican City', ['Q133442', 'Q171441', 'Q123480', 'Q6256', 'Q3624078'], ['P36', 'P571'])), 'place');
  // A family dynasty is no state (the Ptolemaic dynasty; its kingdom is the polity).
  assert.notEqual(typeOf(e('Ptolemaic dynasty', ['Q164950'], ['P580', 'P582', 'P571', 'P576'])), 'polity');
  assert.equal(typeOf(e('Ptolemaic Kingdom', ['Q3932025'], ['P36', 'P571', 'P576'])), 'polity');
});
test('types: a named span of history is a period; a movement, a war, a revolution and a party stay what they are', async () => {
  const { typeOf } = await import('../lake/scripts/types.mjs');
  const e = (label, p31, more = []) => ({ labels: { en: { value: label } }, claims: { P31: p31.map(id => ({ mainsnak: { datavalue: { value: { id } } } })), ...Object.fromEntries(more.map(p => [p, [STATED]])) } });
  assert.equal(typeOf(e('Migration Period', ['Q11514315', 'Q177626'], ['P580', 'P582'])), 'period');
  assert.equal(typeOf(e('Iron Age', ['Q15401633'], ['P580'])), 'period');
  assert.equal(typeOf(e('Bronze Age', ['Q15401699'], ['P580', 'P582'])), 'period');
  assert.equal(typeOf(e('Middle Ages', ['Q17522177', 'Q11514315'], ['P580', 'P582'])), 'period');
  assert.equal(typeOf(e('Industrial Revolution', ['Q11514315'], ['P580', 'P582'])), 'period');
  assert.equal(typeOf(e('Late Period of ancient Egypt', ['Q816829'], ['P580', 'P582'])), 'period');
  assert.equal(typeOf(e('Islamic Golden Age', ['Q186081', 'Q238526'], ['P580', 'P582'])), 'period');
  assert.equal(typeOf(e('Middle kingdoms of India', ['Q11514315'])), 'period');
  // A movement that Wikidata also classes as a period is a period; one it does not stays an idea (the Renaissance and
  // the Age of Enlightenment are a cultural movement in Wikidata, not a period).
  assert.equal(typeOf(e('High Renaissance', ['Q968159', 'Q32880', 'Q11514315', 'Q1292119'], ['P580', 'P582'])), 'period');
  assert.equal(typeOf(e('Renaissance', ['Q968159', 'Q2198855'], ['P580', 'P582'])), 'idea');
  assert.equal(typeOf(e('Age of Enlightenment', ['Q2198855'], ['P580', 'P582'])), 'idea');
  assert.equal(typeOf(e('Renaissance', ['Q7278'], ['P571'])), 'party');
  // A war Wikidata also calls a period stays a war, by its class or, as VM holds the Cold War, by its label.
  assert.equal(typeOf(e('World War II', ['Q103495', 'Q11514315'], ['P580', 'P582'])), 'conflict');
  assert.equal(typeOf(e('Cold War', ['Q4176199', 'Q1469686', 'Q864113', 'Q11514315'], ['P585', 'P580', 'P582'])), 'conflict');
  assert.equal(typeOf(e('Colombian conflict', ['Q124734', 'Q11514315'], ['P580'])), 'conflict');
  // A revolution or a historical event Wikidata also calls a period stays an event; an age of the Earth is no period.
  assert.equal(typeOf(e('French Revolution', ['Q13418847', 'Q10931', 'Q11514315'], ['P580', 'P582'])), 'event');
  assert.equal(typeOf(e('age of the Earth', ['Q186081', 'Q100343219'], ['P580'])), 'event');
  // A year's events in a country are a series, not a period.
  assert.equal(typeOf(e('2006 in Iceland', ['Q18340514'], ['P585'])), 'series');
});
test('types: an archaeological site, a monument or a historic building is a site; an institution in a building is not', async () => {
  const { typeOf } = await import('../lake/scripts/types.mjs');
  const e = (label, p31, more = []) => ({ labels: { en: { value: label } }, claims: { P31: p31.map(id => ({ mainsnak: { datavalue: { value: { id } } } })), ...Object.fromEntries(more.map(p => [p, [STATED]])) } });
  assert.equal(typeOf(e('Great Pyramid of Giza', ['Q4363262', 'Q839954', 'Q66108498', 'Q175582', 'Q381885'], ['P625', 'P571'])), 'site');
  assert.equal(typeOf(e('Pyramid of Djoser', ['Q1456099', 'Q839954', 'Q175582'], ['P625', 'P571'])), 'site');
  assert.equal(typeOf(e('Pantheon', ['Q867143', 'Q21752084', 'Q120560', 'Q96376684', 'Q14752696', 'Q92755865', 'Q3867560', 'Q112132548', 'Q112132522'], ['P625', 'P571'])), 'site');
  assert.equal(typeOf(e('Hagia Sophia', ['Q32815', 'Q33506', 'Q96371632', 'Q96440023', 'Q811979', 'Q35112127', 'Q16970', 'Q97588309'], ['P576', 'P625', 'P571'])), 'site');
  assert.equal(typeOf(e('Uraniborg', ['Q1254933', 'Q16560', 'Q3395377', 'Q1497375', 'Q19860854'], ['P625', 'P571'])), 'site');
  assert.equal(typeOf(e('Stonehenge', ['Q935773', 'Q4989906', 'Q839954', 'Q16735822', 'Q1035294'], ['P571', 'P576', 'P625'])), 'site');
  // An ancient city that is an archaeological site and no polis or city-state is a site (a site that is also a city).
  assert.equal(typeOf(e('Pompeii', ['Q839954', 'Q15661340'], ['P571', 'P625'])), 'site');
  assert.equal(typeOf(e('Ur', ['Q15661340', 'Q839954'], ['P571', 'P576', 'P625'])), 'site');
  // A city lived in today stays a place, though Wikidata also makes it a tell (Jericho) or an archaeological site.
  assert.equal(typeOf(e('Jericho', ['Q515', 'Q755017'], ['P571', 'P625'])), 'place');
  // A museum, a university, a college building and an artefact are not sites.
  assert.equal(typeOf(e('British Museum', ['Q17431399', 'Q3343298', 'Q207694', 'Q33506', 'Q708676'], ['P625', 'P571'])), 'topic');
  assert.equal(typeOf(e('Sorbonne', ['Q1244442', 'Q38723'], ['P625', 'P571'])), 'topic');
  assert.equal(typeOf(e('Trinity College', ['Q1055028', 'Q1244442', 'Q19844914', 'Q2385804', 'Q2467461', 'Q3918', 'Q708676'], ['P625', 'P571'])), 'topic');
  assert.equal(typeOf(e('Antikythera mechanism', ['Q220659', 'Q211586', 'Q5275'], ['P580'])), 'topic');
  // A battle at a historic site stays a war.
  assert.equal(typeOf(e('Battle of Batina', ['Q178561', 'Q1081138'], ['P580', 'P582', 'P625'])), 'conflict');
});
test('types: an entry that is only a grouping of others is a series; a war that has battles stays a war', async () => {
  const { typeOf } = await import('../lake/scripts/types.mjs');
  const e = (label, p31, more = []) => ({ labels: { en: { value: label } }, claims: { P31: p31.map(id => ({ mainsnak: { datavalue: { value: { id } } } })), ...Object.fromEntries(more.map(p => [p, [STATED]])) } });
  assert.equal(typeOf(e('Balkan Wars', ['Q104212151'], ['P580', 'P582', 'P527'])), 'series');
  assert.equal(typeOf(e('Italian Wars of 1499–1504', ['Q104212151'], ['P580', 'P582'])), 'series');
  assert.equal(typeOf(e('Wars of Alexander the Great', ['Q130525743', 'Q104212151'], ['P580', 'P582', 'P527'])), 'series');
  assert.equal(typeOf(e('2006 in Iceland', ['Q18340514'], ['P585'])), 'series');
  // A war Wikidata also classes as a war or a civil war, or that VM holds as a war by its label, stays a war.
  assert.equal(typeOf(e('Napoleonic Wars', ['Q104212151', 'Q198'], ['P580', 'P582', 'P527'])), 'conflict');
  assert.equal(typeOf(e('Punic Wars', ['Q104212151', 'Q198'], ['P580', 'P582', 'P527'])), 'conflict');
  assert.equal(typeOf(e('Myanmar conflict', ['Q8465', 'Q104212151'], ['P580'])), 'conflict');
  assert.equal(typeOf(e('War in the Sahel', ['Q104212151'], ['P580', 'P527'])), 'conflict');
  // An entry with a class of its own besides the grouping is not only a grouping: a protest, an ethnic conflict, a written
  // work.
  assert.equal(typeOf(e('2011–2012 Iranian protests', ['Q18340514', 'Q273120'], ['P580', 'P582', 'P585'])), 'event');
  assert.equal(typeOf(e('Yugoslav Wars', ['Q104212151', 'Q766875'], ['P580', 'P582', 'P527'])), 'event');
  assert.equal(typeOf(e('Hippocratic Corpus', ['Q47461344', 'Q17518870'])), 'topic');
});
test('types: every type typeOf gives has a name a reader sees, and the build takes the names from the rules', async () => {
  const { TYPES, TYPE_NAMES } = await import('../lake/scripts/types.mjs');
  assert.deepEqual([...TYPES].sort(), ['conflict', 'election', 'event', 'idea', 'organisation', 'party', 'period', 'person', 'place', 'polity', 'series', 'site', 'topic']);
  for (const t of TYPES) assert.ok(TYPE_NAMES[t], t);
  assert.deepEqual(Object.keys(TYPE_NAMES).sort(), [...TYPES].sort());
  assert.equal(TYPE_NAMES.polity, 'Polity'); assert.equal(TYPE_NAMES.period, 'Period'); assert.equal(TYPE_NAMES.site, 'Site'); assert.equal(TYPE_NAMES.series, 'Series');
  // No other type is renamed.
  assert.equal(TYPE_NAMES.place, 'Place or state'); assert.equal(TYPE_NAMES.idea, 'Idea or school of thought'); assert.equal(TYPE_NAMES.conflict, 'War or conflict');
  const build = text('lake/scripts/build.mjs');
  assert.match(build, /import \{ typeOf, TYPE_NAMES \} from '\.\/types\.mjs';/);
  assert.doesNotMatch(build, /const TYPE_NAMES =/);
});
// Review R3 (21 November 2026): the title says what the body checks. That no person, party or election can move is held
// at its cause, typeOf's order (the next test); here the data is checked for a person's or an election's signs.
test('committed lake, after the first full build with the four types: the owner’s polities, each new type held, and no entry of the four with a person’s or an election’s signs', t => {
  if (!afterTypesBuild(t)) return;
  const recs = lakeRecords();
  // The Zhou and Shang dynasties, the Achaemenid Empire, ancient Egypt, the Neo-Assyrian Empire, the Republic of Florence
  // and the Inca Empire are polities; France and India places; the Renaissance party a party.
  const want = { Q35216: 'polity', Q128938: 'polity', Q389688: 'polity', Q11768: 'polity', Q10914393: 'polity', Q148540: 'polity', Q28573: 'polity',
    Q142: 'place', Q668: 'place', Q23731823: 'party', Q8683: 'conflict', Q37200: 'site', Q165725: 'series', Q1474884: 'period' };
  for (const [q, type] of Object.entries(want)) { assert.ok(recs.has(q), `${q} is in the lake`); assert.equal(recs.get(q).type, type, `${q} ${recs.get(q).label}`); }
  const types = new Set([...recs.values()].map(r => r.type));
  for (const ty of ['polity', 'period', 'site', 'series']) assert.ok(types.has(ty), `some entry is a ${ty}`);
  // A person is typed by a birth (P569) or the class human, an election by its label: none of the four may carry either.
  const four = new Set(['polity', 'period', 'site', 'series']);
  assert.deepEqual([...recs.values()].filter(r => four.has(r.type) && (r.facts?.born || /election|referendum/i.test(r.label || ''))).map(r => `${r.q} ${r.label}`), []);
});
test('types: no rule of the four types reaches a person, an election, a party or a war, whatever other classes they carry', async () => {
  const { typeOf } = await import('../lake/scripts/types.mjs');
  const e = (label, p31, more = []) => ({ labels: { en: { value: label } }, claims: { P31: p31.map(id => ({ mainsnak: { datavalue: { value: { id } } } })), ...Object.fromEntries(more.map(p => [p, [STATED]])) } });
  // A human with a historical country's, a period's, a site's and a series' classes is still a person.
  assert.equal(typeOf(e('Someone', ['Q5', 'Q3024240', 'Q11514315', 'Q839954', 'Q20937557'], ['P569', 'P576'])), 'person');
  // An election's label wins over a polity's, a period's or a series' class.
  assert.equal(typeOf(e('1920 election', ['Q3024240', 'Q11514315', 'Q18340514'], ['P576'])), 'election');
  // A party (a defunct political party) with a state's class and a date of dissolution stays a party.
  assert.equal(typeOf(e('Some Party', ['Q7278', 'Q7275'], ['P36', 'P576'])), 'party');
  // A war (Wikidata's class) that is also a series of wars or a historical period stays a war.
  assert.equal(typeOf(e('Punic Wars', ['Q198', 'Q104212151'], ['P580', 'P582'])), 'conflict');
  assert.equal(typeOf(e('Some War', ['Q198', 'Q11514315'], ['P580', 'P582'])), 'conflict');
});
test('committed lake, after the full build: the review’s type corrections hold', t => {
  if (!afterFullBuild(t)) return;
  const recs = lakeRecords();
  const want = { Q83937: 'idea', Q203411: 'idea', Q847001: 'idea', Q271857: 'idea', Q60224: 'idea', Q936174: 'idea', Q7320: 'party', Q458: 'organisation',
    Q21707860: 'event', Q2822795: 'event', Q1187969: 'event', Q847198: 'idea', Q182324: 'topic', Q747702: 'topic', Q11406: 'topic', Q60827595: 'topic',
    Q208238: 'organisation', Q129053: 'event', Q23731823: 'party',
    // The fixer's pass: kinds of party, the Virginia school, a protest, a ceasefire and a sanction.
    Q190219: 'party', Q208242: 'party', Q691730: 'party', Q2263934: 'party', Q3482308: 'idea', Q138511807: 'event', Q135068588: 'event', Q17373979: 'topic' };
  // Each must be in the lake: an entry a later build drops is named here, not passed over.
  for (const [q, type] of Object.entries(want)) { assert.ok(recs.has(q), `${q} is in the lake`); assert.equal(recs.get(q).type, type, `${q} ${recs.get(q).label}`); }
  // No treaty is a place.
  assert.deepEqual([...recs.values()].filter(r => r.type === 'place' && /\b(treaty|agreement|accords?|convention|protocol)\b/i.test(r.desc || '')).map(r => r.label), []);
});

// S0 (16 November 2026): no death precedes a birth. Each date is read at its precision (fp; Wikidata's own reading: a
// century 1500 is 1401–1500, a millennium 2000 is 1001–2000), so a born "1400" at century precision (Giorgio Scali, died
// 1382) is no fault. Binds on the data as committed; a fault the full build brings is fixed at its builder.
test('committed lake: no death precedes a birth, each date read at its precision', () => {
  // The years a value can mean at its precision (fp: 8 a decade, 7 a century, 6 a millennium; coarser: any year).
  const yearSpan = (v, p) => {
    const y = parseInt(String(v), 10);
    if (!Number.isFinite(y)) return null;
    if (p == null || p >= 9) return [y, y];
    if (p === 8) return [Math.floor(y / 10) * 10, Math.floor(y / 10) * 10 + 9];
    const size = p === 7 ? 100 : p === 6 ? 1000 : null;
    if (!size) return [-Infinity, Infinity];
    const n = Math.floor((Math.abs(y) - 1) / size) + 1;
    return y > 0 ? [(n - 1) * size + 1, n * size] : [-(n * size), -((n - 1) * size + 1)];
  };
  assert.deepEqual(yearSpan('1400', 7), [1301, 1400]);
  assert.deepEqual(yearSpan('-0500', 7), [-500, -401]);
  assert.deepEqual(yearSpan('1560', 8), [1560, 1569]);
  // A date as the span of days it can mean, [first, last], each [year, month, day]: a month or a day fills in what the
  // value gives (a year BC runs January to December too), so a death wholly before a birth is seen at a month's
  // precision as at a day's (the second reviewer, 17 November 2026, X5: born 1900-12, died 1900-01 passed).
  const daySpan = (v, p) => {
    const ys = yearSpan(v, p);
    if (!ys) return null;
    const m = String(v).match(/^-?\d+(?:-(\d\d))?(?:-(\d\d))?$/), mo = ys[0] === ys[1] && m?.[1] ? +m[1] : 0, dd = mo && m?.[2] ? +m[2] : 0;
    return [[ys[0], mo || 1, dd || 1], [ys[1], mo || 12, dd || 31]];
  };
  const before = (x, y) => x[0] !== y[0] ? x[0] < y[0] : x[1] !== y[1] ? x[1] < y[1] : x[2] < y[2];
  const diesFirst = r => { const b = daySpan(r.facts.born, r.fp?.born), d = daySpan(r.facts.died, r.fp?.died); return !!(b && d && before(d[1], b[0])); };
  const rec = (born, died, fp) => ({ facts: { born, died }, ...(fp ? { fp } : {}) });
  assert.ok(diesFirst(rec('1900-12', '1900-01')), 'a month wholly before the month of birth');
  assert.ok(diesFirst(rec('1900-12-05', '1900-12-04')) && diesFirst(rec('1901', '1900-12-31')) && diesFirst(rec('-0300-05', '-0300-04-30')));
  assert.ok(!diesFirst(rec('1900-12', '1900-12-01')) && !diesFirst(rec('1900', '1900-01')) && !diesFirst(rec('1900-06-01', '1900-06')), 'the same month, or a year that holds it: no fault');
  assert.ok(!diesFirst(rec('1400', '1382-01-01', { born: 7 })), 'Giorgio Scali: a century read at its precision');
  const bad = [];
  let both = 0;
  for (const r of lakeRecords().values()) {
    if (!r.facts.born || !r.facts.died) continue;
    both++;
    if (diesFirst(r)) bad.push(`${r.q} ${r.label}: born ${r.facts.born}${r.fp?.born ? ` (p${r.fp.born})` : ''}, died ${r.facts.died}${r.fp?.died ? ` (p${r.fp.died})` : ''}`);
  }
  assert.ok(both > 1000, `records with both dates: ${both}`);
  assert.deepEqual(bad, []);
});
// The second reader (F2, 16 November 2026): Moses's preferred birth date is -2000 at millennium precision (6), and the
// tag read its year as "20th century BC", a century Wikidata does not give; 13 records had tags such as "660000th
// century BC" (the Chicxulub crater, Lucy). A date coarser than a century gives no Century tag.
test('dates: a Century tag only from a date at least as precise as a century', () => {
  const claim = (time, precision) => ({ rank: 'preferred', ...wd(time, precision) });
  assert.equal(centuryTag(claim('-2000-00-00T00:00:00Z', 6)), null, 'Moses: the 2nd millennium BC is no century');
  assert.equal(centuryTag(claim('-66000000-00-00T00:00:00Z', 3)), null, 'the Chicxulub crater');
  assert.equal(centuryTag(claim('+1500-00-00T00:00:00Z', 7)), 'Century:15th century');
  assert.equal(centuryTag(claim('-0356-07-20T00:00:00Z', 11)), 'Century:4th century BC');
  assert.equal(centuryTag(claim('+1901-05-02T00:00:00Z', 11)), 'Century:20th century');
  assert.equal(centuryTag(null), null);
});
test('committed lake: no Century tag comes from a date coarser than a century', t => {
  // A tag the record says comes from the floruit (beliefs.mjs; its note in `tn`) is held to the floruit's own precision:
  // Hengist, born in the first millennium and known to have been active in the 5th century, is of the 5th (15 December 2026).
  const byFloruit = (r, x) => /^Wikidata, floruit \(P1317\)/.test(r.tn?.[x] || '') && !!r.facts.floruit && (r.fp?.floruit ?? 9) >= 7;
  const fromCoarse = r => { const k = ['born', 'date', 'start', 'founded'].find(f => r.facts[f]); return k && (r.fp?.[k] ?? 9) < 7 && r.tags.some(x => x.startsWith('Century:') && !byFloruit(r, x)); };
  const hengist = { facts: { born: '0400', floruit: '0401' }, fp: { born: 6, floruit: 7 }, tags: ['Century:5th century'], tn: { 'Century:5th century': 'Wikidata, floruit (P1317): the years' } };
  assert.ok(!fromCoarse(hengist), 'a floruit at a century gives its century');
  assert.ok(fromCoarse({ ...hengist, tn: {} }) && fromCoarse({ ...hengist, fp: { born: 6, floruit: 6 } }), 'a millennium gives none, by birth or by floruit');
  // Moses, made again by the Bibliotheca run of 16 November, binds now; every record from the next full build.
  assert.equal(fromCoarse(lakeRecords().get('Q9077')), false, 'Moses');
  if (!afterFullBuild(t)) return;
  assert.deepEqual([...lakeRecords().values()].filter(fromCoarse).map(r => `${r.q} ${r.label}`), []);
});
// Elections whose label year is more than a year from Wikidata's own date for them, each checked on Wikidata (16
// November 2026); they stay listed until Wikidata is corrected.
const ELECTION_DATES_WIKIDATA_HAS = {
  Q139761779: 'the 2026 Slovak referendum: Wikidata’s only P585 is the year 0202 (a typo)',
  Q15984054: 'the 1911 Croatian parliamentary election: Wikidata’s only P585 is 2015-12-17',
  Q17087354: 'the 1935 Salvadoran presidential election: Wikidata’s only P585 is 1939-01-15',
  Q16949505: 'the October 2013 Australian Labor Party leadership election: Wikidata’s only P585 is 2010-10-13',
  Q116998636: 'the Berlin 2030 climate referendum: its label names the target year; the vote was on 2023-03-26',
};
test('committed lake: an election’s label year is within a year of its date', t => {
  for (const why of Object.values(ELECTION_DATES_WIKIDATA_HAS)) assert.ok(why.length > 20);
  if (!afterFullBuild(t)) return;
  const bad = [];
  for (const r of lakeRecords().values()) {
    if (r.type !== 'election' || r.q in ELECTION_DATES_WIKIDATA_HAS || !r.facts.date || (r.fp?.date ?? 9) < 9) continue;
    const years = (r.label.match(/\b(1[89]\d\d|20\d\d)\b/g) || []).map(Number), y = yearIn(r.facts.date);
    if (years.length && !years.some(x => Math.abs(x - y) <= 1)) bad.push(`${r.q} ${r.label}: ${r.facts.date}`);
  }
  assert.deepEqual(bad, []);
});

// ---- Fix 3. No related name is a bare QID (sweep 3a): Donald Trump was "Q22686" in 54 Participants lists, where a
// label batch had come back with an error.
test('resolve: a batch that comes back with an error is split and asked again; a name falls back to the last build’s label', async () => {
  const asked = [], warned = [];
  const ids = Array.from({ length: 120 }, (_, i) => `Q${i + 1}`);
  ids.splice(77, 0, 'Q0');
  const got = await resolveFns.getBatched(ids, async batch => { asked.push(batch.length); return batch.includes('Q0') ? { error: { code: 'no-such-entity' } } : { entities: Object.fromEntries(batch.map(q => [q, { id: q, labels: { en: { value: `name of ${q}` } } }])) }; }, { warn: m => warned.push(m) });
  assert.deepEqual(Object.keys(got).sort(), ids.filter(q => q !== 'Q0').sort(), 'every other ID answered');
  assert.equal(warned.length, 1, 'the bad ID alone left out, with a warning');
  assert.match(warned[0], /Q0 \(no-such-entity\)/);
  assert.ok(Math.max(...asked) === 50, 'batches of fifty');
  await assert.rejects(resolveFns.getBatched(['Q1'], async () => { throw new Error('HTTP failure'); }), /HTTP failure/, 'a network failure is no bad ID: the build stops');
  assert.equal(resolveFns.nameOf('Q22686', { fetched: new Map(), committed: new Map([['Q22686', 'Donald Trump']]) }), 'Donald Trump');
  assert.equal(resolveFns.nameOf('Q22686', { fetched: new Map([['Q22686', 'Donald Trump']]) }), 'Donald Trump');
  assert.equal(resolveFns.nameOf('Q9', { fetched: new Map([['Q9', 'Q9']]) }), 'Q9', 'nothing else to say');
});
test('committed lake: no related name is a bare QID where that QID has a labelled entry', t => {
  if (!afterFullBuild(t)) return;
  const all = lakeRecords(), bad = [];
  for (const r of all.values()) for (const [rel, list] of Object.entries(r.rel || {})) for (const [q, l] of list) if (resolveFns.isQid(l) && all.get(q)?.label && !resolveFns.isQid(all.get(q).label)) bad.push(`${r.q} ${rel}: ${q}`);
  assert.deepEqual(bad.slice(0, 20), [], `${bad.length} bare QIDs`);
});

// ---- Fix 4. A summary is the article's own (sweep 4c, 5b): 88 were another article's (a redirect's target), 11 a
// disambiguation page's.
test('resolve: a summary is the article’s own: not a redirect’s target, not a disambiguation page', () => {
  assert.deepEqual(resolveFns.summaryFor({ title: 'First Phase Offensive', badges: ['Q70893996'] }, 'The Korean War was an armed conflict …'), { summary: '', ns: 'redirect' });
  assert.deepEqual(resolveFns.summaryFor({ title: 'Battle of Livno', badges: [] }, 'Battle of Livno is the name of several battles fought near Livno'), { summary: '', ns: 'disambiguation' });
  assert.deepEqual(resolveFns.summaryFor({ title: 'Ivar Lykke' }, 'Ivar Lykke may refer to:'), { summary: '', ns: 'disambiguation' });
  assert.deepEqual(resolveFns.summaryFor({ title: 'Hegel' }, 'Georg Wilhelm Friedrich Hegel was a German philosopher.'), { summary: 'Georg Wilhelm Friedrich Hegel was a German philosopher.' });
  const celsius = 'The degree Celsius is the unit of temperature on the Celsius scale. The degree Celsius can refer to a specific point on the scale.';
  assert.deepEqual(resolveFns.summaryFor({ title: 'Degree Celsius' }, celsius), { summary: celsius }, 'an article whose lead says a term “can refer to” one of its senses keeps its summary');
  assert.deepEqual(resolveFns.summaryFor({ title: 'X' }, undefined), { summary: '', ns: 'unfetched' });
  assert.deepEqual(resolveFns.summaryFor({ title: 'X' }, ''), { summary: '', ns: 'empty' });
  assert.deepEqual(resolveFns.summaryFor(undefined, 'text'), { summary: '' }, 'no article, no summary, nothing to explain');
  // Wikipedia's REST answer: another article's title (a redirect followed) or a disambiguation page is cached as none.
  assert.equal(resolveFns.restSummary({ type: 'standard', titles: { canonical: 'Korean_War', normalized: 'Korean War' }, extract: 'The Korean War …' }, 'First Phase Offensive'), '');
  assert.equal(resolveFns.restSummary({ type: 'disambiguation', titles: { canonical: 'David_Einhorn' }, extract: 'David Einhorn may refer to' }, 'David Einhorn'), '');
  assert.equal(resolveFns.restSummary({ type: 'standard', titles: { canonical: 'Pyrrhus_of_Epirus', normalized: 'Pyrrhus of Epirus' }, extract: 'Pyrrhus was …' }, 'Pyrrhus of Epirus'), 'Pyrrhus was …');
  assert.doesNotMatch(text('lake/scripts/build.mjs'), /\}\?redirect=true`/, 'no summary request follows a redirect to another article');
  // The second reader (F3): an "intentional sitelink to redirect" (Q70894304) often leads to an article on the same
  // subject (Sicily (island), the Persian Empire), so the page's note says only what is so: no article of its own.
  const note = constant('encyclopedia/index.html', 'NO_SUMMARY').redirect;
  assert.match(note, /no article of its own under this title/);
  assert.doesNotMatch(note, /would not be this entry/);
});
test('committed lake: no summary lists namesakes, and First Phase Offensive has none of the Korean War’s', t => {
  if (!afterFullBuild(t)) return;
  const all = lakeRecords();
  const bad = [...all.values()].filter(r => resolveFns.DISAMBIGUATION_TEXT.test(r.summary || '')).map(r => `${r.q} ${r.label}`);
  assert.deepEqual(bad, []);
  for (const q of ['Q15932430', 'Q906313', 'Q112034457', 'Q703203']) if (all.has(q)) assert.ok(!all.get(q).summary || all.get(q).ns !== 'redirect', q);
  assert.equal(all.get('Q15932430')?.summary || '', '', 'First Phase Offensive');
});

// ---- Fix 5. --only recounts only what its list can show (sweep 2b): 1,139 records made before `n` have a total over
// their places; a run of an adapter that names a place twice would have counted the rest twice.
test('recount: a record made without n whose total exceeds its places is refused by a run that cannot tell whose they are', () => {
  const old = { q: 'Q183297', label: 'İsmet İnönü', mentions: [{ m: 'retrospective', u: 'a' }, { m: 'neo-classic', u: 'b' }], total: 5 };
  const own = new Set(['retrospective']), mine = [{ module: 'retrospective', url: 'a' }, { module: 'retrospective', url: 'a' }];
  assert.throws(() => recount(old, own, mine, old.mentions, { adapters: new Set(['retrospective']) }), e => e.record === 'Q183297' && /İsmet İnönü: total 5 over 2 places and no n/.test(e.message));
  assert.equal(canRecount(old, new Set(['retrospective']), mine), false);
  // A run whose adapter gives each place once (Bibliotheca) can: the list shows its share in full.
  const book = [{ module: 'neo-classic', url: 'b' }];
  assert.equal(canRecount(old, new Set(['bibliotheca']), book), true);
  assert.equal(recount(old, new Set(['neo-classic']), book, old.mentions, { adapters: new Set(['bibliotheca']) }).total, 5);
  assert.equal(canRecount(old, new Set(['bibliotheca']), [...book, ...book]), false, 'unless it names a place twice itself');
  assert.equal(canRecount({ ...old, mentions: Array.from({ length: 300 }, (_, i) => ({ m: 'x', u: i })), total: 301 }, new Set(['bibliotheca']), book), false, 'nor at the 300-place cap');
  assert.equal(canRecount({ ...old, n: { retrospective: 4 } }, new Set(['retrospective']), mine), true, 'with n it can');
  assert.equal(canRecount({ ...old, total: 2 }, new Set(['retrospective']), mine), true, 'nor is a record without a shortfall refused');
  // The build passes its adapters, and collects the refusals before stopping (build.mjs onlyMerge).
  assert.match(text('lake/scripts/build.mjs'), /recount\(old, MODS, mine\(q\), ms, \{ adapters: ONLY \}\)/);
});
test('committed lake: every record whose total exceeds its places carries n', t => {
  if (!afterFullBuild(t)) return;
  const bad = [...lakeRecords().values()].filter(r => r.total > r.mentions.length && !r.n).map(r => `${r.q} ${r.label} ${r.total}/${r.mentions.length}`);
  assert.deepEqual(bad.slice(0, 20), [], `${bad.length} records`);
});

// ---- Fix 6. Every entity with an article has its summary, or says why not (sweep 5a): 91 had none, brought in by
// --only runs that fetched no summaries. --only now fetches them; the full build of 3 December fills the rest.
const WAR_FOCUS_WITHOUT_SUMMARY = ['Q116385387', 'Q24255637', 'Q23641762', 'Q25303279', 'Q24291590', 'Q25242026', 'Q24083372', 'Q25242046'];
test('committed lake: the War Focus battles brought in by --only have their summaries, or say why not', () => {
  assert.doesNotMatch(text('lake/scripts/build.mjs'), /const needSummary = ONLY \? \[\]/, '--only fetches the summaries it lacks');
  const all = lakeRecords(), bad = [];
  for (const q of WAR_FOCUS_WITHOUT_SUMMARY) { const r = all.get(q); if (r && r.wiki && !r.summary && !r.ns) bad.push(`${q} ${r.label}`); }
  assert.deepEqual(bad, []);
});
test('committed lake: every record with an article has its summary, or says why not (ns)', t => {
  if (!afterFullBuild(t)) return;
  const withArticle = [...lakeRecords().values()].filter(r => r.wiki), none = withArticle.filter(r => !r.summary);
  assert.deepEqual(none.filter(r => !['redirect', 'disambiguation', 'empty', 'unfetched'].includes(r.ns)).map(r => r.q).slice(0, 20), []);
  assert.ok(none.filter(r => r.ns === 'unfetched').length <= withArticle.length / 100, 'at most one in a hundred left for the next build to ask again');
});

// ---- Fix 7. Every Augmented Books link opens a paragraph that marks the name (sweep 2a): four cast names the reader did not
// mark (the Prince's Caesar, Scipio, Maximinus, Julian) linked to paragraphs with no tag.
test('committed lake: every Augmented Books link’s term is marked in the paragraph it opens', () => {
  const books = new Map(), bad = [];
  for (const r of lakeRecords().values()) for (const m of r.mentions) {
    if (m.m !== 'neo-classic') continue;
    const h = new URLSearchParams(new URL(m.u).hash.slice(1)), slug = h.get('book');
    if (!books.has(slug)) books.set(slug, expandBook(read(`bibliotheca/data/books/${slug}.json`)));
    const p = books.get(slug).chapters.find(c => c.n === +h.get('ch'))?.paragraphs.find(x => x.id === h.get('p'));
    if (!p?.terms?.some(t => t.qid === h.get('t'))) bad.push(`${r.q} ${r.label}: ${slug} ${h.get('p')}`);
  }
  assert.deepEqual(bad, []);
});

// ---- Fix 9. Names (sweep 3b to 3e).
test('names: a person’s shown name drops the realm after a regnal number or a comma title; the label stays for matching', () => {
  const shown = resolveFns.shownName;
  for (const [label, want] of [['Frederik X of Denmark', 'Frederik X'], ['Albert II, Prince of Monaco', 'Albert II'], ['Louis XII of France', 'Louis XII'],
    ['Guillaume V, Grand Duke of Luxembourg', 'Guillaume V'], ['Baudouin I of Belgium', 'Baudouin I'], ['Alexander I of Yugoslavia', 'Alexander I'],
    ['Catherine of Aragon', 'Catherine of Aragon'], ['John of Gaunt', 'John of Gaunt'], ['William Thomson, 1st Baron Kelvin', 'William Thomson, 1st Baron Kelvin'],
    ['Pope Alexander VI', 'Pope Alexander VI'], ['Ptolemy I Soter', 'Ptolemy I Soter']]) assert.equal(shown(label, 'person'), want, label);
  assert.equal(shown('Louis XII of France', 'place'), 'Louis XII of France', 'persons only');
  assert.equal(shown('Kingdom of France', 'place'), 'Kingdom of France');
});
// The second reader (F1, 16 November 2026): the short name made two entries one ("Albert II" for Q3910, Albert II,
// Prince of Monaco, and Q3911, Albert II of Belgium) and gave some eighteen kings a name Wikipedia keeps with its realm
// because it is ambiguous (Ferdinand II of Aragon, Charles VIII of France). The short name is shown only where it is the
// entry's Wikipedia title (Wikipedia has judged it plain: "Frederik X", "Louis XII"), or, with no article, where no
// other entry would be shown by it; the Wikipedia title stays among the names a search finds.
test('names: the short name only where it is Wikipedia’s own title, or no other entry’s; never two entries one name', () => {
  const shown = resolveFns.shownName;
  assert.equal(shown('Frederik X of Denmark', 'person', { title: 'Frederik X' }), 'Frederik X', 'Wikipedia’s title');
  assert.equal(shown('Louis XII of France', 'person', { title: 'Louis XII' }), 'Louis XII');
  assert.equal(shown('Ferdinand II of Aragon', 'person', { title: 'Ferdinand II of Aragon' }), 'Ferdinand II of Aragon', 'Wikipedia keeps the realm');
  assert.equal(shown('Albert II, Prince of Monaco', 'person', { title: 'Albert II, Prince of Monaco' }), 'Albert II, Prince of Monaco');
  assert.equal(shown('Rainier III, Prince of Monaco', 'person', { title: 'Rainier III of Monaco' }), 'Rainier III, Prince of Monaco');
  // No article: the short name, unless another entry would show the same (uniqueNames, after every record is made).
  const recs = new Map([
    ['Q3910', { q: 'Q3910', label: 'Albert II, Prince of Monaco', name: 'Albert II', type: 'person' }],
    ['Q3911', { q: 'Q3911', label: 'Albert II of Belgium', name: 'Albert II', type: 'person' }],
    ['Q7', { q: 'Q7', label: 'Zog I of Albania', name: 'Zog I', type: 'person' }],
    ['Q8', { q: 'Q8', label: 'Haakon VII of Norway', name: 'Haakon VII', type: 'person' }],
    ['Q9', { q: 'Q9', label: 'Haakon VII', type: 'ship' }],
  ]);
  assert.deepEqual(resolveFns.uniqueNames(recs).sort(), ['Q3910', 'Q3911', 'Q8']);
  assert.deepEqual([...recs.values()].map(r => r.name || r.label), ['Albert II, Prince of Monaco', 'Albert II of Belgium', 'Zog I', 'Haakon VII of Norway', 'Haakon VII']);
  // Wikipedia's title is kept as a name a search finds where it is neither the label nor the shown name.
  assert.deepEqual(resolveFns.titleAlias(['Rainier Louis Henri Maxence Bertrand Grimaldi'], { label: 'Rainier III, Prince of Monaco', title: 'Rainier III of Monaco', type: 'person' }), ['Rainier Louis Henri Maxence Bertrand Grimaldi', 'Rainier III of Monaco']);
  assert.deepEqual(resolveFns.titleAlias(['Frederik X of Denmark'], { label: 'Frederik X of Denmark', name: 'Frederik X', title: 'Frederik X', type: 'person' }), ['Frederik X of Denmark']);
  assert.deepEqual(resolveFns.titleAlias([], { label: 'Kingdom of France', title: 'Kingdom of France (987–1792)', type: 'place' }), [], 'persons only');
  assert.deepEqual(resolveFns.titleAlias(['R.Br.'], { label: 'Robert Brown', title: 'Robert Brown (botanist, born 1773)', type: 'person' }), ['R.Br.'], 'no bracketed title');
  assert.deepEqual(resolveFns.titleAlias([], { label: 'Nabis', title: 'Nabis of Sparta', type: 'person' }), ['Nabis of Sparta']);
  // The build applies both (build.mjs), and the page's "Also" line leaves out a name the heading already shows.
  assert.match(text('lake/scripts/build.mjs'), /uniqueNames\(records\)/);
  assert.match(text('encyclopedia/index.html'), /\.filter\(a => a !== shownAs\)/);
});
// Binds on the data as committed: every build, --only included, applies uniqueNames to all the records it writes.
test('committed lake: no two entries share a shown name the rule made', () => {
  const by = new Map();
  for (const r of lakeRecords().values()) for (const n of new Set([r.name || r.label])) (by.get(n) || by.set(n, []).get(n)).push(r);
  const bad = [...by.entries()].filter(([, rs]) => rs.length > 1 && rs.some(r => r.name)).map(([n, rs]) => `${n}: ${rs.map(r => r.q).join(', ')}`);
  assert.deepEqual(bad, []);
});
test('names: no English label falls back to the article’s title, the multilingual label, a module’s name, the last build’s, another language; never a QID while there is a name', () => {
  const label = resolveFns.entityLabel;
  assert.equal(label({ id: 'Q1', labels: { en: { value: 'English' }, mul: { value: 'Mul' } } }, { title: 'Title' }), 'English');
  assert.equal(label({ id: 'Q1', labels: { mul: { value: 'Frisinnade folkpartiet' } } }, { title: 'Liberal Party (Sweden)' }), 'Liberal Party (Sweden)', 'the article’s title before the multilingual label, as before');
  assert.equal(label({ id: 'Q4887122', labels: { mul: { value: 'Frisinnade folkpartiet' } } }), 'Frisinnade folkpartiet');
  assert.equal(label({ id: 'Q1', labels: {} }, { names: ['Q1', 'Party of the Nation'] }), 'Party of the Nation', 'a module’s name, never its QID');
  assert.equal(label({ id: 'Q12876078', labels: {} }, { names: ['Q12876078'], other: 'Κόμμα' }), 'Κόμμα');
  assert.equal(label({ id: 'Q9', labels: {} }), 'Q9');
  assert.equal(resolveFns.otherLabel({ el: { value: 'Κόμμα' }, de: { value: 'Partei' } }), 'Partei', 'a Latin-script language first');
});
test('names: a Retrospective event that opens with a QID names the leader, in the lake and the calendar alike', () => {
  const leaders = [{ name: 'Sunak', full: 'Rishi Sunak', start: '2022-10-25' }, { name: 'Truss', full: 'Liz Truss', start: '2022-09-06' }];
  assert.equal(resolveFns.leaderText('Q20055561 takes power', leaders, '2022-10-25'), 'Rishi Sunak takes power');
  assert.equal(resolveFns.leaderText('Q20055561 takes power', leaders, '1999-01-01'), 'Q20055561 takes power', 'no leader that day: as it was');
  assert.equal(resolveFns.leaderText('Sunak takes power', leaders, '2022-10-25'), 'Sunak takes power');
  assert.match(text('calendar/scripts/build-events.mjs'), /const text = leaderText\(e\.text, c\.leaders, e\.date\);/, 'the calendar builds its titles from it');
  // The Retrospective adapter, on the Retrospective's own data where it is checked out beside this repository.
  const retroDir = join(ROOT, '../hp-retrospective');
  if (!existsSync(join(retroDir, 'data/countries.json'))) return;
  return retrospective({ retroDir }).then(ms => {
    assert.deepEqual(ms.filter(m => /(^|: )Q[1-9]\d* /.test(m.context)).map(m => m.context), [], 'no context names a QID');
    // Until its full rebuild of 21 November 2026 the Retrospective's data held one party under a bare Wikidata ID
    // (Q12876078, a Greek party with neither an English name nor an English article, on Emmanouil Tsouderos), and
    // this test held its mention. The Retrospective's own rule since 17 November leaves such a party out
    // (hp-retrospective scripts/build-parties.mjs), and the rebuild applied it: no party link names a bare ID.
    assert.ok(ms.some(m => /^Party of /.test(m.context)), 'leaders’ parties have their mentions');
    assert.deepEqual(ms.filter(m => /^Party of /.test(m.context) && /^Q[1-9]\d*$/.test(m.label || '')).map(m => m.label), [], 'no party is named by a bare ID');
  });
});
test('committed lake: no label or shown name is a bare QID, and no shown person name ends in its realm', t => {
  if (!afterFullBuild(t)) return;
  const bad = [], names = new Set([...lakeRecords().values()].flatMap(r => [r.label, r.name].filter(Boolean)));
  for (const r of lakeRecords().values()) {
    if (resolveFns.isQid(r.name || r.label)) bad.push(`${r.q}: named ${r.name || r.label}`);
    // A realm stays where Wikipedia's own title keeps it, or the short name would be another entry's (F1 above).
    const short = resolveFns.shownName(r.label, r.type, { title: r.wiki });
    if (r.type === 'person' && !r.name && short !== r.label && !names.has(short)) bad.push(`${r.q}: shown as ${r.label}`);
    for (const m of r.mentions) if (/(^|: )Q[1-9]\d* /.test(m.c)) bad.push(`${r.q}: "${m.c}"`);
  }
  assert.deepEqual(bad, []);
});

// ---- Fix 10. What "Appears in Vitruvian Manager · N" counts (sweep 2c; Jude, 15 November 2026, BI-19 and MI-10): the
// places the entry appears in, a book being one; each line follows module, submodule, then the submodule's place, and
// a book's line says how many times and where the name occurs.
test('page: the header counts the places the card lists, under registry.json’s module and submodule names', () => {
  const src = text('encyclopedia/index.html');
  assert.match(src, /const places = e\.places \?\? e\.mentions\.length;/);
  assert.match(src, /<h3>Appears in Vitruvian Manager · \$\{places\.toLocaleString\('en-GB'\)\}<\/h3>/);
  const SUITE = constant('encyclopedia/index.html', 'MODULE_SUITE'), SUITE_NAME = constant('encyclopedia/index.html', 'SUITE_NAME'), PLACE = constant('encyclopedia/index.html', 'PLACE_NAME');
  const suites = new Map(registry.suites.map(s => [s.id, s.name])), problems = [];
  for (const [m] of declared) {
    if (PLACE[m] !== SUBMODULE.get(m)?.name) problems.push(`${m}: PLACE_NAME "${PLACE[m]}", registry.json "${SUBMODULE.get(m)?.name}"`);
    if (SUITE_NAME[SUITE[m]] !== suites.get(SUITE[m])) problems.push(`${m}: its module ${SUITE[m]} is "${SUITE_NAME[SUITE[m]]}", registry.json "${suites.get(SUITE[m])}"`);
  }
  assert.deepEqual(problems, []);
  // On the committed data: İsmet İnönü's total counts five mentions given at two places; his header says 2.
  const inonu = lakeRecords().get('Q183297');
  assert.equal(inonu.places ?? inonu.mentions.length, new Set(inonu.mentions.map(m => m.m + m.u)).size);
  // Kept beyond the 300-place cap only (build.mjs), and right where it is kept.
  for (const r of lakeRecords().values()) if (r.places !== undefined) assert.ok(r.mentions.length >= 300 && r.places > r.mentions.length, r.q);
});
test('committed lake: every book line says where in the book, its chapters’ times adding up to the line’s', () => {
  const bad = [];
  let lines = 0;
  for (const r of lakeRecords().values()) for (const m of r.mentions) {
    if (m.m !== 'neo-classic') continue;
    lines++;
    const times = +(m.c.match(/, (\d+) times?, as /) || [])[1];
    const sum = (m.w || []).reduce((s, w) => s + w[2], 0);
    if (!m.w?.length || sum !== times || !m.w.every(([ch, p, n]) => Number.isInteger(ch) && /^c\d{2,}-[a-z]\d+/.test(p) && n > 0)) bad.push(`${r.q} ${r.label}: "${m.c}" ${JSON.stringify(m.w)}`);
  }
  assert.ok(lines > 500, `${lines} book lines`);
  assert.deepEqual(bad.slice(0, 10), [], `${bad.length} lines`);
  // The Duchy of Milan: one place, The Prince, its chapters.
  const milan = lakeRecords().get('Q153529'), inPrince = milan.mentions.find(x => x.m === 'neo-classic' && x.u.includes('#book=the-prince&'));
  assert.ok(inPrince.w.length > 1 && inPrince.w.every(([ch, p]) => p.startsWith(`c${String(ch).padStart(2, '0')}-`)), JSON.stringify(inPrince.w));
});
// The War Focus rule in the lake (RV-05 A1): an event listed with its parts gives the figure War Focus shows for it.
test('committed lake: War Focus’s atomic bombings read as War Focus counts them, each death once', async t => {
  // A comparison of two builds (refresh pins, 27 November 2026): the lake's War Focus lines are rebuilt from War Focus's
  // files in the War Focus refresh, which throws them away and commits War Focus alone when that step fails; the lake
  // then describes the files before, and the deploy would fail on battles whose parts Wikidata has since changed. So the
  // lines are compared while the lake was built no earlier than War Focus (manifest.generated against index.generated),
  // which the refresh's own Master Index step always is. (manifest.generated is any lake run's stamp: an --only run of
  // another adapter after a failed War Focus lake step would bring the comparison back on stale lines; the scheduled
  // lake refresh is a full build, so it cannot.)
  const { readAfter } = await import('./tools/as-built.mjs');
  const lakeBuilt = read('lake/data/manifest.json').generated, focusBuilt = read('battlefield/focus/data/index.json').generated;
  // Skipped, not passed, while the two builds differ (refresh pins 2, 28 November 2026): the rule itself is proved
  // whatever the day by the adapter fixture below.
  if (!readAfter(lakeBuilt, focusBuilt)) { t.skip(`the lake (${lakeBuilt}) was built before War Focus (${focusBuilt}): not compared; the fixture test after this one proves the rule`); return; }
  const all = lakeRecords(), at = (q, war) => all.get(q).mentions.find(m => m.m === 'war-focus' && m.u.includes(`#war=${war}`))?.c;
  // The lines expected, from War Focus's data by its own rule (figures.mjs), not written in (the second reader, WF2-08
  // and F4: an edit on Wikidata would otherwise stop the refresh), with a late count's year on its share alone (WF2-01).
  const ww2 = read('battlefield/focus/data/wars/ww2.json'), g = groupBattles(ww2.battles).byQ;
  // The line as War Focus shows it, with its kind (figureLine: review R3-01, never an estimate stated bare).
  for (const q of ['Q488', 'Q703203', 'Q4382340']) assert.equal(at(q, 'ww2'), `Part of World War II; ${figureLine(g.get(q))}`, q);
  assert.match(at('Q488', 'ww2'), /the sum of its parts' recorded figures, counted in \d{4} \(a late count, which can include later deaths\) · Recorded$/);
  // The Japan Campaign: the year goes with the share counted in it, never with the whole sum (Okinawa's is no 2013 count).
  const japan = g.get('Q709352');
  if (japan?.fig && japan.late.length && japan.late.reduce((s, [, v]) => s + v, 0) < japan.fig) {
    assert.equal(at('Q709352', 'ww2'), `Part of World War II; ${figureLine(japan)}`);
    assert.match(at('Q709352', 'ww2'), /; [\d,]+ of them counted in \d{4} \(a late count/);
  }
});
// The same rule whatever the day (refresh pins 2, 28 November 2026): the adapter run on War Focus files made here, so the
// comparison above, which holds only while the lake was built after War Focus, is not the rule's only proof. The three
// records are War Focus's as its build of 27 November 2026 holds them (battlefield/focus/data/wars/ww2.json, from
// Wikidata: Q488's parts P527, Q703203's and Q4382340's deaths P1120 with their point in time, 31 August 2013).
test('War Focus adapter: an event listed with its parts gives the figure War Focus shows over them, each death once (fixture)', async () => {
  const { battlefield } = await import('../lake/scripts/adapters.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'mi-wf-'));
  try {
    const put = (p, o) => { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), JSON.stringify(o)); };
    const battles = [
      { q: 'Q488', n: 'atomic bombings of Hiroshima and Nagasaki', lat: 34.395, lon: 132.455, s: '1945-08-06', e: '1945-08-09', p: null, deaths: null, cas: null,
        dv: [286818, 162083], w: 'Atomic bombings of Hiroshima and Nagasaki', up: 'Q590545', parts: ['Q703203', 'Q4382340'], fs: 'unread' },
      { q: 'Q703203', n: 'atomic bombing of Hiroshima', lat: 34.391, lon: 132.458, s: '1945-08-06', e: '1945-08-06', p: null, deaths: 286818, cas: null, dAt: '2013-08-31', w: 'Atomic bombing of Hiroshima', up: 'Q488' },
      { q: 'Q4382340', n: 'atomic bombing of Nagasaki', lat: 32.774, lon: 129.863, s: '1945-08-09', e: '1945-08-09', p: null, deaths: 162083, cas: null, dAt: '2013-08-31', w: 'Atomic bombing of Nagasaki', up: 'Q488' },
    ];
    put('battlefield/history/data/wars.json', { wars: [] });
    put('battlefield/focus/data/index.json', { generated: '2026-11-27T21:03:01.158Z', wars: [{ id: 'ww2', qid: 'Q362', name: 'World War II', start: '1939-09-01', end: '1945-09-02', battles: 3, totalDeaths: null }] });
    put('battlefield/focus/data/wars/ww2.json', { battles });
    put('battlefield/data/realtime.json', { wars: [], year: 2026 });
    const out = battlefield({ jdpiDir: dir }), line = q => out.find(m => m.key.qid === q && m.module === 'war-focus')?.context;
    const g = groupBattles(battles).byQ;
    for (const q of ['Q488', 'Q703203', 'Q4382340']) assert.equal(line(q), `Part of World War II; ${figureLine(g.get(q))}`, q);
    // The event's figure is its parts' sum, never a part's figure as its own, and its late count's year is given.
    assert.match(line('Q488'), /^Part of World War II; 448,901 deaths, the sum of its parts' recorded figures, counted in 2013 \(a late count/);
    assert.equal(line('Q362'), 'Month by month, 1939–1945: 3 battles and operations', 'a war no free source gives deaths for gives its battles alone');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// The free-data rule (Jude, MP-11, 17 November 2026; built 20 November): the Correlates of War's terms bar commercial use
// and redistribution, so War Focus's nine wars before 1946 lost the COW totals they showed. Their Master Index line gives
// the battles alone, with no figure and no word of COW (the adapter's deathsOf gives '' for a war with no total), and
// cite-only.mjs lists nothing VM hosts from COW. Before 20 November the nine lines read "… battle deaths (the
// Correlates of War …)".
test('Master Index: War Focus’s wars before 1946 carry no battle-death figure and no war line names the Correlates of War', async () => {
  const { HOSTED } = await import('../integration/scripts/cite-only.mjs');
  assert.deepEqual(HOSTED, [], 'VM hosts nothing from a cite-only source');
  const focus = read('battlefield/focus/data/index.json');
  const early = focus.wars.filter(w => w.start < '1946');
  assert.ok(early.length >= 9 && early.some(w => w.id === 'ww2'), 'the wars before 1946');
  for (const w of focus.wars) assert.doesNotMatch(w.deathsSource || '', /Correlates of War|COW/, `${w.id}: ${w.deathsSource}`);
  for (const w of early) assert.equal(w.totalDeaths, null, `${w.id}: no total`);
  const { battlefield } = await import('../lake/scripts/adapters.mjs');
  // The war's own line (an undated battle's line opens the same address, so a war is found by its own Wikidata ID).
  const warQ = new Map(focus.wars.map(w => [w.id, w.qid]));
  const lines = new Map(battlefield({ jdpiDir: ROOT }).filter(m => m.module === 'war-focus' && !/&m=/.test(m.url) && m.key.qid === warQ.get(m.url.split('#war=')[1])).map(m => [m.url.split('#war=')[1], m.context]));
  for (const w of focus.wars) {
    const c = lines.get(w.id);
    assert.ok(c, `${w.id}: its line`);
    assert.doesNotMatch(c, /Correlates of War/, `${w.id}: ${c}`);
    if (w.totalDeaths == null) assert.match(c, /battles and operations$/, `${w.id}: the battles alone: ${c}`);
    else assert.ok(c.endsWith(`, ${w.totalDeaths.toLocaleString('en-GB')} battle deaths`), `${w.id}: ${c}`);
  }
});

// The committed lake carries the same lines once it is rebuilt (lake-refresh.yml, or
// VM_UA="VM build check (https://jdpi.pages.dev)" node lake/scripts/build.mjs --only battlefield).
test('Master Index: the committed lake names no Correlates of War total on a War Focus war line', () => {
  const all = lakeRecords(), focus = read('battlefield/focus/data/index.json');
  const bad = [];
  for (const w of focus.wars) {
    for (const m of all.get(w.qid)?.mentions.filter(m => m.m === 'war-focus' && m.u.endsWith(`#war=${w.id}`)) || []) {
      if (/Correlates of War/.test(m.c)) bad.push(`${w.id}: ${m.c}`);
    }
  }
  assert.deepEqual(bad, [], 'rebuild the lake: node lake/scripts/build.mjs --only battlefield');
});

/* ---------------------------------------------------------------- the page */
const BASE = (process.env.JDPI_URL || '').replace(/\/$/, '');
test('page: framed as in the shell, an entry opens its Kino, National Analysis and Volatility appearances there, and Volatility opens the entry', BASE ? pageTest : { skip: 'set JDPI_URL to test the page' }, async t => {
  const browser = await launch();
  t.after(() => browser.close()); // a failed assertion must not leave the browser open
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // In a frame the Master Index links through the shell, #/<suite>/<module>?at=<the place> in the top window, as it
  // does inside the shell; a plain page frames it here, so the test does not depend on the shell's own code.
  const entry = async q => {
    await page.setContent(`<iframe title="Master Index" src="${BASE}/encyclopedia/index.html#${q}" style="width:1250px;height:850px;border:0"></iframe>`);
    const frame = await (await page.waitForSelector('iframe')).contentFrame();
    await frame.waitForSelector('#entity .group .ment a', { timeout: 30000 });
    return frame.locator('#entity .group').evaluateAll(gs => Object.fromEntries(gs.map(g => [g.querySelector('h4').firstChild.textContent,
      [...g.querySelectorAll('.ment a')].map(a => ({ href: a.getAttribute('href'), target: a.target, text: a.textContent }))])));
  };
  const route = (suite, module, at) => `${BASE}/#/${suite}/${module}?at=${encodeURIComponent(`${BASE}/${at}`)}`;
  const ghana = await entry('Q117');
  assert.deepEqual(ghana['National Analysis']?.map(a => [a.href, a.target]), [[route('rt', 'pestle', 'q/national.html#country=GHA'), '_top']], JSON.stringify(ghana));
  assert.deepEqual(ghana['Geopolitical Volatility']?.map(a => a.href), [route('rt', 'volatility', 'q/volatility.html#country=GHA')]);
  // Each submodule under its module, by registry.json's names (MI-10): Kino's "Geopolitical Events" under "Kino".
  assert.deepEqual(ghana['Geopolitical Events']?.map(a => [a.href, a.text]),
    [[route('kino', 'kino-geopolitical-events', 'kino/index.html?cat=geopolitical-events#doc=end-of-empire-in-africa&s=legacy'), 'The End of Empire in Africa, 1951–1980']]);
  const borgia = await entry('Q187998');
  assert.deepEqual(borgia['Great Thinkers']?.map(a => a.href), [route('kino', 'kino-great-thinkers', 'kino/index.html?cat=great-thinkers#doc=niccolo-machiavelli&s=cesare-borgia')], JSON.stringify(borgia));
  assert.ok(borgia['Augmented Books']?.length, 'and his Bibliotheca appearance (its reader, Augmented Books) beside it');
  // Bibliotheca is a module of its own (November 2026): the book opens in its reader, Augmented Books, there; so does each of
  // the chapters its line lists.
  for (const a of borgia['Augmented Books']) assert.ok(a.href.startsWith(`${BASE}/#/bibliotheca/neo-classic?at=${encodeURIComponent(`${BASE}/bibliotheca/neo/index.html#book=`)}`), a.href);
  // And back: a Volatility country's Master Index button opens its entry (#Q117), not the Explorer.
  await page.goto(`${BASE}/q/volatility.html#country=GHA`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const button = page.locator('#profile a', { hasText: 'Master Index' });
  await button.waitFor({ timeout: 20000 });
  assert.equal(await button.getAttribute('href'), `${BASE}/encyclopedia/index.html#Q117`);
  assert.deepEqual(errors, []);
});

// The review of 12 November 2026: a search for Machiavelli left facets with nothing in them on the page, and "PRP" in
// its text. A facet with no values under the other filters is left out (one with a value selected stays, to be
// cleared), and what a person reads says Vitruvian Manager or VM; file names, ids, classes and keys keep "prp".
test('page: facets with nothing in them are hidden, and the page says VM, never PRP', BASE ? pageTest : { skip: 'set JDPI_URL to test the page' }, async t => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${BASE}/encyclopedia/index.html#explore`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#facets .facet', { timeout: 30000 });
  const facets = () => page.$$eval('#facets .facet > button', bs => bs.map(b => [b.dataset.toggle, b.querySelector('.n').textContent]));
  const all = await facets();
  await page.fill('#name', 'Machiavelli');
  await page.waitForFunction(() => /^[1-9]\d* entr/.test(document.querySelector('#count').textContent) && document.querySelectorAll('#rows tr').length < 20, null, { timeout: 10000 });
  const some = await facets();
  assert.ok(some.length && some.length < all.length, `fewer facets (${some.length} of ${all.length}) once the search narrows the entries`);
  for (const [f, n] of some) assert.ok(/^[1-9]/.test(n) || /selected/.test(n), `${f} is shown with ${n} values`);
  // Each facet left out has no value among the entries that match: the page's own rows and tags say so.
  const hidden = all.map(([f]) => f).filter(f => !some.some(([g]) => g === f));
  const empty = await page.evaluate(names => names.filter(f => rows.filter(r => matches(r)).every(r => r[6].every(t => tagFacet[t] !== f))), hidden);
  assert.deepEqual(empty, hidden);
  // What a person reads: the title, the description, the text and the sort's options.
  const text = await page.evaluate(() => [document.title, document.querySelector('meta[name=description]').content, document.body.innerText, [...document.querySelectorAll('option')].map(o => o.textContent).join(' ')].join(' '));
  assert.doesNotMatch(text, /\bPRP\b/);
  assert.match(text, /Most appearances in VM/);
  await page.goto(`${BASE}/encyclopedia/index.html#Q1399`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#entity .ehead h2', { timeout: 30000 });
  assert.match(await page.title(), / · Master Index · VM$/);
  assert.deepEqual(errors, []);
});

test('page: Alexander the Great’s facts read 356 BC and 323 BC, and the Duchy of Milan appears in The Prince', BASE ? pageTest : { skip: 'set JDPI_URL to test the page' }, async t => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const facts = async q => {
    await page.goto(`${BASE}/encyclopedia/index.html#${q}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#entity .ehead h2', { timeout: 30000 });
    return page.$$eval('#entity .facts dt', dts => Object.fromEntries(dts.map(dt => [dt.textContent, dt.nextElementSibling.textContent])));
  };
  const alexander = await facts('Q8409');
  // Wikidata gives both dates in the Julian calendar, and since the full build of 18 November 2026 the record says so
  // (fcal; lake/scripts/dates.mjs, S0 of 16 November 2026, which names this birth).
  assert.equal(alexander.Born, '20 July 356 BC (Julian calendar)');
  assert.equal(alexander.Died, '10 June 323 BC (Julian calendar)');
  await facts('Q153529');
  const card = await page.$eval('#entity .card:has(.group, .note) h3', h => h.closest('.card').innerText);
  assert.doesNotMatch(card, /· 0\b|Not mentioned directly/, card);
  // Under its module (shown in capitals) and submodule, Augmented Books (MI-10).
  assert.match(card, /BIBLIOTHECA\s+Augmented Books[\s\S]*Named in The Prince \(Niccolò Machiavelli, 1532\), \d+ times, as Milan/, card);
  assert.deepEqual(errors, []);
});

// MI-10's fix 10 on the page: the header counts places (a book is one), each line reads module, submodule, then the
// submodule's place, and a book's line lists the chapters the name occurs in, each opening the book there.
test('page: the Duchy of Milan appears in one place, Bibliotheca · Augmented Books · The Prince, with the chapters it is named in', BASE ? pageTest : { skip: 'set JDPI_URL to test the page' }, async t => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const card = async q => {
    await page.goto(`${BASE}/encyclopedia/index.html#${q}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#entity .ehead h2', { timeout: 30000 });
    return page.$eval('#entity .card:has(.group, .note) h3', h => {
      const c = h.closest('.card');
      return { head: h.textContent, suites: [...c.querySelectorAll('.suite')].map(s => [s.querySelector('.sname')?.textContent, [...s.querySelectorAll('.group h4')].map(x => x.firstChild.textContent)]),
        chapters: [...c.querySelectorAll('.inbook a')].map(a => [a.textContent, new URL(a.href).hash]) };
    });
  };
  const milan = await card('Q153529'), lake = read(`lake/data/e/${153529 % 512}.json`).Q153529;
  assert.equal(milan.head, `Appears in Vitruvian Manager · ${lake.mentions.length}`);
  assert.deepEqual(milan.suites.find(([s]) => s === 'Bibliotheca'), ['Bibliotheca', ['Augmented Books']], JSON.stringify(milan.suites));
  // The Prince's line (since the re-tag of 6 December 2026 Wealth of Nations II names the Duchy too, on a line of its own).
  const w = lake.mentions.find(m => m.m === 'neo-classic' && String(m.u).includes('#book=the-prince&')).w;
  const prince = milan.chapters.filter(([, hash]) => hash.includes('#book=the-prince&'));
  assert.equal(prince.length, w.length, 'a link for each chapter it is named in');
  for (const [[label, hash], [ch, p, n, heading]] of prince.map((c, i) => [c, w[i]])) {
    assert.equal(label, `${heading || `Chapter ${ch}`}${n > 1 ? ` (${n})` : ''}`);
    assert.match(hash, new RegExp(`#book=the-prince&ch=${ch}&p=${p}&t=Q153529$`));
  }
  // İsmet İnönü: five mentions given at two places; the header counts the places.
  const inonu = await card('Q183297'), r = read(`lake/data/e/${183297 % 512}.json`).Q183297;
  assert.equal(inonu.head, `Appears in Vitruvian Manager · ${r.mentions.length}`);
  assert.ok(r.total > r.mentions.length, 'more mentions than places');
  assert.ok(inonu.suites.every(([s, subs]) => s && subs.length), JSON.stringify(inonu.suites));
  assert.deepEqual(errors, []);
});

// A relation kept by hand (lake/scripts/relations.mjs, WR-35): its Facts row links the other entry and names its source,
// linked to the revision read; economic liberalism also links back.
test('page: laissez-faire’s See also links economic liberalism and names its source; economic liberalism links back', BASE ? pageTest : { skip: 'set JDPI_URL to test the page' }, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const seeAlso = async q => {
    await page.goto(`${BASE}/encyclopedia/index.html#${q}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#entity .ehead h2', { timeout: 30000 });
    return page.$$eval('#entity .facts dt', dts => { const dt = dts.find(d => d.textContent === 'See also'); const dd = dt?.nextElementSibling;
      return dd ? { text: dd.textContent, links: [...dd.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href')]) } : null; });
  };
  const lf = await seeAlso('Q171990');
  assert.ok(lf, 'laissez-faire has a See also row');
  assert.deepEqual(lf.links, [['economic liberalism', '#Q729119'], ['“Laissez-faire”', 'https://en.wikipedia.org/w/index.php?title=Laissez-faire&oldid=1385566308']]);
  assert.equal(lf.text, 'economic liberalism (Wikipedia, “Laissez-faire”, read 10 December 2026)');
  const el = await seeAlso('Q729119');
  assert.deepEqual(el?.links, [['laissez faire', '#Q171990'], ['“Economic liberalism”', 'https://en.wikipedia.org/w/index.php?title=Economic_liberalism&oldid=1388126769']]);
  assert.deepEqual(errors, []);
});

// A Broader idea (lake/scripts/relations.mjs BROADER): usury's Facts row links interest and names Wikidata's statement,
// linked to the revision read; interest's Narrower ideas link usury back with the same source.
test('page: usury’s Broader idea links interest and names its source; interest’s Narrower ideas link usury', BASE ? pageTest : { skip: 'set JDPI_URL to test the page' }, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const row = async (q, key) => {
    await page.goto(`${BASE}/encyclopedia/index.html#${q}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#entity .ehead h2', { timeout: 30000 });
    return page.$$eval('#entity .facts dt', (dts, key) => { const dt = dts.find(d => d.textContent === key); const dd = dt?.nextElementSibling;
      return dd ? { text: dd.textContent, links: [...dd.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href')]) } : null; }, key);
  };
  const src = 'https://www.wikidata.org/w/index.php?title=Q157188&oldid=2567796555';
  const up = await row('Q157188', 'Broader idea');
  assert.ok(up, 'usury has a Broader idea row');
  assert.deepEqual(up.links, [['interest', '#Q170924'], ['“usury (Q157188)”', src]]);
  assert.equal(up.text, 'interest (Wikidata, “usury (Q157188)”, read 17 December 2026)');
  const down = await row('Q170924', 'Narrower ideas');
  assert.ok(down?.links.some(([l, h]) => l === 'usury' && h === '#Q157188') && down.links.some(([, h]) => h === src), 'interest lists usury with its source');
  assert.deepEqual(errors, []);
});

// Month by Month's adapter (17 November 2026): every link it gives the Master Index opens the Marks tab at that mark.
test('page: each Month by Month mention opens its mark at the top of the Marks tab, on a wide screen and a phone', BASE ? pageTest : { skip: 'set JDPI_URL to test the page' }, async () => {
  const mentions = ADAPTERS.monthly({ jdpiDir: ROOT });
  const browser = await launch({ args: ['--mute-audio'] });
  const errors = [], bad = [];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      page.on('pageerror', e => errors.push(e.message));
      for (const m of mentions) {
        const id = 'u-' + decodeURIComponent(m.url.split('unit=')[1]).replace(/[^a-z0-9-]/gi, '-');
        await page.goto('about:blank');
        await page.goto(m.url.replace(JDPI, `${BASE}/`), { waitUntil: 'domcontentloaded', timeout: 30000 });
        const top = await page.waitForSelector(`#${id}`, { timeout: 15000 }).then(() => page.waitForFunction(i => { const r = document.getElementById(i).getBoundingClientRect(); return r.top >= -2 && r.top < innerHeight / 2 ? [r.top] : false; }, id, { timeout: 5000 })).then(h => h.jsonValue()).catch(() => null);
        // (The top comes back in a list: a mark that lands at exactly 0 pixels is at the top, and a bare 0 would read as "not yet".)
        if (top == null) bad.push(`${width}: ${m.label} (${id})`);
      }
      await page.close();
    }
  } finally { await browser.close(); }
  assert.deepEqual(bad, [], 'not opened at its mark');
  assert.deepEqual(errors, []);
});

// The second review of 18 November 2026 (X2): the school's own entry carries its School value, also when it is in the
// lake only because a thinker's record relates to it.
test('schools: a school related to its thinker carries its own School value, and a namesake that is not related does not', async () => {
  const { schoolSelfTags } = await import('../lake/scripts/thinkers.mjs');
  const recs = new Map([
    ['Q1', { q: 'Q1', label: 'Robert Lucas', type: 'person', rel: { Movement: [['Q2', 'new classical macroeconomics']] }, tags: ['Type:Person', 'School:New classical macroeconomics'] }],
    ['Q2', { q: 'Q2', label: 'new classical macroeconomics', type: 'idea', rel: {}, tags: ['Type:Idea or school of thought'] }],
    ['Q3', { q: 'Q3', label: 'Hans Morgenthau', type: 'person', rel: { Movement: [['Q4', 'Realism']] }, tags: ['School:Realism'] }],
    ['Q4', { q: 'Q4', label: 'Realism', type: 'idea', rel: {}, tags: ['Type:Idea or school of thought', 'School:Realism'] }],
    ['Q5', { q: 'Q5', label: 'realism', type: 'idea', rel: {}, tags: ['Type:Idea or school of thought'] }],
    ['Q6', { q: 'Q6', label: 'New classical macroeconomics', type: 'topic', rel: {}, tags: [] }],
  ]);
  assert.deepEqual(schoolSelfTags(recs), ['Q2 new classical macroeconomics']);
  assert.deepEqual(recs.get('Q2').tags, ['Type:Idea or school of thought', 'School:New classical macroeconomics']);
  assert.deepEqual(recs.get('Q4').tags, ['Type:Idea or school of thought', 'School:Realism'], 'a value is given once');
  assert.deepEqual(recs.get('Q5').tags, ['Type:Idea or school of thought'], 'the painters\' realism is not the Realists\'');
  assert.deepEqual(recs.get('Q6').tags, [], 'ideas only');
  assert.deepEqual(schoolSelfTags(recs), [], 'a second pass gives nothing');
  assert.match(text('lake/scripts/build.mjs'), /schoolSelfTags\(records\)/);
  // The committed lake: every School value's related entry of the same name carries it.
  const all = new Map();
  for (let i = 0; i < lakeManifest.shards.entities; i++) for (const [q, r] of Object.entries(read(`lake/data/e/${i}.json`))) all.set(q, r);
  assert.ok(all.get('Q60238').tags.includes('School:New classical macroeconomics'), 'new classical macroeconomics');
  assert.deepEqual(schoolSelfTags(all), [], 'no school in the lake is left without its own value');
});

/* ---------------------------------------------------------------- VM's canon list (MI-12, steps F4 to F6 and F10) */
// lake/scripts/canon.mjs: the entries a reader of politics expects the Master Index to hold, from the references the
// canon review (VM-MASTER-INDEX-CANON-REVIEW.md) names, each read from Wikidata on 25 November 2026. The canon adapter
// reports them as the Master Index's own mentions (OWN_LIST above says why), and a tag it gives carries its reference.
// A document's tag says what it is a primary source on (VM-PRIMARY-SOURCES-SUGGESTIONS.md part A2, 4 December 2026).
const CANON_GROUPS = ['School', 'Ideology', 'Field', 'Theory', 'Event type', 'Conflict', 'Primary source on'];
// The review's five lists, and the religions, the documents and the atlas's subjects of 4 December 2026.
const CANON_LISTS = ['ideas', 'schools', 'organisations', 'events', 'individuals', 'religions', 'documents', 'atlas'];
const CODE = new RegExp(`^(${Object.keys(CANON_REFS).map(c => c.replace('-', '\\-')).join('|')})\\b`);
test('canon: each item has its QID, its type, its references, and each tag its reference, in a group the lake has', async () => {
  const { TYPES, typeOf } = await import('../lake/scripts/types.mjs');
  const index = read('lake/data/index.json'), groups = new Set(index.tags.map(t => t.slice(0, t.indexOf(':'))));
  const bad = [], seen = new Set();
  for (const i of CANON) {
    const at = `${i.q} ${i.label}`;
    if (!QID.test(i.q) || seen.has(i.q)) bad.push(`${at}: a QID, once`);
    seen.add(i.q);
    if (!i.label || !TYPES.includes(i.type) || ![1, 2, 3, null].includes(i.tier) || (i.tier === 3 && i.list !== 'atlas') || !CANON_LISTS.includes(i.list)) bad.push(`${at}: a label, a type, a tier and its list`);
    if (!i.refs.length || i.refs.some(c => !(c in CANON_REFS))) bad.push(`${at}: references by their codes (${i.refs})`);
    for (const [g, v, ref] of i.tags) {
      if (!CANON_GROUPS.includes(g) || !groups.has(g)) bad.push(`${at}: ${g} is a group the lake has, and no new one`);
      if (!v || /^\s|\s$/.test(v)) bad.push(`${at}: ${g} has a value`);
      if (!CODE.test(ref) || ref.length < 8) bad.push(`${at}: ${g}:${v} names its reference (${ref})`);
    }
    // Every item with no hand tag says why, a held one too (the second reader, 26 November 2026: eight held schools had
    // none, their School tag being the Learning courses').
    if (!i.tags.length && !(i.untagged?.length >= 20)) bad.push(`${at}: untagged, and says why`);
    if (i.held) { if ('aliases' in i) bad.push(`${at}: held, so the entry keeps its own names`); }
    else if (!Array.isArray(i.aliases) || new Set(i.aliases).size !== i.aliases.length || i.aliases.some(a => !a || a === i.label)) bad.push(`${at}: its reviewed names, each once, the label not among them`);
  }
  assert.deepEqual(bad, []);
  for (const [q, { type, why }] of Object.entries(CANON_TYPES)) {
    const i = CANON_BY_QID.get(q);
    assert.ok(i && !i.held && i.type === type && why.length >= 40, `CANON_TYPES ${q}: an item of the list, its type and why`);
    assert.equal(typeOf({ id: q, claims: {} }), type, `${q}: typeOf reads it first`);
  }
  for (const { q, label, why, read: day } of CANON_LABELS) assert.ok(CANON_BY_QID.get(q) && label && label !== CANON_BY_QID.get(q).label && why.length >= 40 && /^2026-(11-2[5-9]|12-04)$/.test(day), `CANON_LABELS ${q}`);
  assert.equal(canonNote('OPS, § Political theory'), 'VM’s canon list, from OPS, § Political theory');
});

test('canon adapter: one mention per item, by the Master Index, linked to its list, saying it is VM’s canon list, with each tag’s reference as its note', async () => {
  const { canon, CANON_URL, canonUrl } = await import('../lake/scripts/adapters.mjs');
  const mentions = await canon(), mod = SUBMODULE.get('encyclopedia');
  const memOnly = CANON.filter(i => i.refs.every(c => c === 'MEM'));
  // The review had these from its own memory alone, and no reference read names them: they are no mention (the page
  // names no source it cannot show). The four parties and the Muslim Brotherhood were "VA3, IGO" or "IGO" by the
  // review's blanket column until 26 November 2026, though neither page names them. All six are entries already, through
  // other modules. The Muslim Brotherhood was the seventh until 4 December 2026, when VA5P was read and names it; that day
  // the rest of Tier 2 brought 24 items no reference read names (the review's own memory, or a page that no longer names
  // them): no mention, so no entry until a module names one (CANON_NO_ENTRY).
  assert.deepEqual(memOnly.map(i => i.label), ['Communist Party of the Soviet Union', 'Chinese Communist Party', 'Nazi Party', 'National Fascist Party', 'Winston Churchill', 'Mikhail Gorbachev', 'Pan-Arabism', 'dictatorship', 'balance of threat', 'human security', 'ordoliberalism', 'airpower', 'Blitzkrieg', 'maneuver warfare', "people's war", 'total war', 'Revolution in Military Affairs', 'hybrid warfare', 'attrition warfare', 'Deep operations', 'massive retaliation', 'flexible response', 'Edward Said', 'John H. Herz', 'Graham T. Allison', 'Francis Fukuyama', 'Thomas Schelling', 'Võ Nguyên Giáp', 'Che Guevara', 'David Galula']);
  // Attrition warfare (Q831550) is an entry since 17 December 2026, an idea On War names (bibliotheca/scripts/ideas.mjs);
  // Graham T. Allison (Q2663882) and Francis Fukuyama (Q186123) since 18 December 2026, scholars the polycrisis paper cites.
  assert.deepEqual(memOnly.filter(i => !i.held).map(i => i.q).sort(), [...Object.keys(CANON_NO_ENTRY), 'Q727480', 'Q831550', 'Q2663882', 'Q186123'].sort(), 'those with no entry, ordoliberalism, a related entry, and attrition warfare, Allison and Fukuyama, entries by Bibliotheca');
  assert.deepEqual(CANON_BY_QID.get('Q133207').refs, ['VA5P', 'MEM'], 'the Muslim Brotherhood: VA5P names it');
  assert.equal(mentions.length, CANON.length - memOnly.length);
  assert.equal(new Set(mentions.map(m => m.key.qid)).size, mentions.length, 'one mention per item');
  for (const m of mentions) {
    const i = CANON_BY_QID.get(m.key.qid), refs = i.refs.filter(c => c !== 'MEM');
    assert.equal(m.module, 'encyclopedia');
    // The list, narrowed by the name filter to the item, so it is in the first rows (the list shows 100 of 759 at once, 4 December 2026).
    assert.equal(m.url, canonUrl(m.label));
    assert.ok(m.url.startsWith(`${CANON_URL}&name=`) && decodeURIComponent(m.url.split('&name=')[1]) === m.label, m.url);
    assert.ok(onOwnPage({ at: m.url }, mod.url, JDPI), m.url);
    assert.equal(m.context, `${canonContext(refs)}.`);
    assert.match(m.context, /^VM’s canon list, from the references named: /);
    for (const c of refs) assert.ok(m.context.includes(`${c} (${CANON_REFS[c]})`), `${i.label}: names ${c}`);
    assert.ok(!m.context.includes('MEM'), `${i.label}: no reference from memory`);
    assert.deepEqual(m.tags, i.tags.map(([g, v, ref]) => [g, v, { note: `VM’s canon list, from ${ref}` }]));
    assert.ok(!('aliases' in m), `${i.label}: the mention gives no names (build.mjs keeps the reviewed ones, or the entry’s own)`);
    const held = CANON_LABELS.find(x => x.q === i.q);
    assert.equal(m.label, held ? held.label : i.label);
  }
  assert.equal(decodeURIComponent(CANON_URL.split('q=')[1]), '"Appears in:Master Index"');
});

// The review's own items, pinned (the second reader, 26 November 2026: every canon test took its list from canon.mjs,
// so an item dropped from the file passed them all). Tier 1 is the review's tables C2 to C6, Tier 2 its B3 items made
// entries, and the rest the bodies of step F5. Dropping an item, or moving it between tiers, fails here.
const CANON_TIER1 = [
  'Q23', 'Q91', 'Q361', 'Q362', 'Q458', 'Q517', 'Q859', 'Q868', 'Q1001', 'Q1048', 'Q1065', 'Q2269', 'Q2487', 'Q2763',
  'Q3588', 'Q4604', 'Q6186', 'Q6199', 'Q6206', 'Q6216', 'Q6223', 'Q6229', 'Q6235', 'Q6527', 'Q6534', 'Q7159',
  'Q7164', 'Q7167', 'Q7169', 'Q7172', 'Q7174', 'Q7178', 'Q7184', 'Q7252', 'Q7260', 'Q7264', 'Q7272', 'Q7310',
  'Q7320', 'Q7768', 'Q7785', 'Q7795', 'Q7801', 'Q7804', 'Q7825', 'Q8016', 'Q8023', 'Q8409', 'Q8442', 'Q8458',
  'Q8663', 'Q8669', 'Q8676', 'Q8683', 'Q8698', 'Q8707', 'Q8729', 'Q8736', 'Q8740', 'Q9235', 'Q9294', 'Q9312',
  'Q9353', 'Q9387', 'Q9438', 'Q10806', 'Q10859', 'Q12562', 'Q15975', 'Q17427', 'Q19771', 'Q30487', 'Q34296',
  'Q37151', 'Q37470', 'Q37621', 'Q38130', 'Q41644', 'Q42008', 'Q42388', 'Q44918', 'Q46362', 'Q47488', 'Q51122',
  'Q60025', 'Q60224', 'Q60238', 'Q60571', 'Q76430', 'Q77148', 'Q78994', 'Q79854', 'Q79896', 'Q81299', 'Q83201',
  'Q83937', 'Q101638', 'Q121254', 'Q123759', 'Q126065', 'Q128135', 'Q128160', 'Q129053', 'Q133207', 'Q139596',
  'Q140694', 'Q142988', 'Q150995', 'Q154705', 'Q154959', 'Q159385', 'Q160590', 'Q161227', 'Q162527', 'Q162719',
  'Q163931', 'Q167651', 'Q178598', 'Q179848', 'Q179975', 'Q180490', 'Q185729', 'Q188181', 'Q188532', 'Q189280',
  'Q189746', 'Q192125', 'Q192139', 'Q192769', 'Q201712', 'Q203411', 'Q204886', 'Q209158', 'Q211930', 'Q230533',
  'Q243630', 'Q267932', 'Q271857', 'Q299938', 'Q373177', 'Q382861', 'Q471183', 'Q485207', 'Q494792', 'Q545449',
  'Q674530', 'Q689128', 'Q760037', 'Q794394', 'Q847001', 'Q847198', 'Q854537', 'Q877848', 'Q896666', 'Q936174',
  'Q1061896', 'Q1125082', 'Q1186378', 'Q1291690', 'Q1326430', 'Q1342733', 'Q1472670', 'Q1661415', 'Q1761068',
  'Q1761621', 'Q1764511', 'Q1783023', 'Q1822951', 'Q1949683', 'Q2745901', 'Q3054672', 'Q3092681', 'Q3268778',
  'Q5128352', 'Q5186732', 'Q5251484', 'Q6778656', 'Q6992186', 'Q7234129', 'Q15984000',
];
const CANON_TIER2 = [
  'Q4264', 'Q7779', 'Q7809', 'Q7817', 'Q8475', 'Q8908', 'Q41550', 'Q41984', 'Q42908', 'Q42970', 'Q43056', 'Q47543',
  'Q154640', 'Q159454', 'Q177859', 'Q183725', 'Q188592', 'Q191582', 'Q193235', 'Q193272', 'Q220945', 'Q277252',
  'Q318693', 'Q862603',
];
const CANON_F5 = [
  'Q4230', 'Q17495', 'Q25079', 'Q42262', 'Q128064', 'Q151991', 'Q170424', 'Q170481', 'Q188822', 'Q190008', 'Q191384',
  'Q205995', 'Q212712', 'Q233611', 'Q294278', 'Q340195', 'Q376150', 'Q380340', 'Q496967', 'Q605326', 'Q624307',
  'Q656801', 'Q663492', 'Q688638', 'Q703593', 'Q782942', 'Q789769', 'Q827525', 'Q842008', 'Q842490', 'Q899770',
  'Q939743', 'Q1043527', 'Q1125994', 'Q1137381', 'Q2029901', 'Q3369762', 'Q3772571', 'Q4783148', 'Q5611262',
  'Q7248622', 'Q7886981',
];
// The items of 4 December 2026 (the Master Index entries block: mi-block-*.json), by the list each is filed under, and
// the entries the lake held before that were given the lists' tags (held). Each item two lists hold is filed under the
// first: the events before the documents and the atlas, the religions and the documents before the atlas.
const CANON_4DEC = {
  ideas: [
    'Q317', 'Q2979', 'Q7269', 'Q7275', 'Q29071', 'Q29524', 'Q44405', 'Q47217', 'Q79751', 'Q157136', 'Q179671',
    'Q188843', 'Q193476', 'Q207982', 'Q284289', 'Q285950', 'Q428539', 'Q552284', 'Q593682', 'Q687031', 'Q695868',
    'Q750630', 'Q753861', 'Q1324222', 'Q2251784', 'Q2466570', 'Q2469844', 'Q2914650', 'Q3289782', 'Q7184037',
    'Q23018230',
  ],
  schools: [
    'Q56506', 'Q80895', 'Q151843', 'Q154605', 'Q219087', 'Q295354', 'Q302285', 'Q496647', 'Q529021', 'Q531186',
    'Q605189', 'Q647525', 'Q679595', 'Q690689', 'Q727480', 'Q831550', 'Q923955', 'Q1051065', 'Q1118654', 'Q1139524',
    'Q1194366', 'Q1229663', 'Q1283371', 'Q1334000', 'Q1366712', 'Q1420933', 'Q1474578', 'Q1492519', 'Q1593728',
    'Q1857641', 'Q1907788', 'Q1977515', 'Q1977531', 'Q2289477', 'Q2353818', 'Q2916942', 'Q3036279', 'Q4273442',
    'Q4698988', 'Q4849975', 'Q5168492', 'Q5186720', 'Q5953349', 'Q17148542',
  ],
  organisations: [
    'Q8880', 'Q8889', 'Q8901', 'Q161549', 'Q191703', 'Q194284', 'Q206682', 'Q217172', 'Q295875', 'Q329888', 'Q702073',
    'Q4173083', 'Q7268405', 'Q108556886',
  ],
  events: [
    'Q6683', 'Q8690', 'Q11409', 'Q12583', 'Q48537', 'Q58715', 'Q80034', 'Q80330', 'Q124425', 'Q129864', 'Q133132',
    'Q150229', 'Q151423', 'Q152006', 'Q162401', 'Q164432', 'Q173457', 'Q179250', 'Q180897', 'Q186356', 'Q187152',
    'Q187650', 'Q191282', 'Q192050', 'Q192408', 'Q201684', 'Q216702', 'Q254106', 'Q273348', 'Q304121', 'Q316817',
    'Q550452', 'Q673175', 'Q1123201', 'Q2885072', 'Q10701282',
  ],
  individuals: [
    'Q720', 'Q1405', 'Q3044', 'Q5809', 'Q7192', 'Q7197', 'Q7207', 'Q8589', 'Q8605', 'Q9045', 'Q11812', 'Q19074',
    'Q28938', 'Q33550', 'Q36359', 'Q36450', 'Q44205', 'Q44272', 'Q52938', 'Q60030', 'Q73646', 'Q76575', 'Q76746',
    'Q76762', 'Q77144', 'Q87882', 'Q115652', 'Q131805', 'Q151523', 'Q156058', 'Q159917', 'Q160640', 'Q168041',
    'Q179910', 'Q184169', 'Q186123', 'Q188569', 'Q190944', 'Q192839', 'Q193670', 'Q201538', 'Q205162', 'Q206460',
    'Q215562', 'Q267605', 'Q299431', 'Q315357', 'Q333425', 'Q353924', 'Q364463', 'Q455088', 'Q494287', 'Q549791',
    'Q557507', 'Q608112', 'Q933059', 'Q1108658', 'Q1363346', 'Q2342011', 'Q2634998', 'Q2663882', 'Q2744371',
    'Q2926412', 'Q3017939', 'Q3105411', 'Q3418807', 'Q3435538', 'Q4679954', 'Q4864616', 'Q5200058', 'Q5611975',
    'Q6133798', 'Q6283591', 'Q6504067', 'Q6774399', 'Q8020508', 'Q8048184',
  ],
  religions: [
    'Q432', 'Q748', 'Q1841', 'Q5043', 'Q7953', 'Q9089', 'Q9232', 'Q9268', 'Q9316', 'Q9585', 'Q9592', 'Q9598', 'Q9601',
    'Q9603', 'Q23540', 'Q26403', 'Q33203', 'Q35032', 'Q45584', 'Q48362', 'Q49376', 'Q49377', 'Q75809', 'Q80970',
    'Q93191', 'Q101849', 'Q104319', 'Q106687', 'Q110223', 'Q132265', 'Q144333', 'Q165580', 'Q170208', 'Q172175',
    'Q178169', 'Q194253', 'Q205644', 'Q230386', 'Q234953', 'Q243551', 'Q245177', 'Q269785', 'Q483654', 'Q483889',
    'Q483978', 'Q747802', 'Q812767', 'Q842798', 'Q849345', 'Q1133485', 'Q6423963',
  ],
  documents: [
    'Q9724', 'Q30925', 'Q40591', 'Q122371', 'Q122804', 'Q127912', 'Q133536', 'Q154091', 'Q154483', 'Q157506',
    'Q157648', 'Q167457', 'Q169759', 'Q171328', 'Q181978', 'Q212143', 'Q214524', 'Q217334', 'Q217450', 'Q277476',
    'Q318161', 'Q391358', 'Q509858', 'Q622099', 'Q633110', 'Q695379', 'Q702056', 'Q741304', 'Q812981', 'Q843940',
    'Q858036', 'Q877399', 'Q971176', 'Q979108', 'Q980029', 'Q1390816', 'Q1497435', 'Q1661579', 'Q1769635', 'Q2066389',
    'Q2088649', 'Q2102143', 'Q2273966', 'Q2287584', 'Q2302857', 'Q2468823', 'Q2629473', 'Q2719827', 'Q2745432',
    'Q2961211', 'Q3030211', 'Q3042723', 'Q3224947', 'Q3367946', 'Q3412537', 'Q4156977', 'Q4162638', 'Q4668993',
    'Q4751685', 'Q5086771', 'Q5148423', 'Q5164346', 'Q5468320', 'Q6670316', 'Q7170526', 'Q7726953', 'Q16680905',
    'Q17502440', 'Q19082348', 'Q25631184', 'Q30887874', 'Q42188309', 'Q55921537', 'Q55934386', 'Q56091124',
    'Q56091444', 'Q56336028', 'Q56455853', 'Q56802990', 'Q58536603', 'Q59266512', 'Q62655310', 'Q65185187',
    'Q95624604', 'Q110558954', 'Q110559068', 'Q121768348', 'Q126398066', 'Q129561144', 'Q131708017', 'Q139702081',
    'Q139729634', 'Q139811734', 'Q140144091',
  ],
  atlas: [
    'Q75', 'Q401', 'Q1932', 'Q5687', 'Q5699', 'Q7181', 'Q11188', 'Q11764', 'Q11772', 'Q12546', 'Q12554', 'Q12567',
    'Q13582', 'Q17161', 'Q28208', 'Q28567', 'Q33745', 'Q35355', 'Q36288', 'Q37068', 'Q37110', 'Q41642', 'Q42005',
    'Q47672', 'Q48314', 'Q48685', 'Q51644', 'Q52847', 'Q58947', 'Q76026', 'Q79791', 'Q83164', 'Q83418', 'Q83944',
    'Q124988', 'Q126936', 'Q131192', 'Q132659', 'Q133641', 'Q134178', 'Q135364', 'Q139377', 'Q146246', 'Q152004',
    'Q153836', 'Q153867', 'Q154764', 'Q157123', 'Q159766', 'Q161078', 'Q163607', 'Q168518', 'Q169390', 'Q170603',
    'Q170604', 'Q171283', 'Q172613', 'Q179997', 'Q180548', 'Q181264', 'Q184716', 'Q186075', 'Q188371', 'Q191721',
    'Q192522', 'Q193155', 'Q193292', 'Q199820', 'Q200485', 'Q201038', 'Q206789', 'Q209217', 'Q211435', 'Q213649',
    'Q214078', 'Q215262', 'Q217200', 'Q219279', 'Q230407', 'Q234197', 'Q257758', 'Q263985', 'Q269678', 'Q275918',
    'Q282843', 'Q309333', 'Q323904', 'Q333661', 'Q418151', 'Q472802', 'Q474184', 'Q477862', 'Q478805', 'Q487420',
    'Q636771', 'Q656515', 'Q661566', 'Q735349', 'Q736839', 'Q755709', 'Q767253', 'Q787170', 'Q826781', 'Q828435',
    'Q843745', 'Q849680', 'Q858288', 'Q864737', 'Q888574', 'Q917435', 'Q951383', 'Q952080', 'Q956129', 'Q976887',
    'Q1048268', 'Q1052095', 'Q1059758', 'Q1122859', 'Q1207629', 'Q1225170', 'Q1320053', 'Q1335343', 'Q1340267',
    'Q1489259', 'Q1778604', 'Q1853339', 'Q2001966', 'Q2354629', 'Q2519192', 'Q2577772', 'Q2588711', 'Q2634334',
    'Q4691908', 'Q5308718', 'Q5402094', 'Q5775114', 'Q12859788', 'Q13925462', 'Q18293488', 'Q18578423', 'Q25591101',
  ],
  held: [
    'Q488', 'Q1541', 'Q6241', 'Q9358', 'Q11146', 'Q13526', 'Q13575', 'Q33143', 'Q35802', 'Q38789', 'Q40949', 'Q46083',
    'Q52418', 'Q52843', 'Q57186', 'Q58848', 'Q60708', 'Q60887', 'Q75756', 'Q78477', 'Q79911', 'Q126462', 'Q150701',
    'Q151616', 'Q151622', 'Q154697', 'Q155059', 'Q159950', 'Q160460', 'Q165725', 'Q170314', 'Q171174', 'Q178810',
    'Q179121', 'Q181133', 'Q183244', 'Q188958', 'Q190656', 'Q192424', 'Q200790', 'Q207318', 'Q215112', 'Q268919',
    'Q275595', 'Q358561', 'Q371394', 'Q438839', 'Q518886', 'Q748780', 'Q829875', 'Q1414298', 'Q1852084', 'Q2389457',
    'Q2698984', 'Q3482308',
  ],
};
const NEW_4DEC = new Set(Object.values(CANON_4DEC).flat());
const byNumber = (a, b) => a.slice(1) - b.slice(1);
test('canon: the list holds every item of the review, in its tier: 180 of Tier 1, 24 of Tier 2 and 42 bodies of F5', () => {
  assert.deepEqual([CANON_TIER1.length, CANON_TIER2.length, CANON_F5.length], [180, 24, 42]);
  assert.equal(CANON.length, 246 + NEW_4DEC.size);
  for (const [tier, list] of [[1, CANON_TIER1], [2, CANON_TIER2], [null, CANON_F5]]) {
    assert.deepEqual(CANON.filter(i => i.tier === tier && !NEW_4DEC.has(i.q)).map(i => i.q).sort(byNumber), list, `tier ${tier}`);
    if (tier === null) assert.ok(list.every(q => CANON_BY_QID.get(q).refs.includes('F5')), 'an F5 body names F5');
  }
});

test('canon: the lists of 4 December 2026 are in, each item under its list, held where the lake held it', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(CANON_4DEC).map(([k, v]) => [k, v.length])),
    { ideas: 31, schools: 44, organisations: 14, events: 36, individuals: 77, religions: 51, documents: 94, atlas: 141, held: 55 });
  assert.equal(NEW_4DEC.size, 543, 'no item in two lists');
  for (const [list, qs] of Object.entries(CANON_4DEC)) {
    const got = CANON.filter(i => NEW_4DEC.has(i.q) && (list === 'held' ? i.held : !i.held && i.list === list)).map(i => i.q).sort(byNumber);
    assert.deepEqual(got, qs, list);
  }
  // A held entry keeps its own names and type; a document names what it belongs to; a cited work holds no text.
  for (const i of CANON.filter(x => NEW_4DEC.has(x.q))) {
    // (The Balfour Declaration is filed under the events, the first list to hold it, and keeps the documents list's tie.)
    if (i.belongsTo) assert.ok(i.belongsTo.length && i.belongsTo.every(q => QID.test(q)), `${i.q}: belongsTo`);
    if (i.cite) assert.ok(i.cite.title && i.cite.textHeld === false && i.cite.readFrom.length, `${i.q}: a citation, and no text`);
  }
  assert.deepEqual(CANON_BY_QID.get('Q157506').belongsTo, ['Q12562'], 'the Ninety-five Theses: a document of the Reformation');
  assert.deepEqual(CANON_BY_QID.get('Q150995').tags.map(([g, v]) => `${g}:${v}`), ["Primary source on:Thirty Years' War"]);
  assert.ok(CANON.filter(i => i.cite).length >= 30, 'the cite-only works');
});

// The references whose pages were read again on 26 November 2026 (Wikipedia's Vital articles level 3 and level 4
// History, its List of intergovernmental organizations and English school article, and the SEP), and the items each
// names: a code stands beside an item only where its page names it. The review's blanket columns ("VA3,VA4H",
// "VA3,IGO", "VA3,SEP") had given VA3 to 56 items it does not list, IGO to the parties and to bodies the list does not
// hold, and ES and SEP to items neither names (the second reader). A code added to an item must be read first and
// added here.
// The lists of 4 December 2026 read VA3, VA4H, IGO, ES and the SEP again that day, and add the items each names.
const CANON_NAMED_BY = {
  VA3: [
    'Q23', 'Q91', 'Q361', 'Q362', 'Q432', 'Q458', 'Q517', 'Q720', 'Q748', 'Q859', 'Q868', 'Q1001', 'Q1048', 'Q1065',
    'Q1405', 'Q2269', 'Q3044', 'Q4604', 'Q5043', 'Q6186', 'Q6199', 'Q6206', 'Q6216', 'Q6223', 'Q6229', 'Q6235',
    'Q6534', 'Q7167', 'Q7169', 'Q7174', 'Q7178', 'Q7192', 'Q7207', 'Q7260', 'Q7272', 'Q8023', 'Q8409', 'Q8589',
    'Q8605', 'Q8683', 'Q8698', 'Q9089', 'Q9232', 'Q9268', 'Q9294', 'Q9312', 'Q9316', 'Q9353', 'Q9585', 'Q9592',
    'Q9598', 'Q9601', 'Q12562', 'Q23540', 'Q35032', 'Q36359', 'Q36450', 'Q48362', 'Q101638', 'Q132265', 'Q179848',
    'Q192769', 'Q230533', 'Q483654', 'Q812767',
  ],
  VA4H: [
    'Q361', 'Q362', 'Q488', 'Q1932', 'Q2269', 'Q2487', 'Q2763', 'Q3588', 'Q5699', 'Q6534', 'Q6683', 'Q8663', 'Q8669',
    'Q8676', 'Q8683', 'Q8690', 'Q8698', 'Q8707', 'Q8729', 'Q8736', 'Q8740', 'Q10806', 'Q10859', 'Q11409', 'Q11764',
    'Q11772', 'Q12546', 'Q12554', 'Q12562', 'Q12567', 'Q12583', 'Q17161', 'Q28208', 'Q28567', 'Q33143', 'Q33745',
    'Q35355', 'Q36288', 'Q37110', 'Q38789', 'Q40949', 'Q41642', 'Q42005', 'Q46083', 'Q46362', 'Q48537', 'Q51122',
    'Q52418', 'Q58715', 'Q58947', 'Q75756', 'Q76026', 'Q78994', 'Q79791', 'Q79911', 'Q80034', 'Q80330', 'Q83164',
    'Q83418', 'Q124425', 'Q124988', 'Q126065', 'Q126936', 'Q128160', 'Q129053', 'Q129864', 'Q131192', 'Q133132',
    'Q133641', 'Q134178', 'Q135364', 'Q139377', 'Q146246', 'Q150229', 'Q150701', 'Q150995', 'Q151423', 'Q151616',
    'Q151622', 'Q152004', 'Q152006', 'Q153836', 'Q154697', 'Q154705', 'Q154764', 'Q159766', 'Q159950', 'Q161227',
    'Q162401', 'Q164432', 'Q165725', 'Q168518', 'Q169390', 'Q170314', 'Q172613', 'Q173457', 'Q178810', 'Q179250',
    'Q179848', 'Q179975', 'Q180548', 'Q180897', 'Q181264', 'Q184716', 'Q185729', 'Q186075', 'Q186356', 'Q187152',
    'Q187650', 'Q188371', 'Q191282', 'Q192050', 'Q192408', 'Q192522', 'Q192769', 'Q193292', 'Q200485', 'Q200790',
    'Q201038', 'Q201684', 'Q206789', 'Q207318', 'Q209217', 'Q213649', 'Q214078', 'Q215112', 'Q215262', 'Q216702',
    'Q217200', 'Q230533', 'Q234197', 'Q254106', 'Q273348', 'Q275918', 'Q304121', 'Q316817', 'Q333661', 'Q371394',
    'Q382861', 'Q418151', 'Q478805', 'Q545449', 'Q550452', 'Q636771', 'Q661566', 'Q673175', 'Q689128', 'Q748780',
    'Q767253', 'Q828435', 'Q829875', 'Q849680', 'Q858288', 'Q888574', 'Q896666', 'Q952080', 'Q956129', 'Q1048268',
    'Q1052095', 'Q1059758', 'Q1123201', 'Q1207629', 'Q1225170', 'Q1340267', 'Q2634334', 'Q2885072', 'Q5308718',
    'Q10701282', 'Q13925462',
  ],
  IGO: [
    'Q458', 'Q1065', 'Q4230', 'Q4264', 'Q7159', 'Q7164', 'Q7172', 'Q7184', 'Q7768', 'Q7779', 'Q7785', 'Q7795',
    'Q7801', 'Q7804', 'Q7809', 'Q7817', 'Q7825', 'Q8475', 'Q8908', 'Q17495', 'Q19771', 'Q37470', 'Q38130', 'Q41550',
    'Q41644', 'Q41984', 'Q42262', 'Q47488', 'Q47543', 'Q81299', 'Q83201', 'Q123759', 'Q151991', 'Q159454', 'Q170424',
    'Q170481', 'Q183725', 'Q188532', 'Q188592', 'Q188822', 'Q190008', 'Q191384', 'Q191582', 'Q191703', 'Q193235',
    'Q193272', 'Q205995', 'Q206682', 'Q217172', 'Q233611', 'Q243630', 'Q277252', 'Q294278', 'Q295875', 'Q318693',
    'Q340195', 'Q376150', 'Q380340', 'Q485207', 'Q496967', 'Q605326', 'Q656801', 'Q663492', 'Q782942', 'Q789769',
    'Q827525', 'Q842490', 'Q899770', 'Q1043527', 'Q1764511', 'Q3772571', 'Q4173083', 'Q7268405', 'Q108556886',
  ],
  ES: [
    'Q9312', 'Q154959', 'Q156058', 'Q188181', 'Q549791', 'Q1342733', 'Q1474578', 'Q1783023', 'Q2634998', 'Q4679954',
    'Q6774399', 'Q7234129',
  ],
  SEP: [
    'Q859', 'Q868', 'Q1048', 'Q1541', 'Q2979', 'Q4604', 'Q6199', 'Q6206', 'Q6527', 'Q7167', 'Q7197', 'Q8409', 'Q8458',
    'Q9235', 'Q9312', 'Q9353', 'Q9358', 'Q9387', 'Q9438', 'Q11812', 'Q15975', 'Q29524', 'Q35802', 'Q37621', 'Q42008',
    'Q44272', 'Q44918', 'Q47217', 'Q57186', 'Q58848', 'Q60025', 'Q60030', 'Q60887', 'Q77144', 'Q77148', 'Q79896',
    'Q101638', 'Q126462', 'Q131805', 'Q140694', 'Q151523', 'Q154959', 'Q160460', 'Q160590', 'Q178598', 'Q184169',
    'Q188569', 'Q188843', 'Q188958', 'Q190656', 'Q190944', 'Q192125', 'Q193670', 'Q204886', 'Q205162', 'Q207982',
    'Q215562', 'Q315357', 'Q552284', 'Q687031', 'Q847198', 'Q877848', 'Q1326430', 'Q2914650',
  ],
};
test('canon: a reference read again names each item that cites it, and no other', () => {
  for (const [code, list] of Object.entries(CANON_NAMED_BY)) assert.deepEqual(CANON.filter(i => i.refs.includes(code)).map(i => i.q).sort(byNumber), list, code);
  // The context the page shows names those references alone (Tocqueville's was "VA3 …; SEP …", neither naming him).
  assert.equal(canonContext(CANON_BY_QID.get('Q140694').refs), 'VM’s canon list, from the references named: SEP (Stanford Encyclopedia of Philosophy)');
  assert.deepEqual(CANON_BY_QID.get('Q188532').refs, ['IGO', 'MEM'], 'Bretton Woods: IGO names it in a "See also"; VA3 and VA4H do not');
});

test('aliases: an item of the canon list keeps its reviewed names instead of Wikidata’s, as does an item of ALIAS_OVERRIDES; every other record as before', () => {
  assert.deepEqual(recordAliases(['CP', 'Party', 'L'], 'L', ['Duke'], ['Reviewed name', 'Reviewed name', 'L', 'Other,']), ['Reviewed name', 'Other', 'Duke']);
  assert.deepEqual(recordAliases(['CP', 'Party', 'L'], 'L', ['Duke'], []), ['Duke'], 'an empty reviewed list keeps no Wikidata name');
  assert.deepEqual(recordAliases(['CP', 'Party', 'L'], 'L', ['Duke']), ['CP', 'Party', 'Duke']);
  // The canon list's names first; else the names held against vandalised Wikidata aliases (ALIAS_OVERRIDES, 3 December 2026).
  assert.match(text('lake/scripts/build.mjs'), /recordAliases\([^\n]*CANON_BY_QID\.get\(q\)\?\.aliases \?\? aliasOverride\.get\(q\), q\)/);
});

test('index rows: a description longer than 80 characters is cut at a word and ends "…"', () => {
  const { shortDesc } = resolveFns;
  const saakashvili = 'Georgian and Ukrainian politician, third President of Georgia (2004–2013) and Governor of Odesa Oblast (2015–2016)';
  assert.equal(shortDesc(saakashvili, 80), 'Georgian and Ukrainian politician, third President of Georgia (2004–2013) and…');
  assert.equal(shortDesc('A short one', 80), 'A short one');
  assert.equal(shortDesc('x'.repeat(80), 80), 'x'.repeat(80), 'exactly the limit stays whole');
  assert.equal(shortDesc('x'.repeat(90), 80), 'x'.repeat(79) + '…', 'one long word is cut at the limit');
  assert.equal(shortDesc('a'.repeat(70) + ', b ' + 'c'.repeat(20), 80), 'a'.repeat(70) + ', b…');
  assert.equal(shortDesc('a'.repeat(76) + ', bcdefgh', 80), 'a'.repeat(76) + '…', 'the cut’s trailing comma goes');
  for (const s of [saakashvili, 'y '.repeat(60), 'z'.repeat(200)]) assert.ok(shortDesc(s, 80).length <= 80);
  // The second reader (26 November 2026): a description that fits is left as it is, a no-break space or a double one
  // too (fifteen rows had theirs rewritten); a long first word is not cut inside a surrogate pair; and an opening
  // bracket or quote at the cut goes with the punctuation.
  assert.equal(shortDesc('Minister of State', 80), 'Minister of State');
  assert.equal(shortDesc('one  two', 80), 'one  two');
  assert.equal(shortDesc('a'.repeat(78) + '\u{1D400}\u{1D400}bbbb', 80), 'a'.repeat(78) + '…', 'no lone surrogate');
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(shortDesc('a'.repeat(77) + '\u{1D400}'.repeat(5), 80)));
  for (const open of ['(', '[', '{', '“', '‘', '«']) assert.equal(shortDesc('a'.repeat(78) + open + 'b'.repeat(10), 80), 'a'.repeat(78) + '…', `"${open}" at the cut goes`);
  assert.equal(shortDesc('a'.repeat(70) + ' "said" ' + 'c'.repeat(20), 80), 'a'.repeat(70) + ' "said"…', 'a closing straight quote stays');
  assert.match(text('lake/scripts/build.mjs'), /index\.push\(\[q, r\.name \|\| r\.label, r\.type, shortDesc\(r\.desc, 80\)/);
});

// Each row's description is what shortDesc makes of its record's (the second reader: the earlier test let any prefix
// that ended "…" pass, a cut mid-word among them), and none ends inside a word.
test('committed lake: no index row’s description stops mid-word', () => {
  const { shortDesc } = resolveFns;
  const recs = lakeRecords(), bad = [];
  for (const r of read('lake/data/index.json').rows) {
    const full = String(recs.get(r[0])?.desc ?? '');
    const flat = full.replace(/\s+/g, ' ').trim(), kept = r[3].endsWith('…') ? r[3].slice(0, -1) : null;
    if (r[3] !== shortDesc(full, 80) || (kept !== null && /\S/.test(flat[kept.length] ?? ' ') && !/[\s,;:.\-–—(\[{“‘«]/.test(flat[kept.length]) && kept.includes(' '))) bad.push(`${r[0]} ${r[1]}: ${r[3]}`);
    if (bad.length > 10) break;
  }
  assert.deepEqual(bad, []);
});

// F10. Every item of the list, of every tier (Tier 1 since 25 November 2026; Tier 2, the religions, the documents, the
// atlas's subjects and the F5 bodies since 4 December 2026), has its entry and its type, carries each tag the list gives
// it with its reference as the note, and has at least one tag of its school, its kind, its parent or its event type:
// School (its school); Ideology, Field, Theory or Movement (what kind of idea it is, or what a body or a person works
// in); Member of, Conflict, Branch of or Primary source on (the body, the war or the religion it is part of, or the
// subject a document belongs to: Wikidata's P279 and P361 walked by beliefs.mjs, and the PSS's rule A2); Event type. The
// exceptions are the items no reference read gives such a tag and Wikidata gives none either: each is named here, and
// canon.mjs says why (its `untagged`).
const KIND_GROUPS = ['School', 'Ideology', 'Field', 'Theory', 'Movement', 'Member of', 'Conflict', 'Branch of', 'Primary source on', 'Event type'];
// Seven left this list at the build of 4 December 2026: colonialism, communism, fascism, Marxism, Nazism and
// counter-insurgency gained a "Branch of" tag from Wikidata's P279 (beliefs.mjs), and the Peace of Westphalia its
// "Primary source on" tag (the PSS's rule A2).
const CANON_UNTAGGED = {
  Q44918: 'rule of law', Q79896: 'separation of powers', Q1472670: 'new world order', Q6216: 'liberalism',
  Q7169: 'conservatism', Q7272: 'socialism', Q6199: 'anarchism', Q6206: 'capitalism', Q6229: 'authoritarianism',
  Q180490: 'populism', Q209158: 'Christian democracy', Q1661415: 'green politics', Q7260: 'imperialism',
  Q7174: 'democracy', Q204886: 'federalism', Q847198: 'just war theory', Q7768: 'ASEAN',
  Q123759: 'Organization of American States', Q485207: 'Shanghai Cooperation Organisation', Q243630: 'BRICS',
  Q7795: 'Organization of the Petroleum Exporting Countries', Q7785: 'Commonwealth of Nations', Q1764511: 'G7',
  Q19771: 'G20', Q37470: 'United Nations Security Council', Q41644: 'Warsaw Pact',
  Q7801: 'International Court of Justice', Q81299: 'Organization for Security and Co-operation in Europe',
  Q83201: 'Non-Aligned Movement', Q12562: 'Protestant Reformation', Q192769: 'American Revolution',
  Q689128: 'Haitian Revolution', Q2269: 'Industrial Revolution', Q46362: 'Congress of Vienna',
  Q3588: 'European Revolutions of 1848', Q154705: 'unification of Germany', Q51122: 'Unification of Italy',
  Q8707: 'Meiji Restoration', Q179848: 'Scramble for Africa', Q8698: 'Great Depression', Q230533: 'decolonization',
  Q126065: 'Iranian Revolution', Q10806: 'September 11 attacks', Q188532: 'Bretton Woods system',
  Q6534: 'French Revolution', Q8729: 'Russian Revolution', Q129053: 'partition of India', Q8683: 'Cold War',
  Q382861: 'Revolutions of 1989',
};
// The items of the other tiers, and of the lists of 4 December 2026, that no reference read tags and whose Wikidata
// classes give no tag of a kind either (pinned from the lake built that day): a religion whose parent is not one of
// the list's religions (Christianity, Islam), a document whose subject Wikidata ties to it by no statement (the rule A2),
// an atlas subject the atlas names only, a body or a person no reference names in a group the lake has.
const CANON_UNTAGGED_4DEC = {
  Q191384: 'International Bank for Reconstruction and Development',
  Q1043527: 'Multilateral Investment Guarantee Agency', Q827525: 'International Development Association',
  Q899770: 'International Centre for Settlement of Investment Disputes',
  Q294278: 'Organisation of African, Caribbean and Pacific States', Q47543: 'Organisation of Islamic Cooperation',
  Q8908: 'Council of Europe', Q17495: 'Universal Postal Union', Q233611: 'International Hydrographic Organization',
  Q7886981: 'ASEAN Regional Forum', Q3772571: 'Caribbean Development Bank',
  Q1137381: 'Arab Fund for Economic and Social Development', Q624307: 'Arab Monetary Fund',
  Q4783148: 'Arab Bank for Economic Development in Africa', Q2029901: 'OHADA',
  Q380340: 'Organization of the Black Sea Economic Cooperation', Q4230: 'Union of South American Nations',
  Q789769: 'Council of the Baltic Sea States', Q190008: 'Central American Bank for Economic Integration',
  Q605326: 'World Customs Organization', Q939743: 'Parliamentary Assembly of the Council of Europe',
  Q842008: 'Politburo of the Central Committee of the Communist Party of the Soviet Union', Q191582: 'COMECON',
  Q4264: 'Mercosur', Q183725: "International Workingmen's Association", Q193235: 'Delian League',
  Q7779: 'Commonwealth of Independent States', Q177859: 'Triple Entente', Q42908: 'Hanseatic League',
  Q277252: 'Southeast Asia Treaty Organization', Q154640: 'Holy Alliance',
  Q3289782: 'syncretic politics', Q23018230: 'alt-right', Q753861: 'Realpolitik', Q7275: 'State (polity)',
  Q179671: 'nation state', Q207982: 'Political legitimacy', Q47217: 'civil disobedience',
  Q552284: 'distributive justice', Q2914650: 'identity politics', Q7269: 'monarchy', Q44405: 'theocracy',
  Q79751: 'oligarchy', Q1324222: 'Eurasianism', Q2469844: 'geoeconomics', Q593682: 'sphere of influence',
  Q219087: 'military strategy', Q80895: 'guerrilla warfare', Q831550: 'attrition warfare', Q161549: 'European Coal and Steel Community',
  Q2663882: 'Graham T. Allison', Q186123: 'Francis Fukuyama',
  Q194284: 'General Agreement on Tariffs and Trade', Q8889: 'European Parliament',
  Q4173083: 'Eurasian Economic Union', Q191703: 'Organisation of African Unity', Q295875: 'ANZUS',
  Q7268405: 'Quadrilateral Security Dialogue', Q108556886: 'AUKUS', Q702073: 'Concert of Europe',
  Q206682: 'Fourth International', Q58715: 'Great Leap Forward', Q8690: 'Cultural Revolution', Q11409: 'apartheid',
  Q10701282: 'Atlantic slave trade', Q152006: 'partitions of Poland', Q304121: 'New Imperialism',
  Q201684: 'Wall Street crash of 1929', Q186356: 'New Deal', Q48537: 'civil rights movement', Q216702: 'Great Game',
  Q192408: 'Taiping Rebellion', Q150229: 'Boxer Rebellion', Q2885072: 'Cambodian genocide',
  Q129864: 'Indian Mutiny of 1857', Q80034: 'Armenian Genocide', Q124425: 'Iron Curtain',
  Q179250: 'French invasion of Russia', Q151423: 'congress of Berlin', Q187650: 'Great Purge',
  Q162401: 'Prague Spring', Q133132: 'Paris Commune', Q173457: 'Dreyfus affair', Q9045: 'Chanakya',
  Q36359: 'Hammurabi', Q8589: 'Ashoka', Q7192: 'Qin Shi Huang', Q1405: 'Augustus', Q3044: 'Charlemagne',
  Q7207: 'Elizabeth I', Q5043: 'Christianity', Q35032: 'Eastern Orthodox Church', Q432: 'Islam', Q9268: 'Judaism',
  Q812767: 'Shinto', Q9598: 'Taoism', Q748: 'Buddhism', Q9089: 'Hinduism', Q9232: 'Jainism', Q9316: 'Sikhism',
  Q9601: 'Zoroastrianism', Q849345: 'Shaktism', Q80970: 'Orthodox Judaism', Q1133485: 'Reform Judaism',
  Q9603: 'Sufism', Q49377: 'Oriental Orthodox churches', Q747802: 'Mormonism', Q843940: 'Common Sense',
  Q858036: 'Federalist Papers', Q169759: 'Declaration of the Rights of Man and of the Citizen',
  Q971176: 'French Constitution of 1791', Q2287584: 'Reflections on the Revolution in France',
  Q17502440: 'Haitian Declaration of Independence', Q1390816: 'Factory Acts',
  Q3224947: 'The Memorial of Saint Helena', Q695379: 'Frankfurt Constitution', Q4156977: 'Declaration of Sentiments',
  Q702056: 'Charter Oath', Q122804: 'Constitution of the Empire of Japan', Q157648: 'Fourteen Points',
  Q65185187: 'Meine Kriegserinnerungen 1914–1918', Q30925: 'Ten Days that Shook the World',
  Q2745432: 'Spanish Constitution of 1931', Q181978: 'Atlantic Charter', Q277476: 'Potsdam Agreement',
  Q19082348: 'Yalta Conference Agreement', Q5468320: 'Foreign Relations of the United States',
  Q2719827: 'The Story of My Experiments with Truth', Q4162638: 'Long Telegram', Q3367946: 'NSC-68',
  Q9724: 'Pentagon Papers', Q2629473: 'United Nations General Assembly Resolution 1514',
  Q25631184: 'The Report of the Iraq Inquiry', Q318161: 'Helsinki Accords', Q2302857: '9/11 Commission Report',
  Q2066389: 'Statute of the International Court of Justice', Q133536: 'Geneva Conventions',
  Q2088649: 'Fascist Manifesto', Q741304: 'J’accuse…!', Q812981: 'Answering the Question: What Is Enlightenment?',
  Q509858: 'Socialism: Utopian and Scientific', Q633110: 'Carta de Jamaica',
  Q3030211: 'Discours sur le libre-échange', Q42188309: 'The Crisis in the German Social-Democracy',
  Q980029: 'X Article', Q55921537: 'The Clash of Civilizations?',
  Q55934386: 'Back to the Future: Instability in Europe after the Cold War', Q58536603: 'Soft Power',
  Q56336028: 'The Unipolar Moment', Q7726953: 'The Coming Anarchy', Q2273966: 'Politics and the English Language',
  Q2102143: 'The Sinews of Peace', Q56091124: 'The False Promise of International Institutions',
  Q212143: 'The Doctrine of Fascism', Q3412537: 'What is a Nation?',
  Q140144091: 'Organized violence 1989–2022, and the return of conflict between states',
  Q95624604: 'Global Nationalism in Times of the COVID-19 Pandemic', Q59266512: 'What is maritime security?',
  Q126398066: 'Renewable energy and geopolitics: A review', Q129561144: 'The contact hypothesis re-evaluated',
  Q131708017: 'Decolonizing Post-Colonial Studies and Paradigms of Political-Economy: Transmodernity, Decolonial Thinking, and Global Coloniality',
  Q139811734: 'Para além do Pensamento Abissal: Das linhas globais a uma ecologia de saberes',
  Q139729634: 'A theory of migration: the aspirations-capabilities framework',
  Q139702081: 'Armed Conflict 1946-2001: A New Dataset', Q56802990: 'Greed and grievance in civil war',
  Q56091444: 'Ethnicity, Insurgency, and Civil War', Q4751685: 'Anarchy is What States Make of It',
  Q56455853: 'Alliance Formation and the Balance of World Power',
  Q5148423: 'Colonial origins of comparative development', Q83944: 'human evolution', Q171283: 'Homo',
  Q858288: 'early human migrations', Q2588711: 'Prehistory of Australia', Q13925462: 'peopling of the Americas',
  Q180548: 'neolithic revolution', Q952080: 'history of agriculture', Q192522: 'Çatalhöyük', Q5687: 'Jericho',
  Q1207629: 'cradle of civilization', Q168518: 'Uruk', Q5699: 'Ur', Q35355: 'Sumer', Q37110: 'pharaoh',
  Q1340267: 'history of writing', Q401: 'cuneiform', Q132659: 'Egyptian hieroglyphs', Q1059758: 'Bronze Age collapse',
  Q269678: 'ancient Near East', Q230407: 'Kingdom of Israel', Q48685: 'Kingdom of Judah', Q11764: 'Iron Age',
  Q153836: 'Caral–Supe civilization', Q219279: 'Caral', Q41642: 'Phoenicia', Q11772: 'Ancient Greece',
  Q843745: 'Classical Greece', Q17161: 'Etruscans', Q201038: 'Roman Kingdom', Q215262: 'Vedic period',
  Q47672: 'Terracotta Army', Q135364: 'Olmecs', Q28567: 'Maya civilization', Q172613: 'Teotihuacan',
  Q131192: 'Migration Period', Q51644: 'Early Christianity', Q12554: 'Middle Ages', Q275918: 'Muslim conquests',
  Q12567: 'Vikings', Q213649: 'Viking Age', Q83418: 'Normans', Q200485: 'Norman conquest of England',
  Q36288: 'Silk Road', Q157123: 'Carolingian Renaissance', Q755709: 'Renaissance of the 12th century',
  Q12546: 'Crusades', Q5402094: 'barbarian kingdom', Q146246: 'Francia', Q126936: 'Visigothic Kingdom',
  Q42005: 'Black Death', Q154764: 'Investiture controversy', Q79791: 'Reconquista', Q28208: 'Goryeo',
  Q193292: 'Heian period', Q736839: 'Kamakura shogunate', Q163607: 'Angkor', Q234197: 'Srivijaya',
  Q888574: 'Pagan kingdom', Q206789: 'Ghana Empire', Q209217: 'Great Zimbabwe', Q139377: 'Kingdom of Aksum',
  Q309333: 'Mansa Musa', Q826781: 'Polynesian navigation', Q1052095: 'Mississippian culture',
  Q478805: 'Ancestral Puebloans', Q333661: 'Cahokia', Q5308718: 'early modern period', Q133641: 'Age of Discovery',
  Q18578423: 'voyages by Christopher Columbus', Q1225170: 'Magellan-Elcano expedition',
  Q951383: 'The Portuguese discovery of the sea route to India', Q828435: 'Spanish conquest of the Aztec Empire',
  Q636771: 'Spanish conquest of the Inca Empire', Q170603: 'New Spain', Q211435: 'Viceroyalty of Peru',
  Q184716: 'European colonization of the Americas', Q179997: 'Thirteen Colonies', Q170604: 'New France',
  Q767253: 'Columbian Exchange', Q1778604: 'spice trade', Q159766: 'Dutch East India Company',
  Q323904: 'Portuguese India', Q656515: 'Global spread of the printing press', Q2577772: 'Wars of the Three Kingdoms',
  Q1122859: 'Nanban trade period', Q1335343: 'Jesuit missions in China', Q214078: 'Scientific Revolution',
  Q661566: 'Dutch Golden Age', Q4691908: 'Age of Revolution', Q18293488: 'British Agricultural Revolution',
  Q2519192: 'Indian removal', Q48314: 'Battle of Waterloo', Q37068: 'Romanticism',
  Q5775114: 'history of Australia (1788–1850)', Q472802: 'Treaty of Waitangi', Q169390: 'abolitionism',
  Q487420: 'Slavery Abolition Act 1833', Q2001966: 'Company rule in India', Q83164: 'East India Company',
  Q161078: 'urbanization', Q217200: 'Second Industrial Revolution', Q477862: 'history of rail transport',
  Q12859788: 'steamship', Q188371: 'Great Irish Famine', Q25591101: 'Russian colonisation of Central Asia',
  Q735349: 'Russian conquest of Siberia', Q13582: 'Berlin Conference', Q282843: 'Treaty Port',
  Q864737: 'unequal treaties', Q787170: 'territorial evolution of the United States', Q193155: 'Louisiana Purchase',
  Q474184: 'manifest destiny', Q153867: 'Triple Alliance', Q917435: 'July Crisis', Q186075: 'contemporary history',
  Q199820: 'Paris Peace Conference', Q1320053: 'German-occupied Europe', Q1489259: 'superpower',
  Q2354629: 'Malayan Emergency', Q52847: 'European Economic Community', Q1048268: 'European integration',
  Q257758: 'protests of 1968', Q976887: "1954 Guatemalan coup d'état", Q191721: 'Bay of Pigs invasion',
  Q2634334: 'post–World War II economic expansion', Q7181: 'globalization', Q75: 'Internet',
  Q956129: 'Information Age', Q11188: 'world population', Q1853339: 'world energy supply and consumption',
};
// The items no reference read names, each with the review's memory alone (4 December 2026): the Muslim Brotherhood left
// the list that day, VA5P naming it. Ordoliberalism (Q727480), MEM alone too, is an entry as a related one (the social
// market economy is "influenced by" it), so it is not here, and memOnly below names it.
const CANON_NO_ENTRY = {
  Q193476: 'Pan-Arabism', Q317: 'dictatorship', Q4849975: 'balance of threat', Q302285: 'human security',
  Q4698988: 'airpower', Q56506: 'Blitzkrieg', Q1283371: 'maneuver warfare',
  Q2289477: "people's war", Q154605: 'total war', Q690689: 'Revolution in Military Affairs',
  Q5953349: 'hybrid warfare', Q1194366: 'Deep operations',
  Q1907788: 'massive retaliation', Q605189: 'flexible response', Q201538: 'Edward Said', Q87882: 'John H. Herz',
  Q206460: 'Thomas Schelling', Q179910: 'Võ Nguyên Giáp',
  Q5809: 'Che Guevara', Q3017939: 'David Galula',
};
test('canon: an item with no entry is one whose only reference is the review’s memory, and says so', () => {
  for (const [q, label] of Object.entries(CANON_NO_ENTRY)) {
    const i = CANON_BY_QID.get(q);
    assert.ok(i.label === label && !i.held && i.refs.every(c => c === 'MEM') && /no entry/.test(i.untagged), q);
  }
});
// One way only (the second readers of 5 December 2026, their finding 10): an untagged item not named here, or a type
// a row of CANON_TYPES or TYPE_OVERRIDES fixes and the lake does not hold, fails; an item named here that Wikidata has
// since given a tag, or a type Wikidata's classes changed where no row fixes it, is said (t.diagnostic) for the next
// pass, since an edit on Wikidata must not fail the suite.
test('committed lake: every item of the canon list, of every tier, has its entry, its type and a tag of its kind, or is named untagged with its reason (F10)', async (t) => {
  const { TYPE_OVERRIDES } = await import('../lake/scripts/types.mjs');
  const recs = lakeRecords(), index = read('lake/data/index.json'), rows = new Set(index.rows.map(r => r[0])), bad = [], untagged = {}, untagged4 = {}, drift = [];
  for (const i of CANON) {
    const r = recs.get(i.q), at = `${i.q} ${i.label}`;
    // An item new to the lake whose only reference is the review's memory gives no mention, so it has an entry only
    // when a module mentions it: those of CANON_NO_ENTRY, which no reference read names (canon.mjs says so).
    if (CANON_NO_ENTRY[i.q]) { if (r || rows.has(i.q)) bad.push(`${at}: an entry now; take it out of CANON_NO_ENTRY`); continue; }
    if (!r || !rows.has(i.q)) { bad.push(`${at}: no entry`); continue; }
    if (i.refs.some(c => c !== 'MEM') && !(r.tags.includes('Appears in:Master Index') && r.mentions.some(m => m.m === 'encyclopedia'))) bad.push(`${at}: appears in the Master Index’s own list`);
    if (r.type !== i.type) (CANON_TYPES[i.q] || TYPE_OVERRIDES[i.q] ? bad : drift).push(`${at}: ${r.type}, not ${i.type}`);
    for (const [g, v, ref] of i.tags) if (!r.tags.includes(`${g}:${v}`) || r.tn?.[`${g}:${v}`] !== canonNote(ref)) bad.push(`${at}: ${g}:${v}, with its reference`);
    if (!r.tags.some(t => KIND_GROUPS.includes(t.slice(0, t.indexOf(':'))))) (i.tier === 1 && !NEW_4DEC.has(i.q) ? untagged : untagged4)[i.q] = r.name || r.label;
  }
  assert.deepEqual(bad, []);
  const unnamed = (got, list) => Object.fromEntries(Object.entries(got).filter(([q]) => !list[q]));
  assert.deepEqual(unnamed(untagged, CANON_UNTAGGED), {}, 'every untagged Tier 1 item of the review is named in CANON_UNTAGGED');
  assert.deepEqual(unnamed(untagged4, CANON_UNTAGGED_4DEC), {}, 'every untagged item of every other tier and of the lists of 4 December 2026 is named in CANON_UNTAGGED_4DEC');
  for (const [list, got] of [[CANON_UNTAGGED, untagged], [CANON_UNTAGGED_4DEC, untagged4]]) for (const q of Object.keys(list)) if (!got[q]) drift.push(`${q} ${list[q]}: tagged now; take it out of the list`);
  for (const d of drift) t.diagnostic(d);
  for (const q of [...Object.keys(CANON_UNTAGGED), ...Object.keys(CANON_UNTAGGED_4DEC)]) assert.ok(CANON_BY_QID.get(q).untagged?.length >= 20, `${q}: canon.mjs says why it is untagged`);
  assert.ok(read('lake/data/manifest.json').modules.encyclopedia > 0, 'the manifest counts the list');
});

test('committed lake: every body the canon list holds for a "Member of" tag is an entry, so the tag links to it (F5)', () => {
  const rows = new Set(read('lake/data/index.json').rows.map(r => r[0]));
  assert.deepEqual(CANON.filter(i => i.list === 'organisations' && !rows.has(i.q) && !CANON_NO_ENTRY[i.q]).map(i => `${i.q} ${i.label}`), []);
  // The page links a related entry where the index holds it (encyclopedia/index.html, byQid).
  assert.match(text('encyclopedia/index.html'), /byQid\.has\(/);
});

// Names the lake holds although Wikidata has moved them to its multilingual aliases, which the lake does not read
// (build.mjs ALIAS_HOLD until 4 December 2026, aliases.mjs mulKept since; the second reader, 26 November 2026: Linnaeus lost all six names at the --only bibliotheca
// recount, and the Origin "The Origin of Species", so the Master Index's name search no longer found "Linnæus").
// And a held label keeps the general concept's name out of a canon item's names (Q7234129 is postcolonial IR, not
// postcolonialism, Q265425).
test('committed lake: names held against Wikidata’s move to multilingual aliases, and a canon label held apart from the concept’s', () => {
  const recs = lakeRecords();
  // Since 4 December 2026 by the rule (aliases.mjs mulKept), not by hand (ALIAS_HOLD): a name the record held that
  // Wikidata gives only as a mul alias, in Latin script, is kept.
  assert.match(text('lake/scripts/build.mjs'), /recordAliases\([^\n]*\[\.\.\.mulNames\(q, e\)/);
  for (const n of ['Carolo Linnaeo', 'Carl von Linnaeus', 'Carl Linnæus', 'Carolus a Linné', 'Karl von Linné', 'Linnæus']) assert.ok(recs.get('Q1043').aliases.includes(n), `Linnaeus: ${n}`);
  assert.ok(recs.get('Q20124').aliases.includes('The Origin of Species'));
  const pc = recs.get('Q7234129');
  assert.equal(pc.label, 'Postcolonial international relations');
  assert.ok(![pc.label, pc.name, ...pc.aliases].some(n => /^postcolonialism$/i.test(n || '')), 'not "Postcolonialism"');
  // Two names a book or a reader uses that the list had left out.
  assert.ok(recs.get('Q1761621').aliases.includes('sea power'));
  assert.ok(recs.get('Q7184').aliases.includes('North Atlantic Treaty Organization'));
});

// The Maghreb (Q28227): Wikidata's English label was changed to "Morocco", another entry's name, on 24 December 2026
// (revision 2586483985). A builder's proof caught it as Gibbon's "Barbary" renamed in volumes 4 and 5 of the Decline
// and Fall. The lake holds the name the item had until then (build.mjs LABEL_OVERRIDES), so the index and the books
// keep it; the entry goes once Wikidata names the region rightly again.
test('committed lake: the Maghreb keeps its name while Wikidata labels it "Morocco"', () => {
  const src = text('lake/scripts/build.mjs');
  assert.ok(src.includes("{ q: 'Q28227', label: 'Maghreb', why: "), 'Q28227: held in LABEL_OVERRIDES');
  const recs = lakeRecords();
  const maghreb = recs.get('Q28227'), morocco = recs.get('Q1028');
  if (maghreb) assert.equal(maghreb.label, 'Maghreb');
  if (maghreb && morocco) assert.notEqual(maghreb.label, morocco.label, 'the region and the country are two entries');
});

// On 23 December 2026 Wikimedia answered 503 for some three minutes and an index build stopped after 22 seconds of
// tries. The build now waits longer when the server is down or busy, within an allowance for the whole build, so
// that one page that fails for good cannot hold it (build.mjs getJson).
test('the index build outlasts a short outage of Wikimedia, within an allowance', () => {
  const src = text('lake/scripts/build.mjs');
  const list = name => { const m = src.match(new RegExp('\\b' + name + ' = \\[([0-9, ]+)\\]')); assert.ok(m, name + ' is a list of waits'); return m[1].split(',').map(Number); };
  const short = list('SHORT_WAITS'), long = list('LONG_WAITS'), sum = a => a.reduce((x, y) => x + y, 0);
  assert.ok(sum(short) <= 30000, 'the first tries stay short: a request that fails for good costs seconds');
  assert.ok(sum(long) >= 4 * 60e3, 'the later tries outlast an outage of four minutes');
  const allowance = src.match(/let outageLeft = (\d+) \* 60e3;/);
  assert.ok(allowance && +allowance[1] >= 5 && +allowance[1] <= 15, 'the whole build may wait between five and fifteen minutes in all');
  assert.ok(sum(long) <= +allowance[1] * 60e3, 'one request cannot ask for more than the allowance');
  assert.ok(src.includes('if (!(status === 0 || status === 429 || status >= 500) || outageLeft < waits[i]) break;'), 'only a server that is down or busy is waited for, and only while the allowance lasts');
});

// Names the lake keeps where Wikidata's English label or aliases stand vandalised (build.mjs LABEL_OVERRIDES and
// ALIAS_OVERRIDES; the second readers of the refresh mend, 3 December 2026): the full build of that day read "la
// bombilla" for the light bulb, the town's Arabic name for the Siege of Kobanî, "oujadisme", and for the SARS outbreak
// an alias in Spanish that claims 80,000 deaths in Spain.
test('committed lake: four labels and two alias lists held against vandalised Wikidata names', () => {
  const recs = lakeRecords();
  const src = text('lake/scripts/build.mjs');
  assert.match(src, /CANON_BY_QID\.get\(q\)\?\.aliases \?\? aliasOverride\.get\(q\)/);
  // The holds are pinned in the source; the data is checked where the entry is still in the lake (an entry with no
  // mention of its own, as Poujadisme, leaves it when the entry that names it does: the second reader, 3 December).
  for (const [q, label] of [['Q47616', 'incandescent light bulb'], ['Q15055256', 'Poujadisme'], ['Q18071930', 'Siege of Kobanî'],
    // The Union general of the Crater, whose English label read "James pp" on 25 December 2026.
    ['Q6135209', 'James H. Ledlie']]) {
    assert.ok(src.includes(`q: '${q}', label: '${label}'`), `${q}: held in LABEL_OVERRIDES`);
    const r = recs.get(q);
    if (r) assert.equal(r.label, label, q);
  }
  // ALIAS_OVERRIDES has been in aliases.mjs since 5 December 2026, so the Bibliotheca cast reads it too.
  for (const q of ['Q18071930', 'Q834456']) assert.ok(text('lake/scripts/aliases.mjs').includes(`q: '${q}', names: [`), `${q}: in ALIAS_OVERRIDES`);
  const kobani = recs.get('Q18071930'), sars = recs.get('Q834456');
  if (kobani) {
    for (const n of ['Siege of Kobani', 'Siege of Kobane', 'Battle of Kobanê', 'Battle of Kobani', 'Battle of Kobane']) assert.ok(kobani.aliases.includes(n), `Kobanî: ${n}`);
    assert.ok(!kobani.aliases.some(n => /alarab/i.test(n)), 'no broken name of the siege');
  }
  if (sars) {
    assert.ok(sars.aliases.includes('SARS outbreak'));
    assert.ok(![sars.label, ...sars.aliases].some(n => /muertos|Consalud/i.test(n)), 'no sentence among the outbreak’s names');
  }
  const rows = new Map(read('lake/data/index.json').rows.map(r => [r[0], r]));
  for (const q of ['Q18071930', 'Q834456']) assert.ok(!(rows.get(q)?.[5] ?? []).some(n => /alarab|muertos|Consalud/i.test(n)), `${q}: the index row`);
});

// A name the lake keeps where Wikidata's English label lags its article's move (the second readers of War Focus's build,
// 4 December 2026): the Rif Dimashq offensive of 2016 (Q26257653), labelled "(June–July 2016)" on Wikidata while its
// article and War Focus name it "(June–October 2016)". The lake's hold is War Focus's name, so the two pages agree.
test('lake: the Rif Dimashq offensive of 2016 is held under the name War Focus shows', async () => {
  const src = text('lake/scripts/build.mjs');
  const { NAMES } = await import('../battlefield/focus/scripts/names-kept.mjs');
  const held = NAMES.Q26257653;
  assert.equal(held, 'Rif Dimashq offensive (June–October 2016)');
  assert.ok(src.includes(`{ q: 'Q26257653', label: '${held}', why: `), 'held in LABEL_OVERRIDES under War Focus\'s name');
  assert.match(src, /const LABEL_HOLD = new Map\(\[\.\.\.LABEL_OVERRIDES, \.\.\.CANON_LABELS\]/);
  // The hold is the record's own label, and an --only run makes its modules' records with the same record() as a full
  // build, so "--only battlefield" (War Focus is the record's only mention) brings the hold in too (the second reader of
  // the evening build of 4 December 2026: the date check below cannot tell such a run from another module's).
  assert.match(src, /const label = LABEL_HOLD\.get\(q\) \|\| entityLabel\(/);
  const merge = src.slice(src.indexOf('function onlyMerge('), src.indexOf('const only = ONLY ? onlyMerge() : null;'));
  assert.match(merge, /if \(!others\.length\) \{ out\.set\(q, record\(q\)\); continue; \}/, '--only makes a record of its own modules again');
  // The committed record changes at the next lake build (no build applies a hold without asking Wikidata): until then it
  // may still hold Wikidata's label as read on 4 December 2026; a full build after the committed one of 3 December
  // 2026 (21:48 UTC) holds War Focus's name. The Master Index's list shows the index row, which says the same.
  const r = lakeRecords().get('Q26257653');
  if (r) {
    const manifest = read('lake/data/manifest.json');
    const after = String(manifest.fullBuild || '') > '2026-12-03T21:48:11.012Z';
    assert.ok(after ? r.label === held : [held, 'Rif Dimashq offensive (June–July 2016)'].includes(r.label), `label ${r.label}`);
    assert.equal(r.wiki, held, 'the article the record links to bears the held name');
    const row = read('lake/data/index.json').rows.find(x => x[0] === 'Q26257653');
    assert.ok(row, 'the record has its row in the index');
    assert.equal(row[1], r.name || r.label, 'the index row shows the record\'s name');
  }
});

// A description the lake keeps where Wikidata's English description is about something else (build.mjs DESC_OVERRIDES;
// the second reader of War Focus's build of 3 December 2026): the action of 23 August 1967, an air battle of the Vietnam
// War, which Wikidata describes as a naval engagement of the French Revolutionary Wars. War Focus holds the same.
test('committed lake: one description held against a Wikidata description of another event', async () => {
  const recs = lakeRecords();
  const src = text('lake/scripts/build.mjs');
  assert.match(src, /desc: descOf\(q, e\.descriptions\?\.en\?\.value \|\| ''\)/);
  // Held only while Wikidata's description is still the wrong one as read (`wd`); else Wikidata's, and the build says
  // the entry can go.
  assert.match(src, /if \(!h \|\| h\.wd === wd\) return h \? h\.desc : wd;/);
  const desc = 'Major air battle during the Vietnam War', wd = 'Minor naval engagement during the French Revolutionary Wars';
  assert.ok(src.includes(`{ q: 'Q4677308', desc: '${desc}', wd: '${wd}', source: 'English Wikipedia, "Action of 23 August 1967", its short description (revision 1370426311`), 'held in DESC_OVERRIDES');
  const { DESCRIPTIONS } = await import('../battlefield/focus/scripts/names-kept.mjs');
  assert.deepEqual(DESCRIPTIONS.filter(d => d.q === 'Q4677308').map(d => [d.desc, d.wd]), [[desc, wd]], 'the same as War Focus holds');
  // The data, where the entry is still in the lake (it leaves it if War Focus no longer lists the battle): asserted only
  // not to carry the wrong description, so that the test does not fail when Wikidata corrects its own and the hold lapses
  // (the code reader of 4 December 2026).
  const r = recs.get('Q4677308');
  if (r) assert.doesNotMatch(r.desc || '', /French Revolutionary/);
  const row = read('lake/data/index.json').rows.find(x => x[0] === 'Q4677308');
  if (row) assert.doesNotMatch(row[3], /French Revolutionary/);
});

/* ------------------------------------------------- beliefs: stage IP-0 of VM-IDEOLOGY-PATTERNS-ASSESSMENT.md (4 December 2026) */
// lake/scripts/beliefs.mjs: P140, P112, P737, P279 with P361, P1317 and P102's years, read for persons, parties and ideas.
// The entities below are Wikidata's statements as read on 4 December 2026 (scratchpad mi-block/rel, the religions block's
// readings, and mi-block/buildA/wd.json), trimmed to the properties the rules read: Vyasa, John Stuart Mill, Adolf Hitler,
// Lech Wałęsa, Joseph Stalin, anti-communism, communism, Al-Ghazali, the CPSU, and five religions. r is the rank, v the
// value, t a time and its precision, s a snak with no value, ref the first reference's properties.
const BELIEF_READ = {
  "Q330521":{"P31":[{"r":"n","v":"Q21070568"}],"P569":[{"r":"n","s":"somevalue"}],"P570":[{"r":"n","s":"somevalue","ref":"P1417"}],"P1317":[{"r":"n","t":["-1500-00-00T00:00:00Z",7]}],"P140":[{"r":"n","v":"Q9089","ref":"P143"}]},
  "Q50020":{"P31":[{"r":"n","v":"Q5","ref":"P248+P268+P813"}],"P569":[{"r":"p","t":["+1806-05-20T00:00:00Z",11],"ref":"P248+P813"}],"P570":[{"r":"p","t":["+1873-05-08T00:00:00Z",11],"ref":"P248+P813"},{"r":"p","t":["+1873-05-07T00:00:00Z",11],"ref":"P248+P4342+P813"}],"P1317":[{"r":"n","t":["+1900-01-01T00:00:00Z",9],"ref":"P248+P650+P813"}]},
  "Q352":{"P31":[{"r":"n","v":"Q5","ref":"P248+P268+P813"}],"P569":[{"r":"n","t":["+1889-04-20T00:00:00Z",11],"ref":"P248+P268+P813"}],"P570":[{"r":"n","t":["+1945-04-30T00:00:00Z",11],"ref":"P248+P813"}],"P140":[{"r":"p","s":"somevalue"},{"r":"n","v":"Q691253"},{"r":"n","v":"Q1841"}],"P102":[{"r":"n","v":"Q631205","P580":"+1919-09-12T00:00:00Z","P582":"+1920-02-24T00:00:00Z","ref":"P212+P577+P1476"},{"r":"n","v":"Q7320","P580":"+1920-02-24T00:00:00Z","ref":"P143"}],"P1142":[{"r":"n","v":"Q7310"},{"r":"n","v":"Q22649"},{"r":"n","v":"Q698752"},{"r":"n","v":"Q182121"},{"r":"n","v":"Q584475"},{"r":"n","v":"Q4327314","ref":"P143+P4656"},{"r":"n","v":"Q6468810","ref":"P143+P4656"}]},
  "Q444":{"P31":[{"r":"n","v":"Q5","ref":"P248+P268+P813"}],"P569":[{"r":"n","t":["+1943-09-29T00:00:00Z",11],"ref":"P854"}],"P570":[],"P140":[{"r":"n","v":"Q9592","ref":"P143"}],"P1142":[{"r":"n","v":"Q7174"},{"r":"n","v":"Q182121"}]},
  "Q855":{"P31":[{"r":"n","v":"Q5","ref":"P248+P268+P813"}],"P569":[{"r":"p","t":["+1878-12-18T00:00:00Z",11],"ref":"P248+P813"},{"r":"n","t":["+1879-12-21T00:00:00Z",11],"ref":"P248+P813"}],"P570":[{"r":"n","t":["+1953-03-05T00:00:00Z",11],"ref":"P248+P813"}],"P102":[{"r":"n","v":"Q79854","P580":"+1912-01-01T00:00:00Z","P582":"+1953-03-05T00:00:00Z"},{"r":"n","v":"Q2069833","P580":"+1898-08-01T00:00:00Z","P582":"+1903-00-00T00:00:00Z"},{"r":"n","v":"Q204911","P580":"+1901-10-01T00:00:00Z","P582":"+1903-01-01T00:00:00Z"},{"r":"n","v":"Q1774814","P580":"+1903-01-01T00:00:00Z","P582":"+1912-01-01T00:00:00Z"}]},
  "Q182121":{"P31":[{"r":"n","v":"Q12909644"},{"r":"n","v":"Q2738074","ref":"P143+P813+P4656"}],"P279":[],"P361":[{"r":"n","v":"Q5507447"}],"P461":[{"r":"n","v":"Q6186"},{"r":"n","v":"Q11455599"},{"r":"n","v":"Q389647"}]},
  "Q6186":{"P31":[{"r":"n","v":"Q12909644"},{"r":"n","v":"Q273005"}],"P279":[{"r":"n","v":"Q7272"}],"P461":[{"r":"n","v":"Q182121"}]},
  "Q9546":{"P31":[{"r":"n","v":"Q5","ref":"P248+P268+P813"}],"P570":[{"r":"p","t":["+1111-12-19T00:00:00Z",11],"ref":"P143"},{"r":"n","t":["+1111-00-00T00:00:00Z",9],"ref":"P248+P1480"}],"P140":[{"r":"n","v":"Q432"},{"r":"n","v":"Q483654"},{"r":"n","v":"Q9603"},{"r":"n","v":"Q539918","ref":"P854"}]},
  "Q79854":{"P31":[{"r":"n","v":"Q233591"}],"P112":[{"r":"n","v":"Q1394","ref":"P143"}]},
  "Q842798":{"P31":[{"r":"n","v":"Q123129246"}],"P279":[{"r":"n","v":"Q5043"},{"r":"n","v":"Q2711500"}],"P361":[]},
  "Q483654":{"P31":[{"r":"n","v":"Q1192063"}],"P279":[{"r":"n","v":"Q432"}],"P361":[]},
  "Q23540":{"P31":[{"r":"n","v":"Q123129246"},{"r":"n","v":"Q6957341"}],"P279":[{"r":"n","v":"Q842798"}],"P361":[]},
  "Q5043":{"P31":[{"r":"n","v":"Q6957341","ref":"P248+P304"},{"r":"n","v":"Q47280"},{"r":"n","v":"Q9174","ref":"P854+P1065+P2960"},{"r":"n","v":"Q19842652","ref":"P854+P1065+P2960"}],"P279":[{"r":"n","v":"Q47280"}],"P361":[]},
  "Q432":{"P31":[{"r":"n","v":"Q6957341"}],"P279":[{"r":"n","v":"Q47280"}],"P361":[]}
};
const rank = { p: 'preferred', n: 'normal', d: 'deprecated' };
const wdEntity = q => {
  const e = BELIEF_READ[q];
  if (!e) return null;
  const qual = (p, t) => (t ? { [p]: [{ datavalue: { value: { time: t } } }] } : {});
  return { id: q, claims: Object.fromEntries(Object.entries(e).map(([p, list]) => [p, list.map(c => ({ rank: rank[c.r],
    mainsnak: c.s ? { snaktype: c.s } : { snaktype: 'value', datavalue: { value: c.v ? { id: c.v } : { time: c.t[0], precision: c.t[1] } } },
    qualifiers: { ...qual('P580', c.P580), ...qual('P582', c.P582) },
    references: c.ref ? [{ snaks: Object.fromEntries(c.ref.split('+').map(x => [x, []])) }] : [] }))])) };
};
const NAMES = { Q691253: 'Positive Christianity', Q1841: 'Catholicism', Q9592: 'Catholic Church', Q9089: 'Hinduism', Q432: 'Islam', Q483654: 'Sunni Islam', Q9603: 'Sufism', Q539918: 'Ash\'ari', Q1394: 'Vladimir Lenin', Q5043: 'Christianity', Q842798: 'Western Christianity' };
const nameOfQ = q => NAMES[q] || null;

test('beliefs: religion, founder and influences become tags that say where they come from; no living person’s religion', async () => {
  const B = await import('../lake/scripts/beliefs.mjs');
  // Hitler (dead): two values and an unknown value as the preferred statement, none referenced.
  const hitler = B.beliefTags(wdEntity('Q352'), 'person', nameOfQ);
  assert.deepEqual(hitler.map(([t]) => t), ['Religion or worldview:Positive Christianity', 'Religion or worldview:Catholicism']);
  for (const [, note] of hitler) assert.equal(note, 'Wikidata, religion or worldview (P140): no reference there, so unverified; Wikidata’s preferred statement is an unknown value');
  // Wałęsa, born 1943 and living: no religion shown, though Wikidata gives one.
  assert.equal(B.living(wdEntity('Q444')), true);
  assert.deepEqual(B.beliefTags(wdEntity('Q444'), 'person', nameOfQ), []);
  // Al-Ghazali: four values; Ash'ari's statement has a reference (a URL), the others none.
  const ghazali = B.beliefTags(wdEntity('Q9546'), 'person', nameOfQ);
  assert.deepEqual(ghazali.map(([t]) => t), ['Religion or worldview:Islam', 'Religion or worldview:Sunni Islam', 'Religion or worldview:Sufism', 'Religion or worldview:Ash\'ari']);
  assert.match(ghazali[3][1], /: referenced there$/);
  assert.match(ghazali[0][1], /no reference there, so unverified$/);
  // A party's founder (the CPSU: Lenin, imported from a Wikimedia project only, so unreferenced).
  assert.deepEqual(B.beliefTags(wdEntity('Q79854'), 'party', nameOfQ), [['Founded by:Vladimir Lenin', 'Wikidata, founded by (P112): no reference there, so unverified']]);
  // Read for persons, parties, ideas and churches only: a war gets none.
  assert.deepEqual(B.beliefTags(wdEntity('Q352'), 'conflict', nameOfQ), []);
});

test('beliefs: a party membership keeps its years, and one with none stays undated', async () => {
  const { spans, spanOf } = await import('../lake/scripts/beliefs.mjs');
  const stalin = spans(wdEntity('Q855'), 'P102');
  assert.equal(stalin.get('Q79854'), '1912–1953');
  assert.equal(stalin.get('Q2069833'), '1898–1903');
  const hitler = spans(wdEntity('Q352'), 'P102');
  assert.equal(hitler.get('Q631205'), '1919–1920');
  assert.equal(hitler.get('Q7320'), 'from 1920', 'a start and no end: never "lifelong"');
  assert.equal(spanOf({ qualifiers: {} }), '');
  assert.equal(spanOf({ qualifiers: { P582: [{ datavalue: { value: { time: '+0610-00-00T00:00:00Z' } } }] } }), 'until 610');
  assert.equal(spanOf({ qualifiers: { P580: [{ datavalue: { value: { time: '-0500-00-00T00:00:00Z' } } }] } }), 'from 500 BC');
});

test('beliefs: a floruit is shown only inside a known life, and gives the century where nothing else does', async () => {
  const { floruitClaim } = await import('../lake/scripts/beliefs.mjs');
  const vyasa = floruitClaim(wdEntity('Q330521'));
  assert.ok(vyasa, 'Vyasa: birth and death unknown, floruit 15th century BC');
  assert.equal(centuryTag(vyasa), 'Century:15th century BC');
  assert.equal(floruitClaim(wdEntity('Q50020')), null, 'Mill: floruit 1900, after his death in 1873');
  assert.equal(floruitClaim(wdEntity('Q352')), null, 'no floruit, none shown');
});

// "Anti-X never counts as X" (the assessment's IP-0 row): membership of a family is decided by Wikidata ID alone, walking
// P279 (and P361 from a religion) upward, never P461 "opposite of", never a word in a label.
test('beliefs: anti-X never counts as X; a branch reaches its family by Wikidata ID', async () => {
  const { inFamily, holds, branchesOf, branchTags } = await import('../lake/scripts/beliefs.mjs');
  // Anti-communism is "opposite of" communism (P461) and part of something else (P361): never communism.
  assert.equal(inFamily('Q182121', 'Q6186', wdEntity), false);
  assert.equal(inFamily('Q182121', 'Q6186', wdEntity, { p361: true }), false);
  // Hitler and Wałęsa hold anti-communism (P1142): neither is in the communism family.
  assert.equal(holds(wdEntity('Q352'), 'Q6186', wdEntity), false);
  assert.equal(holds(wdEntity('Q444'), 'Q6186', wdEntity), false);
  // An entity whose only way to X is P461 is not in X's family.
  const only461 = q => (q === 'Q1' ? { claims: { P461: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q2' } } } }] } } : null);
  assert.equal(inFamily('Q1', 'Q2', only461, { p361: true }), false);
  // Protestantism → Western Christianity → Christianity; Sunni Islam → Islam; Al-Ghazali holds Islam through Sunni Islam.
  assert.equal(inFamily('Q23540', 'Q5043', wdEntity), true);
  assert.equal(inFamily('Q483654', 'Q432', wdEntity), true);
  assert.equal(holds(wdEntity('Q9546'), 'Q432', wdEntity), true);
  assert.deepEqual(branchesOf('Q23540', wdEntity, { isTarget: q => ['Q842798', 'Q5043'].includes(q) }), [['Q842798', 'P279'], ['Q5043', 'P279']]);
  assert.deepEqual(branchTags('Q23540', wdEntity, nameOfQ, { isTarget: q => ['Q842798', 'Q5043'].includes(q) }).map(([t]) => t), ['Branch of:Western Christianity', 'Branch of:Christianity']);
  // A class the lake does not hold ends the walk: Christianity's P279 (Abrahamic religion) is no entry here.
  assert.deepEqual(branchesOf('Q5043', wdEntity, { isTarget: q => q === 'Q5043' }), []);
});

// The second readers of 5 December 2026 (their finding 14): the cases the rule names and no test held. Made-up entities
// (Q90…), not readings of Wikidata.
test('beliefs: no family by a P461 link or a word in a label, none by P361 from a non-religion, and an ended belief held no longer', async () => {
  const { inFamily, holds, branchTags, heldValues } = await import('../lake/scripts/beliefs.mjs');
  const st = (v, q = {}) => ({ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { id: v } } }, qualifiers: Object.fromEntries(Object.entries(q).map(([p, t]) => [p, [{ datavalue: { value: { time: t } } }]])), references: [] });
  const E = {
    // "non-communism": its only links to communism (Q90) are P461 and the word in its label.
    Q91: { id: 'Q91', labels: { en: { value: 'non-communism' } }, claims: { P461: [st('Q90')] } },
    Q90: { id: 'Q90', labels: { en: { value: 'communism' } }, claims: {} },
    // "anti-clericalism" (an idea, no religion) is part of (P361) a church Q92: walked only when P361 is asked for.
    Q93: { id: 'Q93', labels: { en: { value: 'anti-clericalism' } }, claims: { P361: [st('Q92')] } },
    Q92: { id: 'Q92', claims: {} },
    // A person who held religion Q92 until 1817 and Q94 from 1817; a member of party Q95 until 1920.
    Q96: { id: 'Q96', claims: { P140: [st('Q92', { P582: '+1817-00-00T00:00:00Z' }), st('Q94', { P580: '+1817-00-00T00:00:00Z' })], P102: [st('Q95', { P582: '+1920-00-00T00:00:00Z' })] } },
    Q94: { id: 'Q94', claims: {} },
  };
  const of = q => E[q] || null, names = { Q90: 'Communism', Q92: 'The church', Q94: 'Anglicanism' }, name = q => names[q] || null;
  assert.equal(inFamily('Q91', 'Q90', of), false, 'P461 is never walked');
  assert.equal(inFamily('Q91', 'Q90', of, { p361: true }), false, 'and a word in a label counts for nothing');
  assert.deepEqual(branchTags('Q91', of, name, { isTarget: () => true, p361: true }), []);
  // The build asks for P361 only from a religion of the canon list (build.mjs): from an idea the walk is P279 alone.
  assert.deepEqual(branchTags('Q93', of, name, { isTarget: () => true }), [], 'P361 from a non-religion is not walked');
  assert.match(text('lake/scripts/build.mjs'), /p361: canonItem\?\.list === 'religions' \}/, 'the build walks P361 only from a religion of the canon list');
  // An ended religion: no tag, and holds() says the person holds it no longer.
  assert.deepEqual(heldValues(of('Q96'), 'P140'), ['Q94']);
  assert.equal(holds(of('Q96'), 'Q92', of), false, 'Q92 ended in 1817');
  assert.equal(holds(of('Q96'), 'Q94', of), true);
  assert.equal(holds(of('Q96'), 'Q95', of, ['P102']), false, 'a party membership that ended');
});

// The second readers of 5 December 2026 (their finding 12): a religion the person left is no "Religion or worldview"
// tag, so the facet does not count Disraeli (Judaism until 1817, Wikidata) among Jews; the relation keeps it with its years.
test('beliefs: a religion Wikidata dates as ended gives no tag; one with no end, or a start only, still does', async () => {
  const B = await import('../lake/scripts/beliefs.mjs');
  const st = (v, q = {}) => ({ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { id: v } } }, qualifiers: Object.fromEntries(Object.entries(q).map(([p, t]) => [p, [{ datavalue: { value: { time: t } } }]])), references: [] });
  const dead = { P570: [st(null, {})].map(c => ({ ...c, mainsnak: { snaktype: 'value', datavalue: { value: { time: '+1881-04-19T00:00:00Z', precision: 11 } } } })) };
  const e = { id: 'Q97', claims: { ...dead, P140: [st('Q92', { P582: '+1817-00-00T00:00:00Z' }), st('Q94', { P580: '+1817-00-00T00:00:00Z' }), st('Q98')] } };
  const name = q => ({ Q92: 'Judaism', Q94: 'Anglicanism', Q98: 'Christianity' }[q] || null);
  assert.deepEqual(B.beliefTags(e, 'person', name).map(([t]) => t), ['Religion or worldview:Anglicanism', 'Religion or worldview:Christianity']);
  assert.equal(B.ended([st('Q92', { P582: '+1817-00-00T00:00:00Z' })]), true);
  assert.equal(B.ended([st('Q92', { P582: '+1817-00-00T00:00:00Z' }), st('Q92', { P580: '+1830-00-00T00:00:00Z' })]), false, 'held again later: not ended');
  assert.equal(B.ended([]), false);
  // One that ends in the year of death was held to the end: the tag stays (Muhammad, Islam 610–632, died 632).
  const life = { id: 'Q99', claims: { P570: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { time: '+0632-06-08T00:00:00Z', precision: 11 } } } }], P140: [st('Q92', { P580: '+0570-00-00T00:00:00Z', P582: '+0610-00-00T00:00:00Z' }), st('Q94', { P580: '+0610-00-00T00:00:00Z', P582: '+0632-00-00T00:00:00Z' })] } };
  assert.equal(B.lifeEndOf(life), 632);
  assert.deepEqual(B.beliefTags(life, 'person', name).map(([t]) => t), ['Religion or worldview:Anglicanism'], 'the one held until death stays; the one left in 610 goes');
  assert.equal(B.lifeEndOf({ claims: { P570: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { time: '-0322-00-00T00:00:00Z', precision: 9 } } } }] } }), -322);
});
test('committed lake: Disraeli carries no Judaism tag; his relation keeps it, until 1817', (t) => {
  if (!afterFullBuild(t)) return;
  const r = lakeRecords().get('Q82006');
  assert.ok(!r.tags.includes('Religion or worldview:Judaism'), 'no tag for a religion he left');
  assert.ok(r.tags.includes('Religion or worldview:Anglicanism'));
  assert.ok((r.rel['Religion or worldview'] || []).some(([q, , span]) => q === 'Q9268' && span === 'until 1817'), 'the relation keeps it, with its years');
  // No Religion or worldview tag in the lake comes from statements that all ended before the death (Muhammad's Islam,
  // 610–632, is held to his death in 632, and stays).
  const bad = [], yr = s => { const m = /(\d+)( BC)?$/.exec(s); return m ? (m[2] ? -m[1] : +m[1]) : null; };
  for (const x of lakeRecords().values()) for (const tg of x.tags) {
    const m = tg.startsWith('Religion or worldview:') && /\(P140\), ([^:]+):/.exec(x.tn?.[tg] || '');
    if (!m) continue;
    const spans = m[1].split(', '), end = x.facts?.died || x.facts?.dissolved, died = end ? parseInt(end, 10) : null;
    if (spans.every(s => /–|^until /.test(s)) && (died === null || Math.max(...spans.map(yr)) < died)) bad.push(`${x.q} ${tg} ${m[1]}`);
  }
  assert.deepEqual(bad.slice(0, 10), []);
  assert.ok(lakeRecords().get('Q9458')?.tags.includes('Religion or worldview:Islam'), 'Muhammad keeps Islam, held to his death');
});

// The committed lake, after the build of 4 December 2026 that reads them: the tags are there, each with where it comes
// from, and no "Branch of" makes an "anti-", "counter-", "criticism of", "opposition to", "-phobia" or "-sentiment"
// entry a member of a family whose own name is not one.
const ANTI = /^(anti[-\s]?|counter-|criticism of |opposition to )|(phobia|sentiment)$/i;
test('committed lake: beliefs read from Wikidata, each tag with its source, and no anti-X in X’s family', () => {
  const recs = lakeRecords(), groups = ['Religion or worldview', 'Founded by', 'Influenced by', 'Branch of'], seen = {}, bad = [];
  for (const r of recs.values()) for (const t of r.tags) {
    const g = t.slice(0, t.indexOf(':'));
    if (!groups.includes(g)) continue;
    seen[g] = (seen[g] || 0) + 1;
    if (!/^Wikidata, [a-z ]+ \(P\d+\)/.test(r.tn?.[t] || '')) bad.push(`${r.q} ${t}: says where it comes from`);
    if (g === 'Religion or worldview' && r.type === 'person' && !r.facts.died && parseInt(r.facts.born, 10) >= 1906) bad.push(`${r.q} ${t}: a living person's religion`);
    // An entry against X is never a branch of X (anti-communism of communism); it may be a branch of something else
    // (counter-insurgency of military strategy).
    const against = r.label.replace(ANTI, '').toLowerCase(), value = t.slice(g.length + 1).toLowerCase();
    if (g === 'Branch of' && ANTI.test(r.label) && !ANTI.test(value) && (value.includes(against) || against.includes(value))) bad.push(`${r.q} ${r.label}: ${t}`);
  }
  assert.deepEqual(bad.slice(0, 20), []);
  for (const g of groups) assert.ok(seen[g] > 0, `some entries carry ${g}`);
  // The religions of the canon list reach their families: Protestantism is a branch of Christianity.
  assert.ok(recs.get('Q23540')?.tags.includes('Branch of:Christianity'), 'Protestantism: Branch of:Christianity');
  // Stalin's party membership keeps its years beside the party.
  assert.ok((recs.get('Q855')?.rel.Party || []).some(([q, , span]) => q === 'Q79854' && span === '1912–1953'), 'Stalin: the CPSU, 1912–1953');
});

// A document of VM's canon list carries "Primary source on:<subject>" by the PSS's rule A2 (4 December 2026), in the group
// Bibliotheca's judgements file also fills (source-links.mjs). The build's source-links step takes away and gives again
// only that file's tags: the first full build of that day lost all 38 of the list's, so the step now leaves a tag whose
// note is the canon list's, and does not give it the file's note.
test('source links: a canon document keeps its "Primary source on" tag and its note through the source-links step', async () => {
  const { applySourceLinks } = await import('../lake/scripts/source-links.mjs');
  const note = canonNote('PSS (VM-PRIMARY-SOURCES-SUGGESTIONS.md), part A2, step 1 ACT; judged by an AI model (Claude) under that rule; no person checked it');
  const doc = { q: 'Q157506', label: 'Ninety-five Theses', tags: ['Type:Topic', 'Primary source on:Protestant Reformation', 'Primary source on:Old judgement'], tn: { 'Primary source on:Protestant Reformation': note, 'Primary source on:Old judgement': 'a note of the file' } };
  const records = new Map([['Q157506', doc]]);
  applySourceLinks(records, { file: { links: [] }, shelf: { books: [] } });
  assert.deepEqual(doc.tags, ['Type:Topic', 'Primary source on:Protestant Reformation'], 'the file’s old tag goes, the list’s stays');
  assert.deepEqual(doc.tn, { 'Primary source on:Protestant Reformation': note });
  // The committed lake: each of the list's document tags is on its entry with the list's note.
  const recs = lakeRecords(), bad = [];
  for (const i of CANON) for (const [g, v, ref] of i.tags) if (g === 'Primary source on' && recs.has(i.q) && recs.get(i.q).tn?.[`${g}:${v}`] !== canonNote(ref)) bad.push(`${i.q} ${g}:${v}`);
  assert.deepEqual(bad, []);
});

// ---- The Master Index block of 4 December 2026, builder B: names, positions and the books (scratchpad
// mi-block-decisions.json, decided under the owner's word of 20 November, WR-22).
// A. Shown names: the two IR schools named as Liberalism (international relations) is; their School values stay.
test('canon: Realism and Constructivism are shown by their international-relations names, their School values unchanged', () => {
  const held = new Map(CANON_LABELS.map(x => [x.q, x]));
  assert.equal(held.get('Q471183')?.label, 'Realism (international relations)');
  assert.equal(held.get('Q1783023')?.label, 'Constructivism (international relations)');
  for (const q of ['Q471183', 'Q1783023']) assert.equal(held.get(q).read, '2026-12-04', q);
  assert.ok(THINKER_TAGS_HAVE('School:Realism') && THINKER_TAGS_HAVE('School:Constructivism'), 'thinkers.mjs gives the School values as before');
});
const THINKER_TAGS_HAVE = t => text('lake/scripts/thinkers.mjs').includes(`'${t}'`);
test('committed lake: the IR schools carry their held names and still their School value; every realist is found under School:Realism', (t) => {
  if (!afterFullBuild(t)) return;
  const recs = lakeRecords();
  assert.equal(recs.get('Q471183').label, 'Realism (international relations)');
  assert.ok(recs.get('Q471183').tags.includes('School:Realism'));
  assert.equal(recs.get('Q1783023').label, 'Constructivism (international relations)');
  assert.ok(recs.get('Q1783023').tags.includes('School:Constructivism'));
  // Hobbes and Machiavelli keep it; Max Weber (Q9387) is no realist since the doubtful tags of 4 December 2026 (canon.mjs,
  // his entry, and the test of his below). The QID first written here, Q41568, is Michel de Montaigne, who never had it.
  for (const q of ['Q37621', 'Q1399']) if (recs.has(q)) assert.ok(recs.get(q).tags.includes('School:Realism'), `${q} keeps School:Realism`);
  // The name search still finds the school by "realism" (the row's label holds the word).
  const row = read('lake/data/index.json').rows.find(r => r[0] === 'Q471183');
  assert.match(row[1], /realism/i);
  // The Bibliotheca source links name the subject by its entry's label (bibliotheca/data/source-links.json).
  assert.ok(!text('bibliotheca/data/source-links.json').includes('"Realism"'), 'source-links.json holds the held name, not the bare "Realism"');
});

// A. Shared aliases that mislead (F8): ALIAS_DROP in aliases.mjs, applied by the build and the cast alike.
test('aliases: ALIAS_DROP takes the 17 misleading shared names, by QID, from Wikidata’s six and from a canon item’s reviewed names', async () => {
  const { ALIAS_DROP, dropsAlias } = await import('../lake/scripts/aliases.mjs');
  assert.equal(ALIAS_DROP.length, 17);
  for (const r of ALIAS_DROP) assert.ok(/^Q\d+$/.test(r.q) && r.alias && r.why.length >= 40 && r.read === '2026-12-04', `${r.q} ${r.alias}`);
  assert.deepEqual(ALIAS_DROP.map(r => `${r.q} ${r.alias}`).sort(), ['Q37643 Iraq War', 'Q82664 Gulf War', 'Q7876201 libertarianism', 'Q6991797 new democracy', 'Q108659011 democracy', 'Q136289912 Sudan', 'Q237 Papal State', 'Q4260079 Operation Storm', 'Q85790932 1965', 'Q55138224 1965', 'Q3553285 1965', 'Q3289301 Honduran general election, 2005', 'Q1396131 el pepe', 'Q380982 el pepe', 'Q524272 Operation R', 'Q16000109 Kingdom of Israel', 'Q2002064 STrategic Arms Reduction Treaty'].sort());
  assert.equal(dropsAlias('Q37643', 'iraq war'), true, 'any case');
  assert.equal(dropsAlias('Q545449', 'Iraq War'), false, 'the other entry keeps its name');
  assert.deepEqual(recordAliases(['Iraq War', 'First Iraq War', 'Gulf War I'], 'Gulf War', [], null, 'Q37643'), ['First Iraq War', 'Gulf War I']);
  assert.deepEqual(recordAliases(['Iraq War', 'First Iraq War'], 'Gulf War', [], null), ['Iraq War', 'First Iraq War'], 'without the QID nothing is dropped');
  assert.deepEqual(recordAliases([], 'Gulf War', [], ['Iraq War', 'Gulf War I'], 'Q37643'), ['Gulf War I'], 'a reviewed name too');
  assert.deepEqual(recordAliases(['a', 'b', 'c', 'd', 'e', 'f', 'Iraq War'], 'Gulf War', [], null, 'Q37643'), ['a', 'b', 'c', 'd', 'e', 'f'], 'after the cut: no seventh name comes in');
  assert.match(text('lake/scripts/build.mjs'), /recordAliases\([^\n]*CANON_BY_QID\.get\(q\)\?\.aliases \?\? aliasOverride\.get\(q\), q\)/);
  assert.match(text('lake/scripts/build.mjs'), /ALIAS_DROP \$\{q\} "\$\{alias\}": Wikidata no longer holds it/);
});
test('committed lake: no entry holds a name ALIAS_DROP takes from it', async (t) => {
  if (!afterFullBuild(t)) return;
  const { ALIAS_DROP } = await import('../lake/scripts/aliases.mjs');
  const recs = lakeRecords(), rows = new Map(read('lake/data/index.json').rows.map(r => [r[0], r])), bad = [];
  for (const { q, alias } of ALIAS_DROP) {
    const r = recs.get(q);
    if (r && [r.label, r.name, ...r.aliases].some(n => String(n || '').toLowerCase() === alias.toLowerCase())) bad.push(`${q} ${alias}`);
    if ((rows.get(q)?.[5] || []).some(n => String(n).toLowerCase() === alias.toLowerCase())) bad.push(`${q} row ${alias}`);
  }
  assert.deepEqual(bad, []);
});

// "See also" kept by hand (lake/scripts/relations.mjs SEE_ALSO; the owner's decision of 10 December 2026, WR-35): each
// row sourced and dated, shown on both entries with its source, in a full build and in --only alike.
test('relations: every See also row names its source, at a revision, read on a day; one pair today, laissez-faire and economic liberalism', async () => {
  const { SEE_ALSO } = await import('../lake/scripts/relations.mjs');
  const ok = (s, why, at) => {
    assert.ok(s && s.title && Number.isInteger(s.revision) && s.revision > 0, `${at}: a title and a revision`);
    assert.ok(new URL(s.url).searchParams.get('oldid') === String(s.revision), `${at}: the URL holds the revision read (${s.url})`);
    assert.match(s.read, /^\d{4}-\d{2}-\d{2}$/, `${at}: the day read`);
    assert.ok(String(why || '').length >= 40 && why.includes(s.title), `${at}: why, naming the source`);
  };
  for (const r of SEE_ALSO) {
    assert.ok(QID.test(r.q) && QID.test(r.target) && r.q !== r.target, `${r.q} ${r.target}`);
    ok(r.source, r.why, `${r.q} → ${r.target}`);
    if (r.back) ok(r.back.source, r.back.why, `${r.target} → ${r.q}`);
  }
  const pairs = SEE_ALSO.map(r => [r.q, r.target].sort().join(' '));
  assert.equal(new Set(pairs).size, pairs.length, 'one row per pair');
  assert.deepEqual(SEE_ALSO.map(r => [r.q, r.target, r.source.url, r.back?.source.url]), [['Q171990', 'Q729119',
    'https://en.wikipedia.org/w/index.php?title=Laissez-faire&oldid=1385566308', 'https://en.wikipedia.org/w/index.php?title=Economic_liberalism&oldid=1388126769']]);
  assert.match(SEE_ALSO[0].why, /"it is synonymous with economic liberalism"/);
  assert.match(SEE_ALSO[0].back.why, /"\[A\]t the center of classical liberal theory \[in Europe\] was the idea of laissez-faire"/);
});

test('relations: the pass puts each row on both entries with the source that names the other, made again each build; a row whose entry is missing is skipped', async () => {
  const { applySeeAlso } = await import('../lake/scripts/relations.mjs');
  const src = (title, n) => ({ title, url: `https://en.wikipedia.org/w/index.php?title=${title}&oldid=${n}`, revision: n, read: '2026-12-10' });
  const rows = [{ q: 'Q1', target: 'Q2', source: src('One', 11), why: 'x', back: { source: src('Two', 22), why: 'y' } }, { q: 'Q3', target: 'Q9', source: src('Three', 33), why: 'z' }];
  const records = new Map([['Q1', { q: 'Q1', label: 'one', rel: { Ideology: [['Q5', 'five']] } }], ['Q2', { q: 'Q2', label: 'two', rel: {} }],
    ['Q3', { q: 'Q3', label: 'three', rel: { 'See also': [['Q4', 'stale']] }, relSrc: { 'See also': [['Q4', 'Old', 'u', '2026-01-01']] } }]]);
  const r = applySeeAlso(records, rows);
  assert.deepEqual(r.on.sort(), ['Q1', 'Q2']);
  assert.deepEqual(r.skipped, ['Q3 and Q9: the lake holds no entry for Q9']);
  assert.deepEqual(records.get('Q1').rel, { Ideology: [['Q5', 'five']], 'See also': [['Q2', 'two']] }, 'beside the relations Wikidata gives');
  assert.deepEqual(records.get('Q1').relSrc, { 'See also': [['Q2', 'One', 'https://en.wikipedia.org/w/index.php?title=One&oldid=11', '2026-12-10']] });
  assert.deepEqual(records.get('Q2').rel, { 'See also': [['Q1', 'one']] });
  assert.deepEqual(records.get('Q2').relSrc, { 'See also': [['Q1', 'Two', 'https://en.wikipedia.org/w/index.php?title=Two&oldid=22', '2026-12-10']] }, 'the inverse cites the source that names the other');
  assert.deepEqual([records.get('Q3').rel, records.get('Q3').relSrc], [{}, undefined], 'a See also the table no longer holds goes');
  const once = JSON.stringify([...records]);
  applySeeAlso(records, rows);
  assert.equal(JSON.stringify([...records]), once, 'made again, not added twice');
  // The build runs it over the records it writes, after --only's merge and its "no mentions and nobody's page relation"
  // rule, which reads PAGE_RELATIONS only.
  const build = text('lake/scripts/build.mjs');
  assert.ok(build.indexOf('const seeAlso = applySeeAlso(records);') > build.indexOf('const records = only ? only.out'), 'a final pass over the records');
  assert.ok(!constant('lake/scripts/build.mjs', 'REL')['See also'] && !Object.values(constant('lake/scripts/build.mjs', 'REL')).includes('See also'), 'no Wikidata relation is named See also');
});

test('committed lake: each See also row is on both its entries, naming the other and its source; neither entry is dropped', async () => {
  const { SEE_ALSO, seeAlsoPairs } = await import('../lake/scripts/relations.mjs');
  const recs = lakeRecords(), rows = new Set(read('lake/data/index.json').rows.map(r => r[0]));
  for (const r of SEE_ALSO) for (const q of [r.q, r.target]) assert.ok(recs.has(q) && rows.has(q), `${q} is in the lake and its index`);
  for (const { q, other, source } of seeAlsoPairs()) {
    const r = recs.get(q);
    assert.deepEqual(r.rel['See also'], [[other, recs.get(other).label]], `${q} See also ${other}`);
    assert.deepEqual(r.relSrc?.['See also'], [[other, source.title, source.url, source.read]], `${q}: the source beside it`);
  }
  // No other record carries a See also (a relSrc beside a Broader idea is BROADER's, tested below).
  assert.deepEqual([...recs.values()].filter(r => r.rel?.['See also'] || r.relSrc?.['See also']).map(r => r.q).sort(), [...new Set(SEE_ALSO.flatMap(r => [r.q, r.target]))].sort());
  // Laissez-faire is held as the Ideology of other entries (not by the See also); economic liberalism by Smith's phrase.
  assert.ok([...recs.values()].some(r => (r.rel?.Ideology || []).some(([x]) => x === 'Q171990')), 'laissez-faire is some entry’s Ideology');
  assert.match(recs.get('Q729119').mentions.find(m => m.m === 'neo-classic' && m.u.includes('book=wealth-of-nations-2'))?.c || '', /, 2 times, as system of natural liberty$/);
});

// "Broader idea" kept by hand beside See also (lake/scripts/relations.mjs BROADER; the IDEAS build of 17 December 2026):
// each row an idea and the idea it is a kind or a part of, with the source that says so, read on a day; shown on both
// entries ("Broader idea", "Narrower ideas") with that source, in a full build and in --only alike.
test('relations: every Broader idea row names its source, at a revision, read on a day, and quotes the statement it rests on', async () => {
  const { BROADER, SEE_ALSO } = await import('../lake/scripts/relations.mjs');
  assert.ok(BROADER.length >= 20, `${BROADER.length} rows`);
  for (const r of BROADER) {
    const at = `${r.q} under ${r.broader}`;
    assert.ok(QID.test(r.q) && QID.test(r.broader) && r.q !== r.broader, at);
    const s = r.source;
    assert.ok(s && s.title && Number.isInteger(s.revision) && s.revision > 0, `${at}: a title and a revision`);
    const u = new URL(s.url);
    if (u.hostname === 'www.wikidata.org') {
      // Wikidata's own statement, read on the item's page at the revision read: the narrower idea's item.
      assert.equal(u.searchParams.get('title'), r.q, `${at}: the item read is the narrower idea's`);
      assert.match(r.why, new RegExp(`(subclass of \\(P279\\)|part of \\(P361\\)): [^;]*\\(${r.broader}\\)`), `${at}: the statement quoted`);
    }
    assert.ok(u.searchParams.get('oldid') === String(s.revision), `${at}: the URL holds the revision read (${s.url})`);
    assert.match(s.read, /^\d{4}-\d{2}-\d{2}$/, `${at}: the day read`);
    assert.ok(String(r.why || '').length >= 40 && r.why.includes(s.title), `${at}: why, naming the source`);
  }
  const pairs = BROADER.map(r => [r.q, r.broader].sort().join(' '));
  assert.equal(new Set(pairs).size, pairs.length, 'one row per pair, and never both ways');
  // No idea is its own broader idea by a chain of rows.
  const up = new Map(); for (const r of BROADER) (up.get(r.q) || up.set(r.q, []).get(r.q)).push(r.broader);
  const climb = (q, seen = new Set()) => { for (const b of up.get(q) || []) { assert.ok(!seen.has(b), `a loop through ${b}`); climb(b, new Set([...seen, b])); } };
  for (const q of up.keys()) climb(q, new Set([q]));
  // A pair See also relates is not also a Broader idea.
  const see = new Set(SEE_ALSO.map(r => [r.q, r.target].sort().join(' ')));
  assert.deepEqual(pairs.filter(p => see.has(p)), []);
  // Pinned: usury under interest; use value under utility, and not under the labour theory of value; and statements read
  // and left out (the law of Moses is not a part of the New Testament; rent is not a kind of profit, sexual selection not
  // a kind of natural selection, aristocracy not a kind of oligarchy, the Circumcellions not a kind of Donatism).
  const row = (q, b) => BROADER.find(r => r.q === q && r.broader === b);
  assert.ok(row('Q157188', 'Q170924') && row('Q1497178', 'Q466707') && !row('Q1497178', 'Q584987') && !row('Q1935127', 'Q584987'));
  assert.equal(row('Q157188', 'Q170924').source.url, 'https://www.wikidata.org/w/index.php?title=Q157188&oldid=2567796555');
  assert.ok(!row('Q837443', 'Q18813'));
  for (const [q, b] of [['Q264259', 'Q26911'], ['Q206913', 'Q43478'], ['Q123432', 'Q79751'], ['Q395317', 'Q203204']]) assert.ok(!row(q, b), `${q} under ${b} was read and left out`);
});

test('relations: the Broader pass puts the row on both entries, the broader idea showing Narrower ideas, made again each build; a row whose entry is missing is skipped', async () => {
  const { applyBroader, applySeeAlso } = await import('../lake/scripts/relations.mjs');
  const src = (q, n) => ({ title: `idea ${q} (${q})`, url: `https://www.wikidata.org/w/index.php?title=${q}&oldid=${n}`, revision: n, read: '2026-12-17' });
  const rows = [{ q: 'Q1', broader: 'Q2', source: src('Q1', 11), why: 'x' }, { q: 'Q3', broader: 'Q2', source: src('Q3', 33), why: 'y' }, { q: 'Q4', broader: 'Q9', source: src('Q4', 44), why: 'z' }];
  const records = new Map([['Q1', { q: 'Q1', label: 'one', rel: { Ideology: [['Q5', 'five']] } }], ['Q2', { q: 'Q2', label: 'two', rel: {} }], ['Q3', { q: 'Q3', label: 'three' }],
    ['Q4', { q: 'Q4', label: 'four', rel: { 'Broader idea': [['Q8', 'stale']] }, relSrc: { 'Broader idea': [['Q8', 'Old', 'u', '2026-01-01']] } }]]);
  const r = applyBroader(records, rows);
  assert.deepEqual(r.on.sort(), ['Q1', 'Q2', 'Q3']);
  assert.deepEqual(r.skipped, ['Q4 under Q9: the lake holds no entry for Q9']);
  assert.deepEqual(records.get('Q1').rel, { Ideology: [['Q5', 'five']], 'Broader idea': [['Q2', 'two']] }, 'beside the relations Wikidata gives');
  assert.deepEqual(records.get('Q1').relSrc, { 'Broader idea': [['Q2', 'idea Q1 (Q1)', 'https://www.wikidata.org/w/index.php?title=Q1&oldid=11', '2026-12-17']] });
  assert.deepEqual(records.get('Q2').rel, { 'Narrower ideas': [['Q1', 'one'], ['Q3', 'three']] });
  assert.deepEqual(records.get('Q2').relSrc['Narrower ideas'].map(x => x[1]), ['idea Q1 (Q1)', 'idea Q3 (Q3)'], 'each narrower idea with its own row’s source');
  assert.deepEqual([records.get('Q4').rel, records.get('Q4').relSrc], [{}, undefined], 'a Broader idea the table no longer holds goes');
  const once = JSON.stringify([...records]);
  applyBroader(records, rows);
  assert.equal(JSON.stringify([...records]), once, 'made again, not added twice');
  // See also's pass leaves the Broader rows alone, and the other way round.
  applySeeAlso(records, []);
  assert.equal(JSON.stringify([...records]), once, 'the See also pass keeps them');
  const build = text('lake/scripts/build.mjs');
  assert.ok(build.indexOf('const broader = applyBroader(records);') > build.indexOf('const seeAlso = applySeeAlso(records);'), 'a final pass, after See also');
  const REL = Object.values(constant('lake/scripts/build.mjs', 'REL'));
  assert.ok(!REL.includes('Broader idea') && !REL.includes('Narrower ideas'), 'no Wikidata relation is named so');
});

test('committed lake: each Broader idea row is on both its entries with its source; both are ideas or topics; no other record carries one', async () => {
  const { BROADER, broaderPairs } = await import('../lake/scripts/relations.mjs');
  const recs = lakeRecords(), rows = new Set(read('lake/data/index.json').rows.map(r => r[0]));
  for (const r of BROADER) for (const q of [r.q, r.broader]) {
    assert.ok(recs.has(q) && rows.has(q), `${q} is in the lake and its index`);
    assert.ok(['idea', 'topic'].includes(recs.get(q).type), `${q} ${recs.get(q).label} is an idea or a topic (${recs.get(q).type})`);
  }
  const want = new Map();
  for (const { q, other, key, source } of broaderPairs()) {
    const r = recs.get(q);
    assert.ok((r.rel[key] || []).some(x => x[0] === other && x[1] === recs.get(other).label), `${q} ${key} ${other}`);
    assert.ok((r.relSrc?.[key] || []).some(x => JSON.stringify(x) === JSON.stringify([other, source.title, source.url, source.read])), `${q}: the source beside ${other}`);
    want.set(q + ' ' + key, (want.get(q + ' ' + key) || 0) + 1);
  }
  for (const r of recs.values()) for (const key of ['Broader idea', 'Narrower ideas']) {
    const n = (r.rel?.[key] || []).length;
    assert.equal(n, want.get(r.q + ' ' + key) || 0, `${r.q} ${key}`);
    assert.equal((r.relSrc?.[key] || []).length, n, `${r.q} ${key}: a source for each`);
  }
});

// C. The small points: Wikidata's multilingual aliases by rule, not by hand; Montesquieu's label pinned.
test('aliases: a name the record held that Wikidata moved to mul is kept, in Latin script only, and no other mul name comes in', async () => {
  const { mulKept } = await import('../lake/scripts/aliases.mjs');
  assert.deepEqual(mulKept([], ['Linnæus', 'Карл Линней', 'Carl von Linnaeus', 'Maks Veber'], ['Linnæus', 'Carl von Linnaeus', 'Карл Линней']), ['Linnæus', 'Carl von Linnaeus']);
  assert.deepEqual(mulKept(['The origin of species'], ['The Origin of Species'], ['The Origin of Species']), ['The Origin of Species']);
  assert.deepEqual(mulKept([], ['Maks Veber'], []), [], 'a mul name the record never held is not read');
  assert.deepEqual(mulKept(['Linnæus'], ['Linnæus'], ['Linnæus']), [], 'still English: Wikidata’s own six give it');
  const src = text('lake/scripts/build.mjs');
  assert.ok(!/const ALIAS_HOLD = \[/.test(src), 'ALIAS_HOLD is gone: the names come by the rule');
  assert.match(src, /recordAliases\([^\n]*\[\.\.\.mulNames\(q, e\)/);
});
test('committed lake: Montesquieu keeps his label, from Wikipedia’s title (Wikidata gives only a mul label)', () => {
  assert.equal(lakeRecords().get('Q15975')?.label, 'Montesquieu');
});

// B. Political positions from evidence (F7): Wikidata P1387 filed by the table, ParlGov's score beside it.
test('positions: the table files Wikidata’s alignments under the five positions, centre-left under Left and centre-right under Right, the rest as the source’s word', async () => {
  const P = await import('../lake/scripts/positions.mjs');
  assert.deepEqual(P.POSITIONS, ['Far left', 'Left', 'Centre', 'Right', 'Far right']);
  assert.equal(P.alignmentValue('Q737014'), 'Left');
  assert.equal(P.alignmentValue('Q844072'), 'Right');
  assert.equal(P.alignmentValue('Q204481'), 'Far right');
  assert.equal(P.alignmentValue('Q127869500'), 'Far right');
  assert.equal(P.alignmentValue('Q1129409'), 'Far left');
  assert.equal(P.alignmentValue('Q1030814'), 'Big tent (Wikidata)');
  assert.equal(P.alignmentValue('Q3289782'), 'Syncretic politics (Wikidata)');
  assert.equal(P.alignmentValue('Q15141601'), 'Radical left (Wikidata)');
  assert.equal(P.alignmentValue('Q852739'), null, 'national conservatism, off the property’s list: not shown');
  assert.equal(P.POSITION_READ, '2026-12-04');
  const claim = (v, extra = {}) => ({ rank: 'normal', mainsnak: { datavalue: { value: { id: v } } }, ...extra });
  const labelOf = q => ({ Q328: 'English Wikipedia' }[q] || null);
  const imported = { references: [{ snaks: { P143: [{ datavalue: { value: { id: 'Q328' } } }], P813: [{ datavalue: { value: { time: '+2020-01-01T00:00:00Z' } } }] } }] };
  // A party: centre-left from 2005, imported from English Wikipedia, filed under Left with its note.
  const party = { id: 'Q1', claims: { P1387: [claim('Q737014', { ...imported, qualifiers: { P580: [{ datavalue: { value: { time: '+2005-00-00T00:00:00Z' } } }] } })] } };
  const [[tag, note]] = P.positionTags(party, 'party', { labelOf, read: '2026-12-04' });
  assert.equal(tag, 'Political position:Left');
  assert.equal(note, 'Wikidata: centre-left, political alignment (P1387): centre-left, filed under Left by VM’s rule (centre-left under Left, centre-right under Right), from 2005, imported from English Wikipedia; read 4 December 2026');
  // Big tent: no bucket, so no position tag (the group holds the five only); the source's word with its note instead.
  const tent = { id: 'Q2', claims: { P1387: [claim('Q1030814')] } };
  assert.deepEqual(P.positionTags(tent, 'party', { read: '2026-12-04' }), []);
  assert.deepEqual(P.unfiledAlignments(tent, 'party', { read: '2026-12-04' }),
    [['big tent', 'Wikidata: big tent, political alignment (P1387): big tent, Wikidata gives no reference; read 4 December 2026']]);
  assert.deepEqual(P.unfiledAlignments(tent, 'conflict'), []);
  const mixed = P.positionTags({ id: 'Q9', claims: { P1387: [claim('Q1030814'), claim('Q76074')] } }, 'party', { read: '2026-12-04' });
  assert.deepEqual(mixed.map(([t]) => t), ['Political position:Right']);
  // A war, an election, a country or a period takes none, whatever Wikidata gives.
  for (const type of ['conflict', 'election', 'polity', 'place', 'event', 'period']) assert.deepEqual(P.positionTags({ id: 'Q3', claims: { P1387: [claim('Q76074')] } }, type), [], type);
  // A deprecated statement is not shown; an off-list value is named, not shown.
  const off = [];
  assert.deepEqual(P.positionTags({ id: 'Q4', claims: { P1387: [{ ...claim('Q76074'), rank: 'deprecated' }, claim('Q852739')] } }, 'party', { offList: off }), []);
  assert.deepEqual(off, ['Q4 Q852739']);
  // Two placements more than one position apart: both kept, each note "Disputed" and naming the other.
  const both = P.positionTags({ id: 'Q5', claims: { P1387: [claim('Q1129409'), claim('Q844072')] } }, 'party', { read: '2026-12-04' });
  assert.deepEqual(both.map(([t]) => t), ['Political position:Far left', 'Political position:Right']);
  assert.match(both[0][1], /^Disputed \(also Wikidata: centre-right\)\. Wikidata: far-left politics, /);
  assert.match(both[1][1], /^Disputed \(also Wikidata: far-left politics\)\. Wikidata: centre-right, /);
  // Next to each other is no dispute; VM's placement stays, marked as VM's, beside Wikidata's.
  const near = P.positionTags({ id: 'Q6', claims: { P1387: [claim('Q164597')] } }, 'person', { vm: 'Centre', vmNote: 'VM’s own placement, by the unit of the Politics course that teaches it; no source is cited for it yet' });
  assert.deepEqual(near.map(([t]) => t), ['Political position:Left', 'Political position:Centre']);
  assert.ok(!near.some(([, n]) => /Disputed/.test(n)));
  assert.match(near[1][1], /^VM’s own placement/);
  const far = P.positionTags({ id: 'Q7', claims: { P1387: [claim('Q76074')] } }, 'person', { vm: 'Left', vmNote: 'VM’s own placement' });
  assert.match(far.find(([t]) => t === 'Political position:Left')[1], /^Disputed \(also Wikidata: right-wing\)\. VM’s own placement/);
  const same = P.positionTags({ id: 'Q8', claims: { P1387: [claim('Q164597')] } }, 'person', { vm: 'Left', vmNote: 'VM’s own placement' });
  assert.deepEqual(same.map(([t]) => t), ['Political position:Left']);
  assert.match(same[0][1], /^VM’s own placement\. Also Wikidata: left-wing, /);
  // The build reads them for every record, after the mentions' tags, and fetches the references' names.
  const src = text('lake/scripts/build.mjs');
  assert.match(src, /positionTags\(e, type, \{ labelOf, read: READ_DAY, vm:/);
  assert.match(src, /referenceItems\(e\)/);
  assert.match(src, /\{ pa \} : \{\}\)\(unfiledAlignments\(e, type, \{ labelOf: x => labels\.get\(x\) \|\| null, read: READ_DAY \}\)\)/);
  assert.ok(!/P1387/.test(src.slice(src.indexOf('const TAG_FACETS'), src.indexOf('const PAGE_RELATIONS'))), 'TAG_FACETS is not given P1387');
});
// The second readers of 5 December 2026 (their findings 2, 7 and 11). The statements below are Fidesz's as Wikidata gave
// them that day (scratchpad mi-block/fix/read1.json): centre-left 1988–1993 (normal rank) and right-wing from 1993
// (preferred); and the Radical Party's (Q1542710), six positions in turn, centrism from 2017.
test('positions: a position Wikidata dates as ended is no tag and no dispute; the note names it, with its years', async () => {
  const P = await import('../lake/scripts/positions.mjs');
  const y = t => [{ datavalue: { value: { time: `+${t}-00-00T00:00:00Z` } } }];
  const st = (v, from, to, rank = 'normal') => ({ rank, mainsnak: { datavalue: { value: { id: v } } }, qualifiers: { ...(from ? { P580: y(from) } : {}), ...(to ? { P582: y(to) } : {}) } });
  const fidesz = { id: 'Q387006', claims: { P1387: [st('Q737014', 1988, 1993), st('Q76074', 1993, null, 'preferred')] } };
  const tags = P.positionTags(fidesz, 'party', { read: '2026-12-05' });
  assert.deepEqual(tags.map(([t]) => t), ['Political position:Right'], 'filed under Right only');
  assert.equal(tags[0][1], 'Wikidata: right-wing, political alignment (P1387): right-wing, from 1993, Wikidata gives no reference; the position changed, earlier: centre-left, filed under Left by VM’s rule (centre-left under Left, centre-right under Right), 1988–1993, Wikidata gives no reference; read 5 December 2026');
  const radical = { id: 'Q1542710', claims: { P1387: [st('Q1129409', 1830, 1901), st('Q164597', 1901, 1914), st('Q737014', 1914, 1944), st('Q6587194', 1944, 1972), st('Q844072', 1972, 2017), st('Q6587194', 2017, null)] } };
  const r = P.positionTags(radical, 'party', { read: '2026-12-05' });
  assert.deepEqual(r.map(([t]) => t), ['Political position:Centre']);
  assert.doesNotMatch(r[0][1], /Disputed/);
  assert.match(r[0][1], /earlier: far-left politics, 1830–1901[^;]*; left-wing, 1901–1914[^;]*; centre-left, [^;]*1914–1944[^;]*; centrism, 1944–1972[^;]*; centre-right, [^;]*1972–2017[^;]*; read/);
  // Every statement ended (a party dissolved): those that end last hold. Alliance for Romania (Q12720442), 1997–2001 and 2001–2002.
  const ended = P.currentAndEarlier(P.alignments({ id: 'Q12720442', claims: { P1387: [st('Q737014', 1997, 2001), st('Q844072', 2001, 2002)] } }));
  assert.deepEqual([ended.current.map(s => s.label), ended.earlier.map(s => s.label)], [['centre-right'], ['centre-left']]);
  // Undated placements far apart are still disputed, and each other placement is named once (a made-up party with two
  // statements of right-wing beside far-left).
  const twice = P.positionTags({ id: 'Q9', claims: { P1387: [st('Q1129409'), st('Q76074'), st('Q76074')] } }, 'party', { read: '2026-12-05' });
  assert.match(twice[0][1], /^Disputed \(also Wikidata: right-wing\)\. /, 'right-wing named once');
  assert.match(twice[1][1], /^Disputed \(also Wikidata: far-left politics\)\. /);
});
test('positions: a reference is said in words (title, author, publisher, year), and a part with no word is left out', async () => {
  const P = await import('../lake/scripts/positions.mjs');
  const snak = value => [{ datavalue: { value } }];
  const c = { references: [{ snaks: { P248: snak({ id: 'Q5' }), P50: snak({ id: 'Q98821823' }), P2093: snak('A. Writer'), P1476: snak({ text: 'Parties in Europe', language: 'en' }), P123: snak({ id: 'Q7' }), P577: snak({ time: '+2019-00-00T00:00:00Z' }), P304: snak('12'), P813: snak({ time: '+2024-01-01T00:00:00Z' }) } }] };
  const labels = { Q5: 'The Book', Q98821823: 'Jane Scholar', Q7: 'A Press' };
  assert.equal(P.referenceText(c, q => labels[q] || null), 'stated in The Book; author Jane Scholar; author A. Writer; title “Parties in Europe”; publisher A Press; published 2019');
  assert.doesNotMatch(P.referenceText(c, () => null), /P50|P577|P304|Q98821823/, 'no bare property or item where no name was read');
  assert.deepEqual(P.referenceItems({ claims: { P1387: [c] } }).sort(), ['Q5', 'Q7', 'Q98821823']);
});
test('positions: ParlGov’s score says what it is: a mean of expert surveys from 1983 to 2006, release 2024', async () => {
  const P = await import('../lake/scripts/positions.mjs');
  assert.equal(P.parlgovText(6.9123), '6.9 of 10: the mean of expert surveys from 1983 to 2006 (ParlGov, release 2024)');
  assert.equal(P.parlgovText(3.04), '3.0 of 10: the mean of expert surveys from 1983 to 2006 (ParlGov, release 2024)');
  // The page says it the same way (encyclopedia/index.html lrText).
  const html = text('encyclopedia/index.html'), lrText = new Function(`${/const lrText = [^\n]+/.exec(html)[0]}; return lrText;`)();
  for (const v of [0, 3.04, 6.9123, 10]) assert.equal(lrText(v), P.parlgovText(v));
});
test('positions: ParlGov 2024 is one fixed CC0 snapshot, a party’s own mean only, joined by ParlGov’s English Wikipedia links; CHES and V-Party stay out', () => {
  const pg = read('lake/scripts/parlgov-2024.json');
  assert.match(pg.licence, /^CC0 1\.0/);
  assert.match(pg.source, /DOI 10\.7910\/DVN\/2VZ5ZC/);
  assert.deepEqual(pg.columns, ['parlgovId', 'qid', 'nameEnglish', 'country', 'leftRight', 'enwiki', 'surveys']);
  assert.ok(pg.rows.length >= 300);
  const qs = new Set(), SURVEY = /^(Castles\/Mair 1983|Huber\/Inglehart 1995|Benoit\/Laver 2006|CHES 1999–2006)(; (Castles\/Mair 1983|Huber\/Inglehart 1995|Benoit\/Laver 2006|CHES 1999–2006))*$/;
  for (const [id, q, name, country, v, wiki, surveys] of pg.rows) {
    assert.ok(Number.isInteger(id) && /^Q\d+$/.test(q) && name && country && wiki, `${id}`);
    // A party's own mean is told by the surveys ParlGov names for it, not by its decimals (the second readers of
    // 5 December 2026: the file writes a mean of one survey as 8.3).
    assert.ok(v >= 0 && v <= 10 && SURVEY.test(surveys), `${id}: a mean of the surveys it names, not a family's imputed value`);
    assert.ok(!qs.has(q), `${q} once`); qs.add(q);
  }
  assert.ok(pg.rows.some(r => (String(r[4]).split('.')[1] || '').length === 1), 'a one-decimal mean is kept');
  assert.match(pg.rule, /Of 1387 left\/right values: 882 name no survey \(imputed\), 37 equal their family's imputed value with one decimal \(left out\), 468 are a party's own mean, of which 449 link an English Wikipedia article and 445 are kept/);
  assert.equal(pg.leftOut.noSurvey + pg.leftOut.sameAsFamily, 919);
  const src = text('lake/scripts/build.mjs'), pos = text('lake/scripts/positions.mjs');
  assert.match(src, /type === 'party' && parlgov\.has\(q\) \? \{ lr:/);
  assert.ok(!/chesdata|v-party|vparty/i.test(src), 'no CHES or V-Party in the build');
  assert.match(pos, /never turned into one of the five/);
});
test('committed lake: every Political position has its source in its note; Wikidata’s only on the five types; ParlGov’s score only on parties', (t) => {
  if (!afterFullBuild(t)) return;
  const recs = lakeRecords(), bad = [];
  let wd = 0, lr = 0;
  for (const r of recs.values()) {
    for (const tg of r.tags.filter(x => x.startsWith('Political position:'))) {
      const n = r.tn?.[tg] || '';
      if (!n) bad.push(`${r.q} ${tg}: no note`);
      if (/political alignment \(P1387\)/.test(n)) { wd++; if (!['person', 'party', 'idea', 'organisation', 'topic'].includes(r.type)) bad.push(`${r.q} ${r.type} ${tg}`); if (!/read \d{1,2} \w+ 20\d\d$/.test(n)) bad.push(`${r.q} ${tg}: the day read`); }
      else if (!/VM’s own placement/.test(n)) bad.push(`${r.q} ${tg}: neither Wikidata’s nor VM’s`);
    }
    for (const tg of r.tags.filter(x => x.startsWith('Political position:'))) if (!['Far left', 'Left', 'Centre', 'Right', 'Far right'].includes(tg.slice(19))) bad.push(`${r.q} ${tg}: not one of the five`);
    for (const [w, n] of r.pa || []) if (!w || !n.startsWith(`Wikidata: ${w}, political alignment (P1387)`) || !['person', 'party', 'idea', 'organisation', 'topic'].includes(r.type)) bad.push(`${r.q} pa ${w}`);
    if (r.lr) { lr++; if (r.type !== 'party' || !/ParlGov/.test(r.lr.src) || typeof r.lr.v !== 'number') bad.push(`${r.q} lr`); }
  }
  assert.deepEqual(bad, []);
  assert.ok(wd >= 400, `${wd} positions from Wikidata`);
  assert.ok(lr >= 100, `${lr} ParlGov scores`);
});

// The second readers of 5 December 2026 (their finding 17): index.json, loaded on every visit, carries a note that
// differs on each entry condensed (lake/scripts/index-notes.mjs); the entry page reads it in full.
test('index notes: a position’s, a party’s or a religion’s note is condensed for index.json; any other note is kept as it is', async () => {
  const { indexNote } = await import('../lake/scripts/index-notes.mjs');
  assert.equal(indexNote('Wikidata: centre-left, political alignment (P1387): centre-left, filed under Left by VM’s rule (centre-left under Left, centre-right under Right), from 2005, imported from English Wikipedia; read 4 December 2026'),
    'Wikidata: centre-left, political alignment (P1387); its years, reference and the day read on the entry');
  assert.equal(indexNote('Disputed (also Wikidata: right-wing). Wikidata: far-left politics, political alignment (P1387): far-left politics, Wikidata gives no reference; read 4 December 2026'),
    'Disputed (also Wikidata: right-wing). Wikidata: far-left politics, political alignment (P1387); its years, reference and the day read on the entry');
  assert.equal(indexNote('VM’s own placement, by the unit of the Politics course that teaches it; no source is cited for it yet. Also Wikidata: left-wing, political alignment (P1387): left-wing; read 4 December 2026'),
    'VM’s own placement, beside Wikidata’s political alignment (P1387); each note in full on the entry');
  assert.equal(indexNote('Wikidata, religion or worldview (P140), 610–632: no reference there, so unverified'), 'Wikidata, religion or worldview (P140): no reference there, so unverified; the years on the entry');
  assert.equal(indexNote('Wikidata, member of political party (P102), from 1920: referenced there'), 'Wikidata, member of political party (P102): referenced there; the years on the entry');
  for (const kept of ['Wikidata, founded by (P112): no reference there, so unverified', 'VM’s own placement, by the unit of the Politics course that teaches it; no source is cited for it yet', 'Wikidata, subclass of (P279), walked up by Wikidata ID'])
    assert.equal(indexNote(kept), kept);
  // The chip's short note (to the first comma) is the same as the full note's.
  const full = 'Wikidata: right-wing, political alignment (P1387): right-wing, from 1993, Wikidata gives no reference; read 5 December 2026';
  assert.equal(indexNote(full).split(',')[0], full.split(',')[0]);
  assert.match(text('lake/scripts/build.mjs'), /const text = indexNote\(full\);/);
});
test('committed lake: index.json carries each note as indexNote gives it, its note texts under 100 KB', (t) => {
  if (!afterFullBuild(t)) return;
  return import('../lake/scripts/index-notes.mjs').then(({ indexNote }) => {
    const notes = read('lake/data/index.json').notes;
    for (const x of notes.texts) assert.equal(indexNote(x), x, `${x.slice(0, 80)}: as indexNote gives it`);
    // 1,226 texts and about 246 KB before 5 December 2026; 404 and 87 KB after (the rebuild of that day).
    const kb = JSON.stringify(notes.texts).length / 1024;
    assert.ok(kb < 100, `${notes.texts.length} note texts, ${Math.round(kb)} KB`);
  });
});

// The second readers of 5 December 2026 (their findings 3, 4, 5 and 15): four types put right by a row with its reason.
test('types: the Paris Commune is an event, Australia 1788–1850 a period, German-occupied Europe a place, Pre-Socratic philosophy an idea', async () => {
  const { TYPE_OVERRIDES } = await import('../lake/scripts/types.mjs');
  for (const [q, type] of [['Q133132', 'event'], ['Q5775114', 'period'], ['Q1320053', 'place']]) {
    assert.equal(CANON_TYPES[q]?.type, type, q);
    assert.ok(CANON_TYPES[q].why.length >= 80, `${q}: says why`);
    assert.equal(CANON_BY_QID.get(q).type, type, `${q}: the list says so too`);
  }
  assert.equal(TYPE_OVERRIDES.Q178540, 'idea');
});
test('committed lake: the four types put right on 5 December 2026 hold', (t) => {
  if (!afterFullBuild(t)) return;
  const recs = lakeRecords();
  for (const [q, type] of [['Q133132', 'event'], ['Q5775114', 'period'], ['Q1320053', 'place'], ['Q178540', 'idea']]) assert.equal(recs.get(q)?.type, type, q);
});

// C. The doubtful tags: Weber's School:Realism off; Clausewitz's argued; the outline's grouping quoted.
test('canon: the doubtful tags as decided on 4 December 2026', () => {
  const tagOf = (q, g, v) => CANON_BY_QID.get(q).tags.find(([a, b]) => a === g && b === v);
  assert.equal(tagOf('Q9387', 'School', 'Realism'), undefined, 'Weber: realism in political theory is not the IR school');
  assert.match(CANON_BY_QID.get('Q9387').untagged, /two separate research programs/);
  assert.match(tagOf('Q76430', 'School', 'Realism')[2], /another contributor to the realist school of thought.*Was Clausewitz a Realist\? If So, What Kind\?.*argued/);
  assert.match(tagOf('Q6527', 'School', 'Realism')[2], /Early popular proponents of realism/);
  for (const q of ['Q6235', 'Q7252', 'Q189746', 'Q42388']) assert.match(tagOf(q, 'Ideology', 'Identity politics')[2], /^OPS .*political ideologies concerned with the interests of the members of a specific group/, q);
});
test('committed lake: Weber carries no School:Realism', (t) => {
  if (!afterFullBuild(t)) return;
  assert.ok(!lakeRecords().get('Q9387').tags.includes('School:Realism'));
});
