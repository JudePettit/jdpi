// Kino (Vitruvian Manager's documentary module): the script format, links into the suite, sources, the built data, the speech rules and
// the validator itself. The page tests run when JDPI_URL is set (e.g. JDPI_URL=http://localhost:8787), and never with
// PRP_PAGES=0 (the refresh workflows' check before they commit).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContext, validateAll, validateScript, checkLink, validCountry, HISTORICAL, BY_NAME, scriptFiles } from '../kino/scripts/validate.mjs';
import { CATEGORY_IDS, VISUAL_KINDS, flatScenes, shortCite } from '../kino/lib/format.js';
import { tokens, sentences, utterances, wordAt, spoken, speechRule, countSentences, speechWarnings } from '../kino/lib/text.js';
import { shellHash, shellUrl, readKinoHash, kinoHash, filmRoute } from '../kino/lib/links.js';
import '../design/prp-voice.js';
import { pageTest, launch, drawn, settled } from './tools/pages.mjs';
import { readKinoView, kinoViewHash, linkPlace, SHELL_URL } from '../kino/lib/links.js';
import { relatedPlaces, sceneEntities, tagTables, shardOf, CHIPS, PER_THING, MAP_COUNTRIES } from '../kino/lib/related.js';
import { sentenceRuns } from '../kino/lib/text.js';
import { existsSync, readdirSync } from 'node:fs';
import { shelfParagraphs, findQuote, quotedRuns, normalise } from '../bibliotheca/scripts/quotes.mjs';
import { wordCount } from '../kino/lib/text.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const ctx = loadContext();
const results = validateAll(ctx);
const docs = [...ctx.docs.values()];
const clone = o => JSON.parse(JSON.stringify(o));
// The shell's listener accepts only shell routes (shell.js, 'prp:navigate').
const SHELL_ROUTE = /^#\/[a-z-]+(\/[\w-]+){0,2}(\?at=[^#\s]*)?$/;

test('scripts: every documentary passes the validator', () => {
  assert.ok(results.length >= 2, 'at least the two exemplars');
  for (const r of results) assert.deepEqual(r.errors, [], `${r.id}: ${r.errors.join('; ')}`);
  for (const r of results) assert.deepEqual(r.warnings, [], `${r.id}: ${r.warnings.join('; ')}`);
});

test('scripts: the exemplars, and every kind of visual in use', () => {
  const ww2 = ctx.docs.get('ww2-europe'), wc = ctx.docs.get('winston-churchill');
  assert.equal(ww2?.category, 'wars');
  assert.equal(wc?.category, 'political-figures');
  // The war exemplar has fifteen since AC-10 added Africa's war (17 November 2026).
  for (const d of [ww2, wc]) { const n = flatScenes(d).length; assert.ok(n >= 10 && n <= (d === ww2 ? 15 : 14), `${d.id}: ${n} scenes`); }
  const kinds = new Set(docs.flatMap(d => flatScenes(d).map(s => s.visual.kind)));
  for (const k of VISUAL_KINDS) assert.ok(kinds.has(k), `no scene uses the ${k} visual`);
  for (const d of docs) assert.ok(CATEGORY_IDS.includes(d.category));
});

test('focus: every highlighted country is a valid ISO3 code the map can draw', () => {
  const iso = read('kino/data/iso.json'), atlasIds = new Set(Object.values(iso.codes));
  for (const d of docs) for (const s of flatScenes(d)) {
    const codes = [...(s.focus?.countries || []), ...(s.visual.groups || []).flatMap(g => g.countries)];
    for (const c of codes) {
      assert.match(c, /^[A-Z]{3}$/, `${d.id}/${s.id}: ${c}`);
      assert.ok(validCountry(c, ctx), `${d.id}/${s.id}: ${c} is not a known ISO3 code`);
      for (const k of HISTORICAL[c] || [c]) assert.ok(iso.codes[k] || iso.byName?.[k], `${d.id}/${s.id}: ${k} has no map shape in iso.json`);
    }
    for (const p of s.focus?.points || []) assert.ok(Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90 && p[2], `${d.id}/${s.id}: point ${p}`);
  }
  assert.ok(atlasIds.has('826') && atlasIds.has('616'), 'United Kingdom and Poland have their ISO numeric ids');
});

