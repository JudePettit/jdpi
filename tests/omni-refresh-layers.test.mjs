// Three Omni-Map layers rebuilt by the refresh that writes their store (4 December 2026). Until then each was rebuilt only
// by hand, and on 4 December 2026 each lagged its store: the Volatility layer (gvi) stopped at 20 November while
// volatility/data/index.json held 3 December; the calendars' layer (calendar-events) was built on 21 November while
// calendar-refresh.yml rebuilds the calendars every morning; the UCDP layer's Realtime year (ucdp-events) was built on
// 20 November and the Realtime Battlefield's file on 27 November.
//  - (i) Each refresh that writes a store runs the layer's builder after the step that writes the store and before the
//    deploy's unit list and the commit, tests the layer, and commits the layer's folder, omni/data/layers.json and
//    omni/data/layers.head.json with the store; the three refresh jobs share one concurrency group, so that two of them
//    never both change the catalogue's `generated` line from the same commit (the later push could not be rebased):
//      volatility-refresh.yml   volatility/data/kept      → omni/scripts/build-gvi.mjs
//      calendar-refresh.yml     calendar/data             → omni/scripts/build-calendar-layer.mjs
//      battlefield-refresh.yml  battlefield/data/realtime → omni/scripts/build-ucdp-events.mjs --realtime-only
//  - (ii) Layer and store in step, on the committed files: each layer holds what its builder's own functions make from
//    its store as it stands, stamps ("built", the calendars' "calendarsBuilt") left out. A layer left behind its store
//    fails here, with the command that brings it back in step: on a computer, on a push (ci.yml), a pull request or a
//    run by hand, and in the refresh that rebuilds that layer (its "Test the new layer" step names it in
//    PRP_REFRESH_LAYER). A timed run on GitHub (GITHUB_EVENT_NAME schedule: any other refresh, its deploy, the freshness
//    check) only warns of it and skips the check, so that a store changed by hand without its layer cannot hold back
//    every other refresh and deploy until the store's own refresh comes round (up to a week for battlefield-refresh.yml).
// Nothing here reads a clock, the network or UCDP's GED zip: the builders' functions are called in memory on the files
// committed, and the workflows are read with tests/tools/yaml.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './tools/yaml.mjs';
import { yearFile as gviYearFile } from '../omni/scripts/build-gvi.mjs';
import { decadeFile } from '../omni/scripts/build-calendar-layer.mjs';
import { realtimeDoc, layerResolver } from '../omni/scripts/build-ucdp-events.mjs';
import { isoResolver, neCountries } from '../omni/scripts/country-names.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const text = f => readFileSync(join(ROOT, f), 'utf8');
const json = f => JSON.parse(text(f));
const sha = f => createHash('sha256').update(readFileSync(join(ROOT, f))).digest('hex');
const isCommit = s => s.uses === './.github/actions/commit-data';
const runs = s => String(s.run || '');
const entryOf = id => json('omni/data/layers.json').layers.find(l => l.id === id);
// A file of a layer without its stamps.
const unstamped = (doc, keys = ['built']) => { const o = { ...doc }; for (const k of keys) delete o[k]; return o; };
// The two are the same, or the message names the keys that differ (a whole year's rows would bury the reason).
function same(held, made, what) {
  const keys = [...new Set([...Object.keys(held), ...Object.keys(made)])].filter(k => JSON.stringify(held[k]) !== JSON.stringify(made[k]));
  const show = k => { const a = JSON.stringify(held[k]) ?? 'nothing', b = JSON.stringify(made[k]) ?? 'nothing'; return a.length + b.length < 200 ? `${k}: ${a}, the builder makes ${b}` : `${k} (${a.length} characters, the builder makes ${b.length})`; };
  assert.deepEqual(keys, [], `${what}; it differs in ${keys.map(show).join('; ')}`);
  assert.deepEqual(held, made, what);
}

