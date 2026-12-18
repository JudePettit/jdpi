// Tags a book's paragraphs with the terms the Master Index knows, so Augmented Books can highlight them and open their
// entries. The dictionary is every label and alias in the book's lake (bookLake): the lake (lake/data/e/*.json, built by
// lake/scripts/build.mjs from Wikidata's labels and aliases and the modules' mentions) as this book may read it, from
// three sources only (BI-18, 11 December 2026):
//   (a) the lake less what any book's cast alone put there: the entities other modules give (a mention that is not a
//       book's), the page relations the build fetches for them, and any entity no cast can be traced to, with their
//       names, but not an entity only casts feed (bibliotheca/data/cast/<slug>.json, auto records: castFeeds), nor the
//       page relations fetched for those alone, nor a name another book's cast gave an entity;
//   (b) the book's own cast: its records' entities (and their page relations) and the names it feeds;
//   (c) the book's own shelf decisions (shelf.mjs): a string sent to an entity brings that entity, by that string only;
//   and the names the book adopted (adopted.mjs ADOPTED: a name another book's cast gave the lake, which this book was
//   tagged with and read at its landing before the rule, kept by name and entity in this book alone).
// So a name one book's cast feeds no longer tags every other book unread at its next re-tag (Gibbon's Demosthenes as
// the general, Pausanias as the regent, through the Peloponnesian War's cast), and a cast's run reads the lake without
// any book's cast (cast.mjs lakeWithoutCast; bar the names its book adopted, and the few its run found in the lake through
// another book's cast before the rule, adopted.mjs KNOWN, which this tagger does not read), so its result does not hang
// on what other books are tagged with. The six volumes of Gibbon, which had no cast on 11 December 2026, adopted the
// 1,943 terms other books' casts had given them, unread, so that a re-tag takes nothing from the live books: a volume's
// own name pass begins by dropping its adoption and reading those names through its own cast. Where a name comes from
// is read from the cast files themselves, not the lake: a name a cast feeds that Wikidata also gives the same entity is
// taken for the cast's (two such names on 11 December 2026: "Hesse", "John Herschel").
// The book's own cast counts before the lake build that adds it (bookLake, `cast`): an entity its 'auto' records give
// that the lake does not hold yet is made from the record (its label; the type and Wikidata aliases the cast's run wrote
// in its `lake` field as the lake build will make them; its dates as facts; the casts feeding it as its mentions) with
// the names the cast feeds, and with the lake's entities it relates to by a relation that gives a page (`lake.rel`),
// as the book's lake holds them for an entity the lake holds; and a name the cast feeds an entity the lake holds is
// added to that entity. So a name pass runs cast, re-tag, read, decide and round again with no lake build between, and
// one build ends it (cast.mjs, the header, says what that build may still change, and so which re-tag counts). The
// rules are:
//   - whole words only: a match starts and ends at a word boundary (letters and digits make a word; a hyphen or an
//     apostrophe between letters stays inside it, and a possessive ’s straight after a match is allowed);
//   - longest match first, and never a match inside another match (nor inside a longest string the era rule below
//     skips: the words of a skipped "Italian Republic" are not terms of their own);
//   - a name (a string that starts with a capital) matches exactly, case and all; a common noun (an all-lowercase
//     string, which the lake has for ideas and topics: "fascism", "combustion") matches in any case, so a sentence-
//     initial "Fascism" counts, only by the entity's own name (an idea's aliases are loose synonyms: "protection" for
//     protectionism, "burn" for combustion) and only when four characters or longer ("war" is a word, not a term);
//     a name may be shorter (three letters, or two in capitals: "HRE");
//   - a common word of the book is no name: a one-word name ("Proletariat") that the book writes in lower case more
//     often than with a capital in mid-sentence (text.mjs, caseCounts over the whole book) is passed over wherever it
//     stands, in mid-sentence, at a sentence's start or in a heading, unless a shelf decision names the string; the
//     idea or topic whose own name is the word in lower case may still be the term (the Manifesto's three capitalised
//     "Proletariat" were tagged as a Polish party of 1882 when the lake gained it in December 2026);
//   - a leading "The " is dropped from the dictionary string, so "The Republic of Venice" matches "the Republic of
//     Venice" in the running text;
//   - accents are folded for matching ("Niccolò" matches "Niccolo"), with the offsets kept on the original text;
//   - era: an entity first dated after the book's year (born, founded, started or held after it) cannot be what a text
//     written before it meant, so it is skipped, unless the text has its exact full name (a translator's note may
//     name a later author in full); a present-day state let through that way where the text means an older place
//     ("Italy" and "Greece" in The Prince) is put right by a shelf decision, and the data test holds every term of a
//     book to its era; a string shared by several entities goes to one alive in the book's era, then by type (a
//     place before a person before a war …), then by how often the Master Index mentions it;
//   - the book's own decisions (shelf.mjs) come last and win: a string sent to another entity, a string or an entity
//     left out, a word the lake lacks added. A string left untagged is left untagged whole: it stands in the dictionary
//     as a span with no entity, so where it is the longest match the shorter names inside it are not terms either
//     (Gibbon's "Two Sicilies" are not the Bourbons' kingdom through its alias "Sicilies", nor Darwin's "South Africa"
//     the continent);
//   - a decision for one place (shelf.mjs, "c26-p22: Larisa" or "c24-p35: Cuma #2": a paragraph's id, the string as it
//     stands there, case and all, and which time it stands there when more than once; placeDecisions) wins over all of
//     these at that span alone: the span is the entity it names, or no term, and every other term of the paragraph is
//     tagged as before (a longer match that would cross the span is cut short of it, so a book-level phrase around the
//     place no longer holds there). Its entity comes into the book's lake by that place alone (shelfEntities, `keep`). A
//     place decision that finds no paragraph, no such string, no such occurrence, or the string more than once with no
//     occurrence given, does not apply: the report lists it, the command line warns, and the data test of the shipped
//     shelf fails (tests/bibliotheca-cast.test.mjs).
// Every choice is counted and printed in the report, so a human can read the top matches, the strings skipped by the
// era rule and the shared strings resolved, and put a wrong one right with a decision in the shelf.
//   node bibliotheca/scripts/tag-terms.mjs <slug>    re-tag bibliotheca/data/books/<slug>.json in place, rewrite the
//                                                    shelf index and print the report
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, DATA, shelfEntry, readBook, writeBook, writeIndex } from './shelf.mjs';
import { caseCounts } from './text.mjs';
import { translatedEntry } from './translated.mjs';
import { ADOPTED } from './adopted.mjs';
import { maskForTags } from '../lib/marks.js';

