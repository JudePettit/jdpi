// The books Claude translated for Vitruvian Manager (bibliotheca/scripts/translated.mjs; order step 4, the marks design
// of 4 December 2026), as built by bibliotheca/scripts/build-translated.mjs: the data contract of the served books
// (bibliotheca/data/books/<slug>.json and parts/<slug>/cNN.json; build-book.mjs's header comment and translatedRecord),
// their refs, gaps, signs and brackets, no claim, their notes whole (the owner's decision of 5 December 2026: nothing
// is cut from the notes; the quotations are listed in QUOTES.txt beside the source, never cut), their parts and
// pictures; that the Xunzi and the Salt and Iron are on the shelf (the owner's decision of 5 December 2026: the hold is
// dropped and their English is offered under CC BY-SA 4.0); the held-book guard of the writer; and the lines of the
// Master Index and llms.txt that say the English is by AI (marks-served: they fail until the main session's landing
// rebuilds the lake and the catalogue). Pure: no server, no network. The checks against the books' sources and their
// lists run only where vm-translations is (outside the repository); elsewhere each says it is skipped, and why.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import { BOOKS, INDEX, ROOT, MAX_BYTES, checkTranslated, bookJson, ENGLISH_LICENCE } from '../bibliotheca/scripts/shelf.mjs';
import { expandBook } from '../bibliotheca/lib/terms.js';
import { TRANSLATED, servedTranslated, heldOut, sourceBook, insideRepo, VM_TRANSLATIONS } from '../bibliotheca/scripts/translated.mjs';
import { translatedRecord, T_KINDS } from '../bibliotheca/scripts/build-book.mjs';
import { PARTS, FORMAT, ID_RE, EDICT_CITATION, FS_CITATION, haystack, tableStrings, restoreItem, partJson, writeTranslated, listFiles, servedWorkingRefs, workingRefs, workingRefsDeep, readerText, PAGE_FIELDS, PICTURE_PAGE, quotedSpans, foundIn, quoteList, apparatusStrings, NOT_MATCHED } from '../bibliotheca/scripts/build-translated.mjs';
import { parseSigns, scriptRuns, pictureUrls, catalogueTranslated, LAKE_AI, MARK_KINDS } from '../bibliotheca/lib/marks.js';
import { bibliotheca as lakeBibliotheca } from '../lake/scripts/adapters.mjs';

const read = p => JSON.parse(readFileSync(p, 'utf8'));
const pad2 = n => String(n).padStart(2, '0');
const EDICT = 'diocletian-edict', STARS = 'suwar-al-kawakib-columbia-ms-or-442';
// No book is held today (the owner's decision of 5 December 2026 dropped the hold on the Chinese books); the writer's
// guard for a held book stays, and is tested below on an entry made held for the test.
const held = TRANSLATED.filter(t => !t.served);
const DECIDED = '2026-12-05';
const CHINESE = ['xunzi', 'salt-and-iron'];
// the four of 23 December 2026 (BI-36): Weber's two lectures (German Wikisource, proofread), the Zhenla fengtu ji (Chinese
// Wikisource) and the Sousa Santos paper (the publisher's web text, on the Papers shelf, used under CC BY 4.0); their English
// under CC BY-SA 4.0, the paper's under CC BY 4.0, decided that day under the owner's delegation
const BI36 = ['weber-politik-als-beruf', 'weber-wissenschaft-als-beruf', 'zhenla-fengtu-ji', 'sousa-santos-paper'];
const WEBER = BI36.slice(0, 2), PAPER = 'sousa-santos-paper', DECIDED_BI36 = '2026-12-23';

// A built book with its parts: the served ones from bibliotheca/data, the held ones from their built folders.
function load(t) {
  const dir = t.served ? join(ROOT, 'bibliotheca', 'data') : heldOut(t);
  const file = t.served ? join(BOOKS, `${t.slug}.json`) : join(dir, `${t.slug}.json`);
  const book = expandBook(read(file)); // its terms in the full form (bibliotheca/lib/terms.js)
  const parts = book.parts.chapters.map(n => {
    const f = join(t.served ? PARTS : join(dir, 'parts'), t.slug, `c${pad2(n)}.json`);
    return { file: f, part: read(f) };
  });
  return { t, file, book, parts: parts.map(p => p.part), partFiles: parts.map(p => p.file) };
}
const served = servedTranslated().map(load);
const all = served;
const byFrom = from => all.find(x => x.t.from === from);
const edict = byFrom('diocletian-edict'), stars = byFrom('fixed-stars');
const paras = book => book.chapters.flatMap(c => c.paragraphs);
const scopeOf = x => (x.t.from === 'fixed-stars' ? 'manuscript' : 'plain');
// The Fixed Stars' source, read only where it is (to compare a gap's text or a leaf with it).
const starsSource = existsSync(sourceBook(stars.t)) ? read(sourceBook(stars.t)) : null;

