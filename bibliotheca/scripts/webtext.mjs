// The text of a Bibliotheca work that stands whole on one web page, with no Gutenberg file and no scan Wikisource types
// page by page (step 8d, 18 December 2026: the works of the United States Government and Twain's article). The shelf
// entry's `web` names the page:
//   web: { site, url, read, document?, revision?, title? }
//     site      'frus'        a document of Foreign Relations of the United States at the State Department's Office of
//                             the Historian (history.state.gov/historicaldocuments/<volume>/<document>);
//               'nara'        a National Archives "Milestone Documents" page and its transcript (archives.gov);
//               'reagan'      a speech's page at the Ronald Reagan Presidential Library (reaganlibrary.gov/archives/speech/…);
//               'wikisource'  a page of English Wikisource with no scan behind it, read at one revision (title, revision)
//               'legislation' an Act of the English Parliament as enacted at legislation.gov.uk (…/aep/…/enacted; read
//                             from its data.xml), the text of The Statutes of the Realm (23 December 2026)
//               'marxists'    a book the Marxists Internet Archive types a chapter a page (web.pages; 26 December 2026)
//     url      the page as a reader opens it; read, the day it was read; document, the FRUS document's id ("d475")
// build-book.mjs calls sourceOf, which keeps the page as it came (cache/web-<slug>.html, or .json for Wikisource's
// wikitext; never committed) and writes the plain text it makes of it to cache/web-<slug>.txt, in the shape the
// shelf's layouts read: a paragraph a line, a blank line between two; a table's rows as lines, its cells set apart by
// three spaces (layout.tables 'rows'); a footnote of the document itself a mark "[n]" in the text, numbered through the
// document, and "[n] …" after the block that cites it (layout.notes 'bracket').
// What is the document and what is not, site by site:
//   frus   the document's own words and nothing of the editors': the series' heading for the document, its source note,
//          its numbered footnotes (the editors'; a footnote of the source text has a sign, *, †, ‡ …, and is kept, less
//          the editors' "[Footnote in the source text.]" and any words of theirs that follow it inside those brackets
//          ("[Footnote in the source text. For the text of the address … see …]"); a list in such a note, "1. …", runs
//          on in it), the page numbers of the printed volume and the editors'
//          corrections, which the series sets in italic between square brackets ("Feb 3 [13]"), are left out. Other
//          insertions in square brackets are left to the entry: a received telegram's own ("[apparent omission]") stay,
//          and the entry's layout `fix` takes out any it finds to be the editors'. Small capitals set in lower case are
//          the source's capitals ("top secret"); italics become _…_, which the builder drops (text.mjs, normalise).
//   nara   the transcript the page gives under its heading "Transcript", paragraph by paragraph, and nothing of the page's
//          own introduction;
//   legislation  the Act's long title and its words, paragraph by paragraph, the sections' numbers before them ("II. …");
//          not the short title and chapter number legislation.gov.uk sets above it (the Short Titles Act 1896's), the side
//          notes of the print (a paragraph wholly in italic, and a section's title), nor the editors' commentaries (its
//          variant readings and the like); words of the roll's schedule or interlined on it (<Addition>) are the Act's
//          and stay; the letters the print supplies between square brackets inside a word stand without the brackets;
//   reagan the speech as the page's body gives it, paragraph by paragraph, from its date to the speech's last words (since 23
//          December 2026: Reagan at the Brandenburg Gate): the page numbers of the printing it was set from, "(Pg. 635)",
//          go, as FRUS's do, and so do the editors' closing note ("NOTE: The President spoke at …") and the page's "TOP";
//   wikisource  the page's text without its header, its licence and quality templates and its categories; a line
//          indented with ":" (a quotation) a paragraph like the others; a table ({| … |}) its rows as lines, as a FRUS
//          table's are (layout.tables 'rows'); templates as wikisource.mjs reads them. Since 20 December 2026 (the
//          Anglo-Irish Treaty, from the Act of 1922 that schedules it): {{PD-IrishGov}}, a licence, goes; a run of
//          lines that are each a {{rh|left|centre|right}}, the two delegations' signatures set side by side, is a table
//          of those rows; an {{rh|…}} within a line is its words, three spaces between two; and a brace drawn as a
//          bold sign ('''}''', the one that joins Haulbowline and Rathmullen in the treaty's annex) stays a brace.
//          Since 23 December 2026 (the Supreme Court's opinions: Marbury v. Madison, Dred Scott v. Sandford, Plessy v.
//          Ferguson): `more`, [{ title, revision }], the pages after the first that make the work, each read at its
//          revision and set after it (an opinion of the Court and the dissent on its own page); `marks`, a regexp of
//          the page's own markers of the printed volume's pages ('''[p154]''', "[60 U.S. 393, 400]"), which go as the
//          page numbers of a FRUS volume go; the case templates ({{USSCcase}}, {{USSCcase2}}, {{CaseCaption}}) and the
//          page's divisions (<div class="courtopinion">) go, and a <blockquote> is a paragraph of its own, as {{quote|…}}
//          is (wikisource.mjs). The Acts of Congress (the Homestead and Dawes Acts, the same day): {{PD-USGov}} goes,
//          and so does the page's gallery of pictures of the enrolled sheets, with the heading over it.
//          Since 1 January 2027 (the peace treaties of 1919 and 1920, a Part a page), four settings an entry switches on:
//          `headingStops`, true: each wiki heading ("== Article 27 ==") a paragraph of its own, closed by a stop as the
//          print closes it; an item of `more` may be { typed: '<file>' }, a Part the site does not give, typed in
//          bibliotheca/scripts/typed in the shape the layouts read and set in its place among the pages; `typedFirst`,
//          such a file set before the first page (the preamble and Part I); `typedTables`,
//          the file there of the work's tables as the print sets them (a blank line between two), each put where the page
//          has its own table, in the same order and number.
//   marxists  the book's words, page by page in the order web.pages lists them (each kept as cache/web-<slug>-<page>.html,
//          fetched one at a time, three seconds apart): the chapter's heading on two lines ("CHAPTER XX", its title), its
//          paragraphs, a line of a quotation or a signature set apart by a line break a paragraph of its own; the book's
//          footnotes, which the site sets at the end of the page, each after the paragraph that cites it, its number
//          "[n]" the site's (the print has asterisks); nothing of the site's: its headers, links, pictures and the notes
//          web.notesOut names (a transcriber's own), each with its mark. The site's " – " is the print's "—".
// A page whose shape is not the one expected stops the build.
//   govuk-pdf  (1 January 2027: the Executive Summary of the Report of the Iraq Inquiry) a born-digital PDF on GOV.UK, its text
//          taken from the PDF's own layer into bibliotheca/scripts/typed/<web.typed> and checked against it at every
//          build as an Act's typing is (next).
//   legislation-pdf  (24 December 2026: the Importation Act 1846) an Act of which legislation.gov.uk gives no text,
//          only the original print PDF of the Act as enacted, four scanned pages whose text layer is the scanner's OCR
//          (the duties' figures missing from it, the side notes run into the lines, "Bm An DOco'"). Its words are
//          typed from the PDF's page images into bibliotheca/scripts/typed/<web.typed> (committed: it is the text),
//          in the shape the shelf's layouts read (a paragraph a line, a blank line between two; a table's rows as lines,
//          its cells set apart by three spaces; the side notes, running heads, signatures and catchwords left out as
//          dress); web.pdf is the PDF, fetched once and kept as cache/web-<slug>.pdf. The build reads the PDF's text
//          layer with poppler's pdftotext (on the PATH, as paper.mjs's is) and aligns the typing with it word by word
//          (align.mjs, letters and figures only, case and ligatures aside); it prints how many of the typed words
//          stand in the layer in the same order, and every run on which the two differ, and stops when the share falls
//          under web.agree, so a slip of the typing shows beside what the scanner read.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { plain } from './wikisource.mjs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { align } from './align.mjs';

