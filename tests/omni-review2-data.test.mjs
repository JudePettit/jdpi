// The second review of the Omni-Map's stage-two builders and data (20 November 2026, findings X1 to X8). Each test
// failed on commit e18c55e as the review found it, and passes once its builder is mended and its layer rebuilt by its
// own script. The builders' new parts are read through namespace imports, so a part that is missing fails its own test
// and not the file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, mkdirSync, copyFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as L from '../omni/lib/layers.js';
import * as N from '../omni/lib/layers-now.js';
import * as WB from '../omni/scripts/build-wb.mjs';
import * as U from '../omni/scripts/build-ucdp-events.mjs';
import * as W from '../omni/scripts/build-wars.mjs';
import * as P from '../omni/scripts/build-political.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = p => readFileSync(join(ROOT, p));
const read = p => JSON.parse(raw(p).toString('utf8'));
const sha = b => createHash('sha256').update(b).digest('hex');
const DOC = read('omni/data/layers.json');
const holds = (w, y) => w.from != null && w.from <= y && y <= (w.to ?? Infinity);

/* ---------------------------------------------------------------- X1: an originator's own terms decide */
test('X1: a World Bank series whose originator bars commercial use is left out, and cannot come back unseen', () => {
  assert.equal(typeof WB.originatorsOf, 'function', 'build-wb.mjs names each series’ originators from its metadata');
  const ihme = WB.originatorsOf('Global Burden of Disease Study 2023 (GBD 2023) Air Pollution Exposure Estimates, GBD Collaborator Network, publisher: Institute for Health Metrics and Evaluation (IHME)');
  const o = ihme.find(x => x.id === 'ihme');
  assert.ok(o && o.terms === 'barred', 'IHME’s terms bar commercial use');
  assert.match(o.termsUrl, /^https:\/\/www\.healthdata\.org\//); assert.match(o.read, /^\d{4}-\d\d-\d\d$/); assert.match(o.seen, /non-commercial/i);
  // Every barred originator names the address read and the day.
  for (const x of WB.ORIGINATORS.filter(x => x.terms === 'barred')) { assert.match(x.termsUrl, /^https:\/\//, x.id); assert.match(x.read, /^\d{4}-\d\d-\d\d$/, x.id); assert.ok(x.seen, x.id); }
  // A series naming a barred originator that BARRED gives no line for stops the build.
  assert.throws(() => WB.checkOriginators('XX.TEST.CODE', 'Some estimates, publisher: Institute for Health Metrics and Evaluation (IHME)'), /bar commercial use/);
  // The committed catalogue: PM2.5 is a line of `absent` with IHME's words, and no file of its values is held.
  assert.ok(!DOC.layers.some(l => l.wb === 'EN.ATM.PM25.MC.M3'), 'no layer of EN.ATM.PM25.MC.M3');
  const a = DOC.absent.find(x => x.wb === 'EN.ATM.PM25.MC.M3');
  assert.ok(a, 'EN.ATM.PM25.MC.M3 is listed as absent');
  assert.match(a.termsUrl, /healthdata\.org/); assert.match(a.seen, /non-commercial/i); assert.match(a.why, /IHME|Institute for Health Metrics/);
  assert.ok(!existsSync(join(ROOT, 'omni/data/layers/wb/EN.ATM.PM25.MC.M3.json')), 'no file of its values');
  // Every series VM still draws lists its originators: none barred; one whose terms VM read gives the address and day;
  // where any was not read, the method says so in those words.
  for (const e of DOC.layers.filter(l => l.wb)) {
    assert.ok(Array.isArray(e.originators) && e.originators.length, `${e.wb}: its originators`);
    for (const x of e.originators) {
      assert.ok(['free', 'not read'].includes(x.terms), `${e.wb}: ${x.name} is ${x.terms}`);
      if (x.terms === 'free') { assert.match(x.termsUrl, /^https:\/\//); assert.match(x.read, /^\d{4}-\d\d-\d\d$/); }
    }
    if (e.originators.some(x => x.terms === 'not read')) assert.match(e.method, /originator’s terms not read/, `${e.wb}: says its originator’s terms were not read`);
  }
});

/* ---------------------------------------------------------------- X2: counts per war */
test('X2: a war’s filtered events are its own, and the unfiltered total is unchanged', () => {
  const ix = read('omni/data/layers/ucdp-events/index.json');
  for (const f of ix.files) {
    const d = read(`omni/data/layers/ucdp-events/${f.file}`);
    for (const k of ['cells', 'country', 'listed']) for (const r of d[k]) assert.ok(Array.isArray(r[7]) && r[7].length <= 1, `${f.file} ${k}: a row holds one war’s counts (${JSON.stringify(r)})`);
  }
  // The review's worked example: 2000, cell 79707, May, state-based: two events of two wars.
  const d = read('omni/data/layers/ucdp-events/2000.json'), { rows } = N.cellRows(d);
  const total = rows.reduce((s, r) => s + r.n, 0);
  const sum = rs => rs.reduce((s, r) => s + r.n, 0);
  const byWar = d.wars.reduce((s, w) => s + sum(L.inPeriod(rows, 2000, 2000, { field: 'w', value: w })), 0);
  assert.equal(byWar + sum(rows.filter(r => !r.w.length)), total, 'each war’s filtered events add up to the year’s');
  const may = rows.filter(r => r.cell === 79707 && r.t === '1');
  for (const w of ['ucdp-364', 'ucdp-218'].filter(w => d.wars.includes(w))) assert.equal(sum(may.filter(r => r.w.includes(w)).map(r => ({ n: r.byMonth[5]?.n || 0 }))), 1, `${w}: one event in May`);
  // The builder: two wars in one cell and month are two rows.
  const registry = { wars: [{ id: 'ucdp-7', ucdp: [7], from: 2000, to: 2010 }, { id: 'ucdp-8', ucdp: [8], from: 2000, to: 2010 }] };
  const ev = o => ({ year: 2005, month: 3, type: 1, prec: 1, lon: 30.5, lat: 50.45, country: 'Ukraine', conflict: 7, best: 2, low: 1, high: 4, ...o });
  const { years } = U.cellYears([ev(), ev({ conflict: 8, best: 5 })], { resolveName: () => ({ q: 'Q212', iso3: 'UKR' }), registry });
  assert.deepEqual(years[2005].cells.map(r => [r[3], r[4], r[7].map(i => years[2005].wars[i])]), [[1, 2, ['ucdp-7']], [1, 5, ['ucdp-8']]]);
});

/* ---------------------------------------------------------------- X3: a war holds only its own years */
test('X3: no conflict-year is given to a War Focus war outside that war’s years', () => {
  const reg = read('omni/data/layers/wars/registry.json'), byId = new Map(reg.wars.map(w => [w.id, w]));
  const terr = read('omni/data/layers/conflict-territory/conflicts.json');
  const bad = [];
  for (const [id, c] of Object.entries(terr.conflicts)) for (const [y, w] of Object.entries(c.wars)) if (byId.get(w).wf && !holds(byId.get(w), +y)) bad.push(`${id} ${y} ${w}`);
  assert.deepEqual(bad, [], 'e.g. conflict 230 in 1948 given to wf-yemen, which begins in 2014');
  assert.equal(terr.conflicts['230'].wars['1948'], 'ucdp-230', 'Yemen 1948 is the conflict’s own war');
  // The builder's rules.
  const wars = W.joinWars({ 230: { id: 230, location: 'Yemen (North Yemen)', years: [1948, 1962, 2014, 2015] } }, {}, [{ id: 'yemen', name: 'Yemen', qid: 'Q1', bf: 'u230' }], { yemen: { from: 2014, to: null } });
  assert.deepEqual(wars.map(w => [w.id, w.from, w.to]), [['wf-yemen', 2014, null], ['ucdp-230', 1948, 1962]]);
  assert.equal(W.warOf({ wars }, 230, 1948), 'ucdp-230'); assert.equal(W.warOf({ wars }, 230, 2015), 'wf-yemen');
  assert.equal(W.warOf({ wars: [{ id: 'wf-x', wf: 'x', ucdp: [5], from: 2000, to: 2005 }] }, 5, 1990), null, 'one War Focus war alone does not take a year outside its own');
  // The events layer agrees.
  for (const f of read('omni/data/layers/ucdp-events/index.json').files.filter(f => f.status === 'recorded')) {
    const d = read(`omni/data/layers/ucdp-events/${f.file}`);
    for (const k of ['cells', 'country', 'listed']) for (const r of d[k]) for (const i of r[7]) { const w = byId.get(d.wars[i]); if (w.wf) assert.ok(holds(w, f.year), `${f.year}: ${w.id} holds the year`); }
  }
});

/* ---------------------------------------------------------------- X4: the Master Index's precision */
test('X4: an election keeps the Master Index’s own precision, never one read from the date’s spelling', () => {
  const rec = { type: 'election', q: 'Q6070719', label: 'Irish European Constitution referendum', facts: { date: '2000' }, fp: { date: 8 }, rel: { Country: [['Q27', 'Ireland']] } };
  assert.equal(P.electionRows([rec], { today: '2026-11-20' }).rows[0].date.p, 8, 'a decade stays a decade');
  assert.equal(P.electionRows([{ ...rec, fp: undefined }], { today: '2026-11-20' }).rows[0].date.p, 9, 'no stored precision: the spelling');
  const row = read('omni/data/layers/elections/elections.json').rows.find(r => r.q === 'Q6070719');
  assert.ok(row && row.date.p === 8, 'the committed row of Q6070719 is a decade');
});

/* ---------------------------------------------------------------- X5: one statement, both roles */
test('X5: an office that is both head of state and head of government counts as both', () => {
  const b = role => ({ country: 'http://www.wikidata.org/entity/Q30', countryLabel: 'United States', iso: 'USA', office: 'http://www.wikidata.org/entity/Q11696', role,
    person: 'http://www.wikidata.org/entity/Q6279', personLabel: 'Joe Biden', st: 'http://www.wikidata.org/entity/statement/Q6279-5a5f0633', start: '2021-01-20T00:00:00Z', sp: '11' });
  const r = P.changeRows([b('hos'), b('hog')]);
  assert.deepEqual(r.terms.map(t => t.role).sort(), ['hog', 'hos']);
  assert.deepEqual(L.stateValues({ format: 'vm-terms/1', ...r }, 2021).map(s => s.v), [3]);
  const us = L.stateValues(read('omni/data/layers/political-change/terms.json'), 2021).find(s => s.q === 'Q30');
  assert.equal(us?.v, 3, 'the United States in 2021: a new head of state and of government');
});

/* ---------------------------------------------------------------- X6: retro-keys.json and its hashes in step */
// A copy of the builder and the files it reads, in a folder of the test's own, so the repository is never written.
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'vm-x6-'));
  for (const d of ['omni/scripts', 'lake/scripts', 'omni/data/layers']) mkdirSync(join(dir, d), { recursive: true });
  for (const f of readdirSync(join(ROOT, 'omni/scripts')).filter(f => f.endsWith('.mjs'))) copyFileSync(join(ROOT, 'omni/scripts', f), join(dir, 'omni/scripts', f));
  for (const f of ['dates.mjs', 'refs.mjs']) copyFileSync(join(ROOT, 'lake/scripts', f), join(dir, 'lake/scripts', f));
  for (const f of ['omni/data/layers.json', 'omni/data/layers.head.json', 'omni/data/layers/retro-keys.json']) copyFileSync(join(ROOT, f), join(dir, f));
  const retro = join(dir, 'countries.json');
  writeFileSync(retro, JSON.stringify({ built: '2099-01-01T00:00:00Z', countries: { 2: { iso3: 'USA', name: 'United States' } } }));
  return { dir, retro, run: args => spawnSync(process.execPath, [join(dir, 'omni/scripts/build-political.mjs'), ...args], { cwd: dir, encoding: 'utf8' }) };
}
test('X6: --only retro keeps the catalogue’s hashes of retro-keys.json in step, and a build that fails writes nothing', () => {
  const s = sandbox();
  try {
    const before = readFileSync(join(s.dir, 'omni/data/layers/retro-keys.json'));
    // A full build whose elections step fails (no Master Index here): nothing is written, retro-keys.json included.
    const bad = s.run(['--retro', s.retro]);
    assert.notEqual(bad.status, 0, 'the build stops');
    assert.ok(readFileSync(join(s.dir, 'omni/data/layers/retro-keys.json')).equals(before), 'retro-keys.json is not written by a build that fails');
    // --only retro: the file changes, and every catalogue entry listing it carries its new hash.
    const ok = s.run(['--only', 'retro', '--retro', s.retro]);
    assert.equal(ok.status, 0, ok.stderr);
    const now = readFileSync(join(s.dir, 'omni/data/layers/retro-keys.json'));
    assert.ok(!now.equals(before), 'the fixture changes the file');
    const cat = JSON.parse(readFileSync(join(s.dir, 'omni/data/layers.json'), 'utf8'));
    const listed = cat.layers.flatMap(l => (l.files || []).filter(f => f.file === 'omni/data/layers/retro-keys.json').map(f => [l.id, f]));
    assert.deepEqual(listed.map(([id]) => id).sort(), ['coups', 'elections', 'political-change']);
    for (const [id, f] of listed) { assert.equal(f.sha256, sha(now), `${id}: sha256`); assert.equal(f.bytes, now.length, `${id}: bytes`); }
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});

/* ---------------------------------------------------------------- X7: Candidate rows joined by name */
test('X7: UCDP Candidate’s country rows are joined by name through VM’s crosswalk, never through a Gleditsch and Ward code', () => {
  const resolveName = n => (n === 'Ukraine' ? { q: 'Q212', iso3: 'UKR' } : null);
  const rt = { year: 2026, months: ['2026-01', '2026-02'], countries: {
    369: { name: 'Ukraine', iso3: 'XXX', series: { from: '2026-01', events: [3, 0], deaths: [10, 0] } },
    999: { name: 'Atlantis', iso3: 'ATL', series: { from: '2026-01', events: [2, 1], deaths: [1, 4] } } } };
  const c = U.candidateYear(rt, { resolveName });
  assert.deepEqual(c.country, [['UKR', 1, 0, 3, 10, null, null, []]], 'the ISO3 is the crosswalk’s, from the name; the Realtime file’s code-made ISO3 is not read');
  assert.deepEqual(c.unjoined, [{ name: 'Atlantis', events: 3, deaths: 5 }], 'a name the crosswalk cannot read is counted and listed, not drawn');
  // UCDP's names with their bracket as the Realtime Battlefield shortens them: "DR Congo" is UCDP's "DR Congo (Zaire)".
  assert.deepEqual(U.candidateResolver(() => null, 2026)('DR Congo'), { q: 'Q974', iso3: 'COD' });
  const d = read(`omni/data/layers/ucdp-events/${read('omni/data/layers/ucdp-events/index.json').files.at(-1).file}`);
  assert.equal(d.status, 'candidate'); assert.ok(Array.isArray(d.unjoined), 'the candidate file lists the names it could not join');
});

/* ---------------------------------------------------------------- X8: every candidate year kept */
test('X8: after the year rolls over, a Candidate year still awaiting UCDP’s yearly release is kept', () => {
  assert.equal(typeof U.keptCandidates, 'function', 'build-ucdp-events.mjs keeps the candidate years it already holds');
  const index = { files: [{ year: 2024, status: 'recorded' }, { year: 2025, status: 'recorded' }, { year: 2026, status: 'candidate' }] };
  assert.deepEqual(U.keptCandidates(index, 2025, 2027), [2026], 'GED ends at 2025 and the Realtime file has moved to 2027: 2026 stays');
  assert.deepEqual(U.keptCandidates(index, 2025, 2026), [], 'the Realtime year is rebuilt from the Realtime file');
  assert.deepEqual(U.keptCandidates(index, 2026, 2027), [], 'a year GED now records is GED’s');
  assert.throws(() => U.candidateGap([2024, 2025], [], 2027), /2026/, 'a missing year between GED and the Realtime file stops the build');
});

/* ================================================================ The third reading (Codex on f9e1004, 20 November 2026) */
// Each test below failed on f9e1004 and passes once mended; the page's findings are in omni-review2-page.test.mjs.

/* ---------------------------------------------------------------- 3rd X2: a barred originator by any spelling */
test('3rd X2: a barred originator is found however its name is spelt: bare abbreviation, lower case, beside another', () => {
  for (const [source, id] of [['IEA; World Bank (WB)', 'iea'], ['institute for health metrics and evaluation; World Bank (WB)', 'ihme'], ['IHME; World Bank (WB)', 'ihme'],
    ['ITU, World Bank (WB)', 'itu'], ['international telecommunication union; World Bank (WB)', 'itu'], ['SIPRI; World Bank (WB)', 'sipri'],
    ['stockholm international peace research institute, World Bank (WB)', 'sipri'], ['INTERNATIONAL ENERGY AGENCY and World Bank (WB)', 'iea']]) {
    assert.ok(WB.originatorsOf(source).some(o => o.id === id), `${source}: names ${id}`);
    assert.throws(() => WB.checkOriginators('SP.POP.TOTL', source), /bar commercial use/, source);
  }
  // An abbreviation is a whole word only: ITUC or PIEAS is not ITU or IEA.
  assert.deepEqual(WB.originatorsOf('ITUC survey; PIEAS; World Bank (WB)').map(o => o.id), ['world-bank']);
  // The other originators read in any case too.
  assert.deepEqual(WB.originatorsOf('world bank (wb); food and agriculture organization').map(o => o.id), ['world-bank', 'fao']);
});
test('3rd X2: every World Bank series VM draws still passes and names the originators its catalogue entry records', () => {
  const built = DOC.layers.filter(l => l.wb);
  assert.equal(built.length, 34, 'population density and the 33 series of National Analysis VM hosts');
  for (const e of built) {
    // The method quotes the series' Source as the World Bank's metadata gave it at the build (its line breaks joined).
    const m = /Its sources, as it names them: (.*?)\. Its originators, as/.exec(e.method);
    assert.ok(m, `${e.wb}: its method quotes its sources`);
    assert.deepEqual(WB.checkOriginators(e.wb, m[1]).map(o => o.name), e.originators.map(o => o.name), e.wb);
  }
});

/* ---------------------------------------------------------------- 3rd X4: a late focus never undoes a newer one */
// focus.js answers prp:focus through window.PRPFocus; here a stand-in hands its listener to the test.
function focusRig() {
  const fits = [], gates = [];
  let h = null;
  globalThis.window = { ...(globalThis.window || {}), PRPFocus: { listen: x => { h = x; }, resolve: t => ({ box: t.box || null, padding: 0 }) }, PRPMap: { ...(globalThis.window?.PRPMap || {}) } };
  return { fits, gates, h: () => h, map: { fit: (box) => fits.push(box) }, prepare: () => new Promise(r => gates.push(r)) };
}
test('3rd X4: a focus whose record arrives after a reset, or after a newer focus, changes nothing', async () => {
  const { listenFocus } = await import('../omni/lib/focus.js');
  // A reset while the first focus waits for its Q-id's record: the map stays home.
  let r = focusRig();
  let f = listenFocus({ getFile: null, data: 'http://x/omni/data/', map: () => r.map, home: () => 'HOME', qid: () => null, prepare: r.prepare });
  const late = r.h().focus({ countries: [], qids: ['Q1449'], box: 'GENOA' });
  r.h().reset();
  r.gates[0](); await late;
  assert.deepEqual(r.fits, ['HOME'], 'the reset stands');
  assert.equal(f.state().focused, null);
  // A newer focus while the first waits: the newer one stands.
  r = focusRig();
  f = listenFocus({ getFile: null, data: 'http://x/omni/data/', map: () => r.map, home: () => 'HOME', qid: () => null, prepare: r.prepare });
  const first = r.h().focus({ countries: [], qids: ['Q1449'], box: 'GENOA' });
  await r.h().focus({ countries: [], qids: [], box: 'ROME' });
  r.gates[0](); await first;
  assert.deepEqual(r.fits, ['ROME']);
  assert.equal(f.state().focused, 'ROME');
});

/* ---------------------------------------------------------------- 3rd X5: an event outside its conflict's listed years */
test('3rd X5: an event UCDP files under a conflict belongs to that conflict’s own war in any year; a War Focus war never outside its own', () => {
  const reg = read('omni/data/layers/wars/registry.json');
  // India: Kashmir (UCDP conflict 364): the Armed Conflict Dataset lists it from 1990; UCDP's event data has events of it in 1989.
  const own = reg.wars.find(w => w.id === 'ucdp-364');
  assert.equal(own.from, 1990);
  assert.equal(W.warOf(reg, 364, 1989), 'ucdp-364');
  const ev = read('omni/data/layers/ucdp-events/1989.json');
  assert.ok(ev.cells.some(r => r[7].includes(ev.wars.indexOf('ucdp-364'))), '1989’s events include conflict 364’s');
  // No War Focus war is returned outside its own dates, for any conflict and year.
  const ids = [...new Set(reg.wars.flatMap(w => w.ucdp))], byId = new Map(reg.wars.map(w => [w.id, w])), bad = [];
  for (const c of ids) for (let y = 1946; y <= 2026; y++) { const w = byId.get(W.warOf(reg, c, y)); if (w?.wf && !holds(w, y)) bad.push(`${c} ${y}: ${w.id}`); }
  assert.deepEqual(bad, []);
  // The registry says so in words: its own war's years are those the yearly list records; an event may fall outside them.
  assert.match(reg.about, /an event UCDP files under a conflict belongs to that conflict’s own war in any year, so an event can fall in a year outside the years listed for it/);
  assert.match(reg.about, /25 or more battle-related deaths/);
});

/* ---------------------------------------------------------------- 3rd X6: a misshapen file is read again */
test('3rd X6: a layer file of the wrong shape is forgotten, so the next frame reads it again and draws the repaired file', async () => {
  globalThis.window = { ...(globalThis.window || {}), PRPMap: { layerYear: (e, y) => y, heldText: () => null, esc: s => String(s) } };
  const { layerView } = await import('../omni/lib/layer-view.js');
  const good = raw('omni/data/layers/breakthroughs/events.json');
  const asked = [];
  const getFile = async url => { asked.push(url); const buf = asked.length === 1 ? Buffer.from('{}') : good; return { json: JSON.parse(buf.toString('utf8')), buf }; };
  const lv = layerView({ data: 'http://x/omni/data/', getFile, map: () => null, sources: () => [], onChange: () => {} });
  lv.init(DOC);
  lv.read({ vr: 1, l: [{ id: 'breakthroughs' }] });
  const bad = await lv.frame(1609);
  assert.equal(bad.length, 1); assert.match(bad[0], /is not of the shape this page reads/);
  const ok = await lv.frame(1609);
  assert.deepEqual([...ok], [], 'the repaired file loads');
  assert.equal(asked.length, 2, 'the file is fetched again, not taken from the cache');
});

/* ---------------------------------------------------------------- 3rd X8: the catalogue is read before any write */
test('3rd X8: a catalogue that cannot be read stops the political build before it writes anything', () => {
  for (const body of ['{"layers": [', '{}']) {
    const s = sandbox();
    try {
      writeFileSync(join(s.dir, 'omni/data/layers.json'), body);
      const before = readFileSync(join(s.dir, 'omni/data/layers/retro-keys.json'));
      const r = s.run(['--only', 'retro', '--retro', s.retro]);
      assert.notEqual(r.status, 0, `${body}: the build stops`);
      assert.match(r.stderr, /layers\.json/, `${body}: and names the catalogue`);
      assert.ok(readFileSync(join(s.dir, 'omni/data/layers/retro-keys.json')).equals(before), `${body}: retro-keys.json is not written`);
      assert.equal(readFileSync(join(s.dir, 'omni/data/layers.json'), 'utf8'), body, `${body}: the catalogue is left as it was`);
    } finally { rmSync(s.dir, { recursive: true, force: true }); }
  }
});

/* ================================================================ C7: the small faults (4 December 2026) */
// From Codex's last read of 85e50cf (20 November 2026) and the session's own notes. Each test below fails on the code
// before the mend; the page's own are in omni-review2-page.test.mjs.

/* ---------------------------------------------------------------- C7 (a): a row's second date */
test('C7 (a): a row gives every date it holds, each at its own precision: two days of their own, a start and its end, a term’s end', async () => {
  assert.equal(typeof L.datesWords, 'function', 'omni/lib/layers.js gives a row’s every date');
  assert.equal(typeof L.termWords, 'function', 'omni/lib/layers.js gives a term’s start and end');
  const { formatValueDate } = await import('../design/vm-dates.js');
  const fmt = d => formatValueDate(d, { source: 'Wikidata' });
  // The shapes omni/scripts/build-battles.mjs writes: `dates` (Wikidata's points in time, each a day of its own, `date`
  // the first), and a `date` with its `to`.
  const two = { date: { from: '1994-02-05', p: 11, cal: 'gregorian' }, dates: [{ from: '1994-02-05', p: 11, cal: 'gregorian' }, { from: '1995-08-28', p: 11, cal: 'gregorian' }] };
  assert.equal(L.datesWords(two, fmt), '5 February 1994 and 28 August 1995');
  const three = { date: { from: '1944', p: 9 }, dates: [{ from: '1944', p: 9 }, { from: '1944-06', p: 10 }, { from: '1944-06-16', p: 11 }] };
  assert.equal(L.datesWords(three, fmt), '1944, June 1944 and 16 June 1944', 'each at the precision its data holds');
  assert.equal(L.datesWords({ date: { from: '1755-05', p: 10, to: '1755-07' } }, fmt), 'May 1755 to July 1755', 'a start and its end, each to the month');
  assert.equal(L.datesWords({ date: { from: '1812-07-25', p: 11 } }, fmt), '25 July 1812');
  assert.equal(L.datesWords({}, fmt), '');
  // Every committed battle with dates of its own: each date is said.
  for (const r of read('omni/data/layers/battles.json').rows.filter(r => Array.isArray(r.dates) && r.dates.length > 1)) {
    const w = L.datesWords(r, fmt);
    for (const d of r.dates) assert.ok(w.includes(fmt(d)), `${r.q}: ${fmt(d)} is in “${w}”`);
  }
  // A term of office: its end where Wikidata gives one, each at its own precision.
  assert.equal(L.termWords({ start: { from: '2021-01-20', p: 11 }, end: { from: '2025-01-20', p: 11 } }, fmt), 'from 20 January 2021 to 20 January 2025');
  assert.equal(L.termWords({ start: { from: '1913-04-11', p: 11 }, end: { from: '1939-07', p: 10 } }, fmt), 'from 11 April 1913 to July 1939');
  assert.equal(L.termWords({ start: { from: '1966', p: 9 } }, fmt), 'from 1966');
});

// A reader of 4 December 2026: the page lists each of a battle's own dates since C7 (a), but the bundle's rows.csv and
// features.geojson still gave one. Now rows.csv gives an EDTF set of all of them, and features.geojson its `dates`.
test('C7 (a), the bundle: a battle\'s own dates are each in rows.csv (an EDTF set) and in features.geojson', async () => {
  const { valueDateToEdtf, precisionWord } = await import('../design/vm-dates.js');
  const b = read('omni/data/layers/battles.json');
  const two = b.rows.find(r => r.q === 'Q488');
  assert.ok(two && two.dates.length === 2, 'the atomic bombings of Hiroshima and Nagasaki hold two dates of their own');
  assert.deepEqual(L.datesEdtf(two, valueDateToEdtf, precisionWord), { date: `{${two.dates.map(d => valueDateToEdtf(d)).join(',')}}`, precision: precisionWord(two.dates[0].p) });
  assert.deepEqual(L.datesEdtf(two, valueDateToEdtf, precisionWord).date, '{1945-08-06,1945-08-09}');
  // A start and an end: one EDTF interval, as before; one date: itself; none: empty.
  assert.deepEqual(L.datesEdtf({ date: { from: '1755-05', to: '1755-07', p: 10 } }, valueDateToEdtf, precisionWord), { date: valueDateToEdtf({ from: '1755-05', to: '1755-07', p: 10 }), precision: precisionWord(10) });
  assert.deepEqual(L.datesEdtf({ dates: [{ from: '1900', p: 9 }, { from: '1901-02', p: 10 }] }, valueDateToEdtf, precisionWord).precision, `${precisionWord(9)} and ${precisionWord(10)}`);
  assert.deepEqual(L.datesEdtf({}, valueDateToEdtf, precisionWord), { date: '', precision: '' });
  const app = raw('omni/app.js').toString('utf8');
  assert.match(app, /\.\.\.datesEdtf\(r, valueDateToEdtf, precisionWord\)/, 'rows.csv');
  assert.match(app, /\.\.\.\(Array\.isArray\(r\.dates\) && r\.dates\.length > 1 \? \{ dates: r\.dates \} : \{\}\)/, 'features.geojson');
});

/* ---------------------------------------------------------------- C7 (d): a late focus after a newer address */
test('C7 (d): a focus still reading when a newer address fits the map changes nothing, and the map is not sent home', async () => {
  const { listenFocus } = await import('../omni/lib/focus.js');
  const r = focusRig();
  const f = listenFocus({ getFile: null, data: 'http://x/omni/data/', map: () => r.map, home: () => 'HOME', qid: () => null, prepare: r.prepare });
  assert.equal(typeof f.cancel, 'function', 'focus.js lets the page say a newer address has come');
  const late = r.h().focus({ countries: [], qids: ['Q1449'], box: 'GENOA' });
  f.cancel(); // omni/app.js's applyRecipe, for the newer address
  r.gates[0](); await late;
  assert.deepEqual(r.fits, [], 'the newer view’s own fit stands');
  assert.equal(f.state().focused, null);
  await r.h().focus({ countries: [], qids: [], box: 'ROME' });
  assert.deepEqual(r.fits, ['ROME'], 'a focus asked after the newer address is answered');
});

// A reader of 4 December 2026: cancel() was said to work "as after a reset", but left an earlier focus's box as the map's;
// and an address whose reads finished after a newer focus had fitted the map fitted it back. focus.js now counts the
// focuses that fit (fits()), and omni/app.js's address keeps a newer focus's fit.
test('C7 (d), both ways: a newer address clears the focus given as the map\'s; a focus that fits after the address came is not undone by it', async () => {
  const { listenFocus } = await import('../omni/lib/focus.js');
  const r = focusRig();
  const f = listenFocus({ getFile: null, data: 'http://x/omni/data/', map: () => r.map, home: () => 'HOME', qid: () => null, prepare: r.prepare });
  assert.equal(typeof f.fits, 'function');
  assert.equal(f.fits(), 0);
  await r.h().focus({ countries: [], qids: [], box: 'ROME' });
  assert.equal(f.fits(), 1);
  assert.equal(f.state().focused, 'ROME');
  f.cancel(); // a newer address
  assert.equal(f.state().focused, null, 'an earlier focus is no longer given as the map\'s');
  assert.deepEqual(f.state().countries, []);
  assert.deepEqual(r.fits, ['ROME'], 'and the map is not sent home');
  // The page: the address notes the count when it comes, and its own fit leaves a newer focus's alone.
  const app = raw('omni/app.js').toString('utf8');
  assert.match(app, /S\.focus\?\.cancel\?\.\(\);\s+const fitsAtStart = S\.focus\?\.fits\?\.\(\) \?\? 0;/);
  assert.match(app, /fit: true, focusSince: fitsAtStart,/);
  assert.match(app, /const hold = focusSince != null && \(S\.focus\?\.fits\?\.\(\) \?\? 0\) !== focusSince && !!S\.focus\?\.state\?\.\(\)\.focused;\s+if \(fit \|\| !S\.boxSet\) \{ S\.box = box; S\.boxSet = true; if \(!hold\) S\.map\?\.fit\(/);
});

/* ---------------------------------------------------------------- C7 (f): forget() and the shared files */
test('C7 (f): a shared file of the wrong shape (small-states.json) is forgotten too, so the next frame reads it again', async () => {
  globalThis.window = { ...(globalThis.window || {}), PRPMap: { layerYear: (e, y) => y, heldText: () => null, esc: s => String(s), decode: () => ({ type: 'FeatureCollection', features: [] }) } };
  const { layerView } = await import('../omni/lib/layer-view.js');
  const fill = DOC.layers.find(l => l.on === 'countries' && !l.split && /^omni\/data\/layers\/wb\//.test(l.data));
  assert.ok(fill, 'a by-country fill of the World Bank');
  const asked = [], small = u => /small-states\.json$/.test(u);
  const getFile = async url => {
    asked.push(url);
    const buf = small(url) && asked.filter(small).length === 1 ? Buffer.from('{}') : raw(new URL(url).pathname.slice(1));
    return { json: JSON.parse(buf.toString('utf8')), buf };
  };
  const lv = layerView({ data: 'http://x/omni/data/', getFile, map: () => null, sources: () => [], onChange: () => {} });
  lv.init(DOC);
  lv.read({ vr: 1, l: [{ id: fill.id }] });
  const bad = await lv.frame(2010);
  assert.equal(bad.length, 1);
  assert.match(bad[0], /VM’s file omni\/data\/base\/small-states\.json is not of the shape this page reads, so it is not drawn/, 'the file named is the one of the wrong shape');
  const ok = await lv.frame(2010);
  assert.deepEqual([...ok], [], 'the repaired file loads');
  assert.equal(asked.filter(small).length, 2, 'small-states.json is fetched again, not taken from the cache');
  assert.equal(asked.filter(u => /countries\.topo\.json$/.test(u)).length, 1, 'the countries file, of the right shape, stays loaded');
  assert.equal(asked.filter(u => u.endsWith(fill.data.replace(/^omni\/data\//, ''))).length, 2, 'the layer’s own file is read again, as before');
});

/* ---------------------------------------------------------------- C7 (g): the catalogue checked before any write */
test('C7 (g): a catalogue whose layers are not objects with ids, or whose files are not a list, stops the political build before it writes', () => {
  for (const body of ['{"layers":[null]}', '{"layers":[{"id":"elections","files":{}}]}', '{"layers":[{"title":"no id"}]}', '{"layers":[],"absent":{}}']) {
    const s = sandbox();
    try {
      writeFileSync(join(s.dir, 'omni/data/layers.json'), body);
      const before = readFileSync(join(s.dir, 'omni/data/layers/retro-keys.json'));
      const r = s.run(['--only', 'retro', '--retro', s.retro]);
      assert.notEqual(r.status, 0, `${body}: the build stops`);
      assert.match(r.stderr, /omni\/data\/layers\.json .*so nothing is written/, `${body}: and names the catalogue`);
      assert.ok(readFileSync(join(s.dir, 'omni/data/layers/retro-keys.json')).equals(before), `${body}: retro-keys.json is not written`);
      assert.equal(readFileSync(join(s.dir, 'omni/data/layers.json'), 'utf8'), body, `${body}: the catalogue is left as it was`);
    } finally { rmSync(s.dir, { recursive: true, force: true }); }
  }
  assert.deepEqual(P.catalogueProblems(DOC), [], 'the committed catalogue passes');
});

/* ---------------------------------------------------------------- C7 (h): a first build and retro-keys.json */
test('C7 (h): a first build, with no retro-keys.json on disk yet, lists the one it writes in each new entry', () => {
  assert.equal(typeof P.retroDeps, 'function', 'build-political.mjs gives the entries retro-keys.json as this run writes it');
  const dir = mkdtempSync(join(tmpdir(), 'vm-c7h-'));
  try {
    assert.deepEqual(P.retroDeps(null, dir), [], 'none on disk and none prepared: none listed');
    const m = { bytes: 12, gzip: 30, sha256: 'a'.repeat(64) };
    const deps = P.retroDeps({ m }, dir);
    assert.deepEqual(deps, [{ file: 'omni/data/layers/retro-keys.json', role: 'addresses', ...m }], 'the prepared file, measured from the text it will write');
    const file = { from: 2000, to: 2001, asOf: '2026-12-04', built: '2026-12-04T00:00:00Z', rows: [], doubtful: [], terms: [] };
    for (const make of [P.electionsEntry, P.coupsEntry, P.changeEntry]) {
      const e = make(file, { bytes: 1, gzip: 1, sha256: 'b'.repeat(64) }, deps);
      assert.deepEqual(e.files.filter(f => f.file === 'omni/data/layers/retro-keys.json'), deps, `${e.id}: lists retro-keys.json as this run writes it`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A reader of 4 December 2026: the test above holds the helper and the entry builders, not main()'s order (a main()
// that measured only the file on disk would pass it); and a first build's entries made without retro-keys.json never
// gained it from a later run of --only retro, as syncRetro updated only the entries that already listed it.
test('C7 (h), main and later: main() measures the file it prepares before it makes the entries; a later --only retro gives it to entries made without it', () => {
  const src = readFileSync(join(ROOT, 'omni/scripts/build-political.mjs'), 'utf8');
  const body = src.slice(src.indexOf('async function main()'));
  const deps = body.indexOf('const retro = retroDeps(outs.find(o => o.path === RETRO));'), made = body.indexOf('const made = entries.map(e => e(retro));');
  assert.ok(deps > 0 && made > deps, 'the entries are made with the retro-keys.json this run prepares, after it is prepared');
  assert.ok(body.indexOf("if (doing('retro'))") < deps, 'and it is prepared before');
  assert.doesNotMatch(body, /retroDeps\(\)/, 'main() never measures the file on disk alone');
  // syncRetro on a catalogue whose retrospective layers list no retro-keys.json: each gains it, measured.
  const m = { bytes: 7, gzip: 9, sha256: 'c'.repeat(64) };
  const cat = { layers: [{ id: 'elections', module: 'retrospective', files: [{ file: 'omni/data/layers/elections/elections.json' }] }, { id: 'coups', module: 'retrospective' }, { id: 'battles', files: [] }] };
  P.syncRetro(cat, m);
  assert.deepEqual(cat.layers[0].files.at(-1), { file: 'omni/data/layers/retro-keys.json', role: 'addresses', ...m });
  assert.deepEqual(cat.layers[1].files, [{ file: 'omni/data/layers/retro-keys.json', role: 'addresses', ...m }]);
  assert.deepEqual(cat.layers[2].files, [], 'a layer that does not open the Retrospective is left alone');
  P.syncRetro(cat, { ...m, bytes: 8 });
  assert.equal(cat.layers[0].files.filter(f => f.file === 'omni/data/layers/retro-keys.json').length, 1, 'listed once, brought up to date');
  assert.equal(cat.layers[0].files.at(-1).bytes, 8);
  // The script itself, in a sandbox: a catalogue whose three entries were made without the file, then --only retro.
  const s = sandbox();
  try {
    const path = join(s.dir, 'omni/data/layers.json'), doc = JSON.parse(readFileSync(path, 'utf8'));
    for (const l of doc.layers) if (l.files) l.files = l.files.filter(f => f.file !== 'omni/data/layers/retro-keys.json');
    writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
    const r = s.run(['--only', 'retro', '--retro', s.retro]);
    assert.equal(r.status, 0, r.stderr);
    const now = readFileSync(join(s.dir, 'omni/data/layers/retro-keys.json'));
    const cat2 = JSON.parse(readFileSync(path, 'utf8'));
    const listed = cat2.layers.flatMap(l => (l.files || []).filter(f => f.file === 'omni/data/layers/retro-keys.json').map(f => [l.id, f]));
    assert.deepEqual(listed.map(([id]) => id).sort(), ['coups', 'elections', 'political-change']);
    for (const [id, f] of listed) assert.equal(f.sha256, sha(now), `${id}: sha256`);
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});
