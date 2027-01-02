// Digital Science · Omni-Map, stage S5c of PRP-SCHOLAR-USP-DESIGN.md (4.2), in Microsoft Edge: the layers of now.
// The World Bank's indicators sit under one disclosure; one switched on by keyboard fetches its own file only; UCDP's
// events fetch the frame's year alone and the calendars' events the frame's decade alone; a fourth point layer
// switches off the oldest; the Volatility score shows the last day of its year; prp:focus with ISO3 fits the map; a
// tagged name opens VM's card (a modifier-click goes to Wikipedia as before); and the page has no sideways scroll at
// 390 and 360 pixels, in light and dark.
// npm run test:e2e -- tests/omni-now-page.test.mjs serves the site locally and sets JDPI_URL; without it these skip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageTest, launch } from './tools/pages.mjs';

const BASE = (process.env.JDPI_URL || '').replace(/\/$/, '');
const PAGE = BASE ? pageTest : { skip: 'set JDPI_URL to test the page (npm run test:e2e -- tests/omni-now-page.test.mjs)' };
const NOW_FILE = /\/omni\/data\/(layers\/(wb|gvi|ucdp-events|calendar)\/[^?]+|base\/(countries\.topo|small-states)\.json)/;

function watch(page) {
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = m.location()?.url || '';
    if (/Failed to load resource/.test(m.text()) && url && !url.startsWith(BASE)) return;
    errors.push(`console: ${m.text()} (${url})`);
  });
  page.on('request', r => { if (NOW_FILE.test(r.url())) requests.push(new URL(r.url()).pathname); });
  return { errors, requests };
}
const ready = (page, frame = null) => page.waitForFunction(f => window.omniState?.ready && (f == null || window.omniState.frame === f), frame, { timeout: 60000 });
const st = page => page.evaluate(() => window.omniState);
async function settled(page, on) {
  await page.waitForFunction(ids => { const s = window.omniState; return s?.ready && s.lv && JSON.stringify(s.lv.on) === JSON.stringify(ids) && ids.filter(id => id !== 'battles').every(id => s.lv.drawn.includes(id) || s.lv.years[id] === null); }, on, { timeout: 60000 });
  return st(page);
}
const legendOf = (s, id) => s.legend.find(l => l.layer === id)?.text || '';
const press = async (page, sel) => { await page.focus(sel); await page.keyboard.press('Space'); };

