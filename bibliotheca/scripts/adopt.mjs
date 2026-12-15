// Writes bibliotheca/scripts/adopted.mjs: the names a book was tagged with that only another book's cast gave the lake
// (tag-terms.mjs, the header's three sources), so that the rule of 11 December 2026 (BI-18) takes no term from a book
// whose terms were read at its landing. For each book named, every term of its file (bibliotheca/data/books/<slug>.json)
// whose string the book's lake without adoption (bookLake, `adopted` empty) no longer gives its entity, and that no shelf
// decision of the book decides (for the string, or for that one place: volume I of Gibbon's "Julian" who bought the
// empire is Didius Julianus where its place decisions say so), is adopted: the lake's string (the label or alias that
// matched, as the lake holds it) → the term's QID, with the casts it came from and the times the book is tagged with it.
// The other books' entries are kept.
// A string the lake's other names would take elsewhere or a term on an entity no cast gives is reported, not adopted.
//   node bibliotheca/scripts/adopt.mjs <slug> …            print what each book would adopt
//   node bibliotheca/scripts/adopt.mjs <slug> … --write    and write adopted.mjs
// Run it on a book's committed terms (before any re-tag under the new rule): its result is the book's terms as read.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, shelfEntry, readBook } from './shelf.mjs';
import { LAKE, BOOK_MODULE, readLake, castFeeds, bookLake, shelfEntities, buildAliasIndex, tagText, bookCounts, fold, placeDecisions, placeSpans, PAGE_RELATIONS } from './tag-terms.mjs';
import { castPath, castDecisions, lakeWithoutCast, nameKey, settings, commonWords, extractNames } from './cast.mjs';
import { translatedEntry } from './translated.mjs';
import { ADOPTED, KNOWN } from './adopted.mjs';

export const ADOPTED_PATH = join(ROOT, 'bibliotheca', 'scripts', 'adopted.mjs');
const clean = s => String(s ?? '').replace(/^the\s+/i, '').replace(/\s+/g, ' ').trim();
const key = s => fold(clean(s));
const lowerKey = s => key(s).toLowerCase();

/** What a book must adopt to keep its terms: { adopt: Map name → { q, label, from, why, terms }, problems: [text] }. */
export function adoption(slug, { all = readLake(), feeds = castFeeds(), book = readBook(slug), decisions = translatedEntry(slug)?.decisions || shelfEntry(slug).decisions || {} } = {}) {
  const { book: strings, places } = placeDecisions(decisions);
  const decided = new Set(Object.keys(strings).filter(k => !/^Q\d+$/.test(k)).map(key));
  // The spans the book's decisions for one place settle, by paragraph: the tagger puts the decision's entity there
  // itself, whatever names the entity has.
  const at = new Map();
  for (const d of places) (at.get(d.id) || at.set(d.id, []).get(d.id)).push(d);
  const placed = (p, t) => at.has(p.id) && placeSpans(p.text, at.get(p.id)).spans.some(x => x.s === t.s && x.e === t.e && x.d.q === t.qid);
  const view = bookLake(slug, { all, feeds, keep: shelfEntities(decisions), adopted: {} });
  const adopt = new Map(), problems = [];
  // The casts each entity came by: those feeding it, and those feeding an entity it is a page relation of.
  const casters = new Map();
  const add = (q, s2) => (casters.get(q) || casters.set(q, new Set()).get(q)).add(s2);
  for (const [q, by] of feeds) for (const s2 of by.keys()) {
    add(q, s2);
    for (const [k, list] of Object.entries(all.get(q)?.rel || {})) if (PAGE_RELATIONS.has(k)) for (const [x] of list) add(x, s2);
  }
  const has = (names, s) => names.some(n => key(n) === key(s) || (clean(n) === clean(n).toLowerCase() && lowerKey(n) === lowerKey(s)));
  for (const c of book.chapters) for (const p of c.paragraphs) for (const t of p.terms || []) {
    const s = p.text.slice(t.s, t.e);
    if (decided.has(key(s)) || placed(p, t)) continue;
    const e = view.get(t.qid);
    if (e && has(e.names ?? [e.label, ...e.aliases], s)) continue;
    const r = all.get(t.qid);
    if (!r) { problems.push(`${p.id} "${s}" → ${t.qid}: not in the lake`); continue; }
    const names = [r.label, ...(r.aliases || [])];
    const n = names.find(x => key(x) === key(s)) ?? names.find(x => clean(x) === clean(x).toLowerCase() && lowerKey(x) === lowerKey(s));
    if (n == null) { problems.push(`${p.id} "${s}" → ${t.qid} ${r.label}: no name of its entity in the lake`); continue; }
    // A name of an entity the book's lake gives (from the lake, or its own cast) came by another cast; an entity the
    // book's lake lacks, or holds only for a decision's string, came by other casts: those that feed it, or an entity
    // whose page relation it is (the lake build fetched it for them).
    const whole = !e || !!e.names;
    const from = whole ? [...(casters.get(t.qid) || [])].filter(s2 => s2 !== slug) : [...(feeds.get(t.qid) || [])].filter(([s2, ns]) => s2 !== slug && ns.has(n)).map(([s2]) => s2);
    if (!from.length) { problems.push(`${p.id} "${s}" → ${t.qid} ${r.label}: no other book's cast gives it`); continue; }
    const was = adopt.get(n);
    if (was && was.q !== t.qid) { problems.push(`"${n}" is tagged ${was.q} and ${t.qid}`); continue; }
    const a = was || adopt.set(n, { q: t.qid, label: r.label, from, why: whole ? 'entity' : 'name', terms: 0 }).get(n);
    a.terms++;
  }
  return { adopt, problems };
}

