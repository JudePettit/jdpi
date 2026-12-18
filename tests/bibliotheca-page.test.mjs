// Bibliotheca · Augmented Books, the reading page (bibliotheca/neo/): its pure parts in Node (the address, a paragraph's
// HTML and its terms, the screens for an era, how a pane frame moves) and the page's own files against the page
// contract; then, when JDPI_URL is set (e.g. JDPI_URL=http://localhost:8787), the page in a browser: on the test
// fixture (three excerpts of The Prince with their terms, bibliotheca/neo/fixture.json, served in place of the shelf),
// on the real book, at phone width and inside the shell. PRP_PAGES=0 leaves the browser tests out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readHash, writeHash, readMap } from '../bibliotheca/neo/lib/hash.js';
import { paragraphHtml, validTerms, termsOnScreen, distinctTerms, termCount, chapterLabel } from '../bibliotheca/neo/lib/text.js';
import { eraRows, eraFromFacts, bookEra, kardashevStep, kardashevPolity, yearOf, fmtEra, KARDASHEV_STEPS } from '../bibliotheca/neo/lib/era.js';
import { frameMove } from '../bibliotheca/neo/lib/frame.js';
import { shellHash } from '../kino/lib/links.js';
import { pageTest, launch, drawn } from './tools/pages.mjs';
import { yearsText } from '../design/vm-click.js';
import { builtOn } from './tools/as-built.mjs';
import { aiByline } from '../bibliotheca/lib/marks.js';
import { expandBook } from '../bibliotheca/lib/terms.js'; // a book file's terms in the full form

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const file = p => readFileSync(join(ROOT, p), 'utf8');
const read = p => JSON.parse(file(p));
const FIXTURE = read('bibliotheca/neo/fixture.json');
const SHELF = read('bibliotheca/data/index.json');
const PRINCE = expandBook(read('bibliotheca/data/books/the-prince.json'));
const TODAY = new Date('2026-10-30T12:00:00Z');
// The only routes the shell accepts from a page (shell.js, 'prp:navigate').
const SHELL_ROUTE = /^#\/[a-z-]+(\/[\w-]+){0,2}(\?at=[^#\s]*)?$/;
const unescape = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// A paragraph's HTML back to its text: line breaks for <br>, tags gone, entities decoded.
const textOf = html => unescape(html.replace(/<br>/g, '\n').replace(/<[^>]+>/g, ''));

/* ---------- the address ---------- */
const NONE = { book: null, ch: null, p: null, t: null, pane: null, show: null, era: null };
test('address: reads every key, and anything malformed as absent', () => {
  assert.deepEqual(readHash('#book=the-prince&ch=12&p=c12-p03&t=Q70972&pane=ency'), { ...NONE, book: 'the-prince', ch: 12, p: 'c12-p03', t: 'Q70972', pane: 'ency' });
  assert.deepEqual(readHash('book=the-prince'), { ...NONE, book: 'the-prince' }, 'with or without the #');
  assert.deepEqual(readHash(''), NONE);
  assert.deepEqual(readHash('#book=../secrets&ch=1.5&p=<b>&t=France&pane=side&show=../x&era=mine'), NONE);
  assert.equal(readHash('#ch=0').ch, 0, 'the dedication is chapter 0');
  assert.equal(readHash('#t=q70972').t, 'Q70972', 'a QID typed in lower case');
  assert.equal(readHash('#t=Q0').t, null);
  assert.equal(readHash('#pane=VM').pane, 'vm');
  assert.equal(readHash('#pane=terms').pane, 'terms', 'AR Mode\'s "On screen" tab (BI-23)');
  // The screen shown in the pane: a row key of the "In Vitruvian Manager" tab, and only with that tab open.
  assert.deepEqual(readHash('#book=the-prince&t=Q70972&pane=vm&show=kardashev&era=term'), { ...NONE, book: 'the-prince', t: 'Q70972', pane: 'vm', show: 'kardashev', era: 'term' });
  for (const k of ['progress', 'retrospective', 'battlefield-history', 'historical-calendar', 'pestle', 'war-focus:korean-war', 'm0', 'm7', 'm12', 'm99']) assert.equal(readHash(`#pane=vm&show=${k}`).show, k, k);
  assert.equal(readHash('#pane=vm&show=War-Focus:Korean-War').show, 'war-focus:korean-war', 'typed in capitals');
  for (const k of ['kardashev2', 'war-focus:', 'war-focus:<b>', 'm100', 'mx', 'encyclopedia', '']) assert.equal(readHash(`#pane=vm&show=${encodeURIComponent(k)}`).show, null, `"${k}"`);
  assert.equal(readHash('#pane=ency&show=kardashev').show, null, 'a screen means nothing on the Master Index tab');
  assert.equal(readHash('#show=kardashev').show, null, 'nor with the pane shut');
  // Whose era: the term's, or (absent) the book's.
  assert.equal(readHash('#era=TERM').era, 'term');
  assert.equal(readHash('#era=book').era, null, 'the book’s era is the default, not a value');
});

test('address: writes a canonical hash that reads back, leaving out what would not', () => {
  const s = { book: 'the-prince', ch: 0, p: 'c00-p01', t: 'Q1399', pane: 'vm', show: null, era: null };
  assert.equal(writeHash(s), '#book=the-prince&ch=0&p=c00-p01&t=Q1399&pane=vm');
  assert.deepEqual(readHash(writeHash(s)), s);
  const shown = { ...s, show: 'war-focus:korean-war', era: 'term' };
  assert.equal(writeHash(shown), '#book=the-prince&ch=0&p=c00-p01&t=Q1399&pane=vm&show=war-focus:korean-war&era=term', 'the screen after the pane, the era last');
  assert.deepEqual(readHash(writeHash(shown)), shown);
  assert.equal(writeHash({ pane: 'ency', ch: 3 }), '', 'no book, no address');
  assert.equal(writeHash({ book: 'the-prince', ch: null, p: '', t: 'France', pane: 'side' }), '#book=the-prince');
  assert.equal(writeHash({ book: 'the-prince', ch: 3, t: 'Q70972' }), '#book=the-prince&ch=3&t=Q70972', 'a term may stay highlighted with the pane shut');
  assert.equal(writeHash({ book: 'the-prince', t: 'Q70972', pane: 'ency', show: 'kardashev', era: 'term' }), '#book=the-prince&t=Q70972&pane=ency&era=term', 'a screen only with pane=vm');
  assert.equal(writeHash({ book: 'the-prince', pane: 'vm', show: 'nowhere', era: 'book' }), '#book=the-prince&pane=vm', 'an unknown screen and the book’s era are not written');
});

/* ---------- a paragraph and its terms ---------- */
test('text: a paragraph renders its terms as Master Index links, in the words of the text, and nothing else changes', () => {
  const href = q => `/encyclopedia/index.html#${q}`;
  for (const c of FIXTURE.chapters) for (const p of c.paragraphs) {
    const html = paragraphHtml(p, { href });
    assert.equal(textOf(html), p.text, `${p.id}: the text survives`);
    const links = [...html.matchAll(/<a class="term" data-qid="(Q\d+)" data-jdpi-ency="\1" href="([^"]+)" title="[^"]*">([^<]*)<\/a>/g)];
    assert.equal(links.length, p.terms.length, `${p.id}: every term is a link`);
    links.forEach((m, i) => {
      assert.equal(m[1], p.terms[i].qid);
      assert.equal(m[2], href(p.terms[i].qid));
      assert.equal(unescape(m[3]), p.text.slice(p.terms[i].s, p.terms[i].e));
    });
    assert.match(html, new RegExp(`^<p class="para${p.kind === 'para' ? '' : ' ' + p.kind}" id="${p.id}" data-p="${p.id}">`));
  }
  // Verse keeps its lines; a footnote mark is set small; markup in the text is escaped, never run.
  const verse = FIXTURE.chapters.flatMap(c => c.paragraphs).find(p => p.kind === 'verse');
  assert.equal((paragraphHtml(verse).match(/<br>/g) || []).length, verse.text.split('\n').length - 1);
  assert.match(paragraphHtml({ id: 'x', text: 'the Duke Lodovico[1] to raise' }), /Lodovico<sup class="fn">\[1\]<\/sup> to/);
  assert.match(paragraphHtml({ id: 'x', text: '<img src=x onerror=alert(1)> & "so"' }), /&lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;so&quot;/);
});

test('text: terms with broken offsets or ids are left out rather than garbling the text', () => {
  const p = { id: 'x', text: 'Rome and Sparta and France', terms: [
    { s: 0, e: 4, qid: 'Q17167', label: 'Roman Republic' }, { s: 2, e: 8, qid: 'Q5', label: 'overlaps' }, { s: 9, e: 15, qid: 'Sparta', label: 'no QID' },
    { s: 20, e: 26, qid: 'Q70972', label: 'Kingdom of France' }, { s: 22, e: 99, qid: 'Q1', label: 'past the end' }, { s: 1.5, e: 3, qid: 'Q2', label: 'not whole' }] };
  assert.deepEqual(validTerms(p).map(t => t.qid), ['Q17167', 'Q70972']);
  assert.equal(textOf(paragraphHtml(p)), p.text);
  assert.deepEqual(termCount([p]), { n: 2, distinct: 2 });
});

test('text: the terms in view fold into distinct entries in reading order, with counts and the words used', () => {
  const ch3 = FIXTURE.chapters.find(c => c.n === 3);
  const rows = termsOnScreen(ch3.paragraphs);
  const firstSeen = [...new Set(ch3.paragraphs.flatMap(p => p.terms.map(t => t.qid)))];
  assert.deepEqual(rows.map(r => r.qid), firstSeen);
  for (const r of rows) assert.equal(r.n, ch3.paragraphs.flatMap(p => p.terms).filter(t => t.qid === r.qid).length, r.label);
  // One entry, several words: the Swiss in chapter XXVI are "Swiss" and "Switzers".
  const swiss = termsOnScreen(FIXTURE.chapters.find(c => c.n === 26).paragraphs).find(r => r.qid === 'Q435583');
  assert.deepEqual(swiss.forms.sort(), ['Swiss', 'Switzers']);
  assert.deepEqual(distinctTerms([{ qid: 'Q1', form: 'a' }, { qid: 'Q2', label: 'B', form: 'b' }, { qid: 'Q1', label: 'A', form: 'a' }]),
    [{ qid: 'Q1', label: 'a', n: 2, forms: ['a'] }, { qid: 'Q2', label: 'B', n: 1, forms: ['b'] }]);
  assert.deepEqual(chapterLabel({ n: 0, heading: 'Dedication', title: 'Dedication' }), { no: '', title: 'Dedication' });
  assert.deepEqual(chapterLabel({ n: 12, heading: 'Chapter XII', title: 'How many kinds of soldiery' }), { no: 'Chapter XII', title: 'How many kinds of soldiery' });
});

/* ---------- the screens for an era ---------- */
test('era: The Prince\'s period (1494–1527) opens the Invention Timeline and Kardashev; the rest say why not', () => {
  const rows = eraRows([1494, 1527], { today: TODAY });
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(by.progress.at, 'science/progress/index.html#y=1527&f=1494');
  assert.equal(by.kardashev.at, 'kardashev/index.html#y=1500');
  // National Analysis opens one country as it is today, and The Prince names none of today's countries: no row.
  assert.ok(!rows.some(r => r.module === 'pestle'), 'no National Analysis row without a country');
  for (const [id, why] of [['retrospective', /1926/], ['battlefield-history', /1926/], ['war-focus', /1926/], ['historical-calendar', /1980/]]) {
    assert.equal(by[id].available, false, id);
    assert.match(by[id].reason, why, id);
  }
  // Every available screen opens through the shell, on a route shell.js accepts, in the module and suite the
  // registry gives it.
  const reg = read('registry.json');
  for (const r of rows) {
    const suite = reg.suites.find(s => s.modules.some(m => m.id === r.module));
    assert.equal(suite?.id, r.suite, `${r.module} is in suite ${r.suite}`);
    if (r.available) assert.match(shellHash({ suite: r.suite, module: r.module, at: r.at }, 'http://localhost:8787/'), SHELL_ROUTE);
  }
});

