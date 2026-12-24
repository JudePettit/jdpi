/* The reader's text for a book Claude translated (order step 4; the marks design of 4 December 2026): the English with
   its references, its doubt signs and its original-script runs marked, the original beside it, the notes under each
   passage, and for the manuscript (the Book of the Fixed Stars) each page of the copy with its Persian, its table, its
   picture and its notes. Pure (no DOM): the page renders with it and the tests call it in Node.

   Every word of the interface comes from the one table (bibliotheca/lib/marks.js); the book's own words come from its
   files (bibliotheca/data/books/<slug>.json, the English, drawn at once; parts/<slug>/cNN.json, the originals and the
   apparatus, fetched per chapter and filled in when they come). The data contract is bibliotheca/scripts/build-book.mjs
   (translatedRecord) and build-translated.mjs.

   Two layouts:
   - a book of passages (the Edict; the Xunzi and the Salt and Iron): each passage a .bk-pair, its reference, its English and
     its original side by side from 640 px (styles.css), the original under the English below that;
   - the manuscript: the paragraphs in groups by page picture and segment (the order of chapter.pages), each group a
     section with the leaf and image number, the English lines beside the Persian lines (right to left), the page's
     table, its picture (fetched only near the page, app.js) and its notes. A gap at a chapter's head stands first.
   A reference stands outside its paragraph (<p id>), so the narrator's offsets into the paragraph are its text's. */
import { esc, paragraphHtml } from './text.js';
import { signHtml, parseSigns, pictureUrls, NOTES_HEAD, SHOW_PICTURE, fullPicture, pictureAlt, SIGN_NAMES, listAnd, GAP_CAUSE } from '../../lib/marks.js';

/* The denarius sign (U+10196, 𐆖), which few fonts draw (R8, step 4 round 3): drawn as an X crossed by a bar, sized to
   the text, named "denarius sign" for a screen reader. The character itself stays in the text, visually hidden, so
   what is copied and what the narrator reads (its offsets are the text's: the drawing holds no text) are unchanged.
   (The X spans the bar's width, .6 to 9.4: drawn from 2 to 8 it measured .55em, narrower than the sign; the second
   readers, step 4 round 3.) */
export const DENARIUS = '\u{10196}';
export const DENARIUS_LABEL = 'denarius sign';
export const DENARIUS_HTML = `<span class="bk-den" role="img" aria-label="${DENARIUS_LABEL}"><svg aria-hidden="true" focusable="false" viewBox="0 0 10 10"><path d="M.6 1.2L9.4 8.8M9.4 1.2L.6 8.8M.6 5H9.4"/></svg><span class="bk-den-c">${DENARIUS}</span></span>`;
/** HTML with each denarius sign in its text (never in a tag or an attribute) drawn. */
export const denariusHtml = html => (String(html).includes(DENARIUS)
  ? String(html).split(/(<[^>]*>)/).map(s => (s.startsWith('<') ? s : s.split(DENARIUS).join(DENARIUS_HTML))).join('')
  : html);

/** Whether a book is one Claude translated (its record says so: translator.kind "ai"). */
export const isTranslated = b => b?.translator?.kind === 'ai';
/** Whether a chapter is the manuscript's (its English is read with the manuscript's signs; its original is Persian). */
export const isManuscript = c => c?.lang === 'fa';
/** The scope in which a chapter's English is read for signs (marks.js, parseSigns): the manuscript's, or plain. */
export const englishScope = c => (isManuscript(c) ? 'manuscript' : 'plain');

/** An original as HTML: escaped, with the editor's italic (<i>…</i>, Mommsen's restorations) kept, and no other tag. */
export const originalHtml = s => denariusHtml(esc(s).replace(/&lt;(\/?)i&gt;/g, '<$1i>'));