export const LAKE = join(ROOT, 'lake', 'data');
export const CAST_DIR = join(DATA, 'cast');
// The module the lake files a book's mentions under (Augmented Books, the reader; "bibliotheca" until November 2026).
export const BOOK_MODULE = 'neo-classic';
// The lake build's relations that bring an entity a page of its own (build.mjs, PAGE_RELATIONS, by their REL names).
export const PAGE_RELATIONS = new Set(['Party', 'Ideology', 'Movement', 'Country', 'Citizenship', 'Conflicts', 'Influenced by']);
const MIN_COMMON = 4;
// Which of two entities sharing a string a text of a given era is likelier to mean, all else equal.
export const TYPE_RANK = ['place', 'person', 'conflict', 'event', 'organisation', 'party', 'idea', 'topic', 'election'];
// The four types of 21 November 2026 (lake/scripts/types.mjs) rank as the type their entries were read as before: a
// polity was a place and a site is clicked as one; a period and a series were events. A type not listed ranks last
// (indexOf's -1 would have put it before every other).
const RANK_AS = { polity: 'place', site: 'place', period: 'event', series: 'event' };
export const typeRank = t => { const i = TYPE_RANK.indexOf(RANK_AS[t] || t); return i < 0 ? TYPE_RANK.length : i; };
// Only these types' lowercase strings are terms a text uses as common nouns; a place's or party's lowercase alias
// ("res publica", "labour") is left alone.
const COMMON_TYPES = new Set(['idea', 'topic']);
const END = Symbol('end');

/** The Master Index's entities, read from the lake's shards: Map qid → { q, label, type, aliases, facts, total }. */
export function loadLake(dir = LAKE) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const entities = new Map();
  for (let i = 0; i < manifest.shards.entities; i++) {
    for (const [q, r] of Object.entries(JSON.parse(readFileSync(join(dir, `e/${i}.json`), 'utf8')))) {
      entities.set(q, { q, label: r.label, type: r.type, aliases: r.aliases || [], facts: r.facts || {}, total: r.total || 0 });
    }
  }
  return entities;
}

/** The lake's records as the build wrote them (mentions and relations too): Map qid → record. */
export function readLake(dir = LAKE) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const all = new Map();
  for (let i = 0; i < manifest.shards.entities; i++) for (const [q, r] of Object.entries(JSON.parse(readFileSync(join(dir, `e/${i}.json`), 'utf8')))) all.set(q, r);
  return all;
}

/** What each book's cast feeds the lake, read from the cast files as the lake's Bibliotheca adapter reads them
    (lake/scripts/adapters.mjs bibliotheca: the auto records, and each one's names less its book-only `local` ones):
    Map qid → Map slug → Set of names. */
export function castFeeds(dir = CAST_DIR) {
  const feeds = new Map();
  if (!existsSync(dir)) return feeds;
  for (const f of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    const cast = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    for (const r of cast.records || []) {
      if (r.decision !== 'auto' || !/^Q\d+$/.test(r.qid || '')) continue;
      const by = feeds.get(r.qid) || feeds.set(r.qid, new Map()).get(r.qid);
      const names = by.get(cast.slug) || by.set(cast.slug, new Set()).get(cast.slug);
      for (const n of [r.name, ...(r.aliases || [])]) if (!(r.local || []).includes(n)) names.add(n);
    }
  }
  return feeds;
}