/** The lake a cast's run read until 11 December 2026 (cast.mjs lakeWithoutCast then): the whole lake less the
    entities only this book is tagged with and their bare page relations (bar `keep`), less the previous run's names.
    Kept here only to work out KNOWN. */
export function castLakeBefore(slug, previous, { all = readLake(), keep = [] } = {}) {
  const own = new Set((previous?.records || []).flatMap(r => [r.name, ...(r.aliases || [])]).map(nameKey));
  const mine = m => m.m === BOOK_MODULE && String(m.u).includes(`#book=${slug}&`);
  const related = r => Object.entries(r.rel || {}).filter(([k]) => PAGE_RELATIONS.has(k)).flatMap(([, list]) => list.map(([x]) => x));
  const stay = new Set(keep);
  const gone = new Set([...all].filter(([q, r]) => !stay.has(q) && r.mentions?.length && r.mentions.every(mine)).map(([q]) => q));
  const kept = new Set([...all].filter(([q, r]) => !gone.has(q) && r.mentions?.length).flatMap(([, r]) => related(r)));
  for (const q of [...gone]) for (const x of related(all.get(q))) if (all.has(x) && !all.get(x).mentions?.length && !kept.has(x) && !stay.has(x)) gone.add(x);
  const entities = new Map();
  for (const [q, r] of all) if (!gone.has(q)) entities.set(q, { q, label: r.label, type: r.type, aliases: (r.aliases || []).filter(a => !own.has(nameKey(a))), facts: r.facts || {}, total: r.total || 0 });
  return entities;
}

/** What a book's cast run must know to find the cast it found before 11 December 2026: { known: Map name → { q, label,
    from, spans }, problems: [text] }. The run's names (extractNames, with its year, case counts, minimum mentions and
    decisions as the run takes them) are read from the lake it reads now (cast.mjs lakeWithoutCast); a name the cast's
    last run did not hold (no record's name, alias or book-only name, no skipped or unresolved name) was a term of the
    lake it read before (castLakeBefore), and the term that took it there is known: the lake's string → its QID (the
    entity may be the cast's own: Capital and Interest's "Lasalle" is Lassalle, whom the Manifesto names in full, so
    "Ferdinand Lassalle" was a term and "Ferdinand" no name). Again until no name is new. A name the last run held that
    the run no longer finds is a problem, as is a new name the lake before did not tag either. */
