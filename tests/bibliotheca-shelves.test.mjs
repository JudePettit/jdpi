// Order step 5 (BI-32): Augmented Books (called Neo Book until December 2026), one reader for four shelves (Books,
// Articles, Papers, Antiquity), and the marks of the design of 4 December 2026 that step 5 builds: "Written by AI" (a),
// the context mark "!" (c) and the positions (d). The pure parts in Node: the shelves' one table (marks.js SHELVES) and
// who reads it; the shelf on every index row and book file, written by the builders; the shelf control offered only
// for shelves that hold a text (Books, Articles and Papers since 18 December 2026; a made-up "antiquity" row offers a fourth); the marks' lines from made-up rows, since
// no text of today's shelf has a paragraph written by AI (and only the two race-theory books of 18 December 2026 a
// context record); the home line; the
// public-domain wording; the rights line's short language name; the manuscript key's doubt entry; the chapter landing.
// The page tests (a browser, with JDPI_URL) open the reader with made-up rows routed in place of the shelf's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as M from '../bibliotheca/lib/marks.js';
import { WORDING } from '../bibliotheca/lib/sources.js';
import { POSITION_NOTE } from '../lake/scripts/thinkers.mjs';
import { indexEntry, shelfFor } from '../bibliotheca/scripts/shelf.mjs';
import { translatedRecord, marksOf } from '../bibliotheca/scripts/build-book.mjs';
import { shortName } from '../bibliotheca/scripts/build-translated.mjs';
import { paragraphHtml } from '../bibliotheca/neo/lib/text.js';
import { pageTest, launch } from './tools/pages.mjs';
import { expandBook } from '../bibliotheca/lib/terms.js'; // a book file's terms in the full form

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const file = p => readFileSync(join(ROOT, p), 'utf8');
const read = p => JSON.parse(file(p));
const INDEX = read('bibliotheca/data/index.json');
const BOOK_FILES = readdirSync(join(ROOT, 'bibliotheca/data/books')).filter(f => f.endsWith('.json')).sort();
const book = slug => expandBook(read(`bibliotheca/data/books/${slug}.json`));
const REGISTRY = read('registry.json');
const SUITE = REGISTRY.suites.find(s => s.id === 'bibliotheca');
const READER = SUITE.modules.find(m => m.id === 'neo-classic');

// A made-up row on the Articles shelf: the shelf's own Prince row under another slug, title and shelf. No such text exists.
const PRINCE_ROW = INDEX.books.find(b => b.slug === 'the-prince');
const ARTICLE_ROW = { ...PRINCE_ROW, slug: 'a-made-up-article', title: 'A Made-up Article', shelf: 'articles' };
// A made-up context record and positions (the marks design (c) and (d)): every field the design gives, none of it about
// a real text's standing. The source is named example.org and was read on no real day.
const SOURCE = { name: 'An Example Source', url: 'https://example.org/positions', read: '2026-12-05' };
const CONTEXT = { kind: 'restricted', decided: 'BI-32', describedAs: { text: 'a made-up class', source: { ...SOURCE, locator: 'p. 1' } }, lawChecked: null };
const POSITIONS = [
  { value: 'Left', sourceValue: 'centre-left', when: 'writing', year: 1600, by: 'source', source: SOURCE },
  { value: 'Far right', when: 'later', year: 1900, by: 'source', source: { ...SOURCE, name: 'Another Example Source' } },
];
const AUTHOR_POSITION = [{ value: 'Far left', by: 'vm-course', source: null }];
const MARKED_ROW = { ...PRINCE_ROW, context: CONTEXT, positions: POSITIONS, authorPosition: AUTHOR_POSITION };

/* ---------- the name and the shelves' one table ---------- */
test('shelves-one-table: four shelves, each with its name and line, in marks.js only; the reader is Augmented Books', () => {
  assert.deepEqual(M.SHELVES.map(s => s.id), ['books', 'articles', 'papers', 'antiquity']);
  assert.deepEqual(M.SHELF_IDS, ['books', 'articles', 'papers', 'antiquity']);
  assert.deepEqual(M.SHELVES.map(s => s.name), ['Augmented Books', 'Augmented Articles', 'Augmented Papers', 'Augmented Antiquity']);
  for (const s of M.SHELVES) assert.ok(s.line && s.one && s.many, `${s.id}: a line and its counting words`);
  assert.equal(M.READER_NAME, 'Augmented Books');
  assert.equal(M.RENAMED, 'Augmented Books was called Neo Book until December 2026.');
  assert.equal(M.SHELVES[0].line, `Classics ${M.ORIGINAL_TEXTS_PD}, read on screen.`, 'Books says only that the original texts are public domain');
  // the registry's label is the table's; its id and address stay
  assert.deepEqual([READER.id, READER.name, READER.url, READER.aliases], ['neo-classic', M.READER_NAME, 'bibliotheca/neo/index.html', ['bibliotheca']]);
  assert.equal(SUITE.modules.length, 1, 'no submodule for an empty shelf');
  // the page's own words before its script runs are Books' (a page with one shelf looks as it did, apart from its name)
  const html = file('bibliotheca/neo/index.html');
  assert.ok(html.includes(`<title>${M.READER_NAME} · Bibliotheca · VM</title>`));
  assert.ok(html.includes(`<h1 class="prp-title" id="shelf-name">${M.READER_NAME}</h1>`));
  assert.ok(html.includes(`<span id="shelf-line">${M.SHELVES[0].line}</span>`));
  assert.match(html, /<span class="nc-shelf-pick" id="shelf-pick" hidden>/, 'the shelf control starts hidden');
  // who reads the table: the page, the catalogue script and llms.mjs; none types a shelf's name of its own
  const app = file('bibliotheca/neo/app.js');
  assert.match(app, /shelfOf, shelfById, shelvesHeld, SHELF_LABEL, RENAMED/);
  for (const f of ['bibliotheca/neo/app.js', 'integration/scripts/llms.mjs', 'integration/scripts/build-catalog.mjs', 'omni/app.js']) {
    const src = file(f);
    for (const s of M.SHELVES.slice(1)) assert.ok(!src.includes(s.name), `${f} types "${s.name}"`);
    assert.ok(!src.includes("'Augmented Books'") && !src.includes('"Augmented Books"'), `${f} types the reader's name: take it from marks.js`);
  }
  assert.match(file('integration/scripts/build-catalog.mjs'), /import \{ READER_NAME \} from '\.\.\/\.\.\/bibliotheca\/lib\/marks\.js'/);
  assert.match(file('integration/scripts/llms.mjs'), /\[Bibliotheca · \$\{READER_NAME\}\]/);
});

