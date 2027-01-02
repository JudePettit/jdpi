// Bibliotheca cast (bibliotheca/scripts/cast.mjs) and the lake's Bibliotheca adapter (lake/scripts/adapters.mjs): the
// name finder, the era fit, the match, the pick and its confidence, the holds, the book-only names and the overrides
// on fixtures (no network: the Wikidata items are made up here in the shape the client keeps, trimEntity's), the
// adapter on a cast written to a temporary folder; then the cast files (bibliotheca/data/cast/*.json) against their
// contract, the lake (every 'auto' record's entity is in it, with the book's names) and the books (re-tagged with them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  extractNames, placedNames, sentenceInitial, commonWords, queries, romanOrdinals, untitled, kindOf, eraFit, lakeFirst, within, matchOf,
  candidates, confidence, hazards, holds, isLocal, overrideFor, decide, castJson, wdTime, trimEntity, nameKey, order, CAST,
  castPath, reportPath, DEFAULT_THRESHOLD, MIN_MENTIONS, KINDS, lakeAliases, report, castDecisions, shelfEntities,
  lakeWithoutCast, settings, lakeEntry,
} from '../bibliotheca/scripts/cast.mjs';
import { buildAliasIndex, loadLake, firstYear, fold, bookLake, readLake, castFeeds, tagText, tagBook, placeDecisions, placeSpans, unappliedPlaces, newStats } from '../bibliotheca/scripts/tag-terms.mjs';
import { TRANSLATED } from '../bibliotheca/scripts/translated.mjs';
import { ADOPTED, KNOWN } from '../bibliotheca/scripts/adopted.mjs';
import { adoption, castLakeBefore } from '../bibliotheca/scripts/adopt.mjs';
import { bookPath, readBook, shelfEntry, SHELF } from '../bibliotheca/scripts/shelf.mjs';
import { bibliotheca } from '../lake/scripts/adapters.mjs';
import { tidyAlias, recordAliases } from '../lake/scripts/aliases.mjs';

const read = p => JSON.parse(readFileSync(p, 'utf8'));
const ROOT = new URL('../', import.meta.url);

// ---- Fixtures: a book in little (three chapters, a note) and a lake that knows France and leaves Italy to the shelf.
const para = (id, text, kind = 'para') => ({ id, kind, text, terms: [] });
const BOOK = {
  title: 'A Test Prince', chapters: [
    { n: 1, paragraphs: [
      para('c01-p01', 'Thus Louis the Twelfth, King of France, lost Lombardy. Ferdinand of Aragon took Naples; Ferdinand of Aragon kept it.'),
      para('c01-p02', 'Therefore Pope Alexander sent Cesare Borgia into the Romagna, and Cesare Borgia took it. Fortune favours the bold, and fortune is a woman.'),
      para('c01-p03', 'Pope Alexander died, and thus Louis the Twelfth lost Italy and Lombardy. Machiavelli’s friend Messer Giorgio Scali was killed, as Messer Giorgio Scali had feared.'),
    ] },
    { n: 2, paragraphs: [
      para('c02-p01', 'The Duke of Urbino fled from Urbino. Alexander the Great and Alexander the Great’s Asia; the days of Lorenzo di Piero de’ Medici and of Lorenzo di Piero de’ Medici again.'),
      para('c02-n02', '[1] Machiavelli wrote this in exile from Italy, as Mr Burd says. Machiavelli says so again, and therefore so do we.', 'note'),
      para('c02-p03', 'Therefore the prince must act. Therefore he must not wait. Oliverotto da Fermo met Oliverotto da Fermo’s end at Sinigalia; Sinigalia saw it.'),
    ] },
  ],
};
const entity = (q, label, type, aliases = [], facts = {}) => [q, { q, label, type, aliases, facts, total: 1 }];
const LAKE = new Map([entity('Q70972', 'Kingdom of France', 'place', ['French kingdom'], { founded: '0987' }), entity('Q142', 'France', 'place', [], { founded: '1958' })]);
const INDEX = buildAliasIndex(LAKE, { decisions: { France: 'Q70972', Italy: null } });

test('names: capitalised runs with their joins, seen twice, less the lake’s terms, the shelf’s strings and common words', () => {
  const names = extractNames(BOOK, INDEX, { year: 1532 });
  const byName = new Map(names.map(n => [n.name, n]));
  assert.deepEqual(names.map(n => n.name).sort(), ['Alexander the Great', 'Cesare Borgia', 'Ferdinand of Aragon', 'Giorgio Scali', 'Lombardy', 'Lorenzo di Piero de’ Medici',
    'Louis the Twelfth', 'Machiavelli', 'Oliverotto da Fermo', 'Pope Alexander', 'Sinigalia', 'Urbino'].sort());
  // Joins (of, the, da, di, de’ with its elision), a possessive off, a title of a place is the place, an honorific goes.
  assert.equal(byName.get('Ferdinand of Aragon').mentions, 2);
  assert.equal(byName.get('Alexander the Great').mentions, 2, 'the possessive ’s is not part of the name');
  assert.equal(byName.get('Urbino').mentions, 2, '"the Duke of Urbino" names Urbino');
  assert.equal(byName.get('Giorgio Scali').mentions, 2, '"Messer" is an honorific');
  assert.equal(byName.get('Pope Alexander').mentions, 2, 'a title before a name stays with it');
  assert.equal(byName.get('Louis the Twelfth').mentions, 2, '"Thus", a sentence-initial common word, is not part of the name');
  // Machiavelli: once in the text (possessive), twice in a note; Lombardy twice. Counts and contexts.
  assert.equal(byName.get('Machiavelli').mentions, 3);
  assert.equal(byName.get('Machiavelli').notesOnly, false);
  assert.deepEqual(byName.get('Machiavelli').first, { ch: 1, p: 'c01-p03' });
  assert.match(byName.get('Lombardy').contexts[0], /^c01-p01: .*\[Lombardy\]/);
  for (const n of ['France', 'King', 'Italy', 'Fortune', 'Therefore', 'Burd', 'Naples', 'Romagna', 'Asia', 'Thus', 'Mr Burd']) assert.ok(!byName.has(n), `${n} is not a cast name`);
  assert.equal(MIN_MENTIONS, 2);
  // The building blocks.
  assert.equal(sentenceInitial('He went. Then Louis came', 9), true);
  assert.equal(sentenceInitial('He went, then Louis came', 14), false);
  assert.equal(sentenceInitial('[1] Machiavelli wrote', 4), true, 'after a note’s marker');
  assert.equal(sentenceInitial('line one\nLine two', 9), true, 'a line of verse');
  assert.ok(commonWords(BOOK).has('fortune') && !commonWords(BOOK).has('lombardy'));
});

test('queries: the name as written, with Roman numerals, without its title', () => {
  assert.equal(romanOrdinals('Louis the Twelfth'), 'Louis XII');
  assert.equal(romanOrdinals('Pope Julius the Second'), 'Pope Julius II');
  assert.equal(untitled('Pope Julius'), 'Julius');
  assert.equal(untitled('Cesare Borgia'), null);
  assert.deepEqual(queries('Pope Julius the Second'), ['Pope Julius the Second', 'Pope Julius II', 'Julius the Second', 'Julius II']);
  assert.deepEqual(queries('Cesare Borgia'), ['Cesare Borgia']);
  assert.equal(nameKey('The Niccolò  Machiavelli'), 'niccolo machiavelli');
});

// Wikidata items in the client's shape (trimEntity) and the labels of their classes.
const CLASSES = new Map([['Q5', 'human'], ['Q11424', 'film'], ['Q515', 'city'], ['Q3024240', 'historical country'], ['Q178561', 'battle'], ['Q3305213', 'painting'],
  ['Q12308941', 'male given name'], ['Q13417114', 'noble family'], ['Q4271324', 'mythological character'], ['Q178885', 'deity'], ['Q4167410', 'Wikimedia disambiguation page']]);
const item = (id, label, p31, dates = {}, sitelinks = 50, aliases = [], description = '') => ({ id, label, description, aliases, p31: [p31], dates, sitelinks, wiki: label });
const ITEMS = new Map([
  item('Q1', 'Cesare Borgia', 'Q5', { born: '1980' }, 0, [], 'materials science researcher'),
  item('Q2', 'Cesare Borgia', 'Q5', { born: '1475-09-13', died: '1507-03-12' }, 65, ['Caesar Borgia'], 'Duke of Romagna'),
  item('Q3', 'Cesare Borgia', 'Q11424', { published: '1912' }, 3, [], '1912 film'),
  item('Q4', 'Francesco Sforza', 'Q5', { born: '1491', died: '1512' }, 11),
  item('Q5x', 'Francesco I Sforza', 'Q5', { born: '1401-07-23', died: '1466-03-08' }, 45),
  item('Q6', 'Pandolfo', 'Q5', { died: '1299' }, 0, [], 'archbishop'),
  item('Q7', 'Pandolfo Petrucci', 'Q5', { born: '1452', died: '1512' }, 10),
  item('Q8', 'Alexander', 'Q515', {}, 5, [], 'a small town far away'),
  item('Q9', 'Alexander the Great', 'Q5', { born: '-0356-07-20', died: '-0323-06-10' }, 262, ['Alexander']),
  item('Q10', 'Alexander VI', 'Q5', { born: '1431', died: '1503-08-18' }, 104, ['Pope Alexander VI.']),
  item('Q11', 'Duchy of Urbino', 'Q3024240', { founded: '1443', dissolved: '1631' }, 40),
  item('Q12', 'Battle of Agnadello', 'Q178561', { date: '1509-05-14' }, 20, ['Vaila']),
  item('Q13', 'Theseus', 'Q4271324', {}, 90),
  item('Q14', 'Alexander', 'Q12308941', {}, 31, [], 'male given name'),
  item('Q15', 'The Prince', 'Q3305213', { founded: '1513' }, 100, ['Il Principe']),
  item('Q16', 'Orsini', 'Q13417114', {}, 32),
  item('Q17', 'God', 'Q178885', {}, 266),
  item('Q18', 'Ferrara', 'Q515', {}, 120),
  item('Q19', 'Ferrara', 'Q515', {}, 30, [], 'a city in another country'),
].map(e => [e.id, e]));
const ERA = { era: [1494, 1527], bound: 1527 };

