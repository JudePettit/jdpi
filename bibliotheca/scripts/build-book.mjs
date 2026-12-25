// Builds one book of the Bibliotheca shelf (shelf.mjs) from its Project Gutenberg plain-text file, or for a book the
// shelf has from a scan (an entry with `scan`: no Gutenberg edition exists) from the text scan-text.mjs made of the
// scan's OCR, checked against the other readings the entry names (cache/<scan id>.txt), or for one Wikisource has (an
// entry with `wikisource`) from the text wikisource.mjs makes of its pages (cache/ws-<slug>.txt), or for a paper under an
// open licence (an entry with `paper`, the Papers shelf, 18 December 2026) from its publisher's page or PDF, whose
// chapters paper.mjs gives directly (cache/pa-<slug>.html or .pdf; no layout), or for a work that stands whole on one web
// page (an entry with `web`: a document of Foreign Relations of the United States, a National Archives transcript, a
// Wikisource page with no scan; step 8d, 18 December 2026) from the text webtext.mjs makes of the page (cache/web-<slug>.txt):
//   1. checks the rights finding (both US and UK must be "pd", and the dates must bear it out; or, for a paper, the
//      open licence as read, with its attribution: shelf.mjs checkRights, licenceReasons), else stops;
//   2. downloads the UTF-8 text (kept in scripts/cache/, which is not committed) unless --source gives a local file;
//   3. cuts the Gutenberg header, footer and licence, splits chapters and paragraphs, sets the typography (text.mjs,
//      and splitWork below for the books text.mjs's one level of chapters does not fit);
//   4. tags every paragraph with the Master Index's terms (tag-terms.mjs) and prints the tagging report;
//   5. writes bibliotheca/data/books/<slug>.json and the shelf index bibliotheca/data/index.json.
//   node bibliotheca/scripts/build-book.mjs <slug> [--refresh] [--source <file>] [--no-tag]
//     --refresh   download the text again even though the cache has it
//     --source    read the Gutenberg file from this path instead of downloading
//     --no-tag    write the book with no terms (the tagger runs later: tag-terms.mjs <slug>)
//
// The data contract, shared by every Bibliotheca script and page:
//   bibliotheca/data/books/<slug>.json = {
//     slug, title,
//     shelf: "books" | "articles" | "papers" | "antiquity",  the reader's shelf the text stands on (order step 5,
//                                               BI-32; bibliotheca/lib/marks.js SHELVES): the shelf entry's own, else
//                                               "books" (shelf.mjs shelfFor), written by this builder and by
//                                               build-translated.mjs, and copied to the index row
//     context?: { kind, decided, describedAs?, lawChecked }, the context mark "!" (the marks design (c); marks.js
//                                               contextProblems gives its shape); on the two race-theory books of
//                                               18 December 2026 alone
//     positions?: [ { value, sourceValue?, when, year, by: "source" | "vm-course", source } ], positionNone?, the
//                                               work's positions (the marks design (d); marks.js positionProblems):
//                                               the books added since 16 December 2026 have one or the other
//     author: { name, qid, born, died },
//     translator: { name, died } | null,        died null: the death date was not found (rights.unknown says so)
//     editors?: [ { name, died, role } ],      others whose words the edition carries (an editor's notes, a preface)
//     set?: { slug, title, volume, volumes },  one volume of a work the shelf has in several (The Decline and Fall)
//     work: { qid, written, published },      the work itself (published is the year the era rule uses)
//     era: [from, to],                          the years the book is about, for the screens that take a period
//     edition: { source, id, url, published, licence },
//     rights: { us, uk, basis, checked, unknown? },  unknown: [{ name, searched, checked, decision }], a person whose
//                                               death date a reasonable search did not find (shelf.mjs, checkRights);
//                                               a paper's instead: { licence: { name, version, url, statement, page, read,
//                                               also? }, attribution: { authors, title, journal, citation, year, doi,
//                                               copyright, licence, changes }, basis, checked } (no us, uk or eu)
//     generated,
//     chapters: [ { n, heading, title, part?, words, paragraphs: [ { id, kind, note?, text, terms: [ { s, e, qid, label } ],
//       by?, model?, made?, from?, reviewedBy?, reviewer? } ] } ]
//   }
//   as every script and page reads it (shelf.mjs readBook; bibliotheca/lib/terms.js expandBook). The file stores the
//   terms in a smaller form (since December 2026; lib/terms.js, written by shelf.mjs bookJson): the head has
//   entities: [[qid, label], …] (each entity once, in order of first appearance) just before chapters, and a paragraph
//   with terms has t: [s, e, k, …] (k the entity's place in the table) after its text in place of terms; a paragraph
//   with none has neither.
//   by (the marks design (a)): absent for the book's own text; "ai" for a paragraph or note an AI model wrote for VM,
//   with model ("Claude"), made (ISO date), from (optional), reviewedBy ("none" or "person") and reviewer ({ name,
//   date }, only with "person"), which the reader marks "Written by AI"; "rules" for one a script filled in from data
//   (no mark): the papers' lines where a figure or a quotation credited to another is not reproduced (paper.mjs), and no
//   other paragraph of today's shelf.
//   where n is the chapter's number, unique in the book and rising in reading order: the book's own chapter number when
//   it numbers its chapters once through (The Prince, Thucydides, Darwin, Gibbon across his six volumes), what comes
//   before chapter 1 being chapter 0 (several pieces there share it, each under a heading paragraph of its own); and
//   book × 100 + chapter when the chapters are numbered within books (Smith, Clausewitz: Book II, Chapter III is 203,
//   Book II's own introduction 200, the pieces before Book I 0, 1, 2 …). part is the book a chapter belongs to,
//   { n, heading: 'Book II', title }; heading names both ('Book II, Chapter III'). kind is 'para', 'note' (a footnote,
//   numbered by `note`; its text starts "[n] " and the paragraph that cites it carries the same "[n]") or 'verse'
//   (lines kept, separated by "\n": verse, and the tables of figures that are set in lines, which keep the spaces of
//   their columns too, the first line any indent of its own), and s/e are JavaScript string offsets into text
//   (text.slice(s, e) is the matched term; label is the entity's name).
//   bibliotheca/data/index.json = { generated, books: [ { slug, title, shelf, author, translator, translatorKind?, year,
//   era, words, chapters, paragraphs, terms, generated, set?, context?, positions?, positionNone?, authorPosition? } ] }
//   (author and translator are names; year is the work's; translatorKind "ai" only for a book Claude translated, whose
//   words are those of its "para" paragraphs; context, positions and positionNone the book's own; authorPosition, the
//   author's position as the lake gives it, is on no row today).
//
// A book Claude translated (translated.mjs; build-translated.mjs builds it, translatedRecord below checks its shape)
// has format "vm-translated/1" and a second shape (order step 4, the marks design of 4 December 2026):
//   bibliotheca/data/books/<slug>.json = {
//     format, slug, title, shelf, context?, positions?, positionNone?, titleOriginal, titleEnglishFull?, titleTransliteration?,
//     author: { name, qid, born, died, role, … } (an object always), attribution (null, or a name when no author),
//     translator: { name: "Claude", kind: "ai", model, died: null, made, reviewedBy: "ai" },
//     sourceTranslator?: { name, language, died, finished, confidence, source } (the translator of the source text),
//     editors: [ { name, died, diedSource?, role, … } ], work: { qid, written, published, … }, era, eraSource, dateText,
//     language: { original: [ { name, short?, code } ], scholarOf, english }, original: { madeBy, marks, checked },
//       (short: the language's short name where its name says more, "Classical Chinese" for "Classical Chinese,
//       traditional characters, unpunctuated as printed": the rights line names the original by it),
//     edition: { citation, source, url, … }, apparatus: [ … ], selection: { parts, text } | null,
//     marksUsed: [ kind … ] (marks.js MARK_KINDS order), brackets: { kind, by, … } | null,
//     refScheme: { form, edition, year, yearNote?, parts: [ { level, by, name } ], key },
//     rights: { …, english: null | { licence, url, decided }, notCarried?: [ { name, decided, why } ] }, pictures?,
//     manuscript?, speakers?, intro, introSources, originalKey?, labelFacts, labelCheck: { phrases },
//     counts: { paragraphs, signs: { english, persian, persianTables }, source }, parts: { dir, chapters: [ n … ] }, generated,
//     chapters: [ { n, key, heading, title, titleOriginal?, lang, words, pages?: [ { n, seg, leafLabel } ],
//       paragraphs: [ { id, kind: para | row | note | gap, text, terms, ref, speaker?, page?, seg?, lines?, pointerFirst?, cause? } ] } ]
//   }
//   bibliotheca/data/parts/<slug>/cNN.json = { slug, chapter, lang, dir, marks, originals?: { id: text },
//     notes?: { id: [ note ] }, extras?: { id: { … } }, glossary?, voices?, source?, pages?: [ { n, seg, leafLabel,
//     leafMark, canvas, persian, table, picture?, margins?, catchword?, notes?, … } ] } (NN: the chapter's n, two digits)
//   where words count the "para" paragraphs only, ids are c<NN>-<p|r|n|g><k> with one counter k per chapter (the
//   Edict keeps its own), ref is the passage's reference by refScheme, and the English is the book's, sign for sign.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CACHE, shelfEntry, checkRights, writeBook, writeIndex, bookPath, ROOT, MAX_BYTES, englishLicenceOk, shelfFor } from './shelf.mjs';
import { SHELF_IDS, contextProblems, positionProblems } from '../lib/marks.js';
import { stripBoilerplate, splitChapters, normalise, roman, caseCounts } from './text.mjs';
import { bookLake, shelfEntities, buildAliasIndex, tagBook, report, unappliedPlaces } from './tag-terms.mjs';
import { sourceOf as wikisourceText, wikisourceUrl } from './wikisource.mjs';
import { fetchPaper, chaptersOf, paperFile } from './paper.mjs';
import { sourceOf as webText } from './webtext.mjs';
import { wordCount } from '../../kino/lib/text.js';

