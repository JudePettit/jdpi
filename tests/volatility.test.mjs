// Geopolitical Volatility. data: tests check the files in volatility/data as the refresh is about to commit them, and
// logic: tests check volatility/scripts on made-up input (ingest.mjs runs in a temporary copy with GDELT stubbed out).
// Neither needs the network, a browser or npm install; the refresh workflow runs them before it commits
// (PRP_PAGES=0 node --test tests/volatility.test.mjs). The site: test checks the deployed index and the page: test drives
// Microsoft Edge through the map, a country page and the comparison, both at JDPI_URL (by default the live site);
// PRP_PAGES=0 leaves them out. Name a new test with one of these four prefixes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { pageTest, launch } from './tools/pages.mjs';
import {
  METHOD, COMPONENTS, KEYS, SLOTS, MIN_SLOTS, MIN_EVENTS, BASELINE_DAYS, FIPS, FIPS_TABLE, fipsMap, addDays, categorize,
  midrank, coverageOf, unzipFirst, slotUrl, parseSlot, fetchDay, mergeDay, thinDay, dayProblem, daysToIngest, scoreDay, rescoreDay,
  buildIndex, pruneBefore,
} from '../volatility/scripts/gvi.mjs';

const BASE = (process.env.JDPI_URL || 'https://jdpi.pages.dev').replace(/\/$/, '');
const DATA = new URL('../volatility/data/', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path, DATA), 'utf8'));
const dayFiles = () => readdirSync(new URL('days/', DATA)).filter(f => f.endsWith('.json')).sort();

// A line of a GDELT 2.0 event export (61 tab-separated columns), with the fields the build reads.
function gdeltLine({ id = 1, code = '190', g = -10, articles = 3, a1 = 'UKR', a2 = 'RUS', geo = 'UP', url = 'https://example.org/a' } = {}) {
  const c = Array(61).fill('');
  Object.assign(c, { 0: id, 6: `ACTOR ${a1}`, 7: a1, 16: `ACTOR ${a2}`, 17: a2, 26: code, 28: +code.slice(0, 2), 30: g, 33: articles, 52: 'Somewhere', 53: geo, 60: url });
  return c.join('\t');
}
// A zip archive of one file, as GDELT serves each slice (deflated, or stored when `stored`).
function zipOf(text, stored = false) {
  const raw = Buffer.from(text), data = stored ? raw : deflateRawSync(raw), name = Buffer.from('slice.export.CSV'), h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(stored ? 0 : 8, 8);
  h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26);
  return Buffer.concat([h, name, data]);
}

test('data: index.json matches the stored day files, and every stored day is complete', () => {
  const index = read('index.json'), files = dayFiles();
  assert.ok(files.length >= 1 && files.length <= BASELINE_DAYS + 6, `${files.length} day files`);
  assert.equal(index.method, METHOD);
  assert.equal(index.latest, files.at(-1).slice(0, 10), 'latest is the newest day file');
  assert.ok(files[0].slice(0, 10) >= pruneBefore(index.latest), `day files older than the baseline are pruned: ${files[0]}`);
  assert.equal(index.days, index.global.length);
  const dates = index.global.map(g => g[0]);
  assert.deepEqual(dates, [...new Set(dates)].sort(), 'one global row per day, in order');
  assert.ok(dates[0] >= addDays(index.latest, -364), `a year of rows at most: ${dates[0]}`);
  for (const [d, events, slots, mean, method, baselineDays, ...more] of index.global) {
    assert.ok(slots >= MIN_SLOTS && slots <= SLOTS && events >= MIN_EVENTS, `${d}: ${slots} slices, ${events} events`);
    assert.ok(mean === null || (mean >= 0 && mean <= 100), `${d}: mean ${mean}`);
    // A day whose file was pruned before its method was recorded says so (null: not recorded); nothing is guessed.
    assert.ok(method === null || /^gvi-\d/.test(method), `${d}: method ${method}`);
    assert.ok(baselineDays === null || (Number.isInteger(baselineDays) && baselineDays >= 1 && baselineDays <= BASELINE_DAYS), `${d}: baseline ${baselineDays}`);
    assert.deepEqual(more, [], `${d}: six columns`);
  }
  const rows = new Map(index.global.map(g => [g[0], g])), perDay = new Map();
  for (const c of Object.values(index.countries)) for (const r of c.days) perDay.set(r[0], (perDay.get(r[0]) || 0) + 1);
  let last;
  for (const f of files) {
    const x = read(`days/${f}`), d = f.slice(0, 10);
    last = x;
    assert.equal(x.day, d, f);
    assert.equal(x.method, METHOD, `${f}: scored with this method (node volatility/scripts/ingest.mjs --rescore)`);
    assert.equal(dayProblem(x), null, f); // at least 72 slices, 5000 located events and 120 countries
    const row = rows.get(d);
    assert.deepEqual(row?.slice(0, 3), [d, x.totalEvents, x.slots], `${d}: global row`);
    // Jude's decision G (17 November 2026): the store records which method scored each day, and against how many days,
    // as the day's own file says, so Month by Month's volatility marks can compare like with like.
    assert.deepEqual(row.slice(4), [x.method, x.baselineDays], `${d}: the method that scored the day and its baseline, from its file`);
    // An unscored day (the first week, while the baseline filled) has no mean: null, or 0 in rows written before 2026-10-29.
    assert.ok(Object.values(x.countries).some(c => c.score != null) ? row[3] === x.globalMean : !row[3], `${d}: global mean ${row[3]}`);
    assert.equal(perDay.get(d), Object.keys(x.countries).length, `${d}: a country row for each country with events, and no others`);
    for (const [iso, c] of Object.entries(x.countries)) {
      assert.deepEqual(index.countries[iso]?.days.find(r => r[0] === d), [d, c.score, c.components && KEYS.map(k => c.components[k]), c.events, c.tone, c.coverage[0]], `${d} ${iso}`);
    }
  }
  for (const [iso, c] of Object.entries(index.countries)) assert.deepEqual(c.latest, last.countries[iso] ?? null, `${iso}: latest record`);
});

// A change of method reaches the stored data: each stored day, scored again with this method against the stored days
// before it, comes out as it is stored (node volatility/scripts/ingest.mjs --rescore after a change to gvi.mjs).
// A day can only be scored again as it was while its whole baseline is still stored. The ingest prunes the day files
// older than the newest days' baseline (pruneBefore), and a day that had a pruned day in its baseline then finds fewer
// days than it was scored against: it is left out here, and its row lives on in the index. The store began on 26
// September 2026 and nothing was pruned until the night of 1 January 2027: that night the first file went, 2 October
// lost the seventh day of its baseline, this test failed and the refresh committed nothing. A day is only left out when
// its baseline reaches back before the oldest stored file, so the newest days are always checked, and every day is while
// nothing has been pruned (the index then holds no day older than the oldest file).
test('data: every stored day is scored as this method scores it', () => {
  const files = dayFiles().map(f => f.slice(0, 10)), days = new Map(files.map(d => [d, read(`days/${d}.json`)]));
  const pruned = read('index.json').global[0][0] < files[0];
  for (const d of files) {
    const prior = files.filter(p => p >= addDays(d, -(BASELINE_DAYS - 1)) && p < d).map(p => days.get(p)), x = days.get(d);
    const again = rescoreDay(x, prior);
    if (again.baselineDays !== x.baselineDays) {
      assert.ok(pruned && addDays(d, -(BASELINE_DAYS - 1)) < files[0], `${d}: ${again.baselineDays} days of its baseline are stored, and it was scored against ${x.baselineDays}`);
      continue;
    }
    assert.equal(again.globalMean, x.globalMean, `${d}: global mean`);
    for (const [iso, c] of Object.entries(x.countries)) assert.deepEqual([c.score, c.components], [again.countries[iso].score, again.countries[iso].components], `${d} ${iso}`);
  }
});

