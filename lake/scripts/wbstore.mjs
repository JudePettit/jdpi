// What the lake build (build.mjs) keeps of each Wikidata answer, and the day cache that lets the builds of one day share
// those answers (23 December 2026: one `--only bibliotheca` build held about 1.5 GB for 20 to 30 minutes, run many times
// a day by every book builder and every landing on a laptop of 7.4 GB).
//
// 1. The trim (trimEntity). A full entity (props labels|descriptions|aliases|claims|sitelinks) comes with every one of its
//    statements, hundreds of identifiers among them, while the scripts read some thirty properties. At the moment an
//    entity arrives its `claims` are cut to the properties of KEEP, each kept as Wikidata sent it: the same list, its
//    statements whole (main value, qualifiers, references, rank) and in their order. Every other field of the entity
//    (id, type, labels, descriptions, aliases, sitelinks, redirects, missing and the rest) is kept as sent: the request
//    already asks for English and the multilingual "mul" only, and for the English Wikipedia sitelink only. The
//    citizenship answers the build reads demonyms from (props=claims) are cut to P1549 (KEEP_DEMONYM). The trim applies
//    in every build, full or --only. Two guards keep a later change to the scripts from losing data unseen:
//    tests/lake-wbstore.test.mjs scans every file the build runs (build.mjs's imports at any depth, everything under
//    lake/scripts) and fails on a statement read of a property KEEP drops, on any other use of one outside the places
//    NOT_STATEMENTS names, on a property ID made at run time and on a read over a whole claims map; and at run time
//    every trimmed entity's claims carry a guard (guardClaims) that records any read of a dropped property, which stops
//    the build before it writes anything (a read made by a way no scan can see, in the monthly full build as in --only).
// 2. The day cache (wbCache), off unless VM_WB_CACHE names a folder, so GitHub's builds run as before. With it, every
//    answer is kept per kind of request and per ID (a summary per title), with the time it was fetched; a build takes
//    what is younger than VM_WB_CACHE_HOURS (20 by default; 0 takes nothing from it and fetches every answer afresh;
//    any value that is no number of hours stops the build; a file dated after now is no answer) and asks Wikidata
//    only for the rest, in the same batches
//    and with the same pauses, and with no pause when nothing had to be asked. What a build reads from it is the answer
//    Wikidata gave at that time, as the build would have kept it: a missing ID, a redirect (the asked ID's key, the
//    target's entity with `redirects`), a disambiguation page, an entity with no English label alike. Two builds in two
//    copies may share the folder: each file is written whole under a temporary name and renamed into place; a file that
//    cannot be read whole, or names another kind or key inside, is treated as absent; a build deletes nothing but the
//    file it replaces (and its own temporary file when the rename fails).
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

/** The properties the scripts read from a full entity, each with where (file and what): tests/lake-wbstore.test.mjs
 *  holds every property ID used in the code the build runs to this list or to NOT_STATEMENTS, and build.mjs puts a guard
 *  (guardClaims) on every trimmed entity that stops the build before it writes when any other property is read. */
