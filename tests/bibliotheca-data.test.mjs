// Bibliotheca data: the corpus importer (Gutenberg boilerplate cut, chapters and paragraphs split by a book's layout,
// typography set: text.mjs's one level of chapters, and build-book.mjs's splitWork for books of books, notes of other
// shapes, front matter and titles in Title Case), the Master Index tagger (whole words, longest match first, names
// exact, common nouns by their own name, the era rule, the shelf's decisions) on fixtures, the rights rule, and the
// built files of every book on the shelf (bibliotheca/data/books/*.json, bibliotheca/data/index.json) against the data
// contract in bibliotheca/scripts/build-book.mjs, the chapters stated for each below, the lake, and the book's own
// time (no term dated after its text). Pure: no server, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { stripBoilerplate, normalise, roman, sentenceCase, splitChapters } from '../bibliotheca/scripts/text.mjs';
import { buildAliasIndex, tagText, tagBook, newStats, report, firstYear, fold, loadLake, TYPE_RANK, typeRank, choose, placeDecisions, placeSpans } from '../bibliotheca/scripts/tag-terms.mjs';
import { SHELF, shelfEntry, checkRights, checkEuRights, officialTerms, indexEntry, bookJson, licenceReasons, LICENSED_CHANGES, OGL, BOOKS, INDEX, ROOT, MAX_BYTES, CACHE, usGovernmentReasons, usGovernmentBasis, US_GOVERNMENT_LAW, EU_GOV_RULE } from '../bibliotheca/scripts/shelf.mjs';
import { chaptersOf, paperFile } from '../bibliotheca/scripts/paper.mjs';
import { expandBook, compactBook, isCompact } from '../bibliotheca/lib/terms.js';
import { servedTranslated } from '../bibliotheca/scripts/translated.mjs';
import { bookRecord, splitWork, splitBook, titleCase, caseCounts, sourceFile, bookText } from '../bibliotheca/scripts/build-book.mjs';
import { readEconlib, merge as mergeReadings, sourceOf, textWords, table as tableText, renumber, straightQuotes, scribble, checkAgainst, witnessWords, shelfWords, joinBroken } from '../bibliotheca/scripts/scan-text.mjs';
import { tidyAlias } from '../lake/scripts/aliases.mjs';
import { wordCount } from '../kino/lib/text.js';

const read = p => JSON.parse(readFileSync(p, 'utf8'));
// A book file with its terms in the full form, as every script and the reader take it (bibliotheca/lib/terms.js).
const readBookFile = p => expandBook(read(p));
const texts = book => book.chapters.flatMap(c => c.paragraphs);

// ---- Fixtures: a Gutenberg-shaped file (CRLF, header, contents list, a dedication, two chapters with a footnote,
// verse and a note on a heading, an appendix, the footer) and the layout that reads it.
const FIXTURE = [
  'The Project Gutenberg eBook of A Test Book', '', 'This eBook is for the use of anyone anywhere.', '', 'Title: A Test Book', '',
  '*** START OF THE PROJECT GUTENBERG EBOOK A TEST BOOK ***', '', 'A Test Book', '', 'Contents', '', ' DEDICATION', ' CHAPTER I. OF ROME AND SPARTA', ' CHAPTER II. OF FRANCE', '', '',
  'DEDICATION', '', 'To the reader', '', 'A short word of _dedication_ -- nothing more.', '', '', '', '',
  'THE BOOK', '', '', '', '',
  'CHAPTER I.', 'OF ROME AND SPARTA, AND OF', 'DARIUS', '', '',
  'Rome and Sparta stood for many ages armed', 'and free.[1] So did the Switzers.', '',
  ' [1] A note on Rome, _cf_. "Burd," p. 5, written 1469-94.', ' It runs on.', '',
  "Second paragraph of chapter one, 'quoted' here.", '',
  'Virtu contro al Furore', "    Prendera l'arme, e fia il combatter corto.", '', '', '', '',
  'CHAPTER II.[1]', 'OF FRANCE', '', ' [1] This chapter has a note on its heading.', '', 'The King of France went to Italy.', '', '', '', '',
  'APPENDIX', '', 'Not part of the book.', '',
  '*** END OF THE PROJECT GUTENBERG EBOOK A TEST BOOK ***', '', 'Updated editions will replace the previous one.', '',
].join('\r\n');
const LAYOUT = {
  chapter: /^CHAPTER ([IVXL]+)\.(?:\[\d+\])?$/, numbering: 'roman', count: 2,
  sections: [{ heading: /^DEDICATION$/, n: 0, title: 'Dedication', until: /^THE BOOK$/ }],
  end: /^APPENDIX$/, proper: ['Rome', 'Sparta', 'Darius', 'France'],
};
const entity = (q, label, type, aliases, facts, total = 0) => [q, { q, label, type, aliases, facts, total }];
// A lake in little: the shapes and the clashes the real one has (lake/data/e/*.json).
const LAKE = new Map([
  entity('Q1747689', 'Ancient Rome', 'place', ['Roman civilization'], { founded: '-0753', dissolved: '0476' }),
  entity('Q17167', 'Roman Republic', 'place', ['res publica', 'Rome'], { founded: '-0509', dissolved: '-0027-01-1' }, 1),
  entity('Q2277', 'Roman Empire', 'place', ['Imperium Romanum'], { start: '-0027-0', end: '0395' }, 1),
  entity('Q12544', 'Byzantine Empire', 'place', ['Roman Empire', 'Byzantium'], { founded: '0395-01-17', dissolved: '1453-05-29' }, 5),
  entity('Q38', 'Italy', 'place', ['Italian Republic'], { founded: '1946-06-18' }, 1),
  entity('Q172579', 'Kingdom of Italy', 'place', ['Italy'], { founded: '1861-03-17', dissolved: '1946-06-18' }, 1),
  entity('Q142', 'France', 'place', ['French Republic'], { founded: '1958-10-04' }, 2),
  entity('Q70972', 'Kingdom of France', 'place', ['French kingdom'], { founded: '0987', dissolved: '1791-09-04' }, 1),
  entity('Q4128', 'Louis Aragon', 'person', ['Aragon'], { born: '1897-10-03', died: '1982-12-24' }),
  entity('Q1399', 'Niccolò Machiavelli', 'person', ['Machiavel'], { born: '1469-05-03', died: '1527-06-21' }, 1),
  entity('Q179073', 'protectionism', 'idea', ['protection'], {}),
  entity('Q7257', 'ideology', 'idea', [], {}),
  entity('Q198', 'war', 'topic', [], {}, 9),
  entity('Q435583', 'Old Swiss Confederacy', 'place', ['Swiss Confederation', 'Switzerland'], { founded: '1291-08', dissolved: '1798-03-05' }),
  entity('Q12548', 'Holy Roman Empire', 'place', ['HRE', 'Reich'], { founded: '0962-02-02', dissolved: '1806-08-06' }),
  entity('Q1519778', 'Republic', 'party', ['REPUBLIKA'], { founded: '2021-03-09' }),
]);
const YEAR = 1532;
const spans = (text, index, opts = { year: YEAR }) => tagText(text, index, opts).map(t => [text.slice(t.s, t.e), t.qid]);

test('importer: the Gutenberg header, footer and licence are cut, and a file without the markers is refused', () => {
  const body = stripBoilerplate(FIXTURE);
  assert.ok(!/Gutenberg/.test(body), 'no Gutenberg text survives');
  assert.ok(!body.includes('Updated editions'), 'the licence is cut');
  assert.ok(body.includes('CHAPTER I.') && body.includes('Not part of the book.'), 'everything between the markers stays for the splitter');
  assert.ok(!body.includes('\r'), 'line endings are \\n');
  assert.equal(stripBoilerplate('﻿' + FIXTURE), body, 'a byte-order mark goes');
  assert.throws(() => stripBoilerplate('Just text\nwith no markers\n'), /START OF THE PROJECT GUTENBERG/);
  assert.throws(() => stripBoilerplate(FIXTURE.split('*** END')[0]), /END OF THE PROJECT GUTENBERG/);
});

test('importer: chapters by the layout, with the kept section first and nothing after the end of the book', () => {
  const chapters = splitChapters(stripBoilerplate(FIXTURE), LAYOUT);
  assert.deepEqual(chapters.map(c => [c.n, c.heading, c.title]), [[0, 'Dedication', 'Dedication'], [1, 'Chapter I', 'Of Rome and Sparta, and of Darius'], [2, 'Chapter II', 'Of France']]);
  assert.deepEqual(chapters[0].paragraphs.map(p => p.text), ['To the reader', 'A short word of dedication — nothing more.'], 'the section ends at its `until` line');
  const all = chapters.flatMap(c => c.paragraphs.map(p => p.text)).join('\n');
  assert.ok(!/APPENDIX|Not part of the book|THE BOOK|Contents/.test(all), 'the contents list, the divider and the appendix are not chapters');
  assert.deepEqual(chapters[2].paragraphs.map(p => [p.id, p.kind, p.note ?? null]), [['c02-n01', 'note', 1], ['c02-p02', 'para', null]], 'a note on the heading comes first');
  assert.equal(chapters[2].words, 9 + 7, 'words are whitespace tokens, as Kino counts them; a note’s "[1]" marker is one');
  for (const c of chapters) for (const p of c.paragraphs) assert.deepEqual(p.terms, [], 'no terms before the tagger runs');
  assert.throws(() => splitChapters(stripBoilerplate(FIXTURE), { ...LAYOUT, count: 3 }), /2 numbered chapters found, the layout expects 3/);
  assert.throws(() => splitChapters(stripBoilerplate(FIXTURE), { ...LAYOUT, end: /^COLOPHON$/ }), /`end` line was not found/);
  assert.throws(() => splitChapters(stripBoilerplate(FIXTURE), { ...LAYOUT, chapter: /^PART ([IVXL]+)$/, sections: [] }), /no heading line matched/);
});

test('importer: paragraphs join their hard wraps, notes and verse are told apart, typography is set', () => {
  const c1 = splitChapters(stripBoilerplate(FIXTURE), LAYOUT)[1];
  assert.deepEqual(c1.paragraphs.map(p => [p.id, p.kind, p.text]), [
    ['c01-p01', 'para', 'Rome and Sparta stood for many ages armed and free.[1] So did the Switzers.'],
    ['c01-n02', 'note', '[1] A note on Rome, cf. “Burd,” p. 5, written 1469–94. It runs on.'],
    ['c01-p03', 'para', 'Second paragraph of chapter one, ‘quoted’ here.'],
    ['c01-v04', 'verse', 'Virtu contro al Furore\nPrendera l’arme, e fia il combatter corto.'],
  ]);
  assert.equal(c1.paragraphs[1].note, 1);
  assert.equal(normalise('a -- b "c" \'d\' e_f 1469-94  x y'), 'a — b “c” ‘d’ ef 1469–94 x y');
  assert.equal(normalise('“already curly” — stays'), '“already curly” — stays');
  assert.equal(roman('XVIII'), 18);
  assert.equal(roman('XXVI'), 26);
  assert.throws(() => roman('ABC'), /not a Roman numeral/);
  assert.equal(sentenceCase('WHY THE KINGDOM OF DARIUS, CONQUERED BY ALEXANDER, DID NOT REBEL', ['Darius', 'Alexander']), 'Why the kingdom of Darius, conquered by Alexander, did not rebel');
  assert.equal(sentenceCase('CONCERNING NEW PRINCIPALITIES WHICH ARE ACQUIRED BY ONE’S OWN ARMS'), 'Concerning new principalities which are acquired by one’s own arms');
});

test('tagger: whole words, longest match first, no match inside another, names case and all', () => {
  const index = buildAliasIndex(LAKE);
  assert.deepEqual(spans('Rome and Sparta stood armed; Rome’s walls; Romeo; rome.', index), [['Rome', 'Q17167'], ['Rome', 'Q17167']], 'a possessive ’s after a name is fine; Romeo and rome are not Rome');
  assert.deepEqual(spans('the Kingdom of France and France', index), [['Kingdom of France', 'Q70972'], ['France', 'Q142']], 'the longer string wins and nothing is matched inside it');
  assert.deepEqual(spans('the Roman Empire fell', index), [['Roman Empire', 'Q2277']], 'the entity whose own name the string is beats one that has it as an alias, whatever its mentions');
  assert.deepEqual(spans('the Holy Roman Empire, or HRE, and the Reich', index), [['Holy Roman Empire', 'Q12548'], ['HRE', 'Q12548'], ['Reich', 'Q12548']], 'short names in capitals match exactly');
  assert.deepEqual(spans('Anglo-Rome and d’Rome', index), [], 'a hyphen or apostrophe inside a word is no boundary');
  const text = 'Niccolo Machiavelli wrote it; Machiavel to the English.';
  const terms = tagText(text, index, { year: YEAR });
  assert.deepEqual(terms, [{ s: 0, e: 19, qid: 'Q1399', label: 'Niccolò Machiavelli' }, { s: 30, e: 39, qid: 'Q1399', label: 'Niccolò Machiavelli' }], 'accents fold for matching; offsets index the original text; label is the entity’s name');
  assert.equal(fold('Niccolò').length, 'Niccolò'.length);
  assert.equal(fold('Niccolò’s'), "Niccolo's");
});

test('tagger: common nouns match in any case, by their own name only, four letters or more', () => {
  const index = buildAliasIndex(LAKE);
  assert.deepEqual(spans('Ideology and ideology; under the protection of Venice; war and wars; ideologies.', index), [['Ideology', 'Q7257'], ['ideology', 'Q7257']]);
});

test('tagger: the era rule skips an entity first dated after the book unless the text has its full name, and explains', () => {
  const index = buildAliasIndex(LAKE), stats = newStats();
  assert.deepEqual(spans('Ferdinand of Aragon; Louis Aragon the poet; Italy; Italian Republic', index, { year: YEAR, stats }), [['Louis Aragon', 'Q4128'], ['Italy', 'Q38']]);
  assert.deepEqual([...stats.skipped.values()].map(s => [s.q, s.alias, s.count]), [['Q4128', 'Aragon', 1], ['Q172579', 'Italy', 1], ['Q38', 'Italian Republic', 1]]);
  assert.deepEqual([...stats.ambiguous], [['"Italy" → Q38 Italy (over Q172579 Kingdom of Italy)', 1]]);
  assert.deepEqual(spans('Ferdinand of Aragon', index, { year: null }), [['Aragon', 'Q4128']], 'with no year there is no era rule');
  assert.equal(firstYear({ founded: '-0509', dissolved: '-0027-01-1' }), -509);
  assert.equal(firstYear({ start: '-0027-0', end: '0395' }), -27);
  assert.equal(firstYear({ born: '1469-05-03', died: '1527-06-21' }), 1469);
  assert.equal(firstYear({ died: '1527' }), null, 'a death alone does not date an entity');
  assert.equal(firstYear({}), null);
});

// The four types of 21 November 2026: a type missing from TYPE_RANK was ranked before every other (indexOf -1), so a
// polity would have beaten a person of the same name where a place does not. Each of the four ranks as the type its
// entries were read as before (a polity was a place; a site is clicked as a place; a period and a series were events),
// and a type the tagger does not know ranks last.
test('tagger: a polity, a site, a period and a series rank as a place or an event; a type it does not know ranks last', async () => {
  const { TYPES } = await import('../lake/scripts/types.mjs');
  for (const t of TYPES) assert.ok(typeRank(t) >= 0 && typeRank(t) < TYPE_RANK.length, `${t} is ranked`);
  assert.equal(typeRank('polity'), typeRank('place')); assert.equal(typeRank('site'), typeRank('place'));
  assert.equal(typeRank('period'), typeRank('event')); assert.equal(typeRank('series'), typeRank('event'));
  assert.equal(typeRank('widget'), TYPE_RANK.length);
  const c = (q, type, total) => ({ q, label: q, alias: 'Name', exact: true, proper: true, type, first: null, total, decided: false });
  assert.equal(choose([c('Q2', 'polity', 1), c('Q1', 'person', 9)]).q, 'Q2', 'a polity before a person, as a place');
  assert.equal(choose([c('Q2', 'polity', 1), c('Q1', 'place', 9)]).q, 'Q1', 'a polity and a place tie on type: the mentions decide');
  assert.equal(choose([c('Q2', 'widget', 99), c('Q1', 'election', 1)]).q, 'Q1', 'an unknown type last');
});

test('tagger: the shelf’s decisions win: retarget, leave out, add a word; a wrong decision is refused', () => {
  const index = buildAliasIndex(LAKE, { decisions: { France: 'Q70972', Republic: null, Switzers: 'Q435583', 'the Rome': 'Q1747689', Q198: null } });
  assert.deepEqual(spans('France, the Republic, the Switzers, Rome and war; the Kingdom of France', index),
    [['France', 'Q70972'], ['Switzers', 'Q435583'], ['Rome', 'Q1747689'], ['Kingdom of France', 'Q70972']]);
  assert.throws(() => buildAliasIndex(LAKE, { decisions: { Foo: 'Q999999' } }), /no entry/);
  assert.throws(() => buildAliasIndex(LAKE, { decisions: { Q198: 'Q7257' } }), /only be null/);
});

test('tagger: a string the shelf leaves untagged is left whole, so no shorter name inside it is a term', () => {
  const lake = new Map([...LAKE, entity('Q15', 'Africa', 'place', [], {}), entity('Q180393', 'Kingdom of the Two Sicilies', 'place', ['Sicilies'], { founded: '1738' })]);
  const index = buildAliasIndex(lake, { decisions: { 'South Africa': null, 'Two Sicilies': null } });
  assert.deepEqual(spans('South Africa and Africa; the Two Sicilies, and the Sicilies of 1816.', index, { year: 1788 }), [['Africa', 'Q15'], ['Sicilies', 'Q180393']],
    'Darwin’s South Africa is not the continent, Gibbon’s Two Sicilies not the Bourbons’ kingdom; the bare words still are');
  assert.deepEqual(spans('South African Republic', buildAliasIndex(new Map([...lake, entity('Q193619', 'South African Republic', 'place', [], { founded: '1852' })]), { decisions: { 'South Africa': null } })),
    [['South African Republic', 'Q193619']], 'a longer name that starts with it is still the longest match');
});

test('tagger: tagBook fills every paragraph and the report names the top entities, the skipped and the decided', () => {
  const index = buildAliasIndex(LAKE, { decisions: { Switzers: 'Q435583' } });
  const book = { title: 'T', chapters: [{ n: 1, paragraphs: [{ id: 'c01-p01', text: 'Rome, Italy and the Switzers; Aragon.', terms: [] }, { id: 'c01-p02', text: 'Nothing here.', terms: [] }] }] };
  const stats = tagBook(book, index, { year: YEAR });
  assert.equal(stats.terms, 3);
  assert.equal(stats.paragraphs, 2);
  assert.deepEqual(book.chapters[0].paragraphs[1].terms, []);
  const r = report(book, stats, index, { year: YEAR });
  for (const s of ['3 terms, 3 entities', 'Roman Republic', 'Skipped by the era rule (first dated after 1532', 'Louis Aragon', '"Switzers" → Q435583 Old Swiss Confederacy (1 matches)']) assert.ok(r.includes(s), `report has: ${s}`);
});

test('tagger: a name the book writes mostly in lower case is a common word of the book, not a term, unless the shelf names it', () => {
  // The refresh of 3 December 2026 brought in Q2059879, "Proletariat", a Polish party founded in 1882, and the tagger
  // gave it the Communist Manifesto's three capitalised "Proletariat" (the class: 65 times in lower case). A one-word
  // label is its own full name, so the era rule let it through; the book's own usage (caseCounts) is what tells.
  const party = entity('Q2059879', 'Proletariat', 'party', [], { founded: '1882' });
  const lake = new Map([...LAKE, party]);
  const para = (id, text) => ({ id, text, terms: [] });
  const manifesto = () => ({ title: 'M', chapters: [{ n: 1, paragraphs: [
    para('c01-p01', 'The history of the proletariat is short, and the proletariat grows; the proletariat of Rome was idle.'),
    para('c01-p02', 'Society splits into two classes, Bourgeoisie and Proletariat, and the proletariat rises.'),
    para('c01-p03', 'Proletariat and bourgeois face each other, and the proletariat has nothing to lose but Rome.'),
  ] }] });
  const tagged = (book, decisions = {}, l = lake) => { tagBook(book, buildAliasIndex(l, { decisions }), { year: 1848 }); return book.chapters[0].paragraphs.flatMap(p => p.terms.map(t => [p.text.slice(t.s, t.e), t.qid])); };
  // Without the book's counts the hazard is plain: the exact full name passes the era rule.
  assert.deepEqual(spans('two classes, Bourgeoisie and Proletariat', buildAliasIndex(lake), { year: 1848 }), [['Proletariat', 'Q2059879']]);
  // With them: neither the mid-sentence nor the sentence-opening "Proletariat" is the party; Rome, a name, still is.
  assert.deepEqual(tagged(manifesto()), [['Rome', 'Q17167'], ['Rome', 'Q17167']]);
  // A shelf decision that names the string is a human's word that the book means the entity there.
  assert.deepEqual(tagged(manifesto(), { Proletariat: 'Q2059879' }).filter(([s]) => s === 'Proletariat'), [['Proletariat', 'Q2059879'], ['Proletariat', 'Q2059879']]);
  // The idea whose own name is the word in lower case may still be the term, capitalised or not.
  // (Q132603 is Wikidata's proletariat, the class; the Master Index has no entry for it today.)
  const idea = entity('Q132603', 'proletariat', 'idea', [], {});
  assert.deepEqual(tagged(manifesto(), {}, new Map([...lake, idea])).filter(([, q]) => q !== 'Q17167'), [
    ...Array(3).fill(['proletariat', 'Q132603']), ['Proletariat', 'Q132603'], ['proletariat', 'Q132603'], ['Proletariat', 'Q132603'], ['proletariat', 'Q132603']]);
  // A name the book writes with its capital in mid-sentence as often as not stays a name.
  const named = { title: 'N', chapters: [{ n: 1, paragraphs: [para('c01-p01', 'In 1882 the Proletariat was founded; the proletariat of Warsaw joined the Proletariat.')] }] };
  assert.deepEqual(tagged(named), [['Proletariat', 'Q2059879'], ['Proletariat', 'Q2059879']]);
});

// ---- splitWork (build-book.mjs): the layouts the other books need, each on a file in little of the shape it reads.
const gutenberg = (...lines) => ['*** START OF THE PROJECT GUTENBERG EBOOK A TEST ***', '', ...lines, '', '*** END OF THE PROJECT GUTENBERG EBOOK A TEST ***'].join('\r\n');
const summary = chapters => chapters.map(c => [c.n, c.heading, c.title, ...(c.part ? [c.part] : [])]);
const paras = c => c.paragraphs.map(p => [p.id, p.kind, ...(p.note ? [p.note] : []), p.text]);

test('splitWork: books of chapters numbered within each (Smith), a book’s introduction and appendix, a table, a margin', () => {
  const text = stripBoilerplate(gutenberg(
    'Contents', '', ' BOOK I. OF THINGS', ' CHAPTER I. OF A', '',
    'INTRODUCTION AND PLAN', '', '      The plan of the work, set', '      with a margin of six.', '',
    'BOOK I.', 'OF THE CAUSES OF', 'THINGS IN EUROPE.', '',
    'CHAPTER I.', 'OF THE DIVISION OF LABOUR IN EUROPE.', '', '      Labour in Europe is divided, and the division', '      of labour is all.', '',
    '  Year    Price     Average', '  1202      0  12   0', '  1205      0  13   4', '',
    'CHAPTER II.', 'OF MONEY.', '', '      Money is a wheel.', '',
    'BOOK II.', 'OF STOCK.', '', '      INTRODUCTION.', '', '      The introduction of the second book.', '',
    'CHAPTER I.', 'OF THE DIVISION OF STOCK.', '', '      Stock is divided.', '',
    '      APPENDIX TO BOOK II', '', '      An account.'));
  const layout = {
    indent: 6, tables: true,
    sections: [{ heading: /^INTRODUCTION AND PLAN$/, n: 0, title: 'Introduction and plan' }, { heading: /^\s*APPENDIX TO BOOK II$/, n: 299, title: 'Appendix', part: true }],
    part: { heading: /^BOOK ([IVX]+)\.$/, label: 'Book', title: 'block', count: 2 },
    chapter: { heading: /^CHAPTER ([IVXL]+)\.$/, title: 'block', within: true, count: 3 },
    intro: { title: 'Introduction', drop: /^\s*INTRODUCTION\.$/ },
  };
  const chapters = splitWork(text, layout);
  const one = { n: 1, heading: 'Book I', title: 'Of the causes of things in Europe' }, two = { n: 2, heading: 'Book II', title: 'Of stock' };
  assert.deepEqual(summary(chapters), [
    [0, 'Introduction and plan', 'Introduction and plan'],
    [101, 'Book I, Chapter I', 'Of the division of labour in Europe', one], [102, 'Book I, Chapter II', 'Of money', one],
    [200, 'Book II', 'Introduction', two], [201, 'Book II, Chapter I', 'Of the division of stock', two],
    [299, 'Book II, Appendix', 'Appendix', two],
  ], 'n is book × 100 + chapter; a title in capitals takes the text’s own case (Europe); the contents list is no book');
  assert.deepEqual(paras(chapters[0]), [['c00-p01', 'para', 'The plan of the work, set with a margin of six.']], 'the margin is not verse');
  assert.deepEqual(paras(chapters[1]), [['c101-p01', 'para', 'Labour in Europe is divided, and the division of labour is all.'],
    ['c101-v02', 'verse', 'Year    Price     Average\n1202      0  12   0\n1205      0  13   4']], 'a table keeps its lines, and its columns less the indent its lines share');
  assert.equal(normalise('     £   s   d\n  1202      0  12   0  ', { columns: true }), '   £   s   d\n1202      0  12   0', 'a first line keeps an indent of its own');
  assert.deepEqual(paras(chapters[3]), [['c200-p01', 'para', 'The introduction of the second book.']], 'the INTRODUCTION label gives way to the title');
  assert.throws(() => splitWork(text, { ...layout, chapter: { ...layout.chapter, count: 4 } }), /3 numbered chapters found, the layout expects 4/);
  assert.throws(() => splitWork(text, { ...layout, part: { ...layout.part, count: 3 } }), /2 books found, the layout expects 3/);
  assert.throws(() => splitWork(text, { ...layout, fix: [['NO SUCH LINE', 'X']] }), /is in the text 0 times, the layout expects 1/);
  assert.throws(() => splitWork(text, { ...layout, start: /^NOWHERE$/ }), /start .* was not found/);
  assert.equal(splitBook(stripBoilerplate(FIXTURE), LAYOUT).length, 3, 'a layout with a chapter regexp is text.mjs’s');
});

test('splitWork: Gibbon’s shape: parts joined, the long title, notes over blocks with their marks, a stray tail', () => {
  const text = stripBoilerplate(gutenberg(
    '         CONTENTS', '', '         Chapter I: The Short Title.—Part I.', '', '     The Long Title Of Rome.—The Fall Of Rome.', '',
    '      Chapter I: The Short Title.—Part I.', '', '     The Long Title Of Rome.—The Fall Of Rome. 101', '',
    '      101 (return) [ A note on the title.—M.]', '',
    '      The empire of Rome was great and long. 1 It fell in A.D. 2 and the', '      fall of the emperors was a title of shame, 2a at last, in its 3d age. 3', '',
    '      1 (return) [ Gibbon’s note, with [a bracket] inside.', '', '      Note: An editor’s note.—M.]', '',
    '      2 (return) [ Another.] The text the file ran on.', '',
    '      3 (return) [ A third.]?', '',
    '      Chapter I: The Short Title.—Part II.', '', '      More of the chapter, by Tangier4 and the rest.', '',
    '      4 (return) [ The fourth.]', '',
    '      Chapter II: The Next.—Part I.', '', '     Of The Senate Of Rome.', '', '      The senate met.'));
  const layout = {
    start: /^ {6}Chapter I:/, notes: 'return', verse: false, indent: 6,
    chapter: { heading: /^\s*Chapter ([IVXLC]+)[:.]/, title: 'next', continued: /Part\s*([IVX]+)\.?$/, case: 'text', first: 1, count: 2 },
  };
  const stats = { notes: 0, unmarked: [] };
  const chapters = splitWork(text, layout, stats);
  assert.deepEqual(summary(chapters), [[1, 'Chapter I', 'The long title of Rome.—The fall of Rome'], [2, 'Chapter II', 'Of the senate of Rome']],
    'the long title in the text’s own case, its mark gone; Part II carries chapter I on');
  assert.deepEqual(paras(chapters[0]), [
    ['c01-n01', 'note', 101, '[101] A note on the title.—M.'],
    ['c01-p02', 'para', 'The empire of Rome was great and long.[1] It fell in A.D. 2 and the fall of the emperors was a title of shame,[2] at last, in its 3d age.[3]'],
    ['c01-n03', 'note', 1, '[1] Gibbon’s note, with [a bracket] inside.\nNote: An editor’s note.—M.'],
    ['c01-n04', 'note', 2, '[2] Another.'], ['c01-p05', 'para', 'The text the file ran on.'],
    ['c01-n06', 'note', 3, '[3] A third.'],
    ['c01-p07', 'para', 'More of the chapter, by Tangier[4] and the rest.'], ['c01-n08', 'note', 4, '[4] The fourth.'],
  ], 'a date is no mark, nor an ordinal ("3d"); "2a" is note 2’s when the file labels the note "2"; a mark run on to its word is found, text after a note’s bracket is a paragraph, a stray "?" is not');
  // A note's label is its mark: "2a" is note 2a's, and note 2 is not the ordinal "2d" before it (Gibbon's chapter XV).
  const marks = splitWork(stripBoilerplate(gutenberg('      Chapter I: The Short Title.—Part I.', '', '     A Title.', '',
    '      2d. The Romans, and the senate. 2 And the people, and the plebs. 2a', '',
    '      2 (return) [ Gibbon’s.]', '', '      2a (return) [ An editor’s.—M.]')), { ...layout, start: /^ {6}Chapter I:/, chapter: { ...layout.chapter, count: 1 } });
  assert.equal(marks[0].paragraphs[0].text, '2d. The Romans, and the senate.[2] And the people, and the plebs.[2]');
  assert.deepEqual([stats.notes, stats.unmarked], [5, ['Chapter I: note 101']], 'only the title’s note has no mark in the text');
});