// The reviews of 15 November 2026, on the stored data rather than made-up inputs: on 14 October Croatia's (95.8) and
// Mauritius's (92.7) conflict components read above Ukraine's, and on 14 November, after a first fix, Ukraine's (46.7)
// still read below Denmark's, Japan's and four other peaceful countries'. On the days the reviewers named, a country at
// war now reads above the peaceful ones they named, on conflict and on the score. (Conflict is a share of the news: on a
// day its news is of peace talks a country at war can still read below a peaceful one, as Ukraine does on 14 November below
// Japan, Sweden, Belgium and Greece, and its page says so: see the page test of the war note.) The index keeps a year of rows; once a named
// day has gone from it, its pairs are skipped.
test('data: on the days the reviewers named, a country at war reads above the peaceful countries they named', t => {
  const index = read('index.json'), row = (iso, d) => index.countries[iso]?.days.find(r => r[0] === d);
  const pairs = [['2026-10-14', 'UKR', 'HRV'], ['2026-10-14', 'UKR', 'MUS'], ['2026-10-14', 'ISR', 'HRV'], ['2026-11-14', 'UKR', 'DNK'], ['2026-11-14', 'UKR', 'PRT']];
  let checked = 0;
  for (const [d, war, peace] of pairs) {
    const w = row(war, d), p = row(peace, d);
    if (!w || !p) continue;
    checked++;
    assert.ok(w[2] && p[2], `${d}: ${war} and ${peace} are scored`);
    assert.ok(w[2][0] > p[2][0], `${d} conflict: ${war} ${w[2][0]}, ${peace} ${p[2][0]}`);
    assert.ok(w[1] > p[1], `${d} score: ${war} ${w[1]}, ${peace} ${p[1]}`);
  }
  if (!checked) t.skip('the named days are no longer in the index');
  // DR Congo on 22 October read 11.8 on conflict, as low as a country with lots of news of peace: on its 32 reports that
  // day it now stands at most 15 from 50.
  const cod = row('COD', '2026-10-22');
  if (cod?.[2]) assert.ok(cod[2][0] >= 50 - 50 * 32 / 107 - 0.05, `DR Congo conflict ${cod[2][0]}`);
  // No component of a stored day of this method stands further from 50 than its evidence allows: 50 × events/(events+75).
  const first = dayFiles()[0].slice(0, 10);
  for (const c of Object.values(index.countries)) for (const r of c.days) if (r[2] && r[0] >= first) assert.ok(r[2].every(v => Math.abs(v - 50) <= 50 * r[3] / (r[3] + 75) + 0.05), `${c.name} ${r[0]}: ${r[2]} on ${r[3]} events`);
});

test('data: the latest day scores enough countries, within range', () => {
  const index = read('index.json');
  const scored = Object.values(index.countries).filter(c => c.latest?.score != null);
  assert.ok(scored.length >= 40, `${scored.length} countries scored on ${index.latest}`); // 72 to 110 a day since the baseline filled
  for (const { name, latest: c } of scored) {
    assert.ok(c.score >= 0 && c.score <= 100, `${name}: ${c.score}`);
    assert.deepEqual(Object.keys(c.components), KEYS, name);
    assert.ok(Object.values(c.components).every(p => p >= 0 && p <= 100) && c.coverage !== 'insufficient', name);
  }
  assert.deepEqual(index.components, COMPONENTS);
  assert.equal(index.components.reduce((s, c) => s + c.weight, 0).toFixed(2), '1.00');
});

test('data: the vendored FIPS table records its source and still maps every country the stored days have', () => {
  const t = FIPS_TABLE;
  assert.match(t.commit, /^[0-9a-f]{40}$/);
  assert.ok(t.source.startsWith(`https://raw.githubusercontent.com/vincentarelbundock/countrycode/${t.commit}/`), t.source);
  assert.match(t.sha256, /^[0-9a-f]{64}$/);
  assert.match(t.licence, /GPL-3/);
  assert.match(t.attribution, /Arel-Bundock/);
  assert.deepEqual(t.columns, ['fips', 'iso3c', 'country.name.en']);
  assert.ok(t.rows.length >= 200 && t.rows.every(r => r.length === 3 && /^[A-Z]{2}$/.test(r[0]) && /^[A-Z]{3}$/.test(r[1]) && r[2]), `${t.rows.length} rows`);
  assert.equal(new Set(t.rows.map(r => r[0])).size, t.rows.length, 'one row per FIPS code');
  assert.equal(new Set(t.rows.map(r => r[1])).size, t.rows.length, 'one row per ISO3 code');
  for (const [fips, iso3] of [['UP', 'UKR'], ['IS', 'ISR'], ['RS', 'RUS'], ['US', 'USA'], ['CH', 'CHN'], ['SU', 'SDN'], ['RI', 'SRB'], ['WE', 'PSE'], ['KV', 'XKX'], ['OD', 'SSD']]) assert.equal(FIPS.get(fips)?.iso3, iso3, fips);
  assert.ok(!FIPS.has('AY') && !FIPS.has('FS'), 'Antarctica and the French Southern Territories are left out');
  for (const f of dayFiles()) for (const [iso3, c] of Object.entries(read(`days/${f}`).countries)) assert.deepEqual(FIPS.get(c.fips), { iso3, name: c.name }, `${f}: ${c.fips}`);
});

test('logic: event categories, mid-rank percentiles and coverage', () => {
  assert.deepEqual(['1621', '163', '160', '120', '190', '204', '141', '042'].map(code => categorize(code, +code.slice(0, 2))),
    ['economic', 'economic', 'political', 'political', 'conflict', 'conflict', 'unrest', null]);
  assert.equal(midrank([1, 2, 2, 3], 2), 50);
  assert.equal(midrank([1, 2, 3, 4], 0), 0);
  assert.equal(midrank([1, 2, 3, 4], 5), 100);
  assert.deepEqual([[24, 50], [100, 4], [74, 12], [75, 12], [299, 40], [300, 40]].map(([n, s]) => coverageOf(n, s)),
    ['insufficient', 'insufficient', 'low', 'medium', 'medium', 'high']);
});

test('logic: a slice is unzipped and its located, sourced events kept by country', () => {
  assert.equal(slotUrl('2026-10-27', 0), 'https://data.gdeltproject.org/gdeltv2/20261027000000.export.CSV.zip');
  assert.equal(slotUrl('2026-10-27', 95), 'https://data.gdeltproject.org/gdeltv2/20261027234500.export.CSV.zip');
  const text = [
    gdeltLine({ id: 1 }), // Ukraine: conflict between actors of two countries
    gdeltLine({ id: 2, geo: 'GZ', code: '141', g: -6, a1: 'PSE', a2: '', url: 'https://www.news.example/b' }), // Gaza, counted with the West Bank
    gdeltLine({ id: 3, geo: 'RB', code: '1621', g: -2, a1: 'SRB', a2: 'SRB' }), // Belgrade, counted with Serbia
    gdeltLine({ id: 4, geo: 'OD', code: '042', g: 1.9 }), // South Sudan
    gdeltLine({ id: 5, geo: 'AY' }), // Antarctica: left out
    gdeltLine({ id: 6, geo: 'XX' }), // no such country
    gdeltLine({ id: 7, url: 'not a url' }), // no web source
    'too\tfew\tcolumns', '',
  ].join('\n');
  for (const stored of [false, true]) assert.equal(unzipFirst(zipOf(text, stored)), text);
  assert.throws(() => unzipFirst(Buffer.from('<html>Service unavailable</html>')), /not a zip/);
  const by = parseSlot(unzipFirst(zipOf(text)), {});
  assert.deepEqual(Object.keys(by), ['UP', 'WE', 'RI', 'OD']);
  assert.deepEqual(Object.values(by).map(([e]) => [e.id, e.cat, e.cross]), [[1, 'conflict', true], [2, 'unrest', false], [3, 'economic', false], [4, null, false]]);
  // Two more Ukrainian events: one from another source, and one with the first one's URL, which counts once.
  parseSlot([gdeltLine({ id: 8, url: 'https://other.example/c' }), gdeltLine({ id: 9 })].join('\n'), by);
  const m = mergeDay(by).UP;
  assert.deepEqual([m.n, m.src.size, m.k.conflict, m.k.spread, Math.round(m.w.conflict * 10) / 10, m.tone], [2, 2, 2, 2, 2.2, -20]);
  // A broken table keeps only the codes gvi.mjs sets itself.
  assert.deepEqual(Object.keys(parseSlot(text, {}, fipsMap([]))), ['WE', 'OD']);
});