export const KEEP_WHERE = {
  P31: 'instance of: types.mjs typeOf, resolve.mjs isDisambiguation',
  P36: 'capital: types.mjs typeOf',
  P18: 'image: build.mjs record (img, the first statement)',
  P625: 'coordinate location: build.mjs record via coords.mjs wikidataPoint',
  P1387: 'political alignment: positions.mjs alignments, positionTags, unfiledAlignments, referenceItems',
  P279: 'subclass of: beliefs.mjs branchesOf (Branch of)',
  P361: 'part of: beliefs.mjs branchesOf (a religion of the canon list)',
  // build.mjs PROPS (datedFacts) and the century tag; types.mjs dated; beliefs.mjs living, lifeEndOf, floruitClaim
  P569: 'date of birth', P570: 'date of death', P571: 'inception', P576: 'dissolved', P580: 'start time', P582: 'end time',
  P585: 'point in time', P1317: 'floruit',
  // build.mjs REL (relations), TAG_FACETS, PAGE_RELATIONS; beliefs.mjs beliefTags, spans, heldValues
  P27: 'country of citizenship', P17: 'country', P102: 'member of political party', P1142: 'political ideology',
  P135: 'movement', P106: 'occupation', P101: 'field of work', P39: 'position held', P607: 'conflict',
  P710: 'participant', P1001: 'applies to jurisdiction', P737: 'influenced by', P463: 'member of',
  P140: 'religion or worldview', P112: 'founded by',
};
export const KEEP = Object.freeze(Object.keys(KEEP_WHERE));
/** The citizenship answers (build.mjs, demonyms): only the demonym, P1549, is read. */
export const KEEP_DEMONYM = Object.freeze(['P1549']);
/** The places where the code the build runs uses a property ID that KEEP lacks, and is no statement read: each rule
 *  names a file, the IDs, and the shape of the line (its code, comments left out, trimmed) each such use must have. A
 *  qualifier or a reference part is read inside a kept statement, which stays whole. tests/lake-wbstore.test.mjs fails
 *  on any other use of such an ID as code (words in a comment or a sentence, a SPARQL query, are no read), and on every
 *  statement read of one (claims.P50, claims?.['P50'], 'P50' in claims) wherever it is, whatever these rules say. */
export const NOT_STATEMENTS = [
  { file: 'lake/scripts/dates.mjs', ids: ['P1480'], line: /^const c = \(claim\.qualifiers\?\.P1480 \|\| \[\]\)/, why: 'a qualifier (circa) of a kept date statement' },
  { file: 'lake/scripts/beliefs.mjs', ids: ['P143', 'P4656', 'P813'], line: /^const IMPORT_ONLY = new Set\(\['P143', 'P4656', 'P813'\]\);$/, why: 'reference parts (referenced reads r.snaks)' },
  { file: 'lake/scripts/positions.mjs', ids: ['P1476', 'P50', 'P2093', 'P123', 'P577', 'P356'], line: /^const REF_WORDS = \{ [^}]*\};$/, why: 'reference parts in words (referenceText reads r.snaks)' },
  { file: 'lake/scripts/positions.mjs', ids: ['P813', 'P143', 'P4656', 'P248', 'P854'], line: /^(?:else )?if \(p === 'P\d+'(?: \|\| v == null)?\) (?:continue|parts\.push)/, why: 'a reference part, p of Object.entries(r.snaks) in referenceText' },
  { file: 'lake/scripts/positions.mjs', ids: ['P143', 'P248', 'P50', 'P123'], line: /^export const referenceItems = .*\(r\.snaks\?\.\[p\] \|\| \[\]\)/, why: 'reference parts of the kept P1387 statements' },
  { file: 'lake/scripts/refs.mjs', ids: ['P143', 'P4656'], line: /^const IMPORTED = \['P143', 'P4656'\];$/, why: 'reference parts' },
  { file: 'lake/scripts/refs.mjs', ids: ['P248', 'P854', 'P304', 'P958'], line: /^const (?:stated|page) = .*first\(snaks, 'P\d+'\)/, why: 'reference parts (first(snaks, p))' },
  { file: 'bibliotheca/lib/sources.js', ids: ['P26', 'P50', 'P61', 'P98', 'P241', 'P577', 'P921', 'P1344', 'P3938'], line: /^(?:P\d+: '[^']*',\s*)+$/, why: 'WORDING.property: the English names of properties a Bibliotheca link cites, words' },
  { file: 'bibliotheca/lib/sources.js', ids: ['P3938'], line: /x\.p === 'P3938'/, why: 'a Bibliotheca source record\'s own property field, no entity' },
];
/** Reads over a whole claims map in the code the build runs, each with why the trim does not change what it gives. */
export const WHOLE_READS = [
  { file: 'lake/scripts/build.mjs', line: /datedFacts\(\{ \.\.\.e\.claims, P1317: fl \? \[fl\] : undefined \}, PROPS\)/, why: 'datedFacts (dates.mjs) reads claims[p] for p of PROPS only, and PROPS is in KEEP (the build\'s start-up guard)' },
];