test('page: the World Bank group, UCDP\'s cells and the calendars\' events by keyboard, each fetching only its frame\'s file; a fourth point layer gives way', PAGE, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const { errors, requests } = watch(page);
  await page.goto(`${BASE}/omni/index.html#vr=1&t=2000..2025&at=2024&show=frame&step=y&base=plain&fill=borders`, { waitUntil: 'domcontentloaded' });
  await ready(page, 2024);
  await settled(page, []);
  assert.deepEqual(requests, [], 'nothing of S5c is fetched before a layer is switched on');
  // The World Bank's indicators: one disclosure, closed, its summary reached by keyboard.
  const group = page.locator('#layers-body li[data-group="wb"] > details');
  assert.equal(await group.evaluate(d => d.open), false);
  assert.match(await page.textContent('#layers-body li[data-group="wb"] > details > summary'), /World Bank indicators, by country: \d+ layers, one fill at a time/);
  await page.focus('#layers-body li[data-group="wb"] > details > summary');
  await page.keyboard.press('Enter');
  assert.equal(await group.evaluate(d => d.open), true, 'Enter opens it');
  await press(page, '#ly-wb-ny-gdp-mktp-cd');
  let s = await settled(page, ['wb-ny-gdp-mktp-cd']);
  assert.deepEqual([...new Set(requests)].sort(), ['/omni/data/base/countries.topo.json', '/omni/data/base/small-states.json', '/omni/data/layers/wb/NY.GDP.MKTP.CD.json']);
  assert.match(s.recipe, /&fill=wb:NY\.GDP\.MKTP\.CD(&|$)/);
  assert.match(legendOf(s, 'wb-ny-gdp-mktp-cd'), /World Bank WDI/);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'ly-wb-ny-gdp-mktp-cd', 'the focus stays on the switch');

  // UCDP's events: the index and 2024's file, no other year.
  requests.length = 0;
  await press(page, '#ly-ucdp-events');
  s = await settled(page, ['wb-ny-gdp-mktp-cd', 'ucdp-events']);
  assert.deepEqual([...new Set(requests)].sort(), ['/omni/data/layers/ucdp-events/2024.json', '/omni/data/layers/ucdp-events/index.json']);
  assert.ok(s.lv.counts['ucdp-events'].drawn > 2000, 'cells drawn (and clustered)');
  const lg = legendOf(s, 'ucdp-events');
  for (const w of ['Organised violence', 'UCDP GED', 'CC BY 4.0', 'Not drawn:', 'only to the country']) assert.ok(lg.includes(w), `the legend says "${w}": ${lg.slice(0, 500)}`);
  assert.equal(await page.textContent('#ly-ucdp-events-what'), 'Holds 1989 to 2026. On: the map shows its cells of 2024.');
  // The type filter, kept in l=.
  await page.selectOption('#ly-ucdp-events-filter', '3');
  await page.waitForFunction(() => /l=ucdp-events:t=3/.test(window.omniState?.recipe || ''), null, { timeout: 30000 });

  // The calendars' events: the index and the 2020s file alone.
  requests.length = 0;
  await press(page, '#ly-calendar-events');
  s = await settled(page, ['wb-ny-gdp-mktp-cd', 'ucdp-events', 'calendar-events']);
  assert.deepEqual([...new Set(requests)].sort(), ['/omni/data/layers/calendar/2020s.json', '/omni/data/layers/calendar/index.json']);
  assert.ok(s.lv.counts['calendar-events'].drawn > 50);
  assert.match(legendOf(s, 'calendar-events'), /VM Calendars/);
  const links = await page.$$eval('[data-list="calendar-events"] a', as => as.map(a => a.getAttribute('href')));
  assert.ok(links.some(h => /\/q\/calendar\.html\?event=2024-/.test(h)), links.slice(0, 4).join(' '));

  // The clutter rule at four point layers: battles, then elections switches off the oldest, UCDP's events.
  await press(page, '#ly-battles');
  await settled(page, ['wb-ny-gdp-mktp-cd', 'ucdp-events', 'calendar-events', 'battles']);
  await press(page, '#ly-elections');
  s = await settled(page, ['wb-ny-gdp-mktp-cd', 'calendar-events', 'battles', 'elections']);
  assert.match(s.lv.note, /switched off: the map draws at most 3 point or line layers/);
  assert.match(await page.textContent('#ly-note'), /Organised violence/);
  assert.deepEqual(errors, []);
});

test('page: the Volatility score shows the last day of its year; prp:focus with ISO3 fits the map, and reset fits it back', PAGE, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const { errors, requests } = watch(page);
  await page.goto(`${BASE}/omni/index.html#vr=1&t=2020..2026&at=2026&show=frame&step=y&base=plain&fill=gvi`, { waitUntil: 'domcontentloaded' });
  await ready(page, 2026);
  const s = await settled(page, ['gvi']);
  assert.ok(requests.includes('/omni/data/layers/gvi/index.json') && requests.includes('/omni/data/layers/gvi/2026.json'));
  assert.ok(!requests.some(r => /\/wb\//.test(r)));
  // The last day held of the year shown, as the title says. Until 2 January 2027 this took the index's own last day,
  // which was a day of 2026 while the layer held no other year; once it held a day of 2027 the test failed on GitHub.
  const last = await page.evaluate(() => fetch('data/layers/gvi/index.json').then(r => r.json()).then(j => j.files.find(f => f.year === 2026).last));
  assert.equal(await page.getAttribute('[data-layer="gvi"] [data-day]', 'data-day'), last, 'drawn: the last day held of the year shown');
  assert.match(legendOf(s, 'gvi'), /VM’s own score/);
  // prp:focus with ISO3: the map fits France, then the view's own box again.
  await page.waitForFunction(() => window.omniState?.map?.ready !== false && typeof window.omniFocus === 'function', null, { timeout: 30000 });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('prp:focus', { detail: { countries: ['FRA'] } })));
  await page.waitForFunction(() => window.omniFocus().focused, null, { timeout: 30000 });
  const f = await page.evaluate(() => window.omniFocus());
  assert.deepEqual(f.countries, ['FRA']);
  const [w, so, e, n] = f.focused;
  assert.ok(w > -10 && e < 15 && so > 38 && n < 55, `France's main parts, not French Guiana: ${f.focused}`);
  await page.waitForTimeout(800);
  const c = await page.evaluate(() => { const m = document.querySelector('#map'); return m && window.omniState?.map; });
  assert.ok(c !== undefined);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('prp:focus', { detail: { reset: true } })));
  await page.waitForFunction(() => window.omniFocus().focused === null, null, { timeout: 30000 });
  assert.equal(await page.locator('button:has-text("Documentary")').count(), 0, 'no Documentary button of its own');
  assert.deepEqual(errors, []);
});

