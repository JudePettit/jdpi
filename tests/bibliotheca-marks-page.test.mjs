// The page side of the books Claude translated (order step 4, Builder B), its pure parts in Node: every word that says
// a book was translated by AI comes from the one table (bibliotheca/lib/marks.js), never a copy (marks-one-table); the
// page reads the Fixed Stars' original for signs by the builder's own rule (pageStrings and build-translated.mjs's
// tableStrings), and draws every sign the build counted, in the English and in the original, and none in the notes; the
// Edict's originals keep their italics and nothing else; rows and gaps carry their kind. No browser, no network: the page
// tests are in tests/bibliotheca-translated-page.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSigns, GAP_CAUSE, WORDS_PROSE, ORIGINAL_TEXTS_PD, ENGLISH_CC_BY_SA } from '../bibliotheca/lib/marks.js';
import { tableStrings, TABLE_SKIP as BUILD_SKIP } from '../bibliotheca/scripts/build-translated.mjs';
import { pageStrings, TABLE_SKIP, translatedChapterHtml, partFills, originalHtml, tableHtml, englishScope, partPath, DENARIUS, DENARIUS_HTML, DENARIUS_LABEL, denariusHtml } from '../bibliotheca/neo/lib/translated.js';
import { paragraphHtml } from '../bibliotheca/neo/lib/text.js';
import { expandBook } from '../bibliotheca/lib/terms.js'; // a book file's terms in the full form

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const EDICT = 'diocletian-edict', STARS = 'suwar-al-kawakib-columbia-ms-or-442';
const book = slug => expandBook(read(`bibliotheca/data/books/${slug}.json`));
const part = (slug, n) => read(`bibliotheca/data/${partPath(slug, n)}`);
const count = (html, cls) => (html.match(new RegExp(`class="${cls}"`, 'g')) || []).length;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('marks-one-table: the six files that name a translation by AI import marks.js and hold none of its words', () => {
  const FILES = ['bibliotheca/neo/app.js', 'bibliotheca/neo/lib/narrate.js', 'bibliotheca/neo/lib/translated.js', 'lake/scripts/adapters.mjs', 'integration/scripts/llms.mjs', 'omni/app.js'];
  // step 4 round 3 adds the rulings' new words: the gap causes (R9), the prose count (R5), the original texts' public
  // domain (R10) and the source translation (R4); the owner's decision of 5 December 2026 the English's licence
  // sentence (the redaction key it removed is in no file: see the test below)
  const WORDS = ['Translated by AI', 'English by AI', 'translated by AI', 'translated by Claude', 'an AI model', 'No scholar', 'Original text public domain', 'not checked by a scholar',
    ...Object.values(GAP_CAUSE), WORDS_PROSE, ORIGINAL_TEXTS_PD, 'translation identified as', ENGLISH_CC_BY_SA];
  for (const f of FILES) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    assert.match(src, /import\s*\{[^}]*\}\s*from\s*'(?:\.\.\/)+(?:bibliotheca\/)?lib\/marks\.js'/, `${f} imports marks.js`);
    for (const w of WORDS) assert.doesNotMatch(src, new RegExp(esc(w)), `${f} holds "${w}": take it from marks.js`);
  }
});

test('the page reads the Fixed Stars\' original by the builder\'s rule: pageStrings is [persian, ...tableStrings], over every page of every part', () => {
  assert.equal(TABLE_SKIP.source, BUILD_SKIP.source, 'the same rule');
  assert.equal(TABLE_SKIP.flags, BUILD_SKIP.flags);
  const b = book(STARS);
  let pages = 0;
  for (const n of b.parts.chapters) for (const pg of part(STARS, n).pages || []) {
    pages++;
    assert.deepEqual(pageStrings(pg), [pg.persian ?? '', ...tableStrings(pg.table ?? null)], `chapter ${n}, image ${pg.n}`);
  }
  assert.equal(pages, b.chapters.reduce((k, c) => k + (c.pages || []).length, 0), 'every page the chapters list');
});