const sets = new WeakMap();
const setOf = keep => sets.get(keep) || (sets.set(keep, new Set(keep)), sets.get(keep));
/** An entity with its `claims` cut to the properties of `keep` (each property's list kept as it came, the same array),
 *  every other field as it came, in its place. Anything that is not an entity with a claims object is returned as is. */
export function trimEntity(e, keep = KEEP) {
  if (!e || typeof e !== 'object' || !e.claims || typeof e.claims !== 'object' || Array.isArray(e.claims)) return e;
  const k = setOf(keep), claims = {};
  for (const [p, list] of Object.entries(e.claims)) if (k.has(p)) claims[p] = list;
  return { ...e, claims };
}
/** A wbgetentities answer with each of its entities trimmed (an error, or an answer without entities, as it came). */
export function trimAnswer(r, keep = KEEP) {
  if (!r || typeof r !== 'object' || !r.entities || typeof r.entities !== 'object') return r;
  const entities = {};
  for (const [q, e] of Object.entries(r.entities)) entities[q] = trimEntity(e, keep);
  return { ...r, entities };
}
/** What resolve.mjs restSummary reads of Wikipedia's REST summary: these fields at the top, and these of `titles`. The
 *  summaries' kind in the cache is named from this list (summaryKind), and tests/lake-wbstore.test.mjs runs restSummary
 *  on answers that record every field it reads. */
export const SUMMARY_FIELDS = Object.freeze({ top: Object.freeze(['type', 'title', 'extract']), titles: Object.freeze(['canonical', 'normalized']) });
/** A REST summary cut to SUMMARY_FIELDS; null (a missing article) stays null. */
export function trimSummary(r) {
  if (!r || typeof r !== 'object') return r;
  const out = {};
  for (const f of SUMMARY_FIELDS.top) if (r[f] !== undefined) out[f] = r[f];
  if (r.titles && typeof r.titles === 'object') { out.titles = {}; for (const f of SUMMARY_FIELDS.titles) if (r.titles[f] !== undefined) out.titles[f] = r.titles[f]; }
  return out;
}

// ---- The guards: a read of what the trim dropped is recorded, and build.mjs stops before it writes anything.
const PROPERTY = /^P[1-9]\d*$/;
const firstLine = () => (new Error().stack || '').split('\n').slice(3).find(l => !/wbstore\.mjs/.test(l))?.trim() || '';
/** Puts a guard on `e.claims` (in place; `e` is returned): reading, testing (`in`, Object.hasOwn) or describing a
 *  property that `keep` lacks records it in `lost` (Map: property → where it was first read), since on a trimmed entity
 *  such a read always finds nothing. Kept properties, and keys that are no property ID, read as before. Anything that is
 *  not an entity with a claims object is returned as is. */
export function guardClaims(e, keep, lost) {
  if (!e || typeof e !== 'object' || !e.claims || typeof e.claims !== 'object' || Array.isArray(e.claims) || guarded.has(e.claims)) return e;
  const k = setOf(keep);
  const note = p => { if (typeof p === 'string' && PROPERTY.test(p) && !k.has(p) && !lost.has(p)) lost.set(p, firstLine()); };
  const claims = new Proxy(e.claims, {
    get(t, p, r) { note(p); return Reflect.get(t, p, r); },
    has(t, p) { note(p); return Reflect.has(t, p); },
    getOwnPropertyDescriptor(t, p) { note(p); return Reflect.getOwnPropertyDescriptor(t, p); },
  });
  guarded.add(claims);
  e.claims = claims;
  return e;
}
const guarded = new WeakSet();
/** A trimmed REST summary behind a guard: reading a field SUMMARY_FIELDS lacks (at the top, or of `titles`) records
 *  it in `lost` as `summary.<field>`. null stays null. */
export function guardSummary(r, lost) {
  if (!r || typeof r !== 'object') return r;
  const wrap = (o, fields, at) => new Proxy(o, {
    get(t, p, x) {
      if (typeof p === 'string' && !fields.includes(p) && !(p in Object.prototype) && p !== 'toJSON' && p !== 'then' && !lost.has(`${at}${p}`)) lost.set(`${at}${p}`, firstLine());
      const v = Reflect.get(t, p, x);
      return at === 'summary.' && p === 'titles' && v && typeof v === 'object' ? wrap(v, SUMMARY_FIELDS.titles, 'summary.titles.') : v;
    },
  });
  return wrap(r, SUMMARY_FIELDS.top.concat('titles'), 'summary.');
}