test('splitWork: Clausewitz’s shape: pieces before Book I, titles on the heading line, star notes, verse set flush left', () => {
  const text = stripBoilerplate(gutenberg(
    'Contents', '', 'INTRODUCTION', 'BOOK I. ON THE NATURE OF WAR', 'CHAPTER I.\t  What is War?', '',
    'INTRODUCTION', '', 'An editor writes.', '', 'This Life within', 'all living things.', '',
    'BOOK I. ON THE NATURE OF WAR', '',
    'CHAPTER I. What is War?(*)', '', '(*) A note on the title.', '', 'War is a duel.(*) It is no more.(**)', '', '(*) The first note.', '', '(**) The second.', '',
    'CHAPTER II. Ends and Means in', 'War', '', 'Means.'));
  const layout = {
    start: { line: /^INTRODUCTION$/, nth: 2 }, notes: 'star', keep: [/^This Life within/],
    sections: [{ heading: /^INTRODUCTION$/, n: 0, title: 'Introduction' }],
    part: { heading: /^BOOK ([IVX]+)\.?\s+(.+)$/, label: 'Book', title: 'line', count: 1 },
    chapter: { heading: /^CHAPTER ([IVXL]+)\.\s+(.+)$/, title: 'line', within: true, count: 2 },
  };
  const stats = { notes: 0, unmarked: [] };
  const chapters = splitWork(text, layout, stats);
  const book = { n: 1, heading: 'Book I', title: 'On the nature of war' };
  assert.deepEqual(summary(chapters), [[0, 'Introduction', 'Introduction'], [101, 'Book I, Chapter I', 'What is War?', book], [102, 'Book I, Chapter II', 'Ends and Means in War', book]],
    'the second INTRODUCTION starts the book; a title as printed runs on to its next line');
  assert.deepEqual(paras(chapters[0]), [['c00-p01', 'para', 'An editor writes.'], ['c00-v02', 'verse', 'This Life within\nall living things.']]);
  assert.deepEqual(paras(chapters[1]), [['c101-n01', 'note', 1, '[1] A note on the title.'], ['c101-p02', 'para', 'War is a duel.[2] It is no more.[3]'],
    ['c101-n03', 'note', 2, '[2] The first note.'], ['c101-n04', 'note', 3, '[3] The second.']], 'notes are numbered through the chapter, "(**)" its second in a paragraph');
  assert.deepEqual([stats.notes, stats.unmarked.length], [3, 1]);
});

test('splitWork: Darwin’s shape: an epigraph and two pieces sharing chapter 0, skipped contents, the end of the book', () => {
  const text = stripBoilerplate(gutenberg(
    'A note on the editions of this ebook.', '', 'THE TITLE PAGE', '', '“An epigraph.”', '', 'WHEWELL: Bridgewater.', '',
    'AN HISTORICAL SKETCH OF THE', 'PROGRESS OF OPINION.', '', 'The sketch.[1]', '', ' [1] A footnote', ' running on.', '',
    'Contents', '', 'INTRODUCTION.', 'CHAPTER I. VARIATION', '', 'ORIGIN.', '', 'INTRODUCTION.', '', 'The introduction of geographical distribution.', '',
    'CHAPTER I.', 'VARIATION UNDER DOMESTICATION.', '', 'Causes of variability—Effects of habit.', '', '    An indented aside, prose.', '',
    'CHAPTER II.', 'GEOGRAPHICAL DISTRIBUTION—_continued_.', '', 'Distribution again.', '',
    'GLOSSARY OF TERMS.', '', 'Not the book.'));
  const layout = {
    start: /^“An epigraph/, end: /^GLOSSARY/, notes: 'bracket', verse: false,
    skip: [{ from: /^Contents$/, to: /^ORIGIN\.$/ }, { from: /^ORIGIN\.$/, to: /^INTRODUCTION\.$/ }],
    front: { title: 'Sketch and introduction', pieces: [{ heading: /^AN HISTORICAL SKETCH/, title: 'An historical sketch' }, { heading: /^INTRODUCTION\.$/, title: 'Introduction' }] },
    chapter: { heading: /^CHAPTER ([IVXL]+)\.$/, title: 'block', count: 2 },
  };
  const chapters = splitWork(text, layout);
  assert.deepEqual(summary(chapters), [[0, 'Sketch and introduction', 'Sketch and introduction'], [1, 'Chapter I', 'Variation under domestication'], [2, 'Chapter II', 'Geographical distribution—continued']],
    'a dash in a title set in capitals keeps its italic lower case');
  assert.deepEqual(paras(chapters[0]).map(p => p.slice(1)), [['para', '“An epigraph.”'], ['para', 'WHEWELL: Bridgewater.'], ['para', 'An historical sketch'],
    ['para', 'The sketch.[1]'], ['note', 1, '[1] A footnote running on.'], ['para', 'Introduction'], ['para', 'The introduction of geographical distribution.']]);
  assert.deepEqual(paras(chapters[1]).map(p => p[1]), ['para', 'para'], 'with verse: false an indented block is prose');
  assert.ok(!chapters.flatMap(c => c.paragraphs).some(p => /Not the book|Contents|ORIGIN|editions of this ebook|TITLE PAGE/.test(p.text)));
});

test('splitWork: notes listed under FOOTNOTES (notes \'end\'): each after the paragraph that cites it, a table inside one kept, "[Footnote n: …]" read', () => {
  const text = stripBoilerplate(gutenberg(
    'CHAPTER I', 'OF PEACE', '', 'The first claim [1] and the second.[2]', '', 'A paragraph with no note.', '',
    'FOOTNOTES:', '', '[1] A note with a table:', '', '        Coal      10     12', '        Iron       3      4', '', 'and its end.', '', '[2] The second note', 'running on.', '',
    'CHAPTER II', 'OF WAR', '', 'A third claim.[3]', '', 'Outside.[4]', '', '[4] A note that stands where it is cited.', '',
    'FOOTNOTES:', '', '[Footnote 3: A note [in brackets].', '', 'Its second paragraph.]'));
  const stats = { notes: 0, unmarked: [] };
  const chapters = splitWork(text, { start: /^CHAPTER I$/, notes: 'end', verse: false, tables: 'rows', chapter: { heading: /^CHAPTER ([IVX]+)$/, title: 'block', count: 2 } }, stats);
  assert.deepEqual(paras(chapters[0]), [['c01-p01', 'para', 'The first claim[1] and the second.[2]'], ['c01-n02', 'note', 1, '[1] A note with a table:'],
    ['c01-v03', 'verse', 'Coal      10     12\nIron       3      4'], ['c01-n04', 'note', 1, '[1] and its end.'], ['c01-n05', 'note', 2, '[2] The second note running on.'],
    ['c01-p06', 'para', 'A paragraph with no note.']]);
  assert.deepEqual(paras(chapters[1]), [['c02-p01', 'para', 'A third claim.[3]'], ['c02-n02', 'note', 3, '[3] A note [in brackets].\nIts second paragraph.'],
    ['c02-p03', 'para', 'Outside.[4]'], ['c02-n04', 'note', 4, '[4] A note that stands where it is cited.']]);
  assert.deepEqual([stats.notes, stats.unmarked], [4, []]);
  assert.equal(normalise('Coal  --  1\n------------\nIron  2--', { columns: true }), 'Coal  —   1\n------------\nIron  2—', 'a table’s rule of hyphens and the width of a cell that is a dash are kept');
});

test('titleCase: sentence case by the text’s own usage, regnal numbers, an item’s numeral, a verb by its kin', () => {
  const counts = caseCounts(['the death of Severus was a tyranny of Caracalla, and Richard the First of England, and the reign of Odoacer, the first barbarian king',
    'the empress and the factions of the circus in the reign of Justinian', 'he invaded Italy; the discouragement of agriculture in Europe']);
  assert.equal(titleCase('The Death Of Severus.—Tyranny Of Caracalla.—Richard The First Of England.—Reign Of Odoacer, The First Barbarian King', counts),
    'The death of Severus.—Tyranny of Caracalla.—Richard the First of England.—Reign of Odoacer, the first barbarian king');
  assert.equal(titleCase('Reign Of Justinian.—I. The Empress Theodora.—II. Factions Of The Circus', counts), 'Reign of Justinian.—I. The empress Theodora.—II. Factions of the circus');
  assert.equal(titleCase('He Invades Italy', counts), 'He invades Italy');
  assert.equal(titleCase('OF THE DISCOURAGEMENT OF AGRICULTURE IN EUROPE.', counts), 'Of the discouragement of agriculture in Europe');
  assert.equal(titleCase('The Germans Overrun Gaul', counts, { lower: ['overrun'] }), 'The Germans overrun Gaul');
});

test('shelf: every book is public domain in the US and the UK by its dates, and a wrong finding is refused', () => {
  assert.ok(SHELF.length >= 1);
  // (a paper under an open licence, and a work of the United States Government, pass by other routes: the tests after this one)
  for (const e of SHELF.filter(e => !e.rights.licence && !e.rights.usGovernment)) {
    assert.match(e.slug, /^[a-z0-9-]+$/);
    const chapter = e.layout?.chapter instanceof RegExp ? e.layout.chapter : e.layout?.chapter?.heading;
    // Its source: a Project Gutenberg file, or (for a book Gutenberg lacks) an Internet Archive scan with the
    // transcription its OCR is checked against, the scan's pages and the licence in words (scan-text.mjs); or, where
    // no transcription is free to reuse, a scan read on its own against a second scan (`witness`, no `econlib`); or the
    // proofread pages of a scan at English Wikisource (`wikisource`: wikisource.mjs); or a short work standing whole on
    // one English Wikisource page with no scan, at one revision (`web`, site "wikisource": webtext.mjs; step 8d).
    const reading = e.scan && (e.scan.econlib ? /^https:\/\/www\.econlib\.org\//.test(e.scan.econlib) && Number.isInteger(e.scan.files) : /^[\w.-]+$/.test(e.scan.witness || '')
      // (or, since 25 December 2026, typed from the scan's page images and checked against its own OCR layer: scan-text.mjs, typedScan)
      || (/^[\w-]+\.txt$/.test(e.scan.typed || '') && e.scan.agree > 0 && /^\d{4}-\d{2}-\d{2}$/.test(e.scan.read || '')));
    const source = [Number.isInteger(e.gutenberg), Boolean(e.scan), Boolean(e.wikisource), Boolean(e.web)].filter(Boolean).length === 1
      && (!e.web || (e.web.site === 'wikisource' && Number.isInteger(e.web.revision) && /public domain.*CC BY-SA 4\.0/.test(e.web.licence))
        // (or, since 23 December 2026, an Act of the English Parliament as enacted at legislation.gov.uk: an official act)
        || (e.web.site === 'legislation' && e.author?.role === 'parties' && /Open Government Licence v3\.0/.test(e.web.licence))
        // (or, since 25 December 2026, a text the National Archives transcribes that no officer of the government wrote: the
        // Zimmermann telegram's decode)
        || (e.web.site === 'nara' && /^https:\/\/www\.archives\.gov\/milestone-documents\/[\w-]+$/.test(e.web.url) && /National Archives.*public domain/.test(e.web.licence))
        // (or, since 26 December 2026, a book as the Marxists Internet Archive transcribes it, page by page: Trotsky's My Life)
        || (e.web.site === 'marxists' && /^https:\/\/www\.marxists\.org\/archive\/[\w\/-]+\/$/.test(e.web.url) && e.web.pages?.length > 0 && /public domain/.test(e.web.licence))
        // (or, since 23 December 2026, a treaty as Foreign Relations of the United States prints it: an official act)
        || (e.web.site === 'frus' && e.author?.role === 'parties' && /Foreign Relations of the United States.*public domain/.test(e.web.licence))
        // (or, since 24 December 2026, an Act legislation.gov.uk keeps only as its original print PDF, typed from the PDF's page
        // images and checked against its text layer: the Importation Act 1846)
        || (e.web.site === 'legislation-pdf' && /^https:\/\/www\.legislation\.gov\.uk\/.*\.pdf$/.test(e.web.pdf) && /^[\w-]+\.txt$/.test(e.web.typed) && e.web.agree > 0
          && /Open Government Licence v3\.0/.test(e.web.licence)))
      // (or, since 20 December 2026, `parts`: two sources, each a scan's pages or a run of page images "….jpg" by "{n}";
      // and a scan kept as a PDF, the Constitution's parchment of 1787, and images named "… (page {n}).jpg", the Bill of
      // Rights', the same day)
      && (!e.wikisource || ((e.wikisource.parts ? !e.wikisource.index && !e.wikisource.pages && e.wikisource.parts.length > 1
        && e.wikisource.parts.every(p => (/\.(djvu|pdf)$/.test(p.index) || /\{n\}\)?\.jpg$/.test(p.index)) && /^\d+(-\d+)?$/.test(p.pages) && (p.section === undefined || /^[\w-]+$/.test(p.section)))
        // (or, since 20 December 2026, one image of one page, the Balfour Declaration's sheet: "….jpg", page 1; and a scan kept
        // as a PDF, the Junius Pamphlet's of 1918, read page by page as a djvu is; and one image kept as a PNG, the
        // Proclamation of the Irish Republic's, the same day)
        : (/\.(djvu|pdf)$/.test(e.wikisource.index) || (/\.(jpg|png)$/.test(e.wikisource.index) && e.wikisource.pages === '1')) && /^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(e.wikisource.pages)) && /public domain.*CC BY-SA 4\.0/.test(e.wikisource.licence)))
      && (!e.scan || (/^[\w.-]+$/.test(e.scan.id) && reading && /^\d+-\d+(,\d+-\d+)*$/.test(e.scan.pages) && /public domain/.test(e.scan.licence)));
    // An official act (author.role "parties": the Treaty of Versailles, 17 December 2026) names its makers, the States,
    // not a person: it has no Wikidata person, and its terms are the act's own (rights.official, officialTerms), a reason each.
    // (and, since 24 December 2026, an Act of Parliament, made by Parliament as a body: author.role "body" with rights.official)
    const parties = e.author?.role === 'parties' || (e.author?.role === 'body' && !!e.rights.official);
    assert.ok(e.title && (parties ? e.author.name && e.author.qid === null && officialTerms(e).length >= 2 : e.author?.qid) && source && chapter instanceof RegExp && Number.isInteger(e.work?.published) && e.era?.length === 2, `${e.slug} is complete`);
    // A reason for every person whose words the edition carries, and one for the publication; the finding in words
    // names each one's death and the edition's year, and the dates bear it out.
    const people = [parties ? null : e.author, e.translator, ...(e.editors || [])].filter(Boolean);
    assert.equal(checkRights(e).length, people.length + (parties ? e.rights.official.length : 0) + 1, `${e.slug}: a reason per term`);
    // (a translator whose death date a reasonable search did not find: the basis names her and says so, and the record
    // of the search is there: rights.unknown)
    for (const who of people) {
      if (who.died === null) {
        assert.ok(e.rights.basis.includes(who.name) && /not found after a reasonable search/.test(e.rights.basis), `${e.slug}: the basis says ${who.name}’s death date was not found`);
        assert.ok(e.rights.unknown.some(u => u.name === who.name && u.searched && u.checked === e.rights.checked && u.decision), `${e.slug}: the search for ${who.name} is recorded`);
      } else assert.ok(e.rights.basis.includes(who.died < 0 ? `${-who.died} BC` : String(who.died)), `${e.slug}: the basis gives ${who.name}’s death (${who.died})`);
    }
    assert.ok(e.rights.basis.includes(String(e.published)), `${e.slug}: the basis gives the edition’s year (${e.published})`);
    assert.match(e.rights.basis, /every work published before 1931 is in the public domain in the United States/, e.slug);
    assert.match(e.rights.checked, /^\d{4}-\d{2}-\d{2}$/);
  }
  assert.ok(checkRights(shelfEntry('peloponnesian-war')).includes('Thucydides died 395 BC: UK term ended 31 December 325 BC'), 'a year BC says so');
  assert.ok(checkRights(shelfEntry('on-war')).includes('F. N. Maude died 1933: UK term ended 31 December 2003'), 'an editor’s term is checked too');
  assert.throws(() => checkRights({ ...shelfEntry('on-war'), editors: [{ name: 'Y', died: 1960 }] }), /Y died in 1960, so the UK term runs to 31 December 2030/);
  const prince = shelfEntry('the-prince');
  assert.throws(() => checkRights({ ...prince, rights: { ...prince.rights, uk: 'unknown' } }), /not pd\/pd; the book is not written/);
  assert.throws(() => checkRights({ ...prince, translator: { name: 'X', died: 1990 } }), /UK term runs to 31 December 2060/);
  // The US test is the safe bound (published before this year − 95), not a term: a 1908 book was clear by 1984.
  assert.throws(() => checkRights({ ...prince, published: 1980 }, 2026), /published 1980 is not before 1931, so the date alone cannot confirm "us: pd"/);
  assert.throws(() => checkRights({ ...prince, published: 1931 }, 2026), /not before 1931/);
  assert.ok(checkRights({ ...prince, published: 1930 }, 2026).includes('published 1930, before 1931: public domain in the US'));
  assert.ok(checkRights(prince, 2026).includes('published 1908, before 1931: public domain in the US'));
  // The finding in words states the US rule as it is: no 95-year term for a 1908 publication.
  assert.match(prince.rights.basis, /every work published before 1931 is in the public domain in the United States/);
  assert.match(prince.rights.basis, /at most 75 years, to 31 December 1983/);
  assert.doesNotMatch(prince.rights.basis, /95 years from publication for works published before 1978|31 December 2003/);
  assert.throws(() => checkRights({ ...prince, rights: { us: 'pd', uk: 'pd' } }), /basis in words/);
  assert.throws(() => shelfEntry('no-such-book'), /not on the shelf/);
  const record = bookRecord(prince, []);
  assert.match(record.edition.licence, /header, footer and licence have been removed/);
  assert.deepEqual(record.rights, prince.rights);
  assert.equal(record.edition.url, 'https://www.gutenberg.org/ebooks/1232');
});

// ---- The licence route (content order step 8c, 18 December 2026): a paper VM carries under the open licence its
// publisher states (shelf.mjs, licenceReasons). Its entry has the licence as read (CC BY of a version, its address, the
// statement in the publisher's words, the page and the day) and the attribution the licence asks for (authors, title,
// journal, year, DOI, copyright, licence, VM's changes), and passes by that route alone: not by both, not by neither.
test('shelf: a paper under an open licence has every field of its licence and attribution, and passes by one route only', () => {
  // (the report under the Open Government Licence passes by the same route on other fields: the test after this one)
  const papers = SHELF.filter(e => e.rights.licence && e.rights.licence.name !== OGL.name);
  assert.ok(papers.length >= 1, 'the Papers shelf has a paper');
  for (const e of papers) {
    const r = e.rights, l = r.licence, a = r.attribution, at = what => `${e.slug}: ${what}`;
    assert.equal(e.shelf, 'papers', at('on the Papers shelf'));
    for (const k of ['name', 'version', 'url', 'statement', 'page', 'read']) assert.ok(l[k], at(`licence.${k}`));
    assert.match(l.name, /^CC BY \d\.\d$/, at('CC BY of a version'));
    assert.equal(l.url, `https://creativecommons.org/licenses/by/${l.version}/`, at('the licence’s address'));
    // (Elsevier's statement names the licence as "the CC BY license", with its address: licenceReasons takes both forms;
    // the address as the PDF prints it, "licenses/BY/4.0/" in Cherp et al.'s of 2017)
    assert.match(l.statement, /Creative Commons Attribution|\bCC BY license \(http:\/\/creativecommons\.org\/licenses\/(?:by|BY)\/\d\.\d\/\)/, at('the statement as read'));
    assert.doesNotMatch(l.statement, /NonCommercial|NoDerivatives|ShareAlike|BY-NC|BY-ND|BY-SA/i, at('no NC, ND or SA term'));
    for (const k of ['authors', 'title', 'journal', 'citation', 'year', 'doi', 'copyright', 'licence', 'changes']) assert.ok(a[k] != null && a[k] !== '' && !(Array.isArray(a[k]) && !a[k].length), at(`attribution.${k}`));
    assert.deepEqual(a.authors, [e.author.name, ...(e.editors || []).filter(x => /^co-author/.test(x.role)).map(x => x.name)], at('the authors, as the byline gives them'));
    assert.equal(a.doi, `https://doi.org/${e.paper.doi}`, at('the DOI’s address'));
    assert.ok(a.changes.startsWith(LICENSED_CHANGES), at('VM’s changes said'));
    assert.ok(!('us' in r) && !('uk' in r) && !('eu' in r), at('no public-domain finding'));
    assert.ok(!e.author.born && !e.author.died, at('nothing about the author beyond the byline'));
    assert.equal(checkRights(e).length, 2, at('the licence route'));
    assert.ok(r.basis.includes(l.url) && r.basis.includes(l.statement), at('the basis names the licence and quotes the statement'));
  }
  const paper = papers[0], prince = shelfEntry('the-prince');
  // By both routes: a licence and a public-domain finding.
  assert.throws(() => checkRights({ ...paper, rights: { ...paper.rights, us: 'pd', uk: 'pd' } }), /one route, not both/);
  assert.throws(() => checkRights({ ...prince, rights: { ...prince.rights, licence: paper.rights.licence, attribution: paper.rights.attribution } }), /one route, not both/);
  // By neither: no licence and no public-domain finding.
  const { licence, attribution, ...bare } = paper.rights;
  assert.throws(() => checkRights({ ...paper, rights: bare }), /not pd\/pd; the book is not written/);
  // A licence that is not CC BY, or one with a term CC BY lacks, or an attribution short of a field, is refused.
  const withLicence = l => ({ ...paper, rights: { ...paper.rights, licence: { ...paper.rights.licence, ...l } } });
  assert.throws(() => licenceReasons(withLicence({ name: 'CC BY-NC 4.0' })), /not CC BY/);
  assert.throws(() => licenceReasons(withLicence({ url: 'https://creativecommons.org/licenses/by-nc/4.0/' })), /address/);
  assert.throws(() => licenceReasons(withLicence({ statement: 'Distributed under the Creative Commons Attribution-NonCommercial 4.0 licence.' })), /NonCommercial/);
  assert.throws(() => licenceReasons(withLicence({ read: undefined })), /the day/);
  for (const k of ['authors', 'title', 'journal', 'citation', 'year', 'doi', 'copyright', 'licence', 'changes']) {
    const { [k]: _, ...short } = paper.rights.attribution;
    assert.throws(() => licenceReasons({ ...paper, rights: { ...paper.rights, attribution: short } }), new RegExp(`no ${k}`), k);
  }
  assert.throws(() => licenceReasons({ ...paper, rights: { ...paper.rights, attribution: { ...paper.rights.attribution, authors: ['Someone Else'] } } }), /are not the entry’s/);
});

