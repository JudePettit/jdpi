// Augmented Books' pages of the books Claude translated (order step 4, Builder B; the specification's 6.5): the label before
// any chapter text, and the chip that brings it back from a deep link; the doubt signs in the English and the original,
// and the notes they open; the references beside the text; the original beside the English (a grid on a desktop, one
// column on a phone), left to right or right to left as its language is; the Fixed Stars' tables and gaps; its page
// pictures, fetched only near the page and never in full; the corrections to the shelf, the byline, the badge, the
// sources and the rights; the narrator's spoken label, said once; print; and Omni's line for a book translated by AI.
// The Xunzi and the Salt and Iron are on the shelf since the owner's decision of 5 December 2026 (the hold dropped, their
// English offered under CC BY-SA 4.0): their label and box, the Chinese beside the English, their refs and the
// Wikisource credit in their sources are tested from the repository's own files, as the other two books' are.
// Nothing leaves the computer: the fonts' stylesheet is answered empty, every Internet Archive picture and every
// Wikimedia thumbnail (the books' stills, BI-10) with a tiny JPEG (and recorded), and any other request to another host is refused and fails the test (the Omni test refuses
// the map library's CDN too, and expects the page's own message for it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import '../design/prp-voice.js';
import { pageTest, launch } from './tools/pages.mjs';
import { FAKE_SPEECH, fakeProxy } from './tools/voice-fakes.mjs';
import { aiLabel, aiByline, longDate, parseSigns, pictureUrls, fullPicture, textCcBySa, SHELF_SUFFIX, ORIGINAL_BADGE, META_RIGHTS_AI, TRANSLATED_BY_AI, SPOKEN_LABEL, OMNI_AI, ENGLISH_CC_BY_SA } from '../bibliotheca/lib/marks.js';
import { pageStrings, englishScope, translatedChapterHtml, partPath } from '../bibliotheca/neo/lib/translated.js';
import { labelPassage } from '../bibliotheca/neo/lib/narrate.js';
import { fmtEra } from '../bibliotheca/neo/lib/era.js';
import { expandBook } from '../bibliotheca/lib/terms.js'; // a book file's terms in the full form

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const SHELF = read('bibliotheca/data/index.json');
const EDICT = 'diocletian-edict', STARS = 'suwar-al-kawakib-columbia-ms-or-442', XUNZI = 'xunzi-four-chapters', SALT = 'salt-and-iron-1';
// on the shelf since 23 December 2026 (BI-36)
const POLITIK = 'weber-politik-als-beruf', WISSENSCHAFT = 'weber-wissenschaft-als-beruf', ZHENLA = 'zhenla-fengtu-ji', PAPER = 'beyond-abyssal-thinking';
const book = slug => expandBook(read(`bibliotheca/data/books/${slug}.json`));
const part = (slug, n) => read(`bibliotheca/data/${partPath(slug, n)}`);
const pad = n => String(n).padStart(2, '0');
const BASE = (process.env.JDPI_URL || '').replace(/\/$/, '');
const PAGE = BASE ? pageTest : { skip: 'set JDPI_URL to test the page (node tests/tools/run.mjs e2e tests/bibliotheca-translated-page.test.mjs)' };
const DESKTOP = { width: 1280, height: 800 }, PHONE = { width: 375, height: 812 };
// The smallest JPEG: what the Internet Archive's picture service is answered with here.
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
const local = u => /^(127\.0\.0\.1|localhost|\[::1\])$/.test(new URL(u).hostname) || !/^https?:/.test(u);

/** A page of Augmented Books in a fresh context with the routes above, the speech engine faked and the voice proxy not set
    up. { ctx, page, errors, iiif, elsewhere }. `allow` (a RegExp of hosts) are refused without failing the test. */