/** A book's cast file (bibliotheca/data/cast/<slug>.json), or null when it has none. */
export function readCast(slug, dir = CAST_DIR) {
  const f = join(dir, `${slug}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
}

// The lake's type for a cast's kind, for a record its run wrote before the `lake` field (11 December 2026): only the
// tagger's choice between entities that share a string reads it.
const KIND_TYPE = { person: 'person', place: 'place', polity: 'polity', battle: 'conflict', war: 'conflict', organisation: 'organisation', work: 'topic' };

/** The entities a book's decisions send a string to (a string → an entity, at every place or at one; not a string left
    untagged, nor an entity left out): the book's lake keeps them, by the decided strings or places alone. */
export function shelfEntities(decisions = {}) {
  return [...new Set(Object.entries(decisions || {}).filter(([k, v]) => !/^Q\d+$/.test(k) && /^Q\d+$/.test(v || '')).map(([, v]) => v))];
}

// A decision for one place in a book (shelf.mjs): "<paragraph id>: <string>", with " #<n>" for the nth time the string
// stands in the paragraph. A key that starts like a paragraph's id but has not this form is refused, so a typo does not
// become a decision for a string no book has.
export const PLACE = /^(c\d+-[a-z]\d+): (.+?)(?: #([1-9]\d*))?$/;
const PLACE_LIKE = /^c\d+-[a-z]\d+\b/;
/** A book's decisions split in two: `book`, the decisions for a string or an entity wherever it stands (an object, as
    before), and `places`, the decisions for one place: [{ key, id, text, n (null: the string stands once), q }]. */
export function placeDecisions(decisions = {}) {
  const book = {}, places = [];
  for (const [k, v] of Object.entries(decisions || {})) {
    const m = k.match(PLACE);
    if (!m) {
      if (PLACE_LIKE.test(k)) throw new Error(`decision "${k}": a decision for one place is "<paragraph id>: <string>" or "<paragraph id>: <string> #<n>"`);
      book[k] = v;
      continue;
    }
    if (v !== null && !/^Q\d+$/.test(v || '')) throw new Error(`decision "${k}": a place's decision is an entity's QID or null`);
    places.push({ key: k, id: m[1], text: m[2], n: m[3] ? +m[3] : null, q: v });
  }
  return { book, places };
}

/** The lake as one book reads it (the three sources in the header), in loadLake's shape. `slug` is the book; `own`
    false leaves its own cast out too (what cast.mjs reads, so a cast's run hangs on no book's cast); `keep` are the
    entities its decisions name (shelfEntities), there by the decided strings alone where the view lacks them;
    `adopted` its adopted names (ADOPTED[slug]: lake string → QID), each put back on its entity, which comes by that name
    alone where the view lacks it. An entity in the view by `keep` or `adopted` only has `names` (the strings it may be
    matched by), which buildAliasIndex reads instead of its label and aliases. `all` and `feeds` may be given, read once
    for many books (readLake, castFeeds). With `own`, the book's cast (`cast`, its file by default: readCast) counts
    before the lake build that adds it: an 'auto' record's entity the lake does not hold yet is made from the record
    (`cast: true` on it) with the lake's entities related to it by a page relation (the record's `lake.rel`), and a
    name the cast feeds an entity the lake holds without it is added (the header). */
export function bookLake(slug, { dir = LAKE, all = readLake(dir), feeds = castFeeds(), own = true, keep = [], adopted = ADOPTED[slug] || {}, cast } = {}) {
  const related = q => Object.entries(all.get(q)?.rel || {}).filter(([k]) => PAGE_RELATIONS.has(k)).flatMap(([, list]) => list.map(([x]) => x)).filter(x => all.has(x));
  const fed = new Set([...feeds.keys()].filter(q => all.has(q)));
  const traced = new Set([...fed, ...[...fed].flatMap(related)]);
  // The lake's own: an entity another module mentions, or one no cast can be traced to; then their page relations.
  const seeds = [...all].filter(([q, r]) => (r.mentions || []).some(m => m.m !== BOOK_MODULE) || !traced.has(q)).map(([q]) => q);
  const base = new Set(seeds);
  for (const q of seeds) for (const x of related(q)) base.add(x);
  // The book's own cast: its entities and their page relations, where nothing else brings them.
  const mine = new Set();
  if (own) for (const [q, by] of feeds) if (by.has(slug) && all.has(q)) { mine.add(q); for (const x of related(q)) mine.add(x); }
  const ownNames = q => (own && feeds.get(q)?.get(slug)) || new Set();
  const others = q => new Set([...(feeds.get(q) || [])].filter(([s]) => !own || s !== slug).flatMap(([, names]) => [...names]));
  const entities = new Map();
  for (const [q, r] of all) {
    if (!base.has(q) && !mine.has(q)) continue;
    const theirs = others(q), ours = ownNames(q);
    entities.set(q, { q, label: r.label, type: r.type, aliases: (r.aliases || []).filter(a => !theirs.has(a) || ours.has(a)), facts: r.facts || {}, total: r.total || 0 });
  }
  if (own) {
    // The book's cast before the lake build: its entities the lake lacks, made from their records, as the build will
    // make them (label, type, Wikidata's aliases as the lake keeps them, dates; one mention a cast that feeds it) …
    if (cast === undefined) cast = readCast(slug);
    for (const r of cast?.records || []) {
      const q = r.qid;
      if (r.decision !== 'auto' || !/^Q\d+$/.test(q || '') || all.has(q) || entities.has(q)) continue;
      const theirs = others(q), ours = ownNames(q);
      entities.set(q, { q, label: r.label || q, type: r.lake?.type || KIND_TYPE[r.type] || 'topic', aliases: (r.lake?.aliases || []).filter(a => a !== r.label && (!theirs.has(a) || ours.has(a))),
        facts: r.dates || {}, total: feeds.get(q)?.size || 1, cast: true });
      // … with the lake's entities it relates to by a relation that gives a page (the record's `lake.rel`), as `mine`
      // has them for an entity the lake holds …
      for (const x of r.lake?.rel || []) {
        const e = all.get(x);
        if (!e || entities.has(x)) continue;
        const them = others(x), us = ownNames(x);
        entities.set(x, { q: x, label: e.label, type: e.type, aliases: (e.aliases || []).filter(a => !them.has(a) || us.has(a)), facts: e.facts || {}, total: e.total || 0 });
      }
    }
    // … and the names it feeds, on every entity of its own, where the lake does not hold them yet.
    for (const [q, by] of feeds) {
      const e = by.has(slug) && entities.get(q);
      if (!e || e.names) continue;
      for (const n of by.get(slug)) if (n !== e.label && !e.aliases.includes(n)) e.aliases.push(n);
    }
  }
  const only = (q, name) => {
    const r = all.get(q);
    if (!r && !entities.has(q)) return;
    const e = entities.get(q) || entities.set(q, { q, label: r.label, type: r.type, aliases: [], names: [], facts: r.facts || {}, total: r.total || 0 }).get(q);
    if (name == null) return;
    if (e.names) { if (!e.names.includes(name)) e.names.push(name); } else if (name !== e.label && !e.aliases.includes(name)) e.aliases.push(name);
  };
  for (const q of keep) only(q, null);
  for (const [name, q] of Object.entries(adopted)) only(q, name);
  return entities;
}

/** The year an entity's record first dates it: born, founded, started or held (the lake's facts, from Wikidata);
    null when it has none. "-0509" is 509 BC. */
export function firstYear(facts = {}) {
  const years = ['born', 'founded', 'start', 'date'].map(k => { const m = String(facts[k] || '').match(/^(-?\d{1,4})/); return m ? +m[1] : null; }).filter(y => y !== null);
  return years.length ? Math.min(...years) : null;
}

// Folding keeps every character's length, so an offset into the folded text is the same offset into the original.
const foldChar = c => { if (c === '’' || c === '‘') return "'"; const d = c.normalize('NFD').replace(/[̀-ͯ]/g, ''); return d.length === c.length ? d : c; };
export const fold = s => Array.from(String(s), foldChar).join('');
const lower = s => Array.from(s, c => { const l = c.toLowerCase(); return l.length === c.length ? l : c; }).join('');
const clean = s => String(s ?? '').replace(/^the\s+/i, '').replace(/\s+/g, ' ').trim();

const isWord = c => c !== undefined && /[\p{L}\p{N}]/u.test(c);
// A hyphen or apostrophe with letters on both sides is inside a word ("Anglo-Saxon", "d'Amboise"), except the
// possessive ’s, which may follow a match ("Alexander’s").
export function startsWord(t, i) {
  if (i === 0) return true;
  const p = t[i - 1];
  if (isWord(p)) return false;
  if ((p === '-' || p === "'") && isWord(t[i - 2])) return false;
  return true;
}
export function endsWord(t, j) {
  if (j >= t.length) return true;
  const n = t[j];
  if (isWord(n)) return false;
  if (n === "'" && isWord(t[j + 1])) return t[j + 1] === 's' && !isWord(t[j + 2]);
  if (n === '-' && isWord(t[j + 1])) return false;
  return true;
}

function addTo(trie, key, entry) {
  let node = trie;
  for (let k = 0; k < key.length; k++) { let next = node.get(key[k]); if (!next) { next = new Map(); node.set(key[k], next); } node = next; }
  let ends = node.get(END);
  if (!ends) node.set(END, (ends = []));
  ends.push(entry);
}
/** The longest dictionary string starting at t[i] that ends at a word boundary, and no later than `limit` (a place
    decision's span, which no other match may cross): { e, ends } or null. A string of the lake's that ends off a word
    (Wikidata's "U.S.S.R.", "U.S.") ends no match, for a term ends on a letter or a digit: the shelf gives such a name
    without its full stop (NSC-68's "U.S.S.R", step 8d); a string the shelf decides may (its untag('G.', 'Gen.')). */
function longest(trie, t, i, limit = Infinity) {
  let node = trie, j = i, best = null;
  for (;;) {
    const ends = node.get(END);
    if (ends && j > i && endsWord(t, j) && (isWord(t[j - 1]) || ends.some(x => x.decided))) best = { e: j, ends };
    if (j >= t.length || j >= limit) break;
    const next = node.get(t[j]);
    if (!next) break;
    node = next; j++;
  }
  return best;
}

/** The dictionary: two tries, names (matched exactly) and common nouns (matched in any case), from every entity's
    label and aliases under the rules above, with the book's decisions applied. An entry is
    { q, label, alias, exact (the alias is the entity's full name), proper, type, first (year), total, decided }.
    `places` holds the decisions for one place, by paragraph id: Map id → [{ key, id, text, n, q, entry (null: left
    untagged) }], which tagText applies to the paragraph it is given the id of. */
export function buildAliasIndex(entities, { decisions = {} } = {}) {
  const exact = new Map(), loose = new Map();
  const decided = new Map(); // folded string → { text, q } (q null: left untagged)
  const excluded = new Set();
  const split = placeDecisions(decisions), places = new Map();
  for (const d of split.places) {
    let entry = null;
    if (d.q) {
      const e = entities.get(d.q);
      if (!e) throw new Error(`decision "${d.key}" names ${d.q}, which the lake has no entry for`);
      entry = { q: e.q, label: e.label, alias: d.text, exact: true, proper: /^\p{Lu}/u.test(d.text), type: e.type, first: firstYear(e.facts), total: e.total, decided: true };
    }
    (places.get(d.id) || places.set(d.id, []).get(d.id)).push({ ...d, entry });
  }
  decisions = split.book;
  for (const [k, v] of Object.entries(decisions)) {
    if (/^Q\d+$/.test(k)) { if (v === null) excluded.add(k); else throw new Error(`decision ${k}: an entity's decision can only be null (left out)`); } else decided.set(fold(clean(k)), { text: clean(k), q: v });
  }
  let strings = 0;
  for (const e of entities.values()) {
    if (excluded.has(e.q)) continue;
    const label = clean(e.label), seen = new Set();
    // An entity a book's lake holds only for a decision or an adopted name is matched by those strings alone (bookLake).
    for (const raw of e.names ?? [e.label, ...e.aliases]) {
      const s = clean(raw);
      if (!s) continue;
      const key = fold(s);
      if (seen.has(key)) continue;
      seen.add(key);
      if (decided.has(key)) continue;
      const proper = /^\p{Lu}/u.test(key), caps = proper && key === key.toUpperCase();
      if (proper ? key.length < (caps ? 2 : 3) : key.length < MIN_COMMON) continue;
      // A common noun matches only by the entity's own name: an idea's aliases are loose synonyms ("protection" for
      // protectionism, "burn" for combustion), where a person's or a place's are other names for the same thing.
      if (!proper && (!COMMON_TYPES.has(e.type) || s !== label)) continue;
      const entry = { q: e.q, label: e.label, alias: s, exact: s === label, proper, type: e.type, first: firstYear(e.facts), total: e.total, decided: false };
      if (proper) addTo(exact, key, entry); else addTo(loose, lower(key), entry);
      strings++;
    }
  }
  for (const [key, d] of decided) {
    // Left untagged: a span with no entity (choose gives null for it, and tagText steps over it).
    if (!d.q) { const proper = /^\p{Lu}/u.test(key); addTo(proper ? exact : loose, proper ? key : lower(key), { q: null, label: null, alias: d.text, exact: true, proper, decided: true }); continue; }
    const e = entities.get(d.q);
    if (!e) throw new Error(`decision "${d.text}" names ${d.q}, which the lake has no entry for`);
    const proper = /^\p{Lu}/u.test(key);
    const entry = { q: e.q, label: e.label, alias: d.text, exact: true, proper, type: e.type, first: firstYear(e.facts), total: e.total, decided: true };
    if (proper) addTo(exact, key, entry); else addTo(loose, lower(key), entry);
    strings++;
  }
  return { exact, loose, strings, decided, excluded, places };
}