// A report VM carries under the Open Government Licence its own imprint states (shelf.mjs, crownLicence and oglReasons; 1 January
// 2027). Its entry has the licence as read and the attribution the licence asks for, and no public-domain finding.
test('shelf: a report under the Open Government Licence passes by its own imprint, with the attribution the licence asks for', () => {
  const works = SHELF.filter(e => e.rights.licence?.name === OGL.name);
  assert.deepEqual(works.map(e => e.slug), ['iraq-inquiry-executive-summary']);
  for (const e of works) {
    const r = e.rights, l = r.licence, a = r.attribution, at = what => `${e.slug}: ${what}`;
    assert.equal(e.shelf ?? 'books', 'books', at('on the Books shelf'));
    assert.deepEqual([l.version, l.url], [OGL.version, OGL.url], at('the licence and its address'));
    assert.match(l.statement, /Open Government Licence v3\.0/, at('the statement as read'));
    assert.match(l.page, /^https:\/\/assets\.publishing\.service\.gov\.uk\//, at('the page it was read on'));
    assert.equal(a.statement, OGL.attribution, at('the attribution statement, in the licence’s words'));
    assert.match(a.copyright, /^© Crown copyright \d{4}$/, at('the copyright line'));
    assert.ok(!('us' in r) && !('uk' in r) && !('eu' in r), at('no public-domain finding'));
    assert.ok(checkRights(e).length > 1, at('the licence route'));
    assert.equal(e.web.site, 'govuk-pdf'); assert.match(e.web.pdf, /^https:\/\/assets\.publishing\.service\.gov\.uk\/.*\.pdf$/); assert.ok(e.web.agree > 0);
    assert.equal(shelfIndex.books.find(b => b.slug === e.slug).licence, OGL.name, at('its row in the index says so, and no public-domain note counts it'));
  }
  const report = works[0], prince = shelfEntry('the-prince'), by = x => ({ ...report, rights: { ...report.rights, ...x } });
  assert.throws(() => checkRights(by({ us: 'pd', uk: 'pd' })), /one route, not both/);
  assert.throws(() => checkRights({ ...prince, rights: { ...prince.rights, licence: report.rights.licence, attribution: report.rights.attribution } }), /one route, not both/);
  assert.throws(() => licenceReasons(by({ licence: { ...report.rights.licence, url: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/2/' } })));
  assert.throws(() => licenceReasons(by({ licence: { ...report.rights.licence, statement: '© Crown copyright 2016. All rights reserved.' } })));
  assert.throws(() => licenceReasons(by({ licence: { ...report.rights.licence, read: undefined } })));
  assert.throws(() => licenceReasons(by({ attribution: { ...report.rights.attribution, statement: undefined } })));
  assert.throws(() => licenceReasons(by({ attribution: { ...report.rights.attribution, authors: ['Someone Else'] } })));
});

// ---- The fourth route (content order step 8d, 18 December 2026): a work of the United States Government (shelf.mjs,
// usGovernmentReasons). Its entry names who made it, in what office and as part of what duties, from a page of the
// Office of the Historian, the National Archives or a presidential library that says so, with that page's words and
// the day; its text is the government's own, with no later editor's words. The basis quotes 17 U.S.C. §§ 101 and 105,
// the comparison of terms (Directive 2006/116/EC, article 7(1); CDPA 1988, s.12(6)) and says plainly that the term
// abroad being nil is a reading the owner has accepted, not a court's decision. It passes by that route alone.
test('shelf: a work of the United States Government has the record of its making and the law quoted, and passes by one route only', () => {
  const works = SHELF.filter(e => e.rights.usGovernment);
  assert.ok(works.length >= 1, 'the works of 18 December 2026');
  const L = US_GOVERNMENT_LAW;
  assert.deepEqual(L.us.map(x => x.cite), ['17 U.S.C. § 105(a)', '17 U.S.C. § 101']);
  assert.match(L.us[0].words, /^Copyright protection under this title is not available for any work of the United States Government/);
  assert.match(L.us[1].words, /prepared by an officer or employee of the United States Government as part of that person’s official duties/);
  assert.match(L.eu.words, /the term of protection granted by the Member States shall expire on the date of expiry of the protection granted in the country of origin of the work/);
  assert.match(L.uk.words, /the duration of copyright is that to which the work is entitled in the country of origin/);
  for (const e of works) {
    const r = e.rights, g = r.usGovernment, at = what => `${e.slug}: ${what}`;
    // Its text from one page of the government's own (webtext.mjs), or typed by Wikisource from the government's own
    // printing (Brown v. Board of Education, from the scan of the United States Reports; the Homestead and Dawes Acts, on
    // pages of their own); its maker a person with a Wikidata item, or a body of the government (author.role "body":
    // NSC-68's State–Defense Policy Review Group, the Congress that passed an Act) with none.
    // or typed from the scan of its own printing (25 December 2026: the NSDAP's programme in Nazi Conspiracy and Aggression).
    const body = e.author?.role === 'body', src = e.web || e.wikisource || e.scan;
    assert.ok(e.title && (e.web?.url || e.wikisource?.parts || e.scan?.typed) && /^\d{4}-\d{2}-\d{2}$/.test(src?.read || '') && (body ? e.author.name && e.author.qid === null : /^Q\d+$/.test(e.author?.qid || ''))
      && e.layout?.chapter && Number.isInteger(e.work?.published) && e.era?.length === 2, at('is complete'));
    assert.deepEqual([r.us, r.uk, r.eu], ['pd', 'pd', 'pd'], at('pd in the US, the UK and the EU'));
    assert.equal(e.translator, null, at('no translator'));
    assert.ok(!(e.editors || []).length, at('no editor'));
    for (const k of ['made', 'office', 'duties', 'page', 'words', 'read']) assert.ok(g[k], at(`usGovernment.${k}`));
    assert.equal(r.basis, usGovernmentBasis(e), at('the basis is made from the record'));
    assert.ok(r.basis.includes(g.page) && r.basis.includes(g.words), at('the basis names the page and quotes it'));
    for (const [x, words] of [[L.us[0], 'Copyright protection under this title is not available for any work of the United States Government'],
      [L.us[1], 'prepared by an officer or employee of the United States Government as part of that person’s official duties'],
      [L.eu, 'on the date of expiry of the protection granted in the country of origin of the work'],
      [L.uk, 'the duration of copyright is that to which the work is entitled in the country of origin']]) {
      assert.ok(x.words.includes(words) && r.basis.includes(words), at(`the basis quotes ${x.cite}`));
    }
    assert.match(r.basis, /the United States denies it copyright at home/, at('the US denies it copyright'));
    assert.match(r.basis, /is a reading of those rules, not a decision of a court/, at('the term abroad is a reading'));
    assert.match(r.basis, /owner has accepted works of the United States Government on that reading/, at('the owner has accepted it'));
    assert.match(r.basis, /Copyright and Related Rights Act 2000[\s\S]*rests on the Directive/, at('Ireland: the Act read, the record rests on the Directive'));
    assert.match(r.basis, /carries no later editor’s words/, at('the government’s text alone'));
    assert.equal(checkRights(e).length, 3, at('the reasons of the fourth route'));
    assert.deepEqual(r.euBasis, { rule: EU_GOV_RULE, deaths: [], usGovernment: { ...L.eu }, checked: r.checked }, at('the EU finding is the comparison of terms'));
  }
  const gov = works[0], prince = shelfEntry('the-prince'), paper = SHELF.find(e => e.rights.licence), treaty = shelfEntry('treaty-of-versailles');
  // By two routes: with a licence, with an official act's terms, or with a search for a death.
  assert.throws(() => checkRights({ ...gov, rights: { ...gov.rights, licence: paper.rights.licence, attribution: paper.rights.attribution } }), /one route, not both/);
  assert.throws(() => usGovernmentReasons({ ...gov, rights: { ...gov.rights, official: treaty.rights.official } }), /passes by one route/);
  assert.throws(() => usGovernmentReasons({ ...gov, author: treaty.author }), /passes by one route/);
  assert.throws(() => usGovernmentReasons({ ...gov, rights: { ...gov.rights, unknown: [{ name: 'X' }] } }), /passes by one route/);
  assert.throws(() => checkRights({ ...prince, rights: { ...prince.rights, usGovernment: gov.rights.usGovernment } }), /no translator’s or editor’s words/);
  // By neither: without the record of its making the entry falls to the lives route, which a living author's dates refuse.
  const { usGovernment, ...bare } = gov.rights;
  assert.throws(() => checkRights({ ...gov, author: { ...gov.author, died: 2005 }, rights: bare }, 2026), /died in 2005, so the UK term runs to 31 December 2075/);
  // A record short of a field, from a page that is not the government's, or a basis not made from it, is refused.
  const withG = g => ({ ...gov, rights: { ...gov.rights, usGovernment: { ...gov.rights.usGovernment, ...g } } });
  for (const k of ['made', 'office', 'duties', 'words']) assert.throws(() => usGovernmentReasons(withG({ [k]: '' })), new RegExp(`no ${k}`), k);
  assert.throws(() => usGovernmentReasons(withG({ page: 'https://en.wikisource.org/wiki/The_Long_Telegram' })), /Office of the Historian/);
  assert.throws(() => usGovernmentReasons(withG({ read: undefined })), /the day it was read/);
  assert.throws(() => usGovernmentReasons({ ...gov, rights: { ...gov.rights, basis: gov.rights.basis + ' A court has decided it.' } }), /usGovernmentBasis/);
  assert.throws(() => checkRights({ ...gov, rights: { ...gov.rights, uk: 'unknown' } }), /not pd\/pd; the book is not written/);
  assert.throws(() => checkRights({ ...gov, rights: { ...gov.rights, euBasis: { ...gov.rights.euBasis, deaths: [{ name: 'X', died: 1990 }] } } }), /comparison of terms/);
});

// ---- The EU term (S0, 16 November 2026): every book carries rights.eu with its basis. "pd" only when everyone whose
// words the hosted text carries died more than 70 years before 1 January of this year (Directive 2006/116/EC; Ireland's
// Act of 2000 the same), each death with the source it was read from; otherwise "unconfirmed", with what is missing.
// Quotation (kino, learning) accepts only "pd" books (bibliotheca/scripts/quotes.mjs).
test('shelf: every book has an EU finding, "pd" only when every death is 70 years past and sourced, else "unconfirmed" with what is missing', () => {
  const UNCONFIRMED = { 'karl-marx-and-the-close-of-his-system': 'Alice M. Macdonald', 'natural-value': 'Christian A. Malloch' };
  const year = new Date().getUTCFullYear();
  // (a paper under an open licence has no term to reckon: its right is the licence; a work of the United States
  // Government's EU finding is the comparison of terms, checked in the test of the fourth route)
  for (const [e, book] of shelfBooks.filter(([e]) => e.rights.usGovernment)) {
    assert.equal(book.rights.eu, 'pd', `${e.slug}: the book file carries the shelf’s EU finding`);
    assert.deepEqual(book.rights.euBasis, e.rights.euBasis, `${e.slug}: and its basis`);
  }
  for (const [e, book] of shelfBooks.filter(([e]) => !e.rights.licence && !e.rights.usGovernment)) {
    const r = e.rights, b = r.euBasis || {}, at = what => `${e.slug}: ${what}`;
    assert.ok(['pd', 'unconfirmed'].includes(r.eu), at(`rights.eu is "pd" or "unconfirmed" (it is ${r.eu})`));
    assert.equal(book.rights.eu, r.eu, at('the book file carries the shelf’s EU finding'));
    assert.deepEqual(book.rights.euBasis, b, at('and its basis'));
    assert.match(b.rule || '', /life plus 70 years[\s\S]*Directive 2006\/116\/EC[\s\S]*Copyright and Related Rights Act 2000, s\.24/, at('the rule named'));
    assert.match(b.checked || '', /^\d{4}-\d{2}-\d{2}$/, at('the day of the finding'));
    // The makers of an official act are not a person: its terms are the act's own, carried in the basis (official).
    const official = e.author?.role === 'parties' || (e.author?.role === 'body' && !!e.rights.official);
    if (official) assert.deepEqual(b.official, officialTerms(e), at('the official act’s terms'));
    for (const who of [official ? null : e.author, e.translator, ...(e.editors || [])].filter(Boolean)) {
      if (who.died === null) {
        assert.ok((b.missing || []).some(m => m.includes(who.name)), at(`${who.name}'s missing death year is named`));
        continue;
      }
      const d = (b.deaths || []).find(x => x.name === who.name);
      assert.ok(d, at(`${who.name}'s death is recorded`));
      assert.equal(d.died, who.died, at(`${who.name}'s death year`));
      assert.ok(d.role, at(`${who.name}'s part`));
      assert.match(d.source, /(Wikidata Q\d+|Wikisource)[\s\S]*read \d{1,2} [A-Z][a-z]+ \d{4}/, at(`${who.name}: where the year was read, and the day`));
    }
    if (UNCONFIRMED[e.slug]) {
      assert.equal(r.eu, 'unconfirmed', at('EU rights unconfirmed'));
      assert.ok(b.missing.some(m => m.includes(UNCONFIRMED[e.slug])), at(`the missing death year of ${UNCONFIRMED[e.slug]}`));
    } else {
      assert.equal(r.eu, 'pd', at('public domain in the EU'));
      assert.equal(b.missing, undefined, at('nothing missing'));
      assert.ok(b.deaths.every(d => d.died + 70 < year), at('every death more than 70 years before this year'));
    }
  }
  // The second reader (16 November 2026): two death years rest on one Wikidata item with no independent record found
  // (W. K. Marriott's Wikisource page and Wikidata item are one source; J. J. Graham's item cites nothing). The record says
  // how far each is supported, and why "pd" stands: to be protected when the finding was made, each would have had to
  // live to the year 70 before it (1956 for the finding of 2026).
  const deathOf = (slug, name) => shelfEntry(slug).rights.euBasis.deaths.find(d => d.name === name);
  for (const [slug, name, born] of [['the-prince', 'W. K. Marriott', 1847], ['on-war', 'J. J. Graham', 1808]]) {
    const d = deathOf(slug, name), until = Number(shelfEntry(slug).rights.euBasis.checked.slice(0, 4)) - 70;
    assert.match(d.source, /no independent record/, `${name}: the record says no independent source was found`);
    assert.ok(d.source.includes(`born ${born}`) && d.source.includes(`live to ${until}, aged ${until - born}`), `${name}: the reasoning, born ${born}, alive in ${until} at ${until - born}: ${d.source}`);
  }
  assert.match(deathOf('the-prince', 'W. K. Marriott').source, /Project Gutenberg/, 'Marriott: what the Wikidata statement cites');
  assert.match(deathOf('on-war', 'J. J. Graham').source, /no reference/, 'Graham: the Wikidata statement cites nothing');
  // A wrong finding is refused, as the US and UK ones are.
  const km = shelfEntry('karl-marx-and-the-close-of-his-system'), prince = shelfEntry('the-prince'), pb = prince.rights.euBasis;
  assert.throws(() => checkRights({ ...km, rights: { ...km.rights, eu: 'pd' } }), /EU[\s\S]*Alice M\. Macdonald/);
  assert.throws(() => checkRights({ ...prince, rights: { ...prince.rights, eu: undefined } }), /rights\.eu/);
  assert.throws(() => checkRights({ ...prince, rights: { ...prince.rights, eu: 'unconfirmed' } }), /should be "pd"/);
  assert.throws(() => checkRights({ ...prince, rights: { ...prince.rights, euBasis: { ...pb, deaths: pb.deaths.filter(d => d.name !== 'W. K. Marriott') } } }), /W\. K\. Marriott/);
  assert.throws(() => checkRights({ ...prince, rights: { ...prince.rights, euBasis: { ...pb, deaths: pb.deaths.map(d => ({ ...d, source: '' })) } } }), /source/);
  assert.throws(() => checkEuRights({ ...prince, translator: { name: 'W. K. Marriott', died: 1960 }, rights: { ...prince.rights, euBasis: { ...pb, deaths: pb.deaths.map(d => ({ ...d, died: d.name === 'W. K. Marriott' ? 1960 : d.died })) } } }, 2026), /1960[\s\S]*EU term runs to 31 December 2030/);
  assert.doesNotThrow(() => checkEuRights(prince, 2026));
});

// ---- The built files.
const prince = readBookFile(join(BOOKS, 'the-prince.json'));
const shelfIndex = read(INDEX);
const shelfBooks = SHELF.map(e => [e, readBookFile(join(BOOKS, `${e.slug}.json`))]);
// A book's decisions for one place (tag-terms.mjs placeDecisions) by paragraph, each with its span: "<id> <s>-<e>" → QID or null.
const placedSpans = (e, book) => {
  const byId = Map.groupBy(placeDecisions(e.decisions).places, d => d.id), out = new Map();
  for (const c of book.chapters) for (const p of c.paragraphs) if (byId.has(p.id)) for (const x of placeSpans(p.text, byId.get(p.id)).spans) out.set(`${p.id} ${x.s}-${x.e}`, x.d.q);
  return out;
};
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
// What each book on the shelf is stated to be: its chapter numbers (n, as the contract numbers them), how many books
// it is divided into, its footnotes and how many of those have no mark in their chapter's text (a note on a heading),
// its verse and tables kept in lines, and its length in words (a little either side of the build's count, so a fix of a
// word does not fail the test but a lost or doubled chapter does).
const STATED = {
  'the-prince': { n: range(0, 26), notes: 48, unmarked: 1, verse: 2, words: [32000, 33000] },
  // Step 8 (the D3 order's third batch, 24 December 2026). Hobbes's dedication and introduction (0), the forty-seven
  // chapters of his four parts (1 to 47) and A Review, and Conclusion (48); no notes, the table of the sciences
  // in Chapter IX (twenty blocks) and the lines of Virgil in Chapter XXXVIII as verse.
  leviathan: { n: range(0, 48), notes: 0, verse: 21, words: [211000, 212700] },
  // Step 8 (the ready list's card 7.1, 24 December 2026): Montesquieu's Spirit of Laws in Nugent's English, the Colonial
  // Press edition of 1900 read from its scan, in its two volumes. Volume I: Coudert's special introduction, the preface
  // and the author's explanatory notes (1 to 3), then Books I to XXII as Book × 100 + chapter, an epigraph that stands
  // before a Book's first chapter at × 100 (Book XXI); volume II: Books XXIII to XXXI (Book XXVIII's epigraph at 2800).
  // The five unmarked notes of volume I have their mark in another note, in a chapter's heading, or in neither scan.
  'spirit-of-laws-1': { n: [1, 2, 3, ...[[1, 3], [2, 5], [3, 11], [4, 8], [5, 19], [6, 21], [7, 17], [8, 21], [9, 10], [10, 17], [11, 20], [12, 30], [13, 20], [14, 15], [15, 18], [16, 16], [17, 8], [18, 31], [19, 27], [20, 23]].flatMap(([b, k]) => range(b * 100 + 1, b * 100 + k)), ...range(2100, 2123), ...range(2201, 2222)], books: 22, notes: 973, unmarked: 5, verse: 0, words: [153500, 155200] },
  'spirit-of-laws-2': { n: [...[[23, 29], [24, 26], [25, 15], [26, 25], [27, 1]].flatMap(([b, k]) => range(b * 100 + 1, b * 100 + k)), ...range(2800, 2845), ...[[29, 19], [30, 25], [31, 34]].flatMap(([b, k]) => range(b * 100 + 1, b * 100 + k))], books: 9, notes: 1113, unmarked: 0, verse: 0, words: [107000, 108100] },
  // Bagehot's English Constitution, the second edition of 1872 as Gutenberg gives it, with Gutenberg's numbers: No. I the
  // introduction to the second edition, Nos. II to IX the essays (1 to 9); the author's thirteen bracketed notes.
  'english-constitution': { n: range(1, 9), notes: 13, unmarked: 0, verse: 0, words: [96700, 97700] },
  // Step 8's card 9.4 (25 December 2026): Kropotkin's Conquest of Bread from Gutenberg #23428, the preface of 1913 (0) and
  // Chapters I to XVII; thirteen footnotes, the one on Chapter XVI's title set first in that chapter (its mark goes with the
  // title, so it is the unmarked one), and note 13 in two blocks about its little table of yields, which is verse.
  'conquest-of-bread': { n: range(0, 17), notes: 14, unmarked: 1, verse: 1, words: [72700, 73500] },
  // Card 9.5 (the same day): Bakunin's God and the State from Gutenberg #36568, the editors' preface (0) and the unfinished
  // memoir, which has no chapters (1), with its eleven footnotes.
  'god-and-the-state': { n: [0, 1], notes: 11, unmarked: 0, verse: 0, words: [28500, 29100] },
  // Card 9.3 (the same day): the Fabian Essays in Socialism from Gutenberg #69088, Shaw's preface of 1908 (0), Clarke's
  // The Fabian Society (1), the preface of 1889 (2) and the eight essays (3 to 10); 102 footnotes, the one on the title of
  // Shaw's Transition set first in that chapter (its mark goes with the title), and the verse that ends Clarke's essay.
  'fabian-essays-in-socialism': { n: range(0, 10), notes: 102, unmarked: 1, verse: 1, words: [91700, 92600] },
  'peloponnesian-war': { n: range(1, 26), books: 8, notes: 0, verse: 0, words: [203000, 205000] },
  'origin-of-species': { n: range(0, 15), notes: 3, verse: 0, words: [195000, 197000] },
  'wealth-of-nations-1': { n: [0, ...range(101, 111), ...range(200, 205), ...range(301, 304)], books: 3, notes: 0, verse: 14, words: [161500, 163000] },
  'wealth-of-nations-2': { n: [...range(400, 409), 499, ...range(501, 503)], books: 2, notes: 0, verse: 15, words: [217000, 218500] },
  // Step 8's ready list, batch 6 (24 December 2026): Ricardo's Principles, the first edition of 1817: the preface (0) and
  // chapters I to XXIX (10 to 290), with the second Chapter V (51) and the second Chapter VIII (81) the edition prints
  // with a star; notes 30 and 35 are cited only in the notes before them (notesInNotes), so they have no mark in the text.
  'principles-of-political-economy-and-taxation': { n: [0, 10, 20, 30, 40, 50, 51, 60, 70, 80, 81, ...range(9, 29).map(i => i * 10)], notes: 68, unmarked: 2, verse: 49, words: [112000, 113200] },
  // Malthus's Essay, the first edition of 1798: the preface (0) and chapters 1 to 19; no notes; the six verse blocks are
  // Suessmilch's four tables (Chapter 7) and the two quotations of verse in Chapter 19.
  'essay-on-the-principle-of-population': { n: range(0, 19), notes: 0, verse: 6, words: [52800, 53400] },
  // Smith's Theory of Moral Sentiments, the Dublin printing of 1777 ("the sixth edition"), before the revision of 1790:
  // Part × 1000 + Section × 100 + chapter, the Sections' and Parts' introductions at × 100 (1200, 2100, 2300, 6100 to
  // 6400; 6100 and 6400 stand alone, so they take their Section's title), Parts III to V (no Sections) at 3001 to 5002,
  // and the Dissertation on the Origin of Languages at 7000; the two verse blocks are Horace in English and in Latin.
  'theory-of-moral-sentiments': { n: [...range(1101, 1105), 1200, ...range(1201, 1205), ...range(1301, 1303), 2100, ...range(2101, 2105), ...range(2201, 2203), 2300, ...range(2301, 2303), ...range(3001, 3004), 4001, 4002, 5001, 5002, 6100, 6200, ...range(6201, 6204), 6300, ...range(6301, 6303), 6400, 7000], notes: 29, verse: 2, words: [115000, 116300] },
  // George's Protection or Free Trade, the first edition of 1886 as Wikisource types it: the dedication and preface (0)
  // and chapters 1 to 30; the one verse block is Byron's lines on the Coliseum (Chapter 16).
  'protection-or-free-trade': { n: range(0, 30), notes: 39, verse: 1, words: [101800, 103000] },
  // The Importation Act 1846: the Act (1) and its Schedule (2); the six blocks with lines are the two lists of the duties
  // from 1849, the three tables of the sliding scale and the table of the colonial duties.
  'importation-act-1846': { n: [1, 2], notes: 0, verse: 6, words: [1200, 1280] },
  'decline-and-fall-1': { n: range(0, 15), notes: 1681, unmarked: 2, verse: 0, words: [260500, 262500] },
  'decline-and-fall-2': { n: range(16, 26), notes: 1637, unmarked: 1, verse: 0, words: [287500, 289500] },
  'decline-and-fall-3': { n: range(27, 38), notes: 1361, verse: 0, words: [241500, 243000] },
  'decline-and-fall-4': { n: range(39, 48), notes: 1269, verse: 0, words: [275000, 277000] },
  'decline-and-fall-5': { n: range(49, 58), notes: 1356, unmarked: 1, verse: 0, words: [259500, 261500] },
  'decline-and-fall-6': { n: range(59, 71), notes: 1245, verse: 0, words: [233000, 234500] },
  'on-war': { n: [...range(0, 4), ...range(101, 108), ...range(201, 206), ...range(301, 318), ...range(401, 414), ...range(501, 518), ...range(601, 630), ...range(701, 722), ...range(801, 809)],
    books: 8, notes: 61, unmarked: 2, verse: 3, words: [291000, 293000] },
  // Step 8's card 10.1 (25 December 2026): Grant's Personal Memoirs from Gutenberg #4367, the edition of 1885 and 1886 in its
  // two volumes: the Preface (0) and Chapters I to XXXIX with notes 1 to 14 and the table of the losses before Vicksburg
  // (verse, it keeps its lines); Chapters XL to LXX, the Conclusion (71) and the Appendix, Grant's report of 22 July 1865
  // (72), with notes 15 to 44 and one block with lines.
  'personal-memoirs-of-u-s-grant-1': { n: range(0, 39), notes: 14, unmarked: 0, verse: 1, words: [128400, 129800] },
  'personal-memoirs-of-u-s-grant-2': { n: range(40, 72), notes: 30, unmarked: 0, verse: 1, words: [148600, 150000] },
  // Engels's first note of Section I is on its title.
  'communist-manifesto': { n: range(0, 4), notes: 10, unmarked: 1, verse: 0, words: [13500, 13800] },
  'capital-and-interest': { n: [0, 1, ...range(101, 105), ...range(201, 203), ...range(301, 311), ...range(401, 403), 501, ...range(601, 603), 701, 702, 800],
    books: 7, notes: 452, verse: 4, words: [168000, 170000] },
  // Book III, Chapter I has a note on its title; the tables of Books II and IV–VII keep their columns, three of them
  // in notes, two of which go on after their table (a block "[n] …" again).
  'positive-theory-of-capital': { n: [0, 1, 2, ...range(101, 106), ...range(201, 206), ...range(301, 310), ...range(401, 407), ...range(501, 505), ...range(601, 610), ...range(701, 705), 800],
    books: 7, notes: 331, unmarked: 1, verse: 21, words: [167500, 169500] },
  // The second shelf of 7 November 2026, read from scans alone. Menger's nine sections, Section VI's note on its title;
  // Böhm-Bawerk's Preface and Introduction (0) and five chapters, Chapter III's two tables; Wieser's two prefaces and
  // six books, Book III's nineteen chapters in three parts, Book V's last chapter with its note on its title, the
  // tables of Book I, Chapter X and of Ricardo's rents (Book III, Chapters XIV and XV).
  'origin-of-money': { n: range(1, 9), notes: 9, unmarked: 1, verse: 0, words: [6900, 7100] },
  'karl-marx-and-the-close-of-his-system': { n: range(0, 5), notes: 54, verse: 2, words: [41300, 42300] },
  'natural-value': { n: [0, 1, ...range(101, 111), ...range(201, 207), ...range(301, 319), ...range(401, 411), ...range(501, 513), ...range(601, 605)],
    books: 6, notes: 69, unmarked: 1, verse: 7, words: [103400, 104500] },
  // The books of 16 December 2026, their notes listed at the end of the file or of the chapter (notes 'end'). Mill's
  // dedication and Courtney's introduction (0); Keynes's preface (0), his tables in columns, one of them inside a note,
  // which goes on after it; Langlois's life of Proudhon and the preface (0), and the Second Memoir after Chapter V (6).
  'on-liberty': { n: range(0, 5), notes: 14, verse: 0, words: [51500, 52400] },
  // Step 8's books of 24 December 2026. Locke's Second Treatise with the 1764 editor's note and the preface (0) and its
  // nineteen chapters, its one verse the lines of Juvenal in chapter XIX; the Discourses in Thomson's translation, his
  // dedication (0) and Machiavelli's letter (1), the three books with the prefaces of Books I and II (100, 200; Book III
  // has none), six verses; Mill's Representative Government, the preface (0) and eighteen chapters.
  'second-treatise-of-government': { n: range(0, 19), notes: 0, verse: 1, words: [55800, 56600] },
  'discourses-on-livy': { n: [0, 1, ...range(100, 160), ...range(200, 233), ...range(301, 349)], books: 3, notes: 17, verse: 6, words: [134400, 135800] },
  'representative-government': { n: range(0, 18), notes: 11, verse: 0, words: [94300, 95300] },
  // Tocqueville in Reeve's translation: Democracy in America's first part, the introduction (0) and eighteen chapters
  // with the conclusion (19); its second, the preface (0), the four books and the appendix (500); the Old Regime, Reeve's
  // preface (0), the preliminary notice (1), the three books with the supplementary chapter of Book II (299) and
  // Book III's note (300), and the notes and illustrations (400), whose note 26 Reeve set on a title (unmarked).
  'democracy-in-america-1': { n: range(0, 19), notes: 293, verse: 0, words: [184200, 185200] },
  'democracy-in-america-2': { n: [0, ...range(101, 121), ...range(201, 220), ...range(301, 326), ...range(401, 408), 500], books: 4, notes: 38, verse: 0, words: [133400, 134400] },
  'old-regime-and-the-revolution': { n: [0, 1, ...range(101, 105), ...range(201, 220), 299, 300, ...range(301, 307), 400], books: 3, notes: 141, unmarked: 1, verse: 0, words: [136500, 137500] },
  // Marx's Eighteenth Brumaire in De Leon's translation (step 8, 25 December 2026): De Leon's preface (0), seven chapters.
  'eighteenth-brumaire': { n: range(0, 7), notes: 36, verse: 0, words: [40000, 40800] },
  // Russell's British Expedition to the Crimea (step 8, 25 December 2026): the notice of 1858 (0), the preface of 1876 (1),
  // nine books of chapters and the appendix's fifteen documents (1001 to 1015).
  'british-expedition-to-the-crimea': { n: [0, 1, ...range(101, 107), ...range(201, 205), ...range(301, 304), ...range(401, 407), ...range(501, 505), 601, 602, ...range(701, 708), ...range(801, 805), ...range(901, 908), ...range(1001, 1015)], books: 9, notes: 36, verse: 30, words: [286000, 287500] },
  // Marx's Eastern Question, his Tribune articles of 1853 to 1856 (step 8, 25 December 2026): the editors' introduction
  // (0) and the 113 numbered letters and articles.
  // (chapter CI's note, that the article is not by Marx, is set on the chapter's numeral: unmarked in the text)
  'eastern-question': { n: range(0, 113), notes: 8, unmarked: 1, verse: 2, words: [201000, 202000] },
  'economic-consequences-of-the-peace': { n: range(0, 7), notes: 170, verse: 21, words: [69400, 70300] },
  'what-is-property': { n: range(0, 6), notes: 79, verse: 4, words: [151900, 153300] },
  // The three of 16 December 2026. Burke's letter undivided in the edition but for twelve rows of asterisks, so its
  // note (0) and thirteen sections; the Federalist's eighty-five papers; Sorel's note to the third French edition with
  // the dedication, the letter to Halévy, the introduction (its first note on the title), seven chapters, the appendix.
  'reflections-on-the-revolution-in-france': { n: range(0, 13), notes: 57, verse: 7, words: [97400, 98400] },
  'the-federalist': { n: range(1, 85), notes: 66, verse: 0, words: [190000, 192000] },
  'reflections-on-violence': { n: [0, 1, 2, ...range(101, 107), 800], notes: 378, unmarked: 1, verse: 0, words: [96700, 97800] },
  // The three of 17 December 2026. Mahan's preface and introductory (0) and fourteen chapters, his notes at the end of
  // the file (notes 'end'), the captions of his plans in the text; the treaty's Powers and plenipotentiaries (0) and its
  // fifteen parts, its tables and lists in columns, no notes; Wilson's address of 8 January 1918, one chapter.
  'influence-of-sea-power-upon-history': { n: range(0, 14), notes: 245, verse: 1, words: [198200, 199200] },
  // Corbett's Some Principles of Maritime Strategy: the introduction (0) and the thirteen chapters of the three parts.
  'some-principles-of-maritime-strategy': { n: [0, ...range(101, 106), ...range(201, 203), ...range(301, 304)], notes: 27, verse: 0, words: [87900, 88800] },
  // Franklin's Autobiography: the introductory note (0), the four parts, the list of chief events (5).
  'autobiography-of-benjamin-franklin': { n: range(0, 5), notes: 17, verse: 13, words: [65700, 66700] },
  // Mackinder's Democratic Ideals and Reality: the preface (0), the eight chapters, appendices A (9) and B, the analysis (10).
  'democratic-ideals-and-reality': { n: range(0, 10), notes: 23, verse: 2, words: [50200, 51200] },
  // Gobineau: the dedication and the preface (0), the introduction (1), chapters I to XV (10 to 150) with the notes after VII (75) and XII (125), and the Appendix (160 to 163).
  'moral-and-intellectual-diversity-of-races': { n: [0, 1, 10, 20, 30, 40, 50, 60, 70, 75, 80, 90, 100, 110, 120, 125, 130, 140, 150, 160, 161, 162, 163], notes: 217, verse: 7, words: [113600, 114600] },
  'treaty-of-versailles': { n: range(0, 15), notes: 0, verse: 48, words: [77700, 78300] },
  // Step 8 (the D3 order's third batch, 23 December 2026). The Constitution of Japan: the Imperial Oath (1), the Imperial
  // Speech (2), the preamble with its ten countersignatures as verse (3), and the seven chapters of articles (101 to 107).
  'constitution-of-the-empire-of-japan': { n: [1, 2, 3, ...range(101, 107)], notes: 0, verse: 10, words: [3300, 3380] },
  // The speech of Urban II at Clermont in Munro's English: Munro's introduction (1), Fulcher's version with its one note
  // (2) and Robert the Monk's (3). The Treaty of Tordesillas in Davenport's English, without her notes: one chapter.
  'urban-ii-at-clermont': { n: [1, 2, 3], notes: 1, verse: 0, words: [2960, 3060] },
  'treaty-of-tordesillas': { n: [1], notes: 0, verse: 0, words: [4240, 4340] },
  'fourteen-points-address': { n: [1], notes: 0, verse: 0, words: [2450, 2550] },
  'emancipation-proclamation': { n: [1], notes: 0, verse: 0, words: [700, 740] },
  'bill-of-rights-1689': { n: [1], notes: 0, verse: 0, words: [2820, 2880] },
  'magna-carta': { n: [1], notes: 0, verse: 0, words: [4890, 4950] },
  'kellogg-briand-pact': { n: [1], notes: 0, verse: 0, words: [900, 940] },
  // Step 8e (18 December 2026). Reed's preface and notes and explanations (0), twelve chapters and the appendix to each
  // (101 to 112), his notes where the file sets them, the passes, signatures and tables of the appendices as verse.
  'ten-days-that-shook-the-world': { n: [...range(0, 12), ...range(101, 112)], notes: 17, verse: 23, words: [120300, 121400] },
  // Belloc's Introduction (0, with the motto and the dedication), Sections One to Nine and the Conclusion (10); his
  // eleven notes.
  'servile-state': { n: range(0, 10), notes: 11, verse: 0, words: [37400, 37900] },
  // Le Bon's introduction (0), Part I's two Books (1101 to 1104, 1201 to 1205), Part II's three (2101 to 2104, 2201 to
  // 2207, 2301 to 2303), Part III (3001 to 3003) and the conclusions (4000); his fourteen notes, the table of the last
  // but one as verse.
  'psychology-of-revolution': { n: [0, ...range(1101, 1104), ...range(1201, 1205), ...range(2101, 2104), ...range(2201, 2207), ...range(2301, 2303), ...range(3001, 3003), 4000], notes: 14, verse: 1, words: [76000, 76700] },
  // Step 8e, second batch (18 December 2026). Grant's prefaces and introductions (0), Part I's seven chapters (101 to
  // 107), Part II's fourteen (201 to 214), the Appendix (300); his three footnotes, the two tables and the outline as verse.
  'passing-of-the-great-race': { n: [0, ...range(101, 107), ...range(201, 214), 300], notes: 3, verse: 3, words: [68800, 69600] },
  // Stoddard's preface and Grant's introduction (0), twelve chapters in three Parts (1 to 12); his 191 notes from the
  // end of the file, set where they are cited; the place and date under the preface and Kipling's two stanzas as verse.
  'rising-tide-of-color': { n: range(0, 12), notes: 191, verse: 3, words: [77700, 78500] },
  // The works of the United States Government (18 December 2026). Kennan's opening (0) and the five parts it lists.
  'long-telegram': { n: range(0, 5), notes: 0, verse: 0, words: [5250, 5400] },
  // Roosevelt's annual message of 6 January 1941, one chapter.
  'four-freedoms': { n: [1], notes: 0, verse: 0, words: [3250, 3350] },
  // Truman's message of 12 March 1947, one chapter.
  'truman-doctrine': { n: [1], notes: 0, verse: 0, words: [2150, 2250] },
  // Marshall's remarks at Harvard of 5 June 1947, as the Department of State released them: one chapter.
  'marshall-harvard-address': { n: [1], notes: 0, verse: 0, words: [1150, 1230] },
  // NSC 68's report: its Terms of Reference (0), sections I to IX (1 to 9), Conclusions and Recommendations (10); the
  // source's own eight footnotes, its four tables of figures.
  'nsc-68': { n: range(0, 10), notes: 8, verse: 4, words: [25000, 25400] },
  // Eisenhower's farewell address of 17 January 1961, one chapter.
  'eisenhower-farewell': { n: [1], notes: 0, verse: 0, words: [1790, 1860] },
  // the Articles shelf's first text: one chapter, its list of the Blessings of Civilization a table (kind verse)
  'person-sitting-in-darkness': { n: [1], notes: 0, verse: 1, words: [6350, 6450] },
  // Step 8e (18 December 2026): Kipling's poem, its seven stanzas as verse.
  'white-mans-burden': { n: [1], notes: 0, verse: 7, words: [290, 310] },
  // Step 8e, the D1 articles (20 December 2026): Washington's address, one chapter; Paine's pamphlet, its Introduction (0),
  // its four sections, the Appendix and the address to the Quakers, three notes and the two tables of the navy's cost.
  'washington-farewell-address': { n: [1], notes: 0, verse: 0, words: [6000, 6150] },
  'common-sense': { n: range(0, 6), notes: 3, verse: 2, words: [21400, 21700] },
  'rights-of-man': { n: range(1, 15), notes: 40, verse: 20, words: [89900, 90300] },
  'gettysburg-and-second-inaugural': { n: [1, 2], notes: 0, verse: 0, words: [950, 980] },
  'socialism-utopian-and-scientific': { n: [0, 1, 2, 3], notes: 11, verse: 0, words: [24500, 24800] },
  'report-on-manufactures': { n: [1], notes: 0, verse: 0, words: [32500, 32800] },
  // Step 8e, the D1 articles' second batch (20 December 2026): Mackinder's paper (1) and the printed discussion (2), the
  // paper's three notes and the title's.
  'geographical-pivot-of-history': { n: [1, 2], notes: 4, verse: 0, words: [10950, 11200] },
  // The Balfour Declaration: the letter, one chapter.
  'balfour-declaration': { n: [1], notes: 0, verse: 0, words: [125, 135] },
  // Step 8's Batch 8 (25 December 2026). The Zimmermann telegram's decode, one chapter; the programme of the National
  // Socialist German Workers' Party in the United States Government's translation, one chapter with the note of 1928; the
  // Decree of Peace, one chapter.
  'zimmermann-telegram': { n: [1], notes: 0, verse: 0, words: [165, 180] },
  'national-socialist-program': { n: [1], notes: 0, verse: 0, words: [1100, 1170] },
  'decree-of-peace': { n: [1], notes: 0, verse: 0, words: [1020, 1070] },
  // The Communist International's Theses and Statutes: the pamphlet's nine parts, its three footnotes.
  'comintern-theses-and-statutes': { n: range(1, 9), notes: 3, verse: 0, words: [30000, 30700] },
  // Gandhi's Hind Swaraj: the foreword with his reply to critics (0), the twenty dialogues and the appendices (21), whose
  // table of prisons is verse.
  'hind-swaraj': { n: range(0, 21), notes: 0, verse: 1, words: [27700, 28300] },
  // Herzl's Jewish State: the three prefaces (0) and the five chapters, with the nine notes of De Haas.
  'the-jewish-state': { n: range(0, 5), notes: 9, verse: 0, words: [27900, 28500] },
  // Sun Yat-sen's Memoirs of a Chinese Revolutionary: the preface (0), the eight chapters and the two appendices (9, 10).
  'memoirs-of-a-chinese-revolutionary': { n: range(0, 10), notes: 3, verse: 0, words: [58200, 59000] },
  // Trotsky's My Life: the foreword (0), the forty-five chapters and the forty-three notes.
  'my-life-trotsky': { n: range(0, 45), notes: 43, verse: 0, words: [227500, 229400] },
  // Hobson's Imperialism: the preface (0), the introduction (1), Part I's seven chapters (101-107) and Part II's seven (201-207);
  // 143 paragraphs of notes, and the twenty-nine tables, which are verse.
  'imperialism-a-study': { n: [0, 1, ...range(101, 107), ...range(201, 207)], notes: 143, verse: 29, words: [108600, 109600] },
  // Bismarck, the Man and the Statesman (31 December 2026): volume I, the two editors’ notes (0) and chapters I to XVIII; volume II,
  // chapters XIX to XXXIII; the notes under the pages, and the verse he quotes.
  'bismarck-the-man-and-the-statesman-1': { n: range(0, 18), notes: 133, verse: 8, words: [120600, 121400] },
  'bismarck-the-man-and-the-statesman-2': { n: range(19, 33), notes: 99, verse: 1, words: [97400, 98100] },
  'parliament-act-1911': { n: [1], notes: 0, verse: 0, words: [1200, 1225] },
  'treaty-of-neuilly': { n: range(0, 13), notes: 0, verse: 10, words: [48200, 48800] },
  'treaty-of-sevres': { n: range(0, 13), notes: 0, verse: 11, words: [52700, 53400] },
  'iraq-inquiry-executive-summary': { n: range(1, 14), notes: 283, verse: 11, words: [59600, 60300] },
  'the-peoples-charter': { n: [1, 2, 3, 4], notes: 4, verse: 1, words: [9850, 9950] },
  'edict-of-nantes': { n: [1, 2, 3, 4], notes: 3, verse: 0, words: [20700, 20800] },
  'slavery-abolition-act-1833': { n: [1, 2, 3, 4], notes: 0, verse: 0, words: [14380, 14480] },
  'representation-of-the-people-act-1832': { n: [1, 2, 3, 4, 5, 6], notes: 0, verse: 28, words: [26630, 26730] },
  'code-napoleon': { n: [0, ...range(101, 111), ...range(201, 204), ...range(300, 320)], notes: 0, verse: 0, words: [114330, 114430] },
  // Ludendorff's My War Memories (1 January 2027): the English of 1919 from its scans, in the two volumes of the print; the
  // chapters are numbered through both, the Preface 0 and the Epilogue 17.
  'my-war-memories-1': { n: range(0, 11), notes: 4, verse: 1, words: [135100, 135300] },
  'my-war-memories-2': { n: range(12, 17), notes: 3, verse: 0, words: [123100, 123300] },
  // MacNutt's Letters of Cortes (2 January 2027): the English of 1908 from its scans, in the two volumes of the print; the chapters
  // are numbered through both: the Preface 0, the Biographical Note 1 to 4, then the letters, each with its appendices.
  'letters-of-cortes-1': { n: range(0, 19), notes: 131, verse: 1, words: [121700, 121850] },
  'letters-of-cortes-2': { n: range(20, 25), notes: 142, verse: 0, words: [126400, 126550] },
  // Marx's Free Trade: Engels's preface (0, its three notes) and the speech (1).
  'free-trade': { n: [0, 1], notes: 3, verse: 0, words: [11850, 12150] },
  // Zola's letter to President Faure: one chapter.
  'j-accuse': { n: [1], notes: 0, verse: 0, words: [4700, 4850] },
  // Luxemburg's Junius Pamphlet (20 December 2026): the eight chapters of the anonymous New York translation of 1918.
  'junius-pamphlet': { n: [1, 2, 3, 4, 5, 6, 7, 8], notes: 0, verse: 0, words: [39000, 39900] },
  // Step 8, the D3 order's first item (20 December 2026): the Declaration of Independence, the engrossed copy, one
  // chapter, its signatures in nine blocks of lines.
  'declaration-of-independence': { n: [1], notes: 0, verse: 9, words: [1440, 1490] },
  // and its second (20 December 2026): the Constitution with the Bill of Rights, the Preamble (0), the seven articles,
  // the resolution of 1789 (10) and its twelve articles after it (11-22); the signatures in fourteen blocks of lines
  // (Washington's, and each State's with its name first).
  'constitution-of-the-united-states': { n: [0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22], notes: 0, verse: 14, words: [5350, 5460] },
  // and its third (20 December 2026): the Proclamation of the Irish Republic, one chapter, the signatures in two blocks.
  'proclamation-of-the-irish-republic': { n: [1], notes: 0, verse: 2, words: [505, 525] },
  'anglo-irish-treaty': { n: [1, 2], notes: 0, verse: 1, words: [2170, 2200] },
  'treaty-of-paris-1783': { n: [1], notes: 0, verse: 1, words: [2000, 2025] },
  // and its sixth: the Declaration of Sentiments, the Declaration and the Convention's resolutions, no table.
  'declaration-of-sentiments': { n: [1, 2], notes: 0, verse: 0, words: [1620, 1645] },
  // and its seventh: the Treaty of Waitangi's English sheet, one chapter, the chiefs' marks and the attestations in five blocks.
  'treaty-of-waitangi': { n: [1], notes: 0, verse: 5, words: [875, 895] },
  // Step 8's ready list, batch 1 (23 December 2026): Marbury v. Madison, Brown v. Board of Education (its fourteen notes), Dred
  // Scott and Plessy (the opinion and the dissent, two chapters), the Homestead Act and the Dawes Act, one chapter each.
  'marbury-v-madison': { n: [1], notes: 0, verse: 0, words: [9300, 9450] },
  'brown-v-board-of-education': { n: [1], notes: 14, verse: 0, words: [3700, 3780] },
  'dred-scott-v-sandford': { n: [1, 2], notes: 0, verse: 0, words: [57500, 58000] },
  'plessy-v-ferguson': { n: [1, 2], notes: 0, verse: 0, words: [9100, 9280] },
  'homestead-act': { n: [1], notes: 0, verse: 0, words: [1400, 1440] },
  'dawes-act': { n: [1], notes: 0, verse: 0, words: [2340, 2400] },
  // and its eighth: the Treaty of Nanking in English within the Queen's ratification, one chapter, no table.
  'treaty-of-nanking': { n: [1], notes: 0, verse: 0, words: [1725, 1750] },
  // Batch 5 (23 December 2026): the Potsdam Protocol as signed, from FRUS, the top document (0) and its sections, which
  // run I to IV and VI to XXI (the Protocol has no V); the Yalta Conference's four final documents, one chapter each.
  'potsdam-protocol': { n: [0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21], notes: 0, verse: 0, words: [6300, 6420] },
  'yalta-agreements': { n: [1, 2, 3, 4], notes: 0, verse: 0, words: [5860, 5980] },
  'atlantic-charter': { n: [1], notes: 0, verse: 0, words: [590, 630] },
  // Kennedy's inaugural address (the National Archives' transcript) and Reagan's remarks at the Brandenburg Gate (the
  // Reagan Library's page), one chapter each.
  'kennedy-inaugural-address': { n: [1], notes: 0, verse: 0, words: [1320, 1360] },
  'reagan-brandenburg-gate': { n: [1], notes: 0, verse: 0, words: [2640, 2710] },
  // The Papers shelf (18 December 2026): the abstract (0), the sections in order and the references last.
  'in-defence-of-new-wars': { n: range(0, 8), notes: 3, verse: 0, words: [9450, 9650] },
  'regimes-of-the-world': { n: range(0, 10), notes: 17, verse: 4, words: [10300, 10550] },
  'global-polycrisis': { n: range(0, 11), notes: 13, verse: 0, words: [13350, 13600] },
  // Step 8e (19 December 2026), the papers known only through OpenAlex: the abstract (0), the sections, the acknowledgements, the conflict of interests and the references last.
  'illiberal-turn-or-swerve': { n: range(0, 9), notes: 15, verse: 0, words: [7950, 8200] },
  // Bieber (Cambridge Core's HTML): the abstract (0), the opening section the paper prints with no heading (1), two
  // sections, the financial support, the disclosure and the references last; five endnotes.
  'global-nationalism-covid-19': { n: range(0, 6), notes: 5, verse: 0, words: [7850, 8100] },
  // Vakulchuk, Overland and Scholten (the published PDF): the abstract (0), five sections, the acknowledgements and the references last; the list of abbreviations and Tables 1 and 2 as set lines.
  'renewable-energy-and-geopolitics': { n: range(0, 7), notes: 0, verse: 3, words: [14150, 14400] },
  // de Haas (the published PDF, UvA-DARE's copy): the abstract (0), seventeen sections, five pieces of back matter and the references last; six footnotes; Tables 1 and 2 as set lines.
  'theory-of-migration': { n: range(0, 23), notes: 6, verse: 2, words: [18400, 18650] },
  // Paluck, Green and Green (Cambridge Core's HTML, the tables and the references from its PDF): the abstract (0), seven sections, the acknowledgements, the supplementary material's line and the references last; Tables 1 to 3 as set lines, its two formulas each a paragraph.
  'contact-hypothesis-re-evaluated': { n: range(0, 10), notes: 11, verse: 3, words: [11150, 11400] },
  // Cherp, Vinichenko, Jewell, Brutschin and Sovacool (the published PDF, IIASA PURE's copy): the abstract (0), five sections, the acknowledgements and the references last; 25 footnotes; Tables 1, 2, 4 and 5 as set lines (Table 3, a picture, by its caption and notes).
  'national-energy-transitions': { n: range(0, 7), notes: 25, verse: 4, words: [15900, 16150] },
  // Edler, Blind, Kroll and Schubert (the published PDF, the Leibniz University Hannover's copy): the abstract and the title's note (0), five sections, the CRediT statement, the declaration, the data statement and the references last; 9 footnotes; Tables 1 and 2 (2 verse); 14,036 words
  'technology-sovereignty': { n: range(0, 9), notes: 9, verse: 2, words: [13900, 14150] },
};

test('built: the-prince.json follows the data contract', () => {
  for (const k of ['slug', 'title', 'author', 'translator', 'work', 'era', 'edition', 'rights', 'generated', 'chapters']) assert.ok(k in prince, `has ${k}`);
  assert.equal(prince.slug, 'the-prince');
  assert.deepEqual(prince.author, { name: 'Niccolò Machiavelli', qid: 'Q1399', born: 1469, died: 1527 });
  assert.deepEqual(prince.translator, { name: 'W. K. Marriott', died: 1927 });
  assert.deepEqual(prince.work, { qid: 'Q131719', written: 1513, published: 1532 });
  assert.deepEqual(prince.era, [1494, 1527]);
  assert.deepEqual([prince.edition.source, prince.edition.id, prince.edition.url, prince.edition.published], ['Project Gutenberg', 'pg1232', 'https://www.gutenberg.org/ebooks/1232', 1908]);
  assert.match(prince.edition.licence, /without the Project Gutenberg trademark/);
  assert.deepEqual([prince.rights.us, prince.rights.uk], ['pd', 'pd']);
  assert.match(prince.rights.basis, /1927/);
  // build-book.mjs copies the shelf's finding into the book, and tag-terms.mjs does not refresh it: a finding put right
  // in the shelf needs the book rebuilt.
  assert.deepEqual(prince.rights, shelfEntry('the-prince').rights, 'the built book carries the shelf’s rights finding');
  assert.match(prince.rights.checked, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(prince.generated, /^\d{4}-\d{2}-\d{2}T/);
  // Chapters: the dedication (0) and the twenty-six chapters, in order, each with a title and paragraphs.
  assert.deepEqual(prince.chapters.map(c => c.n), Array.from({ length: 27 }, (_, i) => i));
  assert.equal(prince.chapters[0].title, 'Dedication');
  assert.equal(prince.chapters[12].title, 'How many kinds of soldiery there are, and concerning mercenaries');
  assert.equal(prince.chapters[26].heading, 'Chapter XXVI');
  const all = texts(prince);
  assert.ok(all.length >= 240 && all.length <= 270, `${all.length} paragraphs`);
  assert.equal(all.filter(p => p.kind === 'note').length, 48, 'Marriott’s 48 footnotes');
  assert.equal(all.filter(p => p.kind === 'verse').length, 2, 'Petrarch’s lines and Dacre’s rendering');
  assert.equal(all[0].text, 'To the Magnificent Lorenzo Di Piero De’ Medici');
  assert.equal(prince.chapters[26].paragraphs.at(-1).text, 'Edward Dacre, 1640.', 'the book ends before the appended works');
  assert.ok(statSync(join(BOOKS, 'the-prince.json')).size < 1024 * 1024, 'under 1 MB');
});

test('built: every book on the shelf follows the data contract, with the chapters, notes and length stated for it', () => {
  assert.deepEqual(Object.keys(STATED), SHELF.map(e => e.slug), 'a statement for every book, in shelf order');
  for (const [e, book] of shelfBooks) {
    const s = STATED[e.slug], at = what => `${e.slug}: ${what}`;
    for (const k of ['slug', 'title', 'author', 'translator', 'work', 'era', 'edition', 'rights', 'generated', 'chapters']) assert.ok(k in book, at(`has ${k}`));
    // The head is the shelf's, copied by build-book.mjs (bookRecord): a finding or a date put right in the shelf needs
    // the book rebuilt.
    const head = bookRecord(e, []);
    for (const k of ['slug', 'title', 'author', 'translator', 'editors', 'set', 'work', 'era', 'rights']) assert.deepEqual(book[k], head[k], at(k));
    assert.deepEqual({ ...book.edition }, head.edition, at('edition'));
    if (e.paper || e.rights.licence) assert.ok(book.rights.licence && !('us' in book.rights), at('the licence route'));
    else assert.deepEqual([book.rights.us, book.rights.uk], ['pd', 'pd'], at('pd/pd'));
    assert.ok(checkRights(e).length > 1, at('the dates bear the finding out'));
    if (e.paper) {
      // A paper: its journal and DOI, the publisher's page, and the form the text was taken from (paper.mjs).
      assert.deepEqual([book.edition.id, book.edition.url], [`doi:${e.paper.doi}`, e.paper.page], at('edition'));
      if (e.paper.copy) {
        // read in a repository's copy of the published PDF, where the publisher's page refused this client (paper.copy):
        // the line names the copy and does not claim the publisher's page
        assert.ok(e.paper.copy.name && /^https:\/\//.test(e.paper.copy.page) && /^\d{4}-\d{2}-\d{2}$/.test(e.paper.copy.read), at('the copy, its page and the day'));
        assert.match(book.edition.licence, /^The published version, the publisher’s PDF as .* holds it \(https:\/\/\S+, read \d{4}-\d{2}-\d{2}; its PDF has \d+ pages\), under CC BY \d\.\d; the publisher’s own page refused this client\.$/, at('licence'));
        assert.ok(e.rights.basis.includes(`as ${e.paper.copy.name} holds it`) && !e.rights.basis.includes('the publisher’s page for the article states'), at('the basis names the copy'));
      } else assert.match(book.edition.licence, /^The published version, taken from the publisher’s (HTML of the article|PDF, the one form it offers) .*its PDF has \d+ pages\), under CC BY \d\.\d\.$/, at('licence'));
    } else if (e.scan) {
      assert.deepEqual([book.edition.source, book.edition.id, book.edition.url], ['Internet Archive', e.scan.id, `https://archive.org/details/${e.scan.id}`], at('edition'));
      if (e.scan.econlib) assert.match(book.edition.licence, /OCR checked word by word against Econlib’s transcription.*public domain/, at('licence'));
      else if (e.scan.typed) {
        assert.ok(existsSync(join(ROOT, 'bibliotheca/scripts/typed', e.scan.typed)), at('the typed text is in the repository'));
        assert.match(book.edition.licence, /public domain|A work of the United States Government\.$/, at('licence'));
      }
      else assert.match(book.edition.licence, new RegExp(`OCR checked word by word against the OCR of a second (?:copy|scan).*archive\\.org/details/${e.scan.witness}.*No transcription is used.*public domain`), at('licence'));
    } else if (e.web?.site === 'wikisource') {
      // A short work standing whole on one English Wikisource page with no scan, at one revision (webtext.mjs; step 8d,
      // 18 December 2026: Twain's article), under the lives route: the page's text in the public domain, Wikisource credited;
      // or an Act of Congress so typed, a work of the United States Government (step 8, 23 December 2026: the Homestead
      // and Dawes Acts, made by the Congress as a body).
      assert.ok(!e.rights.licence && (!e.rights.usGovernment || e.author?.role === 'body'), at('the lives route, or an Act of Congress'));
      assert.ok(e.web.title && Number.isInteger(e.web.revision), at('the page and its revision'));
      assert.deepEqual([book.edition.source, book.edition.id, book.edition.url], [e.web.source, e.web.id, e.web.url], at('edition'));
      assert.deepEqual([e.web.source, e.web.url], ['Wikisource', `https://en.wikisource.org/w/index.php?oldid=${e.web.revision}`], at('edition url'));
      assert.equal(book.edition.published, e.web.printed ?? e.published, at('the year of the printing'));
      assert.match(book.edition.licence, /public domain.*CC BY-SA 4\.0/, at('licence'));
    } else if (e.web?.site === 'nara' && !e.rights.usGovernment) {
      // The Zimmermann telegram's decode (25 December 2026), under the lives route: the National Archives' transcript.
      assert.deepEqual([book.edition.source, book.edition.id, book.edition.url], [e.web.source, e.web.id, e.web.url], at('edition'));
      assert.match(book.edition.url, /^https:\/\/www\.archives\.gov\/milestone-documents\/[\w-]+$/, at('edition url'));
      assert.equal(book.edition.published, e.web.printed ?? e.published, at('the year of the printing'));
      assert.match(book.edition.licence, /National Archives.*public domain/, at('licence'));
    } else if (e.web?.site === 'legislation') {
      // An Act of the English Parliament as enacted, the text of The Statutes of the Realm as legislation.gov.uk gives it
      // (webtext.mjs; 23 December 2026), under the official act's route.
      assert.ok(e.author.role === 'parties' && !e.rights.usGovernment && !e.rights.licence, at('an official act'));
      assert.deepEqual([book.edition.source, book.edition.id, book.edition.url], [e.web.source, e.web.id, e.web.url], at('edition'));
      assert.match(book.edition.url, /^https:\/\/www\.legislation\.gov\.uk\/aep\/[\w/]+\/enacted$/, at('edition url'));
      assert.equal(book.edition.published, e.web.printed ?? e.published, at('the year of the printing'));
      assert.match(book.edition.licence, /The Statutes of the Realm.*Open Government Licence v3\.0/, at('licence'));
    } else if (e.web?.site === 'frus' && e.author?.role === 'parties') {
      // A treaty as the Department of State printed it in Foreign Relations of the United States (webtext.mjs, frusText;
      // 23 December 2026), under the official act's route: its parties made it, not the United States Government alone.
      assert.ok(!e.rights.usGovernment && !e.rights.licence, at('an official act'));
      assert.deepEqual([book.edition.source, book.edition.id, book.edition.url], [e.web.source, e.web.id, e.web.url], at('edition'));
      assert.match(book.edition.url, /^https:\/\/history\.state\.gov\/historicaldocuments\/frus\d{4}\w*\/d\d+$/, at('edition url'));
      assert.equal(book.edition.published, e.web.printed ?? e.published, at('the year of the printing'));
      assert.match(book.edition.licence, /Foreign Relations of the United States.*public domain/, at('licence'));
    } else if (e.web?.site === 'legislation-pdf') {
      // An Act of Parliament typed from legislation.gov.uk's original print PDF (webtext.mjs; 24 December 2026: the
      // Importation Act 1846), made by Parliament as a body, its term the Act's own; the PDF under the Open Government Licence.
      assert.ok(e.author?.role === 'body' && e.rights.official && !e.rights.usGovernment && !e.rights.licence, at('an Act of Parliament, an official act'));
      assert.deepEqual([book.edition.source, book.edition.id, book.edition.url], [e.web.source, e.web.id, e.web.url], at('edition'));
      assert.match(book.edition.url, /^https:\/\/www\.legislation\.gov\.uk\/ukpga\//, at('edition url'));
      assert.ok(existsSync(join(ROOT, 'bibliotheca/scripts/typed', e.web.typed)), at('the typed text is in the repository'));
      assert.match(book.edition.licence, /typed from the PDF’s .* page images and checked word by word against that layer\. Contains public sector information licensed under the Open Government Licence v3\.0\./, at('licence'));
    } else if (e.web?.site === 'govuk-pdf') {
      // A report of 2016 taken from the text layer of its own PDF on GOV.UK (webtext.mjs; 1 January 2027: the Executive
      // Summary of the Report of the Iraq Inquiry), Crown copyright, under the Open Government Licence by its own imprint.
      assert.ok(e.author?.role === 'body' && e.rights.licence.name === OGL.name && !e.rights.official && !e.rights.usGovernment, at('a report under the Open Government Licence'));
      assert.deepEqual([book.edition.source, book.edition.id, book.edition.url], [e.web.source, e.web.id, e.web.url], at('edition'));
      assert.match(book.edition.url, /^https:\/\/www\.gov\.uk\/government\/publications\//, at('edition url'));
      assert.ok(existsSync(join(ROOT, 'bibliotheca/scripts/typed', e.web.typed)), at('the typed text is in the repository'));
      assert.match(book.edition.licence, /Open Government Licence v3\.0/, at('licence'));
    } else if (e.web?.site === 'marxists') {
      // A book as the Marxists Internet Archive transcribes it (webtext.mjs; 26 December 2026: Trotsky's My Life), compared with
      // the scanned print; its author dead over seventy years, no government's work.
      assert.ok(!e.rights.usGovernment && !e.rights.official && !e.rights.licence, at('a book by its author'));
      assert.deepEqual([book.edition.source, book.edition.id, book.edition.url], [e.web.source, e.web.id, e.web.url], at('edition'));
      assert.match(book.edition.url, /^https:\/\/www\.marxists\.org\/archive\//, at('edition url'));
      assert.equal(book.edition.published, e.web.printed ?? e.published, at('the year of the printing'));
      assert.match(book.edition.licence, /Marxists Internet Archive’s transcription.*compared word by word.*public domain\.$/, at('licence'));
    } else if (e.web) {
      // A work of the United States Government read on one page of the government's own (webtext.mjs): the Office of
      // the Historian's Foreign Relations of the United States, the National Archives' transcript, or (since 23 December 2026)
      // a speech's page at the Reagan Library.
      assert.ok(e.rights.usGovernment, at('a web text is a government’s own'));
      assert.deepEqual([book.edition.source, book.edition.id, book.edition.url], [e.web.source, e.web.id, e.web.url], at('edition'));
      assert.match(book.edition.url, /^https:\/\/(history\.state\.gov\/historicaldocuments\/frus\d{4}\w*\/d\d+|www\.archives\.gov\/milestone-documents\/[\w-]+|www\.reaganlibrary\.gov\/archives\/speech\/[\w-]+)$/, at('edition url'));
      assert.equal(book.edition.published, e.web.printed ?? e.published, at('the year of the printing'));
      assert.match(book.edition.licence, /A work of the United States Government\.$/, at('licence'));
    } else if (e.wikisource) {
      assert.deepEqual([book.edition.source, book.edition.id], ['Wikisource', e.wikisource.index ?? e.wikisource.parts.map(p => p.index).join('; ')], at('edition'));
      assert.match(book.edition.url, /^https:\/\/en\.wikisource\.org\/wiki\//, at('edition url'));
      assert.match(book.edition.licence, /public domain.*CC BY-SA 4\.0/, at('licence'));
    } else {
      assert.match(book.edition.licence, /header, footer and licence have been removed/, at('licence'));
      assert.equal(book.edition.url, `https://www.gutenberg.org/ebooks/${e.gutenberg}`, at('edition url'));
    }
    assert.ok(Number.isInteger(book.work.published) && book.era.every(Number.isInteger) && book.era[0] <= book.era[1], at('work and era'));
    assert.match(book.generated, /^\d{4}-\d{2}-\d{2}T/, at('generated'));
    // Chapters: the numbers stated, rising, each with its heading, title, words and paragraphs.
    assert.deepEqual(book.chapters.map(c => c.n), s.n, at('chapter numbers'));
    if (s.books) {
      const parts = new Map();
      // (a piece after the last book, Böhm-Bawerk's Conclusion, belongs to none: `after` in its layout)
      const after = new Set((e.layout.sections || []).filter(x => x.after).map(x => x.n));
      for (const c of book.chapters.filter(c => (c.n >= 100 && !after.has(c.n)) || e.slug === 'peloponnesian-war')) {
        assert.ok(c.part && Number.isInteger(c.part.n) && c.heading.startsWith(c.part.heading), at(`${c.heading} names its book`));
        if (c.n >= 100) assert.equal(c.part.n, Math.floor(c.n / 100), at(`${c.heading} is in book ${Math.floor(c.n / 100)}`));
        parts.set(c.part.n, c.part);
      }
      assert.equal(parts.size, s.books, at('books'));
    }
    let notes = 0, unmarked = 0, verse = 0, words = 0;
    for (const c of book.chapters) {
      assert.ok(c.title && c.heading && c.paragraphs.length && c.words > 0, at(`chapter ${c.n}`));
      assert.equal(c.words, c.paragraphs.reduce((n, p) => n + wordCount(p.text), 0), at(`chapter ${c.n} word count`));
      words += c.words;
      const ids = c.paragraphs.map(p => p.id);
      assert.deepEqual(ids, [...new Set(ids)], at(`chapter ${c.n}: paragraph ids unique`));
      // One counter per chapter runs through prose, notes and verse alike (c03-p03, c03-n04, c03-p05; c16-p100 after
      // c16-p99 in a long chapter of Gibbon's).
      assert.deepEqual(ids.map(id => +id.split('-')[1].slice(1)), ids.map((_, i) => i + 1), at(`chapter ${c.n}: paragraph ids in order`));
      const marks = c.paragraphs.filter(p => p.kind !== 'note').map(p => p.text);
      for (const p of c.paragraphs) {
        assert.match(p.id, new RegExp(`^c${String(c.n).padStart(2, '0')}-[pnv]\\d{2,}$`), at(p.id));
        assert.ok(['para', 'note', 'verse'].includes(p.kind), at(p.id));
        // Trimmed, but a table's first line may keep the indent that puts its figures in their columns (normalise).
        const table = p.kind === 'verse' && / {2}/.test(p.text);
        assert.ok(typeof p.text === 'string' && p.text.trimEnd() === p.text && (table || p.text.trimStart() === p.text) && p.text.trim().length > 0, at(p.id));
        assert.ok(Array.isArray(p.terms), at(p.id));
        if (p.kind === 'note') {
          assert.ok(Number.isInteger(p.note) && p.text.startsWith(`[${p.note}] `), at(`${p.id} is note ${p.note}`));
          assert.equal(p.id.split('-')[1][0], 'n', at(p.id));
          notes++;
          if (!marks.some(t => t.includes(`[${p.note}]`))) unmarked++;
        }
        // (a table of one row keeps its columns: Carey's last distribution in Capital and Interest)
        if (p.kind === 'verse') { assert.ok(p.text.includes('\n') || /\S {3,}\S/.test(p.text), at(`${p.id} keeps its lines`)); verse++; }
        if (p.kind === 'para') assert.ok(!p.text.includes('\n'), at(`${p.id} is one paragraph`));
        // No Gutenberg boilerplate, no note label left in the text, and the typography set.
        // (Kropotkin names the printer himself: "the art of printing, that has so little progressed since Gutenberg")
        assert.doesNotMatch(e.slug === 'conquest-of-bread' && p.id === 'c09-p24' ? p.text.replace('progressed since Gutenberg,', '') : p.text, /gutenberg|\*\*\* ?(START|END)|™|\(return\)/i, at(`${p.id}: no boilerplate`));
        // (a paper's "_" is its own, an address's or a variable's name, v2x_polyarchy: not a mark of italics, which a
        // Gutenberg text sets with it; paper.mjs keeps it and sets the typography outside addresses)
        assert.doesNotMatch(e.paper ? p.text.replace(/https?:\/\/\S+|www\.\S+/g, '') : p.text, e.paper ? /"|(^|\s)'/ : /_|"|(^|\s)'/, at(`${p.id}: typography set`));
      }
    }
    assert.equal(notes, s.notes, at('notes'));
    assert.equal(unmarked, s.unmarked || 0, at('notes with no mark in their chapter'));
    assert.equal(verse, s.verse, at('verse and tables'));
    assert.ok(words >= s.words[0] && words <= s.words[1], at(`${words} words`));
    // One file, loaded in one go: under the limit, written by bookJson (one paragraph per line).
    assert.ok(statSync(join(BOOKS, `${e.slug}.json`)).size < MAX_BYTES, at('under 2 MB'));
    assert.equal(readFileSync(join(BOOKS, `${e.slug}.json`), 'utf8'), bookJson(book), at('written by bookJson'));
  }
});

// The stored form (bibliotheca/lib/terms.js, December 2026): each entity once in a table at the head of the file, a term
// only its place and its entity's key, so a volume of Gibbon keeps every name its cast settles under MAX_BYTES.
test('form: a book file stores each entity once and a term as its place and key; expandBook gives the full terms back and refuses a term whose entity the table lacks', () => {
  const full = { slug: 'x', title: 'X', generated: 'g', chapters: [{ n: 1, paragraphs: [
    { id: 'c01-p01', kind: 'para', text: 'Rome and Milan and Rome', terms: [{ s: 0, e: 4, qid: 'Q220', label: 'Rome' }, { s: 9, e: 14, qid: 'Q490', label: 'Milan' }, { s: 19, e: 23, qid: 'Q220', label: 'Rome' }] },
    { id: 'c01-p02', kind: 'para', text: 'Nothing here.', terms: [], ref: 'r' }] }] };
  const stored = compactBook(full);
  assert.deepEqual(stored.entities, [['Q220', 'Rome'], ['Q490', 'Milan']], 'each entity once, in order of first appearance');
  assert.deepEqual(stored.chapters[0].paragraphs[0].t, [0, 4, 0, 9, 14, 1, 19, 23, 0], 'a term is its start, its end and its entity');
  assert.deepEqual(Object.keys(stored.chapters[0].paragraphs[0]), ['id', 'kind', 'text', 't']);
  assert.deepEqual(Object.keys(stored.chapters[0].paragraphs[1]), ['id', 'kind', 'text', 'ref'], 'a paragraph with no term carries neither');
  assert.deepEqual(Object.keys(stored), ['slug', 'title', 'generated', 'entities', 'chapters'], 'the table just before the chapters');
  assert.equal(full.chapters[0].paragraphs[0].terms.length, 3, 'compactBook leaves the book it is given as it was');
  assert.equal(JSON.stringify(expandBook(structuredClone(stored))), JSON.stringify(full), 'expandBook gives the full form back, every key in its place');
  assert.equal(expandBook(full), full, 'a book in the full form is read as it is (the fixture, a file from before the change)');
  const refused = (change, re, why) => { const b = structuredClone(stored); change(b); assert.throws(() => expandBook(b), re, why); };
  refused(b => { b.chapters[0].paragraphs[0].t[5] = 2; }, /x c01-p01: a term names entity 2, which the table \(2\) does not have/, 'a term whose entity is not in the table');
  refused(b => { b.chapters[0].paragraphs[0].t.pop(); }, /c01-p01: its terms \(t\) are not whole numbers in threes/, 'a term cut short');
  refused(b => { b.chapters[0].paragraphs[0].t[0] = 1.5; }, /whole numbers in threes/, 'an offset that is no whole number');
  refused(b => { b.entities[1] = ['Milan', 'Milan']; }, /entities\[1\] is not \[qid, label\]/, 'a table row with no QID');
  refused(b => { b.entities.push(['Q220', 'Rome']); }, /in the table twice/, 'an entity twice');
  refused(b => { b.chapters[0].paragraphs[1].terms = []; }, /c01-p02: a paragraph of a file in the stored form has terms/, 'the two forms mixed');
  assert.throws(() => compactBook({ slug: 'y', chapters: [{ paragraphs: [{ id: 'c01-p01', text: 'Rome', terms: [{ s: 0, e: 4, qid: 'Rome', label: 'Rome' }] }] }] }), /not \{ s, e, qid, label \}/);
  assert.throws(() => compactBook(stored), /already in the stored form/);
  // bookJson writes the stored form from either form, the same text.
  assert.equal(bookJson(full), bookJson(stored));
  assert.match(bookJson(full), /\n "entities": \[\["Q220","Rome"\],\["Q490","Milan"\]\],\n "chapters": \[\n/);
  assert.match(bookJson(full), /\n    \{"id":"c01-p01","kind":"para","text":"Rome and Milan and Rome","t":\[0,4,0,9,14,1,19,23,0\]\},\n/);
  // Every book file on the shelf is in the stored form, every entity of its table is a term's, every paragraph reads
  // with its terms, expanding and writing it again gives the file back, and it weighs less than MAX_BYTES, which
  // stays at 2 MiB.
  assert.equal(MAX_BYTES, 2 * 1024 * 1024);
  const files = readdirSync(BOOKS).filter(f => f.endsWith('.json'));
  // 28, and since 17 December 2026 Mahan's Influence of Sea Power upon History, the Treaty of Versailles and Wilson's
  // Fourteen Points address; since 18 December 2026 the papers (the Papers shelf), Kaldor's In Defence of New Wars,
  // and the works of the United States Government (Kennan's Long Telegram, Roosevelt's Four Freedoms, Truman's message, Marshall's Harvard address, NSC 68, Eisenhower's farewell address);
  // and step 8e's four of 18 December 2026 (Reed's Ten Days, Kipling's White Man's Burden, Belloc's Servile State, Le Bon's
  // Psychology of Revolution), and its second batch's two (Grant's Passing of the Great Race, Stoddard's Rising Tide of Color);
  // and the papers of 19 December 2026 (step 8e, the papers known only through OpenAlex): Bustikova and Guasti; Bieber;
  // and the second batch's: Vakulchuk, Overland and Scholten; de Haas; Paluck, Green and Green.
  // and the third batch's of 20 December 2026: Cherp, Vinichenko, Jewell, Brutschin and Sovacool; Edler, Blind, Kroll and Schubert;
  // and the D1 articles' first batch (20 December 2026): Washington's Farewell Address, Paine's Common Sense and Rights of Man,
  // Lincoln's two addresses, Engels's Socialism, Utopian and Scientific, Hamilton's Report on Manufactures.
  // and the D1 articles' second batch (20 December 2026): Mackinder, the Balfour Declaration, Marx's Free Trade, Zola's letter, Luxemburg's Junius Pamphlet.
  // and the D3 order's first item (20 December 2026): the Declaration of Independence, the Constitution with the Bill of Rights,
  // the Proclamation of the Irish Republic, the Anglo-Irish Treaty, the Treaty of Paris of 1783, the Declaration of Sentiments,
  // the Treaty of Waitangi, the Treaty of Nanking.
  // and the D3 order's third batch (step 8, 23 December 2026): the Constitution of Japan, Urban II at Clermont, the Treaty of Tordesillas.
  // and step 8's ready list, batch 1 (23 December 2026): Marbury v. Madison, Brown v. Board of Education, Dred Scott v.
  // Sandford, Plessy v. Ferguson, the Homestead Act, the Dawes Act.
  // and the D3 order's item 1, second batch (23 December 2026): the Emancipation Proclamation, the Bill of Rights of 1689, the Magna Carta, the Kellogg-Briand Pact.
  // and batch 5 (23 December 2026): the Potsdam Protocol, the Yalta agreements, the Atlantic Charter, Kennedy's inaugural
  // address, Reagan at the Brandenburg Gate.
  // and BI-36's four books Claude translated (23 December 2026): Weber's two lectures, Politik als Beruf and Wissenschaft als Beruf,
  // Zhou Daguan's Zhenla fengtu ji, and Sousa Santos's paper Para além do pensamento abissal (Beyond Abyssal Thinking).
  // and step 8's ready list, batch 3 (24 December 2026): Hobbes's Leviathan.
  // and step 8's Batch 6 (24 December 2026): Ricardo's Principles, Malthus's Essay of 1798, Smith's Theory of Moral
  // Sentiments, George's Protection or Free Trade, the Importation Act 1846.
  // and step 8's Tocqueville (24 December 2026): Democracy in America in its two parts, the Old Regime and the Revolution.
  // and step 8's card 7.1 and Bagehot (24 December 2026): Montesquieu's Spirit of Laws in two volumes, Bagehot's English
  // Constitution.
  // and step 8's cards 9.3 to 9.5 (25 December 2026): Kropotkin's Conquest of Bread, Bakunin's God and the State and the Fabian Essays in Socialism.
  // and, on 25 December 2026, Marx's Eighteenth Brumaire of Louis Bonaparte, Russell's British Expedition to the Crimea and
  // Marx's Eastern Question.
  // and step 8's card 10.1 (25 December 2026): Grant's Personal Memoirs in two volumes.
  // And step 8's Batch 8 (25 December 2026): the Zimmermann telegram, the NSDAP's programme, the Decree of Peace, the Communist
  // International's Theses and Statutes, Hind Swaraj, The Jewish State and Sun Yat-sen's Memoirs.
  // and step 8's Batch 12 (26 December 2026): Corbett's Some Principles of Maritime Strategy, Franklin's Autobiography,
  // Mackinder's Democratic Ideals and Reality, Gobineau's Moral and Intellectual Diversity of Races.
  // And Trotsky's My Life and Hobson's Imperialism (26 December 2026).
  // And step 8's card 13.1 (31 December 2026): Bismarck, the Man and the Statesman in its two volumes.
  // And step 8's card 17.1 (1 January 2027): Ludendorff's My War Memories in its two volumes.
  // And step 8's card 16.1 (2 January 2027): MacNutt's Letters of Cortes in its two volumes.
  assert.equal(files.length, 146);
  for (const f of files) {
    const text = readFileSync(join(BOOKS, f), 'utf8'), raw = JSON.parse(text);
    assert.ok(isCompact(raw), `${f}: the stored form`);
    const keys = raw.chapters.flatMap(c => c.paragraphs.flatMap(p => (p.t || []).filter((_, i) => i % 3 === 2)));
    assert.equal(new Set(keys).size, raw.entities.length, `${f}: every entity of the table is a term's`);
    const book = expandBook(raw);
    assert.equal(keys.length, book.chapters.reduce((n, c) => n + c.paragraphs.reduce((m, p) => m + p.terms.length, 0), 0), `${f}: every term read`);
    assert.ok(book.chapters.every(c => c.paragraphs.every(p => Array.isArray(p.terms) && !('t' in p))) && !('entities' in book), `${f}: the full form`);
    assert.equal(bookJson(book), text, `${f}: written again, the same file`);
    assert.ok(Buffer.byteLength(text) < MAX_BYTES, `${f}: ${Buffer.byteLength(text)} bytes, under MAX_BYTES`);
  }
});

// Volume I with every name its cast settles (December 2026): the 1,221 later places of the sources its notes cite,
// held back for the file's size alone until the stored form, are tagged; the three records held at the cast's review
// and confirmed after its lake build are fed; "Venetia", the Roman province, is not the city of Venice.
test('built: Gibbon I tags the sources its notes cite at every place, and its three confirmed records', () => {
  assert.ok(!readFileSync(join(ROOT, 'bibliotheca/scripts/shelf.mjs'), 'utf8').includes('Held back for the file'), 'no place held back for the size of the file');
  const book = shelfBooks.find(([e]) => e.slug === 'decline-and-fall-1')[1], all = texts(book);
  const named = (id, str) => { const p = all.find(x => x.id === id), out = []; for (let i = p.text.indexOf(str); i >= 0; i = p.text.indexOf(str, i + 1)) out.push(p.terms.find(t => t.s === i && t.e === i + str.length)?.qid || null); return out; };
  assert.deepEqual(named('c01-n36', 'Dion'), ['Q185223'], '"Dion, l. lxix. p. 1158": Dion Cassius');
  assert.ok(named('c04-n31', 'Dion').length >= 7 && named('c04-n31', 'Dion').every(q => q === 'Q185223'), 'every Dion of a note that cites him seven times');
  assert.ok(named('c04-n31', 'Herodian').length >= 4 && named('c04-n31', 'Herodian').every(q => q === 'Q313056'), 'and every Herodian');
  for (const [id, str, qid] of [['c05-n15', 'Herodian', 'Q313056'], ['c10-n03', 'Zosimus', 'Q226858'], ['c15-n50', 'Mosheim', 'Q65260'], ['c15-n52', 'Eusebius', 'Q142999'], ['c14-n09', 'Lactantius', 'Q209102'],
    ['c01-n24', 'Aurelius Victor', 'Q275606'], ['c15-n72', 'Augustin', 'Q8018'], ['c08-n22', 'Anquetil', 'Q330089']]) assert.ok(named(id, str).length && named(id, str).every(q => q === qid), `${id}: ${str} is ${qid}`);
  const count = qid => all.reduce((n, p) => n + p.terms.filter(t => t.qid === qid).length, 0);
  assert.ok(count('Q275606') >= 50, `Aurelius Victor at ${count('Q275606')} places`);
  assert.ok(count('Q8018') >= 9 && count('Q330089') >= 10, 'St Augustine and Anquetil-Duperron');
  // The father of Constantius is no historian; "Livy Epitom." is no Epitome de Caesaribus; Venetia is no city.
  assert.deepEqual(named('c13-p13', 'Eutropius'), [null]);
  assert.deepEqual(named('c03-n16', 'Epitom'), [null]);
  const venetia = all.filter(p => p.text.includes('Venetia'));
  assert.ok(venetia.length >= 2, 'the volume names Venetia');
  for (const p of venetia) assert.ok(named(p.id, 'Venetia').every(q => q === null), `${p.id}: Venetia carries no term`);
  assert.ok(all.reduce((n, p) => n + p.terms.length, 0) >= 7800, 'the volume’s terms');
});

test('built: the first and last words of the three books of 16 December 2026, and Keynes\'s tables in their columns', () => {
  const book = slug => shelfBooks.find(([e]) => e.slug === slug)[1], ch = (slug, n) => book(slug).chapters.find(c => c.n === n);
  const ends = (slug, n, a, z) => { const ps = ch(slug, n).paragraphs; assert.match(ps[0].text, a, `${slug} ${n} begins`); assert.match(ps.at(-1).text, z, `${slug} ${n} ends`); };
  ends('on-liberty', 0, /^To the beloved and deplored memory of her/, /WILHELM VON HUMBOLDT: Sphere and Duties of Government\.$/);
  ends('on-liberty', 1, /^The subject of this Essay is not the so-called Liberty of the Will/, /I venture on one discussion more\.$/);
  ends('on-liberty', 5, /^The principles asserted in these pages/, /it has preferred to banish\.$/);
  ends('second-treatise-of-government', 1, /^Sect\. 1\. It having been shewn in the foregoing discourse/, /and all this only for the public good\.$/);
  ends('second-treatise-of-government', 19, /^Sect\. 211\. HE that will with any clearness speak of the dissolution of/, /place it in new hands, as they think good\.$/);
  ends('discourses-on-livy', 349, /^It must happen, as I have already said, in every great city/, /the well-deserved name of Maximus\.$/);
  ends('representative-government', 18, /^Free states, like all others, may possess dependencies/, /have hitherto shown any willingness to undertake\.$/);
  ends('democracy-in-america-1', 1, /^North America divided into two vast regions/, /had not been prepared by the history of the past\.$/);
  ends('democracy-in-america-1', 19, /^I have now nearly reached the close of my inquiry/, /in which population increases most rapidly in proportion\.$/);
  ends('democracy-in-america-2', 101, /^I think that in no country in the civilized world/, /I shall proceed to point out this cause in the next chapter\.$/);
  ends('democracy-in-america-2', 408, /^Before I close forever the theme that has detained me so long/, /to prosperity or to wretchedness\.$/);
  ends('old-regime-and-the-revolution', 101, /^Nothing is better fitted to give a lesson in modesty/, /render them unintelligible to later generations\.$/);
  ends('old-regime-and-the-revolution', 307, /^Two questions had thus far divided all classes/, /to heights which no other people will ever reach\.$/);
  ends('some-principles-of-maritime-strategy', 0, /^At first sight nothing can appear more unpractical/, /most profoundly affect its conclusions\.$/);
  ends('some-principles-of-maritime-strategy', 304, /^I\. DEFENCE AGAINST INVASION$/, /beyond all legitimate risk of war\.$/);
  ends('autobiography-of-benjamin-franklin', 0, /^Benjamin Franklin was born in Milk Street, Boston/, /one of the great autobiographies of the world\.$/);
  ends('autobiography-of-benjamin-franklin', 4, /^As soon as I was settled in a lodging/, /never put in execution\.\.\.\. \[Unfinished\]\.$/);
  ends('autobiography-of-benjamin-franklin', 5, /^\[Ending, as it does, with the year 1757/, /Fifth and Arch streets, Philadelphia\. Editor\.\]$/);
  ends('democratic-ideals-and-reality', 0, /^This book, whatever its value, is the outcome of more/, /1st February 1919\.$/);
  ends('democratic-ideals-and-reality', 8, /^Since the writing of this book I have fought/, /various local interests into a community\.$/);
  ends('democratic-ideals-and-reality', 10, /^BEING THE HEADS OF ARGUMENT IN THIS BOOK/, /Of the saving virtue of Neighbourliness, 266\.$/);
  ends('moral-and-intellectual-diversity-of-races', 0, /^TO THE\nSTATESMEN OF AMERICA,/, /^PHILADELPHIA, Nov\. 1, 1855\.$/);
  ends('moral-and-intellectual-diversity-of-races', 10, /^Perishable condition of all human societies/, /irremediable catastrophe\.$/);
  ends('moral-and-intellectual-diversity-of-races', 150, /^Impropriety of drawing general conclusions/, /the vestibule of the structure I wish to erect is completed\.$/);
  ends('moral-and-intellectual-diversity-of-races', 163, /^Mr\. Gobineau remarks/, /soberly, discreetly, and advisedly\.$/);
  ends('eighteenth-brumaire', 1, /^Hegel says somewhere that all great historic facts/, /into the Tuileries as the “Savior of Society\.”$/);
  ends('eighteenth-brumaire', 7, /^The Social Republic appeared as a mere phrase/, /replaced by one of first Napoleon in imperial robes\.$/);
  ends('british-expedition-to-the-crimea', 101, /^The causes of the last war with Russia, overwhelmed by verbiage/, /as joyously responded to from those on board\.$/);
  ends('british-expedition-to-the-crimea', 908, /^The departure of General della Marmora and the Sardinian Staff/, /as find favour in military circles\.$/);
  ends('eastern-question', 1, /^London, March 22, 1853$/, /burn the inhabitants, and carry off the cattle\.$/);
  ends('eastern-question', 113, /^The People’s Paper, April 26, 1856$/, /taking to task the Danaids for not filling the sieve\.$/);
  ends('zimmermann-telegram', 1, /^TELEGRAM RECEIVED\.$/, /to make peace\.” Signed, ZIMMERMANN\.$/);
  ends('national-socialist-program', 1, /^The program of the NSDAP$/, /the Jewish land-speculation companies\.$/);
  ends('decree-of-peace', 1, /^Decree of Peace$/, /the liberation of the laboring and exploited\.$/);
  ends('comintern-theses-and-statutes', 1, /^In London in 1864 was established the first International Association/, /the local members of the Third International\.$/);
  ends('comintern-theses-and-statutes', 9, /^1\. No one but the city industrial proletariat/, /excursions of industrial workers into the country, etc\.$/);
  ends('hind-swaraj', 0, /^Foreword$/, /M\. K\. GANDHI, Young India, 26th January, 1921\.$/);
  ends('hind-swaraj', 21, /^Some Authorities\.$/, /in their commercial dealings\.”$/);
  ends('the-jewish-state', 0, /^Preface to the Edition of 1917, by Jacob De Haas$/, /they shall earn it for themselves\.$/);
  ends('the-jewish-state', 5, /^How much has been left unexplained/, /for the good of humanity\.$/);
  ends('memoirs-of-a-chinese-revolutionary', 0, /^For thirty-one years I have toiled hard/, /the 7th Year of the Republic \(1918\)\.$/);
  ends('memoirs-of-a-chinese-revolutionary', 10, /^\(A Speech by Sun-Yat-Sen\)$/, /the foundation of the Government of China\.$/);
  ends('my-life-trotsky', 0, /^Our times again are rich in memoirs/, /^L\. Trotsky\. 1929$/);
  ends('my-life-trotsky', 1, /^Childhood is looked upon as the happiest time of life\./, /./);
  ends('my-life-trotsky', 45, /^We found ourselves in Constantinople, first in the consulate building/, /I subscribe to them\.$/);
  ends('imperialism-a-study', 0, /^THIS study of modern Imperialism is designed to give more precision/, /^August 1902\.$/);
  ends('imperialism-a-study', 207, /^IF Imperialism may no longer be regarded as a blind inevitable destiny/, /its penalty is unalterable in the order of nature\.$/);
  ends('bismarck-the-man-and-the-statesman-1', 0, /^Prince Bismarck began his notes soon after his dismissal/, /^November 12, 1898\.$/);
  ends('bismarck-the-man-and-the-statesman-1', 1, /^I left school at Easter 1832/, /let others see his approval of me\.$/);
  ends('bismarck-the-man-and-the-statesman-1', 18, /^On our way from Gastein to Baden-Baden we visited Munich/, /‘Lewis\.’$/);
  ends('bismarck-the-man-and-the-statesman-2', 19, /^My successor at Paris was Count Robert von der Goltz/, /impracticable\.$/);
  ends('bismarck-the-man-and-the-statesman-2', 29, /^The triple alliance which I originally sought/, /toujours en vedette\.$/);
  ends('bismarck-the-man-and-the-statesman-2', 33, /^It was a widespread error/, /‘Frederick\.’$/);
  ends('parliament-act-1911', 1, /^CHAPTER 13\.$/, /^8\. This Act may be cited as the Parliament Act, 1911\.$/);
  ends('treaty-of-neuilly', 0, /^Treaty of Peace between the Allied and Associated Powers and Bulgaria, signed at Neuilly-sur-Seine/, /official relations will exist between the Allied and Associated Powers and Bulgaria\.$/);
  ends('treaty-of-neuilly', 13, /^Article 290\.$/, /Stefan Osusky\.\nAl\. Stamboliiski\.$/);
  ends('treaty-of-sevres', 0, /^Treaty of Peace with Turkey\.$/, /official relations will exist between the Allied Powers and Turkey\.$/);
  ends('treaty-of-sevres', 13, /^Article 415\.$/, /Dr\. Riza Tewfik\.\n\(L\.S\.\) Réchad Haliss\.$/);
  ends('iraq-inquiry-executive-summary', 1, /^1\. In 2003, for the first time since the Second World War, the United Kingdom took part in /, /some of the most important issues considered by the Inquiry\.$/);
  ends('iraq-inquiry-executive-summary', 14, /^Before 2001$/, /Departure of the last UK naval training team from Iraq$/);
  ends('the-peoples-charter', 1, /^Schedule A, the Balloting Place\.—1\. The space separated off/, /at a time by any voter\.$/);
  ends('the-peoples-charter', 4, /^THE PEOPLE’S CHARTER;$/, /sitting of Members, are hereby repealed\.$/);
  ends('edict-of-nantes', 1, /^The King’s Edict about the Pacification of the Troubles of this Kingdom/, /^Sign’d, Bernard\.$/);
  ends('edict-of-nantes', 4, /^This last day of April 1598, the King being at Nantes/, /^And lower, Forget\.$/);
  ends('slavery-abolition-act-1833', 1, /^CAP\. LXXIII\.$/, /\.$/);
  ends('slavery-abolition-act-1833', 4, /^LXI\. ‘And whereas/, /be taken to be Parts of such respective Colonies\.$/);
  ends('representation-of-the-people-act-1832', 1, /^CAP\. XLV\.$/, /in the First Column of the said Schedule \(G\.\)$/);
  ends('representation-of-the-people-act-1832', 4, /^LVIII\. And be it enacted/, /\.$/);
  ends('representation-of-the-people-act-1832', 6, /^SCHEDULE \(H\.\)$/, /and Parish of Sedgeley\.$/);
  ends('code-napoleon', 0, /^FRENCH CIVIL CODE\.$/, /contravene the laws which concern public order and good morals\.$/);
  ends('code-napoleon', 300, /^Decreed the 19th of April, 1803\./, /whereof the owner does not appear\.$/);
  ends('code-napoleon', 320, /^Decreed/, /^Certified, the Grand Judge, Minister of Justice, Regnier\.$/);
  ends('my-war-memories-1', 0, /^TO THE HEROES WHO FELL/, /the day on which we accepted \(!\) the Peace\.$/);
  ends('my-war-memories-1', 11, /^I$/, /Weeds, too, grew up and choked what had hitherto been a good crop\.$/);
  ends('my-war-memories-2', 12, /^I$/, /It took place\. Nothing definite was achieved\.$/);
  ends('my-war-memories-2', 17, /^From the end of October events followed one another at an increasing pace\./, /God grant it!$/);
  ends('letters-of-cortes-1', 0, /^The narrative contained in the Letters of Fernando Cortes is the first/, /^Rome, October, 1907\.$/);
  ends('letters-of-cortes-1', 7, /^Sent to the Queen Doña Juana, and the Emperor Charles V\./, /^From the Rica Villa de la Vera Cruz, on the tenth July, 1519\.$/);
  ends('letters-of-cortes-1', 19, /^Montezuma’s assurance to the people/, /he procured the royal protection for his children\.$/);
  ends('letters-of-cortes-2', 20, /^Sent by Fernando Cortes, Captain and Superior Justice of Yucatan/, /^Fernando Cortes\.$/);
  ends('letters-of-cortes-2', 24, /^Sacred Catholic Cæsarian Majesty:/, /^Hernando Cortes\.$/);
  ends('letters-of-cortes-2', 25, /^On August 27, 1529, Fray Juan de Zumarraga/, /during the absence of Cortes in Spain\.$/);
  ends('economic-consequences-of-the-peace', 0, /^Preface$/, /King’s College, Cambridge, November, 1919\.$/);
  ends('economic-consequences-of-the-peace', 1, /^The power to become habituated to his surroundings/, /but may also create a new world\.$/);
  ends('economic-consequences-of-the-peace', 7, /^It is difficult to maintain true perspective in large affairs/, /I dedicate this book\.$/);
  assert.equal(ch('economic-consequences-of-the-peace', 5).title, 'Reparation');
  ends('what-is-property', 1, /^If I were asked to answer the following question: WHAT IS SLAVERY\?/, /might conquer by the pen!$/);
  ends('what-is-property', 5, /^Property is impossible; equality does not exist/, /O God of liberty and equality!$/);
  ends('what-is-property', 6, /^PARIS, April 1, 1841\.$/, /incomprehensible, contradictory, impossible, and absurd\.$/);
  // Keynes's ruled tables: every row has its bars where the rule above it has its crosses.
  const ruled = texts(book('economic-consequences-of-the-peace')).filter(p => p.kind === 'verse' && /^-+\+/.test(p.text));
  assert.equal(ruled.length, 5, 'five ruled tables');
  for (const p of ruled) {
    const [rule, ...rows] = p.text.split('\n'), at = [...rule].flatMap((c, i) => (c === '+' ? [i] : []));
    for (const r of rows) if (r.includes('|') || r.includes('+')) assert.deepEqual([...r].flatMap((c, i) => (c === '|' || c === '+' ? [i] : [])), at, `${p.id}: "${r}" stands in its columns`);
  }
});

test('built: the first and last words of the new books are where their layouts put them', () => {
  const book = slug => shelfBooks.find(([e]) => e.slug === slug)[1];
  const first = (slug, n) => book(slug).chapters.find(c => c.n === n).paragraphs[0].text;
  const last = (slug, n) => book(slug).chapters.find(c => c.n === n).paragraphs.at(-1).text;
  const title = (slug, n) => book(slug).chapters.find(c => c.n === n).title;
  assert.match(first('peloponnesian-war', 1), /^Thucydides, an Athenian, wrote the history of the war/);
  assert.equal(last('peloponnesian-war', 26), '[When the winter after this summer is over the twenty-first year of this war will be completed.]');
  assert.equal(title('peloponnesian-war', 11), 'Sixth Year of the War—Campaigns of Demosthenes in Western Greece—Ruin of Ambracia');
  assert.equal(book('peloponnesian-war').chapters.find(c => c.n === 6).heading, 'Book II, Chapter VI');
  assert.equal(first('origin-of-species', 0), '“But with regard to the material world, we can at least go so far as this—we can perceive that events are brought about not by insulated interpositions of Divine power, exerted in each particular case, but by the establishment of general laws.”');
  assert.match(first('origin-of-species', 1), /^Causes of Variability—Effects of Habit/);
  assert.match(last('origin-of-species', 15), /^It is interesting to contemplate a tangled bank.*endless forms most beautiful and most wonderful have been, and are being evolved\.$/);
  assert.equal(title('origin-of-species', 13), 'Geographical distribution—continued');
  assert.match(first('wealth-of-nations-1', 0), /^The annual labour of every nation is the fund/);
  assert.equal(title('wealth-of-nations-1', 302), 'Of the discouragement of agriculture in the ancient state of Europe, after the fall of the Roman empire');
  assert.match(last('wealth-of-nations-2', 503), /accommodate her future views and designs to the real mediocrity of her circumstances\.$/);
  assert.match(first('decline-and-fall-1', 1), /^In the second century of the Christian Æra, the empire of Rome comprehended/);
  assert.equal(title('decline-and-fall-1', 5), 'Public sale of the empire to Didius Julianus by the Prætorian guards—Clodius Albinus in Britain, Pescennius Niger in Syria, and Septimius Severus in Pannonia, declare against the murderers of Pertinax—Civil wars and victory of Severus over his three rivals—Relaxation of discipline—New maxims of government');
  assert.match(last('decline-and-fall-6', 71), /^Lausanne, June 27 1787$/);
  assert.match(first('on-war', 101), /^1\. INTRODUCTION\.$/);
  assert.equal(title('on-war', 806), 'A. Influence of the Political Object on the Military Object.—B. War as an Instrument of Policy');
  assert.equal(book('on-war').chapters.find(c => c.n === 622).title, 'The Cordon', 'Book VI’s Chapter XXII, numbered XX in the file');
  // Gibbon's notes stand under the paragraph that cites them, the mark set close to its word.
  const c1 = book('decline-and-fall-1').chapters.find(c => c.n === 1).paragraphs;
  assert.match(c1[1].text, /^The principal conquests of the Romans.*the defeat of Crassus\.\[1\]$/);
  assert.match(c1[2].text, /^\[1\] Dion Cassius, \(l\. liv\. p\. 736,\) with the annotations of Reimar/);
  // An ordinal is no mark: Guizot's note in the body of chapter XV keeps its "3d." and "2d.", and Gibbon's own marks
  // 2 and 3 are found where he set them.
  const c15 = book('decline-and-fall-1').chapters.find(c => c.n === 15).paragraphs;
  assert.ok(c15.some(p => p.text.startsWith('3d. The Greeks.—')) && c15.some(p => p.text.startsWith('2d. The Roman character')));
  assert.ok(c15.some(p => /other nations\.\[2\] The sullen obstinacy/.test(p.text) && /human kind\.\[3\] Neither/.test(p.text)));
  // Milman's note opens chapter XLIV on its own, before Gibbon's first paragraph.
  const c44 = book('decline-and-fall-4').chapters.find(c => c.n === 44).paragraphs;
  assert.match(c44[0].text, /^Note: In the notes to this important chapter/);
  assert.match(c44[4].text, /distinguished by the letter W\.—M\.$/);
  assert.match(c44[5].text, /^The vain titles of the victories of Justinian are crumbled into dust/);
  // Titles as the current build sets them: regnal numbers capitalised, the words the file dropped put back.
  const titleOf = (slug, n) => book(slug).chapters.find(c => c.n === n).title;
  assert.match(titleOf('decline-and-fall-2', 17), /^Foundation of Constantinople\.—Political system of Constantine, and his successors/);
  assert.match(titleOf('decline-and-fall-3', 35), /Valentinian the Third$/);
  assert.match(titleOf('decline-and-fall-3', 37), /^Origin, progress, and effects of the monastic life/);
  assert.match(titleOf('decline-and-fall-4', 46), /^Revolutions of Persia after the death of Chosroes or Nushirvan/);
  assert.match(titleOf('decline-and-fall-6', 65), /Georgia, Tartary, Russia, India/);
  assert.match(titleOf('decline-and-fall-6', 68), /^Reign and character of Mahomet the Second/);
  // Smith's tables keep their columns: a year, then its pounds, shillings and pence, each under its own heading.
  const wheat = texts(book('wealth-of-nations-1')).find(p => p.kind === 'verse' && p.text.includes('\n1202 '));
  assert.match(wheat.text, /^ +£ {3}s {3}d +£ {3}s {3}d +£ {3}s {3}d\n1202 {6}0 {2}12 {3}0 {31}1 {2}16 {3}0\n/);
});

test('built: every term has valid offsets, a whole word, a known string of its entity, and an entity the lake has', () => {
  const lake = loadLake();
  for (const [e, book] of shelfBooks) {
    const { book: forString } = placeDecisions(e.decisions), placed = placedSpans(e, book);
    const decided = new Map(Object.entries(forString).filter(([k]) => !/^Q\d+$/.test(k)).map(([k, v]) => [fold(k.replace(/^the\s+/i, '')), v]));
    // A decided string in lower case is a common noun, which the tagger matches in any case (tag-terms.mjs
    // buildAliasIndex: "Hybrids" opening a heading is Darwin's "hybrids", decided for hybrid; the books' ideas, ideas.mjs).
    const decidedAnyCase = new Map([...decided].filter(([k]) => !/^\p{Lu}/u.test(k)).map(([k, v]) => [k.toLowerCase(), v]));
    const excluded = new Set(Object.entries(e.decisions || {}).filter(([k, v]) => /^Q\d+$/.test(k) && v === null).map(([k]) => k));
    for (const c of book.chapters) for (const p of c.paragraphs) {
      let last = 0;
      const at = `${e.slug} ${p.id}`;
      for (const t of p.terms) {
        assert.ok(Number.isInteger(t.s) && Number.isInteger(t.e) && t.s >= last && t.s < t.e && t.e <= p.text.length, `${at}: offsets ${t.s}–${t.e}`);
        last = t.e;
        const matched = p.text.slice(t.s, t.e);
        assert.match(matched, /^[\p{L}\p{N}]/u, `${at}: "${matched}" starts on a word`);
        assert.match(matched, /[\p{L}\p{N}]$/u, `${at}: "${matched}" ends on a word`);
        assert.ok(t.s === 0 || !/[\p{L}\p{N}]/u.test(p.text[t.s - 1]), `${at}: "${matched}" starts at a word boundary`);
        assert.ok(t.e === p.text.length || !/[\p{L}\p{N}]/u.test(p.text[t.e]), `${at}: "${matched}" ends at a word boundary`);
        const ent = lake.get(t.qid);
        assert.ok(ent, `${at}: ${t.qid} is in the lake`);
        assert.equal(t.label, ent.label, `${at}: label is the lake's`);
        assert.ok(!excluded.has(t.qid), `${at}: ${t.qid} is left out of this book`);
        const key = fold(matched), here = `${p.id} ${t.s}-${t.e}`;
        // A place the shelf decides (one span) is tagged as it says, and never where it says null; then a string the
        // shelf decides goes where it says, and one it leaves untagged is never a term.
        if (placed.has(here)) assert.equal(placed.get(here), t.qid, `${at}: "${matched}" follows the shelf's decision for its place`);
        else if (decided.has(key)) assert.equal(decided.get(key), t.qid, `${at}: "${matched}" follows the shelf's decision`);
        else if (decidedAnyCase.has(key.toLowerCase())) assert.equal(decidedAnyCase.get(key.toLowerCase()), t.qid, `${at}: "${matched}" follows the shelf's decision, in any case`);
        else {
          const known = [ent.label, ...ent.aliases].map(s => fold(s.replace(/^the\s+/i, '')));
          assert.ok(known.some(k => k === key || (k === k.toLowerCase() && k === key.toLowerCase())), `${at}: "${matched}" is a name of ${t.qid} ${ent.label}`);
        }
      }
    }
  }
  // The Prince's own decisions at work.
  const byQid = new Map();
  for (const p of texts(prince)) for (const t of p.terms) byQid.set(t.qid, (byQid.get(t.qid) || 0) + 1);
  assert.ok([...byQid.values()].reduce((a, b) => a + b, 0) >= 240, 'the Prince’s terms');
  assert.ok(!byQid.has('Q142') && !byQid.has('Q29') && !byQid.has('Q1032') && !byQid.has('Q801'), 'no present-day France, Spain, Niger or Israel in a text of 1513');
  for (const [q, what] of [['Q38', 'Italy'], ['Q41', 'Greece'], ['Q79', 'Egypt'], ['Q159', 'Russia'], ['Q40', 'Austria']]) assert.ok(!byQid.has(q), `no present-day ${what} (${q})`);
  // Chapter XII: "Rome and Sparta stood for many ages armed and free. The Switzers are completely armed and quite free."
  const c12 = prince.chapters[12], armed = c12.paragraphs.find(p => p.text.includes('Rome and Sparta stood'));
  const armedTerms = armed.terms.map(t => `${armed.text.slice(t.s, t.e)} ${t.qid}`);
  for (const t of ['Rome Q1747689', 'Switzers Q435583']) assert.ok(armedTerms.includes(t), `chapter XII: ${t}`);
  assert.ok(c12.paragraphs.some(p => p.terms.some(t => t.qid === 'Q4948')), 'the Venetians of chapter XII are the Republic of Venice');
  assert.ok(c12.paragraphs.some(p => p.terms.some(t => t.qid === 'Q170174')), 'the Church of chapter XII is the Papal States');
  const top = [...byQid].sort((a, b) => b[1] - a[1])[0];
  assert.equal(top[0], 'Q70972', 'France, the book’s most frequent term');
  assert.ok(top[1] >= 30, `${top[1]} France`);
  // Ancient Egypt for Moses' Egypt (chapter VI), the Russian Empire for Marriott's Russia of 1908 (a note).
  const termAt = (book, id, word) => { const p = texts(book).find(x => x.id === id); return p.terms.find(t => p.text.slice(t.s, t.e) === word); };
  assert.equal(termAt(prince, 'c06-p04', 'Egypt')?.qid, 'Q11768');
  assert.equal(termAt(prince, 'c21-n09', 'Russia')?.qid, 'Q34266');
  // And the new books': Gibbon's Rome to 476 is Ancient Rome and his France the kingdom of his day; Smith's Germany
  // the Empire; Thucydides' Lacedaemon is Sparta; nobody's Italy, Greece or Egypt is a present-day state.
  const book = slug => shelfBooks.find(([e]) => e.slug === slug)[1];
  const qids = slug => new Set(texts(book(slug)).flatMap(p => p.terms.map(t => t.qid)));
  assert.equal(termAt(book('decline-and-fall-1'), 'c01-p01', 'Rome')?.qid, 'Q1747689');
  assert.ok(qids('decline-and-fall-1').has('Q70972') && !qids('decline-and-fall-1').has('Q142'));
  assert.ok(qids('wealth-of-nations-1').has('Q12548'), 'Smith’s Germany');
  assert.ok(qids('peloponnesian-war').has('Q5690'), 'Lacedaemon');
  // The Kellogg-Briand Pact's French Republic is the Third Republic of 1928 by the shelf's decision (24 December 2026):
  // the lake holds the name for present-day France too, and the mention counts are not left to choose between them.
  assert.equal(termAt(book('kellogg-briand-pact'), 'c01-p01', 'French Republic')?.qid, 'Q70802', 'the Pact: French Republic');
  // (a paper on the Papers shelf studies its own day: RoW's table of 2016 names Italy, Greece, Egypt, France, Germany
  // and India, and the polycrisis paper's references Florence, Italy, all present-day states rightly)
  // (Reagan’s remarks at the Brandenburg Gate of 12 June 1987 are of the present states’ own day too: his Italy and
  // France, which “saw political and economic rebirth” after the war, are today’s, and the Germany the barriers “cut
  // across” is the country as a whole, then two states; where he names West Germany the link is West Germany’s. Each
  // allowance must be in use, so one that is no longer needed fails here.)
  // (the Executive Summary of the Report of the Iraq Inquiry, 2016, on the years 2001 to 2009, is of the present states’ own day
  // too: its France and Germany are today’s states, whose governments’ positions of 2002 and 2003 it reports)
  const OWN_DAY = { 'reagan-brandenburg-gate': ['Q38', 'Q142', 'Q183'], 'iraq-inquiry-executive-summary': ['Q142', 'Q183'] };
  for (const [e] of shelfBooks.filter(([e]) => e.shelf !== 'papers')) for (const q of ['Q38', 'Q41', 'Q79', 'Q142', 'Q183', 'Q668']) {
    if ((OWN_DAY[e.slug] || []).includes(q)) assert.ok(qids(e.slug).has(q), `${e.slug}: its allowance for the present-day state ${q} is in use`);
    else assert.ok(!qids(e.slug).has(q), `${e.slug}: no present-day state ${q}`);
  }
  // Review D2 (21 November 2026): Gibbon's Abyssinia is mostly the Aksumite kingdom of the 4th to 6th centuries
  // (Frumentius, Justinian's Negus, Abrahah), not the Ethiopian Empire of 1270 to 1975, now a polity whose click opens
  // the Omni-Map on those years; the shelf leaves the word untagged in Decline and Fall. Darwin's and Smith's Abyssinia
  // is the state of their own day and keeps its tag. Volume IV settles the word place by place since 15 December 2026, now
  // the lake has the Kingdom of Aksum: Justinian's Negus rules Aksum, and the Empire is tagged only where the Portuguese
  // and the Jesuits of the sixteenth and seventeenth centuries, or their historians, are in the sentence.
  for (const v of [1, 2, 3, 5, 6]) assert.ok(!qids(`decline-and-fall-${v}`).has('Q207521'), `decline-and-fall-${v}: no Ethiopian Empire for Gibbon's Abyssinia`);
  assert.deepEqual(new Set(texts(book('decline-and-fall-4')).filter(p => p.terms.some(t => t.qid === 'Q207521')).map(p => p.id)),
    new Set(['c42-n130', 'c47-n154', 'c47-p202', 'c47-n206', 'c47-p207', 'c47-n210']), 'decline-and-fall-4: the Ethiopian Empire only in the time of the Portuguese');
  assert.equal(termAt(book('decline-and-fall-4'), 'c42-p128', 'Abyssinia')?.qid, 'Q139377', 'Justinian’s Abyssinia is the Kingdom of Aksum');
  assert.ok(qids('origin-of-species').has('Q207521') && qids('wealth-of-nations-1').has('Q207521'), 'Darwin’s and Smith’s Abyssinia is the Ethiopian Empire');
  // Master Index canon review, finding 30 (26 November 2026): the four "Origin of Species" of the Historical Sketch
  // (chapter 0) mean the question or another man's work, not Darwin's book (shelf.mjs), so they are left untagged; the
  // book's Linnæus is Carl Linnaeus.
  const sketch = book('origin-of-species').chapters.find(c => c.n === 0).paragraphs;
  assert.ok(!sketch.some(p => p.terms.some(t => t.qid === 'Q20124')), 'origin-of-species chapter 0: no term for On the Origin of Species');
  assert.ok(texts(book('origin-of-species')).some(p => p.terms.some(t => t.qid === 'Q1043' && p.text.slice(t.s, t.e) === 'Linnæus')), 'origin-of-species: Linnæus is Q1043');
});

test('built: every term is of its text’s time: first dated by the time the text was written, or by the edition in a note', () => {
  // A string the era rule lets through by its exact name (a present-day state's: Italy 1946, Greece 1821) is caught
  // here, so a book never offers a reader of 1513 the entry of a later state. The bound for the text itself is the
  // later of the end of the book's period and the year the work was published (a text may speak of its own day:
  // Gibbon's of the Europe of 1788, Smith's of 1776), and the edition's year for a note (Marriott, 1908, may name the
  // British Empire; Milman, 1845, the Austrian). An entity a book keeps although it is dated later goes in ALLOWED,
  // with the shelf decision that explains it.
  // - Q209842, the University of Paris of Milman's note to Gibbon's chapter LVIII (its students before A.D. 1200): the
  //   Master Index's entry is the university of 1150 to 1970 (its summary, and the Invention Timeline's Roger Bacon of
  //   1267 and Oresme of 1350), but Wikidata now prefers the refoundation of 1896 for its date (volume V's decision
  //   'University of Paris': 'Q209842' in shelf.mjs).
  // - Rhode Island, North Carolina, Vermont, Kentucky and Maine in the Federalist of 1787 and 1788: places and States of
  //   the book's own day, which Wikidata dates by their admission to the Union, 1789 to 1820 (the overrides marked "late"
  //   in bibliotheca/data/cast/the-federalist.json); so too Corsica, the island, in Sorel's of 1908 (dated 1970, its region's).
  // - Saint Lucia, Dunkirk, Sint Eustatius, Puerto Rico, Piedmont, Madeira and Pondicherry in Mahan's of 1890: islands, ports and a
  //   region of the book's own wars, which Wikidata dates by later statuses, 1898 to 2010 (the overrides marked "late" in
  //   bibliotheca/data/cast/influence-of-sea-power-upon-history.json); and there too Brimstone Hill, the fortress of St.
  //   Kitts besieged in 1782, whose item is the national park of 1987 round it (18 December 2026).
  // - The Territory of the Saar Basin, the Free City of Danzig and Hankow in the Treaty of Versailles of 1919: the first
  //   two are what the treaty itself sets up, which Wikidata dates from 1920, when they came to be; Hankow the town,
  //   which it dates from 1921 (the overrides marked "late" in bibliotheca/data/cast/treaty-of-versailles.json, and the
  //   shelf's decisions 'Saar Basin' and Hankow, 18 December 2026).
  // - The Permanent Court of International Justice in the Treaty of Versailles: Article 14 provides for it and Part XIII
  //   sends disputes to it by that name; it first sat in 1922, the year Wikidata dates it from (18 December 2026).
  // - The Exposition Universelle of 1900 in Zola's letter of 1898: "the solemn triumph of our Universal Exposition, which
  //   is to crown our great century", the exposition Faure was to preside at; Wikidata dates it from 1900, when it opened
  //   (the shelf's decision 'Universal Exposition', 20 December 2026).
  // - The United States in the Declaration of Independence of 1776: “the united States of America” the Declaration itself
  //   founds, whose inception Wikidata gives as 4 July 1776 (read through the cast's client, 20 December 2026), but which the
  //   lake dates from 1784 (the shelf's decision 'united States of America', 20 December 2026).
  // - The Irish Republic in the Proclamation of 1916: the republic the proclamation proclaims, under the name its heading
  //   gives ("Poblacht na h Eireann"), the alias Wikidata gives the item; Wikidata dates the state from the declaration of
  //   21 January 1919 that claimed it (read through the cast's client, 20 December 2026; the shelf's decision 'Republic').
  // - The thirteen States in the Treaty of Paris of 1783: Article 1 names them as the States Great Britain acknowledges, and
  //   the preamble the States its commissioners came from; Wikidata dates eleven of them by their ratification of the
  //   Constitution, 1787 and 1788 (Rhode Island and North Carolina are above already; the shelf's decisions for the treaty,
  //   20 December 2026).
  // - New Zealand in the Treaty of Waitangi (1840): the islands whose sovereignty the chiefs cede, which the lake's New
  //   Zealand (a place) is; the lake dates it from the Dominion of 1907 (the shelf's decisions for the treaty, 20 December 2026).
  // - Hong Kong in the Treaty of Nanking (1842): "the Island of Hong-Kong" ceded by Article 3, the place the lake's Hong Kong
  //   is; the lake dates it from the Special Administrative Region of 1997 (the shelf's decisions, 20 December 2026).
  // - Bashkiria in the Comintern's Theses and Statutes of 1920: the republic within the Russian federation the congress names, whose
  //   item Wikidata dates from 1922; and Huizhou ("Huchow") in Sun Yat-sen's Memoirs, the city of the rising of 1900, which
  //   Wikidata dates from 1988, the prefecture's year (the overrides marked "late" in their casts, 25 December 2026).
  // - The Edict of Nantes (1 January 2027): Chauvigny, Montcornet, Sancerre and Sens, towns of 1598 whose items Wikidata dates as communes
  //   (1973, 1989, 1794 and 2008).
  // - Honduras in the Slavery Abolition Act 1833: the British settlement, which its item calls a British possession from 1798
  //   and dates from 1862, the year it was made a colony (the override marked "late" in the Act's cast, 1 January 2027).
  // - Prekuln and the Bialoviesa Forest in the first volume of Ludendorff's memoirs (1919): the town east of Libau, which Wikidata dates
  //   from 1928, and the forest the armies crossed in 1915, which it dates from 1932 (the overrides marked "late" in its cast, 1 January 2027).
  const ALLOWED = new Set(['Q209842', 'Q1387', 'Q1454', 'Q16551', 'Q1603', 'Q724', 'Q14112', 'Q760', 'Q45797', 'Q26180', 'Q1183', 'Q1216', 'Q26253', 'Q639421',
    'Q200521', 'Q170361', 'Q216173', 'Q1208250', 'Q838946', 'Q753646', 'Q30', 'Q1140152',
    'Q759', 'Q771', 'Q779', 'Q1384', 'Q1408', 'Q1400', 'Q1393', 'Q1391', 'Q1370', 'Q1456', 'Q1428', 'Q664', 'Q8646', 'Q809806', 'Q59173',
    'Q688473', 'Q1158414', 'Q459683', 'Q212420', 'Q1643555', 'Q908683', 'Q192666']);
  const lake = loadLake(), late = [];
  for (const row of shelfIndex.books) {
    const book = readBookFile(join(BOOKS, `${row.slug}.json`));
    for (const c of book.chapters) for (const p of c.paragraphs) {
      const bound = p.kind === 'note' ? book.edition.published : Math.max(book.era[1], book.work.published);
      for (const t of p.terms) {
        const first = firstYear(lake.get(t.qid)?.facts);
        if (first !== null && first > bound && !ALLOWED.has(t.qid)) late.push(`${row.slug} ${p.id} "${p.text.slice(t.s, t.e)}" → ${t.qid} ${t.label}, first dated ${first}, after ${bound}`);
      }
    }
  }
  assert.deepEqual(late, []);
  // The rule bites: the Master Index's Italy is first dated 1946, after the Prince's 1532.
  assert.ok(firstYear(lake.get('Q38').facts) > Math.max(prince.era[1], prince.work.published));
});

// The word as the lake files a string (tag-terms.mjs: a leading "the" dropped, spaces collapsed, accents folded).
const filed = s => fold(String(s).replace(/^the\s+/i, '').replace(/\s+/g, ' ').trim());
let lakeOnce = null;
const lakeNow = () => (lakeOnce ||= loadLake());

test('built: no term is a common word of its book, a name only where it opens a sentence', () => {
  // A one-word name the book writes in lower case more often than with a capital in mid-sentence (build-book.mjs,
  // caseCounts) is a common word, and as a term it is that word wherever a sentence opens with it: the botanical "With."
  // of William Withering trimmed to "With" was 342 sentence-opening Withs across ten books. A shelf decision that names
  // the string is a human's word that the book means the entity there (Gibbon's "the dynasty of the Song").
  const lake = lakeNow(), common = [];
  for (const [e, book] of shelfBooks) {
    const all = texts(book), counts = caseCounts(all.map(p => p.text));
    const decided = new Set(Object.keys(placeDecisions(e.decisions).book).filter(k => !/^Q\d+$/.test(k)).map(filed)), placed = placedSpans(e, book);
    for (const p of all) for (const t of p.terms) {
      const s = p.text.slice(t.s, t.e), c = counts.get(s.toLowerCase());
      if (!c || c.lower <= c.upper || !/^\p{Lu}\p{Ll}+$/u.test(s) || decided.has(fold(s)) || placed.has(`${p.id} ${t.s}-${t.e}`)) continue;
      // A common noun matched by its own name in any case ("Paper" for paper) is the tagger's rule, not a name's.
      const ent = lake.get(t.qid);
      if (![ent.label, ...ent.aliases].some(a => filed(a) === fold(s))) continue;
      common.push(`${e.slug} ${p.id} "${s}" → ${t.qid} ${t.label} (${c.lower} in lower case, ${c.upper} capitalised mid-sentence)`);
    }
  }
  assert.deepEqual(common, []);
});

test('built: the next full lake build keeps every alias as the books were tagged with it (lake/scripts/aliases.mjs)', () => {
  // The monthly refresh builds the lake from scratch, re-tags every book against it and commits what comes out. Between
  // full builds the lake holds Wikidata's aliases as the last one kept them, and --only remakes a module's own entities
  // by the rule in force: so here every alias is kept as the next build will keep it (tidyAlias), and every paragraph
  // that has a string the rule adds to the dictionary or takes from it is tagged against both lakes. The rule as it once
  // was, every trailing full stop gone, turned William Withering's "With." into "With" and the University of Oxford's
  // "Oxon." into "Oxon": 351 new terms, every one wrong, on 3 November.
  assert.deepEqual(['With.', 'Oxon.', 'Lond.', 'J. R. M.', 'Alexander VI.', 'Leo X.', 'Venice, '].map(tidyAlias), ['With.', 'Oxon.', 'Lond.', 'J. R. M.', 'Alexander VI', 'Leo X', 'Venice']);
  const lake = lakeNow(), next = new Map(), strings = new Set();
  const names = e => new Set([e.label, ...e.aliases].map(filed));
  for (const [q, e] of lake) {
    const n = { ...e, aliases: [...new Set(e.aliases.map(tidyAlias).filter(a => a && a !== e.label))] }, was = names(e), is = names(n);
    for (const s of was) if (!is.has(s)) strings.add(s);
    for (const s of is) if (!was.has(s)) strings.add(s);
    next.set(q, n);
  }
  strings.delete('');
  const loose = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'").toLowerCase();
  const wanted = [...strings].map(loose);
  const changed = [];
  for (const [e, book] of shelfBooks) {
    // A first sieve in one pass per paragraph (accents stripped, case folded); the tagger itself decides.
    const hits = texts(book).filter(p => { const t = loose(p.text); return wanted.some(s => t.includes(s)); });
    if (!hits.length) continue;
    const now = buildAliasIndex(lake, { decisions: e.decisions }), then = buildAliasIndex(next, { decisions: e.decisions });
    const key = ts => ts.map(t => `${t.s}-${t.e}-${t.qid}`).join(',');
    for (const p of hits) {
      const a = tagText(p.text, now, { year: e.work.published, id: p.id }), b = tagText(p.text, then, { year: e.work.published, id: p.id });
      if (key(a) !== key(b)) changed.push(`${e.slug} ${p.id}: ${key(a)} → ${b.map(t => `"${p.text.slice(t.s, t.e)}" ${t.qid}`).join(', ')}`);
    }
  }
  assert.deepEqual(changed, []);
});

// A book file is what the scripts make of its source: a fix to the layout or the splitter (a title's typo, a note's mark)
// with no rebuild leaves the file stale (eight of Gibbon's titles were). The Gutenberg files stay out of the repository
// (bibliotheca/scripts/cache/.gitignore), so this runs where they are, on the machine that builds the books; so do the
// texts scan-text.mjs makes from a scan (cache/<scan id>.txt).
const cached = SHELF.filter(e => existsSync(sourceFile(e)));
test('built: every book whose source is cached is what the current scripts make of it (terms aside)', cached.length ? {} : { skip: 'no Gutenberg file in bibliotheca/scripts/cache' }, () => {
  for (const e of cached) {
    // (a paper's chapters come from its page or PDF by paper.mjs, with no layout)
    const fresh = e.paper ? chaptersOf(e, sourceFile(e)) : splitBook(bookText(e, readFileSync(sourceFile(e), 'utf8')), e.layout, { notes: 0, unmarked: [] });
    const built = shelfBooks.find(([x]) => x.slug === e.slug)[1].chapters;
    const shape = cs => cs.map(c => ({ ...c, paragraphs: c.paragraphs.map(({ terms, ...p }) => p) }));
    // Compared as text first (fast); the structures only when they differ, for the message.
    if (JSON.stringify(shape(built)) !== JSON.stringify(shape(fresh))) assert.deepEqual(shape(built), shape(fresh), `${e.slug}: rebuild it (build-book.mjs ${e.slug})`);
  }
});

test('built: index.json lists the shelf with the counts of the book files, a work in volumes as one set', () => {
  assert.match(shelfIndex.generated, /^\d{4}-\d{2}-\d{2}T/);
  // plus the books translated by AI and served from step 4: the Edict and the Fixed Stars, and the Xunzi and the Salt
  // and Iron since the owner's decision of 5 December 2026
  const served = servedTranslated().filter(t => existsSync(join(BOOKS, `${t.slug}.json`)));
  assert.equal(shelfIndex.books.length, SHELF.length + served.length);
  assert.deepEqual(shelfIndex.books.map(b => b.slug), [...SHELF.map(b => b.slug), ...served.map(t => t.slug)], 'shelf order, then the served translated books in translated.mjs order');
  assert.equal(shelfIndex.books[0].slug, 'the-prince', 'the page opens on the Prince when its address names no book');
  for (const t of served) {
    const book = readBookFile(join(BOOKS, `${t.slug}.json`)), row = shelfIndex.books.find(b => b.slug === t.slug);
    assert.deepEqual(row, indexEntry(book), `${t.slug}: the row is the book's`);
    assert.equal(row.translatorKind, 'ai', `${t.slug}: the row says the English is by AI`);
  }
  for (const [e, book] of shelfBooks) {
    const row = shelfIndex.books.find(b => b.slug === e.slug);
    assert.ok(!('translatorKind' in row), `${e.slug}: a shelf book's row has no translatorKind`);
    assert.deepEqual(row, indexEntry(book), `${e.slug}: the row is the book's`);
    assert.equal(row.terms, texts(book).reduce((n, p) => n + p.terms.length, 0));
    assert.equal(row.words, book.chapters.reduce((n, c) => n + c.words, 0));
    assert.equal(row.paragraphs, texts(book).length);
    for (const k of ['slug', 'title', 'author', 'year', 'words', 'chapters', 'terms']) assert.ok(k in row, `${row.slug} has ${k}`);
  }
  const entry = shelfIndex.books.find(b => b.slug === 'the-prince');
  assert.deepEqual([entry.title, entry.author, entry.translator, entry.year, entry.era, entry.chapters], ['The Prince', 'Niccolò Machiavelli', 'W. K. Marriott', 1532, [1494, 1527], 27]);
  assert.ok(!('set' in entry), 'a book in one volume has no set');
  // The Decline and Fall is one work in six volumes, the Wealth of Nations one in two: each row says which.
  for (const [slug, volumes] of [['decline-and-fall', 6], ['wealth-of-nations', 2]]) {
    const rows = shelfIndex.books.filter(b => b.set?.slug === slug);
    assert.deepEqual(rows.map(b => b.slug), range(1, volumes).map(v => `${slug}-${v}`), `${slug}: the volumes in order`);
    assert.deepEqual(rows.map(b => b.set.volume), range(1, volumes));
    assert.ok(rows.every(b => b.set.volumes === volumes && b.set.title === rows[0].set.title && b.author === rows[0].author), `${slug}: one work`);
  }
  assert.equal(shelfIndex.books.find(b => b.slug === 'decline-and-fall-1').set.title, 'The History of the Decline and Fall of the Roman Empire');
  // Gibbon's chapters run on through the volumes (I–XV, XVI–XXVI …) and Smith's books (I–III, IV–V): no number twice.
  for (const slug of ['decline-and-fall', 'wealth-of-nations']) {
    const ns = shelfBooks.filter(([e]) => e.set?.slug === slug).flatMap(([, b]) => b.chapters.map(c => c.n));
    assert.deepEqual(ns, [...new Set(ns)].sort((a, b) => a - b), `${slug}: chapter numbers unique and rising through the volumes`);
  }
});

// ---- The books of 7 November 2026: Marx and Engels's Manifesto (Project Gutenberg) and Böhm-Bawerk's two volumes in
// Smart's translation, made from scans (scan-text.mjs) since Gutenberg has neither.
test('importer: notes lettered through a section and set at its end, a section after the last book, divisions called sections', () => {
  const text = [
    'PREFACE', '', 'The Manifesto(a) was written in 1848.', '', '(a) A note of the preface.', '', '',
    'I.', '', 'OF CLASSES.(a)', '', 'The history of society(b) is a history.', '', 'Freeman and slave(c) stood opposed.', '', 'More text.', '',
    '(a) On the title.', '', '(b) That is, all written history.', '', '(c) A note on slaves.', '', '',
    'II.', '', 'OF PARTIES.', '', '(_a_) _Feudal Socialism_.', '', 'The restoration period(a) had passed.', '', '(a) The French Restoration.', '',
  ].join('\n');
  const chapters = splitWork(text, {
    front: { title: 'Preface', pieces: [{ heading: /^PREFACE$/, title: 'Preface' }] },
    chapter: { heading: /^([IV]+)\.$/, title: 'next', count: 2, label: 'Section' }, notes: 'letter', verse: false,
  }, { notes: 0, unmarked: [] });
  const paras = c => c.paragraphs.map(p => [p.kind, p.note ?? null, p.text]);
  assert.deepEqual(chapters.map(c => [c.n, c.heading, c.title]), [[0, 'Preface', 'Preface'], [1, 'Section I', 'Of classes'], [2, 'Section II', 'Of parties']]);
  assert.deepEqual(paras(chapters[0]), [['para', null, 'Preface'], ['para', null, 'The Manifesto[1] was written in 1848.'], ['note', 1, '[1] A note of the preface.']]);
  assert.deepEqual(paras(chapters[1]), [
    ['note', 1, '[1] On the title.'], ['para', null, 'The history of society[2] is a history.'], ['note', 2, '[2] That is, all written history.'],
    ['para', null, 'Freeman and slave[3] stood opposed.'], ['note', 3, '[3] A note on slaves.'], ['para', null, 'More text.']], 'each note after its paragraph, one on the title first');
  assert.deepEqual(paras(chapters[2]), [['para', null, '(a) Feudal Socialism.'], ['para', null, 'The restoration period[1] had passed.'], ['note', 1, '[1] The French Restoration.']],
    'a subheading "(a)" opening its paragraph is no mark');
  const book = splitWork(['PREFACE', '', 'A preface.', '', 'BOOK I', 'THE HISTORY', '', 'CHAPTER I', 'THE START', '', 'Text one.', '', 'CONCLUSION', '', 'The end.', ''].join('\n'), {
    sections: [{ heading: /^PREFACE$/, n: 0, title: 'Preface' }, { heading: /^CONCLUSION$/, n: 800, title: 'Conclusion', after: true }],
    part: { heading: /^BOOK ([IVX]+)$/, label: 'Book', title: 'block', count: 1 }, chapter: { heading: /^CHAPTER ([IVX]+)$/, title: 'block', within: true, count: 1 },
  });
  assert.deepEqual(book.map(c => [c.n, c.heading, c.title, c.part?.n ?? null]), [[0, 'Preface', 'Preface', null], [101, 'Book I, Chapter I', 'The start', 1], [800, 'Conclusion', 'Conclusion', null]]);
});

test('scan-text: Econlib\'s page read, its own matter left out, and the scan\'s word against the transcription\'s by the rule', () => {
  const page = '<div class="book-reader-content"><h5>The Problem</h5><h2>Book I, Chapter I</h2><h4>HISTORY</h4><h2>BOOK I</h2>'
    + '<p class="para">Interest is income.<br /> <span class="footnote" id="anchor_a1"><a href="#a1">*1</a></span></p>'
    + '<p class="para">See above, p. 90 [ <a href="x">Book I, Chapter II</a>, par. I.II.47.—Econlib Ed.]. The term Usury ( <img src="https://www.econlib.org/u/BohmBawerkGreek1.gif" alt="tokos" /> ) is old.</p>'
    + '<p><center><img src="https://www.econlib.org/u/bbPTCmath1.gif" /></center></p><p>That is, half a year.</p>'
    + '<p></rec><rec id="a1" type="N"></p><div class="li"><div class="text" id="a1">A note.</div></div><p>Its second paragraph.</p>'
    + '<p></rec><rec id="a2" type="N"></p><div class="text" id="a2">[<a href="y">Book III</a>, par. 3.—Econlib Ed.]</div>'
    + '<div class="book-reader-tools"></div>';
  const blocks = readEconlib(page);
  assert.deepEqual(blocks.map(b => [b.kind, b.text]), [
    ['h', 'The Problem'], ['h', 'Book I, Chapter I'], ['h', 'HISTORY'], ['h', 'BOOK I'], ['p', 'Interest is income. \u0001a1\u0001'],
    ['p', 'See above, p. 90. The term Usury (τόκος) is old.'], ['p', '(10 + 9 + 8 + 7 + 6 + 5 + 4 + 3 + 2 + 1) / 100 = 55/100'], ['p', 'That is, half a year.'],
    ['note', 'A note. Its second paragraph.'], ['note', '']]);
  const source = sourceOf([blocks.map(b => ({ ...b }))]);
  assert.equal(source, 'BOOK I\nHISTORY\n\nCHAPTER I\nTHE PROBLEM\n\nInterest is income.[1]\n\n [1] A note. Its second paragraph.\n\nSee above, p. 90. The term Usury (τόκος) is old.\n\n'
    + '(10 + 9 + 8 + 7 + 6 + 5 + 4 + 3 + 2 + 1) / 100 = 55/100\n\nThat is, half a year.\n');
  // The rule: a misreading of the OCR's is the transcription's; a word the transcription's OCR got wrong, read so by
  // both scans, is the scans'; a look-alike of the transcription's stays the transcription's however the scans agree.
  const toks = (s, c = 96) => s.split(' ').map(t => ({ t, c }));
  const vocab = new Set(['the', 'two', 'sides', 'aides', 'must', 'most', 'be', 'case', 'ease', 'of', 'houses']);
  vocab.common = vocab;
  const run = (ocr, ed, witness, c) => { const e = toks(ed); mergeReadings(toks(ocr, c), e, vocab, [], witness ? textWords(witness) : null); return e.map(x => x.final).join(' '); };
  assert.equal(run('the tvvo sides must be', 'the two sides must be'), 'the two sides must be', 'the OCR’s misreading');
  assert.equal(run('the two sides must be', 'the two aides must be', 'the two sides\nmust be', 60), 'the two sides must be', 'both scans against the transcription');
  assert.equal(run('the two sides must be', 'the two aides must be', null, 60), 'the two aides must be', 'one scan read without confidence does not outvote the transcription');
  assert.equal(run('the two sides must be', 'the two aides must be'), 'the two sides must be', 'one read with confidence does, on a known word that is no look-alike');
  assert.equal(run('the ease of houses', 'the case of houses', 'the ease of houses'), 'the case of houses', 'c for e is an OCR’s slip, two OCRs’ too');
  // ... unless the transcription's word is its own slip, which no other book has and it has once ("theoiogical")
  vocab.shelf = new Set(['the', 'is', 'theological', 'case', 'ease']); vocab.ed = new Map([['theoiogical', 1]]);
  vocab.add('theological');
  assert.equal(run('the theological case', 'the theoiogical case', 'the theological case'), 'the theological case', 'a lone slip of the transcription’s, read right by both scans');
  assert.deepEqual(textWords('a com-\nmodity and labour-\nPower').map(w => w.t), ['a', 'commodity', 'and', 'labour-', 'Power']);
});

test('built: the new books carry their rights findings, the Irish term among them, and their chapters as their editions print them', () => {
  const book = slug => shelfBooks.find(([e]) => e.slug === slug)[1];
  const ch = (slug, n) => book(slug).chapters.find(c => c.n === n);
  // The rights: every person's death and the edition, the Irish statute, the day of the finding.
  for (const [slug, deaths, year] of [['communist-manifesto', [1883, 1895, 1911], 1908], ['capital-and-interest', [1914, 1915], 1890], ['positive-theory-of-capital', [1914, 1915], 1923]]) {
    const e = shelfEntry(slug), r = book(slug).rights;
    for (const d of deaths) assert.match(r.basis, new RegExp(String(d)), `${slug}: ${d}`);
    assert.match(r.basis, new RegExp(`${year}`), `${slug}: the edition's year`);
    assert.match(r.basis, /Copyright and Related Rights Act 2000, s\.24/, `${slug}: the Irish term`);
    assert.equal(r.checked, '2026-11-07');
    assert.deepEqual(checkRights(e, 2026).length, [e.author, e.translator, ...(e.editors || [])].length + 1);
  }
  assert.deepEqual(shelfEntry('communist-manifesto').editors.map(x => [x.name, x.died]), [['Frederick Engels', 1895]]);
  assert.match(shelfEntry('communist-manifesto').editors[0].role, /^co-author/);
  assert.deepEqual(['capital-and-interest', 'positive-theory-of-capital'].map(s => book(s).edition.url),
    ['https://archive.org/details/capitalinterestc00bhuoft', 'https://archive.org/details/positivetheoryof00bhuoft']);
  // The Manifesto: Engels's preface, the opening, four sections and the last words; his notes after their paragraphs.
  assert.equal(ch('communist-manifesto', 0).paragraphs[0].text, 'Preface', 'headed as the edition heads it');
  assert.ok(ch('communist-manifesto', 0).paragraphs.some(p => p.text === 'London, January 30, 1888.'));
  assert.ok(texts(book('communist-manifesto')).every(p => !/Labor News|City Hall Place|Price 10 Cents|De Leon/.test(p.text)), 'the reprint’s notice and advertisements are not the work');
  assert.deepEqual(book('communist-manifesto').chapters.slice(1).map(c => [c.heading, c.title]), [['Section I', 'Bourgeois and proletarians'], ['Section II', 'Proletarians and Communists'],
    ['Section III', 'Socialist and Communist literature'], ['Section IV', 'Position of the Communists in relation to the various existing opposition parties']]);
  assert.match(ch('communist-manifesto', 1).paragraphs.find(p => p.kind === 'para').text, /^The history of all hitherto existing society\[2\] is the history of class struggles\.$/);
  assert.equal(ch('communist-manifesto', 4).paragraphs.at(-1).text, 'Workingmen of all countries unite!');
  // Capital and Interest: Smart's preface, the Introduction, seven books, the Conclusion; Book VI on Rodbertus and Marx.
  assert.match(ch('capital-and-interest', 0).paragraphs[0].text, /^My only reasons for writing a preface to a work so exhaustive/);
  assert.equal(ch('capital-and-interest', 0).paragraphs.at(-1).text, 'GLASGOW, April 1890.');
  assert.match(ch('capital-and-interest', 1).paragraphs[0].text, /^It is generally possible for any one who owns capital to obtain from it a permanent net income, called Interest\.\[1\]$/);
  assert.deepEqual([602, 603].map(n => ch('capital-and-interest', n).title), ['Rodbertus', 'Marx']);
  assert.equal(ch('capital-and-interest', 304).title, 'The use of capital according to the Say-Hermann school');
  assert.match(ch('capital-and-interest', 800).paragraphs.at(-1).text, /must be the task of the second and positive part of my work\.$/);
  assert.ok(texts(book('capital-and-interest')).some(p => p.text.includes('this term Usury (τόκος)')), 'the edition’s Greek, which Econlib sets as a picture');
  // The Positive Theory: two prefaces, the Introduction, seven books, the appendix; its tables in columns.
  assert.deepEqual([0, 1, 2].map(n => ch('positive-theory-of-capital', n).title), ['Translator’s preface', 'Author’s preface', 'Introduction']);
  assert.equal(ch('positive-theory-of-capital', 1).paragraphs.at(-1).text, 'INNSBRUCK, November 1888.');
  assert.equal(ch('positive-theory-of-capital', 310).title, 'The value of productive goods. Value and costs');
  assert.match(ch('positive-theory-of-capital', 800).paragraphs.at(-1).text, /must be sufficient for half the production period plus half the usual stage period\.$/);
  // Words Econlib's own OCR got wrong, which both scans read right.
  const ptc = texts(book('positive-theory-of-capital')).map(p => p.text).join('\n');
  for (const [right, wrong] of [['two sides must', 'two aides must'], ['kinds of goods, and', 'kings of goods, and'], ['£80', 'œ80']]) {
    assert.ok(ptc.includes(right) && !ptc.includes(wrong), `“${right}”, not “${wrong}”`);
  }
  for (const slug of ['capital-and-interest', 'positive-theory-of-capital']) {
    assert.ok(texts(book(slug)).every(p => !/Econlib|\u0001|Ed\.\]/.test(p.text)), `${slug}: none of Econlib’s own matter`);
    // nothing of an OCR's left: no replacement character, no figure with a letter for its 1, no spaced quotation mark
    // (a table's ditto marks, “, stand alone in their columns)
    assert.ok(texts(book(slug)).every(p => !/�|(?<![\p{L}\p{N}])[£(]?[lI]\d|\d[lI]\d/u.test(p.text) && (p.kind === 'verse' || !/ ”|“ /.test(p.text))), `${slug}: no scanning rubbish`);
  }
  // The slips of the transcription's own OCR that the scans put right (the shelf's `fix` lists and the merge).
  const ci = texts(book('capital-and-interest')).map(p => p.text).join('\n');
  for (const [right, wrong] of [['essentially theological', 'theoiogical'], ['first printed, 1804', 'l804'], ['Nutzung von Grundstücken', 'Nutzung voll'],
    ['(soprappiù)', 'soprappi�'], ['full justice', 'justIce'], ['Unciarum Foenus', 'Undarum'], ['(s’il n’avait', 'si’l']]) {
    assert.ok(ci.includes(right) && !ci.includes(wrong), `Capital and Interest: “${right}”, not “${wrong}”`);
  }
  for (const [right, wrong] of [['L. Walras', 'Walrus'], ['the investigations of Lexis', 'of Loris'], ['See Menger’s Grundsätze', 'Manger’s'],
    ['whose log-hut', 'log but'], ['say £100—will', '£I00'], ['allo scopo', 'alio scopo'], ['twelve o’clock', 'oclock']]) {
    assert.ok(ptc.includes(right) && !ptc.includes(wrong), `The Positive Theory of Capital: “${right}”, not “${wrong}”`);
  }
});

// ---- The reviews of 7 November 2026: the rights records stated exactly, the transcription's slips that are words put
// right where both scans read the edition, Econlib's tables set as tables (in quotations and notes too, their spanning
// cells honoured), the note ends the edition prints, and the tagging of four names and Böhm-Bawerk's "capitalism".
test('scan-text: a table in a quotation or a note is a table, its spanning cells and rows honoured', () => {
  const page = '<div class="book-reader-content"><h5>The Problem</h5><h2>Book I, Chapter I</h2><h4>HISTORY</h4><h2>BOOK I</h2>'
    + '<blockquote><p>“The axe being made,<span class="footnote" id="anchor_a1"><a href="#a1">*1</a></span> as follows:—</p>'
    + '<table><tr><td /><td>Total<br /><br />Product.</td><td>Share.</td></tr><tr><td>First</td><td>4</td><td>1</td></tr></table>'
    + '<br /><br />“The reward has doubled.</blockquote>'
    + '<p></rec><rec id="a1" type="N"></p><div class="text" id="a1">The position is as follows:—</p>'
    + '<table><tr><td>A 5</td><td>£22</td></tr><tr><td /><td>£26</td></tr></table><p>Here we see the pair.</div>'
    + '<div class="book-reader-tools"></div>';
  const blocks = readEconlib(page);
  assert.deepEqual(blocks.map(b => b.kind), ['h', 'h', 'h', 'h', 'p', 'table', 'p', 'note']);
  assert.deepEqual(blocks[5].rows.map(r => r.map(c => c.t)), [['', 'Total Product.', 'Share.'], ['First', '4', '1']]);
  assert.equal(blocks[7].text, 'The position is as follows:— \u00020\u0002 Here we see the pair.');
  assert.equal(sourceOf([blocks]), 'BOOK I\nHISTORY\n\nCHAPTER I\nTHE PROBLEM\n\n“The axe being made,[1] as follows:—\n\n [1] The position is as follows:—\n\n'
    + 'A 5    £22\n       £26\n\n [1] Here we see the pair.\n\n         Total Product.    Share.\nFirst    4                 1\n\n“The reward has doubled.\n',
    'the note’s table after its words, and its words on after the table as the note again');
  // Spanning: a heading over two columns, a cell held down over two rows, an empty spacer column left out.
  const cell = (t, span = 1, down = 1) => ({ t, span, down });
  assert.equal(tableText([[cell('Period.'), cell('A', 2), cell('B', 2)], [cell(''), cell('Return.'), cell('Surplus.'), cell('Return.'), cell('Surplus.')],
    [cell('1 year'), cell('£50'), cell('—'), cell('£50'), cell('£1')]]),
  'Period.    A                      B\n           Return.    Surplus.    Return.    Surplus.\n1 year     £50        —           £50        £1');
  assert.equal(tableText([[cell('Amount per piece', 1, 3), cell('', 1, 3), cell('Now.'), cell('In five years.')], [cell('6'), cell('7.05')], [cell('5'), cell('6.26')]]),
    'Amount per piece    Now.    In five years.\n                    6       7.05\n                    5       6.26', 'a figure under its heading, past a cell held down');
  // A table of one row is a table, in a book whose text has runs of spaces only between a table's cells.
  const one = splitWork(['CHAPTER I', 'THE START', '', 'As follows:—', '', 'Fourth    32    19.20    12.80', ''].join('\n'),
    { chapter: { heading: /^CHAPTER ([IVX]+)$/, title: 'block', count: 1 }, notes: 'bracket', verse: false, tables: 'rows' });
  assert.deepEqual(one[0].paragraphs.map(p => [p.kind, p.text]), [['para', 'As follows:—'], ['verse', 'Fourth    32    19.20    12.80']]);
});

test('built: the reviews of the new books put right (rights records, slips, tables, note ends, terms)', async () => {
  const book = slug => shelfBooks.find(([e]) => e.slug === slug)[1];
  const paras = slug => texts(book(slug));
  const byId = (slug, id) => paras(slug).find(p => p.id === id);
  const { paragraphHtml, isTable } = await import('../bibliotheca/neo/lib/text.js');
  const { readable } = await import('../bibliotheca/neo/lib/narrate.js');
  // The rights records say what the Internet Archive's records say: nothing of copyright for the two Toronto scans,
  // "not in copyright" for Harvard's (Google's) copy alone; the licence line names the printing, its brackets closed.
  for (const slug of ['capital-and-interest', 'positive-theory-of-capital']) {
    const { rights, edition } = book(slug);
    assert.doesNotMatch(rights.basis, /which marks the book as not in copyright/, `${slug}: no status the record does not give`);
    assert.match(rights.basis, /whose record gives no copyright status/);
    const depth = [...edition.licence].reduce((d, ch) => (d < 0 ? d : d + (ch === '(') - (ch === ')')), 0);
    assert.equal(depth, 0, `${slug}: the licence line’s brackets are balanced`);
  }
  assert.match(book('capital-and-interest').rights.basis, /Harvard’s, scanned by Google, which the Internet Archive’s record marks as not in copyright/);
  assert.match(book('positive-theory-of-capital').edition.licence, /copy of the New York reprint \(G\. E\. Stechert, 1923; first published London: Macmillan, 1891\), its OCR/);
  assert.doesNotMatch(book('positive-theory-of-capital').edition.licence, /reprint \(London/);
  assert.match(book('communist-manifesto').rights.basis, /Samuel Moore died in 1911,/);
  assert.doesNotMatch(book('communist-manifesto').rights.basis, /20 January 1911/);
  // Econlib's slips that are words too, where both scans read the edition's word.
  const ptc = paras('positive-theory-of-capital').map(p => p.text).join('\n'), ci = paras('capital-and-interest').map(p => p.text).join('\n');
  for (const [right, wrong] of [['Lausanne, 1874', 'Lausanne, 1814'], ['Rechte und Verhältnisse', 'Rechte and'], ['from hand to mouth', 'hand to month'],
    ['distinguishes them as “', 'them an “'], ['clear of themselves as we go on', 'themselves se we'], ['p. 50) he makes', ') be makes'], ['quoi que ce soit', 'quoi quo'],
    ['de production ne sont', 'production no sont'], ['bring me an intensity', 'me all intensity'], ['In 1889 he has', '1889 be has'], ['as equivalent, he gives', 'equivalent, be gives'],
    ['the labour of his employé', 'labor of his'], ['Einkommens, pp. 155, 168', 'Einkommens, p. 155'], ['the utility, as will be', 'utility, us will'],
    ['on the other hand, which lasts six years', 'other band'], ['compelled to buy,', 'compelled to bay'], ['another plan than now,', 'plan than new'],
    ['given in the text', 'given is the text'], ['taking it as a strong', 'taking it is a strong'], ['majority of my readers', 'majority of many readers']]) {
    assert.ok(ptc.includes(right) && !ptc.includes(wrong), `The Positive Theory of Capital: “${right}”, not “${wrong}”`);
  }
  for (const [right, wrong] of [['quid lex dicat', 'quid leg dicat'], ['After saying that', 'After saving'], ['Here he puts down', 'Here be puts'],
    ['interest. Thus, instead of the existence', 'This, instead'], ['a wrong name to one of them.', 'one of them,\n']]) {
    assert.ok(ci.includes(right) && !ci.includes(wrong), `Capital and Interest: “${right}”, not “${wrong}”`);
  }
  // Every Econlib table is a table block: Carey's three in Capital and Interest (the last of one row), and The
  // Positive Theory's 21, three of them in notes; none is run into a paragraph.
  const tables = slug => paras(slug).filter(isTable);
  assert.equal(tables('capital-and-interest').length, 4);
  assert.equal(tables('positive-theory-of-capital').length, 21);
  assert.deepEqual(['c203-v70', 'c203-v73', 'c203-v75'].map(id => byId('capital-and-interest', id).text.split('\n').at(-1).split(/ {2,}/)),
    [['Second', '8', '2.66', '5.33'], ['Third', '16', '8', '8'], ['Fourth', '32', '19.20', '12.80']]);
  assert.ok(paras('capital-and-interest').every(p => isTable(p) || !/First 4 1 3|Share\. Capitalist|as follows:— (Total|Fourth)/.test(p.text)), 'no table run into a paragraph');
  const carey = byId('capital-and-interest', 'c203-v75');
  assert.match(paragraphHtml(carey), /class="para verse table"/);
  assert.equal(readable(carey), false, 'the narrator does not read a table of one row as a sentence');
  for (const [note, table, after] of [['c404-n30', 'c404-v31', 'c404-n32'], ['c607-n04', 'c607-v05', 'c607-n06'], ['c607-n19', 'c607-v20', null]]) {
    const all = paras('positive-theory-of-capital'), i = all.findIndex(p => p.id === note);
    assert.deepEqual([all[i].kind, all[i + 1].id, all[i + 1].kind], ['note', table, 'verse'], `${note}: its table after it`);
    if (after) assert.deepEqual([all[i + 2].id, all[i + 2].kind, all[i + 2].note], [after, 'note', all[i].note], `${note}: its words on after the table`);
  }
  assert.ok(paras('positive-theory-of-capital').every(p => p.kind !== 'note' || !/Economical Means of Satisfaction|1893 95\.23|A 5 £22 B 1/.test(p.text)), 'no table in a note’s words');
  // The columns: a figure stands under its heading, past spanning headings and cells held down.
  const col = (text, row, s) => text.split('\n')[row].indexOf(s);
  const ptcTable = id => byId('positive-theory-of-capital', id).text;
  const abc = ptcTable('c704-v03');
  assert.deepEqual([col(abc, 1, 'Return.'), col(abc, 2, '£50'), col(abc, 0, 'A')], [col(abc, 1, 'Return.'), col(abc, 1, 'Return.'), col(abc, 1, 'Return.')]);
  assert.equal(col(abc, 3, '£10'), abc.split('\n')[1].lastIndexOf('Surplus.'), 'C’s surplus under C’s heading');
  const uses = ptcTable('c603-v12');
  assert.deepEqual([col(uses, 2, '6'), col(uses, 2, '7.05'), col(uses, 2, '9.82')],
    [col(uses, 1, 'In immediate'), col(uses, 1, 'In a five'), col(uses, 1, 'In a ten')]);
  for (const id of ['c504-v07', 'c504-v24']) {
    const t = ptcTable(id);
    assert.deepEqual(['1888.', '1891.'].map(y => col(t, 1, y)), [col(t, 2, '1888') + 8, t.split('\n')[5].search(/\S+$/)], `${id}: each year over its month’s labour`);
  }
  const horses = ptcTable('c404-v03');
  assert.equal(col(horses, 3, 'B 2'), col(horses, 1, 'B 1 values'), 'the sellers in one column');
  assert.equal(col(horses, 3, '£28'), col(horses, 1, '£30'), 'the buyers’ prices in one column');
  // The two sentences Econlib broke at its tables.
  assert.match(byId('positive-theory-of-capital', 'c205-p07').text, /the following division of the circles\.$/);
  assert.match(ptcTable('c205-v08'), /^The 1st circle contains the intermediate products of 6 million labour-years\.\n/);
  assert.match(byId('positive-theory-of-capital', 'c205-p12').text, /an addition of 1 million labour-years\.$/);
  assert.match(ptcTable('c205-v13'), /^The {4}3d class needs an addition of/);
  // Note ends: none ends on Econlib's next heading or a stray letter, none cut short; each ends as the edition does.
  for (const slug of ['capital-and-interest', 'positive-theory-of-capital']) {
    for (const p of paras(slug).filter(x => x.kind === 'note')) {
      assert.doesNotMatch(p.text, /\s(Introduction|Conclusion|Preface|Book [IVX]+(, Chapter [IVX]+)?)$|[.)]\p{Ll}{1,2}$/u, `${slug} ${p.id}: no heading or stray letters at its end`);
      assert.match(p.text, /[.!?:;)\]”’—*\d…]$/, `${slug} ${p.id}: ends as a note ends`);
    }
  }
  assert.match(byId('positive-theory-of-capital', 'c702-n42').text, /of which he had perhaps a dim presentiment\.$/);
  assert.match(byId('capital-and-interest', 'c602-n56').text, /represents no ‘economical loss\.’”$/);
  assert.match(byId('capital-and-interest', 'c00-n53').text, /^\[3\] Quarterly Journal of Economics, April 1889\.$/);
  // Terms: Böhm-Bawerk's "degree of capitalism" is no capitalism; the Manifesto's Darwin, Herzen and Bakounine, and
  // Capital and Interest's bare Grotius, are their entries.
  const termsOf = slug => paras(slug).flatMap(p => p.terms.map(t => ({ ...t, id: p.id, form: p.text.slice(t.s, t.e) })));
  assert.deepEqual(termsOf('positive-theory-of-capital').filter(t => t.qid === 'Q6206').map(t => [t.id, t.form]), [['c105-p25', 'Capitalism']]);
  const cm = termsOf('communist-manifesto');
  for (const [form, qid] of [['Darwin', 'Q1035'], ['Herzen', 'Q201221'], ['Bakounine', 'Q27645']]) assert.ok(cm.some(t => t.form === form && t.qid === qid), `the Manifesto’s ${form}`);
  const grotius = (ci.match(/Grotius/g) || []).length;
  assert.equal(termsOf('capital-and-interest').filter(t => /Grotius/.test(t.form) && t.qid === 'Q154959').length, grotius, 'every Grotius is Hugo Grotius');
});

// ---- The second shelf of 7 November 2026: Menger's essay, Böhm-Bawerk's Karl Marx and the Close of His System and
// Wieser's Natural Value, read from their scans alone (no transcription free to reuse), each against a second scan.
test('shelf: a death date not found after a reasonable search passes only with the search recorded and said in the basis', () => {
  const km = shelfEntry('karl-marx-and-the-close-of-his-system'), nv = shelfEntry('natural-value');
  assert.deepEqual([km.translator, nv.translator], [{ name: 'Alice M. Macdonald', died: null }, { name: 'Christian A. Malloch', died: null }]);
  assert.ok(checkRights(km, 2026).includes('Alice M. Macdonald: death date not found after a reasonable search (2026-11-07); treated as free by the decision of Vitruvian Manager’s editor of 7 November 2026 (“accept upon reasonable search”)'));
  assert.throws(() => checkRights({ ...km, rights: { ...km.rights, unknown: [] } }), /Alice M\. Macdonald has no death year/);
  assert.throws(() => checkRights({ ...km, rights: { ...km.rights, unknown: [{ ...km.rights.unknown[0], searched: '' }] } }), /needs what was searched, the day and the decision/);
  assert.throws(() => checkRights({ ...nv, rights: { ...nv.rights, basis: nv.rights.basis.replace('not found after a reasonable search', 'unknown') } }), /must say that Christian A\. Malloch's death date was not found/);
  // a death date not found is no licence for a later edition: the US test by the date still applies
  assert.throws(() => checkRights({ ...km, published: 1950 }, 2026), /not before 1931/);
  for (const e of [km, nv]) {
    assert.match(e.rights.basis, /a judgement of risk, not a rule of law/);
    assert.match(e.rights.basis, /Copyright and Related Rights Act 2000, s\.24/);
    assert.match(e.rights.unknown[0].searched, /Library of Congress name authorities/);
  }
  assert.deepEqual(km.editors.map(x => [x.name, x.died]), [['James Bonar', 1941]]);
  assert.deepEqual(nv.editors.map(x => [x.name, x.died]), [['William Smart', 1915]]);
  assert.match(km.rights.basis, /18 January 1941/);
  const om = shelfEntry('origin-of-money');
  assert.deepEqual([om.author.died, om.translator.died, om.published], [1921, 1942, 1892]);
  assert.match(om.rights.basis, /26 June 1942[\s\S]*31 December 2012/);
});

test('scan-text: notes numbered again after the fix list, straight quotation marks turned, scribbles and lost words', () => {
  const opens = h => /^CHAPTER [IVX]+$/.test(h);
  assert.equal(renumber(['CHAPTER I', 'A word.[3] Another.[*]', ' [3] The first.', ' [*] The second.', 'CHAPTER II', 'Text.[7]', ' [7] Its note.'].join('\n\n'), opens),
    ['CHAPTER I', 'A word.[1] Another.[2]', ' [1] The first.', ' [2] The second.', 'CHAPTER II', 'Text.[1]', ' [1] Its note.'].join('\n\n'));
  assert.equal(renumber(['CHAPTER I', ' [*] A note set before its paragraph.', 'Cited here.[*]'].join('\n\n'), opens), ['CHAPTER I', ' [1] A note set before its paragraph.', 'Cited here.[1]'].join('\n\n'),
    'a note the fix list adds pairs with its mark wherever it stands');
  assert.equal(straightQuotes('the " free gifts " of nature and the "satiation point" is reached'), 'the “free gifts” of nature and the “satiation point” is reached');
  assert.equal(straightQuotes('the satiation scale " of every want'), 'the satiation scale “of every want', 'a lone mark opens when none is open');
  assert.equal(straightQuotes('"cost." Thus'), '“cost.” Thus');
  assert.ok(scribble('($,.. (X. (^-^QTvA-au-L^C <? tfV-aiyv^,.- *O-') && scribble('{ l^r^jCA L fc^r / c^^J- J -'));
  assert.ok(!scribble('little valued, it is not because its ^usefulness is little, but because'), 'a line of the text with a sign misread');
  assert.ok(!scribble('~7\\ to £400 ~ ~ 220 ,, ~ 440l'), 'a table’s row, its ditto marks read as tildes');
  // the witness's words fill a hole inside a paragraph (with `fill`), never its running head
  const tok = (s, blk = 0) => s.split(' ').map(t => ({ t, c: 96, p: 1, blk }));
  const known = w => /^(?:the|law|applies|to|every|want|without|exception|and|it)\W*$/i.test(w);
  const scan = tok('the law applies to exception');
  checkAgainst(scan, witnessWords('the law applies to every want without\nexception'), known, [], { fill: true });
  assert.equal(scan.map(x => x.t).join(' '), 'the law applies to every want without exception');
  const head = tok('the law applies to exception');
  checkAgainst(head, witnessWords('the law applies to 12 THE SCALES OF SATIATION exception'), known, [], { fill: true });
  assert.equal(head.map(x => x.t).join(' '), 'the law applies to exception');
  assert.deepEqual(witnessWords('one\n52 Karl Marx\ntwo', { drop: [/^\d+ Karl Marx$/] }).map(w => w.t), ['one', 'two']);
});

test('built: the second shelf carries its rights records and its chapters as the editions print them', () => {
  const book = slug => shelfBooks.find(([e]) => e.slug === slug)[1];
  const ch = (slug, n) => book(slug).chapters.find(c => c.n === n);
  const all = slug => texts(book(slug)).map(p => p.text).join('\n');
  for (const [slug, scan, witness] of [['origin-of-money', 'sim_economic-journal_march-december-1892_2_5-8', 'economicjournal00socigoog'],
    ['karl-marx-and-the-close-of-his-system', 'karlmarxcloseofh0000euge', 'karlmarxandclos00macdgoog'], ['natural-value', 'naturalvalue00wiesiala', 'naturalvalue00smargoog']]) {
    const b = book(slug);
    assert.deepEqual([b.edition.source, b.edition.id, b.edition.url], ['Internet Archive', scan, `https://archive.org/details/${scan}`], slug);
    assert.match(b.edition.licence, new RegExp(`archive\\.org/details/${witness}`), `${slug}: the witness named`);
    assert.match(b.rights.basis, /every work published before 1931 is in the public domain in the United States/);
    assert.match(b.rights.basis, /No transcription is used\.$/);
    assert.equal(b.rights.checked, '2026-11-07');
    assert.deepEqual(b.rights, shelfEntry(slug).rights);
    // nothing of the OCR's or the printing's left: running heads, scribbles, misread signs
    assert.ok(texts(b).every(p => !/[\^~{}\\|«»©¢$@]|THE ECONOMIC JOURNAL|ON THE ORIGIN OF MONEY \d|Error in the Marxian System \S|BOOK [ivx]+$|CHAP[.,] /.test(p.text)), `${slug}: no scanning rubbish`);
    assert.ok(texts(b).every(p => !/(?<![\p{L}\p{N}])[£(]?[lI]\d|\d[lI]\d|\bseg\./u.test(p.text)), `${slug}: no figure misread`);
  }
  // Menger: nine sections, as printed; the Greek of notes 5 and 6.
  assert.deepEqual(book('origin-of-money').chapters.map(c => c.title), ['Introduction', 'Attempts at solution hitherto', 'The problem of the genesis of a medium of exchange',
    'Commodities as more or less saleable', 'Concerning the causes of the different degrees of saleableness in commodities', 'On the genesis of media of exchange',
    'The process of differentiation between commodities which have become media of exchange and the rest', 'How the precious metals became money', 'Influence of the sovereign power']);
  assert.match(ch('origin-of-money', 1).paragraphs[0].text, /^There is a phenomenon which has from of old and in a peculiar degree attracted the attention/);
  assert.deepEqual(ch('origin-of-money', 9).paragraphs.slice(-2).map(p => p.text), ['KARL MENGER.', 'Translated by CAROLINE A. FOLEY, M.A.']);
  assert.ok(all('origin-of-money').includes('the Greek ἀργύριον') && all('origin-of-money').includes('the Greek νόμισμα, &c.'));
  assert.ok(all('origin-of-money').includes('my Grundsätze der Volkswirtschaftslehre, 1871, p. 255'));
  assert.equal(ch('origin-of-money', 6).paragraphs[0].kind, 'note', 'Section VI’s note, on its title, opens it');
  // Böhm-Bawerk: Bonar's preface and the introduction, five chapters, Chapter IV in sections; Chapter III's tables.
  assert.deepEqual(book('karl-marx-and-the-close-of-his-system').chapters.map(c => c.title), ['Preface and introduction', 'The theory of value and surplus value',
    'The theory of the average rate of profit and of the price of production', 'The question of the contradiction', 'The error in the Marxian system—Its origin and ramifications', 'Werner Sombart’s apology']);
  const km0 = ch('karl-marx-and-the-close-of-his-system', 0).paragraphs.map(p => p.text);
  assert.deepEqual([km0[0], km0.indexOf('Introduction') > 0, km0.includes('J. BONAR.'), km0.includes('January 13, 1898.')], ['Preface', true, true, true]);
  assert.ok(km0.some(t => /^As an author Karl Marx was enviably fortunate\./.test(t)));
  assert.match(ch('karl-marx-and-the-close-of-his-system', 5).paragraphs.at(-1).text, /a marvellous mental grasp, but—a house of cards\.$/);
  assert.deepEqual(ch('karl-marx-and-the-close-of-his-system', 4).paragraphs.filter(p => /^SECTION /.test(p.text)).map(p => p.text), ['SECTION I', 'SECTION 2', 'SECTION 3']);
  const tables = texts(book('karl-marx-and-the-close-of-his-system')).filter(p => p.kind === 'verse');
  assert.deepEqual(tables.map(t => t.text.split('\n').at(-1).trim().split(/ {2,}/)), [['Total—', '30', '150s.', '1,500s.', '150s.', '300s.'], ['Total—', '30', '180s.', '1,500s.', '120s.', '300s.']]);
  // Wieser: two prefaces, six books of 11, 7, 19, 11, 13 and 5 chapters, Book III's parts opening their first chapters.
  const nv = book('natural-value');
  assert.deepEqual(Object.values(Object.groupBy(nv.chapters.filter(c => c.part), c => c.part.n)).map(cs => cs.length), [11, 7, 19, 11, 13, 5]);
  assert.deepEqual(nv.chapters.filter(c => c.part).map(c => c.part.title).filter((t, i, a) => a.indexOf(t) === i), ['The elementary theory of value', 'Exchange value and natural value',
    'The natural imputation of the return from production', 'The natural value of land, capital, and labour', 'The natural cost value of products', 'Value in the economy of the state']);
  assert.deepEqual([301, 314, 317].map(n => ch('natural-value', n).paragraphs[0].text), ['PART I. THE GENERAL PRINCIPLES OF IMPUTATION', 'PART II. NATURAL LAND RENT', 'PART III. THE NATURAL RETURN TO CAPITAL']);
  assert.deepEqual([104, 306, 319, 513, 605].map(n => ch('natural-value', n).title), ['The scales of satiation', 'The principle of solution (continued). Contribution and co-operation',
    'The imputation of gross return and of net return', 'The service of individual economic value in national economy', 'The fundamental law of collective valuation']);
  assert.equal(ch('natural-value', 0).paragraphs.at(-1).text, 'GLASGOW, 1893.');
  assert.equal(ch('natural-value', 1).paragraphs.at(-1).text, 'PRAG, September 1888.');
  assert.match(ch('natural-value', 605).paragraphs.at(-1).text, /clearly outlined at every turn under its slight disguise\.$/);
  // the words the pencilled pages of Book I, Chapter III lost, as the witness reads them; the R the OCR read as E
  assert.ok(all('natural-value').includes('and also Walras, in an essay which appeared in the Journal des Economistes in 1885, have given somewhat detailed accounts of both book and author.'));
  assert.ok(!/Eicardo|Kicardo|CHAPTEE|NATUEAL|Bbhm|Thiinen/.test(all('natural-value')));
  assert.match(ch('natural-value', 110).paragraphs.find(p => p.kind === 'verse').text, /^When he has {4}1 {4}2 {4}3/);
});

// ---- The reviews of the second shelf (12 November 2026) put right: the witness rule, the OCR's slips, the quotation
// marks, the tables, the titles and the rights wording.
test('scan-text: a word the scan reads as a word stands against the witness with trustScan; the shelf’s forms are the shelf’s alone in one process', () => {
  const tok = (s, c = 30) => s.split(' ').map(t => ({ t, c, p: 1, blk: 0 }));
  const known = w => /^(?:in|so|far|fat|as|will|satisfy)\W*$/i.test(w);
  const a = tok('in so far as will satisfy'), b = tok('in so far as will satisfy');
  checkAgainst(a, witnessWords('in so fat as will satisfy'), known, []);
  checkAgainst(b, witnessWords('in so fat as will satisfy'), known, [], { trustScan: true });
  assert.equal(a.map(x => x.t).join(' '), 'in so fat as will satisfy', 'without it, a low-confidence word goes to the witness');
  assert.equal(b.map(x => x.t).join(' '), 'in so far as will satisfy', 'with it, the scan’s word stands');
  assert.equal(shelfEntry('natural-value').scan.trustScan, true);
  // (Böhm-Bawerk's "head-shaking" is his book's alone, as "ill-written" was until the Federalist came to the shelf: read after
  // another book, the shelf's words must not count it)
  shelfWords('karl-marx-and-the-close-of-his-system');
  const alone = joinBroken('head-', 'shaking');
  shelfWords('origin-of-money');
  shelfWords('karl-marx-and-the-close-of-his-system');
  assert.equal(joinBroken('head-', 'shaking'), alone);
  assert.equal(alone, 'headshaking');
});

// The two readers take their page hints under two names. `openings` is a division's opening (ocrText): `n` words of the
// page given way to it, its number and title in `head`, its date lines in `dates`. `noteOpenings` is the pair reader's
// (scan-pair.mjs): the words a note's line begins with, and the letter of the note it opens. On 25 December 2026 both
// were named `openings`, by two builders working side by side; the joined reader took the note hints of The Spirit of
// Laws for division openings and stopped, and no test said so, since none reads a scan.
test('scan-text: a scan’s page hints have the shape their reader takes', () => {
  const strings = l => Array.isArray(l) && l.every(x => typeof x === 'string');
  let openings = 0, notes = 0;
  for (const e of SHELF.filter(e => e.scan)) {
    for (const [page, o] of Object.entries(e.scan.openings || {})) {
      openings++;
      assert.ok(!e.scan.pair, `${e.slug}: the pair reader’s page hints are noteOpenings`);
      assert.ok(/^\d+$/.test(page) && Number.isInteger(o.n) && strings(o.head) && o.head.length > 0 && strings(o.dates), `${e.slug}: openings of page ${page}`);
    }
    for (const [page, o] of Object.entries(e.scan.noteOpenings || {})) {
      notes++;
      assert.ok(e.scan.pair, `${e.slug}: noteOpenings is the pair reader’s`);
      assert.ok(/^\d+$/.test(page) && Object.entries(o).length > 0 && Object.entries(o).every(([w, letter]) => w.length > 0 && /^[a-z]?$/.test(letter)), `${e.slug}: noteOpenings of page ${page}`);
    }
  }
  assert.ok(openings > 0 && notes > 0, 'both kinds stand on the shelf');
});

test('built: the second shelf’s reviews put right (the witness rule, the OCR’s slips, quotation marks, tables, titles, rights wording)', () => {
  const book = slug => shelfBooks.find(([e]) => e.slug === slug)[1];
  const all = slug => texts(book(slug)).map(p => p.text).join('\n');
  const nv = all('natural-value'), km = all('karl-marx-and-the-close-of-his-system'), om = all('origin-of-money');
  // Natural Value: words the scan read right, which the witness's OCR had wrong, as printed
  for (const s of ['in so far as will satisfy', 'stated drily that I intended to abstain', 'he cannot resist a gibe', 'comes not only off the last good', 'Book VI, on the place',
    'possessions otherwise acquired', 'the art of division of return', 'A 3 % capital and a 6 % capital']) assert.ok(nv.includes(s), `natural-value: "${s}"`);
  // and none of the OCR's per cent signs, stray stops, loose hyphens or misread abbreviations
  for (const re of [/°\/[Qo]/, /(?<= )\.(?=\p{Ll})/u, /\p{L} - \p{Ll}|\p{L}- \p{Ll}/u, /\bchap, [xvil]/, /\b(?:u-nits|riot having|longas|rdle|versd|Stoat)\b/, /goods l\[/, /ol w national/])
    assert.doesNotMatch(nv, re, `natural-value: ${re}`);
  const title = (slug, n) => book(slug).chapters.find(c => c.n === n).title;
  assert.equal(title('natural-value', 316), 'Criticism of Ricardo’s theory');
  assert.equal(title('natural-value', 402), 'The value of capital and the interest on capital. I. Discounting');
  assert.equal(titleCase("CRITICISM OF RICARDO'S THEORY", new Map([['ricardo’s', { upper: 4, lower: 0 }]])), 'Criticism of Ricardo\'s theory', 'a word looked up with either apostrophe');
  // Karl Marx and the Close of His System: the slips both scans share, and the quotation marks paired
  for (const re of [/\b(?:asa|isa|atime|ove|versd|ageregate|homceopathic|chonomischen|Okonomischen|aren)\b/, /\p{L}\/\p{L}|\/shis/u, /\.-\s/, /-’ /, /\(ie 2\)|\(iu\./, /Engl Transl|01893/,
    /‘[^“”‘’\n]{1,200}”/, /“[^“”‘’\n]{1,200}’(?!\p{L})/u]) assert.doesNotMatch(km, re, `karl-marx: ${re}`);
  for (const s of ['Marx as a thinker', 'in order “to come upon the track of value” (i. 23)', 'time and place.’” Exchange value', 'For any one combination of colours', 'the “General Sections” of a book',
    'In order to “get on the track” of value', 'claims for this idea the name', 'genre ennuyeux.” I allow', 'Engl. Transl. 1893, pp. 60 seq.)']) assert.ok(km.includes(s), `karl-marx: "${s}"`);
  // Chapter II's two tables of Marx's five capitals are not reproduced: a note in brackets stands in each one's place
  const c2 = book('karl-marx-and-the-close-of-his-system').chapters.find(c => c.n === 2).paragraphs.map(p => p.text);
  const at = re => c2.findIndex(t => re.test(t));
  assert.equal(at(/^\[Table not reproduced: Marx’s table of the five capitals I\.–V\. \(iii\. 132\)/), at(/^We see that this table shows/) - 1);
  assert.equal(at(/^\[Table not reproduced: Marx’s second table of the five capitals I\.–V\. \(iii\. 135\)/), at(/^“Taken together,” comments Marx/) - 1);
  assert.match(book('karl-marx-and-the-close-of-his-system').edition.licence, /Chapter II’s two tables of Marx’s five capitals \(iii\. 132, 135\) are not reproduced/);
  // Menger: the dash that closes "respects—personally …"
  assert.ok(om.includes('quantitatively, spatially, and temporally—as the precious metals'));
  // the rights wording: the sources line says no more than the rights line; everyone who helped with Macdonald's translation
  for (const slug of ['karl-marx-and-the-close-of-his-system', 'natural-value']) {
    assert.match(book(slug).edition.licence, /the edition is in the public domain in the United States and is treated as free in Ireland \(rights below\)\.$/, slug);
    assert.doesNotMatch(book(slug).edition.licence, /and the edition is in the public domain\./, slug);
  }
  assert.match(book('origin-of-money').edition.licence, /the article is in the public domain\.$/);
  assert.match(book('karl-marx-and-the-close-of-his-system').rights.basis, /names Alice M\. Macdonald alone as translator[\s\S]*Miss Louise Markup “for help in translation”[\s\S]*not treated as an author of the translation[\s\S]*Wieser died in 1926/);
});

// The small points of 4 December 2026 (C17): On War's bare "Borodino" and "battle of Borodino" name the battle of 1812
// (fifteen uses, read that day), filed under it by the shelf; Gibbon VI's one "sovereignty of the sea" is naval mastery,
// left untagged whole, while the volume's other "sovereignty" keep their tag.
test('built: On War’s Borodino is the battle of 1812, and Gibbon VI’s "sovereignty of the sea" is no sovereignty', () => {
  assert.equal(shelfEntry('on-war').decisions.Borodino, 'Q184320');
  assert.equal(shelfEntry('on-war').decisions['battle of Borodino'], 'Q184320');
  const onWar = readBookFile(join(BOOKS, 'on-war.json')), uses = [];
  for (const p of texts(onWar)) for (let i = p.text.indexOf('Borodino'); i >= 0; i = p.text.indexOf('Borodino', i + 1)) uses.push([p.id, (p.terms || []).find(t => t.s <= i && t.e >= i + 8)?.qid || null]);
  assert.equal(uses.length, 16);
  // Every use but one: "Borodino is ninety miles from the frontier" (c625-p21) is the place, untagged since the second
  // readers of 5 December 2026.
  assert.deepEqual(uses.filter(([, q]) => q !== 'Q184320'), [['c625-p21', null]], 'every use tagged as the battle, but the distance to the place');
  assert.equal(shelfEntry('decline-and-fall-6').decisions['sovereignty of the sea'], null);
  const six = readBookFile(join(BOOKS, 'decline-and-fall-6.json')), p = texts(six).find(x => x.id === 'c63-p73'), at = p.text.indexOf('sovereignty of the sea');
  assert.ok(at >= 0);
  assert.ok(!(p.terms || []).some(t => t.s >= at && t.s < at + 22), 'the phrase carries no term');
  assert.ok(texts(six).flatMap(x => x.terms || []).filter(t => t.qid === 'Q42008').length >= 17, 'the other uses of sovereignty keep their tag');
});

// The re-tag of 4 December 2026 (the Master Index block): every new match read, and the false ones put right by the
// shelf. Augustus as the imperial title, liberty as leave, Gibbon's Roman monarchy (the empire, not the kingdom),
// natural law as a law of nature, Darwin's Saussure (Horace-Bénédict), Gibbon VI's New France and IV's Persian Wars
// (Procopius's books) carry no term; the man Augustus, political liberty and Smith's natural law of succession keep theirs.
test('built: the re-tag of 4 December 2026 leaves the false matches of the new entries untagged', () => {
  const terms = slug => texts(readBookFile(join(BOOKS, `${slug}.json`))).flatMap(p => (p.terms || []).map(t => ({ ...t, id: p.id, before: p.text.slice(Math.max(0, t.s - 40), t.s), str: p.text.slice(t.s, t.e) })));
  const gibbon = [1, 2, 3, 4, 5, 6].flatMap(v => terms(`decline-and-fall-${v}`));
  const aug = gibbon.filter(t => t.qid === 'Q1405');
  assert.ok(aug.length >= 250, 'the man keeps his tags');
  assert.deepEqual(aug.filter(t => /(title|titles|rank|dignity|honors) of $|Philip $|(Julian|Tacitus|Licinius) $|(titles|names|honors|appellation) of (Cæsar|Caesar|emperor|Emperor) (and|or) $/.test(t.before)).map(t => t.id), [], 'no imperial title and no Philip Augustus is the first emperor');
  assert.equal(gibbon.filter(t => t.qid === 'Q201038').length, 0, 'Gibbon’s Roman monarchy is not the Roman Kingdom');
  const all = SHELF.flatMap(b => terms(b.slug));
  assert.deepEqual(all.filter(t => t.qid === 'Q2979' && /\b(at|take the|took the|taking the|takes the) $/i.test(t.before)).map(t => t.id), [], 'no idiom of leave is liberty');
  // 248 since the owner's decision of 10 December 2026 (WR-35): Smith's "system of natural liberty" (c409-p51, twice) is
  // economic liberalism, one term, and takes the two "liberty" tags inside it (the test below).
  assert.ok(all.filter(t => t.qid === 'Q2979').length >= 248, 'political liberty keeps its tags');
  for (const slug of ['karl-marx-and-the-close-of-his-system', 'on-war', 'positive-theory-of-capital']) assert.equal(terms(slug).filter(t => t.qid === 'Q29524').length, 0, `${slug}: a law of nature is not natural law`);
  assert.ok(terms('wealth-of-nations-1').some(t => t.qid === 'Q29524'), 'Smith’s natural law of succession keeps its tag');
  assert.equal(shelfEntry('origin-of-species').decisions.Saussure, null);
  assert.equal(terms('origin-of-species').filter(t => t.str === 'Saussure').length, 0);
  assert.equal(terms('decline-and-fall-6').filter(t => t.qid === 'Q170604').length, 0, 'the Latin colony is not New France');
  assert.equal(terms('decline-and-fall-4').filter(t => t.qid === 'Q76026').length, 0, 'Procopius’s Persian Wars are books');
  assert.equal(terms('on-war').filter(t => t.qid === 'Q593682' || t.qid === 'Q1405').length, 0, 'a victory’s sphere and Prince Augustus');
});

// The second readers of 5 December 2026: more of the re-tag's false matches, each read in its paragraph, put right by the
// shelf (bibliotheca/scripts/shelf.mjs); a decision that sends a string to another entry sends it there.
test('built: the second readers’ decisions of 5 December 2026 hold in the books', () => {
  const terms = slug => texts(readBookFile(join(BOOKS, `${slug}.json`))).flatMap(p => (p.terms || []).map(t => ({ ...t, id: p.id, str: p.text.slice(t.s, t.e) })));
  const at = (slug, id, str) => { const p = texts(readBookFile(join(BOOKS, `${slug}.json`))).find(x => x.id === id), i = p.text.indexOf(str); assert.ok(i >= 0, `${slug} ${id}: ${str}`); return (p.terms || []).filter(t => t.s < i + str.length && t.e > i).map(t => t.qid); };
  const G = v => `decline-and-fall-${v}`;
  // The imperial title, the popes' monarchy and a man's own liberty carry no term.
  for (const [v, id, str] of [[1, 'c13-p08', 'afterwards that of Augustus'], [1, 'c10-n92', 'that of Augustus from the senate'], [1, 'c14-p23', 'place of Augustus'],
    [2, 'c22-p11', 'commands of Augustus'], [4, 'c45-p34', 'rank of Caesar, or Augustus'], [6, 'c68-p126', 'purple of Augustus'], [3, 'c36-n107', 'semper Augustus'],
    [5, 'c49-p44', 'papal monarchy'], [6, 'c69-p16', 'papal monarchy'], [5, 'c49-p91', 'monarchy of the popes'], [6, 'c66-p44', 'monarchy, of the church'],
    [3, 'c38-p139', 'life and liberty'], [6, 'c65-p121', 'liberty of choice'], [1, 'c02-p74', 'acquired with his liberty'], [6, 'c59-p119', 'lost his liberty'],
    [2, 'c22-n12', 'time and the Normans'], [2, 'c22-n26', 'barbarian kingdom'], [3, 'c27-n66', 'Old Castile'], [3, 'c30-n108', 'Francia'],
    [5, 'c49-n175', 'grandson Octavian'], [5, 'c49-p178', 'heir Octavian'], [5, 'c57-n103', 'Unitarianism'], [5, 'c55-p54', 'Swedes and Normans'],
    [5, 'c49-p148', 'progress of the Normans'], [6, 'c61-p90', 'Normans, Saracens'], [6, 'c61-n103', 'country against the Normans'], [6, 'c64-n53', 'alumna Francia']])
    assert.deepEqual(at(G(v), id, str), [], `${G(v)} ${id}: "${str}" carries no term`);
  assert.deepEqual(at('wealth-of-nations-1', 'c105-p07', 'ease, his liberty'), []);
  // The ones sent to another entry, and the ones that stay.
  assert.deepEqual(at(G(5), 'c58-n43', 'Francia'), ['Q70972'], 'the Kingdom of France');
  assert.deepEqual(at(G(5), 'c53-p59', 'Muscovy'), ['Q186096'], 'the Tsardom of Russia');
  assert.deepEqual(at(G(6), 'c71-n40', 'Francia'), ['Q146246'], 'the Saxon poet’s Francia is the Frankish kingdom');
  assert.deepEqual(at(G(5), 'c51-n224', 'Octavian'), ['Q1405'], 'Cesar Octavian is Augustus');
  assert.deepEqual(at(G(1), 'c02-n35', 'Augustus'), ['Q1405'], 'the bare "that of Augustus" is the man');
  const gibbon = [1, 2, 3, 4, 5, 6].flatMap(v => terms(G(v)));
  assert.ok(gibbon.filter(t => t.qid === 'Q1405').length >= 240, 'the man keeps his tags');
  assert.ok(gibbon.filter(t => t.qid === 'Q83418').length >= 60, 'the Normans of Italy and the crusade keep theirs');
  assert.ok(gibbon.filter(t => t.qid === 'Q7269').length >= 200, 'monarchy keeps its tags');
});

// The owner's decision of 10 December 2026 (WR-35, "One entry, see-also"): Smith's "system of natural liberty" is
// economic liberalism (Q729119), one term over the whole phrase, which takes the two "liberty" tags inside it; laissez-
// faire is offered beside it on the Master Index page (lake/scripts/relations.mjs). "natural liberty" alone keeps liberty.
test('built: Smith’s "system of natural liberty" is economic liberalism, one term, with no term inside it', () => {
  assert.equal(shelfEntry('wealth-of-nations-2').decisions['system of natural liberty'], 'Q729119');
  const book = readBookFile(join(BOOKS, 'wealth-of-nations-2.json')), uses = [];
  for (const p of texts(book)) for (let i = p.text.indexOf('system of natural liberty'); i >= 0; i = p.text.indexOf('system of natural liberty', i + 1)) {
    const inside = (p.terms || []).filter(t => t.s < i + 25 && t.e > i);
    uses.push([p.id, inside.map(t => [t.s - i, t.e - i, t.qid])]);
  }
  assert.deepEqual(uses, [['c409-p51', [[0, 25, 'Q729119']]], ['c409-p51', [[0, 25, 'Q729119']]]], 'both uses: the whole phrase, economic liberalism, and nothing inside it');
  // "natural liberty" outside the phrase keeps its "liberty" (8 uses in the two volumes).
  let alone = 0;
  for (const slug of ['wealth-of-nations-1', 'wealth-of-nations-2']) for (const p of texts(readBookFile(join(BOOKS, `${slug}.json`)))) {
    for (const m of p.text.matchAll(/natural liberty/gi)) {
      if (/system of $/i.test(p.text.slice(Math.max(0, m.index - 10), m.index))) continue;
      alone++;
      const l = m.index + 8;
      assert.ok((p.terms || []).some(t => t.s === l && t.e === l + 7 && t.qid === 'Q2979'), `${slug} ${p.id}: "natural liberty" keeps its liberty`);
    }
  }
  assert.equal(alone, 8);
});

// The shelf's stamp (18 December 2026): the sidebar of every page reads this small file for the shelf's date, in place of
// the index of works, which grows with every work. writeIndex writes the two together, so they never disagree.
test('built: stamp.json carries the index’s time and its count of works, and nothing else', () => {
  const index = JSON.parse(readFileSync(INDEX, 'utf8')), stamp = JSON.parse(readFileSync(join(ROOT, 'bibliotheca', 'data', 'stamp.json'), 'utf8'));
  assert.deepEqual(stamp, { generated: index.generated, books: index.books.length });
  assert.ok(statSync(join(ROOT, 'bibliotheca', 'data', 'stamp.json')).size < 200, 'the stamp stays small');
});