test('links: every scene link opens a real place in PRP, through the shell', () => {
  const targets = new Set();
  for (const d of docs) for (const s of flatScenes(d)) {
    if (!s.link) continue;
    assert.deepEqual(checkLink(s.link, ctx), [], `${d.id}/${s.id}`);
    if (s.link.suite !== 'kino') assert.match(shellHash(s.link), SHELL_ROUTE, `${d.id}/${s.id}: the shell would refuse ${shellHash(s.link)}`);
    targets.add(`${d.id} ${s.link.module}`);
  }
  // The war documentary follows War Focus (war "ww2") and Retrospective Battlefield; Churchill reaches four modules.
  const ww2 = flatScenes(ctx.docs.get('ww2-europe')).filter(s => s.link);
  assert.ok(ww2.filter(s => s.link.module === 'war-focus' && /#war=ww2&m=\d{4}-\d{2}$/.test(s.link.at)).length >= 5);
  assert.ok(ww2.some(s => s.link.module === 'battlefield-history' && /w=c139/.test(s.link.at)));
  assert.ok(new Set(flatScenes(ctx.docs.get('winston-churchill')).filter(s => s.link).map(s => s.link.suite)).size >= 3);
  // And the checks bite: a month outside the war, an unknown QID and a page that is not the module's are refused.
  assert.ok(checkLink({ label: 'x', suite: 'rs', module: 'war-focus', at: 'battlefield/focus/index.html#war=ww2&m=1946-01' }, ctx).length);
  assert.ok(checkLink({ label: 'x', suite: 'rs', module: 'encyclopedia', at: 'encyclopedia/index.html#Q1' }, ctx).length);
  assert.ok(checkLink({ label: 'x', suite: 'rs', module: 'war-focus', at: 'q/national.html#country=GBR' }, ctx).length);
  assert.ok(checkLink({ label: 'x', suite: 'rs', module: 'historical-calendar', at: 'q/calendar.html?period=history&month=1975-01' }, ctx).length);
  assert.ok(checkLink({ label: 'x', suite: 'rt', module: 'atlas', at: 'https://political-atlas.pages.dev/#BRA' }, ctx).length);
});

test('links: a scene link to a Learning lesson names that lesson by its title, and its address by the same title', () => {
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const titles = {};
  for (const course of ['economics', 'finance', 'politics']) titles[course] = readFileSync(join(ROOT, `fe/learning/${course}.md`), 'utf8').replace(/\r/g, '').split('\n').filter(l => l.startsWith('## ')).map(l => l.slice(3));
  let n = 0;
  for (const d of docs) for (const s of flatScenes(d)) {
    if (!/^learning/.test(s.link?.module || '')) continue;
    const at = new URLSearchParams(s.link.at.split('?')[1]), course = at.get('course'), lesson = at.get('lesson');
    if (!lesson) continue;
    const title = titles[course].find(t => slug(t) === lesson);
    assert.ok(title, `${d.id}/${s.id}: no lesson ${lesson} in ${course}`);
    assert.equal(s.link.label.replace(/^Learning · \w+: /, '').toLowerCase(), title.toLowerCase(), `${d.id}/${s.id}: the label names another lesson`);
    n++;
  }
  assert.ok(n >= 20, `${n} lesson links`);
  // The Cuban Missile Crisis links the politics course's crisis lesson, which gives six answers.
  const cuba = flatScenes(ctx.docs.get('cuban-missile-crisis')).find(s => s.id === 'lessons');
  assert.deepEqual([cuba.link.label, cuba.link.module, cuba.link.at], ['Learning · Politics: A crisis seen six ways', 'learning-politics', 'fe/learning.html?course=politics&lesson=a-crisis-seen-six-ways']);
  assert.ok(!docs.some(d => flatScenes(d).some(s => /five-ways/.test(s.link?.at || ''))), 'no link to the old title');
});

test('sources: scholarly works and Wikidata behind every documentary, cited scene by scene', () => {
  for (const d of docs) {
    const ids = new Set(d.sources.map(s => s.id));
    assert.ok(d.sources.filter(s => s.kind === 'book' || s.kind === 'article').length >= 4, `${d.id}: scholarly sources`);
    assert.ok(d.sources.some(s => s.kind === 'wikidata'), `${d.id}: Wikidata`);
    for (const s of d.sources) if (s.kind === 'book') assert.ok(s.author && s.title && s.year && s.publisher, `${d.id}: ${s.id}`);
    for (const s of flatScenes(d)) {
      assert.ok(s.cites?.length, `${d.id}/${s.id} cites no source`);
      for (const c of s.cites) assert.ok(ids.has(c), `${d.id}/${s.id}: ${c}`);
      if (s.visual.kind === 'chart' && /death|dead|killed|murder/i.test(s.visual.title + s.visual.data.map(r => r.label).join(' '))) {
        for (const r of s.visual.data) assert.ok(r.low <= r.high, `${d.id}/${s.id}: casualty figures as ranges`);
      }
    }
  }
  assert.equal(shortCite({ kind: 'book', author: 'David M. Glantz and Jonathan M. House', year: 1995 }), 'Glantz & House 1995');
  assert.equal(shortCite({ kind: 'web', publisher: 'Yad Vashem', title: 'x' }), 'Yad Vashem');
});

test('sources: short citations name the first author\'s family name, "A & B", or "A et al."', () => {
  const cite = (author, extra = {}) => shortCite({ kind: 'book', author, year: 1995, ...extra });
  // Natural order: the family name is the last word (with its particles, without Jr), and lists may use commas.
  assert.equal(cite('Antony Beevor'), 'Beevor 1995');
  assert.equal(cite('Charles Hirschman, Samuel Preston and Vu Manh Loi'), 'Hirschman et al. 1995');
  assert.equal(cite('Charles Hirschman, Samuel Preston, and Vu Manh Loi'), 'Hirschman et al. 1995');
  assert.equal(cite('Prashant Bharadwaj; Asim Khwaja; Atif Mian'), 'Bharadwaj et al. 1995');
  assert.equal(cite('Karl Marx & Friedrich Engels'), 'Marx & Engels 1995');
  assert.equal(cite('Wojciech Materski and Tomasz Szarota (eds)'), 'Materski & Szarota 1995');
  assert.equal(cite('Ian Kershaw et al.'), 'Kershaw et al. 1995');
  assert.equal(cite('Charles de Gaulle'), 'de Gaulle 1995');
  assert.equal(cite('Martin Luther King Jr.'), 'King 1995');
  // "Surname, Given", alone, in lists, and in the APA style.
  assert.equal(cite('Beevor, Antony'), 'Beevor 1995');
  assert.equal(cite('Garton Ash, Timothy'), 'Garton Ash 1995');
  assert.equal(cite('Glantz, David M. and Jonathan M. House'), 'Glantz & House 1995');
  assert.equal(cite('Glantz, David M., and House, Jonathan M.'), 'Glantz & House 1995');
  assert.equal(cite('Hirschman, Charles; Preston, Samuel; Vu, Manh Loi'), 'Hirschman et al. 1995');
  assert.equal(cite('Hirschman, C., Preston, S., & Vu, M. L.'), 'Hirschman et al. 1995');
  assert.equal(cite('King, Martin Luther, Jr.'), 'King 1995');
  // "cite" overrides the rule where it would be wrong (family name first, two-word surnames); "short" still works.
  assert.equal(cite('Shen Zhihua', { cite: 'Shen 2012' }), 'Shen 2012');
  assert.equal(cite('Timothy Garton Ash', { short: 'Garton Ash 1990' }), 'Garton Ash 1990');
  assert.equal(shortCite({ kind: 'wikidata', title: 'World War II (Q362)' }), 'Wikidata');
  // The scripts keep their authors' natural names.
  const src = (doc, id) => ctx.docs.get(doc).sources.find(s => s.id === id);
  assert.equal(src('korean-war', 'shen-2012').author, 'Shen Zhihua');
  assert.equal(shortCite(src('korean-war', 'shen-2012')), 'Shen 2012');
  assert.equal(shortCite(src('vietnam-war', 'hirschman-1995')), 'Hirschman et al. 1995');
  for (const d of docs) for (const s of d.sources) assert.match(shortCite(s), /\S/, `${d.id}: ${s.id} has a short citation`);
});

test('data: the catalogue, images and country codes match the scripts', () => {
  const index = read('kino/data/index.json'), media = read('kino/data/media.json');
  assert.deepEqual(index.categories.map(c => c.id), CATEGORY_IDS);
  assert.deepEqual(index.docs.map(d => d.id).sort(), docs.map(d => d.id).sort());
  for (const e of index.docs) {
    const d = ctx.docs.get(e.id);
    assert.equal(e.scenes, flatScenes(d).length, e.id);
    assert.equal(e.title, d.title);
    assert.equal(read(`kino/data/${e.path}`).id, e.id);
    for (const s of e.subjects) assert.match(s.qid, /^Q\d+$/);
  }
  for (const d of docs) for (const s of flatScenes(d).filter(x => x.visual.kind === 'portrait')) {
    const file = s.visual.file || media.qids[s.visual.qid], m = media.files[file];
    assert.ok(m, `${d.id}/${s.id}: no image resolved`);
    assert.match(m.src, /^https:\/\/[a-z.]*wikimedia\.org\//);
    assert.ok(m.licence && (m.artist || m.credit) && m.page, `${d.id}/${s.id}: credit and licence`);
  }
  for (const [cat, items] of Object.entries(index.plan)) { assert.ok(CATEGORY_IDS.includes(cat)); for (const p of items) if (p.qid) assert.match(p.qid, /^Q\d+$/); }
});

test('speech: a full stop with no space after it is "point" between digits and "dot" between letters', () => {
  assert.equal(speechRule('5.6 million'), '5 point 6 million');
  assert.equal(speechRule('0.73'), '0 point 7 3');
  assert.equal(speechRule('about .5'), 'about point 5');
  assert.equal(speechRule('jdpi.pages.dev'), 'jdpi dot pages dot dev');
  assert.equal(spoken('1939–1945'), '1939 to 1945');
  assert.equal(spoken('26–27'), '26 to 27');
  // Sentences end only where a full stop is followed by a space (or the end).
  assert.deepEqual(sentences('Poland lost between 5.6 and 5.8 million. The rows overlap.'), ['Poland lost between 5.6 and 5.8 million.', 'The rows overlap.']);
  assert.equal(countSentences('It cost 5.1 million lives. See jdpi.pages.dev for more.'), 2);
  const [u] = utterances('Between 5.6 and 5.8 million.');
  assert.equal(u.text, 'Between 5 point 6 and 5 point 8 million.');
  assert.equal(tokens('Between 5.6 and 5.8 million.')[wordAt(u, u.text.indexOf('point 8'))], '5.8');
  assert.ok(speechWarnings('The U.S. joined').length && speechWarnings('Mr. Churchill').length);
  for (const d of docs) for (const s of flatScenes(d)) assert.deepEqual(speechWarnings(s.narration), [], `${d.id}/${s.id}`);
});

// ---- The quotation rule (S0 of the scholar design, 16 November 2026; Jude's rule): a person's words appear in VM as a
// quotation only when they match a paragraph of a Bibliotheca book whose rights.eu is "pd" (bibliotheca/scripts/
// quotes.mjs). A scene whose source the shelf does not hold is VM's summary (kind "summary"): VM's words, shown under
// "VM's summary" and naming whose words or which document it summarises, never as the person's words.
test('quotations: every quote scene matches a paragraph of a book on the shelf that is public domain in the EU, from the edition it cites', () => {
  const paras = shelfParagraphs();
  assert.ok(paras.length > 10000, 'the shelf is read');
  const quotes = docs.flatMap(d => flatScenes(d).filter(s => s.visual.kind === 'quote').map(s => [d, s]));
  assert.ok(quotes.length >= 1);
  for (const [d, s] of quotes) {
    const hits = findQuote(s.visual.text, paras), src = d.sources.find(x => x.id === s.visual.cite);
    assert.ok(hits.length, `${d.id}/${s.id}: "${s.visual.text}" matches no paragraph of a book whose rights.eu is "pd": make it VM's summary (kind "summary")`);
    assert.ok(hits.some(h => h.url === src?.url), `${d.id}/${s.id}: the quotation's cite (${src?.url}) is not the edition it matches (${[...new Set(hits.map(h => h.url))].join(', ')})`);
  }
  // the rule itself: typography and note marks aside, the words and their order must be the book's
  assert.equal(findQuote('“Therefore, it is necessary to be a fox to discover the snares and a lion to terrify the wolves.”', paras)[0]?.slug, 'the-prince');
  assert.deepEqual(findQuote('It is necessary to be a fox to discover the snares and a lion to terrify the wolves.', paras), [], 'a capital the book does not have');
  assert.equal(findQuote('… it is necessary to be a fox … a lion to terrify the wolves.', paras)[0]?.slug, 'the-prince', 'an ellipsis leaves words out');
  assert.deepEqual(findQuote('… a lion to terrify the wolves … it is necessary to be a fox', paras), [], 'but keeps the order');
  assert.equal(findQuote('The history of all hitherto existing society is the history of class struggles.', paras)[0]?.slug, 'communist-manifesto', 'a note mark in the book is no difference');
  // The second reviewer (17 November 2026, X1): the words must be whole words, so a piece may not begin or end inside
  // one of the book's words ("t is necessary" in "it is necessary", "the wolve" in "the wolves").
  assert.deepEqual(findQuote('t is necessary to be a fox to discover the snares and a lion to terrify the wolves.', paras), [], 'a piece that begins inside a word');
  assert.deepEqual(findQuote('it is necessary to be a fox to discover the snares and a lion to terrify the wolve', paras), [], 'a piece that ends inside a word');
  assert.deepEqual(findQuote('t is necessary to be a fox … terrify the wolve', paras), [], 'nor any piece split at an ellipsis');
  assert.equal(findQuote('it is necessary to be a fox to discover the snares', paras)[0]?.slug, 'the-prince', 'whole words from inside a sentence still match');
  // (X6) U+2010 and U+2011 are hyphens: they read as the book's plain hyphen, never as a dash.
  assert.equal(normalise('self‐interest and non‑resistance'), 'self-interest and non-resistance');
  assert.notEqual(normalise('£2000‐that'), normalise('£2000—that'), 'a hyphen is not a dash');
  // a book whose EU rights are unconfirmed is not quoted, however exact the words
  const nv = JSON.parse(readFileSync(join(ROOT, 'bibliotheca/data/books/natural-value.json'), 'utf8'));
  assert.equal(nv.rights.eu, 'unconfirmed');
  const nvText = nv.chapters[2].paragraphs[0].text;
  assert.deepEqual(findQuote(nvText, paras), [], 'Natural Value (EU rights unconfirmed) is not a source of quotations');
  // the validator refuses a quotation the shelf does not hold, so kino-check refuses it at once
  const doc = clone(ctx.docs.get('adam-smith')), sc = doc.parts.flatMap(p => p.scenes).find(s => s.visual.kind === 'quote');
  sc.visual.text = 'Every individual necessarily labours to render the annual revenue of the society as great as he can, and so on.';
  assert.ok(validateScript(doc, ctx).errors.some(e => /the words match no paragraph of a Bibliotheca book that is public domain in the EU/.test(e)), 'the validator refuses it');
});

test('quotations: a summary is VM\'s words, naming whose words or which document it summarises, when, and its source; no narration quotes a person', () => {
  const summaries = docs.flatMap(d => flatScenes(d).filter(s => s.visual.kind === 'summary').map(s => [d, s]));
  assert.ok(summaries.length >= 24, `the scenes whose sources the shelf does not hold (${summaries.length})`);
  for (const [d, s] of summaries) {
    const v = s.visual, at = `${d.id}/${s.id}`;
    assert.ok(v.text && v.of && v.when && v.cite, `${at}: text, of, when, cite`);
    assert.ok(d.sources.some(x => x.id === v.cite && x.url), `${at}: the source summarised, with its address`);
    assert.ok(s.cites.includes(v.cite), `${at}: and cited by the scene`);
    assert.doesNotMatch(v.text, /["“”]/, `${at}: no quotation marks in VM's own words`);
    assert.ok(wordCount(v.text) <= 45, `${at}: short`);
  }
  // no narration, of any scene, puts a person's words in quotation marks unless the shelf holds them
  for (const d of docs) for (const s of flatScenes(d)) {
    for (const q of quotedRuns(s.narration, 6)) assert.ok(findQuote(q).length, `${d.id}/${s.id}: the narration quotes "${q}"`);
  }
  // The second reviewer (17 November 2026, X3): a quotation that runs across a line break is still a quotation; a
  // paragraph break ends any run, so an unclosed mark cannot pair with one in the next paragraph.
  assert.deepEqual(quotedRuns('“These invented words have no source\nand should never be passed as a quotation.”'), ['These invented words have no source\nand should never be passed as a quotation.']);
  assert.deepEqual(quotedRuns('He said "these six invented words are\r\nnot his" at the time.'), ['these six invented words are\r\nnot his']);
  assert.deepEqual(quotedRuns('An open "mark with six words or more here\n\nand "a close" in the next paragraph.'), []);
  // The second reader (16 November 2026): a film whose quotations became VM's summaries must not promise the people's own
  // words in its description (the catalogue and "About this documentary"), and a summary scene's narration must not
  // lead into a sentence of the person's that the card no longer shows.
  const PROMISE = /\bown words\b|\bwords of\b|\bin (?:his|her|their) (?:own )?words\b/i;
  const LEAD_IN = /(?:in a single sentence|in these words|in his words|in her words|wrote|said|declared|put it):?\s*$/i;
  const built = new Map(read('kino/data/index.json').docs.map(e => [e.id, e]));
  for (const d of docs) {
    const scenes = flatScenes(d);
    if (!scenes.some(s => s.visual.kind === 'summary') || scenes.some(s => s.visual.kind === 'quote')) continue;
    assert.doesNotMatch(d.summary, PROMISE, `${d.id}: its description promises the people's own words, which the film shows as VM's summaries`);
    if (built.has(d.id)) assert.doesNotMatch(built.get(d.id).summary, PROMISE, `${d.id}: the built catalogue (index.json) promises the people's own words`);
  }
  for (const [d, s] of summaries) {
    const last = sentences(s.narration).at(-1) || '';
    assert.doesNotMatch(last.replace(/[.]$/, ''), LEAD_IN, `${d.id}/${s.id}: the narration ("${last}") leads into the person's words, but the card is VM's summary`);
  }
  // the old quotations are gone: none of the scenes the shelf cannot back is a quotation any more
  for (const [film, scene] of [['cuban-missile-crisis', 'quarantine'], ['winston-churchill', 'may-1940'], ['partition-of-india', 'promise'], ['adam-smith', 'moral-sentiments'], ['karl-marx', 'materialism'], ['niccolo-machiavelli', 'readings']]) {
    assert.equal(flatScenes(ctx.docs.get(film)).find(s => s.id === scene)?.visual.kind, 'summary', `${film}/${scene}`);
  }
});

test('quotations: no quotation field anywhere in the site\'s data holds words the shelf does not', () => {
  // Every committed JSON file but the books themselves: any key named quote, quotes, quotation(s) or epigraph, and
  // the text of every Kino quote scene (above). Today there are none outside Kino; this keeps it so.
  const KEY = /"(?:quote|quotes|quotation|quotations|epigraph)"\s*:/;
  const skip = /^(?:node_modules|\.git|\.wrangler|bibliotheca[\\/]data[\\/]books|bibliotheca[\\/]scripts[\\/]cache|tests[\\/]tools)(?:[\\/]|$)/;
  const found = [];
  const walk = dir => {
    for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir ? join(dir, e.name) : e.name;
      if (skip.test(rel)) continue;
      if (e.isDirectory()) walk(rel);
      else if (e.name.endsWith('.json')) {
        const raw = readFileSync(join(ROOT, rel), 'utf8');
        if (!KEY.test(raw)) continue;
        const visit = (o, path) => {
          if (Array.isArray(o)) return o.forEach((x, i) => visit(x, `${path}[${i}]`));
          if (!o || typeof o !== 'object') return;
          for (const [k, v] of Object.entries(o)) {
            if (/^(quote|quotes|quotation|quotations|epigraph)$/.test(k)) for (const t of [v].flat()) found.push([`${rel} ${path}.${k}`, typeof t === 'string' ? t : t?.text]);
            visit(v, `${path}.${k}`);
          }
        };
        try { visit(JSON.parse(raw), ''); } catch { /* not JSON data */ }
      }
    }
  };
  walk('');
  for (const [where, text] of found) assert.ok(text && findQuote(text).length, `${where}: "${text}" is not a paragraph of a book on the shelf that is public domain in the EU`);
});

test('validator: refuses broken scripts and accepts a course with parts and a quiz', () => {
  const doc = clone(ctx.docs.get('ww2-europe'));
  const s = doc.scenes[2];
  s.narration = 'One sentence only.';
  s.focus.countries.push('XYZ');
  s.link.at = 'battlefield/focus/index.html#war=ww2&m=1950-01';
  doc.scenes.find(x => x.id === 'the-cost').visual.data[0] = { label: 'Soviet Union, all deaths', value: 26 };
  doc.scenes[1].cites = ['nobody-1999'];
  const { errors } = validateScript(doc, ctx);
  for (const want of [/2 to 5/, /XYZ/, /no month "1950-01"/, /range/, /nobody-1999/]) assert.ok(errors.some(e => want.test(e)), `expected ${want}: ${errors.join(' | ')}`);

  const wc = ctx.docs.get('winston-churchill'), scene = id => clone(wc.scenes.find(x => x.id === id));
  const course = {
    id: 'test-course', title: 'A test course', category: 'great-thinkers', subjects: [{ qid: 'Q9317', label: 'John Maynard Keynes' }], era: [1883, 1946],
    summary: 'A fixture.', minutes: 3, sources: wc.sources,
    parts: [{ id: 'one', title: 'Part one', scenes: [scene('opening'), scene('early-life')] }, { id: 'two', title: 'Part two', scenes: [scene('between-wars'), scene('munich')] }],
    quiz: [{ q: 'When did Britain return to gold?', options: ['1919', '1925', '1931'], answer: 1, explain: 'In the budget of April 1925.' }],
  };
  const r = validateScript(course, ctx);
  assert.deepEqual(r.errors, []);
  assert.equal(flatScenes(course).length, 4);
  assert.equal(flatScenes(course)[2].partTitle, 'Part two');
  assert.ok(validateScript({ ...course, quiz: [{ q: 'x', options: ['a'], answer: 3 }] }, ctx).errors.length);
});

test('links: shell routes and Kino deep links', () => {
  const link = { label: 'War Focus · September 1939', suite: 'rs', module: 'war-focus', at: 'battlefield/focus/index.html#war=ww2&m=1939-09' };
  assert.equal(shellHash(link), `#/rs/war-focus?at=${encodeURIComponent('https://jdpi.pages.dev/battlefield/focus/index.html#war=ww2&m=1939-09')}`);
  assert.match(shellHash(link, 'http://localhost:8787/'), SHELL_ROUTE);
  assert.match(shellUrl(link), /^https:\/\/jdpi\.pages\.dev\/#\/rs\/war-focus\?at=https%3A/);
  assert.equal(shellHash({ ...link, suite: 'rt', module: 'atlas', at: 'https://political-atlas.pages.dev/#GBR' }), `#/rt/atlas?at=${encodeURIComponent('https://political-atlas.pages.dev/#GBR')}`);
  assert.deepEqual(readKinoHash(kinoHash('ww2-europe', 'poland')), { doc: 'ww2-europe', s: 'poland' });
  assert.deepEqual(readKinoHash('#doc=winston-churchill&s=3'), { doc: 'winston-churchill', s: '3' });
  assert.equal(kinoHash(null), '');
  // The now-playing bar's "Back to film": the film at its scene, in the category page that plays it.
  const back = filmRoute('wars', 'korean-war', 'inchon', 'http://localhost:8787/');
  assert.match(back, SHELL_ROUTE);
  assert.equal(back, `#/kino/kino-wars?at=${encodeURIComponent('http://localhost:8787/kino/index.html?cat=wars#doc=korean-war&s=inchon')}`);
});

const BASE = (process.env.JDPI_URL || '').replace(/\/$/, '');
const PAGE = BASE ? pageTest : { skip: 'set JDPI_URL to test the page' };
test('page: catalogue, deep link, map, captions-only playback with highlighted words', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${BASE}/kino/index.html?cat=wars`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.kn-card[data-doc="ww2-europe"]', { timeout: 20000 });
    assert.match(await page.locator('#cat-title').innerText(), /Wars/);
    await page.goto(`${BASE}/kino/index.html?cat=wars#doc=ww2-europe&s=poland`, { waitUntil: 'domcontentloaded' });
    // The stage's map, not a catalogue card's preview map (those use the same classes and stay in the page, hidden).
    await page.waitForSelector('.kn-stage svg.kn-map path.c.t1', { timeout: 30000 });
    assert.equal(await page.locator('#badge').innerText(), `3 / ${flatScenes(ctx.docs.get('ww2-europe')).length}`);
    const scene = flatScenes(ctx.docs.get('ww2-europe'))[2];
    assert.equal(await page.locator('#cap-text .w').count(), tokens(scene.narration).length);
    assert.equal(await page.locator('svg.kn-map path.c[data-iso="POL"].t1').count(), 1);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => /s=west-1940/.test(location.hash));
    await captionsOnly(page); // no voice needed in the test browser
    await page.locator('#play').click();
    await page.waitForSelector('#cap-text .w.on', { timeout: 10000 });
    await page.keyboard.press('Space');
    assert.equal(await page.locator('#play').getAttribute('aria-label'), 'Play');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// The quotation rule on the stage: VM's summary never looks like a quotation (no blockquote, no opening mark, the sans),
// says it is VM's summary and what it summarises, and fits the stage at 1440 px and on a phone; a quotation the shelf
// holds is still drawn as one.
test('page: a summary scene is shown as VM\'s summary, not as the person\'s words, at 1440 px and at 390 px', PAGE, async () => {
  const browser = await launch();
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${BASE}/kino/index.html?cat=political-figures#doc=winston-churchill&s=may-1940`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.kn-layer.kn-v-summary .said', { timeout: 30000 });
      const card = page.locator('.kn-layer.kn-v-summary');
      assert.match(await card.locator('.kicker').innerText(), /^VM.S SUMMARY$/i);
      assert.equal(await card.locator('.said').innerText(), flatScenes(ctx.docs.get('winston-churchill')).find(s => s.id === 'may-1940').visual.text);
      assert.match(await card.locator('.of').innerText(), /^Summarising: Winston Churchill, House of Commons, 13 May 1940$/);
      assert.equal(await card.locator('blockquote').count(), 0, 'no blockquote');
      const look = await card.locator('.said').evaluate(el => ({ font: getComputedStyle(el).fontFamily, before: getComputedStyle(el, '::before').content }));
      assert.doesNotMatch(look.font, /Source Serif|Georgia|Times/i, 'the sans, not the quotation serif');
      assert.match(look.font, /Plex Sans/i);
      assert.ok(['none', 'normal'].includes(look.before), 'no opening quotation mark');
      // the card's text fits inside the stage
      const fit = await card.evaluate(el => { const r = el.getBoundingClientRect(), last = el.querySelector('.of').getBoundingClientRect(); return last.bottom <= r.bottom + 1 && el.scrollWidth <= el.clientWidth + 1; });
      assert.ok(fit, `the summary fits the stage at ${viewport.width} px`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll');
      assert.deepEqual(errors, []);
      await page.close();
    }
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${BASE}/kino/index.html?cat=great-thinkers#doc=niccolo-machiavelli&s=fox-and-lion`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.kn-layer.kn-v-quote blockquote', { timeout: 30000 });
    assert.match(await page.locator('.kn-layer.kn-v-quote blockquote').innerText(), /^… it is necessary to be a fox/);
  } finally { await browser.close(); }
});

test('page: inside the shell, a scene link moves the shell to that place', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    // Serve the registry with Kino's submodules live, as they will be once published.
    await page.route('**/registry.json', async route => {
      const reg = await (await route.fetch()).json();
      for (const m of reg.suites.find(s => s.id === 'kino')?.modules || []) { m.url ||= m.pendingUrl; m.status = 'live'; }
      await route.fulfill({ json: reg });
    });
    await page.goto(`${BASE}/#/kino/kino-wars`, { waitUntil: 'domcontentloaded' });
    const frame = await (await page.waitForSelector('#frames iframe.active', { timeout: 20000 })).contentFrame();
    await frame.waitForSelector('.kn-card[data-doc="ww2-europe"]', { timeout: 20000 });
    await frame.evaluate(() => { location.hash = '#doc=ww2-europe&s=poland'; });
    await frame.waitForSelector('[data-open-link]', { timeout: 20000 });
    await frame.locator('[data-open-link]').click();
    await page.waitForFunction(() => location.hash.startsWith('#/rs/war-focus?at='), null, { timeout: 10000 });
    assert.match(decodeURIComponent(await page.evaluate(() => location.hash)), /battlefield\/focus\/index\.html#war=ww2&m=1939-09/);
  } finally { await browser.close(); }
});

test('page: following along in the shell, the now-playing bar shows the film and controls it', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/registry.json', async route => {
      const reg = await (await route.fetch()).json();
      for (const m of reg.suites.find(s => s.id === 'kino')?.modules || []) { m.url ||= m.pendingUrl; m.status = 'live'; }
      await route.fulfill({ json: reg });
    });
    await page.goto(`${BASE}/#/kino/kino-wars`, { waitUntil: 'domcontentloaded' });
    const kino = await (await page.waitForSelector('#frames iframe[data-module="kino-wars"]', { timeout: 20000 })).contentFrame();
    await kino.waitForSelector('.kn-card[data-doc="korean-war"]', { timeout: 20000 });
    await kino.evaluate(() => { location.hash = '#doc=korean-war'; });
    await kino.waitForSelector('#cap-text .w', { timeout: 20000 });
    await captionsOnly(kino);
    const bar = page.locator('#np');
    assert.equal(await bar.isHidden(), true, 'no bar while nothing follows along');

    // Follow along: the shell opens the first scene's place and the bar takes over the captions and controls.
    await kino.click('#follow');
    await page.waitForFunction(() => location.hash.startsWith('#/rs/battlefield-history?at='), null, { timeout: 10000 });
    await bar.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await bar.getAttribute('aria-label'), 'Now playing in Kino');
    assert.equal((await page.locator('.np-head').innerText()).replace(/\s+/g, ' '), `Kino · The Korean War, 1950–1953 · 1/${flatScenes(ctx.docs.get('korean-war')).length}`);
    assert.equal(await page.locator('#np-cap').getAttribute('aria-live'), 'polite');
    await page.click('#np-play');
    await kino.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Pause', null, { timeout: 5000 });
    await page.waitForFunction(() => document.querySelector('#np-play').getAttribute('aria-label') === 'Pause');
    const first = flatScenes(ctx.docs.get('korean-war'))[0], caption = await page.locator('#np-cap').textContent();
    assert.ok(caption.length > 20 && sentences(first.narration).includes(caption), `the caption is the sentence being read: "${caption}"`);

    // Next, three times: the shell follows each scene's place, one frame per submodule, the bar keeps count.
    for (const [n, where] of [[2, '#/rs/encyclopedia?at='], [3, '#/rs/encyclopedia?at='], [4, '#/rs/war-focus?at=']]) {
      await page.click('#np-next');
      await page.waitForFunction(([n, where, count]) => location.hash.startsWith(where) && document.querySelector('#np-n').textContent === `${n}/${count}`, [n, where, flatScenes(ctx.docs.get('korean-war')).length], { timeout: 10000 });
    }
    assert.match(decodeURIComponent(await page.evaluate(() => location.hash)), /#war=korean-war&m=1950-06$/);
    const modules = await page.locator('#frames iframe').evaluateAll(fs => fs.map(f => f.dataset.module));
    assert.deepEqual([...modules].sort(), ['battlefield-history', 'encyclopedia', 'kino-wars', 'war-focus']);
    assert.equal(await kino.evaluate(() => document.querySelector('#badge').textContent), `4 / ${flatScenes(ctx.docs.get('korean-war')).length}`);

    // Moving the shell yourself while the film follows along pauses it (it would otherwise drag the shell back); the
    // bar stays, and its Play resumes the film. Kino's own moves (Next above) never pause it.
    await page.evaluate(() => { location.hash = '#/rs/battlefield-history'; }); // a submodule already open: no new frame
    await page.waitForFunction(() => document.querySelector('#np-play').getAttribute('aria-label') === 'Play', null, { timeout: 5000 });
    await kino.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Play', null, { timeout: 5000 });
    assert.equal(await bar.isVisible(), true, 'the bar stays while paused');
    await page.click('#np-play');
    await kino.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Pause', null, { timeout: 5000 });

    // Pause from the bar, then back to the film: Kino's frame shows at that scene and the bar goes.
    await page.click('#np-play');
    await kino.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Play', null, { timeout: 5000 });
    await page.click('#np-back');
    await page.waitForFunction(() => location.hash.startsWith('#/kino/kino-wars?at='), null, { timeout: 5000 });
    assert.match(decodeURIComponent(await page.evaluate(() => location.hash)), /kino\/index\.html\?cat=wars#doc=korean-war&s=invasion$/);
    // The address changes a moment before the shell switches frames, so wait for the switch rather than racing it.
    await page.waitForFunction(() => document.querySelector('#frames iframe.active')?.dataset.module === 'kino-wars', null, { timeout: 5000 });
    assert.equal(await bar.isHidden(), true, 'no bar over Kino itself');
    assert.equal(await page.locator('#frames iframe').count(), 4);

    // Leaving Kino shows the bar again; its Stop ends the film and closes the bar; switching Follow along off takes it away.
    await page.click('#nav a[data-route="rs/war-focus"]');
    await bar.waitFor({ state: 'visible', timeout: 5000 });
    await page.click('#np-stop');
    await bar.waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await kino.evaluate(() => document.querySelector('#play').getAttribute('aria-label')), 'Play', 'Stop leaves the film paused in Kino');
    await page.click('#nav a[data-route="kino/kino-wars"]');
    await kino.click('#play');
    await page.click('#nav a[data-route="rs/war-focus"]');
    await bar.waitFor({ state: 'visible', timeout: 5000 });
    await page.click('#nav a[data-route="kino/kino-wars"]');
    await kino.click('#follow');
    await page.click('#nav a[data-route="rs/war-focus"]');
    await page.waitForTimeout(600);
    assert.equal(await bar.isHidden(), true, 'no bar once Follow along is off');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// For the test browser, in every frame: a speech engine with one British voice, each utterance kept (window.__spoken) and
// "said" in 150 ms; and audio as iOS allows it, an element playing only from inside a tap (a click in this frame or in the
// shell) or once it has played inside one, each play() kept (window.__plays) with whether it came inside a tap.
const FAKE_SPEECH = () => {
  const voices = [{ name: 'Microsoft Ryan Online (Natural) - English (United Kingdom)', lang: 'en-GB' }], spoken = (window.__spoken = []);
  const synth = { speaking: false, pending: false, paused: false, current: null, getVoices: () => voices, addEventListener() {}, resume() {},
    speak(u) { spoken.push(u.text); this.current = u; this.speaking = true; setTimeout(() => { if (this.current !== u) return; this.current = null; this.speaking = false; u.onend?.(); }, 150); },
    cancel() { const u = this.current; this.current = null; this.speaking = false; u?.onerror?.({ error: 'interrupted' }); } };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
};
const IOS_AUDIO = () => {
  addEventListener('click', () => { window.__tap = true; }, true);
  addEventListener('click', () => { window.__tap = false; });
  const inTap = () => { try { return window.__tap === true || window.top.__tap === true; } catch { return false; } };
  const blessed = new WeakSet(), play = HTMLMediaElement.prototype.play;
  window.__plays = [];
  HTMLMediaElement.prototype.play = function () {
    const tap = inTap();
    window.__plays.push({ src: String(this.src).split(':')[0], tap });
    if (!tap && !blessed.has(this)) return Promise.reject(new DOMException('Not allowed before a tap', 'NotAllowedError'));
    blessed.add(this);
    return play.call(this);
  };
};
const ONLINE_ID = 'azure:en-GB-RyanNeural';

test('page: the now-playing bar\'s Play unlocks Kino\'s audio inside the tap, as iOS needs, so the online voice reads', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/registry.json', async route => {
      const reg = await (await route.fetch()).json();
      for (const m of reg.suites.find(s => s.id === 'kino')?.modules || []) { m.url ||= m.pendingUrl; m.status = 'live'; }
      await route.fulfill({ json: reg });
    });
    // The site's voice proxy, played by the test: set up, with one voice; each sentence a short silent clip.
    const said = [];
    await page.route('**/api/voice/v1/voices', route => route.fulfill({ json: { available: true, engine: 'azure', voices: [{ id: ONLINE_ID, name: 'Ryan', label: 'Ryan, British English', lang: 'en-GB' }] } }));
    await page.route('**/api/voice/v1/say', route => {
      said.push(route.request().postDataJSON().text);
      return route.fulfill({ status: 200, body: Buffer.from(globalThis.PRPVoice.silentWav(0.3)), headers: { 'content-type': 'audio/wav', 'x-prp-voice-duration': '0.3' } });
    });
    await page.addInitScript(FAKE_SPEECH);
    await page.addInitScript(IOS_AUDIO);
    await page.addInitScript(id => { try { localStorage.setItem('jdpi.doc.voice', JSON.stringify(id)); } catch { /* none */ } }, ONLINE_ID); // chosen in the settings
    await page.goto(`${BASE}/#/kino/kino-wars`, { waitUntil: 'domcontentloaded' });
    const kino = await (await page.waitForSelector('#frames iframe[data-module="kino-wars"]', { timeout: 20000 })).contentFrame();
    await kino.waitForSelector('.kn-card[data-doc="korean-war"]', { timeout: 20000 });
    await kino.evaluate(() => { location.hash = '#doc=korean-war'; });
    await kino.waitForSelector('#cap-text .w', { timeout: 20000 });
    await kino.click('#follow');
    await page.locator('#np').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await kino.evaluate(() => typeof window.prpKinoUnlock), 'function');

    // Play from the bar: Kino's audio first plays the silent clip inside the tap (the shell calls prpKinoUnlock before it
    // posts "play"), so the clips that follow, outside any tap, may play on that element; the device voice never reads.
    await page.click('#np-play');
    await kino.waitForFunction(() => window.__plays.filter(p => p.src === 'blob').length >= 2, null, { timeout: 15000 });
    const plays = await kino.evaluate(() => window.__plays);
    assert.deepEqual(plays[0], { src: 'data', tap: true }, 'unlocked inside the tap');
    assert.ok(plays.slice(1).every(p => p.src === 'blob' && !p.tap), JSON.stringify(plays));
    assert.ok(said.length >= 2, `${said.length} sentences asked for`);
    assert.deepEqual(await kino.evaluate(() => window.__spoken), [], 'the online voice read; the device voice never had to');

    // The hook failing never stands in the way of the bar's Play.
    await page.click('#np-play');
    await kino.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Play', null, { timeout: 5000 });
    await kino.evaluate(() => { window.prpKinoUnlock = () => { throw new Error('unlock failed'); }; });
    await page.click('#np-play');
    await kino.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Pause', null, { timeout: 5000 });
    await page.click('#np-play');
    await kino.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Play', null, { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: Follow pressed while Kino\'s page is still loading keeps the now-playing bar once the page has loaded, and Back to film keeps the film', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/registry.json', async route => {
      const reg = await (await route.fetch()).json();
      for (const m of reg.suites.find(s => s.id === 'kino')?.modules || []) { m.url ||= m.pendingUrl; m.status = 'live'; }
      await route.fulfill({ json: reg });
    });
    // The web fonts and the map's scripts are held until Follow has been pressed, so Kino's page has not finished loading
    // then (its load event waits for them): as on a runner where they come over the network more slowly than the site.
    let release;
    const held = new Promise(r => { release = r; });
    await page.route(/^https:\/\/(fonts\.gstatic\.com|cdn\.jsdelivr\.net)\//, async route => { await held; await route.fallback(); });
    await page.goto(`${BASE}/#/kino/kino-wars`, { waitUntil: 'domcontentloaded' });
    const frame = await page.waitForSelector('#frames iframe[data-module="kino-wars"]', { timeout: 20000 });
    const kino = await frame.contentFrame();
    await kino.waitForSelector('.kn-card[data-doc="korean-war"]', { timeout: 20000 });
    await kino.evaluate(() => { location.hash = '#doc=korean-war'; });
    await kino.waitForSelector('#cap-text .w', { timeout: 20000 });
    assert.notEqual(await kino.evaluate(() => document.readyState), 'complete', 'Kino\'s page is still loading');
    const loaded = frame.evaluate(f => new Promise(r => f.addEventListener('load', r, { once: true })));
    loaded.catch(() => { /* awaited below; a failure before then closes the browser, and its own message is the one to see */ });
    await kino.click('#follow');
    await page.waitForFunction(() => location.hash.startsWith('#/rs/battlefield-history?at='), null, { timeout: 10000 });
    await page.locator('#np').waitFor({ state: 'visible', timeout: 10000 });
    // Back to film, still loading: the shell moves Kino's page by its hash on the page's own address (kino/, where the
    // server put kino/index.html), so the film that was following along is the one shown, not the page loaded afresh.
    await kino.evaluate(() => { window.__sameDocument = true; });
    await page.click('#np-back');
    await page.waitForFunction(() => document.querySelector('#frames iframe.active')?.dataset.module === 'kino-wars', null, { timeout: 5000 });
    await kino.waitForFunction(() => /^#doc=korean-war&s=/.test(location.hash), null, { timeout: 5000 });
    assert.notEqual(await kino.evaluate(() => document.readyState), 'complete', 'Kino\'s page was still loading');
    assert.equal(await kino.evaluate(() => window.__sameDocument === true && document.querySelector('#follow').getAttribute('aria-pressed')), 'true', 'Back to film keeps the page and its Follow along');
    await page.evaluate(() => { location.hash = '#/rs/battlefield-history'; });
    await page.locator('#np').waitFor({ state: 'visible', timeout: 5000 });
    release();
    await loaded; // the shell's own listener on the frame ran first: it was added when the frame was made
    assert.equal(await page.locator('#np').isVisible(), true, 'the bar stays: the page that loaded is the one following along');
    assert.equal((await page.locator('.np-head').innerText()).replace(/\s+/g, ' '), `Kino · The Korean War, 1950–1953 · 1/${flatScenes(ctx.docs.get('korean-war')).length}`);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

/* ---------- Split view, full screen and Related screens (Jude, 29 October and 5 November 2026) ----------
   K1: "The video player should give you the option to replace the text shown in the documentaries and similar with the
   relevant content which is accessible from the 'Follow on PRP' button. There should also be a way to correctly scale the
   player screen for full screen on a desktop screen. This mode should also allow for full screen of both the documentary
   and the 'follow on PRP' content."
   K2: "During the Kino section there should be a collapsable toggle that allows you to switch between the PRP screens
   which has data tags related to the content being shown. This toggle can be hidden while watching or brought up
   displaying a few highlights and a 'See More' which causes a popout." */
const registry = read('registry.json');
const LOCAL = 'http://localhost:8787/';

test('links: Split view is in the address after the film and scene, read and written apart from them', () => {
  assert.deepEqual(readKinoView('#doc=ww2-europe&s=poland&split=1'), { split: true });
  assert.deepEqual(readKinoView('#doc=ww2-europe&s=poland'), { split: false });
  assert.deepEqual(readKinoView(''), { split: false });
  assert.equal(kinoViewHash('ww2-europe', 'poland', { split: true }), '#doc=ww2-europe&s=poland&split=1');
  assert.equal(kinoViewHash('ww2-europe', 'poland', { split: false }), kinoHash('ww2-europe', 'poland'));
  assert.equal(kinoViewHash('ww2-europe', 'poland'), '#doc=ww2-europe&s=poland');
  assert.equal(kinoViewHash(null, null, { split: true }), '');
  // The film's own keys read as before, with the new one beside them.
  assert.deepEqual(readKinoHash('#doc=ww2-europe&s=poland&split=1'), { doc: 'ww2-europe', s: 'poland' });
  assert.equal(kinoHash('ww2-europe', 'poland'), '#doc=ww2-europe&s=poland');
  assert.equal(filmRoute('wars', 'korean-war', 'inchon', LOCAL), `#/kino/kino-wars?at=${encodeURIComponent(`${LOCAL}kino/index.html?cat=wars#doc=korean-war&s=inchon`)}`);
  // A scene's link as a place for the pane: what to frame, what Open opens, and the shell route.
  const link = { label: 'War Focus · September 1939', suite: 'rs', module: 'war-focus', at: 'battlefield/focus/index.html#war=ww2&m=1939-09' };
  assert.deepEqual(linkPlace(link, LOCAL, { name: 'War Focus', code: 'RS' }), {
    module: 'war-focus', suite: 'rs', name: 'War Focus', label: 'September 1939', code: 'RS',
    page: `${LOCAL}battlefield/focus/index.html#war=ww2&m=1939-09`, href: shellUrl(link, LOCAL), hash: shellHash(link, LOCAL),
  });
  assert.match(linkPlace(link, LOCAL).hash, SHELL_ROUTE);
  assert.equal(linkPlace({ ...link, module: 'atlas', suite: 'rt', at: 'https://political-atlas.pages.dev/#GBR' }, LOCAL).page, 'https://political-atlas.pages.dev/#GBR');
});

test('related: the scene\'s place, then what the Master Index records for what it names, then the film\'s places nearest first', () => {
  const L = (module, at, label, suite = 'rs') => ({ label, suite, module, at });
  const scenes = [
    { link: L('war-focus', 'battlefield/focus/index.html#war=ww2&m=1939-09', 'War Focus · September 1939') },
    { link: L('encyclopedia', 'encyclopedia/index.html#Q1', 'Master Index · A'), visual: { kind: 'portrait', qid: 'Q2' } },
    { link: L('kino-political-figures', 'kino/index.html?cat=political-figures#doc=x', 'Kino · Another film', 'kino') },
    { visual: { kind: 'map' } },
    { link: L('war-focus', 'battlefield/focus/index.html#war=ww2&m=1940-05', 'War Focus · May 1940') },
    { link: L('encyclopedia', 'encyclopedia/index.html#Q1', 'Master Index · A again') },
  ];
  const m = (mod, u, c) => ({ m: mod, u, c });
  const entities = new Map([
    ['Q1', { label: 'A', mentions: [
      m('kino-wars', 'https://jdpi.pages.dev/kino/index.html?cat=wars#doc=ww2-europe', 'another film'),
      m('no-such-module', 'https://jdpi.pages.dev/x.html', 'unlisted'),
      m('war-focus', 'https://jdpi.pages.dev/q/national.html#country=GBR', 'off its own page'),
      m('war-focus', 'https://jdpi.pages.dev/battlefield/focus/index.html#war=ww2&m=1939-09', 'September 1939'),
      m('retrospective', 'https://hp-retrospective.pages.dev/#y=1940&c=200', 'r1'),
      m('battlefield-history', 'https://jdpi.pages.dev/battlefield/history/index.html#y=1939&w=c139', 'b1'),
      m('battlefield-history', 'https://jdpi.pages.dev/battlefield/history/index.html#y=1939&w=c139', 'b1 again'),
      m('kardashev', 'https://jdpi.pages.dev/kardashev/index.html#y=1900&p=britain', 'k1'),
      m('pestle', 'https://jdpi.pages.dev/q/national.html#country=GBR', 'a fifth place: over the four'),
    ] }],
    ['Q2', null], // its shard did not load (on the live site a missing file is a page, not JSON)
  ]);
  assert.deepEqual(sceneEntities(scenes[1], [{ qid: 'Q9' }]), { qids: ['Q1', 'Q2'], own: true });
  assert.deepEqual(sceneEntities(scenes[0], [{ qid: 'Q9' }, { qid: 'Q8' }]), { qids: ['Q9', 'Q8'], own: false }, 'no entry of its own: the film\'s subjects');
  assert.deepEqual(sceneEntities({ visual: { kind: 'portrait', qid: 'Q5' } }, []), { qids: ['Q5'], own: true });

  const r = relatedPlaces(scenes, 1, { subjects: [{ qid: 'Q9' }], entities, registry, shell: LOCAL });
  assert.deepEqual(r.map(x => [x.group, x.link.module, x.link.at.replace(LOCAL, ''), x.scene || null]), [
    ['scene', 'encyclopedia', 'encyclopedia/index.html#Q1', 2],
    ['tagged', 'war-focus', 'battlefield/focus/index.html#war=ww2&m=1939-09', null],
    ['tagged', 'retrospective', 'https://hp-retrospective.pages.dev/#y=1940&c=200', null],
    ['tagged', 'battlefield-history', 'battlefield/history/index.html#y=1939&w=c139', null],
    ['tagged', 'kardashev', 'kardashev/index.html#y=1900&p=britain', null],
    // The film's: scene 3 is another film, scene 1's place is already listed, scene 4 has none, scene 6's is scene 2's.
    ['film', 'war-focus', 'battlefield/focus/index.html#war=ww2&m=1940-05', 5],
  ]);
  assert.equal(r.filter(x => x.group === 'tagged').length, PER_THING, 'at most four for each thing');
  assert.equal(new Set(r.map(x => x.key)).size, r.length, 'each address once');
  assert.ok(r.every(x => x.link.suite === 'rs' && !/kino/.test(x.link.module)), 'no other film; suites from the registry');
  assert.equal(r[1].link.label, 'War Focus · September 1939', 'a tagged place is named by its submodule and the Master Index\'s caption');
  // Shards that did not load: the scene's place and the film's, nearest scene first (the next, the one before, …).
  const none = relatedPlaces(scenes, 4, { entities: new Map([['Q9', null]]), subjects: [{ qid: 'Q9' }], registry, shell: LOCAL });
  assert.deepEqual(none.map(x => [x.group, x.scene]), [['scene', 5], ['film', 6], ['film', 1]]);
  assert.deepEqual(relatedPlaces(scenes, 9, { registry }), [], 'no such scene');
  // Bibliotheca's reader, Augmented Books (a module of its own since November 2026, and never a film): a book the Master
  // Index records is a related screen, in Bibliotheca.
  const book = relatedPlaces([{ link: L('encyclopedia', 'encyclopedia/index.html#Q1399', 'Master Index · Machiavelli') }], 0, {
    entities: new Map([['Q1399', { label: 'Niccolò Machiavelli', mentions: [m('neo-classic', 'https://jdpi.pages.dev/bibliotheca/neo/index.html#book=the-prince&ch=7&p=c07-n05&t=Q1399', 'Named in The Prince'), m('kino-great-thinkers', 'https://jdpi.pages.dev/kino/index.html?cat=great-thinkers#doc=niccolo-machiavelli', 'the film')] }]]),
    registry, shell: LOCAL,
  });
  assert.deepEqual(book.map(x => [x.group, x.link.suite, x.link.module, x.name || null, x.place || null]), [['scene', 'rs', 'encyclopedia', null, null], ['tagged', 'bibliotheca', 'neo-classic', 'Augmented Books', 'Named in The Prince']]);
  assert.equal(book[1].link.at, `${LOCAL}bibliotheca/neo/index.html#book=the-prince&ch=7&p=c07-n05&t=Q1399`, 'pointed at this copy of the site');
  // A mention filed under the reader's old id (bibliotheca, Kino's until November 2026, now Augmented Books' alias) finds it too.
  const old = relatedPlaces([{}], 0, { entities: new Map([['Q1399', { label: 'Niccolò Machiavelli', mentions: [m('bibliotheca', 'https://jdpi.pages.dev/bibliotheca/neo/index.html#book=the-prince&ch=7&p=c07-n05&t=Q1399', 'Named in The Prince')] }]]), subjects: [{ qid: 'Q1399' }], registry, shell: LOCAL });
  assert.deepEqual(old.map(x => [x.link.suite, x.link.module]), [['bibliotheca', 'neo-classic']]);
  // A submodule whose name has a " · " of its own keeps it whole.
  assert.deepEqual([linkPlace({ label: "Learning · Politics · Politics: offensive realism", suite: 'rs', module: 'learning-politics', at: 'fe/learning.html?course=politics' }, LOCAL, { name: 'Learning · Politics' })].map(p => [p.name, p.label]), [['Learning · Politics', 'Politics: offensive realism']]);
});

test('related: every scene of every film has at least three related places, each a route the shell accepts', () => {
  const shards = new Map();
  const entity = q => {
    const n = shardOf(q), file = join(ROOT, 'lake/data/e', `${n}.json`);
    if (!shards.has(n)) { try { shards.set(n, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null); } catch { shards.set(n, null); } }
    return shards.get(n)?.[q] || null;
  };
  const listed = new Set(registry.suites.flatMap(s => s.modules.flatMap(m => [m.id, ...(m.aliases || [])])));
  const tables = tagTables(read('battlefield/focus/data/index.json'), read('national/data/brief.json'));
  let scenes = 0, own = 0, untagged = 0;
  for (const d of docs) {
    const all = flatScenes(d);
    all.forEach((s, i) => {
      const things = sceneEntities(s, d.subjects, tables), qids = things.qids;
      const r = relatedPlaces(all, i, { subjects: d.subjects, entities: new Map(qids.map(q => [q, entity(q)])), registry, shell: SHELL_URL, tables });
      scenes++;
      if (things.own) own++;
      if (!r.some(x => x.group === 'tagged')) untagged++;
      assert.ok(r.length >= CHIPS, `${d.id}/${s.id}: ${r.length} places`);
      if (s.link && s.link.suite !== 'kino') assert.equal(r[0].group, 'scene', `${d.id}/${s.id}: its own place first`);
      assert.equal(new Set(r.map(x => x.key)).size, r.length, `${d.id}/${s.id}: an address twice`);
      for (const x of r) {
        assert.match(shellHash(x.link), SHELL_ROUTE, `${d.id}/${s.id}: the shell would refuse ${x.link.at}`);
        assert.ok(listed.has(x.link.module), `${d.id}/${s.id}: ${x.link.module} is not in the registry`);
        assert.ok(!/^kino-/.test(x.link.module), `${d.id}/${s.id}: another film`);
      }
    });
  }
  assert.ok(scenes >= 200, `${scenes} scenes`);
  // K2, "data tags related to the content being shown": with the wars, the countries and the maps as tags, most scenes
  // are tagged by what they show (155 of 221 when this was written; 86 by the links and portraits alone), and few have
  // no tagged screen (31; 55 before).
  assert.ok(own / scenes >= 0.65, `${own} of ${scenes} scenes tagged by what they show`);
  assert.ok(untagged / scenes <= 0.18, `${untagged} of ${scenes} scenes with no tagged screen`);
});

test('related: a scene is tagged by the war or the country its link names and the countries on its map', () => {
  const tables = tagTables({ wars: [{ id: 'ww2', qid: 'Q362' }, { id: 'no-qid' }] }, { countries: [{ iso3: 'POL', qid: 'Q36' }, { iso3: 'DEU', qid: 'Q183' }, { iso3: 'FRA', qid: 'Q142' }, { iso3: 'GBR', qid: 'Q145' }, { iso3: 'ITA', qid: 'Q38' }, { iso3: 'XXX' }] });
  assert.deepEqual([...tables.wars], [['ww2', 'Q362']]);
  assert.equal(tables.countries.size, 5);
  assert.deepEqual(tagTables(null, undefined), { wars: new Map(), countries: new Map() }, 'a table that did not load');
  const war = { link: { label: 'War Focus · 1939', suite: 'rs', module: 'war-focus', at: 'battlefield/focus/index.html#war=ww2&m=1939-09' },
    visual: { kind: 'map', groups: [{ countries: ['POL', 'DEU'] }, { countries: ['DEU', 'FRA', 'GBR', 'ITA'] }] } };
  assert.deepEqual(sceneEntities(war, [{ qid: 'Q9' }], tables), { qids: ['Q362', 'Q36', 'Q183', 'Q142', 'Q145'], own: true },
    `the war, then the countries on the map in order, each once, at most ${MAP_COUNTRIES}`);
  assert.deepEqual(sceneEntities(war, [{ qid: 'Q9' }]), { qids: ['Q9'], own: false }, 'without the tables, as before');
  const atlas = { link: { label: 'Atlas · Poland', suite: 'rs', module: 'atlas', at: 'atlas/index.html#pol' }, focus: { countries: ['DEU'] } };
  assert.deepEqual(sceneEntities(atlas, [], tables).qids, ['Q36', 'Q183']);
  const pestle = { link: { label: 'PESTLE · France', suite: 'rs', module: 'pestle', at: 'q/national.html#country=FRA' } };
  assert.deepEqual(sceneEntities(pestle, [], tables).qids, ['Q142']);
  // What the Master Index records for the scene's war is a tagged place of the scene.
  const entities = new Map([['Q362', { label: 'Second World War', mentions: [{ m: 'kardashev', u: 'https://jdpi.pages.dev/kardashev/index.html#y=1940', c: '1940' }] }]]);
  const r = relatedPlaces([war], 0, { entities, registry, shell: SHELL_URL, tables });
  assert.deepEqual(r.map(x => [x.group, x.link.module, x.qid || null]), [['scene', 'war-focus', null], ['tagged', 'kardashev', 'Q362']]);
});

// The registry with Kino's submodules live, as they will be once published (the shell tests above do the same).
const kinoLive = page => page.route('**/registry.json', async route => {
  const reg = await (await route.fetch()).json();
  for (const m of reg.suites.find(s => s.id === 'kino')?.modules || []) { m.url ||= m.pendingUrl; m.status = 'live'; }
  await route.fulfill({ json: reg });
});
const CAPTIONS_ONLY = speed => { try { localStorage.setItem('prp.kino.voice', 'false'); if (speed) localStorage.setItem('prp.kino.speed', String(speed)); } catch { /* none */ } };
async function openFilm(page, cat, hash) {
  await page.goto(`${BASE}/kino/index.html?cat=${cat}${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#cap-text .w', { timeout: 30000 });
}
// The player settles its Voice button 1.6 s after it wires its controls (kino.js, wire): in a browser with no voice,
// and none online, it turns the voice off itself and switches the button off, as on GitHub's Linux runner. Until then
// the button's state can change under a test, and a press on a button just switched off waits 30 s and fails. So a test
// that reads the button or presses it waits first for the page's mark that the step is done, #voice[data-voices]
// (device, online or none); the limit covers the 1.6 s and the 5 s the page gives the online voices to answer.
async function voiceStep(where) {
  return (await where.waitForSelector('#voice[data-voices]', { state: 'attached', timeout: 15000 })).getAttribute('data-voices');
}
// Captions only, whatever voices the browser has: Voice is pressed if it is on and can be pressed.
async function captionsOnly(where) {
  await voiceStep(where);
  if (await where.evaluate(() => { const b = document.querySelector('#voice'); return b.getAttribute('aria-pressed') === 'true' && !b.disabled; })) await where.click('#voice');
}
// A pointer press on a control that lies under the Split pane (the strip and the controls, side by side) waits for this
// first. A film opened on its own gets its return bar some seconds after loading (design/prp-bar.js: the load event,
// 800 ms, then an idle moment of up to 3 s), in the page's flow, so the bar moves the player 37 px down. The pane's
// frame ends just above the strip and the controls, so a press aimed before the bar came and made after it lands where
// the frame now is, inside the frame: the page never has the press, and Playwright reports no miss, because it checks
// its target in the page it presses and the frame took the press. Shown on 29 November 2026 with a 37 px block put in
// between Playwright's check and its press; it is how one full-screen press was lost on 27 November. A press elsewhere
// on the page needs no such wait: its old place holds another part of the same page, and Playwright sees the miss and
// presses again.
const barIn = page => settled(page);
const rect = (where, sel) => where.locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; });
const sideFrame = async (where, module) => (await where.waitForSelector(`#side iframe[data-module="${module}"]:not([hidden])`, { timeout: 20000 })).contentFrame();
const shownWords = where => where.locator('#cap-text .w').evaluateAll(ws => ws.filter(w => getComputedStyle(w).display !== 'none').map(w => w.textContent).join(' '));
const frameHash = (page, module) => page.evaluate(m => document.querySelector(`#side iframe[data-module="${m}"]`)?.contentWindow.location.hash, module);

test('page: Split view shows each scene\'s place beside the film in place of the text, and Follow stays as it was', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openFilm(page, 'wars', '#doc=ww2-europe&s=poland');
    assert.equal(await page.locator('#controls #split').count(), 1, 'an option in the player\'s controls');
    assert.equal(await page.locator('#split').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#side').isHidden(), true, 'off until the viewer turns it on');
    await page.keyboard.press('v');
    // The scene's own place, the page Follow would open, framed as an embedded page.
    const wf = await sideFrame(page, 'war-focus');
    assert.match(await page.locator('#side iframe[data-module="war-focus"]').getAttribute('src'), /battlefield\/focus\/index\.html#war=ww2&m=1939-09$/);
    await wf.waitForSelector('html.prp-embedded', { timeout: 20000 });
    assert.equal(await wf.evaluate(() => window.name), 'prp-side');
    assert.match(await page.locator('#side .prp-side-head').innerText(), /War Focus\s*·\s*September 1939/);
    // The text gives way to the sentence being read; #cap-text still holds every word.
    const scene = flatScenes(ctx.docs.get('ww2-europe'))[2];
    assert.equal(await page.locator('#cap-text .w').count(), tokens(scene.narration).length);
    assert.equal(await shownWords(page), sentences(scene.narration)[0]);
    assert.equal(await page.locator('#follow').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#split').getAttribute('aria-pressed'), 'true');
    assert.match(await page.evaluate(() => location.hash), /^#doc=ww2-europe&s=poland&split=1$/);

    // The next scene moves the pane. A place on the same page moves by hash: the page is not loaded again.
    await wf.evaluate(() => { window.__kept = true; });
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('#side iframe[data-module="war-focus"]').contentWindow.location.hash === '#war=ww2&m=1940-05');
    assert.equal(await wf.evaluate(() => window.__kept), true, 'moved by hash, not reloaded');
    assert.match(await page.evaluate(() => location.hash), /s=west-1940&split=1$/);
    // A place in another submodule gets its own frame; going back to the first shows it, still not reloaded.
    await page.evaluate(() => { location.hash = '#doc=ww2-europe&s=road-to-war'; });
    await sideFrame(page, 'encyclopedia');
    assert.equal(await page.locator('#side iframe[data-module="war-focus"]').isHidden(), true);
    assert.match(await page.evaluate(() => location.hash), /s=road-to-war&split=1$/, 'a later address in the film never turns it off');
    await page.evaluate(() => { location.hash = '#doc=ww2-europe&s=barbarossa'; });
    await sideFrame(page, 'war-focus');
    await page.waitForFunction(() => document.querySelector('#side iframe[data-module="war-focus"]').contentWindow.location.hash === '#war=ww2&m=1941-06');
    assert.equal(await wf.evaluate(() => window.__kept), true);
    assert.equal(await page.locator('#side iframe').count(), 2, 'one frame for each submodule');

    // Side by side, the pane and the stage keep their size through scenes whose captions differ in length.
    const sizes = [];
    for (const s of ['poland', 'holocaust', 'mediterranean', 'science']) {
      await page.evaluate(id => { location.hash = `#doc=ww2-europe&s=${id}`; }, s);
      await page.waitForFunction(id => location.hash.includes(`s=${id}&`), s);
      sizes.push([await rect(page, '#side'), await rect(page, '#stage'), await rect(page, '#cap-text')]);
    }
    const lengths = ['poland', 'holocaust', 'mediterranean', 'science'].map(id => flatScenes(ctx.docs.get('ww2-europe')).find(x => x.id === id).narration.length);
    assert.ok(Math.max(...lengths) - Math.min(...lengths) > 150, 'the captions differ in length');
    for (const [side, stage, box] of sizes.slice(1)) {
      assert.deepEqual([side.w, side.h, stage.w, stage.h, box.h].map(Math.round), [sizes[0][0].w, sizes[0][0].h, sizes[0][1].w, sizes[0][1].h, sizes[0][2].h].map(Math.round));
    }

    // The player's theme reaches the framed page.
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; window.dispatchEvent(new CustomEvent('prp:themechange')); });
    await wf.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 5000 });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; window.dispatchEvent(new CustomEvent('prp:themechange')); });
    await wf.waitForFunction(() => document.documentElement.dataset.theme === 'light', null, { timeout: 5000 });

    // Turning Split view off leaves no pane frame in the page, and the text comes back.
    await barIn(page); // the button lies under the pane
    await page.click('#split');
    assert.equal(await page.locator('#side iframe').count(), 0);
    assert.equal(await page.locator('#side').isHidden(), true);
    assert.doesNotMatch(await page.evaluate(() => location.hash), /split/);
    const sc = flatScenes(ctx.docs.get('ww2-europe')).find(x => x.id === 'science');
    assert.equal(await shownWords(page), tokens(sc.narration).join(' '));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: the pane shows a card where a page cannot be framed: no place, another film, a missing page, a private page', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openFilm(page, 'wars', '#doc=ww2-europe&s=holocaust&split=1');
    await page.waitForSelector('#side .prp-side-card[data-why="none"]');
    assert.match(await page.locator('#side .prp-side-card').innerText(), /This scene has no place in Vitruvian Manager\./);
    assert.equal(await page.locator('#side iframe:visible').count(), 0);
    await page.evaluate(() => { location.hash = '#doc=ww2-europe&s=britain-alone&split=1'; });
    await page.waitForSelector('#side .prp-side-card[data-why="film"]');
    assert.match(await page.locator('#side .prp-side-card').innerText(), /This scene points to another film: Winston Churchill/);
    assert.equal(await page.locator('#side .prp-side-card a').innerText(), 'Open the film ↗');
    assert.equal(await page.locator('#side iframe').count(), 0, 'no frame');

    // A missing page: the local server answers it with a 404 and the live site with the shell itself; either way the
    // page has no connector, so its frame goes and the card says so.
    const missing = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await missing.route(/\/battlefield\/focus\/(index\.html)?$/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Vitruvian Manager</title><p>The shell, served for a missing address.</p>' }));
    await openFilm(missing, 'wars', '#doc=ww2-europe&s=poland&split=1');
    await missing.waitForSelector('#side .prp-side-card[data-why="missing"]', { timeout: 20000 });
    assert.match(await missing.locator('#side .prp-side-card').innerText(), /This page could not be shown here\.\s*Open in Vitruvian Manager ↗/);
    assert.equal(await missing.locator('#side iframe').count(), 0, 'nothing left running in the pane');

    // A private submodule (opensInNewTab) is offered as a link in a new tab, never framed.
    const priv = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await priv.route('**/registry.json', async route => {
      const reg = await (await route.fetch()).json();
      reg.suites.find(s => s.id === 'rs').modules.find(m => m.id === 'war-focus').opensInNewTab = true;
      await route.fulfill({ json: reg });
    });
    await openFilm(priv, 'wars', '#doc=ww2-europe&s=poland&split=1');
    await priv.waitForSelector('#side .prp-side-card[data-why="private"]');
    assert.match(await priv.locator('#side .prp-side-card').innerText(), /War Focus is private and asks you to sign in, which browsers do not allow inside another page\./);
    const a = priv.locator('#side .prp-side-card a');
    assert.equal(await a.getAttribute('target'), '_blank');
    assert.equal(await a.getAttribute('href'), `${BASE}/battlefield/focus/index.html#war=ww2&m=1939-09`);
    assert.equal(await priv.locator('#side iframe').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: in a 480 px film column the sentence box keeps its height, and each word is in it when it is lit', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
    await page.addInitScript(() => { try { localStorage.setItem('prp.split.kino', '60'); } catch { /* none */ } });
    await page.addInitScript(CAPTIONS_ONLY, 4);
    // Kino's longest sentence (310 characters), the second of its scene.
    const doc = ctx.docs.get('end-of-the-soviet-union'), scene = flatScenes(doc).find(s => s.id === 'why');
    const runs = sentenceRuns(scene.narration), long = sentences(scene.narration)[1];
    assert.equal(long.length, Math.max(...docs.flatMap(d => flatScenes(d).flatMap(s => sentences(s.narration).map(t => t.length)))));
    await openFilm(page, 'geopolitical-events', '#doc=end-of-the-soviet-union&s=why&split=1');
    const stage = await rect(page, '#stage');
    assert.ok(stage.w >= 476 && stage.w <= 482, `the film column is ${stage.w} px`);
    await page.evaluate(() => {
      const box = document.querySelector('#cap-text');
      Object.assign(window, { __heights: new Set(), __outside: [], __lit: 0, __litI: new Set(), __scrolled: 0 });
      new MutationObserver(ms => {
        for (const m of ms) {
          if (!m.target.classList?.contains('on') || /\bon\b/.test(m.oldValue || '')) continue; // the moment a word is lit
          const b = box.getBoundingClientRect(), r = m.target.getBoundingClientRect();
          window.__heights.add(Math.round(b.height)); window.__lit++; window.__litI.add(+m.target.dataset.i); window.__scrolled = Math.max(window.__scrolled, box.scrollTop);
          if (r.top < b.top - 1 || r.bottom > b.bottom + 1) window.__outside.push(m.target.textContent);
        }
      }).observe(box, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
    });
    // In Captions only the caption clock (design/prp-voice.js, schedule()) lights, at each animation frame, the word whose
    // time it is: a frame that comes late (a busy machine, or the Split view pane's page loading on the same thread)
    // passes over the words whose time went by meanwhile, which no one saw unlit since nothing was drawn (27 November
    // 2026: 54 words lit). The test holds the page's clock and moves it on itself, 160 ms at a time (each 16 ms frame in
    // turn, the observer between them), so every word (the shortest here lasts 48 ms at speed 4) has its own frames
    // whatever the machine, and every word must be lit.
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);
    // The clock is the test's: the page's own time moves by what the test runs, and by nothing else.
    const t0 = await page.evaluate(() => performance.now());
    await page.clock.runFor(160);
    const t1 = await page.evaluate(() => performance.now());
    assert.ok(Math.abs(t1 - t0 - 160) < 1, `the page's clock is held: 160 ms run moved it ${t1 - t0} ms`);
    const height = (await rect(page, '#cap-text')).h;
    await page.click('#play');
    const last = runs[1][runs[1].length - 1];
    const reached = i => document.querySelector(`#cap-text .w[data-i="${i}"]`).classList.contains('on') || !!document.querySelector(`#cap-text .w[data-i="${i + 1}"]`)?.classList.contains('on');
    for (let t = 0; !(await page.evaluate(reached, last)); t += 160) {
      assert.ok(t < 60000, 'the second sentence was read within a minute of the film\'s time');
      await page.clock.runFor(160);
    }
    const seen = await page.evaluate(() => ({ heights: [...window.__heights], outside: window.__outside, lit: window.__lit, litI: [...window.__litI], scrolled: window.__scrolled }));
    assert.ok(seen.lit >= runs[0].length + runs[1].length, `${seen.lit} words lit of ${runs[0].length + runs[1].length}`);
    // Every word of the two sentences, each by its place (a word of the third sentence cannot stand in for one missed).
    assert.deepEqual([...runs[0], ...runs[1]].filter(i => !seen.litI.includes(i)), [], 'every word of the two sentences was lit');
    assert.deepEqual(seen.heights, [Math.round(height)], 'the box never changes height');
    assert.deepEqual(seen.outside, [], 'every word is inside the box when it is lit');
    assert.ok(seen.scrolled > 0, 'the long sentence scrolled by lines');
    assert.equal((await rect(page, '#cap-text')).h, height);
  } finally { await browser.close(); }
});

test('page: the divider between the film and the page, with a real pointer and with the keys', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await openFilm(page, 'wars', '#doc=ww2-europe&s=poland&split=1');
    await sideFrame(page, 'war-focus');
    const bar = page.locator('#side .prp-split-bar');
    assert.equal(await bar.getAttribute('role'), 'separator');
    assert.equal(await bar.getAttribute('aria-valuenow'), '40');
    const before = await rect(page, '#side'), b = await bar.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + 120);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 - 60, b.y + 120, { steps: 4 });
    await page.mouse.move(b.x + b.width / 2 - 120, b.y + 120, { steps: 4 });
    await page.mouse.up();
    const after = await rect(page, '#side');
    assert.ok(Math.abs(after.w - before.w - 120) <= 4, `the pane widened by ${after.w - before.w} px`);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('prp.split.kino')));
    assert.ok(saved > 40 && saved < 60, `saved ${saved}`);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#side .prp-split-bar');
    assert.ok(Math.abs((await rect(page, '#side')).w - after.w) <= 1, 'the share survives a reload');
    // Left on the focused divider widens the pane by two points, and does not change the scene.
    const hash = await page.evaluate(() => location.hash), now = +(await bar.getAttribute('aria-valuenow'));
    await bar.focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(+(await bar.getAttribute('aria-valuenow')), now + 2);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    assert.equal(+(await bar.getAttribute('aria-valuenow')), now - 2);
    assert.equal(await page.evaluate(() => location.hash), hash, 'the scene stays');
    await page.keyboard.press('Enter');
    assert.equal(await bar.getAttribute('aria-valuenow'), '40', 'Enter puts it back where it began');
  } finally { await browser.close(); }
});

