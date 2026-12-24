// The lake build's trim of Wikidata's answers and its day cache (lake/scripts/wbstore.mjs), held to the code that reads
// them. (a) Every file the build runs (build.mjs's imports at any depth, in any folder, and everything under
// lake/scripts) is scanned (tests/tools/wbstore-scan.mjs): a statement read of a property the trim drops fails wherever
// it is; any other use of such a property as code fails outside the line shapes NOT_STATEMENTS names; a property ID made
// at run time and a read over a whole claims map fail; and the helper modules, run on entities whose claims carry the
// build's own guard (guardClaims), read nothing the trim drops, nor restSummary any summary field trimSummary drops.
// (b) The trim keeps the statements of the kept properties whole and nothing else of `claims`, every other field as it
// came. (c) The day cache: what a build reads from it is what Wikidata answered (a missing ID, a redirect, a
// disambiguation page, an entity with no English label), in the order Wikidata answers, each ID asked once, only the IDs
// it lacks asked for, nothing asked when it holds them all; an old, future-dated, damaged or foreign file is no answer;
// VM_WB_CACHE_HOURS=0 takes nothing and a value that is no number stops; every write is whole, also with two processes
// writing at once. No network:   node --test tests/lake-wbstore.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, rmSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { KEEP, KEEP_DEMONYM, KEEP_WHERE, NOT_STATEMENTS, WHOLE_READS, SUMMARY_FIELDS, STORE_VERSION, FUTURE_SLACK, trimEntity, trimAnswer, trimSummary, guardClaims, guardSummary, wbCache, kindOf, summaryKind, cacheHours, cacheable } from '../lake/scripts/wbstore.mjs';
import { buildFiles, classify, propertyIds, claimReads, jsonIds } from './tools/wbstore-scan.mjs';
import { getBatched, isDisambiguation, entityLabel, otherLabel, restSummary, summaryFor } from '../lake/scripts/resolve.mjs';
import { typeOf, TYPES } from '../lake/scripts/types.mjs';
import { datedFacts, bestClaim, centuryTag, wikidataDate } from '../lake/scripts/dates.mjs';
import { wikidataPoint } from '../lake/scripts/coords.mjs';
import { beliefTags, branchTags, living, floruitClaim, spans, lifeEndOf, heldValues, values, holds, BELIEFS_BY_TYPE } from '../lake/scripts/beliefs.mjs';
import { positionTags, referenceItems, alignments, unfiledAlignments, POSITION_TYPES } from '../lake/scripts/positions.mjs';

const ROOT = new URL('../', import.meta.url);
const FILES = buildFiles();
const JS = FILES.filter(([r]) => !r.endsWith('.json'));
const text = f => readFileSync(new URL(f, ROOT), 'utf8');
const lineOk = (rule, code) => rule.line.test(code.trim());

