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
  const left = /\\[A-Za-z]+|[\^_]\{|\$[^$\s]{1,40}\$/;
  for (const f of ['science/briefing/data/stories.json', 'digital/briefing/data/stories.json', 'econ/briefing/data/stories.json'])
    for (const i of JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8')).items)
      for (const k of ['title', 'summary']) if (i[k] && /\$[^$]*[\\^_{]/.test(i[k])) assert.doesNotMatch(plain(i[k]), left, `${f} ${i.id} ${k}`);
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
