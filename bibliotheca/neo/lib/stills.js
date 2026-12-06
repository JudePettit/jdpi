/* The books' stills (BI-10, step 6; VM-BOOK-PICTURES-DESIGN-6DEC.md, sections 5 and 9): a picture at the book's front
   and, where a chapter has its own, a band at the chapter's head, panned slowly while it is on screen. The pictures
   come from bibliotheca/data/pictures/<slug>.json, written by bibliotheca/scripts/build-pictures.mjs. Pure: which
   pictures go where, the motion as CSS variables, the figure's HTML and the words of its credit (every word from
   ../../lib/marks.js). The page (app.js) loads, moves and pauses them; the tests read the same functions. */
import { esc } from './text.js';
import { SHOW_PICTURE, PAUSE_PICTURE, NEXT_PICTURE, UNKNOWN_AUTHOR, IMAGE_PREFIX, COMMONS, COMMONS_PAGE, STILL_AT_FRONT, stillAtChapter,
  stillRead, stillSource, manuscriptStills, PD_ART, fullPicture } from '../../lib/marks.js';

/** The reader's one setting: stop every moving picture (true), remembered like the narrator's settings. */
export const STILL_KEY = 'prp.bibliotheca.stills';
/** What a motion may do (the design's "motion stays inside the picture"): the scale from 1 to 1.2, so the picture always
    fills its frame; the framing's centre anywhere in the picture; a pan of 16 to 30 seconds; a fade of 2 or 3 pictures. */
export const LIMITS = { scale: [1, 1.2], xy: [0, 100], seconds: [16, 30], fade: [2, 3] };
/** The shape of each frame: the front's portrait frame, the chapter's band. */
export const RATIO = { front: '4 / 5', band: '16 / 9' };

const range = p => (p && typeof p.place === 'object' && Array.isArray(p.place?.chapters) ? p.place.chapters : null);
export const isFront = p => p?.place === 'front';
/** The book's front picture, or null. */
export const frontStill = file => (file?.pictures || []).find(isFront) || null;
/** The pictures at chapter n's head: one picture, or a fade's two or three (the pictures of one place, in order); [] for
    a chapter with no picture of its own (the front picture is not repeated). */
export function chapterStills(file, n) {
  const all = (file?.pictures || []).filter(p => { const r = range(p); return r && n >= r[0] && n <= r[1]; });
  if (!all.length) return [];
  if (all[0].motion?.kind !== 'fade') return [all[0]];
  const key = JSON.stringify(all[0].place);
  return all.filter(p => p.motion?.kind === 'fade' && JSON.stringify(p.place) === key).slice(0, LIMITS.fade[1]);
}
/** Whether a picture moves (a pan; a fade moves between its pictures). */
export const moves = p => p?.motion?.kind === 'pan' || p?.motion?.kind === 'fade';

const pct = v => `${+v}%`;
/** The motion as CSS variables: from (x0, y0, s0) to (x1, y1, s1) over --still-dur, alternating. A still picture, and
    any picture under reduced motion or "Still pictures", stands at its "to" framing (the CSS uses x1, y1, s1). */
export function motionVars(p) {
  const m = p?.motion || {};
  const to = Array.isArray(m.to) ? m.to : [50, 50, 1];
  const from = Array.isArray(m.from) ? m.from : to;
  return {
    '--still-x0': pct(from[0]), '--still-y0': pct(from[1]), '--still-s0': String(+from[2]),
    '--still-x1': pct(to[0]), '--still-y1': pct(to[1]), '--still-s1': String(+to[2]),
    '--still-dur': `${+(m.seconds || LIMITS.seconds[0])}s`,
  };
}
export const styleOf = vars => Object.entries(vars).map(([k, v]) => `${k}: ${v}`).join('; ');

/** A connection that asks to save data, or a slow one (2G): the picture waits for "Show the picture". */
export const lowData = conn => !!conn && (conn.saveData === true || /(^|-)2g$/.test(String(conn.effectiveType || '')));

/** The author as the reader sees him: the file page's name, or "Unknown author (as the file page states)". */
export const authorText = p => (p?.unknownAuthor ? UNKNOWN_AUTHOR : p?.author || '');

/** The short credit under a picture, as segments [{ text, href? }]: "Image: author, date · licence · Wikimedia Commons",
    the licence linked to its address (a public-domain picture has none) and the last words to the file page; a page
    of the manuscript ends with its link to the full picture instead. */
export function creditParts(p) {
  const who = [authorText(p), p.date].filter(Boolean).join(', ');
  return [
    { text: `${IMAGE_PREFIX}${who} · ` },
    { text: p.licence, href: p.licenceUrl || null },
    { text: ' · ' },
    { text: p.iiif ? fullPicture(p.iiif) : COMMONS, href: p.page, page: true },
  ];
}
const link = s => (s.href ? `<a href="${esc(s.href)}" target="_blank" rel="noreferrer"${s.page ? ' class="bk-still-page"' : ''}>${esc(s.text)}</a>` : esc(s.text));
export const partsHtml = parts => parts.map(link).join('');