test('the name: no page, script or document a reader or a program sees still calls the reader Neo Book, but where it says it was', () => {
  // the files that say once that the reader was called Neo Book until December 2026; the built files (llms.txt, the
  // catalogue, the skill's reference) are rebuilt when the change lands
  const SAYS_ONCE = /called Neo Book until December 2026|Neo Book until December 2026|with Neo Book its one view|was called Neo Book|when it was named Neo Classic/;
  const files = ['registry.json', 'README.md', 'OPERATIONS.md', 'shell.js', 'design/PRP-STYLE.md', 'design/prp-bar.js', 'design/vm-click.js', 'design/vm-dates.js',
    'encyclopedia/index.html', 'omni/index.html', 'omni/app.js', 'omni/README.md', 'kino/kino.js', 'kino/lib/related.js', 'lake/README.md', 'lake/scripts/adapters.mjs',
    'lake/scripts/source-links.mjs', 'lake/scripts/build.mjs', 'integration/scripts/llms.mjs', 'integration/scripts/build-catalog.mjs', 'bibliotheca/neo/index.html',
    'bibliotheca/neo/app.js', 'bibliotheca/neo/styles.css', 'bibliotheca/neo/lib/hash.js', 'bibliotheca/lib/marks.js', 'bibliotheca/scripts/cast.mjs', 'bibliotheca/data/periods/index.json'];
  for (const f of files) for (const line of file(f).split('\n')) if (/Neo Book|Neo Classic/.test(line)) assert.match(line, SAYS_ONCE, `${f}: ${line.trim().slice(0, 120)}`);
  assert.match(file('encyclopedia/index.html'), /'neo-classic': 'Augmented Books'/, "the Master Index's names: registry.json's");
});

/* ---------- the shelf on every row and book ---------- */
// The papers carried under an open licence (content order step 8c, 18 December 2026): on the Papers shelf. The
// articles (step 8d, the same day): on the Articles shelf. The works of the United States Government of step 8d are on Books.
const PAPERS = ['in-defence-of-new-wars', 'regimes-of-the-world', 'global-polycrisis', 'illiberal-turn-or-swerve', 'global-nationalism-covid-19', 'renewable-energy-and-geopolitics', 'theory-of-migration', 'contact-hypothesis-re-evaluated', 'national-energy-transitions', 'technology-sovereignty', 'beyond-abyssal-thinking'];
// (Mackinder's paper of 1904 and Zola's letter of 1898 since the D1 articles' second batch, 20 December 2026.)
const ARTICLES = ['person-sitting-in-darkness', 'white-mans-burden', 'geographical-pivot-of-history', 'j-accuse'];
// Forty, and since step 8e's second batch (18 December 2026) Grant's and Stoddard's books, on Books; since the D1 articles'
// first batch (20 December 2026) Washington's address, Paine's Common Sense and Rights of Man, Lincoln's two addresses and
// Engels's Socialism, Utopian and Scientific and Hamilton's Report on Manufactures as well.
// and, since the D1 articles' second batch (20 December 2026), the Balfour Declaration, Marx's Free Trade
// and Luxemburg's Junius Pamphlet; and, since the D3 order's first item (20 December 2026), the Declaration of Independence,
// the Constitution, the Proclamation of the Irish Republic, the Anglo-Irish Treaty, the Treaty of Paris of 1783 and the
// Declaration of Sentiments, the Treaty of Waitangi and the Treaty of Nanking.
// And, since the D3 order's third batch (step 8, 23 December 2026), the Constitution of Japan, Urban II at Clermont
// and the Treaty of Tordesillas.
// And, since the ready list's batch 1 (step 8, 23 December 2026), Marbury v. Madison, Brown v. Board of Education,
// Dred Scott v. Sandford, Plessy v. Ferguson, the Homestead Act and the Dawes Act.
// And, since the D3 order's item 1, second batch (23 December 2026), the Emancipation Proclamation, the Bill of
// Rights of 1689, Magna Carta and the Kellogg-Briand Pact.
// And, since batch 5 (23 December 2026), the Potsdam Protocol, the Yalta agreements, the Atlantic Charter, Kennedy's
// inaugural address and Reagan at the Brandenburg Gate.
// and, since BI-36 (23 December 2026), Weber's two lectures and the Zhenla fengtu ji, translated by Claude (the Sousa
// Santos paper Claude translated with them stands on Papers)
// And, since the ready list's batch 3 (step 8, 24 December 2026), Hobbes's Leviathan.
// And, since step 8's Batch 6 (24 December 2026), Ricardo's Principles, Malthus's Essay of 1798, Smith's Theory of Moral
// Sentiments, George's Protection or Free Trade and the Importation Act 1846.
// And, since step 8 (24 December 2026), Tocqueville's Democracy in America in its two parts and the Old Regime.
// And, since step 8's card 7.1 and Bagehot (24 December 2026), both volumes of Montesquieu's Spirit of Laws and Bagehot's
// English Constitution.
// And, since step 8's cards 9.3 to 9.5 (25 December 2026), Kropotkin's Conquest of Bread, Bakunin's God and the State and the Fabian Essays in Socialism.
// And Marx's Eighteenth Brumaire of Louis Bonaparte, Russell's British Expedition to the Crimea and Marx's Eastern
// Question (25 December 2026).
// And, since step 8's card 10.1 (25 December 2026), both volumes of Grant's Personal Memoirs.
// And, since step 8's Batch 8 (25 December 2026), the Zimmermann telegram, the NSDAP's programme, the Decree of Peace, the
// Communist International's Theses and Statutes, Hind Swaraj, The Jewish State and Sun Yat-sen's Memoirs.
// And, since step 8's Batch 12 (26 December 2026), Corbett's Some Principles of Maritime Strategy, Franklin's Autobiography,
// Mackinder's Democratic Ideals and Reality, Gobineau's Moral and Intellectual Diversity of Races.
// And, the same day, Trotsky's My Life and Hobson's Imperialism: A Study.
// And, since step 8's card 13.1 (31 December 2026), both volumes of Bismarck, the Man and the Statesman.
// And, since step 8's card 17.1 (1 January 2027), both volumes of Ludendorff's My War Memories.
// And, since step 8's card 16.1 (2 January 2027), both volumes of the Letters of Cortés.
const ON_BOOKS = 131;
const shelfOfSlug = slug => (PAPERS.includes(slug) ? 'papers' : ARTICLES.includes(slug) ? 'articles' : 'books');
test('shelf-on-every-row: every index row and book file stands on a shelf of the table, the row\'s the book\'s; all on Books today but the papers and the articles', () => {
  assert.equal(INDEX.books.length, ON_BOOKS + PAPERS.length + ARTICLES.length);
  assert.equal(BOOK_FILES.length, ON_BOOKS + PAPERS.length + ARTICLES.length);
  for (const r of INDEX.books) {
    assert.ok(M.SHELF_IDS.includes(r.shelf), `${r.slug}: shelf ${r.shelf}`);
    assert.deepEqual(Object.keys(r).slice(0, 3), ['slug', 'title', 'shelf'], `${r.slug}: the shelf after the title`);
    // the three ancient translations (the Edict, the Xunzi, the Salt and Iron) stay on Books until the Antiquity design
    assert.equal(r.shelf, shelfOfSlug(r.slug), `${r.slug}: on Books, a paper on Papers, an article on Articles`);
  }
  for (const f of BOOK_FILES) {
    const b = expandBook(JSON.parse(file(`bibliotheca/data/books/${f}`)));
    assert.equal(b.shelf, shelfOfSlug(b.slug), `${f}: on Books, a paper on Papers, an article on Articles`);
    assert.equal(INDEX.books.find(r => r.slug === b.slug).shelf, b.shelf, `${f}: its row's shelf`);
  }
  // the builders' rule: an entry's own shelf, else Books; a shelf the table does not list is refused
  assert.equal(shelfFor({ slug: 'x' }), 'books');
  assert.equal(shelfFor({ slug: 'x', shelf: 'papers' }), 'papers');
  assert.throws(() => shelfFor({ slug: 'x', shelf: 'pamphlets' }), /pamphlets/);
  // the translated books' contract refuses a book with no shelf, or one the table does not list
  const edict = book('diocletian-edict');
  const { chapters, ...head } = edict;
  const parts = edict.parts.chapters.map(n => read(`bibliotheca/data/parts/diocletian-edict/c${String(n).padStart(2, '0')}.json`));
  assert.doesNotThrow(() => translatedRecord({ head: structuredClone(head), chapters: structuredClone(chapters), parts: structuredClone(parts) }));
  assert.throws(() => translatedRecord({ head: { ...structuredClone(head), shelf: 'pamphlets' }, chapters: structuredClone(chapters), parts: structuredClone(parts) }), /shelf/);
  // the index row carries the book's shelf, and its context and positions when it has them
  const fixture = { slug: 'a-fixture', title: 'A Fixture', shelf: 'articles', author: { name: 'A. Writer' }, translator: null, work: { published: 1900 }, era: [1900, 1900],
    generated: '2026-12-05T00:00:00.000Z', context: CONTEXT, positions: POSITIONS, chapters: [{ n: 0, words: 2, paragraphs: [{ id: 'c00-p01', kind: 'para', text: 'Two words.', terms: [] }] }] };
  const row = indexEntry(fixture);
  assert.equal(row.shelf, 'articles');
  assert.deepEqual(row.context, CONTEXT);
  assert.deepEqual(row.positions, POSITIONS);
  assert.ok(!('context' in indexEntry({ ...fixture, context: undefined, positions: undefined })), 'none on a row whose book has none');
});