test('logic: a day is fetched 8 slices at a time, and only until 72 of its 96 are out of reach', async () => {
  const text = gdeltLine();
  const run = async answer => {
    let calls = 0;
    const r = await fetchDay('2026-10-27', async (day, slot) => { calls++; return answer(slot); });
    return [r.ok, r.missing, r.failed, calls];
  };
  assert.deepEqual(await run(() => text), [96, 0, 0, 96]);
  assert.deepEqual(await run(s => (s < 25 ? null : text)), [7, 25, 0, 32], '25 slices not published: stops after the 4th batch');
  assert.deepEqual(await run(() => undefined), [0, 0, 32, 32], 'GDELT unreachable: 4 batches');
  assert.deepEqual(await run(s => (s < 12 ? null : s < 24 ? undefined : text)), [72, 12, 12, 96], '24 lost: still a day');
  assert.deepEqual(await run(s => (s >= 71 ? null : text)), [71, 25, 0, 96], 'the last 25 not yet published: short');
  const { byCountry } = await fetchDay('2026-10-27', async () => text);
  assert.equal(byCountry.UP.length, 96);
});

test('logic: the content guard tells a broken build from a quiet day', () => {
  assert.equal(thinDay(14471, 191), null); // the thinnest complete days stored
  assert.equal(thinDay(10853, 185), null); // the same with only 72 of their 96 slices
  assert.match(thinDay(4999, 200), /^only 4999 located events in 200 countries/);
  assert.match(thinDay(30000, 119), /in 119 countries/);
  // With an empty FIPS table, a full day of slices locates 3 countries at most.
  const by = {};
  for (let s = 0; s < SLOTS; s++) parseSlot(Array.from({ length: 80 }, (_, i) => gdeltLine({ id: s * 80 + i, geo: FIPS_TABLE.rows[i][0], url: `https://s${i}.example/${s}` })).join('\n'), by, fipsMap([]));
  const merged = mergeDay(by), events = Object.values(merged).reduce((t, m) => t + m.n, 0);
  assert.ok(Object.keys(merged).length <= 3 && thinDay(events, Object.keys(merged).length), `${events} events in ${Object.keys(merged).length} countries`);
  assert.equal(dayProblem({ slots: 71, totalEvents: 30000, countries: {} }), 'only 71/96 GDELT slices');
  assert.equal(dayProblem(null), 'only 0/96 GDELT slices');
  assert.match(dayProblem({ slots: 96, totalEvents: 30000, countries: { PSE: {}, XKX: {} } }), /in 2 countries/);
});

test('logic: the days to ingest are those of the window without a complete stored file, oldest first', () => {
  const slots = { '2026-10-21': 96, '2026-10-23': 50, '2026-10-25': 72 };
  assert.deepEqual(daysToIngest('2026-10-27', 7, d => slots[d] >= MIN_SLOTS), ['2026-10-22', '2026-10-23', '2026-10-24', '2026-10-26', '2026-10-27']);
  assert.deepEqual(daysToIngest('2026-03-01', 3, () => false), ['2026-02-27', '2026-02-28', '2026-03-01']);
  assert.deepEqual(daysToIngest('2026-10-27', 7, () => true), []);
});

test('logic: a day is scored against the stored days before it and shrunk toward its mean', () => {
  const lines = [];
  for (let i = 0; i < 100; i++) lines.push(gdeltLine({ id: i, url: `https://s${i % 12}.example/${i}` })); // Ukraine: 100 conflict events, 12 sources
  for (let i = 0; i < 30; i++) lines.push(gdeltLine({ id: 100 + i, geo: 'IS', code: '141', g: -5, a1: 'ISR', a2: 'ISR', url: `https://t${i % 5}.example/${i}` }));
  for (let i = 0; i < 3; i++) lines.push(gdeltLine({ id: 200 + i, geo: 'KV', code: '042', g: 2, url: `https://k.example/${i}` }));
  const merged = mergeDay(parseSlot(lines.join('\n'), {}));
  const quiet = { coverage: 'low', events: 30, raw: Object.fromEntries(KEYS.map(k => [k, 0])) };
  const prior = Array.from({ length: 7 }, (_, i) => ({ day: `2026-10-${20 + i}`, countries: { XXX: quiet, YYY: { ...quiet, coverage: 'insufficient', events: 10, raw: { ...quiet.raw, conflict: 1.1 } } } }));
  // Six baseline days (five stored and this one) are too few: nothing is scored, and the day has no mean.
  const early = scoreDay('2026-10-27', merged, { ok: 96 }, prior.slice(0, 5));
  assert.equal(early.globalMean, null);
  assert.deepEqual(Object.values(early.countries).map(c => [c.score, c.reason, c.coverage]), [
    [null, 'Baseline has 6/7 days', 'medium'], [null, 'Baseline has 6/7 days', 'low'], [null, 'Too few events or sources: 3 events from 1 source, and a score needs 25 from 5', 'insufficient']]);
  // With seven stored days, Ukraine's conflict and spread rank 94.4 (8.5 of 9 in the pool: the stored days' quiet
  // country, then Ukraine and Israel; the insufficient one is left out), Israel's unrest the same. Each percentile is then
  // shrunk toward 50 by events/(events+75): Ukraine's 94.4 by 100/175 to 75.4, its unrest's 44.4 to 46.8, and Israel's
  // 94.4 by 30/105 to 62.7.
  const x = scoreDay('2026-10-27', merged, { ok: 90, missing: 4, failed: 2 }, prior);
  assert.deepEqual([x.day, x.method, x.slots, x.missing, x.failed, x.totalEvents, x.baselineDays, x.globalMean], ['2026-10-27', METHOD, 90, 4, 2, 133, 8, 59.7]);
  assert.deepEqual(Object.keys(x.countries), ['UKR', 'ISR', 'XKX']);
  assert.deepEqual(x.countries.UKR.components, { conflict: 75.4, political: 50, unrest: 46.8, economic: 50, spread: 75.4 });
  assert.deepEqual(x.countries.ISR.components, { conflict: 48.4, political: 50, unrest: 62.7, economic: 50, spread: 48.4 });
  // 62.1 and 51.7 before the score is shrunk toward the event-weighted mean 59.7 by 100/175 and 30/105.
  assert.deepEqual(Object.values(x.countries).map(c => [c.fips, c.name, c.score, c.events, c.sources, c.evidence.length]), [
    ['UP', 'Ukraine', 61.1, 100, 12, 6], ['IS', 'Israel', 57.4, 30, 5, 6], ['KV', 'Kosovo', null, 3, 1, 0]]);
  assert.ok(Object.values(x.countries).every(c => !('adjusted' in c)) && !('rates' in x));
});