/** Where a paragraph's place decisions (buildAliasIndex `places`, for its id) stand in its text: { spans: [{ s, e, d }]
    in text order, unapplied: [{ d, why }] }. The string is found as it stands (accents folded, case kept), at word
    boundaries; with no occurrence given it must stand once. */
export function placeSpans(text, list = []) {
  const t = fold(text), spans = [], unapplied = [];
  for (const d of list) {
    const k = fold(d.text), at = [];
    for (let i = t.indexOf(k); i >= 0; i = t.indexOf(k, i + 1)) if (startsWord(t, i) && endsWord(t, i + k.length)) at.push(i);
    const why = !at.length ? `"${d.text}" does not stand in ${d.id}`
      : d.n == null && at.length > 1 ? `"${d.text}" stands ${at.length} times in ${d.id}: say which (#1 … #${at.length})`
      : d.n != null && d.n > at.length ? `"${d.text}" stands ${at.length === 1 ? 'once' : `${at.length} times`} in ${d.id}, not ${d.n}` : null;
    if (why) { unapplied.push({ d, why }); continue; }
    const s = at[(d.n ?? 1) - 1], e = s + k.length, clash = spans.find(x => x.s < e && s < x.e);
    if (clash) { unapplied.push({ d, why: `it overlaps "${clash.d.key}"` }); continue; }
    spans.push({ s, e, d });
  }
  return { spans: spans.sort((a, b) => a.s - b.s), unapplied };
}

