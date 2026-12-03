// The refresh jobs leave the site whole (the part "refresh-jobs" of 28 November 2026).
//  - (A) progress-refresh.yml rebuilds the Invention Timeline's events (science/progress/data/events.json) each month,
//    and with them the Omni-Map's breakthroughs layer made from them (omni/scripts/build-breakthroughs.mjs), tests the
//    layer before the commit and commits everything that build writes. Until 28 November 2026 the job rebuilt the
//    events alone, so after each refresh the map showed the timeline of the month before.
//  - (B) Nine refresh jobs run the deploy's unit and data tests (node tests/tools/run.mjs unit, with the deploy's
//    settings) on what they would commit, just before the commit, so that a test elsewhere in package.json's list that
//    the new data breaks stops that refresh, not every deploy after it. The other six were left as they were, for the
//    reasons recorded in the notes of that part (traders commits twice; briefing and briefings would lose stories that
//    roll off the feeds while held; daily-synopsis never builds a day late; sanctions and rsp have no reader outside
//    their own test step).
//  - (C) Since 29 November 2026: every workflow step that runs a timed test sets the deploy's CPU allowance, and every
//    test file in tests/ is on package.json's list, which the deploy and those nine refreshes run.
//  - (D) Since 3 December 2026: a refresh commits, or puts back, every tracked file its builders write. The War Focus
//    refresh of 2 December 2026 (run 46812562761) rebuilt the Master Index's War Focus lines, whose build added the 37
//    Wikipedia summaries it fetched to lake/scripts/summary-cache.json; that file was not in the job's paths, so the
//    commit step's git pull --rebase refused five times ("You have unstaged changes") and the month's refresh was
//    dropped. The commit step now stops at once and names such a file.
// No test here pins what a live source says: the first two compare files that the same job writes with each other, the
// rest read the workflows, the names and text of the test files, and package.json, and (D) runs the commit step's own
// script against two throwaway git repositories in a temporary folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './tools/yaml.mjs';
import { breakthroughRows } from '../omni/scripts/build-breakthroughs.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = f => readFileSync(join(ROOT, f), 'utf8');
const workflow = f => parseYaml(read(`.github/workflows/${f}`));
const isCommit = s => s.uses === './.github/actions/commit-data';
// The job that commits, and its steps.
const committing = w => Object.values(w.jobs).find(j => (j.steps || []).some(isCommit)).steps;
const runs = s => String(s.run || '');

test('(A) the Invention Timeline refresh rebuilds the Omni-Map layer after the events, tests it, and commits it with them', () => {
  const steps = committing(workflow('progress-refresh.yml'));
  const at = re => steps.findIndex(s => re.test(runs(s)));
  const events = at(/node science\/scripts\/build-progress\.mjs --refresh/), layer = at(/node omni\/scripts\/build-breakthroughs\.mjs/);
  const commit = steps.findIndex(isCommit);
  assert.ok(events >= 0, 'the events are rebuilt');
  assert.ok(layer >= 0, 'the breakthroughs layer is rebuilt');
  assert.ok(events < layer && layer < commit, 'the layer is rebuilt after the events and before the commit');
  // What build-breakthroughs.mjs writes (its header, step 3), all in the one commit with the events.
  const paths = String(steps[commit].with.paths).split(/\s+/).filter(Boolean);
  const covered = f => paths.some(p => f === p || f.startsWith(p.replace(/\/$/, '') + '/'));
  for (const f of ['science/progress/data/events.json', 'omni/data/layers/breakthroughs/events.json', 'omni/data/layers.json',
    'omni/data/layers.head.json', 'integration/sources.json'])
    assert.ok(covered(f), `${f} is committed by the refresh`);
  // The layer's tests run on the rebuilt layer, before the commit.
  for (const t of ['follow-invention-timeline', 'omni-layers', 'omni-history', 'omni-data', 'follow-refresh-jobs']) {
    const i = at(new RegExp(`tests/${t}\\.test\\.mjs`));
    assert.ok(layer < i && i < commit, `tests/${t}.test.mjs runs after the layer is rebuilt and before the commit`);
  }
  // As in the deploy (pages-deploy.yml): omni-data's frame test allows a runner 80 ms.
  const test = steps.find(s => /tests\/omni-data\.test\.mjs/.test(runs(s)));
  assert.deepEqual([test.env?.PRP_PAGES, test.env?.PRP_CPU_LIMIT_MS], ['0', '80']);
});

