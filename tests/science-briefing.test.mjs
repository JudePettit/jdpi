// Scientific Briefing (Highbrowse): the classifier sorts items into the five disciplines and tells papers from
// news, the page's view logic reads deep links and orders "Major journals first", and the stored data
// (science/briefing/data/stories.json) is well formed, free of duplicates and inside its seven-day window.
// The page test runs where the submodule is deployed (JDPI_URL, e.g. http://localhost:8787, or the live site);
// PRP_PAGES=0 leaves it out, so a data workflow can run the rest on the file it is about to commit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageTest, launch } from './tools/pages.mjs';
import { DISCIPLINES, DISCIPLINE_IDS, classify, detectType, disciplineId, isDroppedTitle } from '../science/scripts/classify.mjs';
import { SOURCES, TIERS, KINDS, DEFAULT_CAP, MIN_WORKING_SHARE, outletId } from '../science/scripts/briefing-sources.mjs';
import { parseScienceFeed, normalise, mergeStore, urlKey, titleKey, isLiveStub, SUMMARY_MAX } from '../science/scripts/briefing-feeds.mjs';
import { DEFAULTS, parseHash, toHash, filterItems, arrange, countByDiscipline } from '../science/briefing/view.js';

const DATA = JSON.parse(readFileSync(new URL('../science/briefing/data/stories.json', import.meta.url), 'utf8'));
const BASE = (process.env.JDPI_URL || 'https://jdpi.pages.dev').replace(/\/$/, '');
const SRC = new Map(SOURCES.map(s => [s.id, s]));
const DAY = 864e5;

