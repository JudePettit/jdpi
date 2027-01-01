// The text of a Bibliotheca book that Project Gutenberg does not have and English Wikisource does, transcribed page by
// page from a scan of the edition (Sorel's Reflections on Violence). The shelf entry's `wikisource` names it:
//   wikisource: { work, index, pages, read, licence }
//     work     the work's page (en.wikisource.org/wiki/<work>)
//     index    the scan its pages are typed from ("… (1915).djvu"); a page's text is "Page:<index>/<n>"
//     pages    the scan's pages that hold the book, a run for each of its pieces, "9,11,15-56,57-65" (not its contents or
//              its advertisements): inside a run the text goes on from page to page
//     read     the day the pages were read; licence, the edition's line in the book's record
// build-book.mjs calls sourceOf, which writes the text it makes to cache/ws-<slug>.txt. The pages' wikitext comes from
// Wikisource's own API once, 45 pages a request and one request a second, and is kept beside it (ws-<slug>.json; neither
// is committed).
// It becomes a plain text in the shape the shelf's layouts read: a line for each paragraph, a blank line between two;
// a page's running head, number and small-type furniture gone; a word broken over a page whole; each footnote a mark
// "[n]" in the text, numbered through the chapter, and "[n] …" at the chapter's end (layout.notes 'end'), one that runs
// on over a page joined to its beginning. No word is changed but two slips of the press the transcribers mark and put
// right (their {{SIC|whch|which}}). A template it does not know stops it.
// The Treaty of Versailles (1919) brought four more shapes: a wikitable becomes lines of columns set apart by three
// spaces (layout.tables 'rows'), or, when its rows are items "(a)", "(b)" …, a paragraph an item; a list ("*", ":" or
// the lines of {{columns}}) a block of lines indented four spaces, which the builder keeps as lines; a centred heading
// of two lines ("PART II." over its title) one line, and a paragraph number centred over its paragraph the first word
// of it ("3." over "Germany undertakes …": "3. Germany undertakes …"), where the entry asks for it
// (wikisource.headings 'line').
// A poem (step 8e, 18 December 2026: Kipling's "The White Man's Burden", typed from The Five Nations) brought a fifth:
// with wikisource.verse true, a line the page ends with <br /> stays a line, a stanza (the lines between two blank lines)
// a block of them, and a line the page indents with {{gap}} is indented four spaces, so the builder keeps the stanza as
// verse (build-book.mjs: a block with a line indented four spaces past the margin keeps its lines).
// A work of two pieces typed from two sources (step 8e, 20 December 2026: Lincoln's Gettysburg Address, from the Bliss
// copy's three leaves, and his Second Inaugural Address, from Life and Works) brought a sixth: instead of index and
// pages the entry gives `parts`, [{ index, pages, section? }] in the book's order, each the first page of a run. An
// index with "{n}" in it names pages that are images of their own ("Blisscopy-{n}.jpg": Page:Blisscopy-1.jpg …), and
// a part's `section` keeps of a page only what stands between <section begin=…/> and <section end=…/> of that name
// (where the page has it; a page without it is the section's whole). {{SigR|name|…}}, a signature, is its name.
// A letter typed from its one sheet (the D1 articles' second batch, 20 December 2026: the Balfour Declaration) brought
// three more: {{block right|…}} (the address and date set to the right) and {{blockquote|…}} (the declaration itself,
// set in from the margin) are paragraphs of their own, their named arguments (width=…) dress; {{cursive|…}} is its text.
// Marx's Free Trade (the same day) two: {{sp|…}}, letters spaced out, is its text, and {{...}}, the spaced ellipsis, ". . .".
// The Junius Pamphlet (the same day): {{x-larger block|…}} and {{larger block|…}} are their text, and {{smaller block/s}} and
// {{smaller block/e}}, a quotation set small over a page's turn, mark paragraphs; {{'}} is an apostrophe; and {{center block|…}},
// three lines of the Marseillaise set in the middle of the page, is a paragraph of its own, like a blockquote.
// The Declaration of Independence (step 8, the D3 order's first item, 20 December 2026), typed from the one image of the
// engrossed copy ("United States Declaration of Independence.jpg", page 1): {{ls}}, the long s, is the s it is; {{gap}}
// and {{nbsp}} a space; {{multicol}}, {{multicol-break}} and {{multicol-end}}, the columns its signatures stand in, break
// paragraphs; {{xx-larger|…}}, {{bl|…}} and {{sup|…}} are their text; a link whose text holds a template ("W{{sup|m}}
// Hooper") is read once the template is; and with wikisource.drawn true, the lines of underscores the clerk drew to fill
// out a line are a paragraph's end after a full stop and a dash elsewhere (the entry's decision, its licence line).
// The Constitution with the Bill of Rights (the same day), typed from the parchments' images in HTML tables and divisions:
// with wikisource.html true, comments and anything styled display:none go, <dl>, <dt>, <dd>, <div> and <h1>-<h6> break
// paragraphs and <span> and <sup> are dropped for their text; with wikisource.cells true, every table cell is a paragraph
// (its attributes, before the last "|", go), and a cell of lines broken by <br> (a State's signatures) is a block of
// lines; {{long s}} is s as {{ls}} is, {{brace2}} goes, and {{xxx-larger|…}} and {{small-caps|…}} are their text.
// The Proclamation of the Irish Republic (the same day): {{nowrap|…}} is its text, {{em}}, an em space set before a
// signer's name, a space, and {{clear}} breaks paragraphs. The Anglo-Irish Treaty (the same day, by webtext.mjs): {{left|…}}
// is its text. The Treaty of Paris of 1783 (the same day): {{largeinitial|…}}, a large first letter, is its letter; {{inserted|…}}, a word the clerk wrote above
// the line, is its word, and {{strikethrough|…}}, a word he struck out ("from henceforth immediately cease"), goes: it is not the treaty's.
// The Declaration of Sentiments (the same day), from the History of Woman Suffrage: {{fs85|…}} is its text, and {{fs85/s}},
// {{fs85/e}} (small type opened and closed) and {{anchor|…}} go.
// The Treaty of Waitangi (the same day), its Waikato-Manukau sheet: {{strike|…}}, a chief's mark struck out of the sheet, goes as
// the Treaty of Paris's struck words go; its page is the one image's own (wikisource.image, below).
// The Treaty of Nanking (the same day): {{outdent|…}}, {{ditto|…}} and {{0|…}}, read where the template is.
// The Constitution of the Empire of Japan (step 8, the D3 order's third batch, 23 December 2026), the official translation
// printed at Yokohama in 1889: {{anchor+|target|text}}, an article's heading that is also a link's target, is its text, and
// {{Tooltip|text|tip}}, a date of the Meiji era with the transcriber's Western date as its tip, is the text the page prints.
// George's Protection or Free Trade (24 December 2026), typed from the first edition of 1886: with wikisource.fractions
// true, a fraction {{sfrac|…}} that has no character of its own ("9/10") is its figures with a slash, after a space
// when a whole number stands before it ("87 1/2"); without it, as before, such a fraction stops the reader.
// Mackinder's Democratic Ideals and Reality (26 December 2026), typed from the first edition of 1919: with wikisource.figures
// true, a map or diagram goes and its caption stays (setFigures, below); {{center/s}}, {{center/e}}, {{larger block/s}} and
// {{larger block/e}}, a heading's dress opened and closed, break paragraphs; {{=}} is an equals sign.
// The Parliament Act 1911 (1 January 2027), typed from the King's Printer's copy: {{Outside RL|…}} and {{Outside L|…}}, a
// side note of the print set in the margin, go, as an Act's side notes go everywhere on the shelf; {{di|W}}, a large first
// letter, is its letter; {{float right|…}}, the date of the Royal Assent at the end of the long title's line, follows the
// title after a space.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const UA = { 'User-Agent': 'PRP-Bibliotheca/1.0 (https://jdpi.pages.dev; bibliotheca/scripts/wikisource.mjs)' };
const API = 'https://en.wikisource.org/w/api.php';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const wikisourceUrl = w => `https://en.wikisource.org/wiki/${encodeURIComponent(w.work.replace(/ /g, '_'))}`;
export const pageNumbers = list => String(list).split(',').flatMap(s => {
  const [a, b = a] = s.split('-').map(Number);
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
});

