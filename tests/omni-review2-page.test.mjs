// The Omni-Map's second stage after its second review (Codex, 20 November 2026, X1–X8): each finding shown failing on
// the code as committed in e18c55e and passing once mended. The pure part runs in Node; the rest drives Microsoft Edge.
//   node --test tests/omni-review2-page.test.mjs                    (the pure test; the page tests skip)
//   npm run test:e2e -- tests/omni-review2-page.test.mjs            (serves the site locally and sets JDPI_URL)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageTest, launch, openFresh } from './tools/pages.mjs';
import { builtOn } from './tools/as-built.mjs';

const BASE = (process.env.JDPI_URL || '').replace(/\/$/, '');
const PAGE = BASE ? pageTest : { skip: 'set JDPI_URL to test the page (npm run test:e2e -- tests/omni-review2-page.test.mjs)' };
const HEAD = 'vr=1&show=frame&step=y&base=plain';

// X2: a war filter with an empty part (w=wf-, w=wf--ukraine) names no war, in words, and never throws.
test('X2: a war id with an empty part is said to name no war; a well-formed one is named; neither throws', async () => {
  const { warName, filterWords } = await import('../omni/lib/layer-view.js');
  const e = { filter: { field: 't', label: 'Type of violence', values: [{ id: '1', name: 'state-based' }] } };
  for (const v of ['wf-', 'wf--ukraine', 'wf-ukraine-', 'wf-a--b']) {
    assert.equal(warName(v), null, v);
    assert.equal(filterWords(e, { field: 'w', value: v }), `the war “${v}” (an id that names no war, so none of it is drawn)`);
  }
  assert.equal(filterWords(e, { field: 'w', value: 'wf-russia-ukraine' }), 'the war Russia–Ukraine (wf-russia-ukraine)');
  assert.equal(filterWords(e, { field: 't', value: '1' }), 'type of violence state-based');
});

// The page's own errors, less the failed requests a test causes on purpose (allowed: a pattern of their URLs).
function watch(page, allowed = null) {
  const errors = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = m.location()?.url || '';
    if (/Failed to load resource/.test(m.text()) && (!url.startsWith(BASE) || (allowed && allowed.test(url)))) return;
    errors.push(`console: ${m.text()} (${url})`);
  });
  return errors;
}
const ready = (page, frame) => page.waitForFunction(f => window.omniState?.ready && window.omniState.frame === f, frame, { timeout: 60000 });
// window.omniState is a snapshot made at each publish; a theme change publishes it again from what the page holds now.
const fresh = page => page.evaluate(() => { window.dispatchEvent(new CustomEvent('prp:themechange')); return window.omniState; });
// A route held until the test lets it go: { seen, release }.
async function hold(page, glob) {
  let release, seen;
  const gate = new Promise(r => { release = r; }), asked = new Promise(r => { seen = r; });
  await page.route(glob, async route => { seen(); await gate; await route.continue(); });
  return { asked, release };
}
async function open(t, viewport = { width: 1440, height: 900 }) {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport });
  t.after(() => page.close().catch(() => {}));
  return page;
}

test('page X1: a late answer for an older frame changes nothing drawn; the newer frame stands', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page);
  const late = await hold(page, '**/omni/data/layers/density/1975.json');
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1970..1990&at=1975&fill=density-grid`, { waitUntil: 'domcontentloaded' });
  await late.asked; // the 1975 frame waits for its file
  await page.fill('#goto-year', '1980');
  await page.press('#goto-year', 'Enter');
  await page.waitForFunction(() => window.omniState?.ready && window.omniState.frame === 1980 && window.omniState.lv?.years?.['density-grid'] === 1980, null, { timeout: 60000 });
  const done = page.waitForResponse(r => /\/density\/1975\.json$/.test(r.url()), { timeout: 30000 });
  late.release();
  await done;
  await page.waitForTimeout(2000);
  const s = await fresh(page);
  assert.equal(s.frame, 1980);
  assert.equal(s.lv.years['density-grid'], 1980, 'the grid drawn is still 1980’s, not the late 1975 file');
  assert.deepEqual(s.lv.period, [1980, 1980]);
  assert.deepEqual(errors, []);
});

test('page X1: a layer switched off while its file loads is never drawn when the file comes', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page);
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1600..1620&at=1609&fill=borders`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1609);
  const late = await hold(page, '**/omni/data/layers/breakthroughs/events.json');
  await page.click('#ly-breakthroughs');
  await late.asked;
  await page.evaluate(() => { window.__before = window.omniState; });
  await page.click('#ly-breakthroughs'); // off again while its file is still loading
  await page.waitForFunction(() => window.omniState !== window.__before && window.omniState.ready, null, { timeout: 60000 });
  const done = page.waitForResponse(r => /\/breakthroughs\/events\.json$/.test(r.url()), { timeout: 30000 });
  late.release();
  await done;
  await page.waitForTimeout(1500);
  const s = await fresh(page);
  assert.deepEqual(s.lv.on, []);
  assert.ok(!s.lv.drawn.includes('breakthroughs'), `nothing of the layer switched off is drawn: ${s.lv.drawn}`);
  assert.ok(!('breakthroughs' in s.lv.years), JSON.stringify(s.lv.years));
  assert.equal(await page.isChecked('#ly-breakthroughs'), false);
  assert.deepEqual(errors, []);
});

