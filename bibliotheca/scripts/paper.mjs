// The text of a paper on the Augmented Papers shelf (content order step 8c, 18 December 2026): a recent paper that VM
// carries under the open licence its publisher states (shelf.mjs, the licence route of checkRights), not a public-domain
// book. The shelf entry's `paper` names it:
//   paper: { doi, page, form, file?, read, journal, volume, issue, article?, pages, pdfPages, leaveOut?, figures? }
//     doi       the paper's DOI (10.5334/sta.at); page, the publisher's own page for the article, read on `read`
//     form      what the text is taken from: 'ubiquity-html' (the article page of a Ubiquity Press journal, its JATS
//               set as HTML), 'cambridge-html' (Cambridge Core's article page, the same) or 'pdf' (the publisher's PDF,
//               where it offers no other form: read with poppler's pdftotext, which must be on the PATH); file, the address fetched when it is not the
//               page (the PDF)
//     journal, volume, issue, article, pages: the citation; pdfPages, the published PDF's page count (the check that
//               the text is whole: build-book.mjs prints it beside the chapters)
//     leaveOut  [{ find, credit, also? }]: a block quotation (or a figure or table) credited in the paper to someone
//               else, which is not the authors' to license: find is a regexp tested on the block's text, also one for
//               a block after it that only gives the credit; the block goes, and a line in its place says so
//               ("The quotation that opens this section is not reproduced: it is credited to World Bank 2011.")
//     copy      { name, page, read }: where the publisher's own page refused this client and the published version was
//               read in a repository's copy that carries the licence statement itself (NUPI's copy of Vakulchuk,
//               Overland and Scholten's PDF in Nasjonalt vitenarkiv, 19 December 2026; de Haas's in the
//               University of Amsterdam's UvA-DARE, the same day): the copy, its page and the day; the edition's licence line and the rights
//               basis then name the copy, not the publisher's page
//     fromPdf   { file, tables?, references? }: what Cambridge Core's page does not give as the paper prints it, read
//               from the publisher's PDF (`file`, fetched beside the page and kept as pa-<slug>.pdf); the rest is the
//               page's, since the PDF's text layer runs the words of some lines together (Paluck, Green and Green's,
//               19 December 2026):
//                 tables { <id>: { page, caption, last, lines? } }: a table the page sets as a picture only (its
//                   div.table-wrap-ada holds no table): its rows from pdftotext's table mode, on its page, from the line
//                   after its caption (`caption`, the label it starts with; `lines`, its lines, 1 unless said) to its
//                   last row `last`; the caption is the page's
//                 references { page, drop }: the reference list as the PDF prints it, where the page sets its entries
//                   in a style of its own ("O’Meara, K." for the printed "K. O’Meara"): pdftotext's layout mode from
//                   the heading "References" on `page` to the PDF's end, the lines `drop` (regexps: the running heads
//                   and feet) left out; an entry starts at the page's least indent and its other lines hang. A word a
//                   line's end splits after a hyphen is joined as the page's own reference list spells it (with its
//                   hyphen or without), and one it spells neither way, or both, is an error; the entries must be as
//                   many as the page's
//     opening   the title VM gives the paper's opening section where the paper prints it with no heading of its own
//               (its text stands straight after the abstract): a chapter of its own, numbered 1, so the abstract
//               keeps only the abstract (19 December 2026, Bieber's paper, whose first section has no heading)
// The paper's own figures are not shown: each keeps its caption, the paper's words, and a line after it says that the
// figure is on the publisher's page, with the address (no publisher's image is hot-linked or copied). A line VM writes
// in the text so is a paragraph `by: "rules"` (build-book.mjs's data contract: no mark).
// The source is fetched once and kept in bibliotheca/scripts/cache/pa-<slug>.html or .pdf (not committed);
// paperChapters reads it there and gives the chapters of the data contract: the abstract (0), each section of the
// paper under its own heading (numbered sections by their number, 1, 2 …; unnumbered ones 1, 2 … in order), a
// subsection's heading a paragraph of its own, the notes as notes set after the paragraph that cites them ("[n] …",
// the mark "[n]" in the paragraph), the acknowledgements and the other back matter each a piece of its own, and the
// reference list the last chapter. The typography is text.mjs's (normalise), but never inside an address or a DOI.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { normalise } from './text.mjs';
import { wordCount } from '../../kino/lib/text.js';