export function knownNames(slug, { all = readLake(), feeds = castFeeds(), book = readBook(slug), previous = JSON.parse(readFileSync(castPath(slug), 'utf8')), adopted = ADOPTED[slug] || {} } = {}) {
  const entry = shelfEntry(slug);
  const decisions = castDecisions(entry.decisions, { previous, overrides: previous?.overrides || [] });
  const keep = shelfEntities(decisions), year = entry.work.published, counts = bookCounts(book);
  const { minMentions } = settings(previous), common = commonWords(book);
  const held = new Set([
    ...previous.records.flatMap(r => [r.name, ...(r.aliases || []), ...(r.local || [])]),
    ...(previous.skipped || []).flatMap(r => [r.name, ...(r.aliases || [])]),
    ...(previous.unresolved || []).map(r => r.name),
  ].map(nameKey));
  const before = buildAliasIndex(castLakeBefore(slug, previous, { all, keep }), { decisions });
  const tb = new Map();
  for (const c of book.chapters) for (const p of c.paragraphs) tb.set(p.id, tagText(p.text, before, { year, counts, id: p.id }));
  // The names the run found with the lake before, today: a record's name it no longer finds there either went with the
  // lake since the last run (another module now gives the name), not with the rule.
  const namesBefore = new Set(extractNames(book, before, { year, minMentions, common }).flatMap(n => [n.name, ...n.spellings]).map(nameKey));
  const known = new Map();
  const done = (problems, notes) => {
    for (const a of known.values()) a.spans = 0;
    for (const c of book.chapters) for (const p of c.paragraphs) for (const t of tb.get(p.id)) for (const [n, a] of known) if (a.q === t.qid && lowerKey(n) === lowerKey(p.text.slice(t.s, t.e))) a.spans++;
    return { known, problems, notes };
  };
  for (let pass = 0; pass < 6; pass++) {
    const view = lakeWithoutCast(slug, previous, LAKE, keep, { all, feeds, adopted, known: Object.fromEntries([...known].map(([n, a]) => [n, a.q])) });
    const names = extractNames(book, buildAliasIndex(view, { decisions }), { year, minMentions, common });
    const found = new Set(names.flatMap(n => [n.name, ...n.spellings]).map(nameKey));
    const lost = previous.records.map(r => nameKey(r.name)).filter(h => !found.has(h));
    const problems = lost.filter(h => namesBefore.has(h)).map(h => `"${h}": a record's name the run no longer finds`);
    const notes = lost.filter(h => !namesBefore.has(h)).map(h => `"${h}": a record's name the lake of today takes before and after (not the rule's doing)`);
    // New: a name the last run did not hold, or a record's name in a form its record lacks (Positive Theory's record
    // "INNSBRUCK", where "Innsbruck" was a term).
    const forms = new Map();
    for (const r of previous.records) for (const x of [r.name, ...(r.aliases || []), ...(r.local || [])]) (forms.get(nameKey(x)) || forms.set(nameKey(x), new Set()).get(nameKey(x))).add(fold(clean(x)));
    const fresh = names.filter(n => !held.has(nameKey(n.name))).concat(names.filter(n => held.has(nameKey(n.name)) && forms.has(nameKey(n.name)))
      .map(n => ({ ...n, spellings: [n.name, ...n.spellings].filter(x => !forms.get(nameKey(n.name)).has(fold(clean(x)))) })).filter(n => n.spellings.length).map(n => ({ ...n, name: n.spellings[0], spellings: n.spellings.slice(1) })));
    if (!fresh.length) return done(problems, notes);
    let added = 0;
    for (const n of fresh) {
      // The terms the lake before tagged over the name's places in the book.
      const forms = [n.name, ...n.spellings];
      for (const c of book.chapters) for (const p of c.paragraphs) for (const x of forms) for (let i = p.text.indexOf(x); i >= 0; i = p.text.indexOf(x, i + 1)) {
        for (const t of tb.get(p.id)) {
          if (!t.qid || t.e <= i || t.s >= i + x.length) continue;
          const s = p.text.slice(t.s, t.e), r = all.get(t.qid), lake = [r.label, ...(r.aliases || [])];
          const name = lake.find(y => key(y) === key(s)) ?? lake.find(y => lowerKey(y) === lowerKey(s));
          if (name == null || known.has(name)) continue;
          known.set(name, { q: t.qid, label: r.label, from: [...(feeds.get(t.qid) || [])].map(([s2]) => s2).filter(s2 => s2 !== slug), spans: 0, for: n.name });
          added++;
        }
      }
    }
    if (!added) return done([...problems, ...fresh.map(n => `"${n.name}" (${n.mentions}): a name the last run did not hold, and no term of the lake before takes it`)], notes);
  }
  throw new Error(`${slug}: the known names do not settle`);
}