test('page: full screen fits the 16:9 stage to the screen, the same in every scene, with text that keeps its share', PAGE, async () => {
  const browser = await launch();
  try {
    for (const [w, h, ew, eh] of [[1366, 768, 1099, 618], [1920, 1080, 1602, 901], [2560, 1440, 2219, 1248]]) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      // No voice on this device and none online, as on a Linux runner, on every machine: 1.6 s in, the player says so in
      // its note, which must not shrink the picture in full screen.
      await page.addInitScript(() => { try { Object.defineProperty(window.speechSynthesis, 'getVoices', { value: () => [], configurable: true }); } catch { /* no speech at all */ } });
      await page.route('**/api/voice/v1/voices', route => route.fulfill({ json: { available: false, voices: [] } }));
      // The film's longest scene (a portrait) and its shortest.
      await openFilm(page, 'political-events', '#doc=russian-revolutions-1917&s=october');
      await page.click('#fullscreen');
      await page.waitForFunction(() => document.fullscreenElement?.id === 'theatre');
      await page.waitForSelector('.kn-v-portrait .text h3');
      const m = await page.evaluate(() => {
        const r = s => document.querySelector(s).getBoundingClientRect();
        return { stage: r('#stage'), fit: r('.kn-fit'), cap: r('#captions'), ctl: r('#controls'), name: parseFloat(getComputedStyle(document.querySelector('.kn-v-portrait .text h3')).fontSize) };
      });
      const at = `${w}×${h}`;
      assert.ok(Math.abs(m.stage.width - m.stage.height * 16 / 9) <= 1.8, `${at}: 16:9 (${m.stage.width}×${m.stage.height})`);
      assert.ok(Math.abs(m.stage.height + m.cap.height + m.ctl.height - h) <= 2, `${at}: the stage, the sentence and the controls fill the screen`);
      assert.ok(Math.abs(m.stage.width - m.fit.width) <= 1 || Math.abs(m.stage.height - m.fit.height) <= 1, `${at}: the stage fills its room one way`);
      assert.ok(Math.abs(m.stage.width - ew) <= 12 && Math.abs(m.stage.height - eh) <= 12, `${at}: ${m.stage.width}×${m.stage.height}`);
      assert.ok(Math.abs(m.name / m.stage.width - 0.044) <= 0.001, `${at}: a portrait's name is ${(100 * m.name / m.stage.width).toFixed(2)}% of the stage`);
      // The note comes while the film is in full screen: it lies over the screen, and the stage keeps its box.
      await page.waitForFunction(() => /no speech voices/.test(document.querySelector('#note').textContent), null, { timeout: 10000 });
      const noted = await rect(page, '#stage'), said = await rect(page, '#note');
      assert.deepEqual([noted.x, noted.y, noted.w, noted.h].map(Math.round), [m.stage.x, m.stage.y, m.stage.width, m.stage.height].map(Math.round), `${at}: the note leaves the stage as it was`);
      assert.ok(said.h > 0 && said.y >= 0 && said.b <= h && said.x >= 0 && said.r <= w, `${at}: the note is on the screen`);
      // The shortest scene: the same box.
      await page.evaluate(() => { location.hash = '#doc=russian-revolutions-1917&s=assembly'; });
      // The address is the test's own at once: measured once the player has gone to the scene (go() names it on the
      // stage) and drawn it.
      const scenes = flatScenes(ctx.docs.get('russian-revolutions-1917')), si = scenes.findIndex(s => s.id === 'assembly');
      await page.waitForFunction(l => document.querySelector('#stage').getAttribute('aria-label') === l, `Scene ${si + 1}: ${scenes[si].title}`, { timeout: 10000 });
      await drawn(page);
      const short = await rect(page, '#stage');
      assert.deepEqual([short.x, short.y, short.w, short.h].map(Math.round), [m.stage.x, m.stage.y, m.stage.width, m.stage.height].map(Math.round), `${at}: the same stage in every scene`);
      // Map labels never fall under their 11 px floor.
      await page.evaluate(() => { location.hash = '#doc=russian-revolutions-1917&s=war'; });
      await page.waitForSelector('.kn-stage svg.kn-map .overlay text.lbl', { timeout: 30000 });
      const label = await page.evaluate(() => { const t = document.querySelector('.kn-stage svg.kn-map .overlay text.lbl'); return +t.getAttribute('font-size') * document.querySelector('#stage').getBoundingClientRect().width / 1600; });
      assert.ok(label >= 10.95, `${at}: map labels are ${label.toFixed(1)} px`);
      if (w > 1100) assert.ok(label >= (m.stage.width / 75) - 0.1, `${at}: map labels keep their share of the stage`);
      await page.keyboard.press('f');
      await page.waitForFunction(() => !document.fullscreenElement);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});

test('page: the controls stay one row: in a 900 px theatre with signs, in full screen at 1280 px with words, on a phone held sideways', PAGE, async () => {
  const browser = await launch();
  // True when the controls shown lie in one row; else what lies below the first row, and the fonts' state, so that a
  // failure says what wrapped. (When a control goes to a second row, the speed list's label is named with it: it is
  // out of the flow, at the middle of the row's height.) On 27 and 29 November 2026 Page only was below the row at the
  // first check, in full runs on a busy machine. Measured: the row's 33 px to spare did not hold "Captions only" on the
  // Voice button, 48 px wider than "Voice", so a visitor who turned the voice off had two rows every time, and so had a
  // browser with no voice, where the page writes those words itself 1.6 s in. Inferred, not caught: that the two
  // sightings were this, the browser's voice list having come later than the 1.6 s step on the busy machine. The button
  // is now as wide off as on under 1,100 px, and each layout below is read with the voice on and off.
  // The voice is the test's own on the first page and on the phone: both are given a listed voice (FAKE_SPEECH), so
  // the page's 1.6 s step finds one on every machine and leaves the button alone, and each C below turns it off or on
  // from a known state. The page between them is given none, and is read once the step has switched the button off.
  const oneRow = page => page.locator('#controls > *').evaluateAll(els => {
    const shown = els.filter(e => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0);
    const mid = shown.map(e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }), top = Math.min(...mid);
    return Math.max(...mid) - top < 10 || `${shown.filter((e, i) => mid[i] - top >= 10).map(e => e.id || e.className).join(', ')} below the row (fonts ${document.fonts.status}, controls ${Math.round(document.querySelector('#controls').getBoundingClientRect().width)} px)`;
  });
  const words = (page, id) => page.locator(`${id} .wide`).evaluate(e => getComputedStyle(e).display !== 'none');
  // The Voice button: the words it shows, its state and its width.
  const voice = page => page.locator('#voice').evaluate(b => ({ reads: b.innerText.trim(), pressed: b.getAttribute('aria-pressed'), w: b.getBoundingClientRect().width }));
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 906 } });
    await page.addInitScript(FAKE_SPEECH);
    await openFilm(page, 'wars', '#doc=ww2-europe&s=poland');
    const th = await rect(page, '#theatre');
    assert.ok(Math.abs(th.w - 900) <= 4, `the theatre is ${th.w} px`);
    let row = await oneRow(page);
    assert.equal(row, true, `one row of controls: ${row}`);
    assert.equal(await words(page, '#split'), false, 'the new buttons show their signs');
    assert.equal(await words(page, '#related'), false);
    assert.equal(await page.locator('#split').getAttribute('aria-label'), 'Split view');
    // The voice off (C), then on again: the button keeps its word and its width, and the row its one line.
    assert.equal(await voiceStep(page), 'device', 'the page found the listed voice, so the Voice button is left on');
    let on = await voice(page);
    await page.keyboard.press('c');
    let off = await voice(page);
    assert.deepEqual([on.reads, on.pressed, off.reads, off.pressed], ['Voice', 'true', 'Voice', 'false'], 'under 1,100 px the button reads "Voice", pressed or not');
    assert.equal(off.w, on.w, 'as wide off as on');
    assert.match(await page.locator('#voice').getAttribute('title'), /^Captions only/, 'its tooltip says what off means');
    row = await oneRow(page);
    assert.equal(row, true, `one row with the voice off: ${row}`);
    await page.keyboard.press('c');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.click('#fullscreen');
    await page.waitForFunction(() => document.fullscreenElement?.id === 'theatre');
    row = await oneRow(page);
    assert.equal(row, true, `one row in full screen: ${row}`);
    assert.equal(await words(page, '#split'), true, 'with their words');
    assert.equal(await words(page, '#related'), true);
    // Here the row has room for the long form.
    await page.keyboard.press('c');
    assert.equal((await voice(page)).reads, 'Captions only');
    row = await oneRow(page);
    assert.equal(row, true, `one row in full screen with the voice off: ${row}`);
    await page.close();

    // A browser with no voice, and none online, as on a Linux runner (here made so on every machine): 1.6 s in, the
    // page turns the voice off itself and says so in its note.
    const mute = await browser.newPage({ viewport: { width: 1400, height: 906 } });
    await mute.addInitScript(() => { try { Object.defineProperty(window.speechSynthesis, 'getVoices', { value: () => [], configurable: true }); } catch { /* no speech at all */ } });
    await mute.route('**/api/voice/v1/voices', route => route.fulfill({ json: { available: false, voices: [] } }));
    await openFilm(mute, 'wars', '#doc=ww2-europe&s=poland');
    await mute.waitForFunction(() => /no speech voices/.test(document.querySelector('#note').textContent), null, { timeout: 10000 });
    assert.equal(await voiceStep(mute), 'none');
    const none = await voice(mute);
    assert.deepEqual([await mute.locator('#voice').isDisabled(), none.pressed, none.reads], [true, 'false', 'Voice'], 'the Voice button is off, cannot be pressed, and under 1,100 px still reads "Voice"');
    assert.equal(await mute.locator('#voice').getAttribute('title'), 'Captions only: this browser has no speech voices', 'its tooltip says why');
    row = await oneRow(mute);
    assert.equal(row, true, `one row in a browser with no voice: ${row}`);
    await mute.close();

    // A phone held sideways: two lines of text, one row of signs, and a stage at least 440 px wide.
    const phone = await browser.newPage({ viewport: { width: 780, height: 360 } });
    await phone.addInitScript(FAKE_SPEECH);
    await openFilm(phone, 'wars', '#doc=ww2-europe&s=poland');
    await phone.click('#fullscreen');
    await phone.waitForFunction(() => document.fullscreenElement?.id === 'theatre');
    row = await oneRow(phone);
    assert.equal(row, true, `one row of controls: ${row}`);
    assert.equal(await voiceStep(phone), 'device');
    on = await voice(phone);
    assert.deepEqual([on.reads, on.pressed], ['Voice', 'true']);
    await phone.keyboard.press('c');
    off = await voice(phone);
    assert.deepEqual([off.reads, off.pressed, off.w], ['Voice', 'false', on.w], 'the voice off: the same button');
    row = await oneRow(phone);
    assert.equal(row, true, `one row of controls with the voice off: ${row}`);
    const st = await rect(phone, '#stage');
    assert.ok(st.w >= 440, `the stage is ${st.w} px wide`);
    assert.ok(Math.abs(st.w - st.h * 16 / 9) <= 1.8);
    assert.ok(st.h + (await rect(phone, '#captions')).h + (await rect(phone, '#controls')).h <= 362);
  } finally { await browser.close(); }
});