const UA = { 'User-Agent': 'PRP-Bibliotheca/1.0 (https://jdpi.pages.dev; bibliotheca/scripts/paper.mjs)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const paperUrl = p => `https://doi.org/${p.doi}`;
export const paperFile = (cache, entry) => join(cache, `pa-${entry.slug}.${entry.paper.form === 'pdf' ? 'pdf' : 'html'}`);

/** The source fetched once (the page, or the PDF) into the cache; refused when it is not what was asked for (a bot
    check's page, an error), which is never kept. Nothing is done to get round a refusal. */
export async function fetchPaper(cache, entry, { refresh = false } = {}) {
  const file = paperFile(cache, entry), p = entry.paper;
  // (the publisher's PDF beside its page, for what the page does not give as the paper prints it: paper.fromPdf, 19
  // December 2026)
  if (p.fromPdf) await fetchPaper(cache, { slug: entry.slug, paper: { doi: p.doi, form: 'pdf', file: p.fromPdf.file } }, { refresh });
  if (!refresh && existsSync(file)) return file;
  mkdirSync(cache, { recursive: true });
  const url = p.file || p.page;
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status} (the publisher refused: nothing is done to get round it)`);
      let buf = Buffer.from(await r.arrayBuffer());
      // A repository's file service that answers with the file's address rather than the file (Nasjonalt vitenarkiv's
      // filelink: { type: "PresignedUriResponse", id: <a temporary address> }, 19 December 2026): the address is
      // fetched, and kept nowhere.
      if (p.form === 'pdf' && /json/.test(r.headers.get('content-type') || '')) {
        const j = JSON.parse(buf.toString('utf8'));
        if (j.type !== 'PresignedUriResponse' || !/^https:\/\//.test(j.id || '')) throw new Error('the response is not the paper');
        const f = await fetch(j.id, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(60000) });
        if (!f.ok) throw new Error(`HTTP ${f.status} (the repository refused: nothing is done to get round it)`);
        buf = Buffer.from(await f.arrayBuffer());
      }
      if (p.form === 'pdf' ? buf.subarray(0, 5).toString() !== '%PDF-' : !buf.toString('utf8').includes(p.doi)) throw new Error('the response is not the paper');
      writeFileSync(file, buf);
      console.log(`downloaded ${url} (${buf.length.toLocaleString('en-GB')} bytes) to ${file}`);
      return file;
    } catch (e) {
      if (attempt >= 3 || /refused/.test(e.message)) throw new Error(`could not fetch ${url}: ${e.message}`);
      await sleep(2000 * attempt);
    }
  }
}

/* ---------- HTML to text ---------- */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
export const decode = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, k) => (k[0] === '#' ? String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : +k.slice(1)) : ENTITIES[k.toLowerCase()] ?? m));
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>()]*[^\s<>().,;:]|\b10\.\d{4,9}\/[^\s<>]*[^\s<>().,;:]/g;
// (an address that holds a DOI's "(02)", http://dx.doi.org/10.1016/S0048-7333(02)00062-8, whole: addressParens, 20 December
// 2026, Cherp et al.'s references; the papers built before keep the address up to its "(")
const URL_PARENS_RE = /(?:https?:\/\/|www\.)(?:[^\s<>()]|\(\w+\))*[^\s<>().,;:]|\b10\.\d{4,9}\/[^\s<>]*[^\s<>().,;:]/g;
/** Typography by text.mjs's normalise, outside the addresses and DOIs a reference gives (an address keeps its "_" and a
    DOI its hyphens). */
export function typeset(text, { addressParens = false } = {}) {
  const s = String(text).replace(/\s+/g, ' ').trim();
  let out = '', at = 0;
  for (const m of s.matchAll(addressParens ? URL_PARENS_RE : URL_RE)) {
    out += normaliseKeep(s.slice(at, m.index)) + m[0];
    at = m.index + m[0].length;
  }
  return (out + normaliseKeep(s.slice(at))).trim();
}
// normalise trims; a piece between two addresses keeps the spaces at its ends. A paper's "_" is its own (a variable's
// name, v2x_polyarchy), not a Gutenberg file's mark of italics, which normalise takes out: it is kept.
const USCORE = '\u0003';
const keepUnderscores = (s, f) => f(s.replace(/_/g, USCORE)).replace(new RegExp(USCORE, 'g'), '_');
const normaliseKeep = s => { if (!s) return ''; const lead = /^\s/.test(s) ? ' ' : '', tail = /\s$/.test(s) ? ' ' : ''; const n = keepUnderscores(s, normalise); return n ? lead + n + tail : (lead || tail); };
/** A table's lines in their columns (normalise's columns mode), its "_" kept. */
export const typesetTable = text => keepUnderscores(text, t => normalise(t, { columns: true }));
const NOTE = '\u0001', NOTE_END = '\u0002';
/** An element's inner HTML as text: a note's mark "[n]" close against its word, a superscript otherwise its text
    ("20<sup>th</sup>": "20th"), every other tag gone. `drop` removes elements first (Cambridge's hidden "Reference …"). */
export function inlineText(html, { noteMark, drop = [] } = {}) {
  let h = String(html);
  for (const re of drop) h = h.replace(re, '');
  if (noteMark) h = h.replace(noteMark, (m, n) => `${NOTE}${n}${NOTE_END}`);
  const t = decode(h.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
  return typeset(t).replace(new RegExp(`\\s*${NOTE}(\\d+)${NOTE_END}`, 'g'), '[$1]');
}

/** The elements of interest in a stretch of HTML, in order, each whole (one inside another is part of it):
    [{ tag, attrs, inner }]. */
export function elements(html, tags) {
  const open = new RegExp(`<(${tags.join('|')})\\b([^>]*)>`, 'gi'), out = [];
  for (let pos = 0; ;) {
    open.lastIndex = pos;
    const m = open.exec(html);
    if (!m) break;
    const tag = m[1].toLowerCase(), any = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
    any.lastIndex = m.index + m[0].length;
    let depth = 1, end = -1, close = -1;
    for (let x; depth && (x = any.exec(html));) { depth += x[1] ? -1 : 1; if (!depth) { close = x.index; end = x.index + x[0].length; } }
    if (end < 0) throw new Error(`<${tag}> at ${m.index} is not closed`);
    out.push({ tag, attrs: m[2], inner: html.slice(m.index + m[0].length, close), at: m.index });
    pos = end;
  }
  return out;
}

/* ---------- the forms: each gives blocks [{ t, text, num?, level? }] ----------
   t: 'abstract-head' (a part of the abstract with a head of its own), 'abstract', 'h2', 'h3', 'p', 'quote', 'li',
   'caption' (a figure's or a table's), 'figure' (where a figure stands: its label), 'table' (rows of cells), 'note'
   (num), 'ref' (an item of the reference list), 'back' (a back-matter head: Acknowledgements …). */
function ubiquity(html) {
  const blocks = [];
  const ab = html.match(/<h2 id="abstract"[^>]*>Abstract<\/h2>\s*<div[^>]*>([\s\S]*?)<\/div>/);
  if (!ab) throw new Error('ubiquity-html: no abstract');
  blocks.push({ t: 'abstract', text: inlineText(ab[1]) });
  const from = html.search(/<h2 id="[^"]+" tabindex="-1">/), refs = html.indexOf('<h2 id="references"');
  if (from < 0 || refs < 0) throw new Error('ubiquity-html: the body or the references were not found');
  const end = html.indexOf('</div>', refs);
  const noteMark = /<sup>\s*<a href="#n(\d+)">\s*\d+\s*<\/a>\s*<\/sup>/g;
  let mode = 'body';
  for (const el of elements(html.slice(from, end), ['h2', 'h3', 'p', 'blockquote', 'li'])) {
    const text = inlineText(el.inner, { noteMark });
    if (el.tag === 'h2') {
      mode = /^Notes$/i.test(text) ? 'notes' : /^References$/i.test(text) ? 'refs' : 'body';
      if (mode !== 'notes') blocks.push({ t: 'h2', text });
      continue;
    }
    if (mode === 'notes') {
      const n = el.inner.match(/^\s*<sup><span id="n(\d+)"[^>]*><\/span>\d+<\/sup>/);
      if (!n) throw new Error(`ubiquity-html: a note with no number: ${text.slice(0, 60)}`);
      blocks.push({ t: 'note', num: +n[1], text: inlineText(el.inner.slice(n[0].length)) });
      continue;
    }
    if (mode === 'refs') { blocks.push({ t: 'ref', text }); continue; }
    if (/up-article-image/.test(el.attrs)) { blocks.push({ t: 'figure', text: '' }); continue; }
    if (/up-caption-text/.test(el.attrs)) { blocks.push({ t: 'caption', text }); continue; }
    blocks.push({ t: el.tag === 'blockquote' ? 'quote' : el.tag, text });
  }
  return blocks;
}

/* The publisher's PDF, where it offers no other form (Cogitatio's Politics and Governance), read with pdftotext
   (poppler's or xpdf's, on the PATH, or PDFTOTEXT): its stream order (-raw), which follows the columns, gives the text
   line by line; its layout mode (-layout), which keeps each line where the page sets it, says where a paragraph starts
   (a line set in from its column's edge after a sentence's end; in a list with hanging lines, `hanging`, a line at the
   edge); its table mode (-table, xpdf's) gives a table's rows in their columns. The entry's paper.pdf says the rest:
     drop      regexps for the running heads and feet and the page numbers
     start     the first line kept (the masthead before it, the title, the byline, the authors' addresses, goes)
     skip      [{ from, to, line? }]: lines left out, each range from the line `from` to the line `to` (the keywords,
               the issue, the licence line, which the rights record carries); `line`, VM's line that says so in its place
     headings  { "<heading as printed>": level }: 0 the abstract, 2 a section (a chapter), 3 a subsection (a paragraph
               of its own); a heading may run over two lines; a heading printed more than once has its levels in order
               ([2, 3])
     figures   [{ page, first, caption, lines? }]: a figure's labels, from the line `first` to the caption, go; its
               caption (`lines` lines, 1 unless said) is kept; `first` null: a figure whose labels the text layer does
               not hold (a picture), its caption alone (19 December 2026, Bustikova and Guasti's Figure 1)
     tables    [{ page, caption, first?, last, after? }]: a table, from its caption (null: a table with
               no caption of its own, from its line `first`) to its last row `last`, its rows taken from the table
               mode; `after` lines below it (its note) a paragraph after it
     hyphens   words printed with a hyphen that a line's end splits and the text has nowhere else to say so
     hanging   the headings whose lists hang (a reference list: an entry starts at the edge, its other lines set in)
     move      { from, before }: the chapter `from` and all after it set before the chapter `before` (the reference
               list last)
     items     regexps for the lines of a numbered list whose items each stand on one line ("1) Executive
               aggrandizement;"): each such line is a paragraph of its own, and the line after the list starts another
               (19 December 2026)
     notMarks  strings in which a number after a letter is the text's own, not a note's mark ("Kukiz’15", a party's
               name, which stands where note 15 is the next to look for: 19 December 2026)
     addresses true: a line whose last word is an address (http…, www.…) that the line's end splits runs on into the
               next line with no space, its hyphens kept (an address breaks with no hyphen of the typesetter's), when
               the next line goes on with a small letter, a digit, a mark of an address or a word with a "/" in it
               (19 December 2026; Regimes of the World, built before, does not set it)
   An Elsevier PDF (Vakulchuk, Overland and Scholten's, 19 December 2026, NUPI's copy) needs five more, which no paper
   before it sets:
     glyphs    [{ find, to }]: characters the PDF's text layer does not map, put back as the page prints them, on each
               page's text before it is split into lines (the raw, the layout and the table modes alike), then set in
               Unicode's composed form: TeX's accents, which the layer gives as U+FFFD (the acute, the grave) or "€" (the
               diaeresis) before the line that holds their letter, and its degree sign; `find` a string or a regexp,
               `to` the text, "$1" its letter
     softHyphens true: a line that ends in a soft hyphen (U+00AD, the typesetter's) runs on into the next with no
               hyphen, and one that ends in "-" keeps it (the word's own: "energy-related")
     notes     false: the paper has no footnotes, so no number at a page's foot or after a word is a note's; 'tight':
               a note's number at the page's foot is set close to its first word, a capital ("1This paper …": a
               Springer PDF, de Haas's, 19 December 2026)
     entries   a regexp for the line that starts an entry of a list that `hanging` names (a numbered reference list,
               "[12] …"), in place of where the line stands on the page
     tables    `lines` (the caption's lines, 1 unless said) and `cols` ([from, to]: the characters of each line of the
               table mode that hold the table, where the page sets it in one column beside the text of the other);
               `modeLast`, the table's last line as the table mode gives it, where it sets that row's cells on one
               line and the text layer each on its own (de Haas's Table 2, 19 December 2026)
     bullets   a regexp for the first line of a bulleted item that runs over more lines than one: it starts a paragraph,
               and the lines after it go on in it (de Haas's, 19 December 2026: its bullet a glyph, put back as "•")
     runOn     lines that go on with the paragraph before them, where the page they start sets them in from the edge
               after a line that ends as a sentence may (de Haas's, after Fig. 1 at a page's foot)
     spacedDashes true: a line that ends in a dash with a space before it (a dash that sets words apart, " – ") runs on
               into the next with a space, not closed up as a range's dash is ("1970–2000")
     skip     `block` true: the line VM writes stands as a paragraph of its own where the skipped lines stood, and
               ends the paragraph before it though that paragraph's sentence goes on (a block quotation credited to
               another, left out)
   A footnote is the lines at a page's foot from the next note's number on; its mark in the text, the number set close
   after a word or a stop, becomes "[n]". A figure, a table or a caption that the page sets in the middle of a paragraph
   stands after the paragraph.
   An Elsevier PDF with footnotes beside a numbered reference list (Cherp et al.'s, 20 December 2026, IIASA's copy) needs
   six more, which no paper before it sets:
     ligatures true: the text layer's ligatures ("ﬁ", "ﬀ", "ﬂ", "ﬃ", "ﬄ") set as their letters, in every mode
     notesByMark true: each note stands after the paragraph where its mark was found, not after the first that holds
               "[n]", which may be a citation of reference n
     joinCaptions true: a caption's lines joined as the text's are (a word a line's end splits made whole)
     addressParens true: an address in the references may hold a DOI's "(02)" (S0048-7333(02)00062-8), whose
               hyphens the typography then leaves alone
     figures   `after` (the lines below the caption, the figure's notes, a caption of their own), `table` true (a table
               the page sets as a picture: its caption kept and a line in its place, as for a figure) and `at` (a
               line of the text, on this page or an earlier one, that the caption stands after: a figure the page
               sets among the references)
     tables    `parts`: a table's caption keeps its lines for joinCaptions (no option to set)
   and Edler et al.'s (20 December 2026, the Leibniz University Hannover's copy) one more:
     tables    `raw` true: a table the page sets on its side, which the table mode cannot give in rows: its lines as
               the stream order gives them, each row's cells one after another
     marksBeforeStop true: a note's mark may stand before a full stop ("technology sovereignty8.") */
function pdfForm(file, entry) {
  const P = entry.paper.pdf, bin = process.env.PDFTOTEXT || 'pdftotext';
  // the characters the text layer does not map, put back on each page (glyphs; none on the papers before 19 December 2026)
  const glyphs = page => (P.glyphs || []).reduce((s, g) => s.split('\r\n').join('\n').replace(typeof g.find === 'string' ? new RegExp(g.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g') : g.find, g.to), page).normalize('NFC');
  const run = args => {
    let t = execFileSync(bin, ['-enc', 'UTF-8', ...args, file, '-'], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8');
    // (the typesetter's ligatures, "ﬁ", set as their letters: ligatures; 20 December 2026, Cherp et al.'s PDF)
    if (P.ligatures) t = t.replace(/[ﬀ-ﬄ]/g, c => c.normalize('NFKC'));
    return P.glyphs ? t.split('\f').map(glyphs).join('\f') : t;
  };
  const raw = run(['-raw']).split('\f'), lay = run(['-table']).split('\f');
  const squash = s => s.replace(/\s+/g, ' ').trim();
  // Where each line starts on its page: at its column's edge (of the places where three lines or more start, each one with
  // none of them less than 9 characters to its left) or set in from it by 2 to 6. A line is known by its first 30
  // characters; a short one (under 12) is not judged.
  const key = s => squash(s).slice(0, 30), indented = new Set(), atEdge = new Set();
  for (const page of run(['-layout']).split('\f')) {
    const segs = page.split(/\r?\n/).flatMap(l => [...l.matchAll(/\S+(?: {1,2}\S+)*/g)].map(m => [m.index, m[0]]));
    const freq = new Map();
    for (const [at] of segs) freq.set(at, (freq.get(at) || 0) + 1);
    const common = [...freq].filter(([, n]) => n >= 3).map(([at]) => at);
    const edges = common.filter(at => !common.some(o => o < at && at - o <= 8));
    for (const [at, t] of segs) {
      if (t.length < 12) continue;
      if (edges.includes(at)) atEdge.add(key(t)); else if (edges.some(e => at - e >= 2 && at - e <= 6)) indented.add(key(t));
    }
  }
  const items = [];
  let nextNote = 1, begun = false;
  raw.forEach((page, pi) => {
    const pno = pi + 1;
    let lines = page.split(/\r?\n/).map(squash).filter(l => l && !(P.drop || []).some(re => re.test(l)));
    if (!begun) { const i = lines.indexOf(P.start); if (i < 0) return; lines = lines.slice(i); begun = true; }
    // figures: the labels go, the caption stays
    let from = 0;
    for (const f of (P.figures || []).filter(f => f.page === pno)) {
      const j0 = f.first == null ? lines.findIndex((l, k) => k >= from && typeof l === 'string' && l.startsWith(f.caption)) : -1;
      const i = f.first == null ? j0 : lines.indexOf(f.first, from), j = f.first == null ? j0 : lines.findIndex((l, k) => k > i && typeof l === 'string' && l.startsWith(f.caption));
      if (i < 0 || j < 0) throw new Error(`page ${pno}: figure "${f.caption}" from "${f.first}" not found`);
      const n = f.lines || 1, after = f.after || 0;
      // (a figure's caption keeps its lines, `parts`, for joinCaptions; a table the page sets as a picture, `table`; the
      // lines below a figure, its note, `after`, a caption of their own; a caption the page sets away from the text it
      // belongs to, `at`, stands after that line of an earlier page: 20 December 2026, Cherp et al.'s)
      const cap = { t: 'caption', text: lines.slice(j, j + n).join(' '), parts: lines.slice(j, j + n), ...(f.table ? { picture: true } : {}) };
      const blk = [cap, ...(after ? [{ t: 'caption', text: lines.slice(j + n, j + n + after).join(' '), parts: lines.slice(j + n, j + n + after) }] : [])];
      if (f.at) {
        lines.splice(i, j + n + after - i);
        const here = lines.indexOf(f.at), k = here < 0 ? items.findIndex(x => x.text === f.at) : -1;
        if (here < 0 && k < 0) throw new Error(`page ${pno}: figure "${f.caption}": the line "${f.at}" it stands after was not found`);
        if (here >= 0) lines.splice(here + 1, 0, ...blk); else items.splice(k + 1, 0, ...blk);
        from = 0;
        continue;
      }
      lines.splice(i, j + n + after - i, ...blk);
      from = i + blk.length;
    }
    // tables: their rows from the table mode
    for (const tb of (P.tables || []).filter(t => t.page === pno)) {
      const c = tb.caption ? lines.findIndex(l => typeof l === 'string' && l.startsWith(tb.caption)) : lines.findIndex(l => l === tb.first);
      const e = lines.indexOf(tb.last, Math.max(c, 0));
      if (c < 0 || e < 0) throw new Error(`page ${pno}: table "${tb.caption || tb.first}" not found`);
      // (a table the page sets in one column: only its characters of each line, `cols`)
      const L = lay[pi].split(/\r?\n/).map(l => (tb.cols ? l.slice(tb.cols[0], tb.cols[1]) : l));
      let lc = tb.raw ? 0 : tb.caption ? L.findIndex(l => squash(l).startsWith(tb.caption)) : L.findIndex(l => squash(l) === tb.first) - 1;
      // a caption of more lines than one: its other lines are not the table's (the table mode sets blank lines between)
      const capLines = tb.lines || 1;
      if (!tb.raw) for (let k = 1; k < capLines && lc >= 0; k++) { do lc++; while (lc < L.length && !squash(L[lc])); }
      const le = tb.raw ? 0 : L.findIndex((l, k) => k > lc && squash(l) === (tb.modeLast || tb.last));
      if (lc < -1 || le < 0) throw new Error(`page ${pno}: table "${tb.caption || tb.first}" not found in the table mode`);
      const after = tb.after || 0, block = [];
      if (tb.caption) block.push({ t: 'caption', text: lines.slice(c, c + capLines).join(' '), parts: lines.slice(c, c + capLines) });
      // (`raw` true: a table the table mode does not give in its rows, the page setting it on its side: its lines as
      // the stream order gives them, row by row, a cell's lines one after another; Edler et al.'s Table 1, 20 December 2026)
      block.push({ t: 'table', text: tb.raw ? lines.slice(c + (tb.caption ? capLines : 0), e + 1).join('\n') : L.slice(lc + 1, le + 1).join('\n') });
      if (after) block.push({ t: 'caption', text: lines.slice(e + 1, e + 1 + after).join(' '), parts: lines.slice(e + 1, e + 1 + after) });
      lines.splice(c, e + 1 + after - c, ...block);
    }
    // footnotes: from the next note's number at the foot of the page
    // (a note's number set close to its first word, notes 'tight': "1This paper …", a capital after it)
    const k = P.notes === false ? -1 : lines.findIndex(l => typeof l === 'string' && new RegExp(P.notes === 'tight' ? `^${nextNote}(?=\\p{Lu})` : `^${nextNote} \\S`, 'u').test(l));
    if (k >= 0) {
      for (const l of lines.splice(k)) {
        const m = typeof l === 'string' && l.match(new RegExp(P.notes === 'tight' ? `^${nextNote}(\\p{Lu}.*)$` : `^${nextNote} (.*)$`, 'u'));
        if (m) { items.push({ t: 'note', num: nextNote++, lines: [m[1]] }); continue; }
        if (typeof l !== 'string') throw new Error(`page ${pno}: a figure or table among the notes`);
        items.at(-1).lines.push(l);
      }
    }
    for (const l of lines) items.push(typeof l === 'string' ? { t: 'line', text: l, page: pno } : l);
  });
  // skipped ranges
  for (const s of P.skip || []) {
    const i = items.findIndex(x => x.text === s.from), j = items.findIndex((x, k) => k >= i && x.text === s.to);
    if (i < 0 || j < 0) throw new Error(`skip "${s.from}" … "${s.to}" not found`);
    items.splice(i, j - i + 1, ...(s.line ? [{ t: 'rules', text: s.line, ...(s.block ? { block: true } : {}) }] : []));
  }
  // the words the text prints with a hyphen, for the ends of lines
  const words = new Map(), count = w => words.get(w.toLowerCase()) || 0;
  for (const x of items) if (x.t === 'line') for (const w of x.text.replace(/\p{L}+-$/u, '').match(/[\p{L}]+(?:-[\p{L}]+)*/gu) || []) words.set(w.toLowerCase(), (words.get(w.toLowerCase()) || 0) + 1);
  const keep = new Set((P.hyphens || []).map(w => w.toLowerCase()));
  const join = (a, b) => {
    // an address split by the line's end (its last word an address, the next line not a new sentence's capital)
    if (P.addresses && /(?:^|\s)(?:https?:\/\/|www\.)\S*$/.test(a) && (/^[\p{Ll}\d\-/._?=&%#~]/u.test(b) || /^[^\s/]*\/\S/.test(b))) return a + b;
    // the typesetter's soft hyphen goes; a hyphen of the word's own stays (softHyphens)
    if (P.softHyphens) { if (a.endsWith('­')) return a.slice(0, -1) + b; if (/\p{L}-$/u.test(a)) return a + b; }
    const m = a.match(/(\p{L}+)-$/u);
    if (m) {
      const w2 = b.match(/^\p{L}+/u)?.[0] || '';
      const hy = `${m[1]}-${w2}`;
      return keep.has(hy.toLowerCase()) || count(hy) > count(m[1] + w2) ? a + b : a.slice(0, -1) + b;
    }
    // a line that ends in a dash, a slash or a variable's "_" runs on, and so does an address split before its "/"; a
    // dash set apart by a space before it ("the limited – but real –") keeps its space after (spacedDashes: de Haas's)
    if (P.spacedDashes && / [—–]$/.test(a)) return `${a} ${b}`;
    return /[—–/_]$/.test(a) || (/^\//.test(b) && /https?:\/\/\S*$/.test(a)) ? a + b : `${a} ${b}`;
  };
  const ends = l => /[.?!:”"’)\]]\d{0,2}$/.test(l); // a sentence's end, a note's mark after it too
  // lines to blocks
  const H = P.headings || {}, blocks = [], pending = [], seen = {};
  let para = null, last = '', level = 0, hang = false;
  const close = () => { if (para) { blocks.push({ t: level === 0 ? 'abstract' : 'p', text: para }); para = null; } blocks.push(...pending.splice(0)); };
  for (let i = 0; i < items.length; i++) {
    const x = items[i];
    if (x.t === 'note') { blocks.push({ t: 'note', num: x.num, text: x.lines.reduce(join) }); continue; }
    // (a caption's lines joined as the text's are, a word split at a line's end made whole: joinCaptions, 20 December 2026)
    if (P.joinCaptions && x.parts) x.text = x.parts.reduce(join);
    if (x.t !== 'line') { if (para && (!ends(last) || (P.runOn || []).includes(items.slice(i + 1).find(y => y.t === 'line')?.text)) && !x.block) pending.push(x); else { close(); blocks.push(x); } continue; }
    const two = items[i + 1]?.t === 'line' ? `${x.text} ${items[i + 1].text}` : null;
    const head = two in H ? two : x.text in H ? x.text : null;
    if (head) {
      close();
      hang = (P.hanging || []).includes(head);
      seen[head] = (seen[head] || 0) + 1;
      level = Array.isArray(H[head]) ? H[head][seen[head] - 1] : H[head];
      if (level == null) throw new Error(`the heading "${head}" stands more often than its levels say`);
      if (head !== x.text) i++;
      if (level === 0) continue;
      blocks.push({ t: level === 2 ? 'h2' : 'h3', text: head });
      continue;
    }
    const k = key(x.text), item = l => (P.items || []).some(re => re.test(l));
    if (para && (item(x.text) || item(last))) close();
    // (a bulleted item of more lines than one starts a paragraph; a line the paper runs on from the page before stays in it)
    else if (para && P.bullets && P.bullets.test(x.text)) close();
    else if (para && (P.runOn || []).includes(x.text)) { /* runs on */ }
    else if (para && (hang ? (P.entries ? P.entries.test(x.text) : atEdge.has(k) && !indented.has(k)) : ends(last) && indented.has(k) && !atEdge.has(k))) close();
    para = para ? join(para, x.text) : x.text;
    last = x.text;
  }
  close();
  // the notes' marks, in the order of the notes
  let n = 1;
  const KEEP = '\u0004', kept = P.notMarks || [];
  for (const b of blocks.filter(b => P.notes !== false && (b.t === 'p' || b.t === 'abstract' || b.t === 'h3'))) {
    kept.forEach((s, k) => { b.text = b.text.split(s).join(`${KEEP}${k}${KEEP}`); });
    // (a mark set before a full stop, "technology sovereignty8.": marksBeforeStop, 20 December 2026, Edler et al.'s)
    b.text = b.text.replace(P.marksBeforeStop ? /([\p{L})\].,;:”’])(\d{1,2})(?=[\s,;:).]|$)/gu : /([\p{L})\].,;:”’])(\d{1,2})(?=[\s,;:)]|$)/gu, (m, c, d, at, s) => {
      if (+d !== n || (/[.,;:]/.test(c) && /\d/.test(s[at - 1] || ''))) return m;
      n++;
      // (the paragraph that holds a note's mark, where a numbered reference list's "[n]" stands in the text as well:
      // notesByMark, 20 December 2026, Cherp et al.'s)
      if (P.notesByMark) (b.marks ||= []).push(+d);
      return `${c}\u0001${d}\u0002`;
    });
    b.text = b.text.replace(new RegExp(`${KEEP}(\\d+)${KEEP}`, 'g'), (m, k) => kept[+k]);
  }
  // the chapter `from` and after it set before `before`
  if (P.move) {
    const a = blocks.findIndex(b => b.t === 'h2' && b.text === P.move.from), z = blocks.findIndex(b => b.t === 'h2' && b.text === P.move.before);
    if (a < 0 || z < 0 || z > a) throw new Error(`move: "${P.move.from}" before "${P.move.before}" cannot be done`);
    blocks.splice(z, 0, ...blocks.splice(a));
  }
  return blocks.map(b => ({ ...b, text: b.t === 'table' ? typesetTable(b.text) : typeset(b.text, { addressParens: !!P.addressParens }).replace(/\u0001(\d+)\u0002/g, '[$1]') }));
}

/* Cambridge Core's article page: its JATS set as HTML. The abstract is div.abstract (a div.sec for each part, its head
   a span.bold, empty for the abstract itself); the body div.body, of div.sec (h2.A, h3.B, p.p, ul/ol of li.list-item,
   div.fig-ada for a figure: its div.caption, and div.boxed-text for a box: its caption, then its paragraphs); the back
   matter div.back (an h2.A and its paragraphs each); the notes the items of div#footnotes-list whose data-type is
   "fulltextNote" (id fnN; marked in the text by a.xref.fn, the page's own numerals i, ii … given as N), and the
   references the items of div#references-list. A citation's screen-reader words ("Reference Homer-Dixon and
   Rockström") and a reference's search links (Google Scholar, CrossRef …) are the page's, not the paper's: dropped. */
function cambridge(html, entry, file) {
  const blocks = [];
  const drop = [/<span class="show-for-sr">[\s\S]*?<\/span>/g, /<a class='ref-link'[\s\S]*?<\/a>/g, /<a class="ref-link"[\s\S]*?<\/a>/g];
  // footnotes are fnN; a paper with endnotes has enN (19 December 2026, Bieber's paper)
  const noteMark = /<a class="xref fn" href="#(?:fn|en)(\d+)">[\s\S]*?<\/a>/g;
  const text = h => inlineText(h, { noteMark, drop });
  const at = (re, what) => { const i = html.search(re); if (i < 0) throw new Error(`cambridge-html: ${what} was not found`); return i; };
  const ab = elements(html.slice(at(/<div class="abstract"/, 'the abstract')), ['div'])[0];
  for (const s of elements(ab.inner, ['div'])) {
    const head = s.inner.match(/^\s*<span class="bold">([\s\S]*?)<\/span>/);
    if (head && text(head[1])) blocks.push({ t: 'abstract-head', text: text(head[1]) });
    for (const p of elements(s.inner, ['p'])) blocks.push({ t: 'abstract', text: text(p.inner) });
  }
  // an abstract of one part only: its paragraphs straight in div.abstract (19 December 2026, Bieber's paper)
  if (!elements(ab.inner, ['div']).length) for (const p of elements(ab.inner, ['p'])) blocks.push({ t: 'abstract', text: text(p.inner) });
  const walk = inner => {
    for (const el of elements(inner, ['div', 'h2', 'h3', 'p', 'ul', 'ol'])) {
      const cls = (el.attrs.match(/class="([^"]*)"/) || [])[1] || '';
      if (el.tag === 'h2') { blocks.push({ t: 'h2', text: text(el.inner) }); continue; }
      if (el.tag === 'h3') { blocks.push({ t: 'h3', text: text(el.inner) }); continue; }
      if (el.tag === 'p') { blocks.push({ t: 'p', text: text(el.inner) }); continue; }
      if (el.tag === 'ul' || el.tag === 'ol') {
        for (const li of elements(el.inner, ['li'])) {
          const t = text(li.inner);
          // a bulleted item is an item (paperChapters sets the bullet); a numbered one keeps its own number, "(1) …"
          blocks.push(t.startsWith('• ') ? { t: 'li', text: t.slice(2) } : { t: 'p', text: t });
        }
        continue;
      }
      if (/^(sec|ack)\b/.test(cls) || cls === 'body') { walk(el.inner); continue; }
      if (cls === 'fig-ada') {
        const cap = elements(el.inner, ['div']).find(d => /class="caption"/.test(d.attrs));
        if (!cap) throw new Error('cambridge-html: a figure with no caption');
        blocks.push({ t: 'figure', text: '' }, { t: 'caption', text: text(cap.inner.replace(/<\/span>\s*<p/, '</span> <p')) });
        continue;
      }
      if (cls === 'boxed-text') {
        const [cap, ...rest] = elements(el.inner, ['div', 'p', 'ul', 'ol']);
        if (!/class="caption"/.test(cap?.attrs || '')) throw new Error('cambridge-html: a box with no caption');
        blocks.push({ t: 'caption', text: text(cap.inner.replace(/<\/span>\s*<p/, '</span> <p')) });
        walk(el.inner.slice(el.inner.indexOf(cap.inner) + cap.inner.length + 6));
        void rest;
        continue;
      }
      // a table set as a picture only: its caption from the page, its rows from the publisher's PDF (paper.fromPdf,
      // 19 December 2026, Paluck, Green and Green's)
      if (cls === 'table-wrap-ada') {
        const id = (el.attrs.match(/id="([^"]*)"/) || [])[1], tb = entry.paper.fromPdf?.tables?.[id];
        const cap = elements(el.inner, ['div']).find(d => /class="caption"/.test(d.attrs));
        if (!cap || /<table\b/i.test(el.inner) || /table-wrap-foot/.test(el.inner) || !tb) throw new Error(`cambridge-html: the table ${id} is not a picture with a caption that paper.fromPdf reads`);
        blocks.push({ t: 'caption', text: text(cap.inner.replace(/<\/span>\s*<p/, '</span> <p')) }, { t: 'table', text: typesetTable(pdfTable(pdfOf(file), tb)) });
        continue;
      }
      // a formula set apart: the page's TeX (which its MathJax draws) on one line, a paragraph of its own (19 December
      // 2026, Paluck, Green and Green's two)
      if (cls === 'disp-formula') {
        const tex = el.inner.match(/<span class="tex-math[^"]*">([\s\S]*?)<\/span>/);
        if (!tex) throw new Error('cambridge-html: a formula with no TeX');
        blocks.push({ t: 'p', text: texLine(decode(tex[1])) });
        continue;
      }
      if (/^(caption|figure-thumb)$/.test(cls)) continue;
      // a quotation set apart (an epigraph): its paragraphs, then its attribution (span.attrib) a line of its own, as
      // the page sets it (19 December 2026, Bieber's paper)
      if (cls === 'disp-quote') {
        for (const q of elements(el.inner, ['p'])) blocks.push({ t: 'quote', text: text(q.inner) });
        const by = el.inner.match(/<span class="attrib">([\s\S]*)<\/span>\s*$/);
        if (by) blocks.push({ t: 'quote', text: text(by[1]) });
        continue;
      }
      throw new Error(`cambridge-html: a div of class "${cls}" in the text`);
    }
  };
  const body = at(/<div class="body"/, 'the body'), back = at(/<div class="back"/, 'the back matter');
  walk(html.slice(body, back));
  // the back matter: each head (Acknowledgements, Financial support …) a piece of its own
  for (const s of elements(elements(html.slice(back), ['div'])[0].inner, ['div'])) {
    for (const el of elements(s.inner, ['h2', 'p'])) blocks.push({ t: el.tag === 'h2' ? 'back' : 'p', text: text(el.inner) });
  }
  const notes = html.slice(at(/<div id="footnotes-list"/, 'the notes'), at(/<div id="references-list"/, 'the references'));
  for (const m of notes.matchAll(/<div class="circle-list__item" data-type="fulltextNote" id="(?:fn|en)(\d+)">/g)) {
    const item = elements(notes.slice(m.index), ['div'])[0];
    const p = elements(item.inner, ['p'])[0];
    blocks.push({ t: 'note', num: +m[1], text: text(p.inner.replace(/^\s*<span class="label">[\s\S]*?<\/span>/, '')) });
  }
  const refs = html.slice(at(/<div id="references-list"/, 'the references'));
  blocks.push({ t: 'h2', text: 'References' });
  const pageRefs = [...refs.matchAll(/<div class="circle-list__item__grouped__content" id="reference-(\d+)-content">/g)].map(m => text(elements(refs.slice(m.index), ['div'])[0].inner));
  // (the list as the PDF prints it, where the page restyles it: paper.fromPdf.references, 19 December 2026)
  const R = entry?.paper.fromPdf?.references;
  for (const r of R ? pdfReferences(pdfOf(file), R, pageRefs) : pageRefs) blocks.push({ t: 'ref', text: r });
  return blocks;
}

/** A formula's TeX on one line, in the plain notation of mathematics typed: a fraction "(a) / (b)" (a single letter
    or number without its brackets), a root "√(…)", a subscript "_x" or "_(xy)", a power "^2", the Greek letters and
    the minus sign as characters; the spacing commands go. A command it does not know is an error, so nothing is
    guessed (19 December 2026, Paluck, Green and Green's two formulas). */
const TEX = { mu: 'μ', sigma: 'σ', displaystyle: '', left: '', right: '', ',': '' };
export function texLine(tex) {
  const s = tex.trim().replace(/^\$\$|\$\$$/g, '');
  let i = 0;
  const wrap = x => (/^[\p{L}\d]+$/u.test(x) ? x : `(${x})`);
  const atom = () => {
    while (s[i] === ' ') i++;
    if (s[i] === '{') { i++; return seq(true); }
    if (s[i] === '\\') return command();
    return s[i++];
  };
  const command = () => {
    const m = s.slice(i).match(/^\\([a-zA-Z]+|,)\s*/);
    if (!m) throw new Error(`texLine: "${s.slice(i, i + 12)}"`);
    i += m[0].length;
    if (m[1] === 'sqrt') return `√(${atom()})`;
    if (!(m[1] in TEX)) throw new Error(`texLine: the command \\${m[1]} is not known`);
    return TEX[m[1]];
  };
  function seq(inBrace) {
    let out = '';
    while (i < s.length) {
      const c = s[i];
      if (c === '}') { if (!inBrace) throw new Error('texLine: a "}" too many'); i++; break; }
      if (s.startsWith('\\over', i) && !/[a-z]/i.test(s[i + 5] || '')) { i += 5; const den = seq(inBrace); return `${wrap(out.trim())} / ${wrap(den.trim())}`; }
      if (c === '_' || c === '^') { i++; const a = atom().trim(); out += `${c}${a.length > 1 ? `(${a})` : a}`; continue; }
      if (c === '-' || c === '+' || c === '=') { i++; out += ` ${c === '-' ? '−' : c} `; continue; }
      if (c === ' ') { i++; continue; }
      out += atom();
    }
    return out.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
  }
  return seq(false).trim();
}

/* The publisher's PDF beside a page (paper.fromPdf): its pages from `first` (to `last`, or the end) in one of
   pdftotext's modes, the typesetter's ligatures ("ﬁ") set as their letters. */
const pdfOf = file => file.replace(/\.html$/, '.pdf');
const pdfText = (pdf, mode, first, last) => execFileSync(process.env.PDFTOTEXT || 'pdftotext', ['-enc', 'UTF-8', mode, '-f', String(first), ...(last ? ['-l', String(last)] : []), pdf, '-'], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] })
  .toString('utf8').replace(/[ﬀ-ﬄ]/g, c => c.normalize('NFKC'));
const squashed = s => s.replace(/\s+/g, ' ').trim();

/** The reference list as the PDF prints it (paper.fromPdf.references; the head of this file says how), checked
    against the page's list (`pageRefs`), whose spelling of a word split at a line's end decides its hyphen. */
function pdfReferences(pdf, { page, drop = [] }, pageRefs) {
  const entries = [];
  let begun = false;
  for (const pg of pdfText(pdf, '-layout', page).split('\f')) {
    let lines = pg.split(/\r?\n/).filter(l => squashed(l) && !drop.some(re => re.test(squashed(l))));
    if (!begun) { const i = lines.findIndex(l => squashed(l) === 'References'); if (i < 0) throw new Error(`references: no heading "References" on page ${page}`); lines = lines.slice(i + 1); begun = true; }
    if (!lines.length) continue;
    const indent = l => l.match(/^ */)[0].length, edge = Math.min(...lines.map(indent));
    for (const l of lines) { if (indent(l) <= edge + 2 || !entries.length) entries.push([squashed(l)]); else entries.at(-1).push(squashed(l)); }
  }
  const witness = pageRefs.join(' ').toLowerCase();
  const join = (a, b) => {
    const m = a.match(/([\p{L}-]*\p{L})-$/u);
    if (m) {
      const w2 = (b.match(/^[\p{L}-]*\p{L}/u) || [''])[0], hy = `${m[1]}-${w2}`.toLowerCase(), one = `${m[1]}${w2}`.toLowerCase();
      const H = witness.includes(hy), O = witness.includes(one);
      if (H === O) throw new Error(`references: "${m[1]}-" + "${w2}" is spelled ${H ? 'both ways' : 'neither way'} in the page's list`);
      return H ? a + b : a.slice(0, -1) + b;
    }
    // an address split after its "/" or within its DOI ("https://doi.org/10." "1017/…") runs on
    return /\/$/.test(a) || (/https?:\/\/\S*\.$/.test(a) && /^\d/.test(b)) ? a + b : `${a} ${b}`;
  };
  const out = entries.map(e => typeset(e.reduce(join)));
  if (out.length !== pageRefs.length) throw new Error(`references: the PDF has ${out.length} entries, the page ${pageRefs.length}`);
  return out;
}