// The outside opinion of 29 November 2026 (ruling, row 3): a layer switched on with nothing at the frame offers its own
// nearest year on a button that names it; pressed, the map goes there, the slider is widened out loud, and the focus is
// back on the layer's switch.
test('page: a layer with nothing at the year shown offers "Go to 2026, its nearest year"; pressed, the map goes there and says so', PAGE, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const { errors } = watch(page);
  await page.goto(`${BASE}/omni/index.html#vr=1&t=2020..2024&at=2024&show=frame&step=y&base=plain&fill=gvi`, { waitUntil: 'domcontentloaded' });
  await ready(page, 2024);
  await settled(page, ['gvi']);
  // The design's words for the layer's span (heldText): its days while it held one year alone ("26 September to
  // 31 December 2026"), its years once it holds a second ("2026 to 2027", since the build of 2 January 2027).
  assert.match(await page.textContent('#ly-gvi-what'), /holds (?:.* 2026|2026 to \d{4}); the map is at 2024/);
  const btn = page.locator('#ly-gvi-goto');
  assert.equal(await btn.textContent(), 'Go to 2026, its nearest year');
  assert.equal(await btn.getAttribute('aria-label'), 'Go to 2026, its nearest year: Volatility score (by country, by day)');
  assert.match(await page.textContent('#legend-summary'), /fill: Volatility score \(by country, by day\), nothing drawn at 2024\.$/);
  // No other layer's line has a button: only a layer switched on that misses the frame.
  assert.equal(await page.locator('#layers-body button[data-goto]').count(), 1);
  await page.focus('#ly-gvi-goto');
  await page.keyboard.press('Enter');
  await ready(page, 2026);
  const s = await settled(page, ['gvi']);
  // Widened to the layer's own year and no further (a reader of 4 December 2026: it went to 3400 BC–AD 2026), never
  // narrowed, and said.
  assert.deepEqual(s.window, [2020, 2026], 'the slider widened to 2026 alone');
  await page.waitForFunction(() => /^At 2026, the first year Volatility score \(by country, by day\) holds; it is outside this view's years, 2020–2024, so the slider now shows /.test(document.querySelector('#play-note').textContent), null, { timeout: 30000 });
  assert.equal(await page.textContent('#play-note'), 'At 2026, the first year Volatility score (by country, by day) holds; it is outside this view\'s years, 2020–2024, so the slider now shows 2020–2026, this view\'s years widened to 2026.');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'ly-gvi', 'the focus is back on the layer\'s switch');
  assert.equal(await page.locator('#ly-gvi-goto').count(), 0, 'the layer now holds the year: no button');
  assert.match(await page.textContent('#legend-summary'), /fill: Volatility score \(by country, by day\), data of 2026, status: /);
  assert.deepEqual(errors, []);
});