test('page: full screen of both: the film and the page side by side, and F leaves it with Split view still on', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await openFilm(page, 'wars', '#doc=ww2-europe&s=poland&split=1');
    await sideFrame(page, 'war-focus');
    // The button lies under the pane: pressed once the return bar is in (27 November 2026: once in a run of this file,
    // a 30 s wait for full screen; see barIn). What became of the press is still recorded in the page (whether the
    // button had it, and the browser's answer to the request), so that a press that does not bring full screen says why.
    await barIn(page);
    await page.evaluate(() => {
      window.__fs = [];
      document.addEventListener('click', e => { if (e.target.closest?.('#fullscreen')) window.__fs.push('the button had the press'); }, true);
      const ask = Element.prototype.requestFullscreen;
      Element.prototype.requestFullscreen = function (...a) {
        window.__fs.push(`asked for ${this.id}`);
        return ask.apply(this, a).then(v => { window.__fs.push('granted'); return v; }, e => { window.__fs.push(`refused: ${e}`); throw e; });
      };
    });
    await page.click('#fullscreen');
    const full = await page.waitForFunction(() => document.fullscreenElement?.id === 'theatre', null, { timeout: 30000 }).then(() => true, () => false);
    assert.ok(full, `the theatre in full screen (${(await page.evaluate(() => window.__fs)).join('; ') || 'the page had no press'})`);
    // Measured once the theatre fills the screen, both boxes in one reading.
    await page.waitForFunction(() => Math.round(document.querySelector('#theatre').getBoundingClientRect().width) === innerWidth, null, { timeout: 10000 });
    const { stage, side } = await page.evaluate(() => {
      const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
      return { stage: r('#stage'), side: r('#side') };
    });
    assert.equal(await page.evaluate(() => document.querySelector('#theatre').contains(document.querySelector('#side'))), true);
    assert.ok(stage.r <= side.x + 0.5, 'side by side, not overlapping');
    assert.ok(Math.abs(stage.w + side.w - 1920) <= 2, `together as wide as the screen (${stage.w} + ${side.w})`);
    assert.ok(Math.abs(stage.w - stage.h * 16 / 9) <= 1.8, '16:9');
    assert.ok(side.h > 900, `the pane runs the full height above the controls (${side.h})`);
    assert.equal(await page.locator('#side iframe[data-module="war-focus"]').isVisible(), true, 'the scene\'s place');
    assert.equal(await page.locator('#related-strip').isHidden(), true);
    await page.keyboard.press('f');
    await page.waitForFunction(() => !document.fullscreenElement);
    assert.equal(await page.locator('#split').getAttribute('aria-pressed'), 'true', 'Split view still on');
    assert.equal(await page.locator('#side iframe[data-module="war-focus"]').isVisible(), true);
  } finally { await browser.close(); }
});