test('page X2: an address with a war filter that names no war opens, and says so', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page);
  for (const w of ['wf-', 'wf--ukraine']) {
    // (In a new document each time: a hash-only goto and a reload could open the page's own rewrite of the address,
    // without what it cannot read; tests/tools/pages.mjs, openFresh. So below.)
    await openFresh(page, `${BASE}/omni/index.html#${HEAD}&t=2020..2026&at=2024&fill=borders&l=ucdp-events:w=${w}`);
    await ready(page, 2024);
    assert.match(await page.textContent('#ly-ucdp-events-what'), new RegExp(`the war “${w}” \\(an id that names no war, so none of it is drawn\\)`));
  }
  assert.deepEqual(errors, []);
});

test('page X3: a layer file of the wrong shape gets the page’s loading note, not "Drawn: 0" and not an error', PAGE, async t => {
  for (const body of ['{}', '{"rows":5}']) {
    const page = await open(t);
    const errors = watch(page);
    await page.route('**/omni/data/layers/breakthroughs/events.json', route => route.fulfill({ status: 200, contentType: 'application/json', body }));
    await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1600..1620&at=1609&fill=borders&l=breakthroughs`, { waitUntil: 'domcontentloaded' });
    await ready(page, 1609);
    const s = await page.evaluate(() => window.omniState);
    assert.ok(!s.lv.drawn.includes('breakthroughs'), `${body}: not drawn`);
    assert.match(await page.textContent('#focus-body'), /A layer's data could not load: Breakthroughs in science and technology: VM’s file omni\/data\/layers\/breakthroughs\/events\.json is not of the shape this page reads, so it is not drawn/, body);
    assert.match(await page.textContent('#ly-breakthroughs-what'), /its data could not load, so nothing of it is drawn/, body);
    assert.doesNotMatch(await page.textContent('#legend-body'), /Drawn: 0/, body);
    assert.deepEqual(errors, [], body);
    await page.close();
  }
});

test('page X4: the battles failing to load put their switch back and say why', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page, /\/omni\/data\/layers\/battles\.json/);
  await page.route('**/omni/data/layers/battles.json', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not here' }));
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1490..1500&at=1495&fill=borders`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1495);
  await page.click('#ly-battles');
  await page.waitForFunction(() => document.getElementById('ly-battles')?.checked === false && /could not load/.test(document.getElementById('ly-note')?.textContent || ''), null, { timeout: 20000 });
  assert.match(await page.textContent('#ly-note'), /The battles could not load \(HTTP 404 for \/omni\/data\/layers\/battles\.json\), so their switch is off again\./);
  const s = await page.evaluate(() => window.omniState);
  assert.doesNotMatch(s.recipe, /l=battles/);
  assert.deepEqual(s.layers, ['borders']);
  assert.deepEqual(errors, []);
});

test('page X5: the layer holding the clicked object (q=) is never the one the clutter rule drops, whatever its kind', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page);
  const on = ids => page.waitForFunction(n => window.omniState?.ready && window.omniState.lv?.on.includes(n), ids, { timeout: 60000 });
  // Q7385535: the Ryukyu Islands legislative election of 1968, a row of the elections layer.
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1960..1980&at=1968&fill=borders&l=elections,coups,breakthroughs&q=Q7385535`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1968);
  await page.waitForFunction(() => window.omniState.lv.drawn.includes('elections'), null, { timeout: 60000 });
  await page.click('#ly-calendar-events');
  await on('calendar-events');
  let s = await page.evaluate(() => window.omniState);
  assert.deepEqual(s.lv.on, ['elections', 'breakthroughs', 'calendar-events'], 'the coups give way, not the subject’s elections');
  assert.match(await page.textContent('#ly-note'), /^Coups switched off/);
  // Four point layers under "Show anyway" (all=1; without it a recipe holds three): unticked, the subject's stays.
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1960..1980&at=1968&fill=borders&l=elections,coups,breakthroughs,calendar-events&all=1&q=Q7385535`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready(page, 1968);
  await page.waitForFunction(() => window.omniState.lv.drawn.includes('elections') && window.omniState.lv.on.length === 4, null, { timeout: 60000 });
  await page.click('#ly-anyway');
  await page.waitForFunction(() => window.omniState?.ready && window.omniState.lv?.on.length === 3, null, { timeout: 60000 });
  s = await page.evaluate(() => window.omniState);
  assert.deepEqual(s.lv.on, ['elections', 'breakthroughs', 'calendar-events']);
  assert.match(await page.textContent('#ly-note'), /^Coups switched off/);
  assert.deepEqual(errors, []);
});