// ---- Catalogue and classifier ----------------------------------------------------------------------------------------
test('catalogue: unique feeds with known kinds, tiers and default disciplines', () => {
  assert.equal(SRC.size, SOURCES.length, 'feed ids are unique');
  for (const s of SOURCES) {
    assert.ok(KINDS[s.kind], `${s.id} kind`);
    assert.ok(TIERS[s.tier], `${s.id} tier`);
    assert.match(s.feed, /^https?:\/\//, `${s.id} feed URL`);
    for (const d of s.disciplines) assert.ok(DISCIPLINE_IDS.includes(d), `${s.id} default ${d}`);
  }
  assert.deepEqual(DISCIPLINE_IDS, ['physics', 'chemistry', 'biology', 'earth', 'space']);
  for (const d of DISCIPLINE_IDS) assert.ok(SOURCES.some(s => s.disciplines.includes(d)), `a specialist feed for ${d}`);
  for (const id of ['nature', 'science', 'cell', 'pnas', 'prl']) assert.equal(SRC.get(id)?.tier, 1, `${id} is a flagship journal`);
});

test('classifier: multidisciplinary feeds are classed by keywords', () => {
  const cases = [
    ['Entanglement between two superconducting qubits across a cryogenic link', ['physics']],
    ['A copper catalyst for selective electrochemical reduction of CO2 to ethylene', ['chemistry']],
    ['CRISPR screen reveals genes that control T cell exhaustion in tumours', ['biology']],
    ['Antarctic ice-sheet melt accelerates sea-level rise', ['earth']],
    ['JWST detects carbon dioxide in the atmosphere of a hot Jupiter exoplanet', ['space']],
    ['Perovskite solar cells with 27% efficiency', ['physics', 'chemistry']],           // a solar cell is not astronomy
    ['A neural network predicts protein structures from sequence', ['biology']],         // nor is a neural network neuroscience
    ['Dust storms on Mars lift water into the upper atmosphere', ['space']],
    ['Spin‐Orbit Torque Switching in Antiferromagnets', ['physics']],                    // U+2010 hyphen
    ['Science funding faces deep cuts in the new budget', []],                           // general: shown under All only
    ['Climate of fear in the lab environment', []],
  ];
  for (const [title, want] of cases) assert.deepEqual(classify({ title }, []), want, title);
  assert.deepEqual(classify({ title: 'Solar storm sparks auroras at low latitudes', summary: 'A geomagnetic storm triggered by a coronal mass ejection lit up the sky.' }, []), ['space']);
});

test('classifier: specialist feeds keep their defaults and add only strongly indicated disciplines', () => {
  assert.deepEqual(classify({ title: 'Spin liquid ground state in a kagome magnet' }, ['physics']), ['physics']);
  assert.deepEqual(classify({ title: 'Thermal stability of enzymes in living cells', summary: 'protein folding in bacteria' }, ['physics']), ['physics', 'biology']);
  assert.deepEqual(classify({ title: 'Clouds on a lava planet challenge what astronomers expected' }, ['space']), ['space']);
  assert.deepEqual(classify({ title: 'A short note' }, ['space', 'physics']), ['physics', 'space'], 'canonical order');
  assert.deepEqual(classify({ title: 'A short note' }, ['astrology']), [], 'unknown defaults are ignored');
});

test('classifier: papers, news and dropped items', () => {
  const J = { kind: 'journal' }, N = { kind: 'news' };
  const cases = [
    [{ title: 'Author Correction: Quantum dots in cells' }, J, null],
    [{ title: 'Erratum to: Ice cores from Greenland' }, J, null],
    [{ title: 'A study', genres: ['Correction'] }, J, null],
    [{ title: 'A post', categories: ['Sponsored'] }, N, null],
    [{ title: 'Webinar: how to publish open access' }, N, null],
    [{ title: 'Publications' }, N, null],                                                 // a bare site page
    [{ title: 'Publications of the year' }, N, 'news'],
    [{ title: 'Seeing the unseen', genres: ['News & Views'] }, J, 'news'],
    [{ title: 'A new look at old bones', genres: ['Perspective'] }, J, 'news'],
    [{ title: 'Mapping a protein', genres: ['Research Article'] }, J, 'paper'],
    [{ title: 'Why it matters', doi: '10.1038/d41586-026-03108-w' }, J, 'news'],          // Nature magazine content
    [{ title: 'ctDNA clearance and outcomes', doi: '10.1038/s41586-026-11328-3' }, J, 'paper'],
    [{ title: 'Rubin finds a dwarf planet', genres: ['Research Article'] }, N, 'news'],   // everything from a science desk
  ];
  for (const [item, source, want] of cases) assert.equal(detectType(item, source), want, item.title);
  assert.ok(isDroppedTitle('  Retraction Note: X ') && !isDroppedTitle('Retractable landing gear for Mars drones'));
  assert.deepEqual(['astronomy', 'Climate', 'life', 'physics', 'all', 'astrology', ''].map(disciplineId), ['space', 'earth', 'biology', 'physics', null, null, null]);
});

test('feeds: an RSS 1.0 table of contents parses, normalises and drops corrections', () => {
  const xml = `<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:prism="http://prismstandard.org/namespaces/basic/2.0/">
    <item rdf:about="https://www.nature.com/articles/s41567-026-01234-5"><title>Quantum spin liquid in a kagome magnet</title>
      <link>https://www.nature.com/articles/s41567-026-01234-5?utm_source=rss</link>
      <description>&lt;p&gt;Frustrated magnets ${'host exotic ground states '.repeat(20)}&lt;/p&gt;</description>
      <dc:type>Article</dc:type><dc:date>2026-10-27</dc:date><prism:doi>10.1038/s41567-026-01234-5</prism:doi></item>
    <item rdf:about="https://www.nature.com/articles/s41567-026-09999-9"><title>Author Correction: Something</title>
      <link>https://www.nature.com/articles/s41567-026-09999-9</link><dc:date>2026-10-27</dc:date></item>
  </rdf:RDF>`;
  const raw = parseScienceFeed(xml);
  assert.equal(raw.length, 2);
  assert.equal(raw[0].doi, '10.1038/s41567-026-01234-5');
  assert.equal(raw[0].published, '2026-10-27T00:00:00.000Z', 'date-only feeds give midnight UTC');
  const source = SRC.get('nphys') || { id: 'nphys', kind: 'journal', tier: 2, disciplines: ['physics'] };
  const item = normalise(raw[0], source, '2026-10-27T21:00:00.000Z');
  assert.equal(item.type, 'paper');
  assert.deepEqual(item.disciplines, ['physics']);
  assert.ok(!item.url.includes('utm_source'), 'tracking parameters go');
  assert.ok(item.summary.length > 0 && item.summary.length <= SUMMARY_MAX, 'summary clipped');
  assert.match(item.id, /^[0-9a-f]{12}$/);
  assert.equal(normalise(raw[1], source, '2026-10-27T21:00:00.000Z'), null);
});

test('store: duplicates merge into a free copy where the story has one, stale and dropped items leave', () => {
  const now = Date.parse('2026-10-28T00:00:00Z');
  const base = { kind: 'news', tier: 3, type: 'news', summary: '', disciplines: [] };
  const merged = mergeStore({
    prevItems: [
      { ...base, id: 'a1', title: 'Publications', url: 'https://www.nasa.gov/publications/', source: 'nasa-science', published: '2026-10-27T20:00:00.000Z' },
      { ...base, id: 'a2', title: 'An old story about neutrinos', url: 'https://phys.org/news/old.html', source: 'physorg-physics', published: '2026-10-19T12:00:00.000Z' },
    ],
    freshItems: [
      { ...base, id: 'b1', title: 'Physicists trap a single positron in a cyclotron', url: 'https://phys.org/news/positron.html', source: 'physorg-physics', published: '2026-10-27T15:00:00.000Z', doi: '10.1103/gbkc-6nlj' },
      { ...base, id: 'b2', kind: 'journal', tier: 1, type: 'paper', title: 'One-Positron Quantum Cyclotron', url: 'http://link.aps.org/doi/10.1103/gbkc-6nlj', source: 'prl', published: '2026-10-27T10:00:00.000Z', doi: '10.1103/gbkc-6nlj' },
    ],
    sources: SOURCES, now, keepDays: 7,
  });
  // Free sources lead (design/prp-access.js): the story's link is the free Phys.org copy's, and the paid journal's copy
  // keeps its link, labelled, in `alt`. (Before 7 November 2026 the highest tier was kept and Phys.org's link was lost.)
  // Only the link is swapped: the story is still the PRL paper, under PRL's tier, on the paper's day, so it stays in the
  // Papers filter and under "Major journals first".
  assert.deepEqual(merged.map(i => i.id), ['b2']);
  assert.deepEqual([merged[0].source, merged[0].url, merged[0].title], ['physorg-physics', 'https://phys.org/news/positron.html', 'Physicists trap a single positron in a cyclotron']);
  assert.deepEqual([merged[0].tier, merged[0].kind, merged[0].type, merged[0].published, merged[0].doi], [1, 'journal', 'paper', '2026-10-27T10:00:00.000Z', '10.1103/gbkc-6nlj']);
  // The next run keeps it so: its standing comes from the best of its sources, not from the link's.
  assert.deepEqual(mergeStore({ prevItems: merged, sources: SOURCES, now }), merged);
  assert.equal(merged[0].access, undefined, 'free to read');
  assert.deepEqual(merged[0].also, ['prl']);
  assert.deepEqual(merged[0].alt, [{ source: 'prl', url: 'http://link.aps.org/doi/10.1103/gbkc-6nlj', title: 'One-Positron Quantum Cyclotron', access: 'paid' }]);
  assert.deepEqual(merged[0].disciplines, ['physics']);
  // With no free copy, the highest tier is kept, as before.
  const paid = mergeStore({ freshItems: merged[0].alt.map(a => ({ ...base, kind: 'journal', tier: 1, type: 'paper', id: 'c1', title: a.title, url: a.url, source: a.source, published: '2026-10-27T10:00:00.000Z', doi: '10.1103/gbkc-6nlj' })), sources: SOURCES, now });
  assert.deepEqual([paid[0].source, paid[0].access], ['prl', 'paid']);
});

test('store: a duplicate from another discipline\'s feed adds its discipline in the canonical order', () => {
  // A Nature Physics paper that Nature Astronomy's feed listed first. When Nature Physics' own feed carried it too, on
  // 4 November 2026, the merged copy came out as space, physics; the data test refused that order, and the Scientific
  // Briefing went unrefreshed until the merge was fixed.
  const now = Date.parse('2026-11-04T12:00:00Z');
  const paper = { kind: 'journal', tier: 2, type: 'paper', summary: '', disciplines: [], title: 'The challenge of recognition in large scientific collaborations',
    url: 'https://www.nature.com/articles/s41567-026-03511-0', doi: '10.1038/s41567-026-03511-0', published: '2026-10-30T00:00:00.000Z' };
  const merged = mergeStore({
    prevItems: [{ ...paper, id: 'a1', source: 'nature-astro', disciplines: ['space'] }],
    freshItems: [{ ...paper, id: 'b1', source: 'nphys' }],
    sources: SOURCES, now, keepDays: 7,
  });
  assert.deepEqual(merged.map(i => i.id), ['a1']);
  assert.deepEqual(merged[0].also, ['nphys']);
  assert.deepEqual(merged[0].disciplines, ['physics', 'space']);
});

test('store: a title used again days apart merges with its nearest copy, and a live page’s running headline merges nothing', () => {
  // The Economics Briefing's fault of 10–12 November 2026 (the New York Times' "Here’s the latest."): only the first copy
  // under a title was compared, so two later copies of one story were kept side by side and the data test refused them.
  const now = Date.parse('2026-11-12T12:00:00Z');
  const title = 'Physicists trap a single positron in a cyclotron for a month';
  const at = (id, published, more = {}) => ({ source: 'physorg-physics', kind: 'news', tier: SRC.get('physorg-physics').tier, type: 'news', summary: '', disciplines: ['physics'], id, title, url: `https://example.org/2026/11/${id}.html`, published, ...more });
  const stub = 'Here’s the latest.';
  const store = mergeStore({
    prevItems: [at('r1', '2026-11-06T14:00:00.000Z'), at('r2', '2026-11-10T14:09:42.000Z')],
    freshItems: [
      at('r3', '2026-11-10T16:14:17.000Z'),
      at('s1', '2026-11-11T09:00:00.000Z', { title: stub }),
      at('s2', '2026-11-11T10:00:00.000Z', { title: stub, summary: 'The first of two different stories under one running headline.' }),
      at('s3', '2026-11-11T12:00:00.000Z', { title: stub, summary: 'The second of two different stories under one running headline.' }),
    ],
    sources: SOURCES, now,
  });
  // r3 is one story with r2 (two hours apart), not with r1 (four days); s1 says nothing and goes; s2 and s3 are two stories.
  assert.deepEqual(store.map(i => i.id).sort(), ['r1', 'r2', 's2', 's3']);
  assert.equal(normalise({ title: stub, summary: '', url: 'https://example.org/live/heres-the-latest', published: '2026-11-10T16:14:17.000Z' }, SRC.get('physorg-physics'), '2026-11-12T12:00:00.000Z'), null);
});

// ---- View logic (science/briefing/view.js) ---------------------------------------------------------------------------
test('view: deep links (#d=<discipline>) and the URL hash', () => {
  const D = DATA.disciplines;
  assert.deepEqual(parseHash('#d=astronomy&type=news&w=7d&sort=newest', D), { ...DEFAULTS, d: 'space', type: 'news', w: '7d', sort: 'newest' });
  assert.equal(parseHash('#d=physics', D).d, 'physics');
  assert.equal(parseHash('#discipline=climate', D).d, 'earth');
  assert.equal(parseHash('#d=nonsense', D).d, 'all');
  assert.equal(parseHash('#type=papers', D).type, 'paper');
  assert.equal(parseHash('#type=news', D).type, 'news');
  assert.equal(parseHash('#type=bogus', D).type, 'both');
  assert.equal(parseHash('#w=30d', D).w, '3d');
  assert.equal(parseHash('#sort=random', D).sort, 'tier');
  assert.equal(parseHash('#tab=sources', D).tab, 'sources');
  assert.equal(parseHash('#src=Nature!&q=quantum%20dots', D).src, 'nature');
  assert.equal(parseHash('', D, { d: 'chemistry' }).d, 'chemistry', 'a remembered discipline fills in');
  assert.equal(parseHash('#d=all', D, { d: 'chemistry' }).d, 'all', 'the link wins over the remembered discipline');
  assert.equal(toHash(DEFAULTS), '');
  const s = { ...DEFAULTS, d: 'biology', type: 'paper', w: '24h', src: 'cell', q: 'gene editing', sort: 'newest', tab: 'stories' };
  assert.equal(toHash(s), '#d=biology&type=paper&w=24h&src=cell&q=gene+editing&sort=newest');
  assert.deepEqual(parseHash(toHash(s), D), s);
});

test('view: filters and "Major journals first" ordering', () => {
  const now = Date.parse('2026-10-27T18:00:00Z');
  const outletOf = id => ({ prl: { id: 'physical-review-letters', name: 'Physical Review Letters' }, prx: { id: 'physical-review-x', name: 'Physical Review X' }, sciam: { id: 'scientific-american', name: 'Scientific American' } })[id] || null;
  const items = [
    { id: 'n', source: 'sciam', tier: 3, type: 'news', disciplines: ['space'], title: 'Rubin sees a new dwarf planet', summary: '', published: '2026-10-27T13:00:00.000Z' },
    { id: 'p2', source: 'prx', tier: 2, type: 'paper', disciplines: ['physics'], title: 'Twinned dynamical decoupling', summary: '', published: '2026-10-27T12:00:00.000Z' },
    { id: 'p1', source: 'prl', tier: 1, type: 'paper', disciplines: ['physics', 'space'], title: 'Gravitational waves from a quantum sensor', summary: '', published: '2026-10-27T11:00:00.000Z' },
    { id: 'old', source: 'prl', tier: 1, type: 'paper', disciplines: ['physics'], title: 'Quantum cyclotron', summary: '', published: '2026-10-22T11:00:00.000Z' },
  ];
  const ids = (st, o = {}) => filterItems(items, { ...DEFAULTS, ...st }, { now, outletOf, ...o }).map(i => i.id);
  assert.deepEqual(ids({}), ['n', 'p2', 'p1']);
  assert.deepEqual(ids({ w: '7d' }), ['n', 'p2', 'p1', 'old']);
  assert.deepEqual(ids({ d: 'space' }), ['n', 'p1']);
  assert.deepEqual(ids({ type: 'paper' }), ['p2', 'p1']);
  assert.deepEqual(ids({ src: 'physical-review-letters', w: '7d' }), ['p1', 'old']);
  assert.deepEqual(ids({ q: 'QUANTUM sensor' }), ['p1']);
  assert.deepEqual(ids({ q: 'scientific american' }), ['n'], 'search covers the outlet name');
  const inWindow = filterItems(items, DEFAULTS, { now, outletOf });
  assert.deepEqual(arrange(inWindow, 'tier')[0].items.map(i => i.id), ['p1', 'p2', 'n'], 'flagship first');
  assert.deepEqual(arrange(inWindow, 'newest')[0].items.map(i => i.id), ['n', 'p2', 'p1']);
  assert.deepEqual(arrange(items, 'tier').map(g => g.key), ['2026-10-27', '2026-10-22'], 'newest day first');
  assert.deepEqual(countByDiscipline(inWindow, DISCIPLINES), { all: 3, physics: 2, chemistry: 0, biology: 0, earth: 0, space: 2 });
});

// ---- Stored data -------------------------------------------------------------------------------------------------------
test('data: stories.json has the expected shape', () => {
  const generated = Date.parse(DATA.generated);
  assert.ok(Number.isFinite(generated) && DATA.generated === new Date(generated).toISOString(), 'generated is an ISO time');
  assert.equal(DATA.keepDays, 7);
  assert.deepEqual(DATA.disciplines.map(d => d.id), DISCIPLINE_IDS);
  assert.deepEqual(DATA.tiers, Object.fromEntries(Object.entries(TIERS)));
  assert.deepEqual(DATA.kinds, KINDS);
  assert.deepEqual(DATA.sources.map(s => s.id).sort(), SOURCES.map(s => s.id).sort(), 'one status per catalogued feed');
  for (const s of DATA.sources) {
    assert.ok(['ok', 'error'].includes(s.status), `${s.id} status`);
    if (s.status === 'error') assert.ok(s.error, `${s.id} error message`);
    assert.equal(s.outletId, outletId(s.outlet), `${s.id} outletId`);
    assert.ok(Number.isInteger(s.count) && Number.isInteger(s.stored) && s.stored >= 0, `${s.id} counts`);
  }
  assert.ok(DATA.counts.working >= Math.ceil(DATA.counts.feeds * MIN_WORKING_SHARE), `${DATA.counts.working} of ${DATA.counts.feeds} feeds working`);
  assert.ok(DATA.items.length >= 100 && DATA.items.length <= DATA.maxItems, `${DATA.items.length} items`);

  for (const i of DATA.items) {
    const s = SRC.get(i.source), where = `${i.id} ${i.title}`;
    assert.match(i.id, /^[0-9a-f]{12}$/, where);
    assert.ok(typeof i.title === 'string' && i.title.trim() && i.title.length <= 300, where);
    assert.ok(!isDroppedTitle(i.title), `dropped title kept: ${where}`);
    assert.match(i.url, /^https?:\/\/[^\s]+$/, where);
    assert.ok(s, `unknown source: ${where}`);
    // The story stands under the best of its sources (its own and the ones merged into it): where its link was swapped
    // to a free copy (free sources lead), it keeps the journal's tier and kind.
    const st = [s, ...(i.also || []).map(a => SRC.get(a)).filter(Boolean)].reduce((b, x) => (x.tier < b.tier || (x.tier === b.tier && x.kind === 'journal' && b.kind !== 'journal') ? x : b));
    assert.equal(i.kind, st.kind, where);
    assert.equal(i.tier, st.tier, where);
    assert.ok(['paper', 'news'].includes(i.type), where);
    if (st.kind === 'news') assert.equal(i.type, 'news', `science-desk item typed as paper: ${where}`);
    assert.deepEqual(i.disciplines, DISCIPLINE_IDS.filter(d => i.disciplines.includes(d)), `disciplines in canonical order, no repeats: ${where}`);
    for (const d of s.disciplines) assert.ok(i.disciplines.includes(d), `feed default ${d} missing: ${where}`);
    assert.equal(typeof i.summary, 'string', where);
    assert.ok(i.summary.length <= SUMMARY_MAX, `summary too long: ${where}`);
    if (i.doi !== undefined) assert.match(i.doi, /^10\.\d{4,9}\/\S+$/, where);
    if (i.also !== undefined) {
      assert.ok(Array.isArray(i.also) && i.also.length && new Set(i.also).size === i.also.length, where);
      for (const a of i.also) assert.ok(SRC.has(a) && a !== i.source, `also ${a}: ${where}`);
    }
  }
  const by = f => DATA.items.filter(f).length;
  assert.equal(DATA.counts.items, DATA.items.length);
  assert.equal(DATA.counts.papers, by(i => i.type === 'paper'));
  assert.equal(DATA.counts.news, by(i => i.type === 'news'));
  assert.equal(DATA.counts.general, by(i => !i.disciplines.length));
  for (const d of DISCIPLINE_IDS) {
    assert.equal(DATA.counts.disciplines[d], by(i => i.disciplines.includes(d)), d);
    assert.ok(DATA.counts.disciplines[d] > 0, `no items for ${d}`);
  }
  for (const s of SOURCES) assert.ok(by(i => i.source === s.id) <= (s.cap || DEFAULT_CAP), `${s.id} over its cap`);
});

test('data: no duplicate items', () => {
  const seen = { id: new Map(), doi: new Map(), url: new Map() };
  for (const i of DATA.items) {
    for (const [k, v] of [['id', i.id], ['doi', i.doi?.toLowerCase()], ['url', urlKey(i.url)]]) {
      if (!v) continue;
      assert.ok(!seen[k].has(v), `same ${k}: "${i.title}" and "${seen[k].get(v)}"`);
      seen[k].set(v, i.title);
    }
  }
  // Identical titles within three days of each other are merged by the build.
  const byTitle = new Map();
  for (const i of DATA.items) {
    const k = titleKey(i.title);
    if (k.length <= 12 || isLiveStub(i.title)) continue; // a live page's running headline names no story
    for (const t of byTitle.get(k) || []) assert.ok(Math.abs(t - Date.parse(i.published)) > 3 * DAY, `duplicate title: ${i.title}`);
    byTitle.set(k, [...(byTitle.get(k) || []), Date.parse(i.published)]);
  }
});

test('data: every item is dated inside the seven-day window', () => {
  const generated = Date.parse(DATA.generated), from = generated - DATA.keepDays * DAY, to = generated + 36 * 36e5;
  for (const i of DATA.items) {
    const t = Date.parse(i.published);
    assert.ok(Number.isFinite(t) && i.published === new Date(t).toISOString(), `published is ISO: ${i.title}`);
    assert.ok(t >= from && t <= to, `${i.published} outside ${new Date(from).toISOString()} … ${DATA.generated}: ${i.title}`);
  }
  const days = new Set(DATA.items.map(i => i.published.slice(0, 10)));
  assert.ok(days.size >= 3, 'items span several days');
  for (const s of DATA.sources) if (s.latest) assert.ok(Date.parse(s.latest) <= to, `${s.id} latest in the future`);
});

// ---- Page ----------------------------------------------------------------------------------------------------------------
test('page: deep link, papers/news toggle and the Sources tab at phone width', pageTest, async t => {
  const live = await fetch(`${BASE}/science/briefing/data/stories.json`).then(r => (r.ok ? r.json() : null)).catch(() => null);
  if (!live?.items) { t.skip(`Scientific Briefing is not deployed at ${BASE} (set JDPI_URL to test a local copy)`); return; }
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${BASE}/science/briefing/#d=astronomy&type=news&w=7d`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#chips button', { timeout: 20000 });
    assert.equal(await page.getAttribute('#chips [data-v="space"]', 'aria-pressed'), 'true', 'alias deep link selects Astronomy & Space');
    assert.equal(await page.getAttribute('#type [data-v="news"]', 'aria-pressed'), 'true');
    const badges = await page.$$eval('#list .entry .badge', els => els.map(e => e.textContent.trim()));
    assert.ok(badges.length && badges.every(b => b === 'News'), 'only news');
    assert.equal(await page.textContent('#toc-title'), 'Astronomy & Space · last 7 days');
    await page.click('#type [data-v="paper"]');
    assert.match(await page.evaluate(() => location.hash), /type=paper/);
    assert.ok((await page.$$eval('#list .entry .badge', els => els.map(e => e.textContent.trim()))).every(b => b === 'Paper'), 'only papers');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no horizontal scroll at 390px');
    await page.click('#tab-sources');
    assert.equal(await page.isHidden('#panel-stories'), true);
    assert.equal(await page.$$eval('#src-rows tr', rows => rows.length), live.sources.length, 'one row per feed');
    assert.match(await page.evaluate(() => location.hash), /tab=sources/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

/* ---- its summaries (integration/scripts/heads.mjs): stories.head.json, trends.json and history.json, written by the build with
   the store and committed with it; checked here too, so a refresh never commits one out of step. */
import { checkHeads as checkSummaries } from '../integration/scripts/heads.mjs';
import { readFileSync as readSummary } from 'node:fs';
test('its head, trends.json and history.json are in step with the store (integration/scripts/heads.mjs)', () => {
  assert.deepEqual(checkSummaries('science/briefing/data/stories.json'), [], 'run node integration/scripts/heads.mjs science/briefing/data/stories.json');
  const J = f => JSON.parse(readSummary(new URL('../' + f, import.meta.url), 'utf8'));
  const store = J('science/briefing/data/stories.json'), head = J('science/briefing/data/stories.head.json'), t = J('science/briefing/data/trends.json'), h = J('science/briefing/data/history.json');
  assert.equal(head.generated, store.generated); assert.equal(head.stories, store.items.length);
  assert.equal(t.generated, store.generated); assert.ok(['ok', 'short', 'week'].includes(t.status), t.status);
  assert.deepEqual(t.topics.map(x => x.id), store.disciplines.map(x => x.id));
  for (const x of t.topics) if (t.status !== 'ok') assert.equal(x.trend, null, 'no trend without enough history');
  for (const [d, v] of Object.entries(h.history.days)) assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isInteger(v.n) && typeof v.ok === 'boolean', d);
});

/* ---- Readable notation (design/prp-tex.js; the review of 12 November 2026: "one displayed headline exposes raw LaTeX").
   Journals and arXiv send mathematics as TeX; every briefing shows it in plain characters, and leaves a dollar amount
   alone. The cases are headlines and summaries the briefings' stores have carried. */
import '../design/prp-tex.js';
// What the store check below takes for notation left unread: a command, a ^{ or _{, or a "$…$" with no space in it,
// unless it is the text between two prices joined with no space ("$5/$6", "$5-$10", "US$1=$1.36", "$5-US$6": a number,
// perhaps a unit's letters, a joiner, perhaps a currency's letters, and the second price's number straight after its
// sign; a colon joins them too, "J$155:US$1", "US$1:HK$7.8"; and the sign-first "$US5-$US6", "$A1=$US0.65",
// "$A1.5-$2bn", "a $A5-$6 billion deal"; after "A" or "C" alone only with another currency's letters, a decimal, a unit
// or a word of money, as the reader keeps them). Before 4 December 2026 these were not excepted, and a story with such
// prices and TeX in one text would have stopped a refresh. A charge left unread ("a $3+$ ion", "Se$2-$") is found:
// mostly no number follows its closing sign, and where one does it is not excepted where the reader reads it: after an
// element's symbol, or a word standing for one ("Ln", "RE", "M"), whatever the text and whatever follows ("Cr$3+$2Eg",
// "N$3-$4 sites", "Mn$3.5+$3d", "M$3+$2E state", "O$2p-$3d"), unless the letters after its joiner repeat those before the
// sign ("MOP$5/MOP$6") or a currency's letters stand as a word before it ("US$1+$2 deal", "C$1+$2 deal"); and after any
// word before a shell or a term symbol with its script or a digit, "g" or "u" ("Q$3+$4f", "Q$2.5+$3d", "Q$3+$2Eg").
// After a currency's letters standing as a word the reader reads nothing, and the check still finds a charge there
// before a shell or a term symbol whose capital starts no price's unit (LEFT_UNITS: "C$3+$2E state" is found, "C$1+$2M"
// and "US$1+$2 deal" pass), as it did before.
// LEFT_ELEMENTS, LEFT_GENERIC and LEFT_CURRENCY are the reader's lists (design/prp-tex.js, ION, GENERIC and CURRENCY);
// a test below checks they are the same.
const LEFT_ELEMENTS = 'H|He|Li|Be|B|C|N|O|F|Ne|Na|Mg|Al|Si|P|S|Cl|Ar|K|Ca|Sc|Ti|V|Cr|Mn|Fe|Co|Ni|Cu|Zn|Ga|Ge|As|Se|Br|Kr|Rb|Sr|Y|Zr|Nb|Mo|Tc|Ru|Rh|Pd|Ag|Cd|In|Sn|Sb|Te|I|Xe|Cs|Ba|La|Ce|Pr|Nd|Pm|Sm|Eu|Gd|Tb|Dy|Ho|Er|Tm|Yb|Lu|Hf|Ta|W|Re|Os|Ir|Pt|Au|Hg|Tl|Pb|Bi|Po|At|Rn|Fr|Ra|Ac|Th|Pa|U|Np|Pu|Am|Cm|Bk|Cf|Es|Fm|Md|No|Lr|Rf|Db|Sg|Bh|Hs|Mt|Ds|Rg|Cn|Nh|Fl|Mc|Lv|Ts|Og';
const LEFT_GENERIC = 'Ln|RE|M|TM|An|X';
const LEFT_CURRENCY = 'US|A|AU|C|CA|HK|NZ|S|SG|NT|R|Mex';
const LEFT_UNITS = 'M|MM|MN|Mn|Mln|Mil|B|BN|Bn|Bln|Bil|K|T|TN|Tn|Tr|Trn|TRN';
const LEFT = new RegExp(String.raw`\\[A-Za-z]+|[\^_]\{|\$(?!(?!\d{1,2}(?:\.\d{1,2})?[+\-–—]\$(?:[1-7][spdf](?![A-Za-z])|\d[A-Z]\$[\^_{]|\d[A-Z][\dgu])|(?:(?<=(?:${LEFT_ELEMENTS})-?\$)(?<!(?<![A-Za-z])(?:${LEFT_CURRENCY})\$)|(?<=(?<![A-Za-z])(?:${LEFT_GENERIC})-?\$))(?!(?<=(?<![A-Za-z])([A-Za-z]+)\$)\d[\d.,]*[A-Za-z]{0,3}[-–—\/+=,:]\1\$)|(?<=(?<![A-Za-z])(?:${LEFT_CURRENCY})\$)\d{1,2}(?:\.\d{1,2})?[+\-–—]\$(?:[1-7][spdf]|\d(?!(?:${LEFT_UNITS})(?![A-Za-z\d]))[A-Z]))\d[\d.,]*[A-Za-z]{0,3}[-–—\/+=,:][A-Za-z]{0,4}\$\d|(?:US|AU|NZ|HK)\d[\d.,]*[A-Za-z]{0,3}[-–—\/+=,:]\$(?:US|A|AU|NZ|C|HK)?\d|(?:A|C)\d[\d.,]*[A-Za-z]{0,3}[-–—\/+=,:]\$(?:US|AU|NZ|HK)\d|(?:A|C)(?:\d+[.,]\d[\d.,]*[A-Za-z]{0,3}|\d[\d.,]*(?:m|bn|b|k|mn|tn))[-–—\/+=,:]\$\d|(?:A|C)\d[\d.,]*[A-Za-z]{0,3}[-–—\/+=,:]\$(?:\d+[.,]\d|\d[\d.,]*(?:(?:m|bn|b|k|mn|tn)(?![A-Za-z])|\s(?:billion|million|trillion|thousand|a share)(?![A-Za-z]))))[^$\s]{1,40}\$`);
test('notation: TeX in a headline or a summary is shown in plain characters, and prices are left alone', () => {
  const { plain } = globalThis.PRPTex;
  const cases = [
    ['Lower Limit on the Double-Alpha Decay of $^{224}\\mathrm{Ra}$', 'Lower Limit on the Double-Alpha Decay of ²²⁴Ra'],
    ['Theory for the Power Threshold of the $L\\text{−}H$ Transition in Tokamaks', 'Theory for the Power Threshold of the L−H Transition in Tokamaks'],
    ['Is the Large Uncertainty of ${δ}_{CP}$ Fundamentally Encoded in the Neutrino Quantum State?', 'Is the Large Uncertainty of δCP Fundamentally Encoded in the Neutrino Quantum State?'],
    ['Spin Relaxation of ${\\mathrm{Er}}^{3+}:{\\mathrm{CaWO}}_{4}$ at MilliKelvin Temperatures', 'Spin Relaxation of Er³⁺:CaWO₄ at MilliKelvin Temperatures'],
    ['intensities $(>300\\text{ }\\text{ }\\mathrm{GW}/{\\mathrm{cm}}^{2})$ in cavities', 'intensities (>300 GW/cm²) in cavities'],
    ['a spin-$1/2$ $J\\text{−}{Q}_{3}$ chain', 'a spin-1/2 J−Q₃ chain'],
    ['the effective mass ${m}^{*}$ of the gas', 'the effective mass m* of the gas'],
    ['double-$α$ decay, the $k$-means method and $\\frac{1}{2}\\hbar\\omega$', 'double-α decay, the k-means method and 1/2ħω'],
    // Wiley sends the plain form, then the same in TeX: the copy goes. A span cut short by the summary's ellipsis goes too.
    ['LiMn2O4${\\rm LiMn}_2{\\rm O}_4$ is of interest. Its Mn3+${\\rm Mn}^{3+}$/Mn4+${\\text{Mn}}^{4+}$ structure', 'LiMn2O4 is of interest. Its Mn3+/Mn4+ structure'],
    ['noble‐metal‐surface‐mediated Csp3${\\rm…', 'noble‐metal‐surface‐mediated Csp3…'],
    // 25 November 2026: a number in notation ("$9σ$", PRL 10.1103/hwwq-vj83; "$1+1$", PRL 10.1103/9b1c-bl53) and a Wiley
    // span with a space at its end (Angewandte 10.1002/anie.6258337) were left as they came, and the refresh stopped.
    ['Precise measurements of the metastable helium $(1\\mathrm{s})(2\\mathrm{s})\\text{ }{^{3}S}_{1}$ ionization energy have revealed a $9σ$ discrepancy with QED theory that persists in isotopic measurements, suggesting a leptophilic bosonic interaction as a possible explanation. A…',
      'Precise measurements of the metastable helium (1s)(2s) ³S₁ ionization energy have revealed a 9σ discrepancy with QED theory that persists in isotopic measurements, suggesting a leptophilic bosonic interaction as a possible explanation. A…'],
    ['We show that the conformal anomaly of a ($1+1$)-dimensional conformal field theory can be extracted directly from a ground-state wave-function overlap associated with a spatial conformal deformation. Focusing on the $q$-Möbius deformation, we derive an exact overlap formula…',
      'We show that the conformal anomaly of a (1+1)-dimensional conformal field theory can be extracted directly from a ground-state wave-function overlap associated with a spatial conformal deformation. Focusing on the q-Möbius deformation, we derive an exact overlap formula…'],
    ['A radiotherapy‐activated nano‐radiosensitizer (RT‐nRS) features a hydrated electron (eaq−${\\mathrm{e}}_{{\\mathrm{aq}}}^ - $)‐responsive N‐oxides surface, conferring antifouling properties and minimizing immune clearance during circulation, thereby enhancing tumor accumulation…',
      'A radiotherapy‐activated nano‐radiosensitizer (RT‐nRS) features a hydrated electron (eaq−)‐responsive N‐oxides surface, conferring antifouling properties and minimizing immune clearance during circulation, thereby enhancing tumor accumulation…'],
    // The helium summary cut at its "$9σ", as a summary's ellipsis can cut it: the number in notation stays.
    ['Precise measurements of the metastable helium $(1\\mathrm{s})(2\\mathrm{s})\\text{ }{^{3}S}_{1}$ ionization energy have revealed a $9σ…',
      'Precise measurements of the metastable helium (1s)(2s) ³S₁ ionization energy have revealed a 9σ…'],
    // 3 December 2026: shells of electrons written as three spans with dashes between ("$4f$–$3d$–$5p$", PRL
    // 10.1103/67gw-6643) were taken for prices, the dashes between them for the notation, and the refresh stopped. A
    // fraction standing alone ("$2/3$", PRL 10.1103/mrqx-4nlv) was shown with its dollar signs. The title is that
    // paper's, read by the older rule (the shell hangs on a word). The rest are made for the test: the summary cut
    // short as an ellipsis can cut it, shells joined other ways, and counts of dimensions.
    ['We uncover the microscopic mechanism underlying the antiparallel Nd-Fe coupling in the intermetallic $4f$–$3d$–$5p$ compound ${\\mathrm{Nd}}_{3}{\\mathrm{Fe}}_{3}{\\mathrm{Sb}}_{7}$ by means of high-field x-ray magnetic circular dichroism (XMCD) spectroscopy, complemented by…',
      'We uncover the microscopic mechanism underlying the antiparallel Nd-Fe coupling in the intermetallic 4f–3d–5p compound Nd₃Fe₃Sb₇ by means of high-field x-ray magnetic circular dichroism (XMCD) spectroscopy, complemented by…'],
    ['Sb-$5p$-Mediated Antiparallel Nd-Fe Coupling in $\\mathrm{N}{\\mathrm{d}}_{3}\\mathrm{F}{\\mathrm{e}}_{3}\\mathrm{S}{\\mathrm{b}}_{7}$', 'Sb-5p-Mediated Antiparallel Nd-Fe Coupling in Nd₃Fe₃Sb₇'],
    ['Hierarchical Lorentz Mirror Model: Normal Transport and a Universal $2/3$ Mean-Variance Law', 'Hierarchical Lorentz Mirror Model: Normal Transport and a Universal 2/3 Mean-Variance Law'],
    ['the antiparallel Nd-Fe coupling in the intermetallic $4f$–$3d…', 'the antiparallel Nd-Fe coupling in the intermetallic 4f–3d…'],
    ['Sb-$5p$-$3d…', 'Sb-5p-3d…'],
    ['a $2D$ lattice of $3d$ ions', 'a 2D lattice of 3d ions'],
    ['the $4f/5d$ and $1s2s$ states of a $2.5D$ stack', 'the 4f/5d and 1s2s states of a 2.5D stack'],
    // The second readers' checks of the rules (made for the test, not a story): TeX between two prices is read and the
    // prices kept; a root's index; an operator the source spaced.
    ['cost $5 and \\(\\alpha\\) then $6 later', 'cost $5 and α then $6 later'],
    ['$\\sqrt[3]{8}$ and $\\sqrt[n]{x}$', '∛8 and ⁿ√x'],
    ['$1.2 \\times 10^{5}$ and $1.2\\times10^{5}$', '1.2 × 10⁵ and 1.2×10⁵'],
  ];
  for (const [raw, want] of cases) assert.equal(plain(raw), want, raw);
  for (const price of ['Modified $450 3D printer builds living materials', 'Humain raises $667m for AI buildout, and $40bn more', 'Oil falls below $90 as Trump pulls back', 'costs $5 to $6 each', 'US$5 and US$6', 'No dollar at all', '',
    // Made for the test: a command between two prices, a lone dollar sign, and a currency's letters before the sign.
    'He paid $5 \\textbf{now} and $6 later', 'cost $5 for \\alpha particles, $6 for \\beta ones', 'a lone $ sign and \\alpha then $5', 'US$1=$1.36 Canadian', 'US$1+$2 deal', 'A$1=$0.65',
    // Made for the test, 4 December 2026. The older rules' guards, kept true: prices joined by a dash, a price with a
    // unit's letter, a price before a currency's letters, words between two prices.
    'between $5–$10 million', 'a $5-$10 fee', 'raised $3m–$5m', 'from $5-US$6 a share', 'worth $1.5bn-$2bn', 'paid $2/3 of the $9 price', 'a $3d printer for $4',
    // The guards of the fraction, the shell and the count of dimensions (the second reader's cases): two prices with a
    // stroke between; a currency's letters before the sign; a number after the closing sign; and a price cut short by
    // a summary's ellipsis, which keeps its sign whatever it ends in.
    'fares of $5/$6', 'US$4f$', 'US$2/3$', 'A$2D$', 'up $1/2$4 today', 'notes in $1s$5s', 'price $3p$4p',
    'Oil rose to $70/80…', 'deal at $1.5/2…', 'about $50/50…', 'He swapped the $5s…', 'printing more $5s…', 'shares at US$2/3…', 'HK$5s…', 'A$2D…', 'C$3d…', 'cost $5d…', 'a $9D…', 'on $1/2/2026…',
    'a valuation of $852…', 'received $12…',
    // The two fresh readers' cases: banknotes joined by a dash and cut short, where no span was read before the dash;
    // a unit's letter where a shell's would stand; a number after a span closed by "\)"; a number straight before the
    // opening sign.
    'Tips paid in $1s–$5s…', 'ATMs that dispense $1s-$2s...', 'swapped crisp $2s-$5s…', 'US$1s-$5s…', 'the 1s–$2s…', 'the $4f–$3d…',
    'a $5m$ deal', 'raised $8m$ more', 'a \\(2/3\\)4 more', 'a \\(2D\\)5 grid', 'CA$1,000$3p$', '$100$6D$'])
    assert.equal(plain(price), price, price);
  assert.equal(plain(null), '');
  // Whatever a store holds today, nothing a reader must decode is left: no command, no ^{ or _{, no $…$ around TeX.
  const left = LEFT;
  for (const f of ['science/briefing/data/stories.json', 'digital/briefing/data/stories.json', 'econ/briefing/data/stories.json'])
    for (const i of JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8')).items)
      for (const k of ['title', 'summary']) if (i[k] && /\$[^$]*[\\^_{]/.test(i[k])) assert.doesNotMatch(plain(i[k]), left, `${f} ${i.id} ${k}`);
});

/* The second readers' four faults of 4 December 2026, there before that morning's change (f423ab70) and mended that
   evening. All the texts are made for the test; a walk over every title and summary in the three stores, and over their
   committed versions, found none reading differently after the mend. */
test('notation: a currency\'s letters, prices joined by dashes and a price before \\(…\\) cut short keep their signs', () => {
  const { plain, hasTex } = globalThis.PRPTex;
  // (1) The letters of a currency the reader did not name lost the dollar signs, by the rule that reads "spin-$1/2$":
  // "CAD$5-CAD$6" read "CAD5-CAD6". (2) Three prices joined by dashes lost two signs: "$5-$10-$20" read "$5-10-20", as
  // the text between the second and third hung on the first one's dash. The text between two prices joined with no
  // space, with the second price's number straight after its sign, is never notation now, whatever letters stand
  // before it (the mend of the same evening: a first rule took any capitals for a currency's, and "U$4+$", "U$5f$",
  // "BN$2D$" and "Se$2-$" kept their signs).
  for (const price of ['from CAD$5-CAD$6 a share', 'fares of J$5/$6', 'TT$5-TT$6', 'USD$5/USD$6', 'Can$5-Can$6', 'EC$5/EC$6', 'Bds$5-Bds$6',
    'NT$5-NT$6', 'HK$5/HK$6', 'S$5-S$6', 'A$5/A$6', 'NZ$5-NZ$6', 'R$5/R$6', 'MX$5-MX$6', 'C$5-C$6', 'Mex$5-Mex$6', 'RD$5-RD$6', 'WS$5-WS$6',
    'Ch$5-Ch$6', 'Ar$5-Ar$6', 'Bz$5-Bz$6', 'BZ$5-BZ$6', 'Z$5-Z$6', 'AUD$5/AUD$6', 'SGD$5-SGD$6', 'MOP$5/MOP$6', 'from cad$5-cad$6', 'J$5-J$6',
    '(CAD$5-CAD$6)', 'CAD$5–CAD$6', 'CAD$5m-CAD$6m', 'CAD$5bn/CAD$6bn', 'from CAD$1.5-CAD$2', 'from CAD$5-$6', 'from J$5-$6-$7', 'TT$5/$6/$7',
    'J$1=$1.36', 'J$1=$0.006', 'TT$1=US$0.15', 'CAD$1=US$0.73', 'TT$1+$2 deal',
    '$5-$10-$20', 'tiers of $5-$10-$20 a month', '$5-$10-$20-$50', '$5m-$10m-$20m', '$5-$10–$20', '$5-$10/$20', '$5-$10—$20', '$5-$10,$20', '$5-$10-US$20',
    '$1.5-$2-$3', '$5k-$10k-$20k', '$5-$10+$20', '$5-$10-CAD$20', '$1,000-$2,000-$3,000']) {
    assert.equal(plain(price), price, price);
    assert.equal(hasTex(price), false, price);
  }
  const cases = [
    // (3) A price, then TeX in "\(…\)", in a summary cut short: the "$" was taken to open a span running to the
    // ellipsis, and all of it went. TeX never sets "\(" inside "$…$": the sign is a price's, and "\(…\)" is read alone.
    ['rose to $5 at \\(\\alpha\\)…', 'rose to $5 at α…'],
    ['cost $5 and \\(\\alpha\\) then…', 'cost $5 and α then…'],
    ['the $\\alpha$ decay costs $5 at \\(\\beta\\)…', 'the α decay costs $5 at β…'],
    ['Oil at $70/80 then \\(\\alpha\\)…', 'Oil at $70/80 then α…'],
    ['rose to $5 at \\(\\alpha…', 'rose to $5 at …'], // the span cut short goes, the price stays
    // With TeX outside the "\(…\)" spans, the span cut short goes as before: no raw TeX is shown.
    ['noble metal Csp3${\\rm Mn} \\(x\\)…', 'noble metal Csp3…'],
    ['rose to $5 at \\(\\alpha\\) and \\beta…', 'rose to …'],
    // Notation beside them, read as before: shells, a fraction, a symbol, a power, a number in notation, a span cut short.
    ['the $4f$–$3d$–$5p$ compound costs $5-$10-$20', 'the 4f–3d–5p compound costs $5-$10-$20'],
    ['a Universal $2/3$ law, fares of J$5/$6', 'a Universal 2/3 law, fares of J$5/$6'],
    ['spin-$1/2$ at CAD$5-CAD$6', 'spin-1/2 at CAD$5-CAD$6'],
    ['from $10^{-3}$ to $5-$10-$20', 'from 10⁻³ to $5-$10-$20'],
    ['a $9σ$ excess worth $5-$10-$20…', 'a 9σ excess worth $5-$10-$20…'],
    ['$\\alpha$', 'α'], ['$2/3$', '2/3'], ['$10^{-3}$', '10⁻³'], ['$4f$–$3d$–$5p$', '4f–3d–5p'],
    ['noble metal Csp3${\\rm…', 'noble metal Csp3…'],
    // A formula's capitals are no currency's, and a charge is no text between two prices: mostly no number follows its
    // sign, and where one does it is the ion's shell (the next test).
    ['H$2$O and CO$2$ at TT$5-TT$6', 'H2O and CO2 at TT$5-TT$6'],
    ['Fe$3$O$4$ and La$2$CuO$4$', 'Fe3O4 and La2CuO4'],
    ['the $1/2$-filled band of Er-$3+$', 'the 1/2-filled band of Er-3+'],
    // The mend's second reader's cases: charges, shells and counts of dimensions after an element's one-letter symbol
    // or a formula's capitals, and charges that end in a hyphen.
    ['the U$4+$ ion', 'the U4+ ion'], ['V$4+$ and V$5+$ sites', 'V4+ and V5+ sites'], ['O$2−$ ions', 'O2− ions'], ['N$3-$ anion', 'N3- anion'],
    ['U$5f$ electrons', 'U5f electrons'], ['Y$4d$ band', 'Y4d band'], ['U$5f$–$6d$ mixing', 'U5f–6d mixing'],
    ['BN$2D$ sheets', 'BN2D sheets'], ['the TMD$2D$ limit', 'the TMD2D limit'],
    ['Se$2-$ anions', 'Se2- anions'], ['Fe$3+$ and Se$2-$', 'Fe3+ and Se2-'], ['the Se$2-$/Te$2-$ ratio', 'the Se2-/Te2- ratio'],
  ];
  for (const [raw, want] of cases) assert.equal(plain(raw), want, raw);
  // (4) The store check (LEFT, in the test above) read two prices joined with no space as notation left unread, so a
  // text holding them and TeX as well would have stopped a refresh. It passes them now, and still finds what is left.
  for (const text of ['fares of $5/$6 at $\\alpha$', 'between $5–$10 at ${\\rm Mn}^{3+}$', 'US$1=$1.36 and $10^{-3}$', 'from $5-US$6 by $\\beta$',
    'from CAD$5-CAD$6 in $2/3$', 'tiers of $5-$10-$20 at $\\alpha$', 'raised $3m–$5m at $\\alpha$', 'the $1s–$5s at $\\alpha$', 'US$1+$2 at $\\alpha$',
    // Notation after an element's symbol and TeX in the same text: read, and the check passes, as before 4 December.
    'V$4+$ sites in ${\\rm VO}_2$', 'U$5f$ electrons in ${\\rm UTe}_2$', 'BN$2D$ sheets on ${\\rm MoS}_2$', 'the Se$2-$/Te$2-$ ratio in ${\\rm Bi}_2{\\rm Te}_3$'])
    assert.doesNotMatch(plain(text), LEFT, text);
  for (const left of ['a $9σ$ excess', 'a $2/3$ law', 'the $4f$ shell', 'a $1+1$ theory', 'the $α$ decay', 'an \\alpha decay', 'x^{2}', 'a $5-$10 fee and \\alpha',
    // A charge or a joiner left unread, with no number after the closing sign, is still found.
    'a $3+$ ion', 'the $2-$ anion', 'Se$2-$', 'U$4+$ sites', 'the $4f-$ edge', 'a $2/$ ratio', 'a $3+$ ion and x'])
    assert.match(left, LEFT, left);
});

/* The last reader's three findings of the same evening. All the texts are made for the test; the walk over the three
   stores and their committed versions found none reading differently from the reader before 4 December. */
test('notation: an ion\'s charge before its shell is read, colon rates and sign-first prices keep their signs, no lone sign before notation', () => {
  const { plain, hasTex } = globalThis.PRPTex;
  // (1) An ion's charge written straight before its electron shell or its term symbol was taken for the text between two
  // prices joined with no space (a number and a joiner, a number after the closing sign): the signs stayed, paired
  // wrongly, and raw TeX was shown ("Ce$3+4f^1$ state"). It reads as it did before 4 December.
  const ions = [
    ['Ce$3+$4f$^1$ state', 'Ce3+4f¹ state'], ['Fe$2+$3d$^6$ ion', 'Fe2+3d⁶ ion'], ['Sm$2+$4f$^6$', 'Sm2+4f⁶'], ['Mn$4+$3d$^3$', 'Mn4+3d³'],
    ['Eu$2+$4f$^7$5d$^0$', 'Eu2+4f⁷5d⁰'], ['Ce$3+$4f states', 'Ce3+4f states'], ['Fe$3+$/Fe$2+$3d', 'Fe3+/Fe2+3d'],
    ['Nd$3+$4I$_{9/2}$', 'Nd3+4I9/2'], ['the Gd$3+$4f$7$ shell', 'the Gd3+4f7 shell'], ['Mn$4+$3d$^3$ and $\\alpha$', 'Mn4+3d³ and α'],
    ['Ce$3+$4f$^1$ state in ${\\rm CeO}_2$', 'Ce3+4f¹ state in CeO₂'], ['the Ce$3+$ 4f$^1$ state', 'the Ce3+ 4f¹ state'],
  ];
  for (const [raw, want] of ions) assert.equal(plain(raw), want, raw);
  // Beside TeX the store check passes them; left unread, it finds them.
  for (const text of ['Ce$3+$4f$^1$ state in ${\\rm CeO}_2$', 'Ce$3+$4f states in ${\\rm CeO}_2$', 'Fe$3+$/Fe$2+$3d in ${\\rm Fe}_3{\\rm O}_4$',
    'Nd$3+$4I$_{9/2}$ in ${\\rm YAG}$'])
    assert.doesNotMatch(plain(text), LEFT, text);
  for (const left of ['Ce$3+4f^1$ state', 'Ce$3+$4f states', 'Fe3+/Fe$2+$3d', 'Sm$2+$4f ions'])
    assert.match(left, LEFT, left);
  // Price guards beside them: a second price's number followed by more digits, a unit's letters, a space or a stop.
  for (const price of ['TT$1+$2 deal', 'J$5-$6M', 'J$5-$6bn', 'J$5-$6 deal', 'from J$5-$6.', 'J$2-$3 deals', 'J$5-$10-$20', 'TT$1+$2m'])
    assert.equal(plain(price), price, price);
  // (2) A rate or a peg joined by a colon lost its signs ("at J155:US1"), and the store check took "$1:HK$" for notation
  // left unread; the sign-first forms of Australian and New Zealand writing lost theirs ("rose US5-US6").
  for (const price of ['at J$155:US$1', 'a CAD$1:US$0.73 rate', 'at TT$6.7:US$1', 'the US$1:HK$7.8 peg', 'J$5:$6',
    'rose $US5-$US6', 'the $A1=$US0.65 rate', 'from $NZ5-$NZ6', 'from $US5m-$US6m', 'from $NZ5-$6',
    'rose $US5 to $US6', 'the $A1 coin', 'a $NZ5 fee']) {
    assert.equal(plain(price), price, price);
    assert.equal(hasTex(price), false, price);
  }
  for (const text of ['the US$1:HK$7.8 peg and $\\alpha$', 'at J$155:US$1 by $\\beta$', 'a CAD$1:US$0.73 rate at ${\\rm Mn}^{3+}$',
    'rose $US5-$US6 at $\\alpha$', 'from $NZ5-$NZ6 and $10^{-3}$', 'the $A1=$US0.65 rate at $\\beta$']) {
    assert.doesNotMatch(plain(text), LEFT, text);
    assert.match(plain(text), /\$.*\$/, text);
  }
  // Notation guards beside them, read as before.
  for (const [raw, want] of [['$2/3$', '2/3'], ['the $A_1$ mode', 'the A₁ mode'], ['$S1$-$S2$', 'S1-S2'], ['the $US$ market', 'the US market'],
    ['Mn$3+$/Mn$4+$', 'Mn3+/Mn4+'], ['Se$2-$ anions', 'Se2- anions'], ['spin-$1/2$', 'spin-1/2']])
    assert.equal(plain(raw), want, raw);
  // (3) A lone sign before notation, then "\(…\)", in a summary cut short: the sign was shown ("a $9σ excess at α…").
  // The word stays and the sign goes when the word is notation and no price; a price keeps its sign.
  for (const [raw, want] of [['a $9σ excess at \\(\\alpha\\)…', 'a 9σ excess at α…'], ['a $9σ excess at \\(\\alpha\\)...', 'a 9σ excess at α...'],
    ['the $α and \\(β\\)…', 'the α and β…'], ['a $5.2σ, at \\(\\alpha\\)…', 'a 5.2σ, at α…'],
    ['rose to $5 at \\(\\alpha\\)…', 'rose to $5 at α…'], ['the $5s at \\(\\alpha\\)…', 'the $5s at α…'], ['Oil at $70/80 then \\(\\alpha\\)…', 'Oil at $70/80 then α…'],
    ['a $1=1.36 rate at \\(x\\)…', 'a $1=1.36 rate at x…'], ['a $1+1 deal at \\(x\\)…', 'a $1+1 deal at x…'], ['a $5, at \\(\\alpha\\)…', 'a $5, at α…']])
    assert.equal(plain(raw), want, raw);
});

/* A fresh reader's three findings of the same evening, each a reading that differed from the reader before 4 December.
   All the texts are made for the test; the walk over the three stores and their committed versions found none reading
   differently from that reader after the mend. */
test('notation: a charge with an en dash, or before a term symbol after an element, is read; symbols of a letter and a number lose their signs', () => {
  const { plain, hasTex } = globalThis.PRPTex;
  // (1) A charge written with an en or em dash before its shell kept its signs, paired wrongly ("Se$2–4p^6$ shell"): the
  // rule for an ion's charge took only "+" and "-".
  // (2) A charge after an element's symbol, before a term symbol written without a script ("Cr$3+$2E") or a shell joined
  // to a word ("Ce$3+$4fstate"), kept its signs.
  const ions = [
    ['Se$2–$4p$^6$ shell', 'Se2–4p⁶ shell'], ['O$2–$2p states', 'O2–2p states'], ['O$2—$2p$^6$', 'O2—2p⁶'], ['the O$2–$2p band', 'the O2–2p band'],
    ['Se$2–$4p$^6$ shell in ${\\rm ZnSe}$', 'Se2–4p⁶ shell in ZnSe'],
    ['Cr$3+$2E state', 'Cr3+2E state'], ['Er$3+$4I13/2 level', 'Er3+4I13/2 level'], ['Nd$3+$4F3/2 level', 'Nd3+4F3/2 level'],
    ['Mn$2+$6S state', 'Mn2+6S state'], ['Ce$3+$4fstate', 'Ce3+4fstate'], ['Nd$3+$4I state', 'Nd3+4I state'], ['Cr$3+$4T2 band', 'Cr3+4T2 band'],
    ['Eu$3+$5D0 line', 'Eu3+5D0 line'], ['the (Cr$3+$2E) level', 'the (Cr3+2E) level'], ['Cr$3–$2E level', 'Cr3–2E level'],
    ['Cr$3+$2E state in ${\\rm Al}_2{\\rm O}_3$', 'Cr3+2E state in Al₂O₃'], ['Ce$3+$4fstate in ${\\rm CeO}_2$', 'Ce3+4fstate in CeO₂'],
  ];
  for (const [raw, want] of ions) assert.equal(plain(raw), want, raw);
  // Beside TeX the store check passes them; left unread, it finds them.
  for (const text of ['Se$2–$4p$^6$ shell in ${\\rm ZnSe}$', 'O$2–$2p states in ${\\rm TiO}_2$', 'Cr$3+$2E state in ${\\rm Al}_2{\\rm O}_3$',
    'Mn$2+$6S state in ${\\rm MnO}$', 'Ce$3+$4fstate in ${\\rm CeO}_2$'])
    assert.doesNotMatch(plain(text), LEFT, text);
  for (const left of ['O$2–$2p states', 'Se$2—$4p shell', 'Cr$3+$2E state', 'Er$3+$4I13/2 level', 'Mn$2+$6S state', 'Ce$3+$4fstate', 'the (Cr$3+$2E) level'])
    assert.match(left, LEFT, left);
  // Price guards beside them: a currency's letters that are no element's ("J", "TT"), or are a currency's standing as a
  // word ("C$", "S$"), and a second number followed by a unit, a space or a stop. ("N$5-$6M", "N$1-$2T", "from N$5-$6 a
  // head", "B$5-$6bn" and "U$5-$6M", once here, lose their signs as they did before 4 December: after an element's symbol
  // the reader cannot tell them from a charge, "N$3-$2M state", "N$3-$4 sites". See the last test of the evening.)
  for (const price of ['TT$1+$2E', 'J$5-$6D', 'TT$5-$6E', 'J$5–$6M', 'J$5–$6 deal', 'J$5—$6bn', 'TT$1–$2E', '$5–$10–$20',
    'C$1-$2E', 'S$1-$2E', 'C$5-$6 deal']) {
    assert.equal(plain(price), price, price);
    assert.equal(hasTex(price), false, price);
  }
  for (const text of ['TT$1+$2E at $\\alpha$', 'J$5–$6M at ${\\rm Mn}^{3+}$', 'C$5-$6 deal and $10^{-3}$'])
    assert.doesNotMatch(plain(text), LEFT, text);
  // (3) A symbol of one letter and a number, joined by a dash to another and written with a sign before each ("the
  // $C2-$C3 bond"), was taken for the sign-first prices of Australian writing and kept its signs. With "A" or "C" alone
  // and a number on both sides the pair reads as it did before 4 December, and so does "from $A5-$A6": its signs go, as
  // they did, because the reader cannot tell it from "the $A1-$A2 split". (With a bare number on the second side,
  // "from $A5-$6", the signs stay: the next test.)
  for (const [raw, want] of [['the $C2-$C3 bond', 'the C2-C3 bond'], ['the $A1-$A2 split', 'the A1-A2 split'], ['the $A1g-$A2g modes', 'the A1g-A2g modes'],
    ['the $C2-$C3 bond and $\\alpha$', 'the C2-C3 bond and α'], ['$C2$-$C3$', 'C2-C3'], ['from $A5-$A6', 'from A5-A6']])
    assert.equal(plain(raw), want, raw);
  assert.match('the $C2-$C3 bond', LEFT);
  for (const price of ['the $A1=$US0.65 rate', '$NZ1=$A0.9', '$A1:$US0.65', 'rose $US5-$US6', '$HK5-$HK6', '$AU5-$AU6', 'from $NZ5-$6', '$US5–$US6']) {
    assert.equal(plain(price), price, price);
    assert.equal(hasTex(price), false, price);
  }
  for (const text of ['$NZ1=$A0.9 at $\\alpha$', '$A1:$US0.65 and ${\\rm Mn}^{3+}$'])
    assert.doesNotMatch(plain(text), LEFT, text);
});

/* A fourth reader's findings of the same evening, measured against the reader before that morning's change (f423ab70).
   All the texts are made for the test; "Ln", "RE" and "M" stand for any lanthanide, rare earth or metal. */
const ALL_ELEMENTS = 'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
test('notation: a charge after any element before its term symbol is read as before 4 December; sign-first ranges to a bare number keep their signs', () => {
  const { plain, hasTex } = globalThis.PRPTex;
  // (1) After an element's symbol, a charge before a term symbol with a small letter after its capital ("Cr$3+$2Eg") or
  // a capital the reader's list of term letters left out ("Cu$2+$2B1g", "Er$3+$2K15/2") kept its signs. After every
  // element but C and S (whose charges the reader never read: "C$" and "S$" are a currency's), it reads as before.
  for (const [raw, want] of [['Cr$3+$2Eg state', 'Cr3+2Eg state'], ['Ti$3+$2Eg', 'Ti3+2Eg'], ['Fe$2+$5Eg state', 'Fe2+5Eg state'],
    ['Cu$2+$2B1g state', 'Cu2+2B1g state'], ['Ni$3+$2B1g level', 'Ni3+2B1g level'], ['Er$3+$2K15/2 level', 'Er3+2K15/2 level'],
    ['Er-$3+$4I13/2 level', 'Er-3+4I13/2 level'], ['LaMn$3+$2Eg level', 'LaMn3+2Eg level'], ['LaMn$3+$2E level', 'LaMn3+2E level'],
    ['Al2O3:Cr$3+$2Eg', 'Al2O3:Cr3+2Eg'], ['Ho$3+$5K state', 'Ho3+5K state'], ['the Fe$3+$4 sites', 'the Fe3+4 sites'],
    ['YMn$3+$2E level', 'YMn3+2E level'], ['KTa$5+$4 sites', 'KTa5+4 sites'], ['HAr$1+$2P level', 'HAr1+2P level'],
    ['UO$2+$2E level', 'UO2+2E level'],
    ['N$3+$2Eg state', 'N3+2Eg state'], ['B$3+$2E state', 'B3+2E state'], ['U$4+$3H4 level', 'U4+3H4 level'], ['U$4+$5fstate', 'U4+5fstate'],
    ['Ar$1+$2P3/2 level', 'Ar1+2P3/2 level'], ['I$5+$1S0 state', 'I5+1S0 state'], ['B$5-$6E', 'B5-6E'], ['Ar$1-$2D', 'Ar1-2D'],
    ['U$3+$2L state', 'U3+2L state'], ['N$3+$2Kx level', 'N3+2Kx level'], // a unit's capital with a letter after it is no unit
    // After an element's symbol that is also a dollar's letters a charge is read whatever follows, as before ("N$5+$6M"
    // loses its signs too).
    ['N$3-$2pstate', 'N3-2pstate'], ['I$1-$2L state', 'I1-2L state'], ['N$3-$2Kx level', 'N3-2Kx level'],
    ['B$3+$4 sites', 'B3+4 sites'], ['U$3+$2K state', 'U3+2K state'], ['the N$3+$2T level', 'the N3+2T level'], ['Ar$1+$6Mn', 'Ar1+6Mn'],
    ['LaC$3+$4 sites', 'LaC3+4 sites'], ['SrS$2+$2M state', 'SrS2+2M state'], ['N$5+$6M', 'N5+6M'],
    ['Cr$3+$2Eg state in ${\\rm Al}_2{\\rm O}_3$', 'Cr3+2Eg state in Al₂O₃']])
    assert.equal(plain(raw), want, raw);
  for (const el of ALL_ELEMENTS.filter(e => e !== 'C' && e !== 'S'))
    for (const after of ['2Eg state', '2B1g state', '2K15/2 level', '4I13/2 level', '2E state', '3A2 level', '1S0', '4f$^1$ state', '4fstate', '5Eg'])
      assert.equal(plain(`the ${el}$3+$${after}`), `the ${el}3+${plain(after)}`, `${el}$3+$${after}`);
  // (2) A charge before a shell, or before a term symbol with its script or a digit, "g" or "u" after its capital, is
  // read after any word ("Ln", "RE" and "M" are no element's symbols), and after an element that is also a dollar's
  // letters.
  for (const [raw, want] of [['Ln$3+$4f$^7$', 'Ln3+4f⁷'], ['RE$3+$4f$^1$ state', 'RE3+4f¹ state'], ['M$2+$3d$^5$ ion', 'M2+3d⁵ ion'],
    ['Ln$3+$4I$_{15/2}$', 'Ln3+4I15/2'], ['M$3+$4T$_{2g}$ band', 'M3+4T2g band'],
    ['Ln$3+$4I15/2 level', 'Ln3+4I15/2 level'], ['M$3+$2Eg level', 'M3+2Eg level'], ['M$2+$5T2 state', 'M2+5T2 state'], ['RE$3+$2Au', 'RE3+2Au'],
    ['U$4+$5f$^2$', 'U4+5f²'], ['N$3-$2p$^6$', 'N3-2p⁶'], ['B$3+$1s$^2$', 'B3+1s²'], ['Ar$1+$3p$^5$', 'Ar1+3p⁵'], ['I$1-$5p$^6$', 'I1-5p⁶']])
    assert.equal(plain(raw), want, raw);
  for (const text of ['Ln$3+$4f$^7$ in ${\\rm LnF}_3$', 'M$3+$2Eg level in ${\\rm MO}_2$', 'U$4+$5f$^2$ in ${\\rm UO}_2$', 'N$3+$2Eg state in ${\\rm GaN}$',
    'Cr$3+$2Eg state in ${\\rm Al}_2{\\rm O}_3$', 'Cu$2+$2B1g state in ${\\rm CuO}$'])
    assert.doesNotMatch(plain(text), LEFT, text);
  // Price guards: a currency's letters standing as a word ("HK$1-$2T"), letters that are no element's before a term
  // letter with nothing after it ("TT$1+$2E") or a unit's letters after a shell's ("J$5-$6pa", a year). A dollar's
  // letters that are an element's symbol or end in one ("I$", "N$", "B$", "U$", "SI$", "MOP$", "GY$") lose their signs
  // before a bare number or a unit, as before 4 December: they end a formula the same way ("UO$2+$2E", "YMn$3+$2E"
  // above), and the last test of the evening shows the charges they cannot be told from.
  for (const price of ['HK$1-$2T', 'TT$1+$2E', 'J$5-$6D', 'J$5-$6pa', 'TT$1-$2sq ft']) {
    assert.equal(plain(price), price, price);
    assert.equal(hasTex(price), false, price);
  }
  for (const text of ['HK$1-$2T at $\\alpha$', 'J$5-$6pa and ${\\rm Mn}^{3+}$'])
    assert.doesNotMatch(plain(text), LEFT, text);
  // (3) A sign-first range whose second side is a bare number lost its signs ("a A5-6 billion deal"). They stay where
  // one side is plainly a price's (the last test of the evening). "from $A5-$A6" still reads "from A5-A6" (the test above).
  for (const price of ['a $A5-$6 billion deal', 'from $A1.5-$2bn', 'the $A5m-$6m fund', 'from $C5-$6 a share', '$C1=$0.73']) {
    assert.equal(plain(price), price, price);
    assert.equal(hasTex(price), false, price);
  }
  for (const text of ['a $A5-$6 billion deal at $\\alpha$', 'from $C5-$6 a share and ${\\rm Mn}^{3+}$'])
    assert.doesNotMatch(plain(text), LEFT, text);
  for (const [raw, want] of [['the $C2-$C3 bond', 'the C2-C3 bond'], ['from $A5-$A6', 'from A5-A6'], ['the $A1g-$A2g modes', 'the A1g-A2g modes']])
    assert.equal(plain(raw), want, raw);
  // (4) The store check passed "Cr$3+$2Eg state in Al₂O₃", a charge left unread beside TeX the reader had read. It finds a
  // charge left unread after every element, before a term symbol or a shell.
  for (const el of ALL_ELEMENTS)
    for (const after of ['2Eg state', '2E state', '2B1g state', '4I13/2 level', '4f states', '4fstate'])
      assert.match(`the ${el}$3+$${after} in Al₂O₃`, LEFT, `${el}$3+$${after}`);
  // After "C" and "S" standing as a word, a currency's letters, the reader reads no charge and the check takes a "+"
  // before a bare number or a unit for a price's, as it does after "US" ("C$1+$2 deal", "US$1+$2 deal").
  for (const el of ['B', 'C', 'N', 'S', 'U', 'Ar', 'I'])
    for (const after of ['4 sites', '2K state', '6Mn', '2T'])
      if (el === 'C' || el === 'S') assert.doesNotMatch(`the ${el}$1+$${after} in Al₂O₃`, LEFT, `${el}$1+$${after}`);
      else assert.match(`the ${el}$3+$${after} in Al₂O₃`, LEFT, `${el}$3+$${after}`);
  for (const formula of ['LaC', 'SrS'])
    for (const after of ['4 sites', '2K state', '6Mn', '2T'])
      assert.match(`the ${formula}$3+$${after} in Al₂O₃`, LEFT, `${formula}$3+$${after}`);
  for (const price of ['US$1+$2 deal at $\\alpha$', 'C$1+$2 deal at $\\alpha$', 'S$1+$2M at $\\alpha$'])
    assert.doesNotMatch(plain(price), LEFT, price);
  assert.match('Cr$3+$2Eg state in Al₂O₃', LEFT);
  assert.match('Ln$3+$4I15/2 level in LnF₃', LEFT);
  // (5) TeX never sets "\(" inside "$…$": a span from a price's sign over a "\(…\)" is no span. Before 4 December it
  // was read as one ("US5bn (α) US6bn"); kept from (1), the span from "TT$1+$2E" took the sign of "Mn$2+$" past it.
  for (const [raw, want] of [['US$5bn \\(\\alpha\\) US$6bn', 'US$5bn α US$6bn'],
    ['a US$5bn deal at \\(\\alpha\\) and a US$6bn one', 'a US$5bn deal at α and a US$6bn one'],
    ['TT$1+$2E at \\(\\alpha\\) and the Mn$2+$ ion', 'TT$1+$2E at α and the Mn2+ ion'],
    ['US$5bn \\(\\alpha\\) US$6bn and $10^{-3}$', 'US$5bn α US$6bn and 10⁻³']]) {
    assert.equal(plain(raw), want, raw);
    assert.doesNotMatch(plain(raw), LEFT, raw);
  }
});

/* A fifth reader's findings of the same evening, each an input the reader before that morning's change (f423ab70) read
   as notation and the mended reader left with its signs. All the texts are made for the test; "Ln", "RE", "M", "TM", "An"
   and "X" stand for any lanthanide, rare earth, metal, transition metal, actinide or halogen, and "Q" for any other
   symbol. */
test('notation: after an element\'s symbol a joined text is read as before 4 December; a charge with a decimal is a charge', () => {
  const { plain, hasTex } = globalThis.PRPTex;
  // (1) After an element's symbol, or a word standing for one, the text between the signs is read whatever it holds and
  // whatever follows: a charge with a decimal (a mixed valence), a charge before a term symbol with nothing, a prime or a
  // small letter after its capital, a charge with "-" before a bare number or a capital that is also a price's unit, or
  // shells joined by a dash. Before, each kept its signs as two prices joined with no space would.
  for (const [raw, want] of [['Fe$2.5+$3d$^{5.5}$', 'Fe2.5+3d5.5'], ['Mn$3.5+$3d states', 'Mn3.5+3d states'], ['Co$2.5+$3d', 'Co2.5+3d'],
    ['U$3.5+$5f$^2$', 'U3.5+5f²'], ['Mn$3.5+$3d states in ${\\rm LaMnO}_3$', 'Mn3.5+3d states in LaMnO₃'],
    ['M$3+$2E state', 'M3+2E state'], ['Ln$3+$4I state', 'Ln3+4I state'], ['RE$3+$2F state', 'RE3+2F state'], ['M$3+$2E′ state', 'M3+2E′ state'],
    ['Ln$3+$4fstate', 'Ln3+4fstate'], ['TM$2+$5E state', 'TM2+5E state'], ['An$4+$3H state', 'An4+3H state'], ['X$1-$2P state', 'X1-2P state'],
    ['the M-$3+$2E state', 'the M-3+2E state'], ['the Ln-$3+$4 sites', 'the Ln-3+4 sites'], ['the Fe-$3+$4 sites', 'the Fe-3+4 sites'],
    ['O$2p-$3d hybridization', 'O2p-3d hybridization'], ['Fe$3d-$4s mixing', 'Fe3d-4s mixing'], ['Mn$3d/$4s', 'Mn3d/4s'], ['La$1-x$2', 'La1-x2'],
    ['Fe$3d-O$2p', 'Fe3d-O2p'],
    ['N$3-$4 sites', 'N3-4 sites'], ['U$3-$2K state', 'U3-2K state'], ['I$1-$2T state', 'I1-2T state'], ['N$3-$2M state', 'N3-2M state'],
    ['LaB$3-$4 sites', 'LaB3-4 sites'], ['the B$3–$2B′ state', 'the B3–2B′ state'], ['Ar$1-$6Mn', 'Ar1-6Mn'],
    // The prices of the same shape lose their signs, as they did before 4 December: "N$" Namibia, "B$" Brunei, "I$" the
    // international dollar, "SI$" the Solomon Islands, "EC$" the Eastern Caribbean, "MOP$" Macau.
    ['N$5-$6M', 'N5-6M'], ['from N$5-$6 a head', 'from N5-6 a head'], ['GDP of I$5-$6T', 'GDP of I5-6T'], ['SI$5-$6', 'SI5-6'],
    ['B$1-$2Bn', 'B1-2Bn'], ['U$5-$6K', 'U5-6K'], ['B$5-$6bn', 'B5-6bn'], ['EC$2.7:US$1', 'EC2.7:US1'], ['MOP$5-$6', 'MOP5-6']])
    assert.equal(plain(raw), want, raw);
  for (const el of ALL_ELEMENTS) {
    const before = el === 'C' || el === 'S' ? `La${el}` : `the ${el}`; // "C$" and "S$" standing as a word are a currency's
    for (const charge of ['3+', '2-', '2.5+', '3–', '1—'])
      for (const after of ['2Eg state', '2E′ state', '4 sites', '2K state', '6M', '6Bn', '3d states', '2p-$3d$'])
        assert.equal(plain(`${before}$${charge}$${after}`), `${before}${charge}${plain(after)}`, `${before}$${charge}$${after}`);
  }
  for (const g of LEFT_GENERIC.split('|'))
    for (const after of ['2E state', '4I state', '2E′ state', '4fstate', '4 sites'])
      assert.equal(plain(`the ${g}$3+$${after}`), `the ${g}3+${after}`, `${g}$3+$${after}`);
  // A pair of prices in one currency whose letters are an element's symbol or end in one keeps its signs: the letters
  // after the joiner repeat those before the sign. So do the currencies' letters standing as a word.
  for (const price of ['MOP$5/MOP$6', 'Ar$5-Ar$6', 'WS$5-WS$6', 'EC$5/EC$6', 'N$5-N$6', 'B$5m-B$6m', 'GY$1.5-GY$2', 'HK$1-$2T', 'US$1+$2 deal',
    'C$5-$6 deal', 'S$1+$2M', 'TT$1+$2E', 'J$5-$6D', 'CAD$5-CAD$6']) {
    assert.equal(plain(price), price, price);
    assert.equal(hasTex(price), false, price);
  }
  // (2) After any other word a charge, with a decimal or not, is read before a shell with no letter after it, a term
  // symbol with its script, or a term symbol with a digit, "g" or "u" after its capital (SHELL_AFTER, each of its parts).
  for (const [raw, want] of [['Q$3+$4f$^7$', 'Q3+4f⁷'], ['Q$2.5+$3d$^5$', 'Q2.5+3d⁵'], ['Q$0.5-$2p$^6$', 'Q0.5-2p⁶'], ['REE$3+$4f states', 'REE3+4f states'],
    ['Q$3+$4I$_{15/2}$', 'Q3+4I15/2'], ['Q$3+$4T$^{2}$', 'Q3+4T²'], ['Q$3+$4I15/2 level', 'Q3+4I15/2 level'], ['Q$3+$2Eg level', 'Q3+2Eg level'],
    ['Q$3+$2Tu level', 'Q3+2Tu level'], ['Q$3.5+$2Eg', 'Q3.5+2Eg'], ['Q$2–$4p$^6$', 'Q2–4p⁶'], ['Q$2—$3d$^5$', 'Q2—3d⁵']])
    assert.equal(plain(raw), want, raw);
  // Beside them, prices after letters that are no element's keep their signs: a shell's two characters with a letter
  // after them ("TT$1-$2sq ft"), a term letter with nothing after it ("TT$1+$2E"), a shell's shape after a joined text
  // that is no charge ("J$5/$6d", sixpence), and letters that end in a word standing for an element but are no word of
  // their own ("MX$", Mexico).
  for (const price of ['TT$1-$2sq ft', 'J$5-$6pa', 'TT$1+$2E', 'TT$1.5+$2E', 'J$5/$6d', 'TT$100-$2p', 'MX$5-$6', 'MX$5-$6 a head'])
    assert.equal(plain(price), price, price);
  // (3) Sign-first, a symbol of "A" or "C" and a number joined to a bare number ("the $C2-$3 bond") reads as before;
  // a pair that is plainly a price's keeps its signs: a decimal, a unit, another currency's letters, or a word of money.
  for (const [raw, want] of [['the $C2-$3 bond', 'the C2-3 bond'], ['the $C1-$4 alkyl chain', 'the C1-4 alkyl chain'], ['the $C3=$4 bond', 'the C3=4 bond'],
    ['the $A1g-$2 split', 'the A1g-2 split'], ['$A2+$1', 'A2+1'], ['$A5–$6', 'A5–6'], ['from $A5-$A6', 'from A5-A6'], ['the $C3-$4bond', 'the C3-4bond']])
    assert.equal(plain(raw), want, raw);
  for (const price of ['a $A5-$6 billion deal', 'from $A1.5-$2bn', 'the $A5m-$6m fund', 'from $C5-$6 a share', '$C1=$0.73', 'a $A5-$6 million fund',
    '$A1,000-$2,000', 'from $C5-$6bn', 'the $A1=$US0.65 rate', 'from $NZ5-$6', 'from $A2.5-$3', 'the $C5bn-$6 plan']) {
    assert.equal(plain(price), price, price);
    assert.equal(hasTex(price), false, price);
  }
  // (4) The store check finds each of them left unread, beside TeX, and passes the prices.
  for (const left of ['Mn$3.5+$3d states in Al₂O₃', 'Fe$2.5+$3d in Al₂O₃', 'M$3+$2E state', 'Ln$3+$4fstate', 'the M-$3+$2E state', 'O$2p-$3d',
    'N$3-$4 sites', 'U$3-$2K state', 'LaB$3-$4 sites', 'N$5-$6M', 'Q$2.5+$3d', 'Q$3+$2Tu', 'the $C2-$3 bond', '$A5–$6', 'the $A1g-$2 split', '$A2+$1'])
    assert.match(left, LEFT, left);
  for (const el of ALL_ELEMENTS)
    for (const charge of ['3+', '2-', '2.5+', '3–'])
      for (const after of ['2Eg state', '2E′ state', '4 sites', '2K state', '6M', '3d states'])
        assert.match(`the ${el}-$${charge}$${after} in Al₂O₃`, LEFT, `${el}-$${charge}$${after}`);
  for (const g of LEFT_GENERIC.split('|')) assert.match(`the ${g}$3+$2E state in Al₂O₃`, LEFT, g);
  // After a currency's letters standing as a word the reader keeps a price before any unit, and the check passes it;
  // a capital that starts no unit is a term symbol's, and the check finds it.
  const units = ['M', 'MM', 'MN', 'Mn', 'Mln', 'Mil', 'B', 'BN', 'Bn', 'Bln', 'Bil', 'K', 'T', 'TN', 'Tn', 'Tr', 'Trn', 'TRN'];
  assert.equal(units.join('|'), LEFT_UNITS);
  for (const cur of ['C', 'S', 'US', 'HK'])
    for (const unit of units) {
      assert.equal(plain(`${cur}$1-$2${unit} at $\\alpha$`), `${cur}$1-$2${unit} at α`, `${cur}$1-$2${unit}`);
      assert.doesNotMatch(plain(`${cur}$1-$2${unit} at $\\alpha$`), LEFT, `${cur}$1-$2${unit}`);
      assert.match(`the ${cur}$3+$2E state and ${cur}$1-$2${unit}`, LEFT, `${cur}$3+$2E`);
    }
  for (const text of ['MOP$5/MOP$6 and $\\alpha$', 'Ar$5-Ar$6 at ${\\rm Mn}^{3+}$', 'US$1+$2 deal at $\\alpha$', 'C$5-$6 deal and $10^{-3}$',
    'a $A5-$6 billion deal at $\\alpha$', 'from $A1.5-$2bn and $10^{-3}$', 'the $A5m-$6m fund at $\\beta$', 'from $C5-$6 a share at $\\alpha$',
    '$C1=$0.73 and $\\alpha$', 'from $A2.5-$3 and $\\alpha$', 'the $C5bn-$6 plan at $\\beta$', 'TT$1-$2sq ft at $\\alpha$', 'N$5-$6M at $\\alpha$', 'the $C2-$3 bond at $\\alpha$', 'Mn$3.5+$3d states in ${\\rm LaMnO}_3$'])
    assert.doesNotMatch(plain(text), LEFT, text);
});

test('notation: the store check\'s lists of elements, symbols and currencies are the reader\'s', () => {
  const src = readFileSync(new URL('../design/prp-tex.js', import.meta.url), 'utf8');
  const list = name => new RegExp(String.raw`const ${name} = /[^\n]*?\(\?:([A-Za-z|]+)\)(?:-\?)?\$/u;`).exec(src)?.[1];
  assert.equal(list('ION'), LEFT_ELEMENTS);
  assert.equal(list('GENERIC'), LEFT_GENERIC);
  assert.equal(list('CURRENCY'), LEFT_CURRENCY);
  // The reader's hyphen ("Er-$3+$") is in both lists' patterns.
  assert.match(src, /const ION = \/\(\?:[A-Za-z|]+\)-\?\$\/u;/);
  assert.match(src, /const GENERIC = \/[^\n]*\(\?:[A-Za-z|]+\)-\?\$\/u;/);
  // The list holds every element's symbol, each once, and no symbol of GENERIC is an element's.
  const els = LEFT_ELEMENTS.split('|');
  assert.equal(new Set(els).size, els.length);
  assert.deepEqual([...els].sort(), [...ALL_ELEMENTS].sort());
  for (const g of LEFT_GENERIC.split('|')) assert.ok(!els.includes(g), g);
});

test('page: a headline and a summary sent in TeX read in plain characters (the store served with one)', pageTest, async t => {
  const live = await fetch(`${BASE}/science/briefing/data/stories.json`).then(r => (r.ok ? r.json() : null)).catch(() => null);
  if (!live?.items?.length) { t.skip(`Scientific Briefing is not deployed at ${BASE} (set JDPI_URL to test a local copy)`); return; }
  // The newest paper, given a title and a summary in TeX, served in place of the store.
  const pick = live.items.filter(i => i.type === 'paper').sort((a, b) => b.published.localeCompare(a.published))[0];
  Object.assign(pick, { title: 'Lower Limit on the Double-Alpha Decay of $^{224}\\mathrm{Ra}$', summary: 'The daughter nucleus is $^{216}\\mathrm{Po}$, in ${\\mathrm{Er}}^{3+}:{\\mathrm{CaWO}}_{4}$, costing $450.' });
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/science/briefing/data/stories.json*', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(live) }));
    await page.goto(`${BASE}/science/briefing/#type=paper&w=7d&sort=newest`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const entry = page.locator('#list .entry', { has: page.locator(`h4 a[href="${pick.url}"]`) });
    await entry.waitFor({ timeout: 20000 });
    // The newest paper may be at a source that is not free: its link then ends with the unseen comma and the access label.
    assert.equal((await entry.locator('h4 a').first().textContent()).replace(/(,\s*)?(Paywall|Sign-up)$/, '').trim(), 'Lower Limit on the Double-Alpha Decay of ²²⁴Ra');
    assert.equal(await entry.locator('.sum').textContent(), 'The daughter nucleus is ²¹⁶Po, in Er³⁺:CaWO₄, costing $450.');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

// A title's TeX is shown in plain characters, and a link from the search page carries the title as shown: the
// briefing's own search must find the story by it (17 November 2026: a strontium-87 paper could not be opened by its link).
test('search: a story whose title holds TeX is found by the title as the page shows it', async () => {
  const views = [await import('../science/briefing/view.js'), await import('../econ/briefing/view.js'), await import('../digital/briefing/view.js')];
  const item = { title: 'Spin-Resolved Microscopy of $^{87}\\mathrm{Sr}$ $\\mathrm{SU}(N)$ Fermi-Hubbard Systems', summary: 'A quantum gas microscope.' };
  const shown = globalThis.PRPTex.plain(item.title);
  assert.match(shown, /⁸⁷Sr SU\(N\)/);
  for (const v of views) {
    assert.ok(v.matchesQuery(item, shown), 'the title as shown');
    assert.ok(v.matchesQuery(item, '87Sr microscopy'), 'plain digits');
    assert.ok(v.matchesQuery(item, 'mathrm'), 'the raw text still matches');
    assert.ok(!v.matchesQuery(item, '88Sr'), 'a different isotope does not');
  }
});