/** The counts a human reads: per entity (with the strings it was matched as and one context), per entity skipped by
    the era rule, and per shared string resolved. */
export function newStats() {
  return {
    terms: 0, paragraphs: 0,
    byEntity: new Map(), // q → { q, label, type, first, count, aliases: Map(text → n), example }
    skipped: new Map(),  // q → { q, label, type, first, alias, count }
    ambiguous: new Map(), // "text → q (over q2, q3)" → n
    common: new Map(),   // a name passed over as a common word of the book (tagText) → n
    places: new Map(),   // a place decision's key → { d, applied (0 or 1), why (when it did not apply) }
  };
}
function context(text, s, e) {
  const a = Math.max(0, s - 45), b = Math.min(text.length, e + 45);
  return `${a > 0 ? '…' : ''}${text.slice(a, s)}[${text.slice(s, e)}]${text.slice(e, b)}${b < text.length ? '…' : ''}`.replace(/\n/g, ' ');
}

/** Which candidate a matched string means, by the era rule, the type order and the mention count; null for none (a
    string the shelf leaves untagged, or one whose every entity is out of era). */
export function choose(ends, year, stats) {
  const decided = ends.find(c => c.decided);
  if (decided) return decided.q ? decided : null;
  const after = c => year != null && c.first != null && c.first > year;
  const pool = ends.filter(c => !after(c) || c.exact);
  if (stats) for (const c of ends) if (after(c) && !c.exact) {
    const s = stats.skipped.get(c.q) || { q: c.q, label: c.label, type: c.type, first: c.first, alias: c.alias, count: 0 };
    s.count++; stats.skipped.set(c.q, s);
  }
  if (!pool.length) return null;
  // Alive in the era first; then the entity whose own name the string is, before one that has it as an alias (the
  // Roman Empire before the Byzantine Empire for "Roman Empire"); then by type; then by the Master Index's mentions.
  if (pool.length > 1) pool.sort((a, b) => (after(a) - after(b)) || (b.exact - a.exact) || (typeRank(a.type) - typeRank(b.type)) || (b.total - a.total) || a.q.localeCompare(b.q));
  return pool[0];
}