test('page X6: a click on a battle’s point opens the pick panel, with its War Focus', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page);
  // The view of the Battle of Shantou (Q4872362, 1927): the map is fitted to its point, so the point is at its centre.
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1920..1935&at=1927&fill=borders&l=battles&focus=Q4872362&q=Q4872362`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1927);
  assert.ok((await page.evaluate(() => window.omniState.battles.drawn)).includes('Q4872362'));
  const picked = () => page.waitForFunction(() => /Battle of Shantou/.test(document.getElementById('ly-pick')?.textContent || ''), null, { timeout: 4000 }).then(() => true, () => false);
  let hit = false;
  for (let i = 0; i < 4 && !hit; i++) {
    await page.waitForTimeout(800);
    const box = await page.locator('#map canvas').first().boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    hit = await picked();
  }
  assert.ok(hit, 'a click on the battle names it in the pick panel');
  const hrefs = await page.$$eval('#ly-pick a', as => as.map(a => a.getAttribute('href')));
  assert.ok(hrefs.some(h => h.endsWith('/battlefield/focus/index.html#war=chinese-civil-war-1')), hrefs.join(' '));
  assert.ok(hrefs.some(h => h.endsWith('/encyclopedia/index.html#Q4872362')), hrefs.join(' '));
  assert.deepEqual(errors, []);
});

// The subject of the two tests below that read a Q-id's record from the lake: a Q-id VM's crosswalk cannot outline
// (omni/data/borders/qids.json), whose point (pt) the Master Index holds in its shard lake/data/e/<n>.json, n its number
// mod 512 (omni/app.js, shardOf). The shard is rebuilt from Wikidata each month (lake-refresh.yml, on the 3rd); the
// crosswalk is rebuilt with the borders, by hand (omni/scripts/build-borders.mjs). So the subject is picked from them as
// the site under test serves them, by that rule (refresh pins 2, 28 November 2026): Genoa (Q1449), as written, while
// it qualifies, else the first Q-id of Genoa's shard that does. Genoa's point is pinned to the lake's build of
// 26 November 2026, which held 8.934° E, 44.407° N. All three files must load as JSON (a site that has lost one fails
// here: Pages answers a missing path with 200 and its HTML page); a shard that loads and holds no such Q-id leaves
// these tests nothing to show, and they say so.
const GENOA = 'Q1449', shardOf = q => +q.slice(1) % 512;
async function lakeSubject() {
  const get = async p => {
    const r = await fetch(`${BASE}/${p}`);
    assert.ok(r.ok, `${p}: HTTP ${r.status}`);
    const body = await r.text();
    try { return JSON.parse(body); } catch { assert.fail(`${p} did not load as JSON (${r.headers.get('content-type') || 'no content type'}): ${body.slice(0, 60)}`); }
  };
  const [shard, crosswalk, manifest] = await Promise.all([get(`lake/data/e/${shardOf(GENOA)}.json`), get('omni/data/borders/qids.json'), get('lake/data/manifest.json')]);
  assert.ok(shard && typeof shard === 'object' && !Array.isArray(shard), `lake/data/e/${shardOf(GENOA)}.json is not a shard of records`);
  assert.ok(crosswalk?.entries && typeof crosswalk.entries === 'object', 'omni/data/borders/qids.json holds no entries');
  assert.ok(typeof manifest?.generated === 'string', 'lake/data/manifest.json names no build (generated)');
  const point = q => { const pt = shard?.[q]?.pt; return Array.isArray(pt) && pt.length === 2 && pt.every(Number.isFinite) ? pt : null; };
  const fits = q => !!point(q) && !crosswalk?.entries?.[q]?.length;
  const q = fits(GENOA) ? GENOA : Object.keys(shard || {}).filter(x => /^Q\d+$/.test(x) && fits(x)).sort((a, b) => a.slice(1) - b.slice(1))[0];
  if (!q) return { why: `lake/data/e/${shardOf(GENOA)}.json holds no Q-id with a point that VM's crosswalk cannot outline: nothing to focus` };
  if (q === GENOA && builtOn(manifest?.generated, '2026-11-26')) assert.deepEqual(point(q).map(v => Math.round(v * 1e3) / 1e3), [8.934, 44.407], 'Genoa’s point as the lake of 26 November 2026 held it');
  return { q, pt: point(q), shard: shardOf(q), label: shard[q].label || q };
}