const UA = { 'User-Agent': 'PRP-Bibliotheca/1.0 (https://jdpi.pages.dev; bibliotheca/scripts/build-book.mjs)', Accept: 'text/plain' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** The Gutenberg plain-text file (UTF-8) for a shelf entry, from the cache, a local file or gutenberg.org. The file
    is checked for its START marker before it is cached, so a maintenance page or an error body is never kept. */
export const sourceFile = entry => entry.paper ? paperFile(CACHE, entry) : join(CACHE, entry.scan ? `${entry.scan.id}.txt` : entry.wikisource ? `ws-${entry.slug}.txt` : entry.web ? `web-${entry.slug}.txt` : `pg${entry.gutenberg}.txt`);
export async function sourceText(entry, { refresh = false, source = null } = {}) {
  if (source) return readFileSync(resolve(source), 'utf8');
  mkdirSync(CACHE, { recursive: true });
  const cached = sourceFile(entry);
  if (entry.scan) {
    if (refresh || !existsSync(cached)) throw new Error(`${cached} is made from the scan by scan-text.mjs: node bibliotheca/scripts/scan-text.mjs ${entry.slug}`);
    return readFileSync(cached, 'utf8');
  }
  if (entry.wikisource) return wikisourceText(entry, cached, { refresh }); // made afresh from the pages it keeps
  if (entry.web) return webText(entry, cached, { refresh }); // made afresh from the page it keeps
  if (!refresh && existsSync(cached)) return readFileSync(cached, 'utf8');
  const url = `https://www.gutenberg.org/cache/epub/${entry.gutenberg}/pg${entry.gutenberg}.txt`;
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const text = await r.text();
      if (!/\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG EBOOK/.test(text)) throw new Error('the response is not a Gutenberg plain-text file');
      writeFileSync(cached, text);
      console.log(`downloaded ${url} (${text.length.toLocaleString('en-GB')} characters) to ${cached}`);
      return text;
    } catch (e) {
      if (attempt >= 4) throw new Error(`could not fetch ${url}: ${e.message}`);
      await sleep(2000 * attempt);
    }
  }
}
/** The book's text from its source file: a Gutenberg file without its header, footer and licence (text.mjs), a text
    made from a scan or from Wikisource's pages as it is (it has no boilerplate), line endings "\n". */
export const bookText = (entry, raw) => (entry.scan || entry.wikisource || entry.web ? String(raw).replace(/^﻿/, '').replace(/\r\n?/g, '\n') : stripBoilerplate(raw));

/* ---------- the layouts text.mjs's splitChapters does not cover ----------
   splitChapters reads a book of one level of chapters set flush left, the Prince's shape. The other books of the shelf
   need more, and their layouts (shelf.mjs) say so with these keys; a layout whose `chapter` is an object is read here.
     fix       [[find, replace, count = 1], …]: exact corrections made to the stripped text first, each explained in the
               shelf (a heading misnumbered in the file, two blocks of one title); a find that does not occur `count`
               times stops the build, so a changed source file fails loudly
     start     the book's first line, a regexp tested on each line as it is (indentation and all), or { line, nth } for
               its nth match (when a contents list repeats it); what comes before is the title page and the contents
     skip      [{ from, to }]: the lines from one matching `from` up to the next matching `to` (not included) are not
               the book: a contents list, a half-title, the Gutenberg's own notes between the front matter and the text
     end       the first line after the book (a glossary, an index, "THE END"); nothing from it on is kept
     part      { heading, label: 'Book', title: 'line' | 'block' | 'none', count }: the books a work is divided into;
               heading is a regexp for the line that opens one, its first group the numeral, its second (with 'line')
               the title; 'block' takes the title from the rest of the heading's lines, 'next' from the next block
     whole     { heading, label: 'Part', title: 'next' }: a division above the parts (step 8e, 18 December 2026: Le Bon's
               Psychology of Revolution, three Parts of Books of chapters): a part inside it is numbered whole × 10 + its
               own number ("Part II, Book III" is 23, so its Chapter I is 2301) and its heading names both; a whole
               with no parts of its own (Le Bon's Part III) is its chapters' part, numbered whole × 10 (30, Chapter I 3001);
               title 'block' takes the title from the rest of the heading's lines, as a part's may; with case 'text'
               (whole or part) a title in mixed capitals is set in sentence case as a chapter's is (Smith's
               "Of the PROPRIETY of ACTION", the Dublin edition of 1777's small capitals: step 8, 24 December 2026)
     chapter  { heading, title: 'line' | 'block' | 'next', within, continued, first, count, case }: heading as above;
               'next' takes the title from the next block (Thucydides, and Gibbon's long titles after the short ones), and with
               titleMore, a regexp, the block after it too when its first line matches (The Federalist's "(Other
               Defects of the Present Confederation)" under "The Same Subject Continued");
               within: the chapters are numbered within each part (n = part × 100 + chapter); continued: a regexp for
               a heading block that only carries the chapter on (the Gutenberg Gibbon cuts every chapter into "Part I",
               "Part II" …, which are no divisions of Gibbon's: its first group is the part's numeral, and any part after
               the first joins the chapter before); first and count: the numbers the chapters run through (checked);
               missing: [n, …], numbers the work itself passes over (the Potsdam Protocol as signed has no section V);
               case 'text' sets a title printed in Title Case in sentence case too (a title in capitals always is);
               base: added to the chapters' numbers (100: chapter I is n = 101), when more than one section comes
               before them (Sorel's two introductions are 1 and 2);
               star: true, a heading line with an asterisk ("CHAPTER V*.", "CHAPTER VIII.*") is a second chapter of the
               number before it, as the first edition of Ricardo's Principles (1817) numbers two of its chapters twice
               and its contents list marks them "V*." and "VIII*." (step 8, 24 December 2026): every chapter's n is then
               its number × 10 and the starred one's that and 1 (Chapter V is 50, Chapter V* 51), its heading
               "Chapter V*"; the run of numbers is checked without the starred ones, and count counts them all;
               label: what the book calls its divisions, 'Chapter' unless it says otherwise (the Communist Manifesto's
               four are sections: "Section I");
               titles: { number: title }, the chapters' titles in the work's own words from elsewhere in it (the Long
               Telegram's list of its five parts), where its heading line is a sentence of the text, not a title; with
               keep: true that heading line stays, the chapter's first paragraph; with within, a title is looked up by
               the chapter's n (part × 100 + chapter), and a chapter the list does not name takes its title as `title`
               says (Democracy in America's volume II, three titles whose Title Case the text's usage cannot settle:
               "United In America", "Less Stable"), and with title 'next' the block it would have come from goes
     sections  [{ heading, n, title, part, after, keep }]: pieces kept as chapters of their own (an introduction, a preface, a
               memoir) before the first chapter; with part: true one that follows a part's chapters (Smith's appendix to
               Book IV, n = 499: book × 100 + 99), its heading naming the part; with after: true one that follows the
               last chapter and belongs to no part (Böhm-Bawerk's Conclusion, n = 800, after Book VII); with keep: true
               the line that opens it is the text's own, not a heading, and stays its first paragraph (an address's
               salutation, where the address is the one chapter)
     then      { heading, numbering, base, titles, count }: a second run of numbered chapters after the first's (step 8,
               20 December 2026: the Bill of Rights' "Article the first" to "Article the twelfth" after the
               Constitution's Articles I to VII), numbered base + its own number (numbering 'ordinal': first to
               twentieth), its heading the line itself and its title titles[number] or that line; checked to run from 1
     front     { title, pieces: [{ heading, title }] }: the pieces before chapter 1 of a book numbered once through, which
               share chapter 0 (`title`), each opening with its title as a paragraph of its own; text before the first
               of them (an epigraph) opens chapter 0 too
     intro     { title, drop, alone }: text between a part's heading and its first chapter is the part's own introduction, kept
               as chapter part × 100; a block matching `drop` (its "INTRODUCTION." label) gives way to the title; with
               alone: true, a part that has no chapters, all its text this one piece, takes the part's title instead
               (Smith's Theory of Moral Sentiments, Part VI, Sections I and IV: step 8, 24 December 2026)
     notes     'bracket' (a block opening "[n]", its mark "[n]" already in the text: Marriott, Darwin), 'return'
               (Gibbon: a block "12 (return) [ … ]" or "12a (return) [ … ]", which may run over several blocks to its
               closing bracket, with its label, "12" or "12a", standing in the text it annotates) or 'star' (Clausewitz: a block "(*) …", the mark "(*)" in the
               text; "(**)" for a second) or 'letter' (the Communist Manifesto: Engels's notes "(a) …", "(b) …" set
               together at the end of each section, the mark "(a)" against its word anywhere in the section): each
               becomes a 'note' numbered "[n] …", and its mark in the paragraph before it becomes "[n]" too; notes are
               numbered by the edition (Gibbon), or 1, 2 … through each chapter (a letter by its place, a = 1); a
               letter note is set after the paragraph that cites it, as the others stand, and one on a heading first.
               'end' (Mill, Keynes, Proudhon): notes "[n] …" listed under a line "FOOTNOTES:" at the end of a chapter, or
               of the whole book, numbered through it, their marks "[n]" already in the text: each is set after the
               paragraph that cites it (placeEndNotes; with notesInNotes: true, one only another note cites goes after
               that note, Ricardo's), a block of the list with no "[n]" going on with the note
               before it, and a table inside a note keeping its lines as a block of its own, the note's "[n] …" again
               after it; a list's note may be "[Footnote n: … ]" too; a block "[n] …" outside such a list is a note
               where it stands, as in 'bracket';
               or 'end-list' (Burke, The Federalist, Sorel): the notes stand together, "[n] …", at the end of each chapter or,
               with `notesFrom` (the line that heads them: "FOOTNOTES:"), at the end of the book, each running over
               blocks up to the next "[n]" (verse in one keeps its lines, a table is a block of its own); each is set
               after the paragraph that cites it and numbered 1, 2 … through the chapter; one no paragraph cites, or a
               mark with no note, stops the build;
               or 'label' (Smith's Theory of Moral Sentiments, as the Gutenberg file of the Dublin edition of 1777 sets
               its notes: step 8, 24 December 2026): a block "Footnote 12:" alone opens note 12, the blocks indented under
               it are its text (a paragraph each, on lines of their own), and it is set after the last paragraph before
               it whose mark "[12]" cites it, the edition's own numbering through the book kept;
               or 'lettered' (Tocqueville's Democracy in America as the Gutenberg files of Reeve's translation set it: step
               8, 24 December 2026): a mark "*a" in the text (a letter or two; "**" for the note labelled "*"), and its
               note a block opening on a line with the label alone, "a", and then "[ … ]", or a "[Footnote a: … ]", which
               may run over blocks to its closing bracket, follow another note in one block, or close the paragraph that
               cites it; each note becomes a 'note' "[n] …" where it stands, numbered 1, 2 … through each chapter (the
               letters begin again at each part the file cuts a chapter into), its mark in the last paragraph before it
               that has one becoming "[n]" (letteredNotes)
     later     { keep }: with notes 'lettered', every bracket inside a note or in the text is a later hand's insertion
               (the notes a reviser added to the translation, and the figures of later censuses inside the author's
               notes): one whose words match `keep` stays as it is, any other is left out with the space before it, and
               a note that was nothing else goes with its mark
     starNotes true: a file that marks its notes "(*12)" and sets them together at its end, each "(*12) …", under a line
               `notesFrom` names, all of them indented alike (Grant's Personal Memoirs: step 8, 25 December 2026): the
               marks become the "[12]" that notes 'end-list' reads, set against the word before them, and the notes lose
               their common margin; a row with a ditto mark in it (a list, not a table of figures) keeps one space
               between its words, and the mark is set ”
     indent    the text's own left margin, so a file with every line indented (Smith, Gibbon) is not all verse
     verse     false: no block is verse by its indentation (Gibbon's and Darwin's indents are quotations and asides
               rewrapped as prose); otherwise a block with a line indented four spaces past the margin keeps its lines
     keep      [regexp]: blocks whose first line matches keep their lines (verse set flush left)
     tables    true: a block of three lines or more, most with a gap of three spaces inside them, is a table of figures
               and keeps its lines (as 'verse', the contract's only kind with lines) and its columns: the spaces inside
               each line, less the indent the lines share, so a figure stays under its £, s or d (the page sets a verse
               block with a run of spaces in a fixed-width face, as a table); 'rows': any block with such a gap in
               half its lines or more is a table, however short, even of one row (a text made from a scan, whose
               paragraphs never have a run of spaces: scan-text.mjs sets only a table's cells apart so; Carey's last
               distribution in Capital and Interest is a table of one row); 'gaps': any block with such a gap in any line (the
               Treaty of Versailles: a text wikisource.mjs made, whose tables have rows folded over several lines)
     lower, proper  words a title set in sentence case has in lower case, or with a capital, whatever the text's
               usage says (a verb the past-tense text never has: Gibbon's "The Germans Overrun Gaul")
     stops     true: a full stop begins a phrase in a title in Title Case too, as it does in one in capitals (the
               Discourses' "…has constant need of new Ordinances. Of the services in respect of which…", III.49)
     drop     [regexp]: blocks that are not the book's text and are left out (the Gutenberg's links to pictures of
               its own choosing, "[See The Pantheon …]")
   Titles: a title set in capitals (and with case 'text' one in Title Case) is set in sentence case, each word cased as
   the book's own text has it in mid-sentence ("Of the discouragement of agriculture in the ancient state of Europe,
   after the fall of the Roman empire"), with a capital after a dash or a full stop (Gibbon's titles are lists:
   "The death of Severus.—Tyranny of Caracalla"); a trailing full stop goes. Typography is text.mjs's (normalise). */