const TYPED = join(dirname(fileURLToPath(import.meta.url)), 'typed');

const UA = { 'User-Agent': 'PRP-Bibliotheca/1.0 (https://jdpi.pages.dev; bibliotheca/scripts/webtext.mjs)' };
const API = 'https://en.wikisource.org/w/api.php';
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', ntilde: 'ñ', eacute: 'é' };
export const decode = s => s.replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, k) => ENTITIES[k] ?? m);
const strip = s => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const paragraphs = s => s.split(/\n\s*\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** A table of the page as lines: each column as wide as its widest cell, three spaces between two. A note's mark in a
    cell (held as \u0004id\u0005 until it is numbered) is measured as the "[n]" it becomes. */
function tableLines(html) {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(c => strip(c[1])));
  const size = c => c.replace(/\u0004[^\u0005]+\u0005/g, '[n]').length;
  const width = rows.reduce((w, r) => r.map((c, i) => Math.max(w[i] || 0, size(c))), []);
  return rows.filter(r => r.some(Boolean)).map(r => r.map((c, i) => (i < r.length - 1 ? c + ' '.repeat(width[i] - size(c)) : c)).join('   ').trimEnd());
}

/** The plain text of a FRUS document page (see the header): `id` is the document's ("d475"). Returns { text, left }:
    left lists what was left out of the editors' (their corrections), for the build's report. */