test('era: the twentieth century opens every screen, War Focus at each war\'s first month in the period', () => {
  const wars = read('battlefield/focus/data/index.json').wars;
  const rows = eraRows([1939, 1945], { wars, today: TODAY });
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(by.retrospective.at, 'https://hp-retrospective.pages.dev/#y=1939');
  assert.equal(by['battlefield-history'].at, 'battlefield/history/index.html#y=1939');
  assert.equal(by['historical-calendar'].available, false, 'the calendar begins in 1980');
  const focus = rows.filter(r => r.module === 'war-focus');
  assert.ok(focus.length >= 1 && focus.length <= 4 && focus.every(r => r.available));
  for (const r of focus) {
    const [, id, m] = r.at.match(/#war=([^&]+)&m=(\d{4}-\d{2})$/);
    const w = wars.find(x => x.id === decodeURIComponent(id));
    assert.ok(w, id);
    assert.ok(m >= w.start.slice(0, 7) && m >= '1939-01' && m <= (w.end || '9999').slice(0, 7), `${id} at ${m}`);
  }
  // The term that is itself a war comes first, at its own first month.
  const korea = wars.find(w => w.id === 'korean-war');
  if (korea) {
    const k = eraRows([1950, 1953], { wars, qid: korea.qid, today: TODAY }).find(r => r.module === 'war-focus');
    assert.equal(k.at, `battlefield/focus/index.html#war=korean-war&m=${korea.start.slice(0, 7)}`);
  }
  assert.equal(Object.fromEntries(eraRows([1989, 1991], { today: TODAY }).map(r => [r.id, r]))['historical-calendar'].at, 'q/calendar.html?period=history&month=1989-01');
  assert.equal(eraRows([2031, 2040], { today: TODAY }).find(r => r.id === 'historical-calendar').at, 'q/calendar.html?period=history&month=2026-01');
});

// The professor's review of 15 November 2026: the National Analysis row opened National Analysis with no country, even
// with Switzerland (Q39) chosen in the Manifesto. It now opens the country the row is about: the term's, when the term
// is one of today's countries or a place in one (the Master Index's Country relation: Ferrara is in Italy); else those
// the book names most, three at most; and where there is none, the row is left out.
// Refresh pins 2 (28 November 2026): the rule is tested on a fixture whatever the day. The book's terms and the
// entries' Country relations are the lake's and the books' tags, which lake-refresh rebuilds from Wikidata each month
// (lake-refresh.yml tags every book again against the new lake), and this file is in the deploy's list only, so the
// built books and entries are held to the lake's build of 26 November 2026 (lake/data/manifest.json, generated), and
// after a later build checked by shape.
test('era: the National Analysis row opens the country it is about, or is left out (fixture)', async () => {
  const { todayCountries } = await import('../bibliotheca/neo/lib/era.js');
  const byQid = new Map([['Q39', 'CHE'], ['Q38', 'ITA'], ['Q29', 'ESP'], ['Q34', 'SWE'], ['Q45', 'PRT'], ['Q31', 'BEL']]);
  const term = (qid, label) => ({ qid, label });
  const rows = cs => cs.map(c => [c.iso3, c.name, c.from, c.n]);
  // A term that is a country: that country, by the entry's label.
  assert.deepEqual(rows(todayCountries({ qid: 'Q39', entity: { label: 'Switzerland' }, terms: [term('Q29', 'Spain')], byQid })), [['CHE', 'Switzerland', 'term', 0]]);
  // A place in one, by the entry's Country relation (Ferrara is in Italy; the Papal States, no country today, is not listed).
  assert.deepEqual(todayCountries({ qid: 'Q13362', entity: { label: 'Ferrara', rel: { Country: [['Q38', 'Italy'], ['Q170174', 'Papal States']] } }, terms: [], byQid }).map(c => c.iso3), ['ITA']);
  // No term, or one in no country of today: the book's, most named first, the first named first on a tie, three at most.
  const book = [term('Q34', 'Sweden'), term('Q29', 'Spain'), term('Q99', 'California'), term('Q29', 'Spain'), term('Q31', 'Belgium'), term('Q34', 'Sweden'), term('Q29', 'Spain'), term('Q45', 'Portugal'), term('Q99', 'California'), term('Q99', 'California'), term('Q99', 'California')];
  assert.deepEqual(rows(todayCountries({ terms: book, byQid })), [['ESP', 'Spain', 'book', 3], ['SWE', 'Sweden', 'book', 2], ['BEL', 'Belgium', 'book', 1]]);
  assert.deepEqual(todayCountries({ qid: 'Q70972', entity: { label: 'Kingdom of France', rel: { Country: [['Q70972', 'Kingdom of France']] } }, terms: book.slice(0, 2), byQid }).map(c => [c.iso3, c.from]), [['SWE', 'book'], ['ESP', 'book']]);
  // None at all: no row.
  assert.deepEqual(todayCountries({ qid: 'Q70972', entity: { label: 'Kingdom of France' }, terms: [term('Q99', 'California')], byQid }), []);
  const pestle = cs => eraRows([1847, 1848], { countries: cs, today: TODAY }).filter(r => r.module === 'pestle').map(r => [r.id, r.at, r.today, r.place]);
  assert.deepEqual(pestle(todayCountries({ qid: 'Q39', entity: { label: 'Switzerland' }, byQid })), [['pestle:che', 'q/national.html#country=CHE', true, 'Switzerland today, not then']]);
  assert.match(pestle(todayCountries({ terms: book, byQid }))[0][3], /^Spain today, named 3 times in this book$/);
  assert.deepEqual(pestle([]), []);
});

test('era: the National Analysis row opens the country it is about, or is left out', async t => {
  const { todayCountries } = await import('../bibliotheca/neo/lib/era.js');
  const brief = read('national/data/brief.json'), byQid = new Map(brief.countries.filter(c => c.qid).map(c => [c.qid, c.iso3]));
  const lake = q => read(`lake/data/e/${+q.slice(1) % 512}.json`)[q];
  const termsOf = slug => expandBook(read(`bibliotheca/data/books/${slug}.json`)).chapters.flatMap(c => c.paragraphs.flatMap(p => p.terms || []));
  const manifesto = termsOf('communist-manifesto'), prince = termsOf('the-prince'), onWar = termsOf('on-war');
  const pestle = cs => eraRows([1847, 1848], { countries: cs, today: TODAY }).filter(r => r.module === 'pestle').map(r => [r.id, r.at, r.today, r.place]);
  // The built books by shape, whatever the day: three countries at most, each one National Analysis lists, the book's
  // own most named first.
  const iso = new Set(byQid.values());
  for (const terms of [manifesto, prince, onWar]) {
    const cs = todayCountries({ terms, byQid });
    assert.ok(cs.length <= 3 && cs.every(c => iso.has(c.iso3) && c.from === 'book'), JSON.stringify(cs));
    assert.ok(cs.every((c, i) => i === 0 || cs[i - 1].n >= c.n), 'the most named first');
  }
  if (!builtOn(read('lake/data/manifest.json').generated, '2026-11-26')) {
    t.skip('the lake and the books were rebuilt after 26 November 2026 (lake-refresh tags every book again from Wikidata): the named terms below are as that build held them, and the rule is tested on the fixture above');
    return;
  }
  // A term that is a country: that country.
  const swiss = todayCountries({ qid: 'Q39', entity: lake('Q39'), terms: manifesto, byQid });
  assert.deepEqual(swiss.map(c => [c.iso3, c.name, c.from]), [['CHE', 'Switzerland', 'term']]);
  assert.deepEqual(pestle(swiss), [['pestle:che', 'q/national.html#country=CHE', true, 'Switzerland today, not then']]);
  // A place in one: Ferrara is in Italy (and the Papal States, which is no country today).
  assert.deepEqual(todayCountries({ qid: 'Q13362', entity: lake('Q13362'), terms: prince, byQid }).map(c => c.iso3), ['ITA']);
  // No term, or one in no country of today (the Kingdom of France is its own Country): the book's, most named first.
  // On War names Spain 19 times, Sweden 6 and Portugal 2 (of 1810) as the countries of today. Its Russia is the
  // Russian Empire and its Poland the partitioned Commonwealth, neither a country of today, and its Switzerland of
  // 1799–1830 is left untagged (shelf.mjs, 18 November 2026: the lake has only the Old Confederacy to 1798 and the
  // federal state of 1848), so Poland and Switzerland are no longer among them.
  const war = todayCountries({ terms: onWar, byQid });
  assert.deepEqual(war.map(c => [c.iso3, c.from]), [['ESP', 'book'], ['SWE', 'book'], ['PRT', 'book']]);
  assert.match(pestle(war)[0][3], /^Spain today, named \d+ times in this book$/);
  assert.deepEqual(todayCountries({ qid: 'Q70972', entity: lake('Q70972'), terms: manifesto, byQid }).map(c => c.iso3), ['CHE', 'BEL', 'ESP']);
  // None at all: The Prince names none of today's countries, so with the Kingdom of France there is no row.
  assert.deepEqual(todayCountries({ qid: 'Q70972', entity: lake('Q70972'), terms: prince, byQid }), []);
  assert.deepEqual(pestle([]), []);
  // The address keeps the row shown: show=pestle:che, and the old show=pestle still reads.
  assert.equal(readHash('#pane=vm&show=pestle:CHE').show, 'pestle:che');
  assert.equal(readHash('#pane=vm&show=pestle').show, 'pestle');
});

test('era: with a term\'s own dates, War Focus lists only the war that is the term', () => {
  const wars = read('battlefield/focus/data/index.json').wars;
  const focus = (era, opts) => eraRows(era, { wars, today: TODAY, ...opts }).filter(r => r.module === 'war-focus');
  // Italy's own era, 1946 to today: the wars of those years are not Italy's (the review found the Greek Civil War,
  // the Chinese Civil War, the First Indochina War and the Korean War listed).
  assert.deepEqual(focus([1946, 2026], { qid: 'Q38', ownEra: true }).map(r => [r.available, r.reason]), [[false, 'none of its wars is this term']]);
  assert.ok(focus([1946, 2026], { qid: 'Q38' }).every(r => r.available) && focus([1946, 2026], { qid: 'Q38' }).length >= 1, 'for a book of those years they are listed');
  // A term that is a war: that war alone, at its own first month.
  const korea = wars.find(w => w.id === 'korean-war');
  if (korea) assert.deepEqual(focus([1945, 2026], { qid: korea.qid, ownEra: true }).map(r => r.at), [`battlefield/focus/index.html#war=korean-war&m=${korea.start.slice(0, 7)}`]);
  // An era that ends before 1926 says that first.
  assert.match(focus([987, 1791], { qid: 'Q70972', ownEra: true })[0].reason, /begin in 1926/);
});

test('era: Kardashev steps and polities, an entity\'s dates, a book\'s period', () => {
  const energy = read('kardashev/data/energy.json');
  assert.deepEqual(KARDASHEV_STEPS, energy.steps.map(s => s.year), 'the steps are the tracker\'s');
  assert.equal(kardashevStep(1510), 1500);
  assert.equal(kardashevStep(0), 1);
  assert.equal(kardashevStep(1875), 1850, 'a tie goes to the earlier step');
  assert.equal(kardashevStep(2026), 2025);
  assert.equal(kardashevPolity('Kingdom of France', energy.polities, 1500), 'france');
  assert.equal(kardashevPolity('Kingdom_of_France', energy.polities, 1500), 'france');
  assert.equal(kardashevPolity('Kingdom of France', energy.polities, 1800), null, 'not after 1791');
  assert.equal(kardashevPolity('Duchy of Milan', energy.polities, 1500), null);
  assert.ok(eraRows([987, 1791], { polity: 'france', today: TODAY }).find(r => r.id === 'kardashev').at.endsWith('&p=france'));
  assert.deepEqual(eraFromFacts({ born: '1469-05-03', died: '1527-06-21' }), [1469, 1527]);
  assert.deepEqual(eraFromFacts({ founded: '0987', dissolved: '1791-09-04' }), [987, 1791]);
  assert.deepEqual(eraFromFacts({ founded: '1946-06-18' }, 2026), [1946, 2026], 'a standing state runs to today');
  assert.deepEqual(eraFromFacts({ date: '-0500' }), [-500, -500]);
  assert.equal(eraFromFacts({}), null);
  // Mixed pairs, as the lake has the Roman Empire: the earliest beginning to the latest end, not 476 alone.
  assert.deepEqual(eraFromFacts({ dissolved: '0476-10-04', start: '-0027-0', end: '0395' }), [-27, 476]);
  assert.deepEqual(eraFromFacts({ died: '1527' }), [1527, 1527], 'an end alone is that year');
  assert.deepEqual(eraFromFacts({ founded: '-0735' }, 2026), [-735, 2026], 'a beginning alone runs to today');
  assert.deepEqual(eraFromFacts({ start: '1950-06-25', end: '1953-07-27', date: '1950' }), [1950, 1953], 'a date beside a pair adds nothing');
  assert.equal(yearOf('1527-06-21'), 1527);
  // The Master Index sweep (MI-10, 1c and 1d): a person born long ago whose death Wikidata does not record ran to
  // today (Euclid "333 BC to 2026"), and a year of five digits or more was no year (the Chicxulub crater's -66000000).
  assert.deepEqual(eraFromFacts({ born: '-0333' }, 2026), [-333, -333], 'Euclid: born 333 BC, no death recorded: that year alone');
  assert.deepEqual(eraFromFacts({ born: '1400' }, 2026), [1400, 1400], 'Chang Yŏngsil, born 1400');
  assert.deepEqual(eraFromFacts({ born: '1968-05-26' }, 2026), [1968, 2026], 'a person who may be living still runs to today');
  assert.deepEqual(eraFromFacts({ born: '1900' }, 2026), [1900, 1900], 'past a lifetime, no open end');
  assert.equal(yearOf('-66000000'), -66000000);
  assert.equal(yearOf('-4540000000'), -4540000000);
  assert.deepEqual(eraFromFacts({ founded: '-66000000' }, 2026), [-66000000, 2026], 'a thing still there (the crater) runs to today, as a standing state does');
  assert.deepEqual(eraFromFacts({ born: '-3200000', died: '-3200000' }), [-3200000, -3200000], 'Lucy');
  assert.equal(fmtEra([-500, 1]), '500 BC–1');
  assert.deepEqual(bookEra(PRINCE, SHELF.books[0]), { years: [1494, 1527], label: 'the book’s period' });
  assert.deepEqual(bookEra(PRINCE, null, { era: [1500, 1503] }).years, [1500, 1503], 'a chapter\'s own period wins');
  assert.deepEqual(bookEra({ author: { born: 1723, died: 1790 } }).years, [1723, 1790]);
  assert.equal(bookEra({}), null);
});

/* ---------- the pane's frames ---------- */
test('frames: a pane frame moves by hash on its own page, and loads anything else', () => {
  assert.deepEqual(frameMove('http://x/encyclopedia/#Q1', 'http://x/encyclopedia/index.html#Q2'), { how: 'hash', url: 'http://x/encyclopedia/#Q2' }, 'the page\'s clean address is kept');
  assert.deepEqual(frameMove('http://x/encyclopedia/#Q1', 'http://x/encyclopedia/index.html#Q1'), { how: 'none' });
  assert.deepEqual(frameMove('about:blank', 'http://x/encyclopedia/index.html#Q1'), { how: 'load', url: 'http://x/encyclopedia/index.html#Q1' });
  assert.equal(frameMove(null, 'http://x/a.html').how, 'load');
  assert.equal(frameMove('http://x/q/calendar?period=history&month=1990-01', 'http://x/q/calendar.html?period=history&month=1991-01').how, 'load', 'a query reloads');
  assert.equal(frameMove('http://x/science/progress/#y=1527&f=1494', 'http://x/kardashev/index.html#y=1500').how, 'load');
  assert.equal(frameMove('https://hp-retrospective.pages.dev/#y=1946', 'https://hp-retrospective.pages.dev/#y=1950').how, 'hash');
  assert.equal(frameMove('http://x/encyclopedia/#Q1', 'http://x/encyclopedia/').how, 'load', 'dropping the hash is a navigation');
});

/* ---------- the data as the page reads it ---------- */
test('data: every term of every book on the shelf renders, and every paragraph can be addressed', () => {
  for (const row of SHELF.books) {
    const book = expandBook(read(`bibliotheca/data/books/${row.slug}.json`));
    assert.equal(book.slug, row.slug);
    assert.deepEqual(readHash(writeHash({ book: row.slug })).book, row.slug, `${row.slug} is a slug the address keeps`);
    const ns = book.chapters.map(c => c.n);
    assert.equal(new Set(ns).size, ns.length, `${row.slug}: chapter numbers are unique`);
    const ids = new Set();
    for (const c of book.chapters) for (const p of c.paragraphs) {
      assert.equal(validTerms(p).length, p.terms.length, `${row.slug} ${p.id}: a term the page would skip`);
      assert.ok(!ids.has(p.id), `${row.slug} ${p.id}: duplicate id`); ids.add(p.id);
      assert.equal(readHash(writeHash({ book: row.slug, p: p.id })).p, p.id, `${row.slug} ${p.id}: the address keeps it`);
    }
  }
  // The fixture is three excerpts of the real book's text, with terms that are whole words of it and terms of the
  // corpus there: a re-tagged corpus may since have more, which the page tests on the fixture do not need, but never
  // fewer, so the page is not tested on a term the book no longer has (as Italy and Greece, now left untagged).
  const byId = new Map(PRINCE.chapters.flatMap(c => c.paragraphs).map(p => [p.id, p]));
  for (const p of FIXTURE.chapters.flatMap(c => c.paragraphs)) {
    assert.deepEqual({ kind: p.kind, text: p.text }, { kind: byId.get(p.id)?.kind, text: byId.get(p.id)?.text }, p.id);
    assert.equal(validTerms(p).length, p.terms.length, p.id);
    const corpus = new Set(byId.get(p.id).terms.map(t => `${t.s}:${t.e}:${t.qid}`));
    for (const t of p.terms) {
      assert.match(p.text.slice(t.s, t.e), /^[A-Z][\p{L}’']+$/u, `${p.id}: ${t.label}`);
      assert.ok(corpus.has(`${t.s}:${t.e}:${t.qid}`), `${p.id}: "${p.text.slice(t.s, t.e)}" → ${t.qid} is a term of the corpus there`);
    }
  }
  assert.deepEqual(FIXTURE.rights, PRINCE.rights, 'the fixture carries the corpus’s rights finding');
});

/* ---------- the page's own files ---------- */
test('page files: the page contract (front matter, connector, design system, tokens only)', () => {
  const html = file('bibliotheca/neo/index.html');
  assert.match(html, /<p class="prp-eyebrow" data-jdpi-standalone><span>Bibliotheca <span class="sep">·<\/span> Augmented Books<\/span><\/p>/);
  assert.match(html, /<script src="\.\.\/\.\.\/design\/prp-bar\.js" data-suite="bibliotheca" data-module="neo-classic" data-shell="\.\.\/\.\.\/" defer><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\.\.\/\.\.\/design\/prp\.css">/);
  assert.match(html, /<html lang="en" class="prp" data-suite="bibliotheca">/);
  // The page contract as the rename to Vitruvian Manager left it (design/PRP-STYLE.md): "<Submodule> · VM", the VM icon.
  assert.match(html, /<title>Augmented Books · Bibliotheca · VM<\/title>/);
  assert.match(html, /<link rel="icon" href="\.\.\/\.\.\/design\/brand-vm-icon\.svg" type="image\/svg\+xml">/);
  assert.match(html, /class="prp-title"/); assert.match(html, /class="prp-dek"/); assert.match(html, /class="prp-meta"/); assert.match(html, /class="prp-sources"/);
  assert.match(html, /role="tablist"/);
  assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ''), /JDP-I(?!q)|>\s*Q\s*·|H&amp;P|F&amp;E/, 'no old brand names');
  const css = file('bibliotheca/neo/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i, 'colours come from the design system\'s tokens');
  assert.match(css, /\.nc-col \{[^}]*font: var\(--nc-size\)\/1\.7 var\(--prp-font-serif\)/, 'the text is the design system\'s serif');
  assert.match(css, /max-width: 66ch/, 'the reading measure');
});

/* ---------- the page in a browser ---------- */
const BASE = (process.env.JDPI_URL || '').replace(/\/$/, '');
const PAGE = BASE ? pageTest : { skip: 'set JDPI_URL to test the page' };
const FIXTURE_ROW = {
  slug: FIXTURE.slug, title: FIXTURE.title, author: FIXTURE.author.name, translator: FIXTURE.translator.name, year: FIXTURE.work.published, era: FIXTURE.era,
  words: FIXTURE.chapters.reduce((a, c) => a + c.words, 0), chapters: FIXTURE.chapters.length,
  paragraphs: FIXTURE.chapters.reduce((a, c) => a + c.paragraphs.length, 0), terms: FIXTURE.chapters.reduce((a, c) => a + termCount(c.paragraphs).n, 0),
};
// The fixture on the shelf, ahead of the real books.
async function withFixture(page) {
  await page.route('**/bibliotheca/data/index.json', route => route.fulfill({ json: { generated: SHELF.generated, books: [FIXTURE_ROW, ...SHELF.books] } }));
  await page.route('**/bibliotheca/data/books/fixture-the-prince.json', route => route.fulfill({ json: FIXTURE }));
}
// A screen sent away while it loads: in Screens only Augmented Books sends the last screen's frame to about:blank (Hold,
// Escape, the next turn), and a screen still fetching its data then logs "TypeError: Failed to fetch" from its own catch,
// after its pagehide (seen twice, science/progress and kardashev; races-4/abort-probe.mjs makes it every time). The
// document is gone and no visitor sees it. An init script in each frame says, at pagehide, how many of its fetches were
// still under way; watch() lets that many such errors from that screen's folder pass, until a page of that folder is
// opened again. A screen that is shown and fails to load its data is still an error.
const SENT_AWAY = () => {
  if (window === top) return;
  let n = 0;
  const get = window.fetch;
  window.fetch = function (...a) { n++; return get.apply(this, a).finally(() => { n--; }); };
  console.debug(`__opened ${location.href}`);
  addEventListener('pagehide', () => { if (n) console.debug(`__sent-away ${n} ${location.href}`); });
};
const folderOf = href => href.split(/[?#]/)[0].replace(/[^/]*$/, '');
// Uncaught errors, and console errors, except a resource on another site that did not load (the fonts, Wikimedia
// images in an entry: the network, not the page), and the errors of a screen sent away (SENT_AWAY, above). `only` keeps
// those whose source matches (inside the shell, this page's).
function watch(page, only = null) {
  const errors = [], away = new Map();
  page.on('pageerror', e => { if (!only || only.test(e.stack || '')) errors.push(`pageerror: ${e.message}`); });
  page.on('console', m => {
    if (m.type() === 'debug') {
      const [word, n, href] = m.text().split(' ');
      if (word === '__opened') away.delete(folderOf(n));
      else if (word === '__sent-away') away.set(folderOf(href), +n);
      return;
    }
    if (m.type() !== 'error') return;
    const url = m.location()?.url || '';
    const gone = /^TypeError: Failed to fetch(\n|$)/.test(m.text()) && [...away.keys()].find(f => away.get(f) > 0 && url.startsWith(f));
    if (gone) { away.set(gone, away.get(gone) - 1); return; }
    if (/Failed to load resource/.test(m.text()) && url && !url.startsWith(BASE)) return;
    if (only && !only.test(url)) return;
    errors.push(`console: ${m.text()} (${url})`);
  });
  return errors;
}
// Wait until AR Mode's "On screen" tab (BI-23; the floating bar until then) lists exactly the distinct terms whose
// links are in view (under the sticky head, above the pane's sheet on a phone), in reading order, worked out from the
// page as a reader sees it, not from the page's own idea of the reading region; return them.
async function barShows(page) {
  const h = await page.waitForFunction(() => {
    const top = document.querySelector('#head').getBoundingClientRect().bottom, pane = document.querySelector('#pane');
    const bottom = innerHeight - (!pane.hidden && getComputedStyle(pane).position === 'fixed' ? pane.getBoundingClientRect().height : 0);
    const want = [];
    for (const a of document.querySelectorAll('#text a.term')) { const r = a.getBoundingClientRect(); if (r.bottom > top && r.top < bottom && !want.includes(a.dataset.qid)) want.push(a.dataset.qid); }
    const chips = [...document.querySelectorAll('#chips .nc-chip')].map(b => b.dataset.term);
    return JSON.stringify(chips) === JSON.stringify(want) && want;
  }, null, { timeout: 8000 });
  return h.jsonValue();
}
const frameOf = (page, sel) => page.locator(sel).elementHandle().then(h => h.contentFrame());
// Waits until the page has stood still for `frames` drawn frames (no glide under way and, given `sel`, that element not
// moved by a reflow either); returns where the page stands.
const still = (page, frames = 10, sel = null) => page.evaluate(([n, sel]) => new Promise((resolve, reject) => {
  const at = () => `${Math.round(scrollY)}|${sel ? Math.round(document.querySelector(sel)?.getBoundingClientRect().top ?? -1) : ''}`;
  let was = at(), same = 0;
  const give = setTimeout(() => reject(new Error(`the page did not stand still for ${n} frames within 10 s`)), 10000);
  const f = () => { const now = at(); if (now === was) same++; else { same = 0; was = now; } if (same >= n) { clearTimeout(give); resolve(scrollY); } else requestAnimationFrame(f); };
  requestAnimationFrame(f);
}), [frames, sel]);
// The page's fetches, and the reading of their bodies, still under way (an init script, so it is in place before the
// page's own): a test that holds a file waits on it for every answer the page asked for to have come and been read.
// The code that awaited them has then run too, in the same task as the last of them (their promise jobs), before the
// wait's next check.
const COUNT_FETCHES = () => {
  window.__inflight = 0;
  const count = p => { window.__inflight++; return p.finally(() => { window.__inflight--; }); };
  const get = window.fetch;
  window.fetch = function (...a) { return count(get.apply(this, a)); };
  for (const m of ['json', 'text', 'arrayBuffer', 'blob']) { const read = Response.prototype[m]; Response.prototype[m] = function () { return count(read.call(this)); }; }
};
const fetchesDone = page => page.waitForFunction(() => window.__inflight === 0, null, { timeout: 30000 });

test('page: the fixture: terms as links, AR Mode\'s "On screen" follows the terms in view, a term opens its entry, the address follows', PAGE, async () => {
  const browser = await launch();
  try {
    // 1120 px: wide enough to split, narrow enough that the pane narrows the text (so closing it reflows the text).
    const page = await browser.newPage({ viewport: { width: 1120, height: 800 } });
    const errors = watch(page);
    await withFixture(page);
    await page.goto(`${BASE}/bibliotheca/neo/#book=fixture-the-prince&ch=3`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#text p.para', { timeout: 20000 });
    // The connector's return bar comes a moment after the page loads and moves the text down (as reading() waits for
    // it, below): waited for, so that it does not arrive among the scrolls this test makes.
    await page.waitForSelector('.prp-returnbar', { state: 'attached', timeout: 8000 }).catch(() => {});
    const ch3 = FIXTURE.chapters.find(c => c.n === 3);
    assert.equal(await page.locator('#shelf').inputValue(), 'fixture-the-prince');
    assert.equal((await page.locator('#chapter-title').innerText()).replace(/\s+/g, ' '), 'III Concerning mixed principalities');
    assert.equal(await page.locator('#text p.para').count(), ch3.paragraphs.length);

    // Every term is a link into the Master Index, in the data's order and the text's own words.
    const links = await page.locator('#text a.term').evaluateAll(as => as.map(a => ({ qid: a.dataset.qid, text: a.textContent, href: a.href })));
    assert.deepEqual(links.map(({ qid, text }) => ({ qid, text })), ch3.paragraphs.flatMap(p => p.terms.map(t => ({ qid: t.qid, text: p.text.slice(t.s, t.e) }))));
    for (const l of links) assert.equal(l.href, `${BASE}/encyclopedia/index.html#${l.qid}`);

    // AR Mode, one button (BI-23): no bar lies over the text; the terms on screen are the pane's first tab.
    assert.equal(await page.locator('#popout, #bar-toggle, #bar-switch').count(), 0, 'no floating bar, no terms button of its own');
    assert.equal(await page.getAttribute('#pane-toggle', 'aria-label'), 'AR Mode');
    await page.waitForSelector('#text p.current');
    await page.evaluate(() => document.fonts.ready);
    // Opened at a chapter, the chapter's head is at the top and stays there while the fonts arrive.
    await page.waitForTimeout(300);
    // (Within two pixels: Chromium on Linux lands the sticky head at a fraction after the jump, 0.48 px then 1.48 px
    // on the CI runner; what matters is that the head is at the top, not a page further down.)
    const headTop = await page.evaluate(() => document.querySelector('#head').getBoundingClientRect().top);
    assert.ok(Math.abs(headTop) < 2, `the chapter head is at the top (${headTop})`);
    await page.click('#pane-toggle');
    await page.waitForSelector('#pane:not([hidden])');
    assert.equal(await page.getAttribute('#pane-toggle', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('#tab-terms', 'aria-selected'), 'true', 'AR Mode opens on the terms on screen');
    await page.waitForFunction(() => /&pane=terms$/.test(location.hash));
    // The tab lists the terms in view; scrolled on, others; the address follows the current paragraph.
    const top = await barShows(page);
    assert.equal(await page.locator('#terms-count').innerText(), String(top.length));
    assert.equal(await page.textContent('#pane-title'), `${top.length} term${top.length === 1 ? '' : 's'} in view`);
    // Opening AR Mode pins the reader's paragraph (keepPlace) until the page's next rendering has seen it on screen; a
    // scroll by script (no wheel, touch, press or key, which let go of the pin) made before that rendering is undone
    // by the pane's reflow, which holds the pin (27 November 2026, on a loaded machine: back at Q70972 and Q153529).
    // Every wait above can pass before the page has drawn once, so the test waits for its drawing.
    await drawn(page);
    await page.evaluate(() => document.getElementById('c03-p07').scrollIntoView({ block: 'center' }));
    const end = await barShows(page);
    assert.ok(end.includes('Q12560'), `the Turk at the end of the excerpt: ${end}`);
    assert.notDeepEqual(end, top, 'the list changed as the reader scrolled');
    await page.waitForFunction(() => /&p=c03-p0[67]\b/.test(location.hash));
    assert.equal(readHash(await page.evaluate(() => location.hash)).p, await page.evaluate(() => document.querySelector('#text p.current').id));
    assert.match(await page.locator('#pos').innerText(), /^¶ [67] of 7 · \d+%$/);
    assert.equal(await page.evaluate(() => document.querySelector('#head').getBoundingClientRect().top), 0, 'the chapter head stays at the top');
    assert.equal((await page.locator('#chapter-title').innerText()).replace(/\s+/g, ' '), 'III Concerning mixed principalities');
    // P closes AR Mode and opens it again; T opens it on the terms on screen, and closes it from there.
    await page.keyboard.press('p');
    await page.waitForSelector('#pane', { state: 'hidden' });
    assert.equal(await page.getAttribute('#pane-toggle', 'aria-pressed'), 'false');
    await page.keyboard.press('p');
    await page.waitForSelector('#panel-terms:not([hidden])');
    await page.click('#tab-vm');
    await page.keyboard.press('t');
    await page.waitForSelector('#panel-terms:not([hidden])');
    await page.keyboard.press('t');
    await page.waitForSelector('#pane', { state: 'hidden' });
    await page.keyboard.press('t');
    await page.waitForSelector('#panel-terms:not([hidden])');
    // At the very end of the page the sources fill the screen: no term in view, and the tab says so. (T has just
    // opened AR Mode, which pins the paragraph, as above: the page draws before the scroll.)
    await drawn(page);
    const foot = await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); return scrollY; });
    if (!(await barShows(page)).length) assert.equal(await page.locator('#chips').innerText(), 'No terms in view.');
    const stayed = await page.evaluate(() => scrollY);
    assert.ok(stayed >= foot - 1, `the page stayed at the foot, not pulled back to the pinned paragraph (${foot} then ${stayed})`);
    await page.evaluate(() => document.getElementById('c03-p07').scrollIntoView({ block: 'center' }));
    await barShows(page);

    // Clicking a term uses it: every occurrence ringed, its chip pressed, the pane open beside the text on its entry.
    await page.locator('#text a.term[data-qid="Q12560"]').first().click();
    await page.waitForSelector('#pane:not([hidden])');
    assert.equal(await page.locator('a.term.lit').count(), await page.locator('a.term[data-qid="Q12560"]').count());
    assert.equal(await page.getAttribute('#chips .nc-chip[data-term="Q12560"]', 'aria-pressed'), 'true');
    const [book, pane] = await Promise.all(['#book .nc-col', '#pane'].map(s => page.locator(s).boundingBox()));
    assert.ok(pane.x >= book.x + book.width, 'book | pane, side by side above 1100 px');
    // A click opens the term's map view, the card (design S1 and 2.4); its Master Index entry is one tab away.
    await page.waitForFunction(() => /&t=Q12560&pane=map/.test(location.hash));
    assert.equal(await page.getAttribute('#tab-map', 'aria-selected'), 'true');
    await page.click('#tab-ency');
    await page.waitForFunction(() => /&t=Q12560&pane=ency$/.test(location.hash));
    assert.equal(await page.locator('#pane-title').innerText(), 'Ottoman Empire');
    // The Master Index page frames (same origin, no X-Frame-Options), on the entry.
    const ency = await frameOf(page, '#ency-frame');
    await ency.waitForFunction(() => location.hash === '#Q12560' && document.querySelector('#entity h2')?.textContent === 'Ottoman Empire', null, { timeout: 30000 });
    assert.equal(await page.locator('#ency-fallback').isHidden(), true);
    // Another term, from the "On screen" tab: the entry opens on the Master Index tab, the same frame moved by hash,
    // without reloading.
    await ency.evaluate(() => { window.stillHere = true; });
    await page.evaluate(() => document.querySelector('#text a.term[data-qid="Q70972"]').scrollIntoView({ block: 'center' }));
    assert.ok((await barShows(page)).includes('Q70972'));
    await page.click('#tab-terms');
    await page.click('#chips .nc-chip[data-term="Q70972"]');
    await page.waitForSelector('#panel-ency:not([hidden])');
    await ency.waitForFunction(() => location.hash === '#Q70972' && document.querySelector('#entity h2')?.textContent === 'Kingdom of France', null, { timeout: 15000 });
    assert.equal(await ency.evaluate(() => window.stillHere), true, 'no reload');
    assert.equal(await page.getAttribute('#pane-open', 'href'), `${BASE}/#/rs/encyclopedia?at=${encodeURIComponent(`${BASE}/encyclopedia/index.html#Q70972`)}`);
    // A link in the entry that opens at the top (the framed Master Index believes it is in the shell): on its own,
    // the page sends it to a new tab, the shell at that place, and the book stays where it is.
    const topLink = ency.locator('#entity a[target="_top"]').first();
    await topLink.waitFor({ timeout: 15000 });
    const [tab] = await Promise.all([page.context().waitForEvent('page', { timeout: 15000 }), topLink.click()]);
    await tab.waitForURL(new RegExp(`^${BASE}/#/[a-z-]+/`), { timeout: 15000 });
    await tab.close();
    assert.equal(new URL(page.url()).pathname, '/bibliotheca/neo/', 'the book is still the page');
    assert.match(page.url(), /&t=Q70972&pane=ency$/);
    assert.equal(await ency.evaluate(() => location.hash), '#Q70972', 'and the pane still shows the entry');

    // In Vitruvian Manager: the screens for the book's period; one shown in the pane, at the period.
    await page.click('#tab-vm');
    await page.waitForSelector('#era-rows li[data-key="progress"]');
    const progress = page.locator('#era-rows li[data-key="progress"]');
    assert.equal(decodeURIComponent(await progress.locator('a').getAttribute('data-shell-hash')), `#/ns/progress?at=${BASE}/science/progress/index.html#y=1527&f=1494`);
    assert.match(await page.locator('#era-rows li.off[data-key="war-focus"]').innerText(), /its wars begin in 1926/);
    // National Analysis opens one country as it is today: the Kingdom of France is none of today's, and The Prince
    // names none of them, so its row is left out (the professor's review of 15 November 2026).
    assert.equal(await page.locator('#era-rows li[data-key^="pestle"]').count(), 0);
    await progress.locator('[data-show]').click();
    const vm = await frameOf(page, '#vm-frame');
    await vm.waitForFunction(() => /\/science\/progress\/(index\.html)?$/.test(location.pathname) && location.hash === '#y=1527&f=1494', null, { timeout: 20000 });
    await page.waitForFunction(() => /&pane=vm&show=progress$/.test(location.hash), null, { timeout: 5000 });
    assert.equal(await page.getAttribute('#pane-tall', 'aria-pressed'), 'false', 'beside the text the pane keeps its height');
    // The term's own dates are a choice too (the Kingdom of France: 987 to 1791, so War Focus still says why not).
    await vm.evaluate(() => { window.stillHere = true; });
    await page.click('#era-pick input[value="term"]');
    await page.waitForFunction(() => /the dates of Kingdom of France/.test(document.querySelector('#era-title').textContent), null, { timeout: 10000 });
    assert.match(await page.locator('#era-rows li.off[data-key="war-focus"]').innerText(), /its wars begin in 1926/);
    // The screen in the pane follows the era: the same Invention Timeline frame, moved to France's dates by its hash.
    await vm.waitForFunction(() => location.hash === '#y=1791&f=987', null, { timeout: 10000 });
    assert.equal(await vm.evaluate(() => window.stillHere), true, 'no reload');
    await page.waitForFunction(() => /&t=Q70972&pane=vm&show=progress&era=term$/.test(location.hash), null, { timeout: 5000 });

    // A reload brings back the screen shown in the pane and whose era it is.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#vm-frame:not([hidden])', { timeout: 20000 });
    const vm2 = await frameOf(page, '#vm-frame');
    await vm2.waitForFunction(() => /\/science\/progress\/(index\.html)?$/.test(location.pathname) && location.hash === '#y=1791&f=987', null, { timeout: 20000 });
    assert.equal(await page.locator('#era-pick input[value="term"]').isChecked(), true);
    assert.match(await page.locator('#pane-title').innerText(), /^Invention Timeline · 987 to 1791$/);
    assert.equal(await page.locator('#era-rows li[data-key="progress"]').getAttribute('aria-current'), 'true');
    assert.match(page.url(), /&t=Q70972&pane=vm&show=progress&era=term$/);

    // The reload above landed on the address's paragraph; the browser does not then put back its own remembered scroll
    // (until 15 December 2026 it did in about half of all reloads, and moved the text 23 px as this test measured it).
    assert.equal(await page.evaluate(() => history.scrollRestoration), 'manual');

    // Closing the pane gives the text the width back, the paragraph being read where it was.
    const before = await page.evaluate(() => { const p = document.querySelector('#text p.current'); return { id: p.id, top: p.getBoundingClientRect().top }; });
    await page.click('#pane-close');
    assert.equal(await page.locator('#pane').isHidden(), true);
    // The text re-flows to its full width and the place is restored a frame or two later, so wait for it to settle
    // rather than measure the reflow itself (CI once caught it 9 px short).
    const settled = await page.waitForFunction(([id, top]) => Math.abs(document.getElementById(id).getBoundingClientRect().top - top) <= 2,
      [before.id, before.top], { timeout: 3000 }).then(() => true, () => false);
    const after = await page.evaluate(id => document.getElementById(id).getBoundingClientRect().top, before.id);
    assert.ok(settled && Math.abs(after - before.top) <= 2, `the reader's place kept: ${before.top} → ${after}`);
    await page.waitForFunction(() => !/pane=|show=/.test(location.hash) && /t=Q70972/.test(location.hash));

    // Keys: → and ← move between chapters, and the address says which.
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => /^#book=fixture-the-prince&ch=26\b/.test(location.hash));
    assert.equal((await page.locator('#chapter-no').innerText()), 'XXVI');
    assert.equal(await page.locator('#text p.verse').count(), 2);
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => /^#book=fixture-the-prince&ch=3\b/.test(location.hash));
    // A term first dated after the book's period (an address may still name one: the Master Index's Italy, 1946)
    // offers no era of its own: the pane keeps the book's period, whatever the address asks.
    await page.evaluate(() => { location.hash = '#book=fixture-the-prince&ch=3&t=Q38&pane=vm&era=term'; });
    await page.waitForFunction(() => !document.querySelector('#pane').hidden && /the book’s period/.test(document.querySelector('#era-title').textContent), null, { timeout: 15000 });
    assert.equal(await page.locator('#era-pick').isHidden(), true, 'no choice of Italy’s 1946 to today beside a text of 1513');
    assert.match(await page.locator('#era-title').innerText(), /1494–1527/);
    assert.equal(await page.locator('#era-rows li.off[data-key="retrospective"]').count(), 1);
    assert.equal(await page.locator('#vm-frame').isHidden(), true, 'an address with no screen named shows the list alone');
    // By now the entity linker (design/jdpi-entities.js, 1.6 s after load) has run: it adds no second ◈ link to a term
    // or a chip, which carry their own.
    await page.waitForTimeout(800);
    assert.equal(await page.locator('#text a.jdpi-ency, #byline a.jdpi-ency, #chips a.jdpi-ency').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: the real book opens at a deep link with the paragraph in place, and the contents change chapter', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = watch(page);
    await page.goto(`${BASE}/bibliotheca/neo/#book=the-prince&ch=12&p=c12-p08`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#text p.para.current', { timeout: 20000 });
    await page.evaluate(() => document.fonts.ready);
    // The reflows after the fonts, and the connector's return bar, settled: the paragraph has stood still.
    await page.waitForSelector('.prp-returnbar', { state: 'attached', timeout: 8000 }).catch(() => {});
    await still(page, 10, '#c12-p08');
    const ch12 = PRINCE.chapters.find(c => c.n === 12);
    const at = await page.evaluate(() => ({ id: document.querySelector('#text p.current').id, top: document.getElementById('c12-p08').getBoundingClientRect().top, head: document.querySelector('#head').offsetHeight }));
    assert.equal(at.id, 'c12-p08');
    assert.ok(at.top >= at.head && at.top <= at.head + 30, `the paragraph sits under the head: ${at.top} (head ${at.head})`);
    assert.equal(await page.locator('#text a.term').count(), termCount(ch12.paragraphs).n);
    assert.equal(await page.locator('#chapter-no').innerText(), 'XII');
    assert.equal(await page.locator('#shelf').inputValue(), 'the-prince');
    assert.equal(await page.evaluate(() => location.hash), '#book=the-prince&ch=12&p=c12-p08');
    assert.equal(await page.title(), 'The Prince, Chapter XII · Augmented Books · Bibliotheca · VM', 'page titles end "· VM"');
    assert.match(await page.locator('#sources').innerText(), /Project Gutenberg pg1232[\s\S]*header, footer and licence have been removed/);
    assert.match(await page.locator('#sources').innerText(), /every work published before 1931 is in the public domain in the United States/);
    // Light and dark: the page and its terms take the design system's tokens for the theme in force.
    const look = () => page.evaluate(() => {
      const css = getComputedStyle(document.documentElement), probe = document.createElement('i');
      document.body.append(probe);
      const resolve = v => { probe.style.color = css.getPropertyValue(v).trim(); return getComputedStyle(probe).color; };
      const out = { body: getComputedStyle(document.body).backgroundColor, canvas: resolve('--prp-canvas'), term: getComputedStyle(document.querySelector('#text a.term')).backgroundColor, soft: resolve('--prp-bb-soft') };
      probe.remove();
      return out;
    });
    const light = await look();
    await page.emulateMedia({ colorScheme: 'dark' });
    const dark = await look();
    for (const t of [light, dark]) { assert.equal(t.body, t.canvas); assert.equal(t.term, t.soft); }
    assert.notEqual(light.body, dark.body);
    await page.emulateMedia({ colorScheme: 'light' });
    // The contents list every chapter; choosing one opens it at its top.
    await page.click('#toc-toggle');
    assert.equal(await page.locator('#toc-list a').count(), PRINCE.chapters.length);
    await page.click('#toc-list a[data-ci="13"]');
    await page.waitForFunction(() => /^#book=the-prince&ch=13\b/.test(location.hash));
    assert.equal(await page.locator('#toc').isHidden(), true);
    assert.equal(await page.locator('#chapter-no').innerText(), 'XIII');
    assert.ok(Math.abs(await page.evaluate(() => document.querySelector('#head').getBoundingClientRect().top)) <= 1, 'the chapter starts at the top');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// Until BI-23 the terms were a strip over the text, and this test kept what it covered out of what the page counted as
// in view. Now they are AR Mode's "On screen" tab: nothing lies over the text, a deep link lands just under the head,
// and the tab lists what the head and the sheet leave in view.
test('page: AR Mode on its terms: a deep link lands under the head, the list is what is in view through the chapter, a term clicked stays in view', PAGE, async () => {
  const browser = await launch();
  const open = async (width, hash) => {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } });
    const page = await ctx.newPage(), errors = watch(page);
    await page.goto(`${BASE}/bibliotheca/neo/${hash}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#text p.para.current', { timeout: 20000 });
    await page.evaluate(() => document.fonts.ready);
    // The reflows after the fonts, and the connector's return bar, settled: the current paragraph has stood still.
    await page.waitForSelector('.prp-returnbar', { state: 'attached', timeout: 8000 }).catch(() => {});
    await still(page, 10, '#text p.para.current');
    return { ctx, page, errors };
  };
  try {
    // 1120 px, AR Mode open on its terms (pane=terms in the address): the paragraph sits just under the head.
    const { ctx, page, errors } = await open(1120, '#book=the-prince&ch=3&p=c03-p16&pane=terms');
    assert.equal(await page.getAttribute('#tab-terms', 'aria-selected'), 'true');
    const p = await page.evaluate(() => ({ id: document.querySelector('#text p.current').id, top: document.getElementById('c03-p16').getBoundingClientRect().top, head: document.querySelector('#head').getBoundingClientRect().bottom }));
    assert.equal(p.id, 'c03-p16');
    assert.ok(p.top >= p.head && p.top <= p.head + 30, `the paragraph sits under the head: ${JSON.stringify(p)}`);
    await barShows(page);
    for (const f of [0.3, 0.42, 0.54, 0.66, 0.78]) { await page.evaluate(f => window.scrollTo(0, f * document.documentElement.scrollHeight), f); await barShows(page); }
    assert.deepEqual(errors, []);
    await ctx.close();

    // 1280 px, AR Mode shut: "France" in the first line of c03-p13, clicked, opens its entry and stays in view.
    const w = await open(1280, '#book=the-prince&ch=3&p=c03-p13');
    const france = w.page.locator('#c03-p13 a.term[data-qid="Q70972"]').first();
    await france.click();
    await w.page.waitForSelector('#pane:not([hidden])');
    // The term and the head read in one go, of one layout: two reads could straddle the return bar's late arrival
    // (design/prp-bar.js, in the page's flow), as National's Play and label did on 27 November 2026.
    const { box, head } = await w.page.evaluate(() => {
      const b = document.querySelector('#c03-p13 a.term[data-qid="Q70972"]').getBoundingClientRect();
      return { box: { y: b.y, height: b.height }, head: document.querySelector('#head').getBoundingClientRect().bottom };
    });
    assert.ok(box.y >= head && box.y + box.height <= 800, `the term clicked is in view: ${box.y} (head ${head})`);
    await w.page.waitForFunction(() => /&p=c03-p13&t=Q70972&pane=map/.test(location.hash)); // its map view (design S1)
    assert.equal(await w.page.getAttribute('#chips .nc-chip[data-term="Q70972"]', 'aria-pressed'), 'true', 'its chip on the terms tab is pressed');
    assert.deepEqual(w.errors, []);
    await w.ctx.close();
  } finally { await browser.close(); }
});

// The test above failed now and then on "Test and deploy" in November 2026. Run 46166310456 on the 28th had the
// paragraph at 114.09 px and the head's foot at 81.59 px, 32.5 px apart: the head measured for the jump was 102 px,
// a title of three lines (20.8 px a line), and the head read afterwards was the two-line one. The title stood on
// three lines in the fallback font when the jump landed, the web fonts came, the head lost a line, and the pin held
// the paragraph at its old height on the screen. Here the head is made to grow and shrink by hand, so the order of
// the fonts and the jump does not matter: the paragraph keeps its distance from the head both ways.
test('page: a paragraph pinned by a jump goes with the head when the head grows or shrinks', PAGE, async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1120, height: 800 } });
    const page = await ctx.newPage(), errors = watch(page);
    await page.goto(`${BASE}/bibliotheca/neo/#book=the-prince&ch=3&p=c03-p16&pane=terms`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#text p.para.current', { timeout: 20000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForSelector('.prp-returnbar', { state: 'attached', timeout: 8000 }).catch(() => {});
    await still(page, 10, '#text p.para.current');
    const read = () => page.evaluate(() => {
      const head = document.querySelector('#head');
      return { id: document.querySelector('#text p.current')?.id, gap: document.getElementById('c03-p16').getBoundingClientRect().top - head.getBoundingClientRect().bottom, head: head.offsetHeight, sticky: getComputedStyle(head).position };
    });
    // The head's own padding stands in for a title's second line; two frames let its resize observer answer.
    const pad = async px => {
      await page.evaluate(px => new Promise(done => { document.querySelector('#head').style.paddingBottom = px; requestAnimationFrame(() => requestAnimationFrame(done)); }), px);
      await still(page, 10, '#text p.para.current');
    };
    const a = await read();
    assert.equal(a.id, 'c03-p16');
    assert.equal(a.sticky, 'sticky', 'the head is sticky at this width');
    assert.ok(a.gap >= 0 && a.gap <= 30, `the paragraph sits under the head: ${JSON.stringify(a)}`);
    await pad('24px');
    const b = await read();
    // (By 12 px, not 24: with padding under it, the margin of -12 px on the fade at the head's foot, its ::after, no
    // longer passes through the foot and takes the fade's 12 px out of the head's height; the text moves 24 px.)
    assert.ok(b.head >= a.head + 10, `the head grew: ${JSON.stringify({ a, b })}`);
    assert.ok(Math.abs(b.gap - a.gap) <= 1.5, `the paragraph went down with the head: ${JSON.stringify({ a, b })}`);
    assert.equal(b.id, 'c03-p16', 'and is still the current paragraph');
    await pad('');
    const c = await read();
    assert.equal(c.head, a.head, 'the head is as it was');
    assert.ok(Math.abs(c.gap - a.gap) <= 1.5, `the paragraph came back up with the head: ${JSON.stringify({ a, c })}`);
    assert.equal(c.id, 'c03-p16');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test('page: at phone width the pane is a sheet under the text, and nothing scrolls sideways', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
    const errors = watch(page);
    await withFixture(page);
    await page.goto(`${BASE}/bibliotheca/neo/#book=fixture-the-prince&ch=3&p=c03-p03`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#text p.para.current', { timeout: 20000 });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
    assert.equal(await wide(), 360);
    const term = page.locator('#text a.term[data-qid="Q70972"]').first();
    await term.click();
    await page.waitForSelector('#pane:not([hidden])');
    const sheet = await page.evaluate(() => { const p = document.querySelector('#pane'), r = p.getBoundingClientRect(); return { position: getComputedStyle(p).position, top: r.top, bottom: r.bottom, width: r.width }; });
    assert.equal(sheet.position, 'fixed');
    assert.ok(sheet.top > 250 && Math.round(sheet.bottom) === 780 && Math.round(sheet.width) === 360, JSON.stringify(sheet));
    const t = await term.boundingBox();
    assert.ok(t.y + t.height <= sheet.top, 'the term clicked stays above the sheet');
    await page.click('#tab-terms');
    await barShows(page); // AR Mode's terms count only what the sheet leaves in view
    assert.equal(await wide(), 360);
    // "Show here" on a phone: the sheet opens taller for the screen, which is scrolled past its own front matter (title,
    // description, readings) to what it shows for the era.
    await page.click('#tab-vm');
    await page.locator('#era-rows li[data-key="progress"] [data-show]').click();
    assert.equal(await page.getAttribute('#pane-tall', 'aria-pressed'), 'true');
    const vm = await frameOf(page, '#vm-frame');
    await vm.waitForFunction(() => {
      const m = document.querySelector('.prp-meta');
      return /\/science\/progress\//.test(location.pathname) && m && scrollY > 0 && m.getBoundingClientRect().bottom <= 8 && m.getBoundingClientRect().bottom >= -40;
    }, null, { timeout: 20000 });
    assert.equal(await wide(), 360);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: inside the shell, a hash move keeps the page loaded and the pane\'s links move the shell', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = watch(page, /\/bibliotheca\//); // the shell's own panels fetch from other sites; this page's errors only
    // Bibliotheca is a module of its own (November 2026), Augmented Books its reader: the address it had under Kino lands
    // there, under its own name in the breadcrumb and the sidebar, in its own accent.
    await page.goto(`${BASE}/#/kino/bibliotheca`, { waitUntil: 'domcontentloaded' });
    const frame = await (await page.waitForSelector('#frames iframe.active[data-module="neo-classic"]', { timeout: 20000 })).contentFrame();
    await frame.waitForSelector('#text p.para', { timeout: 20000 });
    assert.equal(await page.evaluate(() => location.hash), '#/bibliotheca/neo-classic');
    assert.equal((await page.textContent('#crumbs')).replace(/\s+/g, ''), 'VM/Bibliotheca/AugmentedBooks');
    assert.equal(await page.getAttribute('#nav a[aria-current="page"]', 'href'), '#/bibliotheca/neo-classic');
    assert.equal(await frame.evaluate(() => document.documentElement.dataset.suite), 'bibliotheca');
    assert.equal(await frame.evaluate(() => document.documentElement.classList.contains('prp-embedded')), true);
    // The shell's frame at a 1440 px window is 1168 px wide; with AR Mode shut the text takes most of it (BI-21), and
    // nothing lies beside or over it.
    const list = await frame.evaluate(() => ({ width: innerWidth, text: document.querySelector('#text').getBoundingClientRect().width, scroll: document.documentElement.scrollWidth <= innerWidth }));
    assert.ok(list.width >= 1150 && list.width < 1240, `the frame is ${list.width} px`);
    assert.ok(list.text >= 0.8 * list.width && list.scroll, JSON.stringify(list));
    // Inside the shell a term's own link is the shell's route to its entry.
    assert.match(await frame.locator('#byline a.term').getAttribute('href'), new RegExp(`^${BASE}/#/rs/encyclopedia\\?at=`));
    // A deep link moves the page by its hash alone: same document, new chapter and paragraph. (Once the shell has seen
    // the frame load: until then shell.js compares with the address it asked for, bibliotheca/neo/index.html, which the
    // server has redirected to bibliotheca/neo/, and a hash written on the former reloads the page.)
    await page.waitForFunction(() => !document.querySelector('#frames iframe[data-module="neo-classic"]').hasAttribute('data-loading'), null, { timeout: 20000 });
    await frame.evaluate(() => { window.stillHere = true; });
    // (An old deep link, at Kino's address, moves the same frame, and the address becomes Bibliotheca's.)
    const deep = encodeURIComponent(`${BASE}/bibliotheca/neo/index.html#book=the-prince&ch=12&p=c12-p06`);
    await page.evaluate(h => { location.hash = h; }, `#/kino/bibliotheca?at=${deep}`);
    await frame.waitForFunction(() => document.querySelector('#text p.current')?.id === 'c12-p06', null, { timeout: 15000 });
    assert.equal(await frame.evaluate(() => window.stillHere), true, 'no reload');
    assert.equal(await page.evaluate(() => location.hash), `#/bibliotheca/neo-classic?at=${deep}`);
    // The pane's "open in Vitruvian Manager" moves the shell to that screen, at the book's period.
    await frame.click('#pane-toggle');
    await frame.click('#tab-vm');
    await frame.waitForSelector('#era-rows li[data-key="kardashev"] a');
    await frame.click('#era-rows li[data-key="kardashev"] a');
    await page.waitForFunction(() => location.hash.startsWith('#/rs/kardashev?at='), null, { timeout: 10000 });
    assert.match(decodeURIComponent(await page.evaluate(() => location.hash)), /kardashev\/index\.html#y=1500$/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

/* ---------- Augmented Reading, the shared pane and full screen (B1, B2) ----------
   The narrator's page tests, with the fake speech engine and the fake proxy of tests/tools/voice-fakes.mjs. The pure
   parts are tested in tests/bibliotheca-narrator.test.mjs. Imported here, at the end, so nothing above changes. */
const { chapterPassages, costFrom, speakable } = await import('../bibliotheca/neo/lib/narrate.js');
const { chapterTerms, span, nearestTerm, follow } = await import('../bibliotheca/neo/lib/follow.js');
const { FAKE_SPEECH, fakeProxy, RYAN_ID } = await import('./tools/voice-fakes.mjs');
const CH3 = PRINCE.chapters.find(c => c.n === 3), FX1 = FIXTURE.chapters.find(c => c.n === 1), FX3 = FIXTURE.chapters.find(c => c.n === 3);
// A page with the fake speech engine (and the fixture on the shelf), opened at an address, Augmented Reading turned on.
async function reading(browser, hash, { viewport = { width: 1366, height: 768 }, speech = {}, proxy = null, ar = true, context = {}, fixture = false } = {}) {
  const ctx = await browser.newContext({ viewport, ...context });
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.addInitScript(SENT_AWAY);
  await page.addInitScript(FAKE_SPEECH, speech);
  if (fixture) await withFixture(page);
  // With no proxy played, it answers as the real one does before it is set up (the local server has no Functions).
  const said = proxy ? await fakeProxy(page, proxy) : await fakeProxy(page, { available: false }).then(() => null);
  await page.goto(`${BASE}/bibliotheca/neo/${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#text p.para.current', { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  // On its own the page gains the connector's return bar a moment after it loads, which moves the text down: wait
  // for it, so that nothing measured below moves under the test.
  await page.waitForSelector('.prp-returnbar', { state: 'attached', timeout: 8000 }).catch(() => {});
  // A turns the mode on, which pins the reader's paragraph until the page's next rendering has seen it (keepPlace): a
  // test that scrolls by script next waits for that rendering, or the pane's reflow scrolls the page back to the pin.
  if (ar) { await page.keyboard.press('a'); await page.waitForSelector('#nar:not([hidden])'); await drawn(page); }
  return { ctx, page, errors, said };
}
const spokenN = page => page.evaluate(() => window.__spoken.length);
const narAt = page => page.evaluate(() => ({ pid: window.__narrator.passage?.id, k: window.__narrator.pos.k, playing: window.__narrator.playing }));
// The unit being read, as the page marks it: the highlight's text, and its box against the reading region.
const MARK = () => {
  // The box is the unit's: the piece being read of a long sentence (nc-say-part), else the sentence.
  const r = [...(CSS.highlights.get('nc-say') || [])][0], part = [...(CSS.highlights.get('nc-say-part') || [])][0], head = document.querySelector('#head').getBoundingClientRect().bottom;
  const pane = document.querySelector('#pane'), sheet = !pane.hidden && getComputedStyle(pane).position === 'fixed' && !document.querySelector('#layout').classList.contains('fill') ? pane.getBoundingClientRect().top : innerHeight;
  const box = (part || r)?.getBoundingClientRect();
  return { text: r?.toString() || '', top: box?.top, bottom: box?.bottom, region: [head, sheet], pid: window.__narrator.passage?.id, k: window.__narrator.pos.k };
};
const marked = page => page.evaluate(MARK);
// Waits (5 s at most) until the unit being read is marked inside the reading region, where keepInView brings it (a glide
// of a quarter of a second or so, longer on a busy machine), and returns the mark as it was then; or, if it never is,
// the mark as it is when the wait runs out, so that the assertion after it fails by name.
const markInView = page => page.waitForFunction(`(() => { const m = (${MARK})(); return m.top >= m.region[0] - 1 && m.bottom <= m.region[1] + 1 && m; })()`, null, { timeout: 5000 })
  .then(h => h.jsonValue(), () => marked(page));
const unitOf = (chapterData, pid, k) => speakable(chapterData.paragraphs.find(p => p.id === pid)).units[k];

test('page: AR Reader (Augmented Reading until 15 November 2026): the button and the kicker say so, the pane shows the nearest term before Play, the narrator reads and marks the unit, keeps it in view, and R pauses and resumes it', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors } = await reading(browser, '#book=the-prince&ch=3&p=c03-p03', { speech: { ms: 250 } });
    assert.match(await page.textContent('#ar-toggle'), /AR Reader/);
    assert.equal(await page.getAttribute('#ar-toggle', 'aria-label'), 'AR Reader');
    assert.equal(await page.getAttribute('#ar-toggle', 'aria-pressed'), 'true');
    await page.waitForFunction(() => /&pane=ency&ar=1$/.test(location.hash));
    assert.equal(await page.textContent('#pane-kicker'), 'AR Reader · Master Index');
    // Before Play, the term nearest the reader's paragraph.
    const { terms, base } = chapterTerms(CH3), p3 = CH3.paragraphs.find(p => p.id === 'c03-p03');
    const near = nearestTerm(terms, base.get('c03-p03'), base.get('c03-p03') + p3.text.length);
    const ency = await frameOf(page, '#ency-frame');
    await ency.waitForFunction(q => location.hash === `#${q}` && document.querySelector('#entity h2'), near, { timeout: 30000 });
    assert.deepEqual(await page.evaluate(() => window.__spoken), [], 'nothing is read until Play');
    // Play: the first unit of the paragraph under the reading line, without its footnote marks; it is the one marked.
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.__spoken.length >= 1);
    const first = speakable(p3).units[0];
    assert.equal((await page.evaluate(() => window.__spoken[0])).text, first.text);
    assert.doesNotMatch(first.text, /\[\d+\]/);
    for (let i = 0; i < 4; i++) {
      const m = await marked(page), u = unitOf(CH3, m.pid, m.k);
      assert.equal(m.text, CH3.paragraphs.find(p => p.id === m.pid).text.slice(u.say[0], u.say[1]), `the mark is the unit being read (${m.pid}:${m.k})`);
      await page.waitForTimeout(200);
    }
    // Past a screenful the page scrolls by itself, the unit stays in the reading region, and after the deep link the
    // current paragraph moves on with the voice.
    await page.waitForFunction(() => window.__narrator.passage?.id === 'c03-p07', null, { timeout: 30000 });
    const m = await markInView(page);
    assert.ok(m.top >= m.region[0] - 1 && m.bottom <= m.region[1] + 1, `the unit is in the reading region: ${JSON.stringify(m)}`);
    await page.waitForFunction(() => document.querySelector('#text p.current')?.id === 'c03-p07' && /&p=c03-p07&/.test(location.hash), null, { timeout: 5000 });
    // Scrolled away by hand, the page stays where the reader put it while the voice reads on. The wheel is turned
    // while the page is at rest: one turned while it glides to the next unit (keepInView's smooth scroll) is lost, as
    // the page then carries on following. (That is the page's behaviour mid-glide, noted, not what this step tests.)
    await page.mouse.move(300, 400);
    const y0 = await still(page);
    await page.mouse.wheel(0, -1500);
    // The wheel's scroll is the browser's own animation: waited for until it has moved the page up and the page then
    // stands still (a lost wheel fails by name below).
    await page.waitForFunction(y0 => scrollY <= Math.max(0, y0 - 1000), y0, { timeout: 5000 }).catch(() => {});
    const y = await still(page), n = await spokenN(page);
    assert.ok(y <= Math.max(0, y0 - 1000), `the wheel scrolled the page up (${y0} then ${y})`);
    await page.waitForFunction(n => window.__spoken.length >= n + 3, n, { timeout: 10000 });
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - y) <= 1, 'the page stayed put');
    // R pauses; R again reads the same unit from its start, and brings it back into view.
    await page.keyboard.press('r');
    const at = await narAt(page);
    assert.equal(at.playing, false);
    const stopped = await spokenN(page);
    await page.waitForTimeout(600);
    assert.equal(await spokenN(page), stopped, 'silent while paused');
    await page.keyboard.press('r');
    await page.waitForFunction(n => window.__spoken.length > n, stopped);
    assert.equal((await page.evaluate(n => window.__spoken[n], stopped)).text, unitOf(CH3, at.pid, at.k).text, 'the same unit again');
    const back = await markInView(page);
    assert.ok(back.top >= back.region[0] - 1 && back.bottom <= back.region[1] + 1, 'Play follows the voice again');
    await page.keyboard.press('r');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: the pane follows the rule\'s entries as it reads, with no reload; H holds and lets go; a term clicked holds; P opens the Master Index tab', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors } = await reading(browser, '#book=the-prince&ch=3', { speech: { ms: 150 } });
    const ency = await frameOf(page, '#ency-frame');
    await ency.waitForFunction(() => document.querySelector('#entity h2'), null, { timeout: 30000 });
    // The frame is loaded: from now on it must only move by hash. What the pane is sent is recorded inside it.
    await ency.evaluate(() => { window.stillHere = true; window.__sent = []; addEventListener('hashchange', () => window.__sent.push(location.hash.slice(1))); });
    const showing = (await ency.evaluate(() => location.hash)).slice(1);
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.__narrator.passage?.id === 'c03-p11', null, { timeout: 30000 });
    await page.keyboard.press('r');
    await page.waitForTimeout(300);
    const at = await narAt(page);
    // The same units through the rule, from Play (the first sentence shown at once).
    const { terms, base } = chapterTerms(CH3), want = [];
    let state = { showing, read: 0, fresh: true };
    outer: for (const p of chapterPassages(CH3)) for (const [k, u] of p.units.entries()) {
      const r = follow(state, span(base, p.id, u), terms); state = r.state;
      if (r.show) want.push(r.show);
      if (p.id === at.pid && k === at.k) break outer;
    }
    assert.ok(want.length >= 2, `the rule moves the pane ${want.length} times`);
    assert.deepEqual(await ency.evaluate(() => window.__sent), want, 'the entries the pane was sent are the rule\'s');
    assert.equal(await ency.evaluate(() => window.stillHere), true, 'and the frame was never reloaded');
    // H holds: the term showing becomes the reader's (t=), and the pane stays while the reading goes on.
    const held = want.at(-1);
    await page.keyboard.press('h');
    await page.waitForFunction(q => new RegExp(`&t=${q}&pane=ency&ar=1$`).test(location.hash), held);
    assert.equal(await page.getAttribute('#nar-hold', 'aria-pressed'), 'true');
    const sent = (await ency.evaluate(() => window.__sent)).length, n = await spokenN(page);
    await page.keyboard.press('r');
    await page.waitForFunction(n => window.__spoken.length >= n + 12, n, { timeout: 15000 });
    assert.equal((await ency.evaluate(() => window.__sent)).length, sent, 'held: the pane did not move');
    // H again: t= goes, and the pane shows the term nearest the unit being read.
    await page.keyboard.press('r');
    await page.keyboard.press('h');
    await page.waitForFunction(() => !/&t=/.test(location.hash));
    const now = await page.evaluate(() => ({ pid: window.__narrator.passage.id, k: window.__narrator.pos.k }));
    const u = unitOf(CH3, now.pid, now.k), sp = span(base, now.pid, u);
    await ency.waitForFunction(q => location.hash === `#${q}`, nearestTerm(terms, sp.from, sp.to), { timeout: 5000 });
    // A term clicked while it reads holds the pane on that term.
    await page.keyboard.press('r');
    const term = page.locator('#text a.term[data-qid="Q38"], #text a.term[data-qid="Q70972"]').first();
    const q = await term.getAttribute('data-qid');
    await term.scrollIntoViewIfNeeded();
    await term.click();
    await page.waitForFunction(q => new RegExp(`&t=${q}&`).test(location.hash), q);
    const n2 = await spokenN(page);
    await page.waitForFunction(n => window.__spoken.length >= n + 8, n2, { timeout: 15000 });
    assert.equal(await ency.evaluate(() => location.hash), `#${q}`, 'the reader\'s term stays');
    await page.keyboard.press('r');
    // P, with the mode on, opens the Master Index tab.
    await page.click('#tab-vm');
    await page.keyboard.press('p');
    await page.waitForSelector('#pane', { state: 'hidden' });
    await page.keyboard.press('p');
    await page.waitForSelector('#pane:not([hidden])');
    assert.equal(await page.getAttribute('#tab-ency', 'aria-selected'), 'true');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: the divider between the text and the pane, with a real pointer: the pane widens, the reader\'s paragraph stays within 2 px, and the share is kept', PAGE, async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage(), errors = watch(page);
    await page.goto(`${BASE}/bibliotheca/neo/#book=the-prince&ch=3&p=c03-p06&t=Q70972&pane=ency`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#pane:not([hidden])');
    await page.evaluate(() => document.fonts.ready);
    // The reflows after the fonts, and the connector's return bar, settled: the reader's paragraph has stood still.
    await page.waitForSelector('.prp-returnbar', { state: 'attached', timeout: 8000 }).catch(() => {});
    await still(page, 10, '#text p.current');
    const bar = page.locator('#pane > .prp-split-bar');
    assert.equal(await bar.getAttribute('role'), 'separator');
    assert.equal(await bar.getAttribute('aria-valuenow'), '44');
    const place = () => page.evaluate(() => { const p = document.querySelector('#text p.current'); return { id: p.id, top: p.getBoundingClientRect().top }; });
    const before = await place(), w0 = (await page.locator('#pane').boundingBox()).width;
    const b = await bar.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + 300);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + b.width / 2 - i * 15, b.y + 300);
    await page.mouse.up();
    const w1 = (await page.locator('#pane').boundingBox()).width;
    assert.ok(w1 > w0 + 100, `the pane widened: ${w0} → ${w1}`);
    const kept = await page.waitForFunction(([id, top]) => Math.abs(document.getElementById(id).getBoundingClientRect().top - top) <= 2, [before.id, before.top], { timeout: 3000 }).then(() => true, () => false);
    assert.ok(kept, `the reader's paragraph stayed: ${JSON.stringify(before)} → ${JSON.stringify(await place())}`);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('prp.split.bibliotheca')));
    assert.ok(saved > 44 && saved <= 60, `saved ${saved}`);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#pane:not([hidden])');
    assert.ok(Math.abs((await page.locator('#pane').boundingBox()).width - w1) <= 2, 'and kept after a reload');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: full screen is the whole page: the text and the pane side by side with no width limit, P leaves the text alone and centred; inside the shell it is Bibliotheca\'s frame', PAGE, async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await ctx.newPage(), errors = watch(page);
    await page.goto(`${BASE}/bibliotheca/neo/#book=the-prince&ch=3&p=c03-p06&t=Q70972&pane=ency`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#pane:not([hidden])');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForSelector('#text p.current'); // marked a frame or more after the pane shows
    const before = await page.evaluate(() => document.querySelector('#text p.current').id);
    await page.keyboard.press('f');
    await page.waitForFunction(() => document.fullscreenElement === document.documentElement && document.documentElement.hasAttribute('data-prp-fs'));
    const look = await page.evaluate(() => {
      const col = document.querySelector('#book .nc-col').getBoundingClientRect(), pane = document.querySelector('#pane').getBoundingClientRect();
      return { max: getComputedStyle(document.querySelector('.nc-page')).maxWidth, front: getComputedStyle(document.querySelector('.nc-front')).display, colRight: col.right, paneLeft: pane.left, paneRight: pane.right, w: innerWidth, size: getComputedStyle(document.querySelector('.nc-col')).fontSize };
    });
    assert.equal(look.max, 'none', 'the page\'s width limit is gone');
    assert.equal(look.front, 'none', 'and its own header');
    assert.ok(look.paneLeft >= look.colRight && look.paneRight > 1850, `side by side across the screen: ${JSON.stringify(look)}`);
    assert.equal(look.size, '20.16px', 'the reading size grows with the screen (1.05vw at 1920)');
    await page.waitForFunction(id => document.querySelector('#text p.current')?.id === id, before, { timeout: 3000 });
    await page.keyboard.press('p');
    await page.waitForSelector('#pane', { state: 'hidden' });
    const col = await page.locator('#book .nc-col').boundingBox();
    assert.ok(Math.abs(col.x + col.width / 2 - 960) <= 3, `the text alone, centred: ${JSON.stringify(col)}`);
    await page.keyboard.press('f');
    await page.waitForFunction(() => !document.fullscreenElement && !document.documentElement.hasAttribute('data-prp-fs'));
    // Inside the shell, the shell's full-screen element is Bibliotheca's frame.
    await page.goto(`${BASE}/#/bibliotheca/neo-classic`, { waitUntil: 'domcontentloaded' });
    const frame = await (await page.waitForSelector('#frames iframe.active[data-module="neo-classic"]', { timeout: 20000 })).contentFrame();
    await frame.waitForSelector('#text p.para', { timeout: 20000 });
    await frame.locator('#chapter-title').click(); // focus into the frame (the head's fade lies over the text's first 12 px)
    await page.keyboard.press('f');
    await page.waitForFunction(() => document.fullscreenElement?.matches?.('iframe[data-module="neo-classic"]'), null, { timeout: 5000 });
    await page.keyboard.press('f');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: Screens only lays the pane over the text under the head (1366 and 360 wide); the reading, the current paragraph and the address carry on; Escape gives the text back', PAGE, async () => {
  const browser = await launch();
  try {
    for (const [viewport, context] of [[{ width: 1366, height: 768 }, {}], [{ width: 360, height: 780 }, { isMobile: true, hasTouch: true }]]) {
      const { page, errors } = await reading(browser, '#book=the-prince&ch=3&p=c03-p02', { viewport, context, speech: { ms: 120 } });
      await page.keyboard.press('d');
      await page.waitForFunction(() => document.querySelector('#layout').classList.contains('fill'));
      const box = await page.evaluate(() => { const p = document.querySelector('#pane').getBoundingClientRect(), h = document.querySelector('#head').getBoundingClientRect(); return { top: p.top, left: p.left, right: p.right, bottom: p.bottom, head: h.bottom, w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth }; });
      assert.ok(Math.abs(box.top - box.head) <= 1 && box.left === 0 && Math.round(box.right) === box.w && Math.round(box.bottom) === box.h, `over the text, under the head: ${JSON.stringify(box)}`);
      assert.equal(box.sw, box.w, 'nothing scrolls sideways');
      assert.equal(await page.locator('#popout').count(), 0, 'no terms strip over anything');
      // The head's buttons still work, and the reading goes on beneath, the current paragraph and the address with it.
      await page.click('#nar-play');
      await page.waitForFunction(() => window.__spoken.length >= 2);
      await page.waitForFunction(() => window.__narrator.passage?.id === 'c03-p05', null, { timeout: 20000 });
      await page.waitForFunction(() => /&p=c03-p0[56]&/.test(location.hash) && /^c03-p0[56]$/.test(document.querySelector('#text p.current')?.id), null, { timeout: 5000 });
      await page.click('#nar-play');
      assert.equal(await page.getAttribute('#nar-play', 'aria-pressed'), 'false');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#layout').classList.contains('fill'));
      assert.equal(await page.locator('#pane').isVisible(), true, 'the pane stays open');
      assert.deepEqual(errors, []);
      await page.context().close();
    }
  } finally { await browser.close(); }
});

// BI-20 (Jude, 15 November 2026): in Screens only a screen of "In Vitruvian Manager" ran out about 100 px above the
// foot of the window (an empty subtitles strip), in a frame the list of screens left two fifths of the pane, its map cut
// off, with four scroll bars. The pane, and the screen in it, run from under the head to the foot of the window; on a
// desktop the screen is given the window's height and scaled to its frame, on a phone it keeps its own layout.
// The professor's review of 15 November 2026: On War's byline linked to encyclopedia/index.html#Q76430, an address with
// no entry. Q76430 is Clausewitz's Wikidata ID, but the Master Index then had no record of him (nothing on the site
// tagged or cast him; he has had his entry since VM's canon list of 25 November 2026), nor of Gibbon or Wieser, who
// still have none. A byline now links its author only to an
// entry the Master Index has, and names him plainly otherwise; here over every book of the shelf as the page draws it.
test('page: every book\'s byline links its author only to an entry the Master Index has (1440 × 900)', PAGE, async () => {
  const has = q => !!read(`lake/data/e/${+q.slice(1) % 512}.json`)[q];
  const browser = await launch();
  try {
    const { page, errors, ctx } = await reading(browser, `#book=${SHELF.books[0].slug}`, { viewport: { width: 1440, height: 900 }, ar: false });
    const seen = [];
    for (const row of SHELF.books) {
      const b = expandBook(read(`bibliotheca/data/books/${row.slug}.json`)), q = b.author?.qid;
      await page.goto(`${BASE}/bibliotheca/neo/#book=${row.slug}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(([t, name]) => document.querySelector('#book-title')?.textContent === t && document.querySelector('#byline')?.textContent.startsWith(name), [b.title, b.author.name], { timeout: 20000 });
      // An entry is looked up before the name is linked: wait for the link where there is an entry.
      // A paper's co-authors (the Papers shelf, 18 December 2026) are linked by the same rule, each after its own look-up.
      const co = row.shelf === 'papers' ? (b.editors || []).filter(e => /^co-author/.test(e.role || '') && e.qid && has(e.qid)).map(e => e.qid) : [];
      for (const w of [...(q && has(q) ? [q] : []), ...co]) await page.waitForSelector(`#byline a[data-qid="${w}"]`, { timeout: 10000 });
      const links = await page.locator('#byline a').evaluateAll(as => as.map(a => [a.dataset.qid, a.getAttribute('href')]));
      for (const [qid, href] of links) {
        assert.ok(qid && has(qid), `${row.slug}: the byline links ${qid}, which has no entry`);
        assert.ok(href.endsWith(`encyclopedia/index.html#${qid}`), `${row.slug}: ${href}`);
      }
      assert.deepEqual(links.map(l => l[0]), [...(q && has(q) ? [q] : []), ...co], `${row.slug}: the author is linked exactly when there is an entry`);
      // A book Claude translated: the byline in the marks' own words (bibliotheca/lib/marks.js, aiByline), with the day
      // the English was made (order step 4).
      if (row.translatorKind === 'ai') {
        const a = b.author, life = Number.isFinite(a.born) && Number.isFinite(a.died) ? ` (${fmtEra([a.born, a.died])})` : '';
        assert.equal(await page.locator('#byline').textContent(), aiByline(a.name + life, b.translator.made, b.sourceTranslator), `${row.slug}: the AI byline`);
      }
      seen.push([row.slug, links.length]);
    }
    // Clausewitz has had his entry since VM's canon list (25 November 2026).
    assert.deepEqual(seen.find(s => s[0] === 'on-war'), ['on-war', 1], 'On War: Clausewitz is linked to his entry');
    assert.deepEqual(seen.find(s => s[0] === 'the-prince'), ['the-prince', 1], 'The Prince: Machiavelli is linked to his entry');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

// The professor's review of 15 November 2026: the row opened National Analysis with no country. In the Manifesto with
// Switzerland chosen it opens Switzerland; in On War with no term, the country the book names most, Spain.
test('page: the National Analysis row opens the term\'s country, or the book\'s (1440 × 900)', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors, ctx } = await reading(browser, '#book=communist-manifesto&ch=0&p=c00-p06&t=Q39&pane=vm', { viewport: { width: 1440, height: 900 }, ar: false });
    const row = page.locator('#era-rows li[data-key^="pestle"]');
    await row.first().waitFor({ timeout: 20000 });
    assert.deepEqual(await row.evaluateAll(ls => ls.map(l => l.dataset.key)), ['pestle:che']);
    assert.match(await row.innerText(), /Switzerland today, not then/);
    assert.equal(decodeURIComponent(await row.locator('a').getAttribute('data-shell-hash')), `#/rt/pestle?at=${BASE}/q/national.html#country=CHE`);
    await row.locator('[data-show]').click();
    const vm = await frameOf(page, '#vm-frame');
    // (The frame can be read between two documents, when it has no body yet: that check waits on, it does not throw.)
    await vm.waitForFunction(() => location.hash === '#country=CHE' && /Switzerland/.test(document.body?.innerText || ''), null, { timeout: 20000 });
    await page.waitForFunction(() => /&t=Q39&pane=vm&show=pestle:che$/.test(location.hash), null, { timeout: 5000 });
    // On War, no term: Spain, named most often, then Sweden and Portugal (Clausewitz's Poland is the Commonwealth, not
    // today's country, and his Switzerland of before 1848 has no entry and is left unmarked: the tagging of 18 November 2026).
    await page.goto(`${BASE}/bibliotheca/neo/#book=on-war&pane=vm`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#era-rows li[data-key^="pestle"]').length === 3, null, { timeout: 20000 });
    assert.deepEqual(await row.evaluateAll(ls => ls.map(l => l.dataset.key)), ['pestle:esp', 'pestle:swe', 'pestle:prt']);
    assert.match(await row.first().innerText(), /Spain today, named \d+ times in this book/);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test('page: in Screens only a screen fills the pane to the foot of the window and is scaled to its frame (1530 × 770, 390 × 844)', PAGE, async () => {
  const browser = await launch();
  try {
    for (const [viewport, context] of [[{ width: 1530, height: 770 }, {}], [{ width: 390, height: 844 }, { isMobile: true, hasTouch: true }]]) {
      // show=pestle, an address from before 15 November 2026, means the first country's row: On War's Spain.
      const { page, errors, ctx } = await reading(browser, '#book=on-war&ch=1&p=c01-p02&pane=vm&show=pestle&ar=1', { viewport, context, speech: { ms: 120 }, ar: false });
      await page.waitForSelector('#nar:not([hidden])', { timeout: 20000 }); // ar=1 in the address: the pane stays on its screen
      const vm = await frameOf(page, '#vm-frame');
      await vm.waitForSelector('.prp-meta', { state: 'attached', timeout: 20000 });
      await page.keyboard.press('d');
      await page.waitForSelector('#layout.fill');
      const at = `${viewport.width} × ${viewport.height}`;
      const fits = () => page.waitForFunction(() => {
        const f = document.querySelector('#vm-frame'), z = Number(f.style.zoom || 1), b = f.getBoundingClientRect();
        return Math.abs(f.contentWindow.innerHeight * z - b.height) <= 2;
      }, null, { timeout: 5000 }).catch(() => {});
      await fits();
      const m = await page.evaluate(() => {
        const f = document.querySelector('#vm-frame'), b = f.getBoundingClientRect(), p = document.querySelector('#pane').getBoundingClientRect();
        const list = document.querySelector('#vm-list'), tabs = document.querySelector('#pane .prp-tabs');
        return { ih: innerHeight, head: document.querySelector('#head').getBoundingClientRect().bottom, pane: [p.top, p.bottom], frame: [b.top, b.bottom, b.height],
          zoom: Number(f.style.zoom || 1), inner: f.contentWindow.innerHeight, subs: document.querySelector('#subs').hidden,
          listScrolls: list.scrollHeight > list.clientHeight + 1, rows: [...list.querySelectorAll('li')].filter(li => li.offsetParent).map(li => li.dataset.key),
          tabsScroll: getComputedStyle(tabs).overflowY, pageBar: getComputedStyle(document.documentElement).scrollbarWidth };
      });
      const why = `${at}: ${JSON.stringify(m)}`;
      assert.equal(m.subs, true, `${at}: no subtitles strip before anything is said`);
      assert.ok(Math.abs(m.pane[0] - m.head) <= 1 && m.ih - m.pane[1] <= 2, `the pane from under the head to the foot: ${why}`);
      assert.ok(m.ih - m.frame[1] <= 2 && m.ih - m.frame[1] >= -1, `the screen runs to the foot of the window: ${why}`);
      assert.ok(m.frame[0] >= m.pane[0] && m.frame[1] <= m.pane[1] + 1, `the screen inside the pane: ${why}`);
      // The screen's own viewport, scaled, is exactly its frame: none of it hangs below, cut off.
      assert.ok(Math.abs(m.inner * m.zoom - m.frame[2]) <= 2, `the screen is not taller than its frame: ${why}`);
      if (viewport.width >= 1000) assert.ok(m.zoom < 1 && m.zoom >= 0.6 && Math.abs(m.inner - Math.min(m.ih, m.frame[2] / 0.6)) <= 2, `a desktop screen is given the window's height, scaled: ${why}`);
      else assert.equal(m.zoom, 1, `${at}: a phone's screen keeps its own layout`);
      assert.deepEqual(m.rows, ['pestle:esp'], `${at}: the list is the shown screen's row alone`);
      assert.equal(m.listScrolls, false, `${at}: the list does not scroll`);
      assert.equal(m.tabsScroll, 'hidden', `${at}: the tabs have no scroll bar`);
      assert.equal(m.pageBar, 'none', `${at}: the page's own scroll bar goes`);
      // Reading: the subtitles take the foot, the screen ends where they begin and is scaled again.
      await page.click('#nar-play');
      await page.waitForSelector('#subs:not([hidden])');
      await page.click('#nar-play');
      await fits();
      const r = await page.evaluate(() => {
        const f = document.querySelector('#vm-frame'), b = f.getBoundingClientRect(), s = document.querySelector('#subs').getBoundingClientRect();
        return { ih: innerHeight, frame: b.bottom, h: b.height, subs: [s.top, s.bottom], zoom: Number(f.style.zoom || 1), inner: f.contentWindow.innerHeight };
      });
      assert.ok(Math.abs(r.frame - r.subs[0]) <= 1 && r.ih - r.subs[1] <= 2 && Math.abs(r.inner * r.zoom - r.h) <= 2, `${at}, reading: ${JSON.stringify(r)}`);
      // Escape gives the text back: the screen at its own size, the whole list again.
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#layout.fill'));
      await page.waitForFunction(() => !document.querySelector('#vm-frame').style.zoom, null, { timeout: 5000 });
      assert.ok(await page.locator('#era-rows li').count() > 1 && await page.locator('#era-title').isVisible(), `${at}: the list is whole again`);
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarWidth), 'auto');
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

// BI-21 (Jude, 15 November 2026): with nothing open the text sat in a 606 px column in the middle of a 1,530 px window.
test('page: with nothing beside it the text takes most of the window (1530 × 770, 1920 × 1080); AR Mode\'s pane still fits beside it', PAGE, async () => {
  const browser = await launch();
  try {
    for (const viewport of [{ width: 1530, height: 770 }, { width: 1920, height: 1080 }]) {
      const { page, errors, ctx } = await reading(browser, '#book=the-prince&ch=4&p=c04-p01', { viewport, ar: false });
      const at = `${viewport.width} × ${viewport.height}`;
      const box = () => page.evaluate(() => {
        const r = s => { const e = document.querySelector(s); if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, w: b.width }; };
        const z = document.createElement('span'); z.textContent = '0'; document.querySelector('.nc-col').append(z); const ch = z.getBoundingClientRect().width; z.remove();
        return { vw: innerWidth, sw: document.documentElement.scrollWidth, text: r('#text'), pane: r('#pane'), ch };
      });
      // Nothing beside it: at least 70% of the window, or the 110ch cap.
      const none = await box();
      assert.ok(none.text.w >= Math.min(0.7 * none.vw, 110 * none.ch) - 2 && none.text.w <= 110 * none.ch + 2, `${at}, nothing open: ${JSON.stringify(none)}`);
      assert.equal(none.sw, none.vw, `${at}: nothing scrolls sideways`);
      // The pane open: the 66ch column beside it, as before, no overlap.
      await page.click('#pane-toggle');
      await page.waitForSelector('#pane:not([hidden])');
      await page.waitForFunction(() => document.querySelector('#text').getBoundingClientRect().right <= document.querySelector('#pane').getBoundingClientRect().left);
      const pane = await box();
      assert.ok(pane.text.r <= pane.pane.l && Math.abs(pane.text.w - 66 * pane.ch) <= 2 && pane.sw === pane.vw, `${at}, the pane open: ${JSON.stringify(pane)}`);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

// BI-22 (Jude, 15 November 2026): with Links open, the terms bar was a strip hanging from the head over the first
// lines of the text. Since BI-23 the terms on screen are AR Mode's first tab, in the pane: nothing of them lies over
// the book (on a phone the pane is the sheet docked under the text, as before, and the first line is above it).
// The lines of the text on screen below the head (each clipped to its part below the head) that the bar's box covers.
const barCovers = page => page.evaluate(() => {
  const head = document.querySelector('#head').getBoundingClientRect(), pop = document.querySelector('#chips');
  if (!pop.offsetParent) return { open: false, over: [] };
  const b = pop.getBoundingClientRect(), range = document.createRange(), over = [];
  let first = null;
  for (const p of document.querySelectorAll('#text p.para')) {
    range.selectNodeContents(p);
    for (const r of range.getClientRects()) {
      if (!r.width || r.bottom <= head.bottom + 1 || r.top >= innerHeight) continue;
      const line = { l: r.left, r: r.right, t: Math.max(r.top, head.bottom), b: r.bottom };
      first ||= line;
      if (line.l < b.right && line.r > b.left && line.t < b.bottom - 0.5 && line.b > b.top + 0.5) over.push(line);
    }
  }
  return { open: true, bar: { l: b.left, r: b.right, t: b.top, b: b.bottom }, head: head.bottom, first, over };
});
test('page: the terms on screen cover no line of the text: AR Mode open on them, at 1530 × 770 and 390 × 844', PAGE, async () => {
  const browser = await launch();
  try {
    for (const [viewport, context] of [[{ width: 1530, height: 770 }, {}], [{ width: 390, height: 844 }, { isMobile: true, hasTouch: true }]]) {
      const { page, errors, ctx } = await reading(browser, '#book=the-prince&ch=4&p=c04-p03', { viewport, context, ar: false });
      const at = `${viewport.width} × ${viewport.height}`;
      assert.equal(await page.locator('#popout').count(), 0, `${at}: no floating bar`);
      // AR Mode: one button, the pane on its first tab, the terms on screen.
      await page.click('#pane-toggle');
      await page.waitForSelector('#panel-terms:not([hidden])');
      // The chips are drawn at the page's next update: measured once they are the terms in view.
      await barShows(page);
      const both = await barCovers(page);
      assert.ok(both.open && both.first, `${at}: the terms are listed, and text is on screen: ${JSON.stringify(both)}`);
      const f = both.first, b = both.bar;
      assert.ok(!(f.l < b.r && f.r > b.l && f.t < b.b && f.b > b.t), `${at}: the first line on screen is clear of the terms: ${JSON.stringify(both)}`);
      if (viewport.width >= 1000) assert.deepEqual(both.over, [], `${at}: beside the text, over none of it`);
      // Scrolled on, the same (the head is stuck at the top of the window).
      const y0 = await page.evaluate(() => scrollY);
      await page.mouse.wheel(0, 600);
      // The wheel's scroll has moved the page and ended, and the chips are those of the new place.
      await page.waitForFunction(y0 => scrollY > y0, y0, { timeout: 5000 });
      await still(page);
      await barShows(page);
      const on = await barCovers(page);
      assert.ok(on.first && !(on.first.l < on.bar.r && on.first.r > on.bar.l && on.first.t < on.bar.b && on.first.b > on.bar.t), `${at}, scrolled: ${JSON.stringify(on)}`);
      if (viewport.width >= 1000) assert.deepEqual(on.over, [], `${at}, scrolled`);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

// The Master Index now names every book that names an entry (MI-08): for Machiavelli seven books besides his Kino film
// and his lesson. "Where … appears" lists the other modules first and leaves out the book open (this page); a place's
// key is its index in the entry, so show= keeps naming it.
test('page: "Where … appears" lists the other modules before the books, leaves out the book open, and keys a place by its index in the entry', PAGE, async () => {
  const mentions = read(`lake/data/e/${1399 % 512}.json`).Q1399.mentions;
  const film = mentions.findIndex(m => m.m === 'kino-great-thinkers');
  const browser = await launch();
  try {
    const { page, errors, ctx } = await reading(browser, `#book=the-prince&ch=7&p=c07-p01&t=Q1399&pane=vm&show=m${film}`, { ar: false });
    await page.waitForSelector('#mention-rows li');
    const rows = await page.locator('#mention-rows li').evaluateAll(ls => ls.map(l => ({ key: l.dataset.key, name: l.querySelector('b').textContent, place: l.querySelector('span').textContent })));
    const at = JSON.stringify(rows);
    const other = rows.findIndex(r => /^Named in/.test(r.place));
    assert.ok(rows.length <= 8 && rows.length > 0, at);
    assert.ok(other < 0 || rows.slice(other).every(r => /^Named in/.test(r.place)), `the books after the other modules: ${at}`);
    assert.ok(rows.some(r => r.key === `m${film}`), `the Kino film is listed, as m${film}: ${at}`);
    assert.ok(!rows.some(r => /^Named in The Prince \(/.test(r.place)), `the book open is not listed: ${at}`);
    for (const r of rows) assert.equal(mentions[+r.key.slice(1)].c || '', r.place, `${r.key} is the entry's place of that index`);
    assert.equal(await page.getAttribute(`#mention-rows li[data-key="m${film}"]`, 'aria-current'), 'true', 'show= names the film');
    await page.waitForSelector('#vm-frame:not([hidden])');
    assert.match(await page.getAttribute('#vm-frame', 'data-url') || '', /\/kino\//);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

// Eight rows, whatever the address shows: a place past the eighth takes the eighth row, keeping its own key (until
// 15 November 2026 it was a ninth row). Aristotle in the first volume of Gibbon: the Invention Timeline, then eleven
// other books; show=m11 is the twelfth.
test('page: "Where … appears" lists eight places; one show= names past them takes the eighth row, as its own key', PAGE, async () => {
  const mentions = read(`lake/data/e/${868 % 512}.json`).Q868.mentions;
  const order = mentions.map((m, i) => ({ m, i })).filter(x => !x.m.u.includes('#book=decline-and-fall-1&'));
  const keys = [...order.filter(x => x.m.m !== 'neo-classic'), ...order.filter(x => x.m.m === 'neo-classic')].map(x => `m${x.i}`);
  const past = keys[keys.length - 1];
  assert.ok(keys.length > 8 && keys.indexOf(past) >= 8, `a place past the eighth: ${keys}`);
  const browser = await launch();
  try {
    for (const [show, want] of [[past, [...keys.slice(0, 7), past]], [keys[2], keys.slice(0, 8)]]) {
      const { page, errors, ctx } = await reading(browser, `#book=decline-and-fall-1&ch=2&p=c02-p156&t=Q868&pane=vm&show=${show}`, { ar: false });
      await page.waitForSelector(`#mention-rows li[data-key="${show}"][aria-current="true"]`, { timeout: 20000 });
      assert.deepEqual(await page.locator('#mention-rows li').evaluateAll(ls => ls.map(l => l.dataset.key)), want, `show=${show}`);
      assert.ok(new RegExp(`&show=${show}$`).test(await page.evaluate(() => location.hash)), 'the address keeps the place');
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

// A term chosen from the "On screen" tab by keyboard opens its entry on the Master Index tab, which hides the chips:
// focus goes to that tab (until 15 November 2026 it stayed on the chip, in the hidden panel, where nothing showed it).
test('page: Enter on an "On screen" chip leaves the focus on the Master Index tab, seen, in the pane', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors, ctx } = await reading(browser, '#book=the-prince&ch=7&p=c07-p01&pane=terms', { ar: false });
    await page.evaluate(() => document.querySelector('#text a.term').scrollIntoView({ block: 'center' }));
    await page.waitForSelector('#panel-terms:not([hidden]) #chips .nc-chip');
    const qid = await page.getAttribute('#chips .nc-chip', 'data-term');
    await page.focus(`#chips .nc-chip[data-term="${qid}"]`);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#panel-ency:not([hidden])');
    await page.waitForFunction(q => new RegExp(`&t=${q}&pane=ency$`).test(location.hash), qid);
    const focus = await page.evaluate(() => {
      const a = document.activeElement, r = a.getBoundingClientRect();
      return { id: a.id, inPane: !!a.closest('#pane'), seen: a.checkVisibility() && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight };
    });
    assert.deepEqual(focus, { id: 'tab-ency', inPane: true, seen: true });
    assert.equal(await page.getAttribute('#tab-ency', 'aria-selected'), 'true');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test('page: subtitles in Screens only show the unit being read; S hides and shows them, and the choice is kept; in a 360 px pane each word of a long unit is in the strip when it is said', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors, ctx } = await reading(browser, '#book=the-prince&ch=3&p=c03-p06', { speech: { ms: 120 } });
    assert.equal(await page.locator('#nar-subs').isHidden(), true, 'not offered while the text is in view');
    await page.keyboard.press('d');
    await page.waitForSelector('#layout.fill');
    // With nothing said yet the strip is not there: the screen runs to the foot (BI-20).
    assert.equal(await page.locator('#subs').isHidden(), true, 'no empty strip before Play');
    assert.equal(await page.locator('#nar-subs').isVisible(), true);
    await page.keyboard.press('r');
    await page.waitForSelector('#subs:not([hidden])');
    assert.equal(await page.getAttribute('#subs', 'aria-hidden'), 'true');
    await page.waitForFunction(() => window.__spoken.length >= 2);
    await page.keyboard.press('r');
    const at = await narAt(page);
    assert.equal((await page.textContent('#subs-box')).replace(/\s+/g, ' ').trim(), unitOf(CH3, at.pid, at.k).text);
    await page.keyboard.press('s');
    await page.waitForSelector('#subs', { state: 'hidden' });
    await page.keyboard.press('s');
    await page.waitForSelector('#subs:not([hidden])');
    await page.keyboard.press('s');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#nar:not([hidden])', { timeout: 20000 }); // ar=1 in the address
    await page.keyboard.press('d');
    await page.waitForFunction(() => document.querySelector('#layout').classList.contains('fill'));
    assert.equal(await page.locator('#subs').isHidden(), true, 'hidden, as the reader left them');
    assert.equal(await page.getAttribute('#nar-subs', 'aria-pressed'), 'false');
    await page.keyboard.press('s');
    assert.deepEqual(errors, []);
    await ctx.close();

    // 360 px: a unit of 200 characters needs five or six lines; each word said is inside the three the strip shows.
    const long = CH3.paragraphs.flatMap(p => speakable(p).units.map((u, k) => ({ p, u, k }))).find(x => x.u.text.length >= 175);
    const phone = await reading(browser, `#book=the-prince&ch=3&p=${long.p.id}`, { viewport: { width: 360, height: 780 }, context: { isMobile: true, hasTouch: true }, speech: { ms: 3000 } });
    await phone.page.keyboard.press('d');
    await phone.page.waitForSelector('#layout.fill');
    await phone.page.evaluate(() => {
      const box = document.querySelector('#subs-box');
      window.__subs = { seen: 0, out: [] };
      new MutationObserver(() => {
        const w = box.querySelector('span.on');
        if (!w) return;
        const a = w.getBoundingClientRect(), b = box.getBoundingClientRect();
        window.__subs.seen++;
        if (a.top < b.top - 1 || a.bottom > b.bottom + 1) window.__subs.out.push(w.textContent);
      }).observe(box, { subtree: true, attributes: true, attributeFilter: ['class'] });
    });
    // Read from the long unit.
    await phone.page.evaluate(k => window.__narrator.at(window.__narrator.passage.pi, { k }), long.k);
    await phone.page.keyboard.press('r');
    await phone.page.waitForFunction(n => window.__subs.seen >= n - 1, long.u.words.length, { timeout: 15000 });
    await phone.page.keyboard.press('r');
    const subs = await phone.page.evaluate(() => window.__subs);
    assert.deepEqual(subs.out, [], `${subs.seen} words lit, all inside the strip`);
    assert.ok(await phone.page.evaluate(() => document.querySelector('#subs-box').scrollHeight > document.querySelector('#subs-box').clientHeight * 1.4), 'the unit needed more than the three lines');
    assert.deepEqual(phone.errors, []);
  } finally { await browser.close(); }
});

test('page: a screen of "In Vitruvian Manager" held in the pane stays while the reading goes on', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors } = await reading(browser, '#book=the-prince&ch=3&p=c03-p02', { speech: { ms: 120 } });
    await page.click('#tab-vm');
    await page.locator('#era-rows li[data-key="progress"] [data-show]').click();
    const vm = await frameOf(page, '#vm-frame');
    await vm.waitForFunction(() => /\/science\/progress\//.test(location.pathname), null, { timeout: 20000 });
    await vm.evaluate(() => { window.stillHere = true; });
    assert.equal(await page.getAttribute('#nar-hold', 'aria-pressed'), 'true', 'a screen chosen by hand holds the pane');
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.__spoken.length >= 10, null, { timeout: 15000 });
    await page.keyboard.press('r');
    assert.equal(await vm.evaluate(() => window.stillHere), true);
    assert.equal(await page.getAttribute('#tab-vm', 'aria-selected'), 'true');
    assert.match(page.url(), /&pane=vm&show=progress&ar=1$/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: at 360 × 780 the pane is the sheet, the narrator\'s row fits, the sentence being read stays above the sheet, and nothing scrolls sideways', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors } = await reading(browser, '#book=fixture-the-prince&ch=3&p=c03-p03', { fixture: true, viewport: { width: 360, height: 780 }, context: { isMobile: true, hasTouch: true }, speech: { ms: 1500 } });
    const sheet = await page.evaluate(() => { const p = document.querySelector('#pane'); return { position: getComputedStyle(p).position, top: p.getBoundingClientRect().top }; });
    assert.equal(sheet.position, 'fixed');
    const row = await page.evaluate(() => { const r = document.querySelector('#nar'); return { right: Math.max(...[...r.children].filter(c => c.offsetParent).map(c => c.getBoundingClientRect().right)), sw: r.scrollWidth, cw: r.clientWidth }; });
    assert.ok(row.right <= 360 - 15 && row.sw <= row.cw, `the row fits: ${JSON.stringify(row)}`);
    await page.click('#nar-play');
    for (let i = 0; i < 4; i++) {
      // Each new unit, once the page has scrolled to it.
      await page.waitForFunction(n => window.__spoken.length > n, i, { timeout: 5000 });
      const m = await markInView(page);
      assert.ok(m.bottom <= sheet.top + 1 && m.top >= m.region[0] - 1, `above the sheet: ${JSON.stringify(m)}`);
    }
    await page.click('#nar-play');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: with reduced motion the text jumps to the sentence without gliding', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors } = await reading(browser, '#book=the-prince&ch=3&p=c03-p06', { context: { reducedMotion: 'reduce' }, speech: { ms: 3000 } });
    await page.evaluate(() => window.scrollTo(0, 0)); // away from the paragraph to be read
    await page.waitForTimeout(300);
    // Still at the top: otherwise the jump below is not the one from far away that the test means to see.
    assert.equal(await page.evaluate(() => scrollY), 0, 'the page is at the top before Play');
    // Where the page stands at each frame, from before Play until it has moved and then stood still for 20 frames (or
    // 600 frames have passed with no move): a click can take a second to arrive on a busy machine, so a fixed count of
    // frames could end before the jump.
    await page.evaluate(() => {
      window.__ys = [Math.round(scrollY)]; window.__ysDone = false;
      let same = 0;
      const tick = () => {
        const ys = window.__ys, y = Math.round(scrollY);
        same = ys.length && y === ys[ys.length - 1] ? same + 1 : 0;
        ys.push(y);
        if ((y !== ys[0] && same >= 20) || ys.length >= 600) window.__ysDone = true; else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // Pressed where it stands: the button is part-way below this window's edge, and a Playwright click would first scroll
    // the page to it (19 px), a move that is not the page's own.
    await page.evaluate(() => document.querySelector('#nar-play').click());
    await page.waitForFunction(() => window.__ysDone, null, { timeout: 60000 });
    await page.click('#nar-play');
    const ys = [...new Set(await page.evaluate(() => window.__ys))];
    assert.equal(ys.length, 2, `one jump, no glide: ${ys}`);
    const m = await marked(page);
    assert.ok(m.top >= m.region[0] - 1 && m.bottom <= m.region[1], 'the sentence is in view');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: the sentence\'s mark has a background that is not the canvas\'s, in light and in dark', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors } = await reading(browser, '#book=the-prince&ch=3&p=c03-p02', { speech: { ms: 2000 } });
    await page.keyboard.press('r');
    await page.waitForFunction(() => [...(CSS.highlights.get('nc-say') || [])].length === 1);
    const look = () => page.evaluate(() => {
      const css = getComputedStyle(document.documentElement), probe = document.createElement('i');
      document.body.append(probe); probe.style.color = css.getPropertyValue('--prp-canvas').trim();
      const canvas = getComputedStyle(probe).color; probe.remove();
      return { canvas, mark: getComputedStyle(document.querySelector('#text p.para'), '::highlight(nc-say)').backgroundColor };
    });
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      const l = await look();
      assert.ok(l.mark && !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(l.mark) && l.mark !== l.canvas, `${scheme}: ${JSON.stringify(l)}`);
    }
    await page.keyboard.press('r');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: in the shell, moving the shell to another submodule pauses the narrator within one unit', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = watch(page, /\/bibliotheca\//);
    await page.addInitScript(FAKE_SPEECH, { ms: 300 });
    await page.goto(`${BASE}/#/bibliotheca/neo-classic?at=${encodeURIComponent(`${BASE}/bibliotheca/neo/index.html#book=the-prince&ch=3&p=c03-p02`)}`, { waitUntil: 'domcontentloaded' });
    const frame = await (await page.waitForSelector('#frames iframe.active[data-module="neo-classic"]', { timeout: 20000 })).contentFrame();
    await frame.waitForSelector('#text p.para.current', { timeout: 20000 });
    await frame.click('#ar-toggle');
    await frame.click('#nar-play');
    await frame.waitForFunction(() => window.__spoken.length >= 2, null, { timeout: 10000 });
    await page.evaluate(() => { location.hash = '#/rs/encyclopedia'; });
    await page.waitForSelector('#frames iframe.active[data-module="encyclopedia"]', { timeout: 20000 });
    const at = await frame.evaluate(() => window.__spoken.length);
    await frame.waitForFunction(() => !window.__narrator.playing, null, { timeout: 2000 });
    await page.waitForTimeout(1200);
    assert.ok(await frame.evaluate(() => window.__spoken.length) <= at + 1, 'at most the unit it was on');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

/* The online voice and its allowance. */
test('page: with jdpi.doc.voice set to an online voice and the proxy ready, Play makes no request: this device\'s voice reads', PAGE, async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await ctx.addInitScript(id => { try { localStorage.setItem('jdpi.doc.voice', JSON.stringify(id)); } catch { /* none */ } }, RYAN_ID);
    const page = await ctx.newPage(), errors = watch(page);
    await page.addInitScript(FAKE_SPEECH, { ms: 120 });
    const said = await fakeProxy(page);
    await page.goto(`${BASE}/bibliotheca/neo/#book=the-prince&ch=3&p=c03-p02`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#text p.para.current', { timeout: 20000 });
    await page.keyboard.press('a');
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.__spoken.length >= 4);
    await page.keyboard.press('r');
    assert.equal(said.length, 0, 'no request to say');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('jdpi.doc.voice'))), RYAN_ID, 'Kino\'s choice is left alone');
    assert.match(await page.inputValue('#nar-voice'), /^device:/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: choosing the online voice reads nothing and shows the cost and what is left; "Read with it" makes one request a unit, never past what was allowed, and none for a paragraph it could not finish', PAGE, async () => {
  const browser = await launch();
  try {
    const ps = chapterPassages(FX3), allowed = costFrom(ps.slice(0, 2));
    const { page, errors, said } = await reading(browser, '#book=fixture-the-prince&ch=3', { fixture: true, proxy: { clip: 0.05, left: { today: allowed + 50, month: 450000 } }, speech: { ms: 120 } });
    await page.waitForSelector(`#nar-voice option[value="${RYAN_ID}"]`, { state: 'attached', timeout: 10000 });
    assert.deepEqual(await page.$$eval('#nar-voice optgroup', gs => gs.map(g => g.label)), ['This device', 'Azure (online)']);
    const at = await narAt(page);
    await page.selectOption('#nar-voice', RYAN_ID);
    await page.waitForFunction(() => !document.querySelector('#nar-offer').hidden && document.querySelector('#nar-offer').dataset.cost);
    assert.equal(said.length, 0, 'choosing reads nothing');
    const offer = await page.textContent('#nar-offer-text'), cost = costFrom(ps, at.pid, at.k);
    assert.equal(+(await page.getAttribute('#nar-offer', 'data-cost')), cost, 'the cost is the units\' own sum');
    assert.match(offer, new RegExp(`is ${cost.toLocaleString('en-GB')} characters, about \\d+ minutes?\\. About ${(allowed + 50).toLocaleString('en-GB')} are left to you today, and about 450,000 to the site this month\\. Each sentence is sent to Microsoft Azure`));
    assert.match(offer, new RegExp(`covers the first ${allowed.toLocaleString('en-GB')},`), 'to the end of the second paragraph');
    await page.click('#nar-accept');
    await page.waitForFunction(() => window.__spoken.length >= 1, null, { timeout: 30000 });
    const units = ps.slice(0, 2).flatMap(p => p.units.map(u => u.text));
    assert.deepEqual(said.map(b => b.text), units, 'one request a unit, the two paragraphs allowed, nothing ahead of the third');
    assert.ok(said.every(b => b.norm === 'plain@1' && b.voice === RYAN_ID && b.private === false));
    assert.equal(said.reduce((n, b) => n + b.text.length, 0), allowed);
    assert.equal((await page.evaluate(() => window.__spoken[0])).text, ps[2].units[0].text, 'this device\'s voice reads on from the third');
    await page.waitForFunction(n => document.querySelector('#nar-msg-text').textContent.includes(`The ${n} characters you allowed have been read`), allowed.toLocaleString('en-GB'));
    await page.keyboard.press('r');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: when the proxy says the day\'s allowance is spent, this device\'s voice reads on from that unit and says so, the next paragraph asks nothing, and the row\'s offer reads online again at once', PAGE, async () => {
  const browser = await launch();
  try {
    const ps = chapterPassages(FX3);
    const { page, errors, said } = await reading(browser, '#book=fixture-the-prince&ch=3', { fixture: true, proxy: { clip: 0.05, quotaAfter: 2 }, speech: { ms: 150 } });
    await page.waitForSelector(`#nar-voice option[value="${RYAN_ID}"]`, { state: 'attached', timeout: 10000 });
    await page.selectOption('#nar-voice', RYAN_ID);
    await page.waitForFunction(() => !document.querySelector('#nar-accept').disabled);
    await page.click('#nar-accept');
    await page.waitForFunction(() => window.__spoken.length >= 1, null, { timeout: 20000 });
    assert.equal((await page.evaluate(() => window.__spoken[0])).text, ps[0].units[2].text, 'from the unit the proxy refused');
    await page.waitForFunction(() => /today’s allowance/.test(document.querySelector('#nar-msg-text').textContent));
    await page.waitForFunction(id => window.__narrator.passage?.id === id, ps[1].id, { timeout: 20000 });
    await page.waitForTimeout(500);
    assert.equal(said.length, 3, 'two read, one refused, and nothing for the next paragraph');
    await page.waitForSelector('#nar-again:not([hidden])');
    assert.match(await page.textContent('#nar-again'), /^Read on with Ryan \(online\): [\d,]+ characters$/);
    // The proxy has its allowance back: the one press reads online again at once, not with the device's voice.
    await page.unroute('**/api/voice/v1/say');
    const again = [];
    await page.route('**/api/voice/v1/say', route => { again.push(route.request().postDataJSON().text); return route.fulfill({ status: 200, body: Buffer.from(globalThis.PRPVoice.silentWav(0.05)), headers: { 'content-type': 'audio/wav', 'x-prp-voice-duration': '0.05' } }); });
    // The device voice reads on until the page has the press, and a click can take a second to arrive on a busy machine
    // (27 November 2026: two or three units more): its count, and the unit being read, are taken as the page answers
    // the press. This listener comes after the page's own, which stops the device voice there and then.
    await page.evaluate(() => document.querySelector('#nar-again').addEventListener('click', () => {
      window.__atPress = { spoken: window.__spoken.length, speaking: speechSynthesis.speaking, pid: window.__narrator.passage?.id, k: window.__narrator.pos.k };
    }, { once: true }));
    await page.click('#nar-again');
    const at = await page.evaluate(() => window.__atPress);
    assert.ok(at, 'the page had the press');
    assert.equal(at.speaking, false, 'the device voice is silenced at the press, the unit it was reading too');
    await page.waitForFunction(() => window.__narrator.voiceKind === 'stream');
    // The online voice reads that unit through and asks for the next (or the next paragraph's first): it asks the proxy
    // for its voices and then for each unit, answered by this test's routes, each allowed 5 s and 8 s by the voice layer
    // before it hands over to the device. The device voice is watched until the online voice has asked for the next unit.
    const on = await (await page.waitForFunction(a => { const n = window.__narrator; return (n.passage?.id !== a.pid || n.pos.k > a.k) && { backend: n.reader.backend }; }, at, { timeout: 20000 })).jsonValue();
    assert.equal(on.backend, 'stream', 'read on with the online voice, not handed back to the device');
    for (const t0 = Date.now(); again.length < 2; await new Promise(r => setTimeout(r, 50))) assert.ok(Date.now() - t0 < 20000, `the online voice asked for the unit after the press (${again.length} asked)`);
    const end = await page.evaluate(() => ({ spoken: window.__spoken.length, speaking: speechSynthesis.speaking, backend: window.__narrator.reader.backend }));
    assert.ok(again.length >= 1, 'the online voice asked');
    assert.equal(again[0], unitOf(FX3, at.pid, at.k).text, 'from the unit being read');
    assert.equal(end.backend, 'stream', 'and still reads with it');
    assert.equal(end.spoken, at.spoken, `and the device voice stopped at the press (${at.spoken} units, then ${end.spoken})`);
    assert.equal(end.speaking, false, 'and is silent');
    await page.keyboard.press('r');
    // (The browser reports the proxy's 429 as a resource that failed to load: that is the answer the test played.)
    assert.deepEqual(errors.filter(e => !/status of 429/.test(e)), []);
  } finally { await browser.close(); }
});

test('page: at the next chapter no request is made and the row offers the new chapter\'s cost', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors, said } = await reading(browser, '#book=fixture-the-prince&ch=1', { fixture: true, proxy: { clip: 0.05 }, speech: { ms: 120 } });
    await page.waitForSelector(`#nar-voice option[value="${RYAN_ID}"]`, { state: 'attached', timeout: 10000 });
    await page.selectOption('#nar-voice', RYAN_ID);
    await page.waitForFunction(() => !document.querySelector('#nar-accept').disabled);
    await page.click('#nar-accept');
    const asked = said.voices;
    await page.waitForFunction(() => /&ch=3\b/.test(location.hash), null, { timeout: 30000 });
    await page.waitForFunction(() => window.__spoken.length >= 2, null, { timeout: 20000 });
    assert.deepEqual(said.map(b => b.text), chapterPassages(FX1).flatMap(p => p.units.map(u => u.text)), 'chapter I online, and nothing of chapter III');
    await page.waitForSelector('#nar-again:not([hidden])');
    assert.equal(said.voices, asked + 1, 'the proxy is asked afresh what is left for the new chapter\'s offer');
    await page.keyboard.press('r');
    const ps = chapterPassages(FX3), at = await narAt(page);
    assert.equal(await page.textContent('#nar-again'), `Read on with Ryan (online): ${costFrom(ps, at.pid, at.k).toLocaleString('en-GB')} characters`);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: with no voice on the device Play is off and says why, and no request is made; a voice the browser lists after a second turns Play on', PAGE, async () => {
  const browser = await launch();
  try {
    const none = await reading(browser, '#book=fixture-the-prince&ch=3', { fixture: true, proxy: {}, speech: { voices: 0 } });
    await none.page.waitForFunction(() => document.querySelector('#nar-play').disabled, null, { timeout: 5000 });
    assert.match(await none.page.textContent('#nar-msg-text'), /This browser has no voice of its own\. Choose an online voice to hear the book\./);
    await none.page.keyboard.press('r');
    await none.page.waitForTimeout(500);
    assert.equal(none.said.length, 0);
    assert.deepEqual(none.errors, []);
    await none.ctx.close();
    const late = await reading(browser, '#book=fixture-the-prince&ch=3', { fixture: true, speech: { late: 1000 } });
    // The voices come a second after the page starts (voiceschanged): waited for, 10 s at most on a busy machine.
    await late.page.waitForFunction(() => !document.querySelector('#nar-play').disabled, null, { timeout: 10000 }).catch(() => {});
    assert.equal(await late.page.locator('#nar-play').isDisabled(), false, 'Play is on');
    await late.page.click('#nar-play');
    await late.page.waitForFunction(() => window.__spoken.length >= 1, null, { timeout: 5000 });
    await late.page.click('#nar-play');
    assert.deepEqual(late.errors, []);
  } finally { await browser.close(); }
});

test('page: Bibliotheca shown in another page\'s pane (a frame named prp-side) offers no AR Reader', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${BASE}/registry.json`);
    await page.setContent(`<iframe name="prp-side" style="width:1200px;height:800px" src="${BASE}/bibliotheca/neo/#book=the-prince&ch=3"></iframe>`);
    const f = await (await page.waitForSelector('iframe')).contentFrame();
    await f.waitForSelector('#text p.para', { timeout: 20000 });
    assert.equal(await f.evaluate(() => window.name), 'prp-side');
    assert.equal(await f.locator('#ar-toggle').isHidden(), true);
    await f.locator('#chapter-title').click(); // focus into the frame
    await page.keyboard.press('a');
    await page.waitForTimeout(300);
    assert.equal(await f.locator('#nar').isHidden(), true, 'A does nothing there');
    assert.doesNotMatch(await f.evaluate(() => location.hash), /ar=1/);
  } finally { await browser.close(); }
});

/* ---------- The review's findings (R1, R2, B1, F1, B2) ---------- */
test('page: a jump lands its paragraph 12 px under the head, whose fade is inside its own height; the pane runs to its border', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
    const errors = watch(page);
    await page.goto(`${BASE}/bibliotheca/neo/#book=the-prince&ch=7&p=c07-p01`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#text p.para.current', { timeout: 20000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForSelector('.prp-returnbar', { state: 'attached', timeout: 8000 }).catch(() => {});
    // R1: the head's fade (::after, 12 px with a -12 px margin) counts in its height, as before the mode's button asked
    // the head's width: the head is not a container (that would lay it out on its own and leave the fade outside).
    // The head's last line is the progress row; under it, inside the head, the 12 px fade.
    const head = await page.evaluate(() => { const h = document.querySelector('#head'); return { container: getComputedStyle(h).containerType, fade: h.getBoundingClientRect().bottom - document.querySelector('.nc-progress-row').getBoundingClientRect().bottom, nc: getComputedStyle(document.documentElement).getPropertyValue('--nc-head').trim(), offset: h.offsetHeight }; });
    assert.equal(head.container, 'normal', 'the head is not a container');
    assert.ok(head.fade >= 11.5 && head.fade <= 12.5, `the fade is inside the head: ${JSON.stringify(head)}`);
    assert.equal(head.nc, `${head.offset}px`);
    // J (with reduced motion, so the jump is not a glide): 12 px under the head and its fade, 24 under its last line.
    await page.keyboard.press('j');
    await page.waitForFunction(() => /&p=c07-p02/.test(location.hash));
    const at = await page.evaluate(() => ({ p: document.getElementById('c07-p02').getBoundingClientRect().top, head: document.querySelector('#head').getBoundingClientRect().bottom, line: document.querySelector('.nc-progress-row').getBoundingClientRect().bottom }));
    assert.ok(at.p - at.head >= 11 && at.p - at.head <= 13, `12 px under the head and its fade: ${JSON.stringify(at)}`);
    assert.ok(at.p - at.line >= 23, `clear of the fade: ${JSON.stringify(at)}`);
    // R2: with the pane beside the text, its head, tabs and frame start at its border: Kino's gutter for its divider is
    // not Bibliotheca's, whose divider lies over the border.
    await page.evaluate(() => { location.hash = '#book=the-prince&ch=7&p=c07-p02&t=Q1399&pane=ency'; });
    await page.waitForSelector('#pane:not([hidden])');
    const pane = await page.evaluate(() => { const p = document.querySelector('#pane'), r = p.getBoundingClientRect(); return { dir: document.querySelector('#layout').dataset.dir, pad: getComputedStyle(p).paddingLeft, head: document.querySelector('.nc-pane-head').getBoundingClientRect().left - r.left, frame: document.querySelector('#ency-frame').getBoundingClientRect().left - r.left }; });
    assert.equal(pane.dir, 'row');
    assert.equal(pane.pad, '0px');
    assert.ok(pane.head <= 1.5 && pane.frame <= 1.5, `no gutter inside the border: ${JSON.stringify(pane)}`);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: in a frame 1,094 px wide (the shell at 1366 × 768) the pane is beside the text, not a sheet under it; under 1,000 px it is the sheet', PAGE, async () => {
  const browser = await launch();
  try {
    for (const [width, height, beside] of [[1094, 716, true], [1000, 716, true], [999, 716, false]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = watch(page);
      await page.goto(`${BASE}/bibliotheca/neo/#book=the-prince&ch=7&p=c07-p02&t=Q1399&pane=ency`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#pane:not([hidden])', { timeout: 20000 });
      await page.waitForSelector('#text p.para.current', { timeout: 20000 });
      const m = await page.evaluate(() => {
        const p = document.querySelector('#pane').getBoundingClientRect(), t = document.querySelector('#text').getBoundingClientRect();
        return { dir: document.querySelector('#layout').dataset.dir, position: getComputedStyle(document.querySelector('#pane')).position, pane: p.width, text: t.width, beside: p.left >= t.right, scroll: document.documentElement.scrollWidth <= innerWidth };
      });
      if (beside) {
        assert.deepEqual([m.dir, m.position, m.beside], ['row', 'sticky', true], `${width}: ${JSON.stringify(m)}`);
        assert.ok(m.text >= 420 && m.pane >= 380, `${width}: the text at least 420 px and the pane 380: ${JSON.stringify(m)}`);
      } else assert.deepEqual([m.dir, m.position], ['column', 'fixed'], `${width}: the sheet: ${JSON.stringify(m)}`);
      assert.ok(m.scroll, `${width}: nothing scrolls sideways`);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});

test('page: "In Vitruvian Manager" frames only what the shell would: a private page is a card with its link, and a page without the connector leaves the pane', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = watch(page);
    const asked = [];
    page.on('request', r => { if (/trade-desk|cloudflareaccess/.test(r.url())) asked.push(r.url()); });
    const reg = read('registry.json'), tally = reg.suites.flatMap(s => s.modules.flatMap(m => m.views || [])).find(v => v.id === 'omni-trade');
    // Machiavelli's entry (shard 375) with two more mentions: Tally Stick (private: Auto Trader's Omni Trade since 15 November 2026, still under its old id) and an Invention Timeline page that is missing.
    await page.route('**/lake/data/e/375.json', async route => {
      const json = await (await route.fetch()).json();
      json.Q1399 = { ...json.Q1399, mentions: [{ m: 'tally-stick', u: tally.url, c: 'A private page' }, { m: 'progress', u: 'https://jdpi.pages.dev/science/progress/index.html#y=1513&f=1494', c: 'A missing page' }, ...json.Q1399.mentions] };
      return route.fulfill({ json });
    });
    await page.route(url => /^\/science\/progress\/(index\.html)?$/.test(url.pathname), route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Not here</title><p>Not here.</p>' }));
    await page.goto(`${BASE}/bibliotheca/neo/#book=the-prince&ch=7&p=c07-p01&t=Q1399&pane=vm&show=m0`, { waitUntil: 'domcontentloaded' });
    const card = await page.waitForSelector('#panel-vm .prp-side-card[data-why="private"]', { timeout: 20000 });
    assert.match(await card.textContent(), /Omni Trade is private/);
    assert.equal(await card.$eval('a', a => [a.href, a.target].join(' ')), `${tally.url} _blank`, 'its link instead');
    assert.equal(await page.locator('#vm-frame').isHidden(), true);
    assert.notEqual(await page.getAttribute('#vm-frame', 'data-url'), tally.url, 'never framed');
    // The missing page: shown, found to have no connector, and its frame emptied.
    await page.click('#mention-rows li[data-key="m1"] [data-show]');
    await page.waitForSelector('#panel-vm .prp-side-card[data-why="missing"]', { timeout: 20000 });
    assert.equal(await page.locator('#vm-frame').isHidden(), true);
    await page.waitForFunction(() => document.querySelector('#vm-frame').dataset.url === 'about:blank');
    // A screen that can be framed still is.
    await page.click('#era-rows li[data-key="kardashev"] [data-show]');
    await page.waitForSelector('#vm-frame:not([hidden])');
    assert.equal(await page.locator('#panel-vm .prp-side-card').count(), 0);
    assert.deepEqual(asked, [], 'nothing was asked of the private page');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: in Screens only the book\'s picture and the screens for its era take their turn with the entries, unheld; Hold keeps a screen', PAGE, async () => {
  const browser = await launch();
  try {
    // On War, Book I chapter IV: a chapter that names no term, so only pictures and screens can have the pane.
    const { page, errors } = await reading(browser, '#book=on-war&ch=104', { speech: { ms: 400 } });
    await page.keyboard.press('d');
    await page.waitForSelector('#layout.fill');
    await page.keyboard.press('r');
    // The chapter's picture comes first, drawn by Kino's stage, and says what it is.
    await page.waitForSelector('#picture:not([hidden])', { timeout: 30000 });
    assert.equal(await page.getAttribute('#picture-stage', 'data-key'), 'picture:0');
    assert.match(await page.textContent('#picture-cap'), /^The wars of 1792 to 1815 · a picture made for On War$/);
    assert.equal(await page.textContent('#pane-kicker'), 'AR Reader · A picture for the book');
    assert.equal(await page.locator('#picture-stage .kn-layer').count(), 1);
    assert.equal(await page.locator('#nar-hold').isDisabled(), true, 'a picture passes by itself');
    // Then a screen for the book's era, in its own frame on the Master Index tab: not held, not in the address.
    await page.waitForSelector('#tour-frame:not([hidden])', { timeout: 30000 });
    const screen = await page.evaluate(() => ({ url: document.querySelector('#tour-frame').dataset.url, key: document.querySelector('#tour-frame').dataset.key, picture: document.querySelector('#picture').hidden, kicker: document.querySelector('#pane-kicker').textContent, hash: location.hash }));
    assert.match(screen.url, /\/(science\/progress|kardashev)\/index\.html#y=/);
    assert.equal(screen.picture, true);
    assert.equal(screen.kicker, 'AR Reader · Vitruvian Manager');
    assert.doesNotMatch(screen.hash, /pane=vm|show=/);
    assert.match(screen.hash, /pane=ency/);
    // Hold keeps it: the other tab, with the screen named in the address.
    await page.keyboard.press('r');
    await page.keyboard.press('h');
    await page.waitForFunction(k => location.hash.includes(`pane=vm&show=${encodeURIComponent(k)}`) || location.hash.includes(`pane=vm&show=${k}`), screen.key);
    await page.waitForSelector('#vm-frame:not([hidden])');
    assert.equal(await page.locator('#tour-frame').isHidden(), true);
    // Screens only off: no picture or screen is left running.
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#picture').isHidden(), true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: the Manifesto names both its authors and counts its four sections; Böhm-Bawerk\'s books name the scan and the transcription their text was checked against', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = watch(page);
    await page.goto(`${BASE}/bibliotheca/neo/#book=communist-manifesto&ch=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#text p.para', { timeout: 20000 });
    assert.match(await page.locator('#byline').innerText(), /^Karl Marx \(1818–1883\) and Frederick Engels, translated by Samuel Moore \(edition of 1908\)$/);
    assert.match(await page.locator('#book-meta').innerText(), /4 sections and the preface and preamble/);
    assert.match(await page.locator('#sources').innerText(), /Manifesto of the Communist Party by Karl Marx and Frederick Engels, translated by Samuel Moore \(1908\): Project Gutenberg pg31193/);
    assert.match(await page.locator('#shelf option[value="communist-manifesto"]').innerText(), /Karl Marx and Frederick Engels \(1848\)/);
    // Engels's notes stand after the paragraphs that cite them, his first, on the section's title, first.
    assert.equal(await page.locator('#c01-n01').count(), 1);
    assert.match(await page.locator('#c01-p02').innerText(), /^The history of all hitherto existing society\[?2\]? is the history of class struggles\.$/);
    for (const [slug, id] of [['capital-and-interest', 'capitalinterestc00bhuoft'], ['positive-theory-of-capital', 'positivetheoryof00bhuoft']]) {
      await page.goto(`${BASE}/bibliotheca/neo/#book=${slug}&ch=1`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(s => document.querySelector('#shelf')?.value === s && document.querySelector('#text p.para'), slug, { timeout: 20000 });
      const sources = await page.locator('#sources').innerText();
      assert.match(sources, new RegExp(`Internet Archive ${id}`), `${slug}: the scan`);
      assert.match(sources, /Econlib’s transcription of the same edition[\s\S]*public domain/, `${slug}: the transcription`);
      assert.match(sources, /William Smart on 19 March 1915/, `${slug}: the rights`);
      assert.match(await page.locator('#byline').innerText(), /^Eugen von Böhm-Bawerk \(1851–1914\), translated by William Smart/);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: in Screens the new books show their pictures: the Marx film\'s scene for the Manifesto, the timeline made for Capital and Interest', PAGE, async () => {
  const browser = await launch();
  try {
    for (const [hash, cap] of [['#book=communist-manifesto&ch=1', /\S · /], ['#book=capital-and-interest&ch=101', /^The theories of interest the book reviews, 1766 to 1884 · a picture made for Capital and Interest$/]]) {
      const { ctx, page, errors } = await reading(browser, hash, { speech: { ms: 400 } });
      await page.keyboard.press('d');
      await page.waitForSelector('#layout.fill');
      await page.keyboard.press('r');
      await page.waitForSelector('#picture:not([hidden])', { timeout: 60000 });
      assert.match(await page.getAttribute('#picture-stage', 'data-key'), /^picture:\d+$/, hash);
      assert.match(await page.textContent('#picture-cap'), cap, hash);
      assert.equal(await page.textContent('#pane-kicker'), 'AR Reader · A picture for the book');
      await page.keyboard.press('Escape');
      assert.deepEqual(errors, [], hash);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

// ---- The second shelf of 7 November 2026: three books read from scans alone, against a second scan.
test('page: the scan-read books name their scans, their witnesses and, where a translator\'s death date was not found, say so', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = watch(page);
    for (const [slug, id, witness, byline, rights] of [
      ['origin-of-money', 'sim_economic-journal_march-december-1892_2_5-8', 'economicjournal00socigoog', /^Carl Menger \(1840–1921\), translated by Caroline A\. Foley \(edition of 1892\)$/, /Caroline Rhys Davids\), on 26 June 1942/],
      ['karl-marx-and-the-close-of-his-system', 'karlmarxcloseofh0000euge', 'karlmarxandclos00macdgoog', /^Eugen von Böhm-Bawerk \(1851–1914\), translated by Alice M\. Macdonald \(edition of 1898\)$/, /death date of Alice M\. Macdonald not having been found after a reasonable search/],
      ['natural-value', 'naturalvalue00wiesiala', 'naturalvalue00smargoog', /^Friedrich von Wieser \(1851–1926\), translated by Christian A\. Malloch \(edition of 1893\)$/, /death date of Christian A\. Malloch not having been found after a reasonable search/]]) {
      await page.goto(`${BASE}/bibliotheca/neo/#book=${slug}&ch=1`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(s => document.querySelector('#shelf')?.value === s && document.querySelector('#text p.para'), slug, { timeout: 20000 });
      const sources = await page.locator('#sources').innerText();
      assert.match(sources, new RegExp(`Internet Archive ${id}`), `${slug}: the scan`);
      assert.match(sources, new RegExp(`OCR of a second (?:copy|scan)[\\s\\S]*${witness}[\\s\\S]*No transcription is used`), `${slug}: the witness`);
      assert.doesNotMatch(sources, /Econlib’s transcription/, `${slug}: no transcription`);
      assert.match(sources, rights, `${slug}: the rights`);
      assert.match(await page.locator('#byline').innerText(), byline, `${slug}: byline`);
      // The EU finding (S0, 16 November 2026): a book whose translator's death year was not found is "EU rights
      // unconfirmed", said beside the Irish and UK decision so the two do not read as a contradiction; a "pd" book says
      // who died when, and that it is in the public domain in the EU.
      if (slug === 'origin-of-money') {
        assert.match(sources, /In the European Union \(Ireland among its members\) the text is in the public domain: everyone whose words it carries died more than 70 years ago[\s\S]*Caroline A\. Foley, 1942/, `${slug}: EU pd`);
        assert.doesNotMatch(sources, /EU rights unconfirmed/, `${slug}: not unconfirmed`);
      } else {
        const who = slug === 'natural-value' ? 'Christian A\\. Malloch' : 'Alice M\\. Macdonald';
        assert.match(sources, new RegExp(`EU rights unconfirmed: the death year of ${who} was not found, so the EU term \\(life plus 70 years\\) cannot be confirmed, and Vitruvian Manager quotes nothing from this book[\\s\\S]*a judgement of risk, not a finding`), `${slug}: EU unconfirmed`);
      }
    }
    assert.match(await page.locator('#book-meta').innerText(), /Public domain US · UK on a reasonable search/, 'the badge says what the finding rests on');
    assert.match(await page.locator('#book-meta').innerText(), /Public domain US · UK on a reasonable search · EU rights unconfirmed/, 'and that the EU term is not confirmed');
    await page.goto(`${BASE}/bibliotheca/neo/#book=origin-of-money&ch=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#shelf')?.value === 'origin-of-money' && document.querySelector('#text p.para'), null, { timeout: 20000 });
    assert.match(await page.locator('#book-meta').innerText(), /9 sections/);
    assert.match(await page.locator('#book-meta').innerText(), /Public domain US · UK(?! on)/);
    assert.match(await page.locator('#book-meta').innerText(), /Public domain US · UK · EU/);
    assert.doesNotMatch(await page.locator('#book-meta').innerText(), /unconfirmed/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// Jude, 12 November 2026: on a phone the AR Reader button (Augmented Reading until 15 November) no longer shortens the chapter's title. It has a row
// of its own under the title, in words, with the same name and key; the title shows in full. Wider, nothing changes.
test('page: at 360 wide the AR Reader button has its own row under the title, in words, and the title is whole; at 1366 it stays in the title\'s row', PAGE, async () => {
  const browser = await launch();
  try {
    const head = page => page.evaluate(() => {
      const box = s => { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; };
      const t = document.querySelector('#chapter-name'), ar = document.querySelector('#ar-toggle');
      // (Since 17 November 2026 the Reader shares its row, to its left: test 'page: the Reader button …' below.)
      const others = [...document.querySelectorAll('.nc-chapter-row > *')].filter(e => e !== ar && e.id !== 'reader-toggle' && e.offsetParent).map(e => e.getBoundingClientRect());
      const a = ar.getBoundingClientRect();
      return { title: box('#chapter-title'), ar: box('#ar-toggle'), whole: t.scrollWidth <= t.clientWidth + 1,
        shares: others.some(r => r.top < a.bottom - 1 && r.bottom > a.top + 1), words: ar.querySelector('.lbl').getBoundingClientRect().width > 0 ? ar.querySelector('.lbl').textContent : '',
        sw: document.documentElement.scrollWidth };
    });
    // Chapter XVIII's title is the longest in The Prince: it shortened to "Concer…" at 360 before.
    const phone = await reading(browser, '#book=the-prince&ch=18', { viewport: { width: 360, height: 780 }, context: { isMobile: true, hasTouch: true }, ar: false });
    const p = await head(phone.page);
    assert.ok(p.whole, `the title is whole: ${JSON.stringify(p)}`);
    assert.ok(p.ar.top >= p.title.bottom, `the button is under the title: ${JSON.stringify(p)}`);
    assert.equal(p.shares, false, 'nothing else shares its row');
    assert.equal(p.words, 'AR Reader', 'its label in words');
    assert.ok(p.ar.left >= 16 && p.ar.right <= 344, `inside the column: ${JSON.stringify(p.ar)}`);
    assert.equal(p.sw, 360, 'no sideways scroll');
    assert.equal(await phone.page.getByRole('button', { name: 'AR Reader', exact: true }).count(), 1, 'its accessible name');
    await phone.page.keyboard.press('a');
    await phone.page.waitForSelector('#nar:not([hidden])');
    assert.equal(await phone.page.getAttribute('#ar-toggle', 'aria-pressed'), 'true', 'A still turns it on');
    const on = await head(phone.page);
    assert.ok(on.whole && on.ar.top >= on.title.bottom && on.sw === 360, `on, the head still holds: ${JSON.stringify(on)}`);
    assert.deepEqual(phone.errors, []);
    await phone.ctx.close();
    const desk = await reading(browser, '#book=the-prince&ch=18', { ar: false });
    const d = await head(desk.page);
    assert.ok(d.ar.top < d.title.bottom && d.ar.bottom > d.title.top, `1366: in the title's row, as before: ${JSON.stringify(d)}`);
    assert.deepEqual(desk.errors, []);
    await desk.ctx.close();
  } finally { await browser.close(); }
});

// Jude, 13 November 2026: every chapter title shows in full at every width. Wider than a phone the head used to cut the
// longest short (The Prince, chapter XVIII, at 1366: a box of about 282 px for a title of about 415); the title now takes
// a second line there, the buttons stay in its row, centred beside it, and a title that fits keeps the 36 px row. The
// phone layout of 12 November does not change.
test('page: every chapter title is whole: chapter XVIII wraps at 1024, 1366 and 1920 with the buttons beside it; a short title keeps its row; the phone layout holds', PAGE, async () => {
  const browser = await launch();
  try {
    const head = page => page.evaluate(() => {
      const box = e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, mid: (r.top + r.bottom) / 2 }; };
      const t = document.querySelector('#chapter-name'), title = box(document.querySelector('#chapter-title'));
      const row = document.querySelector('.nc-chapter-row');
      const buttons = [...row.children].filter(e => e.id !== 'chapter-title' && e.offsetParent).map(e => ({ id: e.id, ...box(e) }));
      const lh = parseFloat(getComputedStyle(t).lineHeight);
      return { whole: t.scrollWidth <= t.clientWidth + 1 && t.scrollHeight <= t.clientHeight + 1, lines: Math.round(t.getBoundingClientRect().height / lh), title, buttons,
        row: row.getBoundingClientRect().height, headVar: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nc-head')),
        headH: document.querySelector('#head').offsetHeight, sw: document.documentElement.scrollWidth, w: innerWidth };
    });
    // Since BI-21 the column is wide with AR Mode shut, where the title may fit one line; with AR Mode open (the pane
    // beside the text) the column is the 66ch one, and the longest title wraps.
    for (const width of [1024, 1366, 1920]) {
      const { ctx, page, errors } = await reading(browser, '#book=the-prince&ch=18&pane=terms', { viewport: { width, height: 768 }, ar: false });
      const h = await head(page);
      const at = `${width} wide: ${JSON.stringify(h)}`;
      assert.ok(h.whole, `the title is whole, ${at}`);
      assert.ok(h.lines >= 2, `on more than one line, ${at}`);
      // Every button is in the title's row, centred beside it, after it (the contents button before it), and in view.
      for (const b of h.buttons) {
        assert.ok(Math.abs(b.mid - h.title.mid) <= 1, `${b.id} is centred on the title, ${at}`);
        assert.ok(b.id === 'toc-toggle' ? b.right <= h.title.left : b.left >= h.title.right, `${b.id} is beside the title, not over it, ${at}`);
        assert.ok(b.left >= 0 && b.right <= h.w, `${b.id} is on screen, ${at}`);
      }
      assert.equal(h.sw, width, `no sideways scroll, ${at}`);
      assert.equal(h.headVar, h.headH, `the page knows the head's height, so a jump lands below it, ${at}`);
      assert.equal(await page.getByRole('button', { name: 'AR Reader', exact: true }).count(), 1, 'the mode\'s button keeps its name');
      assert.deepEqual(errors, []);
      await ctx.close();
    }
    // A short title is one line in a 36 px row, as before.
    const short = await reading(browser, '#book=the-prince&ch=3', { ar: false });
    const s = await head(short.page);
    assert.ok(s.whole && s.lines === 1 && s.row === 36, `chapter III: ${JSON.stringify(s)}`);
    assert.deepEqual(short.errors, []);
    await short.ctx.close();
    // The phone layout of 12 November: the title whole beside the contents button, the arrows and AR Mode (the terms
    // and Links until 15 November) on the next row, and the AR Reader button on its own row under them.
    const phone = await reading(browser, '#book=the-prince&ch=18', { viewport: { width: 360, height: 780 }, context: { isMobile: true, hasTouch: true }, ar: false });
    const p = await head(phone.page);
    const by = id => p.buttons.find(b => b.id === id);
    assert.ok(p.whole, `the title is whole: ${JSON.stringify(p)}`);
    assert.ok(Math.abs(by('toc-toggle').mid - p.title.mid) <= 1, 'the contents button beside the title');
    for (const id of ['prev', 'next', 'pane-toggle']) assert.ok(by(id).top >= p.title.bottom && by(id).bottom <= by('ar-toggle').top, `${id} on the row under the title`);
    assert.ok(by('ar-toggle').left >= 16 && by('ar-toggle').right <= 344, 'the mode\'s button on its own row, inside the column');
    assert.equal(p.sw, 360, 'no sideways scroll');
    assert.deepEqual(phone.errors, []);
    await phone.ctx.close();
  } finally { await browser.close(); }
});

/* ---------- The Reader (Jude, 17 November 2026) ----------
   "There should be a button in Bibliotheca which says "Reader" to the left of AR Reader which would start the reader
   without bringing up the sidebar for AR." The same narrator as the AR Reader's, with reader=1 in the address, and no
   pane: the pane is AR Mode's or the AR Reader's. N is its key. */
const readerBtn = page => page.getByRole('button', { name: 'Reader', exact: true });
const arBtn = page => page.getByRole('button', { name: 'AR Reader', exact: true });
const pressed = page => page.evaluate(() => ({ reader: document.querySelector('#reader-toggle').getAttribute('aria-pressed'), ar: document.querySelector('#ar-toggle').getAttribute('aria-pressed') }));
// Where the narrator is, as one number that only grows while it reads on: the paragraph's place, then the unit's.
const readAt = page => page.evaluate(() => { const n = window.__narrator, ps = [...document.querySelectorAll('#text p.para')].map(p => p.id); return ps.indexOf(n.passage?.id) * 1000 + n.pos.k; });

test('page: the Reader button sits left of AR Reader, named "Reader"; it shows the narrator\'s row and leaves the pane closed; Read marks the unit and keeps it in view; reader=1 in the address', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors } = await reading(browser, '#book=the-prince&ch=3&p=c03-p03', { speech: { ms: 250 }, ar: false });
    assert.equal(await readerBtn(page).count(), 1, 'its accessible name is "Reader", exactly');
    assert.equal(await arBtn(page).count(), 1, 'and the AR Reader is still found by its own');
    assert.match(await page.textContent('#reader-toggle'), /^\W*Reader$/, 'its words say Reader');
    // Immediately to the left of the AR Reader, in the title's row (1366).
    const place = await page.evaluate(() => {
      const r = document.querySelector('#reader-toggle'), a = document.querySelector('#ar-toggle'), b = e => e.getBoundingClientRect();
      return { next: r.nextElementSibling === a, gap: b(a).left - b(r).right, mid: Math.abs((b(a).top + b(a).bottom) / 2 - (b(r).top + b(r).bottom) / 2) };
    });
    assert.ok(place.next && place.gap >= 0 && place.gap <= 12 && place.mid <= 1, `left of AR Reader, beside it: ${JSON.stringify(place)}`);
    assert.deepEqual(await pressed(page), { reader: 'false', ar: 'false' });
    await readerBtn(page).click();
    await page.waitForSelector('#nar:not([hidden])');
    assert.deepEqual(await pressed(page), { reader: 'true', ar: 'false' });
    assert.equal(await page.locator('#pane').isHidden(), true, 'the pane stays closed');
    assert.equal(await page.evaluate(() => document.querySelector('#layout').classList.contains('split')), false);
    await page.waitForFunction(() => /&p=c03-p03&reader=1$/.test(location.hash));
    // The row: Read, speed, voice and full screen; Hold, Screens only and Subtitles belong to the pane.
    assert.equal(await page.locator('#nar-hold').isHidden(), true, 'no Hold without the pane');
    assert.equal(await page.locator('#nar-play').isVisible(), true);
    assert.equal(await page.locator('#nar-speed').isVisible(), true);
    assert.equal(await page.locator('#nar-voice').isVisible(), true);
    assert.deepEqual(await page.evaluate(() => window.__spoken), [], 'nothing is read until Read, as with the AR Reader');
    // Read: the first unit of the paragraph under the reading line, marked.
    await page.click('#nar-play');
    await page.waitForFunction(() => window.__spoken.length >= 1);
    const p3 = CH3.paragraphs.find(p => p.id === 'c03-p03');
    assert.equal((await page.evaluate(() => window.__spoken[0])).text, speakable(p3).units[0].text);
    for (let i = 0; i < 3; i++) {
      const m = await marked(page), u = unitOf(CH3, m.pid, m.k);
      assert.equal(m.text, CH3.paragraphs.find(p => p.id === m.pid).text.slice(u.say[0], u.say[1]), `the mark is the unit being read (${m.pid}:${m.k})`);
      await page.waitForTimeout(200);
    }
    await page.waitForFunction(() => window.__narrator.passage?.id === 'c03-p07', null, { timeout: 30000 });
    const m = await markInView(page);
    assert.ok(m.top >= m.region[0] - 1 && m.bottom <= m.region[1] + 1, `the unit is kept in view: ${JSON.stringify(m)}`);
    assert.equal(await page.locator('#pane').isHidden(), true, 'and the pane never opened');
    // R pauses and resumes, < > change the speed, as with the AR Reader.
    await page.keyboard.press('r');
    assert.equal((await narAt(page)).playing, false);
    const speed = await page.inputValue('#nar-speed');
    await page.keyboard.press('>');
    await page.waitForFunction(s => document.querySelector('#nar-speed').value !== s, speed, { timeout: 3000 });
    // N turns it off, and on again.
    await page.keyboard.press('n');
    await page.waitForSelector('#nar', { state: 'hidden' });
    assert.deepEqual(await pressed(page), { reader: 'false', ar: 'false' });
    await page.waitForFunction(() => !/reader=|ar=/.test(location.hash));
    assert.equal(await page.evaluate(() => CSS.highlights.get('nc-say')), undefined, 'the mark goes with it');
    await page.keyboard.press('n');
    await page.waitForSelector('#nar:not([hidden])');
    assert.equal(await page.locator('#pane').isHidden(), true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: Reader and AR Reader: moving between them carries on reading; AR Reader brings up the pane and Reader takes it away; the one that is on turns the narrator off; never both pressed', PAGE, async () => {
  const browser = await launch();
  try {
    const { page, errors } = await reading(browser, '#book=the-prince&ch=3&p=c03-p03', { speech: { ms: 200 }, ar: false });
    await readerBtn(page).click();
    await page.click('#nar-play');
    await page.waitForFunction(() => window.__spoken.length >= 2);
    // AR Reader while the Reader reads: the reading carries on, and the pane comes up on the Master Index tab.
    let at = await readAt(page);
    await arBtn(page).click();
    await page.waitForSelector('#pane:not([hidden])');
    assert.deepEqual(await pressed(page), { reader: 'false', ar: 'true' });
    assert.equal(await page.getAttribute('#tab-ency', 'aria-selected'), 'true');
    await page.waitForFunction(() => /&pane=ency&ar=1$/.test(location.hash));
    assert.equal(await page.textContent('#pane-kicker'), 'AR Reader · Master Index');
    assert.equal((await narAt(page)).playing, true, 'still reading');
    assert.ok(await readAt(page) >= at, 'from where it was, not from the start');
    let n = await spokenN(page);
    await page.waitForFunction(n => window.__spoken.length >= n + 2, n, { timeout: 5000 });
    assert.equal(await page.locator('#nar-hold').isVisible(), true, 'Hold is back with the pane');
    // Reader while the AR Reader reads: the reading carries on, and the AR Reader's pane goes.
    at = await readAt(page);
    await readerBtn(page).click();
    await page.waitForSelector('#pane', { state: 'hidden' });
    assert.deepEqual(await pressed(page), { reader: 'true', ar: 'false' });
    await page.waitForFunction(() => /&reader=1$/.test(location.hash) && !/pane=|ar=/.test(location.hash));
    assert.equal((await narAt(page)).playing, true, 'still reading');
    assert.ok(await readAt(page) >= at, 'from where it was');
    n = await spokenN(page);
    await page.waitForFunction(n => window.__spoken.length >= n + 2, n, { timeout: 5000 });
    // The one that is on turns the narrator off.
    await readerBtn(page).click();
    await page.waitForSelector('#nar', { state: 'hidden' });
    assert.deepEqual(await pressed(page), { reader: 'false', ar: 'false' });
    assert.equal((await narAt(page)).playing, false, 'silent');
    n = await spokenN(page);
    await page.waitForTimeout(500);
    assert.equal(await spokenN(page), n, 'nothing more is read');
    await arBtn(page).click();
    await page.waitForSelector('#nar:not([hidden])');
    await arBtn(page).click();
    await page.waitForSelector('#nar', { state: 'hidden' });
    assert.deepEqual(await pressed(page), { reader: 'false', ar: 'false' });
    assert.equal(await page.locator('#pane').isHidden(), false, 'the AR Reader turned off leaves the pane as it is, as before');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: with the pane open by AR Mode the Reader neither closes it nor moves it; leaving the AR Reader for the Reader keeps it too', PAGE, async () => {
  const browser = await launch();
  try {
    // AR Mode open on the Master Index tab with no term chosen: the AR Reader would show the nearest term there.
    const { page, errors } = await reading(browser, '#book=the-prince&ch=3&p=c03-p03&pane=ency', { speech: { ms: 150 }, ar: false });
    const paneSays = () => page.evaluate(() => ({ kicker: document.querySelector('#pane-kicker').textContent, title: document.querySelector('#pane-title').textContent, frame: !document.querySelector('#ency-frame').hidden }));
    const alone = { kicker: 'Master Index', title: 'No term chosen', frame: false };
    assert.deepEqual(await paneSays(), alone);
    await readerBtn(page).click();
    await page.waitForSelector('#nar:not([hidden])');
    assert.equal(await page.locator('#pane').isHidden(), false, 'the Reader leaves AR Mode\'s pane open');
    assert.deepEqual(await paneSays(), alone, 'and it is AR Mode\'s, not the AR Reader\'s');
    assert.equal(await page.locator('#nar-hold').isHidden(), true);
    assert.equal(await page.locator('#pane-fill').isHidden(), true, 'no Screens only');
    await page.click('#nar-play');
    const n = await spokenN(page);
    await page.waitForFunction(n => window.__spoken.length >= n + 10, n, { timeout: 15000 });
    assert.deepEqual(await paneSays(), alone, 'the pane does not follow the narrator');
    assert.match(page.url(), /&pane=ency&reader=1$/);
    // The AR Reader, then the Reader: the pane was AR Mode's before the AR Reader came, so it stays.
    await arBtn(page).click();
    await page.waitForFunction(() => document.querySelector('#pane-kicker').textContent === 'AR Reader · Master Index');
    await readerBtn(page).click();
    await page.waitForFunction(() => document.querySelector('#pane-kicker').textContent === 'Master Index');
    assert.equal(await page.locator('#pane').isHidden(), false, 'AR Mode\'s pane stays');
    assert.deepEqual(await paneSays(), alone, 'as AR Mode alone has it');
    assert.deepEqual(await pressed(page), { reader: 'true', ar: 'false' });
    assert.equal((await narAt(page)).playing, true, 'still reading');
    await page.keyboard.press('r');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: an address before the Reader means what it did (ar=1 is the AR Reader, with its pane, which Reader takes away after a reload too); reader=1 opens the Reader with no pane, and a reload keeps it', PAGE, async () => {
  const browser = await launch();
  try {
    const old = await reading(browser, '#book=the-prince&ch=3&p=c03-p03&pane=ency&ar=1', { ar: false });
    await old.page.waitForSelector('#nar:not([hidden])');
    assert.deepEqual(await pressed(old.page), { reader: 'false', ar: 'true' });
    assert.equal(await old.page.locator('#pane').isHidden(), false);
    assert.equal(await old.page.textContent('#pane-kicker'), 'AR Reader · Master Index');
    assert.match(old.page.url(), /&pane=ency&ar=1$/);
    // That address is the one the AR Reader writes when it opens the pane itself: Reader takes the pane away, as it
    // does before a reload, and no empty Master Index is left.
    await readerBtn(old.page).click();
    await old.page.waitForSelector('#pane', { state: 'hidden' });
    assert.deepEqual(await pressed(old.page), { reader: 'true', ar: 'false' });
    await old.page.waitForFunction(() => /&p=c03-p03&reader=1$/.test(location.hash) && !/pane=|ar=/.test(location.hash));
    assert.deepEqual(old.errors, []);
    await old.ctx.close();
    const plain = await reading(browser, '#book=the-prince&ch=3&p=c03-p03&reader=1', { ar: false });
    await plain.page.waitForSelector('#nar:not([hidden])');
    assert.deepEqual(await pressed(plain.page), { reader: 'true', ar: 'false' });
    assert.equal(await plain.page.locator('#pane').isHidden(), true);
    await plain.page.reload({ waitUntil: 'domcontentloaded' });
    await plain.page.waitForSelector('#nar:not([hidden])', { timeout: 20000 });
    assert.deepEqual(await pressed(plain.page), { reader: 'true', ar: 'false' });
    assert.equal(await plain.page.locator('#pane').isHidden(), true, 'after a reload, still no pane');
    assert.match(plain.page.url(), /&p=c03-p03&reader=1$/);
    // An address edited to the other mode moves the page (hashchange), as ar= always has.
    await plain.page.evaluate(() => { location.hash = location.hash.replace('reader=1', 'ar=1'); });
    await plain.page.waitForFunction(() => document.querySelector('#ar-toggle').getAttribute('aria-pressed') === 'true');
    assert.deepEqual(await pressed(plain.page), { reader: 'false', ar: 'true' });
    assert.deepEqual(plain.errors, []);
    await plain.ctx.close();
  } finally { await browser.close(); }
});

test('page: at 360 wide the Reader sits in the AR Reader\'s row, to its left, both in words, the title whole; at 1366 both stay in the title\'s row; nothing overlaps at 360, 390, 768, 1024 or 1440, light or dark', PAGE, async () => {
  const browser = await launch();
  try {
    const head = page => page.evaluate(() => {
      const box = e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
      const t = document.querySelector('#chapter-name'), reader = document.querySelector('#reader-toggle'), ar = document.querySelector('#ar-toggle');
      const items = [...document.querySelectorAll('.nc-chapter-row > *, #nar > *')].filter(e => e.offsetParent && e.getBoundingClientRect().width > 0 && !e.classList.contains('sr-only'));
      const overlaps = [];
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i].getBoundingClientRect(), b = items[j].getBoundingClientRect();
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(`${items[i].id || items[i].tagName} × ${items[j].id || items[j].tagName}`);
      }
      const outside = items.filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).map(e => e.id || e.tagName);
      const words = b => (b.querySelector('.lbl').getBoundingClientRect().width > 0 ? b.querySelector('.lbl').textContent : '');
      return { title: box(document.querySelector('#chapter-title')), reader: box(reader), ar: box(ar), whole: t.scrollWidth <= t.clientWidth + 1,
        words: [words(reader), words(ar)], overlaps, outside, sw: document.documentElement.scrollWidth, w: innerWidth };
    });
    const phoneCtx = { isMobile: true, hasTouch: true };
    // 360: chapter XVIII, the longest title in The Prince.
    const phone = await reading(browser, '#book=the-prince&ch=18', { viewport: { width: 360, height: 780 }, context: phoneCtx, ar: false });
    let p = await head(phone.page);
    const at = JSON.stringify(p);
    assert.ok(p.whole, `the title is whole: ${at}`);
    assert.ok(p.reader.top >= p.title.bottom && p.ar.top >= p.title.bottom, `both under the title: ${at}`);
    assert.ok(Math.abs(p.reader.top - p.ar.top) <= 1 && p.reader.right <= p.ar.left, `the Reader in the AR Reader's row, to its left: ${at}`);
    assert.deepEqual(p.words, ['Reader', 'AR Reader'], 'both in words');
    assert.ok(p.reader.left >= 16 && p.ar.right <= 344, `inside the column: ${at}`);
    assert.deepEqual(p.overlaps, [], at);
    assert.equal(p.sw, 360, 'no sideways scroll');
    await readerBtn(phone.page).click();
    await phone.page.waitForSelector('#nar:not([hidden])');
    assert.equal(await phone.page.locator('#pane').isHidden(), true, 'no sheet comes up');
    p = await head(phone.page);
    assert.ok(p.whole && p.overlaps.length === 0 && p.outside.length === 0 && p.sw === 360, `on, the head still holds: ${JSON.stringify(p)}`);
    assert.deepEqual(phone.errors, []);
    await phone.ctx.close();
    // 1366: both in the title's row.
    const desk = await reading(browser, '#book=the-prince&ch=18', { ar: false });
    const d = await head(desk.page);
    for (const b of [d.reader, d.ar]) assert.ok(b.top < d.title.bottom && b.bottom > d.title.top, `1366: in the title's row: ${JSON.stringify(d)}`);
    assert.ok(d.reader.right <= d.ar.left, 'the Reader to the left');
    assert.deepEqual(d.words, ['Reader', 'AR Reader']);
    assert.deepEqual(desk.errors, []);
    await desk.ctx.close();
    // Nothing overlaps or leaves the screen, with the narrator off and with the Reader on, light and dark.
    for (const width of [360, 390, 768, 1024, 1440]) for (const colorScheme of ['light', 'dark']) {
      const context = { colorScheme, ...(width < 768 ? phoneCtx : {}) };
      const w = await reading(browser, '#book=the-prince&ch=18', { viewport: { width, height: 800 }, context, ar: false });
      for (const state of ['off', 'on']) {
        if (state === 'on') { await readerBtn(w.page).click(); await w.page.waitForSelector('#nar:not([hidden])'); }
        const h = await head(w.page), where = `${width} ${colorScheme} ${state}: ${JSON.stringify(h)}`;
        assert.deepEqual(h.overlaps, [], where);
        assert.deepEqual(h.outside, [], where);
        assert.ok(h.whole, `the title is whole, ${where}`);
        assert.equal(h.sw, width, `no sideways scroll, ${where}`);
      }
      assert.deepEqual(w.errors, []);
      await w.ctx.close();
    }
  } finally { await browser.close(); }
});

// MP-10 (Jude, 17 November 2026): "when I clicked Classical Athens in The Prince on Bibliotheca it hovered over Italy.
// It also notes classical Athens as lasting to 2026." The click itself: The Prince, chapter 5, the name "Athens".
test('page: in The Prince V a click on "Athens" opens the map on Classical Athens\'s own years, never as lasting to this year, and says what the map holds of it', PAGE, async t => {
  // The case is Wikidata's, as the Master Index reads it (lake-refresh.yml, monthly): founded 508 BC, no end recorded.
  // While the committed lake gives it so, the page is held to it; once Wikidata records it otherwise the case is gone,
  // and the rule stays tested by fixture (tests/omni.test.mjs, MP-10).
  const rec = read(`lake/data/e/${844930 % 512}.json`).Q844930;
  if (!(rec && rec.facts?.founded === '-0508' && !rec.facts?.dissolved && !rec.facts?.end)) { t.skip(`the Master Index now gives Classical Athens ${JSON.stringify(rec?.facts || null)}`); return; }
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = watch(page);
    await page.goto(`${BASE}/bibliotheca/neo/index.html#book=the-prince&ch=5&p=c05-p02`, { waitUntil: 'domcontentloaded' });
    const term = page.locator('#c05-p02 a.term[data-qid="Q844930"]').first();
    await term.waitFor({ timeout: 30000 });
    assert.equal((await term.textContent()).trim(), 'Athens', 'the name as the text writes it');
    await term.click();
    await page.waitForFunction(() => window.omniState?.ready && window.omniState.frame === -508, null, { timeout: 60000 });
    assert.equal(await page.getAttribute('#tab-map', 'aria-selected'), 'true');
    const st = await page.evaluate(() => window.omniState);
    assert.deepEqual(st.window, [-513, -503], 'its first recorded year, 508 BC, five years either side');
    // The heading gives the start only and says the end is not recorded; nothing says it lasts to this year.
    const title = await page.locator('#pane-title').innerText();
    assert.equal(title, 'Classical Athens · from 508 BC, end not recorded');
    const card = await page.textContent('#map-card');
    assert.doesNotMatch(title + card, /2026|801 BC/);
    assert.match(card, /the map opens on 508 BC, its own first recorded year/);
    // Not the book's frame (1494) and not Italy: the map opens on Classical Athens's own years, and where VM can
    // neither outline it nor place its point, it says so and shows the world.
    const frame = await frameOf(page, '#map-frame');
    // With the point the Master Index stores (pt, from its full build) the map opens on it; without one it says so.
    if (Array.isArray(rec.pt)) await frame.waitForFunction(() => window.omniState?.frame === -508 && window.omniState.points?.includes('Q844930'), null, { timeout: 30000 });
    else await frame.waitForFunction(() => window.omniState?.frame === -508 && /Classical Athens/.test(document.querySelector('#map-note')?.textContent || ''), null, { timeout: 30000 });
    const note = await frame.textContent('#map-note');
    if (Array.isArray(rec.pt)) {
      const box = (await frame.evaluate(() => window.omniState)).box;
      assert.ok(box && box[0] <= rec.pt[0] && rec.pt[0] <= box[2] && box[1] <= rec.pt[1] && rec.pt[1] <= box[3], `centred on its point ${rec.pt} (${box})`);
    } else {
      assert.equal(st.box, null, 'no other place\'s box: the world');
      assert.match(note, /^VM holds no outline of Classical Athens for 508 BC/);
      assert.match(note, /the Master Index holds no point for it, so the map shows the whole world/);
    }
    const fin = (await frame.evaluate(() => window.omniState)).box;
    assert.ok(!(fin && fin[0] >= 6 && fin[2] <= 19 && fin[1] >= 36 && fin[3] <= 48), `not Italy (${fin})`);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// Review R1 and R2 (18 November 2026): the Map tab's heading gave the map's window (the entry's years with a margin) as
// if it were the entry's own dates ("Alexander the Great · 360–319 BC"), and read the Roman Empire's start and end as an
// end alone ("to 395, start not recorded").
test('page: the Map tab\'s heading gives the clicked entry\'s own years as the Master Index records them, never the map\'s window', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = watch(page);
    // Alexander's 356–323 BC; the Roman Empire's start, 27 BC, to its recorded end (AD 395 in the Master Index of
    // 18 November 2026, which the lake job is rebuilding): its start is recorded and is said.
    for (const [ch, p, q, words] of [[4, 'c04-p01', 'Q8409', /^356–323 BC$/], [13, 'c13-p14', 'Q2277', /^27 BC–AD \d+$/]]) {
      await page.goto(`${BASE}/bibliotheca/neo/index.html#book=the-prince&ch=${ch}&p=${p}`, { waitUntil: 'domcontentloaded' });
      await page.reload({ waitUntil: 'domcontentloaded' });
      const term = page.locator(`#${p} a.term[data-qid="${q}"]`).first();
      await term.waitFor({ timeout: 30000 });
      await term.click();
      await page.waitForFunction(() => window.omniState?.ready && Array.isArray(window.omniState.window), null, { timeout: 60000 });
      const rec = read(`lake/data/e/${+q.slice(1) % 512}.json`)[q];
      const st = await page.evaluate(() => window.omniState);
      const title = await page.locator('#pane-title').innerText();
      const own = yearsText(rec, { today: new Date().toISOString().slice(0, 10) });
      assert.match(own, words, `${q}: ${JSON.stringify(rec.facts)}`);
      assert.equal(title, `${rec.label} · ${own}`);
      assert.doesNotMatch(title, /not recorded/);
      assert.ok(st.window[0] < (q === 'Q8409' ? -356 : -27), `the map's window is wider than the entry's own years (${st.window})`);
    }
    // Review R5: Ancient Egypt (4000–30 BC) opens on the first year VM holds borders for, where its years reach them.
    const held = read('omni/data/borders/index.json'), egypt = read(`lake/data/e/${11768 % 512}.json`).Q11768;
    const [ef, et] = [Number(egypt.facts.founded), Number(egypt.facts.dissolved)];
    await page.goto(`${BASE}/bibliotheca/neo/index.html#book=the-prince&ch=6&p=c06-p04`, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const eterm = page.locator('#c06-p04 a.term[data-qid="Q11768"]').first();
    await eterm.waitFor({ timeout: 30000 });
    await eterm.click();
    const want = ef < held.from && et >= held.from ? held.from : ef;
    await page.waitForFunction(w => window.omniState?.ready && window.omniState.frame === w, want, { timeout: 60000 });
    if (want === held.from) assert.ok((await page.textContent('#map-card')).includes(`the first of its own years that VM holds borders for (its first recorded year, ${-ef} BC, is before them)`));
    assert.deepEqual(errors, []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: Bibliotheca shown in another page\'s pane (a frame named prp-side) offers no Reader either', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${BASE}/registry.json`);
    await page.setContent(`<iframe name="prp-side" style="width:1200px;height:800px" src="${BASE}/bibliotheca/neo/#book=the-prince&ch=3&reader=1"></iframe>`);
    const f = await (await page.waitForSelector('iframe')).contentFrame();
    await f.waitForSelector('#text p.para', { timeout: 20000 });
    assert.equal(await f.locator('#reader-toggle').isHidden(), true);
    assert.equal(await f.locator('#nar').isHidden(), true, 'reader=1 does nothing there');
    await f.locator('#chapter-title').click();
    await page.keyboard.press('n');
    await page.waitForTimeout(300);
    assert.equal(await f.locator('#nar').isHidden(), true, 'N does nothing there');
    assert.doesNotMatch(await f.evaluate(() => location.hash), /reader=1|ar=1/);
  } finally { await browser.close(); }
});

// The Map tab draws a clicked term's view once the data for it has come (renderMap awaits clickView). A reader who
// picks another tab meanwhile must keep that tab: the late view once wrote the Map tab's heading ("Omni-Map", the
// entry's years) over the Master Index tab's (27 November 2026, on a loaded machine: "Ottoman Empire · 1299–1922" over
// the Master Index tab). The test holds one of the view's files until the reader has moved to the Master Index tab.
// A page of the fixture with the fetch count in place and one of a map view's files (omni/data/borders/index.json, the
// smallest) held from its first request until the test lets it go.
async function heldView(browser, hash) {
  const ctx = await browser.newContext({ viewport: { width: 1120, height: 800 } });
  const page = await ctx.newPage(), errors = watch(page);
  await page.addInitScript(COUNT_FETCHES);
  await withFixture(page);
  let release, asked, first = true;
  const gate = new Promise(r => { release = r; }), held = new Promise(r => { asked = r; });
  await page.route('**/omni/data/borders/index.json', async route => {
    if (!first) return route.continue();
    first = false; asked(); await gate; return route.continue();
  });
  await page.goto(`${BASE}/bibliotheca/neo/${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#text p.current', { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page, errors, held, release };
}
// The pane as the reader sees it: its heading, the tab selected, the Map tab's card and frame, and the address's view.
const paneNow = page => page.evaluate(() => ({
  kicker: document.querySelector('#pane-kicker').textContent, title: document.querySelector('#pane-title').textContent,
  tab: document.querySelector('[role=tab][aria-selected=true]')?.id || null, card: !document.querySelector('#map-card').hidden && !document.querySelector('#panel-map').hidden,
  frame: document.querySelector('#map-frame').dataset.url || '', hash: location.hash,
}));
// The places a view centres on (its recipe's focus=), from a recipe or an address that carries one.
const focusOf = s => decodeURIComponent((/(?:^|[#&?])focus=([^&]*)/.exec(s || '') || [])[1] || '').split(',').filter(Boolean);
test('page: a term\'s map view that arrives after the reader has moved to the Master Index tab leaves that tab as it is', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const { page, errors, held, release } = await heldView(browser, '#book=fixture-the-prince&ch=3');
    await page.locator('#text a.term[data-qid="Q12560"]').first().click();
    await page.waitForFunction(() => document.querySelector('#tab-map')?.getAttribute('aria-selected') === 'true');
    await held; // the view is waiting for its data
    await page.click('#tab-ency');
    await page.waitForFunction(() => /&t=Q12560&pane=ency$/.test(location.hash));
    const before = await page.evaluate(() => ({ kicker: document.querySelector('#pane-kicker').textContent, title: document.querySelector('#pane-title').textContent }));
    assert.deepEqual(before, { kicker: 'Master Index', title: 'Ottoman Empire' });
    // The data comes: every answer the page asked for has come and been read, and the late view has run.
    release();
    await fetchesDone(page);
    const after = await page.evaluate(() => ({ kicker: document.querySelector('#pane-kicker').textContent, title: document.querySelector('#pane-title').textContent, hash: location.hash, ency: !document.querySelector('#panel-ency').hidden }));
    assert.deepEqual({ kicker: after.kicker, title: after.title, ency: after.ency }, { ...before, ency: true }, 'the Master Index tab keeps its own heading');
    // (The address writes map= only while the Map tab shows, so this holds with or without the mend: the heading tells.)
    assert.match(after.hash, /&t=Q12560&pane=ency$/, 'and the address');
    // The Map tab picked again draws the view.
    await page.click('#tab-map');
    await page.waitForFunction(() => /^Ottoman Empire · /.test(document.querySelector('#pane-title').textContent) && document.querySelector('#pane-kicker').textContent === 'Omni-Map', null, { timeout: 30000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// An address with the Map tab's own view (pane=map&map=…, here the Ottoman Empire's) opened cold: a reader who clicks
// another term in the text before that view has been drawn gets the clicked term's view. The address's view once
// stayed in force for that click: the Map tab was headed with the clicked term's name over the Ottoman map, and the
// address paired the two (27 November 2026, a second reader's probe: "Kingdom of France · map of 1230–1990" with
// focus=Q12560), whether the reader had gone to the Master Index tab meanwhile or stayed on the Map tab.
test('page: a term clicked while an address\'s own map view is still loading draws the clicked term\'s view, not the address\'s', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    // The address a reader would share: the Turk's view, as a click on a fresh page writes it.
    const ctx = await browser.newContext({ viewport: { width: 1120, height: 800 } });
    const first = await ctx.newPage();
    await withFixture(first);
    await first.goto(`${BASE}/bibliotheca/neo/#book=fixture-the-prince&ch=3&p=c03-p07`, { waitUntil: 'domcontentloaded' });
    await first.locator('#c03-p07 a.term[data-qid="Q12560"]').first().click();
    await first.waitForFunction(() => /&pane=map&map=/.test(location.hash) && /focus%3DQ12560|focus=Q12560/.test(location.hash), null, { timeout: 30000 });
    const shared = await first.evaluate(() => location.hash);
    await ctx.close();
    assert.ok(readMap(shared).map && focusOf(readMap(shared).map).includes('Q12560'), `the Turk's view: ${shared}`);
    const rec = read(`lake/data/e/${70972 % 512}.json`).Q70972;
    const want = `${rec.label} · ${yearsText(rec, { today: new Date().toISOString().slice(0, 10) })}`;
    for (const away of [true, false]) {
      const how = away ? 'from the Master Index tab' : 'on the Map tab';
      const { page, errors, held, release } = await heldView(browser, shared);
      await held; // the address's view is waiting for its data
      if (away) {
        await page.click('#tab-ency');
        release();
        await fetchesDone(page);
      }
      await page.locator('#text a.term[data-qid="Q70972"]').first().click();
      if (!away) release();
      await page.waitForFunction(() => document.querySelector('#tab-map')?.getAttribute('aria-selected') === 'true', null, { timeout: 10000 });
      await fetchesDone(page);
      const now = await paneNow(page);
      assert.equal(now.title, want, `${how}: the clicked term's own heading`);
      assert.ok(focusOf(now.frame).includes('Q70972') && !focusOf(now.frame).includes('Q12560'), `${how}: the frame shows the clicked term's view (${now.frame})`);
      const map = readMap(now.hash).map;
      assert.ok(focusOf(map).includes('Q70972') && !focusOf(map).includes('Q12560'), `${how}: and the address carries it (${map})`);
      assert.equal(readHash(now.hash).t, 'Q70972');
      assert.deepEqual(errors, []);
      await page.context().close();
    }
  } finally { await browser.close(); }
});

// A series clicked in the text opens its Master Index entry (choice 7, tests/review-mi-types.test.mjs) once its view's
// data has come; a reader who picks the Map tab meanwhile, or comes to it by an address, gets the series' card there,
// as a reader who picks the Map tab later does (app.js, useTerm). Before 27 November 2026 the click's say outlived it:
// the Map tab picked again before the data came sent the reader on to the Master Index tab.
test('page: a series clicked in the text, then the Map tab chosen before its view has come, shows the series\' card on the Map tab', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const way of ['picked again', 'picked once the data has come', 'by an address after the pane was shut']) {
      const { page, errors, held, release } = await heldView(browser, '#book=fixture-the-prince&ch=3');
      // No book tags a series yet: one tagged name, written the way lib/text.js writes a term (as the review test does).
      await page.evaluate(() => {
        const a = document.createElement('a');
        a.className = 'term'; a.dataset.qid = 'Q165725'; a.dataset.jdpiEncy = 'Q165725'; a.id = 'test-series';
        a.href = '../../encyclopedia/index.html#Q165725'; a.textContent = 'Balkan Wars';
        document.querySelector('#text p.current').append(' ', a);
      });
      await page.locator('#test-series').click();
      await page.waitForFunction(() => document.querySelector('#tab-map')?.getAttribute('aria-selected') === 'true');
      await held; // the series' view is waiting for its data
      if (way === 'picked again') {
        await page.click('#tab-ency');
        await page.click('#tab-map');
        release();
        await fetchesDone(page);
      } else if (way === 'picked once the data has come') {
        await page.click('#tab-ency');
        release();
        await fetchesDone(page);
        await page.click('#tab-map');
        await fetchesDone(page);
      } else {
        await page.click('#pane-close');
        await page.waitForSelector('#pane', { state: 'hidden' });
        release();
        await fetchesDone(page);
        await page.evaluate(() => { location.hash = `${location.hash.replace(/&pane=[a-z]+/, '')}&pane=map`; });
        await page.waitForSelector('#pane:not([hidden])');
        await fetchesDone(page);
      }
      const now = await paneNow(page);
      assert.equal(now.tab, 'tab-map', `${way}: the Map tab stays the reader's (${JSON.stringify(now)})`);
      assert.equal(now.card, true, `${way}: with the series' card`);
      assert.equal(now.kicker, 'Omni-Map');
      assert.deepEqual(errors, []);
      await page.context().close();
    }
  } finally { await browser.close(); }
});

/* ---------- the books' stills (BI-10, step 6; VM-BOOK-PICTURES-DESIGN-6DEC.md, sections 5 and 9) ----------
   The front picture and the chapter bands, on the real Prince (a front picture and bands in chapters 6, 7, 11, 12, 21
   and 25) and the other books' picture files. No image comes from Wikimedia or the Internet Archive: every request for
   one is answered here with a tiny JPEG (or refused, to see a failure), and recorded with whether the chapter's text was
   drawn when it was asked for. */
const STILLS = slug => read(`bibliotheca/data/pictures/${slug}.json`);
const STILL_JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
async function stillsPage(browser, hash, { viewport = { width: 1366, height: 768 }, context = {}, init = null, fail = null, speech = null } = {}) {
  const ctx = await browser.newContext({ viewport, ...context });
  const asked = [];
  await ctx.route(/^https:\/\/(upload\.wikimedia\.org|iiif\.archive\.org)\//, async route => {
    const url = route.request().url();
    const text = await route.request().frame().evaluate(() => !!document.querySelector('#text p.para')).catch(() => null);
    asked.push({ url, text });
    if (fail?.test(url)) return route.abort();
    return route.fulfill({ status: 200, contentType: 'image/jpeg', body: STILL_JPEG });
  });
  const page = await ctx.newPage();
  const errors = watch(page);
  if (init) await page.addInitScript(init);
  if (speech) await page.addInitScript(FAKE_SPEECH, speech);
  await fakeProxy(page, { available: false });
  await page.goto(`${BASE}/bibliotheca/neo/${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#text p.para', { timeout: 30000 });
  return { ctx, page, errors, asked };
}
const P7 = STILLS('the-prince');
const FRONT = P7.pictures.find(p => p.place === 'front'), BAND7 = P7.pictures.find(p => p.place.chapters?.[0] === 7);
const animState = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].map(img => ({ states: img.getAnimations().map(a => a.playState), name: getComputedStyle(img).animationName })), sel);

test('the front picture comes after the text and only near the screen', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    // opened at the book's start: the front picture is asked for once, after the first chapter's text is drawn
    let o = await stillsPage(browser, '#book=the-prince');
    await o.page.waitForSelector('.bk-front img[src]', { timeout: 10000 });
    await o.page.waitForFunction(() => document.querySelector('.bk-front').classList.contains('loaded'), null, { timeout: 10000 });
    const front = o.asked.filter(a => a.url === FRONT.src);
    assert.equal(front.length, 1, 'asked for once');
    assert.equal(front[0].text, true, 'after the first chapter\'s text');
    assert.equal(await o.page.getAttribute('.bk-front img', 'alt'), FRONT.alt);
    assert.equal(o.asked.length, 1, 'nothing else: the dedication has no picture of its own');
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
    // opened at the end of chapter 7: the band at its head and the front picture are far above, and not asked for
    o = await stillsPage(browser, '#book=the-prince&ch=7&p=c07-p18');
    await o.page.waitForTimeout(1500);
    const far = await o.page.evaluate(() => [...document.querySelectorAll('.bk-still')].map(f => f.getBoundingClientRect().bottom));
    assert.ok(far.every(b => b < -800), `both more than 800 px above the screen (${far})`);
    assert.deepEqual(o.asked, [], 'nothing asked for far from the screen');
    // brought near: asked for then
    await o.page.evaluate(() => document.querySelector('.bk-band').scrollIntoView({ block: 'center' }));
    await o.page.waitForFunction(src => document.querySelector(`.bk-band img[src="${src}"]`), BAND7.src, { timeout: 10000 });
    // the route records a request once it has looked at the page, a moment after the request is made
    for (let i = 0; i < 50 && !o.asked.some(a => a.url === BAND7.src); i++) await o.page.waitForTimeout(100);
    assert.ok(o.asked.some(a => a.url === BAND7.src));
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
  } finally { await browser.close(); }
});

test('Save-Data shows a button, not an image; a picture that fails keeps its credit and link', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const saveData = () => Object.defineProperty(Navigator.prototype, 'connection', { configurable: true, get: () => ({ saveData: true, effectiveType: '4g', addEventListener() {}, removeEventListener() {} }) });
    let o = await stillsPage(browser, '#book=the-prince&ch=7', { init: saveData });
    await o.page.waitForTimeout(1500);
    const shown = await o.page.evaluate(() => [...document.querySelectorAll('.bk-still')].map(f => ({ asks: f.classList.contains('asks'), frame: getComputedStyle(f.querySelector('.bk-still-frame')).display, button: !f.querySelector('[data-show-still]').hidden, src: f.querySelector('img').getAttribute('src'), credit: f.querySelector('figcaption').textContent })));
    assert.equal(shown.length, 2, 'the front picture and chapter 7\'s band');
    for (const f of shown) {
      assert.deepEqual([f.asks, f.frame, f.button, f.src], [true, 'none', true, null], JSON.stringify(f));
      assert.match(f.credit, /^Image: /, 'the credit stays');
    }
    assert.deepEqual(o.asked, [], 'no image asked for');
    assert.equal(await o.page.textContent('.bk-band [data-show-still]'), 'Show the picture');
    await o.page.click('.bk-band [data-show-still]');
    await o.page.waitForFunction(() => document.querySelector('.bk-band').classList.contains('loaded'), null, { timeout: 10000 });
    assert.deepEqual(o.asked.map(a => a.url), [BAND7.src], 'the one asked for');
    assert.equal(await o.page.evaluate(() => getComputedStyle(document.querySelector('.bk-band .bk-still-frame')).display), 'block');
    assert.equal(await o.page.isHidden('.bk-band [data-show-still]'), true);
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
    // an image that does not load: the frame goes, the credit and its links stay
    o = await stillsPage(browser, '#book=the-prince&ch=7', { fail: /Cesare-Borgia/ });
    await o.page.waitForFunction(() => document.querySelector('.bk-band').classList.contains('failed'), null, { timeout: 10000 });
    assert.equal(await o.page.evaluate(() => getComputedStyle(document.querySelector('.bk-band .bk-still-frame')).display), 'none');
    assert.equal(await o.page.getAttribute('.bk-band figcaption a.bk-still-page', 'href'), BAND7.page);
    assert.equal(await o.page.isVisible('.bk-band figcaption'), true);
    await o.ctx.close();
    // one that fails above the reading place closes its frame without moving the text the reader is at
    o = await stillsPage(browser, '#book=the-prince&ch=7&p=c07-p18');
    // The deep link's place is restored a frame or two after the text comes, and again after the fonts: the page has to
    // stand still first, or its own scroll undoes this test's (the band then never comes near enough to be asked for,
    // GitHub's run of 10 December 2026) or moves the text under the measure below (the same evening, on this machine).
    await o.page.evaluate(() => document.fonts.ready);
    await still(o.page, 10, '#c07-p18');
    let release;
    const gate = new Promise(r => { release = r; });
    await o.page.route(/Cesare-Borgia/, async route => { await gate; await route.abort(); });
    await o.page.evaluate(() => { const b = document.querySelector('.bk-band'), head = document.querySelector('#head').getBoundingClientRect().bottom; window.scrollBy(0, b.getBoundingClientRect().bottom - head + 200); });
    await o.page.waitForSelector('.bk-band img[src]', { timeout: 10000 });
    const at = () => o.page.evaluate(() => { const head = document.querySelector('#head').getBoundingClientRect().bottom, p = [...document.querySelectorAll('#text p.para')].find(e => e.getBoundingClientRect().top > head); return { id: p.id, top: p.getBoundingClientRect().top, band: document.querySelector('.bk-band').getBoundingClientRect().height }; });
    await still(o.page, 10);
    const before = await at();
    release();
    await o.page.waitForFunction(() => document.querySelector('.bk-band').classList.contains('failed'), null, { timeout: 10000 });
    await o.page.waitForTimeout(200);
    const after = await o.page.evaluate(id => ({ top: document.getElementById(id).getBoundingClientRect().top, band: document.querySelector('.bk-band').getBoundingClientRect().height }), before.id);
    assert.ok(after.band < before.band - 100, `the frame closed (${before.band} → ${after.band})`);
    assert.ok(Math.abs(after.top - before.top) <= 1, `the text stayed where it was (${before.top} → ${after.top})`);
    await o.ctx.close();
  } finally { await browser.close(); }
});

test('reduced motion: nothing moves', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const o = await stillsPage(browser, '#book=the-prince&ch=7', { context: { reducedMotion: 'reduce' } });
    await o.page.waitForFunction(() => document.querySelector('.bk-band').classList.contains('loaded'), null, { timeout: 10000 });
    await o.page.waitForTimeout(500);
    for (const a of await animState(o.page, '.bk-still img')) assert.deepEqual(a, { states: [], name: 'none' }, 'no animation');
    assert.equal(await o.page.evaluate(() => document.querySelector('.bk-band').classList.contains('running')), false);
    assert.equal(await o.page.isVisible('.bk-band .bk-still-pause'), false, 'no pause button: nothing to pause');
    // it stands at its "to" framing
    const [x, y] = BAND7.motion.to;
    assert.equal(await o.page.evaluate(() => getComputedStyle(document.querySelector('.bk-band img')).objectPosition), `${x}% ${y}%`);
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
  } finally { await browser.close(); }
});

test('the pause button and Still pictures stop the motion, and the setting is remembered', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const o = await stillsPage(browser, '#book=the-prince&ch=7'), { page } = o;
    await page.waitForFunction(() => document.querySelector('.bk-band').classList.contains('running'), null, { timeout: 10000 });
    assert.deepEqual((await animState(page, '.bk-band img'))[0].states, ['running'], 'the band pans while on screen');
    assert.equal(await page.getAttribute('.bk-band .bk-still-pause', 'aria-label'), 'Pause the picture');
    // the pause button: this picture only
    await page.click('.bk-band .bk-still-pause');
    assert.deepEqual((await animState(page, '.bk-band img'))[0].states, ['paused']);
    assert.equal(await page.getAttribute('.bk-band .bk-still-pause', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('.bk-band .bk-still-pause', 'aria-label'), 'Move the picture');
    await page.click('.bk-band .bk-still-pause');
    assert.deepEqual((await animState(page, '.bk-band img'))[0].states, ['running']);
    // off screen: it stops
    await page.evaluate(() => document.querySelector('#text p.para:last-of-type').scrollIntoView());
    await page.waitForFunction(() => !document.querySelector('.bk-band').classList.contains('running'), null, { timeout: 5000 });
    await page.evaluate(() => document.querySelector('.bk-band').scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.bk-band').classList.contains('running'), null, { timeout: 5000 });
    // the tab out of view: it stops
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal(await page.evaluate(() => document.querySelector('.bk-band').classList.contains('running')), false);
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal(await page.evaluate(() => document.querySelector('.bk-band').classList.contains('running')), true);
    // "Still pictures": every picture, remembered
    assert.equal(await page.textContent('#stills-toggle'), 'Still pictures');
    assert.equal(await page.getAttribute('#stills-toggle', 'aria-pressed'), 'false');
    await page.click('#stills-toggle');
    assert.equal(await page.getAttribute('#stills-toggle', 'aria-pressed'), 'true');
    for (const a of await animState(page, '.bk-still img')) assert.ok(!a.states.includes('running'), JSON.stringify(a));
    assert.equal(await page.evaluate(() => localStorage.getItem('prp.bibliotheca.stills')), 'true');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('.bk-band')?.classList.contains('loaded'), null, { timeout: 10000 });
    await page.waitForTimeout(300);
    assert.equal(await page.getAttribute('#stills-toggle', 'aria-pressed'), 'true', 'remembered');
    assert.equal(await page.evaluate(() => document.querySelector('.bk-band').classList.contains('running')), false);
    await page.click('#stills-toggle');
    // After the reload the band may stand just below the window, where it rightly keeps still.
    await page.evaluate(() => document.querySelector('.bk-band').scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => document.querySelector('.bk-band').classList.contains('running'), null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('prp.bibliotheca.stills')), 'false');
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
  } finally { await browser.close(); }
});

test('print leaves the image out and prints its credit', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const o = await stillsPage(browser, '#book=the-prince&ch=7'), { page } = o;
    await page.waitForFunction(() => document.querySelector('.bk-band').classList.contains('loaded'), null, { timeout: 10000 });
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => [...document.querySelectorAll('.bk-still')].map(f => ({
      frame: getComputedStyle(f.querySelector('.bk-still-frame')).display, credit: getComputedStyle(f.querySelector('figcaption')).display,
      after: getComputedStyle(f.querySelector('a.bk-still-page'), '::after').content, buttons: [...f.querySelectorAll('button')].map(b => getComputedStyle(b).display),
    })));
    assert.equal(printed.length, 2);
    for (const [i, p] of printed.entries()) {
      const pic = i ? BAND7 : FRONT;
      assert.equal(p.frame, 'none', 'the image left out');
      assert.notEqual(p.credit, 'none', 'the credit printed');
      assert.equal(p.after, `" (${pic.page})"`, 'with the file page\'s address');
      assert.ok(p.buttons.every(d => d === 'none'), 'no buttons');
    }
    await o.ctx.close();
  } finally { await browser.close(); }
});

test('on a 375 × 812 phone the front picture is at most 40% of the screen\'s height', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const slug of ['the-prince', 'origin-of-species', 'suwar-al-kawakib-columbia-ms-or-442', 'xunzi-four-chapters']) {
      const o = await stillsPage(browser, `#book=${slug}`, { viewport: { width: 375, height: 812 } }), { page } = o;
      await page.waitForSelector('.bk-front img[src]', { timeout: 10000 });
      const m = await page.evaluate(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        return { frame: box('.bk-front .bk-still-frame'), byline: box('#byline'), meta: box('#book-meta'), page: document.documentElement.scrollWidth };
      });
      assert.ok(m.frame.height <= 0.4 * 812, `${slug}: ${Math.round(m.frame.height)} px of 812`);
      assert.ok(m.frame.top >= m.byline.bottom, `${slug}: under the byline`);
      assert.ok(m.frame.bottom <= m.meta.top, `${slug}: before the book's counts`);
      assert.ok(m.frame.width <= 375 && m.page <= 375, `${slug}: nothing wider than the phone`);
      assert.deepEqual(o.errors, []);
      await o.ctx.close();
    }
  } finally { await browser.close(); }
});

test('the sources footer names every picture shown in the book', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const slug of ['the-prince', 'origin-of-species', 'diocletian-edict', 'suwar-al-kawakib-columbia-ms-or-442', 'wealth-of-nations-1', 'communist-manifesto', 'xunzi-four-chapters']) {
      const file = STILLS(slug);
      const o = await stillsPage(browser, `#book=${slug}`), { page } = o;
      await page.waitForSelector('#src-stills', { timeout: 20000 });
      const f = await page.evaluate(() => {
        const p = document.querySelector('#src-stills');
        return { head: p.querySelector('b').textContent, text: p.textContent, links: [...p.querySelectorAll('a')].map(a => a.getAttribute('href')), count: document.querySelectorAll('#sources p b').length, heads: [...document.querySelectorAll('#sources p > b:first-child')].map(b => b.textContent) };
      });
      assert.equal(f.head, 'Pictures.');
      assert.equal(f.heads.filter(h => h === 'Pictures.').length, 1, `${slug}: one "Pictures." paragraph`);
      for (const p of file.pictures) {
        assert.ok(f.links.includes(p.page), `${slug}: ${p.id}'s page`);
        if (p.licenceUrl) assert.ok(f.links.includes(p.licenceUrl), `${slug}: ${p.id}'s licence, linked`);
        if (!p.iiif) assert.ok(f.text.includes(p.title) && f.text.includes(p.unknownAuthor ? 'Unknown author (as the file page states)' : p.author) && (!p.date || f.text.includes(p.date)), `${slug}: ${p.id}'s title, author and date`);
      }
      assert.ok(f.text.includes('read 6 December 2026'), `${slug}: the day read`);
      assert.match(f.text, /PD-Art policy, and Article 14 of Directive \(EU\) 2019\/790/, `${slug}: decision 4's sentence`);
      // and every picture the reader sees in the book is one of those (the front now, a chapter's band at its chapter)
      const shown = await page.evaluate(() => [...document.querySelectorAll('.bk-still')].map(f => f.dataset.still));
      for (const id of shown) assert.ok(file.pictures.some(p => p.id === id), `${slug}: ${id}`);
      assert.deepEqual(o.errors, []);
      await o.ctx.close();
    }
  } finally { await browser.close(); }
});

test('the narrator reads no caption, credit or alt text, and a picture does not pause it', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    const { page, errors, ctx } = await reading(browser, '#book=the-prince&ch=7', { speech: { ms: 120 }, ar: false });
    await page.keyboard.press('n');
    await page.waitForSelector('#nar:not([hidden])');
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.__spoken.length >= 4, null, { timeout: 20000 });
    const said = (await page.evaluate(() => window.__spoken.map(s => s.text))).join(' ');
    for (const words of ['Image:', 'Wikimedia Commons', 'Public domain', BAND7.alt, BAND7.author, FRONT.alt]) assert.ok(!said.includes(words), `not read: ${words}`);
    assert.equal((await narAt(page)).playing, true, 'still reading with the band on screen');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test('Screens only: a still takes its turn, with its credit on the stage', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    // Diocletian's Edict has no Kino scene: its first picture turn is chapter 0's own still, the Tetrarchs
    const edict = STILLS('diocletian-edict'), band = edict.pictures.find(p => p.place.chapters?.[0] === 0);
    const o = await stillsPage(browser, '#book=diocletian-edict&ch=0', { speech: { ms: 400 } }), { page } = o;
    await page.keyboard.press('a');
    await page.waitForSelector('#nar:not([hidden])');
    await page.keyboard.press('d');
    await page.waitForSelector('#layout.fill');
    await page.keyboard.press('r');
    await page.waitForSelector('#picture:not([hidden])', { timeout: 60000 });
    assert.equal(await page.getAttribute('#picture-stage', 'data-key'), `still:${band.id}`);
    await page.waitForFunction(src => document.querySelector(`#picture-stage .kn-v-portrait .frame img[src="${src}"]`), band.src, { timeout: 10000 });
    const credit = await page.evaluate(() => { const c = document.querySelector('#picture-stage .kn-credit'); return { text: c.textContent, links: [...c.querySelectorAll('a')].map(a => a.getAttribute('href')) }; });
    assert.equal(credit.text, `Image: ${band.author}, ${band.date} · ${band.licence} · Wikimedia Commons`);
    assert.deepEqual(credit.links, [band.licenceUrl, band.page], 'the licence and the file page, linked');
    assert.equal(await page.textContent('#picture-cap'), `${band.title} · a picture shown with ${read('bibliotheca/data/books/diocletian-edict.json').title}`);
    assert.equal(await page.getAttribute('#picture-stage .kn-v-portrait .frame img', 'alt'), band.alt);
    await page.keyboard.press('Escape');
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
  } finally { await browser.close(); }
});