const REFRESHES = [
  { workflow: 'volatility-refresh.yml', layer: 'gvi', store: /^node volatility\/scripts\/ingest\.mjs\b/, builder: /^node omni\/scripts\/build-gvi\.mjs$/, mend: 'node omni/scripts/build-gvi.mjs', folder: 'omni/data/layers/gvi', storeDir: 'volatility/data/kept', storePath: 'volatility/data/kept/2026.json' },
  { workflow: 'calendar-refresh.yml', layer: 'calendar-events', store: /^node calendar\/scripts\/(build-events|enrich-summaries)\.mjs\b/, builder: /^node omni\/scripts\/build-calendar-layer\.mjs$/, mend: 'node omni/scripts/build-calendar-layer.mjs', folder: 'omni/data/layers/calendar', storeDir: 'calendar/data', storePath: 'calendar/data/2020s.json' },
  { workflow: 'battlefield-refresh.yml', layer: 'ucdp-events', store: /^node battlefield\/scripts\/fetch-latest\.mjs\b/, builder: /^node omni\/scripts\/build-ucdp-events\.mjs --realtime-only$/, mend: 'node omni/scripts/build-ucdp-events.mjs --realtime-only', folder: 'omni/data/layers/ucdp-events', storeDir: 'battlefield/data/realtime.json', storePath: 'battlefield/data/realtime.json' },
];

/** A test of (ii): a layer and its store in step. When they are not, the failure says how to mend it; a timed run on
    GitHub that is not the layer's own refresh warns of it (a GitHub annotation) and skips instead (see the top). */
function inStep(id, check) {
  const r = REFRESHES.find(x => x.layer === id);
  return t => {
    try { check(); } catch (e) {
      const how = `The layer ${id} lags ${r.storeDir}: run "${r.mend}" and commit ${r.folder}, omni/data/layers.json and omni/data/layers.head.json with the store (${r.workflow} does so on each of its runs).`;
      if (process.env.GITHUB_EVENT_NAME === 'schedule' && process.env.PRP_REFRESH_LAYER !== id) {
        console.log(`::warning title=${id} lags its store::${String(e.message).split('\n')[0]} ${how}`);
        t.skip(`a timed run is not stopped by it: ${how}`);
        return;
      }
      // The reporter prints the stack, written when the error was made: the mend goes into both.
      const first = String(e.message);
      e.message = `${first}\n${how}`;
      if (typeof e.stack === 'string') e.stack = e.stack.replace(first, () => e.message);
      throw e;
    }
  };
}

for (const r of REFRESHES) {
  test(`(i) ${r.workflow} rebuilds ${r.folder} after its store, tests it, and commits it with the store`, () => {
    const job = parseYaml(text(`.github/workflows/${r.workflow}`)).jobs.refresh, steps = job.steps;
    // The three rewrite omni/data/layers.json's `generated` line: their refresh jobs queue, so none rebases onto another's.
    assert.deepEqual(job.concurrency, { group: 'omni-layers-catalogue', 'cancel-in-progress': false }, `${r.workflow}: its refresh job waits for the others that write the catalogue`);
    const last = re => steps.map((s, i) => (re.test(runs(s).trim()) ? i : -1)).filter(i => i >= 0).at(-1) ?? -1;
    const store = last(r.store), builder = last(r.builder), commit = steps.findIndex(isCommit);
    const unit = steps.findIndex(s => runs(s).trim() === 'node tests/tools/run.mjs unit');
    assert.ok(store >= 0, `${r.workflow} writes its store`);
    assert.equal(steps.filter(s => r.builder.test(runs(s).trim())).length, 1, `${r.workflow} runs the layer's builder once`);
    assert.ok(store < builder, `${r.workflow}: the layer is rebuilt after the store is written`);
    assert.ok(builder < unit && unit < commit, `${r.workflow}: the layer is rebuilt before the deploy's unit list and the commit`);
    // Always, and a failure stops the job: nothing is committed with a layer its builder could not make.
    assert.equal(steps[builder].if, undefined, `${r.workflow}: the builder runs on no condition`);
    assert.equal(steps[builder]['continue-on-error'], undefined, `${r.workflow}: a failed build stops the job`);
    // The layer's own checks run on it before the unit list, with the deploy's settings (as standins-refresh.yml does).
    const t = steps.findIndex((s, i) => i > builder && i < unit && /tests\/omni-data\.test\.mjs/.test(runs(s)) && /tests\/omni-layers\.test\.mjs/.test(runs(s)) && /tests\/omni-refresh-layers\.test\.mjs/.test(runs(s)));
    assert.ok(t > builder, `${r.workflow}: the new layer is tested before the unit list`);
    assert.deepEqual([steps[t].env?.PRP_PAGES, steps[t].env?.PRP_CPU_LIMIT_MS], ['0', '80'], `${r.workflow}: with the deploy's settings`);
    // and holds its own layer to the in-step check (ii), which a timed run only warns of for the other layers.
    assert.equal(steps[t].env?.PRP_REFRESH_LAYER, r.layer, `${r.workflow}: the layer test names ${r.layer} in PRP_REFRESH_LAYER`);
    // The commit holds the store, the layer's whole folder (a new year's file too) and the catalogue with its head.
    const paths = String(steps[commit].with.paths).split(/\s+/).filter(Boolean);
    const covered = f => paths.some(p => f === p || f.startsWith(p.replace(/\/$/, '') + '/'));
    for (const f of [r.storePath, `${r.folder}/index.json`, `${r.folder}/a-new-file.json`, 'omni/data/layers.json', 'omni/data/layers.head.json'])
      assert.ok(covered(f), `${r.workflow} commits ${f} (its paths: ${paths.join(' ')})`);
    // No step between the build and the commit puts the layer or the catalogue back.
    for (const s of steps.slice(builder + 1, commit)) assert.ok(!/git (checkout|clean)[^\n]*omni/.test(runs(s)), `${r.workflow}, "${s.name}": it leaves the layer as built`);
  });
}