async function open(browser, path, { viewport = DESKTOP, speech = {}, allow = null, routes = null, context = {} } = {}) {
  const ctx = await browser.newContext({ viewport, ...context });
  const iiif = [], elsewhere = [], refused = [], stills = [];
  await ctx.route(r => !local(r.href), route => {
    const u = new URL(route.request().url());
    if (u.hostname === 'fonts.googleapis.com') return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    // The books' stills (BI-10): the front picture and the chapter bands, Wikimedia's 500 px thumbnails and the
    // manuscript's pages at 500 px, answered with the tiny JPEG and kept apart from the page pictures (iiif).
    if (u.hostname === 'upload.wikimedia.org' || (u.hostname === 'iiif.archive.org' && u.pathname.includes('/full/500,/'))) { stills.push(u.href); return route.fulfill({ status: 200, contentType: 'image/jpeg', body: JPEG }); }
    if (u.hostname === 'iiif.archive.org') { iiif.push(u.href); return route.fulfill({ status: 200, contentType: 'image/jpeg', body: JPEG }); }
    if (allow?.test(u.hostname)) { refused.push(u.href); return route.abort(); }
    elsewhere.push(u.href);
    return route.abort();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = m.location()?.url || '';
    if (/Failed to load resource/.test(m.text()) && url && !local(url)) return; // refused above, and counted there
    errors.push(`console: ${m.text()} (${url})`);
  });
  await page.addInitScript(FAKE_SPEECH, speech);
  await fakeProxy(page, { available: false });
  if (routes) await routes(page);
  await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
  return { ctx, page, errors, iiif, elsewhere, refused, stills };
}
const neo = hash => `/bibliotheca/neo/${hash}`;
// The chapter drawn (its paragraphs in #text) and, where it has originals, its part filled in.
async function chapterIn(page, n, { filled = true } = {}) {
  await page.waitForFunction(n => document.querySelector(`#text p.para[id^="c${n}-"]`), pad(n), { timeout: 30000 });
  if (filled) await page.waitForFunction(() => [...document.querySelectorAll('#text .bk-orig')].some(o => o.childNodes.length), null, { timeout: 30000 });
}
const goChapter = async (page, hash, n, opts) => { await page.evaluate(h => { location.hash = h; }, hash); await chapterIn(page, n, opts); };
const inView = (page, sel) => page.evaluate(sel => { const r = document.querySelector(sel)?.getBoundingClientRect(); return !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }, sel);
async function done(o) {
  assert.deepEqual(o.elsewhere, [], 'no request left the computer');
  assert.deepEqual(o.errors, []);
  await o.ctx.close();
}

test('marks-ai-label-first: the label stands in the book\'s front before any chapter text, open on a desktop and folded on a phone; the authorship meta comes and goes with the book', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const slug of [EDICT, STARS, XUNZI, SALT, POLITIK, WISSENSCHAFT, ZHENLA, PAPER]) {
      const b = book(slug), L = aiLabel(b);
      for (const viewport of [DESKTOP, PHONE]) {
        const o = await open(browser, neo(`#book=${slug}`), { viewport }), { page } = o;
        await page.waitForSelector('#book-ai:not([hidden])', { timeout: 30000 });
        await page.waitForSelector('#text p');
        const at = await page.evaluate(() => {
          const a = document.querySelector('#book-ai');
          return { role: a.getAttribute('role'), who: a.dataset.authorship, front: !!a.closest('.nc-book-front'), before: !!(a.compareDocumentPosition(document.querySelector('#text p')) & Node.DOCUMENT_POSITION_FOLLOWING), text: a.textContent.replace(/\s+/g, ' '), more: document.querySelector('#book-ai-more').open };
        });
        assert.deepEqual([at.role, at.who, at.front, at.before], ['note', 'ai', true, true], `${slug}: a note, in the book's front, before the text`);
        assert.ok(await page.locator('#book-ai').isVisible());
        for (const s of ['Claude', longDate(b.translator.made), b.edition.citation, 'not been checked by a scholar', ...L.open, ...L.rest]) assert.ok(at.text.includes(s.replace(/\s+/g, ' ')), `${slug}: the label says "${s.slice(0, 60)}"`);
        assert.equal(at.more, viewport === DESKTOP, `${slug} at ${viewport.width}: the rest of the label ${viewport === DESKTOP ? 'open' : 'folded'}`);
        assert.equal(await page.locator('meta[name="vm-authorship"]').count(), 1, 'the authorship meta');
        if (slug === EDICT && viewport === DESKTOP) {
          await page.selectOption('#shelf', 'the-prince');
          await page.waitForFunction(() => document.querySelector('#book-title')?.textContent === 'The Prince', null, { timeout: 30000 });
          assert.equal(await page.locator('meta[name="vm-authorship"]').count(), 0, 'gone with the book');
          assert.equal(await page.locator('#book-ai').isHidden(), true);
          assert.equal(await page.locator('#book-ai-chip').isHidden(), true);
        }
        await done(o);
      }
    }
  } finally { await browser.close(); }
});