test('page X7: prp:focus with a Q-id the view has not read loads its point from the lake and fits it', PAGE, async t => {
  const subject = await lakeSubject();
  if (subject.why) { t.skip(subject.why); return; }
  const page = await open(t);
  const errors = watch(page);
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1980..2000&at=1990&fill=borders`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1990);
  await page.waitForFunction(() => typeof window.omniFocus === 'function', null, { timeout: 30000 });
  // Genoa or the Q-id picked in its stead: no border in VM's crosswalk; its point is in its lake shard.
  await page.evaluate(q => window.dispatchEvent(new CustomEvent('prp:focus', { detail: { qids: [q] } })), subject.q);
  await page.waitForFunction(() => window.omniFocus().focused, null, { timeout: 20000 });
  const [w, s, e, n] = (await page.evaluate(() => window.omniFocus())).focused;
  const [x, y] = subject.pt;
  assert.ok(w <= x && x <= e && s <= y && y <= n, `the box holds ${subject.label}'s point ${subject.pt}: ${[w, s, e, n]}`);
  assert.ok(e - w < 5 && n - s < 5, `${subject.label}'s point, not a wider view: ${[w, s, e, n]}`);
  assert.deepEqual(errors, []);
});

/* ================================================================ The third reading (Codex on f9e1004, 20 November 2026) */
// Each test below failed on f9e1004 and passes once mended; the Node-level findings are in omni-review2-data.test.mjs.

test('page 3rd X1: an older recipe whose subject is read late never replaces the newer view', PAGE, async t => {
  const subject = await lakeSubject();
  if (subject.why) { t.skip(subject.why); return; }
  const page = await open(t);
  const errors = watch(page);
  // Genoa or the Q-id picked in its stead (lakeSubject): its Master Index record is in its shard, held until the newer
  // recipe has drawn.
  const late = await hold(page, `**/lake/data/e/${subject.shard}.json`);
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1980..2010&at=1990&fill=borders&q=${subject.q}`, { waitUntil: 'domcontentloaded' });
  await late.asked;
  await page.evaluate(h => { location.hash = h; }, `${HEAD}&t=1980..2010&at=2000&fill=borders`);
  await ready(page, 2000);
  const done = page.waitForResponse(r => new RegExp(`/lake/data/e/${subject.shard}\\.json$`).test(r.url()), { timeout: 30000 });
  late.release();
  await done;
  await page.waitForTimeout(2000);
  const s = await fresh(page);
  assert.equal(s.frame, 2000, 'the newer recipe’s year stands');
  assert.match(s.recipe, /at=2000/);
  assert.doesNotMatch(s.recipe, new RegExp(`q=${subject.q}(&|$)`));
  assert.deepEqual(errors, []);
});

test('page 3rd X3: an address with l=battles whose file fails to load opens with the switch off, and says why', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page, /\/omni\/data\/layers\/battles\.json/);
  await page.route('**/omni/data/layers/battles.json', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not here' }));
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1490..1500&at=1495&fill=borders&l=battles`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1495);
  assert.equal(await page.isChecked('#ly-battles'), false);
  assert.match(await page.textContent('#ly-note'), /The battles could not load \(HTTP 404 for \/omni\/data\/layers\/battles\.json\), so their switch is off\./);
  const s = await page.evaluate(() => window.omniState);
  assert.doesNotMatch(s.recipe, /l=battles/);
  assert.deepEqual(s.layers, ['borders']);
  assert.deepEqual(errors, []);
});