const pad = n => String(n).padStart(2, '0');
const PREFIX = { para: 'p', note: 'n', verse: 'v' };
const indentOf = l => l.match(/^ */)[0].length;
// numbering 'words': a heading that numbers in words ("Section One", Belloc's Servile State), One to Twenty; the chapter's
// heading gives the number in Roman numerals, as the book's own contents list does ("Section I"), and as the reader's
// contents line counts numbered pieces (bibliotheca/neo/app.js, contentsLine).
const ROMANS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
const WORDS =['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
  'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const numeral = (s, numbering = 'roman') => {
  if (numbering === 'arabic') return +s;
  if (numbering !== 'words') return roman(String(s).toUpperCase());
  const n = WORDS.indexOf(String(s).toLowerCase()) + 1;
  if (!n) throw new Error(`"${s}" is not a number in words from one to twenty`);
  return n;
};
// numbering 'ordinal': a heading that numbers by an ordinal in words ("Article the third", the Bill of Rights), first to
// twentieth (layout `then`).
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth',
  'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];
const ordinal = s => { const n = ORDINALS.indexOf(String(s).toLowerCase()) + 1; if (!n) throw new Error(`"${s}" is not an ordinal in words from first to twentieth`); return n; };
const ROMAN = /^(?=[MDCLXVI])M*(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$/;

// caseCounts (how often each word stands capitalised and in lower case in mid-sentence) lives in text.mjs, since the
// tagger (tag-terms.mjs, which this file imports) uses it too; it is exported from here as well, as it always was.
export { caseCounts };

/** Whether a title is set in capitals: seven letters in ten or more ("GEOGRAPHICAL DISTRIBUTION—_continued_" is). */
const inCapitals = s => { const l = String(s).replace(/[^\p{L}]/gu, ''); return l.length > 0 && l.replace(/[^\p{Lu}]/gu, '').length >= 0.7 * l.length; };

/** A title in capitals or Title Case in sentence case by the text's own usage (caseCounts), as described above. The
    capital after a dash is the source's: Gibbon's lists are "The Death Of Severus.—Tyranny Of Caracalla", where a
    full stop alone ("Valentinian II., Succeed", "&c., Under") begins nothing. An ordinal after "the" and a name is a
    regnal number and keeps its capital ("Richard the First", "Mahomet the Second"); one elsewhere is a common word
    ("the fourth and fifth crusades"). A word the text never has is looked up as its kin ("invades" as "invaded",
    "saves" as "save"), which past-tense history has where it lacks the title's present; failing that it goes to lower
    case in a title in capitals, and in Title Case when it has a common noun's or an adjective's ending
    ("Reestablishment", which Gibbon's text hyphens), and keeps its capital otherwise (a name). */
const ORDINAL = /^(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)$/;
const kin = k => [k.replace(/es$/, ''), k.replace(/s$/, ''), k.replace(/s$/, 'd'), k.replace(/es$/, 'ed'), k.replace(/s$/, 'ed'), `${k}ed`, `${k}d`, `${k}s`, k.replace(/ies$/, 'ied')]
  .filter(x => x !== k && x.length > 2);
export function titleCase(title, counts, { lower = [], proper = [], stops = false } = {}) {
  const t = String(title).replace(/\s+/g, ' ').trim();
  const caps = inCapitals(t);
  const cap = w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  // (a word with an apostrophe is looked up with either form of it: a title in capitals may have the straight one, the
  // text the curled, "RICARDO'S" and "Ricardo’s")
  const seen = k => { const c = counts.get(k) || (/['’]/.test(k) ? counts.get(k.replace(/'/g, '’')) || counts.get(k.replace(/’/g, "'")) : null); return c && (c.upper || c.lower) ? c : null; };
  const apos = s => s.replace(/'/g, '’');
  let start = true;
  const out = []; // the words as set, with where they stand in the title, for the regnal rule
  return t.replace(/(\p{L}[\p{L}’'-]*)|(—)/gu, (m, w, dash, at) => {
    if (!w) { start = true; return m; }
    const word = set => { out.push({ w: set, at, end: at + w.length }); return set; };
    // In a title in capitals a full stop between two phrases begins the second ("The value of productive goods. Value
    // and costs").
    // (after a bracket's close too: Wieser's "THE COST THEORIES (CONTINUED). LABOUR AS AN ELEMENT IN COST")
    const k = w.toLowerCase(), first = start || ((caps || stops) && /[\p{L})]\. $/u.test(t.slice(Math.max(0, at - 3), at)));
    // An item's numeral ("—II. Factions of the circus") leaves the item's first word to begin it; in a title in
    // capitals, one that opens a phrase and has its stop ("(CONTINUED). II. DEMAND", "(CONTINUED). IV.—CHANGE").
    const numeral = (!caps || (first && t[at + w.length] === '.')) && w === w.toUpperCase() && ROMAN.test(w);
    start = first && numeral && t[at + w.length] === '.';
    if (numeral && (w.length > 1 || first)) return word(w); // "Valentinian II", "—I. The empress Theodora"
    const pr = proper.find(p => apos(p.toLowerCase()) === apos(k)); // as given, a hyphened name too ("Say-Hermann")
    if (pr) return word(pr);
    if (lower.includes(k)) return word(k);
    if (first && /^\p{Lu}/u.test(w)) return word(cap(w)); // not Darwin's "DISTRIBUTION—_continued_", lower case in italics
    if (ORDINAL.test(k)) {
      // "Richard the First": the word before is "the", and the one before that a name, each a space apart (not
      // "Odoacer, the first", nor "Of The First" in a Title Case title, whose "Of" is set in lower case).
      const [a, b] = [out.at(-2), out.at(-1)];
      const regnal = a && b && b.w === 'the' && t.slice(b.end, at) === ' ' && t.slice(a.end, b.at) === ' ' && /^\p{Lu}/u.test(a.w);
      return word(regnal ? cap(w) : k);
    }
    const c = seen(k) || kin(k).map(seen).find(Boolean);
    if (!c) return word(caps || /(ment|tion|sion|ness|ity|ance|ence|ings?|ed|ly|ous|ive|al)$/.test(k) ? k : w);
    return word(c.upper > c.lower ? cap(w) : k);
  }).replace(/\s*—\s*/g, '—').replace(/\.$/, '');
}

/** The text with its "(*n)" marks and the notes they lead to written as notes 'end-list' reads them (`starNotes`). */
function starNotes(text, { notesFrom }) {
  const lines = text.split('\n'), from = lines.findIndex(l => notesFrom.test(l));
  if (from < 0) throw new Error('the layout\'s `notesFrom` line was not found: the source file has changed shape');
  const list = lines.slice(from + 1), margin = Math.min(...list.filter(l => /^\s+\(\*\d+\)/.test(l)).map(l => l.search(/\S/)));
  const body = lines.slice(0, from).join('\n').replace(/(\S)[ \n]?\(\*(\d+)\)/g, '$1[$2]');
  return [body, lines[from], ...list.map(l => {
    const s = l.slice(Math.min(margin, Math.max(0, l.search(/\S/)))).replace(/^\(\*(\d+)\)/, '[$1]');
    return / " /.test(`${s} `) ? s.replace(/(\S) {2,}/g, '$1 ').replace(/(^|\s)"(?=\s|$)/g, '$1”') : s;
  })].join('\n');
}