export function frusText(html, id) {
  const a = html.indexOf(`<section class="tei-div tei-div3" id="${id}">`);
  if (a < 0) throw new Error(`FRUS: the page has no document ${id}`);
  const b = html.indexOf('<nav class="hsg-frus__pager"', a);
  let s = html.slice(a, b < 0 ? undefined : b);
  // The source's own footnotes (a sign, not a number), by their ids; then every list of notes goes.
  const own = new Map();
  const left = [];
  for (const m of s.matchAll(/<li id="([^"]+)" value="([^"]+)">\s*<span class="p-footnote">([\s\S]*?)<\/span>\s*<a class="footnote-backlink"/g)) {
    if (/^\d+[a-z]?$/.test(m[2])) continue; // (an editors' note inserted after another has a letter: Potsdam's "12a")
    const body = strip(m[3].replace(/<span class="tei-hi tei-hi1 document_italic">([\s\S]*?)<\/span>/g, '_$1_')
      .replace(/<dt>([\s\S]*?)<\/dt>\s*<dd>/g, ' $1 '));
    const mark = body.match(/\s*\[Footnote in the source\s+text\.(\s[^\]]*)?\]$/);
    if (!mark) throw new Error(`FRUS: the note ${m[1]} (${m[2]}) is not marked as the source text's`);
    if (mark[1] && !own.has(m[1])) left.push(`[${mark[1].trim()}]`);
    own.set(m[1], body.slice(0, mark.index));
  }
  s = s.replace(/<hr class="footnotes-divider">\s*<ol class="footnotes">[\s\S]*?<\/ol>/g, '');
  s = s.replace(/<a href="pg\d+"[^>]*>\[Page [^\]]+\]<\/a>/g, ' ')
    .replace(/<p class="tei-note[^"]*inline">[\s\S]*?<\/p>/g, '')
    .replace(/<h1 class="tei-head[^"]*">[\s\S]*?<\/h1>/g, '')
    .replace(/<sup class="footnote-ref"><a id="[^"]*" href="#([^"]+)">([^<]*)<\/a><\/sup>/g, (m, ref, sign) => {
      if (/^\d+[a-z]?$/.test(sign)) return '';
      if (!own.has(ref)) throw new Error(`FRUS: the mark ${sign} (${ref}) has no note of the source text`);
      return `\u0001${ref}\u0002`;
    })
    .replace(/\[<span class="tei-hi tei-hi1 document_italic">([^<]*)<\/span>\]/g, (m, x) => { left.push(`[${x}]`); return ''; })
    .replace(/<span class="tei-hi tei-hi1 document_small-caps">([^<]*)<\/span>/g, (m, x) => (x === x.toLowerCase() ? x.toUpperCase() : x))
    .replace(/<span class="tei-hi tei-hi1 document_italic">([\s\S]*?)<\/span>/g, '_$1_');
  const kept = [];
  s = s.replace(/<table[^>]*>[\s\S]*?<\/table>/g, t => `\n\n\u0003${kept.push(tableLines(t.replace(/\u0001([^\u0002]+)\u0002/g, '\u0004$1\u0005'))) - 1}\u0003\n\n`);
  s = s.replace(/<dt>([\s\S]*?)<\/dt>\s*<dd>/g, (m, label) => `\n\n${strip(label)} `)
    .replace(/<span class="tei-dateline/g, '\n\n<span class="tei-dateline')
    .replace(/<br[^>]*>/g, '\n\n')
    .replace(/<\/?(p|div|section|dd|dl|ul|ol|li)\b[^>]*>/g, '\n\n');
  s = decode(s.replace(/<[^>]+>/g, ''));
  // The notes: a mark [n], numbered through the document, and the note after the block that cites it.
  const out = [];
  let k = 0;
  for (const p of paragraphs(s)) {
    const held = p.match(/^\u0003(\d+)\u0003$/);
    const notes = [];
    const mark = (m, ref) => { notes.push(`[${++k}] ${own.get(ref)}`); return `[${k}]`; };
    if (held) out.push(kept[+held[1]].map(l => l.replace(/\s*\u0004([^\u0005]+)\u0005/g, (m, ref) => mark(m, ref))).join('\n'));
    else out.push(p.replace(/\s*\u0001([^\u0002]+)\u0002/g, mark));
    out.push(...notes);
  }
  if (k !== own.size) throw new Error(`FRUS: ${own.size} notes of the source text, ${k} marks found`);
  return { text: `${out.join('\n\n')}\n`, left };
}