// The strategist's review of 15 November 2026: on 14 October Croatia's conflict component read 95.8 (10 of its 28 reports
// coded as fighting: a sabotage trial and a television drama) and Mauritius's 92.7 (7 of 30), above Ukraine's, because a
// component was the share of a country's own reports ranked as it stood, so a handful of reports could make an extreme
// share. Each component's percentile is now shrunk toward 50 by events/(events+75) (the second reading of the same day: at
// first each share was shrunk toward the world's rate, which lifted quiet countries with few reports above the median).
// The same inputs for both: one day, one baseline, the same kinds of report.
function warAndPeace() {
  const lines = [], fill = FIPS_TABLE.rows.map(r => r[0]).filter(f => FIPS.has(f) && !['UP', 'HR', 'BM', 'WE', 'KV', 'OD'].includes(f)).slice(0, 20);
  let id = 0;
  // At war: 400 reports from 40 sources, 60 of them (15%) of fighting with another country, the rest statements.
  for (let i = 0; i < 400; i++) lines.push(gdeltLine({ id: id++, geo: 'UP', code: i < 60 ? '190' : '042', g: i < 60 ? -10 : 1, a1: 'UKR', a2: i < 60 ? 'RUS' : 'UKR', url: `https://w${i % 40}.example/${i}` }));
  // At peace: 28 reports from 26 sources, 6 of them (21%) coded as fighting.
  for (let i = 0; i < 28; i++) lines.push(gdeltLine({ id: id++, geo: 'HR', code: i < 6 ? '190' : '042', g: i < 6 ? -10 : 1, a1: 'HRV', a2: 'HRV', url: `https://p${i % 26}.example/${i}` }));
  // Too few to score: 3 reports from 3 sources, one of fighting (Myanmar on 14 November had 3 from 3).
  for (let i = 0; i < 3; i++) lines.push(gdeltLine({ id: id++, geo: 'BM', code: i < 1 ? '190' : '042', g: i < 1 ? -10 : 1, a1: 'MMR', a2: 'MMR', url: `https://m${i}.example/${i}` }));
  // The rest of the world: 20 countries of 100 reports from 20 sources, 0 to 11 of them of fighting.
  fill.forEach((geo, k) => { for (let i = 0; i < 100; i++) lines.push(gdeltLine({ id: id++, geo, code: i < k % 12 ? '190' : '042', g: i < k % 12 ? -10 : 1, a1: 'AAA', a2: 'AAA', url: `https://f${k}-${i % 20}.example/${i}` })); });
  const merged = mergeDay(parseSlot(lines.join('\n'), {}));
  const stored = scoreDay('2026-10-06', merged, { ok: 96 }, []); // the stored days of the baseline: this day's reports, a week running
  const prior = Array.from({ length: 7 }, (_, i) => ({ ...stored, day: `2026-10-0${i + 1}` }));
  return Object.assign(scoreDay('2026-10-08', merged, { ok: 96 }, prior), { prior });
}
test('logic: a country at war scores above a country at peace on the same inputs, however few reports the peaceful one has', () => {
  const { prior, ...x } = warAndPeace(), war = x.countries.UKR, peace = x.countries.HRV;
  assert.ok(war.components.conflict > peace.components.conflict, `conflict: at war ${war.components.conflict}, at peace ${peace.components.conflict}`);
  assert.ok(war.score > peace.score, `score: at war ${war.score}, at peace ${peace.score}`);
  // The shares themselves are kept as they were (raw). The peaceful country's share is the highest scored that day, but on 28
  // reports its percentile keeps only 28/103 of its distance from 50.
  assert.equal(Math.round(peace.raw.conflict * 1000) / 1000, 0.236); // 6 × 1.1 / 28
  assert.ok(Object.values(x.countries).every(c => c.score == null || c.raw.conflict <= peace.raw.conflict));
  assert.ok(peace.components.conflict < 50 + 28 / 103 * 50 + 0.05, `${peace.components.conflict}`);
  // A stored day scored again (ingest.mjs --rescore) from what its file keeps comes out as it was scored.
  const copy = o => JSON.parse(JSON.stringify(o));
  assert.deepEqual(copy(rescoreDay(copy(x), copy(prior))), copy(x));
  // A day file of the old method (gvi-1.1-q96: the old reason) is brought to this one, and so is one of the first draft
  // of gvi-1.2 (shrunk shares and world rates, which this method does not keep).
  const old = copy(x);
  old.method = 'gvi-1.1-q96';
  for (const c of Object.values(old.countries)) { c.score = 1; if (c.reason?.startsWith('Too few')) c.reason = 'Too few events or sources'; }
  assert.deepEqual(copy(rescoreDay(old, copy(prior))), copy(x));
  const draft = copy(x);
  draft.rates = { conflict: 0.1 };
  for (const c of Object.values(draft.countries)) { c.adjusted = { conflict: 0.1 }; c.score = 1; }
  assert.deepEqual(copy(rescoreDay(draft, copy(prior))), copy(x));
});
test('logic: every country with conflict events is scored, or says plainly why not, with its counts', () => {
  const x = warAndPeace();
  for (const [iso, c] of Object.entries(x.countries)) if (c.counts.conflict > 0) assert.ok(c.score != null || c.reason, iso);
  assert.deepEqual([x.countries.MMR.score, x.countries.MMR.reason], [null, 'Too few events or sources: 3 events from 3 sources, and a score needs 25 from 5']);
});

test('logic: the index takes each day from its file, keeps pruned days and leaves no row for a day that is gone', () => {
  const country = (score, events = 50) => ({ name: 'Ukraine', score, components: score == null ? null : { conflict: 1, political: 2, unrest: 3, economic: 4, spread: 5 }, events, tone: -1, coverage: 'medium' });
  const files = {
    '2026-10-10': { day: '2026-10-10', totalEvents: 20000, slots: 96, globalMean: 0, countries: { UKR: country(null) } }, // written before 2026-10-29, with no method
    '2026-10-12': { day: '2026-10-12', method: 'gvi-1.2-q96', baselineDays: 9, totalEvents: 21000, slots: 80, globalMean: 55.5, countries: { UKR: country(60), ISR: { ...country(40), name: 'Israel' } } },
  };
  const prev = {
    global: [['2025-10-01', 1, 96, 50], ['2026-10-05', 15000, 50, 40], ['2026-10-07', 19500, 96, 50, 'gvi-1.1-q96', 90], ['2026-10-08', 19000, 96, 51], ['2026-10-10', 1, 96, 1], ['2026-10-11', 18000, 96, 52]],
    countries: { UKR: { name: 'Ukraine', days: [['2025-10-01', 1, null, 1, 0, 'l'], ['2026-10-05', null, null, 9, 0, 'm'], ['2026-10-08', 50, null, 9, 0, 'm'], ['2026-10-11', 70, null, 9, 0, 'm']], latest: null } },
  };
  const index = buildIndex(prev, Object.keys(files), d => files[d], 'now');
  // 2026-10-08 is older than the oldest file (pruned): kept. 2026-10-05 is older too, but short (50 slices, written by older
  // code): gone, with its country rows. 2026-10-11 has no file (skipped or deleted): gone. 2025-10-01 is over a year old.
  // Each row ends with the method that scored the day and its baseline's days, as its file says: a pruned day keeps what
  // its row recorded (2026-10-07), and a day that recorded none, pruned or not, says null, not recorded (never a guess).
  assert.deepEqual(index.global, [['2026-10-07', 19500, 96, 50, 'gvi-1.1-q96', 90], ['2026-10-08', 19000, 96, 51, null, null], ['2026-10-10', 20000, 96, null, null, null], ['2026-10-12', 21000, 80, 55.5, 'gvi-1.2-q96', 9]]);
  assert.deepEqual([index.generated, index.method, index.latest, index.days], ['now', METHOD, '2026-10-12', 4]);
  assert.deepEqual(index.countries.UKR.days, [['2026-10-08', 50, null, 9, 0, 'm'], ['2026-10-10', null, null, 50, -1, 'm'], ['2026-10-12', 60, [1, 2, 3, 4, 5], 50, -1, 'm']]);
  assert.deepEqual([Object.keys(index.countries), index.countries.ISR.latest], [['UKR', 'ISR'], files['2026-10-12'].countries.ISR]);
  assert.throws(() => buildIndex(prev, [], d => files[d], 'now'), /No complete day is stored/);
});