test('label-on-deep-link: a deep link into a chapter shows the chip in view, and the paragraph', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const [hash, n, p] of [[`#book=${EDICT}&ch=7&p=c07-p40`, 7, 'c07-p40'], [`#book=${STARS}&ch=20`, 20, null]]) {
      const o = await open(browser, neo(hash)), { page } = o;
      await chapterIn(page, n, { filled: false });
      await page.waitForSelector('#book-ai-chip:not([hidden])', { timeout: 20000 });
      assert.equal(await page.textContent('#book-ai-chip'), TRANSLATED_BY_AI);
      if (p) await page.waitForFunction(p => { const r = document.getElementById(p)?.getBoundingClientRect(); return r && r.top >= 0 && r.bottom <= innerHeight; }, p, { timeout: 10000 });
      assert.ok(await inView(page, '#book-ai-chip'), `${hash}: the chip is in view`);
      // The chip opens the label's rest and brings it into view.
      await page.click('#book-ai-chip');
      await page.waitForFunction(() => document.querySelector('#book-ai-more').open, null, { timeout: 5000 });
      await page.waitForFunction(() => { const r = document.querySelector('#book-ai').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }, null, { timeout: 5000 });
      await done(o);
    }
  } finally { await browser.close(); }
});

test('marks-doubt-render: the Edict\'s 34 signs in its English and none elsewhere; the Fixed Stars\' first chapter as the build counted; Enter on a sign opens its notes', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const o = await open(browser, neo(`#book=${EDICT}&ch=0`)), { page } = o;
    let en = 0;
    for (const n of [0, 7, 17]) {
      if (n) await goChapter(page, `#book=${EDICT}&ch=${n}`, n); else await chapterIn(page, n);
      const c = await page.evaluate(() => ({ en: document.querySelectorAll('#text .bk-en .bk-doubt').length, other: document.querySelectorAll('#text .bk-orig .bk-doubt, #text .bk-notes .bk-doubt').length }));
      assert.equal(c.other, 0, `chapter ${n}: no sign in the original or the notes`);
      en += c.en;
    }
    assert.equal(en, 34);
    // Enter on a sign opens its passage's notes.
    await goChapter(page, `#book=${EDICT}&ch=0`, 0);
    const id = await page.evaluate(() => { const s = document.querySelector('#text .bk-doubt[data-notes]'); s.scrollIntoView({ block: 'center' }); s.focus(); return s.dataset.notes; });
    assert.equal(await page.evaluate(id => document.getElementById(id).open, id), false);
    await page.keyboard.press('Enter');
    await page.waitForFunction(id => document.getElementById(id).open, id, { timeout: 5000 });
    // Escape closes them and gives the focus back to the sign (second readers, step 4: the page, fault 1).
    assert.equal(await page.evaluate(id => document.activeElement === document.querySelector(`#${id} > summary`), id), true, 'the focus is on the notes');
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !document.getElementById(id).open, id, { timeout: 5000 });
    assert.equal(await page.evaluate(id => document.activeElement?.dataset?.notes === id && document.activeElement.classList.contains('bk-doubt'), id), true, 'the focus is back on the sign');
    // Enter again, then Escape with the focus moved back to the sign: closed as well.
    await page.keyboard.press('Enter');
    await page.waitForFunction(id => document.getElementById(id).open, id, { timeout: 5000 });
    await page.evaluate(id => document.querySelector(`.bk-doubt[data-notes="${id}"]`).focus(), id);
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !document.getElementById(id).open, id, { timeout: 5000 });
    await done(o);

    const b = book(STARS), c1 = b.chapters.find(c => c.n === 1), p1 = part(STARS, 1);
    const f = await open(browser, neo(`#book=${STARS}&ch=1`));
    await chapterIn(f.page, 1);
    const got = await f.page.evaluate(() => ({ en: document.querySelectorAll('#text .bk-en .bk-doubt').length, orig: document.querySelectorAll('#text .bk-orig .bk-doubt').length, notes: document.querySelectorAll('#text .bk-notes .bk-doubt').length }));
    assert.equal(got.en, c1.paragraphs.reduce((k, p) => k + parseSigns(p.text, { scope: englishScope(c1) }).length, 0), 'the English');
    assert.equal(got.orig, p1.pages.reduce((k, pg) => k + pageStrings(pg).reduce((j, s) => j + parseSigns(s, { scope: 'persian' }).length, 0), 0), 'the original');
    assert.equal(got.notes, 0);
    await done(f);
  } finally { await browser.close(); }
});

test('refs: every passage and line has its reference beside the text, not in it; no footnote mark', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const [slug, n] of [[EDICT, 7], [STARS, 1], [XUNZI, 9], [SALT, 1]]) {
      const o = await open(browser, neo(`#book=${slug}&ch=${n}`)), { page } = o;
      await chapterIn(page, n);
      const r = await page.evaluate(() => {
        const items = [...document.querySelectorAll('#text .bk-pair, #text .bk-line')];
        return { items: items.length, missing: items.filter(x => !x.querySelector(':scope > .bk-ref')?.textContent.trim()).length, inside: document.querySelectorAll('#text p .bk-ref').length, fn: document.querySelectorAll('#text sup.fn').length };
      });
      assert.ok(r.items > 0);
      assert.deepEqual([r.missing, r.inside, r.fn], [0, 0, 0], `${slug} ${n}`);
      await done(o);
    }
  } finally { await browser.close(); }
});