/** The wikitext of the book's pages, in order: [{ n, rev, text }], from the file they are kept in or the API. */
// (wikisource.image true: the index is one image whose page is Page:<index> itself, with no number: the Treaty of Waitangi's
// Waikato-Manukau sheet; its pages are then '1')
const pageTitle = (index, n, image) => (image ? `Page:${index}` : index.includes('{n}') ? `Page:${index.replace('{n}', n)}` : `Page:${index}/${n}`);
export const partsOf = w => w.parts || [{ index: w.index, pages: w.pages, ...(w.image ? { image: true } : {}) }];
async function pagesOf(w, file, refresh) {
  if (!refresh && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const want = partsOf(w).flatMap((part, k) => pageNumbers(part.pages).map(n => ({ k, n, title: pageTitle(part.index, n, part.image) }))), got = new Map();
  for (let i = 0; i < want.length; i += 45) {
    const body = new URLSearchParams({
      action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', format: 'json', formatversion: '2',
      titles: want.slice(i, i + 45).map(p => p.title).join('|'),
    });
    const r = await fetch(API, { method: 'POST', headers: UA, body, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`Wikisource: HTTP ${r.status}`);
    for (const p of (await r.json()).query.pages) if (p.revisions) got.set(p.title, { rev: p.revisions[0].revid, text: p.revisions[0].slots.main.content });
    await sleep(1000);
  }
  const missing = want.filter(p => !got.has(p.title));
  if (missing.length) throw new Error(`Wikisource has no ${missing.map(p => p.title).join(', ')}`);
  // (a one-source entry's pages keep the shape they were kept in before parts: { n, rev, text })
  const pages = want.map(p => ({ ...(w.parts ? { part: p.k } : {}), n: p.n, ...got.get(p.title) }));
  writeFileSync(file, JSON.stringify(pages));
  return pages;
}
/** A page's text cut to a section: what stands between its begin and end marks, where the page has them. */
function sectionOf(text, name) {
  const mark = kind => new RegExp(`<section ${kind}="?${name}"?\\s*/>`);
  const b = text.search(mark('begin')), e = text.search(mark('end'));
  if (b < 0 && e < 0) return text;
  const from = b < 0 ? 0 : b + text.match(mark('begin'))[0].length;
  return text.slice(from, e < 0 ? text.length : e);
}

/** A template's text: what it shows, its size, place and case aside. ({{xl}}, {{smallcaps}}, {{pbr}} and {{quote/s}},
 * {{quote/e}} since 23 December 2026, for the Supreme Court's opinions of Brown v. Board of Education; {{asc}}, all small
 * capitals, since 24 December 2026, for the dedication of George's Protection or Free Trade.) */
const LAST = new Set(['c', 'center', 'larger', 'x-larger', 'smaller', 'sc', 'sm', 'uc', 'fine block', 'smaller block', 'dent', 'hi', 'left margin', 'hanging indent', 'ditto bar', 'cursive', 'x-larger block', 'larger block', 'xx-larger', 'bl', 'sup', 'xxx-larger', 'small-caps', 'nowrap', 'left', 'largeinitial', 'inserted', 'fs85', 'xl', 'smallcaps', 'asc']);
const BREAK = new Set(['fine block/s', 'fine block/e', 'nop', 'pbr', 'quote/s', 'quote/e', 'dhr', 'separator', 'rule', 'plainlist/s', 'plainlist/e', 'div col', 'div col end', 'center block/e', 'block center/s', 'block center/e', 'smaller block/s', 'smaller block/e', 'multicol', 'multicol-break', 'multicol-end', 'clear', 'center/s', 'center/e', 'larger block/s', 'larger block/e']);
const GONE = new Set(['ts', 'nopt', 'brace table parameters', 'brace2']); // the dress of a table (brace2: a brace drawn round a cell's lines)
const HALVES = { '1/2': '½' };
const HEAD = '\u0005', HEAD_END = '\u0006'; // round a centred block
function template(inner, opts = {}) {
  const { headings = null } = opts;
  const [name, ...args] = inner.split('|'), key = name.trim().toLowerCase();
  if (headings === 'line' && (key === 'c' || key === 'center')) return `\n\n${HEAD}${args.at(-1)}${HEAD_END}\n\n`;
  if (LAST.has(key)) return args.at(-1);
  if (GONE.has(key)) return '';
  if (key === 'right') return args.find(a => !/^\s*[a-z]+\s*=/.test(a)) ?? ''; // its named arguments (offset=…) are distances from the margin
  if (key === 'gap' || key === 'nbsp' || key === 'em') return ' '; // (em: an em space set before a name to indent it)
  if (key === 'anchor' || key === 'fs85/s' || key === 'fs85/e') return ''; // a link's target, and the History of Woman Suffrage's small type opened and closed
  // a word the clerk struck out of the Treaty of Paris, and a chief's mark struck out of the Treaty of Waitangi: not the treaty's
  if (key === 'strikethrough' || key === 'strike') return '';
  // the Treaty of Nanking: {{outdent|text|1.7}} is its text, the number its indent; {{ditto|Four|}} the space the page
  // leaves under a word above, as ditto marks would; {{0|00}} a blank of the width of its argument, the rate of the transit
  // duties that Article 10 leaves unwritten, which stays a space
  if (key === 'outdent') return args[0] ?? '';
  if (key === 'anchor+') return args[1] ?? ''; // (the Constitution of Japan: an article's heading, its first argument the target)
  if (key === 'tooltip') return args[0] ?? ''; // (the printed words; the tip is the transcriber's)
  if (key === 'ditto') return '';
  if (key === '0' || key === 'nbsp' || key === 'em') return ' ';
  if (key === 'ls' || key === 'long s') return 's'; // the long s (ſ) of the Declaration's engrossed copy, set as the s it is (typography) // (em: an em space set before a name to indent it)
  if (key === 'anchor' || key === 'fs85/s' || key === 'fs85/e') return ''; // a link's target, and the History of Woman Suffrage's small type opened and closed
  // a word the clerk struck out of the Treaty of Paris, and a chief's mark struck out of the Treaty of Waitangi: not the treaty's
  if (key === 'strikethrough' || key === 'strike') return '';
  // the Treaty of Nanking: {{outdent|text|1.7}} is its text, the number its indent; {{ditto|Four|}} the space the page
  // leaves under a word above, as ditto marks would; {{0|00}} a blank of the width of its argument, the rate of the transit
  // duties that Article 10 leaves unwritten, which stays a space
  if (key === 'outdent') return args[0] ?? '';
  if (key === 'ditto') return '';
  if (key === '0') return ' ';
  if (key === 'ls' || key === 'long s') return 's'; // the long s (ſ) of the Declaration's engrossed copy, set as the s it is (typography)
  if (key === 'plainlist') return `\n${inner.slice(inner.indexOf('|') + 1)}\n`;
  // a fraction: {{sfrac|1|1|2}} is 1½, {{sfrac|1|2}} and {{sfrac|2}} ½
  if (key === 'sfrac') {
    const [whole, over, under] = args.length === 3 ? args : args.length === 2 ? ['', ...args] : ['', '1', args[0]];
    const set = HALVES[`${over}/${under}`];
    if (!set && opts.fractions) return `${whole}${whole ? ' ' : ''}${over}/${under}`;
    if (!set) throw new Error(`Wikisource: the fraction {{${inner}}} is not one this reader knows`);
    return whole + set;
  }
  if (key === 'outside rl' || key === 'outside l') return ''; // (the Parliament Act 1911: a side note in the margin)
  if (key === 'di' || key === 'u') return args[0] ?? ''; // (the same: a large first letter; an underline)
  if (key === 'float right') return ` ${args.at(-1)}`; // (the same: the day of the Royal Assent, set at the line's end)
  if (key === 'brace') return args[0] === 'l' ? '{' : '}';
  if (key === 'dotted toc page listing' || key === 'dtpl') return args.map(a => a.trim()).filter(Boolean).join(' ') || '…'; // a row's leaders alone: no figure
  // a list set in columns, its first column's lines and then its second's
  if (key === 'columns') return `\n\n${args.filter(a => /^\s*col\d=/.test(a)).flatMap(a => a.replace(/^\s*col\d=/, '').split('\n')).map(l => l.trim()).filter(Boolean).map(l => `*${l.replace(/^[:*]\s*/, '')}`).join('\n')}\n\n`;
  if (BREAK.has(key)) return '\n\n';
  // Protection or Free Trade (24 December 2026): {{ah|wide|spread}}, a hyphen at a line's end that the typists read as
  // no part of the word, is the word they read ("widespread"); {{peh}}, a hyphen at a page's end that is the word's own,
  // is a hyphen (the fix list joins the halves); {{longdash}}, the long rule the edition sets for a word left unsaid
  // ("Free Trade or ——!") or for a pause, two em dashes; {{fqm}}, a quotation mark set out in the margin before a
  // poem's first line, the mark; {{ppoem|…}}, lines of verse, each a line of its own indented four spaces (stanza(),
  // below); {{sfrac|9|10}}, a fraction the halves do not have, its figures with a slash after a space
  if (key === 'ah') return args.join('');
  if (key === 'peh') return '-';
  if (key === 'longdash') return '——';
  if (key === 'fqm') return args[0] ?? '"';
  if (key === 'ppoem') return `\n\n${args.filter(a => !/^\s*[a-z]+\s*=/.test(a)).join('|').split('\n').map(l => l.trim()).filter(Boolean).map(l => VERSE_GAP + l).join(VERSE_LINE)}\n\n`;
  if (key === 'hws' || key === 'hyphenated word start') return args[1]; // a word broken over two pages: whole on the first,
  if (key === 'hwe' || key === 'hyphenated word end') return ''; // and not again on the second
  if (key === 'sic') return args[1] ?? ''; // (a bare {{sic}} only marks the word before it)
  if (key === 'sigr') return `\n\n${args[0]}\n\n`; // a signature: the name signed, a line of its own (its image is the page's dress)
  if (key === 'sp') return args.join(''); // letters spaced out, and the unspaced rest (Marx's Free Trade: {{sp|Prefac|e.}})
  if (key === "'") return "'"; // an apostrophe set apart from the italics that follow it (the Junius Pamphlet: {{'}}''Die Sedanfeier …'')
  if (key === '=') return '='; // an equals sign inside a template's argument (Mackinder's Fig. 17)
  if (key === '...') return '. . .'; // the spaced ellipsis the template shows (the same, a quotation cut short)
  // ({{quote|…}}, a passage the Supreme Court's opinions quote set apart: Brown v. Board of Education, 23 December 2026)
  // ({{ph|class=chapter-title|Chapter I.}}, a heading of the page set on a line of its own: Protection or Free Trade,
  // 24 December 2026)
  if (key === 'block right' || key === 'blockquote' || key === 'center block' || key === 'quote' || key === 'ph') return `\n\n${args.filter(a => !/^\s*[a-z]+\s*=/.test(a)).join('|')}\n\n`;
  throw new Error(`Wikisource: the template {{${inner.slice(0, 60)}}} is not one this reader knows`);
}
export function plain(wikitext, opts = {}) {
  // (wikisource.html: a page typed in HTML, the Constitution's engrossed copy: its comments and what it hides go, its
  // blocks (a heading, a term and its definition, a division) are paragraphs, and its spans and superscripts their text)
  if (opts.html) wikitext = wikitext.replace(/<!--[\s\S]*?-->/g, '').replace(/<(\w+)\b[^>]*display:\s*none[^>]*>[\s\S]*?<\/\1>/g, '')
    .replace(/<\/?(?:dl|dt|dd|div|h[1-6])\b[^>]*>/g, '\n\n').replace(/<\/?(?:span|sup)\b[^>]*>/g, '');
  // (an HTML comment, the History of Woman Suffrage's marks of where its small type opens and closes, goes: no page
  // read before 20 December 2026 has one outside the html pages, which the check below would have refused)
  wikitext = wikitext.replace(/<!--[\s\S]*?-->/g, '');
  // (an empty <nowiki />, which only keeps the wiki from reading the line after it as markup, goes: the Treaty of
  // Tordesillas's page 105 opens with one)
  wikitext = wikitext.replace(/<nowiki\s*\/>/g, '');
  // (a picture with a caption, [[File:…|256px|center|caption]], goes whole: the caption is the page's description of the
  // picture, not the text; the Treaty of Nanking's Chinese signatures. A picture with a size alone keeps the old reading)
  wikitext = wikitext.replace(/\[\[(?:File|Image):[^\]|]*(?:\|[^\]|]*){2,}\]\]/g, '');
  // (wikisource.html: a page typed in HTML, the Constitution's engrossed copy: its comments and what it hides go, its
  // blocks (a heading, a term and its definition, a division) are paragraphs, and its spans and superscripts their text)
  if (opts.html) wikitext = wikitext.replace(/<!--[\s\S]*?-->/g, '').replace(/<(\w+)\b[^>]*display:\s*none[^>]*>[\s\S]*?<\/\1>/g, '')
    .replace(/<\/?(?:dl|dt|dd|div|h[1-6])\b[^>]*>/g, '\n\n').replace(/<\/?(?:span|sup)\b[^>]*>/g, '');
  // (an HTML comment, the History of Woman Suffrage's marks of where its small type opens and closes, goes: no page
  // read before 20 December 2026 has one outside the html pages, which the check below would have refused)
  wikitext = wikitext.replace(/<!--[\s\S]*?-->/g, '');
  // (a picture with a caption, [[File:…|256px|center|caption]], goes whole: the caption is the page's description of the
  // picture, not the text; the Treaty of Nanking's Chinese signatures. A picture with a size alone keeps the old reading)
  wikitext = wikitext.replace(/\[\[(?:File|Image):[^\]|]*(?:\|[^\]|]*){2,}\]\]/g, '');
  let s = wikitext.replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1').replace(/&nbsp;/g, ' ').replace(/&prime;/g, '′').replace(/<\/?p>/g, '\n\n').replace(/<br\s*\/?>/g, ' ')
    .replace(/<section [^>]*>/g, '').replace(/<\/?poem>/g, '\n\n');
  // (braces that stand as signs, from {{brace}}, are put back after the last template is read)
  for (let t; s !== t;) { t = s; s = s.replace(/\{\{([^{}]*)\}\}/g, (m, inner) => template(inner, opts).replace(/^\{$/, '\u0007').replace(/^\}$/, '\u0008')); }
  // (a link whose text holds a template, read once the template is: the Declaration's "[[Author:William Hooper|W{{sup|m}} Hooper]]")
  s = s.replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1').replace(/'{2,5}/g, '');
  // (an underline, the Treaty of Waitangi's article headings, and a raised letter, the Treaty of Nanking's "30<sup>th</sup>",
  // are dress: their words stay)
  s = s.replace(/<\/?(?:u|sup)>/g, '');
  const odd = s.match(/<[^>]*>|\{\{|\}\}|\[\[|\]\]|&[a-z]+;/);
  if (odd) throw new Error(`Wikisource: "${odd[0]}" is left in the text`);
  return s;
}

