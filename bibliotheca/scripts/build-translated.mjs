// Builds one book Claude translated for Vitruvian Manager (translated.mjs; order step 4, the marks design of
// 4 December 2026, VM-MARKS-DESIGN-4DEC.md) from its own book.json in VM_TRANSLATIONS, into Bibliotheca's data
// contract for translated books (build-book.mjs's header comment: the head, chapter, paragraph and part fields):
//   1. maps the book's fields (an adapter per book: refs, kinds, the Fixed Stars' leaf and line moves, its gaps and
//      its chapters' pages);
//   2. parses the doubt signs (marks.js) of the English and of the Fixed Stars' Persian, counts them by kind and takes
//      the label's key from the kinds used;
//   3. lists the quotations in the apparatus, each with the file of the book's own folder its words were found in or
//      "not matched" (quotations below): a list only, which never cuts or changes a note and never fails the build;
//   4. checks: the books' own counts of signs, the ids and refs, the gaps, the Edict's italics, the label's facts
//      against the book's own label, the sizes, the picture addresses; every English and original string is kept;
//   5. tags the English with the Master Index's terms (tag-terms.mjs), signs and original-script runs masked;
//   6. checks the rights (shelf.mjs checkTranslated): a served book with a block is not written;
//   7. writes a served book to bibliotheca/data (books/<slug>.json, parts/<slug>/cNN.json, index.json) and its lists
//      (QUOTES.txt, WORKING-REFS.txt) to VM_TRANSLATIONS/<from>/built; a held book (none is held today) only to its
//      folder outside the repository (<out>/<slug>.json, <out>/parts/<slug>/cNN.json, <out>/LABEL.txt and the lists),
//      never inside it;
//   8. prints the report.
//   node bibliotheca/scripts/build-translated.mjs <slug> [--from <book.json>] [--out <dir>] [--no-tag]
//     --from    read the book from this file instead of VM_TRANSLATIONS/<from>/book.json
//     --out     a held book's folder (default VM_TRANSLATIONS/<from>/built); one inside the repository is refused
//     --no-tag  write the book with no terms
// Exit 2, nothing written: an unknown slug, a held book whose folder is inside the repository, a failed check.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, DATA, MAX_BYTES, bookJson, writeBook, writeIndex, checkTranslated, bookPath, ENGLISH_LICENCE, ENGLISH_LICENCE_BY, shelfFor } from './shelf.mjs';
import { translatedEntry, heldOut, sourceBook, insideRepo, TRANSLATED, VM_TRANSLATIONS } from './translated.mjs';
import { translatedRecord } from './build-book.mjs';
import { bookLake, shelfEntities, buildAliasIndex, tagBook, report, unappliedPlaces } from './tag-terms.mjs';
import { wordCount } from '../../kino/lib/text.js';
import { MARK_KINDS, KEY_MANUSCRIPT, keyFor, aiLabel, parseSigns, tagMask, pictureUrls, longDate, listAnd, ENGLISH_CC_BY } from '../lib/marks.js';

export const FORMAT = 'vm-translated/1';
/** A language's short name, where its name says more after a comma ("Classical Chinese, traditional characters,
    unpunctuated as printed" is "Classical Chinese"): { short } for the language record, or nothing when the name is
    short already. The rights line names the original by it (marks.js shortNames; order step 5). */
export const shortName = name => { const s = String(name ?? '').split(',')[0].trim(); return s && s !== name ? { short: s } : {}; };
export const PARTS = join(DATA, 'parts');
const pad2 = n => String(n).padStart(2, '0');
/** A part file's path under a data folder (bibliotheca/data, or a held book's built folder). */
export const partPath = (dir, slug, n) => join(dir, 'parts', slug, `c${pad2(n)}.json`);
/** The JSON of a part file. */
export const partJson = part => JSON.stringify(part, null, 1) + '\n';

/** A held book's citation, read from its own label at build time (no held title is kept in the repository). */
export const CITATION_RE = /^This English was made by Claude, an AI model, for Vitruvian Manager on ([^,]+), from (.+?)\. It has not been checked/;
/** The Fixed Stars' leading line reference, moved out of the English into ref (group 2 is the line or lines). */
export const LEAD = /^(\[(?:continued from|continues on) image \d+\]\s*)?\[(\d+[ab]?(?:[–-]\d+[ab]?|, margin, \d+[ab]?)?)\]\s/;
/** The Fixed Stars' leaf item, the first English item of a segment, moved into the segment's leafLabel. */
export const LEAF_ITEM = /^\[(f\. [^\]]+|image \d+)\]$/;
/** The Fixed Stars' English item a built paragraph was made from: its line reference put back where it stood, before
    the text or, with pointerFirst, after the pointer that led it ("[continued from image 204] [1] of the water"). */
export function restoreItem(p) {
  if (!p.lines) return p.text;
  if (!p.pointerFirst) return `[${p.lines}] ${p.text}`;
  const m = /^\[(?:continued from|continues on) image \d+\]\s*/.exec(p.text);
  return m ? `${m[0]}[${p.lines}] ${p.text.slice(m[0].length)}` : null;
}
export const ID_RE =/^c\d{2}-[pnvgr]\d{2,}$/;
const LETTER = { para: 'p', row: 'r', note: 'n', gap: 'g' };

class Refusal extends Error {}
const must = (ok, msg) => { if (!ok) throw new Refusal(msg); };

/* ---------- the quotations in the apparatus: a list, never a cut (the owner's decision of 5 December 2026: the rule
   that a quotation of a person appears only when it matches a text held in Bibliotheca is removed, and nothing is cut
   from the notes). The builder lists each quoted span of the apparatus with its place and the file of the book's own
   folder its words were found in, word for word, or "not matched" (QUOTES.txt beside the book's source, outside the
   repository). The list never fails the build and never changes a string. ---------- */
/** Lower case, letters, digits and their marks only, single spaces: the form a quotation and a text are compared in
    ("normalising case, spaces and punctuation"); Mommsen's <i> tags are no words. */
export const normQ = s => String(s ?? '').normalize('NFC').replace(/<\/?i>/g, '').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
/** A text in that form, between spaces, for whole-word finding. */
export const haystack = strings => ` ${strings.map(normQ).filter(Boolean).join(' \n ')} `;
// The forms a quotation takes in the apparatus: curly and straight double marks; curly and straight single marks, which
// open at the start or after white space, "(" or "[" and before a letter, and close before the end, white space or
// .,;:)?!] (an apostrophe inside, one followed by a letter, does not close them); «…» with no Arabic or Chinese letter
// in it («…» of the original's script is the original quoted, not a quotation of a person).
const QUOTE_FORMS = [
  /“([^“”]{1,400})”/g,
  /"([^"]{1,400})"/g,
  /(?<=^|[\s(\[])‘(?=\p{L})((?:[^‘’]|’(?=\p{L}))*?)’(?=$|[\s.,;:)?!\]])/gu,
  /(?<=^|[\s(\[])'(?=\p{L})((?:[^']|'(?=\p{L}))*?)'(?=$|[\s.,;:)?!\]])/gu,
  /«([^«»]{1,400})»/g,
];
const GUILLEMETS = QUOTE_FORMS[4];
const NOT_LATIN_QUOTE = /[\p{Script=Arabic}\p{Script=Han}]/u;
/** The quoted spans of a string: [{ s, e, text, content }] (UTF-16 offsets, the marks included in text), a span with
    at least one letter, of at most 400 characters, the first form above taking a place before a later one that
    overlaps it; in the order of the string. */
export function quotedSpans(str) {
  const t = String(str ?? ''), out = [];
  for (const re of QUOTE_FORMS) {
    for (const m of t.matchAll(re)) {
      if (m[1].length > 400 || !/\p{L}/u.test(m[1])) continue;
      if (re === GUILLEMETS && NOT_LATIN_QUOTE.test(m[1])) continue;
      const s = m.index, e = m.index + m[0].length;
      if (out.some(o => s < o.e && e > o.s)) continue;
      out.push({ s, e, text: m[0], content: m[1] });
    }
  }
  return out.sort((a, b) => a.s - b.s);
}
const HAN = /\p{Script=Han}/u;
/** Whether a quotation's words are in a text (haystack()): each piece between ellipses that has a word, as whole words
    (a piece in Chinese characters, which have no spaces between words, as characters in a row). */
export function foundIn(content, hay) {
  const pieces = String(content).split(/…|\.\.\./).map(normQ).filter(Boolean);
  return pieces.length > 0 && pieces.every(p => (HAN.test(p) ? hay.includes(p) : hay.includes(` ${p} `)));
}
export const NOT_MATCHED = 'not matched';
/** The quotations of a book's apparatus, as served: [{ where, text, match }]. apparatus: [[where, string]]; texts:
    [{ name, hay }] in the order they are tried (the first that holds every word is named); a quotation found in none
    is NOT_MATCHED. */
export function quoteList(apparatus, texts) {
  const out = [];
  for (const [where, s] of apparatus) for (const q of quotedSpans(s)) {
    const hit = texts.find(x => foundIn(q.content, x.hay));
    out.push({ where, text: q.text, match: hit ? hit.name : NOT_MATCHED });
  }
  return out;
}
/** The strings of a built book's apparatus, with their places: the introduction and its sources; each part's notes,
    glossary and voices; a manuscript page's notes, overlap notes, its table's notes and its picture's description (the
    page's own text, its margins, catchword, captions and labels, is no apparatus: PAGE_FIELDS, PICTURE_PAGE). */
export function apparatusStrings(head, parts) {
  const out = [];
  const push = (where, v) => { if (typeof v === 'string') out.push([where, v]); else if (Array.isArray(v)) v.forEach((y, i) => push(`${where}[${i}]`, y)); else if (v && typeof v === 'object') for (const [k, y] of Object.entries(v)) push(`${where}.${k}`, y); };
  const notesOf = (where, v, key = '') => { if (typeof v === 'string') { if (/note/i.test(key)) out.push([where, v]); } else if (Array.isArray(v)) v.forEach((y, i) => notesOf(`${where}[${i}]`, y, key)); else if (v && typeof v === 'object') for (const [k, y] of Object.entries(v)) (/note/i.test(k) ? push(`${where}.${k}`, y) : notesOf(`${where}.${k}`, y, k)); };
  push('intro', head.intro);
  push('introSources', head.introSources);
  for (const p of parts) {
    const w = `c${pad2(p.chapter)}`;
    for (const k of ['notes', 'glossary', 'voices']) push(`${w}.${k}`, p[k]);
    for (const pg of p.pages || []) {
      const at = `${w}.image ${pg.n}:${pg.seg}`;
      for (const k of ['notes', 'overlapNote']) push(`${at}.${k}`, pg[k]);
      const pic = pg.picture;
      if (pic && typeof pic === 'object' && !Array.isArray(pic)) {
        for (const [k, v] of Object.entries(pic)) {
          if (PICTURE_PAGE.test(k)) continue;
          if (k === 'items' && Array.isArray(v)) v.forEach((it, i) => { for (const [k2, v2] of Object.entries(it || {})) if (!PICTURE_PAGE.test(k2)) push(`${at}.picture.items[${i}].${k2}`, v2); });
          else push(`${at}.picture.${k}`, v);
        }
      } else push(`${at}.picture`, pic);
      if (pg.table) notesOf(`${at}.table`, pg.table);
    }
  }
  return out;
}
/** Every string of a value, deep. */
export const stringsDeep = (v, out = []) => {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach(x => stringsDeep(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach(x => stringsDeep(x, out));
  return out;
};

/* ---------- what a reader cannot follow (second readers, step 4: truth 1, 8 and 10) ---------- */
// A file of the translation's working folder, named after a sentence of the introduction or a note ("(survey/rights.md)",
// "(see SOURCE.md)") or in a closing "See source/SOURCE.md section 4.": none is on the site, so the reader's copy drops
// the reference and keeps the sentence. A reference with words after it ("(survey/structure.md: …)") is left as it is.
const MD_PATH = String.raw`(?:[\w-]+\/)*[\w.-]+\.md(?: sections? \d+(?: and \d+)?)?`;
export const INTERNAL_REF = new RegExp(String.raw`\s*\((?:see )?${MD_PATH}\)|\s*See ${MD_PATH}\.`, 'g');
// A file on the owner's disk named in brackets ("(C:/Users/…/STUDY.md)", in the held books' sources): dropped likewise.
const PRIVATE_REF = /\s*\((?:see )?(?:[A-Za-z]:[\\/]|[\\/]Users[\\/])[^()]*\)/g;
export const readerText = s => (typeof s === 'string' ? s.replace(INTERNAL_REF, '').replace(PRIVATE_REF, '') : s);
const readerDeep = v => (typeof v === 'string' ? readerText(v) : Array.isArray(v) ? v.map(readerDeep)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, readerDeep(x)])) : v);
/** A web address (an introduction's source is shown only when the reader can open it). */
export const WEB_URL = /^https?:\/\//;
/** An introduction's sources as the reader gets them: one entry per web address, { sentence, url, revision?, read,
    fact }. A source is given as url (the Edict) or as source, a string, "a ; b" or an array, with what was read there
    as says (the Chinese books; second readers, step 4: fidelity 1, where every one of them was lost). An address that
    is no web address (a working file, a path on the owner's disk) is dropped, and an entry left with none. */
export function readerSources(list) {
  const out = [];
  for (const x of list || []) {
    const raw = x.url ?? x.source;
    const urls = (Array.isArray(raw) ? raw : String(raw ?? '').split(/\s*;\s*/)).map(u => String(u).trim());
    const revs = x.revision == null ? [] : String(x.revision).split(/\s*;\s*/);
    urls.forEach((given, i) => {
      if (!WEB_URL.test(given)) return;
      // an address followed by words in brackets (the Zhenla's "… (the editors' notice, scan pages 58 and 59 …)"):
      // the address is linked and the words go after what was read there, unchanged (BI-36)
      const [, url, where] = /^(\S+)\s+(\(.*\))$/s.exec(given) || [null, given, null];
      const rev = x.revision == null ? undefined : urls.length === 1 ? x.revision : revs.length === urls.length ? (/^\d+$/.test(revs[i]) ? Number(revs[i]) : revs[i]) : x.revision;
      const fact = x.fact ?? x.says;
      out.push(readerDeep({ sentence: x.sentence, url, ...(rev === undefined ? {} : { revision: rev }), read: x.read, fact: where ? [fact, where].filter(Boolean).join(' ') : fact }));
    });
  }
  return out;
}
/** A path on a private disk, or a user's folder: never in a served file. */
export const PRIVATE_PATH = /\b[A-Za-z]:[\\/]|\bOneDrive\b|[\\/]Users[\\/]/i;