test('original: beside the English on a desktop, under it on a phone; Latin, Greek and Persian as they are; only italics kept', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const viewport of [DESKTOP, PHONE]) {
      const o = await open(browser, neo(`#book=${EDICT}&ch=0`), { viewport }), { page } = o;
      await chapterIn(page, 0);
      const cols = await page.evaluate(() => getComputedStyle(document.querySelector('#text .bk-pair')).gridTemplateColumns.split(' ').length);
      assert.equal(cols, viewport === DESKTOP ? 2 : 1, `${viewport.width}: ${cols} columns`);
      if (viewport === DESKTOP) {
        for (const [n, lang] of [[0, 'la'], [7, 'la'], [17, 'grc']]) {
          if (n) await goChapter(page, `#book=${EDICT}&ch=${n}`, n);
          // the drawn denarius sign (R8, step 4 round 3) is the page's own, not the original's: left out of the tag check
          const r = await page.evaluate(() => { const os = [...document.querySelectorAll('#text .bk-orig')]; const den = [...document.querySelectorAll('#text .bk-orig .bk-den')]; return { langs: [...new Set(os.map(x => x.lang))], esc: os.some(x => x.innerHTML.includes('&lt;i&gt;')), i: document.querySelectorAll('#text .bk-orig i').length, tags: [...new Set([...document.querySelectorAll('#text .bk-orig *')].filter(x => !x.closest('.bk-den')).map(x => x.localName))], den: den.length, denOk: den.every(d => d.getAttribute('role') === 'img' && d.getAttribute('aria-label') === 'denarius sign' && d.querySelector('svg') && d.textContent === '\u{10196}' && d.getBoundingClientRect().width > 0), chars: os.reduce((k, x) => k + (x.textContent.match(/\u{10196}/gu) || []).length, 0) }; });
          assert.deepEqual(r.langs, [lang], `chapter ${n}`);
          assert.equal(r.esc, false, 'no escaped italics');
          assert.deepEqual(r.tags.filter(t => t !== 'i'), [], 'no tag but <i>');
          if (n === 7) assert.ok(r.i > 0, 'chapter 7 has its italics');
          if (n === 7) assert.ok(r.den > 0 && r.denOk && r.chars === r.den, `chapter 7: each denarius sign drawn, named and kept as the character (${r.den} drawn, ${r.chars} in the text)`);
        }
      }
      await done(o);
    }
    const f = await open(browser, neo(`#book=${STARS}&ch=1`), { viewport: PHONE });
    await chapterIn(f.page, 1);
    assert.deepEqual(await f.page.evaluate(() => [...new Set([...document.querySelectorAll('#text .bk-orig')].map(x => `${x.lang} ${x.dir}`))]), ['fa rtl']);
    assert.equal(await f.page.evaluate(() => getComputedStyle(document.querySelector('#text .bk-page-body')).gridTemplateColumns.split(' ').length), 1, 'one column on a phone');
    await done(f);
    // the Chinese books: the Chinese beside the English on a desktop, under it on a phone, as it is (no tag)
    for (const [slug, n] of [[XUNZI, 9], [SALT, 1]]) for (const viewport of [DESKTOP, PHONE]) {
      const c = await open(browser, neo(`#book=${slug}&ch=${n}`), { viewport });
      await chapterIn(c.page, n);
      const r = await c.page.evaluate(() => { const os = [...document.querySelectorAll('#text .bk-orig')]; return { cols: getComputedStyle(document.querySelector('#text .bk-pair')).gridTemplateColumns.split(' ').length, langs: [...new Set(os.map(x => x.lang))], tags: [...new Set([...document.querySelectorAll('#text .bk-orig *')].map(x => x.localName))], first: os[0]?.textContent }; });
      assert.equal(r.cols, viewport === DESKTOP ? 2 : 1, `${slug} at ${viewport.width}: ${r.cols} columns`);
      assert.deepEqual(r.langs, ['lzh-Hant'], slug);
      const p = part(slug, n), first = book(slug).chapters.find(ch => ch.n === n).paragraphs[0];
      assert.equal(r.first, p.originals[first.id], `${slug}: the first passage's Chinese as it is`);
      await done(c);
    }
  } finally { await browser.close(); }
});