test('page 3rd X7: a layer that failed to load and then loads leaves no "could not load" line behind', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page, /\/omni\/data\/layers\/breakthroughs\/events\.json/);
  let first = true;
  await page.route('**/omni/data/layers/breakthroughs/events.json', route => {
    if (!first) return route.continue();
    first = false;
    return route.fulfill({ status: 503, contentType: 'text/plain', body: 'busy' });
  });
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1600..1620&at=1609&fill=borders&l=breakthroughs`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1609);
  assert.match(await page.textContent('#focus-body'), /A layer's data could not load: HTTP 503/);
  await page.click('#ly-breakthroughs'); // off
  await page.waitForFunction(() => window.omniState?.ready && !window.omniState.lv.on.includes('breakthroughs'), null, { timeout: 60000 });
  await page.click('#ly-breakthroughs'); // on again: the file loads this time
  await page.waitForFunction(() => window.omniState?.ready && window.omniState.lv.drawn.includes('breakthroughs'), null, { timeout: 60000 });
  assert.doesNotMatch(await page.textContent('#focus-body'), /could not load/);
  assert.deepEqual(errors, []);
});

test('page 3rd X9: a fill= or base= the recipe cannot read is named, escaped, not dropped in silence', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page);
  const tail = 't=1600..1620&at=1609';
  for (const [hash, said] of [
    [`vr=1&show=frame&step=y&base=plain&fill=invalid!&${tail}`, 'fill=invalid! is not a layer VM holds, so it is not drawn.'],
    [`vr=1&show=frame&step=y&base=unknown&fill=borders&${tail}`, 'base=unknown is not a base VM holds, so the plain base is drawn.'],
    [`vr=1&show=frame&step=y&base=plain&fill=%3Cimg%20src%3Dx%3E&${tail}`, 'fill=<img src=x> is not a layer VM holds, so it is not drawn.']]) {
    await openFresh(page, `${BASE}/omni/index.html#${hash}`);
    await ready(page, 1609);
    const notes = await page.$$eval('#focus-body .om-notes li', ls => ls.map(l => l.textContent));
    assert.ok(notes.includes(said), `${hash}: ${JSON.stringify(notes)}`);
    assert.equal(await page.locator('#focus-body img').count(), 0, 'written as text, never as markup');
  }
  assert.deepEqual(errors, []);
});

// Found by the live check of 20 November 2026: an address whose l= named four layers without all=1 drew none of them
// and said nothing (design/vm-recipe.js leaves such an l= out of the recipe).
test('page live check: an l= the recipe cannot read is named, escaped, not dropped in silence', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page);
  const head = 'vr=1&t=1960..1980&at=1968&show=frame&step=y&base=plain&fill=borders';
  for (const [hash, said, on] of [
    [`${head}&l=elections,coups,breakthroughs,calendar-events`, 'l= has 4 entries and an address holds at most 3 layers (12 with all=1, “Show anyway”), so none of them is drawn.', []],
    [`${head}&l=elections,coups,breakthroughs,calendar-events,a,b,c,d,e,f,g,h,i&all=1`, 'l= has 13 entries and an address holds at most 12 layers, so none of them is drawn.', []],
    [`${head}&l=%3Cimg%20src%3Dx%3E`, 'l=<img src=x> could not be read, so no layer it names is drawn.', []],
    // Counted as the reader counts (the second reader's two points on the first mend): an encoded comma inside a
    // filter's value is no entry; an empty part is one; the first all= stands, and only the literal 1 lifts the limit.
    [`${head}&l=elections:kind=a%2Cb%2Cc%2Cd,invalid!`, 'l=elections:kind=a,b,c,d,invalid! could not be read, so no layer it names is drawn.', []],
    [`${head}&l=elections,,coups,breakthroughs`, 'l= has 4 entries and an address holds at most 3 layers (12 with all=1, “Show anyway”), so none of them is drawn.', []],
    [`${head}&l=elections,coups,breakthroughs,calendar-events,a,b,c,d,e,f,g,h,i&all=%31&all=1`, 'l= has 13 entries and an address holds at most 3 layers (12 with all=1, “Show anyway”), so none of them is drawn.', []],
    [`${head}&l=elections,coups,breakthroughs,calendar-events&all&all=1`, 'l= has 4 entries and an address holds at most 3 layers (12 with all=1, “Show anyway”), so none of them is drawn.', []],
    [`${head}&l=elections,coups,breakthroughs,calendar-events&all=1`, null, ['elections', 'coups', 'breakthroughs', 'calendar-events']]]) {
    await openFresh(page, `${BASE}/omni/index.html#${hash}`);
    await ready(page, 1968);
    const notes = await page.$$eval('#focus-body .om-notes li', ls => ls.map(l => l.textContent));
    if (said) assert.ok(notes.includes(said), `${hash}: ${JSON.stringify(notes)}`);
    else assert.ok(!notes.some(n => /^l=/.test(n)), `a readable l= draws and no note names it: ${JSON.stringify(notes)}`);
    assert.deepEqual(await page.evaluate(() => window.omniState.lv.on), on, hash);
    assert.equal(await page.locator('#focus-body img').count(), 0, 'written as text, never as markup');
  }
  assert.deepEqual(errors, []);
});

/* ================================================================ C7: the small faults (4 December 2026) */
// From Codex's last read of 85e50cf (20 November 2026) and the session's own notes. Each test below fails on the page
// before the mend; the Node-level ones are in omni-review2-data.test.mjs.
const reText = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const getJson = async p => { const r = await fetch(`${BASE}/${p}`); assert.ok(r.ok, `${p}: HTTP ${r.status}`); return r.json(); };