test('era: alive or standing in the era best, earlier next, undated last; anything dated after the bound out', () => {
  const fit = (id, kind) => eraFit(ITEMS.get(id), kind, ERA);
  assert.equal(fit('Q2', 'person').fit, 1, 'Cesare Borgia lived in the era');
  assert.equal(fit('Q5x', 'person').fit, 0.9, 'Francesco I Sforza died before it');
  assert.equal(fit('Q9', 'person').fit, 0.9, 'Alexander the Great: 356 BC');
  assert.equal(fit('Q1', 'person').fit, 0, 'born 1980');
  assert.match(fit('Q1', 'person').why, /first dated 1980, after 1527/);
  assert.equal(fit('Q3', 'work').fit, 0, 'a film of 1912');
  assert.equal(fit('Q11', 'polity').fit, 1, 'the Duchy of Urbino stood in the era');
  assert.equal(fit('Q12', 'battle').fit, 1, 'Agnadello, 1509');
  assert.equal(fit('Q18', 'place').fit, 0.6, 'undated');
  assert.equal(eraFit(ITEMS.get('Q13'), 'person', { ...ERA, legendary: true }).fit, 0.9, 'of legend');
  assert.equal(eraFit({ dates: { founded: '1530' } }, 'polity', ERA).fit, 0, 'founded after the end of the era');
  assert.equal(eraFit({ dates: { founded: '1530' } }, 'polity', { ...ERA, bound: 1532 }).fit, 0.9, 'a note’s name is bound by the publication');
  assert.equal(lakeFirst({ born: '-0356-07-20', died: '-0323' }), -356);
  assert.equal(lakeFirst({ died: '1507' }), null, 'as tag-terms.mjs: a death alone dates nothing');
  assert.equal(lakeFirst({ published: '1912' }), null, 'nor does a publication date, which the lake does not keep');
  assert.equal(firstYear({ born: '-0356-07-20' }), lakeFirst({ born: '-0356-07-20' }), 'the cast reads the era as the tagger does');
});

test('kinds: person, place, polity, battle, war, organisation or work, from the classes’ labels; a deity, a film or a given name is none', () => {
  const kind = id => kindOf(ITEMS.get(id), CLASSES).kind;
  assert.deepEqual(['Q2', 'Q18', 'Q11', 'Q12', 'Q16', 'Q15', 'Q13'].map(kind), ['person', 'place', 'polity', 'battle', 'organisation', 'work', 'person']);
  assert.equal(kindOf(ITEMS.get('Q13'), CLASSES).legendary, true);
  for (const id of ['Q3', 'Q14', 'Q17']) assert.equal(kind(id), null, id);
  assert.deepEqual(KINDS, ['person', 'place', 'polity', 'battle', 'war', 'organisation', 'work']);
});

test('match: label, alias, the words in order (none of them only a place after "of"), without the title, or a prefix', () => {
  assert.equal(matchOf(ITEMS.get('Q2'), 'Cesare Borgia'), 'label');
  assert.equal(matchOf(ITEMS.get('Q2'), 'Caesar Borgia'), 'alias');
  assert.equal(matchOf(ITEMS.get('Q5x'), 'Francesco Sforza'), 'words');
  assert.equal(matchOf(ITEMS.get('Q7'), 'Pandolfo'), 'word');
  assert.equal(matchOf(ITEMS.get('Q10'), 'Alexander the Sixth'), 'label', 'the Roman-numeral form of the name');
  assert.equal(matchOf(ITEMS.get('Q10'), 'Pope Alexander'), 'words');
  assert.equal(matchOf(ITEMS.get('Q11'), 'Urbino', { searched: false }), null, 'a pooled item must match: Urbino is only the place after "of"');
  assert.equal(matchOf(ITEMS.get('Q11'), 'Urbino'), 'prefix', 'what the search returned matches at least by its start');
  assert.equal(within('Philip of Macedon', 'Philip II of Macedon'), true);
  assert.equal(within('Romagna', 'Duke of Romagna'), false);
  assert.equal(within('Fermo', 'Oliverotto da Fermo'), false);
  assert.equal(within('Sforza', 'Francesco I Sforza'), true);
});

const evaluate = (name, ids, extra = {}) => candidates(name, ids, ITEMS, CLASSES, { ...ERA, ...extra });

test('pick: the well known referent over an obscure namesake, the era between equals, a namesake out', () => {
  const cb = evaluate('Cesare Borgia', ['Q1', 'Q2', 'Q3']);
  assert.equal(cb[0].q, 'Q2');
  assert.deepEqual(cb.filter(c => c.rejected).map(c => c.q).sort(), ['Q1', 'Q3'], 'the researcher born 1980 and the film of 1912');
  const fs = evaluate('Francesco Sforza', ['Q4', 'Q5x']);
  assert.equal(fs[0].q, 'Q5x', 'Francesco I Sforza (45 sitelinks, by his words) over a Francesco Sforza of 11 (by his label)');
  assert.ok(holds('Francesco Sforza', fs[0], fs[1]).some(h => /close behind/.test(h)), 'and held: the namesake is close behind');
  const al = evaluate('Alexander', ['Q8', 'Q9', 'Q14']);
  assert.equal(al[0].q, 'Q9');
  assert.match(al.find(c => c.q === 'Q8').rejected, /undated and little known/, 'a small undated town of that name is a namesake');
  assert.match(al.find(c => c.q === 'Q14').rejected, /not a person/, 'a given name is no one');
  // The book's other names' picks are candidates: "Pandolfo" is the book's Pandolfo Petrucci, not the archbishop.
  const pa = evaluate('Pandolfo', ['Q6'], { pooled: ['Q7', 'Q2'] });
  assert.equal(pa[0].q, 'Q7');
  assert.ok(!pa.some(c => c.q === 'Q2'), 'a pooled item that does not match is no candidate');
  assert.equal(evaluate('Theseus', ['Q13'])[0].era, 0.9, 'of legend');
  assert.equal(evaluate('Ferrara', ['Q18', 'Q19'])[0].q, 'Q18');
});

test('confidence: the match, the era, how well known, the mentions and the lead; and the holds', () => {
  const [cb] = evaluate('Cesare Borgia', ['Q1', 'Q2', 'Q3']);
  const c = confidence(cb, null, 9);
  assert.ok(c.score >= DEFAULT_THRESHOLD && c.score <= 1, `${c.score}`);
  assert.match(c.why, /the name is its label; 1475–1507, in the era 1494–1527; 65 sitelinks; 9 mentions; no other candidate/);
  const few = confidence(cb, null, 2), many = confidence(cb, null, 16);
  assert.ok(few.score < c.score && c.score < many.score, 'more mentions, more confidence');
  const [ur] = evaluate('Urbino', ['Q11']);
  assert.ok(holds('Urbino', ur, null).includes('only the start of its name matches'), 'a prefix match is held');
  const [fe] = evaluate('Ferrara', ['Q19']);
  assert.ok(holds('Ferrara', fe, null).some(h => /one-word name for an item known to 30 sites/.test(h)));
  const [ag] = evaluate('Vaila', ['Q12']);
  assert.ok(holds('Vaila', ag, null).some(h => /one-word name/.test(h)), 'Agnadello is known to 20 sites');
  const rivals = [{ q: 'Q9', label: 'Alexander the Great', names: ['Alexander the Great'] }, { q: 'Q10', label: 'Alexander VI', names: ['Alexander the Sixth'] }];
  assert.ok(holds('Alexander', evaluate('Alexander', ['Q9'])[0], null, { bookRivals: rivals }).some(h => /longer names give "Alexander" to Q9 .* and Q10/.test(h)));
  // Hazards: a name the tagger would match as a common word of the book, or a string that tags something else now.
  const [pr] = evaluate('Il Principe', ['Q15']);
  assert.deepEqual(hazards(pr, ['Il Principe'], { common: new Set(['prince']), termStrings: new Map() }), ['"Prince" is a common word of the book']);
  assert.deepEqual(hazards(cb, ['Cesare Borgia'], { common: new Set(), termStrings: new Map([['Caesar Borgia', 'Q999']]) }), ['"Caesar Borgia" tags Q999 in the book now']);
});

test('aliases: the lake keeps an abbreviation’s full stop and drops a regnal number’s, as the cast reads them', () => {
  // lake/scripts/aliases.mjs, shared by build.mjs (record) and the cast (lakeAliases). Trimming every trailing stop
  // made William Withering's "With." the word "With", a term at every sentence it opens in ten books.
  assert.equal(tidyAlias('With.'), 'With.');
  assert.equal(tidyAlias('Oxon.'), 'Oxon.');
  assert.equal(tidyAlias('Lond.'), 'Lond.');
  assert.equal(tidyAlias('J. R. M.'), 'J. R. M.', 'an initial is not a regnal number');
  assert.equal(tidyAlias('Alexander VI.'), 'Alexander VI');
  assert.equal(tidyAlias('Pope Leo X.,'), 'Pope Leo X');
  assert.equal(tidyAlias('second Italian War (1499–1501),'), 'second Italian War (1499–1501)');
  assert.equal(tidyAlias('Venice;  '), 'Venice');
  assert.deepEqual(recordAliases(['Alexander VI.', 'With.', 'Rodrigo Borgia', 'Rodrigo Borgia', 'Alexander VI', 'a', 'b', 'c'], 'Alexander VI', ['Pope Alexander', 'With.', 'Alexander VI']),
    ['With.', 'Rodrigo Borgia', 'a', 'Pope Alexander'], 'the first six, tidied, less the label and repeats, then the module’s own names');
  assert.deepEqual(lakeAliases({ label: 'William Withering', aliases: ['With.', 'W. Withering,'] }), ['With.', 'W. Withering']);
});

test('book-only names: a given name (alone or after a regnal title) the item does not have on Wikidata stays the book’s', () => {
  assert.equal(isLocal('Pandolfo', ITEMS.get('Q7'), true), true);
  assert.equal(isLocal('Alexander', ITEMS.get('Q9'), true), false, 'Wikidata gives Alexander the Great that alias');
  assert.equal(isLocal('Pope Alexander', ITEMS.get('Q10'), true), true);
  assert.equal(isLocal('Cesare Borgia', ITEMS.get('Q2'), false), false);
});

const row = (name, ids, extra = {}) => ({ name, spellings: [], mentions: 4, initial: 0, notesOnly: false, first: { ch: 1, p: 'c01-p01' }, contexts: [`c01-p01: …[${name}]…`], cands: evaluate(name, ids), override: null, givenName: false, ...extra });