test('bidi: Persian runs in the English are isolated right to left; a table cell with an arrow is set left to right, each side isolated', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const b = book(STARS), c1 = b.chapters.find(c => c.n === 1), html = translatedChapterHtml(c1, part(STARS, 1), b);
    const want = (html.match(/<td dir="ltr"><bdi/g) || []).length;
    assert.ok(want > 0, 'chapter 1 has arrow cells');
    const o = await open(browser, neo(`#book=${STARS}&ch=1`)), { page } = o;
    await chapterIn(page, 1);
    const r = await page.evaluate(() => ({
      runs: document.querySelectorAll('#text .bk-en .bk-run[lang="fa"][dir="rtl"]').length,
      cells: [...document.querySelectorAll('#text td[dir="ltr"]')].map(td => [...td.children].filter(x => x.localName === 'bdi').map(x => x.dir).join(' ')),
    }));
    assert.ok(r.runs > 0, 'Persian runs in the English');
    assert.equal(r.cells.length, want);
    assert.ok(r.cells.every(c => c === 'rtl ltr'), 'the reading right to left, what it gives left to right');
    await done(o);
  } finally { await browser.close(); }
});

test('pictures: only the small picture, only near the page, each with its link to the full picture; the credit as given', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const b = book(STARS), o = await open(browser, neo(`#book=${STARS}&ch=0`)), { page } = o;
    await chapterIn(page, 0);
    const H = DESKTOP.height;
    const figures = () => page.evaluate(() => [...document.querySelectorAll('#text .bk-pic')].map(f => {
      const img = f.querySelector('img'), a = f.querySelector('figcaption a'), r = img.getBoundingClientRect();
      return { n: +f.closest('.bk-page').dataset.image, src: img.getAttribute('src'), data: img.dataset.src, top: r.top, bottom: r.bottom, link: a?.getAttribute('href'), linkText: a?.textContent, show: !f.querySelector('[data-show]').hidden };
    }));
    // At rest where the chapter opens, then with the first picture scrolled into view: a picture is asked for once it
    // comes within 800 px of the window, and not before.
    await page.waitForTimeout(800);
    const seen = new Set();
    for (const step of ['opened', 'scrolled']) {
      if (step === 'scrolled') {
        await page.evaluate(() => document.querySelector('#text .bk-pic img').scrollIntoView({ block: 'center' }));
        await page.waitForFunction(() => document.querySelector('#text .bk-pic img[src]'), null, { timeout: 10000 });
        await page.waitForTimeout(800);
      }
      const figs = await figures();
      assert.ok(figs.length > 3);
      for (const f of figs) {
        const near = f.top < H + 800 && f.bottom > -800;
        if (near) seen.add(f.n);
        assert.equal(!!f.src, seen.has(f.n), `${step}: image ${f.n} at ${Math.round(f.top)}: ${seen.has(f.n) ? 'loaded, having come near' : 'not loaded, never near'}`);
        assert.equal(f.show, !f.src, 'the button to show it, only while it is not shown');
      }
    }
    const figs = await figures();
    for (const f of figs) {
      const url = pictureUrls(b.pictures, f.n);
      assert.equal(f.data, url.small);
      assert.match(f.data, /\/full\/600,\/0\/default\.jpg$/);
      assert.deepEqual([f.link, f.linkText], [url.full, fullPicture(f.n)], `image ${f.n}: its link to the full picture`);
    }
    assert.ok(seen.size >= 1);
    assert.deepEqual([...new Set(o.iiif)].sort(), figs.filter(f => f.src).map(f => f.data).sort(), 'only the pictures near the page were asked for');
    // A far one on request.
    const far = figs.find(f => !f.src);
    // Pressed where it stands: a Playwright click scrolls to it first, the picture then comes near and loads by itself,
    // and the button is gone before the press.
    await page.evaluate(n => document.querySelector(`#img-${n}-0 [data-show], .bk-page[data-image="${n}"] [data-show]`).click(), far.n);
    await page.waitForFunction(n => document.querySelector(`.bk-page[data-image="${n}"] .bk-pic img[src]`), far.n, { timeout: 5000 });
    assert.ok(o.iiif.includes(far.data));
    assert.ok(o.iiif.every(u => /\/full\/600,\/0\/default\.jpg$/.test(u) && !u.includes('/full/max/')), 'never the full picture');
    assert.equal(await page.locator('#text .bk-credit').count(), 1, 'the credit once, under the first picture');
    assert.equal(await page.locator('#text figure.bk-pic').first().locator('figcaption .bk-credit').count(), 1, 'in the first picture\'s caption');
    assert.equal((await page.textContent('#text .bk-credit')).trim(), b.pictures.credit, 'the credit exactly as given');
    await done(o);
  } finally { await browser.close(); }
});