// Row 6: a country's values on a World Bank fill, in words: chosen from a list (the route without WebGL, or by keyboard)
// or by a click on the map; a year with no value is said to have none, never a zero; no chart.
test('page: a World Bank fill gives a country\'s values in words from a list, with WebGL and without; a year with no value says so', PAGE, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const series = async page => page.evaluate(() => fetch('data/layers/wb/AG.LND.FRST.ZS.json').then(r => r.json()));
  const view = 'vr=1&t=1990..2024&at=2010&show=frame&step=y&base=plain&fill=wb:AG.LND.FRST.ZS';
  for (const webgl of [true, false]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    if (!webgl) await ctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/i.test(k) ? null : g.call(this, k, ...a); }; });
    const page = await ctx.newPage();
    const { errors } = watch(page);
    await page.goto(`${BASE}/omni/index.html#${view}`, { waitUntil: 'domcontentloaded' });
    await ready(page, 2010);
    await settled(page, ['wb-ag-lnd-frst-zs']);
    assert.equal(await page.evaluate(() => window.omniState.webgl), webgl);
    const s = await series(page), v = (iso, y) => s.values[iso][s.years.indexOf(y)];
    // The list: every economy with a value, by name, no aggregate.
    const opts = await page.$$eval('#ly-readout-country option', os => os.map(o => o.value).filter(Boolean));
    assert.ok(opts.includes('IRL') && opts.includes('ARM'), `${opts.length} economies`);
    assert.ok(!opts.some(o => o in s.aggregates), 'no aggregate');
    await page.click('.om-readout > summary');
    await page.selectOption('#ly-readout-country', 'IRL');
    await page.waitForFunction(() => window.omniState.lv?.readout?.iso3 === 'IRL', null, { timeout: 30000 });
    const text = await page.textContent('#ly-readout');
    const f = n => String(Number(n.toPrecision(4)));
    assert.ok(text.startsWith(`Ireland, 2010: ${f(v('IRL', 2010))}% of land area. First value: 1990, ${f(v('IRL', 1990))}% of land area; last: 2024, ${f(v('IRL', 2024))}% of land area; change from 1990 to 2024: +`), text);
    assert.equal(await page.getAttribute('#ly-readout', 'role'), 'status');
    assert.equal((await page.evaluate(() => window.omniState.lv.readout.text)), text);
    if (webgl) {
      // A click on a country on the map gives the same words: the map fitted to France, a click at its middle.
      await page.waitForFunction(() => typeof window.omniFocus === 'function', null, { timeout: 30000 });
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('prp:focus', { detail: { countries: ['FRA'] } })));
      await page.waitForFunction(() => window.omniFocus().focused, null, { timeout: 30000 });
      await page.waitForTimeout(1500);
      const r = await page.locator('#map canvas').boundingBox();
      await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
      await page.waitForFunction(() => window.omniState.lv?.readout?.iso3 === 'FRA', null, { timeout: 30000 });
      assert.match(await page.textContent('#ly-readout'), /^France, 2010: /);
      assert.equal(await page.evaluate(() => document.querySelector('#ly-readout-country').value), 'FRA');
    }
    // Another year: the readout follows the frame; a year with no value has none.
    await page.selectOption('#ly-readout-country', 'ARM');
    await page.fill('#goto-year', '1990');
    await page.press('#goto-year', 'Enter');
    await ready(page, 1990);
    await page.waitForFunction(() => /^Armenia, 1990: no value\. First value: /.test(document.querySelector('#ly-readout')?.textContent || ''), null, { timeout: 30000 });
    assert.equal(await page.evaluate(() => document.querySelector('#ly-readout-country').value), 'ARM', 'the choice is kept across frames');
    assert.equal(await page.locator('.om-readout canvas, .om-readout svg').count(), 0, 'no chart');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