test('page C7 (a): the battles list gives each of a battle’s own dates; a new head’s line gives the term’s end', PAGE, async t => {
  const { formatValueDate } = await import('../design/vm-dates.js');
  const fmt = d => formatValueDate(d, { source: 'Wikidata' });
  const page = await open(t);
  const errors = watch(page);
  // A battle Wikidata gives two points in time or more, each a date of its own (omni/scripts/build-battles.mjs, `dates`),
  // picked from the file the site serves: the one of the year with the fewest battles, so the list (300 at most) holds it.
  const battles = (await getJson('omni/data/layers/battles.json')).rows;
  const per = y => battles.filter(r => r.sortYear === y).length;
  const two = battles.filter(r => Array.isArray(r.dates) && r.dates.length > 1 && Array.isArray(r.pt)).sort((a, b) => per(a.sortYear) - per(b.sortYear))[0];
  // Asserted, never guarded by "if" ((j)'s pattern, a reader of 4 December 2026): the file holds such battles today.
  assert.ok(two, 'battles.json holds a battle with dates of its own and a point');
  {
    const y = two.sortYear;
    await openFresh(page, `${BASE}/omni/index.html#${HEAD}&t=${y}..${y + 1}&at=${y}&fill=borders&l=battles`);
    await ready(page, y);
    const li = `#battles-list li[data-q="${two.q}"] .om-b-date`;
    await page.waitForSelector(li, { timeout: 30000 });
    const said = await page.textContent(li);
    for (const d of two.dates) assert.ok(said.includes(fmt(d)), `${two.q} (${two.label}): ${fmt(d)} is in “${said}”`);
    assert.match(said, / and /, 'each a date of its own, not a span');
  }
  // A head of state or government whose term Wikidata gives an end: the United States, at a year one began.
  const terms = await getJson('omni/data/layers/political-change/terms.json');
  const year = Object.keys(terms.years).map(Number).filter(y => y >= 1990 && (terms.years[y].t?.Q30 || []).some(i => terms.terms[i]?.end?.from)).sort((a, b) => a - b)[0];
  assert.ok(year, 'terms.json holds a change of the United States’ head with an end, from 1990');
  {
    await openFresh(page, `${BASE}/omni/index.html#${HEAD}&t=${year}..${year + 1}&at=${year}&fill=political-change`);
    await ready(page, year);
    await page.waitForFunction(() => window.omniState.lv?.drawn?.includes('political-change'), null, { timeout: 60000 });
    const said = await page.textContent('#legend-body .om-lg[data-layer="political-change"] li[data-q="Q30"]');
    for (const i of terms.years[year].t.Q30.filter(i => terms.terms[i]?.end?.from)) {
      const x = terms.terms[i];
      assert.ok(said.includes(`from ${fmt(x.start)} to ${fmt(x.end)}`), `${x.n}: from ${fmt(x.start)} to ${fmt(x.end)} is in “${said}”`);
    }
  }
  assert.deepEqual(errors, []);
});

test('page C7 (b): a slider move made while the recipe still reads its battles stands; the recipe does not take the map back', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page);
  const late = await hold(page, '**/omni/data/layers/battles.json');
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1490..1500&at=1495&fill=borders&l=battles`, { waitUntil: 'domcontentloaded' });
  await late.asked; // the recipe waits for the battles; its slider is already there
  await page.click('#next');
  await page.waitForFunction(() => window.omniState?.ready && window.omniState.frame === 1496, null, { timeout: 60000 });
  const done = page.waitForResponse(r => /\/omni\/data\/layers\/battles\.json$/.test(r.url()), { timeout: 30000 });
  late.release();
  await done;
  await page.waitForFunction(() => window.omniState?.battles?.held?.length > 0, null, { timeout: 30000 }); // the recipe has drawn
  await page.waitForTimeout(1500);
  const s = await fresh(page);
  assert.equal(s.frame, 1496, 'the reader’s move stands');
  assert.match(s.recipe, /at=1496/);
  assert.equal(await page.textContent('#time-year'), '1496');
  assert.deepEqual(errors, []);
});

test('page C7 (c): a newer recipe for the same subject, while its record still loads, is drawn with the subject’s name', PAGE, async t => {
  const subject = await lakeSubject();
  if (subject.why) { t.skip(subject.why); return; }
  if (subject.label === subject.q) { t.skip(`${subject.q} has no name in the Master Index: nothing to show`); return; }
  const page = await open(t);
  const errors = watch(page);
  const late = await hold(page, `**/lake/data/e/${subject.shard}.json`);
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1980..2010&at=1990&fill=borders&q=${subject.q}`, { waitUntil: 'domcontentloaded' });
  await late.asked;
  await page.evaluate(h => { location.hash = h; }, `${HEAD}&t=1980..2010&at=2000&fill=borders&q=${subject.q}`);
  await page.waitForTimeout(800); // the newer recipe reaches its subject
  const done = page.waitForResponse(r => new RegExp(`/lake/data/e/${subject.shard}\\.json$`).test(r.url()), { timeout: 30000 });
  late.release();
  await done;
  await ready(page, 2000);
  await page.waitForTimeout(1500);
  assert.match(await page.textContent('#view-subject'), new RegExp(`^${reText(subject.label)}`), 'the heading names the subject');
  assert.match(await page.textContent('#focus-body'), new RegExp(`Clicked: ${reText(subject.label)} \\(${subject.q}\\)`));
  assert.deepEqual(errors, []);
});