/** A wikitable's rows as lines of text: each column as wide as its widest cell, three spaces between two, a long cell
    folded at `fold` characters and one that spans rows or columns set where it begins. Rows that are items of a list,
    "(a)" and its words, become paragraphs. */
const FOLD = 26;
const fold = (s, n) => s.split(' ').reduce((out, w) => { const l = out.at(-1); if (l !== undefined && l.length + w.length < n) out[out.length - 1] = l ? `${l} ${w}` : w; else out.push(w); return out; }, ['']).filter((l, i, a) => l || a.length === 1);
export function tableText(source) {
  const rows = [[]];
  for (const l of source.split('\n').slice(1, -1)) {
    if (/^\|-/.test(l)) { if (rows.at(-1).length) rows.push([]); continue; }
    const m = l.match(/^\s*([|!])(.*)$/);
    if (!m) { if (l.trim() && rows.at(-1).length) rows.at(-1).at(-1).text += ` ${l.trim()}`; else if (l.trim()) throw new Error(`Wikisource: "${l.slice(0, 60)}" stands in a table outside its cells`); continue; }
    for (const cell of m[2].split('||')) {
      const at = cell.lastIndexOf('|'), attrs = at < 0 ? '' : cell.slice(0, at);
      rows.at(-1).push({ text: cell.slice(at + 1).replace(/\s+/g, ' ').trim(), across: +(attrs.match(/colspan="?(\d+)/)?.[1] ?? 1), down: +(attrs.match(/rowspan="?(\d+)/)?.[1] ?? 1) });
    }
  }
  if (!rows.at(-1).length) rows.pop();
  const said = rows.map(r => r.filter(c => c.text));
  if (said.every(r => /^\(\w+\)$/.test(r[0]?.text ?? ''))) return { items: said.map(r => r.map(c => c.text).join(' ')) };
  // The grid: which column each cell begins in, the ones above it that span down allowed for.
  const taken = new Set(), cells = [];
  rows.forEach((r, i) => { let c = 0; for (const x of r) { while (taken.has(`${i},${c}`)) c++; for (let d = 0; d < x.down; d++) for (let a = 0; a < x.across; a++) taken.add(`${i + d},${c + a}`); cells.push({ ...x, row: i, col: c }); c += x.across; } });
  const wide = Math.max(...cells.map(c => c.text.length)) > FOLD && Math.max(...rows.map(r => r.length)) > 3;
  for (const c of cells) c.lines = wide ? fold(c.text, FOLD * c.across) : [c.text];
  const high = rows.map((r, i) => Math.max(1, ...cells.filter(c => c.row === i && c.down === 1).map(c => c.lines.length)));
  for (const c of cells) { const room = high.slice(c.row, c.row + c.down).reduce((a, b) => a + b, 0); if (c.lines.length > room) high[c.row + c.down - 1] += c.lines.length - room; }
  const count = Math.max(...cells.map(c => c.col + c.across)), width = Array.from({ length: count }, (_, k) => Math.max(0, ...cells.filter(c => c.col === k && c.across === 1).map(c => Math.max(...c.lines.map(l => l.length)))));
  for (const c of cells.filter(x => x.across > 1)) { const room = width.slice(c.col, c.col + c.across).reduce((a, b) => a + b + 3, -3), need = Math.max(...c.lines.map(l => l.length)); if (need > room) width[c.col + c.across - 1] += need - room; }
  const top = high.map((_, i) => high.slice(0, i).reduce((a, b) => a + b, 0)), lines = Array.from({ length: high.reduce((a, b) => a + b, 0) }, () => '');
  const from = width.map((_, k) => width.slice(0, k).reduce((a, b) => a + (b ? b + 3 : 0), 0));
  for (const c of cells.toSorted((a, b) => a.col - b.col)) c.lines.forEach((l, k) => { if (l) lines[top[c.row] + k] = lines[top[c.row] + k].padEnd(from[c.col]) + l; });
  return { lines: lines.filter(l => l.trim()) };
}