// The readers of 4 December 2026 on row 6: a click on Taiwan gave its bare code and a blank list; the list lost its focus
// at every frame; a frame outside the series' years had no readout; and on a phone (the legend folded) a click changed a
// readout no one could see.
test('page: row 6 mended: a place the series does not name, the focus kept across frames, a frame outside the series, and a click with the legend folded', PAGE, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const view = 'vr=1&t=1990..2024&at=2010&show=frame&step=y&base=plain&fill=wb:AG.LND.FRST.ZS';
  const clickMiddle = async page => {
    const c = page.locator('#map canvas');
    const r = await c.boundingBox();
    await c.click({ position: { x: r.width / 2, y: r.height / 2 } });
  };
  const fitTo = async (page, iso) => {
    await page.waitForFunction(() => typeof window.omniFocus === 'function', null, { timeout: 30000 });
    await page.evaluate(c => window.dispatchEvent(new CustomEvent('prp:focus', { detail: { countries: [c] } })), iso);
    await page.waitForFunction(c => (window.omniFocus().countries || []).includes(c) && window.omniFocus().focused, iso, { timeout: 30000 });
    await page.waitForTimeout(1500);
  };
  // At 1440: Taiwan, which the forest series does not name, keeps the map's name, and the list shows it.
  let page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  let { errors } = watch(page);
  await page.goto(`${BASE}/omni/index.html#${view}`, { waitUntil: 'domcontentloaded' });
  await ready(page, 2010);
  await settled(page, ['wb-ag-lnd-frst-zs']);
  if (!(await page.evaluate(() => window.omniState.webgl))) { t.skip('no WebGL in this browser: the map click is not tested'); return; }
  await fitTo(page, 'TWN');
  await clickMiddle(page);
  await page.waitForFunction(() => window.omniState.lv?.readout?.iso3 === 'TWN', null, { timeout: 30000 });
  assert.match(await page.textContent('#ly-readout'), /^Taiwan: the series gives no value for it in any of its years \(1990 to 2024\)\.$/);
  assert.equal(await page.evaluate(() => { const s = document.querySelector('#ly-readout-country'); return [s.value, s.selectedOptions[0]?.textContent].join('|'); }), 'TWN|Taiwan', 'the list shows Taiwan, not a blank');
  // The list keeps its keyboard focus when the frame moves (the next frame drawn without moving the focus).
  await page.selectOption('#ly-readout-country', 'IRL');
  await page.focus('#ly-readout-country');
  await page.evaluate(() => document.querySelector('#next').click());
  await ready(page, 2011);
  await page.waitForFunction(() => /^Ireland, 2011: /.test(document.querySelector('#ly-readout')?.textContent || ''), null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'ly-readout-country', 'the focus stays on the list');
  // A frame outside the series' years: nothing drawn, the list and the readout stay, and the year has no value.
  await page.fill('#goto-year', '1989');
  await page.press('#goto-year', 'Enter');
  await ready(page, 1989);
  await page.waitForFunction(() => /^Ireland, 1989: no value \(the series holds 1990 to 2024\)\. First value: 1990, /.test(document.querySelector('#ly-readout')?.textContent || ''), null, { timeout: 30000 });
  assert.ok(!(await page.evaluate(() => window.omniState.lv.drawn)).includes('wb-ag-lnd-frst-zs'), 'nothing of it drawn');
  assert.deepEqual(errors, []);
  await page.close();
  // At 390, the legend folded: a click on France opens it, and the readout is seen. The reader asks for less motion, so
  // the readout is brought into view at once (no smooth scroll), and its box is inside the viewport (the last reader of
  // 4 December 2026: isVisible alone passed with the readout below the map and the time controls).
  page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  ({ errors } = watch(page));
  await page.goto(`${BASE}/omni/index.html#${view}`, { waitUntil: 'domcontentloaded' });
  await ready(page, 2010);
  await settled(page, ['wb-ag-lnd-frst-zs']);
  assert.equal(await page.getAttribute('#legend-fold', 'aria-expanded'), 'false', 'folded on a phone');
  assert.equal(await page.isHidden('#legend-body'), true);
  await fitTo(page, 'FRA');
  await clickMiddle(page);
  await page.waitForFunction(() => window.omniState.lv?.readout?.iso3 === 'FRA', null, { timeout: 30000 });
  assert.equal(await page.getAttribute('#legend-fold', 'aria-expanded'), 'true', 'the legend is opened');
  assert.equal(await page.isVisible('#ly-readout'), true, 'the readout is seen');
  // Brought into view at the next frame (no smooth scroll under reduced motion): its box inside the viewport.
  // (A pixel's slack: scrolled to its nearest edge, the box can end a fraction of a pixel past the viewport's.)
  const inView = () => { const r = document.querySelector('#ly-readout').getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth; };
  await page.waitForFunction(inView, null, { timeout: 5000 }).catch(() => {});
  const box = await page.evaluate(() => { const r = document.querySelector('#ly-readout').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight, w: innerWidth, left: r.left, right: r.right }; });
  assert.ok(box.top >= 0 && box.bottom <= box.h + 1 && box.left >= 0 && box.right <= box.w && box.bottom > box.top, `the readout's box is inside the viewport (${JSON.stringify(box)})`);
  assert.match(await page.textContent('#ly-readout'), /^France, 2010: /);
  // The keyboard focus stays where the click put it (the map's canvas), never moved into the legend.
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'CANVAS', 'the keyboard focus is not moved');
  assert.equal(await page.evaluate(() => document.querySelector('#legend').contains(document.activeElement)), false);
  assert.deepEqual(errors, []);
  await page.close();
});