test('shelf-control: offered only for shelves that hold a text; the articles of 18 December 2026 offer the third', () => {
  assert.deepEqual(M.shelvesHeld(INDEX.books).map(s => s.id), ['books', 'articles', 'papers'], 'three shelves since the papers and the article of 18 December 2026: the control offers all three');
  assert.deepEqual(M.shelvesHeld(INDEX.books.filter(r => r.shelf !== 'articles')).map(s => s.id), ['books', 'papers'], 'without the article, two');
  assert.deepEqual(M.shelvesHeld([...INDEX.books.filter(r => r.shelf !== 'articles'), ARTICLE_ROW]).map(s => s.name), ['Augmented Books', 'Augmented Articles', 'Augmented Papers']);
  assert.deepEqual(M.shelvesHeld([ARTICLE_ROW, { slug: 'x', shelf: 'antiquity' }]).map(s => s.id), ['articles', 'antiquity'], 'in the table\'s order');
  assert.equal(M.shelfOf({}), 'books', 'a row with no shelf is on Books');
  assert.equal(M.shelfOf({ shelf: 'pamphlets' }), 'books', 'and so is one the table does not list');
  assert.equal(M.shelfById('papers').name, 'Augmented Papers');
});

/* ---------- (a) "Written by AI" ---------- */
test('marks-written (a): a paragraph by "ai" starts with the mark and its sentence; the book\'s own text and "rules" have none, and no shelf paragraph is by "ai"', () => {
  const p = { id: 'c00-p09', kind: 'note', text: 'A made-up note.', terms: [], by: 'ai', model: 'Claude', made: '2026-12-05', from: 'the work\'s Wikidata record', reviewedBy: 'none' };
  const sentence = 'Written for Vitruvian Manager by an AI model (Claude), from the work\'s Wikidata record; no person checked it.';
  assert.equal(M.writtenBy(p), sentence);
  const html = paragraphHtml(p);
  assert.match(html, /^<p class="para note" id="c00-p09" data-p="c00-p09"><button type="button" class="bk-mark bk-ai" data-authorship="ai" aria-expanded="false"/);
  assert.ok(html.includes('<span class="prp-kind">Written by AI</span></button> A made-up note.'));
  assert.ok(html.includes(`data-pop="${sentence.replace(/'/g, '&#39;')}"`));
  assert.equal(M.writtenBy({ ...p, reviewedBy: 'person', reviewer: { name: 'A. Reader', date: '2026-12-06' } }), 'Written for Vitruvian Manager by an AI model (Claude), from the work\'s Wikidata record; read before publication by A. Reader on 2026-12-06.');
  assert.equal(M.writtenBy({ ...p, from: undefined }), 'Written for Vitruvian Manager by an AI model (Claude); no person checked it.', 'no "from" where the record has none');
  for (const by of [undefined, 'rules']) assert.ok(!paragraphHtml({ ...p, by }).includes('bk-ai'), `by ${by}: no mark`);
  // what the data holds today: no paragraph of any book is by "ai", and only a paper's lines where a figure or a
  // quotation credited to another (or the authors' biographies) is not reproduced are by "rules" (paper.mjs, 18 December 2026)
  for (const f of BOOK_FILES) {
    const b = expandBook(JSON.parse(file(`bibliotheca/data/books/${f}`)));
    for (const c of b.chapters) for (const q of c.paragraphs) assert.ok(!('by' in q) || (b.shelf === 'papers' && q.by === 'rules' && /(is|are) not reproduced/.test(q.text)), `${q.id} of ${f}`);
  }
});

test('marks-home-line (a): the registry\'s Bibliotheca notes are marks.HOME_LINE, and renderSuite prints a suite\'s notes in "About this module"', () => {
  assert.deepEqual(SUITE.notes, [{ head: M.HOME_LINE_HEAD, text: M.HOME_LINE }]);
  const shell = file('shell.js');
  assert.match(shell, /<p><b>Pictures\.<\/b> \$\{creditLine\(\)\}<\/p>\$\{\(suite\.notes \|\| \[\]\)\.map\(n => `\n\s*<p><b>\$\{esc\(n\.head\)\}<\/b> \$\{esc\(n\.text\)\}<\/p>`\)\.join\(''\)\}/);
  for (const s of REGISTRY.suites.filter(x => x.notes)) assert.ok(s.notes.every(n => typeof n.head === 'string' && typeof n.text === 'string'), `${s.id}: notes`);
});