test('page: a course\'s end leaves full screen with its quiz in view, and "Sources" on the end card leaves it too', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await page.addInitScript(CAPTIONS_ONLY, 4);
    await openFilm(page, 'great-thinkers', '#doc=adam-smith&s=11');
    assert.ok(ctx.docs.get('adam-smith').quiz.length);
    await page.click('#fullscreen');
    await page.waitForFunction(() => document.fullscreenElement?.id === 'theatre');
    await page.click('#play');
    await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 60000 });
    await page.waitForFunction(() => { const r = document.querySelector('#quiz').getBoundingClientRect(); return !document.querySelector('#quiz').hidden && r.top < innerHeight && r.bottom > 0; }, null, { timeout: 5000 });
    await page.click('#fullscreen');
    await page.waitForFunction(() => document.fullscreenElement?.id === 'theatre');
    await page.click('.kn-v-end [data-act="sources"]');
    await page.waitForFunction(() => !document.fullscreenElement);
    await page.waitForFunction(() => { const r = document.querySelector('#doc-sources').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }, null, { timeout: 5000 });
  } finally { await browser.close(); }
});

test('page: in the shell, Split view and Follow are alternatives, and Follow still moves the shell', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await kinoLive(page);
    await page.addInitScript(CAPTIONS_ONLY);
    await page.goto(`${BASE}/#/kino/kino-wars`, { waitUntil: 'domcontentloaded' });
    const kino = await (await page.waitForSelector('#frames iframe[data-module="kino-wars"]', { timeout: 20000 })).contentFrame();
    await kino.waitForSelector('.kn-card[data-doc="ww2-europe"]', { timeout: 20000 });
    await kino.evaluate(() => { location.hash = '#doc=ww2-europe&s=poland'; });
    await kino.waitForSelector('#cap-text .w', { timeout: 20000 });
    await kino.click('#split');
    await sideFrame(kino, 'war-focus');
    assert.ok(page.url().includes('#/kino/kino-wars'), 'the pane fills inside Kino; the shell stays');
    await kino.click('#follow');
    await page.waitForFunction(() => location.hash.startsWith('#/rs/war-focus?at='), null, { timeout: 10000 });
    assert.equal(await kino.locator('#split').getAttribute('aria-pressed'), 'false', 'Follow turns Split view off');
    assert.equal(await kino.locator('#side iframe').count(), 0);
    await page.click('#nav a[data-route="kino/kino-wars"]');
    await page.waitForFunction(() => document.querySelector('#frames iframe.active')?.dataset.module === 'kino-wars');
    assert.equal(await kino.locator('#follow').getAttribute('aria-pressed'), 'true');
    const at = await page.evaluate(() => location.hash);
    await kino.click('#split');
    await sideFrame(kino, 'war-focus');
    assert.equal(await kino.locator('#follow').getAttribute('aria-pressed'), 'false', 'Split view turns Follow off');
    assert.equal(await page.evaluate(() => location.hash), at);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: in the shell, full screen is Kino\'s frame; O there shows the place beside the film, Open leaves, and so does any move of the shell', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await kinoLive(page);
    await page.addInitScript(CAPTIONS_ONLY);
    await page.goto(`${BASE}/#/kino/kino-wars`, { waitUntil: 'domcontentloaded' });
    const handle = await page.waitForSelector('#frames iframe[data-module="kino-wars"]', { timeout: 20000 }), kino = await handle.contentFrame();
    assert.match(await handle.getAttribute('allow'), /fullscreen/);
    await kino.waitForSelector('.kn-card[data-doc="ww2-europe"]', { timeout: 20000 });
    await kino.evaluate(() => { location.hash = '#doc=ww2-europe&s=poland'; });
    await kino.waitForSelector('#cap-text .w', { timeout: 20000 });
    await kino.click('#fullscreen');
    await page.waitForFunction(() => document.fullscreenElement?.dataset.module === 'kino-wars');
    const route = await page.evaluate(() => location.hash);
    await page.keyboard.press('o');
    await sideFrame(kino, 'war-focus');
    assert.equal(await kino.locator('#split').getAttribute('aria-pressed'), 'true', 'O turns Split view on in full screen');
    assert.equal(await page.evaluate(() => location.hash), route, 'the shell stays where it is');
    assert.equal(await page.evaluate(() => document.fullscreenElement?.dataset.module), 'kino-wars');
    // Open in the pane's head: full screen ends and the shell moves there.
    await kino.click('#side [data-side-open]');
    await page.waitForFunction(() => location.hash.startsWith('#/rs/war-focus?at='), null, { timeout: 10000 });
    await page.waitForFunction(() => !document.fullscreenElement);
    // With Kino in full screen, the shell's address changing (as Back does) leaves full screen and shows the new frame.
    await page.click('#nav a[data-route="kino/kino-wars"]');
    await page.waitForFunction(() => document.querySelector('#frames iframe.active')?.dataset.module === 'kino-wars');
    await kino.click('#fullscreen');
    await page.waitForFunction(() => document.fullscreenElement?.dataset.module === 'kino-wars');
    await page.evaluate(() => { location.hash = '#/rs/encyclopedia'; });
    await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 });
    await page.waitForFunction(() => document.querySelector('#frames iframe.active')?.dataset.module === 'encyclopedia');
  } finally { await browser.close(); }
});

test('page: in the shell, a film playing with Follow off pauses once the shell has moved to another submodule', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await kinoLive(page);
    await page.addInitScript(CAPTIONS_ONLY);
    await page.goto(`${BASE}/#/kino/kino-wars`, { waitUntil: 'domcontentloaded' });
    const kino = await (await page.waitForSelector('#frames iframe[data-module="kino-wars"]', { timeout: 20000 })).contentFrame();
    await kino.waitForSelector('.kn-card[data-doc="korean-war"]', { timeout: 20000 });
    await kino.evaluate(() => { location.hash = '#doc=korean-war'; });
    await kino.waitForSelector('#cap-text .w', { timeout: 20000 });
    await kino.click('#play');
    await kino.waitForSelector('#cap-text .w.on', { timeout: 10000 });
    assert.equal(await kino.locator('#play').getAttribute('aria-label'), 'Pause');
    await page.click('#nav a[data-route="rs/war-focus"]');
    await kino.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Play', null, { timeout: 5000 });
    assert.equal(await page.locator('#np').isHidden(), true, 'no bar: it was not following along');
  } finally { await browser.close(); }
});

test('page: Related screens: a strip that is hidden at first, three chips and See more, following the scene', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openFilm(page, 'wars', '#doc=ww2-europe&s=poland');
    assert.equal(await page.locator('#controls #related').count(), 1);
    assert.equal(await page.locator('#related-strip').isHidden(), true, 'hidden at first');
    assert.equal(await page.locator('#related').getAttribute('aria-expanded'), 'false');
    await page.click('#related');
    assert.equal(await page.locator('#related').getAttribute('aria-expanded'), 'true');
    await page.waitForFunction(() => document.querySelectorAll('#related-chips .kn-rel').length === 3);
    // What the strip lists is what relatedPlaces gives for the scene with the real Master Index.
    const shards = new Map(), entity = q => { const n = shardOf(q); if (!shards.has(n)) shards.set(n, read(`lake/data/e/${n}.json`)); return shards.get(n)[q] || null; };
    const tables = tagTables(read('battlefield/focus/data/index.json'), read('national/data/brief.json'));
    const expect = id => { const d = ctx.docs.get('ww2-europe'), all = flatScenes(d), i = all.findIndex(s => s.id === id); return relatedPlaces(all, i, { subjects: d.subjects, entities: new Map(sceneEntities(all[i], d.subjects, tables).qids.map(q => [q, entity(q)])), registry, shell: `${BASE}/`, tables }); };
    const poland = expect('poland');
    assert.equal(+(await page.locator('#related-n').innerText()), poland.length, 'See more counts every screen');
    assert.match(await page.locator('#related-see').innerText(), /^See more/);
    // A chip is titled "<submodule> · <place>": the place is the script's or the Master Index's own words.
    const place = label => label.split(' · ').slice(1).join(' · ');
    const chips = () => page.locator('#related-chips .kn-rel').evaluateAll(bs => bs.map(b => b.title.split(' · ').slice(1).join(' · ')));
    assert.deepEqual(await chips(), poland.slice(0, 3).map(x => place(x.link.label)));
    // The next scene changes the chips; T hides and shows the strip; the choice survives a reload.
    await page.keyboard.press('ArrowRight');
    const west = expect('west-1940');
    await page.waitForFunction(t => document.querySelector('#related-chips .kn-rel')?.title.endsWith(` · ${t}`), place(west[0].link.label));
    assert.deepEqual(await chips(), west.slice(0, 3).map(x => place(x.link.label)));
    await page.keyboard.press('t');
    assert.equal(await page.locator('#related-strip').isHidden(), true);
    assert.equal(await page.locator('#related').getAttribute('aria-expanded'), 'false');
    await page.keyboard.press('t');
    assert.equal(await page.locator('#related-strip').isVisible(), true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#related-chips .kn-rel').length === 3);
    assert.equal(await page.locator('#related').getAttribute('aria-expanded'), 'true', 'remembered');

    // A chip, with Split view on: the pane shows it and holds it; the next scene leaves it; H lets go.
    await page.keyboard.press('v');
    await sideFrame(page, 'war-focus');
    const pick = west.findIndex((x, k) => k < 3 && x.link.module !== 'war-focus');
    assert.ok(pick > 0, 'a chip in another submodule');
    await barIn(page); // the strip lies under the pane, and the page was loaded again a moment ago
    await page.locator('#related-chips .kn-rel').nth(pick).click();
    const chosen = west[pick].link;
    await sideFrame(page, chosen.module);
    assert.equal(await page.locator('#side [data-side-hold]').getAttribute('aria-pressed'), 'true', 'held');
    assert.equal(await page.locator('#related-chips .kn-rel').nth(pick).getAttribute('aria-current'), 'true');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => /s=britain-alone/.test(location.hash));
    assert.equal(await page.locator(`#side iframe[data-module="${chosen.module}"]`).isVisible(), true, 'the next scene leaves it');
    await page.keyboard.press('h');
    await page.waitForSelector('#side .prp-side-card[data-why="film"]'); // the scene's own place: another film
    assert.equal(await page.locator('#side [data-side-hold]').getAttribute('aria-pressed'), 'false');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('page: See more opens every related screen in a panel over the player, and closes back to its button', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.addInitScript(() => { try { localStorage.setItem('prp.kino.related', 'true'); } catch { /* none */ } });
    await openFilm(page, 'wars', '#doc=ww2-europe&s=poland');
    await page.waitForFunction(() => document.querySelectorAll('#related-chips .kn-rel').length === 3);
    const n = +(await page.locator('#related-n').innerText());
    const focusIn = sel => page.evaluate(s => !!document.activeElement?.closest(s), sel);
    const open = async () => {
      await page.click('#related-see');
      await page.locator('#related-more').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#related-see').getAttribute('aria-expanded'), 'true');
      assert.ok(await focusIn('#related-more'), 'the focus goes into the panel');
    };
    const closed = async how => {
      await page.locator('#related-more').waitFor({ state: 'hidden' });
      assert.ok(await focusIn('#related-see'), `${how}: the focus goes back to See more`);
      assert.equal(await page.locator('#related-see').getAttribute('aria-expanded'), 'false');
    };
    await open();
    assert.equal(await page.locator('#related-more').getAttribute('role'), 'dialog');
    // The invasion of Poland is tagged by what it shows (its War Focus war and the countries on its map, K2), not by
    // the film's subjects.
    assert.deepEqual(await page.locator('#related-more h4').allInnerTexts(), ['THIS SCENE', 'TAGGED IN THE MASTER INDEX', 'THIS FILM']);
    assert.equal(await page.locator('#related-more button[data-rel]').count(), n, 'every screen');
    assert.equal(await page.locator('#related-more li a[target="_blank"]').count(), n, 'each with its own Open link');
    await page.click('#related-close'); await closed('the close button');
    await open(); await page.keyboard.press('Escape'); await closed('Escape');
    await open(); await page.click('#doc-title'); await closed('a click outside');
    await open(); await page.click('#related-see'); await closed('See more again');
    await open();
    await page.locator('#related-more button[data-rel]').last().click();
    await closed('a choice');
    assert.equal(await page.locator('#split').getAttribute('aria-pressed'), 'true', 'a choice turns Split view on');
    assert.equal(await page.locator('#side [data-side-hold]').getAttribute('aria-pressed'), 'true');
    // It opens inside full screen too.
    await barIn(page); // Split view is on now, and the button lies under the pane
    await page.click('#fullscreen');
    await page.waitForFunction(() => document.fullscreenElement?.id === 'theatre');
    await open();
    const more = await rect(page, '#related-more');
    assert.ok(more.y >= 0 && more.b <= (await rect(page, '#related-strip')).y + 1, 'over the player, above the strip');
  } finally { await browser.close(); }
});

test('page: in the shell with Split view off, a related screen opens beside the film and the shell stays', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await kinoLive(page);
    await page.addInitScript(() => { try { localStorage.setItem('prp.kino.related', 'true'); localStorage.setItem('prp.kino.split', 'false'); } catch { /* none */ } });
    await page.goto(`${BASE}/#/kino/kino-wars`, { waitUntil: 'domcontentloaded' });
    const kino = await (await page.waitForSelector('#frames iframe[data-module="kino-wars"]', { timeout: 20000 })).contentFrame();
    await kino.waitForSelector('.kn-card[data-doc="ww2-europe"]', { timeout: 20000 });
    await kino.evaluate(() => { location.hash = '#doc=ww2-europe&s=poland'; });
    await kino.waitForFunction(() => document.querySelectorAll('#related-chips .kn-rel').length === 3, null, { timeout: 20000 });
    const route = await page.evaluate(() => location.hash);
    assert.equal(await kino.locator('#split').getAttribute('aria-pressed'), 'false');
    await kino.locator('#related-chips .kn-rel').nth(1).click();
    await kino.waitForSelector('#side iframe:not([hidden])', { timeout: 20000 });
    assert.equal(await kino.locator('#split').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => location.hash), route, 'the shell does not move');
  } finally { await browser.close(); }
});

test('page: at 360 px, Split view, the strip and See more open, nothing scrolls sideways', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
    await page.addInitScript(() => { try { localStorage.setItem('prp.kino.related', 'true'); } catch { /* none */ } });
    await openFilm(page, 'wars', '#doc=ww2-europe&s=poland&split=1');
    await page.waitForFunction(() => document.querySelectorAll('#related-chips .kn-rel').length === 3);
    await sideFrame(page, 'war-focus');
    assert.equal(await page.evaluate(() => document.querySelector('#theatre').dataset.dir), 'column', 'the pane goes under the player');
    const ctl = await rect(page, '#controls'), side = await rect(page, '#side');
    assert.ok(side.y >= ctl.b - 1, 'after the controls');
    await page.click('#related-see');
    await page.locator('#related-more').waitFor({ state: 'visible' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll');
    const more = await rect(page, '#related-more');
    assert.ok(more.x >= 0 && more.r <= 360);
  } finally { await browser.close(); }
});