/** A table's rows from a PDF's page in pdftotext's table mode (paper.fromPdf.tables): the lines after its caption's
    (the table mode sets blank lines between) to its last row, blank lines left out. */
function pdfTable(pdf, { page, caption, last, lines = 1 }) {
  const squash = squashed, L = pdfText(pdf, '-table', page, page).split(/\r?\n/).filter(l => squash(l));
  const c = L.findIndex(l => squash(l).startsWith(caption)), e = L.findIndex((l, k) => k >= c + lines && squash(l) === last);
  if (c < 0 || e < 0) throw new Error(`page ${page}: the table "${caption}" … "${last}" was not found in the PDF's table mode`);
  return L.slice(c + lines, e + 1).join('\n');
}

const FORMS = { 'ubiquity-html': ubiquity, 'cambridge-html': cambridge, pdf: pdfForm };

/** The blocks of a paper's cached source. */
export function paperBlocks(entry, file) {
  const form = FORMS[entry.paper.form];
  if (!form) throw new Error(`${entry.slug}: paper.form "${entry.paper.form}" is not one of ${Object.keys(FORMS).join(', ')}`);
  return entry.paper.form === 'pdf' ? form(file, entry) : form(readFileSync(file, 'utf8'), entry, file);
}

/* ---------- blocks to chapters ---------- */
const pad = n => String(n).padStart(2, '0');
const PREFIX = { para: 'p', note: 'n', verse: 'v' };
const RULES = { by: 'rules' };
/** The chapters of the data contract from a paper's blocks (see the head of this file). */
export function paperChapters(entry, blocks) {
  const p = entry.paper, chapters = [], notes = new Map();
  let ch = null, last = 0;
  const open = (n, heading, title) => { ch = { n, heading, title, ps: [] }; chapters.push(ch); };
  const leave = [...(p.leaveOut || [])].map(x => ({ ...x, used: 0 }));
  let skipCredit = null;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.t === 'abstract' || b.t === 'abstract-head') {
      if (!ch) open(0, 'Abstract', 'Abstract');
      if (b.t === 'abstract-head') ch.ps.push({ kind: 'para', text: b.text }); else ch.ps.push({ kind: 'para', text: b.text });
      continue;
    }
    if (b.t === 'h2' || b.t === 'back') {
      const m = b.text.match(/^(\d+)\.?\s+(.+)$/);
      if (m) { if (+m[1] <= last) throw new Error(`section ${m[1]} after ${last}`); last = +m[1]; open(last, `Section ${m[1]}`, m[2]); }
      else { last++; open(last, b.text, b.text); }
      continue;
    }
    if (b.t === 'note') { if (notes.has(b.num)) throw new Error(`two notes are numbered ${b.num}`); notes.set(b.num, b.text); continue; }
    // an empty paragraph of the page (Cambridge Core sets one before an epigraph) is no paragraph
    if (b.t === 'p' && !b.text.trim()) continue;
    // the opening section the paper prints with no heading: a chapter of its own, under the entry's title for it
    if (p.opening && ch?.n === 0) { last = 1; open(1, p.opening, p.opening); }
    if (!ch) throw new Error(`"${b.text.slice(0, 60)}" stands before the first section`);
    if (skipCredit && skipCredit.test(b.text)) { skipCredit = null; continue; }
    skipCredit = null;
    const lo = leave.find(x => x.find.test(b.text));
    if (lo) {
      lo.used++;
      ch.ps.push({ kind: 'para', text: lo.line || `The ${b.t === 'quote' ? 'quotation' : b.t} that stands here in the published paper is not reproduced: it is credited to ${lo.credit}. It is on the publisher’s page, ${p.page}.`, ...RULES });
      skipCredit = lo.also || null;
      continue;
    }
    if (b.t === 'figure') continue;
    if (b.t === 'rules') { ch.ps.push({ kind: 'para', text: b.text, ...RULES }); continue; }
    if (b.t === 'caption') {
      ch.ps.push({ kind: 'para', text: b.text });
      const label = b.text.match(/^(Figure|Fig\.|Table)\s*(\d+)/i);
      // (a paper read in a repository's copy of the published PDF, paper.copy: the figure is in that PDF, 19 December 2026)
      const where = p.copy && p.form === 'pdf' ? `it is in the published PDF, ${p.copy.page}` : `it is on the publisher’s page, ${p.page}`;
      if (/^fig/i.test(label?.[1] || '')) ch.ps.push({ kind: 'para', text: `Figure ${label[2]} is not reproduced here: ${where}.`, ...RULES });
      // (a table the page sets as a picture, whose cells the text layer does not hold: 20 December 2026, Cherp et al.'s Table 3)
      else if (b.picture && /^table/i.test(label?.[1] || '')) ch.ps.push({ kind: 'para', text: `Table ${label[2]} is not reproduced here, being set as a picture: ${where}.`, ...RULES });
      continue;
    }
    if (b.t === 'table') { ch.ps.push({ kind: 'verse', text: b.text }); continue; }
    if (b.t === 'li') { ch.ps.push({ kind: 'para', text: `• ${b.text}` }); continue; }
    ch.ps.push({ kind: 'para', text: b.text, ...(b.marks ? { marks: b.marks } : {}) });
  }
  for (const x of leave) if (!x.used) throw new Error(`${entry.slug}: leaveOut ${x.find} matched nothing: the source has changed`);
  // The notes, each after the first paragraph that cites it.
  for (const [num, text] of [...notes].sort((a, b) => a[0] - b[0])) {
    const mark = `[${num}]`;
    // (notesByMark: the paragraph where the PDF set the note's mark, not the first "[n]", which may cite reference n)
    const host = chapters.flatMap(c => c.ps.filter(q => q.kind !== 'note' && (p.pdf?.notesByMark ? q.marks?.includes(num) : q.text.includes(mark))).map(q => [c, q]))[0];
    if (!host) throw new Error(`${entry.slug}: note ${num} is cited nowhere`);
    const [c, q] = host;
    let k = c.ps.indexOf(q) + 1;
    while (c.ps[k]?.kind === 'note') k++;
    c.ps.splice(k, 0, { kind: 'note', note: num, text: `${mark} ${text}` });
  }
  return chapters.map(c => {
    let k = 0;
    const paragraphs = c.ps.map(q => ({ id: `c${pad(c.n)}-${PREFIX[q.kind]}${pad(++k)}`, kind: q.kind, ...(q.kind === 'note' ? { note: q.note } : {}), text: q.text, terms: [], ...(q.by ? { by: q.by } : {}) }));
    if (!paragraphs.length) throw new Error(`${entry.slug}: ${c.title} has no paragraphs`);
    return { n: c.n, heading: c.heading, title: c.title, words: paragraphs.reduce((s, q) => s + wordCount(q.text), 0), paragraphs };
  });
}

/** A paper's chapters from its cached source (the build, and the data test that checks a built paper is what the
    current scripts make of its source). */
export const chaptersOf = (entry, file) => paperChapters(entry, paperBlocks(entry, file));