/** An Act as enacted at legislation.gov.uk (its data.xml): the long title, then the Act's paragraphs (see the header). */
export function legislationText(xml) {
  const lt = xml.match(/<LongTitle>([\s\S]*?)<\/LongTitle>/), b = xml.indexOf('<Body'), e = xml.indexOf('</Body>');
  if (!lt || b < 0 || e < b) throw new Error('legislation.gov.uk: the Act has no long title or no body');
  const words = s => decode(s.replace(/<CommentaryRef[^>]*\/>/g, '').replace(/<[^>]+>/g, '')).replace(/(\w)\[([a-z]+)\](\w?)/g, '$1$2$3').replace(/\s+/g, ' ').trim();
  const out = [words(lt[1])];
  let number = null;
  const body = xml.slice(b, e).replace(/<Title>[\s\S]*?<\/Title>|<Title\/>/g, '');
  for (const m of body.matchAll(/<Pnumber[^>]*>([\s\S]*?)<\/Pnumber>|<Text>([\s\S]*?)<\/Text>/g)) {
    if (m[1] !== undefined) { number = words(m[1]); continue; }
    if (/^\s*<Emphasis>[^<]*<\/Emphasis>[\s.,;:]*$/.test(m[2])) continue; // a side note of the print
    const t = words(m[2]);
    if (!t) continue;
    out.push(number ? `${number}. ${t}` : t);
    number = null;
  }
  if (out.length < 2) throw new Error('legislation.gov.uk: the Act has no text');
  return { text: `${out.join('\n\n')}\n`, left: [] };
}

/** The transcript of a National Archives Milestone Documents page: the paragraphs under its "Transcript" heading. */
export function naraText(html) {
  const a = html.indexOf('<a id="transcript" name="transcript"></a>Transcript</h2>');
  if (a < 0) throw new Error('National Archives: the page has no transcript under its heading "Transcript"');
  const body = html.slice(a, html.indexOf('</div>', a));
  const ps = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map(m => strip(m[1].replace(/<\/?(em|i)>/g, '_').replace(/<br[^>]*>/g, ' '))).filter(x => x && x !== ' ');
  if (!ps.length) throw new Error('National Archives: the transcript has no paragraphs');
  return { text: `${ps.join('\n\n')}\n`, left: [] };
}

/** A Reagan Library speech page's text (see the header): its body's paragraphs up to the editors' note. */
export function reaganText(html) {
  const a = html.indexOf('<div class="field field--name-body', html.indexOf('<article class="node node--type-speech-record'));
  if (a < 0 || html.indexOf('<article class="node node--type-speech-record') < 0) throw new Error('Reagan Library: the page has no speech record');
  const body = html.slice(a, html.indexOf('</article>', a));
  const ps = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map(m => strip(m[1]).replace(/ ?\(Pg\. \d+\) ?/g, ' ').replace(/ +([,.;:])/g, '$1').trim()).filter(Boolean);
  const end = ps.findIndex(p => /^NOTE: /.test(p) || p === 'TOP');
  if (end < 2) throw new Error('Reagan Library: the speech has no editors\' note or "TOP" to end it');
  const left = ps.slice(0, end).join(' ').match(/\(Pg\.[^)]*\)/g);
  if (left) throw new Error(`Reagan Library: page numbers left in the text: ${left.join(' ')}`);
  return { text: `${ps.slice(0, end).join('\n\n')}\n`, left: [] };
}