test('(i) every refresh that commits the layer catalogue waits in one queue and checks out the branch by name', () => {
  // Each rewrites the `generated` line of omni/data/layers.json and its head. Two side by side could not be rebased and the
  // later refresh would be dropped (commit-data), so their jobs queue. A queue alone is not enough: a checkout without
  // `ref` takes the commit the run was triggered on, so a job that had waited would still build on the old catalogue.
  const dir = '.github/workflows';
  const writers = [];
  for (const f of readdirSync(join(ROOT, dir)).filter(n => n.endsWith('.yml')).sort()) {
    const doc = parseYaml(text(`${dir}/${f}`));
    for (const [name, job] of Object.entries(doc.jobs || {})) {
      const commits = (job.steps || []).filter(isCommit).some(s => String(s.with?.paths).split(/\s+/).includes('omni/data/layers.json'));
      if (!commits) continue;
      writers.push(f);
      assert.deepEqual(job.concurrency, { group: 'omni-layers-catalogue', 'cancel-in-progress': false }, `${f}, job ${name}: it waits for the others that write the catalogue`);
      const first = job.steps[0];
      assert.equal(first.uses, 'actions/checkout@v4', `${f}, job ${name}: its first step checks the repository out`);
      assert.equal(first.with?.repository, undefined, `${f}, job ${name}: the first checkout is of this repository`);
      assert.equal(first.with?.ref, '${{ github.ref_name }}', `${f}, job ${name}: the checkout names the branch, so a job that waited builds on main as it stands`);
    }
  }
  assert.deepEqual(writers, ['battlefield-refresh.yml', 'calendar-refresh.yml', 'progress-refresh.yml', 'standins-refresh.yml', 'volatility-refresh.yml'], 'the refreshes that commit omni/data/layers.json');
});