test('(A) the breakthroughs layer is made from the Invention Timeline’s events as they stand', () => {
  // The monthly refresh rebuilds both and commits them together, so the layer names the events file as it stands
  // (its `of`) and holds its rows; a refresh that rebuilt the events and not the layer fails here.
  const data = JSON.parse(read('science/progress/data/events.json'));
  const layer = JSON.parse(read('omni/data/layers/breakthroughs/events.json'));
  assert.equal(layer.of, data.generated, 'the layer is made from events.json as it stands');
  assert.deepEqual(layer.rows, breakthroughRows(data));
  // The layer catalogue lists it under the same build.
  const listed = (JSON.parse(read('omni/data/layers.json')).layers || []).find(l => l.id === 'breakthroughs');
  assert.ok(listed, 'the catalogue lists the breakthroughs layer');
  assert.equal(listed.built, layer.built, 'the catalogue names the layer’s own build');
});

// The jobs that test the deploy's unit list before their commit (both second readers said yes to each).
const GUARDED = ['battlefield-refresh.yml', 'calendar-refresh.yml', 'kino-refresh.yml', 'lake-refresh.yml', 'national-refresh.yml',
  'progress-refresh.yml', 'standins-refresh.yml', 'volatility-refresh.yml', 'warfocus-refresh.yml'];

test('(B) nine refreshes run the deploy’s unit list on what they would commit, just before the commit', () => {
  for (const f of GUARDED) {
    const w = workflow(f), steps = committing(w);
    const commit = steps.findIndex(isCommit), step = steps[commit - 1];
    assert.equal(runs(step).trim(), 'node tests/tools/run.mjs unit', `${f}: the step before the commit runs the unit list`);
    assert.deepEqual([step.env?.PRP_PAGES, step.env?.PRP_CPU_LIMIT_MS], ['0', '80'], `${f}: with the deploy's settings`);
    assert.equal(step.if, undefined, `${f}: always, not on a condition`);
    assert.equal(step['continue-on-error'], undefined, `${f}: a failure stops the job`);
    // Four files of the list (documentary, headlines, learning, platform) import playwright-core when they are read.
    assert.ok(steps.slice(0, commit - 1).some(s => /^npm ci\b/.test(runs(s).trim())), `${f}: npm ci runs before it`);
    // The job still commits once, and still deploys only through pages-deploy.yml.
    assert.equal(steps.filter(isCommit).length, 1, `${f}: one commit`);
    assert.equal(w.jobs.deploy?.uses, './.github/workflows/pages-deploy.yml', `${f}: deploys through pages-deploy.yml`);
  }
});