/** A Wikisource page's text (see the header) from its wikitext. */
export function wikisourcePageText(wikitext, { marks = null, headingStops = false, tables = null } = {}) {
  let s = String(wikitext);
  if (marks) s = s.replace(new RegExp(marks.source, 'g'), ' ');
  // the templates round the text, each a balanced {{…}} (the header runs over lines)
  const drop = name => {
    for (let i; (i = s.search(new RegExp(`\\{\\{\\s*${name}\\b`, 'i'))) >= 0;) {
      let depth = 0, j = i;
      for (; j < s.length; j++) { if (s.startsWith('{{', j)) { depth++; j++; } else if (s.startsWith('}}', j)) { depth--; j++; if (!depth) break; } }
      s = s.slice(0, i) + s.slice(j + 1);
    }
  };
  for (const t of ['header', 'TextQuality', 'no scan', 'PD/US', 'PD-old', 'PD-US', 'PD-IrishGov', 'DEFAULTSORT', 'USSCcase2', 'USSCcase', 'CaseCaption', 'PD-USGov']) drop(t);
  // (a gallery of the page's pictures of the sheets, and a heading over it, is the page's, not the text: the Acts of Congress)
  s = s.replace(/^=+[^=\n]*=+[ \t]*\n\s*(?=<gallery)/gm, '').replace(/<gallery\b[^>]*>[\s\S]*?<\/gallery>/g, '');
  s = s.replace(/<\/?(?:div|blockquote)\b[^>]*>/g, '\n\n');
  // a table: its rows ("|-") of cells ("|…"), held aside until the paragraphs are made
  const kept = [];
  const keep = rows => {
    const width = rows.reduce((w, r) => r.map((c, i) => Math.max(w[i] || 0, c.length)), []);
    kept.push(rows.filter(r => r.length).map(r => r.map((c, i) => (i < r.length - 1 ? c.padEnd(width[i]) : c)).join('   ').trimEnd()).join('\n'));
    return `\n\n\u0003${kept.length - 1}\u0003\n\n`;
  };
  s = s.replace(/^:*\{\|[^\n]*\n([\s\S]*?)\n\|\}[^\n]*$/gm, (m, body) => {
    const rows = [];
    for (const l of body.split('\n')) { if (/^\|-/.test(l)) rows.push([]); else if (/^\|/.test(l)) (rows.at(-1) || rows[rows.push([]) - 1]).push(decode(plain(l.slice(1))).trim()); }
    if (tables) { // (`typedTables`: the print's own table in the place of the page's)
      if (!tables.length) throw new Error('Wikisource: the pages have more tables than `typedTables` holds');
      kept.push(tables.shift());
      return `\n\n\u0003${kept.length - 1}\u0003\n\n`;
    }
    return keep(rows);
  });
  if (headingStops) s = s.replace(/^(={2,})[ \t]*([^\n]*?)[ \t]*\1[ \t]*$/gm, (m, e, h) => `\n\n${h.replace(/\.$/, '')}.\n\n`);
  // a run of lines each an {{rh|…}} (see the header): a table of their rows, the empty places left out
  s = s.replace(/(?:^\{\{rh\|[^{}\n]*\}\}[ \t]*\n(?:[ \t]*\n)*)+/gm, run => keep(run.split('\n').filter(l => l.trim())
    .map(l => l.trim().slice(5, -2).split('|').map(c => decode(plain(c)).trim()).filter(Boolean))));
  // an {{rh|…}} within a line: its words; a brace drawn as a bold sign stays a brace (held from the templates' reading)
  s = s.replace(/'''\}'''/g, '\u0008').replace(/\{\{rh\|([^{}\n]*)\}\}/g, (m, inner) => inner.split('|').map(c => c.trim()).filter(Boolean).join('   '));
  s = s.replace(/\[\[(?:Category|[a-z]{2}):[^\]]*\]\]/g, '').replace(/<\/?dl>/g, '\n\n').replace(/^:+\s*/gm, '\n\n');
  // (the page writes some characters as HTML entities, "&quot;": they are read before the templates are)
  const text = paragraphs(decode(plain(decode(s)))).map(p => p.replace(/^\u0003(\d+)\u0003$/, (m, k) => kept[+k]).replace(/\u0008/g, '}')).join('\n\n');
  if (!text) throw new Error('Wikisource: the page has no text');
  return { text: `${text}\n`, left: [] };
}

/** One page of a book at the Marxists Internet Archive (see the header); notesOut, the numbers of this page's notes that
    are the transcriber's own. */