// ingest.mjs itself, in a temporary copy of volatility/scripts with its own data folder. A stub stands in for the network
// (it makes up GDELT slices: 60 events in each, over 150 countries) and fixes the clock at GVI_NOW.
test('logic: ingest.mjs leaves out a short or thin day, fails only when that left nothing to write, and leaves index.json alone when nothing is new', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gvi-')), scripts = join(dir, 'volatility', 'scripts'), days = join(dir, 'volatility', 'data', 'days');
  const repoIndex = readFileSync(new URL('index.json', DATA));
  const codes = FIPS_TABLE.rows.map(r => r[0]).filter(f => FIPS.has(f) && !['WE', 'KV', 'OD'].includes(f)).slice(0, 150);
  try {
    mkdirSync(scripts, { recursive: true });
    const src = fileURLToPath(new URL('../volatility/scripts/', import.meta.url));
    for (const f of readdirSync(src)) copyFileSync(join(src, f), join(scripts, f));
    // ingest.mjs writes index.head.json with the index (integration/scripts/heads.mjs), so the copy needs heads.mjs and
    // what it imports.
    for (const f of ['integration/scripts/heads.mjs', 'design/prp-trends.js', 'design/prp-access.js', 'design/prp-tex.js', 'highbrowse/analysis.js']) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      copyFileSync(fileURLToPath(new URL('../' + f, import.meta.url)), join(dir, f));
    }
    writeFileSync(join(dir, 'stub.mjs'), String.raw`
      import { deflateRawSync } from 'node:zlib';
      const NOW = Date.parse(process.env.GVI_NOW), RealDate = Date;
      globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } };
      const CODES = ${JSON.stringify(codes)};
      const missingFrom = Object.fromEntries((process.env.GVI_MISSING || '').split(',').filter(Boolean).map(s => s.split('@')));
      const requests = {};
      process.on('exit', () => console.error('requests ' + JSON.stringify(requests)));
      function zip(text) {
        const raw = Buffer.from(text), data = deflateRawSync(raw), h = Buffer.alloc(30);
        h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22);
        return Buffer.concat([h, data]);
      }
      globalThis.fetch = async url => {
        const m = /gdeltv2\/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})00\.export\.CSV\.zip$/.exec(String(url));
        if (!m) throw new Error('no network in this test: ' + url);
        const day = m[1] + '-' + m[2] + '-' + m[3], slot = +m[4] * 4 + +m[5] / 15;
        requests[day] = (requests[day] || 0) + 1;
        if (day in missingFrom && slot >= +missingFrom[day]) return new Response('Not found', { status: 404 });
        const lines = [];
        const thin = (process.env.GVI_THIN || '').split(',').includes(day); // a day GDELT published near-empty files for
        for (let i = 0; i < (thin ? 1 : 60); i++) {
          const c = Array(61).fill(''), n = slot * 60 + i, code = ['190', '141', '120', '051', '1621', '173', '042', '0211'][n % 8];
          Object.assign(c, { 0: n, 7: n % 3 ? 'USA' : 'RUS', 17: 'RUS', 26: code, 28: +code.slice(0, 2), 30: (n % 21) - 10, 33: 1 + (n % 5), 53: CODES[n % CODES.length], 60: 'https://src' + ((slot + i) % 20) + '.example/' + day + '/' + n });
          lines.push(c.join('\t'));
        }
        return new Response(zip(lines.join('\n')));
      };`);
    const ingest = (now, args, env = {}) => {
      const r = spawnSync(process.execPath, ['--import', pathToFileURL(join(dir, 'stub.mjs')).href, join(scripts, 'ingest.mjs'), ...args],
        { encoding: 'utf8', timeout: 60000, env: { ...process.env, NODE_TEST_CONTEXT: undefined, GVI_NOW: now, ...env } });
      return { code: r.status, out: r.stdout, requests: JSON.parse(/^requests (.*)$/m.exec(r.stderr)?.[1] || '{}'), err: r.stderr };
    };
    const files = () => readdirSync(days).sort().join(' ');
    const index = () => readFileSync(join(dir, 'volatility', 'data', 'index.json'), 'utf8');

    // 1. A fresh store looks back at least 14 days whatever --days says, so one short day cannot keep it from filling its
    //    baseline. GDELT has published nothing for the 28th yet: 13 days written, the 28th left out after 4 batches
    //    (32 requests), and the run succeeds with a warning.
    let r = ingest('2026-10-29T01:30:00Z', ['--days', '8'], { GVI_MISSING: '2026-10-28@0' });
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /::warning title=Volatility 2026-10-28::Only 0\/96 GDELT slices \(32 not published, 0 failed\), so the day is not written/);
    assert.equal(r.requests['2026-10-28'], 32);
    assert.equal(files(), Array.from({ length: 13 }, (_, i) => `2026-10-${15 + i}.json`).join(' '));
    assert.match(r.out, /2026-10-27: 96\/96 slices, 150 countries, 150 scored, baseline 13 days/);
    assert.equal(JSON.parse(index()).latest, '2026-10-27');

    // 2. Later, the 28th is published in part (66 slices) and still left out; nothing else changes, so index.json stays as it was.
    let before = index();
    r = ingest('2026-10-29T04:30:00Z', ['--days', '3'], { GVI_MISSING: '2026-10-28@66' });
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /Only 66\/96 GDELT slices \(30 not published, 0 failed\)/);
    assert.match(r.out, /No day written; index\.json unchanged \(latest 2026-10-27\)/);
    assert.equal(index(), before);
    assert.ok(!existsSync(join(days, '2026-10-28.json')));

    // 3. Once it is complete, the 28th is written and the index rebuilt.
    r = ingest('2026-10-29T07:30:00Z', ['--days', '3']);
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /2026-10-28: 96\/96 slices, 150 countries, 150 scored, baseline 14 days/);
    assert.deepEqual([r.requests, JSON.parse(index()).latest], [{ '2026-10-28': 96 }, '2026-10-28']);

    // 4. A second run with no new day downloads nothing and leaves index.json byte for byte (its `generated` would differ).
    before = index();
    r = ingest('2026-10-29T13:30:00Z', ['--days', '3']);
    assert.equal(r.code, 0, r.out + r.err);
    assert.deepEqual(r.requests, {});
    assert.equal(index(), before);
    // --reindex rewrites it all the same, with only `generated` changed.
    r = ingest('2026-10-29T13:30:00Z', ['--days', '3', '--reindex']);
    assert.equal(r.code, 0, r.out + r.err);
    assert.deepEqual({ ...JSON.parse(index()), generated: null }, { ...JSON.parse(before), generated: null });
    assert.equal(JSON.parse(index()).generated, '2026-10-29T13:30:00.000Z');

    // 5. A stored day that is short (edited here to 50 slices) is fetched again. While GDELT still has too few of its slices
    //    the file is removed and the index rebuilt without it; once GDELT has them, the day is written again.
    const shortDay = join(days, '2026-10-27.json');
    writeFileSync(shortDay, JSON.stringify({ ...JSON.parse(readFileSync(shortDay, 'utf8')), slots: 50 }));
    r = ingest('2026-10-29T14:30:00Z', ['--days', '3'], { GVI_MISSING: '2026-10-27@60' });
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /::warning title=Volatility 2026-10-27::Only 60\/96 GDELT slices/);
    assert.ok(!existsSync(shortDay));
    assert.deepEqual(JSON.parse(index()).global.map(g => g[0]).slice(-2), ['2026-10-26', '2026-10-28'], 'no row for the removed day');
    r = ingest('2026-10-29T15:30:00Z', ['--days', '3']);
    assert.equal(r.code, 0, r.out + r.err);
    assert.deepEqual([r.requests, JSON.parse(index()).global.find(g => g[0] === '2026-10-27')?.[2]], [{ '2026-10-27': 96 }, 96]);

    // 6. An empty FIPS table: the next day has all its slices but locates no country. It is not written, and since nothing
    //    else was there to write, the run fails: a change in GDELT's format or the table shows on the first night.
    before = index();
    const table = JSON.parse(readFileSync(join(scripts, 'fips-iso3.json'), 'utf8'));
    writeFileSync(join(scripts, 'fips-iso3.json'), JSON.stringify({ ...table, rows: [] }));
    r = ingest('2026-10-30T01:30:00Z', ['--days', '3']);
    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out, /::warning title=Volatility 2026-10-29::96\/96 GDELT slices but only 0 located events in 0 countries/);
    assert.match(r.out, /::error title=Volatility::2026-10-29: too few located events or countries/);
    assert.ok(!existsSync(join(days, '2026-10-29.json')));
    assert.equal(index(), before);
    writeFileSync(join(scripts, 'fips-iso3.json'), JSON.stringify(table));
    // 6b. One day GDELT published near-empty files for (the 29th) is left out with a warning, and holds up nothing after
    //     it: the 30th is written and the run succeeds.
    r = ingest('2026-10-31T01:30:00Z', ['--days', '3'], { GVI_THIN: '2026-10-29' });
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /::warning title=Volatility 2026-10-29::96\/96 GDELT slices but only 96 located events in \d+ countries/);
    assert.match(r.out, /2026-10-30: 96\/96 slices, 150 countries, 150 scored/);
    assert.deepEqual([existsSync(join(days, '2026-10-29.json')), JSON.parse(index()).latest], [false, '2026-10-30']);

    // 7. A mistyped --days fails instead of ingesting nothing.
    r = ingest('2026-10-30T01:30:00Z', ['--days', 'seven']);
    assert.equal(r.code, 1);
    assert.match(r.out, /--days must be a positive integer/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.ok(readFileSync(new URL('index.json', DATA)).equals(repoIndex), 'the repository data is untouched');
});

test('site: the deployed index is recent and scores countries', pageTest, async () => {
  const d = await (await fetch(`${BASE}/volatility/data/index.json`)).json();
  const age = (Date.now() - Date.parse(d.latest + 'T00:00:00Z')) / 864e5;
  const scored = Object.values(d.countries).filter(c => c.latest?.score != null);
  assert.ok(age < 4, `latest day ${d.latest}`);
  assert.ok(scored.length >= 40, `scored: ${scored.length}`);
  assert.ok(scored.every(c => c.latest.score >= 0 && c.latest.score <= 100));
});