test('marks-doubt-render (Node half): the Edict draws 34 signs in its English and none in its originals or notes', () => {
  const b = book(EDICT);
  let en = 0, rest = 0;
  for (const c of b.chapters) {
    const p = part(EDICT, c.n), html = translatedChapterHtml(c, p, b);
    en += count(html, 'bk-doubt');
    for (const f of partFills(c, p)) rest += count(f.html, 'bk-doubt');
  }
  assert.equal(en, 34);
  assert.equal(rest, 0);
});

test('marks-doubt-render (Node half): the Fixed Stars draws a span for every sign of its English and of its original', () => {
  const b = book(STARS);
  for (const c of b.chapters) {
    const p = part(STARS, c.n), html = translatedChapterHtml(c, p, b);
    const english = c.paragraphs.reduce((k, x) => k + parseSigns(x.text, { scope: englishScope(c) }).length, 0);
    const original = (p.pages || []).reduce((k, pg) => k + pageStrings(pg).reduce((j, s) => j + parseSigns(s, { scope: 'persian' }).length, 0), 0);
    const filled = partFills(c, p).filter(f => f.sel.startsWith('.bk-orig')).reduce((k, f) => k + count(f.html, 'bk-doubt'), 0);
    assert.equal(count(html, 'bk-doubt'), english + original, `chapter ${c.n}: drawn with its part`);
    assert.equal(filled, original, `chapter ${c.n}: the original filled in later`);
    const notes = partFills(c, p).filter(f => f.sel.startsWith('#notes')).reduce((k, f) => k + count(f.html, 'bk-doubt'), 0);
    assert.equal(notes, 0, `chapter ${c.n}: no sign is drawn in the notes`);
  }
});