export function marxistsText(html, { notesOut = [] } = {}) {
  const head = html.match(/<h1>([\s\S]*?)<\/h1>/);
  const end = html.search(/<h4><a href=/);
  if (!head || end < 0) throw new Error('Marxists Internet Archive: the page has no heading, or no line of links after its text');
  const clean = s => strip(s).replace(/\s*[–―]\s*/g, '—').replace(/ ?(\[\d+\])/g, '$1');
  const at = html.indexOf(head[0]) + head[0].length;
  const body = html.slice(at, end).replace(/<em>\s*<\/em>/g, '');
  const cut = body.search(/<h3>Notes?<\/h3>/);
  const main = cut < 0 ? body : body.slice(0, cut);
  const notes = new Map();
  if (cut >= 0) for (const m of body.slice(cut).matchAll(/<p class="endnote"><a id="n(\d+)"[^>]*>\d+\.<\/a>([\s\S]*?)<\/p>/g)) notes.set(+m[1], clean(m[2]));
  const heading = strip(head[1].replace(/<br\s*\/?>/g, ' ')).replace(/^(CHAPTER [IVXL]+)\s*/, '$1\n\n');
  const out = [heading], used = new Set();
  for (const m of main.matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const text = m[2].replace(/<span class="note"><a id="f(\d+)"[^>]*>\[\d+\]<\/a><\/span>/g, (x, n) => (notesOut.includes(+n) ? '' : `[${n}]`));
    const parts = text.split(/<br\s*\/?>/).map(clean).filter(Boolean);
    for (const p of parts) {
      out.push(p);
      for (const c of p.matchAll(/\[(\d+)\]/g)) { const n = +c[1]; if (!notes.has(n)) throw new Error(`note [${n}] is cited and is not on the page`); used.add(n); out.push(`[${n}] ${notes.get(n)}`); }
    }
  }
  const left = main.replace(/<(p|li)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '').trim();
  if (left) throw new Error(`Marxists Internet Archive: text outside the paragraphs: ${left.slice(0, 120)}`);
  for (const n of notes.keys()) if (!used.has(n) && !notesOut.includes(n)) throw new Error(`note ${n} is on the page and is not cited`);
  return out.join('\n\n');
}