/* ---------- (c) the context mark ---------- */
test('marks-context-same-words (c): the popover\'s lines from a made-up row, the same at either end; its record checked; only the race-theory books carry one', () => {
  const left = { ...PRINCE_ROW, context: { kind: 'sensitive', decided: 'BI-32', lawChecked: null } };
  assert.deepEqual(M.contextLines(left), [M.CONTEXT_SENTENCE, 'Niccolò Machiavelli, 1532.']);
  const lines = M.contextLines(MARKED_ROW, { positionLine: 'Far left · VM’s own placement' });
  assert.deepEqual(lines, [M.CONTEXT_SENTENCE, 'Niccolò Machiavelli, 1532. Far left · VM’s own placement.', 'Classed as a made-up class by An Example Source.', M.RESTRICTED_LINE]);
  assert.equal(M.CONTEXT_SENTENCE, 'Bibliotheca carries this text as a source for study and comparison, not as an endorsement of it.');
  assert.ok(!M.contextLines({ ...MARKED_ROW, context: { ...CONTEXT, lawChecked: '2026-12-05' } }).includes(M.RESTRICTED_LINE), 'no legality line once the law is checked');
  assert.deepEqual(M.contextLines(PRINCE_ROW), [], 'a row with no context has no mark');
  // (25 December 2026) A record with facts: each sentence with the page it was read on, then who wrote them.
  const fact = { text: 'It did a made-up thing.', source: { name: 'An Example Source', url: 'https://example.org/a', read: '2026-12-25' } };
  const withFacts = { ...CONTEXT, facts: [fact] };
  assert.deepEqual(M.contextProblems(withFacts), []);
  assert.ok(M.contextProblems({ ...CONTEXT, facts: [] }).length && M.contextProblems({ ...CONTEXT, facts: [{ text: 'No source.' }] }).length, 'a fact names its page');
  const said = M.contextLines({ ...MARKED_ROW, context: withFacts });
  assert.ok(said.includes('It did a made-up thing (An Example Source).') && said.some(l => /by an AI model \(Claude\)/.test(l)), 'the fact, its source and the AI label');
  assert.deepEqual(M.contextProblems(CONTEXT), []);
  assert.ok(M.contextProblems({ ...CONTEXT, kind: 'warning' }).length);
  assert.ok(M.contextProblems({ ...CONTEXT, describedAs: { ...CONTEXT.describedAs, text: '"quoted"' } }).length, 'a class is never in quotation marks');
  assert.throws(() => marksOf({ slug: 'x', context: { kind: 'sensitive' } }), /decided/, 'the builder refuses a context record without its ledger id');
  // Step 8e, second batch (18 December 2026): the two race-theory books carry the context mark (BI-32), each with the
  // class a named source gives it; no other row carries one, and none an author's position.
  // Since the ready list's batch 1 (step 8, 23 December 2026), four of its six as well (marbury-v-madison and the Homestead
  // Act carry none), each with the class English Wikipedia's lead gives it.
  // And Democracy in America's first part (step 8, 24 December 2026), its chapter on the three races described in the
  // words of the chapter's own title, English Wikipedia's article giving it no class.
  // Step 8's card 7.1 (24 December 2026): both volumes of The Spirit of Laws, for its Books on climate and on slavery,
  // with the class English Wikipedia's article on the book gives its theory.
  const CLIMATE = 'a theory that climate and geography shape the spirit of a people and its laws';
  // Step 8's card 9.5 (25 December 2026): God and the State, in the words of English Wikipedia's article on it.
  const CONTEXTED = { 'spirit-of-laws-1': CLIMATE, 'spirit-of-laws-2': CLIMATE,
    'god-and-the-state': 'a criticism of Christianity and of technocracy from a materialist, anarchist and individualist perspective',
    'essay-on-the-principle-of-population': 'an argument for the gradual abolition of the poor laws',
    'democracy-in-america-1': 'the present and probable future condition of the three races which inhabit the territory of the United States',
    'moral-and-intellectual-diversity-of-races': 'an influential early example of scientific racism',
    'passing-of-the-great-race': 'scientific racism', 'rising-tide-of-color': 'racialist geopolitics',
    // Step 8's Batch 8 (25 December 2026): the class the Holocaust Museum gives the NSDAP's programme, and the words of English
    // Wikipedia's articles on Hind Swaraj and Der Judenstaat.
    'national-socialist-program': 'a program that combined ultranationalism, extreme antisemitism, critiques of capitalism and social policies',
    'hind-swaraj': 'a repudiation of European civilization',
    'the-jewish-state': 'one of the most important texts of modern Zionism',
    // Trotsky's My Life (26 December 2026), in the words of General Volkogonov as English Wikipedia's article quotes them.
    'my-life-trotsky': 'a work of remarkable self-analysis, as well as imaginative history',
    // Hobson's Imperialism (26 December 2026), in the words of English Wikipedia's article on the book.
    'imperialism-a-study': 'a politico-economic discourse about the negative financial, economic, and moral aspects of imperialism as a nationalistic business enterprise',
    // The Treaty of Sèvres (1 January 2027), in the words of English Wikipedia's article on the treaty.
    'treaty-of-sevres': 'a 1920 treaty signed between some of the Allies of World War I and the Ottoman Empire, but not ratified',
    // The Executive Summary of the Report of the Iraq Inquiry (1 January 2027), in the words of its own title page.
    'iraq-inquiry-executive-summary': 'Report of a Committee of Privy Counsellors',
    // The Slavery Abolition Act 1833 (1 January 2027), in the words of English Wikipedia’s article on the Act.
    'slavery-abolition-act-1833': 'an act of the Parliament of the United Kingdom which abolished slavery in the British Empire by way of compensated emancipation',
    // Ludendorff’s My War Memories (1 January 2027), both volumes, in the words of English Wikipedia’s article on its author.
    'my-war-memories-1': 'two volumes of detailed memoirs', 'my-war-memories-2': 'two volumes of detailed memoirs',
    // The Letters of Cortés (2 January 2027), both volumes, in the words of English Wikipedia’s article on the conquest.
    'letters-of-cortes-1': 'a series of letters to the Spanish monarch Charles V, giving a contemporary account of the conquest from his point of view, in which he justified his actions',
    'letters-of-cortes-2': 'a series of letters to the Spanish monarch Charles V, giving a contemporary account of the conquest from his point of view, in which he justified his actions',
    'brown-v-board-of-education': 'racial segregation in public schools', 'dred-scott-v-sandford': 'the denial of citizenship to Black Americans',
    'plessy-v-ferguson': 'racial segregation', 'dawes-act': 'the allotment of Native American tribal land' };
  for (const r of INDEX.books) {
    assert.ok(!('authorPosition' in r), `${r.slug}: no author's position today`);
    if (!(r.slug in CONTEXTED)) { assert.ok(!('context' in r), `${r.slug}: no context today`); continue; }
    assert.deepEqual(M.contextProblems(r.context), [], `${r.slug}: its context record is whole`);
    assert.equal(r.context.kind, 'sensitive'); assert.equal(r.context.decided, 'BI-32'); assert.equal(r.context.lawChecked, null);
    assert.equal(r.context.describedAs.text, CONTEXTED[r.slug], `${r.slug}: the class its source gives`);
  }
  assert.deepEqual(INDEX.books.filter(r => 'context' in r).map(r => r.slug), Object.keys(CONTEXTED), 'the books named, and no other');
  // The books that state a position, or the reason they have none: those added since 16 December 2026.
  const stated = INDEX.books.filter(r => 'positions' in r || 'positionNone' in r).map(r => [r.slug, r.positions?.map(p => `${p.value} · ${p.by}`).join('; ') ?? r.positionNone]);
  assert.deepEqual(stated, [
    ['leviathan', 'applies-none'],
    ['spirit-of-laws-1', 'applies-none'],
    ['spirit-of-laws-2', 'applies-none'],
    ['english-constitution', 'applies-none'],
    ['principles-of-political-economy-and-taxation', 'applies-none'],
    ['essay-on-the-principle-of-population', 'applies-none'],
    ['theory-of-moral-sentiments', 'applies-none'],
    ['protection-or-free-trade', 'applies-none'],
    ['importation-act-1846', 'applies-none'],
    ['personal-memoirs-of-u-s-grant-1', 'applies-none'],
    ['personal-memoirs-of-u-s-grant-2', 'applies-none'],
    ['on-liberty', 'Centre · vm-course'],
    ['second-treatise-of-government', 'applies-none'],
    ['discourses-on-livy', 'applies-none'],
    ['representative-government', 'applies-none'],
    ['democracy-in-america-1', 'applies-none'],
    ['democracy-in-america-2', 'applies-none'],
    ['old-regime-and-the-revolution', 'applies-none'],
    ['eighteenth-brumaire', 'applies-none'], ['british-expedition-to-the-crimea', 'applies-none'], ['eastern-question', 'applies-none'],
    ['what-is-property', 'Far left · vm-course'],
    ['reflections-on-the-revolution-in-france', 'Right · vm-course'],
    ['the-federalist', 'applies-none'],
    ['reflections-on-violence', 'applies-none'],
    ['influence-of-sea-power-upon-history', 'applies-none'],
    ['some-principles-of-maritime-strategy', 'applies-none'],
    ['autobiography-of-benjamin-franklin', 'applies-none'],
    ['democratic-ideals-and-reality', 'applies-none'],
    ['moral-and-intellectual-diversity-of-races', 'applies-none'],
    ['treaty-of-versailles', 'applies-none'],
    ['constitution-of-the-empire-of-japan', 'applies-none'],
    ['urban-ii-at-clermont', 'applies-none'],
    ['treaty-of-tordesillas', 'applies-none'],
    ['fourteen-points-address', 'applies-none'],
    ['emancipation-proclamation', 'applies-none'],
    ['bill-of-rights-1689', 'applies-none'],
    ['magna-carta', 'applies-none'],
    ['kellogg-briand-pact', 'applies-none'],
    ['ten-days-that-shook-the-world', 'applies-none'],
    ['servile-state', 'applies-none'],
    ['psychology-of-revolution', 'applies-none'],
    ['passing-of-the-great-race', 'applies-none'],
    ['rising-tide-of-color', 'applies-none'],
    ['long-telegram', 'applies-none'],
    ['four-freedoms', 'applies-none'],
    ['truman-doctrine', 'applies-none'],
    ['marshall-harvard-address', 'applies-none'],
    ['nsc-68', 'applies-none'],
    ['eisenhower-farewell', 'applies-none'],
    ['person-sitting-in-darkness', 'applies-none'],
    ['white-mans-burden', 'applies-none'],
    ['washington-farewell-address', 'applies-none'],
    ['common-sense', 'applies-none'],
    ['rights-of-man', 'applies-none'],
    ['gettysburg-and-second-inaugural', 'applies-none'],
    ['socialism-utopian-and-scientific', 'applies-none'],
    ['report-on-manufactures', 'applies-none'],
    ['geographical-pivot-of-history', 'applies-none'],
    ['balfour-declaration', 'applies-none'],
    ['zimmermann-telegram', 'applies-none'],
    ['national-socialist-program', 'applies-none'],
    ['decree-of-peace', 'applies-none'],
    ['comintern-theses-and-statutes', 'applies-none'],
    ['hind-swaraj', 'applies-none'],
    ['the-jewish-state', 'applies-none'],
    ['memoirs-of-a-chinese-revolutionary', 'applies-none'],
    ['my-life-trotsky', 'applies-none'],
    ['imperialism-a-study', 'applies-none'],
    ['bismarck-the-man-and-the-statesman-1', 'applies-none'],
    ['bismarck-the-man-and-the-statesman-2', 'applies-none'],
    ['parliament-act-1911', 'applies-none'],
    ['treaty-of-neuilly', 'applies-none'],
    ['treaty-of-sevres', 'applies-none'],
    ['iraq-inquiry-executive-summary', 'applies-none'],
    ['the-peoples-charter', 'applies-none'],
    ['edict-of-nantes', 'applies-none'],
    ['slavery-abolition-act-1833', 'applies-none'],
    ['representation-of-the-people-act-1832', 'applies-none'],
    ['code-napoleon', 'applies-none'],
    ['my-war-memories-1', 'applies-none'],
    ['my-war-memories-2', 'applies-none'],
    ['letters-of-cortes-1', 'applies-none'],
    ['letters-of-cortes-2', 'applies-none'],
    ['free-trade', 'applies-none'],
    ['j-accuse', 'applies-none'],
    ['junius-pamphlet', 'applies-none'],
    ['declaration-of-independence', 'applies-none'],
    ['constitution-of-the-united-states', 'applies-none'],
    ['proclamation-of-the-irish-republic', 'applies-none'],
    ['anglo-irish-treaty', 'applies-none'],
    ['treaty-of-paris-1783', 'applies-none'],
    ['declaration-of-sentiments', 'applies-none'],
    ['treaty-of-waitangi', 'applies-none'],
    ['marbury-v-madison', 'applies-none'],
    ['brown-v-board-of-education', 'applies-none'],
    ['dred-scott-v-sandford', 'applies-none'],
    ['plessy-v-ferguson', 'applies-none'],
    ['homestead-act', 'applies-none'],
    ['dawes-act', 'applies-none'],
    ['treaty-of-nanking', 'applies-none'],
    ['potsdam-protocol', 'applies-none'],
    ['yalta-agreements', 'applies-none'],
    ['atlantic-charter', 'applies-none'],
    ['kennedy-inaugural-address', 'applies-none'],
    ['reagan-brandenburg-gate', 'applies-none'],
    ['in-defence-of-new-wars', 'applies-none'],
    ['regimes-of-the-world', 'applies-none'],
    ['global-polycrisis', 'applies-none'],
    ['illiberal-turn-or-swerve', 'applies-none'],
    ['global-nationalism-covid-19', 'applies-none'],
    ['renewable-energy-and-geopolitics', 'applies-none'],
    ['theory-of-migration', 'applies-none'],
    ['contact-hypothesis-re-evaluated', 'applies-none'],
    ['national-energy-transitions', 'applies-none'],
    ['technology-sovereignty', 'applies-none'],
  ]);
});