/** Whether a matched string is a common word of its book, not a name: one word with a capital (and no other), which
    the book writes in lower case more often than capitalised in mid-sentence (`counts`, text.mjs caseCounts over the
    whole book). The data test holds every book to the same rule (tests/bibliotheca-data.test.mjs). */
export function commonWord(s, counts) {
  if (!counts || !/^\p{Lu}\p{Ll}+$/u.test(s)) return false;
  const k = counts.get(s.toLowerCase());
  return !!k && k.lower > k.upper;
}

/** The terms of one text: [{ s, e, qid, label }], offsets into `text`, sorted and non-overlapping. `counts` is the
    book's caseCounts; without it no word is held to be a common word of the book. `id` is the paragraph's, for the
    place decisions the index holds for it (placeSpans): each span is its decision's entity or no term, and no other
    match crosses it. */
export function tagText(text, index, { year = null, stats = null, counts = null, id = null } = {}) {
  const t = fold(text), tl = lower(t), out = [];
  const placed = id != null && index.places?.get(id) ? placeSpans(text, index.places.get(id)) : { spans: [], unapplied: [] };
  if (stats) {
    for (const { d, why } of placed.unapplied) stats.places.set(d.key, { d, applied: 0, why });
    for (const { d } of placed.spans) stats.places.set(d.key, { d, applied: 1, why: null });
  }
  let k = 0;
  for (let i = 0; i < t.length;) {
    const place = placed.spans[k];
    if (place && i === place.s) {
      const c = place.d.entry;
      if (c) {
        out.push({ s: i, e: place.e, qid: c.q, label: c.label });
        if (stats) {
          stats.terms++;
          const matched = text.slice(i, place.e);
          const r = stats.byEntity.get(c.q) || { q: c.q, label: c.label, type: c.type, first: c.first, count: 0, aliases: new Map(), example: context(text, i, place.e) };
          r.count++; r.aliases.set(matched, (r.aliases.get(matched) || 0) + 1); stats.byEntity.set(c.q, r);
        }
      }
      i = place.e; k++;
      continue;
    }
    if (!isWord(t[i]) || !startsWord(t, i)) { i++; continue; }
    const limit = place ? place.s : Infinity;
    const a = longest(index.exact, t, i, limit), b = longest(index.loose, tl, i, limit);
    let hit = a && (!b || a.e >= b.e) ? a : b;
    if (!hit) { i++; continue; }
    let c = choose(hit.ends, year, stats);
    // A name the book uses as a common word (the Manifesto's "Bourgeoisie and Proletariat", 65 times "proletariat")
    // is not that name, wherever it stands; a shelf decision that names the string still wins (c.decided). The common
    // noun of the same span, an idea's or a topic's own name, may still be the term.
    if (c && c.proper && !c.decided && commonWord(text.slice(i, hit.e), counts)) {
      if (stats) { const k = text.slice(i, hit.e); stats.common.set(k, (stats.common.get(k) || 0) + 1); }
      c = hit === a && b && b.e === a.e ? choose(b.ends, year, stats) : null;
      if (c) hit = b;
    }
    // The longest string at this position is what the text means here, even when its entity is out of era: the
    // words inside it are not terms of their own ("Republic" in a skipped "Italian Republic").
    if (!c) { i = hit.e; continue; }
    out.push({ s: i, e: hit.e, qid: c.q, label: c.label });
    if (stats) {
      stats.terms++;
      const matched = text.slice(i, hit.e);
      const r = stats.byEntity.get(c.q) || { q: c.q, label: c.label, type: c.type, first: c.first, count: 0, aliases: new Map(), example: context(text, i, hit.e) };
      r.count++; r.aliases.set(matched, (r.aliases.get(matched) || 0) + 1); stats.byEntity.set(c.q, r);
      if (hit.ends.length > 1 && !c.decided) { const k = `"${matched}" → ${c.q} ${c.label} (over ${hit.ends.filter(x => x !== c).map(x => `${x.q} ${x.label}`).join(', ')})`; stats.ambiguous.set(k, (stats.ambiguous.get(k) || 0) + 1); }
    }
    i = hit.e;
  }
  return out;
}