// The Fixed Stars' table strings that are the page's (the Persian), not the readers' notes or English: the builder's
// own rule (bibliotheca/scripts/build-translated.mjs, TABLE_SKIP and tableStrings, which tests/bibliotheca-marks-page
// binds this copy to). The page reads the same strings for signs as the build counted.
export const TABLE_SKIP = /note|english|^title_en$|^title_english$|^columns|^row_format$/i;
function tableStrings(v, key = '', out = []) {
  if (typeof v === 'string') { if (!TABLE_SKIP.test(key)) out.push(v); }
  else if (Array.isArray(v)) v.forEach(x => tableStrings(x, key, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!TABLE_SKIP.test(k)) tableStrings(x, k, out);
  return out;
}
/** The strings of a page entry (a part's pages[]) that the page marks with the Persian signs: its lines, then its
    table's own strings. The tests count over this list. */
export const pageStrings = pg => [pg?.persian ?? '', ...tableStrings(pg?.table ?? null)];

const persian = s => signHtml(s, { scope: 'persian' });
const pad = n => String(n).padStart(2, '0');
/** The part file of a chapter, relative to bibliotheca/data/. */
export const partPath = (slug, n) => `parts/${slug}/c${pad(n)}.json`;
/** A page group's key and element ids: image n, segment seg (a null segment counts as 0). */
export const pageKey = (n, seg) => `${n}-${seg ?? 0}`;
// The notes list: each note's HTML (escaped by its caller), its denarius signs drawn.
const notesHtml = list => list.map(x => `<li dir="auto">${denariusHtml(x)}</li>`).join('');

/* ---------- the Fixed Stars' tables ---------- */
// A value of the table as HTML, the builder's rule mirrored: a string under a key the rule passes is Persian, marked; any
// other is escaped (skip: an enclosing key the rule left out, whose whole value the build did not read).
function valueHtml(v, key = '', skip = false) {
  if (typeof v === 'string') return skip || TABLE_SKIP.test(key) ? esc(v) : persian(v);
  // the skip passes down: what an object or array under a skipped key holds is skipped too (second readers, step 4:
  // code 4), as tableStrings never reads below a skipped key
  const below = skip || TABLE_SKIP.test(key);
  if (Array.isArray(v)) return v.map(x => `<span class="bk-v">${valueHtml(x, key, below)}</span>`).join(' ');
  if (v && typeof v === 'object') return `<dl class="bk-kv">${Object.entries(v).map(([k, x]) => `<dt>${esc(k.replace(/_/g, ' '))}</dt><dd dir="auto">${valueHtml(x, k, below || TABLE_SKIP.test(k))}</dd>`).join('')}</dl>`;
  return v == null ? '' : esc(String(v));
}
// A cell: a string holding " → " (the reading, then what it gives) is set left to right, the Persian isolated right to
// left before the arrow, unless a sign spans the arrow; a blank cell stays, empty; other values as valueHtml.
function cellHtml(v, key) {
  if (typeof v === 'string' && !TABLE_SKIP.test(key)) {
    if (v === '') return '<td class="bk-blank"></td>';
    const at = v.indexOf(' → ');
    if (at >= 0 && !parseSigns(v, { scope: 'persian' }).some(x => x.s < at + 3 && x.e > at)) {
      return `<td dir="ltr"><bdi dir="rtl" lang="fa">${persian(v.slice(0, at))}</bdi> → <bdi dir="ltr">${persian(v.slice(at + 3))}</bdi></td>`;
    }
    return `<td dir="auto">${persian(v)}</td>`;
  }
  return `<td dir="auto">${valueHtml(v, key)}</td>`;
}
const ROW_FIELDS = ['persian', 'longitude', 'direction', 'latitude', 'magnitude', 'last', 'extra', 'group', 'text'];
const TABLE_USED = new Set(['rows', 'title', 'title_fa', 'title_persian', 'title_en', 'title_english', 'head', 'cells']);
/** A page's table: { html, notes } (notes: the rows' notes and English, for the page's notes list, escaped). A table
    of [] has nothing to draw. */
export function tableHtml(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return { html: '', notes: [] };
  const notes = [];
  const cap = [
    t.title != null ? `<span class="bk-cap" dir="auto">${valueHtml(t.title, 'title')}</span>` : '',
    ...['title_fa', 'title_persian'].filter(k => t[k] != null).map(k => `<bdi class="bk-cap" dir="rtl" lang="fa">${valueHtml(t[k], k)}</bdi>`),
    ...['title_en', 'title_english'].filter(k => t[k] != null).map(k => `<bdi class="bk-cap" dir="ltr" lang="en">${valueHtml(t[k], k)}</bdi>`),
  ].filter(Boolean);
  const headKey = ['columns_right_to_left', 'columns'].find(k => Array.isArray(t[k]));
  const head = [
    t.head != null ? `<tr><th colspan="99" dir="auto">${valueHtml(t.head, 'head')}</th></tr>` : '',
    headKey ? `<tr>${t[headKey].map(x => `<th dir="auto">${valueHtml(x, headKey)}</th>`).join('')}</tr>` : '',
  ].join('');
  const rows = (Array.isArray(t.rows) ? t.rows : []).map(r => {
    if (!r || typeof r !== 'object') return `<tr>${cellHtml(r, 'rows')}</tr>`;
    for (const k of ['note', 'english']) if (r[k] != null) notes.push(`${r.n != null ? `${esc(String(r.n))}: ` : ''}${valueHtml(r[k], k)}`);
    const cells = [];
    if (r.n != null) cells.push(cellHtml(r.n, 'n'));
    for (const c of Array.isArray(r.cells) ? r.cells : []) cells.push(cellHtml(c, 'cells'));
    for (const k of ROW_FIELDS) if (r[k] != null) cells.push(cellHtml(r[k], k));
    return `<tr>${cells.join('')}</tr>`;
  });
  // A table that gives its cells beside its rows (an array of rows of cells) draws them as rows too.
  if (Array.isArray(t.cells)) for (const row of t.cells) rows.push(`<tr>${(Array.isArray(row) ? row : [row]).map(c => cellHtml(c, 'cells')).join('')}</tr>`);
  const meta = Object.entries(t).filter(([k]) => !TABLE_USED.has(k) && k !== headKey);
  const html = `<table class="bk-table" dir="rtl">${cap.length ? `<caption>${cap.join(' ')}</caption>` : ''}${head ? `<thead>${head}</thead>` : ''}<tbody>${rows.join('')}</tbody></table>`
    + (meta.length ? `<dl class="bk-table-meta">${meta.map(([k, v]) => `<dt>${esc(k.replace(/_/g, ' '))}</dt><dd dir="auto">${valueHtml(v, k)}</dd>`).join('')}</dl>` : '');
  return { html, notes };
}

/** A page entry's original column: its Persian lines, marked, then its table. { html, notes } (notes: the table rows'). */
export function pageOriginal(pg) {
  const t = tableHtml(pg?.table);
  return { html: `<div class="bk-lines">${persian(pg?.persian ?? '')}</div>${t.html}`, notes: t.notes };
}
/** A page entry's notes, escaped: its segment notes, what is in its margins and its catchword (named), the overlap
    notes, then the table rows' own notes. */
export function pageNotes(pg, tableNotes = []) {
  const list = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
  const text = v => (typeof v === 'string' ? esc(v) : valueHtml(v, 'note', true));
  return [
    ...list(pg?.notes).map(text),
    ...list(pg?.margins).map(m => `${esc(SIGN_NAMES.margin)}: ${text(m)}`),
    ...list(pg?.catchword).map(m => `${esc(SIGN_NAMES.catchword)}: ${text(m)}`),
    ...list(pg?.overlapNote).map(text), ...list(pg?.overlapTable).map(text),
    ...tableNotes,
  ];
}
/** A picture's description (a string, or an object of fields), escaped, never parsed. */
export function pictureHtml(pic) {
  if (pic == null || pic === '') return '';
  if (typeof pic === 'string') return `<p dir="auto">${esc(pic)}</p>`;
  return valueHtml(pic, 'picture', true);
}

/* ---------- the chapter ---------- */
/** A chapter of a translated book as HTML. With its part (the chapter's part file) the originals, notes and pages are
    filled in; without it (the page draws the English at once) they are left empty, for fillPart to fill. */
export function translatedChapterHtml(chapter, part, book, { href } = {}) {
  return isManuscript(chapter) ? manuscriptHtml(chapter, part, book, { href }) : passagesHtml(chapter, part, book, { href });
}

function passagesHtml(c, part, book, { href }) {
  const scope = englishScope(c);
  const speaker = p => {
    if (!p.speaker || /^\s*\[/.test(p.text)) return '';
    const s = book?.speakers?.[p.speaker];
    return `<span class="bk-speaker">${esc(s?.english ?? p.speaker)}</span> `;
  };
  const title = c.titleOriginal ? `<p class="bk-orig-title" lang="${esc(c.lang)}">${originalHtml(c.titleOriginal)}</p>` : '';
  const pairs = c.paragraphs.map(p => {
    const notesId = `notes-${p.id}`, notes = part?.notes?.[p.id] || [];
    const orig = part?.originals?.[p.id];
    return `<div class="bk-pair" data-pid="${esc(p.id)}"><span class="bk-ref">${esc(p.ref ?? '')}</span>`
      + `<div class="bk-en">${speaker(p)}${denariusHtml(paragraphHtml(p, { href, signs: s => signHtml(s, { scope, notesId }) }))}</div>`
      + `<div class="bk-orig" lang="${esc(c.lang)}"${part?.dir ? ` dir="${esc(part.dir)}"` : ''} data-pid="${esc(p.id)}">${orig ? originalHtml(orig) : ''}</div>`
      + `<details class="bk-notes" id="${esc(notesId)}"${notes.length ? '' : ' hidden'}><summary>${esc(NOTES_HEAD)}</summary><ol>${notesHtml(notes.map(esc))}</ol></details></div>`;
  }).join('');
  return title + pairs + glossaryHtml(part?.glossary, book, part?.lang);
}

/** A gap's cause in words, before its text (R9): outside the paragraph, so the narrator's offsets are its text's. */
const causeHtml = p => (p.kind === 'gap' && GAP_CAUSE[p.cause] ? `<span class="bk-cause">${esc(GAP_CAUSE[p.cause])}</span>` : '');

/** A chapter's glossary (the Chinese books): its word in the book's apparatus, each item's original, reading, English
    and why. */
// (lang: the part's language, so Weber's German terms are marked German; a reading that is the original again, as
// Weber's are, is not repeated: BI-36)
export function glossaryHtml(gloss, book, lang = 'lzh-Hant') {
  if (!Array.isArray(gloss) || !gloss.length) return '';
  const word = (book?.apparatus || []).find(a => /^glossar/.test(a)) || 'glossaries';
  const items = gloss.map(g => `<dt><span lang="${esc(lang)}">${esc(g.original ?? '')}</span>${g.reading && g.reading !== g.original ? ` <i>${esc(g.reading)}</i>` : ''}</dt><dd>${esc(g.english ?? '')}${g.why ? ` <span class="bk-why">${esc(g.why)}</span>` : ''}</dd>`).join('');
  return `<details class="bk-gloss"><summary>${esc(word[0].toUpperCase() + word.slice(1))}</summary><dl>${items}</dl></details>`;
}

function manuscriptHtml(c, part, book, { href }) {
  const scope = englishScope(c);
  const byKey = new Map(), head = [], order = [];
  for (const p of c.paragraphs) {
    if (p.page == null) { head.push(p); continue; }
    const k = pageKey(p.page, p.seg);
    if (!byKey.has(k)) { byKey.set(k, []); order.push(k); }
    byKey.get(k).push(p);
  }
  const pages = new Map((part?.pages || []).map(pg => [pageKey(pg.n, pg.seg), pg]));
  const line = (p, notesId) => `<div class="bk-line"><span class="bk-ref">${esc(p.ref ?? '')}</span>${causeHtml(p)}${denariusHtml(paragraphHtml(p, { href, signs: s => signHtml(s, { scope, notesId }) }))}</div>`;
  let first = true;
  const section = (n, seg, leafLabel, paras) => {
    const k = pageKey(n, seg), pg = pages.get(k), id = `img-${k}`, notesId = `notes-${id}`;
    const orig = pg ? pageOriginal(pg) : null, notes = pg ? pageNotes(pg, orig.notes) : [];
    const desc = pg ? pictureHtml(pg.picture) : '';
    const url = book?.pictures ? pictureUrls(book.pictures, n) : null;
    const credit = first && book?.pictures?.credit ? `<span class="bk-credit">${esc(book.pictures.credit)}</span> ` : '';
    first = false;
    const label = leafLabel || `image ${n}`;
    return `<section class="bk-page" id="${esc(id)}" data-image="${esc(n)}">`
      + `<header class="bk-page-head"><span class="bk-leaf">${esc(label)}</span>${label === `image ${n}` ? '' : ` <span class="bk-image">image ${esc(n)}</span>`}</header>`
      + `<div class="bk-page-body"><div class="bk-en">${paras.map(p => line(p, notesId)).join('')}</div>`
      + `<div class="bk-orig" lang="fa" dir="rtl" data-img="${esc(k)}">${orig ? orig.html : ''}</div></div>`
      + (url ? `<figure class="bk-pic"><img data-src="${esc(url.small)}" alt="${esc(pictureAlt(n))}" width="${esc(book.pictures.width)}" height="${esc(book.pictures.height)}" decoding="async">`
        + `<button type="button" class="prp-btn sm" data-show>${esc(SHOW_PICTURE)}</button>`
        + `<figcaption>${credit}<a href="${esc(url.full)}" target="_blank" rel="noreferrer">${esc(fullPicture(n))}</a></figcaption></figure>` : '')
      + `<div class="bk-picdesc"${desc ? '' : ' hidden'}>${desc}</div>`
      + `<details class="bk-notes" id="${esc(notesId)}"${notes.length ? '' : ' hidden'}><summary>${esc(NOTES_HEAD)}</summary><ol>${notesHtml(notes)}</ol></details>`
      + '</section>';
  };
  const out = [];
  if (head.length) out.push(`<div class="bk-head-gaps">${head.map(p => line(p, null)).join('')}</div>`);
  const done = new Set();
  for (const pg of c.pages || []) {
    const k = pageKey(pg.n, pg.seg);
    done.add(k);
    out.push(section(pg.n, pg.seg, pg.leafLabel, byKey.get(k) || []));
  }
  // (A group chapter.pages does not list: none in the book as built, drawn after the rest rather than lost.)
  for (const k of order) if (!done.has(k)) { const ps = byKey.get(k); out.push(section(ps[0].page, ps[0].seg, null, ps)); }
  return out.join('');
}

/** What fillPart puts into a drawn chapter, by element: [{ sel, html, show? }] (show: unhide the element when html is
    not empty). The page sets each; a chapter drawn with its part already holds the same. */
export function partFills(chapter, part) {
  const out = [];
  if (!part) return out;
  if (isManuscript(chapter)) {
    for (const pg of part.pages || []) {
      const k = pageKey(pg.n, pg.seg), orig = pageOriginal(pg), notes = pageNotes(pg, orig.notes), desc = pictureHtml(pg.picture);
      out.push({ sel: `.bk-orig[data-img="${k}"]`, html: orig.html });
      out.push({ sel: `#img-${k} > .bk-picdesc`, html: desc, show: true });
      out.push({ sel: `#notes-img-${k} > ol`, html: notesHtml(notes), show: 'parent' });
    }
  } else {
    for (const p of chapter.paragraphs) {
      const orig = part.originals?.[p.id], notes = part.notes?.[p.id] || [];
      if (orig) out.push({ sel: `.bk-orig[data-pid="${p.id}"]`, html: originalHtml(orig) });
      if (notes.length) out.push({ sel: `#notes-${p.id} > ol`, html: notesHtml(notes.map(esc)), show: 'parent' });
    }
  }
  return out;
}

/** The introduction's sentences as HTML, one <p> each, with the sources the book names for a sentence (introSources,
    numbered from 1) after it: a web address linked by its host, with what was read there as its title. */
export function introHtml(book) {
  const src = book?.introSources || [];
  return (book?.intro || []).map((s, i) => {
    const mine = src.filter(x => x.sentence === i + 1);
    const links = mine.map(x => {
      const web = /^https?:\/\//.test(x.url || '');
      const title = esc([x.fact, x.read ? `(${x.read})` : ''].filter(Boolean).join(' '));
      return web ? `<a href="${esc(x.url)}" target="_blank" rel="noreferrer" title="${title}">${esc(new URL(x.url).hostname)}</a>` : `<span title="${title}">${esc(x.url || '')}</span>`;
    });
    return `<p>${esc(s)}${links.length ? ` <span class="bk-intro-src">(${listAnd(links)})</span>` : ''}</p>`;
  }).join('');
}