test('(i) the full UCDP build and --realtime-only make the Realtime year with the same function', () => {
  // So the two cannot drift: realtimeDoc is the only maker of a candidate year's file, in both paths.
  const src = text('omni/scripts/build-ucdp-events.mjs');
  const body = name => src.slice(src.indexOf(`function ${name}(`), src.indexOf('\n}\n', src.indexOf(`function ${name}(`)));
  for (const fn of ['main', 'realtimeOnly']) assert.match(body(fn), /realtimeDoc\(rt, \{ resolveName/, `${fn} makes the Realtime year with realtimeDoc`);
  assert.doesNotMatch(body('main'), /candidateYear\(/, 'the full build makes no candidate year of its own');
  assert.doesNotMatch(body('realtimeOnly'), /candidateYear\(|arg\('--file'\)|unzipFirst/, '--realtime-only reads no zip');
});

test('(ii) the Volatility layer holds every day the kept files hold, to the last', inStep('gvi', () => {
  const kept = readdirSync(join(ROOT, 'volatility/data/kept')).filter(f => /^\d{4}\.json$/.test(f)).sort();
  assert.ok(kept.length, 'there are kept days');
  const made = kept.map(f => ({ f, doc: gviYearFile(+f.slice(0, 4), json(`volatility/data/kept/${f}`)) })).filter(m => m.doc.days.length);
  const days = made.flatMap(m => m.doc.days);
  const lastDay = days.at(-1), index = json('omni/data/layers/gvi/index.json'), entry = entryOf('gvi');
  assert.equal(index.last, lastDay, `the layer's last day is the last day the kept files hold (${lastDay})`);
  assert.equal(entry.time.last, lastDay, 'the catalogue names the same last day');
  assert.equal(entry.time.first, days[0]);
  for (const { f, doc } of made) same(unstamped(json(`omni/data/layers/gvi/${f}`)), unstamped(doc), `omni/data/layers/gvi/${f} holds what build-gvi.mjs makes from volatility/data/kept/${f}`);
  for (const f of index.files) assert.equal(f.sha256, sha(`omni/data/layers/gvi/${f.file}`), `the index lists gvi/${f.file} as it stands`);
  assert.equal(entry.built, index.built, 'the catalogue names the layer’s own build');
}));

test('(ii) the calendars’ layer holds what its builder makes from calendar/data as it stands', inStep('calendar-events', () => {
  const isoOf = isoResolver(neCountries(ROOT));
  const decades = readdirSync(join(ROOT, 'calendar/data')).filter(f => /^\d{4}s\.json$/.test(f)).sort();
  const index = json('omni/data/layers/calendar/index.json');
  assert.deepEqual(index.files.map(f => f.file), decades, 'one file of the layer for each decade of the calendars');
  const out = { archigos: 0, atlas: 0 }, years = [];
  for (const f of decades) {
    const doc = json(`calendar/data/${f}`);
    assert.equal(typeof doc.generated, 'string', `calendar/data/${f} is stamped, so no clock stands in for its day`);
    const made = decadeFile(f, doc, { isoOf, now: null });
    const file = `omni/data/layers/calendar/${f}`, held = json(file);
    same(unstamped(held, ['built', 'calendarsBuilt']), unstamped(made.body, ['built', 'calendarsBuilt']), `${file} holds what build-calendar-layer.mjs makes from calendar/data/${f}`);
    assert.ok(typeof held.calendarsBuilt === 'string' && held.calendarsBuilt <= doc.generated, `${file} names a build of the calendars no later than theirs`);
    for (const k of Object.keys(out)) out[k] += made.out[k];
    years.push(...made.body.rows.map(r => r.sortYear));
  }
  for (const f of index.files) assert.equal(f.sha256, sha(`omni/data/layers/calendar/${f.file}`), `the index lists calendar/${f.file} as it stands`);
  const entry = entryOf('calendar-events');
  assert.deepEqual(entry.leftOut, out, 'the catalogue counts the events left out of the calendars as they stand');
  assert.deepEqual([entry.time.from, entry.time.to], [Math.min(...years), Math.max(...years)]);
  assert.equal(entry.built, index.built, 'the catalogue names the layer’s own build');
}));

test('(ii) the UCDP layer’s Realtime year holds what its builder makes from battlefield/data/realtime.json as it stands', inStep('ucdp-events', () => {
  const rt = json('battlefield/data/realtime.json'), index = json('omni/data/layers/ucdp-events/index.json');
  const gedLast = Math.max(...index.files.filter(f => f.status === 'recorded').map(f => f.year));
  if (!(rt.year > gedLast)) {
    // GED's yearly release records the Realtime file's year: the layer holds it as recorded, and no candidate year for it.
    assert.equal(index.files.find(f => f.year === rt.year)?.status, 'recorded', `GED records ${rt.year}`);
    return;
  }
  const made = realtimeDoc(rt, { resolveName: layerResolver(ROOT) }), file = `omni/data/layers/ucdp-events/${rt.year}.json`;
  same(unstamped(json(file)), unstamped(made), `${file} holds what build-ucdp-events.mjs makes from battlefield/data/realtime.json (${rt.version})`);
  const line = index.files.find(f => f.year === rt.year);
  assert.equal(line?.status, 'candidate');
  assert.equal(line.sha256, sha(file), `the index lists ${rt.year}.json as it stands`);
  assert.deepEqual(line.months, [made.months[0], made.months.at(-1)]);
  const entry = entryOf('ucdp-events');
  assert.equal(entry.time.to, rt.year);
  assert.equal(entry.time.last, `${rt.year}-${String(made.months.at(-1)).padStart(2, '0')}`, 'the catalogue’s last month is the Realtime file’s last');
  assert.ok(entry.method.includes(rt.version), `the catalogue names the candidate release ${rt.version}`);
  assert.equal(entry.built, index.built, 'the catalogue names the layer’s own build');
}));