/* ---------- (d) positions ---------- */
test('marks-position-sourced (d): each position with its year and source, or VM\'s course note; both when sources differ, disputed past a step', () => {
  const opts = { courseNote: POSITION_NOTE, disputedWords: WORDING.flag.DISPUTED };
  const v = M.positionsView(POSITIONS, null, opts);
  assert.deepEqual(v.chips, ['Left (centre-left) · 1600 · An Example Source', 'Far right · 1900 · Another Example Source']);
  assert.equal(v.change, 'At the time of writing (1600): Left (An Example Source). Later (1900): Far right (Another Example Source).');
  assert.equal(v.disputed, 'the sources disagree', 'more than a step apart: sources.js\'s DISPUTED words');
  assert.equal(M.positionsView([POSITIONS[0], { ...POSITIONS[1], value: 'Centre' }], null, opts).disputed, '', 'a step apart: both shown, not called disputed');
  assert.deepEqual(M.positionsView(AUTHOR_POSITION, null, opts).chips, [`Far left · ${POSITION_NOTE}`]);
  assert.equal(M.positionsView([], null, opts).blank, 'Not placed by any source yet');
  assert.equal(M.positionsView([], 'applies-none', opts).blank, 'No position applies');
  assert.deepEqual(M.positionProblems(POSITIONS), []);
  assert.deepEqual(M.positionProblems(AUTHOR_POSITION), []);
  assert.ok(M.positionProblems([{ value: 'Left', by: 'ai' }]).length, 'no position is made by an AI model');
  assert.ok(M.positionProblems([{ value: 'Left', by: 'source', when: 'writing', year: 1600, source: { name: 'x' } }]).length, 'a sourced position names its address and the day read');
  assert.ok(M.positionProblems([{ value: 'Centre-left', by: 'vm-course', source: null }]).length, 'one of the five');
});