test('gaps: chapter 43 is one gap; chapters 20 and 44 open with one', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const o = await open(browser, neo(`#book=${STARS}&ch=43`)), { page } = o;
    await chapterIn(page, 43, { filled: false });
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#text p.para')].map(p => p.classList.contains('gap'))), [true]);
    assert.ok(await page.getAttribute('#text p.gap', 'data-cause'));
    for (const n of [20, 44]) {
      await goChapter(page, `#book=${STARS}&ch=${n}`, n, { filled: false });
      assert.equal(await page.evaluate(() => document.querySelector('#text p.para').classList.contains('gap')), true, `chapter ${n}`);
    }
    await done(o);
  } finally { await browser.close(); }
});

test('corrections: the shelf, the byline, the badge, the sources\' translation and rights, and the shelf\'s rights clause', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const slug of [EDICT, STARS, XUNZI, SALT, POLITIK, WISSENSCHAFT, ZHENLA, PAPER]) {
      const b = book(slug), o = await open(browser, neo(`#book=${slug}`)), { page } = o;
      await page.waitForFunction(t => document.querySelector('#book-title')?.textContent === t, b.title, { timeout: 30000 });
      await page.waitForSelector('#src-translation', { timeout: 20000 });
      const opt = await page.textContent(`#shelf option[value="${slug}"]`);
      assert.ok(opt.endsWith(SHELF_SUFFIX), `the shelf: ${opt}`);
      const a = b.author, life = Number.isFinite(a.born) && Number.isFinite(a.died) ? ` (${fmtEra([a.born, a.died])})` : '';
      assert.equal(await page.textContent('#byline'), aiByline(a.name + life, b.translator.made, b.sourceTranslator));
      const meta = await page.textContent('#book-meta');
      if (slug === EDICT) assert.ok(meta.includes(`${ORIGINAL_BADGE} US · UK · EU`), meta);
      else assert.ok(!meta.includes(ORIGINAL_BADGE), meta);
      const rights = await page.textContent('#src-rights');
      // the Chinese books' rights paragraph is the registry's wording (translated.mjs, basis), which speaks of the Wikisource and
      // Commons statements and of the licence box: no "null" and no "©" there either
      // (and so do the books of 23 December 2026, whose English has a licence too: a book with rights.english may say "licence")
      assert.doesNotMatch(rights, b.rights.english ? /null|©/i : /null|©|licen/i, rights);
      assert.equal(await page.textContent('#src-translation span'), aiLabel(b).text);
      // The shelf's rights clause counts the AI translations of the shelf the page shows (app.js); the Papers shelf has
      // its own clause, an open licence credited on each paper, which holds for the translated paper too (its English
      // is under CC BY 4.0). Corrected on 24 December 2026: the line had counted the translations of every shelf.
      const shelfOf = r => r.shelf || 'books', here = shelfOf(SHELF.books.find(r => r.slug === slug)), metaText = await page.textContent('#meta');
      if (here === 'papers') assert.ok(metaText.includes('open licence (CC BY)'), metaText);
      else assert.ok(metaText.includes(META_RIGHTS_AI(SHELF.books.filter(r => shelfOf(r) === here && r.translatorKind === 'ai').length)), metaText);
      if (slug === STARS) assert.ok((await page.textContent('#sources')).includes(b.pictures.credit), 'the pictures\' credit');
      await done(o);
    }
  } finally { await browser.close(); }
});