/** The page as it came, from the cache or the site. */
async function fetched(web, file, refresh) {
  if (!refresh && existsSync(file)) return readFileSync(file, 'utf8');
  if (web.site === 'wikisource') {
    const read = async ({ title, revision }) => {
      const body = new URLSearchParams({ action: 'query', prop: 'revisions', revids: String(revision), rvprop: 'ids|content', rvslots: 'main', format: 'json', formatversion: '2' });
      const r = await fetch(API, { method: 'POST', headers: UA, body, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`Wikisource: HTTP ${r.status}`);
      const page = (await r.json()).query?.pages?.[0];
      if (page?.title !== title || page.revisions?.[0]?.revid !== revision) throw new Error(`Wikisource: revision ${revision} is not of "${title}"`);
      return { title, revision, text: page.revisions[0].slots.main.content };
    };
    const first = await read(web), more = [];
    for (const p of (web.more || []).filter(x => !x.typed)) { await new Promise(r => setTimeout(r, 1000)); more.push(await read(p)); }
    writeFileSync(file, JSON.stringify({ ...first, ...(more.length ? { more } : {}) }));
    return readFileSync(file, 'utf8');
  }
  const url = web.site === 'legislation' ? `${web.url}/data.xml` : web.url; // (the Act's XML, not the page round it)
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const html = await r.text();
  writeFileSync(file, html);
  return html;
}

export function textOf(web, raw) {
  if (web.site === 'frus') return frusText(raw, web.document);
  if (web.site === 'nara') return naraText(raw);
  if (web.site === 'reagan') return reaganText(raw);
  if (web.site === 'wikisource') {
    const page = JSON.parse(raw), more = page.more || [];
    // (the pages kept must be the entry's, first and after it, each at its revision)
    const list = [...(web.typedFirst ? [{ typed: web.typedFirst }] : []), { title: web.title, revision: web.revision }, ...(web.more || [])], want = list.filter(w => !w.typed);
    const got = [page, ...more];
    if (got.length !== want.length || want.some((w, i) => got[i].title !== w.title || got[i].revision !== w.revision)) throw new Error('Wikisource: the pages kept are not the entry’s (read them again: --refresh)');
    const typed = name => readFileSync(join(TYPED, name), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    const tables = web.typedTables ? typed(web.typedTables).split(/\n\s*\n/) : null;
    const texts = list.map(w => (w.typed ? typed(w.typed) : wikisourcePageText(got.shift().text, { marks: web.marks, headingStops: web.headingStops, tables }).text.trim()));
    if (tables?.length) throw new Error(`Wikisource: ${tables.length} of the tables of ${web.typedTables} have no table on the pages`);
    return { text: `${texts.join('\n\n')}\n`, left: [] };
  }
  if (web.site === 'legislation') return legislationText(raw);
  throw new Error(`web.site "${web.site}" is not one this reader knows (frus, nara, reagan, wikisource, legislation)`);
}

/** An Act's text typed from legislation.gov.uk's original print PDF, checked against the PDF's own text layer. */
async function typedActText(web, pdf, refresh) {
  if (refresh || !existsSync(pdf)) {
    const r = await fetch(web.pdf, { headers: UA, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`${web.pdf}: HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error(`${web.pdf}: the response is not a PDF`);
    writeFileSync(pdf, buf);
  }
  const typed = readFileSync(join(TYPED, web.typed), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const layer = execFileSync(process.env.PDFTOTEXT || 'pdftotext', ['-enc', 'UTF-8', pdf, '-'], { encoding: 'utf8', maxBuffer: 1 << 24 });
  const words = s => s.toLowerCase().replace(/æ/g, 'ae').replace(/½/g, ' 1 2').split(/[^a-z0-9]+/).filter(Boolean);
  const a = words(typed), b = words(layer);
  const ops = align(a, b);
  const same = ops.filter(o => o.op === 'eq').reduce((n, o) => n + o.i1 - o.i0, 0);
  console.log(`the typing has ${a.length} words; ${same} (${(100 * same / a.length).toFixed(1)}%) stand in the PDF's text layer in the same order; where they differ (typed | layer):`);
  for (const o of ops.filter(x => x.op === 'sub')) console.log(`  ${a.slice(o.i0, o.i1).join(' ') || '—'} | ${b.slice(o.j0, o.j1).join(' ') || '—'}`);
  if (same / a.length < web.agree) throw new Error(`the typing of ${web.typed} agrees with the PDF's text layer on fewer than ${100 * web.agree}% of its words`);
  return `${typed.trim()}\n`;
}

// A work of several FRUS documents (23 December 2026: the Yalta Conference's final documents, FRUS 1945, Malta and Yalta,
// documents 500 to 503): web.documents lists them in the book's order, [{ document, url }], each kept as
// cache/web-<slug>-<document>.html, and the text is theirs one after another.
export async function sourceOf(entry, file, { refresh = false } = {}) {
  if (entry.web.documents) {
    const texts = [], all = [];
    for (const d of entry.web.documents) {
      const raw = await fetched({ ...entry.web, ...d }, file.replace(/\.txt$/, `-${d.document}.html`), refresh);
      const { text, left } = frusText(raw, d.document);
      texts.push(text.trim());
      all.push(...left);
    }
    if (all.length) console.log(`left out, the editors' corrections in italic between brackets: ${all.join(' ')}`);
    writeFileSync(file, `${texts.join('\n\n')}\n`);
    return readFileSync(file, 'utf8');
  }
  if (entry.web.site === 'marxists') {
    const texts = [];
    for (const { page, notesOut } of entry.web.pages) {
      const kept = file.replace(/\.txt$/, `-${page}.html`);
      if (refresh || !existsSync(kept)) await new Promise(r => setTimeout(r, 3000));
      const raw = await fetched({ ...entry.web, url: new URL(`${page}.htm`, entry.web.url).href }, kept, refresh);
      try { texts.push(marxistsText(raw, { notesOut })); } catch (e) { throw new Error(`${page}: ${e.message}`); }
    }
    writeFileSync(file, `${texts.join('\n\n')}\n`);
    return readFileSync(file, 'utf8');
  }
  if (entry.web.site === 'legislation-pdf' || entry.web.site === 'govuk-pdf') {
    const text = await typedActText(entry.web, file.replace(/\.txt$/, '.pdf'), refresh);
    writeFileSync(file, text);
    return text;
  }
  const raw = await fetched(entry.web, file.replace(/\.txt$/, entry.web.site === 'wikisource' ? '.json' : '.html'), refresh);
  const { text, left } = textOf(entry.web, raw);
  if (left.length) console.log(`left out, the editors' corrections in italic between brackets: ${left.join(' ')}`);
  writeFileSync(file, text);
  return text;
}