/* ---------- the left-overs and the public-domain wording ---------- */
test('public-domain wording: the registry and the page call the original texts public domain, never every book', () => {
  for (const t of [SUITE.summary, SUITE.description, READER.description]) {
    assert.ok(!/public-domain (books|classics)/i.test(t), t);
    assert.ok(t.includes(M.ORIGINAL_TEXTS_PD), t);
  }
  assert.ok(!/public-domain (books|classics)/i.test(file('bibliotheca/neo/index.html')));
  assert.ok(!/public-domain (books|classics)/i.test(file('README.md')));
});

test('rights line: the original named by its short language name, from the book\'s own record', () => {
  for (const slug of ['xunzi-four-chapters', 'salt-and-iron-1', 'zhenla-fengtu-ji']) {
    const b = book(slug);
    assert.deepEqual(b.language.original.map(l => l.short), ['Classical Chinese']);
    assert.ok(M.rightsOriginal(M.shortNames(b.language.original), b.rights).startsWith('The Classical Chinese text and its edition: '), slug);
  }
  assert.ok(M.rightsOriginal(M.shortNames(book('diocletian-edict').language.original), {}).startsWith('The Latin and Greek text and its edition: '), 'a name with nothing to shorten stays');
  // (Politik als Beruf, 23 December 2026: "German, in the spelling and punctuation of the 1919 print" is shortened to German)
  assert.ok(M.rightsOriginal(M.shortNames(book('weber-politik-als-beruf').language.original), book('weber-politik-als-beruf').rights).startsWith('The German text and its edition: '), 'Politik als Beruf');
  assert.deepEqual(shortName('Classical Chinese, traditional characters, unpunctuated as printed'), { short: 'Classical Chinese' });
  assert.deepEqual(shortName('Persian'), {}, 'no short name where the name is short');
  assert.match(file('bibliotheca/neo/app.js'), /const names = shortNames\(b\.language\?\.original\);/);
});

test('the manuscript key: its doubt entry promises no note it may not have', () => {
  assert.ok(M.KEY_MANUSCRIPT.text.startsWith('⟨?⟩ marks a doubtful reading, which a note on the page may explain; '));
  assert.ok(!/as read in the note/.test(M.KEY_MANUSCRIPT.text));
});

test('the chapter landing: the text starts below the head\'s shadow (styles.css)', () => {
  const css = file('bibliotheca/neo/styles.css');
  const pad = /\.nc-text \{ padding-top: (\d+)px; \}/.exec(css), shadow = /\.nc-head::after \{[^}]*height: (\d+)px;[^}]*margin-bottom: -(\d+)px;/.exec(css);
  assert.ok(pad && shadow, 'both rules found');
  assert.ok(+pad[1] >= +shadow[2], `the text's top padding (${pad[1]} px) clears the shadow laid over it (${shadow[2]} px)`);
});

/* ---------- the page (a browser) ---------- */
const BASE = (process.env.JDPI_URL || '').replace(/\/$/, '');
const PAGE = BASE ? pageTest : { skip: 'set JDPI_URL to test the page (node tests/tools/run.mjs e2e tests/bibliotheca-shelves.test.mjs)' };
const DESKTOP = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };
const local = u => /^(127\.0\.0\.1|localhost|\[::1\])$/.test(new URL(u).hostname) || !/^https?:/.test(u);
const STILL_JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
/** The reader in a fresh context: requests to other hosts refused (the fonts' stylesheet answered empty), and the
    shelf (index.json) and any book given in `books` answered with the made-up versions. */
