// Bibliotheca: the books' stills (BI-10, step 6; VM-BOOK-PICTURES-DESIGN-6DEC.md, sections 5, 6 and 9). The picture
// files bibliotheca/scripts/build-pictures.mjs writes from the hand-written bibliotheca/data/pictures-wanted.json (one
// per book, bibliotheca/data/pictures/<slug>.json, and their index), the builder's refusals, and the reader's pure part
// (bibliotheca/neo/lib/stills.js). No browser and no network: the page's own tests are in bibliotheca-page.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { refusals, pageTitle, uploadSrc, LIMITS as BUILDER_LIMITS } from '../bibliotheca/scripts/build-pictures.mjs';
import { LIMITS, STILL_KEY, frontStill, chapterStills, moves, motionVars, lowData, creditParts, stillHtml, sourcesParts, sourcePages, authorText, partsHtml, stillScene } from '../bibliotheca/neo/lib/stills.js';
import { UNKNOWN_AUTHOR, COMMONS, PD_ART, SHOW_PICTURE, PAUSE_PICTURE, fullPicture, stillRead } from '../bibliotheca/lib/marks.js';
import { expandBook } from '../bibliotheca/lib/terms.js'; // a book file's terms in the full form

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const DIR = 'bibliotheca/data/pictures';
const SHELF = read('bibliotheca/data/index.json');
const WANTED = read('bibliotheca/data/pictures-wanted.json');
const CACHE = read('bibliotheca/scripts/pictures-cache.json');
const INDEX = read(`${DIR}/index.json`);
const FILES = readdirSync(join(ROOT, DIR)).filter(f => f.endsWith('.json') && f !== 'index.json').sort();
const PICS = Object.fromEntries(FILES.map(f => [f.replace(/\.json$/, ''), read(`${DIR}/${f}`)]));
const book = slug => expandBook(read(`bibliotheca/data/books/${slug}.json`));
const all = () => Object.entries(PICS).flatMap(([slug, f]) => f.pictures.map(p => ({ slug, p })));
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const LICENCE = /^(Public domain|CC0( 1\.0)?|CC BY \d\.\d|CC BY-SA \d\.\d)$/;
const STARS = 'suwar-al-kawakib-columbia-ms-or-442';