test('decide: auto over the threshold and unheld, review under it, one record per entity and decision; overrides win', () => {
  const resolved = [
    row('Cesare Borgia', ['Q1', 'Q2', 'Q3'], { mentions: 9 }),
    row('Caesar Borgia', ['Q2'], { mentions: 2, first: { ch: 2, p: 'c02-p03' } }),
    row('Alexander', ['Q9', 'Q14'], { mentions: 20 }),
    row('Alexander the Great', ['Q9']),
    row('Alexander the Sixth', ['Q10']),
    row('Urbino', ['Q11']),
    row('Vaila', ['Q12'], { override: { name: 'Vaila', qid: 'Q12', note: 'the battle' } }),
    row('Il Principe', ['Q15'], { override: { name: 'Il Principe', decision: 'skip', note: 'the book itself' } }),
    row('Testina', []),
    row('God', ['Q17']),
    row('Pandolfo', ['Q6', 'Q7'], { cands: evaluate('Pandolfo', ['Q6'], { pooled: ['Q7'] }), givenName: true, override: { name: 'Pandolfo', qid: 'Q7', note: 'Petrucci' } }),
    row('Theseus', ['Q13'], { spellings: ['THESEUS'], override: { name: 'Theseus', local: true, note: 'the book’s own: other books’ Theseus is another' } }),
  ];
  const { records, skipped, unresolved, counts } = decide(resolved, { threshold: DEFAULT_THRESHOLD });
  const rec = (q, d) => records.find(r => r.qid === q && r.decision === d);
  assert.deepEqual([rec('Q2', 'auto').name, rec('Q2', 'auto').aliases, rec('Q2', 'auto').mentions], ['Cesare Borgia', ['Caesar Borgia'], 11], 'two names of one man, one record');
  assert.deepEqual(rec('Q2', 'auto').first, { ch: 1, p: 'c01-p01' });
  assert.ok(rec('Q9', 'review'), '"Alexander" is held: the book gives the word to two men');
  assert.ok(rec('Q9', 'auto') && rec('Q10', 'auto'));
  assert.equal(rec('Q11', 'review').name, 'Urbino', 'a prefix match waits for a human');
  assert.equal(rec('Q12', 'auto').name, 'Vaila', 'an override names the item');
  assert.match(rec('Q12', 'auto').why, /^override: the battle/);
  assert.deepEqual(rec('Q7', 'auto').local, ['Pandolfo'], 'a given name stays the book’s');
  assert.deepEqual(rec('Q13', 'auto').local, ['Theseus', 'THESEUS'], 'an override’s "local" keeps every form of the name the book’s, though the item has it');
  assert.deepEqual(skipped.map(s => [s.name, s.qid, s.note]), [['Il Principe', 'Q15', 'the book itself']]);
  assert.deepEqual(unresolved.map(u => [u.name, u.why]), [['Testina', 'Wikidata has no item of that name'], ['God', 'no candidate is a person, place, polity, battle, war, organisation or work']]);
  assert.deepEqual(counts, { names: 12, resolved: 9, entities: records.length, auto: records.filter(r => r.decision === 'auto').length, review: records.filter(r => r.decision === 'review').length, unresolved: 2, skipped: 1 });
  // A human's override cannot bring in what the tagger and the data test would refuse.
  const late = decide([row('Cesare Borgia', ['Q1'], { override: { name: 'Cesare Borgia', qid: 'Q1', note: 'wrong' } })]).records[0];
  assert.equal(late.decision, 'review');
  assert.match(late.why, /but first dated 1980, after 1527/);
  // Its "late": true lets in an item dated after the bound that the book names all the same (the Federalist's Vermont).
  const letIn = evaluate('Cesare Borgia', ['Q1'], { late: new Set(['Q1']) });
  assert.equal(letIn[0].rejected, undefined);
  assert.equal(decide([row('Cesare Borgia', ['Q1'], { cands: letIn, override: { name: 'Cesare Borgia', qid: 'Q1', late: true, note: 'it is he' } })]).records[0].decision, 'auto');
  assert.throws(() => overrideFor([{ name: 'x', qid: 'Q9', late: 1 }], 'x'), /"late" is true or false/);
  // Overrides: the last for a name, else one for the entity; a malformed one is refused.
  const os = [{ name: 'Vaila', decision: 'review' }, { name: 'vaila', qid: 'Q12' }, { qid: 'Q2', decision: 'skip' }];
  assert.deepEqual(overrideFor(os, 'Vaila', null), { name: 'vaila', qid: 'Q12' });
  assert.deepEqual(overrideFor(os, 'Caesar Borgia', 'Q2'), { qid: 'Q2', decision: 'skip' });
  assert.throws(() => overrideFor([{ name: 'X', decision: 'maybe' }], 'X'), /auto, review or skip/);
  assert.throws(() => overrideFor([{ note: 'nothing' }], 'X'), /a name or a qid/);
  assert.throws(() => overrideFor([{ name: 'X', qid: 'P31' }], 'X'), /not a Wikidata ID/);
  assert.throws(() => overrideFor([{ name: 'X', local: 'yes' }], 'X'), /"local" is true or false/);
  assert.throws(() => overrideFor([{ qid: 'Q1', local: true }], 'X', 'Q1'), /a name's/);
  // A shelf decision that gives a name to an entity the cast feeds is the cast's to find (its record and the entity
  // stay); the rest are the shelf's, an entity's decision among them.
  const decisions = { France: 'Q70972', 'San Giorgio': 'Q966188', Naples: 'Q173065', Italy: null, Q30974: null };
  assert.deepEqual(castDecisions(decisions, { previous: { records: [{ qid: 'Q966188', decision: 'auto' }, { qid: 'Q70972', decision: 'review' }] }, overrides: [{ name: 'Naples', qid: 'Q173065', local: true }, { name: 'Rouen', qid: 'Q30974', decision: 'skip' }] }),
    { France: 'Q70972', Italy: null, Q30974: null });
  assert.deepEqual(castDecisions(decisions), decisions, 'with no cast yet, every decision is the shelf’s');
});

test('report: the book-only names with the shelf decisions that give them back, and those it proposes none for', () => {
  const r = (name, qid, label, local) => ({ name, aliases: [], local, qid, label, type: 'person', dates: {}, description: '', mentions: 3, first: { ch: 1, p: 'c01-p01' }, contexts: [], confidence: 0.9, decision: 'auto', why: '' });
  const cast = { title: 'T', threshold: 0.75, era: [1494, 1527], bound: { text: 1532, notes: 1532 }, counts: { names: 3, resolved: 3, entities: 3, auto: 3, review: 0, unresolved: 0, skipped: 0 },
    overrides: [{ name: 'Charles', shelf: false, note: 'three kings' }, { name: 'Cyrus', qid: 'Q8423', local: true, note: 'Cyrus the Great' }],
    records: [r('Charles', 'Q134452', 'Charles VIII of France', ['Charles']), r('Cyrus', 'Q8423', 'Cyrus the Great', ['Cyrus']), r('Julian', 'Q1440', 'Didius Julianus', ['Julian'])], skipped: [], unresolved: [] };
  const text = report(cast, { decisions: { Cyrus: 'Q8423' } });
  assert.match(text, /^ {2}"Cyrus": 'Q8423', \/\/ Cyrus the Great \(in the shelf\)$/m);
  assert.match(text, /^ {2}"Julian": 'Q1440', \/\/ Didius Julianus$/m);
  assert.doesNotMatch(text, /"Charles": 'Q134452'/, 'no decision proposed for a name the book gives to others too');
  assert.match(text, /None proposed for 1[^\n]*\n {4}"Charles" \(Q134452 Charles VIII of France\): three kings/);
});

// The step 7 books of 6 December 2026: about thirty real people in Böhm-Bawerk's Karl Marx stand once only (Wieser,
// Lexis, Lafargue), so a book may set its own minMentions in its cast file's header, as it sets its threshold.
test('settings: minMentions is MIN_MENTIONS unless the cast file or the run sets it, kept from run to run and written into the head', () => {
  assert.deepEqual(settings(null), { threshold: DEFAULT_THRESHOLD, minMentions: MIN_MENTIONS }, 'a new cast: the defaults');
  assert.deepEqual(settings({ threshold: 0.8 }), { threshold: 0.8, minMentions: 2 }, 'a cast file made before the setting: twice');
  assert.deepEqual(settings(null, { minMentions: 1 }), { threshold: DEFAULT_THRESHOLD, minMentions: 1 }, 'the run’s --min-mentions');
  assert.deepEqual(settings({ threshold: 0.75, minMentions: 1 }), { threshold: 0.75, minMentions: 1 }, 'the file’s, kept by a later run');
  assert.deepEqual(settings({ minMentions: 1 }, { minMentions: 3 }).minMentions, 3, 'the run’s takes the file’s place');
  for (const bad of [0, 1.5, '1', -1]) assert.throws(() => settings(null, { minMentions: bad }), /a whole number/);
  // Seen once: Mr Burd (an honorific off) and Romagna, Asia and Naples, which the fixture's lake does not know, come in;
  // a name seen twice is counted as before, and a common word or a shelf string stays out however often it stands.
  const once = new Map(extractNames(BOOK, INDEX, { year: 1532, minMentions: 1 }).map(n => [n.name, n]));
  for (const n of ['Burd', 'Romagna', 'Asia', 'Naples', 'Lombardy', 'Machiavelli']) assert.ok(once.has(n), `${n} is a name seen at least once`);
  assert.equal(once.get('Burd').mentions, 1);
  assert.equal(once.get('Machiavelli').mentions, 3);
  for (const n of ['France', 'Italy', 'Fortune', 'Therefore', 'Thus']) assert.ok(!once.has(n), `${n} is still no cast name`);
  assert.ok(extractNames(BOOK, INDEX, { year: 1532 }).every(n => once.has(n.name)), 'every name seen twice is seen once');
  const head = castJson({ slug: 't', title: 'T', threshold: 0.75, minMentions: 1, overrides: [], records: [], skipped: [], unresolved: [] });
  assert.match(head, /^ "threshold": 0\.75,\n "minMentions": 1,$/m, 'written into the head beside the threshold');
  const text = report({ title: 'T', threshold: 0.75, minMentions: 1, era: [1494, 1527], bound: { text: 1532, notes: 1532 }, counts: { names: 0, resolved: 0, entities: 0, auto: 0, review: 0, unresolved: 0, skipped: 0 }, overrides: [], records: [], skipped: [], unresolved: [] });
  assert.match(text, /^T: the cast — 0 names the lake does not know, seen at least once/);
});

test('the file: the head a field a line, every override, record and name on a line; Wikidata’s answers trimmed', () => {
  const cast = { slug: 't', title: 'T', threshold: 0.75, overrides: [{ name: 'A', qid: 'Q1', note: 'n' }], records: [{ name: 'A', qid: 'Q1' }, { name: 'B', qid: 'Q2' }], skipped: [], unresolved: [{ name: 'C' }] };
  const text = castJson(cast);
  assert.deepEqual(JSON.parse(text), cast);
  assert.deepEqual(text.split('\n').filter(l => /^ {2}\{/.test(l)).length, 4, 'an override, two records and an unresolved name');
  assert.equal(wdTime({ time: '+1475-09-13T00:00:00Z', precision: 11 }), '1475-09-13');
  assert.equal(wdTime({ time: '-0356-07-20T00:00:00Z', precision: 11 }), '-0356-07-20');
  assert.equal(wdTime({ time: '+1494-00-00T00:00:00Z', precision: 9 }), '1494');
  const e = trimEntity({ id: 'Q2', labels: { en: { value: 'Cesare Borgia' } }, descriptions: {}, aliases: { en: [{ value: 'Caesar Borgia' }] },
    claims: { P31: [{ mainsnak: { datavalue: { value: { id: 'Q5' } } } }, { rank: 'deprecated', mainsnak: { datavalue: { value: { id: 'Q1' } } } }],
      P569: [{ mainsnak: { datavalue: { value: { time: '+1475-09-13T00:00:00Z', precision: 11 } } } }],
      P27: [{ mainsnak: { datavalue: { value: { id: 'Q148540' } } } }], P106: [{ mainsnak: { datavalue: { value: { id: 'Q82955' } } } }] },
    sitelinks: { enwiki: { title: 'Cesare Borgia' }, itwiki: { title: 'Cesare Borgia' } } });
  // The relations that bring a related entity into a book's lake (citizenship here; an occupation does not).
  assert.deepEqual(e, { id: 'Q2', label: 'Cesare Borgia', description: '', aliases: ['Caesar Borgia'], p31: ['Q5'], dates: { born: '1475-09-13' }, sitelinks: 2, wiki: 'Cesare Borgia', rel: ['Q148540'] });
  assert.equal(order({ ch: 7, p: 'c07-n12' }), 7012);
});

test('adapter: one mention per book and entity for the auto records, linked to Augmented Books, with the book’s names but not its own', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cast-'));
  try {
    mkdirSync(join(dir, 'bibliotheca/data/cast'), { recursive: true });
    const records = [
      { name: 'Cesare Borgia', aliases: ['Duke Valentino', 'Cesare'], local: ['Cesare'], qid: 'Q2', label: 'Cesare Borgia', mentions: 9, first: { ch: 7, p: 'c07-p04' }, decision: 'auto' },
      { name: 'Valentino', aliases: [], local: ['Valentino'], qid: 'Q2', label: 'Cesare Borgia', mentions: 2, first: { ch: 3, p: 'c03-p24' }, decision: 'auto' },
      { name: 'Alexander', aliases: [], local: [], qid: 'Q9', label: 'Alexander the Great', mentions: 20, first: { ch: 3, p: 'c03-p17' }, decision: 'review' },
    ];
    writeFileSync(join(dir, 'bibliotheca/data/cast/t.json'), castJson({ slug: 't', title: 'T', author: 'A', year: 1532, threshold: 0.75, overrides: [], records, skipped: [], unresolved: [] }));
    writeFileSync(join(dir, 'bibliotheca/data/cast/t.txt'), 'the report, which the adapter does not read');
    const ms = bibliotheca({ jdpiDir: dir });
    assert.equal(ms.length, 1, 'one entity, its two records together; the review record is not fed');
    assert.deepEqual(ms[0], {
      key: { qid: 'Q2' }, label: 'Cesare Borgia', module: 'neo-classic', source: 'bibliotheca:t',
      url: 'https://jdpi.pages.dev/bibliotheca/neo/index.html#book=t&ch=3&p=c03-p24&t=Q2', date: '1532',
      context: 'Named in T (A, 1532), 11 times, as Cesare Borgia, Duke Valentino, Cesare, Valentino', aliases: ['Cesare Borgia', 'Duke Valentino'],
    });
    assert.deepEqual(bibliotheca({ jdpiDir: join(dir, 'nowhere') }), [], 'no casts, no mentions');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('adapter: every entity the reader tags in a book counts there, as often as it is tagged, cast or not (the Prince’s Milan)', () => {
  // Until November 2026 the adapter read the casts alone, so "Milan", tagged twenty times in the Prince as the Duchy of
  // Milan (an entry the lake had from another module), showed "Appears in Vitruvian Manager · 0".
  const dir = mkdtempSync(join(tmpdir(), 'cast-'));
  try {
    mkdirSync(join(dir, 'bibliotheca/data/cast'), { recursive: true });
    mkdirSync(join(dir, 'bibliotheca/data/books'), { recursive: true });
    const records = [
      { name: 'Cesare Borgia', aliases: ['Duke Valentino'], local: [], qid: 'Q2', label: 'Cesare Borgia', mentions: 9, first: { ch: 7, p: 'c07-p04' }, decision: 'auto' },
      { name: 'Hannibal', aliases: [], local: [], qid: 'Q3', label: 'Hannibal', mentions: 3, first: { ch: 17, p: 'c17-p05' }, decision: 'auto' },
    ];
    writeFileSync(join(dir, 'bibliotheca/data/cast/t.json'), castJson({ slug: 't', title: 'T', author: 'A', year: 1532, threshold: 0.75, overrides: [], records, skipped: [], unresolved: [] }));
    const tag = (text, s, qid, label) => ({ s: text.indexOf(s), e: text.indexOf(s) + s.length, qid, label });
    const p1 = 'The Duke Valentino took Milan.', p2 = 'The Milanese and Milan; Cesare Borgia again.';
    const book = (slug, title, author, published) => ({ slug, title, author: { name: author }, work: { published }, chapters: [
      { n: 1, heading: 'Chapter I', paragraphs: [{ id: 'c01-p01', kind: 'para', text: 'Nothing here.', terms: [] }, { id: 'c01-p02', kind: 'para', text: p1, terms: [tag(p1, 'Duke Valentino', 'Q2', 'Cesare Borgia'), tag(p1, 'Milan', 'Q153529', 'Duchy of Milan')] }] },
      { n: 3, paragraphs: [{ id: 'c03-p01', kind: 'para', text: p2, terms: [tag(p2, 'Milanese', 'Q153529', 'Duchy of Milan'), { ...tag(p2, 'Milan;', 'Q153529', 'Duchy of Milan'), e: p2.indexOf('Milan;') + 5 }, tag(p2, 'Cesare Borgia', 'Q2', 'Cesare Borgia')] }] },
    ] });
    writeFileSync(join(dir, 'bibliotheca/data/books/t.json'), JSON.stringify(book('t', 'T', 'A', 1532)));
    writeFileSync(join(dir, 'bibliotheca/data/books/u.json'), JSON.stringify(book('u', 'U', 'Thucydides', -400)));
    const ms = bibliotheca({ jdpiDir: dir }), at = (slug, q) => ms.filter(m => m.source === `bibliotheca:${slug}` && m.key.qid === q);
    assert.equal(ms.length, 5, 'the cast’s two and Milan in t, Borgia and Milan in u (no cast): one mention per book and entity');
    assert.deepEqual(at('t', 'Q153529'), [{ key: { qid: 'Q153529' }, label: 'Duchy of Milan', module: 'neo-classic', source: 'bibliotheca:t',
      url: 'https://jdpi.pages.dev/bibliotheca/neo/index.html#book=t&ch=1&p=c01-p02&t=Q153529', date: '1532',
      context: 'Named in T (A, 1532), 3 times, as Milan, Milanese', aliases: [],
      // Where in the book (MI-10, BI-19): each chapter it is tagged in, its first paragraph there, the times, the heading.
      where: [[1, 'c01-p02', 1, 'Chapter I'], [3, 'c03-p01', 2, null]] }], 'a tag the lake knew from elsewhere counts, at its first tag, with where in the book');
    const borgia = at('t', 'Q2');
    assert.equal(borgia.length, 1);
    assert.equal(borgia[0].context, 'Named in T (A, 1532), 2 times, as Duke Valentino, Cesare Borgia', 'a cast entity the book is tagged with counts its tags');
    assert.equal(borgia[0].url, 'https://jdpi.pages.dev/bibliotheca/neo/index.html#book=t&ch=1&p=c01-p02&t=Q2', 'and opens at its first tag');
    assert.deepEqual(borgia[0].aliases, ['Cesare Borgia', 'Duke Valentino'], 'the cast’s names still fed');
    assert.equal(at('t', 'Q3')[0].context, 'Named in T (A, 1532), 3 times, as Hannibal', 'a cast record not tagged yet counts by the cast');
    assert.equal(at('t', 'Q3')[0].where, undefined, 'and has no chapters to give');
    assert.deepEqual(borgia[0].where, [[1, 'c01-p02', 1, 'Chapter I'], [3, 'c03-p01', 1, null]]);
    assert.equal(at('u', 'Q153529')[0].context, 'Named in U (Thucydides, 400 BC), 3 times, as Milan, Milanese', 'a book with no cast');
    assert.deepEqual(at('u', 'Q2')[0].aliases, [], 'no cast, no names fed');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- The cast files, the lake and the books.
const casts = existsSync(CAST) ? readdirSync(CAST).filter(f => f.endsWith('.json')).map(f => read(join(CAST, f))) : [];

test('built: every cast file follows its contract, written by castJson, under 2 MB, with its report beside it', () => {
  assert.ok(casts.length >= 1, 'The Prince has a cast');
  for (const cast of casts) {
    const path = castPath(cast.slug);
    assert.equal(readFileSync(path, 'utf8'), castJson(cast), `${cast.slug}: one record per line`);
    assert.ok(statSync(path).size < 2 * 1024 * 1024, `${cast.slug}: under 2 MB`);
    assert.ok(existsSync(reportPath(cast.slug)) && readFileSync(reportPath(cast.slug), 'utf8').startsWith(`${cast.title}: the cast`), `${cast.slug}: the report`);
    for (const k of ['slug', 'title', 'author', 'year', 'era', 'bound', 'generated', 'threshold', 'rules', 'counts', 'overrides', 'records', 'skipped', 'unresolved']) assert.ok(k in cast, `${cast.slug} has ${k}`);
    assert.ok(cast.threshold > 0 && cast.threshold <= 1);
    assert.ok(!('minMentions' in cast) || (Number.isInteger(cast.minMentions) && cast.minMentions >= 1), `${cast.slug}: minMentions, a whole number, 1 or more`);
    assert.ok(existsSync(bookPath(cast.slug)), `${cast.slug}: the book is built`);
    const book = readBook(cast.slug);
    assert.deepEqual([cast.title, cast.year, cast.era], [book.title, book.work.published, book.era], `${cast.slug}: the book's own title, year and era`);
    const ids = new Set(book.chapters.flatMap(c => c.paragraphs.map(p => p.id)));
    for (const o of cast.overrides) { overrideFor([o], o.name || '', o.qid); assert.ok(o.note, `${cast.slug}: override ${JSON.stringify(o)} says why`); }
    const qids = new Map();
    for (const r of cast.records) {
      const at = `${cast.slug} ${r.name}`;
      for (const k of ['name', 'aliases', 'local', 'qid', 'label', 'type', 'dates', 'description', 'mentions', 'first', 'contexts', 'confidence', 'decision', 'why']) assert.ok(k in r, `${at} has ${k}`);
      assert.match(r.qid, /^Q[1-9]\d*$/, at);
      assert.ok(['auto', 'review'].includes(r.decision), at);
      assert.ok(KINDS.includes(r.type) || /^override/.test(r.why), `${at}: a ${r.type}`);
      assert.ok(r.confidence >= 0 && r.confidence <= 1, at);
      // A "placed" event (a battle, a council) may stand on one place, and is one to the lake: a conflict, an event, a schism (an idea), or a captivity (a period).
      const event = (cast.overrides || []).some(o => o.event && o.qid === r.qid);
      assert.ok(r.mentions >= (event ? 1 : settings(cast).minMentions), at);
      if (event) assert.ok(['conflict', 'event', 'topic', 'idea', 'period'].includes(r.lake?.type), `${at}: an "event" override's item is ${r.lake?.type}`);
      assert.ok(ids.has(r.first.p) && r.first.p.startsWith(`c${String(r.first.ch).padStart(2, '0')}-`), `${at}: first named at ${r.first.p}`);
      assert.ok(r.local.every(s => [r.name, ...r.aliases].includes(s)), `${at}: its book-only names are its names`);
      // Auto means over the threshold and unheld, or a human's override; review means neither.
      if (r.decision === 'auto') assert.ok((r.confidence >= cast.threshold && !/held:/.test(r.why)) || /^override/.test(r.why), `${at}: auto at ${r.confidence}: ${r.why}`);
      else assert.ok(r.confidence < cast.threshold || /held:/.test(r.why) || /^override/.test(r.why), `${at}: review at ${r.confidence}`);
      const k = `${r.qid} ${r.decision}`;
      assert.ok(!qids.has(k), `${at}: one record per entity and decision`);
      qids.set(k, r);
    }
    for (const u of cast.unresolved) assert.ok(u.name && u.why && u.contexts.length, `${cast.slug} unresolved ${u.name}: why and where`);
    const c = cast.counts;
    assert.deepEqual([c.auto, c.review, c.unresolved, c.skipped, c.entities], [cast.records.filter(r => r.decision === 'auto').length, cast.records.filter(r => r.decision === 'review').length, cast.unresolved.length, cast.skipped.length, cast.records.length]);
    assert.equal(c.names, c.resolved + c.unresolved + c.skipped);
  }
});

test('built: every auto record’s entity is in the lake, with the book’s names, the Augmented Books link and the book’s era', () => {
  const lake = loadLake();
  const shards = new Map();
  const record = q => { const i = +q.slice(1) % 512; if (!shards.has(i)) shards.set(i, read(new URL(`lake/data/e/${i}.json`, ROOT))); return shards.get(i)[q]; };
  const manifest = read(new URL('lake/data/manifest.json', ROOT));
  assert.ok(manifest.modules['neo-classic'] > 0, 'the lake counts the Bibliotheca mentions (filed under its reader, Augmented Books)');
  for (const cast of casts) {
    const book = readBook(cast.slug);
    for (const r of cast.records.filter(x => x.decision === 'auto')) {
      const at = `${cast.slug} ${r.name} → ${r.qid}`;
      const e = lake.get(r.qid);
      assert.ok(e, `${at} is in the lake`);
      const strings = new Set([e.label, ...e.aliases].map(s => fold(s)));
      for (const s of [r.name, ...r.aliases].filter(x => !r.local.includes(x))) assert.ok(strings.has(fold(s)), `${at}: the lake has the name "${s}"`);
      // The cast's bound for a name the text uses (bound.text: the later of the era's end and the work's year); a name only
      // a note uses is held to bound.notes by the cast itself (eraFit), and every term to its paragraph's bound by the data
      // test. The two were the same year until the Manifesto (1848, its preface of 1888 naming California, a state of 1850).
      const first = firstYear(e.facts);
      // An item an override marks "late" is dated after the bound and named by the book all the same (cast.mjs, the header).
      const late = cast.overrides.some(o => o.late && o.qid === r.qid);
      assert.ok(first === null || first <= cast.bound.text || late, `${at}: first dated ${first}, after ${cast.bound.text}`);
      const ms = record(r.qid).mentions.filter(m => m.m === 'neo-classic' && m.u.includes(`#book=${cast.slug}&`));
      assert.equal(ms.length, 1, `${at}: one mention of the book`);
      assert.match(ms[0].u, new RegExp(`^https://jdpi\\.pages\\.dev/bibliotheca/neo/index\\.html#book=${cast.slug}&ch=\\d+&p=[cnpv0-9-]+&t=${r.qid}$`), at);
    }
    // The adapter feeds exactly the auto records' entities and the entities the book is tagged with, and the lake has
    // no other mention of the book: a review record's entity only where the reader tags it by another name the lake has.
    const tagged = new Set(book.chapters.flatMap(c => c.paragraphs.flatMap(p => (p.terms || []).map(t => t.qid))));
    const fed = new Set([...cast.records.filter(x => x.decision === 'auto').map(x => x.qid), ...tagged]);
    assert.deepEqual(new Set(bibliotheca({ jdpiDir: fileURLToPath(ROOT) }).filter(m => m.source === `bibliotheca:${cast.slug}`).map(m => m.key.qid)), fed);
    for (const r of cast.records.filter(x => x.decision === 'review' && !fed.has(x.qid))) {
      const lr = record(r.qid);
      assert.ok(!lr || !lr.mentions.some(m => m.m === 'neo-classic' && m.u.includes(`#book=${cast.slug}&`)), `${cast.slug} ${r.name}: a review record is not fed`);
    }
  }
});

test('built: an override’s book-only name is not the lake’s, and the shelf gives it back to its entity in the book', () => {
  // "San Giorgio", "Cyrus", "Antiochus", "Braccio" and "Naples" mean in the Prince what they do not mean in the other
  // books (a cardinal's title, Cyrus the Younger, half a dozen Seleucids, the city): their entities are fed, the names
  // stay the Prince's, and its shelf decisions give them back to them there.
  const lake = loadLake();
  for (const cast of casts) {
    const decisions = shelfEntry(cast.slug).decisions || {}, book = readBook(cast.slug);
    for (const o of cast.overrides.filter(x => x.local)) {
      const r = cast.records.find(x => x.decision === 'auto' && [x.name, ...x.aliases].includes(o.name));
      assert.ok(r, `${cast.slug} "${o.name}": a record fed to the lake`);
      assert.ok(r.local.includes(o.name), `${cast.slug} "${o.name}": kept the book's`);
      assert.ok(!lake.get(r.qid).aliases.some(a => fold(a) === fold(o.name)), `${cast.slug} "${o.name}": not an alias of ${r.qid} in the lake`);
      if (o.shelf === false) continue;
      assert.equal(decisions[o.name], r.qid, `${cast.slug} "${o.name}": the shelf gives it to ${r.qid} ${r.label}`);
      assert.ok(book.chapters.some(c => c.paragraphs.some(p => p.terms.some(t => t.qid === r.qid && p.text.slice(t.s, t.e) === o.name))), `${cast.slug} "${o.name}" is tagged ${r.qid}`);
    }
  }
  const prince = casts.find(c => c.slug === 'the-prince');
  if (prince) assert.equal(prince.records.find(r => r.name === 'Naples')?.qid, 'Q173065', 'the Prince’s Naples is the Kingdom of Naples');
});

test('built: every book with a cast is tagged with it (re-tagged after the lake learnt it)', () => {
  for (const cast of casts) {
    const book = readBook(cast.slug);
    const tagged = new Set(book.chapters.flatMap(c => c.paragraphs.flatMap(p => p.terms.map(t => t.qid))));
    const missing = cast.records.filter(r => r.decision === 'auto' && [r.name, ...r.aliases].some(s => !r.local.includes(s)) && !tagged.has(r.qid)).map(r => `${r.name} → ${r.qid}`);
    assert.deepEqual(missing, [], `${cast.slug}: auto records the book is not tagged with (run tag-terms.mjs ${cast.slug} after the lake build)`);
  }
});

// The owner's tagging request of 15 November 2026 (ledger row BI-18: "a test reports any name left untagged"): every name
// the cast's first step sees in a book with a cast that the reader leaves untagged (against the book's lake and the shelf's
// decisions, as the book is tagged: the whole lake until 11 December 2026, tag-terms.mjs bookLake since, BI-18) is in its
// cast, as a review record, a book-only name, a skipped name or an unresolved
// one, each with its reason in the cast file and its report; a name it does not account for is reported here.
// KNOWN_GAPS holds a gap found and not yet fixed, by book, so it stays in sight. It is empty: the two the test found when
// it was written (6 December 2026), the Prince's "Nicolo" (Nicolo Orsini, Nicolo Vitelli and Machiavelli himself) and "the
// Sicilian" (Agathocles), standing alone once the lake had "Orsini" and "Agathocles", are closed by shelf decisions for
// the whole names (shelf.mjs, the Prince's entry), without a new run of its cast.
// Gibbon I's four (12 December 2026): once its notes' sources are tagged at every place (the size holdback gone), the
// titles of works after them stand alone: Lipsius "de Militia Romana" (3) and "de Magnitudine Romana" (2), Procopius
// "de Edificiis" (2), and "the Periplus" (3: Arrian's of the Euxine twice, the Periplus Maris Erythræi once). The cast
// does not see them (its first step reads the book against the lake less the cast, where the author's name is not yet
// a term and the title is part of a longer name); the lake has no entry for any of the four works. Left in sight here for
// the pass that gives the volume's works their entries.
// Democracy in America I's three (step 8, 24 December 2026), the same kind: the titles of the laws and records its
// notes cite stand alone once the place after or before them is a term, "General Collection of the Laws of Massachusetts"
// (twice) and the "Collection of the Laws of the United States" (once), the "Digest of the Laws of Pennsylvania" (twice) and
// the "New Haven Antiquities" (twice). The cast sees the whole titles (two are unresolved in it, Wikidata having no item of
// either name); the lake has no entry for any of the four works. Left in sight the same way.
// The Old Regime's one (the same day): the "Provincial Assembly of Lower Normandy" (four times), whose last word is the
// province (Q15878), a term; the cast has the whole name unresolved, Wikidata having no item of it.
// My Life's one (step 8, 26 December 2026): "the Central Committees of the Bolsheviks and the 'left' Socialist-Revolutionists",
// twice in one paragraph, two bodies in one plural, which is no one entry's.
// Ludendorff's My War Memories, both volumes (1 January 2027), the same kind: pieces of longer names whose other part is a term
// ("Königsberg Main Reserve", "Army Group of Field-Marshal Prince Leopold", "the Grodno Lipsk chaussée", "Chief of Staff General" before a
// general's name) and two general words ("Supreme War Lord", "High Command"), and Lake Ochrida, for which the index has no entry.
// The cast sees the whole names; none of the pieces has an entry here.
// The Letters of Cortés, both volumes (2 January 2027), the same kind: pieces of longer names whose other part is a term (Charnay's
// "Ancient Cities of the New World", Landa's "Relacion de las Cosas de Yucatan", "Montezuma Xocoyotzin", "Fray" before a friar's name,
// "the Municipal Council of Vera Cruz", "Diego" before "de Velasquez"), a title alone ("the Admiral"), and a town and a ship's master
// for which the index has no entry (Xicalango, Alonzo Quintero).
const KNOWN_GAPS = { 'decline-and-fall-1': ['Militia Romana', 'Edificiis', 'Magnitudine Romana', 'Periplus'],
  'democracy-in-america-1': ['Collection of the Laws', 'Antiquities', 'Digest of the Laws'],
  'old-regime-and-the-revolution': ['Provincial Assembly of Lower'],
  'my-life-trotsky': ['Central Committees'],
  'my-war-memories-1': ['Main Reserve', 'Army Group of Field-Marshal', 'Lipsk', 'Supreme War Lord'],
  'my-war-memories-2': ['Chief of Staff General', 'High Command', 'Lake Ochrida'],
  'letters-of-cortes-1': ['Ancient Cities', 'Xicalango', 'Xocoyotzin', 'Admiral', 'Alonzo Quintero', 'Cosas', 'Fray', 'Municipal Council'],
  'letters-of-cortes-2': ['Diego'] };
test('built: every name the reader leaves untagged in a book with a cast is in its cast, with its reason', () => {
  assert.ok(casts.some(c => c.slug === 'karl-marx-and-the-close-of-his-system'), 'Böhm-Bawerk’s Karl Marx and the Close of His System has a cast (step 7’s first book)');
  const all = readLake(), feeds = castFeeds();
  for (const cast of casts) {
    const entry = shelfEntry(cast.slug), book = readBook(cast.slug);
    const lake = bookLake(cast.slug, { all, feeds, keep: shelfEntities(entry.decisions) });
    const names = extractNames(book, buildAliasIndex(lake, { decisions: entry.decisions }), { year: entry.work.published, minMentions: settings(cast).minMentions, common: commonWords(book) });
    const known = new Set([...cast.records.flatMap(r => [r.name, ...r.aliases]), ...cast.skipped.flatMap(s => [s.name, ...(s.aliases || [])]), ...cast.unresolved.map(u => u.name)].map(nameKey));
    const missing = names.filter(n => ![n.name, ...n.spellings].some(s => known.has(nameKey(s))));
    assert.deepEqual(missing.map(n => n.name), KNOWN_GAPS[cast.slug] || [], `${cast.slug}: names left untagged that its cast does not account for (run cast.mjs ${cast.slug}): ${missing.map(n => `${n.name} (${n.mentions}; ${n.contexts[0]})`).join('; ')}`);
    for (const u of cast.unresolved) assert.ok(u.why, `${cast.slug} "${u.name}": why it is left`);
    for (const s of cast.skipped) assert.ok(s.note, `${cast.slug} "${s.name}": why it is skipped`);
  }
});

// The first-run fault found on 6 December 2026: lakeWithoutCast took out every entity only one book's tags mention,
// the ones the shelf's own decisions name among them, so cast.mjs stopped before its first step for the Prince, the
// Communist Manifesto, On War and the Peloponnesian War ('decision "Milan" names Q153529, which the lake has no entry
// for'). The entities the run's decisions name now stay, and the cast's first step runs for every book on the shelf.
test('shelfEntities: the entities a book’s decisions send strings to, not the strings left untagged or the entities left out', () => {
  assert.deepEqual(shelfEntities({ Milan: 'Q153529', Milanese: 'Q153529', France: 'Q70972', Italy: null, Q30974: null }), ['Q153529', 'Q70972']);
  assert.deepEqual(shelfEntities(), []);
});
test('built: the cast’s first step runs for every book on the shelf (the shelf’s own entities stay in the lake less the cast)', () => {
  const shelf = SHELF.map(e => e.slug);
  assert.ok(shelf.length >= 18, `the shelf’s books (${shelf.length})`);
  for (const slug of shelf) {
    const entry = shelfEntry(slug);
    const previous = existsSync(castPath(slug)) ? read(castPath(slug)) : null;
    const decisions = castDecisions(entry.decisions, { previous, overrides: previous?.overrides || [] });
    const lake = lakeWithoutCast(slug, previous, undefined, shelfEntities(decisions));
    for (const q of shelfEntities(decisions)) assert.ok(lake.has(q), `${slug}: ${q}, which a shelf decision names, stays in the lake less the cast`);
    assert.doesNotThrow(() => buildAliasIndex(lake, { decisions }), `${slug}: the index of the cast’s first step`);
  }
  // Without the shelf's entities kept, the Prince's Braccio da Montone goes, as his Duchy of Milan did before the mend
  // (the Duchy has Wealth of Nations II's mentions too since the re-tag of 6 December 2026, the Republic of Venice the
  // Federalist's since 16 December, and the Republic of Pisa, the example here until then, the Discourses' since 24
  // December, so all three stay either way).
  assert.equal(lakeWithoutCast('the-prince', read(castPath('the-prince'))).has('Q896536'), false, 'Braccio da Montone is in the lake only by the Prince’s tags');
});

// The small points of 4 December 2026: the cast holds a canon item's names as the lake does (its reviewed list, not
// Wikidata's first six), and drops the misleading shared names the lake drops (aliases.mjs ALIAS_DROP), by QID.
test('lakeAliases: a canon item keeps the canon’s reviewed names, and a name ALIAS_DROP takes goes, as in the lake build', async () => {
  const { CANON_BY_QID } = await import('../lake/scripts/canon.mjs');
  const reviewed = CANON_BY_QID.get('Q76430').aliases;
  assert.ok(Array.isArray(reviewed) && reviewed.length);
  assert.deepEqual(lakeAliases({ q: 'Q76430', label: 'Carl von Clausewitz', aliases: ['Clausewitz', 'Karl von Clausewitz', 'General Clausewitz'] }), reviewed);
  assert.deepEqual(lakeAliases({ q: 'Q37643', label: 'Gulf War', aliases: ['Iraq War', 'First Iraq War', 'Gulf War I'] }), ['First Iraq War', 'Gulf War I']);
  assert.deepEqual(lakeAliases({ q: 'Q545449', label: 'Iraq War', aliases: ['Second Gulf War'] }), ['Second Gulf War'], 'another item keeps its own');
});

// The second readers of 5 December 2026 (their finding 33): an item of ALIAS_OVERRIDES (aliases.mjs, Wikidata's English
// aliases vandalised) keeps the held names in the cast as in the lake build, so a book is never tagged by the damage.
test('lakeAliases: an item of ALIAS_OVERRIDES keeps its held names, as in the lake build', async () => {
  const { ALIAS_OVERRIDES, ALIAS_OVERRIDE } = await import('../lake/scripts/aliases.mjs');
  assert.ok(ALIAS_OVERRIDES.length >= 2 && ALIAS_OVERRIDES.every(o => /^Q\d+$/.test(o.q) && o.names.length && o.why));
  for (const { q, names } of ALIAS_OVERRIDES) {
    const got = lakeAliases({ q, label: 'Its label', aliases: ['A sentence of vandalism', 'Another'] });
    assert.deepEqual(got, recordAliases([], 'Its label', [], names, q), q);
    assert.ok(!got.includes('A sentence of vandalism'), `${q}: Wikidata's damaged names are not read`);
  }
  assert.equal(ALIAS_OVERRIDE.get('Q834456')?.[0], 'SARS outbreak');
  assert.match(readFileSync(new URL('../bibliotheca/scripts/cast.mjs', import.meta.url), 'utf8'), /CANON_BY_QID\.get\(item\.q\)\?\.aliases \?\? ALIAS_OVERRIDE\.get\(item\.q\)/);
  assert.match(readFileSync(new URL('../lake/scripts/build.mjs', import.meta.url), 'utf8'), /import \{[^}]*ALIAS_OVERRIDE[^}]*\} from '\.\/aliases\.mjs'/, 'the build reads the same list');
});

// ---- BI-18 (11 December 2026): a book is tagged from the lake less every other book's cast, its own cast, its shelf
// decisions and the names it adopted (tag-terms.mjs bookLake, adopted.mjs); a cast's run reads the lake less every cast
// (cast.mjs lakeWithoutCast). On a lake made up here: Demosthenes only the Peloponnesian War's cast feeds (Gibbon was
// tagged with him through it: the leak), Pericles another module gives, Sparta another module gives under the name
// "Lacedaemon" that the cast fed, and Thrace the cast feeds and the Prince adopted.
const bookMention = slug => ({ m: 'neo-classic', u: `https://jdpi.pages.dev/bibliotheca/neo/index.html#book=${slug}&ch=1&p=c01-p01&t=Q1` });
const lakeRecord = (label, aliases, mentions, type = 'person') => ({ label, type, aliases, facts: {}, total: mentions.length, mentions, rel: {} });
const LEAK_LAKE = new Map([
  ['Q1', lakeRecord('Demosthenes', [], [bookMention('pelop'), bookMention('gibbon')])],
  ['Q2', lakeRecord('Pericles', [], [{ m: 'progress', u: 'https://jdpi.pages.dev/x' }])],
  ['Q3', lakeRecord('Sparta', ['Lacedaemon'], [{ m: 'progress', u: 'https://jdpi.pages.dev/x' }, bookMention('pelop')], 'place')],
  ['Q4', lakeRecord('Thrace', [], [bookMention('pelop'), bookMention('prince')], 'place')],
]);
const LEAK_FEEDS = new Map([['Q1', ['Demosthenes']], ['Q3', ['Lacedaemon']], ['Q4', ['Thrace']]].map(([q, ns]) => [q, new Map([['pelop', new Set(ns)]])]));
const LEAK_TEXT = 'Demosthenes and Pericles sailed from Lacedaemon, which is Sparta, to Thrace.';
const leakTerms = (slug, opts = {}) => tagText(LEAK_TEXT, buildAliasIndex(bookLake(slug, { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: {}, ...opts }))).map(t => `${LEAK_TEXT.slice(t.s, t.e)} ${t.qid}`);

test('bookLake: a name another book’s cast fed does not tag a book; the lake’s own names and the book’s own cast do', () => {
  assert.deepEqual(leakTerms('gibbon'), ['Pericles Q2', 'Sparta Q3'], 'Gibbon: no Demosthenes, no Lacedaemon, no Thrace');
  assert.deepEqual(leakTerms('pelop'), ['Demosthenes Q1', 'Pericles Q2', 'Lacedaemon Q3', 'Sparta Q3', 'Thrace Q4'], 'the Peloponnesian War: its own cast');
  assert.deepEqual(leakTerms('pelop', { own: false }), ['Pericles Q2', 'Sparta Q3'], 'its cast’s run: no cast at all');
  // A shelf decision brings its entity by the decided string alone.
  assert.deepEqual(tagText('Demosthenes of Athens', buildAliasIndex(bookLake('gibbon', { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: {}, keep: ['Q1'] }), { decisions: { 'Demosthenes of Athens': 'Q1' } })).map(t => t.qid), ['Q1']);
});

test('bookLake: an adopted name tags its book, by that name and entity alone', () => {
  assert.deepEqual(leakTerms('prince', { adopted: { Thrace: 'Q4' } }), ['Pericles Q2', 'Sparta Q3', 'Thrace Q4']);
  assert.deepEqual(leakTerms('prince', { adopted: { Lacedaemon: 'Q3' } }), ['Pericles Q2', 'Lacedaemon Q3', 'Sparta Q3']);
  const e = bookLake('prince', { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: { Thrace: 'Q4' } }).get('Q4');
  assert.deepEqual(e.names, ['Thrace'], 'an entity the book’s lake lacks comes by the adopted name only');
});

test('adoption: a term a decision for one place of the book settles is settled, not adopted and not a problem', () => {
  // Volume I of Gibbon calls Didius Julianus "Julian": no name of his in the lake, so only the place decision gives it.
  const text = 'Demos bought the empire, and Demos lost it; Thrace was quiet.', slug = 'decline-and-fall-1', id = 'c05-p40';
  const at = (w, qid, from = 0) => ({ s: text.indexOf(w, from), e: text.indexOf(w, from) + w.length, qid });
  const book = { chapters: [{ n: 5, paragraphs: [{ id, text, terms: [at('Demos', 'Q1'), at('Demos', 'Q1', 10), at('Thrace', 'Q4')] }] }] };
  const run = decisions => adoption(slug, { all: LEAK_LAKE, feeds: LEAK_FEEDS, book, decisions });
  assert.equal(run({}).problems.length, 2, 'undecided, neither "Demos" is a name of its entity');
  const { adopt, problems } = run({ [`${id}: Demos #1`]: 'Q1', [`${id}: Demos #2`]: 'Q1' });
  assert.deepEqual(problems, []);
  assert.deepEqual([...adopt.keys()], ['Thrace'], 'the other book’s name is adopted as before');
  // The decision settles its own place alone, and only the entity it names.
  assert.equal(run({ [`${id}: Demos #1`]: 'Q1' }).problems.length, 1);
  assert.equal(run({ [`${id}: Demos #1`]: 'Q2', [`${id}: Demos #2`]: null }).problems.length, 2);
});

test('lakeWithoutCast: a cast’s run keeps a record whose entity another book is also tagged with (the Peloponnesian War’s Thrace)', () => {
  const book = { title: 'A Test War', chapters: [{ n: 1, paragraphs: [para('c01-p01', 'The army marched into Thrace in spring, and the fleet sailed for Thrace in the autumn.')] }] };
  const previous = { records: [{ name: 'Thrace', aliases: [], local: [], qid: 'Q4', decision: 'auto' }] };
  const find = lake => extractNames(book, buildAliasIndex(lake), { minMentions: 2 }).map(n => n.name);
  assert.deepEqual(find(lakeWithoutCast('pelop', previous, undefined, [], { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: {}, known: {} })), ['Thrace'], 'found again, so its record stays');
  assert.deepEqual(find(castLakeBefore('pelop', previous, { all: LEAK_LAKE })), [], 'the rule before 11 December 2026 lost it once the Prince was tagged with Thrace');
  // A name the run knew before the rule (adopted.mjs KNOWN) is no name of the cast's.
  assert.deepEqual(find(lakeWithoutCast('prince', null, undefined, [], { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: {}, known: {} })), ['Thrace']);
  assert.deepEqual(find(lakeWithoutCast('prince', null, undefined, [], { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: {}, known: { Thrace: 'Q4' } })), []);
});

test('castFeeds: the names each cast feeds the lake, as the lake’s Bibliotheca adapter feeds them', () => {
  const feeds = castFeeds();
  const castSlugs = new Set(casts.map(c => c.slug));
  let n = 0;
  for (const m of bibliotheca({ jdpiDir: fileURLToPath(ROOT) })) {
    const slug = m.source.slice('bibliotheca:'.length);
    if (!castSlugs.has(slug)) continue;
    assert.deepEqual(new Set(m.aliases), feeds.get(m.key.qid)?.get(slug) || new Set(), `${slug} ${m.key.qid}`);
    n += m.aliases.length;
  }
  assert.ok(n > 1000, `the casts’ names (${n})`);
});

test('adopted.mjs: every adopted or known name is a name of its entity in the lake, for a book on the shelf', () => {
  const all = readLake(), shelf = new Set(SHELF.map(e => e.slug));
  for (const [list, what] of [[ADOPTED, 'adopted'], [KNOWN, 'known']]) for (const [slug, names] of Object.entries(list)) {
    assert.ok(shelf.has(slug), `${what}: ${slug} is on the shelf`);
    for (const [name, q] of Object.entries(names)) {
      const r = all.get(q);
      assert.ok(r, `${slug} ${what} "${name}": ${q} is in the lake`);
      assert.ok([r.label, ...(r.aliases || [])].includes(name), `${slug} ${what} "${name}": a name of ${q} ${r.label} in the lake`);
    }
  }
  assert.equal(ADOPTED['peloponnesian-war'].Sicily, 'Q4951156', 'the Peloponnesian War keeps Sicily, which the Prince’s cast gave the lake');
  assert.equal(ADOPTED['the-prince'].Thrace, 'Q41741', 'and the Prince the Peloponnesian War’s Thrace');
});

// The migration's proof A, kept: every book with a cast, tagged again in memory from its lake, has exactly the terms it
// ships (the same paragraph, start, end, entity and label), so the rule of 11 December 2026 took no term from a book
// that was read with it. A difference means the book was not tagged again after its cast or the lake changed.
test('built: every book with a cast, tagged from its own lake, has exactly the terms it ships', () => {
  const all = readLake(), feeds = castFeeds();
  for (const cast of casts) {
    const entry = shelfEntry(cast.slug), shipped = readBook(cast.slug), book = readBook(cast.slug);
    tagBook(book, buildAliasIndex(bookLake(cast.slug, { all, feeds, keep: shelfEntities(entry.decisions) }), { decisions: entry.decisions }), { year: entry.work.published });
    const key = (p, t) => `${p.id} ${t.s}-${t.e} ${t.qid} ${t.label} "${p.text.slice(t.s, t.e)}"`;
    const was = shipped.chapters.flatMap(c => c.paragraphs.flatMap(p => (p.terms || []).map(t => key(p, t))));
    const now = book.chapters.flatMap(c => c.paragraphs.flatMap(p => (p.terms || []).map(t => key(p, t))));
    const W = new Set(was), N = new Set(now), gone = was.filter(x => !N.has(x)), come = now.filter(x => !W.has(x));
    assert.deepEqual([gone, come], [[], []], `${cast.slug}: terms it ships the re-tag drops (first list) or adds (second): run tag-terms.mjs ${cast.slug}`);
  }
});

// ---- Decisions for one place (11 December 2026): "<paragraph id>: <string>" (" #<n>" for the nth time the string
// stands there) → a QID or null, for that span alone (tag-terms.mjs, the rules; shelf.mjs, the form at untag).
const PLACE_TEXT = 'Demosthenes sailed from Lacedaemon, which is Sparta; Demosthenes came back.';
const placeTerms = (slug, decisions, id = 'c01-p01', opts = {}) => {
  const index = buildAliasIndex(bookLake(slug, { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: {}, keep: shelfEntities(decisions), ...opts }), { decisions });
  const stats = newStats();
  const terms = tagText(PLACE_TEXT, index, { id, stats }).map(t => `${PLACE_TEXT.slice(t.s, t.e)}@${t.s} ${t.qid}`);
  return { terms, missed: unappliedPlaces(stats) };
};

test('a decision for one place tags that occurrence and leaves the other', () => {
  // Gibbon's lake has no Demosthenes (only the war's cast feeds him): the place brings him there alone.
  assert.deepEqual(placeTerms('gibbon', {}).terms, ['Sparta@45 Q3']);
  assert.deepEqual(placeTerms('gibbon', { 'c01-p01: Demosthenes #2': 'Q1' }).terms, ['Sparta@45 Q3', 'Demosthenes@53 Q1']);
  assert.deepEqual(placeTerms('gibbon', { 'c01-p01: Demosthenes #1': 'Q1' }).terms, ['Demosthenes@0 Q1', 'Sparta@45 Q3']);
  // Another paragraph is not that place.
  assert.deepEqual(placeTerms('gibbon', { 'c01-p01: Demosthenes #2': 'Q1' }, 'c01-p02').terms, ['Sparta@45 Q3']);
});

test('a null decision for one place leaves that span untagged and the name beside it tagged', () => {
  assert.deepEqual(placeTerms('pelop', {}).terms, ['Demosthenes@0 Q1', 'Lacedaemon@24 Q3', 'Sparta@45 Q3', 'Demosthenes@53 Q1']);
  const { terms, missed } = placeTerms('pelop', { 'c01-p01: Lacedaemon': null, 'c01-p01: Demosthenes #2': null });
  assert.deepEqual(terms, ['Demosthenes@0 Q1', 'Sparta@45 Q3']);
  assert.deepEqual(missed, []);
});

test('a decision for one place beats the book’s decision for the string, at its place only', () => {
  const decisions = { Lacedaemon: null, Demosthenes: 'Q2', 'c01-p01: Lacedaemon': 'Q3', 'c01-p01: Demosthenes #2': 'Q1' };
  assert.deepEqual(placeTerms('pelop', decisions).terms, ['Demosthenes@0 Q2', 'Lacedaemon@24 Q3', 'Sparta@45 Q3', 'Demosthenes@53 Q1']);
  assert.deepEqual(placeTerms('pelop', decisions, 'c01-p02').terms, ['Demosthenes@0 Q2', 'Sparta@45 Q3', 'Demosthenes@53 Q2']);
});

test('a decision for one place that does not apply is listed, and a malformed one is refused', () => {
  const missed = d => placeTerms('pelop', d).missed;
  assert.match(missed({ 'c01-p01: Demosthenes': null })[0], /stands 2 times in c01-p01: say which/);
  assert.match(missed({ 'c01-p01: Demosthenes #3': null })[0], /stands 2 times in c01-p01, not 3/);
  assert.match(missed({ 'c01-p01: Athens': null })[0], /"Athens" does not stand in c01-p01/);
  assert.match(missed({ 'c01-p01: Lacedaemon': null, 'c01-p01: Lacedaemon, which': null })[0], /overlaps/);
  assert.throws(() => placeDecisions({ 'c01-p01 Lacedaemon': null }), /a decision for one place is/);
  assert.throws(() => placeDecisions({ 'c01-p01: Lacedaemon': 'Sparta' }), /an entity's QID or null/);
  assert.throws(() => buildAliasIndex(bookLake('gibbon', { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: {} }), { decisions: { 'c01-p01: Lacedaemon': 'Q99' } }), /Q99, which the lake has no entry for/);
  // A whole book: a place in a paragraph it does not have.
  const book = { title: 'A Test', chapters: [{ n: 1, paragraphs: [para('c01-p01', PLACE_TEXT)] }] };
  const decisions = { 'c09-p09: Sparta': null };
  const stats = tagBook(book, buildAliasIndex(bookLake('pelop', { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: {} }), { decisions }));
  assert.deepEqual(unappliedPlaces(stats), ['"c09-p09: Sparta" → untagged: did not apply, the book has no paragraph c09-p09']);
});

/** What is wrong with a book's decisions for one place, as the shipped shelf is held to them: each names a paragraph
    the book has, a string that stands there (once, or at least as many times as its #n), clear of the paragraph's other
    places, and an entity the lake holds. */
function stalePlaces(decisions, book, lake) {
  const paras = new Map(book.chapters.flatMap(c => c.paragraphs.map(p => [p.id, p])));
  const { places } = placeDecisions(decisions), out = [];
  const byId = Map.groupBy(places, d => d.id);
  for (const [id, list] of byId) {
    const p = paras.get(id);
    if (!p) { out.push(...list.map(d => `"${d.key}": the book has no paragraph ${id}`)); continue; }
    out.push(...placeSpans(p.text, list).unapplied.map(u => `"${u.d.key}": ${u.why}`));
  }
  for (const d of places) if (d.q && !lake.has(d.q)) out.push(`"${d.key}": ${d.q} is not in the lake`);
  return out;
}

test('shelf: every decision for one place applies to the book it ships (the paragraph, the string, the occurrence)', () => {
  const all = readLake();
  let n = 0;
  for (const e of [...SHELF, ...TRANSLATED]) {
    if (!existsSync(bookPath(e.slug))) continue;
    const { places } = placeDecisions(e.decisions);
    if (!places.length) continue;
    n += places.length;
    assert.deepEqual(stalePlaces(e.decisions, readBook(e.slug), all), [], `${e.slug}: put each right in shelf.mjs`);
  }
  assert.ok(n >= 13, `the shelf's decisions for one place (${n}): the Peloponnesian War has 13`);
  // A stale one fails it: the paragraph gone, the string moved, an occurrence that is not there.
  const war = readBook('peloponnesian-war');
  assert.deepEqual(stalePlaces({ 'c99-p99: Cuma': null, 'c24-p26: Larisa': null, 'c24-p35: Cuma #3': null, 'c24-p35: Cuma': null, 'c26-p22: Larisa': 'Q1' }, war, new Map()), [
    '"c99-p99: Cuma": the book has no paragraph c99-p99',
    '"c24-p26: Larisa": "Larisa" does not stand in c24-p26',
    '"c24-p35: Cuma #3": "Cuma" stands 2 times in c24-p35, not 3',
    '"c24-p35: Cuma": "Cuma" stands 2 times in c24-p35: say which (#1 … #2)',
    '"c26-p22: Larisa": Q1 is not in the lake',
  ]);
});

test('cast run: a name the shelf decides at every place it stands is no name of the cast’s; one decided at some places is', () => {
  const book = { title: 'A Test War', chapters: [{ n: 1, paragraphs: [para('c01-p01', 'The army marched into Thrace in spring, and the fleet sailed for Thrace in the autumn.')] }] };
  const lake = bookLake('gibbon', { all: LEAK_LAKE, feeds: LEAK_FEEDS, adopted: {} });
  const find = decisions => extractNames(book, buildAliasIndex(lake, { decisions }), { minMentions: 2 }).map(n => `${n.name} ${n.mentions}`);
  assert.deepEqual(find({}), ['Thrace 2']);
  assert.deepEqual(find({ 'c01-p01: Thrace #1': null }), ['Thrace 2'], 'its record counts the place decided too');
  assert.deepEqual(find({ 'c01-p01: Thrace #1': null, 'c01-p01: Thrace #2': null }), []);
});

// "placed" (15 December 2026): an entity the book calls only by another's name ("Theodosius" the younger, in Gibbon III)
// has no name the run finds, so the override brings it in, at the places the shelf gives it.
test('placedNames: an override’s "placed" entity has a record from the places the shelf gives it and its own name’s', () => {
  const one = 'Theodosius died; Theodosius reigned after him.', two = 'In the reign of the younger Theodosius the wall fell, says Theodosius.';
  const book = { title: 'A Test', chapters: [{ n: 1, paragraphs: [para('c01-p01', one), { ...para('c01-n02', two), kind: 'note' }] }] };
  const overrides = [{ name: 'younger Theodosius', qid: 'Q9', placed: true, note: 'why' }, { name: 'Theodosius', qid: 'Q8', note: 'why' }];
  const decisions = { 'c01-p01: Theodosius #2': 'Q9', 'c01-n02: Theodosius #1': 'Q9', 'c01-n02: Theodosius #2': null };
  const [row, ...rest] = placedNames(book, overrides, decisions);
  assert.deepEqual(rest, []);
  assert.deepEqual([row.name, row.mentions, row.notesOnly, row.first], ['younger Theodosius', 2, false, { ch: 1, p: 'c01-p01' }], 'the name’s own place and the decision inside it count once');
  assert.match(row.contexts[0], /died; \[Theodosius\] reigned/);
  // Too few places, a name the run finds itself, and no item are refused.
  assert.throws(() => placedNames(book, overrides, {}), /1 places, fewer than 2/);
  assert.throws(() => placedNames(book, overrides, decisions, { names: [{ name: 'Younger Theodosius', spellings: [] }] }), /the run finds that name/);
  assert.throws(() => placedNames(book, [{ name: 'younger Theodosius', placed: true }], decisions), /needs a name and a qid/);
  assert.throws(() => overrideFor([{ name: 'x', qid: 'Q9', placed: 1 }], 'x'), /"placed" is true or false/);
});

// "event" (16 December 2026): a battle or a council is mostly named once, and its phrase is no capitalised name.
test('placedNames: a "placed" event stands on one place, and only a "placed" override is an event', () => {
  const book = { title: 'A Test', chapters: [{ n: 1, paragraphs: [para('c01-p01', 'In the battle of Nineveh he fought with the lance.')] }] };
  const o = { name: 'battle of Nineveh', qid: 'Q7', placed: true, note: 'why' };
  assert.throws(() => placedNames(book, [o], {}), /1 places, fewer than 2/);
  const [row] = placedNames(book, [{ ...o, event: true }], {});
  assert.deepEqual([row.name, row.mentions, row.first], ['battle of Nineveh', 1, { ch: 1, p: 'c01-p01' }]);
  assert.throws(() => placedNames(book, [{ ...o, name: 'battle of Dara', event: true }], {}), /0 places, fewer than 1/);
  assert.throws(() => overrideFor([{ name: 'x', qid: 'Q9', event: true }], 'x'), /"event" is a "placed" override's/);
});

// ---- A cast counts before the lake build (11 December 2026): an 'auto' record whose entity the lake lacks makes the
// entity in its own book's lake, from the record and its `lake` field (cast.mjs lakeEntry), with the names its cast feeds.
const NEW_CAST = { records: [
  { name: 'Brasidas', aliases: ['Brasides'], local: [], qid: 'Q7', label: 'Brasidas', type: 'person', dates: { born: '-0470' }, decision: 'auto', lake: { type: 'person', aliases: ['Brasidas of Sparta'], rel: ['Q5'] } },
  { name: 'Phormio', aliases: [], local: [], qid: 'Q9', label: 'Phormio', type: 'person', dates: {}, decision: 'review', lake: { type: 'person', aliases: [] } },
] };
const NEW_LAKE = new Map([...LEAK_LAKE, ['Q5', lakeRecord('Laconia', ['Lakonia'], [bookMention('prince')], 'place')]]);
const NEW_FEEDS = new Map([...LEAK_FEEDS, ['Q7', new Map([['pelop', new Set(['Brasidas', 'Brasides'])]])], ['Q5', new Map([['prince', new Set(['Laconia'])]])]]);
const NEW_TEXT = 'Brasidas of Sparta, whom some call Brasides, left Laconia; Phormio stayed.';
const newTerms = (slug, opts = {}) => tagText(NEW_TEXT, buildAliasIndex(bookLake(slug, { all: NEW_LAKE, feeds: NEW_FEEDS, adopted: {}, ...opts }))).map(t => `${NEW_TEXT.slice(t.s, t.e)} ${t.qid}`);

test('bookLake: an entity only the book’s cast holds is tagged from its record, before the lake build', () => {
  assert.deepEqual(newTerms('pelop', { cast: NEW_CAST }), ['Brasidas of Sparta Q7', 'Brasides Q7', 'Laconia Q5']);
  const e = bookLake('pelop', { all: NEW_LAKE, feeds: NEW_FEEDS, adopted: {}, cast: NEW_CAST }).get('Q7');
  assert.deepEqual(e, { q: 'Q7', label: 'Brasidas', type: 'person', aliases: ['Brasidas of Sparta', 'Brasides'], facts: { born: '-0470' }, total: 1, cast: true });
  // Without the cast (the lake build has not run) only the lake's Sparta; and a 'review' record (Phormio) is not fed.
  assert.deepEqual(newTerms('pelop', { cast: null }), ['Sparta Q3']);
  // Laconia, which the Prince's cast feeds, is in the war's lake as a page relation of its Brasidas (the record's
  // lake.rel), as it would be after the build; without the relation it waits for the build.
  assert.deepEqual(newTerms('pelop', { cast: { records: [{ ...NEW_CAST.records[0], lake: { ...NEW_CAST.records[0].lake, rel: undefined } }] } }), ['Brasidas of Sparta Q7', 'Brasides Q7']);
  // A record written before the lake field: its kind for the type, its label and fed names alone.
  assert.deepEqual(newTerms('pelop', { cast: { records: [{ ...NEW_CAST.records[0], lake: undefined }] } }), ['Brasidas Q7', 'Sparta Q3', 'Brasides Q7']);
});

test('bookLake: another book is not tagged by a cast’s new entity, nor is the cast’s own run', () => {
  assert.deepEqual(newTerms('gibbon', { cast: null }), ['Sparta Q3']);
  assert.deepEqual(newTerms('gibbon'), ['Sparta Q3'], 'Gibbon reads its own cast, which has none of them');
  assert.deepEqual(newTerms('pelop', { cast: NEW_CAST, own: false }), ['Sparta Q3'], 'the run reads no cast');
  assert.ok(!lakeWithoutCast('pelop', NEW_CAST, undefined, [], { all: NEW_LAKE, feeds: NEW_FEEDS, adopted: {}, known: {} }).has('Q7'));
});

test('lakeEntry: what the lake build makes of an item, as the cast record carries it', () => {
  const item = { q: 'Q2', label: 'Cesare Borgia', aliases: ['Caesar Borgia', 'Duke Valentino'], p31: ['Q5'], dates: { born: '1475-09-13', died: '1507-03-12' }, wiki: 'Cesare Borgia', rel: ['Q148540'] };
  assert.deepEqual(lakeEntry(item), { type: 'person', aliases: ['Caesar Borgia', 'Duke Valentino'], rel: ['Q148540'] });
  assert.equal(lakeEntry({ q: 'Q3', label: 'Battle of Agnadello', aliases: [], p31: ['Q178561'], dates: { date: '1509-05-14' } }).type, 'conflict');
  assert.equal(lakeEntry({ q: 'Q4', label: 'Euboea', aliases: [], p31: ['Q23442'], dates: {} }).rel, undefined, 'an item cached before the relations has none');
});