// ---- contract (1.2–1.5)
const HEAD = ['format', 'slug', 'title', 'shelf', 'context', 'positions', 'positionNone', 'titleOriginal', 'titleEnglishFull', 'titleTransliteration', 'author', 'attribution', 'translator', 'sourceTranslator', 'editors', 'work', 'era', 'eraSource', 'dateText', 'language', 'original', 'edition', 'apparatus', 'selection', 'marksUsed', 'brackets', 'refScheme', 'rights', 'pictures', 'manuscript', 'speakers', 'intro', 'introSources', 'originalKey', 'labelFacts', 'labelCheck', 'counts', 'parts', 'generated', 'chapters'];
// context, positions and positionNone (the marks design (c) and (d), order step 5) are on none of the four
const HEAD_ONLY = { context: [], positions: [], positionNone: [], titleEnglishFull: ['diocletian-edict'], titleTransliteration: ['fixed-stars'], sourceTranslator: ['fixed-stars'], pictures: ['fixed-stars'], manuscript: ['fixed-stars'], speakers: ['salt-and-iron'], originalKey: ['diocletian-edict'] };
const PARA = ['id', 'kind', 'text', 'terms', 'ref', 'speaker', 'page', 'seg', 'lines', 'pointerFirst', 'cause'];
const PAGE = ['n', 'seg', 'leafLabel', 'leafMark', 'canvas', 'persian', 'table', 'picture', 'margins', 'catchword', 'notes', 'repeatOf', 'intruded', 'joinsNext', 'joinsPrevious', 'overlapNote', 'overlapTable', 'lines', 'part'];
const inOrder = (keys, order) => keys.every((k, i) => order.includes(k) && (!i || order.indexOf(keys[i - 1]) < order.indexOf(k)));
test('contract: every field of the translated-book shape, in its order, and no other (the four served books)', () => {
  for (const { t, book, parts } of all) {
    const { chapters, ...head } = book;
    const rebuilt = translatedRecord({ head: structuredClone(head), chapters: structuredClone(chapters), parts: structuredClone(parts) });
    assert.equal(JSON.stringify(rebuilt.book), JSON.stringify(book), `${t.slug}: the book is the shape translatedRecord makes, field for field`);
    assert.equal(JSON.stringify(rebuilt.parts), JSON.stringify(parts), `${t.slug}: the parts likewise`);
    assert.deepEqual(Object.keys(book), HEAD.filter(k => !HEAD_ONLY[k] || HEAD_ONLY[k].includes(t.from)), `${t.slug}: the head's fields`);
    assert.equal(book.format, FORMAT);
    assert.equal(book.slug, t.slug);
    // every book stands on a shelf (step 5, BI-32); the ancient translations stay on Books until the Antiquity design
    // (the Sousa Santos paper stands on Papers, as its record says: BI-36)
    assert.equal(book.shelf, t.from === PAPER ? 'papers' : 'books', `${t.slug}: shelf`);
    assert.equal(book.attribution, null);
    assert.deepEqual(book.translator, { name: 'Claude', kind: 'ai', model: 'Claude', died: null, made: book.translator.made, reviewedBy: 'ai' });
    assert.match(book.translator.made, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(book.author && typeof book.author === 'object' && 'qid' in book.author, `${t.slug}: the author is an object with a qid field (kino reads .author.qid)`);
    assert.ok(typeof book.eraSource === 'string' && book.eraSource.trim(), `${t.slug}: eraSource`);
    assert.equal(book.language.english, 'en-GB');
    assert.deepEqual(book.marksUsed, MARK_KINDS.filter(k => book.marksUsed.includes(k)));
    // the English's own licence: the one the owner decided for the Chinese books (5 December 2026), none for the others
    if (CHINESE.includes(t.from)) assert.deepEqual(book.rights.english, { licence: 'CC BY-SA 4.0', url: ENGLISH_LICENCE.url, decided: DECIDED }, `${t.slug}: rights.english`);
    else if (t.from === PAPER) assert.deepEqual(book.rights.english, { licence: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', decided: DECIDED_BI36 }, `${t.slug}: rights.english`);
    else if (BI36.includes(t.from)) assert.deepEqual(book.rights.english, { licence: 'CC BY-SA 4.0', url: ENGLISH_LICENCE.url, decided: DECIDED_BI36 }, `${t.slug}: rights.english`);
    else assert.equal(book.rights.english, null, `${t.slug}: rights.english`);
    // nothing is cut from the notes since 5 December 2026, so no count of redactions is served
    assert.ok(Number.isInteger(book.counts.paragraphs) && !('redactions' in book.counts) && book.counts.signs.english, `${t.slug}: counts`);
    assert.deepEqual(book.parts, { dir: `parts/${t.slug}/`, chapters: book.chapters.map(c => c.n) });
    assert.match(book.generated, /^\d{4}-\d{2}-\d{2}T/);
    for (const c of book.chapters) {
      // (no original title where the heading is Vitruvian Manager's: the Weber lectures' parts, the paper's first two)
      const vmHeading = t.from === 'fixed-stars' || WEBER.includes(t.from) || (t.from === PAPER && c.n < 2);
      assert.deepEqual(Object.keys(c), ['n', 'key', 'heading', 'title', ...(vmHeading ? [] : ['titleOriginal']), 'lang', 'words', ...(t.from === 'fixed-stars' ? ['pages'] : []), 'paragraphs'], `${t.slug} chapter ${c.n}`);
      for (const p of c.paragraphs) {
        assert.ok(inOrder(Object.keys(p), PARA) && ['id', 'kind', 'text', 'terms', 'ref'].every(k => k in p), `${p.id}: its fields ${Object.keys(p)}`);
        assert.ok(T_KINDS.includes(p.kind), `${p.id}: kind ${p.kind}`);
        // (the paper's author's notes, cNN-nNN, and its references, c13-rNNN, are set as notes: BI-36)
        if (t.from === PAPER) assert.ok(p.kind === 'para' ? /^c\d{2}-p\d{2}$/.test(p.id) : p.kind === 'note' && /^c\d{2}-(n\d{2}|r\d{3})$/.test(p.id), `${p.id}: the paper's text, or its notes and references set as notes`);
        else if (t.from !== 'fixed-stars') assert.equal(p.kind, 'para', `${p.id}: only the Fixed Stars has rows, notes and gaps`);
        else assert.ok('page' in p && 'seg' in p, `${p.id}: page and seg`);
      }
    }
    for (const p of parts) {
      assert.ok(inOrder(Object.keys(p), ['slug', 'chapter', 'lang', 'dir', 'marks', 'originals', 'notes', 'extras', 'glossary', 'voices', 'source', 'pages']), `${t.slug} part ${p.chapter}: ${Object.keys(p)}`);
      assert.ok(!('translatorNote' in p) && !('review' in p));
      for (const pg of p.pages || []) assert.ok(inOrder(Object.keys(pg), PAGE), `${t.slug} part ${p.chapter} image ${pg.n}: ${Object.keys(pg)}`);
    }
  }
  const e = edict.book, s = stars.book;
  assert.deepEqual([e.author.role, e.author.born, e.author.died, e.era, e.dateText, e.work.published], ['issuer', null, null, [301, 301], '301', 301]);
  assert.deepEqual(e.language.original, [{ name: 'Latin', code: 'la' }, { name: 'Greek', code: 'grc' }]);
  assert.equal(e.language.scholarOf, 'Latin or Greek');
  assert.deepEqual(e.original, { madeBy: 'ai-transcription', marks: 'editor', checked: 'no person has compared them with the print' });
  assert.equal(e.edition.citation, EDICT_CITATION);
  assert.equal(e.edition.published, 1893);
  assert.deepEqual(e.apparatus, ['introduction', 'notes']);
  assert.equal(e.selection.text, 'the titles and preamble, chapter 7, and chapter 17, lines 1 to 5');
  assert.deepEqual(e.brackets, { kind: 'editor-conjecture', by: 'Mommsen', scope: 'chapter 7' });
  assert.deepEqual(e.editors.map(x => [x.died, typeof x.diedSource]), [[1903, 'string']]);
  assert.deepEqual(e.counts.source, { doubtMarks: 27, gapMarks: 7 });
  assert.equal(e.originalKey.editor, 'Mommsen');
  assert.deepEqual(e.chapters.map(c => c.n), [0, 7, 17]);
  assert.deepEqual(edict.parts.map(p => [p.chapter, p.dir, p.marks]), [[0, 'ltr', 'editor'], [7, 'ltr', 'editor'], [17, 'ltr', 'editor']]);
  assert.deepEqual(e.translator.made, '2026-11-25');
  assert.deepEqual([s.author.born, s.author.died, s.author.qid, s.author.role, s.era, s.dateText], [903, 986, null, 'author', [903, 986], null]);
  assert.deepEqual(s.work, { qid: null, written: null, published: null, writtenText: '353 AH' });
  assert.deepEqual(s.language.original, [{ name: 'Persian', code: 'fa' }]);
  assert.equal(s.language.scholarOf, 'Persian or of the history of astronomy');
  assert.deepEqual(s.original, { madeBy: 'ai-reading', marks: 'vm', checked: null });
  assert.equal(s.edition.citation, FS_CITATION);
  assert.deepEqual([s.edition.source, s.edition.id, s.edition.published], ['Internet Archive', 'ldpd_14649868_000', null]);
  assert.deepEqual(s.apparatus, ['introduction', 'notes', 'descriptions of the pictures']);
  assert.equal(s.selection, null);
  assert.deepEqual(s.brackets, { kind: 'not-on-page', by: 'vm' });
  assert.equal(s.sourceTranslator.died, '672 AH (1273/74)');
  assert.ok(!('evidence' in s.sourceTranslator), 'the evidence text is not copied');
  assert.deepEqual(s.editors, []);
  assert.deepEqual(Object.keys(s.rights), ['images', 'metadata', 'creditRequired', 'source', 'english'], 'no us, uk or eu stated for the Fixed Stars');
  assert.equal(s.counts.source.doubtful, 2133);
  assert.equal(s.translator.made, '2026-12-04');
  assert.equal(s.chapters.length, 48);
  assert.ok(stars.parts.every(p => p.lang === 'fa' && p.dir === 'rtl' && p.marks === 'vm' && Array.isArray(p.pages)));
  assert.ok(s.chapters.every(c => c.heading === null && c.lang === 'fa' && c.pages.length === stars.parts[c.n].pages.length));
  const chinese = CHINESE.map(byFrom);
  assert.ok(chinese.every(Boolean), 'the Xunzi and the Salt and Iron are served');
  for (const x of chinese) {
    assert.equal(x.book.original.madeBy, 'wikisource-typing');
    assert.equal(x.book.original.marks, 'none');
    assert.equal(x.book.language.scholarOf, 'Classical Chinese');
    assert.deepEqual(x.book.language.original.map(l => l.code), ['lzh-Hant']);
    // the short name the rights line uses (step 5, BI-32): the language's name before its first comma
    assert.deepEqual(x.book.language.original.map(l => l.short), ['Classical Chinese']);
    assert.ok(x.parts.every(p => p.lang === 'lzh-Hant' && p.marks === 'none'));
  }
  const xz = byFrom('xunzi'), salt = byFrom('salt-and-iron');
  assert.deepEqual([xz.book.selection.parts, xz.book.selection.text, xz.book.counts.source], [[9, 10, 15, 23], 'chapters 9, 10, 15 and 23', { doubtMarks: 70, gapMarks: 0 }]);
  assert.deepEqual([salt.book.selection.parts, salt.book.selection.text, salt.book.counts.source, salt.book.brackets.kind], [[1, 2, 3, 4, 5, 6], 'book 1 (juan 1), chapters 1 to 6', { doubtMarks: 57, gapMarks: 0 }, 'vm-addition']);
  // the four of 23 December 2026 (BI-36)
  assert.ok(BI36.every(byFrom), 'the four of 23 December 2026 are served');
  for (const x of WEBER.map(byFrom)) {
    assert.deepEqual([x.book.original.madeBy, x.book.original.marks, x.book.language.scholarOf], ['wikisource-proofread', 'none', 'German']);
    assert.deepEqual(x.book.language.original.map(l => l.code), ['de']);
    assert.ok(x.parts.every(p => p.lang === 'de' && p.dir === 'ltr' && p.marks === 'none'), `${x.t.slug}: its parts`);
  }
  const zh = byFrom('zhenla-fengtu-ji'), pp = byFrom(PAPER);
  assert.deepEqual([zh.book.original.madeBy, zh.book.original.marks, zh.book.language.scholarOf], ['wikisource-typing', 'none', 'Classical Chinese']);
  assert.deepEqual(zh.book.language.original.map(l => [l.code, l.short]), [['lzh-Hant', 'Classical Chinese']]);
  assert.ok(zh.parts.every(p => p.lang === 'lzh-Hant' && p.marks === 'none'), 'the Zhenla: its parts');
  assert.deepEqual([pp.book.original.madeBy, pp.book.original.marks, pp.book.language.scholarOf, pp.book.selection], ['publisher-text', 'none', 'Portuguese', null]);
  assert.deepEqual(pp.book.language.original, [{ name: 'Portuguese', code: 'pt' }]);
  assert.deepEqual([pp.book.counts.source, pp.book.chapters.length, pp.book.edition.published], [{ doubtMarks: 8, gapMarks: 0 }, 14, 2007]);
  assert.ok(pp.parts.every(p => p.lang === 'pt' && p.dir === 'ltr' && p.marks === 'none'), 'the paper: its parts');
  assert.deepEqual([pp.book.rights.us, pp.book.rights.uk, pp.book.rights.eu], [null, null, null], 'the paper states no public-domain finding (its author is living)');
  assert.equal(pp.book.rights.licence.name, 'CC BY 4.0');
});

// ---- marks-ref (1.4)
test('marks-ref: ids of the pattern and unique, a ref on every paragraph, the numbering scheme, the Edict\'s lines and the Fixed Stars\' leaves', () => {
  for (const { t, book } of all) {
    const ids = paras(book).map(p => p.id);
    assert.ok(ids.every(i => ID_RE.test(i)), `${t.slug}: ids of the pattern`);
    assert.equal(new Set(ids).size, ids.length, `${t.slug}: no id twice`);
    for (const c of book.chapters) assert.ok(c.paragraphs.every(p => p.id.startsWith(`c${pad2(c.n)}-`)), `${t.slug} chapter ${c.n}: its ids`);
    assert.ok(paras(book).every(p => typeof p.ref === 'string' && p.ref.trim()), `${t.slug}: every ref non-empty`);
    const rs = book.refScheme;
    assert.ok(rs.form && rs.edition && (rs.year != null || rs.yearNote), `${t.slug}: refScheme form, edition, a year or yearNote`);
    assert.ok(rs.parts.length && rs.parts.every(p => p.level && p.by && p.name), `${t.slug}: refScheme parts`);
    if (t.from === 'xunzi') assert.ok(paras(book).every(p => /^\d+, VM \d+$/.test(p.ref)), 'the Xunzi: "{chapter}, VM {passage}"');
    if (t.from === 'salt-and-iron') assert.ok(paras(book).every(p => /^1\.\d+, VM \d+$/.test(p.ref)), 'the Salt and Iron: "1.{chapter}, VM {passage}"');
  }
  const e = edict.book;
  assert.deepEqual([e.refScheme.form, e.refScheme.edition, e.refScheme.year], ['{section},{line}', "Blümner 1893 (Mommsen's text)", 1893]);
  assert.deepEqual(e.refScheme.parts.map(p => [p.level, p.by, p.name]), [['section', 'editor', 'Mommsen'], ['chapter', 'editor', 'Mommsen'], ['line', 'editor', 'Mommsen']]);
  assert.equal(paras(e).find(p => p.id === 'c00-p01').ref, 'heading');
  assert.ok(paras(e).some(p => p.ref === 'I,1–4'), 'the passage with the line "I,1 to I,4" gives "I,1–4"');
  assert.ok(paras(e).every(p => !/ to |no line number/.test(p.ref)), 'every span shortened with a dash');
  const s = stars.book;
  assert.deepEqual([s.refScheme.form, s.refScheme.year, s.refScheme.parts.map(p => p.level)], ['f. {leaf}, line {n}', null, ['leaf', 'image', 'line']]);
  // a Fixed Stars ref: its segment's leaf label, and its line or lines when one led the item
  for (const c of s.chapters) for (const p of c.paragraphs) {
    if (p.kind === 'gap') { assert.equal(p.ref, 'gap', p.id); continue; }
    const pg = c.pages.find(x => x.n === p.page && x.seg === p.seg);
    assert.ok(pg, `${p.id}: its segment is among its chapter's pages`);
    assert.equal(p.ref, p.lines ? `${pg.leafLabel}, ${/^\d+[ab]?$/.test(p.lines) ? 'line' : 'lines'} ${p.lines}` : pg.leafLabel, p.id);
    if (p.lines) assert.equal(typeof restoreItem(p), 'string', `${p.id}: its item can be put back`);
  }
  // these segments take their leaf from page.leaf (their first English item is no leaf item)
  for (const want of ['43:1', '47:1', '73:1', '85:1', '103:1', '105:1', '149:1', '157:1']) {
    const [n, seg] = want.split(':').map(Number);
    const c = s.chapters.find(ch => ch.pages.some(x => x.n === n && x.seg === seg));
    const pg = c.pages.find(x => x.n === n && x.seg === seg), part = stars.parts[c.n].pages.find(x => x.n === n && x.seg === seg);
    assert.match(pg.leafLabel, /^f\. \d+[rv]$/, `${want}: a leaf`);
    assert.equal(`[${pg.leafLabel}]`, part.leafMark, `${want}: the page's own leaf`);
    if (starsSource) {
      const src = starsSource.pages.find(x => x.n === n);
      assert.equal(`[${pg.leafLabel}]`, src.leaf, `${want}: page.leaf`);
      assert.doesNotMatch(src.segments[seg].english[0], /^\[(f\. [^\]]+|image \d+)\]$/, `${want}: no leaf item`);
    }
  }
});

// ---- marks-gap (1.6)
const GAPS = [[0, null, 'lost'], [1, 28, 'lost'], [9, 64, 'lost'], [19, 118, 'lost'], [20, null, 'never-copied'], [23, 136, 'lost'], [27, 162, 'lost'], [31, 184, 'lost'], [38, 230, 'lost'], [43, null, 'lost'], [44, null, 'lost'], [47, 266, 'lost']];
test('marks-gap: the Fixed Stars\' gaps where the table puts them, four repeat photos, the misbinding no gap', () => {
  const s = stars.book, found = [];
  for (const c of s.chapters) c.paragraphs.forEach((p, i) => {
    if (p.kind !== 'gap') return assert.ok(!('cause' in p), `${p.id}: only a gap has a cause`);
    assert.ok(/^c\d{2}-g\d{2,}$/.test(p.id) && p.ref === 'gap' && p.terms.length === 0, p.id);
    if (p.cause === 'repeat-photo') return;
    found.push([c.n, p.page, p.cause]);
    const prev = c.paragraphs[i - 1], next = c.paragraphs[i + 1];
    if (p.page == null) { assert.equal(i, 0, `${p.id}: at the chapter's head`); assert.equal(p.seg, null); }
    else {
      assert.ok(prev && prev.page === p.page && prev.seg === p.seg, `${p.id}: straight after its image's segment`);
      assert.ok(!next || next.page !== p.page || next.seg !== p.seg, `${p.id}: after that segment's last paragraph`);
    }
  });
  assert.deepEqual(found, GAPS, 'the table of 1.6');
  const repeats = paras(s).filter(p => p.cause === 'repeat-photo');
  assert.deepEqual(repeats.map(p => p.page), [66, 67, 122, 123]);
  assert.ok(repeats.every(p => p.text.startsWith("[Editor's note: repeat of image")));
  assert.equal(paras(s).filter(p => p.kind === 'gap').length, 16, '12 gap paragraphs from 11 gaps, and 4 repeat photos');
  assert.equal(s.chapters[43].paragraphs.length, 1, 'chapter 43 is its gap alone');
  assert.equal(s.chapters[44].paragraphs[0].kind, 'gap', 'chapter 44 opens with a gap');
  assert.equal(s.chapters[20].paragraphs[0].cause, 'never-copied', 'chapter 20 opens with the description never copied');
  if (starsSource) {
    const lost = starsSource.sections.flatMap(x => (x.gaps || []).filter(g => g.kind !== 'misbinding').map(g => g.lost));
    const texts = paras(s).filter(p => p.kind === 'gap' && p.cause !== 'repeat-photo').map(p => p.text);
    assert.deepEqual([...new Set(texts)].sort(), [...new Set(lost)].sort(), 'each gap\'s text is its source\'s "lost"');
    const mis = starsSource.sections.flatMap(x => (x.gaps || []).filter(g => g.kind === 'misbinding'));
    assert.equal(mis.length, 1);
    assert.ok(!paras(s).some(p => p.kind === 'gap' && Object.values(mis[0]).includes(p.text)), 'the misbinding entry is not a gap');
  }
});

// ---- marks-doubt-render (the data half)
test('marks-doubt-render: the books\' own counts of their signs', () => {
  const count = (x, kind) => paras(x.book).reduce((n, p) => n + parseSigns(p.text, { scope: scopeOf(x) }).filter(g => g.kind === kind).length, 0);
  assert.deepEqual([count(edict, 'doubt'), count(edict, 'gap')], [27, 7], 'the Edict: 27 ⟨?⟩ and 7 ⟨gap⟩, 34 in all');
  assert.deepEqual(edict.book.counts.signs.english, { doubt: 27, gap: 7 });
  const persian = stars.parts.flatMap(p => p.pages).filter(pg => pg.repeatOf == null).reduce((n, pg) => n + parseSigns(pg.persian, { scope: 'persian' }).filter(g => g.kind === 'doubt').length, 0);
  assert.equal(persian, 2133, 'the Fixed Stars\' Persian lines: 2133 doubtful readings, as the book counts them');
  assert.equal(stars.book.counts.signs.persian.doubt >= persian, true);
  for (const x of all) assert.equal(count(x, 'doubt'), x.book.counts.signs.english.doubt || 0, `${x.t.slug}: counts.signs.english`);
  const xz = byFrom('xunzi'), salt = byFrom('salt-and-iron');
  assert.deepEqual([count(xz, 'doubt'), count(xz, 'gap')], [70, 0]);
  assert.deepEqual([count(salt, 'doubt'), count(salt, 'gap')], [57, 0]);
});
test('marks-red: every red mark of the Fixed Stars starts a red sign: (سرخ), (سرخ، …) and {…} in the Persian, (red …) in the English', () => {
  // the older form with the readers' words after a comma was left as text (second reader, fidelity, fault 2)
  const strings = stars.parts.flatMap(p => p.pages).flatMap(pg => [pg.persian, ...(pg.table ? tableStrings(pg.table) : [])]);
  let marks = 0, comma = 0;
  for (const s of strings) {
    const starts = new Set(parseSigns(s, { scope: 'persian' }).filter(g => g.kind === 'red').map(g => g.s));
    for (const m of s.matchAll(/\(سرخ|\{/g)) {
      marks++;
      if (/^\(سرخ[،,;]/.test(s.slice(m.index))) comma++;
      assert.ok(starts.has(m.index), `"${s.slice(m.index, m.index + 30)}" is a red sign`);
    }
  }
  assert.ok(comma >= 10 && marks > 600, `${marks} red marks in the Persian, ${comma} of them "(سرخ، …)"`);
  for (const p of paras(stars.book)) {
    const starts = new Set(parseSigns(p.text, { scope: 'manuscript' }).filter(g => g.kind === 'red').map(g => g.s));
    for (const m of p.text.matchAll(/\(red\b/g)) assert.ok(starts.has(m.index), `${p.id}: "${p.text.slice(m.index, m.index + 30)}" is a red sign`);
  }
});
test('reader-only: no private disk path, user folder or working-folder file in what the page shows of a translated book', () => {
  // second readers (truth 1, 8 and 10): a path on the owner's disk was served in the Edict's introduction's sources, and
  // file names of the translation's working folder in its key and in the Fixed Stars' introduction
  const PRIVATE = /\b[A-Za-z]:[\\/]|\bOneDrive\b|[\\/]Users[\\/]/i;
  for (const { t, book, parts } of all) {
    assert.doesNotMatch(JSON.stringify(book), PRIVATE, `${t.slug}: a private path in the book`);
    for (const p of parts) assert.doesNotMatch(JSON.stringify(p), PRIVATE, `${t.slug} part ${p.chapter}: a private path`);
    for (const s of book.intro || []) assert.doesNotMatch(s, /\.md\b/, `${t.slug}: the introduction names a working file: "${s.slice(-60)}"`);
    for (const x of book.introSources || []) {
      assert.match(x.url, /^https?:\/\//, `${t.slug}: an introduction's source the reader cannot open: ${x.url}`);
      assert.doesNotMatch(x.fact || '', /\.md\b/, `${t.slug}: a source's note names a working file`);
      assert.ok(!('source' in x) && !('says' in x), `${t.slug}: a source in the reader's form (url and fact)`);
    }
    // every sentence of the introduction that had a source keeps one the reader can open (second readers, step 4:
    // fidelity 1, the Chinese books' sources lost; truth 3 and fidelity 4, the Fixed Stars' introduction unsourced)
    if (book.intro?.length) {
      const sourced = new Set((book.introSources || []).map(x => x.sentence));
      if (t.from === 'fixed-stars') assert.deepEqual(book.intro.map((s, i) => i + 1).filter(n => !sourced.has(n)), [], `${t.slug}: introduction sentences with no source`);
      if (existsSync(sourceBook(t))) {
        // each sentence the source gives a web address for keeps one
        const web = u => (Array.isArray(u) ? u : String(u ?? '').split(/\s*;\s*/)).some(v => /^https?:\/\//.test(String(v).trim()));
        const want = [...new Set((read(sourceBook(t)).introSources || []).filter(x => web(x.url ?? x.source)).map(x => x.sentence))];
        assert.deepEqual(want.filter(n => !sourced.has(n)), [], `${t.slug}: introduction sentences that lost their sources`);
      }
    }
    if (book.originalKey) assert.doesNotMatch(book.originalKey.text, /\.md\b/, `${t.slug}: the original's key names a working file`);
    for (const p of parts) for (const list of Object.values(p.notes || {})) for (const n of list) assert.doesNotMatch(n, /\((?:see )?[\w./-]+\.md\)/, `${t.slug}: a note points at a working file: "${n.slice(0, 80)}"`);
    // the main session's ruling R2 (step 4 round 3): no served string of a translated book, its head, sources, notes,
    // remarks and Vitruvian Manager's own remarks in the English, names a working file (.md, .json, .tsv, "batch b"
    // and digits, a drive path); web addresses aside
    const left = servedWorkingRefs([book, ...parts]);
    assert.deepEqual(left.slice(0, 10).map(x => `${x.where}: ${x.text}`), [], `${t.slug}: ${left.length} served strings name a working file`);
  }
  // the pattern itself, on the forms the ruling names, and a web address left alone
  for (const s of ['(survey/structure.md)', 'see b033.json', 'JUDGE, batch b070, 2 December', 'from control/README.md', 'the vizier-V-61-jaschek-manitius.tsv file', 'C:/Users/x']) assert.equal(servedWorkingRefs([s]).length, 1, `"${s}" names a working file`);
  // second readers, step 4 round 3: the bare batch ids, the judges' folders, the scratchpad, the control folder, a
  // machine reading's file, the half-pictures, the crops and the scripts were still served; each is a working file
  for (const s of ['the judge of b033 called', '(see image 18, b003)', '(crops in work-third-b007/)', 'in scratchpad work-judge-b064', "in the judge's scratch folder", 'in control/sources', '(reader B, toronto_djvu line 13224)', 'opened on halves/pNNN-top.jpg', 'Crops a245-*, b245-*.', '(crops 24-*.png)', 'The crop (d261-r4) shows', 'crop c10 shows', 'Crop y10btl shows', 'script (copycmp64.js)', '(work-judge-b056/lines.ps1)', '(scale 2 to 4, files c01-c20)']) assert.equal(servedWorkingRefs([s]).length, 1, `"${s}" names a working file`);
  for (const s of ['the crop shows «بر مثلثی»', 'crops at 2.3 and 3 times', 'rows o1-o2 and o3-o7', 'Pencil «119» top left: [f. 119r]', 'P 596 agrees']) assert.equal(servedWorkingRefs([s]).length, 0, `"${s}" names no working file`);
  assert.equal(servedWorkingRefs(['read at https://archive.org/download/x/x_marc.xml today']).length, 0, 'a web address is no working file');
  // and the table (R2), on the ruling's own examples: each name made the thing it names, in words
  assert.equal(workingRefs('compiled from survey/structure.md, which'), "compiled from Vitruvian Manager's survey of the manuscript's structure, which");
  assert.equal(workingRefs('See REPORT.md and trial/report.md'), "See Vitruvian Manager's report on this version and Vitruvian Manager's report on this version");
  assert.equal(workingRefs('as SOURCE.md section 7 left open'), "as Vitruvian Manager's note on the source left open");
  assert.equal(workingRefs('listed in control/README.md'), 'listed in the list of printed versions used for checking');
  assert.equal(workingRefs('JUDGE, batch b070, 2 December 2026. The two readings (b070-A.json, b070-B.json) were lined up'), 'JUDGE, 2 December 2026. The two readings were lined up');
  assert.equal(workingRefs('Control: P 24 (vizier-J-A+A-544-A31-ptolema.tsv).'), 'Control: P 24 (VizieR J/A+A/544/A31/ptolema).');
  // the forms the second readers found (step 4 round 3), each dropped or named in plain words
  assert.equal(workingRefs('enlarged (crops in the judge\'s scratch folder work-judge-b070). Line numbers'), 'enlarged. Line numbers');
  assert.equal(workingRefs('so the judge of b033 called image 129'), 'so the judge of its batch called image 129');
  assert.equal(workingRefs('the haunches (see image 18, b003); there'), 'the haunches (see image 18); there');
  assert.equal(workingRefs('kept ⟨?در⟩ as on 29 (b006). Not settled'), 'kept ⟨?در⟩ as on 29. Not settled');
  assert.equal(workingRefs('spelling. Crops in scratchpad work-judge-b064/a245-*, b245-*, d245-*. Pencil'), 'spelling. Pencil');
  assert.equal(workingRefs('lined up with the trial\'s comparison script (copycmp64.js): 435'), 'lined up with the trial\'s comparison script: 435');
  assert.equal(workingRefs('checked on the halves p061-top and p061-bottom with enlarged crops (work-judge-b015/c*, e*, f*). Agreement'), 'checked on the top and bottom half-pictures with enlarged crops. Agreement');
  assert.equal(workingRefs('opened on halves/pNNN-top.jpg and pNNN-bottom.jpg, enlarged'), 'opened on the top and bottom half-pictures, enlarged');
  assert.equal(workingRefs('Picture (crops f01, h07, four times): after'), 'Picture (crops, four times): after');
  assert.equal(workingRefs('The crop (d261-r4) shows a tooth'), 'The crop shows a tooth');
  assert.equal(workingRefs('(judge, crop e01): between'), '(judge, crop): between');
  assert.equal(workingRefs('A searched Knobel 1917 in control/sources and found none'), 'A searched Knobel 1917 in the control texts and found none');
  assert.equal(workingRefs('Control: Latin […] (reader B, toronto_djvu line 13224).'), "Control: Latin […] (reader B, the machine reading of the Toronto scan of Peters and Knobel, Ptolemy's Catalogue of Stars, 1915, line 13224).");
  assert.equal(workingRefs('The Bibliotheca rights check (shelf.mjs, checkRights) needs'), 'The Bibliotheca rights check needs');
  assert.equal(workingRefs('96.1% of words (compare.js, normalised)'), '96.1% of words (the comparison script, normalised)', 'words after a script name are kept');
  assert.equal(workingRefs('rows o1-o2 and (P 21)'), 'rows o1-o2 and (P 21)', 'no row label or catalogue number is taken for a crop');
});

test('working-refs: each translated book\'s built folder lists its replacements (WORKING-REFS.txt), and the served text holds each "after"', c => {
  for (const { t, book, parts } of all) {
    const f = join(heldOut(t), 'WORKING-REFS.txt');
    if (!existsSync(f)) { c.diagnostic(`${t.slug}: ${f} is not here (vm-translations is outside the repository)`); continue; }
    const lines = readFileSync(f, 'utf8').split('\n').filter(Boolean);
    const text = JSON.stringify([book, ...parts]);
    for (const l of lines) {
      const [where, before, after] = l.split('\t');
      assert.ok(where && before && after !== undefined, `${t.slug}: a WORKING-REFS.txt line has its place, before and after: ${l.slice(0, 80)}`);
      assert.match(before, WORKING_REF_BEFORE, `${t.slug}: "${before}" is a working-file name`);
      if (after) assert.ok([after, after[0].toLowerCase() + after.slice(1), after[0].toUpperCase() + after.slice(1)].some(a => text.includes(a)), `${t.slug}: "${after}" is in the served text`);
    }
  }
});
// (step 4 round 3: the third readers' folders, the scratch folder, the control folder, the machine readings' files and
// "the djvu text", the half-pictures written pNNN, bare batch ids, the crops and their files, and the scripts are
// working-file names too)
const WORKING_REF_BEFORE = /\.(?:md|json|tsv|js|mjs|ps1|txt|jpg|png)\b|\bbatch b\d+|work-judge|work-third|scratch|control\/sources|_djvu|djvu text|\bp(?:\d{3}|NNN)-(?:top|bottom)|\b[bp]\d{3}-[AB]\b|\bb\d{3}\b|\b[Cc]rops?\b|\b[a-z]?\d{1,3}-(?:\*|r\d)|\([a-z]\/|\bfiles [a-z]|copied to|copy in/;

test('marks-bracket-not-footnote: no "[n]" in any translated English paragraph', () => {
  for (const { t, book } of all) {
    // (the paper's reference list, c13-rNNN, keeps the bracketed years of its print, "[1958]": they are no note calls, BI-36)
    const bad = paras(book).filter(p => !(p.kind === 'note' && /^c\d{2}-r\d{3}$/.test(p.id)) && /\[\d{1,4}\]/.test(p.text)).map(p => p.id);
    assert.deepEqual(bad, [], `${t.slug}: a footnote-like "[n]"`);
  }
});

test('marks-terms-not-across-marks: no term overlaps a sign or an original-script run; the Fixed Stars has none', () => {
  let terms = 0;
  for (const x of all) for (const p of paras(x.book)) {
    if (!p.terms.length) continue;
    const signs = parseSigns(p.text, { scope: scopeOf(x) }), marks = [...signs, ...scriptRuns(p.text, signs)];
    for (const term of p.terms) {
      terms++;
      assert.ok(term.s >= 0 && term.e <= p.text.length && term.s < term.e, `${p.id}: the term's offsets`);
      for (const m of marks) assert.ok(term.e <= m.s || term.s >= m.e, `${x.t.slug} ${p.id}: the term "${p.text.slice(term.s, term.e)}" overlaps a mark at ${m.s}-${m.e}`);
    }
  }
  assert.equal(paras(stars.book).reduce((n, p) => n + p.terms.length, 0), 0, 'the Fixed Stars is served untagged');
  assert.ok(terms >= 0);
});

// Every key of a value, deep.
const keysDeep = (v, out = new Set()) => {
  if (Array.isArray(v)) v.forEach(x => keysDeep(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(k); keysDeep(x, out); }
  return out;
};
test('marks-no-claim: no "©", no licence on the English but the one the owner decided, and no draft label in a translated book or part', () => {
  // (the Sousa Santos paper quotes two: Haraway's title "Modest_Witness@Second_Millenium. FemaleMan©_Meets_Oncomouse™" in
  // its references, and the Eurozine page's notice in the introduction's sources; they are the works' and the page's own
  // words, no claim of Vitruvian Manager's: BI-36)
  const QUOTED_C = ['FemaleMan©_', '“© Boaventura de Sousa Santos / Revista Crítica de Ciências Sociais / Eurozine”'];
  for (const x of all) {
    for (const f of [x.file, ...x.partFiles]) assert.ok(!QUOTED_C.reduce((t, q) => (x.t.from === PAPER ? t.split(q).join('') : t), readFileSync(f, 'utf8')).includes('©'), `${f}: a "©"`);
    // the Edict's and the Fixed Stars' English carry no licence; the Chinese books' carry CC BY-SA 4.0 by the owner's
    // decision of 5 December 2026, and that alone
    if (CHINESE.includes(x.t.from)) assert.deepEqual(x.book.rights.english, { licence: ENGLISH_LICENCE.licence, url: ENGLISH_LICENCE.url, decided: DECIDED }, `${x.t.slug}: rights.english`);
    // and the four of 23 December 2026 (BI-36): CC BY-SA 4.0, the paper's CC BY 4.0, decided that day
    else if (x.t.from === PAPER) assert.deepEqual(x.book.rights.english, { licence: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', decided: DECIDED_BI36 }, `${x.t.slug}: rights.english`);
    else if (BI36.includes(x.t.from)) assert.deepEqual(x.book.rights.english, { licence: ENGLISH_LICENCE.licence, url: ENGLISH_LICENCE.url, decided: DECIDED_BI36 }, `${x.t.slug}: rights.english`);
    else assert.equal(x.book.rights.english, null, `${x.t.slug}: rights.english`);
    for (const v of [x.book, ...x.parts]) {
      const keys = keysDeep(v);
      for (const k of ['labelDraft', 'translatorNote', 'review', 'reviewer']) assert.ok(!keys.has(k), `${x.t.slug}: a "${k}" field`);
    }
    assert.ok(!('label' in x.book), `${x.t.slug}: the book's own draft label is not served`);
  }
});

// ---- notes-whole (the owner's decision of 5 December 2026: the rule that a quotation of a person appears only when it
// matches a text held in Bibliotheca is removed, and nothing is cut from the notes). These tests pinned the cutting
// ("[…]" for a quotation not of the book's own text) until then; they now pin that every note is its source's note,
// apart from the working-file replacements (WORKING_REFS, the main session's ruling R2), which stay.
// A source note as the reader is given it: the working-folder file dropped (readerText) and the working-file names
// replaced (workingRefs), and nothing else.
const noteAsServed = v => (typeof v === 'string' ? workingRefs(readerText(v)) : Array.isArray(v) ? v.map(noteAsServed) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, y]) => [k, noteAsServed(y)])) : v);
// The source's notes of a book, by place: { "<id>": [...] } for the Edict and the Chinese books (each passage's notes),
// { "image n:seg": [...] } for the Fixed Stars (each segment's notes).
function sourceNotes(x, src) {
  if (x.t.from === 'fixed-stars') return new Map(src.pages.flatMap(p => p.segments.map((sg, i) => [`image ${p.n}:${i}`, sg.notes])));
  // (the Weber lectures and the paper are units and passages, as the Edict is: BI-36)
  if (x.t.from === 'diocletian-edict' || WEBER.includes(x.t.from) || x.t.from === PAPER) return new Map(src.units.flatMap(u => u.passages.map(p => [p.id, p.notes || []])));
  return new Map(src.chapters.flatMap(c => c.paragraphs.map(p => [p.id, p.notes || []])));
}
const servedNotes = x => new Map(x.t.from === 'fixed-stars'
  ? x.parts.flatMap(p => p.pages.map(pg => [`image ${pg.n}:${pg.seg}`, pg.notes]))
  : x.parts.flatMap(p => Object.entries(p.notes || {})));
test('notes-whole: every served note is its source note, apart from the working-file replacements; no "[…]" in any apparatus string', c => {
  for (const x of served) {
    // nothing is cut: no "[…]" in the apparatus (the sources hold none), and no count of redactions
    const strs = apparatusStrings(x.book, x.parts);
    assert.ok(strs.length > 10, `${x.t.slug}: ${strs.length} apparatus strings read`);
    assert.deepEqual(strs.filter(([, s]) => s.includes('[…]')).map(([w]) => w), [], `${x.t.slug}: a "[…]" in the apparatus`);
    assert.ok(!('redactions' in x.book.counts), `${x.t.slug}: no count of redactions`);
    if (!existsSync(sourceBook(x.t))) { c.diagnostic(`${x.t.slug}: its source is not here (vm-translations is outside the repository), so its notes are not compared`); continue; }
    const src = read(sourceBook(x.t)), want = sourceNotes(x, src), got = servedNotes(x);
    assert.deepEqual([...got.keys()].sort(), [...want.keys()].sort(), `${x.t.slug}: the same places hold notes`);
    let same = 0, replaced = 0;
    for (const [k, v] of want) {
      assert.deepEqual(got.get(k), noteAsServed(v), `${x.t.slug} ${k}: the note is its source's, apart from the working-file replacements`);
      if (JSON.stringify(got.get(k)) === JSON.stringify(v)) same++; else replaced++;
    }
    c.diagnostic(`${x.t.slug}: ${want.size} places with notes, ${same} word for word, ${replaced} with a working-file name replaced`);
    // the Fixed Stars' overlap notes likewise
    if (x.t.from === 'fixed-stars') for (const p of src.pages) p.segments.forEach((sg, i) => {
      if (sg.overlapNote === undefined) return;
      const pg = x.parts.flatMap(q => q.pages).find(q => q.n === p.n && q.seg === i);
      assert.deepEqual(pg.overlapNote, noteAsServed(sg.overlapNote), `image ${p.n}:${i}: its overlap note`);
    });
  }
  // the book's own words across two lines are kept, as before
  const note = stars.parts.find(p => p.chapter === 17).pages.find(pg => pg.n === 105 && pg.seg === 1).notes[3];
  assert.ok(note.includes('"And Ptolemy ⟨?and⟩ placed all four"'), `the book's own words across two lines are kept: ${note.slice(0, 120)}`);
  // a quotation the cutting used to replace with "[…]" (not of the book's own text), shown whole now
  const p02 = edict.parts.find(p => p.chapter === 0).notes['c00-p02'][1];
  assert.ok(p02.includes("'the tranquil and quiet state of the world'"), `the Edict's c00-p02 note keeps its quotation: ${p02.slice(0, 120)}`);
});

// ---- the quotations list (QUOTES.txt): the detector kept as a list only
test('quotes-detector: the quoted spans of a string, and whether their words are in a text (normalised case, spaces and punctuation)', () => {
  assert.deepEqual(quotedSpans("Kent gives modum as 'a maximum'; Kent 1920 lists \"Mason, carpenter\".").map(q => q.text), ["'a maximum'", '"Mason, carpenter"']);
  assert.deepEqual(quotedSpans('He said “the common need” and left.').map(q => q.content), ['the common need']);
  assert.deepEqual(quotedSpans("the scribe's hand and the scribes' hands"), [], 'an apostrophe is no quotation mark');
  assert.deepEqual(quotedSpans('Knobel 1917 reads «Media ipsarum».').map(q => q.content), ['Media ipsarum'], 'Latin in «…»');
  assert.deepEqual(quotedSpans('B «منطقه بر» stands here.'), [], 'the Persian in «…» is the original, not a quotation of a person');
  assert.deepEqual(quotedSpans('"12" and "?"'), [], 'a span with no letter');
  const hay = haystack(['The Emperor, Pious, Fortunate.', '天地者生之始也']);
  assert.ok(foundIn('the emperor pious', hay), 'case and punctuation normalised');
  assert.ok(foundIn('The Emperor ... Fortunate', hay), 'each piece between ellipses');
  assert.ok(!foundIn('emperor fortunate', hay), 'the words in a row');
  assert.ok(!foundIn('Emper', hay), 'whole words');
  assert.ok(foundIn('生之始', hay), 'Chinese characters in a row');
  const list = quoteList([['c00.notes.c00-p01[0]', "It reads 'Pious, Fortunate' here, and 'a gloss of mine' there."]], [{ name: 'source/a.txt', hay: haystack(['nothing']) }, { name: 'book.json: the English', hay }]);
  assert.deepEqual(list, [
    { where: 'c00.notes.c00-p01[0]', text: "'Pious, Fortunate'", match: 'book.json: the English' },
    { where: 'c00.notes.c00-p01[0]', text: "'a gloss of mine'", match: NOT_MATCHED },
  ], 'each quotation with its place and the first text that holds its words, or "not matched"');
});
test('quotes-list: each served book\'s QUOTES.txt beside its source lists every quotation of its apparatus, its place and its match', c => {
  // the builder writes QUOTES.txt and WORKING-REFS.txt, and no list of cuts (REDACTED.txt and KEPT.txt are no longer
  // written; old copies beside the sources are stale)
  assert.deepEqual(Object.keys(listFiles({ quotes: [], workingRefs: [] })), ['QUOTES.txt', 'WORKING-REFS.txt']);
  for (const x of served) {
    const f = join(heldOut(x.t), 'QUOTES.txt');
    if (!existsSync(f)) { c.diagnostic(`${x.t.slug}: ${f} is not here (vm-translations is outside the repository)`); continue; }
    const lines = readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => l.split('\t'));
    const spans = apparatusStrings(x.book, x.parts).flatMap(([where, s]) => quotedSpans(s).map(q => [where, q.text.replace(/[\t\r\n]+/g, ' ')]));
    assert.deepEqual(lines.map(l => [l[0], l[1]]), spans, `${x.t.slug}: QUOTES.txt lists the apparatus's ${spans.length} quotations, in order`);
    const base = join(VM_TRANSLATIONS, x.t.from);
    for (const l of lines) {
      assert.equal(l.length, 3, `${x.t.slug}: a line of three fields: ${l.join(' | ').slice(0, 100)}`);
      assert.ok(l[2] === NOT_MATCHED || l[2] === 'book.json: the English' || l[2] === 'book.json: the original' || (/^(?:control|source|check[^/]*)\//.test(l[2]) && existsSync(join(base, l[2]))), `${x.t.slug}: the match "${l[2]}" is a file of the book's folder, its English, its original, or "not matched"`);
    }
    c.diagnostic(`${x.t.slug}: ${lines.length} quotations, ${lines.filter(l => l[2] !== NOT_MATCHED).length} matched, ${lines.filter(l => l[2] === NOT_MATCHED).length} not matched`);
  }
});

test('page-text-kept: the Fixed Stars\' margins, catchwords and the pictures\' captions and labels are the page\'s own text, shown whole (R1 (a))', c => {
  if (!starsSource) return c.skip('vm-translations is not here (outside the repository)');
  const src = new Map(starsSource.pages.flatMap(p => p.segments.map((sg, i) => [`${p.n}:${i}`, sg])));
  let n = 0;
  for (const p of stars.parts) for (const pg of p.pages || []) {
    const sg = src.get(`${pg.n}:${pg.seg}`);
    for (const k of PAGE_FIELDS) if (sg[k] !== undefined) { n++; assert.deepEqual(pg[k], workingRefsDeep(sg[k], '', null), `image ${pg.n}:${pg.seg}: ${k} as the page has it`); }
    if (sg.picture && typeof sg.picture === 'object') for (const [k, v] of Object.entries(sg.picture)) if (PICTURE_PAGE.test(k)) { n++; assert.deepEqual(pg.picture[k], workingRefsDeep(v, '', null), `image ${pg.n}:${pg.seg}: picture.${k} as the page has it`); }
  }
  assert.ok(n > 300, `${n} page fields compared`);
  // the second readers' examples: the margin of image 13 and the caption of the Lyre on image 62
  const m13 = stars.parts.flatMap(p => p.pages).find(pg => pg.n === 13).margins.join(' ');
  assert.ok(m13.includes('"has been gathered into the royal library"'), 'image 13: the margin\'s English is shown');
  const d62 = stars.parts.flatMap(p => p.pages).find(pg => pg.n === 62).picture.description;
  assert.ok(d62.includes("'The figure of the Lyre as seen on the globe'"), 'image 62: the caption\'s English in the description is shown (a gloss of the Persian before it)');
});

test('edict-key and fs-intro: the Edict\'s key names the Latin and Greek (R7 (b)); each sentence of the Fixed Stars\' introduction names its own records (R11)', () => {
  assert.match(edict.book.originalKey.text, /^The Latin and Greek keep Mommsen's marks /, 'R7 (b)');
  assert.doesNotMatch(edict.book.originalKey.text, /original fields/);
  const src = stars.book.introSources, intro = stars.book.intro;
  const by = n => src.filter(x => x.sentence === n);
  assert.equal(new Set(src.map(x => x.sentence)).size, intro.length, 'every sentence has its sources');
  assert.deepEqual(by(1).map(x => x.fact), ['The Internet Archive MARC record, fields 100, 240 and 245'], 'sentence 1: the MARC record alone');
  assert.deepEqual(by(7).map(x => x.fact), ['The Internet Archive MARC record, fields 500 and 700'], 'sentence 7: the MARC record alone');
  for (const n of [2, 3]) assert.ok(by(n).length === 3 && by(n).every(x => x.fact.startsWith("Vitruvian Manager's survey of the manuscript's identification, which read: ")), `sentence ${n}: the identification survey and its three records`);
  for (const n of [4, 5, 6, 11]) assert.ok(by(n).every(x => x.fact.startsWith("Vitruvian Manager's survey of the manuscript's rights, which read: ")), `sentence ${n}: the rights survey`);
  for (const n of [8, 9, 10]) assert.ok(by(n).length === 1 && by(n)[0].fact.startsWith("Vitruvian Manager's survey of the manuscript's structure, which read: "), `sentence ${n}: the structure survey`);
  for (const x of src) assert.doesNotMatch(`${x.fact} ${x.source ?? ''} ${x.url ?? ''}`, /\.md\b|\.json\b|\.tsv\b/, 'no working file named');
});

test('edict-italic: each original of the Edict holds as many <i> as </i>, and no other tag', () => {
  for (const p of edict.parts) for (const [id, o] of Object.entries(p.originals)) {
    assert.equal((o.match(/<i>/g) || []).length, (o.match(/<\/i>/g) || []).length, id);
    assert.doesNotMatch(o, /<(?!\/?i>)/, `${id}: a tag other than <i>`);
  }
  for (const c of edict.book.chapters) assert.doesNotMatch(c.titleOriginal, /<(?!\/?i>)/, `chapter ${c.n}: its title`);
  assert.equal(edict.parts.find(p => p.chapter === 7).originals['c07-p03'], '', 'a ⟨gap⟩ passage has no original');
  assert.ok(edict.parts.some(p => Object.values(p.originals).some(o => o.includes('<i>'))), 'the italics are kept');
});

test('fs-brackets: each square bracket in the Fixed Stars\' English is a sign, or a supplied word with no ":" or ";"', () => {
  const bad = [];
  let supplied = 0;
  for (const p of paras(stars.book)) {
    const signs = parseSigns(p.text, { scope: 'manuscript' });
    for (const m of p.text.matchAll(/\[[^[\]]*\]/g)) {
      if (signs.some(x => x.s === m.index && x.e === m.index + m[0].length)) continue;
      supplied++;
      if (/[:;]/.test(m[0])) bad.push(`${p.id}: ${m[0].slice(0, 80)}`);
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(supplied >= 11, `${supplied} supplied words ("[star]" is used 11 times)`);
});

test('parts: each part is there, within the size, naming only the book\'s paragraphs; each book within the size', () => {
  for (const x of all) {
    const ids = new Set(paras(x.book).map(p => p.id));
    assert.ok(Buffer.byteLength(bookJson(x.book)) <= MAX_BYTES && statSync(x.file).size <= MAX_BYTES, `${x.t.slug}: the book file`);
    x.partFiles.forEach((f, i) => {
      assert.ok(existsSync(f), f);
      assert.ok(statSync(f).size <= MAX_BYTES, `${f}: at most ${MAX_BYTES} bytes`);
      assert.equal(readFileSync(f, 'utf8'), partJson(x.parts[i]), `${f}: as the builder writes it`);
      const p = x.parts[i];
      assert.equal(p.slug, x.t.slug);
      assert.equal(p.chapter, x.book.parts.chapters[i]);
      for (const k of ['originals', 'notes', 'extras']) for (const id of Object.keys(p[k] || {})) assert.ok(ids.has(id), `${f}: ${k} names ${id}`);
    });
    const dir = join(x.t.served ? PARTS : join(heldOut(x.t), 'parts'), x.t.slug);
    assert.deepEqual(readdirSync(dir).sort(), x.book.parts.chapters.map(n => `c${pad2(n)}.json`).sort(), `${x.t.slug}: no other file in its parts folder`);
  }
  assert.deepEqual(readdirSync(PARTS).sort(), servedTranslated().map(t => t.slug).sort(), 'parts/ holds the served books only');
  // the Xunzi's 4 and the Salt and Iron's 6 joined the Edict's 3 and the Fixed Stars' 48 when the hold was dropped
  // and on 23 December 2026 (BI-36) Politik als Beruf's 8, Wissenschaft als Beruf's 4, the Zhenla's 4 and the paper's 14
  assert.equal(served.reduce((n, x) => n + x.partFiles.length, 0), 91, '91 part files: the Edict\'s 3, the Fixed Stars\' 48, the Xunzi\'s 4, the Salt and Iron\'s 6, Politik als Beruf\'s 8, Wissenschaft als Beruf\'s 4, the Zhenla\'s 4 and the paper\'s 14');
  assert.ok(readdirSync(BOOKS).every(f => f.endsWith('.json')), 'no part under books/');
});

test('pictures: the Fixed Stars\' picture addresses; no other book has pictures', () => {
  const p = stars.book.pictures;
  assert.ok(pictureUrls(p, 29).small.endsWith('_0028.jp2/full/600,/0/default.jpg'));
  assert.ok(pictureUrls(p, 29).full.endsWith('_0028.jp2/full/max/0/default.jpg'));
  assert.ok(pictureUrls(p, 13).small.includes('_0012.jp2/'));
  assert.ok(pictureUrls(p, 29).small.startsWith('https://iiif.archive.org/'));
  assert.deepEqual([p.width, p.height], [600, 965]);
  assert.ok(p.credit && p.creditNote && p.checked && p.rights);
  for (const x of all) if (x !== stars) assert.ok(!('pictures' in x.book) && !('manuscript' in x.book), `${x.t.slug}: no pictures`);
});

// ---- on the shelf: the Xunzi and the Salt and Iron (the owner's decision of 5 December 2026 dropped their hold, C2;
// until then these tests asserted that no file of the repository named them or held their words)
test('on the shelf: the Xunzi and the Salt and Iron are served, listed in index.json with translatorKind ai, their book and parts in bibliotheca/data', () => {
  assert.deepEqual(held, [], 'no book is held today');
  const index = read(INDEX);
  for (const from of CHINESE) {
    const t = TRANSLATED.find(x => x.from === from);
    assert.ok(t && t.served && t.tag, `${from}: served and tagged`);
    const row = index.books.find(b => b.slug === t.slug);
    assert.ok(row, `index.json lists ${t.slug}`);
    assert.equal(row.translatorKind, 'ai', `${t.slug}: the row says the English is by AI`);
    assert.ok(existsSync(join(BOOKS, `${t.slug}.json`)) && existsSync(join(PARTS, t.slug)), `${t.slug}: its book and parts in bibliotheca/data`);
    const x = byFrom(from);
    assert.equal(x.book.translator.kind, 'ai');
    assert.ok(x.book.chapters.every(ch => ch.paragraphs.every(p => typeof x.parts.find(q => q.chapter === ch.n).originals[p.id] === 'string')), `${t.slug}: every passage has its Chinese`);
  }
  // and the four of 23 December 2026 (BI-36)
  for (const from of BI36) {
    const t = TRANSLATED.find(x => x.from === from), row = index.books.find(b => b.slug === t?.slug);
    assert.ok(t && t.served && t.tag, `${from}: served and tagged`);
    assert.ok(row && row.translatorKind === 'ai', `index.json lists ${t.slug}, its English by AI`);
    assert.ok(existsSync(join(BOOKS, `${t.slug}.json`)) && existsSync(join(PARTS, t.slug)), `${t.slug}: its book and parts in bibliotheca/data`);
    const x = byFrom(from);
    assert.ok(x.book.chapters.every(ch => ch.paragraphs.every(p => typeof x.parts.find(q => q.chapter === ch.n).originals[p.id] === 'string')), `${t.slug}: every passage has its original`);
    assert.ok(x.parts.every(p => Array.isArray(p.glossary)), `${t.slug}: a glossary list in every part`);
  }
  // the Salt and Iron's speaker labels, and both books' glossaries and the Xunzi's voices, are served
  const salt = byFrom('salt-and-iron'), xz = byFrom('xunzi');
  assert.ok(paras(salt.book).every(p => typeof p.speaker === 'string' && p.speaker), 'every Salt and Iron passage has its speaker');
  assert.ok(salt.book.speakers && typeof salt.book.speakers === 'object', 'the Salt and Iron\'s speakers');
  for (const x of [salt, xz]) assert.ok(x.parts.every(p => Array.isArray(p.glossary) && p.glossary.length), `${x.t.slug}: a glossary in every part`);
  assert.ok(xz.parts.every(p => 'voices' in p), 'the Xunzi\'s voices');
});
test('held-book guard: the writer refuses a held book\'s folder inside the repository and writes nothing there (an entry made held for the test)', () => {
  // second readers, step 4: code 1 (the guard, R1-12 (a)); no book is held today, so the guard is tried on the Xunzi's
  // entry with served set to false
  const base = basename(ROOT.replace(/[\\/]+$/, ''));
  assert.equal(insideRepo(ROOT), true, 'the root');
  assert.equal(insideRepo(join(ROOT, 'bibliotheca', 'data')), true, 'a folder below it');
  assert.equal(insideRepo(join(ROOT, 'no-such-folder', 'built')), true, 'a folder below it that does not exist yet');
  assert.equal(insideRepo(join(ROOT, 'bibliotheca', '..', '..', base, 'bibliotheca')), true, 'a path that climbs out and back in');
  if (process.platform === 'win32') assert.equal(insideRepo(ROOT.toUpperCase()), true, 'the root in another case (Windows)');
  assert.equal(insideRepo(join(ROOT, '..', `${base}-sibling`, 'built')), false, 'a sibling folder whose name starts with the root\'s');
  assert.equal(insideRepo(join(ROOT, '..', 'vm-translations', 'xunzi', 'built')), false, 'vm-translations, beside the repository');
  assert.equal(insideRepo(tmpdir()), false, 'the temporary folder');
  for (const from of CHINESE) {
    const t = { ...TRANSLATED.find(x => x.from === from), served: false, held: 'a test' };
    const out = join(ROOT, `tmp-held-refusal-${t.from}`);
    assert.ok(!existsSync(out), `${out} is not there before the test`);
    try {
      const before = readFileSync(INDEX);
      const built = { quotes: [], workingRefs: [], book: { slug: t.slug }, parts: [], label: { text: '' } };
      assert.throws(() => writeTranslated(t, built, { out }), /is inside the repository/);
      assert.throws(() => writeTranslated(t, built, { out: null }), /is inside the repository|null/);
      assert.ok(!existsSync(out), `${t.slug}: the writer wrote nothing at ${out}`);
      assert.ok(readFileSync(INDEX).equals(before), 'index.json unchanged');
    } finally { rmSync(out, { recursive: true, force: true }); }
  }
});
test('untagged: the tagger leaves a translated book its entry does not tag as it is, and writes nothing (the Fixed Stars)', () => {
  const t = TRANSLATED.find(x => x.from === 'fixed-stars');
  assert.equal(t.tag, false);
  const before = readFileSync(INDEX), book = readFileSync(join(BOOKS, `${t.slug}.json`));
  const r = spawnSync(process.execPath, [join(ROOT, 'bibliotheca', 'scripts', 'tag-terms.mjs'), t.slug], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, `exit ${r.status} (${r.stderr})`);
  assert.match(r.stdout, new RegExp(`${t.slug}: not tagged`));
  assert.ok(readFileSync(INDEX).equals(before) && readFileSync(join(BOOKS, `${t.slug}.json`)).equals(book), 'nothing written');
});
test('rights: the Chinese books clear the rights rule (checked for 2026); the Xunzi by the owner\'s decision on Zhang Yuanji (rights.notCarried)', () => {
  const xz = byFrom('xunzi'), salt = byFrom('salt-and-iron');
  const rx = checkTranslated(xz.book, 2026);
  assert.deepEqual(rx.blocks, []);
  assert.deepEqual(xz.book.rights.notCarried, [{ name: 'Zhang Yuanji', decided: DECIDED, why: xz.book.editors.find(e => e.name === 'Zhang Yuanji').role }], 'the decision, with the editor\'s own role for why');
  assert.ok(rx.reasons.some(r => r.startsWith('Zhang Yuanji (') && r.endsWith(`carries no words into the text, by the owner's decision of ${DECIDED}`)), rx.reasons.join('; '));
  // without the decision, the series editor's death in 1959 blocks the book, as it did while it was held
  const { notCarried, ...without } = xz.book.rights;
  assert.deepEqual(checkTranslated({ ...xz.book, rights: without }, 2026).blocks, ['Zhang Yuanji died in 1959, so the UK and EU terms run to 31 December 2029']);
  // a decision with no reason or no day is no decision
  assert.equal(checkTranslated({ ...xz.book, rights: { ...without, notCarried: [{ name: 'Zhang Yuanji', decided: DECIDED }] } }, 2026).blocks.length, 1, 'no reason');
  assert.equal(checkTranslated({ ...xz.book, rights: { ...without, notCarried: [{ name: 'Zhang Yuanji', why: 'x' }] } }, 2026).blocks.length, 1, 'no day');
  assert.deepEqual(checkTranslated(salt.book, 2026).blocks, []);
  // the four of 23 December 2026 (BI-36): the Webers and the Zhenla by the death years, the paper by its licence
  for (const from of BI36) assert.deepEqual(checkTranslated(byFrom(from).book, 2026).blocks, [], `${from}: no blocks`);
  // the English's licence is the decided one or none
  assert.ok(checkTranslated({ ...salt.book, rights: { ...salt.book.rights, english: { licence: 'CC BY 4.0', url: ENGLISH_LICENCE.url, decided: DECIDED } } }, 2026).blocks.length >= 1, 'another licence blocks');
});

// ---- marks-served: the lines that say "by AI" outside the book's own page (they fail until the landing rebuilds the
// lake and the catalogue).
test('marks-served: the Master Index says a translated book\'s English is by AI (the adapter, and the committed lake)', () => {
  // the adapter, on a fixture: a book Claude translated, one term, no cast
  const dir = mkdtempSync(join(tmpdir(), 'vm-marks-'));
  try {
    mkdirSync(join(dir, 'bibliotheca', 'data', 'books'), { recursive: true });
    const fx = { slug: 'a-fixture', title: 'A Fixture', author: { name: 'An Issuer' }, translator: { name: 'Claude', kind: 'ai' }, work: { published: 301 }, dateText: '301', chapters: [{ n: 0, heading: null, paragraphs: [{ id: 'c00-p01', kind: 'para', text: 'Rome is named.', terms: [{ s: 0, e: 4, qid: 'Q220', label: 'Rome' }] }] }] };
    writeFileSync(join(dir, 'bibliotheca', 'data', 'books', 'a-fixture.json'), JSON.stringify(fx));
    writeFileSync(join(dir, 'bibliotheca', 'data', 'books', 'b-fixture.json'), JSON.stringify({ ...fx, slug: 'b-fixture', work: { published: null }, dateText: null }));
    writeFileSync(join(dir, 'bibliotheca', 'data', 'books', 'c-fixture.json'), JSON.stringify({ ...fx, slug: 'c-fixture', author: null, work: { published: null }, dateText: null }));
    const out = lakeBibliotheca({ jdpiDir: dir });
    assert.equal(out.find(m => m.source === 'bibliotheca:c-fixture').context, `Named in A Fixture (${LAKE_AI}), 1 time, as Rome`, 'no empty part in the brackets (second readers, step 4: code 5)');
    assert.equal(out.find(m => m.source === 'bibliotheca:a-fixture').context, `Named in A Fixture (An Issuer, 301; ${LAKE_AI}), 1 time, as Rome`);
    const b = out.find(m => m.source === 'bibliotheca:b-fixture');
    assert.equal(b.context, `Named in A Fixture (An Issuer; ${LAKE_AI}), 1 time, as Rome`);
    assert.ok(!('date' in b), 'no date for a book with no year');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // the committed lake: every mention of a served translated book says so, and none says "null". (The Edict's one
  // term, Augustus, is decided null and the Fixed Stars is served untagged; the Xunzi and the Salt and Iron are tagged
  // since 5 December 2026, so this half bites until the landing rebuilds the lake with them. Second readers, step 4:
  // code 6.)
  const tagged = served.filter(x => paras(x.book).some(p => p.terms.length)).map(x => x.t.slug), seen = new Set(), bad = [];
  for (const f of readdirSync(join(ROOT, 'lake', 'data', 'e')).filter(n => n.endsWith('.json'))) {
    const shard = read(join(ROOT, 'lake', 'data', 'e', f));
    for (const r of Object.values(shard)) for (const m of r.mentions || []) {
      if (m.m !== 'neo-classic') continue;
      const x = served.find(y => m.u.includes(`#book=${y.t.slug}&`));
      if (!x) continue;
      seen.add(x.t.slug);
      if (!m.c.includes(`; ${LAKE_AI})`) || m.c.includes('null')) bad.push(`${x.t.slug}: ${m.c}`);
    }
  }
  assert.deepEqual(bad, [], 'a mention of a translated book that does not say its English is by AI');
  assert.deepEqual([...seen].sort(), tagged.sort(), 'each tagged translated book is in the lake (rebuild it: node lake/scripts/build.mjs --only bibliotheca)');
});
test('marks-served: llms.txt says how many books are English translations by AI', () => {
  const n = read(INDEX).books.filter(b => b.translatorKind === 'ai').length;
  // four: the Edict and the Fixed Stars, and the Xunzi and the Salt and Iron since the owner's decision of 5 December
  // 2026 dropped their hold; eight since 23 December 2026 (BI-36: Weber's two lectures, the Zhenla fengtu ji, the Sousa
  // Santos paper)
  assert.equal(n, 8);
  assert.ok(readFileSync(join(ROOT, 'llms.txt'), 'utf8').includes(catalogueTranslated(n)), 'rebuild the catalogue: node integration/scripts/build-catalog.mjs');
});