// Books with no front picture yet, each with its reason; stale once the book has one. None from 17 December 2026 until
// the papers of 18 December.
const PAPER_REASON = 'a paper (the Papers shelf, 18 December 2026): no Commons file read ties a picture to what it studies, and its authors are living scholars of whom nothing is gathered beyond the byline, so no portrait';
// The works of the United States Government (content order step 8d, 18 December 2026) whose Commons files, as read, the
// picture rule refuses: build-pictures.mjs takes no artist who died in 1956 or later, and has no basis for a work of
// the United States Government.
const NO_FRONT_PICTURE_YET = { 'in-defence-of-new-wars': PAPER_REASON, 'regimes-of-the-world': PAPER_REASON, 'global-polycrisis': PAPER_REASON, 'illiberal-turn-or-swerve': PAPER_REASON, 'global-nationalism-covid-19': PAPER_REASON, 'renewable-energy-and-geopolitics': PAPER_REASON, 'theory-of-migration': PAPER_REASON, 'contact-hypothesis-re-evaluated': PAPER_REASON, 'national-energy-transitions': PAPER_REASON, 'technology-sovereignty': PAPER_REASON,
  'long-telegram': 'the one Commons file found that is tied to the telegram (File:The Long Telegram.pdf, the Truman Library’s copy, read 18 December 2026) gives George F. Kennan as its author, who died in 2005',
  'four-freedoms': 'the Commons files tied to the message (pictures-wanted.json, refused) have no 500 px thumbnail, no author or no sure date',
  'truman-doctrine': 'the Commons files tied to the message (pictures-wanted.json, refused) give an institution as author, and Truman died in 1972',
  'marshall-harvard-address': 'the one Commons photograph of the day (pictures-wanted.json, refused) has an unknown author',
  'nsc-68': 'Commons has no file of the report (searched 18 December 2026)',
  'eisenhower-farewell': 'the Commons files tied to the address (pictures-wanted.json, refused) are Eisenhower’s own (he died in 1969) or the National Archives’ at 500 px',
  // The Articles shelf's first text (step 8d, 18 December 2026).
  'person-sitting-in-darkness': 'Commons has no file of the article as printed in the North American Review (searched 18 December 2026); the files tied to it are drawings of the flag it proposes, made in 2024 from its words (pictures-wanted.json, refused)',
  // Step 8e, second batch (18 December 2026): Stoddard's book, whose Commons files are refused (pictures-wanted.json).
  'rising-tide-of-color': 'the Commons files tied to the book (pictures-wanted.json, refused, read 18 December 2026) are its dust jacket, whose author is uncredited and of 1920, and its own map of its racial categories, which the builder did not make its face',
  // Step 8's ready list, batch 1 (23 December 2026): the Dawes Act, whose Commons files tied to it are refused (pictures-wanted.json).
  'dawes-act': 'the Commons files tied to the Act (pictures-wanted.json, refused, read 23 December 2026) are its first page as engrossed, whose file page names the 49th Congress as author, and the Department of the Interior’s advertisement of 1911 offering allotted land, which names the Department: neither gives a person with a death year',
  // Step 8e (18 December 2026): Le Bon's study, whose one Commons file tied to the work is a later reprint of the French.
  'psychology-of-revolution': 'the one Commons file tied to the work (File:Le Bon - La Révolution française et La Psychologie des Révolutions.djvu, read 18 December 2026) is a later reprint by les Amis de Gustave Le Bon, of a year the file page does not give (pictures-wanted.json, refused); Commons’ category Books by Gustave Le Bon holds no other file of the work in French or English',
  // Batch 5 (23 December 2026): the conference documents of 1945, whose Commons files, as read, the rule refuses.
  'potsdam-protocol': 'the Commons files tied to the conference and its Protocol (pictures-wanted.json, refused, read 23 December 2026) give an institution or an unnamed official photographer as author',
  'yalta-agreements': 'the Commons files tied to the conference and its Agreement on Japan (pictures-wanted.json, refused, read 23 December 2026) give an institution or an unnamed official photographer as author',
  // Step 8's four official documents (1 January 2027).
  'parliament-act-1911': 'an Act needs none: the one Commons file of it found is the Queen’s Printer’s copy of its text (File:Parliament Act 1911 (UKPGA Geo5-1-2-13 qp).pdf, read 1 January 2027), whose file page names no author',
  'treaty-of-neuilly': 'the Commons photograph of the signing (pictures-wanted.json, refused, read 1 January 2027) names no author',
  'treaty-of-sevres': 'the Commons files tied to the signing and the French print (pictures-wanted.json, refused, read 1 January 2027) give a press agency, no author or “Collective”',
  'iraq-inquiry-executive-summary': 'a report of 2016 by living authors: no portrait of a living person is carried, and its own pages have no picture',
  // Batch 5's two presidents' speeches (23 December 2026).
  'kennedy-inaugural-address': 'not yet looked for: Commons’ search answered “too busy” each time it was asked on 23 December 2026',
  'reagan-brandenburg-gate': 'the Commons files of the speech (pictures-wanted.json, refused, read 23 December 2026) give the White House’s photographic office or no author' };

test('the index lists every picture file, and every file is a book of the shelf', () => {
  assert.deepEqual(INDEX.books, FILES.map(f => f.replace(/\.json$/, '')), 'index.json names exactly the files there');
  const slugs = new Set(SHELF.books.map(b => b.slug));
  for (const slug of INDEX.books) assert.ok(slugs.has(slug), `${slug} is on the shelf`);
  for (const [slug, f] of Object.entries(PICS)) {
    assert.equal(f.slug, slug);
    assert.match(f.built, ISO_DAY);
    assert.deepEqual(Object.keys(WANTED.books[slug].pictures.reduce((a, w) => ({ ...a, [w.id]: 1 }), {})), f.pictures.map(p => p.id), `${slug}: the wanted pictures, in order, all built`);
  }
});