/* ---------- the working-file names (the main session's ruling R2, step 4 round 3) ---------- */
/** A working file's name in a served string (outside a web address): a .md, .json or .tsv file, a script (.js, .mjs,
    .ps1, .py), a batch id ("batch b070", a bare "b033"), a judge's or third reader's folder ("work-judge-b015",
    "work-third-b007"), the scratchpad, the control folder ("control/sources"), a machine reading's file ("toronto_djvu"),
    a half-picture or crop file ("halves/pNNN-top.jpg", "24-*.png", "a244-*", "crop (d261-r4)", "crops g05") or a
    drive path (second readers, step 4 round 3: the bare batch ids, folders, crops and scripts were still served). The
    build refuses a book that keeps one; tests/bibliotheca-translated.test.mjs reads every served string with it. */
export const WORKING_FILE = new RegExp([
  String.raw`[\w./*+-]*\.(?:md|json|tsv|js|mjs|ps1|py)\b`, String.raw`\bbatch b\d+`, String.raw`\b[A-Za-z]:[\\/]`,
  String.raw`\bb\d{3}\b`, String.raw`\bwork-(?:judge|third)\b`, String.raw`\bscratch(?:pad)?\b`, String.raw`\bcontrol\/sources\b`,
  String.raw`_djvu\b`, String.raw`\bhalves\/`, String.raw`\bp(?:NNN|\d{3})-(?:top|bottom)\b`, String.raw`(?<![\w*\/-])[\w*-]+\.(?:png|jpg)\b`,
  String.raw`(?:^|[\s(,\/])[a-z]?\d{1,3}-\*`, String.raw`\b[Cc]rops? \(?(?:[A-Za-z]{1,2}\d{1,3}[A-Za-z]{0,4}(?:-[A-Za-z0-9]+)?|\d{2,3}-r\d+|[a-z]_[a-z]+)\b`,
  String.raw`\bfiles [a-z]{1,2}\d{1,3}\b`,
].join('|'), 'u');
/** A web address in a string (left as it is). */
export const URL_SPAN = /https?:\/\/[^\s"'<>«»]*[^\s"'<>«».,;:)\]]/g;
/** A file's title on Wikimedia Commons or Wikisource, which a note names as it names a web address ("File:Max Weber -
    Politik als Beruf Seite 45.jpg", "Seite:… Seite 01.jpg", Commons file "… Seite 33.jpg": BI-36), left as it is and
    no working file; and the two together, the spans the table never touches. */
export const FILE_TITLE = /(?:\bFile:|\bSeite:|\bCommons file ")[^"”\n]*?\.(?:jpe?g|png|djvu|pdf)\b/g;
const KEPT_SPAN = new RegExp(`${URL_SPAN.source}|${FILE_TITLE.source}`, 'g');
// The reading files of the Fixed Stars' batches and trial, and the judges' crops and folders: named in a list in
// brackets, they are dropped from it; elsewhere they are named for what they are (below).
const READING = String.raw`(?:(?:batches|trial|survey)\/)?(?:b\d{3}(?:-(?:A|B|third))?|p\d{3}-[AB]|pages-\d{3}-\d{3}|b\d{3}cmp)\.json`;
// a judge's or third reader's folder, with the scratchpad it stands in and what is named inside it
// ("work-judge-b015/c*", "work-third-b007/", "scratchpad work-judge-b064/a244-*", "work-judge-b056/lines.ps1")
const WORKDIR = String.raw`(?:(?:in )?(?:the )?(?:judge's )?scratch(?:pad)?(?: folder)? )?(?:scratchpad\/fixed-stars\/)?work-(?:judge|third)-b\d{3}(?:\/[^\s,;:()]*)?`;
const CROP = String.raw`(?:[\w*-]+\/)*[\w*-]+\.(?:png|jpg)`;
const DROPPABLE = `(?:${READING}|${WORKDIR}|${CROP})`;
const SEP = '(?:, |; | and )';
// a crop's own name ("d261-r4", "d48-l20l", "a245-*", "24-*.png", "29-r1", "k13*", "e*", "d/"), and a list of crops
// and folders as the judges wrote them ("work-judge-b066/c01 to c10, d01 to d03", "crops a01 to a16, d01")
const CROP_ID = String.raw`(?:[a-z]?\d{1,3}-(?:\*|r\d+)(?:\.(?:png|jpg))?|[A-Za-z]{1,2}\d{1,3}[A-Za-z]{0,4}(?:-[A-Za-z0-9]+)?\*?|[a-z]{1,2}\*|[a-z]\/|[a-z]_[a-z]+)`;
const CROP_ITEM = String.raw`(?:files )?(?:crops )?(?:${WORKDIR}|${CROP}|${CROP_ID})`;
const CROP_LIST = String.raw`${CROP_ITEM}(?:(?:, |; |: | to | and | in )${CROP_ITEM})*`;
// a list in brackets that is a list of crops: it says "crop" or names a folder, a pattern (*) or a picture file
const CROPS_NAMED = /^\s*\(?crops?\b|work-|\*|\.(?:png|jpg)\b|\/\)?$/;
const PK1915 = "Peters and Knobel, Ptolemy's Catalogue of Stars, 1915";
const MD = (name, after) => [new RegExp(String.raw`(?:VM_TRANSLATIONS\/[\w-]+\/)?${name}`, 'g'), after];
const SURVEY = what => `Vitruvian Manager's survey of the manuscript's ${what}`;
const DJVU = (stem, name) => [new RegExp(String.raw`(?:control\/)?(?:sources\/)?${stem}_djvu\.txt`, 'g'), `the machine reading of ${name}`];
/** The one table (R2): [pattern, replacement], in order. A replacement is a string ($1 and the like allowed) or a
    function of the match. */
export const WORKING_REFS = [
  // the judges' crops and folders (second readers, step 4 round 3): a sentence that only lists them, dropped ("Crops in
  // scratchpad work-judge-b064/a245-*, b245-*, d245-*."); a bracket that only lists them, dropped ("(crops in
  // work-third-b007/)", "(work-judge-b015/c*, e*, f*)", "(crops g05, b10, f02)"); after "crop" or "crops", the bracket
  // of their names dropped ("The crop (d261-r4) shows"); before words, the names dropped ("(crops f01, h07, four
  // times)" → "(crops, four times)"); a folder before a colon and words, dropped
  [new RegExp(String.raw`\s*Crops ${CROP_LIST}\.(?=\s|$)`, 'g'), ''],
  [new RegExp(String.raw`\s*\((?:crops? )?(?:in )?${CROP_LIST}\)`, 'g'), m => (CROPS_NAMED.test(m) ? '' : m)],
  [new RegExp(String.raw`\b(crops?) \(${CROP_LIST}\)`, 'g'), '$1'],
  [/\b(crops) \(tiL, tiR, head, r1L, r1R, q1 to q3, o5, grid, tot2L, cw\)/g, '$1'],
  [/\(crops (\d{2,3})-r(\d+) to \1-r(\d+) and per-cell crops\)/g, '(crops of rows $2 to $3 and per-cell crops)'],
  [new RegExp(String.raw`\((crops?) (?:in )?${CROP_LIST}(?=[,;:] )`, 'g'), (m, c) => `(${c}`],
  [new RegExp(String.raw`\b(crops?) \(${CROP_LIST}, `, 'g'), '$1 ('],
  // in running words, after "crop" or "crops": the names dropped ("crop c10 shows", "(judge, crop e01)", "rotated crops
  // b09 and e11")
  [new RegExp(String.raw`\b([Cc]rops?) ${CROP_LIST}(?![\w*\/-])`, 'g'), '$1'],
  // a list of the crops' files at the end of a bracket ("(scale 2 to 4, files c01-c20, d01-d15, …)")
  [new RegExp(String.raw`,\s*files ${CROP_LIST}(?=\))`, 'g'), ''],
  [/\bwork-(?:judge|third)-b\d{3}: /g, ''],
  [/ in the judge's scratch folder\b/g, ''],
  [/\s*\(a copy run in the scratchpad\)/g, ''],
  // a script named in brackets, dropped ("(copycmp64.js)", "(shelf.mjs, checkRights)")
  [/\s*\((?:[\w-]+\/)*[\w-]+\.(?:js|mjs|ps1|py)(?:, [a-z]+[A-Z]\w*)?\)/g, ''],
  // a batch named by its id alone (R2: dropped)
  [/,\s*b\d{3}(?=\))/g, ''],
  [/\s*\(b\d{3}\)/g, ''],
  [/\(as in b\d{3}\)/g, "(as in another batch's reading)"],
  [/\bthe judge of b\d{3}\b/g, 'the judge of its batch'],
  // the control folder, named as control/README.md names what is in it: the controls, texts used for checking
  [/\(control\/sources, vizier (?:vizier-J-A\+A-544-A31-)?ptolema\.tsv\)/g, '(VizieR J/A+A/544/A31/ptolema)'],
  [/\bthe control sources in control\/sources\b/g, 'the control texts'],
  [/\bthe controls in control\/sources\b/g, 'the control texts'],
  [/\bno control in control\/sources\b/g, 'no control text'],
  [/\bcontrol\/sources\b(?!\/)/g, 'the control texts'],
  // a machine reading named by its file, or as "the djvu text"
  [/\b(?:peters-knobel-1915-)?(toronto|cornell)_djvu\b(?!\.txt)/g, (m, which, off, whole) => `the machine reading of the ${which[0].toUpperCase()}${which.slice(1)} scan of ${PK1915}${whole.startsWith(' line', off + m.length) ? ',' : ''}`],
  [/\bthe djvu text\b/g, 'the machine reading'],
  // the reading files: in a list in brackets, dropped (the whole bracket when it holds nothing else)
  [new RegExp(String.raw`\s*\(${DROPPABLE}(?:${SEP}${DROPPABLE})*\)`, 'g'), ''],
  // a pair named in the sentence itself
  [new RegExp(String.raw`\b(?:batches\/|trial\/)?(b\d{3}|p\d{3})-A(?:\.json)? \(reader A\) and (?:batches\/|trial\/)?\1-B(?:\.json)? \(reader B\)`, 'g'), 'readers A and B'],
  [new RegExp(String.raw`\b(?:batches\/|trial\/)?(b\d{3}|p\d{3})-A(?:\.json)?,? and (?:batches\/|trial\/)?\1-B(?:\.json)?`, 'g'), 'the two readings'],
  [/(?:(?:the half-pictures|the halves|the pictures) )?(?:halves\/)?\bp(\d{3}|NNN)-top(?:\.jpg)? and (?:halves\/)?p\1-bottom(?:\.jpg)?/g, 'the top and bottom half-pictures'],
  // one item of a list in brackets
  [new RegExp(String.raw`\(${DROPPABLE}${SEP}`, 'g'), '('],
  [new RegExp(String.raw`${SEP}${DROPPABLE}(?=[),;])`, 'g'), ''],
  [/ as (?:batches\/)?b\d{3}\.json writes them/g, " as the batch's reading writes them"],
  [/the spellings of (?:batches\/)?b\d{3}\.json/g, "the spellings of the batch's reading"],
  [/,? as in (?:batches\/)?b\d{3}\.json/g, ''],
  [/ in (?:the )?(?:scratchpad )?(?:folder )?(?:scratchpad\/fixed-stars\/)?work-(?:judge|third)-b\d{3}\/?/g, ''],
  [/\s*\((?:copied to|copy in|adapted copy in) [^()]*\)/g, ''],
  [/\s*\(english\/\*\.json\)/g, ''],
  [/, batch b\d{3}\b/g, ''],
  [/\bbatch b\d{3}'s\b/g, "this batch's"],
  [/\bbatch b\d{3}\b/g, 'this batch'],
  // what is left of them, named
  [/(?:batches\/|trial\/)?\b(?:b\d{3}|p\d{3})-third(?:\.json)?\b/g, 'the third reading'],
  [/(?:batches\/|trial\/)?\b(?:b\d{3}|p\d{3})-([AB])(?:\.json)?\b/g, "reader $1's reading"],
  [/(?:batches\/|trial\/)?\bb\d{3}cmp\.json/g, "the comparison of the batch's readings"],
  [/(?:survey\/)?\bpages-\d{3}-\d{3}\.json/g, "the readers' map of those pages"],
  [/(?:batches\/|trial\/)?\bb\d{3}\.json/g, "the batch's reading"],
  // the judges' scripts and half-pictures
  [/\btrial\/work-judge\/compare\.js|\bthe trial's compare\.js/g, "the trial's comparison script"],
  [/(?:[\w-]+\/)*\b[\w-]*(?:compare|cmp)[\w-]*\.js\b/g, 'the comparison script'],
  [/(?:[\w-]+\/)*\b[\w-]+\.(?:js|mjs|ps1|py)\b/g, 'a script'],
  [/(?:halves\/)?\bp(?:\d{3}|NNN)-top\/bottom(?:\.jpg)?/g, 'the top and bottom half-pictures'],
  [/(?:halves\/)?\bp(?:\d{3}|NNN)-(top|bottom)(?:\.jpg)?\b/g, 'the $1 half-picture'],
  // the checking catalogues, by the names control/README.md gives them
  [/(?:control\/)?(?:sources\/)?(?:vizier-J-A\+A-544-A31-)?\bptolema\.tsv/g, 'VizieR J/A+A/544/A31/ptolema'],
  [/(?:control\/)?(?:sources\/)?(?:vizier-J-A\+A-544-A31-)?\bulughbeg\.tsv/g, 'VizieR J/A+A/544/A31/ulughbeg'],
  [/(?:control\/)?(?:sources\/)?\bvizier-V-61-jaschek-manitius\.tsv/g, 'VizieR V/61'],
  [/(?:control\/)?(?:sources\/)?[\w.+-]+\.tsv\b/g, 'the catalogue file used for checking'],
  DJVU(String.raw`peters-knobel-1915-toronto`, "the Toronto scan of Peters and Knobel, Ptolemy's Catalogue of Stars, 1915"),
  DJVU(String.raw`peters-knobel-1915-cornell`, "the Cornell scan of Peters and Knobel, Ptolemy's Catalogue of Stars, 1915"),
  DJVU(String.raw`knobel-1917-ulugh-beg`, "Knobel, Ulugh Beg's Catalogue of Stars, 1917"),
  DJVU(String.raw`notices-extraits-12-1831-caussin`, 'Notices et extraits vol. 12, 1831'),
  DJVU(String.raw`schjellerup-1885-mnras`, "Schjellerup's 1885 letter in MNRAS 45"),
  DJVU(String.raw`knobel-1885-mnras-sufi-magnitudes`, "Knobel's 1885 paper on al-Sufi's star magnitudes, MNRAS 45"),
  DJVU(String.raw`gore-1883-mnras-schjellerup-identifications`, "Gore's 1883 notes on Schjellerup's identifications, MNRAS 43"),
  [/(?:control\/)?\bconstellations\.json/g, "the list of the 48 figures in al-Sufi's order used for checking"],
  // Vitruvian Manager's own working notes (the ruling's names)
  MD(String.raw`(?:survey\/)?\bstructure\.md(?::\d+(?:-\d+)?)?`, SURVEY('structure')),
  MD(String.raw`(?:survey\/)?\brights\.md(?::\d+(?:-\d+)?)?`, SURVEY('rights')),
  MD(String.raw`(?:survey\/)?\bidentification\.md(?::\d+(?:-\d+)?)?`, SURVEY('identification')),
  MD(String.raw`(?:trial\/report\.md|\bREPORT\.md)(?::\d+(?:-\d+)?)?`, "Vitruvian Manager's report on this version"),
  [/(?:source\/)?\bSOURCE\.md spot check of scan page (\d+)/g, "Vitruvian Manager's note on the source, in its spot check of scan page $1"],
  MD(String.raw`(?:source\/)?\bSOURCE\.md(?:,? sections? \d+(?: and \d+)?)?`, "Vitruvian Manager's note on the source"),
  MD(String.raw`(?:control\/)?\bREADME\.md(?:,? ?§ ?\d+(?:\.\d+)?)?`, 'the list of printed versions used for checking'),
  MD(String.raw`(?:[\w-]+\/)*\bstyle-sheet\.md`, "Vitruvian Manager's style sheet for this version"),
];
const tidyRefs = s => s.replace(/(comparison script) \(the comparison script\)/g, '$1').replace(/\bthe two readings the two readings\b/g, 'the two readings').replace(/\(\s*\)/g, '').replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')').replace(/ {2,}/g, ' ').replace(/ ([,.;:])/g, '$1');
const sentenceStart = before => /(?:^|[.!?]\s+|^\s*\[?Editor's note:\s*)$/.test(before);
/** s with each working-file name replaced by the table, web addresses left as they are; each replacement logged
    { where, before, after } (log null: not logged). */
export function workingRefs(s, where = '', log = null) {
  if (typeof s !== 'string' || !s) return s;
  const pieces = [];
  let at = 0;
  for (const m of s.matchAll(KEPT_SPAN)) { pieces.push([s.slice(at, m.index), true], [m[0], false]); at = m.index + m[0].length; }
  pieces.push([s.slice(at), true]);
  let changed = false;
  const out = pieces.map(([p, text]) => {
    if (!text) return p;
    for (const [re, rep] of WORKING_REFS) {
      p = p.replace(re, (...a) => {
        const m = a[0], off = a[a.length - 2], whole = a[a.length - 1];
        let after = typeof rep === 'function' ? rep(...a) : !rep.includes('$') ? rep : m.replace(new RegExp(re.source, re.flags.replace('g', '')), rep);
        if (after === m) return m; // a rule that looked and left it (a bracket that is no list of crops)
        if (after && sentenceStart(whole.slice(0, off))) after = after[0].toUpperCase() + after.slice(1);
        if (log) log.push({ where, before: m.trim(), after });
        changed = true;
        return after;
      });
    }
    return p;
  }).join('');
  return changed ? tidyRefs(out) : out;
}
/** The working-file names left in served values (web addresses left out): [{ where, text }] (text: the name with what
    stands round it). */
export function servedWorkingRefs(values) {
  const out = [];
  const walk = (v, where) => {
    if (typeof v === 'string') {
      const s = v.replace(KEPT_SPAN, ' ');
      const m = WORKING_FILE.exec(s);
      if (m) out.push({ where, text: s.slice(Math.max(0, m.index - 50), m.index + m[0].length + 30) });
      return;
    }
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${where}[${i}]`));
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
  };
  values.forEach((v, i) => walk(v, i ? `part ${v.chapter}` : 'book'));
  return out;
}
/** Every string of v through workingRefs, except under the keys skip names (the original text, the Persian). */
export function workingRefsDeep(v, where, log, skip = /^(?:originals|persian)$/) {
  if (typeof v === 'string') return workingRefs(v, where, log);
  if (Array.isArray(v)) return v.map((x, i) => workingRefsDeep(x, `${where}[${i}]`, log, skip));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, skip.test(k) ? x : workingRefsDeep(x, `${where}.${k}`, log, skip)]));
  return v;
}
/** An English paragraph with the table applied inside Vitruvian Manager's own "[Editor's note: …]" remarks only: the
    translated text is never touched. */
export function editorNoteRefs(s, where = '', log = null) {
  if (typeof s !== 'string' || !s.includes("[Editor's note:")) return s;
  let out = '', at = 0;
  for (let i = s.indexOf("[Editor's note:"); i >= 0; i = s.indexOf("[Editor's note:", at)) {
    let depth = 0, j = i;
    for (; j < s.length; j++) { if (s[j] === '[') depth++; else if (s[j] === ']' && --depth === 0) break; }
    out += s.slice(at, i) + workingRefs(s.slice(i, j + 1), where, log);
    at = j + 1;
  }
  return out + s.slice(at);
}

/* ---------- shared pieces ---------- */
const aiTranslator = made => ({ name: 'Claude', kind: 'ai', model: 'Claude', died: null, made, reviewedBy: 'ai' });
const scholarOf = label => {
  const m = /scholar of (.+?)\./.exec(label || '');
  must(m, 'the book\'s own label names no "scholar of …"');
  return m[1];
};
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const num = w => (/^\d+$/.test(w) ? Number(w) : NUM_WORDS[String(w).toLowerCase()]);
const NUMBERING_WORK = 'work-chapter+vm';

// The Edict's and the Fixed Stars' label facts, from the design (VM-MARKS-DESIGN-4DEC.md l.88 and l.91) and the
// architect's specification (2.2); the held books' are derived from their fields.
export const EDICT_CITATION = "Theodor Mommsen's Latin and Greek text of the edict, as printed in Hugo Blümner, Der Maximaltarif des Diocletian (Berlin, 1893)";
export const FS_CITATION = 'the page pictures of one manuscript: Columbia University, Rare Book & Manuscript Library, MS Or 442, Kitāb-i Ṣuwar al-kawākib, which is undated';
const FS_EXTRA = [
  "Columbia's catalogue names no translator.",
  "Vitruvian Manager's AI survey identifies the text from its wording, with high confidence but not certainty, as Naṣīr al-Dīn al-Ṭūsī's Persian translation of al-Ṣūfī's Book of the Fixed Stars, finished in 1250.",
  "The opening is lost, with the translator's preface and name.",
  'Leaves are lost in several chapters, the Corvus chapter entirely.',
  'The Triangulum description was never copied.',
  // R7 (a): checked against sections[3].gaps[2].lost ("The table of the Southern Fish and any colophon: the copy ends
  // with image 266"), chapter 47's pages (its text on images 264 to 266) and survey/structure.md
  'The copy breaks off in the Southern Fish chapter: its table and any colophon are lost.',
  'Some leaves are bound out of order; they are shown here in the order of the text, each with its image number.',
  'Each gap is noted where it falls.',
];
const FS_EXTRA_SOURCES = [
  'survey/rights.md:50',
  'survey/identification.md; translator.confidence and translator.finished',
  'sections[0].gaps[0].lost; survey/identification.md:172-175',
  'sections[].gaps',
  'sections[1].gaps[3]',
  'sections[3].gaps[2]',
  'manuscript.structureNotes',
  'sections[].gaps',
];
const FS_AFTER_CHECK = ['Each number is shown as the letters read on the page, followed by the value Claude reads in them; a doubtful one is marked in both and never guessed.'];
const FS_LICENCES = 'Page pictures: Columbia University, Rare Book & Manuscript Library, MS Or 442, public domain (Public Domain Mark 1.0), via OPenn and the Internet Archive (ldpd_14649868_000). Digitised by the Muslim World Manuscripts Project, funded by CLIR.';
// The Fixed Stars' introduction names after each sentence the survey file its facts come from ("(survey/rights.md)"),
// which the reader cannot open (second readers, step 4: truth 3, fidelity 4). The reader is given instead the public
// records each file lists as opened for those facts, by its own names, all read on 25 November 2026
// (VM_TRANSLATIONS/fixed-stars/survey): rights.md (the catalogue's MARC fields 100, 264, 300, 500 and 700, and OPenn's
// record of the pictures' rights; its "Sources"); identification.md (the translation finished on 25 Dhu al-Qa'da 647 AH,
// from Gholamiyeh and Beigbabapour, 1 April 1250 by van Gent's conversion; the six passages and the autograph, Aya
// Sofya 2595, from Aminian; its section 2 and "Sources"); structure.md (compiled from the readers' maps of the
// Internet Archive item's 284 page pictures; its first lines).
// The records, by the names the surveys' "Sources" give them.
const R = {
  marc: ['https://archive.org/download/ldpd_14649868_000/ldpd_14649868_000_marc.xml', 'the Internet Archive MARC record'],
  openn: ['https://openn.library.upenn.edu/Data/0032/html/ms_or_442.html', 'the OPenn item page'],
  tei: ['https://openn.library.upenn.edu/Data/0032/ms_or_442/data/ms_or_442_TEI.xml', 'the OPenn TEI'],
  iaItem: ['https://archive.org/details/ldpd_14649868_000', 'the Internet Archive item page'],
  gholamiyeh: ['https://ensani.ir/fa/article/download/321242', 'M. Gholamiyeh and Y. Beigbabapour, Payam-i Baharistan 2/4 no. 15 (1391 Sh.)'],
  vanGent: ['https://webspace.science.uu.nl/~gent0113/alsufi/alsufi_manuscripts.htm', 'R.H. van Gent, al-Sufi manuscripts'],
  aminian: ['https://ensani.ir/fa/article/download/417495', 'M. Aminian, Pazhuhish-ha-yi lughavi 13 (1397 Sh.)'],
  pictures: ['https://archive.org/details/ldpd_14649868_000', 'the page pictures of Internet Archive item ldpd_14649868_000'],
};
// R11 (step 4 round 3): each of the eleven sentences checked against its survey file. Where the survey ties the fact to
// one named record, that record alone is named, with the fields it gives; otherwise the survey is named with the records
// it read for the fact. rights.md: the author and his dates from MARC 100, 240 and 245 (its section 3); the shelfmark
// from MARC 500, OPenn's "Call number" and the TEI (section 1); the date and place from MARC 500 and 264, OPenn and the
// TEI (section 2); the leaves, script and lines from MARC 300 and 500 and OPenn (sections 2 and 3); the owner from MARC
// 500 and 700 (section 2); the rights from OPenn's item page and TEI, the pictures from the Internet Archive item
// (sections 5 and 8). identification.md: the translator and date from Gholamiyeh and Beigbabapour, with van Gent's
// conversion, and the six passages and Aya Sofya 2595 from Aminian, all weighed by the survey. structure.md: compiled
// from the readers' maps of the Internet Archive item's page pictures.
const FS_INTRO_SOURCES = [
  { file: 'survey/rights.md', one: [R.marc, 'fields 100, 240 and 245'] },
  { file: 'survey/identification.md', survey: 'identification', records: [R.gholamiyeh, R.vanGent, R.aminian] },
  { file: 'survey/identification.md', survey: 'identification', records: [R.gholamiyeh, R.vanGent, R.aminian] },
  { file: 'survey/rights.md', survey: 'rights', records: [R.marc, R.openn, R.tei] },
  { file: 'survey/rights.md', survey: 'rights', records: [R.marc, R.openn, R.tei] },
  { file: 'survey/rights.md', survey: 'rights', records: [R.marc, R.openn] },
  { file: 'survey/rights.md', one: [R.marc, 'fields 500 and 700'] },
  { file: 'survey/structure.md', survey: 'structure', records: [R.pictures] },
  { file: 'survey/structure.md', survey: 'structure', records: [R.pictures] },
  { file: 'survey/structure.md', survey: 'structure', records: [R.pictures] },
  { file: 'survey/rights.md', survey: 'rights', records: [R.openn, R.tei, R.iaItem] },
];
/** The Fixed Stars' introduction's sources (R11): each sentence's records, by the survey file it names. */
function fsIntroSources(intro) {
  must(intro.length === FS_INTRO_SOURCES.length, `the Fixed Stars' introduction has ${intro.length} sentences; the builder knows the sources of ${FS_INTRO_SOURCES.length}`);
  return intro.flatMap((s, i) => {
    const m = /\((survey\/[\w.-]+\.md)\)\.?$/.exec(s), src = FS_INTRO_SOURCES[i];
    must(m && m[1] === src.file, `the Fixed Stars' introduction, sentence ${i + 1}, names ${m ? m[1] : 'no survey file'}, not ${src.file}`);
    if (src.one) return [{ sentence: i + 1, url: src.one[0][0], read: '2026-11-25', fact: `${src.one[0][1][0].toUpperCase()}${src.one[0][1].slice(1)}, ${src.one[1]}` }];
    const fact = `${SURVEY(src.survey)}, which read: ${listAnd(src.records.map(r => r[1]))}`;
    return src.records.map(([url]) => ({ sentence: i + 1, url, read: '2026-11-25', fact }));
  });
}

/* ---------- the adapters: book.json → { head, chapters, parts, english, originals, checks } ---------- */
// english: every English string of the source in order, with what the built book holds for it (for the proof);
// originals: every original string, likewise.

function edictRef(line) {
  if (line === 'heading (no line number)') return 'heading';
  let m = /^([^,\s]+),(\S+) to \1,(\S+)$/.exec(line);
  if (m) return `${m[1]},${m[2]}–${m[3]}`;
  m = /^(\S+) to (\S+)$/.exec(line);
  if (m) return `${m[1]}–${m[2]}`;
  return line;
}

function adaptEdict(t, E) {
  must(JSON.stringify(E.language.original) === JSON.stringify(['la', 'grc']), 'the Edict\'s languages are not ["la","grc"]');
  must(/^The original fields keep Mommsen's marks/.test(E.conventions.originalMarkup), 'the Edict\'s conventions.originalMarkup does not begin "The original fields keep Mommsen\'s marks" (R7 (b))');
  const credit = /"([^"]+)"/.exec(E.licence.sourceText.obliges);
  must(credit, 'the Edict\'s licence.sourceText.obliges quotes no credit sentence');
  const scholar = scholarOf(E.label);
  must(E.translation.scholarReview.includes(`No scholar of ${scholar} has checked`), 'the Edict\'s translation.scholarReview does not name the scholar its label names');
  const head = {
    format: FORMAT, slug: t.slug,
    title: E.title.short, shelf: shelfFor(t), titleOriginal: E.title.original, titleEnglishFull: E.title.english,
    author: { name: E.issuer.name, qid: E.issuer.qid, born: null, died: null, role: 'issuer', datesNote: E.issuer.datesNote },
    attribution: null,
    translator: aiTranslator(E.translation.date),
    editors: [{ name: E.edition.editor.name, qid: E.edition.editor.qid, died: E.edition.editor.died, diedSource: E.edition.editor.diedSource, role: E.bibliotheca.editors[0].role }],
    work: { ...E.bibliotheca.work }, era: [...E.bibliotheca.era], eraSource: E.date.sources[0], dateText: String(E.date.year),
    language: { original: [{ name: 'Latin', code: 'la' }, { name: 'Greek', code: 'grc' }], scholarOf: scholar, english: 'en-GB' },
    original: { madeBy: 'ai-transcription', marks: 'editor', checked: 'no person has compared them with the print' },
    edition: { citation: EDICT_CITATION, source: 'Internet Archive', id: E.edition.scan.id, url: E.edition.scan.url, published: E.edition.published, licence: E.licence.sourceText.name, credit: credit[1] },
    apparatus: ['introduction', 'notes'],
    selection: { parts: E.units.map(u => u.key), text: 'the titles and preamble, chapter 7, and chapter 17, lines 1 to 5' },
    marksUsed: null,
    brackets: { kind: 'editor-conjecture', by: 'Mommsen', scope: 'chapter 7' },
    refScheme: {
      form: '{section},{line}', edition: "Blümner 1893 (Mommsen's text)", year: 1893,
      parts: ['section', 'chapter', 'line'].map(level => ({ level, by: 'editor', name: 'Mommsen' })), key: null,
    },
    rights: { ...E.bibliotheca.rights, english: null },
    intro: E.intro, introSources: E.introSources,
    // R7 (b): the key says "The Latin and Greek" where the record says "The original fields" (a working name)
    originalKey: { editor: 'Mommsen', text: E.conventions.originalMarkup.replace(/^The original fields keep Mommsen's marks/, () => "The Latin and Greek keep Mommsen's marks") },
    labelFacts: {
      original: { kind: 'ai-transcription', lang: 'Latin and Greek', printYear: 1893, editor: 'Mommsen', checked: 'no person has compared them with the print' },
      numbering: { kind: 'editor', editor: 'Mommsen', sections: 'I,1 to IV,1.2', chapters: '7 and 17' },
      extra: [], afterCheck: [], licences: null,
    },
    labelCheck: { phrases: [longDate(E.translation.date), EDICT_CITATION, 'Latin or Greek'] },
    counts: { source: { doubtMarks: E.counts.doubtMarks, gapMarks: E.counts.gapMarks } },
  };
  const chapters = [], parts = [], english = [], originals = [];
  for (const u of E.units) {
    const paragraphs = u.passages.map(p => ({ id: p.id, kind: 'para', text: p.english, terms: [], ref: edictRef(p.line) }));
    u.passages.forEach((p, i) => { english.push([p.english, paragraphs[i].text]); originals.push([p.original, null, p.id]); });
    chapters.push({ n: u.chapter, key: u.key, heading: u.heading, title: u.title.english, titleOriginal: u.title.original, lang: u.language, words: 0, paragraphs });
    parts.push({
      slug: t.slug, chapter: u.chapter, lang: u.language, dir: 'ltr', marks: 'editor',
      originals: Object.fromEntries(u.passages.map(p => [p.id, p.original])),
      notes: Object.fromEntries(u.passages.map(p => [p.id, p.notes || []])),
      extras: Object.fromEntries(u.passages.map(p => [p.id, { printPage: p.page, doubtMarks: p.doubtMarks, gapMarks: p.gapMarks }])),
    });
  }
  return { head, chapters, parts, english, originals };
}

/* The rights of a Chinese book: its own finding (us, uk, eu, checked: the source's other rights fields are its
   working notes and are not served, and its basis is one of them, "Not set by this file …", so the reader is given
   the registry's wording instead (translated.mjs, basis: what Wikisource and Commons state and the author's dates,
   each fact checked here against the record's own field); the English's licence as the owner decided it (translated.mjs, english: the
   licence and the day; the address is the book's own licence.sourceText.url, which must be the licence's); and the
   people the owner decided carry no words into the text (translated.mjs, notCarried: the name and the day; the reason
   is the editor's own role field). */
function chineseRights(t, B) {
  const r = B.rights || {};
  must(t.basis && t.basis.text && Array.isArray(t.basis.rests) && t.basis.rests.length, `${t.slug}: the registry gives no rights wording (basis) for this book`);
  must([r.us, r.uk, r.eu].every(v => v == null), `${t.slug}: the record now states a finding of its own (rights.us, uk or eu), so the registry's wording, which says there is none, must be rewritten`);
  for (const [path, words] of t.basis.rests) {
    const v = path.split('.').reduce((o, k) => (o == null ? o : o[k]), B);
    must(typeof v === 'string' && v.includes(words), `${t.slug}: the rights wording rests on "${words}" in the record's ${path}, which does not hold it`);
  }
  const out = { us: null, uk: null, eu: null, basis: t.basis.text, checked: r.checked ?? null, english: null };
  if (t.english) {
    const url = B.licence?.sourceText?.url;
    must(url === ENGLISH_LICENCE.url && t.english.licence === ENGLISH_LICENCE.licence, `${t.slug}: the English's licence (${t.english.licence}) and the book's licence address (${url}) are not ${ENGLISH_LICENCE.licence} at ${ENGLISH_LICENCE.url}`);
    out.english = { licence: t.english.licence, url, decided: t.english.decided };
  }
  if (t.notCarried) {
    out.notCarried = Object.entries(t.notCarried).map(([name, d]) => {
      const ed = (B.editors || []).find(e => e.name === name);
      must(ed && ed.role, `${t.slug}: notCarried names ${name}, who is not among the book's editors with a role`);
      return { name, decided: d.decided, why: ed.role };
    });
  }
  return out;
}

function adaptChinese(t, B, kind) {
  const label = B.label, cm = CITATION_RE.exec(label);
  must(cm, `${t.slug}: the book's own label does not match CITATION_RE, so its citation cannot be read`);
  const salt = kind === 'salt';
  let checked;
  if (salt) {
    const m = /compared (\w+) of the (\d+) pages/.exec(B.edition.proofreading);
    must(m && num(m[1]), `${t.slug}: edition.proofreading gives no "compared N of the M pages"`);
    checked = `AI readers compared ${num(m[1])} of its ${m[2]} pages with the scan`;
  } else {
    const m = /Only (\w+) scan pages were compared/.exec(B.edition.proofreading);
    must(m && num(m[1]), `${t.slug}: edition.proofreading gives no "Only N scan pages were compared"`);
    const total = B.edition.pages.reduce((n, p) => { const r = /^(\d+)-(\d+)$/.exec(p.scanPages); must(r, `${t.slug}: scanPages "${p.scanPages}" is not a range`); return n + (+r[2] - +r[1] + 1); }, 0);
    checked = `AI readers compared ${num(m[1])} of its ${total} pages with the scan`;
  }
  const ns = B.chapters.map(c => c.n);
  let example = null;
  if (salt) {
    must(/juan 1\b/.test(B.titles.reading), `${t.slug}: the book is not juan 1`);
    const m = /'(\[[^\]]+\])'/.exec(B.conventions.speakerLabels);
    must(m, `${t.slug}: conventions.speakerLabels gives no bracketed example`);
    example = m[1];
  }
  const tl = B.licence.sourceText;
  const head = {
    format: FORMAT, slug: t.slug,
    title: B.title, shelf: shelfFor(t), titleOriginal: B.titles.original,
    author: { name: B.author.name, original: B.author.original, qid: null, born: null, died: null, role: salt ? B.author.role : 'author', dates: B.author.dates },
    attribution: null,
    translator: aiTranslator(B.translator.made),
    editors: salt ? [] : B.editors.map(e => ({ ...e })),
    work: { qid: B.work.qid, written: B.work.written, published: B.work.published, dateText: B.work.date },
    era: [...B.era], eraSource: salt ? B.work.date : B.eraNote, dateText: null,
    language: { original: [{ name: B.language.original.name, ...shortName(B.language.original.name), code: 'lzh-Hant' }], scholarOf: scholarOf(label), english: 'en-GB' },
    original: { madeBy: 'wikisource-typing', marks: 'none', checked },
    edition: salt
      ? { citation: cm[2], source: 'Chinese Wikisource', url: B.edition.url, revision: B.edition.revision, changes: [...B.edition.changes], textLicence: { name: tl.name, url: tl.url }, obligations: [...tl.obligations] }
      : { citation: cm[2], source: 'Chinese Wikisource', url: B.edition.indexPage, revision: B.edition.indexRevision, ...(B.edition.contents ? { contents: { url: B.edition.contents, revision: B.edition.contentsRevision } } : {}), pages: B.edition.pages.map(p => ({ chapter: p.chapter, juan: p.juan, url: p.url, revision: p.revision })), changes: [...B.edition.changes], textLicence: { name: tl.name, url: tl.url }, obligations: [...tl.obligations] },
    apparatus: ['introduction', 'notes', 'glossaries'],
    selection: { parts: ns, text: salt ? `book 1 (juan 1), chapters ${ns[0]} to ${ns.at(-1)}` : `chapters ${listAnd(ns.map(String))}` },
    marksUsed: null,
    brackets: salt ? { kind: 'vm-addition', by: 'vm', example } : null,
    refScheme: {
      form: salt ? '{juan}.{chapter}, VM {passage}' : '{chapter}, VM {passage}', edition: 'Sibu congkan', year: null, yearNote: B.edition.printDate,
      parts: [{ level: 'chapter', by: 'text', name: "the work's own" }, { level: 'passage', by: 'vm', name: "Vitruvian Manager's" }], key: null,
    },
    rights: chineseRights(t, B),
    ...(salt ? { speakers: B.speakers } : {}),
    intro: B.intro, introSources: B.introSources,
    labelFacts: { original: { kind: 'wikisource-typing', lang: 'Chinese', checked }, numbering: NUMBERING_WORK, extra: [], afterCheck: [], licences: 'cc-by-sa-wikisource' },
    labelCheck: { phrases: [longDate(B.translator.made), cm[2]] },
    counts: { source: { doubtMarks: B.counts.doubtMarks, gapMarks: B.counts.gaps } },
  };
  const chapters = [], parts = [], english = [], originals = [];
  for (const c of B.chapters) {
    const paragraphs = c.paragraphs.map((p, i) => {
      const id = `c${pad2(c.n)}-p${pad2(i + 1)}`;
      must(id === p.id, `${t.slug}: paragraph ${p.id} would be ${id}`);
      return { id, kind: 'para', text: p.text, terms: [], ref: salt ? `1.${c.n}, VM ${p.n}` : `${c.n}, VM ${p.n}`, ...(salt ? { speaker: p.speaker } : {}) };
    });
    c.paragraphs.forEach((p, i) => { english.push([p.text, paragraphs[i].text]); originals.push([p.original, null, p.id]); });
    chapters.push({ n: c.n, key: c.key, heading: c.heading, title: c.title, titleOriginal: c.titleOriginal, lang: 'lzh-Hant', words: 0, paragraphs });
    const extras = Object.fromEntries(c.paragraphs.map(p => [p.id, salt
      ? { ...(p.glyphs ? { glyphs: p.glyphs } : {}), ...(p.omittedSmallTypeNote ? { omittedSmallTypeNote: p.omittedSmallTypeNote } : {}), djvuPages: p.djvuPages }
      : { doubtMarks: p.doubtMarks }]));
    parts.push({
      slug: t.slug, chapter: c.n, lang: 'lzh-Hant', dir: 'ltr', marks: 'none',
      originals: Object.fromEntries(c.paragraphs.map(p => [p.id, p.original])),
      notes: Object.fromEntries(c.paragraphs.map(p => [p.id, p.notes || []])),
      extras, glossary: c.glossary,
      ...(salt ? { source: c.djvuPages } : { voices: c.voices, source: c.source }),
    });
  }
  return { head, chapters, parts, english, originals };
}

/* The Zhenla fengtu ji (BI-36, 23 December 2026): shaped as the two Chinese books are, from one Chinese Wikisource page
   of the Siku quanshu copy (as the Salt and Iron's edition is one page). The work is one juan of a general preface and
   forty headed sections: the headings are the copy's own, their numbers are counted by the record, and its four parts
   are Vitruvian Manager's, so a passage's ref is its section (§, the preface 0) and its number in the part, and the
   label says whose each number is. The editors' notice (tiyao), which the record keeps untranslated, the two title
   lines and the closing title are not served; each part's glossary, voices and source are, as the Xunzi's are; a
   passage's section, its scan and printed pages and the record's notes on the copy (sourceNote, corrected) are its
   extras. The editors of the copy (the Siku quanshu office) carry no words into the text (translated.mjs,
   notCarried). */
function adaptZhenla(t, B) {
  const label = B.label, cm = CITATION_RE.exec(label);
  must(cm, `${t.slug}: the book's own label does not match CITATION_RE, so its citation cannot be read`);
  must(B.language.original.code === 'lzh-Hant' && B.edition.source === 'Chinese Wikisource' && B.edition.indexPage == null, `${t.slug}: not one Chinese Wikisource page in traditional characters`);
  const m = /compared (\w+) of the (\d+) pages/.exec(B.edition.proofreading);
  must(m && num(m[1]), `${t.slug}: edition.proofreading gives no "compared N of the M pages"`);
  const checked = `AI readers compared ${num(m[1])} of its ${m[2]} pages with the scan`;
  must(/numbered 0 here, and forty sections numbered 1 to 40\. The numbers are not printed at the headings/.test(B.sectionsNote) && /VM's division/.test(B.conventions.parts), `${t.slug}: sectionsNote and conventions.parts do not say the section numbers and the parts are VM's`);
  must(B.chapters.every(c => c.paragraphs.every(p => !/\[[^\]]*\]/.test(p.text))), `${t.slug}: square brackets in the English, which the label does not explain`);
  const tl = B.licence.sourceText;
  const head = {
    format: FORMAT, slug: t.slug,
    title: B.title, shelf: shelfFor(t), titleOriginal: B.titles.original,
    author: { name: B.author.name, original: B.author.original, qid: null, born: null, died: null, role: 'author', dates: B.author.dates },
    attribution: null,
    translator: aiTranslator(B.translator.made),
    editors: B.editors.map(e => ({ ...e })),
    work: { qid: B.work.qid, written: B.work.written, published: B.work.published, dateText: B.work.date },
    era: [...B.era], eraSource: B.eraNote, dateText: null,
    language: { original: [{ name: B.language.original.name, ...shortName(B.language.original.name), code: 'lzh-Hant' }], scholarOf: scholarOf(label), english: 'en-GB' },
    original: { madeBy: 'wikisource-typing', marks: 'none', checked },
    edition: { citation: cm[2], source: 'Chinese Wikisource', url: B.edition.url, revision: B.edition.revision, changes: [...B.edition.changes], textLicence: { name: tl.name, url: tl.url }, obligations: [...tl.obligations] },
    apparatus: ['introduction', 'notes', 'glossaries'],
    selection: null,
    marksUsed: null,
    brackets: null,
    refScheme: {
      form: '§{section}, VM {passage}', edition: 'Siku quanshu (Wenyuan ge)', year: null, yearNote: B.edition.printDate,
      parts: [{ level: 'part', by: 'vm', name: "Vitruvian Manager's" }, { level: 'section', by: 'vm', name: "the copy's headings, counted by Vitruvian Manager" }, { level: 'passage', by: 'vm', name: "Vitruvian Manager's" }], key: null,
    },
    rights: chineseRights(t, B),
    intro: B.intro, introSources: B.introSources,
    labelFacts: { original: { kind: 'wikisource-typing', lang: 'Chinese', checked }, numbering: { kind: 'sections+vm', parts: B.chapters.length === 4 ? 'four' : String(B.chapters.length) }, extra: [], afterCheck: [], licences: 'cc-by-sa-wikisource' },
    labelCheck: { phrases: [longDate(B.translator.made), cm[2]] },
    counts: { source: { doubtMarks: B.counts.doubtMarks, gapMarks: B.counts.gaps } },
  };
  const chapters = [], parts = [], english = [], originals = [];
  for (const c of B.chapters) {
    const paragraphs = c.paragraphs.map((p, i) => {
      const id = `c${pad2(c.n)}-p${pad2(i + 1)}`;
      must(id === p.id && p.kind === 'para', `${t.slug}: paragraph ${p.id} would be ${id}, of kind para`);
      return { id, kind: 'para', text: p.text, terms: [], ref: `§${p.sectionN}, VM ${p.n}` };
    });
    c.paragraphs.forEach((p, i) => { english.push([p.text, paragraphs[i].text]); originals.push([p.original, null, p.id]); });
    chapters.push({ n: c.n, key: c.key, heading: c.heading, title: c.title, titleOriginal: c.titleOriginal, lang: 'lzh-Hant', words: 0, paragraphs });
    const extras = Object.fromEntries(c.paragraphs.map(p => [p.id, {
      section: p.section, sectionN: p.sectionN, ...(p.sectionStart ? { sectionStart: p.sectionStart } : {}), doubtMarks: p.doubtMarks, djvuPages: p.djvuPages, printedPages: p.printedPages,
      ...(p.sourceNote ? { sourceNote: p.sourceNote } : {}), ...(p.corrected ? { corrected: p.corrected } : {}),
    }]));
    parts.push({
      slug: t.slug, chapter: c.n, lang: 'lzh-Hant', dir: 'ltr', marks: 'none',
      originals: Object.fromEntries(c.paragraphs.map(p => [p.id, p.original])),
      notes: Object.fromEntries(c.paragraphs.map(p => [p.id, p.notes || []])),
      extras, glossary: c.glossary, voices: c.voices, source: c.source,
    });
  }
  return { head, chapters, parts, english, originals };
}

/* Weber's two lectures (BI-36, 23 December 2026): units of passages, as the Edict's record has them, from German
   Wikisource's pages at its level 4 (finished, proofread twice). Every passage's English, German and notes are kept as
   the record has them; each unit's terms list is its glossary, as the Chinese books' are; its page, paragraph and the
   record's notes on the print (sourceNote, sourceCorrected, corrected) are its extras. The lectures have no chapters:
   the units and their bracketed titles are Vitruvian Manager's, and a passage's ref is its page of the 1919 print and
   its number in the unit. Weber's spaced emphasis stays written *so*, in the English and the German, and the label says
   so. The unit's translator's note and review are working notes and are not served, as the models' are not. */
const GERMAN_EMPHASIS = "Words between asterisks, *so*, are Weber's emphasis (letter-spaced in the 1919 print), marked the same way in the German and the English.";
function germanChecked(t, E) {
  const pr = E.proofreading;
  must(/level 4/.test(pr), `${t.slug}: edition.proofreading does not give Wikisource's level 4`);
  let m = /compared single words or places with the scan images on (\w+) of the (\d+) text pages/.exec(pr);
  if (m) { must(num(m[1]), `${t.slug}: "${m[1]}" is no number`); return `AI readers compared single words or places with the scans on ${num(m[1])} of its ${m[2]} text pages`; }
  m = /compared only scan pages ([\d, and]+) with the transcription/.exec(pr);
  const span = /the lecture runs from p\. (\d+) to p\. (\d+)/.exec(E.transcludedFrom || '');
  must(m && span, `${t.slug}: edition.proofreading gives no count of the pages compared with the scans, or transcludedFrom no span of the lecture`);
  return `AI readers compared ${m[1].match(/\d+/g).length} of its ${+span[2] - +span[1] + 1} pages with the scans`;
}
function adaptGerman(t, W) {
  const label = W.label, cm = CITATION_RE.exec(label);
  must(cm, `${t.slug}: the book's own label does not match CITATION_RE, so its citation cannot be read`);
  must(W.language.original.code === 'de' && W.edition.source === 'German Wikisource', `${t.slug}: not German from German Wikisource`);
  must(/\*\.\.\.\*|\*word\*/.test(W.conventions.emphasis) && W.edition.changes.some(c => /letter-spaced|spaced \(gesperrt\)/.test(c)), `${t.slug}: conventions.emphasis and edition.changes do not say *…* is Weber's spaced emphasis`);
  const checked = germanChecked(t, W.edition);
  const tl = W.licence.sourceText;
  // the square brackets of the English that are no sign: the record's additions (conventions.squareBrackets), the
  // example one that does not follow a ⟨gap⟩ (the gloss, not the words a later edition supplies after the gap)
  const supplied = W.units.flatMap(u => u.passages.flatMap(p => [...p.english.matchAll(/\[[^[\]]*\]/g)].filter(x => !/⟨gap⟩\s*$/.test(p.english.slice(0, x.index))).map(x => x[0])));
  must(!supplied.length || /^Square brackets in the English mark words that are not in the 1919 print/.test(W.conventions.squareBrackets || ''), `${t.slug}: square brackets in the English, and conventions.squareBrackets does not say what they are`);
  const head = {
    format: FORMAT, slug: t.slug,
    title: W.title, shelf: shelfFor(t), titleOriginal: W.titles.original,
    author: { name: W.author.name, qid: W.author.qid, born: W.author.born, died: W.author.died, diedSource: W.author.sources[0], role: 'author', dates: W.author.dates },
    attribution: null,
    translator: aiTranslator(W.translator.made),
    editors: [],
    work: { qid: W.work.qid, written: W.work.written, published: W.work.published, dateText: W.work.date },
    era: [...W.era], eraSource: W.work.date, dateText: null,
    language: { original: [{ name: W.language.original.name, ...shortName(W.language.original.name), code: 'de' }], scholarOf: scholarOf(label), english: 'en-GB' },
    original: { madeBy: 'wikisource-proofread', marks: 'none', checked },
    edition: {
      citation: cm[2], source: 'German Wikisource', url: W.edition.url, revision: W.edition.revision, pageName: 'work page',
      ...(W.edition.indexPage ? { index: { url: W.edition.indexPage, revision: W.edition.indexRevision } } : {}),
      published: W.work.published, changes: [...W.edition.changes], textLicence: { name: tl.name, url: tl.url }, obligations: [...tl.obligations],
    },
    apparatus: ['introduction', 'notes', 'glossaries'],
    selection: null,
    marksUsed: null,
    brackets: supplied.length ? { kind: 'vm-addition', by: 'vm', example: supplied[0] } : null,
    refScheme: {
      form: '{page}, VM {passage}', edition: `the first edition (${W.work.published})`, year: W.work.published,
      parts: [{ level: 'page', by: 'edition', name: `the ${W.work.published} print` }, { level: 'passage', by: 'vm', name: "Vitruvian Manager's" }], key: null,
    },
    rights: chineseRights(t, W),
    intro: W.intro, introSources: W.introSources,
    labelFacts: {
      original: { kind: 'wikisource-proofread', lang: 'German', checked }, numbering: { kind: 'print-page+vm', work: 'lecture', print: String(W.work.published) },
      extra: [], afterCheck: [GERMAN_EMPHASIS],
      licences: { text: 'The German text is from German Wikisource under CC BY-SA 4.0; credits, revisions and changes are given below the text.' },
    },
    labelCheck: { phrases: [longDate(W.translator.made), cm[2], 'German Wikisource', 'CC BY-SA 4.0'] },
    counts: { source: { doubtMarks: W.counts.doubtMarks, gapMarks: W.counts.gapMarks } },
  };
  const chapters = [], parts = [], english = [], originals = [];
  for (const u of W.units) {
    must(u.language === 'de' && u.title.original == null, `${t.slug} ${u.key}: not German, or a unit title of Weber's own`);
    const paragraphs = u.passages.map((p, i) => {
      const id = `c${pad2(u.chapter)}-p${pad2(i + 1)}`;
      must(id === p.id && p.n === i + 1, `${t.slug}: passage ${p.id} would be ${id}`);
      return { id, kind: 'para', text: p.english, terms: [], ref: `${p.page}, VM ${p.n}` };
    });
    u.passages.forEach((p, i) => { english.push([p.english, paragraphs[i].text, p.id]); originals.push([p.original, null, p.id]); });
    chapters.push({ n: u.chapter, key: u.key, heading: u.heading, title: u.title.english, lang: 'de', words: 0, paragraphs });
    parts.push({
      slug: t.slug, chapter: u.chapter, lang: 'de', dir: 'ltr', marks: 'none',
      originals: Object.fromEntries(u.passages.map(p => [p.id, p.original])),
      notes: Object.fromEntries(u.passages.map(p => [p.id, p.notes || []])),
      extras: Object.fromEntries(u.passages.map(({ id, n, original, english: _e, notes, page, ...rest }) => [id, { printPage: page, ...rest }])),
      glossary: u.terms,
    });
  }
  return { head, chapters, parts, english, originals };
}

/* The Sousa Santos paper (BI-36, 23 December 2026): a journal article whose author is living, used under the CC BY
   4.0 licence its publisher (OpenEdition) states, so it goes by the licence route (shelf.mjs translatedLicenceReasons),
   not by death years. The rights are the record's own licence and attribution, with the registry's basis (each fact
   checked against the record's field) and the English's licence as decided (translated.mjs). */
function licensedRights(t, B) {
  const r = B.rights || {};
  must(t.basis && t.basis.text && Array.isArray(t.basis.rests) && t.basis.rests.length, `${t.slug}: the registry gives no rights wording (basis) for this book`);
  for (const [path, words] of t.basis.rests) {
    const v = path.split('.').reduce((o, k) => (o == null ? o : o[k]), B);
    must(typeof v === 'string' && v.includes(words), `${t.slug}: the rights wording rests on "${words}" in the record's ${path}, which does not hold it`);
  }
  must([r.us, r.uk, r.eu].every(v => v == null) && r.licence && r.attribution, `${t.slug}: the record states a public-domain finding, or gives no licence and attribution (rights.licence, rights.attribution)`);
  const url = B.licence?.sourceText?.url;
  must(t.english && t.english.licence === ENGLISH_LICENCE_BY.licence && url === ENGLISH_LICENCE_BY.url && r.licence.url === url, `${t.slug}: the English's licence (${t.english?.licence}), the source's licence address (${url}) and rights.licence.url are not ${ENGLISH_LICENCE_BY.licence} at ${ENGLISH_LICENCE_BY.url}`);
  return { us: null, uk: null, eu: null, licence: { ...r.licence }, attribution: structuredClone(r.attribution), basis: t.basis.text, checked: r.checked ?? null, english: { licence: t.english.licence, url, decided: t.english.decided } };
}
// The label's sentences on the paper's own conventions, each checked against the record's conventions (BI-36).
const PAPER_CALLS = "The author's note calls are written [^1] ([^*] for the title note) in the English and the Portuguese; his notes follow the passages of each part, and the years in square brackets in the reference list are his.";
const PAPER_ITALIC = "Words between <i> and </i> are the author's italics, written so in the English and the Portuguese.";
const PAPER_TERMS = "The Portuguese of the author's key terms stands in round brackets beside the English at its first use in each part.";
const PAPER_REFS = "The reference list is kept as printed; only its Portuguese bibliographic words are put into English.";
const PAPER_QUOTES = 'Words the author quotes from other writers are put into English from his Portuguese, not taken from the works he cites.';
const PAPER_KIND = { title: 'para', abstract: 'para', keywords: 'para', para: 'para', note: 'note', reference: 'note' };
function adaptPaper(t, P) {
  const label = P.label, cm = CITATION_RE.exec(label);
  must(cm, `${t.slug}: the book's own label does not match CITATION_RE, so its citation cannot be read`);
  must(P.language.original.code === 'pt' && P.edition.source === 'OpenEdition Journals' && P.shelf === t.shelf, `${t.slug}: not Portuguese from OpenEdition Journals, or not on the record's shelf`);
  const cv = P.conventions, units = P.units, all = units.flatMap(u => u.passages);
  must(/\[\^n\]/.test(cv.authorNotes) && /\[\^\*\] for the title note/.test(cv.authorNotes), `${t.slug}: conventions.authorNotes does not say the calls are [^n] and [^*]`);
  must(/<i>…<\/i>/.test(cv.emphasis) && /round brackets/.test(cv.terms) && /square brackets/.test(cv.terms) && /kept as printed/.test(cv.references) && /except where Portuguese bibliographic words stand/.test(cv.references)
    && /translated from his Portuguese, not taken from the works he cites/.test(cv.quotations), `${t.slug}: conventions.emphasis, terms, references or quotations do not say what the label says`);
  const yearsInRefs = all.filter(p => p.kind === 'reference' && /\[\d{4}\]/.test(p.english));
  must(yearsInRefs.every(p => [...p.english.matchAll(/\[\d{4}\]/g)].every(m => p.original.includes(m[0]))), `${t.slug}: a year in square brackets in the reference list's English is not in its original`);
  const vmHeads = units.filter(u => u.titleByVM);
  must(vmHeads.length === 2 && vmHeads[0].n === 0 && vmHeads[1].n === 1, `${t.slug}: the headings that are VM's are not those of the first two parts`);
  const res = P.edition.checkedAgainst?.result || {};
  must(/the (\d+) misses fall at page turns/.exec(P.edition.checkedAgainst?.resultNote || '')?.[1] === String(res.pdfWindowMisses) && /^(\d+)\/\1$/.test(res.paragraphs) && /^(\d+)\/\1$/.test(res.notes), `${t.slug}: edition.checkedAgainst does not give the counts the label says`);
  const fmtN = n => n.toLocaleString('en-GB');
  const checked = `a script found each of its ${res.paragraphs.split('/')[0]} paragraphs and ${res.notes.split('/')[0]} notes again in the page's text, and ${fmtN(res.pdfWindows - res.pdfWindowMisses)} of its ${fmtN(res.pdfWindows)} stretches of 40 letters in the text of the print PDF, the other ${res.pdfWindowMisses} at page turns`;
  // the square brackets that are Vitruvian Manager's: the Portuguese of a term inside the author's round brackets (not
  // the note calls [^n], nor the reference list's years, which are the author's)
  const supplied = all.filter(p => p.kind !== 'reference').flatMap(p => [...p.english.matchAll(/\[(?!\^)[^[\]]*\]/g)].map(x => x[0]));
  const head = {
    format: FORMAT, slug: t.slug,
    title: P.title, shelf: shelfFor(t), titleOriginal: P.titles.original,
    author: { name: P.author.name, qid: P.author.qid, born: P.author.born, died: P.author.died, role: 'author', dates: P.author.dates },
    attribution: null,
    translator: aiTranslator(P.translator.made),
    editors: [],
    work: { qid: P.work.qid, written: P.work.written, published: P.work.published, dateText: P.work.date },
    era: [...P.era], eraSource: P.eraNote, dateText: null,
    // (the record's label goes on after the language with "; the readers …", so the name is the record's own, checked)
    language: { original: [{ name: P.language.original.name, code: 'pt' }], scholarOf: (must(label.includes(`scholar of ${P.language.original.name};`), `${t.slug}: the label names no scholar of ${P.language.original.name}`), P.language.original.name), english: 'en-GB' },
    original: { madeBy: 'publisher-text', marks: 'none', checked },
    edition: { citation: cm[2], source: P.edition.source, id: P.edition.id, url: P.edition.url, published: P.work.published, credit: P.edition.base, changes: [...P.edition.changes] },
    apparatus: ['introduction', 'notes', 'glossaries'],
    selection: null,
    marksUsed: null,
    brackets: supplied.length ? { kind: 'vm-addition', by: 'vm', example: supplied[0] } : null,
    refScheme: {
      form: '{page}, VM {passage}', edition: `the print issue (${P.work.journal} ${P.work.issue}, ${P.work.published})`, year: P.work.published,
      parts: [{ level: 'page', by: 'edition', name: `the ${P.work.published} print` }, { level: 'note', by: 'author', name: "the author's" }, { level: 'passage', by: 'vm', name: "Vitruvian Manager's" }], key: null,
    },
    rights: licensedRights(t, P),
    intro: P.intro, introSources: P.introSources,
    labelFacts: {
      original: { kind: 'publisher-text', lang: 'Portuguese', checked },
      numbering: { kind: 'paper-sections+vm', vmHeadings: `the first two (${listAnd(vmHeads.map(u => `“${u.heading}”`))})`, print: String(P.work.published) },
      extra: [], afterCheck: [PAPER_TERMS, PAPER_CALLS, PAPER_ITALIC, PAPER_REFS, PAPER_QUOTES],
      licences: { text: P.licence.attribution.statement },
    },
    labelCheck: { phrases: [longDate(P.translator.made), cm[2], 'Creative Commons Attribution 4.0', ENGLISH_CC_BY] },
    counts: { source: { doubtMarks: P.counts.doubtMarks, gapMarks: P.counts.gapMarks } },
  };
  const chapters = [], parts = [], english = [], originals = [];
  for (const u of units) {
    const paragraphs = u.passages.map((p, i) => {
      // the record's ids: cNN-pNN for the text, cNN-nNN for the author's notes, c13-rNNN for the references
      const id = p.kind === 'reference' ? `c${pad2(u.n)}-r${String(i + 1).padStart(3, '0')}` : `c${pad2(u.n)}-${p.kind === 'note' ? 'n' : 'p'}${pad2(i + 1)}`;
      must(p.id === id, `${t.slug}: passage ${p.id} would be ${id}`);
      must(p.n === i + 1 && PAPER_KIND[p.kind], `${t.slug}: passage ${p.id}: its number, or its kind "${p.kind}"`);
      const where = [p.printPage ? `p. ${p.printPage}` : null, p.kind === 'note' ? `note ${p.note}${p.notePart ? ` (${p.notePart})` : ''}` : null, `VM ${p.n}`].filter(Boolean).join(', ');
      return { id: p.id, kind: PAPER_KIND[p.kind], text: p.english, terms: [], ref: where };
    });
    u.passages.forEach((p, i) => { english.push([p.english, paragraphs[i].text, p.id]); originals.push([p.original, null, p.id]); });
    chapters.push({ n: u.n, key: u.key, heading: u.heading, title: u.title.english, ...(u.titleByVM ? {} : { titleOriginal: u.title.original }), lang: 'pt', words: 0, paragraphs });
    parts.push({
      slug: t.slug, chapter: u.n, lang: 'pt', dir: 'ltr', marks: 'none',
      originals: Object.fromEntries(u.passages.map(p => [p.id, p.original])),
      notes: Object.fromEntries(u.passages.map(p => [p.id, p.notes || []])),
      extras: Object.fromEntries(u.passages.map(({ id, n, original, english: _e, notes, ...rest }) => [id, rest])),
      glossary: u.terms,
    });
  }
  return { head, chapters, parts, english, originals };
}

// The Fixed Stars' gaps that sections[].gaps gives no chapter for, by "<section>#<index>" (the architect's 1.6).
const FS_GAP_TARGETS = { 'preface#0': [0], 'southern#0': [38], 'southern#1': [43, 44], 'southern#2': [47] };
const SEG_FIELDS = ['picture', 'margins', 'catchword', 'notes', 'repeatOf', 'intruded', 'joinsNext', 'joinsPrevious', 'overlapNote', 'overlapTable', 'lines', 'part'];

function adaptFixedStars(t, F) {
  const fullSize = /canvas 1 is (\d+) x (\d+)/.exec(F.iiif.fullSize);
  must(fullSize, 'the Fixed Stars\' iiif.fullSize gives no "canvas 1 is W x H"');
  const service = F.iiif.serviceId.split(', where')[0];
  must(service.includes('{NNNN}'), 'the Fixed Stars\' iiif.serviceId has no {NNNN}');
  must(F.author.born === 903 && F.author.died === 986, 'the Fixed Stars\' author is not 903 to 986');
  const head = {
    format: FORMAT, slug: t.slug,
    title: F.title.english, shelf: shelfFor(t), titleOriginal: F.title.persian, titleTransliteration: F.title.transliteration,
    author: { name: F.author.name, short: F.author.short, qid: null, born: F.author.born, died: F.author.died, role: 'author', source: F.author.source },
    attribution: null,
    translator: aiTranslator(F.englishVersion.date),
    sourceTranslator: { name: F.translator.name, language: F.translator.language, died: F.translator.died, finished: F.translator.finished, confidence: F.translator.confidence, source: F.translator.source },
    editors: [],
    work: { qid: null, written: null, published: null, writtenText: '353 AH' },
    era: [F.author.born, F.author.died], eraSource: F.author.source, dateText: null,
    language: { original: [{ name: 'Persian', code: 'fa' }], scholarOf: scholarOf(F.label), english: 'en-GB' },
    original: { madeBy: 'ai-reading', marks: 'vm', checked: null },
    edition: { citation: FS_CITATION, source: 'Internet Archive', id: F.manuscript.identifiers.internetArchive, url: F.iiif.manifest, published: null, licence: F.rights.images },
    apparatus: ['introduction', 'notes', 'descriptions of the pictures'],
    selection: null,
    marksUsed: null,
    brackets: { kind: 'not-on-page', by: 'vm' },
    refScheme: {
      form: 'f. {leaf}, line {n}', edition: 'Columbia University, Rare Book & Manuscript Library, MS Or 442', year: null, yearNote: F.manuscript.date,
      parts: [
        { level: 'leaf', by: 'foliation', name: 'pencil foliation' },
        { level: 'image', by: 'scan', name: 'Internet Archive image number' },
        { level: 'line', by: 'vm', name: "Vitruvian Manager's readers' line count" },
      ],
      key: null,
    },
    rights: { images: F.rights.images, metadata: F.rights.metadata, creditRequired: F.rights.creditRequired, source: F.rights.source, english: null },
    pictures: {
      service, small: '{service}/full/600,/0/default.jpg', full: '{service}/full/max/0/default.jpg',
      width: 600, height: Math.round(600 * +fullSize[2] / +fullSize[1]),
      credit: F.credit, creditNote: F.creditNote, checked: F.iiif.checked, rights: F.iiif.rights,
    },
    manuscript: {
      holder: F.manuscript.holder, shelfmark: F.manuscript.shelfmark, title: F.title.transliteration, dated: F.manuscript.date,
      structureNotes: F.manuscript.structureNotes,
      identification: { by: 'ai', confidence: F.translator.confidence, source: F.translator.source },
      pictures: { licence: F.rights.images, via: 'OPenn and the Internet Archive', credit: F.credit },
    },
    intro: F.intro, introSources: fsIntroSources(F.intro),
    labelFacts: {
      original: { kind: 'ai-reading', lang: 'Persian' }, numbering: 'foliation',
      licences: { text: FS_LICENCES }, extra: FS_EXTRA, labelSources: FS_EXTRA_SOURCES, afterCheck: FS_AFTER_CHECK,
    },
    labelCheck: { phrases: [longDate(F.englishVersion.date), 'MS Or 442', scholarOf(F.label)] },
    counts: { source: { doubtful: F.counts.total.doubtful } },
  };
  const chIndex = new Map(F.chapters.map((c, i) => [c.key, i]));
  const chapters = F.chapters.map((c, i) => ({ n: i, key: c.key, heading: null, title: c.title, lang: 'fa', words: 0, paragraphs: [], pages: [] }));
  const parts = F.chapters.map((c, i) => ({ slug: t.slug, chapter: i, lang: 'fa', dir: 'rtl', marks: 'vm', pages: [] }));
  const english = [], originals = [], repeats = [];
  for (const p of F.pages) {
    p.segments.forEach((sg, si) => {
      const ci = chIndex.get(sg.chapter);
      must(ci != null, `image ${p.n} segment ${si}: chapter "${sg.chapter}" is not in chapters[]`);
      const items = sg.english || [];
      let leafLabel, from = 0;
      const lm = items.length ? LEAF_ITEM.exec(items[0]) : null;
      if (lm) { leafLabel = lm[1]; from = 1; english.push([items[0], `[${leafLabel}]`, `leaf ${p.n}:${si}`]); }
      else if (p.leaf) leafLabel = p.leaf.replace(/^\[|\]$/g, '');
      else leafLabel = `image ${p.n}`;
      chapters[ci].pages.push({ n: p.n, seg: si, leafLabel });
      for (let ii = from; ii < items.length; ii++) {
        const src = items[ii];
        const m = LEAD.exec(src);
        const text = m ? (m[1] || '') + src.slice(m[0].length) : src;
        const lines = m ? m[2] : null;
        let kind;
        if (sg.repeatOf != null && /^\[Editor's note: repeat of image/.test(text)) kind = 'gap';
        else if (/^\[Editor's note:/.test(text)) kind = 'note';
        else if (text.includes('|')) kind = 'row';
        else {
          const one = /^\[[^[\]]*\]$/.test(text.trim()) && parseSigns(text.trim(), { scope: 'manuscript' });
          kind = one && one.length === 1 && one[0].s === 0 && ['editorNote', 'image'].includes(one[0].kind) ? 'note' : 'para';
        }
        const ref = kind === 'gap' ? 'gap' : lines ? `${leafLabel}, ${/^\d+[ab]?$/.test(lines) ? 'line' : 'lines'} ${lines}` : leafLabel;
        const para = { kind, text, terms: [], ref, page: p.n, seg: si, ...(lines ? { lines } : {}), ...(m && m[1] ? { pointerFirst: true } : {}), ...(kind === 'gap' ? { cause: 'repeat-photo' } : {}) };
        if (kind === 'gap') repeats.push(para);
        chapters[ci].paragraphs.push(para);
        english.push([src, para, `${p.n}:${si}:${ii}`]);
      }
      const entry = { n: p.n, seg: si, leafLabel, leafMark: p.leafMark, canvas: p.canvas, persian: (sg.persian || []).join('\n'), table: sg.table ?? null };
      for (const k of SEG_FIELDS) if (sg[k] !== undefined) entry[k] = sg[k];
      parts[ci].pages.push(entry);
      originals.push([(sg.persian || []).join('\n'), null, `${p.n}:${si}`]);
    });
  }
  // the gaps of sections[].gaps (the misbinding entry is none), each after the last paragraph of the segment of its
  // image in its chapter, or at the chapter's head
  const gaps = [];
  for (const s of F.sections) (s.gaps || []).forEach((g, i) => {
    if (g.kind === 'misbinding') return;
    const name = `${s.key}#${i}`;
    const targets = g.chapter ? [chIndex.get(g.chapter)] : FS_GAP_TARGETS[name];
    must(targets && targets.every(x => x != null), `gap ${name}: no chapter for it`);
    const img = g.after ?? g.after_image;
    for (const ci of targets) {
      const ps = chapters[ci].paragraphs;
      let at = -1;
      for (let k = ps.length - 1; k >= 0; k--) if (ps[k].page === img && ps[k].kind !== 'gap') { at = k; break; }
      const gp = { kind: 'gap', text: g.lost, terms: [], ref: 'gap', page: at < 0 ? null : ps[at].page, seg: at < 0 ? null : ps[at].seg, cause: /never copied/.test(g.lost) ? 'never-copied' : 'lost' };
      ps.splice(at + 1, 0, gp);
      gaps.push({ name, chapter: ci, after: at < 0 ? null : img, para: gp, source: g.lost });
    }
  });
  return { head, chapters, parts, english, originals, gaps, repeats };
}

const ADAPT = { 'diocletian-edict': adaptEdict, 'fixed-stars': adaptFixedStars, xunzi: (t, B) => adaptChinese(t, B, 'xunzi'), 'salt-and-iron': (t, B) => adaptChinese(t, B, 'salt'),
  'weber-politik-als-beruf': adaptGerman, 'weber-wissenschaft-als-beruf': adaptGerman, 'zhenla-fengtu-ji': adaptZhenla, 'sousa-santos-paper': adaptPaper };

/* ---------- the build ---------- */
const scopeOf = from => (from === 'fixed-stars' ? 'manuscript' : 'plain');
const add = (into, signs) => { for (const x of signs) into[x.kind] = (into[x.kind] || 0) + 1; };
const ordered = o => Object.fromEntries(MARK_KINDS.filter(k => o[k]).map(k => [k, o[k]]));
// The Fixed Stars' table strings that are the page's (not the readers' notes or English).
export const TABLE_SKIP = /note|english|^title_en$|^title_english$|^columns|^row_format$/i;
export function tableStrings(v, key = '', out = []) {
  if (typeof v === 'string') { if (!TABLE_SKIP.test(key)) out.push(v); }
  else if (Array.isArray(v)) v.forEach(x => tableStrings(x, key, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!TABLE_SKIP.test(k)) tableStrings(x, k, out);
  return out;
}
/** A table with the working-file table (R2) applied to its notes only (the rest is the page's text and its English). */
function tableRefs(v, where, log, key = '') {
  if (typeof v === 'string') return /note/i.test(key) ? workingRefs(v, where, log) : v;
  if (Array.isArray(v)) return v.map((x, i) => tableRefs(x, `${where}[${i}]`, log, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tableRefs(x, `${where}.${k}`, log, /note/i.test(key) ? key : k)]));
  return v;
}
/* The fields of a Fixed Stars page that are the page's own text (R1 (a)): no apparatus, so no quotation in them is
   listed, and read as the book's own English a note may quote. margins (each string, and margins[].english and .persian: the readers' record of what is
   written in the margins, with its English); catchword; the picture's captions and labels (caption, caption_english,
   caption_persian, caption.english, items[].caption, items[].caption_english, labels, labels[].english, .persian,
   .script); and the table's strings other than its notes (rows[].english, english[], title_en, title_english,
   title.english, total, total.english, totals[].english, and the Persian). */
export const PAGE_FIELDS = ['margins', 'catchword'];
export const PICTURE_PAGE = /^(?:caption|caption_english|caption_persian|labels|script)$/;
/** The page's own English and readings in a page entry, for the haystack. */
export function pageOwnStrings(pg) {
  const out = [];
  for (const k of PAGE_FIELDS) if (pg[k] !== undefined) stringsDeep(pg[k], out);
  const pic = pg.picture;
  if (pic && typeof pic === 'object') {
    for (const [k, x] of Object.entries(pic)) if (PICTURE_PAGE.test(k)) stringsDeep(x, out);
    for (const it of Array.isArray(pic.items) ? pic.items : []) for (const [k, x] of Object.entries(it || {})) if (PICTURE_PAGE.test(k)) stringsDeep(x, out);
  }
  if (pg.table) (function walk(v, key) {
    if (typeof v === 'string') { if (/english|^title_en$|^total$/i.test(key)) out.push(v); return; }
    if (Array.isArray(v)) return v.forEach(x => walk(x, key));
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!/note/i.test(k)) walk(x, /english/i.test(key) ? key : k);
  })(pg.table, '');
  return out;
}
/** The book's own text, which a quotation may be of: every English paragraph; each chapter's English joined, so a
    sentence the manuscript's lines split across items is found whole (second readers, step 4: fidelity 2); every
    original; the Fixed Stars' Persian table strings. */
export function ownText(chapters, parts, originals) {
  return [
    ...chapters.flatMap(c => c.paragraphs.map(p => p.text)),
    ...chapters.map(c => c.paragraphs.map(p => p.text).join(' ')),
    ...originals,
    ...parts.flatMap(pt => (pt.pages || []).flatMap(pg => (pg.table ? tableStrings(pg.table) : []))),
  ];
}

/** Builds a translated book from its source record: { book, parts, label, quotes, workingRefs, rights, checks,
    tagReport, … }. sources: [{ name, text }] the files of the book's folder a quotation is looked for in (sourceTexts;
    none given, only the book's own English and original are). Throws a Refusal on a failed check. No file is read or
    written here. */
export function buildTranslated(t, src, { tag = true, sources = [] } = {}) {
  const a = ADAPT[t.from](t, src);
  const { head, chapters, parts } = a;
  const scope = scopeOf(t.from);
  // ids: the Edict keeps its own; the others count one per chapter, in order, by kind
  for (const c of chapters) {
    let k = 0;
    for (const p of c.paragraphs) { k++; if (!p.id) p.id = `c${pad2(c.n)}-${LETTER[p.kind]}${pad2(k)}`; }
    c.words = c.paragraphs.reduce((n, p) => n + (p.kind === 'para' ? wordCount(p.text) : 0), 0);
  }
  // 2. the signs
  const sEnglish = {}, sPersian = {}, sTables = {};
  let persianDoubt = 0;
  for (const c of chapters) for (const p of c.paragraphs) add(sEnglish, parseSigns(p.text, { scope }));
  if (t.from === 'fixed-stars') {
    for (const part of parts) for (const pg of part.pages) {
      const sg = parseSigns(pg.persian, { scope: 'persian' });
      add(sPersian, sg);
      if (pg.repeatOf == null) persianDoubt += sg.filter(x => x.kind === 'doubt').length;
      if (pg.table) for (const s of tableStrings(pg.table)) add(sTables, parseSigns(s, { scope: 'persian' }));
    }
  }
  const used = new Set([...Object.keys(sEnglish), ...Object.keys(sPersian), ...Object.keys(sTables)]);
  head.marksUsed = MARK_KINDS.filter(k => used.has(k));
  head.counts = {
    paragraphs: chapters.reduce((n, c) => n + c.paragraphs.length, 0),
    signs: { english: ordered(sEnglish), persian: ordered(sPersian), persianTables: ordered(sTables) },
    ...head.counts,
  };
  // the reader's copy of the apparatus: no working-folder file named, no source the reader cannot open (an
  // introduction's source that is no web address is dropped; its sentence stays)
  head.intro = readerDeep(head.intro);
  if (head.introSources) head.introSources = readerSources(head.introSources);
  if (head.originalKey) head.originalKey = { ...head.originalKey, text: readerText(head.originalKey.text) };
  for (const part of parts) {
    if (part.notes) part.notes = readerDeep(part.notes);
    if (part.pages) for (const pg of part.pages) if (pg.notes !== undefined) pg.notes = readerDeep(pg.notes);
  }
  // the working-file names (R2): every served string of the head and the parts, and Vitruvian Manager's own remarks
  // in the English, through the one table; the original text, the Persian and the translated English are not touched
  const refLog = [];
  for (const k of Object.keys(head)) if (!/^(?:format|slug|title|titleOriginal|titleTransliteration|titleEnglishFull|labelCheck|counts|marksUsed)$/.test(k)) head[k] = workingRefsDeep(head[k], k, refLog);
  for (const c of chapters) for (const p of c.paragraphs) p.text = editorNoteRefs(p.text, `${c.key} ${p.id || p.ref}`, refLog);
  for (const part of parts) for (const k of Object.keys(part)) if (!/^(?:slug|chapter|lang|dir|marks|originals)$/.test(k)) {
    part[k] = k === 'pages'
      ? part[k].map(pg => { const o = {}; for (const [f, x] of Object.entries(pg)) o[f] = f === 'table' ? tableRefs(x, `c${pad2(part.chapter)}.image ${pg.n}:${pg.seg}.table`, refLog) : /^(?:persian|n|seg|canvas|leafMark|leafLabel)$/.test(f) ? x : workingRefsDeep(x, `c${pad2(part.chapter)}.image ${pg.n}:${pg.seg}.${f}`, refLog); return o; })
      : workingRefsDeep(part[k], `c${pad2(part.chapter)}.${k}`, refLog);
  }
  // 3. the quotations of the apparatus, listed (never cut, never changed: the owner's decision of 5 December 2026),
  // each with the first text of the book's folder that holds its words (sources: control, source and check files, in
  // the order given), then the book's own English, then its original
  const englishOwn = [...chapters.flatMap(c => c.paragraphs.map(p => p.text)), ...chapters.map(c => c.paragraphs.map(p => p.text).join(' ')), ...parts.flatMap(pt => (pt.pages || []).flatMap(pageOwnStrings))];
  const originalOwn = [...a.originals.map(o => o[0]), ...parts.flatMap(pt => (pt.pages || []).flatMap(pg => [pg.persian, ...(pg.table ? tableStrings(pg.table) : [])]).filter(s => typeof s === 'string'))];
  const texts = [...sources.map(s => ({ name: s.name, hay: s.hay || haystack([s.text]) })), { name: 'book.json: the English', hay: haystack(englishOwn) }, { name: 'book.json: the original', hay: haystack(originalOwn) }];
  const quotes = quoteList(apparatusStrings(head, parts), texts);
  // the key, the numbering and the label
  const key = keyFor(head.marksUsed);
  const labelHead = { ...head, chapters: [] };
  const L = aiLabel(labelHead);
  head.refScheme.key = L.numbering;
  head.parts = { dir: `parts/${t.slug}/`, chapters: chapters.map(c => c.n) };
  head.generated = new Date().toISOString();
  // 4. the checks
  const checks = [];
  const ck = (ok, msg) => { must(ok, msg); checks.push(msg); };
  if (t.from === 'fixed-stars') {
    ck(persianDoubt === head.counts.source.doubtful, `the Persian lines' doubt signs (segments that are no repeat photo) are ${persianDoubt}, the book's own count ${head.counts.source.doubtful}`);
    ck(key === KEY_MANUSCRIPT, `the signs used (${head.marksUsed.join(', ')}) are KEY_MANUSCRIPT's kinds`);
    ck(a.gaps.length === 12 && a.gaps.every(g => g.para.text === editorNoteRefs(g.source)), `${a.gaps.length} gap paragraphs from sections[].gaps (12 expected), each text its source's "lost"`);
    ck(a.repeats.length === 4 && a.repeats.map(r => r.page).join(',') === '66,67,122,123', `${a.repeats.length} repeat-photo gaps, on images ${a.repeats.map(r => r.page).join(', ')} (66, 67, 122 and 123 expected)`);
    const urls = [pictureUrls(head.pictures, 29), pictureUrls(head.pictures, 13)];
    ck(urls[0].small.includes('_0028.jp2/full/600,/0/default.jpg') && urls[1].small.includes('_0012.jp2/') && urls[0].full.endsWith('_0028.jp2/full/max/0/default.jpg'), 'pictureUrls gives _0028 for image 29 and _0012 for image 13');
  } else {
    const want = head.counts.source;
    ck((sEnglish.doubt || 0) === want.doubtMarks && (sEnglish.gap || 0) === want.gapMarks, `the English's signs: doubt ${sEnglish.doubt || 0}, gap ${sEnglish.gap || 0}; the book's own counts ${want.doubtMarks} and ${want.gapMarks}`);
    ck(head.marksUsed.every(k => k === 'doubt' || k === 'gap'), `the English uses only ⟨?⟩ and ⟨gap⟩ (${head.marksUsed.join(', ')})`);
  }
  if (t.from === 'diocletian-edict') {
    const bad = a.originals.filter(([o]) => (o.match(/<i>/g) || []).length !== (o.match(/<\/i>/g) || []).length || /<(?!\/?i>)/.test(o));
    const titles = chapters.filter(c => /<(?!\/?i>)/.test(c.titleOriginal) || (c.titleOriginal.match(/<i>/g) || []).length !== (c.titleOriginal.match(/<\/i>/g) || []).length);
    ck(!bad.length && !titles.length, `the Edict's originals and titles have as many <i> as </i> and no other tag${bad.length ? ` (not ${bad.map(o => o[2]).join(', ')})` : ''}`);
  }
  const all = chapters.flatMap(c => c.paragraphs);
  // (a reference list's entry, cNN-rNNN set as a note, keeps the years its author put in square brackets: BI-36)
  const brackets = all.filter(p => !(p.kind === 'note' && /-r\d{3}$/.test(p.id)) && /\[\d{1,4}\]/.test(p.text));
  ck(!brackets.length, `no "[n]" in the English${brackets.length ? ` (${brackets.slice(0, 5).map(p => p.id).join(', ')})` : ''}`);
  const ids = all.map(p => p.id);
  ck(ids.every(i => ID_RE.test(i)) && new Set(ids).size === ids.length, `${ids.length} ids, each of the pattern and none twice`);
  ck(all.every(p => typeof p.ref === 'string' && p.ref !== ''), 'every paragraph has a ref');
  const lowLabel = String(src.label || '').toLowerCase();
  const missing = head.labelCheck.phrases.filter(ph => !lowLabel.includes(String(ph).toLowerCase()));
  ck(!missing.length, `the label's facts are in the book's own label${missing.length ? ` (not: ${missing.join('; ')})` : ''}`);
  // every English and original string kept (the proof (i) the report prints)
  const lost = [];
  a.english.forEach(([s, built, where]) => {
    const got = typeof built === 'string' ? built : restoreItem(built);
    if (got !== editorNoteRefs(s)) lost.push(where || s.slice(0, 40)); // (R2: Vitruvian Manager's own remarks name no working file)
  });
  ck(!lost.length, `${a.english.length} English strings of the source kept, in order${lost.length ? ` (not: ${lost.slice(0, 5).join(', ')})` : ''}`);
  // 5. the terms
  let tagReport = null;
  if (tag && t.tag) {
    const index = buildAliasIndex(bookLake(t.slug, { keep: shelfEntities(t.decisions) }), { decisions: t.decisions || {} }); // the book's lake (tag-terms.mjs, BI-18)
    const year = head.work.published ?? head.era[1];
    const book0 = { ...head, chapters };
    // masked in the book's own scope (second readers, step 4: code 2), as the signs were counted
    const stats = tagBook(book0, index, { year, mask: tagMask(scope) });
    tagReport = report(book0, stats, index, { year });
    const missed = unappliedPlaces(stats);
    ck(!missed.length, `every decision for one place applies${missed.length ? ` (not: ${missed.join('; ')})` : ''}`);
  }
  // 6. the rights
  const rights = checkTranslated(head);
  if (t.served) ck(!rights.blocks.length, `the rights rule clears the book (${rights.blocks.join('; ') || 'no blocks'})`);
  // the record
  const { book, parts: outParts } = translatedRecord({ head, chapters, parts });
  const privates = [['the book', JSON.stringify(book)], ...outParts.map(p => [`part ${p.chapter}`, JSON.stringify(p)])].filter(([, s]) => PRIVATE_PATH.test(s)).map(([w]) => w);
  ck(!privates.length, `no path on a private disk or user folder in the book or its parts${privates.length ? ` (not: ${privates.join(', ')})` : ''}`);
  const internal = servedWorkingRefs([book, ...outParts]);
  ck(!internal.length, `no served string names a working file (R2)${internal.length ? ` (${internal.length} do; not: ${internal.slice(0, 5).map(x => `${x.where}: …${x.text}…`).join('; ')})` : ''}`);
  const bytes = Buffer.byteLength(bookJson(book));
  ck(bytes <= MAX_BYTES, `the book file is ${bytes.toLocaleString('en-GB')} bytes (at most ${MAX_BYTES.toLocaleString('en-GB')})`);
  const partBytes = outParts.map(p => Buffer.byteLength(partJson(p)));
  ck(partBytes.every(n => n <= MAX_BYTES), `${outParts.length} part files, the largest ${Math.max(...partBytes).toLocaleString('en-GB')} bytes`);
  aiLabel(book);
  return { book, parts: outParts, label: aiLabel(book), key, quotes, workingRefs: refLog, rights, checks, tagReport, bytes, partBytes, gaps: a.gaps || [], originals: a.originals };
}

/** The lists written beside a book's source, outside the repository: QUOTES.txt (each quotation of the apparatus: its
    place, its words, and the file its words were found in or "not matched") and WORKING-REFS.txt (each working-file
    name replaced: its place, before and after). */
export function listFiles(built) {
  const lines = list => list.join('\n') + (list.length ? '\n' : '');
  const one = s => String(s).replace(/[\t\r\n]+/g, ' ');
  return {
    'QUOTES.txt': lines((built.quotes || []).map(q => `${q.where}\t${one(q.text)}\t${q.match}`)),
    'WORKING-REFS.txt': lines((built.workingRefs || []).map(r => `${r.where}\t${r.before}\t${r.after}`)),
  };
}

/** Writes a built book. Served: books/<slug>.json, parts/<slug>/ (replaced whole), index.json, and the lists beside
    the source; held: only the files in `out`, which must lie outside the repository. */
export function writeTranslated(t, built, { out = null } = {}) {
  const written = [];
  const extra = listFiles(built);
  if (t.served) {
    // the lists' folder is checked before anything is written, so a refusal writes nothing
    const vt = heldOut(t);
    must(!insideRepo(vt), `${vt} is inside the repository`);
    writeBook(built.book);
    written.push(bookPath(t.slug));
    const dir = join(PARTS, t.slug);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (const p of built.parts) { const f = partPath(DATA, t.slug, p.chapter); writeFileSync(f, partJson(p)); written.push(f); }
    writeIndex();
    written.push(join(DATA, 'index.json'));
    mkdirSync(vt, { recursive: true });
    for (const [f, txt] of Object.entries(extra)) { writeFileSync(join(vt, f), txt); written.push(join(vt, f)); }
  } else {
    must(out && !insideRepo(out), `${out} is inside the repository: a held book is never written there`);
    mkdirSync(join(out, 'parts', t.slug), { recursive: true });
    writeFileSync(join(out, `${t.slug}.json`), bookJson(built.book));
    written.push(join(out, `${t.slug}.json`));
    for (const p of built.parts) { const f = partPath(out, t.slug, p.chapter); writeFileSync(f, partJson(p)); written.push(f); }
    writeFileSync(join(out, 'LABEL.txt'), built.label.text + '\n');
    written.push(join(out, 'LABEL.txt'));
    for (const [f, txt] of Object.entries(extra)) { writeFileSync(join(out, f), txt); written.push(join(out, f)); }
  }
  return written;
}

/** The texts of a book's folder a quotation is looked for in (the owner's decision of 5 December 2026): every text
    file under VM_TRANSLATIONS/<from>/control and /source, and under each folder of the book whose name starts with
    "check", in that order and by name; a JSON file's strings joined. Each is { name, hay }, named by its path under
    the book's folder. None when the folder is absent. */
export const SOURCE_EXT = new Set(['.txt', '.md', '.json', '.tsv', '.xml', '.html', '.csv']);
export function sourceTexts(t, root = VM_TRANSLATIONS) {
  const base = join(root, t.from);
  if (!existsSync(base)) return [];
  const dirs = ['control', 'source', ...readdirSync(base).filter(d => /^check/i.test(d)).sort()].map(d => join(base, d)).filter(d => existsSync(d) && statSync(d).isDirectory());
  const out = [];
  const walk = dir => {
    for (const f of readdirSync(dir).sort()) {
      const p = join(dir, f), st = statSync(p);
      if (st.isDirectory()) { walk(p); continue; }
      if (!SOURCE_EXT.has(extname(f).toLowerCase())) continue;
      let text = readFileSync(p, 'utf8');
      if (extname(f).toLowerCase() === '.json') { try { text = stringsDeep(JSON.parse(text)).join('\n'); } catch { /* read as text */ } }
      out.push({ name: relative(base, p).replace(/\\/g, '/'), hay: haystack([text]) });
    }
  };
  for (const d of dirs) walk(d);
  return out;
}

const fmt = n => n.toLocaleString('en-GB');
function reportText(t, built) {
  const { book } = built, out = [];
  out.push(`${book.title} (${t.slug}, ${t.served ? 'served' : `held: ${t.held}`})`);
  for (const c of book.chapters) {
    const k = {};
    for (const p of c.paragraphs) k[p.kind] = (k[p.kind] || 0) + 1;
    out.push(`  chapter ${String(c.n).padStart(2)} ${String(c.key).padEnd(24)} ${Object.entries(k).map(([a, n]) => `${n} ${a}`).join(', ').padEnd(34)} ${fmt(c.words)} words, ${c.paragraphs.reduce((n, p) => n + p.terms.length, 0)} terms`);
  }
  out.push(`Signs: English ${JSON.stringify(book.counts.signs.english)}`);
  if (Object.keys(book.counts.signs.persian).length) out.push(`       Persian lines ${JSON.stringify(book.counts.signs.persian)}; tables ${JSON.stringify(book.counts.signs.persianTables)}`);
  out.push(`Signs used: ${book.marksUsed.join(', ')} (key: ${built.key.kinds.length} kinds)`);
  if (t.from === 'fixed-stars') {
    const supplied = new Map();
    for (const c of book.chapters) for (const p of c.paragraphs) for (const m of p.text.matchAll(/\[[^[\]]*\]/g)) {
      if (parseSigns(m[0], { scope: 'manuscript' }).length) continue;
      if (m[0].split(/\s+/).length > 6) supplied.set(m[0], (supplied.get(m[0]) || 0) + 1);
    }
    out.push(`Supplied square brackets of more than 6 words: ${supplied.size}`);
    for (const [s, n] of [...supplied].slice(0, 30)) out.push(`  ${n} × ${s.slice(0, 150)}`);
    out.push('Gaps:');
    for (const g of built.gaps) out.push(`  ${g.name.padEnd(12)} chapter ${String(g.chapter).padStart(2)} ${g.after == null ? 'head' : `after image ${g.after}`} ${g.para.cause} ${g.para.id}`);
  }
  out.push(`Checks:`, ...built.checks.map(c => `  ✓ ${c}`));
  out.push(`Rights: us ${built.rights.us}, uk ${built.rights.uk}, eu ${built.rights.eu}`, ...built.rights.reasons.map(r => `  ${r}`));
  if (built.rights.blocks.length) out.push('Blocks:', ...built.rights.blocks.map(r => `  ✗ ${r}`));
  const q = built.quotes || [], unmatched = q.filter(x => x.match === NOT_MATCHED);
  out.push(`Quotations in the apparatus (listed, never cut): ${q.length}; matched ${q.length - unmatched.length}, not matched ${unmatched.length}`);
  out.push(`Working-file names replaced: ${(built.workingRefs || []).length}`);
  out.push(`Sizes: book ${fmt(built.bytes)} bytes; parts ${built.partBytes.length}, ${fmt(built.partBytes.reduce((a, b) => a + b, 0))} bytes in all, the largest ${fmt(Math.max(...built.partBytes))}`);
  return out.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const opt = k => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
  const slug = args.find((a, i) => !a.startsWith('--') && !['--from', '--out'].includes(args[i - 1]));
  const t = slug && translatedEntry(slug);
  if (!t) { console.error(`usage: node bibliotheca/scripts/build-translated.mjs <slug> [--from <book.json>] [--out <dir>] [--no-tag]\n  slugs: ${TRANSLATED.map(x => x.slug).join(', ')}`); process.exit(2); }
  try {
    const out = t.served ? null : resolve(opt('--out') || heldOut(t));
    if (!t.served) must(!insideRepo(out), `${slug} is held (${t.held}); its folder ${out} is inside the repository, so nothing is written`);
    const src = JSON.parse(readFileSync(resolve(opt('--from') || sourceBook(t)), 'utf8'));
    const built = buildTranslated(t, src, { tag: !args.includes('--no-tag'), sources: sourceTexts(t) });
    if (built.tagReport) console.log(built.tagReport, '\n');
    console.log(reportText(t, built));
    const written = writeTranslated(t, built, { out });
    console.log(`\nwrote ${written.length} files:`);
    for (const f of written) console.log(`  ${f.startsWith(ROOT) ? f.slice(ROOT.length).replace(/\\/g, '/') : f}`);
  } catch (e) {
    console.error(`✗ ${slug}: ${e.message}`);
    if (!(e instanceof Refusal)) console.error(e.stack);
    process.exit(2);
  }
}