test('page: a page in a pane offers no pane of its own, and its requests to move the shell open a new tab, not the top page', PAGE, async () => {
  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await context.newPage();
    // Bibliotheca on its own, with a Kino film in its pane (a place the Master Index records for Machiavelli). The
    // reader keys a place by its index in the entry (m<i>), and the entry gains a row for each book that names him,
    // so the key is looked up in the lake's data rather than fixed.
    const mentions = JSON.parse(readFileSync(join(ROOT, `lake/data/e/${1399 % 512}.json`), 'utf8')).Q1399.mentions;
    const filmKey = mentions.findIndex(m => m.m === 'kino-great-thinkers');
    assert.ok(filmKey >= 0 && filmKey < 100, 'the Master Index records the Kino film for Machiavelli');
    await page.goto(`${BASE}/bibliotheca/neo/index.html#book=the-prince&ch=7&p=c07-p01&t=Q1399&pane=vm&show=m${filmKey}`, { waitUntil: 'domcontentloaded' });
    const film = await (await page.waitForSelector('#vm-frame:not([hidden])', { timeout: 30000 })).contentFrame();
    await film.waitForSelector('#cap-text .w', { timeout: 30000 });
    assert.equal(await film.evaluate(() => window.name), 'prp-side');
    for (const id of ['#split', '#related', '#follow']) assert.equal(await film.locator(id).isHidden(), true, `${id} is not offered in a pane`);
    assert.equal(await film.locator('#fullscreen').isVisible(), true, 'full screen still is');
    const book = await page.evaluate(() => location.hash);
    const [tab] = await Promise.all([context.waitForEvent('page'), film.click('[data-open-link]')]);
    await tab.waitForURL(/#\/rs\/encyclopedia\?at=/, { timeout: 10000 });
    assert.ok(tab.url().startsWith(`${BASE}/#/rs/encyclopedia?at=`), tab.url());
    await (await tab.waitForSelector('#frames iframe.active', { timeout: 20000 })).contentFrame().then(f => f.waitForSelector('#entity h2', { timeout: 30000 }));
    assert.equal(await page.evaluate(() => location.hash), book, 'the book keeps its place (chapter VII)');
    await tab.close();

    // Kino on its own, with the book in its pane: a link in the book that opens in Vitruvian Manager opens a new tab.
    await page.goto(`${BASE}/kino/index.html?cat=great-thinkers#doc=niccolo-machiavelli&s=opening&split=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#cap-text .w', { timeout: 30000 });
    await page.keyboard.press('t');
    await page.waitForFunction(() => document.querySelectorAll('#related-chips .kn-rel').length === 3);
    await barIn(page); // See more lies under the pane
    await page.click('#related-see');
    await page.locator('#related-more button[data-rel]', { hasText: 'Named in The Prince' }).click();
    const reading = await sideFrame(page, 'neo-classic');
    await reading.waitForSelector('#pane-toggle', { timeout: 30000 });
    if (await reading.locator('#pane').isHidden()) await reading.click('#pane-toggle');
    await reading.waitForSelector('#pane-open:not([hidden])', { timeout: 20000 });
    const filmAt = await page.evaluate(() => location.hash);
    const [tab2] = await Promise.all([context.waitForEvent('page'), reading.click('#pane-open')]);
    await tab2.waitForURL(/#\/rs\/encyclopedia\?at=/, { timeout: 10000 });
    await (await tab2.waitForSelector('#frames iframe.active', { timeout: 20000 })).contentFrame().then(f => f.waitForSelector('#entity h2', { timeout: 30000 }));
    assert.equal(await page.evaluate(() => location.hash), filmAt, 'the film keeps its place');
  } finally { await browser.close(); }
});

test('page: the Follow button reads "Follow in VM", one word space apart, and the Related chips keep their labels where the row is narrow', PAGE, async () => {
  const browser = await launch();
  try {
    // 1366 × 768 with Split view off: the strip under the film is narrow; the review saw the first chip's label 0 px wide.
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => { try { localStorage.setItem('prp.kino.related', 'true'); localStorage.setItem('prp.kino.split', 'false'); } catch { /* none */ } });
    await openFilm(page, 'wars', '#doc=ww2-europe&s=barbarossa');
    // K1: "Follow" and " in VM" are one run of text, so the button's flex gap falls only between the arrow and the words.
    assert.equal(await page.locator('#follow .lbl').textContent(), 'Follow in VM');
    assert.equal(await page.locator('#follow .lbl > .wide').count(), 1, 'the wide words inside the label');
    const gap = await page.evaluate(() => {
      const lbl = document.querySelector('#follow .lbl'), r = document.createRange(), t = lbl.firstChild;
      r.setStart(t, 0); r.setEnd(t, t.length); const a = r.getBoundingClientRect();
      const b = lbl.querySelector('.wide').getBoundingClientRect();
      return { between: b.left - a.right, space: parseFloat(getComputedStyle(lbl).fontSize) * 0.5 };
    });
    assert.ok(gap.between <= gap.space, `"Follow" and "in VM" are a word space apart, not more: ${JSON.stringify(gap)}`);
    // K2: three chips, each label shown whole or at least 60 px of it; the row scrolls sideways rather than squeeze them.
    await page.waitForFunction(() => document.querySelectorAll('#related-chips .kn-rel').length === 3);
    const chips = await page.locator('#related-chips .kn-rel').evaluateAll(bs => bs.map(b => { const t = b.querySelector('.t'); return { label: t.textContent, shown: t.clientWidth, whole: t.scrollWidth }; }));
    for (const c of chips) assert.ok(c.shown >= Math.min(60, c.whole), `the chip "${c.label}" shows ${c.shown} of ${c.whole} px`);
    const row = await page.evaluate(() => { const c = document.querySelector('#related-chips'); return { overflow: getComputedStyle(c).overflowX, page: document.documentElement.scrollWidth <= innerWidth }; });
    assert.equal(row.overflow, 'auto', 'the row scrolls sideways');
    assert.ok(row.page, 'the page does not');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// Jude, 12 November 2026: a full screen of the Vitruvian Manager page alone. Page only (G, its button beside full
// screen) fills the screen with the pane, which follows the film as it moves on; the same button or key brings the
// player back as it was.
test('page: Page only fills the screen with the scene\'s page, follows the film, and G brings the player back as it was', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const [width, height] of [[1400, 900], [390, 844]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await openFilm(page, 'wars', '#doc=ww2-europe&s=poland');
      const b = page.locator('#controls #pageonly');
      assert.equal(await b.count(), 1, 'a control in the player\'s row, beside full screen');
      assert.equal(await page.evaluate(() => document.querySelector('#fullscreen').nextElementSibling?.id), 'pageonly');
      assert.equal(await page.getByRole('button', { name: 'Page only' }).count(), 1, 'named "Page only"');
      assert.equal(await b.getAttribute('aria-pressed'), 'false');
      assert.equal(await page.locator('#side').isHidden(), true, 'Split view is off');
      // On: full screen, the pane alone with the scene's place, the film out of sight.
      await b.click();
      await page.waitForFunction(() => document.fullscreenElement?.id === 'theatre');
      await sideFrame(page, 'war-focus');
      assert.equal(await b.getAttribute('aria-pressed'), 'true');
      const side = await rect(page, '#side'), stage = await rect(page, '#stage');
      assert.ok(Math.abs(side.w - width) <= 2 && side.h >= height * 0.6, `${width}: the page fills the screen (${JSON.stringify(side)})`);
      assert.equal(stage.w, 0, `${width}: the film is out of sight`);
      assert.equal(await page.locator('#captions').isHidden(), true);
      assert.equal(await page.locator('#controls').isVisible(), true, 'the controls stay, to play, pause and come back');
      // The film moves on, and the page follows it.
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => document.querySelector('#side iframe[data-module="war-focus"]').contentWindow.location.hash === '#war=ww2&m=1940-05');
      // G again: back as it was, out of full screen and with Split view off again.
      await page.keyboard.press('g');
      await page.waitForFunction(() => !document.fullscreenElement);
      assert.equal(await b.getAttribute('aria-pressed'), 'false');
      assert.equal(await page.locator('#split').getAttribute('aria-pressed'), 'false', 'Split view off, as before');
      assert.equal(await page.locator('#side').isHidden(), true);
      assert.ok((await rect(page, '#stage')).w > 0, 'the film is back');
      assert.doesNotMatch(await page.evaluate(() => location.hash), /split=1/);
      // From the film's own full screen with Split view on, G and G again come back to that full screen, pane beside.
      await page.keyboard.press('v');
      await sideFrame(page, 'war-focus');
      await barIn(page); // at 1,400 px the button lies under the pane
      await page.click('#fullscreen');
      await page.waitForFunction(() => document.fullscreenElement?.id === 'theatre');
      await page.keyboard.press('g');
      await page.waitForFunction(() => document.querySelector('#theatre').hasAttribute('data-page-only'));
      assert.equal((await rect(page, '#stage')).w, 0);
      await page.keyboard.press('G');
      await page.waitForFunction(() => !document.querySelector('#theatre').hasAttribute('data-page-only'));
      assert.equal(await page.evaluate(() => document.fullscreenElement?.id), 'theatre', 'still the film\'s full screen');
      assert.ok((await rect(page, '#stage')).w > 0);
      assert.equal(await page.locator('#split').getAttribute('aria-pressed'), 'true', 'Split view on, as before');
      // Escape (here F, as the browser keeps Escape) leaves Page only and full screen at once.
      await page.keyboard.press('g');
      await page.waitForFunction(() => document.querySelector('#theatre').hasAttribute('data-page-only'));
      await page.keyboard.press('f');
      await page.waitForFunction(() => !document.fullscreenElement);
      assert.equal(await b.getAttribute('aria-pressed'), 'false');
      assert.equal(await page.evaluate(() => document.querySelector('#theatre').hasAttribute('data-page-only')), false);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});


/* ---- What the catalogues claim (the review of 12 November 2026): the Wars maps are illustrative; a party's film says
   where its story stops; what can be watched stands apart from what is in preparation; Geopolitical Events says how it
   differs from Political Events, with a film of each; Great Thinkers' courses are short introductions, each linked to
   the thinker's own book where Bibliotheca's shelf holds one. */
import { CATEGORIES, categoryOf, spanLabel, courseWords, cutoffYear, narratedYears } from '../kino/lib/format.js';

test('catalogue: the Wars maps are said to be illustrative, which is what every war film\'s maps are', () => {
  const note = categoryOf('wars').note;
  assert.match(note, /^The maps are illustrative\./);
  assert.match(note, /present-day borders/);
  assert.match(note, /they are not historical boundary or front-line data\.$/);
  // True of the films: every war film draws its maps (present-day borders, world-atlas), and its fronts are sketches.
  const wars = docs.filter(d => d.category === 'wars');
  assert.ok(wars.length && wars.every(d => flatScenes(d).some(s => s.visual.kind === 'map')));
  assert.match(readFileSync(join(ROOT, 'kino/README.md'), 'utf8'), /Maps use present-day borders for orientation/);
  assert.equal(read('kino/data/index.json').categories.find(c => c.id === 'wars').note, note, 'the built catalogue carries it');
  for (const c of CATEGORIES.filter(c => c.id !== 'wars')) assert.equal(c.note, undefined, `${c.id}: no note of its own`);
});

test('catalogue: Geopolitical Events says how it differs from Political Events, with a film of each by its title', () => {
  const geo = categoryOf('geopolitical-events');
  assert.match(geo.dek, /Political Events follows how a country is governed, as in .+; Geopolitical Events follows how states stand towards one another, as in .+\.$/);
  for (const [cat, id] of Object.entries(geo.examples)) {
    const d = ctx.docs.get(id);
    assert.equal(d?.category, cat, `${id} is a ${cat} film`);
    assert.ok(geo.dek.toLowerCase().includes(d.title.replace(/, \d{4}(–\d{4})?$/, '').toLowerCase()), `the dek names ${d.title}`);
  }
  assert.doesNotMatch(geo.dek, /partitions/, 'the Partition of India is a Political Events film');
});

test('scripts: a party\'s film says where its story stops, no earlier than the last year it names', () => {
  const parties = docs.filter(d => d.category === 'political-parties');
  assert.ok(parties.length >= 3);
  for (const d of parties) {
    const y = cutoffYear(d.cutoff);
    assert.ok(Number.isInteger(y), `${d.id}: cutoff ${d.cutoff}`);
    assert.equal(y, Math.max(...narratedYears(d)), `${d.id}: the cutoff is the last year its narration names`);
    assert.equal(spanLabel(d), `From ${d.era[0]} · told to ${d.cutoff}`);
  }
  assert.deepEqual(Object.fromEntries(parties.map(d => [d.id, d.cutoff])), { 'chinese-communist-party': '2022', 'institutional-revolutionary-party': '2024', 'liberal-democratic-party-japan': 'February 2026' });
  // The second reader (14 November 2026): the CCP card reads "told to 2022" while its summary gives the membership the
  // party reported in 2025 (the opening scene's source, cpc-2025), so the summary dates that figure.
  const ccp = parties.find(d => d.id === 'chinese-communist-party');
  assert.ok(ccp.scenes.find(s => s.id === 'opening').cites.includes('cpc-2025') && ccp.sources.find(s => s.id === 'cpc-2025').year === 2025);
  assert.match(ccp.summary, /more than 100 million members by its own count in 2025\./);
  assert.equal(read('kino/data/index.json').docs.find(e => e.id === 'chinese-communist-party').summary, ccp.summary, 'the built catalogue carries it');
  // The validator holds every party film to it.
  const pri = clone(ctx.docs.get('institutional-revolutionary-party'));
  delete pri.cutoff;
  assert.ok(validateScript(pri, ctx).errors.some(e => /^cutoff: a party documentary says where its story stops/.test(e)));
  assert.ok(validateScript({ ...pri, cutoff: '2018' }, ctx).errors.some(e => /2018 is earlier than 2024, which the narration names/.test(e)));
  assert.ok(validateScript({ ...pri, cutoff: 'Spring 2024' }, ctx).errors.some(e => /^cutoff: a year, or a month and year/.test(e)));
  assert.deepEqual(validateScript({ ...pri, cutoff: 'June 2024' }, ctx).errors, []);
  assert.equal(spanLabel({ era: [1939, 1945] }), '1939–1945');
  assert.equal(spanLabel({ era: [1962, 1962] }), '1962');
  // The built catalogue carries each cutoff, for the cards.
  for (const e of read('kino/data/index.json').docs) assert.equal(e.cutoff, ctx.docs.get(e.id).cutoff, e.id);
});

test('catalogue: Great Thinkers\' courses are short introductions, linked to the thinker\'s own books on the shelf', () => {
  const index = read('kino/data/index.json'), courses = index.docs.filter(d => d.category === 'great-thinkers');
  assert.match(categoryOf('great-thinkers').dek, /^Short introductions to the great minds/);
  const words = courseWords(courses), mins = [...new Set(courses.map(d => d.minutes))];
  assert.equal(words, `Each runs ${mins.length === 1 ? `about ${mins[0]} minutes` : `${Math.min(...mins)} to ${Math.max(...mins)} minutes`}, in parts, with a short quiz at the end, and links to the thinker’s own book where Bibliotheca’s shelf holds one.`);
  // Each course's books are the shelf's books by its subject, by the author's Wikidata ID in each book's own file.
  const shelf = read('bibliotheca/data/index.json').books.map(b => ({ slug: b.slug, title: b.title, author: read(`bibliotheca/data/books/${b.slug}.json`).author.qid }));
  for (const d of courses) {
    const want = shelf.filter(b => d.subjects.some(s => s.qid === b.author)).map(({ slug, title }) => ({ slug, title }));
    assert.deepEqual(d.books || [], want, d.id);
  }
  assert.deepEqual(Object.fromEntries(courses.map(d => [d.id, (d.books || []).map(b => b.slug)])), { 'niccolo-machiavelli': ['the-prince', 'discourses-on-livy'], 'adam-smith': ['wealth-of-nations-1', 'wealth-of-nations-2', 'theory-of-moral-sentiments'], 'karl-marx': ['communist-manifesto', 'eighteenth-brumaire', 'eastern-question', 'free-trade'] });
  // Since 20 December 2026 the Marx course also links his free-trade speech (Brussels, 1848; step 8e, the D1 articles).
  // Since 24 December 2026 the Machiavelli course also links his Discourses on Livy (step 8's books).
  // Since 25 December 2026 the Marx course also links his Eighteenth Brumaire of Louis Bonaparte and The Eastern Question (step 8's books).
  assert.ok(index.docs.filter(d => d.category !== 'great-thinkers').every(d => !d.books), 'only courses link to books');
  assert.doesNotMatch(courseWords([{ minutes: 6 }]), /book/, 'no promise of a book where the shelf has none');
  const reg = JSON.parse(readFileSync(join(ROOT, 'registry.json'), 'utf8')).suites.find(s => s.id === 'kino').modules.find(m => m.id === 'kino-great-thinkers');
  assert.match(reg.description, /^Short introductions/);
});

test('page: what each catalogue says: illustrative maps, cutoffs, ready apart from in preparation, books for courses', PAGE, async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const open = async cat => { await page.goto(`${BASE}/kino/index.html?cat=${cat}`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.kn-card', { timeout: 20000 }); };
    await open('wars');
    assert.equal(await page.textContent('#cat-note'), categoryOf('wars').note);
    await open('political-events');
    assert.equal(await page.isVisible('#cat-note'), false, 'the note is the Wars catalogue\'s');
    await open('political-parties');
    const meta = await page.$$eval('.kn-card', cs => Object.fromEntries(cs.map(c => [c.dataset.doc, c.querySelector('.meta').textContent])));
    assert.match(meta['institutional-revolutionary-party'], /^From 1929 · told to 2024 · /);
    assert.match(meta['liberal-democratic-party-japan'], /^From 1955 · told to February 2026 · /);
    await page.goto(`${BASE}/kino/index.html?cat=political-parties#doc=chinese-communist-party`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#player:not([hidden]) #doc-cutoff:not([hidden])', { timeout: 20000 });
    assert.equal(await page.textContent('#doc-cutoff'), 'This film tells the story to 2022: what happened after that is not in it.');
    assert.match(await page.textContent('#doc-meta'), /^From 1921 · told to 2022 · /);
    await open('political-figures');
    assert.equal(await page.textContent('#ready-h'), 'Ready to watch');
    assert.ok(await page.isVisible('#planned'));
    assert.equal(await page.textContent('#planned-note'), 'Not made yet: these titles are in preparation and cannot be watched.');
    // Nothing in preparation is a link or plays: the films to watch are cards, under their own heading, above.
    assert.equal(await page.locator('#planned a, #planned .play').count(), 0);
    assert.ok(await page.evaluate(() => document.querySelector('#ready-h').compareDocumentPosition(document.querySelector('#planned')) & Node.DOCUMENT_POSITION_FOLLOWING));
    await open('great-thinkers');
    assert.match(await page.textContent('#cat-dek'), /^Short introductions to the great minds .* Each runs about 6 minutes, in parts, with a short quiz at the end, and links to the thinker’s own book/);
    const books = await page.$$eval('.kn-cell', cells => cells.map(c => [c.querySelector('.kn-card').dataset.doc, [...c.querySelectorAll('.kn-book')].map(a => [a.textContent, a.getAttribute('href'), a.target])]));
    const smith = Object.fromEntries(books)['adam-smith'];
    // (and, since 24 December 2026, his Theory of Moral Sentiments, on the shelf with step 8's Batch 6)
    assert.deepEqual(smith.map(b => b[0]), ['Read the full book: The Wealth of Nations, Volume I, in Bibliotheca →', 'Read the full book: The Wealth of Nations, Volume II, in Bibliotheca →', 'Read the full book: The Theory of Moral Sentiments, in Bibliotheca →']);
    assert.equal(smith[0][1], `${BASE}/bibliotheca/neo/index.html#book=wealth-of-nations-1`);
    assert.equal(smith[0][2], '_blank', 'on its own, a new tab');
    assert.match(await page.$eval('.kn-card[data-doc="adam-smith"] .meta', m => m.textContent), /^Short introduction · 1723–1790 · 6 min · 3 parts/);
    // Inside the shell the book opens in Bibliotheca's reader, Augmented Books, through the shell.
    await page.setContent(`<iframe title="Kino" src="${BASE}/kino/index.html?cat=great-thinkers#doc=niccolo-machiavelli" style="width:1250px;height:850px;border:0"></iframe>`);
    const frame = await (await page.waitForSelector('iframe')).contentFrame();
    await frame.waitForSelector('#doc-books:not([hidden]) .kn-book', { timeout: 20000 });
    // The Prince and, since 24 December 2026, the Discourses on Livy (step 8's Batch 2), each through the shell.
    const links = await frame.locator('#doc-books .kn-book').evaluateAll(as => as.map(a => [a.getAttribute('href'), a.getAttribute('target')]));
    assert.deepEqual(links, ['the-prince', 'discourses-on-livy'].map(slug => [`${BASE}/#/bibliotheca/neo-classic?at=${encodeURIComponent(`${BASE}/bibliotheca/neo/index.html#book=${slug}`)}`, '_top']));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

/* ---- AC-9 (Jude, October and 16 November 2026): the war films show every country that fought, where the sources allow.
   The coverage script's war-film and war-scene gaps (integration/scripts/coverage.mjs), worked out for these three
   films from this repository's data alone: War Focus, the Retrospective Battlefield (UCDP/PRIO's parties to each war)
   and the films themselves. */
let warGapsMemo;
function warGaps() {
  warGapsMemo ??= (async () => {
    const { makeResolvers, warFocusWar, retroWar, kinoFilms, warFilmGaps } = await import('../integration/scripts/coverage.mjs');
    const { COUNTRIES: names } = await import('../analytics/lib/countries.js');
    await import('../design/prp-focus.js');
    const cal = await import('../calendar/scripts/countries.mjs');
    const { readAt } = await import('../kino/lib/links.js');
    // Since 20 November 2026 on free data, as the coverage script reads it: Natural Earth's countries and small states,
    // Cliopatria's recognised borders, and the Retrospective Battlefield's places by Wikidata item.
    const { recognisedShapes } = await import('../integration/scripts/coverage.mjs');
    const places = read('battlefield/history/data/places.json'), history = read('battlefield/history/data/wars.json');
    const R = makeResolvers({ national: read('national/data/index.json').countries, names, focus: globalThis.PRPFocus, normaliseCountry: cal.normaliseCountry,
      historical: read('kino/data/iso.json').historical, boundaries: read('headlines/boundaries.json'),
      countries: read('omni/data/base/countries.topo.json'), small: read('omni/data/base/small-states.json').points,
      recognised: recognisedShapes([read('omni/data/borders/1900-1999.topo.json'), read('omni/data/borders/2000-2024.topo.json')]),
      places: places.places, oldCountries: places.oldCountries });
    const wfList = read('battlefield/focus/data/index.json').wars.map(m => warFocusWar(read(`battlefield/focus/data/wars/${m.id}.json`), R));
    const wf = new Map(wfList.map(w => [w.id, w]));
    const rb = new Map(history.wars.map(w => retroWar(w, R)).map(w => [w.id, w]));
    const rbOld = { ...history.oldIds, ...Object.fromEntries(Object.entries(history.oldWithin || {}).map(([o, [q]]) => [o, q])) };
    const films = ['korean-war', 'vietnam-war', 'winston-churchill', 'ww2-europe'].map(id => ctx.docs.get(id)).map(doc => ({ meta: { id: doc.id, category: doc.category, title: doc.title }, doc }));
    const k = kinoFilms(films, R, { flatScenes, readAt, wfWars: new Map(wfList.map(w => [w.id, { qid: w.qid, bf: rbOld[w.bf] || w.bf }])), rbWars: rb, rbOld });
    const gaps = warFilmGaps(k.films, new Map(k.pieces.map(p => [p.id, p])), { wf, rb }, R);
    const find = id => gaps.find(g => g.piece === id) || { countries: [], states: [], scenes: [] };
    // What a scene shows, as the coverage script reads it: the countries it draws and the places it marks.
    find.shown = (film, scene) => { const s = k.films.find(f => f.id === film).scenes.find(x => x.id === scene); return new Set([...s.map, ...s.point]); };
    find.R = R;
    return find;
  })();
  return warGapsMemo;
}
// Refresh pins (27 November 2026): this file is the War Focus refresh's own test step, run on the new data before it
// commits. A country of a war that is on a side comes from VM's tables (battlefield/focus/scripts/wars.mjs) and is held
// to the film always; one that only a battle's place puts in the war comes from Wikidata's coordinates and part-of links,
// so a battle added or moved there next month would stop the refresh until a film is rewritten. Such a country is held to
// the film while War Focus's files are those committed when its index was stamped on 27 November, the files the films
// were checked against (tests/tools/as-built.mjs). The Master Index's "battle entries" are War Focus battle places too
// (coverage.mjs: a battle-place country whose battle the lake also holds), and are treated like them; warGaps passes no
// Master Index battles, so here they do not arise. The same holds of a map scene: a country it leaves grey that only War
// Focus battles of that month put in its view (sceneGap's why: the battles' names) is held while the files are those of
// 27 November; one that UCDP's events (a pinned release) or the Retrospective Battlefield's year ("fought over that
// year") put there is held always. (sceneGap keeps three names at most, battles first, so a country with three battle
// names and UCDP events as well counts as battles only.)
const { builtOn } = await import('./tools/as-built.mjs');
const FOCUS_AS_BUILT = builtOn(read('battlefield/focus/data/index.json').generated, '2026-11-27');
const fromBattlesOnly = (g, c) => Object.entries(g.evidence?.[c] || {}).every(([piece, why]) => (piece.startsWith('war-focus:') && /battle or event place/.test(why)) || (piece === 'master-index' && why === 'battle entries'));
const filmGaps = (g, asBuilt = FOCUS_AS_BUILT) => asBuilt ? g.countries : g.countries.filter(c => !fromBattlesOnly(g, c));
const FOCUS_BATTLE_NAMES = new Set(read('battlefield/focus/data/index.json').wars.flatMap(m => read(`battlefield/focus/data/wars/${m.id}.json`).battles.map(b => b.n)));
const sceneGaps = (g, asBuilt = FOCUS_AS_BUILT, names = FOCUS_BATTLE_NAMES) => asBuilt ? g.scenes
  : g.scenes.map(s => ({ ...s, missing: s.missing.filter(c => !(s.why?.[c] || []).every(l => names.has(l))) })).filter(s => s.missing.length || s.states.length);
test('coverage rule: a country a side or the Retrospective Battlefield puts in a war is always held to the film; one only a War Focus battle place puts there is not, after a later build', () => {
  const g = { countries: ['ETH', 'JPN', 'CHN', 'LAO'], evidence: {
    ETH: { 'war-focus:korean-war': 'on a side' },
    JPN: { 'war-focus:korean-war': '2 battle or event places' },
    CHN: { 'war-focus:korean-war': '1 battle or event place', 'retrospective-battlefield:korean-war': 'fought there' },
    LAO: { 'war-focus:vietnam-war': '1 battle or event place', 'master-index': 'battle entries' } } };
  assert.deepEqual(g.countries.filter(c => !fromBattlesOnly(g, c)), ['ETH', 'CHN']);
  assert.deepEqual(filmGaps(g, true), ['ETH', 'JPN', 'CHN', 'LAO']);
  assert.deepEqual(filmGaps(g, false), ['ETH', 'CHN']);
});
test('coverage rule: a scene\'s grey country that only War Focus battles put in view is not held after a later build; UCDP\'s events and the Retrospective\'s year always are', () => {
  const names = new Set(['Battle of X', 'Battle of Y']);
  const g = { scenes: [
    { scene: 'a', missing: ['JPN', 'CHN', 'KOR'], why: { JPN: ['Battle of X'], CHN: ['Battle of X', 'UCDP events'], KOR: ['fought over that year'] }, states: [] },
    { scene: 'b', missing: ['MNG'], why: { MNG: ['Battle of X', 'Battle of Y'] }, states: [] },
    { scene: 'c', missing: ['LAO'], why: { LAO: ['Battle of Y'] }, states: [{ code: 'SUN', name: 'Soviet Union', why: ['fought over that year'] }] }] };
  assert.deepEqual(sceneGaps(g, true, names), g.scenes);
  assert.deepEqual(sceneGaps(g, false, names).map(s => [s.scene, s.missing, s.states.map(x => x.code)]), [['a', ['CHN', 'KOR'], []], ['c', [], ['SUN']]]);
});
const UN_COMBAT = 'AUS BEL CAN COL ETH FRA GBR GRC LUX NLD NZL PHL THA TUR USA ZAF'.split(' ');
const VIETNAM_ALLIES = 'AUS KOR NZL PHL THA USA'.split(' ');
const lit = s => new Set([...(s.focus?.countries || []), ...(s.visual.groups || []).flatMap(g => g.countries)]);

test('coverage: the Korean War film shows the sixteen countries that sent combat forces, and the Soviet Union', async () => {
  const g = (await warGaps())('kino:wars/korean-war');
  assert.deepEqual(filmGaps(g), [], 'countries of the war the film never shows');
  assert.deepEqual(sceneGaps(g), [], 'scenes that leave a fighting country grey');
  // The Soviet Union (UCDP/PRIO lists it on the North's side) is shown since Jude's choice 12 (17 November 2026).
  assert.deepEqual(g.states.map(s => s.name), [], 'historical states of the war the film never shows');
  const scenes = flatScenes(ctx.docs.get('korean-war')), i = scenes.findIndex(s => s.id === 'united-nations');
  const next = scenes[i + 1];
  assert.equal(scenes[i].visual.kind, 'summary', 'resolution 83 is still summarised');
  assert.equal(next.visual.kind, 'map', 'a map follows the Security Council');
  for (const c of UN_COMBAT) assert.ok(lit(next).has(c), `${next.id}: ${c} is lit`);
  for (const c of ['SUN', 'RUS', 'DNK', 'IND', 'ITA', 'NOR', 'SWE']) assert.ok(!lit(next).has(c), `${next.id}: ${c} is not one of the sixteen`);
  assert.ok(next.cites.includes('ucdp-prio'), 'the parties come from UCDP/PRIO');
});

test('coverage: the Vietnam War film shows France, South Vietnam\'s allies and North Korea, and Laos at Tet', async () => {
  const g = (await warGaps())('kino:wars/vietnam-war');
  assert.deepEqual(filmGaps(g), [], 'countries of the war the film never shows');
  assert.deepEqual(sceneGaps(g).map(s => [s.scene, s.missing]), [], 'the Tet scene and every other leave no fighting country grey');
  assert.deepEqual(g.states, []);
  const scenes = flatScenes(ctx.docs.get('vietnam-war')), by = id => scenes.find(s => s.id === id);
  const french = scenes.find(s => s.link?.at === 'battlefield/focus/index.html#war=first-indochina&m=1946-12');
  assert.ok(french && french.visual.kind === 'map' && lit(french).has('FRA'), 'the First Indochina War scene lights France');
  const allies = scenes.find(s => s.visual.kind === 'map' && VIETNAM_ALLIES.every(c => lit(s).has(c)));
  assert.ok(allies, 'a map lights the United States and the five allies that sent forces');
  assert.ok(lit(allies).has('PRK'), 'and North Korea, on the North\'s side');
  assert.ok(lit(by('tet')).has('LAO'), 'Tet lights Laos');
  assert.equal(by('independence').visual.kind, 'summary', 'the declaration is still summarised');
});

test('coverage: Churchill\'s Battle of Britain lights Norway, then occupied', async () => {
  const g = (await warGaps())('kino:political-figures/winston-churchill');
  assert.deepEqual(sceneGaps(g).map(s => [s.scene, s.missing]), []);
  assert.ok(lit(flatScenes(ctx.docs.get('winston-churchill')).find(s => s.id === 'battle-of-britain')).has('NOR'));
});

test('sources: the war films name UCDP/PRIO\'s Armed Conflict Dataset for the parties to each war', () => {
  for (const id of ['korean-war', 'vietnam-war']) {
    const s = ctx.docs.get(id).sources.find(x => x.id === 'ucdp-prio');
    assert.ok(s && s.kind === 'web' && s.url === 'https://ucdp.uu.se/downloads/', `${id}: the UCDP/PRIO source`);
    assert.equal(shortCite(s), 'UCDP/PRIO');
  }
});

// AC-9 review R1: a summary card stays up only while its narration plays, so the card never holds more words than the
// narration under it (vietnam-war/independence spoke 30 words under a 42-word card when the French war moved out).
test('summary cards: no card holds more words than the narration it is shown under', () => {
  for (const d of ctx.docs.values()) for (const s of flatScenes(d)) if (s.visual.kind === 'summary')
    assert.ok(wordCount(s.narration || '') >= wordCount(s.visual.text || ''), `${d.id}/${s.id}: ${wordCount(s.narration || '')} words spoken under a ${wordCount(s.visual.text || '')}-word card`);
});

/* ---- AC-10 (Jude, October and 16 November 2026): the Second World War film left Africa out. The North Africa and
   Italy scene lights North Africa and Malta and draws the Balkans and France; a new scene maps Africa's war,
   1940–1943; the two-fronts and Berlin scenes show the countries their War Focus months were fought in. The title
   and id stay as they are (a new title waits for Jude's choice 12), and no Asia and Pacific scene is added. */
const WW2_AFRICA = new Set([...read('national/data/index.json').countries.filter(c => c.region === 'Sub-Saharan Africa').map(c => c.iso3), 'DZA', 'EGY', 'LBY', 'MAR', 'TUN', 'DJI', 'ESH']);
const ww2Scene = id => flatScenes(ctx.docs.get('ww2-europe')).find(s => s.id === id);

test('coverage: the Second World War film leaves no African country of its war grey, and no scene leaves a fighting country grey', async () => {
  const g = (await warGaps())('kino:wars/ww2-europe');
  assert.deepEqual(filmGaps(g).filter(c => WW2_AFRICA.has(c)), [], 'African countries of the war the film never shows');
  assert.deepEqual(g.states.filter(s => s.successors.some(c => WW2_AFRICA.has(c))).map(s => s.name), [], 'African territories of the war (Ruanda-Urundi) the film never shows');
  assert.deepEqual(sceneGaps(g).map(s => [s.scene, s.missing, s.states.map(x => x.name)]), [], 'scenes that leave a fighting country grey');
});

test('ww2-europe: the North Africa and Italy scene lights North Africa and Malta, takes in Morocco, and draws the Balkans and France', async () => {
  const s = ww2Scene('mediterranean'), shown = (await warGaps()).shown('kino:wars/ww2-europe', 'mediterranean');
  for (const c of ['EGY', 'LBY', 'TUN', 'DZA', 'MAR', 'MLT']) assert.ok(lit(s).has(c), `${c} is lit`);
  for (const c of ['ALB', 'GRC', 'FRA', 'ITA']) assert.ok(lit(s).has(c), `${c} is drawn`);
  assert.ok(lit(s).has('YUG'), 'Yugoslavia is drawn as the state it was, by its present-day shapes');
  for (const c of HISTORICAL.YUG) assert.ok(shown.has(c), `Yugoslavia's ${c} is drawn`);
  assert.ok(s.focus.bbox[0] <= -13 && s.focus.bbox[1] <= 28, `the view takes in Morocco: ${s.focus.bbox}`);
});

test('ww2-europe: a map of Africa\'s war, 1940–1943, with each territory lit on the side it was on', async () => {
  const scenes = flatScenes(ctx.docs.get('ww2-europe')), i = scenes.findIndex(s => s.id === 'africa');
  assert.ok(i > 0, 'the scene is there');
  const s = scenes[i];
  assert.equal(scenes[i - 1].id, 'mediterranean', 'after North Africa and Italy');
  assert.equal(s.title, 'Africa\'s war, 1940–1943');
  assert.equal(s.visual.kind, 'map');
  const tone = c => s.visual.groups.find(g => g.countries.includes(c))?.tone;
  // Held by Italy (East Africa, with British Somaliland from August 1940) or for Vichy France (Dakar, Gabon, Madagascar)
  // when the Allies attacked them: the Axis tone. The Allied territories, Free French Chad among them: the Allies' tone.
  for (const c of ['ERI', 'ETH', 'SOM', 'SEN', 'GAB', 'MDG']) assert.equal(tone(c), 2, `${c}: held by Italy or for Vichy when attacked`);
  for (const c of ['SDN', 'KEN', 'TCD', 'BWA', 'COD', 'GHA', 'GMB', 'LSO', 'MWI', 'NAM', 'NGA', 'SLE', 'SWZ', 'TZA', 'UGA', 'ZAF', 'ZMB', 'ZWE', 'RWA', 'BDI']) assert.equal(tone(c), 1, `${c}: on the Allied side`);
  // Spanish Guinea belonged to neutral Spain: it is on neither side, so it is not lit (a marker shows the British raid
  // there, which War Focus records).
  assert.ok(!lit(s).has('GNQ'), 'Spanish Guinea, a neutral\'s colony, is not lit');
  assert.ok(s.focus.points.some(p => /Fernando Po/.test(p[2]) && /neutral/.test(p[2])), 'the raid at Fernando Po is marked, and called neutral ground');
  assert.match(s.link?.at || '', /^battlefield\/focus\/index\.html#war=ww2&m=194[0-3]-\d{2}$/, 'it links a War Focus month of the war in Africa');
  assert.ok(s.cites.length >= 2 && s.cites.every(c => ctx.docs.get('ww2-europe').sources.some(x => x.id === c)), 'its sources are the film\'s');
  const n = countSentences(s.narration);
  assert.ok(n >= 2 && n <= 5, `${n} sentences`);
  assert.doesNotMatch(s.narration, /["“”]/, 'no quotation');
});

test('ww2-europe: two fronts shows Italy, Romania and Bosnia, and Berlin the Netherlands and Czechia, each told in the narration', async () => {
  const W = await warGaps();
  const two = W.shown('kino:wars/ww2-europe', 'two-fronts'), berlin = W.shown('kino:wars/ww2-europe', 'berlin');
  for (const c of ['BIH', 'ITA', 'ROU']) assert.ok(two.has(c), `two-fronts shows ${c}`);
  for (const c of ['CZE', 'NLD']) assert.ok(berlin.has(c), `berlin shows ${c}`);
  assert.match(ww2Scene('two-fronts').narration, /Rome/);
  assert.match(ww2Scene('two-fronts').narration, /Romania/);
  assert.match(ww2Scene('two-fronts').narration, /Bosnia/);
  assert.match(ww2Scene('berlin').narration, /Netherlands/);
  assert.match(ww2Scene('berlin').narration, /Brno|Moravia|Czech/);
});

test('ww2-europe: the id is unchanged, and no Asia and Pacific scene is added', () => {
  const d = ctx.docs.get('ww2-europe');
  assert.equal(d.id, 'ww2-europe');
  const ASIA = new Set(['JPN', 'CHN', 'IND', 'MMR', 'PHL', 'IDN', 'AUS', 'USA', 'KOR', 'PRK', 'VNM', 'THA', 'MYS', 'SGP', 'PNG']);
  for (const s of flatScenes(d)) {
    for (const c of lit(s)) assert.ok(!ASIA.has(c), `${s.id} lights ${c}`);
    if (s.focus?.bbox) assert.ok(s.focus.bbox[2] <= 60, `${s.id}: its view reaches east of 60°`);
  }
  assert.equal(flatScenes(d).length, 15);
  assert.match(d.summary, /Fifteen scenes/);
});

/* ---- AC-10's review (17 November 2026): one colour rule for the territories the Allies attacked, scenes of the film's
   own length, keys that say what they mean, citations a viewer can tell apart, and a key that leaves Morocco clear. */
test('ww2-europe: North Africa and Africa\'s war colour the territories the Allies attacked by one rule: held by the Axis, Italy or for Vichy when attacked', () => {
  const tone = (id, c) => ww2Scene(id).visual.groups.find(g => g.countries.includes(c));
  // Vichy's North Africa (Torch), Axis Tunisia, Italian Libya and East Africa, and Vichy's Dakar, Gabon and Madagascar.
  for (const [id, cs] of [['mediterranean', ['MAR', 'DZA', 'TUN', 'LBY']], ['africa', ['ERI', 'ETH', 'SOM', 'SEN', 'GAB', 'MDG']]])
    for (const c of cs) {
      const g = tone(id, c);
      assert.equal(g?.tone, 2, `${id}: ${c} in the tone of the side that held it`);
      assert.match(g.label, /when the Allies attacked/, `${id}: ${c}'s key says the colour is who held it when attacked`);
    }
  // No key colours a territory by the side it ended up on.
  for (const id of ['mediterranean', 'africa']) for (const g of ww2Scene(id).visual.groups) assert.doesNotMatch(g.label, /taken by the Allies/, `${id}: ${g.label}`);
});

test('ww2-europe: every scene keeps the film\'s length (85 words at most), and two fronts tells 1944 in date order', () => {
  for (const s of flatScenes(ctx.docs.get('ww2-europe'))) assert.ok(wordCount(s.narration) <= 85, `${s.id}: ${wordCount(s.narration)} words`);
  const n = ww2Scene('two-fronts').narration, at = w => n.indexOf(w);
  assert.ok(at('Drvar') >= 0 && at('Drvar') < at('Normandy') && at('Normandy') < at('Bagration') && at('Bagration') < at('Romania'), 'Drvar (May), Normandy (June), Bagration (June), Romania (August)');
});

test('ww2-europe: the keys say what they mean: Libya is not kept in the Axis to September 1943, and Britain\'s African colonies are the Empire\'s', () => {
  for (const g of ww2Scene('mediterranean').visual.groups) if (g.countries.includes('LBY')) assert.doesNotMatch(g.label, /September 1943/, g.label);
  const allied = ww2Scene('africa').visual.groups.find(g => g.countries.includes('KEN'));
  assert.match(allied.label, /British Empire/);
});

test('ww2-europe: no scene cites two sources by the same short form, and every source is one a reader can open or find', () => {
  const d = ctx.docs.get('ww2-europe');
  for (const s of flatScenes(d)) {
    const short = (s.cites || []).map(id => shortCite(d.sources.find(x => x.id === id)));
    assert.deepEqual(short.filter((x, i) => short.indexOf(x) !== i), [], `${s.id}: ${short.join('; ')}`);
  }
  // countrystudies.us (a private copy of the Library of Congress's country studies) could not be reached to check it.
  assert.ok(!d.sources.some(x => /countrystudies\.us/.test(x.url || '')), 'no source at countrystudies.us');
});

// K2 (17 November 2026): at 1280 × 720 and 1024 × 768 the stage is under 760 px wide, and the key, at its legible
// minimum, wrapped over Algeria, Morocco and Namibia; there it moves under the stage, into the captions, as on phones.
// At 1440 × 900 and 1920 × 1080 it stays on the map, as before, and covers no lit country; except Africa's at 1440,
// which reached under the paused Play button and so goes under the stage (the second reader's F3, 17 November 2026).
test('page: the map key of North Africa and of Africa\'s war covers no lit country at 1024, 1280, 1440 and 1920 px', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const [width, height, wide] of [[1024, 768, false], [1280, 720, false], [1440, 900, true], [1920, 1080, true]]) for (const id of ['mediterranean', 'africa']) {
      const onStage = wide && !(width === 1440 && id === 'africa');
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(`${BASE}/kino/index.html?cat=wars#doc=ww2-europe&s=${id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.kn-stage svg.kn-map path.c.t2', { timeout: 30000 });
      // The view glides to the scene's frame: wait until it has stopped.
      await page.waitForFunction(() => new Promise(r => { const w = () => document.querySelector('.kn-stage svg.kn-map g.world')?.getAttribute('transform'); const a = w(); setTimeout(() => r(a && a === w()), 600); }), null, { timeout: 20000, polling: 700 });
      const at = await page.evaluate(() => {
        const st = document.querySelector('.kn-stage'), key = st.querySelector('.kn-legend'), below = document.querySelector('#cap-foot .legend-key');
        const shown = el => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
        const out = [];
        if (shown(key)) {
          const lb = key.getBoundingClientRect();
          for (const p of st.querySelectorAll('svg.kn-map path.c[data-iso]')) {
            if (!/\bt[123]\b/.test(p.getAttribute('class'))) continue;
            const len = p.getTotalLength(), m = p.getScreenCTM(); let u = 0;
            for (let i = 0; i < 300; i++) { const q = p.getPointAtLength(len * i / 300), x = m.a * q.x + m.c * q.y + m.e, y = m.b * q.x + m.d * q.y + m.f; if (x > lb.left && x < lb.right && y > lb.top && y < lb.bottom) u++; }
            if (u) out.push(`${p.dataset.iso} ${Math.round(u / 3)}%`);
          }
        }
        return { under: out, onStage: shown(key), below: shown(below), rows: key.children.length, belowRows: below?.children.length, belowTop: below && Math.round(below.getBoundingClientRect().top - st.getBoundingClientRect().bottom) };
      });
      assert.deepEqual(at.under, [], `${id} at ${width} px: lit outline under the key`);
      assert.equal(at.onStage, onStage, `${id} at ${width} px: the key is ${onStage ? 'on the map' : 'under the stage'}`);
      assert.equal(at.below, !onStage, `${id} at ${width} px: the captions' key ${onStage ? 'is hidden' : 'shows'}`);
      assert.equal(at.belowRows, at.rows, `${id}: the captions' key has every row of the map's`);
      if (!onStage) assert.ok(at.belowTop >= 0, `${id} at ${width} px: the key is under the stage, not over it`);
      await page.close();
    }
  } finally { await browser.close(); }
});

/* ---- Small corrections (17 November 2026). K1: world-atlas's 1:110m map draws Somaliland as a shape of its own with no
   ISO id. Somaliland is not one of VM's countries; internationally it is part of Somalia, and in the films' years it was
   British Somaliland, so a film that lights SOM lights that shape too (Italy overran it in August 1940: the marker
   "Berbera, August 1940" stands in it). */
test('map: the shape world-atlas draws as Somaliland, with no ISO id, is given to SOM; Kosovo keeps its own code', () => {
  const iso = read('kino/data/iso.json');
  assert.equal(iso.byName.SOM, 'Somaliland', 'iso.json gives the Somaliland shape to SOM');
  assert.equal(iso.byName.XKX, 'Kosovo');
  assert.deepEqual(iso.byName, BY_NAME, 'iso.json is the builder\'s table');
  // Every film that lights SOM reads truly with British Somaliland lit too.
  const som = docs.flatMap(d => flatScenes(d).filter(s => lit(s).has('SOM')).map(s => `${d.id}/${s.id}`)).sort();
  assert.deepEqual(som, ['end-of-empire-in-africa/empires', 'end-of-empire-in-africa/year-of-africa', 'ww2-europe/africa'],
    'a new film that lights SOM: check it still reads truly with Somaliland lit, then add it here');
});

test('page: a film that lights Somalia lights the Somaliland shape with it, in the same tone', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const [cat, doc, s, tone] of [['wars', 'ww2-europe', 'africa', 2], ['geopolitical-events', 'end-of-empire-in-africa', 'empires', 1], ['geopolitical-events', 'end-of-empire-in-africa', 'year-of-africa', 1]]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(`${BASE}/kino/index.html?cat=${cat}#doc=${doc}&s=${s}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector(`.kn-stage svg.kn-map path.c.t${tone}`, { timeout: 30000 });
      assert.equal(await page.locator(`.kn-stage svg.kn-map path.c[data-iso="SOM"].t${tone}`).count(), 2, `${doc}/${s}: Somalia and Somaliland both lit`);
      assert.equal(await page.locator('.kn-stage svg.kn-map path.c:not([data-iso])').count(), 1, `${doc}/${s}: only Northern Cyprus has no code`);
      await page.close();
    }
  } finally { await browser.close(); }
});

/* K3: on a phone the Play button sits in the stage's bottom right-hand corner, and a summary card fills the stage to its
   foot. With its words ("Resume" after a pause, 99 px wide) it covered the end of the card's attribution line in most
   summary scenes. Over a summary card it is the play sign alone (its words stay its name), and no text of the card is under it. */
test('page: on a phone the Play button covers no words of any summary card, and keeps its name', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  const scenes = docs.flatMap(d => flatScenes(d).filter(s => s.visual.kind === 'summary').map(s => [d.category, d.id, s.id]));
  assert.ok(scenes.length >= 20, `${scenes.length} summary scenes`);
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    for (const [cat, doc, id] of scenes) {
      await page.goto(`${BASE}/kino/index.html?cat=${cat}#doc=${doc}&s=${id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.kn-layer.kn-v-summary .of', { timeout: 30000 });
      // The card's lines rise into place (kn-rise, 1.2 s after a delay of up to .3 s, kino.css): waited for to their end,
      // not for 1.5 s from now, which leaves no room for a late first frame on a busy machine.
      await page.waitForFunction(() => document.querySelector('.kn-layer.kn-v-summary').getAnimations({ subtree: true }).filter(a => a.animationName === 'kn-rise').every(a => a.playState === 'finished'), null, { timeout: 10000 });
      // And the web fonts are in, which set the words' boxes.
      await page.evaluate(() => document.fonts.ready);
      // The labels kino.js gives the button (setPlayUi): before the film starts, and after a pause.
      for (const label of ['Play', 'Resume']) {
        const r = await page.evaluate(label => {
          const card = document.querySelector('.kn-layer.kn-v-summary'), big = document.querySelector('#bigplay');
          big.textContent = label; big.hidden = false;
          const b = big.getBoundingClientRect(), tw = document.createTreeWalker(card, NodeFilter.SHOW_TEXT), under = [];
          for (let n; (n = tw.nextNode());) {
            const rg = document.createRange(); rg.selectNodeContents(n);
            if ([...rg.getClientRects()].some(t => t.width > 0 && t.left < b.right && t.right > b.left && t.top < b.bottom && t.bottom > b.top)) under.push(n.parentElement.className);
          }
          return { under, shown: b.width > 0 && b.height > 0 };
        }, label);
        assert.ok(r.shown, `${doc}/${id}: the button is there`);
        assert.deepEqual(r.under, [], `${doc}/${id}: "${label}" covers words of the card`);
        assert.equal(await page.getByRole('button', { name: label, exact: true }).and(page.locator('#bigplay')).count(), 1, `${doc}/${id}: the button is still named "${label}"`);
      }
      await page.goto('about:blank');
    }
    // At 1440 px the button keeps its words over a summary card.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/kino/index.html?cat=political-figures#doc=winston-churchill&s=may-1940`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.kn-layer.kn-v-summary .of', { timeout: 30000 });
    assert.ok(await page.locator('#bigplay').evaluate(b => b.getBoundingClientRect().width > 60 && parseFloat(getComputedStyle(b).fontSize) >= 14), 'the button has its words at 1440 px');
  } finally { await browser.close(); }
});

/* K4: kino/README.md's counts of films, scenes and tagged scenes come from the data; the validator prints them, and
   this holds the README to them. */
test('README: the films, scenes and tagged scenes it counts are the data\'s, as the validator prints them', async () => {
  const { sceneCounts } = await import('../kino/scripts/validate.mjs');
  const c = sceneCounts(ctx), readme = readFileSync(join(ROOT, 'kino/README.md'), 'utf8').replace(/\s+/g, ' ');
  assert.equal(c.films, docs.length);
  assert.equal(c.scenes, docs.reduce((n, d) => n + flatScenes(d).length, 0));
  const m = readme.match(/(\d+) films and (\d+) scenes\. Of the scenes (\d+) are tagged by what they show \((\d+) by the links and portraits alone\), and (\d+) have no tagged screen/);
  assert.ok(m, 'the README says how many films and scenes there are, and how many are tagged');
  assert.deepEqual(m.slice(1).map(Number), [c.films, c.scenes, c.own, c.bare, c.untagged], 'the README\'s counts are the data\'s (node kino/scripts/validate.mjs prints them)');
});

/* K5: a script keeps one source (or other entry with an id) to a line, so a change to one shows as a change to that line. */
test('scripts: no line of a script holds two entries', () => {
  for (const { path } of scriptFiles()) readFileSync(path, 'utf8').split(/\r?\n/).forEach((l, i) => {
    assert.ok((l.match(/\{\s*"id":/g) || []).length <= 1, `${path.replace(ROOT, '')}:${i + 1} holds more than one entry`);
  });
});

/* ---- Jude's decisions of 17 November 2026 (VM-DECISIONS-17NOV.md, H12 and the last point of H).
   K1: the Second World War film tells Africa's war too (AC-10), so it is retitled "in Europe and Africa"; its id, file
   name and address stay as they were. Every place that shows the title says the same: the film, its opening card, the
   built catalogue, the README's example and the other films' links to it. */
const WW2_TITLE = 'The Second World War in Europe and Africa';
test('ww2-europe: retitled "in Europe and Africa" in the film, its opening card, the catalogue and every link to it; id and address unchanged', () => {
  const d = ctx.docs.get('ww2-europe'), open = flatScenes(d)[0];
  assert.equal(d.title, `${WW2_TITLE}, 1939–1945`);
  assert.equal(d.id, 'ww2-europe');
  assert.ok(existsSync(join(ROOT, 'kino/data/wars/ww2-europe.json')), 'the file name is unchanged');
  assert.equal(open.title, WW2_TITLE);
  assert.equal(open.visual.heading, WW2_TITLE);
  assert.match(open.narration, /follows the war in Europe and Africa/);
  assert.equal(read('kino/data/index.json').docs.find(e => e.id === 'ww2-europe').title, d.title, 'the built catalogue has the new title');
  // Links from other films name it by its title.
  const links = docs.flatMap(x => flatScenes(x).filter(s => /#doc=ww2-europe\b/.test(s.link?.at || '')).map(s => s.link.label));
  assert.ok(links.length >= 1, 'a film links to it');
  for (const l of links) assert.ok(l.startsWith(`Kino · ${WW2_TITLE}`), l);
  // No script, built file or the README still names it by the old title.
  const old = /Second World War in Europe(?! and Africa)(?=[,:"]|\s*\(|$)/m;
  for (const { path } of scriptFiles()) assert.doesNotMatch(readFileSync(path, 'utf8'), old, path.replace(ROOT, ''));
  for (const f of ['kino/data/index.json', 'kino/README.md']) assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), old, f);
});

test('page: the catalogue card, the player and the opening card show the film\'s new title, at 1440 and 390 px', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(`${BASE}/kino/index.html?cat=wars`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.kn-card[data-doc="ww2-europe"]', { timeout: 20000 });
      assert.equal(await page.locator('.kn-card[data-doc="ww2-europe"] h2').innerText(), `${WW2_TITLE}, 1939–1945`);
      await openFilm(page, 'wars', '#doc=ww2-europe&s=opening');
      assert.equal(await page.locator('#doc-title').innerText(), `${WW2_TITLE}, 1939–1945`);
      await page.waitForSelector('.kn-layer.kn-v-title h3', { timeout: 30000 });
      assert.equal(await page.locator('.kn-layer.kn-v-title h3').innerText(), WW2_TITLE);
      // The longer heading stays inside the stage, and the page does not scroll sideways.
      const fit = await page.evaluate(() => { const h = document.querySelector('.kn-layer.kn-v-title h3').getBoundingClientRect(), s = document.querySelector('.kn-stage').getBoundingClientRect(); return { inside: h.left >= s.left - 0.5 && h.right <= s.right + 0.5 && h.bottom <= s.bottom + 0.5, sideways: document.documentElement.scrollWidth > innerWidth }; });
      assert.ok(fit.inside, `${width} px: the heading is inside the stage`);
      assert.equal(fit.sideways, false, `${width} px: no sideways scroll`);
      await page.close();
    }
  } finally { await browser.close(); }
});

/* K2 (H12): the Korean War film shows the Soviet Union, truly: it supplied North Korea and China and trained their
   pilots, never openly entered the war, and from 1 November 1950 its own pilots flew in combat over north-western Korea,
   in North Korean or Chinese markings, in secret (Wikipedia's MiG Alley and 64th Fighter Aviation Corps; Wikidata's
   participants in the Korean War; UCDP/PRIO's parties to conflict 235). Russia's shape is lit for it, in the North's
   tone, in the scene whose months hold 1 November 1950, and its key says it was the Soviet Union and not openly at war. */
test('korean-war: the China scene lights the Soviet Union, drawn as Russia, keyed as never openly at war, with its sources', async () => {
  const d = ctx.docs.get('korean-war'), scenes = flatScenes(d), s = scenes.find(x => x.id === 'china');
  const g = s.visual.groups.find(x => x.countries.includes('RUS'));
  assert.ok(g, 'Russia\'s shape is lit');
  assert.deepEqual(g.countries, ['RUS'], 'a row of its own');
  assert.equal(g.tone, 2, 'in the tone of the North\'s side');
  assert.match(g.label, /Soviet Union/, 'the key says it was the Soviet Union');
  assert.match(g.label, /never openly at war/, 'and not an open belligerent');
  assert.match(g.label, /secret/);
  assert.equal(s.visual.groups.find(x => x.countries.includes('CHN')).tone, 3, 'China keeps its own tone');
  assert.match(s.narration, /The Soviet Union, which supplied North Korea and China and trained their pilots, never openly entered the war/);
  assert.match(s.narration, /from 1 November 1950 its own pilots flew MiG-15 jets in combat over the north-west of Korea/);
  assert.match(s.narration, /kept secret/);
  assert.doesNotMatch(s.narration, /["“”]/, 'no quotation');
  assert.ok(s.focus.points.some(p => /MiG Alley/.test(p[2]) && /1 November 1950/.test(p[2]) && p[0] > 124 && p[0] < 126 && p[1] > 39 && p[1] < 41), 'MiG Alley is marked in the north-west');
  const [w, so, e, n] = s.focus.bbox;
  assert.ok(w <= 124 && e >= 130 && so <= 37 && n >= 43, `the view takes in the north-west and the Soviet border: ${s.focus.bbox}`);
  // The scene's sources are the film's, and name the Soviet part.
  for (const id of ['wp-mig-alley', 'wp-64-iak', 'wd-soviet-air', 'ucdp-prio']) assert.ok(s.cites.includes(id), `cites ${id}`);
  for (const id of s.cites) assert.ok(d.sources.some(x => x.id === id), `${id} is in the film's sources`);
  const src = id => d.sources.find(x => x.id === id);
  assert.equal(src('wp-mig-alley').url, 'https://en.wikipedia.org/wiki/MiG_Alley');
  assert.equal(src('wp-64-iak').url, 'https://en.wikipedia.org/wiki/64th_Fighter_Aviation_Corps');
  assert.equal(src('wd-soviet-air').kind, 'wikidata');
  assert.match(src('wd-soviet-air').title, /Q8663.*Q15180/);
  // Only that scene lights it: the sixteen nations are the United Nations' combatants, and the Soviet Union was not one.
  for (const x of scenes) if (x.id !== 'china' && x.visual.kind === 'map') for (const c of ['RUS', 'SUN']) assert.ok(!lit(x).has(c), `${x.id} lights ${c}`);
  assert.ok((await warGaps()).shown('kino:wars/korean-war', 'china').has('RUS'), 'the coverage script reads it as shown');
});

/* K3 (the last point of H): Africa's war also lights South Sudan (then part of Anglo-Egyptian Sudan, on the Allied
   side), Cameroon, Congo-Brazzaville and the Central African Republic (Free French from August 1940, with Chad), and
   Djibouti (French Somaliland, Vichy until December 1942, under Allied blockade). Each is on its side and in a key row
   that names it. */
test('ww2-europe: Africa\'s war lights South Sudan, Cameroon, Congo-Brazzaville, the Central African Republic, Chad and Djibouti, each on its side', () => {
  const s = ww2Scene('africa'), row = c => s.visual.groups.find(g => g.countries.includes(c));
  // Every key row is short enough to stay on one line, so the key stays clear of Namibia at 1440 and 1920 px (K4's
  // page test measures it); the four Free French territories therefore take two rows.
  for (const [c, n] of [['TCD', 'Chad'], ['CMR', 'Cameroon'], ['COG', 'Congo-Brazzaville'], ['CAF', 'Central African Republic']]) {
    const ff = row(c);
    assert.equal(ff.tone, 1, `${n}: the Allies' tone`);
    assert.match(ff.label, /^Free French from August 1940: /, n);
    assert.match(ff.label, new RegExp(n));
  }
  assert.deepEqual(row('TCD').countries, ['TCD', 'CMR', 'COG']);
  assert.deepEqual(row('CAF').countries, ['CAF']);
  const sud = row('SSD');
  assert.equal(sud.tone, 1, 'South Sudan, with Sudan: Allied');
  assert.deepEqual(sud.countries, ['SDN', 'SSD'], 'in one row with Sudan');
  assert.match(sud.label, /Anglo-Egyptian Sudan \(today Sudan and South Sudan\)/);
  const dji = row('DJI');
  assert.equal(dji.tone, 2, 'French Somaliland: Vichy\'s tone');
  assert.deepEqual(dji.countries, ['DJI'], 'a row of its own: it was never attacked, but blockaded');
  assert.match(dji.label, /^Vichy until December 1942/);
  assert.match(dji.label, /French Somaliland \(Djibouti\)/);
  assert.match(dji.label, /blockaded/);
  for (const g of s.visual.groups) assert.ok(g.label.length <= 70, `one line: ${g.label}`);
  // Gabon joined Free France only when taken in November 1940: it stays with Vichy's territories the Allies attacked.
  assert.equal(row('GAB').tone, 2);
  const d = ctx.docs.get('ww2-europe');
  for (const id of ['wp-free-french-africa', 'wp-anglo-egyptian-sudan', 'wp-french-somaliland-ww2']) {
    assert.ok(s.cites.includes(id), `cites ${id}`);
    assert.ok(d.sources.some(x => x.id === id), `${id} is in the film's sources`);
  }
  assert.equal(d.sources.find(x => x.id === 'wp-french-somaliland-ww2').url, 'https://en.wikipedia.org/wiki/French_Somaliland_in_World_War_II');
  assert.equal(d.sources.find(x => x.id === 'wp-anglo-egyptian-sudan').url, 'https://en.wikipedia.org/wiki/Anglo-Egyptian_Sudan');
  for (const g of s.visual.groups) assert.doesNotMatch(g.label, /["“”]/, 'no quotation');
  assert.equal(d.sources.find(x => x.id === 'wp-ubangi-shari').url, 'https://en.wikipedia.org/wiki/Ubangi-Shari');
  assert.ok(s.cites.includes('wp-ubangi-shari'), 'the Central African Republic\'s date has its own source');
});

/* K4: the rule that moves the key under the picture goes by the theatre's width alone (under 760 px, where the key
   wraps). At 1440 × 900 and 1920 × 1080 the key does not wrap, but a scene's frame can still put a lit country in the
   picture's bottom left-hand corner, under it: the Roosevelt film's arsenal scene (the eastern United States), and, so
   measured, Poland's (Germany), the Korean War's China scene (China), the Partition's Radcliffe line (India) and
   Barbarossa (slivers of Hungary and Romania). The stage now measures the key against the scene's lit countries at the
   scene's frame, before the view glides there (the key is hidden until then, so it never jumps), and moves only a key
   that lies over one: to the top left-hand corner, else the bottom right-hand one, else under the picture. A key that
   is clear stays where it was. */
const keyAt = page => page.evaluate(() => {
  const st = document.querySelector('.kn-stage'), key = st.querySelector('.kn-legend'), below = document.querySelector('#cap-foot .legend-key');
  const shown = el => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
  const fill = {};
  let corner = null;
  if (shown(key)) {
    const lb = key.getBoundingClientRect(), sb = st.getBoundingClientRect();
    corner = `${lb.top - sb.top < sb.height / 2 ? 'top' : 'bottom'}-${lb.left - sb.left < sb.width / 2 ? 'left' : 'right'}`;
    const lit = [...st.querySelectorAll('svg.kn-map path.c')].filter(p => /\bt[123]\b/.test(p.getAttribute('class')))
      .filter(p => { const b = p.getBoundingClientRect(); return b.right > lb.left && b.left < lb.right && b.bottom > lb.top && b.top < lb.bottom; });
    // Every 4 px of the key: a sliver of coast counts.
    for (let x = lb.left + 2; x < lb.right; x += 4) for (let y = lb.top + 2; y < lb.bottom; y += 4)
      for (const p of lit) if (p.isPointInFill(new DOMPoint(x, y).matrixTransform(p.getScreenCTM().inverse()))) { const k = p.dataset.iso || '?'; fill[k] = (fill[k] || 0) + 1; break; }
  }
  // The big Play button, shown while the film is paused (as it is when opened by its address): its box against the key's.
  const bp = st.querySelector('.kn-bigplay'), bb = bp && shown(bp) ? bp.getBoundingClientRect() : null, kb = shown(key) ? key.getBoundingClientRect() : null;
  const play = bb && kb ? Math.round(Math.max(0, Math.min(bb.right, kb.right) - Math.max(bb.left, kb.left)) * Math.max(0, Math.min(bb.bottom, kb.bottom) - Math.max(bb.top, kb.top))) : 0;
  return { onStage: shown(key), visible: shown(key) && getComputedStyle(key).visibility !== 'hidden', corner, fill, play, playShown: !!bb, below: shown(below), cls: [...st.classList].filter(c => c.startsWith('kn-key-')).join(' ') };
});
// Opened by its address, a film shows its scene once its captions do; then the view glides to the scene's frame. With
// watch, the film is first opened on the scene before, left to settle, and then moved on to this one (as when it plays),
// and where the key is seen while the view glides is returned.
// Settled: the glide to the scene's frame has ended (the map carries data-glide while it glides) and the view has not
// moved for 600 ms. The stillness alone was not enough: on a loaded machine two frames of a glide can lie more than
// 600 ms apart, and the key was then measured against the frame before (run 44170426552, 17 November 2026: France
// under the Mediterranean scene's key at 1920 px).
// And the web fonts have loaded (the key is placed again when one arrives: run 44257468692, 18 November 2026, one
// sample of France under the same key at 1440 px after the glide was already waited for), with two frames for that.
const sceneSettled = async page => {
  await page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));
  return page.waitForFunction(() => new Promise(r => { const svg = document.querySelector('.kn-stage svg.kn-map'), w = () => svg?.querySelector('g.world')?.getAttribute('transform'); const a = w(); setTimeout(() => r(a && a === w() && !svg.dataset.glide && document.fonts.status === 'loaded'), 600); }), null, { timeout: 20000, polling: 700 });
};
async function openScene(page, cat, doc, s, watch) {
  const scenes = flatScenes(ctx.docs.get(doc)), i = scenes.findIndex(x => x.id === s), title = scenes[i].title;
  const at = id => `${BASE}/kino/index.html?cat=${cat}#doc=${doc}&s=${id}`;
  let seen = null;
  if (watch) {
    await page.goto(at(scenes[i - 1].id), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(t => document.querySelector('#cap-title')?.textContent === t, scenes[i - 1].title, { timeout: 30000 });
    await page.waitForTimeout(800);
    await sceneSettled(page);
    // Every 50 ms from the moment the scene is asked for: where the key is seen (hidden while it waits to be placed).
    seen = page.evaluate(() => new Promise(r => { const out = [], t0 = performance.now(); const tick = () => {
      const st = document.querySelector('.kn-stage'), key = st.querySelector('.kn-legend');
      if (key.children.length && getComputedStyle(key).display !== 'none' && getComputedStyle(key).visibility !== 'hidden') { const lb = key.getBoundingClientRect(); out.push(`${Math.round(lb.left - st.getBoundingClientRect().left)},${Math.round(lb.top - st.getBoundingClientRect().top)}:${key.textContent.slice(0, 12)}`); }
      if (performance.now() - t0 < 3500) setTimeout(tick, 50); else r(out); }; tick(); }));
    await page.evaluate(id => { location.hash = location.hash.replace(/s=[\w-]+/, `s=${id}`); }, s);
  } else await page.goto(at(s), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(t => document.querySelector('#cap-title')?.textContent === t, title, { timeout: 30000 });
  await page.waitForSelector('.kn-stage svg.kn-map:not(.off) path.c.t1, .kn-stage svg.kn-map:not(.off) path.c.t2, .kn-stage svg.kn-map:not(.off) path.c.t3', { timeout: 30000 });
  await sceneSettled(page);
  if (!seen) return null;
  // Only the places where this scene's key was seen (the scene before had its own key).
  const first = scenes[i].visual.groups?.[0]?.label.slice(0, 12) ?? '';
  return [...new Set((await seen).filter(x => x.split(':')[1].startsWith(first)).map(x => x.split(':')[0]))];
}

test('page: the map key lies over no lit country at 1440 and 1920 px, and a clear key stays where it was', PAGE, async () => {
  const browser = await launch({ args: ['--mute-audio'] });
  try {
    for (const [width, height] of [[1440, 900], [1920, 1080]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      // Moved to the top left-hand corner: the arsenal scene (it covered the eastern United States) and Poland's.
      for (const [cat, doc, s] of [['political-figures', 'franklin-roosevelt', 'arsenal'], ['wars', 'ww2-europe', 'poland']]) {
        const seen = await openScene(page, cat, doc, s, true);
        const at = await keyAt(page);
        assert.deepEqual(at.fill, {}, `${doc}/${s} at ${width} px: lit land under the key`);
        assert.equal(at.cls, 'kn-key-top', `${doc}/${s} at ${width} px`);
        assert.equal(at.corner, 'top-left', `${doc}/${s} at ${width} px: the key is in the top left-hand corner`);
        assert.equal(at.visible, true);
        assert.equal(seen.length, 1, `${doc}/${s} at ${width} px: the key is seen in one place only, never where it was: ${seen.join(' ')}`);
      }
      // The Korean War's China scene: both left-hand corners lie over China, so at 1920 px the key goes to the bottom
      // right-hand corner, over Japan's unlit islands and the sea (its frame takes in the Sea of Japan for this). At 1440
      // px that corner lies under the paused Play button (the second reader's F3, 17 November 2026: 1,556 px² of the
      // key, its South Korea and front-line rows), which counts as covered, so the key goes under the picture.
      {
        const seen = await openScene(page, 'wars', 'korean-war', 'china', true);
        const at = await keyAt(page);
        assert.deepEqual(at.fill, {}, `korean-war/china at ${width} px: lit land under the key`);
        if (width === 1440) {
          assert.equal(at.cls, 'kn-key-below');
          assert.equal(at.below, true, 'the captions\' key shows instead');
        } else {
          assert.equal(at.cls, 'kn-key-right');
          assert.equal(at.corner, 'bottom-right');
          assert.equal(seen.length, 1, `korean-war/china at ${width} px: ${seen.join(' ')}`);
        }
      }
      // India lies under every corner of the Radcliffe line's map at 1440 px: the key goes under the picture. Africa's
      // key, clear of lit land in the bottom left-hand corner, reached under the paused Play button there (53 px² of
      // their boxes), and both other corners lie over Africa: it goes under the picture too.
      if (width === 1440) for (const [cat, doc, s] of [['political-events', 'partition-of-india', 'radcliffe'], ['wars', 'ww2-europe', 'africa']]) {
        await openScene(page, cat, doc, s);
        const at = await keyAt(page);
        assert.equal(at.cls, 'kn-key-below', `${doc}/${s}`);
        assert.equal(at.onStage, false);
        assert.equal(at.below, true, 'the captions\' key shows instead');
      }
      // Clear where they are, of lit land and of the paused Play button: unchanged.
      for (const [cat, doc, s] of [['wars', 'ww2-europe', 'mediterranean'], ...(width === 1440 ? [] : [['wars', 'ww2-europe', 'africa']]), ['geopolitical-events', 'cuban-missile-crisis', 'anadyr'], ['geopolitical-events', 'end-of-empire-in-africa', 'year-of-africa'], ['geopolitical-events', 'end-of-the-soviet-union', 'eastern-europe']]) {
        await openScene(page, cat, doc, s);
        const at = await keyAt(page);
        assert.deepEqual(at.fill, {}, `${doc}/${s} at ${width} px: lit land under the key`);
        assert.equal(at.corner, 'bottom-left', `${doc}/${s} at ${width} px: the key stays where it was`);
        assert.equal(at.cls, '', `${doc}/${s} at ${width} px: not moved`);
        assert.equal(at.visible, true);
      }
      // Opened by its address a film is paused, its Play button shown: no key on the picture reaches under it.
      for (const [cat, doc, s] of [['wars', 'korean-war', 'china'], ['wars', 'ww2-europe', 'africa'], ['political-figures', 'franklin-roosevelt', 'arsenal'], ['wars', 'ww2-europe', 'poland']]) {
        await openScene(page, cat, doc, s);
        const at = await keyAt(page);
        assert.equal(at.playShown, true, `${doc}/${s} at ${width} px: paused, the Play button shown`);
        assert.equal(at.play, 0, `${doc}/${s} at ${width} px: the key under the Play button (${at.play} px²)`);
      }
      await page.close();
    }
    // At 1280 × 720 and 1024 × 768 the key goes under the picture by the theatre's width, as before.
    for (const [width, height] of [[1280, 720], [1024, 768]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      await openScene(page, 'political-figures', 'franklin-roosevelt', 'arsenal');
      const at = await keyAt(page);
      assert.equal(at.onStage, false, `arsenal at ${width} px: no key on the picture`);
      assert.equal(at.below, true, `arsenal at ${width} px: the key is under the picture`);
      await page.close();
    }
  } finally { await browser.close(); }
});