test('every picture has its file page, author as read, licence and the day read', () => {
  for (const { slug, p } of all()) {
    const at = `${slug} · ${p.id}`;
    if (p.iiif) {
      const b = book(slug);
      assert.equal(p.page, `${b.pictures.service.split('{NNNN}').join(String(p.iiif - 1).padStart(4, '0'))}/full/max/0/default.jpg`, `${at}: the manuscript page's full picture`);
      assert.equal(p.author, b.refScheme.edition, `${at}: the manuscript as the book names it`);
      assert.equal(p.licenceText, b.rights.images, `${at}: the book's own rights statement`);
    } else {
      assert.match(p.page, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, `${at}: the file page`);
      const rec = CACHE.files[p.file];
      assert.ok(rec, `${at}: read from Commons (the cache has ${p.file})`);
      // as read: the file page's Artist field, or "Unknown author" where it gives none
      assert.equal(p.author, p.unknownAuthor ? 'Unknown author' : rec.artist, `${at}: the author as the file page gives it`);
      assert.equal(p.licence, rec.licence, `${at}: the licence as the file page gives it`);
    }
    assert.ok(String(p.author || '').trim(), `${at}: an author`);
    assert.ok(String(p.title || '').trim(), `${at}: a title`);
    assert.match(p.licence, LICENCE, `${at}: public domain, CC0, CC BY or CC BY-SA ("${p.licence}")`);
    if (/^CC BY/.test(p.licence)) assert.match(p.licenceUrl || '', /^https?:\/\/creativecommons\.org\/licenses\/by(-sa)?\/\d\.\d\/?$/, `${at}: the licence's address, kept and shown`);
    else assert.equal(p.licenceUrl, null, `${at}: public domain has no licence address`);
    assert.match(p.read, ISO_DAY, `${at}: the day it was read`);
    assert.ok(['pd-art', 'pd-old', 'photographer', 'cc'].includes(p.basis), `${at}: its basis`);
    assert.ok(String(p.alt || '').trim(), `${at}: alt text`);
    // a named artist of a public-domain picture: his death year, before 1956, and where it was read
    if (['pd-art', 'pd-old'].includes(p.basis) && !p.iiif && !p.unknownAuthor) {
      assert.ok(p.died?.length, `${at}: the artist's death year`);
      for (const d of p.died) {
        assert.ok(Number.isInteger(d.year) && d.year < 1956, `${at}: ${d.name} died ${d.year}, before 1956`);
        assert.match(d.source, /^https:\/\/(www\.wikidata\.org\/wiki\/Q\d+|commons\.wikimedia\.org\/wiki\/)/, `${at}: where ${d.name}'s death year was read`);
      }
    }
    if (p.basis === 'photographer') assert.equal(p.threeD, true, `${at}: a photograph of a thing in three dimensions`);
    if (p.unknownAuthor) assert.equal(p.basis, 'pd-art', `${at}: an unknown author only for a flat work`);
  }
});