/** A book's caseCounts over every paragraph, the evidence tagText's common-word rule reads. */
export const bookCounts = book => caseCounts(book.chapters.flatMap(c => c.paragraphs).map(p => p.text));

/** Tags every paragraph of a book in place; returns the stats. With `mask` (a book Claude translated: marks.js
    maskForTags), each paragraph is tagged on mask(text), a string of the same length with every doubt sign and every
    original-script run blanked, so no term falls in or across a sign and every offset is still one into the text. */
export function tagBook(book, index, { year = null, stats = newStats(), mask = null } = {}) {
  const counts = bookCounts(book);
  for (const c of book.chapters) for (const p of c.paragraphs) {
    const t = mask ? mask(p.text) : p.text;
    if (t.length !== p.text.length) throw new Error(`${book.slug} ${p.id}: the mask changed the text's length`);
    p.terms = tagText(t, index, { year, stats, counts, id: p.id });
    stats.paragraphs++;
  }
  // A place decision whose paragraph the book does not have.
  const ids = new Set(book.chapters.flatMap(c => c.paragraphs.map(p => p.id)));
  for (const [id, list] of index.places || []) if (!ids.has(id)) for (const d of list) stats.places.set(d.key, { d, applied: 0, why: `the book has no paragraph ${id}` });
  return stats;
}

/** The place decisions that did not apply, as lines of text (the report, and the command line's warning). */
export const unappliedPlaces = stats => [...stats.places.values()].filter(p => !p.applied).map(p => `"${p.d.key}" → ${p.d.q ?? 'untagged'}: did not apply, ${p.why}`);