const sha1 = s => createHash('sha1').update(s).digest('hex');
/** Raised when the store's own format or rules change in a way its other parts do not show: answers kept before are
 *  then another kind's, and never read. */
export const STORE_VERSION = 2;
// The trim's own code is part of every kind's name, so a change to how an answer is cut never reads answers cut before.
const TRIM_RULES = () => [trimEntity, trimAnswer, trimSummary].map(f => f.toString()).join('\n') + JSON.stringify(SUMMARY_FIELDS);
/** The name of a kind of request in the cache: a word and a hash of the request's parameters, of what is kept, of the
 *  store's version and of the trim's code, so a request asked otherwise, a KEEP list changed or a trim rewritten never
 *  takes an answer kept for another. */
export const kindOf = (word, params, keep = null) => `${word}-${sha1(JSON.stringify({ params, keep, v: STORE_VERSION, trim: sha1(TRIM_RULES()) })).slice(0, 10)}`;
/** The kind of Wikipedia's REST summaries, cut by trimSummary. */
export const summaryKind = () => kindOf('summary', { api: 'rest_v1/page/summary' }, SUMMARY_FIELDS);
/** VM_WB_CACHE_HOURS as hours: unset, 20; a number of 0 or more as given (0: no answer is taken from the cache, every
 *  one is fetched and kept afresh); anything else (empty, negative, "6h") stops the build with a message. */
export function cacheHours(hours) {
  if (hours === undefined || hours === null) return 20;
  const s = String(hours).trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`VM_WB_CACHE_HOURS must be a number of hours, 0 or more (0: fetch every answer afresh), not "${hours}"`);
  return Number(s);
}
// A file written up to this long "after now" is still read (two builds' clocks are one clock here); one dated later
// (the clock was ahead when it was written) is no answer, so it is fetched again and its "read" day is never a day to come.
export const FUTURE_SLACK = 60e3;
// Windows refuses a read or a rename for a moment while another build's process holds the file: tried again briefly.
const BUSY = new Set(['EPERM', 'EBUSY', 'EACCES']);
const pauseSync = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function retry(f, tries = 4) {
  for (let i = 1; ; i++) { try { return f(); } catch (e) { if (i >= tries || !BUSY.has(e?.code)) throw e; pauseSync(10 * i); } }
}
/** IDs the cache takes: an item, a property or a lexeme, as Wikidata keys them. A call with any other ID asks Wikidata
 *  for all of its IDs, as without the cache. */
export const cacheable = id => typeof id === 'string' && /^[QPL][1-9]\d*$/.test(id);