/** The book's lines after the fixes, from its start to its end, with the skipped ranges gone. */
function cut(text, layout) {
  let t = String(text).split('\n').map(l => l.replace(/\s+$/, '')).join('\n'); // a fix is written without trailing spaces
  for (const [find, replace, count = 1] of layout.fix || []) {
    const n = t.split(find).length - 1;
    if (n !== count) throw new Error(`fix "${find.slice(0, 60).replace(/\n/g, '\\n')}" is in the text ${n} times, the layout expects ${count}: the source file has changed`);
    t = t.split(find).join(replace);
  }
  if (layout.starNotes) t = starNotes(t, layout);
  let lines = t.split('\n').map(l => l.replace(/\s+$/, ''));
  if (layout.start) {
    const { line, nth = 1 } = layout.start instanceof RegExp ? { line: layout.start } : layout.start;
    let seen = 0;
    const i = lines.findIndex(l => line.test(l) && ++seen === nth);
    if (i < 0) throw new Error(`the layout's start (${line}, match ${nth}) was not found: the source file has changed shape`);
    lines = lines.slice(i);
  }
  for (const { from, to } of layout.skip || []) {
    const a = lines.findIndex(l => from.test(l));
    const b = a < 0 ? -1 : lines.findIndex((l, i) => i > a && to.test(l));
    if (a < 0 || b < 0) throw new Error(`skip ${from} … ${to} was not found: the source file has changed shape`);
    lines.splice(a, b - a);
  }
  if (layout.end) {
    const i = lines.findIndex(l => layout.end.test(l));
    if (i < 0) throw new Error('the layout\'s `end` line was not found: the source file has changed shape');
    lines = lines.slice(0, i);
  }
  return lines;
}

/** Blank-line separated blocks: [{ at, lines }], lines as they are (indented). */
function blocks(lines) {
  const out = [];
  let b = null;
  lines.forEach((l, at) => { if (!l.trim()) b = null; else { if (!b) out.push((b = { at, lines: [] })); b.lines.push(l); } });
  return out;
}