const fmt = n => n.toLocaleString('en-GB');
/** The report as text. */
export function report(book, stats, index, { top = 40, year = null } = {}) {
  const rows = [...stats.byEntity.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const out = [];
  out.push(`${book.title}: ${fmt(book.chapters.length)} chapters, ${fmt(stats.paragraphs)} paragraphs, ${fmt(stats.terms)} terms, ${fmt(rows.length)} entities (dictionary of ${fmt(index.strings)} strings${year != null ? `, era rule at ${year}` : ''})`);
  out.push('', `Top ${Math.min(top, rows.length)} entities by matches:`);
  out.push('  count  qid         type          first  label                                 matched as                              e.g.');
  for (const r of rows.slice(0, top)) {
    const as = [...r.aliases].sort((a, b) => b[1] - a[1]).map(([t, n]) => (r.aliases.size > 1 ? `${t} (${n})` : t)).join(', ');
    out.push(`  ${String(r.count).padStart(5)}  ${r.q.padEnd(11)} ${r.type.padEnd(13)} ${String(r.first ?? '').padStart(5)}  ${r.label.slice(0, 36).padEnd(37)} ${as.slice(0, 38).padEnd(39)} ${r.example}`);
  }
  const skipped = [...stats.skipped.values()].sort((a, b) => b.count - a.count);
  out.push('', `Skipped by the era rule (first dated after ${year ?? '—'}, matched by a short alias, not the full name): ${fmt(skipped.reduce((n, s) => n + s.count, 0))} matches of ${fmt(skipped.length)} entities`);
  for (const s of skipped.slice(0, 15)) out.push(`  ${String(s.count).padStart(5)}  ${s.q.padEnd(11)} ${s.type.padEnd(13)} ${String(s.first).padStart(5)}  ${s.label.slice(0, 36).padEnd(37)} as "${s.alias}"`);
  const amb = [...stats.ambiguous].sort((a, b) => b[1] - a[1]);
  out.push('', `Shared strings resolved (era, then type, then mentions): ${fmt(amb.length)}`);
  for (const [k, n] of amb.slice(0, 15)) out.push(`  ${String(n).padStart(5)}  ${k}`);
  const common = [...stats.common].sort((a, b) => b[1] - a[1]);
  out.push('', `Names passed over as common words of the book (mostly in lower case in mid-sentence): ${fmt(common.reduce((n, [, c]) => n + c, 0))} matches of ${fmt(common.length)} strings`);
  for (const [k, n] of common.slice(0, 15)) out.push(`  ${String(n).padStart(5)}  "${k}"`);
  const dec = [...index.decided.values()];
  out.push('', `Decisions from the shelf: ${fmt(dec.length + index.excluded.size)}`);
  for (const d of dec) out.push(`  "${d.text}" → ${d.q ? `${d.q} ${stats.byEntity.get(d.q)?.label || ''} (${fmt(stats.byEntity.get(d.q)?.aliases.get(d.text) || 0)} matches)` : 'left untagged'}`);
  for (const q of index.excluded) out.push(`  ${q} left out`);
  const places = [...stats.places.values()], missed = unappliedPlaces(stats);
  out.push('', `Decisions for one place: ${fmt(places.length)}, ${fmt(places.length - missed.length)} applied${missed.length ? `, ${fmt(missed.length)} DID NOT APPLY (put each right in shelf.mjs):` : ''}`);
  for (const l of missed) out.push(`  ${l}`);
  for (const p of places.filter(p => p.applied)) out.push(`  "${p.d.key}" → ${p.d.q ? `${p.d.q} ${p.d.entry?.label || ''}` : 'left untagged'}`);
  return out.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const slug = process.argv[2];
  if (!slug) { console.error('usage: node bibliotheca/scripts/tag-terms.mjs <slug>'); process.exit(2); }
  // A book Claude translated (translated.mjs): a held one is never written here; an untagged one is left as it is.
  const t = translatedEntry(slug);
  if (t) {
    if (!t.served) { console.error(`${slug} is held (C2) and is built outside the repository; nothing written`); process.exit(2); }
    if (!t.tag) { console.log(`${slug}: not tagged (${t.why})`); process.exit(0); }
    const book = readBook(slug);
    const index = buildAliasIndex(bookLake(slug, { keep: shelfEntities(t.decisions) }), { decisions: t.decisions });
    const year = book.work.published ?? book.era[1];
    // masked in the book's own scope: the manuscript's (its chapters are Persian) or plain (second readers, step 4: code 2)
    const scope = book.chapters.some(c => c.lang === 'fa') ? 'manuscript' : 'plain';
    const stats = tagBook(book, index, { year, mask: s => maskForTags(s, { scope }) });
    book.generated = new Date().toISOString();
    writeBook(book);
    writeIndex();
    console.log(report(book, stats, index, { year }));
    for (const l of unappliedPlaces(stats)) console.error(`WARNING ${slug}: ${l}`);
    process.exit(0);
  }
  const entry = shelfEntry(slug), book = readBook(slug);
  const index = buildAliasIndex(bookLake(slug, { keep: shelfEntities(entry.decisions) }), { decisions: entry.decisions });
  const year = entry.work.published;
  const stats = tagBook(book, index, { year });
  book.generated = new Date().toISOString();
  writeBook(book);
  writeIndex();
  console.log(report(book, stats, index, { year }));
  for (const l of unappliedPlaces(stats)) console.error(`WARNING ${slug}: ${l}`);
}
