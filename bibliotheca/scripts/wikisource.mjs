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
async function pagesOf(w, file, refresh) {
  if (!refresh && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const want = pageNumbers(w.pages), got = new Map();
  for (let i = 0; i < want.length; i += 45) {
    const body = new URLSearchParams({
      action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', format: 'json', formatversion: '2',
      titles: want.slice(i, i + 45).map(n => `Page:${w.index}/${n}`).join('|'),
    });
    const r = await fetch(API, { method: 'POST', headers: UA, body, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`Wikisource: HTTP ${r.status}`);
    for (const p of (await r.json()).query.pages) if (p.revisions) got.set(+p.title.split('/').pop(), { rev: p.revisions[0].revid, text: p.revisions[0].slots.main.content });
    await sleep(1000);
  }
  const missing = want.filter(n => !got.has(n));
  if (missing.length) throw new Error(`Wikisource has no page ${missing.join(', ')} of ${w.index}`);
  const pages = want.map(n => ({ n, ...got.get(n) }));
  writeFileSync(file, JSON.stringify(pages));
  return pages;
}

/** A template's text: what it shows, its size, place and case aside. */
const LAST = new Set(['c', 'center', 'larger', 'smaller', 'sc', 'fine block', 'dent', 'right']);
const BREAK = new Set(['nop', 'dhr', 'separator', 'rule']);
function template(inner) {
  const [name, ...args] = inner.split('|'), key = name.trim().toLowerCase();
  if (LAST.has(key)) return args.at(-1);
  if (BREAK.has(key)) return '\n\n';
  if (key === 'hws') return args[1]; // a word broken over two pages: whole on the first,
  if (key === 'hwe') return ''; // and not again on the second
  if (key === 'sic') return args[1];
  throw new Error(`Wikisource: the template {{${inner.slice(0, 60)}}} is not one this reader knows`);
}
export function plain(wikitext) {
  let s = wikitext.replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1').replace(/&nbsp;/g, ' ').replace(/<\/?p>/g, '\n\n').replace(/<br\s*\/?>/g, ' ');
  for (let t; s !== t;) { t = s; s = s.replace(/\{\{([^{}]*)\}\}/g, (m, inner) => template(inner)); }
  s = s.replace(/'{2,5}/g, '');
  const odd = s.match(/<[^>]*>|\{\{|\}\}|\[\[|\]\]|&[a-z]+;/);
  if (odd) throw new Error(`Wikisource: "${odd[0]}" is left in the text`);
  return s;
}
const paragraphs = s => s.split(/\n\s*\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** The plain text of the pages: `chapter` is a regexp for a paragraph that opens a chapter, where the notes are set down
    and their numbers begin again. */
export function fromPages(pages, chapter, starts = new Set()) {
  // The pages of a run go on into one text; a page's head and foot are in <noinclude>.
  let text = pages.map(p => (starts.has(p.n) ? '\n\n' : '\n') + p.text.replace(/<noinclude>[\s\S]*?<\/noinclude>/g, '').trimEnd()).join('');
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
  const out = [];
  let own = [];
  const setDown = () => { own.forEach((i, k) => paragraphs(plain(notes[i].body)).forEach((x, j) => out.push(j ? x : `[${k + 1}] ${x}`))); own = []; };
  for (const p of paragraphs(plain(text))) {
    if (chapter.test(p)) setDown();
    out.push(p.replace(/\s*\u0001(\d+)\u0002/g, (m, i) => { own.push(+i); return `[${own.length}]`; }));
  }
  setDown();
  return `${out.join('\n\n')}\n`;
}

export async function sourceOf(entry, file, { refresh = false } = {}) {
  const pages = await pagesOf(entry.wikisource, file.replace(/\.txt$/, '.json'), refresh);
  const text = fromPages(pages, entry.layout.opens, new Set(entry.wikisource.pages.split(',').map(s => parseInt(s, 10))));
  writeFileSync(file, text);
  return text;
}