/** The day cache in `dir`, or null when `dir` is empty (VM_WB_CACHE unset). `hours`: the age an answer may have. */
export function wbCache({ dir = process.env.VM_WB_CACHE, hours = process.env.VM_WB_CACHE_HOURS, now = () => Date.now() } = {}) {
  if (!dir) return null;
  const maxAge = cacheHours(hours) * 3600e3;
  const stats = {}, times = new Map();
  const stat = kind => (stats[kind] ||= { cached: 0, fetched: 0 });
  // An ID's file under its last two digits; a title's under a hash of it (the title itself is kept inside and checked).
  const fileOf = (kind, key) => {
    const name = cacheable(key) ? key : sha1(key).slice(0, 24);
    return join(dir, kind, cacheable(key) ? key.slice(1).slice(-2).padStart(2, '0') : name.slice(0, 2), `${name}.json.gz`);
  };
  /** { v } for an answer younger than the limit, else undefined (none, too old, dated after now, damaged, or another
   *  kind's or key's; with VM_WB_CACHE_HOURS=0 always undefined). */
  function get(kind, key) {
    if (maxAge <= 0) return undefined;
    let rec;
    try { rec = JSON.parse(gunzipSync(retry(() => readFileSync(fileOf(kind, key)))).toString('utf8')); } catch { return undefined; }
    if (!rec || rec.k !== kind || rec.key !== key || !Number.isFinite(rec.t) || !('v' in rec) || rec.v === undefined) return undefined;
    const age = now() - rec.t;
    if (age > maxAge || age < -FUTURE_SLACK) return undefined;
    return { v: rec.v, t: rec.t };
  }
  /** Keeps `v` for (kind, key), fetched at `t`: written whole under a temporary name, then renamed into place. A write
   *  that fails (the disk, or another build's reader holding the file on Windows) leaves the cache without it. */
  function put(kind, key, v, t = now()) {
    if (v === undefined) return false;
    const file = fileOf(kind, key), tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    try {
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(tmp, gzipSync(JSON.stringify({ k: kind, key, t, v })));
      retry(() => renameSync(tmp, file));
      return true;
    } catch { try { rmSync(tmp, { force: true }); } catch {} return false; }
  }
  /** `ids` → { id: answer } as `fetch(ids)` gives them, the IDs the cache holds taken from it and only the rest passed
   *  to `fetch` (each once, in their order); the result in the order of `ids`, as Wikidata answers a batch (each ID at
   *  its first place). `fetch` is not called when the cache holds them all. `fetch(need, keepBatch)` may hand each batch's
   *  entities to keepBatch as they arrive, so a build that stops part-way (the network gone) keeps what it was given. */
  async function ids(kind, list, fetch) {
    if (!list.every(cacheable)) { const got = await fetch(list); stat(kind).fetched += new Set(list).size; return got; }
    const have = new Map(), need = [], asked = new Set();
    for (const id of list) {
      if (have.has(id) || asked.has(id)) continue;
      const c = get(kind, id);
      if (c) { have.set(id, c.v); times.set(kind + ' ' + id, c.t); } else { asked.add(id); need.push(id); }
    }
    const t = now(), kept = new Set();
    const keepBatch = entities => { const tb = now(); for (const [k, v] of Object.entries(entities || {})) { times.set(kind + ' ' + k, tb); kept.add(k); if (cacheable(k)) put(kind, k, v, tb); } };
    const got = need.length ? await fetch(need, keepBatch) : {};
    for (const [k, v] of Object.entries(got || {})) if (!kept.has(k)) { times.set(kind + ' ' + k, t); if (cacheable(k)) put(kind, k, v, t); }
    stat(kind).cached += have.size; stat(kind).fetched += need.length;
    const out = {};
    for (const id of list) {
      if (Object.hasOwn(out, id)) continue;
      const v = have.has(id) ? have.get(id) : got?.[id];
      if (v !== undefined) out[id] = v;
    }
    for (const [k, v] of Object.entries(got || {})) if (!Object.hasOwn(out, k)) out[k] = v;
    return out;
  }
  /** One answer by its key (a Wikipedia title): { v } from the cache, else `fetch()`'s answer, kept unless undefined
   *  (a request that failed). */
  async function one(kind, key, fetch) {
    const c = get(kind, key);
    if (c) { stat(kind).cached++; return { v: c.v, cached: true }; }
    const t = now(), v = await fetch();
    stat(kind).fetched++;
    if (v !== undefined) put(kind, key, v, t);
    return { v, cached: false };
  }
  const line = () => `Wikidata day cache (${dir}, ${maxAge > 0 ? `answers younger than ${maxAge / 3600e3} h` : 'VM_WB_CACHE_HOURS=0: none taken, all fetched afresh'}): ` +
    (Object.entries(stats).map(([k, s]) => `${k.replace(/-[0-9a-f]{10}$/, '')} ${s.cached} from the cache, ${s.fetched} fetched`).join('; ') || 'nothing asked');
  /** When the answer a build read for (kind, id) was fetched (ms), from the cache or now; undefined if none was read. */
  const fetchedAt = (kind, id) => times.get(kind + ' ' + id);
  return { dir, maxAge, get, put, ids, one, fetchedAt, stats, line };
}