/** A table read cell by cell (wikisource.cells: the Bill of Rights' articles, each its title and its text, and the
    Constitution's signatures): each cell's text a paragraph of its own, row by row, the lines after a cell going on
    with it; a cell whose lines the page breaks (<br>, held as VERSE_LINE) a block of those lines, kept as lines. */
function cellsOf(source, hold) {
  const cells = [];
  for (const l of source.split('\n').slice(1, -1)) {
    if (/^\s*\|-/.test(l)) continue;
    const m = l.match(/^\s*[|!](.*)$/);
    if (!m) { if (cells.length) cells[cells.length - 1] += `\n${l}`; else cells.push(l); continue; }
    for (const c of m[1].split('||')) cells.push(c.slice(c.lastIndexOf('|') + 1)); // (its attributes before the last "|")
  }
  const said = cells.flatMap(c => c.split(/\n\s*\n/)).map(c => c.trim()).filter(c => c.replaceAll(VERSE_LINE, '').trim());
  return `\n\n${said.map(c => (c.includes(VERSE_LINE) ? hold(c.split(VERSE_LINE).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean).map(x => `    ${x}`)).trim() : c)).join('\n\n')}\n\n`;
}
/** The tables and the lists of a text put by in `kept`, a token standing in the text for each, a paragraph of its own. */
function putBy(text, kept, opts = {}) {
  const hold = lines => `\n\n\u0003${kept.push(lines.join('\n')) - 1}\u0004\n\n`;
  for (let t; text !== t;) {
    t = text;
    text = text.replace(/^\{\|(?:(?!^\{\||^\|\})[\s\S])*^\|\}/gm, m => { if (opts.cells) return cellsOf(m, hold); const r = tableText(m); return r.items ? `\n\n${r.items.join('\n\n')}\n\n` : hold(r.lines); });
    // (a list inside a cell of another table: its items go back into the cell's text as paragraphs, which end the row)
  }
  // (a list's lines lose their marks however deep they are indented, "::" and ":::" as well as ":" (the Treaty of
  // Waitangi's chiefs' marks); an item left with nothing, a mark the sheet strikes out, goes)
  return text.replace(/^(?:[*:][^\n]*(?:\n|$))+/gm, m => hold(m.trimEnd().split('\n').map(l => l.replace(/^[*:]+\s*/, '')).filter(l => l.trim()).map(l => `    ${l}`)));
}
const paragraphs = s => s.split(/\n\s*\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
const VERSE_LINE = '\u000e', VERSE_GAP = '\u000f';
/** A stanza held as one paragraph (fromPages, opts.verse) set out as its lines, a {{gap}} line indented four spaces. */
const stanza = p => (p.includes(VERSE_LINE) || p.includes(VERSE_GAP)
  ? p.split(VERSE_LINE).map(l => l.trim()).filter(Boolean).map(l => l.replace(/^\u000f\s*/, '    ').replaceAll(VERSE_GAP, ' ')).join('\n')
  : p);

/** wikisource.figures (Mackinder's Democratic Ideals and Reality, 26 December 2026): the maps and diagrams of a book typed
    from its scan. {{#ifeq:{{NAMESPACE}}|Page|A|B}}, a map over two pages, is B, what the work's own page shows; a centred
    picture ({{center|[[File:…]]<br>{{smaller|caption}} }}, or {{Img float|file=…|cap=…}}) goes and its caption, the
    author's words, is a paragraph of its own after the paragraph the picture stands in or parts; a row of ornaments,
    pictures with no caption, breaks the paragraph. */
function setFigures(text) {
  const endOf = (s, i) => { for (let d = 0, k = i; k < s.length; k++) { if (s.startsWith('{{', k)) { d++; k++; } else if (s.startsWith('}}', k)) { d--; k++; if (!d) return k + 1 - i; } } throw new Error('Wikisource: a template is not closed'); };
  const end = i => i + endOf(text, i);
  const split = s => { const out = ['']; for (let d = 0, k = 0; k < s.length; k++) { const two = s.slice(k, k + 2); if (two === '{{' || two === '[[') { d++; out[out.length - 1] += two; k++; } else if (two === '}}' || two === ']]') { d--; out[out.length - 1] += two; k++; } else if (s[k] === '|' && !d) out.push(''); else out[out.length - 1] += s[k]; } return out; };
  for (let i; (i = text.indexOf('{{#ifeq:')) >= 0;) { const e = end(i); const b = split(text.slice(i + 2, e - 2))[3]; text = (b.trim() ? text.slice(0, i) + b : text.slice(0, i).trimEnd()) + text.slice(e); } // (the map's second page shows nothing, and the text goes on over it)
  text = text.replace(/\{\{block center\|([^{}]*)\}\}/g, (m, lines) => `\n\n{{ppoem|${lines.replace(/\s*<br\s*\/?>\s*/g, '\n')}}}\n\n`); // lines set apart, kept as lines
  const captions = [];
  for (let i = 0; (i = text.slice(i).search(/\{\{(?:center|c)\|(?=[^\]]{0,12}\[\[File:)|\{\{Img float\|/) + i) >= 0;) {
    if (!/^\{\{(?:center|c|Img)/.test(text.slice(i))) break;
    const e = end(i), args = split(text.slice(i + 2, e - 2));
    let said = args[0] === 'Img float' ? args.find(a => /^\s*cap\s*=/.test(a)).replace(/^\s*cap\s*=/, '') : args.slice(1).join('|');
    for (let a; (a = said.indexOf('[[File:')) >= 0;) { let d = 0, k = a; for (; k < said.length; k++) { if (said.startsWith('[[', k)) { d++; k++; } else if (said.startsWith(']]', k)) { d--; k++; if (!d) break; } } said = said.slice(0, a) + said.slice(k + 1); }
    said = said.replace(/<br\s*\/?>/g, ' ').replace(/\s+/g, ' ').trim();
    const bare = !said || /^(?:\{\{(?:center|c)\|\s*\}\})$/.test(said);
    text = text.slice(0, i) + (bare ? '\n\n' : `\u0010${captions.push(said) - 1}\u0011`) + text.slice(e);
    i += 1;
  }
  return text.split(/\n[ \t]*\n/).map(p => { const own = []; const rest = p.replace(/\s*\u0010(\d+)\u0011\s*/g, (m, k) => { own.push(captions[+k]); return '\n'; }); return [rest, ...own].filter(x => x.trim()).join('\n\n'); }).join('\n\n');
}

/** The plain text of the pages: `chapter` is a regexp for a paragraph that opens a chapter, where the notes are set down
    and their numbers begin again. */
export function fromPages(pages, chapter, starts = new Set(), opts = {}) {
  // The pages of a run go on into one text; a page's head and foot are in <noinclude>.
  let text = pages.map(p => (starts.has(p.n) ? '\n\n' : '\n') + p.text.replace(/<noinclude>[\s\S]*?<\/noinclude>/g, '').trimEnd()).join('');
  // (wikisource.markup: slips of the typists' markup, each [as typed, as meant], which must stand once: Mackinder's "{hws|con|consider}}")
  for (const [a, b] of opts.markup || []) { if (text.split(a).length !== 2) throw new Error(`Wikisource: the markup "${a}" stands ${text.split(a).length - 1} times`); text = text.replace(a, () => b); }
  if (opts.figures) text = setFigures(text);
  const notes = [], named = new Map();
  text = text.replace(/<ref([^>/]*)>([\s\S]*?)<\/ref>/g, (m, attrs, body) => {
    const follow = attrs.match(/follow="([^"]+)"/)?.[1], name = attrs.match(/name="([^"]+)"/)?.[1];
    if (follow) {
      if (!named.has(follow)) throw new Error(`Wikisource: a note follows "${follow}", which is not there`);
      named.get(follow).body += `\n${body}`;
      return '';
    }
    const note = { body };
    if (name) named.set(name, note);
    notes.push(note);
    return `\u0001${notes.length - 1}\u0002`;
  });
  const out = [], kept = [];
  let own = [];
  const setDown = () => { own.forEach((i, k) => paragraphs(plain(notes[i].body)).forEach((x, j) => out.push(j ? x : `[${k + 1}] ${x}`))); own = []; };
  // (a poem's line breaks and {{gap}}s held as signs no space can swallow, which plain() would make spaces; set out below)
  if (opts.verse) text = text.replace(/\{\{gap\}\}/g, VERSE_GAP).replace(/<br\s*\/?>[ \t]*(?=\n)/g, VERSE_LINE);
  // (wikisource.cells: a line break is held too, so that a table's cell keeps its lines; anywhere else it is a space)
  if (opts.cells) text = text.replace(/<br\s*\/?>/g, VERSE_LINE);
  let body = putBy(plain(text, opts), kept, opts);
  if (opts.cells) body = body.replaceAll(VERSE_LINE, ' ');
  if (opts.headings === 'line') {
    body = body.replace(/\u0005([^\u0006]*)\u0006/g, (m, inner) => inner.replace(/\s+/g, ' ').trim())
      .replace(/^\s*(\d{1,2})\.?[ \t]*\n\s*\n\s*(?=\S)/gm, '\n\n$1. ');
  }
  // (the engrossing clerk's drawn dashes, typed as runs of underscores: after a full stop one ends the paragraph,
  // elsewhere it is a dash; wikisource.drawn)
  if (opts.drawn) body = body.replace(/\.[ \t]*_+[ \t]*/g, '.\n\n').replace(/_+/g, '—');
  body = body.replace(/\u0007/g, '{').replace(/\u0008/g, '}');
  for (const x of kept.keys()) kept[x] = kept[x].replace(/\u0007/g, '{').replace(/\u0008/g, '}');
  for (const p of paragraphs(body)) {
    const held = p.match(/^\u0003(\d+)\u0004$/);
    if (held) { out.push(kept[+held[1]]); continue; }
    if (chapter.test(p)) setDown();
    const said = p.replace(/\s*\u0001(\d+)\u0002/g, (m, i) => { own.push(+i); return `[${own.length}]`; });
    out.push(opts.verse || said.includes(VERSE_LINE) ? stanza(said) : said);
  }
  setDown();
  return `${out.join('\n\n')}\n`;
}

export async function sourceOf(entry, file, { refresh = false } = {}) {
  const w = entry.wikisource;
  let pages = await pagesOf(w, file.replace(/\.txt$/, '.json'), refresh), starts;
  if (w.parts) {
    // each part's pages numbered on from the last part's, so that each part's first page begins a run
    let at = 0;
    starts = new Set();
    pages = pages.map((p, i) => {
      if (i === 0 || p.part !== pages[i - 1].part) starts.add(at + 1);
      const section = w.parts[p.part].section;
      return { ...p, n: ++at, text: section ? sectionOf(p.text, section) : p.text };
    });
  } else starts = new Set(w.pages.split(',').map(s => parseInt(s, 10)));
  const text = fromPages(pages, entry.layout.opens, starts, { headings: w.headings, verse: w.verse, drawn: w.drawn, html: w.html, cells: w.cells, fractions: w.fractions, figures: w.figures, markup: w.markup });
  writeFileSync(file, text);
  return text;
}
