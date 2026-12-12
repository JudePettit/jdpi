// A book file's terms, as stored and as read (December 2026). Plain JavaScript with no imports and no DOM, so the
// scripts (node) and the reader (the browser) read a book file through the same function, as lib/marks.js and
// lib/sources.js are shared.
//
// Read: every paragraph carries its terms in full, terms: [{ s, e, qid, label }] (s and e offsets into its text, in
// order; [] when it has none), the form every script, test and page has used since the shelf began.
// Stored: a term carries only its place and its entity. The file's head has
//   entities: [[qid, label], …]   each entity the book's terms name, once, in order of first appearance in the book;
// and a paragraph with terms has, right after its text, in place of terms,
//   t: [s, e, k, s, e, k, …]       three whole numbers a term, k the entity's place in entities (from 0);
// a paragraph with none has neither. The full form spent some 54 bytes a term (its keys, its QID and its label each
// time); this one about 12, which is what lets a volume of Gibbon keep every name its cast settles under shelf.mjs's
// MAX_BYTES.
// shelf.mjs writes the stored form (bookJson) and reads the full one (readBook); a script or page that parses a book
// file itself calls expandBook. A file in the full form (the reader's fixture, a file written before the change) is
// read as it is, so the reader takes either form; a reader from before the change, given a file in this form, finds no
// `terms` on the paragraphs and shows the text without its term links (every reading there was `p.terms || []`).

const QID = /^Q\d+$/;
const isPlace = n => Number.isInteger(n) && n >= 0;

/** Whether a parsed book file is in the stored form (it has the entities table). */
export const isCompact = book => Array.isArray(book?.entities);

/** A paragraph's keys with `terms` (or `t`) in its place: right after `text`, or last when there is no text. */
function withTerms(p, key, value) {
  const out = {};
  let put = value === undefined;
  for (const [k, v] of Object.entries(p)) {
    if (k === 'terms' || k === 't') continue;
    out[k] = v;
    if (k === 'text' && !put) { out[key] = value; put = true; }
  }
  if (!put) out[key] = value;
  return out;
}

/** The full form of a parsed book file, in place (the book is returned): each paragraph's `t` becomes its `terms`
    ({ s, e, qid, label } from the entities table), a paragraph with no `t` gets terms: [], and the table goes. A book
    already in the full form is returned untouched. Throws on a malformed table, a `t` that is not whole numbers in
    threes, or a term whose entity is not in the table, naming the paragraph. */
export function expandBook(book) {
  if (!isCompact(book)) return book;
  const table = book.entities, seen = new Set();
  table.forEach((x, k) => {
    if (!Array.isArray(x) || x.length !== 2 || !QID.test(x[0] ?? '') || typeof x[1] !== 'string') throw new Error(`${book.slug}: entities[${k}] is not [qid, label]`);
    const key = `${x[0]}\u0000${x[1]}`;
    if (seen.has(key)) throw new Error(`${book.slug}: entities[${k}] (${x[0]}) is in the table twice`);
    seen.add(key);
  });
  for (const c of book.chapters || []) {
    c.paragraphs = (c.paragraphs || []).map(p => {
      const t = p.t ?? [];
      if ('terms' in p) throw new Error(`${book.slug} ${p.id}: a paragraph of a file in the stored form has terms (its terms are t)`);
      if (!Array.isArray(t) || t.length % 3 || !t.every(isPlace)) throw new Error(`${book.slug} ${p.id}: its terms (t) are not whole numbers in threes`);
      const terms = [];
      for (let i = 0; i < t.length; i += 3) {
        const x = table[t[i + 2]];
        if (!x) throw new Error(`${book.slug} ${p.id}: a term names entity ${t[i + 2]}, which the table (${table.length}) does not have`);
        terms.push({ s: t[i], e: t[i + 1], qid: x[0], label: x[1] });
      }
      return withTerms(p, 'terms', terms);
    });
  }
  delete book.entities;
  return book;
}

/** The stored form of a book in the full form, as a new object (the book given is not changed): the entities table
    just before the chapters, each paragraph's terms as `t`. Throws on a term that is not { s, e, qid, label } with
    whole offsets, a QID and a label. */
export function compactBook(book) {
  if (isCompact(book)) throw new Error(`${book.slug}: already in the stored form`);
  const entities = [], keys = new Map();
  const chapters = (book.chapters || []).map(c => ({ ...c, paragraphs: (c.paragraphs || []).map(p => {
    const t = [];
    for (const x of p.terms || []) {
      if (!x || !isPlace(x.s) || !isPlace(x.e) || !QID.test(x.qid ?? '') || typeof x.label !== 'string') throw new Error(`${book.slug} ${p.id}: a term is not { s, e, qid, label } (${JSON.stringify(x)})`);
      const key = `${x.qid}\u0000${x.label}`;
      if (!keys.has(key)) { keys.set(key, entities.length); entities.push([x.qid, x.label]); }
      t.push(x.s, x.e, keys.get(key));
    }
    return withTerms(p, 't', t.length ? t : undefined);
  }) }));
  const { chapters: _, ...head } = book;
  return { ...head, entities, chapters };
}