/** A figure for one picture (kind: 'front' or 'band'). The image is not asked for until the page sets its src (near the
    screen; after the first chapter's text for the front); low: the connection saves data, so "Show the picture" is shown
    in its place. A moving picture has its pause button. A fade's later pictures wait behind the first. */
export function stillHtml(pics, { kind = 'band', low = false } = {}) {
  const list = Array.isArray(pics) ? pics : [pics];
  const p = list[0], fade = list.length > 1 && p.motion?.kind === 'fade';
  const mv = moves(p);
  const imgs = list.map((q, i) => `<img data-src="${esc(q.src)}" alt="${esc(q.alt || '')}" width="${esc(q.width)}" height="${esc(q.height)}" decoding="async"${i ? ' data-later' : ''}>`).join('');
  return `<figure class="bk-still bk-${kind}${mv ? ' moving' : ''}${fade ? ' fade' : ''}${low ? ' asks' : ''}" data-still="${esc(p.id)}" style="${esc(styleOf({ ...motionVars(p), '--still-ratio': RATIO[kind] || RATIO.band }))}">`
    + `<div class="bk-still-frame">${imgs}`
    + (mv ? `<button type="button" class="bk-still-pause" aria-pressed="false" aria-label="${esc(PAUSE_PICTURE)}" title="${esc(PAUSE_PICTURE)}"><span aria-hidden="true"></span></button>` : '')
    + (fade ? `<button type="button" class="prp-btn sm bk-still-next" hidden>${esc(NEXT_PICTURE)}</button>` : '')
    + '</div>'
    + `<button type="button" class="prp-btn sm bk-still-show" data-show-still${low ? '' : ' hidden'}>${esc(SHOW_PICTURE)}</button>`
    + `<figcaption class="bk-still-credit">${list.map(q => partsHtml(creditParts(q))).join('<br>')}</figcaption>`
    + '</figure>';
}

/** Where a picture is, in the sources' words: "at the front", or "with Chapter VII" (label: chapter n → its label). */
export const placeText = (p, label) => (isFront(p) ? STILL_AT_FRONT : stillAtChapter(label(range(p)[0])));

/** The sources' list of a book's pictures, as segments: each picture from Commons with its title, place, author, date,
    licence (linked), file page (linked) and the day it was read; the manuscript's pages as one sentence, each page a
    link; then the design's sentence on photographs of public-domain pictures (decision 4). [] for a book with none. */
export function sourcesParts(file, label = n => `chapter ${n}`) {
  const pics = file?.pictures || [];
  if (!pics.length) return [];
  const out = [];
  for (const p of pics.filter(q => !q.iiif)) {
    out.push({ text: `${stillSource({ title: p.title, place: placeText(p, label), author: authorText(p), date: p.date })} ` },
      { text: p.licence, href: p.licenceUrl || null }, { text: '. ' }, { text: COMMONS_PAGE, href: p.page }, { text: `, ${stillRead(p.read)}. ` });
  }
  const pages = pics.filter(q => q.iiif);
  if (pages.length) {
    out.push({ text: `${manuscriptStills({ licence: pages[0].licenceText || pages[0].licence, read: pages[0].read })} ` });
    pages.forEach((p, i) => out.push({ text: i ? (i === pages.length - 1 ? ' and ' : ', ') : '' }, { text: `image ${p.iiif}`, href: p.page }, { text: ` (${placeText(p, label)})` }));
    out.push({ text: '. ' });
  }
  out.push({ text: PD_ART });
  return out.filter(s => s.text);
}

/** A still's turn in Screens only (chapter n): the chapter's own picture, or else the front picture, as a portrait
    scene of Kino's stage carrying its own credit (kino/lib/stage.js, a direct record); null for a book with none. */
export function stillScene(file, n, bookTitle) {
  const p = chapterStills(file, n)[0] || frontStill(file);
  if (!p) return null;
  const [x, y] = p.motion?.to || [50, 25];
  return {
    id: `still-${p.id}`, title: p.title,
    visual: { kind: 'portrait', heading: bookTitle, position: `${x}% ${y}%`,
      image: { src: p.src, author: authorText(p), date: p.date, licence: p.licence, licenceUrl: p.licenceUrl, page: p.page, pageLabel: p.iiif ? fullPicture(p.iiif) : COMMONS, alt: p.alt } },
    still: p,
  };
}

/** Every address the sources name for a book's pictures (the page test's "names every picture shown"). */
export const sourcePages = file => (file?.pictures || []).map(p => p.page);