test('page C7 (d): a focus whose record arrives after a newer address leaves the newer view’s fit alone', PAGE, async t => {
  const subject = await lakeSubject();
  if (subject.why) { t.skip(subject.why); return; }
  const page = await open(t);
  const errors = watch(page);
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1980..2000&at=1990&fill=borders`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1990);
  await page.waitForFunction(() => typeof window.omniFocus === 'function', null, { timeout: 30000 });
  const late = await hold(page, `**/lake/data/e/${subject.shard}.json`);
  await page.evaluate(q => window.dispatchEvent(new CustomEvent('prp:focus', { detail: { qids: [q] } })), subject.q);
  await late.asked; // the focus waits for its Q-id's record
  await page.evaluate(h => { location.hash = h; }, `${HEAD}&t=1600..1620&at=1609&fill=borders`);
  await ready(page, 1609);
  const box = await page.evaluate(() => window.omniState.box);
  const done = page.waitForResponse(r => new RegExp(`/lake/data/e/${subject.shard}\\.json$`).test(r.url()), { timeout: 30000 });
  late.release();
  await done;
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.omniFocus().focused), null, 'the late focus fits nothing');
  assert.deepEqual((await fresh(page)).box, box, 'the newer view’s box stands');
  assert.deepEqual(errors, []);
});

// The reverse order, from a reader of 4 December 2026: an address whose reads wait (its battles), then a focus that fits
// at once (Kino sets the address and sends a focus straight after it). The old code then fitted the map to the
// address's box when its reads were done, while omniFocus().focused still named the focus.
test('page C7 (d), reversed: a focus that fits while a newer address still reads is not undone by the address\'s fit', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page);
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1490..1500&at=1495&fill=borders`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1495);
  await page.waitForFunction(() => typeof window.omniFocus === 'function' && window.maplibregl?.Map, null, { timeout: 30000 });
  // Every fit of the map, as MapLibre is asked for it.
  // (A view with no box of its own is fitted by jumpTo, the whole world.)
  await page.evaluate(() => {
    window.__fits = [];
    for (const k of ['fitBounds', 'jumpTo']) { const f = window.maplibregl.Map.prototype[k]; window.maplibregl.Map.prototype[k] = function (b, o) { window.__fits.push(`${k} ${JSON.stringify(b)}`); return f.call(this, b, o); }; }
  });
  const late = await hold(page, '**/omni/data/layers/battles.json');
  await page.evaluate(h => { location.hash = h; }, `${HEAD}&t=1490..1500&at=1496&fill=borders&l=battles`);
  await late.asked; // the address waits for the battles
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('prp:focus', { detail: { countries: ['FRA'] } })));
  await page.waitForFunction(() => window.omniFocus().focused, null, { timeout: 30000 });
  const focused = await page.evaluate(() => window.omniFocus().focused);
  const n = await page.evaluate(() => window.__fits.length);
  assert.ok(n >= 1, 'the focus fitted the map');
  const done = page.waitForResponse(r => /\/omni\/data\/layers\/battles\.json$/.test(r.url()), { timeout: 30000 });
  late.release();
  await done;
  await ready(page, 1496);
  await page.waitForFunction(() => /l=battles/.test(window.omniState?.recipe || ''), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  assert.deepEqual(await page.evaluate(m => window.__fits.slice(m), n), [], 'the address does not fit the map over the newer focus');
  assert.deepEqual(await page.evaluate(() => window.omniFocus().focused), focused, 'the map and omniFocus().focused agree');
  // "Fit to the view" then fits the view's box, and the focus is no longer given as the map's.
  await page.click('#fit');
  await page.waitForFunction(m => window.__fits.length > m, n, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.omniFocus().focused), null);
  assert.deepEqual(errors, []);
});