async function open(browser, hash, { viewport = DESKTOP, rows = null, books = {}, hasTouch = false } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch });
  const elsewhere = [];
  await ctx.route(r => !local(r.href), route => {
    const u = new URL(route.request().url());
    if (u.hostname === 'fonts.googleapis.com') return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    // The books' stills (BI-10): a front picture or a chapter band asks Wikimedia or the manuscript's picture service
    // for an image; it is answered here with a tiny JPEG, so the test never depends on either answering.
    if (route.request().resourceType() === 'image' && (u.hostname === 'upload.wikimedia.org' || u.hostname === 'iiif.archive.org')) return route.fulfill({ status: 200, contentType: 'image/jpeg', body: STILL_JPEG });
    elsewhere.push(u.href);
    return route.abort();
  });
  if (rows) await ctx.route('**/bibliotheca/data/index.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ generated: INDEX.generated, books: rows }) }));
  for (const [slug, b] of Object.entries(books)) await ctx.route(`**/bibliotheca/data/books/${slug}.json`, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  await page.goto(`${BASE}/bibliotheca/neo/${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#text p.para', { timeout: 30000 });
  return { ctx, page, errors, elsewhere };
}
async function done(o) {
  assert.deepEqual(o.elsewhere, [], 'no request left the computer');
  assert.deepEqual(o.errors, []);
  await o.ctx.close();
}

// Three shelves since 18 December 2026 (Books, Articles and Papers, content order steps 8c and 8d): the shelf control is
// shown, and the Articles shelf holds its two texts, Twain's article first and Kipling's poem.
test('page: three shelves today, Books, Articles and Papers, behind the shelf control, the page named for the shelf of the text open; choosing Articles opens its first text, and a made-up "antiquity" row offers a fourth shelf', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  const cap = s => s[0].toUpperCase() + s.slice(1);
  try {
    let o = await open(browser, '#book=the-prince');
    const one = await o.page.evaluate(() => ({ pick: document.querySelector('#shelf-pick').hidden, h1: document.querySelector('h1').textContent, label: document.querySelector('#shelf-label').textContent,
      eyebrow: document.querySelector('.prp-eyebrow').textContent.replace(/\s+/g, ' ').trim(), n: document.querySelectorAll('#shelf option').length, title: document.title, meta: document.querySelector('#meta').textContent,
      shelves: [...document.querySelectorAll('#shelf-kind option')].map(x => x.textContent) }));
    assert.deepEqual([one.pick, one.h1, one.label, one.eyebrow, one.n], [false, 'Augmented Books', 'Book', 'Bibliotheca · Augmented Books', ON_BOOKS]);
    assert.deepEqual(one.shelves, ['Augmented Books', 'Augmented Articles', 'Augmented Papers']);
    assert.match(one.title, /^The Prince\b.* · Augmented Books · Bibliotheca · VM$/); // the page opens past the front matter, at the Dedication
    assert.match(one.meta, new RegExp(`^${ON_BOOKS} books on the shelf`));
    await o.page.selectOption('#shelf-kind', 'papers');
    await o.page.waitForFunction(() => document.querySelector('h1').textContent === 'Augmented Papers');
    const pap = await o.page.evaluate(() => ({ label: document.querySelector('#shelf-label').textContent, options: [...document.querySelectorAll('#shelf option')].map(x => x.value).sort(),
      meta: document.querySelector('#meta').textContent, title: document.title }));
    assert.deepEqual([pap.label, pap.options], ['Paper', [...PAPERS].sort()]);
    assert.match(pap.meta, new RegExp(`^${PAPERS.length} papers on the shelf`));
    assert.match(pap.meta, /open licence \(CC BY\)/);
    assert.match(pap.title, /· Augmented Papers · Bibliotheca · VM$/);
    // the Articles shelf: its two texts, Twain's first
    await o.page.selectOption('#shelf-kind', 'articles');
    await o.page.waitForFunction(() => document.querySelector('h1').textContent === 'Augmented Articles' && document.querySelector('#book-title').textContent === 'To the Person Sitting in Darkness');
    const art = await o.page.evaluate(() => ({ hash: location.hash, label: document.querySelector('#shelf-label').textContent, options: [...document.querySelectorAll('#shelf option')].map(x => x.value),
      title: document.title, meta: document.querySelector('#meta').textContent, line: document.querySelector('#shelf-line').textContent }));
    assert.match(art.hash, /book=person-sitting-in-darkness/);
    assert.deepEqual([art.label, art.options, art.line], ['Article', ARTICLES, M.shelfById('articles').line]);
    assert.match(art.title, /· Augmented Articles · Bibliotheca · VM$/);
    assert.match(art.meta, new RegExp(`^${ARTICLES.length} articles on the shelf`));
    assert.ok(!/Rights/.test(art.meta), 'the rights clause is Books\' own finding: the article\'s rights are on its own page');
    // and back by the address: a text on Books gives the page Books' name again
    await o.page.evaluate(() => { location.hash = '#book=on-war'; });
    await o.page.waitForFunction(() => document.querySelector('h1').textContent === 'Augmented Books' && document.querySelector('#shelf-kind').value === 'books');
    await done(o);

    // a made-up row on the Antiquity shelf (the Prince under another slug, title and shelf; no such text exists)
    const row = { ...PRINCE_ROW, slug: 'a-made-up-ancient-text', title: 'A Made-up Ancient Text', shelf: 'antiquity' };
    const ancient = { ...book('the-prince'), slug: row.slug, title: row.title, shelf: 'antiquity' };
    o = await open(browser, '#book=the-prince', { rows: [...INDEX.books, row], books: { [row.slug]: ancient } });
    const two = await o.page.evaluate(() => ({ pick: document.querySelector('#shelf-pick').hidden, shelves: [...document.querySelectorAll('#shelf-kind option')].map(x => x.textContent),
      value: document.querySelector('#shelf-kind').value, n: document.querySelectorAll('#shelf option').length, name: document.querySelector('#shelf-kind').labels[0].textContent }));
    assert.deepEqual(two, { pick: false, shelves: ['Augmented Books', 'Augmented Articles', 'Augmented Papers', 'Augmented Antiquity'], value: 'books', n: ON_BOOKS, name: 'Shelf' });
    await o.page.selectOption('#shelf-kind', 'antiquity');
    await o.page.waitForFunction(() => document.querySelector('#book-title').textContent === 'A Made-up Ancient Text');
    const anc = await o.page.evaluate(() => ({ hash: location.hash, h1: document.querySelector('h1').textContent, label: document.querySelector('#shelf-label').textContent,
      options: [...document.querySelectorAll('#shelf option')].map(x => x.value), title: document.title, meta: document.querySelector('#meta').textContent }));
    assert.match(anc.hash, /book=a-made-up-ancient-text/);
    assert.deepEqual([anc.h1, anc.label, anc.options], ['Augmented Antiquity', cap(M.shelfById('antiquity').one), ['a-made-up-ancient-text']]);
    assert.match(anc.title, /· Augmented Antiquity · Bibliotheca · VM$/);
    assert.match(anc.meta, new RegExp(`^1 ${M.shelfById('antiquity').one} on the shelf`));
    await done(o);
  } finally { await browser.close(); }
});

test('page: the context mark "!" and the positions of a made-up row; the popover opens on hover, focus, click, Enter and a tap, and closes with Escape (marks-context-accessible)', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    // today's shelf: no mark and no positions
    let o = await open(browser, '#book=the-prince');
    assert.deepEqual(await o.page.evaluate(() => [document.querySelector('#book-context').hidden, document.querySelector('#book-pos').hidden]), [true, true]);
    await done(o);

    const rows = INDEX.books.map(r => (r.slug === 'the-prince' ? MARKED_ROW : r));
    o = await open(browser, '#book=the-prince', { rows });
    const { page } = o;
    await page.waitForFunction(() => !document.querySelector('#book-context').hidden && !document.querySelector('#book-pos').hidden);
    const mark = page.locator('#book-context');
    assert.equal(await mark.getAttribute('aria-label'), 'Context note');
    assert.equal(await mark.getAttribute('aria-expanded'), 'false');
    const pos = await page.textContent('#book-pos');
    assert.ok(pos.includes('Left (centre-left) · 1600 · An Example Source') && pos.includes('Far right · 1900 · Another Example Source'), pos);
    assert.ok(pos.includes('the sources disagree') && pos.includes('At the time of writing (1600)') && pos.includes(`Far left · ${POSITION_NOTE}`), pos);
    const popText = () => page.evaluate(() => (document.querySelector('#mark-pop').hidden ? null : [...document.querySelectorAll('#mark-pop p')].map(p => p.textContent)));
    const shut = async () => { await page.keyboard.press('Escape'); assert.equal(await popText(), null, 'Escape closes it'); assert.equal(await mark.getAttribute('aria-expanded'), 'false'); };
    // hover, and it stays open while the pointer moves onto the popover
    await mark.hover();
    const lines = await popText();
    assert.equal(lines[0], M.CONTEXT_SENTENCE);
    assert.ok(lines.includes(M.RESTRICTED_LINE) && lines.includes('Classed as a made-up class by An Example Source.'), JSON.stringify(lines));
    assert.equal(await mark.getAttribute('aria-expanded'), 'true');
    await page.locator('#mark-pop').hover();
    await page.waitForTimeout(500);
    assert.ok(await popText(), 'the popover stays open under the pointer (WCAG 1.4.13)');
    await shut();
    await page.mouse.move(5, 5);
    // focus (the keyboard), then Enter after Escape
    await mark.focus();
    assert.ok(await popText(), 'focus opens it');
    await shut();
    await page.keyboard.press('Enter');
    assert.ok(await popText(), 'Enter opens it');
    await shut();
    await page.keyboard.press('Space');
    assert.ok(await popText(), 'Space opens it');
    await shut();
    await page.evaluate(() => document.activeElement?.blur());
    await mark.click();
    assert.ok(await popText(), 'a click opens it');
    await page.mouse.click(5, 400);
    assert.equal(await popText(), null, 'a click elsewhere closes it');
    // print writes the lines inline after the title
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#book-context-print')).display), 'block');
    assert.ok((await page.textContent('#book-context-print')).startsWith(M.CONTEXT_SENTENCE));
    await page.emulateMedia({ media: 'screen' });
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#book-context-print')).display), 'none', 'not on screen');
    await done(o);

    // a tap on a phone
    o = await open(browser, '#book=the-prince', { rows, viewport: PHONE, hasTouch: true });
    await o.page.waitForFunction(() => !document.querySelector('#book-context').hidden);
    await o.page.tap('#book-context');
    assert.ok(await o.page.evaluate(() => !document.querySelector('#mark-pop').hidden), 'a tap opens it');
    const box = await o.page.evaluate(() => { const r = document.querySelector('#mark-pop').getBoundingClientRect(); return [r.left, r.right, innerWidth]; });
    assert.ok(box[0] >= 0 && box[1] <= box[2], `inside the screen: ${box}`);
    await o.page.tap('#book-context');
    assert.ok(await o.page.evaluate(() => document.querySelector('#mark-pop').hidden), 'a second tap closes it');
    await o.page.tap('#book-context');
    assert.ok(await o.page.evaluate(() => !document.querySelector('#mark-pop').hidden), 'a third tap opens it again');
    await done(o);
  } finally { await browser.close(); }
});

test('page: a made-up paragraph by "ai" starts with "Written by AI", whose popover gives its sentence', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const b = book('the-prince');
    const p = b.chapters[1].paragraphs[0];
    Object.assign(p, { by: 'ai', model: 'Claude', made: '2026-12-05', reviewedBy: 'none' });
    const o = await open(browser, '#book=the-prince&ch=1', { books: { 'the-prince': b } });
    const chip = o.page.locator(`#${p.id} .bk-ai`);
    assert.equal(await chip.textContent(), 'Written by AI');
    assert.equal(await chip.getAttribute('aria-label'), 'Written by AI. Written for Vitruvian Manager by an AI model (Claude); no person checked it.');
    await chip.hover();
    assert.deepEqual(await o.page.evaluate(() => [...document.querySelectorAll('#mark-pop p')].map(x => x.textContent)), ['Written for Vitruvian Manager by an AI model (Claude); no person checked it.']);
    assert.equal(await o.page.locator(`#text .bk-ai`).count(), 1, 'only that paragraph');
    await done(o);
  } finally { await browser.close(); }
});