test('page: map, country page and comparison work', pageTest, async () => {
  const v = await (await fetch(`${BASE}/volatility/data/index.json`)).json(), latest = v.global.at(-1)[0];
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${BASE}/q/volatility`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#rows tr', { timeout: 20000 });
    const rows = await page.locator('#rows tr').count();
    const options = await page.locator('#metric option').count();
    // One day's profile (an address with no day opens on the last two: the test below).
    await page.goto(`${BASE}/q/volatility#country=UKR&day=${latest}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#profile .stat', { timeout: 20000 });
    const profile = await page.locator('#profile').innerText();
    await page.goto(`${BASE}/q/volatility#tab=compare&compare=UKR,ISR,USA`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#compare table', { timeout: 20000 });
    const cmpCols = await page.locator('#compare thead th').count();
    assert.ok(rows >= 40, `rows: ${rows}`);
    assert.ok(options >= 18, `metrics: ${options}`);
    assert.match(profile, /30-day volatility/i);
    assert.match(profile, /political stability/i);
    assert.match(profile, /components/i);
    assert.equal(cmpCols, 4);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: a period of days turns each measure into the period\'s, in the address too', pageTest, async () => {
  const v = await (await fetch(`${BASE}/volatility/data/index.json`)).json();
  const days = v.global.map(g => g[0]), b = days.at(-2), a = days.at(-9), before = days.at(-10);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${BASE}/q/volatility#day=${b}&from=${a}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#rows tr', { timeout: 20000 });
    const map = { title: await page.locator('#maptitle').innerText(), label: (await page.locator('#day-lbl').textContent()).trim(), day: await page.locator('#daylabel').innerText(), movers: await page.locator('#movers-title').innerText() };
    // One day further back with the start handle's own key: the address keeps the day shown and the new start.
    await page.locator('#day-from').focus();
    await page.keyboard.press('ArrowLeft');
    const hash = await page.evaluate(() => location.hash);
    await page.goto(`${BASE}/q/volatility#country=UKR&day=${b}&from=${a}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#profile .stat', { timeout: 20000 });
    const profile = await page.locator('#profile').innerText();
    // A period ending on the latest day: the components show the period's mean percentiles without the latest day's
    // event counts beside them, and the evidence (the latest day's) says whose it is.
    const sub = await page.locator('#profile .ptitle .sub').innerText();
    await page.goto(`${BASE}/q/volatility#country=UKR&from=${a}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(old => { const s = document.querySelector('#profile .ptitle .sub')?.textContent; return /^Over /.test(s || '') && s !== old; }, sub, { timeout: 20000 });
    const latest = { counts: await page.locator('#profile .comp > small').allInnerTexts(), evidence: await page.locator('#profile .prp-panel-head b', { hasText: 'Evidence' }).innerText() };
    assert.ok(latest.counts.length === 5 && latest.counts.every(t => t === ''), `component event counts: ${latest.counts.join(' | ')}`);
    assert.equal(latest.evidence, 'Evidence · strongest events · latest day');
    // One month ("25–31 Oct 2026"), two ("25 Oct – 1 Nov 2026") or two years ("28 Dec 2026 – 3 Jan 2027"), whatever
    // day the data ends on: the page spaces the dash when the two ends name different months.
    assert.match(map.title, /^Mean GVI · \d+(?: \w+(?: \d{4})?)? ?– ?\d+ \w+ \d{4}$/);
    assert.equal(map.label, 'Period');
    assert.match(map.day, /^\d+(?: \w+(?: \d{4})?)? ?– ?\d+ \w+ \d{4}$/); // as the title above
    assert.match(map.movers, /^Biggest movers · \d/);
    assert.equal(hash, `#day=${b}&from=${before}`);
    assert.match(profile, /Over \d/);
    assert.match(profile, /mean gvi/i);
    assert.match(profile, /Volatility over the period/i);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// A real pointer, as a reader drags: the keys and fill() above cannot see a layout that changes under the pointer
// mid-drag, which made the start handle jump back and forth and carried the end (the day shown) along with it.
test('page: dragging the start handle with the pointer opens a period and leaves the day shown where it was', pageTest, async () => {
  const v = await (await fetch(`${BASE}/volatility/data/index.json`)).json();
  const day = v.global.map(g => g[0]).at(-10);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${BASE}/q/volatility#day=${day}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#rows tr', { timeout: 20000 });
    // The shell's return bar (design/prp-bar.js) arrives after the page loads and moves it down: the thumb is found after.
    await page.waitForSelector('.jdpi-returnbar', { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    // The start handle's thumb, resting on the end: a thumb's centre runs from half a thumb in from each end of its input.
    const at = await page.locator('#day-from').evaluate(e => {
      const r = e.getBoundingClientRect(), t = parseFloat(getComputedStyle(e.closest('.prp-period')).getPropertyValue('--prp-period-thumb')) || 16;
      return { x: r.left + t / 2 + ((+e.value - +e.min) / Math.max(1, +e.max - +e.min)) * (r.width - t), y: r.top + r.height / 2 };
    });
    const handles = () => page.evaluate(() => [document.querySelector('#day-from').dataset.value, document.querySelector('#day').dataset.value]);
    const starts = [], ends = [];
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    for (let k = 1; k <= 10; k++) { // 60px back, 6px at a time
      await page.mouse.move(at.x - 6 * k, at.y);
      const [from, to] = await handles();
      starts.push(from); ends.push(to);
    }
    await page.mouse.up();
    const hash = await page.evaluate(() => location.hash);
    assert.deepEqual([...new Set(ends)], [day], `the end handle stays on the day shown: ${ends.join(' ')}`);
    assert.ok(starts.every((d, k) => d <= (k ? starts[k - 1] : day)), `the start only moves back: ${starts.join(' ')}`);
    assert.ok(starts.at(-1) < day, `a period opened: ${starts.at(-1)}`);
    assert.equal(hash, `#day=${day}&from=${starts.at(-1)}`);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// Jude, 14 November 2026: the handles opened on top of each other. An address with no day opens one day apart, on the
// last two days, shown as any period is; an address that names one day keeps it, and the latest day shown alone is
// written to the address by name, so it opens alone again.
test('page: opened with no day, the handles stand one day apart and the page shows the last two days as a period', pageTest, async () => {
  const v = await (await fetch(`${BASE}/volatility/data/index.json`)).json(), [a, b] = v.global.map(g => g[0]).slice(-2);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const handles = () => page.evaluate(() => {
      const el = document.querySelector('#days'), t = parseFloat(getComputedStyle(el).getPropertyValue('--prp-period-thumb')) || 16;
      const at = i => { const r = i.getBoundingClientRect(); return r.left + t / 2 + ((+i.value - +i.min) / Math.max(1, +i.max - +i.min)) * (r.width - t); };
      const f = el.querySelector('input.from'), to = el.querySelector('input.to');
      return { from: f.dataset.value, to: to.dataset.value, apart: at(to) - at(f) > 0, joined: el.querySelector('.prp-period-range').classList.contains('joined') };
    });
    await page.goto(`${BASE}/q/volatility`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#rows tr', { timeout: 20000 });
    assert.deepEqual(await handles(), { from: a, to: b, apart: true, joined: false });
    assert.equal((await page.locator('#day-lbl').textContent()).trim(), 'Period');
    assert.match(await page.locator('#daylabel').innerText(), /^\d+(?: \w+(?: \d{4})?)? ?– ?\d+ \w+ \d{4}$/);
    assert.match(await page.locator('#maptitle').innerText(), /^Mean GVI · \d+(?: \w+(?: \d{4})?)? ?– ?\d+ \w+ \d{4}$/);
    assert.equal(await page.evaluate(() => location.hash), '');
    // The start moved onto the end: the latest day alone, named in the address, which opens it alone again.
    await page.locator('#day-from').focus();
    await page.keyboard.press('End');
    assert.equal((await page.locator('#day-lbl').textContent()).trim(), 'Day');
    assert.equal(await page.evaluate(() => location.hash), `#day=${b}`);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#rows tr', { timeout: 20000 });
    assert.deepEqual(await handles(), { from: b, to: b, apart: false, joined: true });
    // Back to two days: the start written as from=, the latest day left out, as before.
    await page.locator('#day-from').focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.evaluate(() => location.hash), `#from=${a}`);
    // A country's page opened with no day shows the period too.
    await page.goto(`${BASE}/q/volatility#country=UKR`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#profile .stat', { timeout: 20000 });
    assert.match(await page.locator('#profile .ptitle .sub').innerText(), /^Over /);
    assert.match(await page.locator('#profile').innerText(), /mean gvi/i);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// The strategist's review of 15 November 2026: Myanmar, at war, was never scored (GDELT locates 3 to 23 reports a day
// there, under the 25 a score needs), and the page did not say so beside its figures. A country not scored on the day
// shown now says plainly why, with its counts and how many days it was scored; the Method tab says how each share is
// shrunk before it is ranked; and the countries National Analysis does not list (Taiwan, Kosovo, Western Sahara, the
// Falklands) are drawn with their data rather than as "no data".
test('page: a country not scored says plainly why, the method names the shrinkage, and every country with data is on the map', pageTest, async () => {
  const v = read('index.json'), never = Object.entries(v.countries).find(([, c]) => c.latest?.coverage === 'insufficient' && c.latest.counts.conflict > 0 && c.days.every(r => r[1] == null));
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${BASE}/q/volatility#country=${never[0]}&day=${v.latest}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#profile .stat', { timeout: 20000 });
    const note = await page.locator('#pf-unscored').innerText();
    assert.match(note, new RegExp(`^Not scored on ${v.latest}\\. Too few events or sources: \\d+ events? from \\d+ sources?, and a score needs 25 from 5\\. `));
    assert.match(note, new RegExp(`scored on 0 of the ${never[1].days.length} days`));
    await page.click('#tabbtn-method');
    assert.match(await page.locator('#methodtext').innerText(), /each percentile is then shrunk toward 50, the middle, by events\/\(events\+75\)/);
    assert.match(await page.locator('#methodtext').innerText(), /fixed thresholds on a scale where the average country-day scores about 50 \(\d+\.\d on \d{4}-\d\d-\d\d\)/);
    // Taiwan has scores, and its shape (ISO 3166 numeric 158) is coloured, not left as "no data".
    const fills = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#map path.land')].map(p => [p.__data__.id ?? p.__data__.properties.name, p.style.fill])));
    assert.notEqual(fills['158'], 'var(--prp-map-nodata)', 'Taiwan');
    assert.notEqual(fills.Kosovo, 'var(--prp-map-nodata)', 'Kosovo');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// The second review of 15 November 2026: on 14 November Ukraine's conflict component read below those of peaceful
// countries (its news that day was mostly of peace talks), and the page did not say that a country at war can read so.
// A country in which UCDP records fighting, as part of a war of 1,000 battle deaths or more, says so beside a conflict
// component that is not high; a country with none says nothing of it.
// Refresh pins 2 (28 November 2026): the conflict components are GDELT's of the latest day, read again every night
// (volatility-refresh), and this test runs only in the deploy; a day on which every country at war reads 70 or more
// leaves no country to check the note on, so that part says so (a skip) instead of stopping the site. The country at
// peace is checked every day.
test('page: a country at war whose conflict component is not high says plainly that it is at war', pageTest, async t => {
  const v = read('index.json'), brief = JSON.parse(readFileSync(new URL('../national/data/brief.json', import.meta.url), 'utf8'));
  const wars = new Map(brief.countries.map(c => [c.iso3, (c.wars || []).filter(w => w.deaths >= 1000 && !w.id.startsWith('other-') && !/worldwide/i.test(w.name))]));
  const day = v.latest, conflict = iso => v.countries[iso]?.days.find(r => r[0] === day)?.[2]?.[0];
  // A country at war with a conflict component under 70 on the latest day (Ukraine on 14 November), and one at peace.
  const war = ['UKR', ...Object.keys(v.countries)].find(iso => wars.get(iso)?.length && conflict(iso) != null && conflict(iso) < 70);
  const peace = ['DNK', ...Object.keys(v.countries)].find(iso => wars.has(iso) && !wars.get(iso).length && conflict(iso) != null);
  assert.ok(peace, `a country at peace (${peace}) on ${day}`);
  assert.ok([...wars.values()].some(w => w.length), 'National Analysis\'s brief names countries at war');
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await t.test('a country at war whose conflict component is under 70 says it is at war', async st => {
      if (!war) { st.skip(`no country at war reads a conflict component under 70 on ${day}: no note to check`); return; }
      await page.goto(`${BASE}/q/volatility#country=${war}&day=${day}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#profile .stat', { timeout: 20000 });
      const note = await page.locator('#pf-war').innerText();
      assert.match(note, new RegExp(`^Conflict & security reads ${Math.round(conflict(war))}, but it measures the share of .+ news coverage that reports fighting, not the fighting itself\\. UCDP records fighting in`));
      for (const w of wars.get(war)) assert.ok(note.includes(w.name) && note.includes(w.deaths.toLocaleString('en-GB')), w.name);
    });
    await page.goto(`${BASE}/q/volatility#country=${peace}&day=${day}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(name => document.querySelector('#profile h2')?.textContent === name, v.countries[peace].name, { timeout: 20000 });
    assert.equal(await page.locator('#pf-war').count(), 0, peace);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

/* ---- its summary (integration/scripts/heads.mjs), written by the build with the store and committed with it; checked
   here too, so a refresh never commits one out of step. */
import { checkHeads as checkSummaries } from '../integration/scripts/heads.mjs';
test('index.head.json (the Dashboard\'s movers) is in step with its store (integration/scripts/heads.mjs)', () => {
  assert.deepEqual(checkSummaries('volatility/data/index.json'), [], 'run node integration/scripts/heads.mjs volatility/data/index.json');
});

/* ---- one country by its address: the Dashboard's "Geopolitical change" lines open #country=<ISO3> (13 November 2026) */
test('page: #country= opens that country\'s profile; a code the index does not hold shows the map and a plain note', pageTest, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const head = JSON.parse(readFileSync(new URL('../volatility/data/index.head.json', import.meta.url), 'utf8'));
    const iso3 = head.movers.records[0].iso3;
    await page.goto(`${BASE}/q/volatility#country=${iso3}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#profile .stat', { timeout: 20000 });
    assert.equal(await page.locator('#tabbtn-profile').getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#gone').isHidden(), true);
    await page.goto(`${BASE}/q/volatility#country=XXA`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#gone:not([hidden])', { timeout: 20000 });
    assert.equal(await page.locator('#gone').innerText(), 'No scores for XXA in the index, so the map is shown instead.');
    assert.equal(await page.locator('#tabbtn-map').getAttribute('aria-selected'), 'true');
    await page.click('#tabbtn-method');
    assert.equal(await page.locator('#gone').isHidden(), true, 'moving on hides the note');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// Review of 12 November 2026: the page stated a 90-day baseline while its history was 47 days. Beside the baseline it
// now says how many of the 90 days are stored for the day shown, from the index's own days. The index here is the
// committed one cut to its first 47 days, and grown to 100 (its first day's row copied to earlier dates), so the test
// depends on neither the clock nor the store's real times.
test('page: beside the 90-day baseline, how many days of history the day shown has, and what that means', pageTest, async () => {
  const real = read('index.json'), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const words = d => { const [y, m, dd] = d.split('-'); return `${+dd} ${MON[m - 1]} ${y}`; }, extra = Math.max(0, 100 - real.global.length);
  const cut = n => { const g = real.global.slice(0, n), last = g.at(-1)[0];
    return { ...real, latest: last, global: g, countries: Object.fromEntries(Object.entries(real.countries).map(([k, c]) => [k, { ...c, days: c.days.filter(r => r[0] <= last) }])) }; };
  const grown = { ...real, global: [...Array.from({ length: extra }, (_, k) => [addDays(real.global[0][0], k - extra), ...real.global[0].slice(1)]), ...real.global] };
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    let index = null;
    await page.route('**/volatility/data/index.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(index) }));
    const note = async (data, hash = '') => {
      index = data;
      await page.goto(`${BASE}/q/volatility${hash}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#baseline-note:not([hidden])', { timeout: 20000 });
      return page.locator('#baseline-note').innerText();
    };
    const short = await note(cut(47));
    assert.ok(short.startsWith(`History so far: 47 of the 90 days for ${words(real.global[46][0])}, from ${words(real.global[0][0])}.`), short);
    assert.match(short, /a component at 100 is the most intense country-day of those 47 days, not of 90/);
    await page.click('#tabbtn-method');
    assert.match(await page.locator('#methodtext').innerText(), /History so far: 47 of the 90 days/);
    const earlier = await note(cut(47), `#day=${real.global[19][0]}`);
    assert.match(earlier, /^History so far: 20 of the 90 days/, 'the day shown, not the latest');
    // The second reader (14 November 2026): on the first days the note was "of those 1 days", though no country is
    // scored until the baseline has 7 days (gvi.mjs MIN_BASELINE; in November 2026 the index's first six days had no
    // global mean). The note counts the days stored in the cut index, so it holds after old days are pruned too.
    const first = words(real.global[0][0]);
    assert.equal(await note(cut(47), `#day=${real.global[0][0]}`), `History so far: 1 day of the 90 for ${first}, from ${first}. The baseline needs 7 days, so no country is scored on ${first}.`);
    assert.match(await note(cut(47), `#day=${real.global[5][0]}`), /^History so far: 6 days of the 90 for .*The baseline needs 7 days, so no country is scored on /);
    assert.match(await note(cut(47), `#day=${real.global[6][0]}`), /^History so far: 7 of the 90 days for .* a component at 100 is the most intense country-day of those 7 days, not of 90\.$/);
    assert.equal(await note(grown), `The baseline for ${words(real.global.at(-1)[0])} holds all 90 days.`);
    // The Codex review of U (X2): once the index is cut at 365 days (gvi.mjs), its first days were ranked against days
    // it no longer holds, so the note gives no count for them; a day whose 90 lie inside the kept days still has one.
    const kept = 365, start = real.global[0][0], last365 = addDays(start, kept - 1);
    const year = { ...real, latest: last365, global: Array.from({ length: kept }, (_, k) => [addDays(start, k), ...real.global[0].slice(1)]),
      countries: Object.fromEntries(Object.entries(real.countries).map(([k, c]) => [k, { ...c, days: c.days.filter(r => r[0] <= last365) }])) };
    // A hash alone does not reload the page, so the year's index is loaded first (its latest day holds all 90).
    assert.equal(await note(year), `The baseline for ${words(last365)} holds all 90 days.`);
    assert.equal(await note(year, `#day=${start}`), `The baseline for ${first} reaches back before the 365 days kept here, so how many of its 90 days were stored is not shown.`);
    assert.equal(await note(year, `#day=${addDays(start, 89)}`), `The baseline for ${words(addDays(start, 89))} holds all 90 days.`);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// MP-12 (Jude, 17 November 2026): the three movement buttons (a slider of days: "Single Day"), on the label's line.
import { movementCheck } from './tools/movement.mjs';
test('page: the movement buttons: Move Together moves both days with the span kept, Single Day shows one day, the address keeps it', pageTest, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // With no day the page opens on its last two days, as before.
  const { s0 } = await movementCheck(page, {
    url: '/q/volatility.html', from: '#day-from', to: '#day', single: 'Single Day',
    ready: p => p.waitForFunction(() => document.querySelector('#day')?.dataset.value && /\d/.test(document.querySelector('#daylabel')?.textContent || ''), null, { timeout: 30000 }),
    readout: p => p.locator('#daylabel').innerText(),
    one: (text, s) => text === s.to,
  });
  assert.equal(s0.j - s0.i, 1, 'opens on its last two days, as before');
  const box = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return { moves: r('.prp-period-moves'), track: r('#days .prp-period-track') }; });
  assert.ok(box.moves.bottom <= box.track.top, 'the buttons sit on the label\'s line, above the track\'s own row');
  // They stay put while the label's text changes width (a period, then one day).
  const left = () => page.evaluate(() => document.querySelector('.prp-period-moves').getBoundingClientRect().left);
  const before = await left();
  await page.locator('[data-move="single"]').click();
  await page.waitForFunction(() => /move=single/.test(location.hash), null, { timeout: 10000 });
  assert.equal(await left(), before, 'the movement buttons do not move when the label changes');
  assert.deepEqual(errors, []);
});

// Before the page's data arrives the control has no days, so the third button's name is not yet known ("Single Year"
// would be false here) and a movement chosen then was lost when the page read its address. The buttons keep their
// place and cannot be seen or pressed until the days are there (20 November 2026).
test('page: while the data is on its way the movement buttons keep their place unseen; with the days they read Single Day', pageTest, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let release; const held = new Promise(r => { release = r; });
  await page.route('**/volatility/data/index.json*', async route => { await held; await route.continue(); });
  await page.goto(`${BASE}/q/volatility.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.prp-period-moves', { state: 'attached', timeout: 20000 });
  const box = () => page.evaluate(() => { const b = document.querySelector('.prp-period-moves'), r = b.getBoundingClientRect(); return { seen: getComputedStyle(b).visibility, w: Math.round(r.width), h: Math.round(r.height) }; });
  const waiting = await box();
  assert.equal(waiting.seen, 'hidden', 'not seen while the page has no days');
  assert.ok(waiting.w > 40 && waiting.h > 10, `their place is kept (${waiting.w} × ${waiting.h})`);
  assert.equal(await page.locator('[data-move="single"]').isVisible(), false);
  release();
  await page.waitForSelector('#rows tr', { timeout: 30000 });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.prp-period-moves')).visibility === 'visible', null, { timeout: 10000 });
  const shown = await box();
  assert.deepEqual([shown.w, shown.h], [waiting.w, waiting.h], 'the same place as while waiting');
  assert.equal(await page.locator('[data-move="single"]').getAttribute('aria-label'), 'Single Day');
  assert.equal(await page.locator('[data-move="independent"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(errors, []);
});

// front-pages-54 (ChatGPT's review, confirmed 25 November 2026): over a period shorter than two weeks derive() takes
// the mean of the period's second half minus its first half's, not of its last week minus its first week's, so the
// three places that name the change (the measure over a period, the ranking's note and the country page) say so.
const HALVES = 'the halves, when shorter than two weeks';
// For an odd number of days under 14, wk = floor(n / 2), so the middle day is in neither half.
const ODD = 'leaving out the middle day when the days are odd in number';
test('logic: the change over a period says it compares the halves when the period is shorter than two weeks', () => {
  const html = readFileSync(new URL('../q/volatility.html', import.meta.url), 'utf8');
  assert.ok(html.includes('const wk = n >= 14 ? 7 : Math.max(1, Math.floor(n / 2))'), 'the code still takes the halves under 14 days');
  assert.ok(html.includes(`span: 'Change over the period (last week vs first; ${HALVES})'`), 'the measure over a period');
  assert.ok(html.includes(`the change from the first week to the last (Δ; ${HALVES}, ${ODD})`), 'the ranking\'s note, which also says the middle day of an odd number is left out');
  assert.ok(html.includes(`'last week vs first; ${HALVES}'`), 'the country page');
  assert.doesNotMatch(html, /\(last week vs first\)'|first week to the last \(Δ\)|'last week vs first'\]/, 'no place names the weeks alone');
  // The movers' empty state over a period: derive() needs a score in the first and last weeks (or halves), not days.
  assert.ok(html.includes(`'Needs scores in the first and last weeks of the period (its halves, when shorter than two weeks).'`), 'the movers\' empty state over a period');
  assert.ok(!html.includes('Needs scores in the first and last days of the period.'), 'the movers\' empty state no longer names days');
});

test('page: over a two-day period the change is named as the halves\' in the ranking, the measure and the country page', pageTest, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // With no day the page opens on its last two days: a period of two days, so its halves are its two days.
  await page.goto(`${BASE}/q/volatility.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#rows tr', { timeout: 30000 });
  assert.match(await page.locator('#rank-note').innerText(), new RegExp(`the change from the first week to the last \\(Δ; ${HALVES}, ${ODD}\\)`));
  assert.equal((await page.locator('#metric option[value="change7"]').textContent()).trim(), `Change over the period (last week vs first; ${HALVES})`);
  await page.goto(`${BASE}/q/volatility.html#country=UKR`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#profile .stat', { timeout: 30000 });
  const stat = page.locator('#profile .stat', { hasText: 'Change over the period' });
  assert.equal((await stat.locator('small').innerText()).trim(), `last week vs first; ${HALVES}`);
  // The longer name still fits a phone: coloured by the change, the page does not scroll sideways.
  const phone = await browser.newPage({ viewport: { width: 375, height: 812 } });
  phone.on('pageerror', e => errors.push(e.message));
  await phone.goto(`${BASE}/q/volatility.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await phone.waitForSelector('#rows tr', { timeout: 30000 });
  await phone.locator('#metric').selectOption('change7');
  const wide = await phone.evaluate(() => ({ page: document.documentElement.scrollWidth, view: document.documentElement.clientWidth, select: Math.round(document.querySelector('#metric').getBoundingClientRect().right) }));
  assert.ok(wide.page <= wide.view && wide.select <= wide.view, `no sideways scroll on a phone (${JSON.stringify(wide)})`);
  await phone.close();
  assert.deepEqual(errors, []);
});