// The last reader of 4 December 2026 on row 6: a click on Somaliland (one of the two shapes of the countries with no
// ISO3, with N. Cyprus) under a by-country fill did nothing; and the readout's disclosure opened again at every frame,
// so a reader could not keep it closed.
test('page: a shape with no ISO3 gives its map name and no value; the readout closed by the reader stays closed over Next', PAGE, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const { errors } = watch(page);
  await page.goto(`${BASE}/omni/index.html#vr=1&t=1990..2024&at=2010&show=frame&step=y&base=plain&fill=wb:AG.LND.FRST.ZS`, { waitUntil: 'domcontentloaded' });
  await ready(page, 2010);
  await settled(page, ['wb-ag-lnd-frst-zs']);
  if (!(await page.evaluate(() => window.omniState.webgl))) { t.skip('no WebGL in this browser: the map click is not tested'); return; }
  const isOpen = () => page.evaluate(() => document.querySelector('details.om-readout')?.open ?? null);
  assert.equal(await isOpen(), false, 'closed while no country is chosen');
  // Somaliland: the map fitted to a box inside it, a click at the map's middle.
  await page.waitForFunction(() => typeof window.omniFocus === 'function', null, { timeout: 30000 });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('prp:focus', { detail: { bbox: [45.0, 9.4, 46.0, 10.2] } })));
  await page.waitForFunction(() => window.omniFocus().focused, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const clickMiddle = async () => { const c = page.locator('#map canvas'); const r = await c.boundingBox(); await c.click({ position: { x: r.width / 2, y: r.height / 2 } }); };
  await clickMiddle();
  await page.waitForFunction(() => window.omniState.lv?.readout?.place === 'ne-SOL', null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.omniState.lv.readout.iso3), null, 'no code is given for it');
  assert.equal(await page.textContent('#ly-readout'), 'Somaliland: the series gives no value for it in any of its years (1990 to 2024).');
  assert.equal(await page.evaluate(() => { const s = document.querySelector('#ly-readout-country'); return [s.value, s.selectedOptions[0]?.textContent].join('|'); }), 'ne-SOL|Somaliland', 'the list shows Somaliland');
  assert.equal(await isOpen(), true, 'a choice on the map opens the readout');
  await page.locator('#ly-readout-country').waitFor({ state: 'visible', timeout: 5000 });
  // Closed by the reader: it stays closed at the next frame.
  await page.click('.om-readout > summary');
  assert.equal(await isOpen(), false);
  await page.evaluate(() => document.querySelector('#next').click());
  await ready(page, 2011);
  assert.equal(await isOpen(), false, 'closed by the reader, it stays closed over Next');
  assert.equal(await page.isVisible('#ly-readout-country'), false);
  // Opened by the reader: it stays open.
  await page.click('.om-readout > summary');
  await page.evaluate(() => document.querySelector('#next').click());
  await ready(page, 2012);
  assert.equal(await isOpen(), true, 'opened by the reader, it stays open over Next');
  // Closed again, then a new choice on the map: opened, since that is how the choice is seen.
  await page.click('.om-readout > summary');
  assert.equal(await isOpen(), false);
  await clickMiddle();
  await page.waitForFunction(() => document.querySelector('details.om-readout')?.open, null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.omniState.lv.readout.place), 'ne-SOL');
  assert.deepEqual(errors, []);
});