const joined = b => b.lines.map(l => l.trim()).join(' ');
const bracketDepth = s => { let d = 0; for (const c of s) { if (c === '[') d++; else if (c === ']') d--; } return d; };
const RETURN = /^\s*(\d+)([a-z]?)\]?\s*\(return\)\s*(\[?)\s*/;
const STAR = /^\s*\((\*+)\)\s*/;
const BRACKET = /^\s*\[(\d+)\]\s/;
const FOOTNOTE = /^\s*\[Footnote (\d+):\s*/; // Proudhon's list: "[Footnote 2: … ]", its bracket closing the note's last block
// A number after these is a date or a reference, never a note's mark (abbreviations only: "the new sect. 143" is one).
const NOT_A_MARK = /(?:A\.\s?D\.|B\.\s?C\.|\b(?:p|pp|l|c|cap|vol|tom|chap|ch|No|n|lib|Ep|v|ver|fol|col)\.)\s*$/i;

/** The notes set together at a chapter's or a book's end (`notes` 'end-list'): Map n → its blocks, the "[n]" of the first
    gone (a block that was the mark alone goes with it). */
function listedNotes(list) {
  const notes = new Map();
  let open = null;
  for (const b of list) {
    const m = b.lines[0].match(/^\s*\[(\d+)\](?:\s+|$)/);
    if (m) {
      if (notes.has(+m[1])) throw new Error(`two notes are numbered ${m[1]}`);
      notes.set(+m[1], (open = []));
    }
    if (!open) throw new Error(`"${b.lines[0].slice(0, 60)}" stands before the first note`);
    const lines = m ? [b.lines[0].slice(m[0].length), ...b.lines.slice(1)] : b.lines;
    if (lines.some(l => l.trim())) open.push({ ...b, lines });
  }
  return notes;
}

/** Puts note `num`'s mark into the paragraph that cites it: the first `label` (Gibbon: "12", or "12a" for the note the
    file labels "12a") at or after the paragraph's last mark that is a number of its own (not inside another, and not
    before a letter: after a space, a stop or, where the file has run it on, the word itself, "Tangier149"), or the star
    sign for a Clausewitz note, becomes "[num]" set close against the word before it. The label is matched exactly, so
    note 2 is not the ordinal "2d." (Guizot's "3d. The Greeks", in a note set in the body of chapter XV) and "2a" is only
    note 2a; `suffix` (a pattern) lets a letter follow it, for the caller's second try. True when it was found. */
function placeMark(p, find, num, { suffix = '' } = {}) {
  const re = find instanceof RegExp ? find : new RegExp(`(?<![\\p{N}\\[])${find}${suffix}(?![\\p{L}\\p{N}\\]])`, 'gu');
  for (const from of [p.cursor || 0, 0]) {
    re.lastIndex = from;
    for (let m; (m = re.exec(p.text));) {
      const before = p.text.slice(0, m.index);
      if (!(find instanceof RegExp) && NOT_A_MARK.test(before)) continue;
      const head = before.replace(/\s+$/, ''), mark = `[${num}]`;
      p.text = head + mark + p.text.slice(m.index + m[0].length);
      p.cursor = head.length + mark.length;
      return true;
    }
  }
  return false;
}

/** The notes of a layout with notes 'end' set where they are cited: each of `list` ({ num, items: [{ kind, text }],
    at: the chapter whose list it stands in }) goes after the last paragraph, in that chapter or failing that in an
    earlier one, that has its mark "[num]", and after the notes already there; the mark is set close against its word.
    One with no mark anywhere stays at the end of the chapter its list closes. */
function placeEndNotes(chapters, list, stats, inNotes = false) {
  for (const { num, items, at } of list) {
    const mark = `[${num}]`;
    let ch = at, host = null;
    for (let i = chapters.indexOf(at); i >= 0 && !host; i--) { ch = chapters[i]; host = ch.ps.findLast(p => p.kind !== 'note' && p.text.includes(mark)); }
    // With the layout's notesInNotes, a note that only another note cites (Ricardo's 30, on a passage of Say's quoted in
    // his note 29) goes after that note.
    for (let i = chapters.indexOf(at); inNotes && i >= 0 && !host; i--) { ch = chapters[i]; host = ch.ps.findLast(p => p.kind === 'note' && p.note !== num && p.text.includes(mark)); }
    stats.notes++;
    if (!host) { stats.unmarked.push(`${at.heading}: note ${num}`); at.ps.push(...items); continue; }
    if (host.kind === 'para') host.text = host.text.replace(new RegExp(`\\s+\\[${num}\\]`), mark);
    let k = ch.ps.indexOf(host) + 1;
    while (ch.ps[k]?.ofNote || ch.ps[k]?.kind === 'note') k++;
    ch.ps.splice(k, 0, ...items);
  }
}

/** The index just after the bracket that closes the one at `at` in `s` (-1 when the string ends first). */
const closing = (s, at) => { let d = 0; for (let i = at; i < s.length; i++) { if (s[i] === '[') d++; else if (s[i] === ']' && --d === 0) return i + 1; } return -1; };
/** A string less the bracketed insertions of a later hand (layout `later`): each bracket whose words do not match `keep`
    goes, with the white space before it; a kept one stays whole. `stats.later` lists what went. */
function dropLater(s, keep, stats) {
  let out = '', i = 0;
  while (i < s.length) {
    const at = s.indexOf('[', i);
    if (at < 0) { out += s.slice(i); break; }
    const end = closing(s, at);
    if (end < 0) { out += s.slice(i); break; }
    const inner = s.slice(at, end);
    if (keep?.test(inner)) out += s.slice(i, end);
    else { out += s.slice(i, at).replace(/\s+$/, ''); (stats.later ||= []).push(inner.replace(/\s+/g, ' ')); }
    i = end;
  }
  return out;
}
/** Notes 'lettered' (the layout keys above): the cut lines with each note made a block "[n] …" where it stands and its
    mark "*a" made "[n]", so that the reader for notes 'bracket' takes them. The numbering begins again at each chapter
    (a chapter heading that does not carry one on, a part, a section). */
function letteredNotes(lines, layout, stats) {
  const C = layout.chapter, P = layout.part;
  const out = [], LABEL = /^(\*|[a-z]{1,2})$/, OPEN = /^\[Footnote \*?([a-z]{1,2}|\*):\s*/;
  const later = s => (layout.later ? dropLater(s, layout.later.keep, stats) : s);
  let count = 0;
  const restarts = (l, w) => (C?.heading.test(l) && !(C.continued && (w.match(C.continued) || [])[1] && numeral(w.match(C.continued)[1]) > 1))
    || P?.heading.test(l) || (layout.sections || []).some(x => x.heading.test(l));
  const note = (label, body) => {
    const text = later(body).replace(/\s+/g, ' ').trim();
    const mark = new RegExp(`\\s*\\*${label === '*' ? '\\*' : label}(?![\\p{L}*])`, 'gu');
    // the mark: the last one with this label in the nearest text block before the note that has one
    let host = null, last = null;
    for (let i = out.length - 1; i >= 0 && i >= out.length - 15 && !host; i--) {
      if (out[i].note) continue;
      const all = [...out[i].text.matchAll(mark)];
      if (all.length) { host = out[i]; last = all.at(-1); }
    }
    stats.notes++;
    if (!text) { // a note that was a later hand's alone: it goes, and so does its mark
      if (host) host.text = host.text.slice(0, last.index) + host.text.slice(last.index + last[0].length);
      stats.dropped = (stats.dropped || 0) + 1; stats.notes--;
      return;
    }
    const num = ++count;
    if (host) host.text = `${host.text.slice(0, last.index)}[${num}]${host.text.slice(last.index + last[0].length)}`;
    else stats.unmarked.push(`note ${label} (${text.slice(0, 40)})`);
    out.push({ note: true, text: `[${num}] ${text}` });
  };
  // the notes from `s`, which opens on one (its label given, or a "[Footnote a: …]"), and what follows the last of them
  const notesOf = (s, label) => {
    let rest = s.trim();
    while (rest.startsWith('[')) {
      const m = rest.match(OPEN), end = closing(rest, 0);
      if (!m && !label) break;
      if (end < 0) throw new Error(`a note "${rest.slice(0, 60)}" has no closing bracket`);
      note(m ? m[1] : label, rest.slice(m ? m[0].length : 1, end - 1));
      rest = rest.slice(end).trim();
      label = null;
    }
    return rest;
  };
  const bl = blocks(lines);
  for (let k = 0; k < bl.length; k++) {
    const b = bl[k], first = b.lines[0].trim();
    if (restarts(b.lines[0], joined(b))) count = 0;
    const labelled = LABEL.test(first) && b.lines.length > 1 && b.lines[1].trim().startsWith('[');
    let s = (labelled ? b.lines.slice(1) : b.lines).join('\n');
    const at = labelled ? 0 : s.search(/\[Footnote [^:\]]{1,4}:/);
    if (at < 0) { const t = later(s); if (t.trim()) out.push({ text: t }); continue; }
    // a note may run over blocks to its closing bracket, and so may one that follows it in the block
    while (bracketDepth(s.slice(at)) > 0 && bl[k + 1]) s += `\n\n${bl[++k].lines.join('\n')}`;
    const before = s.slice(0, at);
    if (before.trim()) out.push({ text: later(before) });
    const rest = notesOf(s.slice(at), labelled ? first : null);
    if (rest.trim()) { const t = later(rest); if (t.trim()) out.push({ text: t }); }
  }
  return out.flatMap((x, i) => [...(i ? [''] : []), ...x.text.split('\n')]);
}

/** The book's chapters from the stripped text by a layout of the keys above: [{ n, heading, title, part?, words,
    paragraphs: [{ id, kind, note?, text, terms: [] }] }] in reading order. `stats` (optional) counts the notes whose
    mark was not found in the text before them, for the build's report. */
export function splitWork(text, layout, stats = { notes: 0, unmarked: [] }) {
  const lines = layout.notes === 'lettered' ? letteredNotes(cut(text, layout), layout, stats) : cut(text, layout), endOf = layout.notesFrom ? lines.findIndex(l => layout.notesFrom.test(l)) : -1;
  if (layout.notesFrom && endOf < 0) throw new Error('the layout\'s `notesFrom` line was not found: the source file has changed shape');
  const bl = blocks(endOf < 0 ? lines : lines.slice(0, endOf));
  const bookNotes = endOf < 0 ? null : listedNotes(blocks(lines.slice(endOf + 1)));
  const C = layout.chapter, P = layout.part, W = layout.whole, margin = layout.indent || 0;
  const counts = caseCounts(bl.map(joined));
  const titleOf = (s, mode) => {
    // A note's mark on a title goes with it (its note opens the chapter): Clausewitz's "(*)", Gibbon's trailing "101".
    let t = normalise(String(s).replace(/\s+/g, ' ').replace(/\(\*+\)/g, '').replace(layout.notes === 'letter' ? /\([a-z]\)/g : /$^/, ''));
    if (layout.notes === 'return') t = t.replace(/\s+\d{1,4}[a-z]?$/, '');
    return (inCapitals(t) || mode === 'text') ? titleCase(t, counts, layout) : t.replace(/\s*—\s*/g, '—').replace(/\.$/, '');
  };
  const chapters = [];
  let division = null, part = null, ch = null, numbered = false;
  const endNotes = []; // notes 'end': what their lists give, set in place after the last block
  let listing = false;
  let opener = ''; // the block being read: a heading with a note's mark ("INTRODUCTION TO THE FIRST PUBLICATION[1]")
  const open = c => { ch = { headNote: layout.notes === 'end-list' ? +(opener.match(/\[(\d+)\]/)?.[1] ?? 0) : 0, ...c, ps: [], notes: 0 }; chapters.push(ch); return ch; };
  const front = () => chapters.find(c => c.n === 0) || open({ n: 0, heading: layout.front.title, title: layout.front.title, headNote: 0 });
  const textParas = c => c.ps.filter(p => p.kind !== 'note' && !p.head);
  const isTable = b => {
    const inner = b.lines.filter(l => /\S {3,}\S/.test(l.trim())).length;
    if (layout.tables === 'gaps') return inner > 0;
    return layout.tables === 'rows' ? inner > 0 && inner * 2 >= b.lines.length : !!layout.tables && b.lines.length >= 3 && inner * 2 >= b.lines.length;
  };

  for (let k = 0; k < bl.length; k++) {
    const b = bl[k], line = b.lines[0], whole = joined(b);
    if ((layout.drop || []).some(re => re.test(whole))) continue;
    opener = whole;
    if (layout.notes === 'end' && /^FOOTNOTES?:$/.test(whole)) { listing = true; continue; }
    // A division above the parts (layout `whole`, held as `division`: Le Bon's three Parts, each of Books), which the parts
    // below it are numbered within.
    const wm = W && line.match(W.heading);
    if (wm) {
      const title = W.title === 'next' ? titleOf(joined(bl[++k] || { lines: [''] }), W.case) : W.title === 'block' ? titleOf(b.lines.slice(1).join(' '), W.case) : '';
      division = { n: numeral(wm[1], W.numbering), heading: `${W.label} ${wm[1].toUpperCase()}`, ...(title ? { title } : {}) };
      part = null; ch = null;
      continue;
    }
    // A part (a book of the work).
    const pm = P && line.match(P.heading);
    if (pm) {
      const n = numeral(pm[1], P.numbering);
      const title = P.title === 'line' ? titleOf(pm[2] || '') : P.title === 'block' ? titleOf(b.lines.slice(1).join(' ')) : P.title === 'next' ? titleOf(joined(bl[++k] || { lines: [''] }), P.case) : '';
      part = division ? { n: division.n * 10 + n, heading: `${division.heading}, ${P.label} ${pm[1].toUpperCase()}`, ...(title ? { title } : {}) }
        : { n, heading: `${P.label} ${pm[1].toUpperCase()}`, ...(title ? { title } : {}) };
      ch = null;
      continue;
    }
    // A chapter, or a heading that only carries one on.
    const cm = C && line.match(C.heading);
    if (cm) {
      const num = numeral(cm[1], C.numbering);
      const cont = C.continued && whole.match(C.continued);
      if (cont && numeral(cont[1]) > 1) {
        if (!ch || ch.num !== num) throw new Error(`"${whole.slice(0, 70)}" (line ${b.at + 1}) continues chapter ${num}, but chapter ${ch?.num ?? 'none'} is open`);
        continue;
      }
      // (a `whole` division with no parts of its own: its chapters are numbered within it, as part whole.n × 10)
      if (C.within && !part && division) part = { n: division.n * 10, heading: division.heading, ...(division.title ? { title: division.title } : {}) };
      if (C.within && !part) throw new Error(`chapter ${cm[1]} (line ${b.at + 1}) comes before any ${P?.label || 'part'}`);
      let title;
      if (C.titles && !C.within) { title = C.titles[num]; if (C.title === 'next') k++; } // (its title block given way)
      else if (C.titles?.[part.n * 100 + num]) { title = C.titles[part.n * 100 + num]; if (C.title === 'next') k++; } // (its title block given way)
      else if (C.title === 'next') {
        let t = joined(bl[++k] || { lines: [''] });
        if (C.titleMore?.test(bl[k + 1]?.lines[0] ?? '')) t += ` ${joined(bl[++k])}`;
        title = titleOf(t, C.case);
      }
      else if (C.title === 'line') title = titleOf([cm[2] || '', ...b.lines.slice(1)].join(' '), C.case);
      else title = titleOf(b.lines.slice(1).join(' '), C.case);
      const star = C.star && line.includes('*') ? 1 : 0;
      const n = C.within ? part.n * 100 + num : (C.base || 0) + (C.star ? num * 10 + star : num);
      const label = `${C.label || 'Chapter'} ${C.numbering === 'words' ? ROMANS[num - 1] : cm[1].toUpperCase()}${star ? '*' : ''}`;
      listing = false;
      open({ n, num, ...(star ? { star: true } : {}), heading: part ? `${part.heading}, ${label}` : label, title, ...(part ? { part: { ...part } } : {}) });
      if (C.keep) ch.ps.push({ kind: 'para', text: normalise(whole) });
      numbered = true;
      continue;
    }
    // A second run of numbered chapters after the first's (layout `then`: the Bill of Rights' "Article the first" to
    // "Article the twelfth" after the Constitution's Articles I to VII): n = base + its number, its heading the line itself.
    const tm = layout.then && numbered && line.match(layout.then.heading);
    if (tm) {
      const T = layout.then, num = T.numbering === 'ordinal' ? ordinal(tm[1]) : numeral(tm[1], T.numbering), heading = normalise(whole);
      listing = false;
      open({ n: T.base + num, then: num, heading, title: T.titles?.[num] ?? heading });
      continue;
    }
    // A piece kept as a chapter of its own (before the chapters, or with `part` after a part's last: an appendix to a
    // book), or one of the pieces sharing chapter 0.
    const s = (layout.sections || []).find(x => (x.part ? part : x.after ? numbered : !numbered) && x.heading.test(line));
    if (s) {
      listing = false;
      if (s.part) open({ n: s.n, heading: `${part.heading}, ${s.title}`, title: s.title, part: { ...part } });
      else { open({ n: s.n, heading: s.title, title: s.title }); if (s.after) part = null; }
      if (s.keep) ch.ps.push({ kind: 'para', text: normalise(whole) });
      continue;
    }
    const f = !numbered && layout.front && layout.front.pieces.find(x => x.heading.test(line));
    if (f) { listing = false; ch = front(); ch.ps.push({ kind: 'para', head: true, text: f.title }); continue; }
    // Text with no chapter open: a part's own introduction, chapter 0's epigraph, or what the title page leaves over.
    if (!ch) {
      if (part && layout.intro) {
        open({ n: part.n * 100, heading: part.heading, title: layout.intro.title, part: { ...part } });
        if (layout.intro.drop?.test(line)) continue;
      } else if (layout.front && !numbered) ch = front();
      else continue;
    }
    // Notes.
    if (layout.notes === 'end-list' && !bookNotes && (ch.ended || BRACKET.test(line))) { (ch.ended ||= []).push(b); continue; }
    if (layout.notes === 'return') {
      const m = line.match(RETURN);
      if (m) {
        // The note runs to the bracket that closes its own, over as many blocks as it takes (an editor's note after
        // Gibbon's is a block of its own inside the same brackets). What follows that bracket in its block is text the
        // file failed to set apart ("… p. 124, &c.] It was once proposed …"), a paragraph of its own again.
        const num = +m[1], parts = [];
        let rest = whole.replace(RETURN, ''), tail = '', level = 1, closed = !m[3];
        while (!closed) {
          let at = -1;
          for (let i = 0; i < rest.length; i++) { if (rest[i] === '[') level++; else if (rest[i] === ']' && --level === 0) { at = i; break; } }
          if (at >= 0) { parts.push(rest.slice(0, at)); tail = rest.slice(at + 1).trim(); closed = true; break; }
          parts.push(rest);
          const next = bl[k + 1];
          if (!next || RETURN.test(next.lines[0]) || C.heading.test(next.lines[0]) || parts.length >= 30) break;
          rest = joined(bl[++k]);
        }
        if (closed && !m[3]) parts.push(rest);
        if (!closed) stats.unclosed = [...(stats.unclosed || []), `${ch.heading}: note ${m[1]}${m[2]} (line ${b.at + 1})`];
        const note = { kind: 'note', note: num, text: `[${num}] ${parts.map(x => normalise(x)).filter(Boolean).join('\n')}` };
        // The label as the file gives the note; failing that, for a note labelled with a number alone, the number with a
        // letter after it, where the file's text has one its note lacks ("Crassus. 1a" for note 1 of Chapter I), but
        // never an old ordinal's d ("3d.").
        const recent = textParas(ch).slice(-12).reverse();
        const found = recent.some(p => placeMark(p, `${m[1]}${m[2]}`, num)) || (!m[2] && recent.some(p => placeMark(p, m[1], num, { suffix: '[a-ce-z]' })));
        stats.notes++; if (!found) stats.unmarked.push(`${ch.heading}: note ${m[1]}${m[2]}`);
        ch.ps.push(note);
        if (/\p{L}/u.test(tail)) ch.ps.push({ kind: 'para', text: normalise(tail) }); // not a stray "?" after it
        continue;
      }
    }
    if (layout.notes === 'star') {
      const m = line.match(STAR);
      if (m) {
        const num = ++ch.notes, star = m[1];
        const re = new RegExp(`\\(${'\\*'.repeat(star.length)}\\)`, 'g');
        const found = textParas(ch).slice(-12).reverse().some(p => placeMark(p, re, num));
        stats.notes++; if (!found) stats.unmarked.push(`${ch.heading}: note ${num} (${star})`);
        ch.ps.push({ kind: 'note', note: num, text: `[${num}] ${normalise(whole.replace(STAR, ''))}` });
        continue;
      }
    }
    if (layout.notes === 'letter') {
      const m = line.match(/^\s*\(([a-z])\)\s/);
      if (m) {
        const num = m[1].charCodeAt(0) - 96, mark = new RegExp(`(?<=\\S)\\(${m[1]}\\)`);
        const note = { kind: 'note', note: num, text: `[${num}] ${normalise(whole.replace(/^\s*\([a-z]\)\s*/, ''))}` };
        const host = textParas(ch).find(p => mark.test(p.text));
        stats.notes++;
        if (host) {
          host.text = host.text.replace(mark, `[${num}]`);
          let at = ch.ps.indexOf(host) + 1;
          while (ch.ps[at]?.kind === 'note') at++;
          ch.ps.splice(at, 0, note);
        } else { stats.unmarked.push(`${ch.heading}: note (${m[1]})`); ch.ps.splice(ch.ps.findIndex(p => !p.head), 0, note); }
        continue;
      }
    }
    // 'label' (Smith's Theory of Moral Sentiments): "Footnote 12:" and the indented blocks under it, set after the
    // paragraph that cites "[12]".
    if (layout.notes === 'label' && b.lines.length === 1) {
      const m = line.match(/^Footnote (\d+):\s*$/);
      if (m) {
        const num = +m[1], body = [];
        // (indented two or three spaces: a heading after the note, set in the middle of the line, is not the note's)
        while (bl[k + 1] && [2, 3].includes(indentOf(bl[k + 1].lines[0]) - margin)) body.push(normalise(joined(bl[++k])));
        const note = { kind: 'note', note: num, text: `[${num}] ${body.filter(Boolean).join('\n')}` };
        const host = textParas(ch).findLast(p => p.text.includes(`[${num}]`));
        stats.notes++;
        if (host) { let at = ch.ps.indexOf(host) + 1; while (ch.ps[at]?.kind === 'note') at++; ch.ps.splice(at, 0, note); }
        else { stats.unmarked.push(`${ch.heading}: note ${num}`); ch.ps.push(note); }
        continue;
      }
    }
    if (layout.notes === 'bracket' || layout.notes === 'lettered' || (layout.notes === 'end' && !listing)) {
      const m = line.match(BRACKET);
      if (m) { if (layout.notes !== 'lettered') stats.notes++; ch.ps.push({ kind: 'note', note: +m[1], text: normalise(whole) }); continue; }
    }
    // Prose, verse, a table.
    const table = isTable(b);
    const verse = table || (layout.keep || []).some(re => re.test(line)) || (layout.verse !== false && b.lines.some(l => indentOf(l) >= margin + 4));
    // A table keeps its columns: the spaces inside its lines, less the indent they share (text.mjs, normalise).
    const t = table ? normalise(b.lines.join('\n'), { columns: true }) : verse ? normalise(b.lines.join('\n')) : normalise(whole);
    if (listing) {
      const f = line.match(FOOTNOTE);
      if (f) {
        const body = [whole.replace(FOOTNOTE, '')];
        while (bracketDepth(body.join(' ')) >= 0) {
          if (!bl[k + 1] || FOOTNOTE.test(bl[k + 1].lines[0])) throw new Error(`note ${f[1]} (line ${b.at + 1}) has no closing bracket`);
          body.push(joined(bl[++k]));
        }
        endNotes.push({ num: +f[1], at: ch, items: [{ kind: 'note', note: +f[1], text: `[${f[1]}] ${normalise(body.join('\n').replace(/\]\s*$/, ''))}` }] });
        continue;
      }
      const m = line.match(BRACKET), cur = endNotes.at(-1);
      // (a note that is a table from its first line, Keynes's list of estimates, keeps its lines, each a row)
      if (m) endNotes.push({ num: +m[1], at: ch, items: [{ kind: 'note', note: +m[1], text: table ? normalise(b.lines.join('\n')) : normalise(whole) }] });
      else if (!cur) throw new Error(`"${whole.slice(0, 70)}" (line ${b.at + 1}) stands in the list of notes before any note`);
      else if (table) cur.items.push({ kind: 'verse', text: t, ofNote: true });
      else if (cur.items.at(-1).kind === 'note') cur.items.at(-1).text += `\n${t}`;
      else cur.items.push({ kind: 'note', note: cur.num, text: `[${cur.num}] ${t}` });
      continue;
    }
    if (t) ch.ps.push({ kind: verse && (t.includes('\n') || table) ? 'verse' : 'para', text: t });
  }
  placeEndNotes(chapters, endNotes, stats, !!layout.notesInNotes);
  // (intro.alone: a part with no chapters, all its text its introduction, is titled as the part is)
  if (layout.intro?.alone) for (const c of chapters) if (c.part && c.n === c.part.n * 100 && c.part.title && !chapters.some(d => d !== c && d.part?.n === c.part.n)) c.title = c.part.title;

  if (layout.notes === 'end-list') {
    const cited = new Set();
    for (const c of chapters) {
      const list = bookNotes || listedNotes(c.ended || []), used = new Map(), ps = [];
      for (const p of [...(c.headNote ? [{ kind: 'head', text: `[${c.headNote}]` }] : []), ...c.ps]) {
        const here = [];
        p.text = p.text.replace(/\[(\d+)\]/g, (m, n) => {
          if (!list.has(+n)) throw new Error(`${c.heading}: the mark [${n}] has no note`);
          if (!used.has(+n)) { used.set(+n, used.size + 1); here.push(+n); cited.add(list.get(+n)); }
          return `[${used.get(+n)}]`;
        });
        if (p.kind !== 'head') ps.push(p); // a note on the heading comes first
        for (const n of here) {
          let said = [];
          const num = used.get(n), say = () => { if (said.length) ps.push({ kind: 'note', note: num, text: `[${num}] ${said.join('\n')}` }); said = []; };
          for (const b of list.get(n)) {
            if (isTable(b)) { say(); ps.push({ kind: 'verse', text: normalise(b.lines.join('\n'), { columns: true }) }); continue; }
            said.push(b.lines.some(l => indentOf(l) >= margin + 4) ? normalise(b.lines.join('\n')) : normalise(joined(b)));
          }
          say();
          stats.notes++; if (p.kind === 'head') stats.unmarked.push(`${c.heading}: note ${num}`);
        }
      }
      c.ps = ps;
      if (!bookNotes) for (const [n, x] of list) if (!cited.has(x)) throw new Error(`${c.heading}: nothing cites note ${n}`);
    }
    if (bookNotes && cited.size !== bookNotes.size) throw new Error(`${bookNotes.size - cited.size} of the notes at the end of the book are cited nowhere`);
  }

  // Ids, words and the checks.
  const out = chapters.map(c => {
    let i = 0;
    const paragraphs = c.ps.map(p => ({ id: `c${pad(c.n)}-${PREFIX[p.kind]}${pad(++i)}`, kind: p.kind, ...(p.kind === 'note' ? { note: p.note } : {}), text: p.text, terms: [] }));
    if (!paragraphs.length) throw new Error(`${c.heading} has no paragraphs`);
    if (!c.title) throw new Error(`${c.heading} has no title`);
    return { n: c.n, heading: c.heading, title: c.title, ...(c.part ? { part: c.part } : {}), words: paragraphs.reduce((s, p) => s + wordCount(p.text), 0), paragraphs };
  });
  out.forEach((c, i) => { if (i && c.n <= out[i - 1].n) throw new Error(`chapter numbers do not rise: ${out[i - 1].heading} (${out[i - 1].n}) then ${c.heading} (${c.n})`); });
  const all = chapters.filter(c => c.num != null), nums = all.filter(c => !c.star);
  all.forEach((c, i) => { if (c.star && all[i - 1]?.num !== c.num) throw new Error(`${c.heading} does not follow chapter ${c.num}`); });
  if (C.within) {
    for (const [pn, list] of Object.entries(Object.groupBy(nums, c => c.part.n))) {
      list.forEach((c, i) => { if (c.num !== i + 1) throw new Error(`Book ${pn}: chapter ${i + 1} is missing or doubled`); });
    }
  } else {
    // (missing: numbers the work itself passes over, so the run is checked without them: the Potsdam Protocol as signed
    // has no section V, its Koenigsberg section being numbered VI)
    const first = C.first ?? 1, missing = new Set(C.missing || []);
    let want = first;
    nums.forEach(c => { while (missing.has(want)) want++; if (c.num !== want) throw new Error(`chapter numbers run ${nums.map(x => x.num).join(', ')}: ${want} is missing or doubled`); want++; });
  }
  if (C.count != null && all.length !== C.count) throw new Error(`${all.length} numbered chapters found, the layout expects ${C.count}`);
  const thens = chapters.filter(c => c.then != null);
  thens.forEach((c, i) => { if (c.then !== i + 1) throw new Error(`the second run's chapters run ${thens.map(x => x.then).join(', ')}: ${i + 1} is missing or doubled`); });
  if (layout.then?.count != null && thens.length !== layout.then.count) throw new Error(`${thens.length} chapters of the second run found, the layout expects ${layout.then.count}`);
  if (P?.count != null) { const parts = new Set(nums.map(c => c.part?.n)); if (parts.size !== P.count) throw new Error(`${parts.size} ${P.label.toLowerCase()}s found, the layout expects ${P.count}`); }
  return out;
}

/** The chapters of a stripped text by its shelf layout: splitWork for a layout that needs it, text.mjs's
    splitChapters for the Prince's shape (a `chapter` regexp). */
export function splitBook(text, layout, stats) {
  return layout.chapter instanceof RegExp ? splitChapters(text, layout) : splitWork(text, layout, stats);
}

/** The book record for a shelf entry and its chapters (no terms yet). */
export function bookRecord(entry, chapters) {
  const id = `pg${entry.gutenberg}`;
  const edition = entry.edition || (entry.translator ? `${entry.translator.name}'s translation` : null);
  // A book from a scan names the scan, and the reading its OCR was checked against, in the shelf's own words.
  // A paper (the Papers shelf, 18 December 2026: paper.mjs) names the publisher's page its text is taken from, and how.
  const p = entry.paper;
  const source = p
    ? { source: `${p.journal} ${p.volume}${p.issue != null ? `(${p.issue})` : ''}${p.article != null ? `, article ${p.article}` : ''} (${entry.published})`, id: `doi:${p.doi}`, url: p.page, published: entry.published,
      // (a paper read in a repository's copy, where the publisher's page refused this client: paper.copy, 19 December 2026)
      licence: p.copy
        ? `The published version, the publisher’s PDF as ${p.copy.name} holds it (${p.copy.page}, read ${p.copy.read}; its PDF has ${p.pdfPages} pages), under ${entry.rights.licence.name}; the publisher’s own page refused this client.`
        : `The published version, taken from the publisher’s ${p.form === 'pdf' ? 'PDF, the one form it offers' : 'HTML of the article'} (${p.form === 'pdf' ? p.file : p.page}, read ${p.read}; ${p.fromPdf ? `its tables (pictures on the page) and its reference list (restyled on the page) from its PDF, ${p.fromPdf.file}; ` : ''}its PDF has ${p.pdfPages} pages), under ${entry.rights.licence.name}.` }
    : entry.scan
    ? { source: 'Internet Archive', id: entry.scan.id, url: `https://archive.org/details/${entry.scan.id}`, published: entry.published, licence: entry.scan.licence }
    : entry.wikisource ? { source: 'Wikisource', id: entry.wikisource.index ?? entry.wikisource.parts.map(p => p.index).join('; '), url: wikisourceUrl(entry.wikisource), published: entry.published, licence: entry.wikisource.licence }
    : entry.web ? { source: entry.web.source, id: entry.web.id, url: entry.web.url, published: entry.web.printed ?? entry.published, licence: entry.web.licence }
    : {
      source: 'Project Gutenberg', id, url: `https://www.gutenberg.org/ebooks/${entry.gutenberg}`, published: entry.published,
      licence: `Project Gutenberg eBook #${entry.gutenberg} (${edition ? `${edition}, ` : ''}${entry.published}). `
        + 'The Project Gutenberg header, footer and licence have been removed, so this text is redistributed as public-domain text '
        + 'without the Project Gutenberg trademark, as its licence provides (gutenberg.org/policy/license.html).',
    };
  return {
    slug: entry.slug, title: entry.title, shelf: shelfFor(entry),
    author: { ...entry.author },
    translator: entry.translator ? { ...entry.translator } : null,
    ...(entry.editors?.length ? { editors: entry.editors.map(e => ({ ...e })) } : {}),
    ...(entry.set ? { set: { ...entry.set } } : {}),
    work: { ...entry.work },
    era: [...entry.era],
    edition: source,
    rights: { ...entry.rights },
    ...marksOf(entry),
    generated: new Date().toISOString(),
    chapters,
  };
}
/** A shelf entry's context record and positions (the marks design (c) and (d); order step 5), passed through to the
    book as they are, after their shape is checked (marks.js contextProblems, positionProblems). */
export function marksOf(entry) {
  const out = {};
  if (entry.context) {
    const bad = contextProblems(entry.context);
    if (bad.length) throw new Error(`${entry.slug}: ${bad.join('; ')}`);
    out.context = structuredClone(entry.context);
  }
  if (entry.positions?.length) {
    const bad = positionProblems(entry.positions);
    if (bad.length) throw new Error(`${entry.slug}: ${bad.join('; ')}`);
    out.positions = structuredClone(entry.positions);
  }
  if (entry.positionNone) {
    if (entry.positionNone !== 'applies-none') throw new Error(`${entry.slug}: positionNone is "applies-none" or absent`);
    out.positionNone = entry.positionNone;
  }
  return out;
}

/* The second record builder (the marks design, l.258): a translated book's record in the shape the header comment
   gives, every field in that order. It throws on a missing field or one the shape does not have; it reads and writes
   nothing. adapted = { head, chapters, parts }; returns { book, parts }. */
const T_HEAD = ['format', 'slug', 'title', 'shelf', 'context', 'positions', 'positionNone', 'titleOriginal', 'titleEnglishFull', 'titleTransliteration', 'author', 'attribution', 'translator', 'sourceTranslator', 'editors', 'work', 'era', 'eraSource', 'dateText', 'language', 'original', 'edition', 'apparatus', 'selection', 'marksUsed', 'brackets', 'refScheme', 'rights', 'pictures', 'manuscript', 'speakers', 'intro', 'introSources', 'originalKey', 'labelFacts', 'labelCheck', 'counts', 'parts', 'generated'];
const T_HEAD_OPT = new Set(['context', 'positions', 'positionNone', 'titleEnglishFull', 'titleTransliteration', 'sourceTranslator', 'pictures', 'manuscript', 'speakers', 'originalKey']);
const T_CHAPTER = ['n', 'key', 'heading', 'title', 'titleOriginal', 'lang', 'words', 'pages', 'paragraphs'];
const T_CHAPTER_OPT = new Set(['titleOriginal', 'pages']);
const T_PARA = ['id', 'kind', 'text', 'terms', 'ref', 'speaker', 'page', 'seg', 'lines', 'pointerFirst', 'cause'];
const T_PARA_OPT = new Set(['speaker', 'page', 'seg', 'lines', 'pointerFirst', 'cause']);
const T_PART = ['slug', 'chapter', 'lang', 'dir', 'marks', 'originals', 'notes', 'extras', 'glossary', 'voices', 'source', 'pages'];
const T_PART_OPT = new Set(['originals', 'notes', 'extras', 'glossary', 'voices', 'source', 'pages']);
export const T_KINDS = ['para', 'row', 'note', 'gap'];
const T_CAUSES = ['lost', 'never-copied', 'repeat-photo'];
function shaped(o, keys, opt, what) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(`${what}: not an object`);
  for (const k of Object.keys(o)) if (!keys.includes(k)) throw new Error(`${what}: the field "${k}" is not in the translated-book shape`);
  const out = {};
  for (const k of keys) {
    if (o[k] === undefined) { if (opt.has(k)) continue; throw new Error(`${what}: the field "${k}" is missing`); }
    out[k] = o[k];
  }
  return out;
}
export function translatedRecord({ head, chapters, parts }) {
  const h = shaped(head, T_HEAD, T_HEAD_OPT, 'head');
  const fail = msg => { throw new Error(`${h.slug}: ${msg}`); };
  if (h.format !== 'vm-translated/1') fail(`format is "${h.format}"`);
  if (!/^[a-z0-9-]+$/.test(h.slug || '')) fail('slug');
  for (const k of ['title', 'eraSource']) if (typeof h[k] !== 'string' || !h[k]) fail(`${k} must be a non-empty string`);
  if (!SHELF_IDS.includes(h.shelf)) fail(`shelf "${h.shelf}" is not one of ${SHELF_IDS.join(', ')}`);
  if (h.context) { const bad = contextProblems(h.context); if (bad.length) fail(bad.join('; ')); }
  if (h.positions) { const bad = positionProblems(h.positions); if (bad.length) fail(bad.join('; ')); }
  if (h.positionNone !== undefined && h.positionNone !== 'applies-none') fail('positionNone is "applies-none" or absent');
  if (!h.author || typeof h.author !== 'object' || !h.author.name) fail('author must be an object with a name');
  if (h.translator?.kind !== 'ai' || h.translator.name !== 'Claude' || h.translator.died !== null || !/^\d{4}-\d{2}-\d{2}$/.test(h.translator.made || '')) fail('translator must be Claude, of kind "ai", with the day it was made');
  if (h.translator.reviewedBy === 'person') fail('a translated book a person read has no label yet');
  if (!Array.isArray(h.editors)) fail('editors must be a list');
  if (!Array.isArray(h.era) || h.era.length !== 2 || !h.era.every(Number.isFinite)) fail('era must be two years');
  if (!Array.isArray(h.language?.original) || !h.language.original.every(l => l.name && l.code) || !h.language.scholarOf || h.language.english !== 'en-GB') fail('language');
  if (!['ai-transcription', 'ai-reading', 'wikisource-typing', 'wikisource-proofread', 'publisher-text'].includes(h.original?.madeBy) || !['editor', 'vm', 'none'].includes(h.original?.marks)) fail('original');
  if (!h.edition?.citation || !h.edition.source) fail('edition must have a citation and a source');
  if (!Array.isArray(h.apparatus) || !Array.isArray(h.marksUsed)) fail('apparatus and marksUsed must be lists');
  if (h.rights?.english !== null && !englishLicenceOk(h.rights?.english)) fail('rights.english must be null, or the licence the owner decided for the English (shelf.mjs ENGLISH_LICENCE) with the day of the decision');
  const rs = h.refScheme;
  if (!rs?.form || !rs.edition || (rs.year == null && !rs.yearNote) || !Array.isArray(rs.parts) || !rs.parts.every(p => p.level && p.by && p.name) || !rs.key) fail('refScheme');
  if (!Array.isArray(h.labelCheck?.phrases) || !h.labelCheck.phrases.length) fail('labelCheck.phrases');
  if (!h.counts || !Number.isInteger(h.counts.paragraphs) || !h.counts.signs || !h.counts.source || 'redactions' in h.counts) fail('counts (no redactions: nothing is cut from the notes since 5 December 2026)');
  if (!h.parts?.dir || !Array.isArray(h.parts.chapters)) fail('parts');
  if (!Array.isArray(chapters) || !chapters.length) fail('no chapters');
  const ids = new Set();
  const book = { ...h, chapters: chapters.map((c, ci) => {
    const ch = shaped(c, T_CHAPTER, T_CHAPTER_OPT, `chapter ${ci}`);
    if (!Number.isInteger(ch.n) || !ch.key || !ch.lang || !Number.isInteger(ch.words) || !Array.isArray(ch.paragraphs)) fail(`chapter ${ci}: n, key, lang, words and paragraphs`);
    if (ch.pages && !ch.pages.every(p => Number.isInteger(p.n) && Number.isInteger(p.seg) && p.leafLabel)) fail(`chapter ${ch.n}: pages`);
    ch.paragraphs = ch.paragraphs.map(p => {
      const q = shaped(p, T_PARA, T_PARA_OPT, `chapter ${ch.n} paragraph ${p.id}`);
      if (!/^c\d{2}-[pnvgr]\d{2,}$/.test(q.id || '') || ids.has(q.id)) fail(`the id "${q.id}" is not of the pattern, or is there twice`);
      ids.add(q.id);
      if (!T_KINDS.includes(q.kind)) fail(`${q.id}: kind "${q.kind}"`);
      if (typeof q.text !== 'string' || !Array.isArray(q.terms) || typeof q.ref !== 'string' || !q.ref) fail(`${q.id}: text, terms and ref`);
      if ((q.kind === 'gap') !== (q.cause !== undefined) || (q.cause !== undefined && !T_CAUSES.includes(q.cause))) fail(`${q.id}: a gap, and only a gap, has a cause`);
      return q;
    });
    return ch;
  }) };
  if (book.chapters.reduce((n, c) => n + c.paragraphs.length, 0) !== h.counts.paragraphs) fail('counts.paragraphs');
  const ns = new Set(book.chapters.map(c => c.n));
  const outParts = (parts || []).map(p => {
    const q = shaped(p, T_PART, T_PART_OPT, `part ${p?.chapter}`);
    if (q.slug !== h.slug || !ns.has(q.chapter) || !q.lang || !['ltr', 'rtl'].includes(q.dir) || !q.marks) fail(`part ${q.chapter}: slug, chapter, lang, dir and marks`);
    for (const k of ['originals', 'notes', 'extras']) if (q[k]) for (const id of Object.keys(q[k])) if (!ids.has(id)) fail(`part ${q.chapter}: ${k} names ${id}, which is no paragraph`);
    return q;
  });
  if (outParts.length !== book.chapters.length || JSON.stringify(outParts.map(p => p.chapter)) !== JSON.stringify(h.parts.chapters)) fail('one part per chapter, as parts.chapters lists them');
  return { book, parts: outParts };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const slug = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--source');
  if (!slug) { console.error('usage: node bibliotheca/scripts/build-book.mjs <slug> [--refresh] [--source <file>] [--no-tag]'); process.exit(2); }
  const entry = shelfEntry(slug);
  const reasons = checkRights(entry);
  console.log(`${entry.title}: rights ${entry.rights.licence ? entry.rights.licence.name : 'pd/pd'} (${reasons.join('; ')})`);
  const notes = { notes: 0, unmarked: [] };
  let chapters;
  if (entry.paper) {
    // A paper: its publisher's page or PDF, kept in the cache (paper.mjs).
    chapters = chaptersOf(entry, await fetchPaper(CACHE, entry, { refresh: args.includes('--refresh') }));
    notes.notes = chapters.flatMap(c => c.paragraphs).filter(q => q.kind === 'note').length;
    console.log(`the published PDF has ${entry.paper.pdfPages} pages; the sections: ${chapters.map(c => c.title).join(' | ')}`);
  } else {
    const raw = await sourceText(entry, { refresh: args.includes('--refresh'), source: args.includes('--source') ? args[args.indexOf('--source') + 1] : null });
    chapters = splitBook(bookText(entry, raw), entry.layout, notes);
  }
  const book = bookRecord(entry, chapters);
  const words = chapters.reduce((n, c) => n + c.words, 0), paragraphs = chapters.reduce((n, c) => n + c.paragraphs.length, 0);
  console.log(`${chapters.length} chapters, ${paragraphs.toLocaleString('en-GB')} paragraphs, ${words.toLocaleString('en-GB')} words`);
  if (notes.notes) console.log(`${notes.notes.toLocaleString('en-GB')} notes, ${notes.unmarked.length} with no mark found in the text before them${notes.unmarked.length ? `: ${notes.unmarked.slice(0, 12).join('; ')}${notes.unmarked.length > 12 ? ' …' : ''}` : ''}`);
  if (notes.later) console.log(`${notes.later.length} insertions of a later hand left out (layout \`later\`)${notes.dropped ? `, ${notes.dropped} of them a note's whole text, which went with its mark` : ''}`);
  if (!args.includes('--no-tag')) {
    const index = buildAliasIndex(bookLake(slug, { keep: shelfEntities(entry.decisions) }), { decisions: entry.decisions }); // the book's lake (tag-terms.mjs, BI-18)
    const stats = tagBook(book, index, { year: entry.work.published });
    console.log(report(book, stats, index, { year: entry.work.published }));
    for (const l of unappliedPlaces(stats)) console.error(`WARNING ${slug}: ${l}`);
  }
  writeBook(book);
  const shelf = writeIndex();
  const size = readFileSync(bookPath(slug)).length;
  console.log(`\nwrote ${bookPath(slug).slice(ROOT.length).replace(/\\/g, '/')} (${(size / 1024).toFixed(0)} KB) and bibliotheca/data/index.json (${shelf.length} book${shelf.length === 1 ? '' : 's'})`);
  if (size > MAX_BYTES) { console.error(`✗ the book file is over ${MAX_BYTES / 1024 / 1024} MB`); process.exit(1); }
}