test('the Edict\'s originals: its <i> kept, any other tag escaped; the denarius sign drawn (R8)', () => {
  assert.equal(originalHtml('a <i>b</i> <b>c</b> & d'), 'a <i>b</i> &lt;b&gt;c&lt;/b&gt; &amp; d');
  const b = book(EDICT);
  let italics = 0, signs = 0, drawn = 0;
  for (const c of b.chapters) for (const f of partFills(c, part(EDICT, c.n))) {
    if (!f.sel.startsWith('.bk-orig')) continue;
    italics += (f.html.match(/<i>/g) || []).length;
    drawn += f.html.split(DENARIUS_HTML).length - 1;
    // the drawn sign is the page's own (R8); with it put back as the bare character, no tag but <i> is left
    const bare = f.html.split(DENARIUS_HTML).join(DENARIUS);
    signs += bare.split(DENARIUS).length - 1;
    assert.doesNotMatch(bare.replace(/<\/?i>/g, ''), /<[a-z/]/i, 'no other tag');
  }
  assert.ok(italics > 0, 'chapter 7 has italics');
  assert.ok(signs > 0 && drawn === signs, `every denarius sign of the originals is drawn (${drawn} of ${signs})`);
  // the drawing: an image named for a screen reader, the character kept inside it for copying, nothing drawn in a tag
  assert.ok(DENARIUS_HTML.startsWith(`<span class="bk-den" role="img" aria-label="${DENARIUS_LABEL}"><svg aria-hidden="true"`), 'an image with its name');
  assert.ok(DENARIUS_HTML.endsWith(`</svg><span class="bk-den-c">${DENARIUS}</span></span>`), 'the character kept inside it');
  assert.equal(DENARIUS_LABEL, 'denarius sign');
  assert.equal(denariusHtml(`<a title="${DENARIUS}">x${DENARIUS}</a>`), `<a title="${DENARIUS}">x${DENARIUS_HTML}</a>`, 'the text drawn, an attribute left');
  assert.equal(denariusHtml('no sign'), 'no sign');
  assert.doesNotMatch(readFileSync(join(ROOT, 'bibliotheca/neo/lib/translated.js'), 'utf8'), /style=|#[0-9a-f]{3,6}\b/i, 'no style in the script: styles.css holds them');
});

test('rows and gaps carry their kind; a gap says its cause', () => {
  assert.match(paragraphHtml({ id: 'c01-r01', kind: 'row', text: 'a  b' }, {}), /^<p class="para row"[^>]*>a  b<\/p>$/);
  const gap = paragraphHtml({ id: 'c43-g01', kind: 'gap', cause: 'repeat photo', text: '[x]' }, {});
  assert.match(gap, /^<p class="para gap"[^>]* data-cause="repeat photo"/);
  const b = book(STARS);
  const c43 = b.chapters.find(c => c.n === 43);
  const html = translatedChapterHtml(c43, part(STARS, 43), b);
  assert.equal((html.match(/<p class="para gap"/g) || []).length, 1, 'chapter 43 is one gap');
  assert.equal((html.match(/<p class="para/g) || []).length, 1);
  // R9: the cause in words from marks.js, beside the gap's paragraph (outside it, so the narrator's text is unchanged)
  const cause = c43.paragraphs[0].cause;
  assert.ok(GAP_CAUSE[cause], `chapter 43's cause (${cause}) has its words`);
  assert.ok(html.includes(`<span class="bk-cause">${GAP_CAUSE[cause]}</span><p class="para gap"`), 'the cause is shown in words before the gap');
});

test('no redaction key: nothing is cut from the notes (the owner\'s decision of 5 December 2026), so no chapter says what "[…]" is', () => {
  // until then a book with a redaction showed "[…] stands where a note quoted the words of another translator or
  // editor …" where its notes began (R1 (c)); the sentence is gone from marks.js, the page, its styles and print
  const KEY_WORDS = 'stands where a note quoted the words of another translator';
  for (const f of ['bibliotheca/lib/marks.js', 'bibliotheca/neo/lib/translated.js', 'bibliotheca/neo/app.js', 'bibliotheca/neo/styles.css', 'bibliotheca/neo/index.html']) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    assert.ok(!src.includes(KEY_WORDS) && !src.includes('bk-notes-key') && !src.includes('REDACTION_KEY'), `${f}: no redaction key`);
  }
  for (const slug of [EDICT, STARS, 'xunzi-four-chapters', 'salt-and-iron-1', 'weber-politik-als-beruf', 'weber-wissenschaft-als-beruf', 'zhenla-fengtu-ji', 'beyond-abyssal-thinking']) {
    const b = book(slug);
    assert.ok(!('redactions' in b.counts), `${slug}: no count of redactions`);
    for (const c of b.chapters) {
      const html = translatedChapterHtml(c, part(slug, c.n), b);
      assert.ok(!html.includes('bk-notes-key') && !html.includes('[…]'), `${slug} chapter ${c.n}: no key and no "[…]"`);
    }
  }
});

test('a table: a blank cell stays; a cell with an arrow is set left to right, each side isolated', () => {
  const { html } = tableHtml({ rows: [{ n: '1', cells: ['', 'الف → ب'] }] });
  assert.match(html, /<td class="bk-blank"><\/td>/);
  assert.match(html, /<td dir="ltr"><bdi dir="rtl" lang="fa">الف<\/bdi> → <bdi dir="ltr">ب<\/bdi><\/td>/);
  // A sign that spans the arrow keeps the cell whole.
  assert.doesNotMatch(tableHtml({ rows: [{ cells: ['⟨?الف → ب⟩'] }] }).html, /<bdi/);
});

test('a table: what an object or array under a skipped key (a note, the English) holds is escaped, never read for signs', () => {
  // second readers, step 4: code 4 (the skip was not passed down into an object under a skipped key)
  const { notes, html } = tableHtml({ rows: [{ n: '1', cells: ['ب'], note: { a: '⟨?x⟩ (red, y)', b: ['{z}'] } }], english: { c: '⟨?w⟩' } });
  assert.equal(notes.length, 1);
  assert.doesNotMatch(notes[0], /bk-doubt/, 'the row note\'s object is escaped');
  assert.match(notes[0], /⟨\?x⟩ \(red, y\)/);
  assert.doesNotMatch(html.split('</table>')[1], /bk-doubt/, 'the table\'s English object is escaped');
});