/** adopted.mjs's text. */
export function adoptedText(adopted, known = {}) {
  const out = [
    '// The names each book adopted: names another book\'s cast gave the lake, which the book was tagged with and read at its',
    '// landing before the rule of 11 December 2026 (BI-18; tag-terms.mjs, the header\'s three sources), kept in this book',
    '// alone. Written by bibliotheca/scripts/adopt.mjs from the books\' committed terms (the migration of 11 December 2026:',
    '// HEAD 824ee7aa), not by hand: { slug: { the lake\'s string: the QID it tags } }. The tagger (tag-terms.mjs bookLake) puts',
    '// each name back on its entity in that book\'s lake, bringing the entity by that name alone where the book\'s lake',
    '// lacks it, and a cast\'s run reads it too (cast.mjs lakeWithoutCast), so the name is not found again as the book\'s own.',
    '// Each line says the entity, the casts the name or entity came from ("name": the entity is the lake\'s or this',
    '// book\'s, the name another cast\'s; "entity": only other casts give the entity) and the times the book was tagged with',
    '// it then. A name leaves the list when the book\'s own cast takes it, or a reader decides otherwise by a shelf decision.',
    'export const ADOPTED = {',
  ];
  for (const slug of Object.keys(adopted).sort()) {
    const rows = adopted[slug];
    out.push(`  ${JSON.stringify(slug)}: {`);
    for (const [name, a] of [...rows].sort((x, y) => x[0].localeCompare(y[0]))) out.push(`    ${JSON.stringify(name)}: ${JSON.stringify(a.q)}, // ${a.label}; ${a.why} from ${a.from.join(', ')}; ${a.terms} term${a.terms === 1 ? '' : 's'}`);
    out.push('  },');
  }
  out.push('};', '',
    '// The names each cast\'s run knows (cast.mjs lakeWithoutCast) though the lake less the casts lacks them: names the run',
    '// found in the lake through another book\'s cast before 11 December 2026, so they were not this cast\'s to find. Written',
    '// by adopt.mjs (knownNames) at the same migration: { slug: { the lake\'s string: the QID it tagged for the run } }. The',
    '// tagger does not read this list. Each line says the entity, the name the run would otherwise find, the casts feeding',
    '// the entity then and the spans of the book the lake before tagged so.',
    'export const KNOWN = {');
  for (const slug of Object.keys(known).sort()) {
    out.push(`  ${JSON.stringify(slug)}: {`);
    for (const [name, a] of [...known[slug]].sort((x, y) => x[0].localeCompare(y[0]))) out.push(`    ${JSON.stringify(name)}: ${JSON.stringify(a.q)}, // ${a.label}; for "${a.for}"; ${a.from.length ? 'fed by ' + a.from.join(', ') : 'fed by no other cast'}; ${a.spans} span${a.spans === 1 ? '' : 's'}`);
    out.push('  },');
  }
  out.push('};', '');
  return out.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2), slugs = args.filter(a => !a.startsWith('--'));
  if (!slugs.length) { console.error('usage: node bibliotheca/scripts/adopt.mjs <slug> … [--write]'); process.exit(2); }
  const all = readLake(), feeds = castFeeds();
  // The books already in the list are worked out again from their terms with the books named (the same terms give the
  // same names), so the file is written whole.
  const rows = {};
  let bad = 0;
  for (const slug of [...new Set([...slugs, ...Object.keys(ADOPTED)])].sort()) {
    const { adopt, problems } = adoption(slug, { all, feeds });
    const terms = [...adopt.values()].reduce((n, a) => n + a.terms, 0);
    console.log(`${slug}: ${adopt.size} names adopted (${terms} terms)${problems.length ? `; ${problems.length} problems` : ''}`);
    for (const [n, a] of adopt) console.log(`  "${n}" → ${a.q} ${a.label}: ${a.why} from ${a.from.join(', ')}; ${a.terms}`);
    for (const p of problems) console.log(`  problem: ${p}`);
    bad += problems.length;
    if (adopt.size) rows[slug] = adopt; else delete rows[slug];
  }
  // A book with a cast: the names its run knows, with the adopted names just worked out.
  const knowns = {};
  for (const slug of [...new Set([...slugs, ...Object.keys(KNOWN)])].sort()) {
    if (!existsSync(castPath(slug))) continue;
    const { known, problems, notes } = knownNames(slug, { all, feeds, adopted: Object.fromEntries([...(rows[slug] || [])].map(([n, a]) => [n, a.q])) });
    const spans = [...known.values()].reduce((n, a) => n + a.spans, 0);
    console.log(`${slug} (cast run): ${known.size} names known (${spans} spans)${problems.length ? `; ${problems.length} problems` : ''}`);
    for (const [n, a] of known) console.log(`  known "${n}" → ${a.q} ${a.label} (for the name "${a.for}"); fed by ${a.from.join(', ') || '-'}; ${a.spans}`);
    for (const p of problems) console.log(`  problem: ${p}`);
    for (const p of notes || []) console.log(`  note: ${p}`);
    bad += problems.length;
    if (known.size) knowns[slug] = known;
  }
  if (args.includes('--write')) {
    if (bad) { console.error(`${bad} problems: nothing written`); process.exit(1); }
    writeFileSync(ADOPTED_PATH, adoptedText(rows, knowns));
    console.log(`wrote ${ADOPTED_PATH.slice(ROOT.length).replace(/\\/g, '/')}`);
  }
}