test('page: a tagged name opens VM\'s card by pointer and keyboard; a modifier-click goes to Wikipedia; no sideways scroll at 390 and 360, light and dark', PAGE, async t => {
  const browser = await launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  for (const [width, scheme] of [[1440, 'light'], [390, 'dark'], [360, 'light']]) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: scheme });
    // Wikipedia is never reached: a stub answers, so a modifier-click can be seen to go there.
    await ctx.route(/https:\/\/en\.wikipedia\.org\/.*/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>stub</title>' }));
    const page = await ctx.newPage();
    const { errors } = watch(page);
    await page.goto(`${BASE}/omni/index.html#vr=1&at=1934&show=frame&step=y&base=plain&fill=borders`, { waitUntil: 'domcontentloaded' });
    await ready(page, 1934);
    await page.evaluate(() => {
      const p = document.createElement('p'); p.id = 'card-test';
      p.innerHTML = '<a id="wl" href="https://en.wikipedia.org/wiki/Carlos_Mendieta">Carlos Mendieta</a> and <span id="sq" data-qid="Q879932">Mendieta</span>';
      document.querySelector('main, body').prepend(p);
    });
    await page.waitForSelector('#wl[data-jdpi-card="Q879932"]', { timeout: 30000 });
    await page.waitForSelector('#sq[data-jdpi-card="Q879932"]', { timeout: 30000 });
    // Pointer: the name opens the card, not Wikipedia.
    await page.click('#wl');
    await page.waitForSelector('#jdpi-card:not([hidden]) [data-offer="life"]', { timeout: 30000 });
    assert.equal(page.url().includes('wikipedia'), false);
    const card = page.locator('#jdpi-card');
    assert.equal(await card.getAttribute('role'), 'dialog');
    assert.equal(await page.textContent('#jdpi-card-t'), 'Carlos Mendieta');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'jdpi-card-t', 'the focus moves to the card');
    const offers = await page.$$eval('#jdpi-card [data-offer]', as => as.map(a => [a.dataset.offer, a.getAttribute('href')]));
    assert.deepEqual(offers.map(o => o[0]), ['life', 'entry', 'wiki']);
    assert.match(offers[0][1], /\/omni\/index\.html#vr=1&.*q=Q879932/);
    const look = await card.evaluate(el => { const s = getComputedStyle(el); return [s.backgroundColor, s.color]; });
    assert.notEqual(look[0], look[1], `${scheme}: the card is readable`);
    const tree = await page.locator('#jdpi-card').ariaSnapshot();
    assert.match(tree, /dialog "Carlos Mendieta"/); assert.match(tree, /link "Open on the Omni-Map/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width}: no sideways scroll with the card open`);
    // Escape shuts it and gives focus back to the name.
    await page.keyboard.press('Escape');
    assert.equal(await card.isHidden(), true);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'wl');
    // Keyboard: Enter on the focused name opens the card.
    await page.keyboard.press('Enter');
    await page.waitForSelector('#jdpi-card:not([hidden]) [data-offer="entry"]', { timeout: 30000 });
    await page.click('.jdpi-card-x');
    // A data-qid name opens it too.
    await page.click('#sq');
    await page.waitForSelector('#jdpi-card:not([hidden]) [data-offer="entry"]', { timeout: 30000 });
    await page.keyboard.press('Escape');
    // A modifier-click goes to Wikipedia, as before: a new tab, no card.
    const [tab] = await Promise.all([ctx.waitForEvent('page', { timeout: 15000 }), page.click('#wl', { modifiers: ['Control'] })]);
    await tab.waitForURL(/en\.wikipedia\.org\/wiki\/Carlos_Mendieta/, { timeout: 15000 });
    await tab.close();
    assert.equal(await card.isHidden(), true, 'no card on a modifier-click');
    if (width < 768) {
      await page.evaluate(() => document.getElementById('card-test').remove());
      await page.locator('#layers-body li[data-group="wb"] > details > summary').click();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width}: no sideways scroll with the World Bank's list open`);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