test('page: a chapter opened from its address lands with its first paragraph below the head\'s shadow, on a phone and a desktop', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const viewport of [PHONE, DESKTOP]) {
      const o = await open(browser, '#book=the-prince&ch=3', { viewport });
      await o.page.evaluate(() => document.fonts.ready);
      await o.page.waitForTimeout(800);
      const m = await o.page.evaluate(() => ({ head: document.querySelector('#head').getBoundingClientRect().bottom, first: document.querySelector('#text p.para').getBoundingClientRect().top, id: document.querySelector('#text p.para').id }));
      assert.equal(m.id, 'c03-p01');
      assert.ok(m.first >= m.head - 0.5, `${viewport.width}px: the first paragraph (${m.first}) starts below the head and its shadow (${m.head})`);
      assert.ok(m.first - m.head < 24, `${viewport.width}px: and close under it (${m.first - m.head} px)`);
      await done(o);
    }
  } finally { await browser.close(); }
});

test('page: the Bibliotheca module\'s "About this module" ends with the home line', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  const ctx = await browser.newContext({ viewport: DESKTOP });
  try {
    await ctx.route(r => !local(r.href), route => route.abort());
    const page = await ctx.newPage();
    await page.goto(`${BASE}/#/bibliotheca`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.about .prp-panel-body p');
    const paras = await page.$$eval('.about .prp-panel-body p', ps => ps.map(p => p.textContent));
    assert.equal(paras.at(-1), `${M.HOME_LINE_HEAD} ${M.HOME_LINE}`);
    assert.ok(paras.at(-2).startsWith('Pictures.'));
  } finally { await ctx.close(); await browser.close(); }
});