// A plain PNG of w × h pixels (a page picture of another shape than canvas 1's 600 × 965).
function png(w, h) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0;
  const rows = Buffer.alloc((w + 1) * h, 128); for (let y = 0; y < h; y++) rows[y * (w + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
test('second readers\' faults: a picture keeps its own shape; a Persian sign with no letter runs right to left; no working file or private path is shown', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    // (page, fault 1) a picture 601 × 1045, as image 27 is, is drawn in its own shape once it has come
    const PIC = png(601, 1045);
    const o = await open(browser, neo(`#book=${STARS}&ch=1`), { routes: page => page.route('https://iiif.archive.org/**', r => r.fulfill({ status: 200, contentType: 'image/png', body: PIC })) }), { page } = o;
    await chapterIn(page, 1);
    await page.evaluate(() => document.querySelector('#text .bk-pic img').scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => { const i = document.querySelector('#text .bk-pic img[src]'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
    const shape = await page.evaluate(() => { const i = document.querySelector('#text .bk-pic img[src]'), r = i.getBoundingClientRect(); return { w: r.width, h: r.height, nw: i.naturalWidth, nh: i.naturalHeight }; });
    assert.deepEqual([shape.nw, shape.nh], [601, 1045]);
    assert.ok(Math.abs(shape.h / shape.w - 1045 / 601) < 0.02, `drawn ${Math.round(shape.w)} × ${Math.round(shape.h)}, not in the picture's own shape`);
    // (page, fault 2) every sign in the Persian runs right to left unless its first letter is Latin: "{۷}" and "⟨?۲⟩"
    // as "⟨?فرع⟩" do
    const dirs = await page.evaluate(() => [...document.querySelectorAll('#text .bk-orig .bk-doubt')].map(s => [s.textContent, getComputedStyle(s).direction]));
    assert.ok(dirs.length > 50, `${dirs.length} signs in chapter 1's Persian`);
    const noLetter = dirs.filter(([s]) => !/\p{L}/u.test(s));
    assert.ok(noLetter.length > 0, 'chapter 1 has signs with no letter');
    for (const [s, d] of dirs) assert.equal(d, /^[^\p{L}]*\p{Script=Latin}/u.test(s) ? 'ltr' : 'rtl', s);
    await done(o);
    // (truth, faults 1, 8 and 10) the Edict's introduction and sources: no path on a disk, no working file; Mommsen's
    // italic in the key is italic, not "<i>" as text
    const e = await open(browser, neo(`#book=${EDICT}`));
    await e.page.waitForSelector('#src-translation', { timeout: 20000 });
    for (const sel of ['#book-intro-body', '#sources']) {
      const html = await e.page.innerHTML(sel);
      assert.doesNotMatch(html, /(?<![\w.-])[A-Za-z]:[\\/]|OneDrive|[\\/]Users[\\/]|\.md\b|&lt;\/?i&gt;/, sel);
    }
    assert.ok(await e.page.evaluate(() => [...document.querySelectorAll('#sources p')].some(p => p.querySelector('b')?.textContent.endsWith("'s signs.") && p.querySelector('i'))), 'the key shows Mommsen\'s italic as italic');
    await done(e);
    const s = await open(browser, neo(`#book=${STARS}`));
    await s.page.waitForSelector('#book-intro-body p', { state: 'attached', timeout: 20000 });
    assert.doesNotMatch(await s.page.innerHTML('#book-intro-body'), /\.md\b|survey\//, 'the Fixed Stars\' introduction names no working file');
    await done(s);
  } finally { await browser.close(); }
});

test('narrator: the spoken label is said first, shown and not marked in the text; not again after a chapter change', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const label = labelPassage().units.map(u => u.text);
    const o = await open(browser, neo(`#book=${EDICT}&ch=7&pane=terms&ar=1`), { speech: { ms: 400 } }), { page } = o;
    await chapterIn(page, 7);
    await page.waitForSelector('#nar:not([hidden])', { timeout: 20000 });
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.__spoken.length >= 1, null, { timeout: 10000 });
    assert.equal((await page.evaluate(() => window.__spoken[0])).text, label[0]);
    await page.waitForFunction(t => document.querySelector('#nar-msg-text')?.textContent === t, SPOKEN_LABEL, { timeout: 3000 });
    assert.equal(await page.evaluate(() => [...(CSS.highlights.get('nc-say') || [])].length), 0, 'nothing in the text is marked while the label is said');
    await page.waitForFunction(n => window.__spoken.length >= n + 2, label.length, { timeout: 20000 });
    const said = await page.evaluate(() => window.__spoken.map(s => s.text));
    assert.deepEqual(said.slice(0, label.length), label);
    assert.ok(!label.includes(said[label.length]), 'then the chapter');
    await page.waitForFunction(t => document.querySelector('#nar-msg-text')?.textContent !== t, SPOKEN_LABEL, { timeout: 5000 });
    // The next chapter: the label is not said again on this visit.
    const before = said.length;
    await goChapter(page, `#book=${EDICT}&ch=17&pane=terms&ar=1`, 17);
    if (!(await page.evaluate(() => window.__narrator.playing))) await page.keyboard.press('r');
    await page.waitForFunction(n => window.__spoken.length >= n + 2, before + 1, { timeout: 20000 });
    const after = await page.evaluate(n => window.__spoken.slice(n).map(s => s.text), before + 1);
    assert.ok(!after.some(t => label.includes(t)), `not said again: ${JSON.stringify(after.slice(0, 2))}`);
    await page.keyboard.press('r');
    await done(o);
  } finally { await browser.close(); }
});

test('marks-cc-by-sa: a Chinese book\'s sources credit Chinese Wikisource, link its pages with their revisions and the licence, and list every change; its label offers the English under CC BY-SA 4.0', PAGE, async () => {
  // from the repository's own files since the owner's decision of 5 December 2026 (until then the held books were
  // served to the page from their folders outside it)
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const slug of [XUNZI, SALT]) {
      const b = book(slug), e = b.edition;
      const o = await open(browser, neo(`#book=${slug}`)), { page } = o;
      await page.waitForSelector('#src-translation', { timeout: 30000 });
      const text = await page.evaluate(() => { const p = [...document.querySelectorAll('#sources p')].find(p => p.querySelector('b')?.textContent === 'Text.'); return p && { text: p.textContent.replace(/\s+/g, ' '), links: [...p.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href')]) }; });
      assert.ok(text, `${slug}: a Text. line`);
      const pages = e.pages?.length ? e.pages.map(p => ({ label: p.juan ?? p.label, url: p.url, revision: p.revision })) : [{ url: e.url, revision: e.revision }];
      const segs = textCcBySa({ indexUrl: e.pages?.length ? e.url : null, indexRevision: e.pages?.length ? e.revision : null, contentsUrl: e.contents?.url ?? null, contentsRevision: e.contents?.revision ?? null, pages, licenceUrl: e.textLicence.url, changes: e.changes || [] });
      assert.match(text.text, /Chinese Wikisource/);
      assert.equal(e.textLicence.url, 'https://creativecommons.org/licenses/by-sa/4.0/');
      assert.deepEqual(text.links, segs.filter(s => s.href).map(s => [s.text, s.href]), `${slug}: the index, contents, juan and licence links`);
      for (const r of [e.revision, e.contents?.revision, ...pages.map(p => p.revision)].filter(r => r != null)) assert.ok(text.text.includes(`(revision ${r})`), `${slug}: revision ${r}`);
      if (slug === XUNZI) assert.deepEqual([e.revision, e.contents?.revision], [1398233, 2653233], 'the Xunzi: the index and contents revisions, from its record');
      else assert.equal(e.revision, 2653286, 'the Salt and Iron: its revision, from its record');
      for (const c of e.changes || []) assert.ok(text.text.includes(c.replace(/\s+/g, ' ')), `${slug}: the change "${c.slice(0, 40)}"`);
      const label = await page.textContent('#src-translation span');
      assert.equal(label, aiLabel(b).text);
      assert.ok(label.endsWith(ENGLISH_CC_BY_SA), `${slug}: the label offers the English under CC BY-SA 4.0`);
      assert.ok((await page.textContent('#book-ai')).includes(ENGLISH_CC_BY_SA), `${slug}: and so does the box`);
      await done(o);
    }
  } finally { await browser.close(); }
});

test('print: the notes, the label and the introduction open, one column; back as they were after', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const o = await open(browser, neo(`#book=${EDICT}&ch=7`)), { page } = o;
    await chapterIn(page, 7);
    const was = await page.evaluate(() => [...document.querySelectorAll('#text details, #book-ai-more, #book-intro')].map(d => d.open));
    await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
    await page.emulateMedia({ media: 'print' });
    const r = await page.evaluate(() => ({ open: [...document.querySelectorAll('#text details, #book-ai-more, #book-intro')].every(d => d.open), cols: getComputedStyle(document.querySelector('#text .bk-pair')).gridTemplateColumns.split(' ').length }));
    assert.deepEqual(r, { open: true, cols: 1 });
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#text details, #book-ai-more, #book-intro')].map(d => d.open)), was);
    await done(o);
  } finally { await browser.close(); }
});

test('omni: a view opened from a passage of the Edict says the book is translated by AI', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    // The map library's CDN is refused (no network here); the page says so and still writes its card.
    const o = await open(browser, `/omni/index.html#vr=1&t=290..310&at=301&q=Q43107&from=neo:${EDICT}/7/c07-p01`, { allow: /^cdn\.jsdelivr\.net$/ }), { page } = o;
    const title = SHELF.books.find(b => b.slug === EDICT).title;
    await page.waitForFunction(s => [...document.querySelectorAll('a')].some(a => a.textContent.includes(s)), `${title}${OMNI_AI} · chapter 7`, { timeout: 30000 });
    // The page's own message for the refused library is no error of this test; anything else is.
    o.errors = o.errors.filter(e => !/maplibre|cdn\.jsdelivr/i.test(e));
    await done(o);
  } finally { await browser.close(); }
});