test('page C7 (e): an older recipe’s failed battles read leaves no note in the newer view', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page, /\/omni\/data\/layers\/battles\.json/);
  let release, seen;
  const gate = new Promise(r => { release = r; }), asked = new Promise(r => { seen = r; });
  await page.route('**/omni/data/layers/battles.json', async route => { seen(); await gate; await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not here' }); });
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1490..1500&at=1495&fill=borders&l=battles`, { waitUntil: 'domcontentloaded' });
  await asked;
  await page.evaluate(h => { location.hash = h; }, `${HEAD}&t=1600..1620&at=1609&fill=borders`); // no battles
  await ready(page, 1609);
  release();
  await page.waitForTimeout(2000);
  await page.click('#next'); // the frame drawn again, with the notes the page holds now
  await ready(page, 1610);
  assert.doesNotMatch(await page.textContent('#focus-body'), /The battles could not load/);
  assert.equal(await page.isChecked('#ly-battles'), false);
  assert.deepEqual(errors, []);
});

// A reader of 4 December 2026: C7 (e) mended the recipe's path only. The switch's path: the reader ticks Battles in one
// view, a newer address without battles comes while their file is read, and the read fails; the old code put the note
// "could not load ... so their switch is off again" into the newer view's layer list and drew it again.
test('page C7 (e), the switch: a battles read started by the switch in an older view leaves no note in the newer view', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page, /\/omni\/data\/layers\/battles\.json/);
  let release, seen;
  const gate = new Promise(r => { release = r; }), asked = new Promise(r => { seen = r; });
  await page.route('**/omni/data/layers/battles.json', async route => { seen(); await gate; await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not here' }); });
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1490..1500&at=1495&fill=borders`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1495);
  await page.click('#ly-battles'); // the switch reads the battles' file, which waits
  await asked;
  await page.evaluate(h => { location.hash = h; }, `${HEAD}&t=1600..1620&at=1609&fill=borders`); // no battles
  await ready(page, 1609);
  await page.waitForFunction(() => !(window.omniState?.lv?.on || []).includes('battles'), null, { timeout: 30000 });
  release();
  await page.waitForTimeout(2000);
  assert.doesNotMatch(await page.textContent('#ly-note'), /could not load/, 'the newer view is not given the older view\'s note');
  assert.equal(await page.isChecked('#ly-battles'), false);
  const s = await fresh(page);
  assert.equal(s.frame, 1609);
  assert.doesNotMatch(s.recipe, /l=battles/);
  assert.deepEqual(errors, []);
});

test('page C7 (i): a borders file that keeps failing is said once and goes when it loads; the catalogue’s notes stand under every recipe', PAGE, async t => {
  const page = await open(t);
  const errors = watch(page, /\/omni\/data\/borders\/1400-1499\.topo\.json/);
  let fail = true;
  await page.route('**/omni/data/borders/1400-1499.topo.json', route => (fail ? route.fulfill({ status: 503, contentType: 'text/plain', body: 'busy' }) : route.continue()));
  // The catalogue as the page reads it, with one line VM's own check finds malformed (the coups' pinnable is not true or false).
  await page.route('**/omni/data/layers.json', async route => {
    const r = await route.fetch(), doc = await r.json();
    doc.layers.find(l => l.id === 'coups').pinnable = 'yes';
    await route.fulfill({ response: r, json: doc });
  });
  const CAT = 'The layer "coups" is not well formed: pinnable is not true or false';
  const lines = () => page.$$eval('#focus-body .om-notes li', ls => ls.map(l => l.textContent));
  await page.goto(`${BASE}/omni/index.html#${HEAD}&t=1490..1510&at=1495&fill=borders`, { waitUntil: 'domcontentloaded' });
  await ready(page, 1495);
  for (const y of [1496, 1497]) { await page.click('#next'); await ready(page, y); }
  let notes = await lines();
  assert.equal(notes.filter(n => /^The borders file could not load/.test(n)).length, 1, `said once, at three frames that failed: ${JSON.stringify(notes)}`);
  assert.ok(notes.includes(CAT), `the catalogue’s note: ${JSON.stringify(notes)}`);
  fail = false;
  await page.click('#next');
  await ready(page, 1498);
  notes = await lines();
  assert.ok(!notes.some(n => /could not load/.test(n)), `the file has loaded: ${JSON.stringify(notes)}`);
  assert.ok(notes.includes(CAT), 'the catalogue’s note stands');
  await page.evaluate(h => { location.hash = h; }, `${HEAD}&t=1600..1620&at=1609&fill=borders`);
  await ready(page, 1609);
  assert.ok((await lines()).includes(CAT), 'and under a newer recipe');
  assert.deepEqual(errors, []);
});