// ---- (a) the scan
test('the scan covers every file the build runs: its imports at any depth and folder, and all of lake/scripts', () => {
  const names = FILES.map(([r]) => r);
  for (const f of ['lake/scripts/build.mjs', 'lake/scripts/types.mjs', 'lake/scripts/positions.mjs', 'lake/scripts/refs.mjs', 'lake/scripts/canon.mjs', 'lake/scripts/parlgov-2024.json', 'bibliotheca/lib/sources.js', 'kino/lib/format.js', 'battlefield/focus/figures.mjs'])
    assert.ok(names.includes(f), `${f} is scanned`);
  assert.ok(!names.includes('lake/scripts/summary-cache.json') && !names.includes('lake/scripts/wbstore.mjs'));
  // A stand-in tree: a module imported from another folder, a subfolder of lake/scripts, a JSON table beside the scripts.
  const dir = mkdtempSync(join(tmpdir(), 'wbscan-'));
  try {
    mkdirSync(join(dir, 'lake/scripts/sub'), { recursive: true }); mkdirSync(join(dir, 'bibliotheca/lib'), { recursive: true });
    writeFileSync(join(dir, 'lake/scripts/build.mjs'), "import { a } from '../../bibliotheca/lib/langs.js';\nimport { b } from './sub/b.mjs';\n");
    writeFileSync(join(dir, 'bibliotheca/lib/langs.js'), "export { c } from './deeper.js';\nexport const a = 1;\n");
    writeFileSync(join(dir, 'bibliotheca/lib/deeper.js'), 'export const c = 1;\n');
    writeFileSync(join(dir, 'lake/scripts/sub/b.mjs'), 'export const b = 1;\n');
    writeFileSync(join(dir, 'lake/scripts/more-rel.json'), '{}');
    assert.deepEqual(buildFiles(dir).map(([r]) => r), ['bibliotheca/lib/deeper.js', 'bibliotheca/lib/langs.js', 'lake/scripts/build.mjs', 'lake/scripts/more-rel.json', 'lake/scripts/sub/b.mjs']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the scan tells a property ID the code uses from one in words, and finds the reads it cannot follow', () => {
  const how = src => propertyIds(src).ids.map(x => `${x.p} ${x.how}`);
  assert.deepEqual(how("// P50 the author\nconst w = 'reference P921 here', q = `SELECT ?x WHERE { ?x wdt:P1157 ?id }`;"), ['P50 words', 'P921 words', 'P1157 words']);
  assert.deepEqual(how("const a = e.claims?.P50, b = ['P123'], c = { P577: 'x' }, r = /P356/;"), ['P50 token', 'P123 token', 'P577 token', 'P356 token']);
  assert.deepEqual(how('const t = `a ${x.claims.P31} b`;'), ['P31 token']);
  assert.deepEqual(how("const re = /'/g, d = x.P1412;"), ['P1412 token'], 'a regular expression with a quote in it does not hide the code after it');
  const reads = src => { const r = claimReads(propertyIds(src).code); return [r.statements.map(x => x.p), r.computed.length, r.whole.length]; };
  // The readers' mutations of 24 December 2026, each a read the earlier scan let through.
  assert.deepEqual(reads('export const authorsOf = e => (e?.claims?.P50 || []).map(c => c);'), [['P50'], 0, 0]);
  assert.deepEqual(reads('export const mainSubjects = e => (e?.claims?.P921 || []);'), [['P921'], 0, 0]);
  assert.deepEqual(reads("const x = e.claims['P1412'], y = 'P94' in e.claims;"), [['P1412', 'P94'], 0, 0]);
  assert.deepEqual(reads('const IMAGE_PROPS = [18, 154, 94].map(n => `P${n}`);'), [[], 1, 0]);
  assert.deepEqual(reads("const p = 'P' + n;"), [[], 1, 0]);
  assert.deepEqual(reads('const n = Object.values(e.claims || {}).reduce((s, l) => s + l.length, 0);'), [[], 0, 1]);
  assert.deepEqual(reads('const all = { ...e.claims };'), [[], 0, 1]);
  assert.deepEqual(reads('for (const p in e.claims) n++;'), [[], 0, 1]);
  assert.deepEqual(reads('const k = e.claims?.P31?.length, m = { ...e.claims.P31 };'), [['P31', 'P31'], 0, 0], 'a kept list read is no whole read');
  assert.deepEqual(jsonIds('{"P1412": "Languages", "x": ["P800", "P31 words"]}'), ['P1412', 'P800']);
  assert.equal(classify('a // b').cls[3], 1);
});

test('every property ID the build\'s code uses is kept by the trim, or used on a line NOT_STATEMENTS names', () => {
  const bad = [], used = new Set();
  for (const [r] of FILES) {
    if (r.endsWith('.json')) { for (const p of jsonIds(text(r))) if (!KEEP.includes(p)) bad.push(`${r}: ${p}, a property the trim drops, in a JSON table the build may read`); continue; }
    for (const x of propertyIds(text(r)).ids) {
      if (x.how === 'words' || KEEP.includes(x.p)) continue;
      if (KEEP_DEMONYM.includes(x.p) && r === 'lake/scripts/build.mjs') continue;
      const rule = NOT_STATEMENTS.find(n => n.file === r && n.ids.includes(x.p) && lineOk(n, x.code));
      if (rule) used.add(rule); else bad.push(`${r}:${x.line}: ${x.p} is used as code, KEEP lacks it and no NOT_STATEMENTS rule names this line: ${x.code.trim().slice(0, 120)}`);
    }
  }
  assert.deepEqual(bad, []);
  for (const n of NOT_STATEMENTS) assert.ok(used.has(n), `NOT_STATEMENTS rule for ${n.file} (${n.ids.join(', ')}) matches a line still there`);
  assert.equal(new Set(KEEP).size, KEEP.length, 'KEEP holds each property once');
  for (const p of KEEP) assert.ok(KEEP_WHERE[p], `${p}: KEEP_WHERE says where it is read`);
  for (const n of NOT_STATEMENTS) for (const p of n.ids) assert.ok(!KEEP.includes(p), `${p} is in KEEP and in NOT_STATEMENTS`);
});

test('no statement read of a property the trim drops, no property ID made at run time, no read over a whole claims map', () => {
  const bad = [], used = new Set();
  for (const [r] of JS) {
    const { code } = propertyIds(text(r)), reads = claimReads(code), lines = code.split('\n');
    for (const x of reads.statements) if (!KEEP.includes(x.p) && !(r === 'lake/scripts/build.mjs' && KEEP_DEMONYM.includes(x.p))) bad.push(`${r}:${x.line}: ${x.what}, a statement read of a property the trim drops`);
    for (const x of reads.computed) bad.push(`${r}:${x.line}: ${x.what}, a property ID made at run time (the scan cannot hold it to KEEP)`);
    for (const x of reads.whole) {
      const rule = WHOLE_READS.find(w => w.file === r && w.line.test(lines[x.line - 1]));
      if (rule) used.add(rule); else bad.push(`${r}:${x.line}: ${x.what}, a read over a whole claims map (on a trimmed entity it sees the kept properties only)`);
    }
  }
  assert.deepEqual(bad, []);
  for (const w of WHOLE_READS) assert.ok(used.has(w), `WHOLE_READS rule for ${w.file} matches a line still there`);
});

test('build.mjs reads every relation, fact and facet property from KEEP, guards every trimmed answer and stops before it writes', () => {
  const src = text('lake/scripts/build.mjs');
  const keysOf = name => { const m = src.match(new RegExp(`const ${name} = \\{([^}]*)\\}`)); assert.ok(m, name); return [...m[1].matchAll(/\b(P\d+):/g)].map(x => x[1]); };
  const listOf = name => { const m = src.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`)); assert.ok(m, name); return [...m[1].matchAll(/'(P\d+)'/g)].map(x => x[1]); };
  for (const p of [...keysOf('PROPS'), ...keysOf('REL'), ...keysOf('TAG_FACETS'), ...listOf('PAGE_RELATIONS'), ...listOf('DATED_REL')]) assert.ok(KEEP.includes(p), `${p} read by build.mjs and kept`);
  assert.match(src, /wbstore\.mjs KEEP lacks \$\{lost\.join\(', '\)\}, which build.mjs reads/, 'the build stops on a property KEEP lacks');
  assert.match(src, /\{ word: 'entity', keep: KEEP \}/, 'full entities are trimmed to KEEP as they arrive');
  assert.match(src, /trimAnswer\(r, KEEP_DEMONYM\)/, 'the citizenship answers to their demonyms');
  assert.match(src, /if \(keep\) for \(const e of Object\.values\(got\)\) guardClaims\(e, keep, lostReads\);/, 'every trimmed entity carries the guard');
  assert.match(src, /guardClaims\(e, KEEP_DEMONYM, lostReads\);/, 'and every citizenship answer');
  assert.match(src, /guardSummary\(x\.v, lostReads\)/, 'and every trimmed summary');
  assert.match(src, /stopOnLostReads\(\);\nif \(!ONLY\) writeFileSync\(cachePath/, 'before the summary cache is written');
  assert.match(src, /stopOnLostReads\(\); writeFileSync\(cachePath/, 'and before its writes on the way');
  assert.match(src, /stopOnLostReads\(\);\nrmSync\(NEW, \{ recursive: true, force: true \}\);/, 'and before lake/data.new');
  assert.match(src, /const list = \[\.\.\.new Set\(ids\)\];/, 'each ID asked once');
  assert.match(src, /const SUMMARY_KIND = summaryKind\(\);/, 'the summaries\' kind is named from SUMMARY_FIELDS and the trim');
});

// Array methods and the like, read on a statement list or a record's list rather than on Wikidata's maps.
const LIST_READS = new Set(['length', 'some', 'every', 'filter', 'map', 'find', 'flatMap', 'slice', 'includes', 'forEach', 'concat', 'join', 'value', 'push', 'indexOf']);
test('the fields the scripts read on an entity are fields the trim keeps, in the languages and the site asked for', () => {
  const bad = [];
  for (const [r] of JS) {
    const { code } = propertyIds(text(r));
    // claims.X: a property ID (held to KEEP above), or a list's own method on a variable that holds statements.
    for (const [, x] of code.matchAll(/\bclaims\??\.([A-Za-z_$][\w$]*)/g)) if (!/^P[1-9]\d*$/.test(x) && !LIST_READS.has(x)) bad.push(`${r}: claims.${x}`);
    // The full entity is asked for in English and "mul", and for the English Wikipedia's sitelink only.
    for (const [, field, x] of code.matchAll(/\.(labels|descriptions|aliases)\??\.([A-Za-z_$][\w$-]*)/g)) if (!['en', 'mul'].includes(x) && !LIST_READS.has(x)) bad.push(`${r}: ${field}.${x}`);
    for (const [, x] of code.matchAll(/\.sitelinks\??\.([A-Za-z_$][\w$]*)/g)) if (x !== 'enwiki') bad.push(`${r}: sitelinks.${x}`);
  }
  assert.deepEqual(bad, []);
  // Every top-level field an entity comes with is kept: the trim cuts `claims` alone.
  const e = sample();
  assert.deepEqual(Object.keys(trimEntity(e)), Object.keys(e));
  for (const k of Object.keys(e)) if (k !== 'claims') assert.equal(trimEntity(e)[k], e[k], `${k} kept as it came`);
});

// ---- (b) the trim
const st = (p, v, extra = {}) => ({ mainsnak: { snaktype: 'value', property: p, datavalue: { value: v, type: typeof v === 'string' ? 'string' : 'wikibase-entityid' } }, type: 'statement', id: `Q1$${p}-${Math.random()}`, rank: 'normal', ...extra });
const item = q => ({ 'entity-type': 'item', 'numeric-id': +q.slice(1), id: q });
const time = (t, precision = 11) => ({ time: t, timezone: 0, before: 0, after: 0, precision, calendarmodel: 'http://www.wikidata.org/entity/Q1985727' });
function sample() {
  return {
    pageid: 1, ns: 0, title: 'Q1', lastrevid: 5, modified: '2026-12-01T00:00:00Z', type: 'item', id: 'Q1',
    labels: { en: { language: 'en', value: 'Somebody' }, mul: { language: 'mul', value: 'Somebody M' } },
    descriptions: { en: { language: 'en', value: 'a person' } },
    aliases: { en: [{ language: 'en', value: 'Some' }], mul: [{ language: 'mul', value: 'Somebodie' }] },
    claims: {
      P214: [st('P214', '113230702')],
      P31: [st('P31', item('Q5'), { references: [{ hash: 'h', snaks: { P248: [{ snaktype: 'value', property: 'P248', datavalue: { value: item('Q36578') } }] }, 'snaks-order': ['P248'] }] })],
      P569: [st('P569', time('+1890-05-01T00:00:00Z'), { rank: 'deprecated' }), st('P569', time('+1890-06-01T00:00:00Z'), { qualifiers: { P1480: [{ snaktype: 'value', property: 'P1480', datavalue: { value: item('Q5727902') } }] }, 'qualifiers-order': ['P1480'] })],
      P1549: [st('P1549', { text: 'nobody', language: 'en' })],
      P140: [st('P140', item('Q432'), { qualifiers: { P580: [{ snaktype: 'value', property: 'P580', datavalue: { value: time('+1910-00-00T00:00:00Z', 9) } }] } })],
      P1387: [st('P1387', item('Q49768'), { references: [{ snaks: { P143: [{ datavalue: { value: item('Q328') } }] } }] })],
      P646: [st('P646', '/m/0abc')],
      P102: [st('P102', item('Q1000'), { qualifiers: { P580: [{ datavalue: { value: time('+1912-00-00T00:00:00Z', 9) } }], P582: [{ datavalue: { value: time('+1953-00-00T00:00:00Z', 9) } }] } }), st('P102', item('Q2000'))],
    },
    sitelinks: { enwiki: { site: 'enwiki', title: 'Somebody', badges: [] } },
  };
}

test('the trim keeps the statements of the kept properties whole, in their order, and nothing else of claims', () => {
  const e = sample(), t = trimEntity(e);
  assert.deepEqual(Object.keys(t.claims), Object.keys(e.claims).filter(p => KEEP.includes(p)), 'the kept properties, in their order');
  for (const p of Object.keys(t.claims)) assert.equal(t.claims[p], e.claims[p], `${p}: the same list, every statement whole`);
  assert.equal(t.claims.P214, undefined); assert.equal(t.claims.P646, undefined); assert.equal(t.claims.P1549, undefined);
  assert.ok(JSON.stringify(t).length < JSON.stringify(e).length);
  // What the helper modules make of an entity is the same, trimmed or not.
  for (const f of [typeOf, isDisambiguation, living, floruitClaim, referenceItems, x => entityLabel(x), x => datedFacts(x.claims, { P569: 'born', P570: 'died' }), x => beliefTags(x, 'person', q => `L${q}`), x => [...spans(x, 'P102')], x => positionTags(x, 'person', { labelOf: q => q, read: '2026-12-23' }), x => bestClaim(x.claims.P569)])
    assert.deepEqual(f(t), f(e));
  // The citizenship answers keep the demonym alone.
  assert.deepEqual(Object.keys(trimEntity(e, KEEP_DEMONYM).claims), ['P1549']);
  // A missing entity, a redirect's entity, an entity with no claims, an error: as they came.
  for (const x of [{ id: 'Q9', missing: '' }, { id: 'Q2', type: 'item', claims: [] }, null, undefined]) assert.equal(trimEntity(x), x);
  const err = { error: { code: 'no-such-entity' } };
  assert.equal(trimAnswer(err), err);
  const ans = trimAnswer({ success: 1, entities: { Q1: e, Q9: { id: 'Q9', missing: '' } } });
  assert.deepEqual(Object.keys(ans.entities), ['Q1', 'Q9']);
  assert.deepEqual(ans.entities.Q1, t);
  assert.equal(ans.success, 1);
});

// An entity with a statement of every kept property and of some the trim drops, with qualifiers and references, so
// that every branch of the helpers that reads a statement has one to read.
function rich(q = 'Q1', p31 = 'Q5') {
  const claims = {};
  for (const p of KEEP) claims[p] = [st(p, item('Q7'), { qualifiers: { P580: [{ datavalue: { value: time('+1900-00-00T00:00:00Z', 9) } }], P582: [{ datavalue: { value: time('+1950-00-00T00:00:00Z', 9) } }], P1480: [{ datavalue: { value: item('Q5727902') } }] }, references: [{ snaks: { P248: [{ snaktype: 'value', datavalue: { value: item('Q36578') } }], P50: [{ snaktype: 'value', datavalue: { value: item('Q42') } }], P577: [{ snaktype: 'value', datavalue: { value: time('+2001-00-00T00:00:00Z', 9) } }] } }] })];
  for (const p of ['P569', 'P570', 'P571', 'P576', 'P580', 'P582', 'P585', 'P1317']) claims[p] = [st(p, time(p === 'P570' ? '+1950-01-01T00:00:00Z' : '+1900-01-01T00:00:00Z'))];
  claims.P31 = [st('P31', item(p31))];
  claims.P625 = [st('P625', { latitude: 1, longitude: 2, precision: 0.1, globe: 'http://www.wikidata.org/entity/Q2' })];
  claims.P18 = [st('P18', 'A.jpg')];
  claims.P1387 = [st('P1387', item('Q49768'), { references: [{ snaks: { P248: [{ snaktype: 'value', datavalue: { value: item('Q36578') } }], P50: [{ snaktype: 'value', datavalue: { value: item('Q42') } }], P1476: [{ snaktype: 'value', datavalue: { value: { text: 'T', language: 'en' } } }] } }] })];
  for (const p of ['P50', 'P921', 'P1412', 'P154', 'P94', 'P214']) claims[p] = [st(p, item('Q8'))];
  return { type: 'item', id: q, labels: { en: { language: 'en', value: 'Name' } }, sitelinks: { enwiki: { site: 'enwiki', title: 'Name', badges: [] } }, claims };
}
test('the helper modules, run on trimmed entities under the build\'s guard, read no property the trim drops', () => {
  const lost = new Map(), entities = new Map();
  const entityOf = q => entities.get(q) || null;
  for (const [q, p31] of [['Q1', 'Q5'], ['Q2', 'Q7278'], ['Q3', 'Q12909644'], ['Q4', 'Q43229'], ['Q5', 'Q6256'], ['Q6', 'Q198'], ['Q7', 'Q9174'], ['Q8', 'Q4167410']])
    entities.set(q, guardClaims(trimEntity(rich(q, p31)), KEEP, lost));
  const labelOf = q => `L${q}`;
  for (const e of entities.values()) {
    typeOf(e); isDisambiguation(e); entityLabel(e); living(e); floruitClaim(e); lifeEndOf(e); referenceItems(e); alignments(e, labelOf);
    centuryTag([e.claims?.P569, e.claims?.P585, e.claims?.P580, e.claims?.P571].map(bestClaim).find(c => wikidataDate(c)));
    wikidataPoint(bestClaim(e.claims?.P625));
    datedFacts({ ...e.claims, P1317: e.claims.P1317 }, { P569: 'born', P570: 'died', P571: 'founded', P576: 'dissolved', P580: 'start', P582: 'end', P585: 'date', P1317: 'floruit' });
    for (const type of new Set([...TYPES, ...Object.keys(BELIEFS_BY_TYPE), ...POSITION_TYPES])) { beliefTags(e, type, labelOf); positionTags(e, type, { labelOf, read: '2026-12-24' }); unfiledAlignments(e, type, { labelOf }); }
    for (const p of KEEP) { spans(e, p); heldValues(e, p); values(e, p); }
    for (const x of entities.keys()) { holds(e, x, entityOf); branchTags(x, entityOf, labelOf, { isTarget: () => true, p361: true }); }
  }
  assert.deepEqual([...lost.keys()], [], 'no property the trim drops is read');
  // The guard itself: every way of reading a dropped property is seen; the kept ones and other keys are not.
  const base = rich(), seen = new Map(), g = guardClaims(trimEntity(base), KEEP, seen);
  assert.equal(g.claims.P50, undefined); assert.equal('P921' in g.claims, false); assert.equal(Object.hasOwn(g.claims, 'P1412'), false);
  assert.equal(g.claims[['P', 154].join('')], undefined); assert.ok(g.claims.P31.length); void g.claims.toString; void JSON.stringify(g.claims);
  assert.deepEqual([...seen.keys()], ['P50', 'P921', 'P1412', 'P154']);
  assert.equal(guardClaims(g, KEEP, seen), g, 'a guard is put on once');
  assert.deepEqual(JSON.parse(JSON.stringify(g)), JSON.parse(JSON.stringify(trimEntity(base))), 'what the build sees is the trimmed entity');
});

test('a summary is kept as restSummary reads it, and restSummary reads no field trimSummary drops', () => {
  const r = { type: 'standard', title: 'Somebody', displaytitle: '<b>x</b>', description: 'a person', titles: { canonical: 'Somebody', normalized: 'Somebody', display: 'x' }, extract: 'Somebody was.', extract_html: '<p>x</p>', thumbnail: { source: 'x' }, content_urls: {} };
  assert.deepEqual(trimSummary(r), { type: 'standard', title: 'Somebody', extract: 'Somebody was.', titles: { canonical: 'Somebody', normalized: 'Somebody' } });
  const cases = [[r, 'Somebody'], [r, 'Other'], [{ ...r, type: 'disambiguation' }, 'Somebody'], [null, 'Somebody'], [{ title: 'Somebody' }, 'Somebody'], [{ ...r, extract: '' }, 'Somebody'], [{ ...r, extract: undefined }, 'Somebody'], [{ ...r, titles: undefined }, 'Somebody'], [{ ...r, titles: { display: 'x' } }, 'Somebody'], [{ ...r, title: 'Some%20body', titles: undefined }, 'Some body']];
  const lost = new Map();
  for (const [x, asked] of cases) assert.equal(restSummary(guardSummary(trimSummary(x), lost), asked), restSummary(x, asked));
  assert.deepEqual([...lost.keys()], [], 'restSummary reads only SUMMARY_FIELDS');
  // The guard sees a read of a dropped field (as `r.extract || r.description` would make with no extract).
  const seen = new Map(), g = guardSummary(trimSummary({ ...r, extract: '' }), seen);
  assert.equal(g.extract || g.description, undefined); assert.equal(g.titles.display, undefined); void JSON.stringify(g);
  assert.deepEqual([...seen.keys()], ['summary.description', 'summary.titles.display']);
  assert.equal(trimSummary(null), null); assert.equal(guardSummary(null, seen), null);
});

// ---- (c) the day cache
// A stand-in for wbgetentities as it answered on 23 December 2026 (probe of that day): entities keyed by the asked ID, in
// the order asked, each ID once; a redirect under the asked ID with the target's entity and `redirects`; a missing ID as
// { id, missing }; a batch with an ID it refuses fails whole.
const WORLD = {
  Q1: sample(),
  Q2: { id: 'Q2', missing: '' },
  Q3: { redirects: { from: 'Q3', to: 'Q30' }, type: 'item', id: 'Q30', labels: { en: { language: 'en', value: 'Target' } }, claims: { P31: [st('P31', item('Q5'))] } },
  Q4: { type: 'item', id: 'Q4', labels: { en: { language: 'en', value: 'Smith' } }, claims: { P31: [st('P31', item('Q4167410'))], P1889: [st('P1889', item('Q7'))] } },
  Q5: { type: 'item', id: 'Q5', labels: { de: { language: 'de', value: 'Partei' } }, claims: { P31: [st('P31', item('Q7278'))] } },
  Q6: { type: 'item', id: 'Q6', labels: { en: { language: 'en', value: 'Six' } }, claims: {} },
  Q7: { type: 'item', id: 'Q7', labels: { en: { language: 'en', value: 'Seven' } }, claims: { P569: [st('P569', time('+1900-01-01T00:00:00Z'))] } },
};
function wikidata() {
  const asked = [];
  const call = async batch => {
    asked.push([...batch]);
    if (batch.includes('Q999')) return { error: { code: 'no-such-entity' } };
    return trimAnswer({ entities: Object.fromEntries([...new Set(batch)].filter(q => WORLD[q]).map(q => [q, structuredClone(WORLD[q])])) });
  };
  return { asked, fetch: ids => getBatched(ids, call, { warn: () => {} }) };
}
const T0 = Date.parse('2026-12-23T10:00:00Z');
const tmp = () => mkdtempSync(join(tmpdir(), 'wbstore-'));
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(x => x.isDirectory() ? walk(join(d, x.name)) : [join(d, x.name)]);
const KIND = kindOf('entity', { props: 'labels|descriptions|aliases|claims|sitelinks', languages: 'en|mul', sitefilter: 'enwiki' }, KEEP);

test('off unless VM_WB_CACHE names a folder', () => {
  assert.equal(wbCache({ dir: '' }), null);
  assert.equal(wbCache({ dir: undefined }), null);
});

test('each ID is asked once: a list with every ID twice (--only: the module\'s keys and the committed ones) gives the same answer in half the batches', async () => {
  const ids = Array.from({ length: 60 }, (_, i) => `Q${(i % 7) + 1}`).concat(Array.from({ length: 60 }, (_, i) => `Q${(i % 7) + 1}`));
  const twice = wikidata(), once = wikidata();
  const a = await twice.fetch(ids), b = await once.fetch([...new Set(ids)]);
  assert.deepEqual(b, a); assert.deepEqual(Object.keys(b), Object.keys(a));
  assert.equal(twice.asked.length, 3); assert.equal(once.asked.length, 1);
});

test('a build reads from the cache what Wikidata answered, in its order: missing, redirect, disambiguation, no English label', async () => {
  const dir = tmp();
  try {
    const ids = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q1', 'Q999'];
    const direct = await wikidata().fetch(ids);
    const first = wikidata(), c1 = wbCache({ dir, now: () => T0 });
    const got1 = await c1.ids(KIND, ids, first.fetch);
    assert.deepEqual(got1, direct); assert.deepEqual(Object.keys(got1), Object.keys(direct));
    assert.deepEqual(first.asked[0], ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q999'], 'each ID asked once');
    assert.ok(!('Q999' in got1), 'an ID Wikidata refuses is left out');
    assert.deepEqual(c1.stats[KIND], { cached: 0, fetched: 6 });
    // A second build (another process): nothing is asked, and it reads the same answers in the same order.
    const second = wikidata(), c2 = wbCache({ dir, now: () => T0 + 19 * 3600e3 });
    const got2 = await c2.ids(KIND, ids, second.fetch);
    assert.deepEqual(got2, direct); assert.deepEqual(Object.keys(got2), Object.keys(direct));
    assert.deepEqual(second.asked, [['Q999']], 'only the ID Wikidata refused, which is never kept, is asked again');
    assert.equal(got2.Q2.missing, '', 'a missing ID stays missing');
    assert.equal(got2.Q3.id, 'Q30'); assert.deepEqual(got2.Q3.redirects, { from: 'Q3', to: 'Q30' }, 'a redirect stays the asked ID\'s, with its target');
    assert.ok(isDisambiguation(got2.Q4), 'a disambiguation page stays one');
    assert.equal(entityLabel(got2.Q5), 'Q5'); assert.equal(otherLabel(got2.Q5.labels), 'Partei', 'no English label, as Wikidata gave it');
    assert.equal(got2.Q4.claims.P1889, undefined, 'kept trimmed');
    // Nothing asked at all when the cache holds every ID: no request, so no pause.
    const third = wikidata(), c3 = wbCache({ dir, now: () => T0 + 3600e3 });
    await c3.ids(KIND, ['Q4', 'Q1'], third.fetch);
    assert.deepEqual(third.asked, []);
    assert.deepEqual(c3.stats[KIND], { cached: 2, fetched: 0 });
    // Some held, some not: only the others asked, in their order; the answer in the order asked.
    const fourth = wikidata(), c4 = wbCache({ dir, now: () => T0 + 3600e3 });
    const got4 = await c4.ids(KIND, ['Q6', 'Q1', 'Q7', 'Q3', 'Q6'], fourth.fetch);
    assert.deepEqual(fourth.asked, [['Q6', 'Q7']]);
    assert.deepEqual(Object.keys(got4), ['Q6', 'Q1', 'Q7', 'Q3']);
    // The day read is the day each answer was fetched (a political position's note gives it): build.mjs readDay.
    assert.equal(c4.fetchedAt(KIND, 'Q1'), T0, 'from the cache: when it was fetched');
    assert.equal(c4.fetchedAt(KIND, 'Q6'), T0 + 3600e3, 'fetched now: now');
    assert.equal(c4.fetchedAt(KIND, 'Q2'), undefined, 'not read by this call');
    assert.match(text('lake/scripts/build.mjs'), /const READ_DAY = readDay\(e\);/, 'tagsFor gives each entity its own day read');
    assert.deepEqual(got4, await wikidata().fetch(['Q6', 'Q1', 'Q7', 'Q3', 'Q6']));
    assert.deepEqual(walk(dir).filter(f => f.endsWith('.tmp')), [], 'no temporary file is left');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an answer older than VM_WB_CACHE_HOURS, dated after now, damaged, or of another kind or key is no answer', async () => {
  const dir = tmp();
  try {
    await wbCache({ dir, now: () => T0 }).ids(KIND, ['Q1', 'Q6', 'Q7'], wikidata().fetch);
    const old = wikidata();
    await wbCache({ dir, now: () => T0 + 20.5 * 3600e3 }).ids(KIND, ['Q1'], old.fetch);
    assert.deepEqual(old.asked, [['Q1']], 'older than 20 hours: asked again');
    const six = wikidata();
    await wbCache({ dir, hours: '6', now: () => T0 + 7 * 3600e3 }).ids(KIND, ['Q6'], six.fetch);
    assert.deepEqual(six.asked, [['Q6']], 'VM_WB_CACHE_HOURS=6: seven hours is too old');
    const file = q => walk(dir).find(f => f.endsWith(`${q}.json.gz`));
    const whole = readFileSync(file('Q7'));
    writeFileSync(file('Q7'), whole.subarray(0, whole.length >> 1));
    writeFileSync(file('Q6'), 'not gzip');
    writeFileSync(file('Q1'), gzipSync(JSON.stringify({ k: KIND, key: 'Q2', t: T0, v: WORLD.Q2 })));
    const again = wikidata(), c = wbCache({ dir, now: () => T0 + 3600e3 });
    const got = await c.ids(KIND, ['Q7', 'Q6', 'Q1'], again.fetch);
    assert.deepEqual(again.asked, [['Q7', 'Q6', 'Q1']], 'half a file, not gzip, another key inside: each asked again');
    assert.deepEqual(got, await wikidata().fetch(['Q7', 'Q6', 'Q1']));
    assert.deepEqual(wbCache({ dir, now: () => T0 + 3600e3 }).get(KIND, 'Q7').v, (await wikidata().fetch(['Q7'])).Q7, 'and replaced whole');
    assert.ok(statSync(file('Q7')).size > 0);
    const other = wikidata();
    await wbCache({ dir, now: () => T0 + 3600e3 }).ids(kindOf('entity', { props: 'claims' }, KEEP), ['Q7'], other.fetch);
    assert.deepEqual(other.asked, [['Q7']], 'another kind of request never takes this kind\'s answer');
    assert.notEqual(kindOf('entity', { props: 'x' }, KEEP), kindOf('entity', { props: 'x' }, [...KEEP, 'P999']), 'a changed KEEP list is another kind');
    // Written while the clock was two days ahead, read after it was put right, with a limit of one hour: no answer, and
    // fetched afresh, so its "read" day is today's. A few seconds ahead (two processes, one clock) is still an answer.
    const ahead = wbCache({ dir, now: () => T0 + 3 * 86400e3 });
    ahead.put(KIND, 'Q6', WORLD.Q6);
    const back = wikidata(), cb = wbCache({ dir, hours: '1', now: () => T0 + 86400e3 });
    await cb.ids(KIND, ['Q6'], back.fetch);
    assert.deepEqual(back.asked, [['Q6']], 'a file dated after now is no answer');
    assert.equal(cb.fetchedAt(KIND, 'Q6'), T0 + 86400e3);
    wbCache({ dir, now: () => T0 + FUTURE_SLACK / 2 }).put(KIND, 'Q7', WORLD.Q7);
    assert.ok(wbCache({ dir, now: () => T0 }).get(KIND, 'Q7'), 'half a minute ahead is still an answer');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('VM_WB_CACHE_HOURS: unset is 20, 0 takes no answer from the cache but keeps what it fetches, a value that is no number stops the build', async () => {
  assert.equal(cacheHours(undefined), 20); assert.equal(cacheHours('6'), 6); assert.equal(cacheHours('0.5'), 0.5); assert.equal(cacheHours('0'), 0);
  for (const h of ['', ' ', '-1', '6h', 'abc', 'NaN', 'Infinity']) assert.throws(() => wbCache({ dir: 'x', hours: h }), /VM_WB_CACHE_HOURS must be a number of hours/, JSON.stringify(h));
  const dir = tmp();
  try {
    await wbCache({ dir, now: () => T0 }).ids(KIND, ['Q6', 'Q7'], wikidata().fetch);
    const fresh = wikidata(), c0 = wbCache({ dir, hours: '0', now: () => T0 + 1000 });
    assert.equal(c0.get(KIND, 'Q6'), undefined);
    await c0.ids(KIND, ['Q6', 'Q7'], fresh.fetch);
    assert.deepEqual(fresh.asked, [['Q6', 'Q7']], 'answers a second old are fetched afresh');
    assert.match(c0.line(), /VM_WB_CACHE_HOURS=0: none taken, all fetched afresh/);
    assert.equal(wbCache({ dir, now: () => T0 + 2000 }).get(KIND, 'Q6').t, T0 + 1000, 'and kept for the builds after it');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('two builds sharing the folder: every write whole, a stray temporary file harmless, nothing else deleted', async () => {
  const dir = tmp();
  try {
    const a = wbCache({ dir, now: () => T0 }), b = wbCache({ dir, now: () => T0 + 1000 });
    assert.ok(a.put(KIND, 'Q6', WORLD.Q6)); assert.ok(b.put(KIND, 'Q6', { ...WORLD.Q6, lastrevid: 2 }));
    assert.deepEqual(a.get(KIND, 'Q6').v, { ...WORLD.Q6, lastrevid: 2 }, 'the later write, whole');
    a.put(KIND, 'Q7', WORLD.Q7);
    const before = walk(dir);
    writeFileSync(join(dir, KIND, '07', 'Q7.json.gz.999.x.tmp'), 'half');
    assert.deepEqual(a.get(KIND, 'Q7').v, WORLD.Q7);
    await b.ids(KIND, ['Q6', 'Q7'], wikidata().fetch);
    assert.deepEqual(walk(dir).filter(f => !f.endsWith('.tmp')).sort(), before.sort(), 'no file deleted, none added');
    assert.equal(a.put(KIND, 'Q8', undefined), false, 'an answer that never came is not kept');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('two processes writing the same answers at once while a third reads them: no read is ever part of a file', async () => {
  const dir = tmp(), mod = new URL('../lake/scripts/wbstore.mjs', import.meta.url).href;
  // Each writer puts 150 times, on three keys, answers of about 20 kB marked with its own number and a count; the reader
  // reads 300 times and checks every answer it gets is one some writer wrote, whole (its filler intact).
  const script = role => `import { wbCache } from ${JSON.stringify(mod)};
const c = wbCache({ dir: ${JSON.stringify(dir)} }), K = ${JSON.stringify(KIND)}, keys = ['Q1', 'Q2', 'Q3'];
const filler = 'x'.repeat(20000); let ok = 0, failed = 0, hit = 0, miss = 0, bad = 0;
for (let i = 0; i < ${role === 'reader' ? 300 : 150}; i++) {
  const key = keys[i % 3];
  if (${JSON.stringify(role)} === 'reader') { const g = c.get(K, key); if (!g) miss++; else if (g.v.filler === filler && g.v.key === key && Number.isInteger(g.v.n)) hit++; else bad++; }
  else { if (c.put(K, key, { key, by: ${JSON.stringify(role)}, n: i, filler })) ok++; else failed++; }
}
console.log(JSON.stringify({ ok, failed, hit, miss, bad }));`;
  const run = role => new Promise((res, rej) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', script(role)], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', d => { out += d; });
    p.on('error', rej); p.on('close', code => code === 0 ? res(JSON.parse(out)) : rej(new Error(`${role} exited ${code}`)));
  });
  try {
    const [w1, w2, r] = await Promise.all([run('w1'), run('w2'), run('reader')]);
    assert.equal(r.bad, 0, 'no damaged or mixed answer is ever read');
    assert.ok(w1.ok > 0 && w2.ok > 0, `both writers wrote (${w1.ok}, ${w2.ok}; refused while the other held the file: ${w1.failed}, ${w2.failed})`);
    assert.equal(r.hit + r.miss, 300);
    assert.deepEqual(walk(dir).filter(f => f.endsWith('.tmp')), [], 'no temporary file is left');
    for (const key of ['Q1', 'Q2', 'Q3']) { const g = wbCache({ dir }).get(KIND, key); assert.ok(g && ['w1', 'w2'].includes(g.v.by) && g.v.filler.length === 20000, `${key}: one writer's answer, whole`); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a build the network stops part-way keeps the batches that came (build.mjs hands each to keepBatch)', async () => {
  const dir = tmp();
  try {
    const c = wbCache({ dir, now: () => T0 });
    await assert.rejects(c.ids(KIND, ['Q6', 'Q7', 'Q1'], async (need, keepBatch) => {
      keepBatch({ Q6: WORLD.Q6, Q7: WORLD.Q7 });
      throw new Error('HTTP failure');
    }), /HTTP failure/);
    const w = wikidata();
    const got = await wbCache({ dir, now: () => T0 + 60e3 }).ids(KIND, ['Q6', 'Q7', 'Q1'], w.fetch);
    assert.deepEqual(w.asked, [['Q1']], 'the next build asks only for what never came');
    assert.deepEqual(Object.keys(got), ['Q6', 'Q7', 'Q1']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a call with an ID the cache does not take asks for all of them, as without the cache', async () => {
  const dir = tmp();
  try {
    const w = wikidata(), c = wbCache({ dir, now: () => T0 });
    await c.ids(KIND, ['Q1'], wikidata().fetch);
    const got = await c.ids(KIND, ['Q1', 'q6', 'Q1'], w.fetch);
    assert.deepEqual(w.asked, [['Q1', 'q6', 'Q1']]);
    assert.deepEqual(Object.keys(got), ['Q1']);
    assert.ok(cacheable('Q42') && cacheable('P31') && cacheable('L7') && !cacheable('q6') && !cacheable('Q0') && !cacheable('Q42 ') && !cacheable(''));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a kind is named from its request, its KEEP list, the store\'s version and the trim\'s own code', () => {
  const sha1 = s => createHash('sha1').update(s).digest('hex');
  const rules = [trimEntity, trimAnswer, trimSummary].map(f => f.toString()).join('\n') + JSON.stringify(SUMMARY_FIELDS);
  const params = { props: 'claims' };
  assert.equal(kindOf('demonym', params, KEEP_DEMONYM), `demonym-${sha1(JSON.stringify({ params, keep: KEEP_DEMONYM, v: STORE_VERSION, trim: sha1(rules) })).slice(0, 10)}`);
  assert.equal(summaryKind(), kindOf('summary', { api: 'rest_v1/page/summary' }, SUMMARY_FIELDS), 'the summaries\' kind from SUMMARY_FIELDS, which trimSummary keeps');
  assert.match(trimSummary.toString(), /SUMMARY_FIELDS\.top/); assert.match(trimSummary.toString(), /SUMMARY_FIELDS\.titles/);
});

test('a summary: a missing article is kept as one, a failed request is not kept', async () => {
  const dir = tmp();
  try {
    const K = summaryKind();
    const c = wbCache({ dir, now: () => T0 });
    let calls = 0;
    assert.deepEqual(await c.one(K, 'No Such Article', async () => { calls++; return null; }), { v: null, cached: false });
    assert.deepEqual(await c.one(K, 'No Such Article', async () => { calls++; return 'x'; }), { v: null, cached: true });
    assert.deepEqual(await c.one(K, 'Ivar Lykke', async () => { calls++; return undefined; }), { v: undefined, cached: false });
    assert.deepEqual(await c.one(K, 'Ivar Lykke', async () => { calls++; return trimSummary({ type: 'standard', title: 'Ivar Lykke', extract: 'E.' }); }), { v: { type: 'standard', title: 'Ivar Lykke', extract: 'E.' }, cached: false });
    assert.equal(calls, 3);
    assert.deepEqual(summaryFor({ title: 'Ivar Lykke' }, restSummary((await c.one(K, 'Ivar Lykke', async () => null)).v, 'Ivar Lykke')), { summary: 'E.' });
    assert.deepEqual(c.stats[K], { cached: 2, fetched: 3 });
    assert.match(c.line(), /summary 2 from the cache, 3 fetched/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