test('no licence that bars commercial use or changes', () => {
  for (const { slug, p } of all()) assert.doesNotMatch(`${p.licence} ${p.licenceUrl || ''}`, /\bNC\b|\bND\b|-nc|-nd|GFDL|FAL|Free Art|Licence Ouverte|^Attribution$/i, `${slug} · ${p.id}`);
  // and the builder refuses one
  const rec = { licence: 'CC BY-NC-SA 2.0', licenceCode: 'cc-by-nc-sa-2.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/2.0', artist: 'A. Photographer', date: '2010', pdSelf: false, thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/500px-X.jpg', thumbwidth: 500, width: 2000 };
  const w = { id: 'x', place: 'front', file: 'File:X.jpg', basis: 'photographer', threeD: true, alt: 'x' };
  assert.ok(refusals(w, rec, { chapters: new Set([0]) }).some(r => /not public domain, CC0, CC BY or CC BY-SA/.test(r)));
  for (const [licence, code] of [['GFDL', 'gfdl'], ['FAL', 'fal'], ['Attribution', 'attribution'], ['Licence Ouverte', 'lo']]) {
    assert.ok(refusals(w, { ...rec, licence, licenceCode: code }, { chapters: new Set([0]) }).length, licence);
  }
});

test('the builder refuses what the design bars', () => {
  const thumb = { thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/500px-X.jpg?utm_source=x', thumbwidth: 500, width: 2000 };
  const pd = { licence: 'Public domain', licenceCode: 'pd', licenceUrl: null, artist: 'Santi di Tito', date: '1580', pdSelf: false, ...thumb };
  const w = { id: 'x', place: 'front', file: 'File:X.jpg', basis: 'pd-art', alt: 'x', died: [{ name: 'Santi di Tito', year: 1603, source: 'https://www.wikidata.org/wiki/Q206697' }] };
  const ctx = { chapters: new Set([0, 1, 2]) };
  const why = (ww, rec) => refusals(ww, rec, ctx).join(' | ');
  assert.equal(why(w, pd), '', 'a sound record passes');
  assert.match(why(w, { missing: true }), /Commons has no/, 'a missing file');
  assert.match(why(w, { ...pd, renamedTo: 'File:Y.jpg' }), /renamed/, 'a renamed file');
  assert.match(why({ ...w, died: [] }, pd), /no death year/, 'a named artist with no death year');
  assert.match(why({ ...w, died: [{ ...w.died[0], year: 1960 }] }, pd), /not before 1956/, 'an artist who died in 1956 or later');
  assert.match(why({ ...w, died: [{ ...w.died[0], source: 'a book' }] }, pd), /no address it was read at/, 'a death year without its source');
  assert.match(why(w, { ...pd, artist: 'Santi di Tito / A. Restorer' }), /A\. Restorer.*no death year/, 'a second hand named in the author');
  assert.match(why({ ...w, threeD: true }, pd), /three-dimensional/, 'a photograph of a thing in three dimensions on the thing\'s licence');
  assert.match(why({ ...w, basis: 'photographer', threeD: true, died: undefined }, pd), /not the photographer's own/, 'a 3D photograph whose licence is not the photographer\'s');
  assert.equal(why({ ...w, basis: 'photographer', threeD: true, died: undefined }, { ...pd, pdSelf: true }), '', 'the photographer\'s own release (PD-self)');
  assert.match(why(w, { ...pd, artist: null }), /no author/, 'an empty author');
  assert.match(why({ ...w, unknownAuthor: true }, { ...pd, artist: 'Unknown author', date: '1910' }), /before 1900/, 'an unknown author after 1900');
  assert.equal(why({ ...w, unknownAuthor: true, died: undefined }, { ...pd, artist: 'Unknown author', date: 'Yuan dynasty (1271-1368)' }), '', 'an unknown author of a flat work before 1900');
  assert.match(why(w, { ...pd, thumburl: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/X.jpg', thumbwidth: 332, width: 332 }), /no 500 px thumbnail/, 'no standard thumbnail');
  assert.match(why(w, { ...pd, thumburl: 'https://example.org/thumb/500px-X.jpg' }), /no 500 px thumbnail/, 'a thumbnail off Wikimedia');
  // the page's own English title, where it gives another language's first; no markup of the page's data is left in
  assert.equal(pageTitle('French: Lycurgue Lycurgus title QS:P1476,fr:"Lycurgue " label QS:Lfr,"Lycurgue " label QS:Len,"Lycurgus"'), 'Lycurgus');
  assert.equal(pageTitle('King James II title QS:P1476,en:"King James II " label QS:Len,"King James II "'), 'King James II');
  assert.equal(pageTitle('1919( World War I era QS:P2348,Q361 )'), '1919');
  assert.equal(pageTitle('French: Le maréchal Le maréchal'), 'Le maréchal');
  assert.equal(pageTitle('German: Ein Bild'), 'German: Ein Bild');
  // one page of a scanned book: its own thumbnail, and never another page's or the file's first
  const scan = n => ({ ...pd, thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/X.djvu/page${n}-500px-X.djvu.jpg` });
  assert.equal(why({ ...w, file: 'File:X.djvu', leaf: 5 }, scan(5)), '', 'a page of a scanned book');
  assert.match(why({ ...w, file: 'File:X.djvu', leaf: 5 }, scan(1)), /no 500 px thumbnail/, 'another page');
  assert.match(why({ ...w, file: 'File:X.djvu' }, scan(1)), /no 500 px thumbnail/, 'a scanned book with no page named');
  assert.match(why({ ...w, leaf: 0 }, scan(0)), /not a page number/);
  assert.match(why({ ...w, place: { chapters: [1, 9] } }, pd), /not "front" or a range of the book's chapters/, 'a place outside the book');
  assert.match(why({ ...w, alt: '' }, pd), /no alt text/);
  assert.equal(uploadSrc(thumb.thumburl), 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/500px-X.jpg', 'on upload.wikimedia.org, without the tracking query');
  // the size limit is the builder's (it refuses an image of more than 150,000 bytes when it HEADs it)
  assert.match(readFileSync(join(ROOT, 'bibliotheca/scripts/build-pictures.mjs'), 'utf8'), /MAX_BYTES = 150000/);
});

test('every place is the book\'s', () => {
  for (const [slug, f] of Object.entries(PICS)) {
    const b = book(slug), ns = new Set(b.chapters.map(c => c.n));
    const fronts = f.pictures.filter(p => p.place === 'front');
    assert.ok(fronts.length <= 1, `${slug}: one front picture at most`);
    const seen = new Map();
    for (const p of f.pictures) {
      if (p.place === 'front') continue;
      const [a, z] = p.place.chapters;
      assert.ok(ns.has(a) && ns.has(z) && a <= z, `${slug} · ${p.id}: chapters ${a} to ${z} are the book's`);
      for (const c of b.chapters.filter(c => c.n >= a && c.n <= z)) {
        assert.ok(!seen.has(c.n) || p.motion?.kind === 'fade', `${slug}: chapter ${c.n} has one picture (${seen.get(c.n)} and ${p.id})`);
        seen.set(c.n, p.id);
      }
    }
  }
  // The Fixed Stars: whole pages of its own manuscript, never the same page twice, and never the chapter's first page
  // (so the band and that page's own picture in the text are never on one screen together).
  const stars = book(STARS), pages = PICS[STARS].pictures.map(p => p.iiif);
  assert.equal(new Set(pages).size, pages.length, 'no page twice');
  for (const p of PICS[STARS].pictures.filter(q => q.place !== 'front')) {
    const c = stars.chapters.find(x => x.n === p.place.chapters[0]);
    const own = [...new Set(c.paragraphs.map(q => q.page))];
    assert.ok(own.includes(p.iiif), `chapter ${c.n}: image ${p.iiif} is one of its pages`);
    assert.notEqual(own[0], p.iiif, `chapter ${c.n}: image ${p.iiif} is not its first page`);
  }
});

test('images are standard thumbnails', () => {
  for (const { slug, p } of all()) {
    const at = `${slug} · ${p.id}`;
    if (p.iiif) {
      const svc = book(slug).pictures.service, id = String(p.iiif - 1).padStart(4, '0');
      assert.equal(p.src, `${svc.split('{NNNN}').join(id)}/full/500,/0/default.jpg`, `${at}: the page at 500 px from the book's own IIIF service`);
    } else {
      const u = new URL(p.src);
      assert.equal(u.hostname, 'upload.wikimedia.org', `${at}: on upload.wikimedia.org`);
      assert.match(u.pathname, /^\/wikipedia\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+\/(page\d+-)?500px-[^/]+$/, `${at}: a 500 px standard thumbnail`);
      // a page of a scanned book (leaf) is that page's own thumbnail, and only such a picture is
      assert.equal(/\/page(\d+)-500px-/.exec(u.pathname)?.[1], p.leaf === undefined ? undefined : String(p.leaf), `${at}: the page of the scan it names`);
      assert.equal(u.search, '', `${at}: no query`);
    }
    assert.equal(p.width, 500, `${at}: 500 px wide`);
    assert.ok(Number.isInteger(p.height) && p.height > 0, `${at}: its height, for the frame's room`);
    assert.ok(Number.isInteger(p.bytes) && p.bytes > 0 && p.bytes <= 150000, `${at}: ${p.bytes} bytes, at most 150,000`);
    assert.equal(p.bytes, CACHE.heads[p.src]?.bytes, `${at}: the bytes its HEAD gave`);
  }
});

test('motion stays inside the picture', () => {
  assert.deepEqual(BUILDER_LIMITS, LIMITS, 'one table for the builder and the reader');
  const inside = (v, [lo, hi]) => typeof v === 'number' && v >= lo && v <= hi;
  for (const { slug, p } of all()) {
    const at = `${slug} · ${p.id}`, m = p.motion;
    if (!m || m.kind === 'still') continue;
    assert.ok(['pan', 'fade'].includes(m.kind), `${at}: a pan or a fade`);
    for (const k of ['from', 'to']) {
      const [x, y, s] = m[k] || [];
      assert.ok(inside(x, LIMITS.xy) && inside(y, LIMITS.xy), `${at}: ${k} x, y within 0 to 100`);
      assert.ok(inside(s, LIMITS.scale), `${at}: ${k} scale within 1 to 1.2 (the picture always fills its frame)`);
    }
    if (m.kind === 'pan') assert.ok(inside(m.seconds, LIMITS.seconds), `${at}: a pan of 16 to 30 seconds`);
    if (m.kind === 'fade') {
      const n = chapterStills(PICS[slug], p.place.chapters?.[0]).length;
      assert.ok(n >= LIMITS.fade[0] && n <= LIMITS.fade[1], `${at}: a fade of 2 or 3 pictures`);
    }
    const v = motionVars(p);
    assert.ok(+v['--still-s0'] >= 1 && +v['--still-s1'] >= 1, `${at}: the CSS never scales under 1`);
    assert.match(v['--still-dur'], /^\d+(\.\d+)?s$/);
  }
  // the CSS: nothing moves under reduced motion, and the pan runs only on .running
  const css = readFileSync(join(ROOT, 'bibliotheca/neo/styles.css'), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\}?[\s\S]*?\.bk-still \.bk-still-frame img \{ animation: none !important/);
  assert.match(css, /\.bk-still\.moving\.running \.bk-still-frame img \{ animation-play-state: running; \}/);
});

test('every book has a front picture', () => {
  for (const slug of Object.keys(NO_FRONT_PICTURE_YET)) assert.ok(!frontStill(PICS[slug]), `${slug} now has a front picture: take it out of NO_FRONT_PICTURE_YET`);
  for (const b of SHELF.books) {
    if (NO_FRONT_PICTURE_YET[b.slug]) continue;
    assert.ok(frontStill(PICS[b.slug]), `${b.slug} has a front picture`);
  }
  assert.equal(SHELF.books.length - Object.keys(NO_FRONT_PICTURE_YET).length, 118, 'the two volumes of the Letters of Cortés (2 January 2027), the two volumes of Ludendorff’s My War Memories (1 January 2027), the People’s Charter, the Edict of Nantes, the Slavery Abolition Act 1833, the Representation of the People Act 1832 and the Code Napoleon (1 January 2027), the two volumes of Bismarck, the Man and the Statesman (31 December 2026), Trotsky’s My Life and Hobson’s Imperialism (26 December 2026), step 8’s Batch 12 (26 December 2026: Corbett’s Maritime Strategy, Franklin’s Autobiography, Mackinder’s Democratic Ideals and Reality, Gobineau’s Diversity of Races), the two volumes of Grant’s Memoirs of 25 December 2026, step 8’s seven works of Batch 8 (25 December 2026: Zimmermann, the NSDAP’s programme, the Decree of Peace, the Comintern, Gandhi, Herzl, Sun), its three books of the same day (Kropotkin, Bakunin, Shaw and the Fabian essayists), the 22 books of the first build, the six of 16 December 2026, the three of 18 December, step 8e’s three (Reed, Kipling, Belloc) and its second batch’s Grant, and step 8’s six D1 works of 20 December (Washington, Paine twice, Lincoln, Engels, Hamilton), and the second batch’s (Mackinder, Balfour, Marx, Zola, Luxemburg), and the D3 order’s eight (the Declaration of Independence, the Constitution, the Proclamation, the Anglo-Irish Treaty, the Treaty of Paris, the Declaration of Sentiments, the Treaty of Waitangi, and the Treaty of Nanking since 23 December 2026), and the D3 order’s third batch of 23 December (Japan’s constitution, Urban II at Clermont, Tordesillas), and step 8’s batch 1 of 23 December 2026 (Marbury v. Madison, Brown v. Board of Education, Dred Scott v. Sandford, Plessy v. Ferguson, the Homestead Act), and the D3 order’s item 1, second batch, of 23 December (the Emancipation Proclamation, the Bill of Rights of 1689, Magna Carta, the Kellogg-Briand Pact), and batch 5’s Atlantic Charter (23 December 2026), and BI-36’s four translated books of 23 December 2026 (the two Weber lectures, the Zhenla fengtu ji, and the Sousa Santos paper, whose author’s photograph is under its photographer’s CC BY-SA licence), and batch 3’s Leviathan of 24 December 2026, and step 8’s books of 24 December 2026 (Locke, Machiavelli’s Discourses, Mill’s Representative Government), and step 8’s Batch 6 of 24 December 2026 (Ricardo, Malthus, Smith’s Theory of Moral Sentiments, George, the Importation Act 1846), and step 8’s Tocqueville of 24 December 2026 (Democracy in America twice, the Old Regime), and step 8’s card 7.1 and Bagehot of 24 December 2026 (both volumes of Montesquieu’s Spirit of Laws, Bagehot’s English Constitution), and Marx’s Eighteenth Brumaire, Russell’s Crimea and Marx’s Eastern Question of 25 December 2026');
});

test('a book\'s picture file is small', () => {
  for (const f of [...FILES, 'index.json']) {
    const n = gzipSync(readFileSync(join(ROOT, DIR, f))).length;
    assert.ok(n < 12 * 1024, `${f}: ${n} bytes gzipped, under 12 KB`);
  }
});

test('the reader: which pictures go where, their credit and the sources\' list', () => {
  const prince = PICS['the-prince'];
  assert.equal(frontStill(prince).id, 'machiavelli-santi-di-tito');
  assert.deepEqual(chapterStills(prince, 7).map(p => p.id), ['cesare-borgia-leonardo']);
  assert.deepEqual(chapterStills(prince, 0), [], 'a chapter with no picture of its own shows none (the front is not repeated)');
  // a fade: the pictures of one place, two or three
  const fade = { pictures: [1, 2, 3, 4].map(i => ({ id: `f${i}`, place: { chapters: [2, 2] }, motion: { kind: 'fade' } })) };
  assert.deepEqual(chapterStills(fade, 2).map(p => p.id), ['f1', 'f2', 'f3']);
  assert.ok(moves(frontStill(prince)) && !moves({ motion: { kind: 'still' } }));
  // Save-Data or a slow connection
  assert.equal(lowData({ saveData: true }), true);
  assert.equal(lowData({ effectiveType: 'slow-2g' }), true);
  assert.equal(lowData({ effectiveType: '2g' }), true);
  assert.equal(lowData({ effectiveType: '4g', saveData: false }), false);
  assert.equal(lowData(undefined), false);
  assert.equal(STILL_KEY, 'prp.bibliotheca.stills', 'remembered beside the narrator\'s settings (prp.bibliotheca.*)');
  // the credit: "Image: author, date · licence · Wikimedia Commons", the licence and the file page linked
  const cc = PICS['diocletian-edict'].pictures.find(p => p.licenceUrl);
  const parts = creditParts(cc);
  assert.equal(parts.map(s => s.text).join(''), `Image: ${cc.author}, ${cc.date} · ${cc.licence} · ${COMMONS}`);
  assert.deepEqual(parts.filter(s => s.href).map(s => s.href), [cc.licenceUrl, cc.page]);
  const unknown = frontStill(PICS['xunzi-four-chapters']);
  assert.equal(authorText(unknown), UNKNOWN_AUTHOR, 'shown as "Unknown author (as the file page states)"');
  const page = PICS[STARS].pictures[1];
  assert.equal(creditParts(page).at(-1).text, fullPicture(page.iiif), 'a manuscript page ends with its full picture');
  // the figure: no src until the page sets it; alt; the pause button on a moving picture; the button under Save-Data
  const html = stillHtml(frontStill(prince), { kind: 'front' });
  assert.doesNotMatch(html, /\ssrc=/, 'not asked for until near the screen');
  assert.match(html, new RegExp(`data-src="${frontStill(prince).src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
  assert.ok(html.includes(`aria-label="${PAUSE_PICTURE}"`));
  assert.match(html, /data-show-still hidden>/);
  const low = stillHtml(frontStill(prince), { kind: 'front', low: true });
  assert.match(low, /class="bk-still bk-front moving asks"/);
  assert.ok(low.includes(`data-show-still>${SHOW_PICTURE}`), '"Show the picture" in its place');
  // the sources: every picture's page, its licence, the day read, and decision 4's sentence
  for (const [slug, f] of Object.entries(PICS)) {
    const html = partsHtml(sourcesParts(f));
    for (const u of sourcePages(f)) assert.ok(html.includes(`href="${u.replace(/&/g, '&amp;')}"`), `${slug}: ${u}`);
    for (const p of f.pictures) if (p.licenceUrl) assert.ok(html.includes(`href="${p.licenceUrl}"`), `${slug}: the licence of ${p.id}, linked`);
    assert.ok(html.includes(stillRead(f.pictures[0].read)), `${slug}: the day read`);
    assert.ok(html.endsWith(PD_ART.replace(/'/g, '&#39;')), `${slug}: the sentence on photographs of public-domain pictures`);
  }
  assert.deepEqual(sourcesParts(null), []);
  // Screens only: the chapter's own still, or else the front picture, as a portrait scene carrying its credit
  const s7 = stillScene(prince, 7, 'The Prince'), s0 = stillScene(prince, 0, 'The Prince');
  assert.equal(s7.still.id, 'cesare-borgia-leonardo');
  assert.equal(s0.still.id, 'machiavelli-santi-di-tito', 'a chapter with no still of its own: the front picture');
  assert.deepEqual(Object.keys(s7.visual.image).sort(), ['alt', 'author', 'date', 'licence', 'licenceUrl', 'page', 'pageLabel', 'src']);
  assert.equal(s7.visual.kind, 'portrait');
  assert.equal(stillScene(PICS[STARS], 1, 'x').visual.image.pageLabel, fullPicture(29));
  assert.equal(stillScene(null, 1, 'x'), null);
});

test('the monthly check runs the builder\'s --check, and the unit suite lists this file', () => {
  const yml = readFileSync(join(ROOT, '.github/workflows/kino-refresh.yml'), 'utf8');
  assert.match(yml, /node bibliotheca\/scripts\/build-pictures\.mjs --check/);
  assert.match(read('package.json').scripts.test, /tests\/bibliotheca-pictures\.test\.mjs/);
});