test('(B) the guarded step runs what the deploy runs, with the deploy’s CPU allowance', () => {
  const deploy = workflow('pages-deploy.yml');
  const steps = Object.values(deploy.jobs).flatMap(j => j.steps || []);
  const t = steps.find(s => runs(s).trim() === 'npm test');
  assert.ok(t, 'the deploy runs npm test');
  assert.equal(t.env?.PRP_CPU_LIMIT_MS, '80');
  // npm test and tests/tools/run.mjs read the same list: package.json's "test" script.
  const list = JSON.parse(read('package.json')).scripts.test.match(/tests\/\S+\.test\.mjs/g);
  assert.ok(list.length > 50, `${list.length} files in package.json's list`);
  assert.match(read('tests/tools/run.mjs'), /scripts\.test\.match\(/);
});

// Three test files time a piece of work against a limit they read from PRP_CPU_LIMIT_MS (40 ms where it is unset, which
// suits a desk machine, not a GitHub runner). Until 29 November 2026 standins-refresh.yml's own step ran
// tests/omni-data.test.mjs without it, where the deploy and progress-refresh.yml's like step allow 80 ms.
test('(C) every workflow step that runs a timed test gives it the deploy’s CPU allowance', () => {
  const timed = readdirSync(join(ROOT, 'tests')).filter(f => f.endsWith('.test.mjs') && /process\.env\.PRP_CPU_LIMIT_MS/.test(read(`tests/${f}`)));
  assert.ok(timed.includes('omni-data.test.mjs') && timed.includes('integration-hub.test.mjs'), `the timed tests: ${timed.join(', ')}`);
  const stepsOf = f => Object.values(workflow(f).jobs).flatMap(j => j.steps || []);
  const allowance = stepsOf('pages-deploy.yml').find(s => runs(s).trim() === 'npm test').env.PRP_CPU_LIMIT_MS;
  let seen = 0;
  for (const f of readdirSync(join(ROOT, '.github/workflows')).filter(f => f.endsWith('.yml'))) for (const s of stepsOf(f)) {
    // The whole list holds the timed tests; otherwise only a step that names one needs the allowance.
    const whole = runs(s).trim() === 'npm test' || /tests\/tools\/run\.mjs/.test(runs(s));
    const named = timed.filter(t => runs(s).includes(`tests/${t}`));
    if (!whole && !named.length) continue;
    seen++;
    assert.equal(s.env?.PRP_CPU_LIMIT_MS, allowance, `${f}, "${s.name}": it runs ${whole ? 'the whole list' : named.join(', ')}`);
  }
  assert.ok(seen > GUARDED.length, `${seen} steps checked: the deploy, the nine refreshes' unit lists and the steps that name a timed test`);
});

// The deploy (npm test) and the nine refreshes above (tests/tools/run.mjs) run package.json's "test" list and nothing
// else, so the refreshes cannot fall behind the deploy; but a test file left off that list would run in neither.
test('(C) every test file in tests/ is on package.json’s list, once', () => {
  const list = JSON.parse(read('package.json')).scripts.test.match(/tests\/\S+\.test\.mjs/g);
  const here = readdirSync(join(ROOT, 'tests')).filter(f => f.endsWith('.test.mjs')).map(f => `tests/${f}`);
  assert.deepEqual(here.filter(f => !list.includes(f)), [], 'test files that neither the deploy nor a refresh runs');
  assert.deepEqual(list.filter(f => !here.includes(f)), [], 'listed files that are not in tests/');
  assert.equal(new Set(list).size, list.length, 'no file is listed twice');
});

// The builders that write a tracked file outside the data folders their refreshes commit, and the source line that
// shows each write, so a builder that moves its file fails here rather than in a refresh.
const OWN_FILES = [
  { builder: 'lake/scripts/build.mjs', file: 'lake/scripts/summary-cache.json',
    writes: [/const cachePath = join\(here, 'summary-cache\.json'\)/, /else if \(fetchedNow\.size\) \{[^\n]*writeFileSync\(cachePath/] },
  { builder: 'calendar/scripts/enrich-summaries.mjs', file: 'calendar/scripts/summary-cache.json',
    writes: [/const CACHE = new URL\('\.\/summary-cache\.json', import\.meta\.url\)/, /writeFileSync\(CACHE, /] },
];

test('(D) a refresh that runs a builder commits the tracked file it writes beside the data, and puts it back with that data', () => {
  let seen = 0;
  for (const { builder, file, writes } of OWN_FILES) {
    for (const re of writes) assert.match(read(builder), re, `${builder} writes ${file}`);
    for (const f of readdirSync(join(ROOT, '.github/workflows')).filter(f => f.endsWith('.yml'))) {
      for (const [id, j] of Object.entries(workflow(f).jobs)) {
        const steps = j.steps || [];
        const commit = steps.findIndex(isCommit);
        const at = steps.findIndex(s => runs(s).includes(`node ${builder}`));
        if (at < 0) continue;
        seen++;
        assert.ok(commit > at, `${f} ${id}: it runs ${builder} and then commits`);
        const paths = String(steps[commit].with.paths).split(/\s+/).filter(Boolean);
        assert.ok(paths.some(p => file === p || file.startsWith(p.replace(/\/$/, '') + '/')), `${f} ${id}: ${file} is in the commit's paths (${paths.join(' ')})`);
        // A step that throws the builder's data away when it fails puts the file back with it.
        const dir = paths.find(p => p !== file && file.startsWith(p.split('/')[0] + '/'));
        for (const s of steps.filter(s => dir && new RegExp(`git checkout -- ${dir}\\b`).test(runs(s))))
          assert.match(runs(s), new RegExp(`git checkout -- [^\\n]*${file.replace(/[.]/g, '\\.')}`), `${f} ${id}, "${s.name}": it puts ${file} back with ${dir}`);
      }
    }
  }
  // lake-refresh and warfocus-refresh run the lake's build; calendar-refresh runs the summaries.
  assert.ok(seen >= 3, `${seen} jobs run one of the builders`);
});

// The commit step's own script, run as the runner runs it against a throwaway origin and clone in a temporary folder.
// Git reads no user or system settings here, and the script's pauses between attempts are stubbed so none is waited.
// On Windows, Git's bash where Git is usually installed, else the bash on the PATH.
const GIT_BASH = 'C:/Program Files/Git/bin/bash.exe';
const BASH = process.platform !== 'win32' ? '/bin/bash' : existsSync(GIT_BASH) ? GIT_BASH : 'bash';
const commitScript = () => parseYaml(read('.github/actions/commit-data/action.yml')).runs.steps.find(s => s.run).run;
function rehearse(paths) {
  const dir = mkdtempSync(join(tmpdir(), 'commit-data-'));
  try {
    writeFileSync(join(dir, 'empty.gitconfig'), '');
    const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.invalid' };
    const git = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: 'pipe' });
    git(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
    git(dir, 'clone', '-q', 'origin.git', 'work');
    const work = join(dir, 'work');
    mkdirSync(join(work, 'data')); mkdirSync(join(work, 'scripts'));
    writeFileSync(join(work, 'data/a.json'), '{"v":1}\n'); writeFileSync(join(work, 'scripts/cache.json'), '{}\n');
    git(work, 'add', '-A'); git(work, 'commit', '-qm', 'start'); git(work, 'push', '-q', 'origin', 'HEAD:main');
    // The refresh: new data, and the builder's own file beside it.
    writeFileSync(join(work, 'data/a.json'), '{"v":2}\n'); writeFileSync(join(work, 'scripts/cache.json'), '{"t":"a summary"}\n');
    const stubs = 'sleep() { echo "slept $*"; }\n';
    const r = spawnSync(BASH, ['-c', stubs + commitScript()], { cwd: work, encoding: 'utf8', timeout: 60e3, env: { ...env, PATHS: paths, MESSAGE: 'the refresh', BRANCH: 'main' } });
    return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), origin: git(join(dir, 'origin.git'), 'log', '--format=%s', 'main').trim().split('\n'),
      data: readFileSync(join(work, 'data/a.json'), 'utf8') };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('(D) the commit step stops at once, naming the file, when a tracked file outside its paths was changed', () => {
  const r = rehearse('data');
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /::error::Files changed outside the paths this step commits: scripts\/cache\.json/, r.out);
  assert.doesNotMatch(r.out, /Push attempt|slept/, 'no attempt is retried: waiting cannot clear it');
  assert.deepEqual(r.origin, ['start'], 'nothing is pushed');
  assert.equal(r.data, '{"v":1}\n', 'the paths are left as the branch has them');
});

test('(D) the commit step commits and pushes when the builder’s file is in its paths', () => {
  const r = rehearse('data scripts/cache.json');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Committed and pushed: the refresh/);
  assert.deepEqual(r.origin, ['the refresh', 'start']);
});
