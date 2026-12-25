// Reads two scans of one printing side by side, page against page (scan-text.mjs, `pair: true`: the two volumes of The
// Spirit of Laws alone, the repair pass of 25 December 2026). Both copies are the Colonial Press's printing of 1900, so
// every page, line and word of the one stands in the other at the same place, and a page of the witness can be laid
// over the scan's: what neither edition nor reader's rule could tell from one OCR (where the notes begin, which of the
// two columns a word stands in, whether a line is print or a smear) the two together show. What it does, page by page:
//   1. lays the witness's page over the scan's: the words that stand once in each give the shift, scale and turn
//      (fitPages), with a small local correction where a page is bent;
//   2. takes away what is not the text: the strip of the facing page's print at the margin, the running head (above the
//      witness's first line of text), and the notes, which begin under the last line that is full-size in both scans (one
//      OCR alone gives a smeared line of the notes the text's size, which let the lines above it into the text);
//   3. gives each word of the text the witness's reading of the same place (`wit`: the marks the scan lost);
//   4. reads the notes from both: their words sorted into the two columns and their lines, each line's two readings
//      aligned, and where they differ the reading that is a word kept (pickWords); a note opens on a line set in from its
//      column's margin, and its letter is the next of the run a, b, c … that either scan reads there (letterNotes).
// It returns pages in ocrPages's shape, so the rest of scan-text.mjs works on them as on any other scan's. No word is
// made: each comes from one of the two scans.
import { align } from './align.mjs';

const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const plain = t => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const lineText = l => l.words.map(w => w.t).join(' ');

/* ---------- one page laid over the other ---------- */
function solve3(M, v) {
  const a = M.map((r, i) => [...r, v[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let j = i + 1; j < 3; j++) if (Math.abs(a[j][i]) > Math.abs(a[p][i])) p = j;
    [a[i], a[p]] = [a[p], a[i]];
    if (Math.abs(a[i][i]) < 1e-9) return null;
    for (let j = 0; j < 3; j++) if (j !== i) { const f = a[j][i] / a[i][i]; for (let c = i; c < 4; c++) a[j][c] -= f * a[i][c]; }
  }
  return a.map((r, i) => r[3] / r[i]);
}
function affine(P) {
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], vx = [0, 0, 0], vy = [0, 0, 0];
  for (const [x, y, X, Y] of P) { const r = [1, x / 1000, y / 1000]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[i][j] += r[i] * r[j]; vx[i] += r[i] * X; vy[i] += r[i] * Y; } }
  const a = solve3(M, vx), b = solve3(M, vy);
  return a && b ? (x, y) => [a[0] + a[1] * x / 1000 + a[2] * y / 1000, b[0] + b[1] * x / 1000 + b[2] * y / 1000] : null;
}
/** The map from the witness page `b`'s places to the scan page `a`'s: { map(x, y), err, n }. */
export function fitPages(a, b) {
  const once = pg => { const m = new Map(); for (const l of pg.lines) for (const w of l.words) { const t = plain(w.t); if (t.length >= 4) m.set(t, m.has(t) ? null : w); } return m; };
  const A = once(a), B = once(b), P = [];
  for (const [t, w] of A) { const u = w && B.get(t); if (u) P.push([(u.b[0] + u.b[2]) / 2, u.b[3], (w.b[0] + w.b[2]) / 2, w.b[3]]); }
  if (P.length < 3) return null;
  const off = (f, [x, y, X, Y]) => { const [u, v] = f(x, y); return Math.hypot(u - X, v - Y); };
  // the three-point fit that most words agree with (the same words tried in the same order on every run)
  let best = null, seed = 7;
  const rnd = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let k = 0; k < 300; k++) {
    const f = affine([P[rnd(P.length)], P[rnd(P.length)], P[rnd(P.length)]]);
    if (!f) continue;
    const n = P.filter(p => off(f, p) < 12).length;
    if (!best || n > best.n) best = { f, n };
  }
  let Q = P.filter(p => off(best.f, p) < 25), f = affine(Q) || best.f;
  Q = P.filter(p => off(f, p) < 40);
  // a bent page: each place moved by what the nearest words are off by
  const rest = Q.map(p => { const [u, v] = f(p[0], p[1]); return [p[0], p[1], p[2] - u, p[3] - v]; });
  const map = (x, y) => {
    const [u, v] = f(x, y);
    const near = rest.map(r => [Math.hypot((r[0] - x) / 3, r[1] - y), r]).sort((p, q) => p[0] - q[0]).slice(0, 9).map(q => q[1]);
    return [u + median(near.map(r => r[2])), v + median(near.map(r => r[3]))];
  };
  return { map, err: median(Q.map(p => off(map, p))), n: Q.length };
}

/* ---------- the pages in pairs ---------- */
const spread = r => r.split(',').flatMap(x => { const [a, b] = x.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
function pagePairs(A, B, s) {
  const words = pg => new Set(pg.lines.flatMap(l => l.words.map(w => plain(w.t))).filter(t => t.length > 5));
  const qs = spread(s.witnessPages), W = new Map(qs.map(q => [q, words(B[q])])), out = [];
  let from = 0;
  for (const p of spread(s.pages)) {
    const a = words(A[p]);
    let best = null;
    for (let i = from; i < Math.min(qs.length, from + 10); i++) {
      const b = W.get(qs[i]);
      let n = 0;
      for (const t of a) if (b.has(t)) n++;
      const sc = n / Math.max(1, Math.min(a.size, b.size));
      if (!best || sc > best.sc) best = { i, sc };
    }
    if (!best || best.sc < 0.5) throw new Error(`page ${p} of the scan has no page of the witness like it`);
    out.push([p, qs[best.i]]); from = best.i + 1;
  }
  return out;
}

/* ---------- the notes' words ---------- */
// a reference's shape, which no dictionary has: a numeral, a figure, an abbreviation of a citation
const REF = /^[(\[“‘"']*(?:[ivxlcIVXLC]{1,8}|\d{1,4}(?:[-—–]\d{1,4})?|pp?|seq|[Ii]bid|cf|loc|cit|op|vol|ch|chap|lib|cap|tit|tom|secs?|arts?|leg|cod|ff|fol|Polit|Repub|Annal|Hist|St)[.,;:)\]’”"']*$/;
const ROMAN = /^(?=.)c{0,4}(?:xc|xl|l?x{0,4})(?:ix|iv|v?i{0,4})$/;
/** A lower-case numeral as it must stand, where an OCR read its strokes for each other ("Ixiv." for "lxiv.", "ili." for
    "iii.", "xvil." for "xvii."); the token itself when it is a numeral, or can be none. */
const numeral = t => {
  const m = t.match(/^([(\[]?)([ivxlcI1!|íì]{2,8})([.,;:)\]]*)$/);
  if (!m || ROMAN.test(m[2]) || !/[ivxlc]/.test(m[2]) || /^[IVXLC]+$/.test(m[2]) || /^[1]+$|^ill$/.test(m[2])) return t;
  const strokes = m[2].replace(/[!|1íì]/g, 'i'), tries = [strokes, strokes.replace(/^I/, 'l').replace(/I/g, 'i'), strokes.replace(/^I/, 'l').replace(/I/g, 'i').replace(/(?!^)l/g, 'i'), strokes.replace(/[Il]/g, 'i')];
  const n = tries.find(x => ROMAN.test(x));
  return n ? m[1] + n + m[3] : t;
};
const ODDSIGN = /[^\p{L}\p{N}.,;:!?()[\]’‘“”'"—–\-&§*%£]/u;
// (an ordinal in figures, "17th", "2d"; and as the witness's OCR reads one, "i7th", "sth", "zoth", "ist")
const NTH = /^\W*\d{1,4}(?:st|d|nd|rd|th|mo)\W*$/, NOTNTH = /^\W*(?:[\da-zI$;]{0,3}(?:th|mo)|[\diI$;z]{1,3}st|gist|[jz]d)\W*$/;
const quality = (t, known) => {
  const k = plain(t);
  if (NTH.test(t)) return 1;
  if (/^\W*[IVX]*T[TIVX]+\W*$/.test(t)) return 0.1; // ("IIT.", "TI.": a capital numeral's strokes)
  if (NOTNTH.test(t) && !known.count?.(`${t} `) && !/^(?:with|both|doth|hath)\W*$/i.test(t) && k.length < 5) return 0;
  if (!k) return /^["“”‘’'—.,]+$/.test(t) ? 0.5 : 0;
  if (ODDSIGN.test(t)) return 0.1;
  if (/^(?:torn|sees|earn|chaps?,|Nee|nee)\W*$/.test(t)) return 0.2; // (what the witness's OCR makes of tom., secs., carn-, chap., Nec: where the scan reads otherwise)
  if (REF.test(t)) return /^[ivxlcI]{2,}$/.test(k) && !/^[IVXLC]+\W*$/.test(t) && !ROMAN.test(t.match(/[ivxlcI]+/)[0]) ? 0.6 : 1;
  if (/\p{Ll}\p{Lu}/u.test(t) || /\p{L}\d|\d\p{L}/u.test(t)) return 0.1;
  // (by how often the shelf's other books have the word: one or two of them may hold another scan's misreading)
  const n = known.count ? known.count(t) : known(t) ? 20 : 0;
  return n >= 20 ? 1 : n >= 5 ? 0.9 : n >= 2 ? 0.7 : n ? 0.5 : 0.3;
};
// One word both scans read alike, its signs from both: a quotation mark one of them lost, and the other's stop kept
// beside it (`alt`) for the note's end and an abbreviation's.
const both = (w, o) => {
  let t = ODDSIGN.test(w.t) && !ODDSIGN.test(o.t) ? o.t : w.t;
  if (/^[(\[]?["“‘]/.test(o.t) && !/^[^\p{L}\p{N}]*["“‘’”']/u.test(t)) t = `“${t}`;
  if (/["”][.,;:]?$/.test(o.t) && !/["”’‘'][^\p{L}\p{N}]*$/u.test(t)) t = `${t}”`;
  return { ...w, t, alt: o.t };
};
/** Two readings of one line, [{ t, conf, b }] each, as one: where they differ, the stretch whose words read better. */
export function pickWords(a, b, known, note = () => {}) {
  if (!a.length) return b;
  if (!b.length) return a;
  const out = [];
  for (const op of align(a.map(w => plain(w.t) || w.t), b.map(w => plain(w.t) || w.t))) {
    const x = a.slice(op.i0, op.i1), y = b.slice(op.j0, op.j1);
    if (op.op === 'eq') { x.forEach((w, i) => out.push(both(w, y[i]))); continue; }
    const q = ws => (ws.length ? ws.reduce((n, w) => n + quality(w.t, known) * Math.max(1, plain(w.t).length), 0) / ws.reduce((n, w) => n + Math.max(1, plain(w.t).length), 0) : 0);
    const qx = q(x), qy = q(y), tx = x.map(w => w.t).join(' '), ty = y.map(w => w.t).join(' ');
    let take;
    // (a word one scan alone has, where the other has a word in the same place, is a smear's)
    const free = (ws, others) => ws.filter(w => !others.some(o => Math.min(o.b[2], w.b[2]) - Math.max(o.b[0], w.b[0]) > 0.3 * (w.b[2] - w.b[0])));
    if (!x.length) take = qy >= 0.6 || /^\W*$/.test(ty) ? free(y, a) : [];
    else if (!y.length) {
      // (and only where the witness has room for it between its words)
      const l = b[op.j0 - 1]?.b[2] ?? -Infinity, r = b[op.j0]?.b[0] ?? Infinity;
      take = qx >= 0.6 && r - l > 0.8 * (x.at(-1).b[2] - x[0].b[0]) || /^\W*$/.test(tx) ? free(x, b) : [];
    }
    // (one reading the other's with letters lost, "rst" for "first": the whole one)
    else if (x.length === 1 && y.length === 1 && qx >= 0.7 && qy >= 0.7 && plain(ty) !== plain(tx) && (plain(ty).includes(plain(tx)) || plain(tx).includes(plain(ty)))) take = plain(ty).length > plain(tx).length ? y : x;
    else {
      // (the witness's copy is the cleaner of the two: its reading where the scan's is not clearly the better, and a
      // whole stretch before a smear's two or three letters)
      const lx = plain(tx).length, ly = plain(ty).length;
      // (a figure in one scan where the other reads its strokes for letters: "11" and "n", "1" and "i")
      const one = x.length === 1 && y.length === 1, was = out.at(-1)?.t || '', afterRef = /^(?:secs?|arts?|pp?|laws?|legs?|tits?|and|or|to|\d+)\W*$/i.test(was);
      const same = (d, c) => ({ i: ['1'], l: ['1'], t: ['1'], r: ['1'], x: ['1'], xx: ['11'], n: ['11'], u: ['11'], ii: ['11'], s: ['5'], z: ['2'], o: ['0', '9', '6'] })[plain(c)]?.includes(plain(d));
      if (one && same(tx, ty) && (afterRef || /^\W*n\W*$/.test(ty))) take = x;
      else if (one && same(ty, tx) && (afterRef || /^\W*n\W*$/.test(tx))) take = y;
      // (the edition numbers sections and articles in figures: the witness's "sec. i" is a 1)
      else if (one && /^[(]?[iI][.,;:)]*$/.test(ty) && /^(?:secs?|arts?)\.$/.test(was)) take = [{ ...y[0], t: ty.replace(/[iI]/, '1') }];
      else take = ly > 1.5 * lx && qy >= 0.2 ? y : lx > 1.5 * ly && qx >= 0.5 && qy < 0.6 ? x : qx > qy + 0.15 ? x : y;
    }
    // ("torn." for "tom.", as the witness's OCR reads it throughout)
    out.push(...(take === y ? y.map(w => (/^torn[.,]*$/.test(w.t) ? { ...w, t: w.t.replace('torn', 'tom') } : w)) : take));
    if (plain(tx) !== plain(ty)) note(`${take === x ? 'scan' : take === y ? 'witness' : take.length ? 'part' : 'neither'} (${qx.toFixed(1)}/${qy.toFixed(1)}) "${tx}" | "${ty}"`);
  }
  return out;
}

/** A note's words with its quotation marks as the edition sets them, one “ before and one ” after, close to the word (the
    two OCRs give “‘, ‘‘, " and ’’, a space inside), its numerals' strokes read, and a lone sign that is no print gone. */
function tidy(words, known) {
  words = words.map((w, i) => {
    let t = w.t;
    // (a stop one of the scans reads a comma or a colon: at the note's end, and after a citation's abbreviation)
    if (w.alt && /[,:;]["”]?$/.test(t) && /\.["”]?$/.test(w.alt) && (i === words.length - 1 || /^[(“"‘]*(?:lib|tit|secs?|chaps?|cap|tom|arts?|pp?|vol|leg|cod|ibid)[,:;]$/i.test(t))) t = t.replace(/[,:;](["”]?)$/, '.$1');
    if (/[?!]$/.test(t) && w.alt && !/[?!]/.test(w.alt) && /["”’.][?!]$/.test(t)) t = t.slice(0, -1);
    return t === w.t ? w : { ...w, t };
  });
  const ws = words.filter(w => !/^[^\p{L}\p{N}“”‘’"&§=+—–.,;:()-]+$/u.test(w.t)).map(w => ({ ...w, t: numeral(w.t.replace(/[‘’]{2}|“‘|‘“|”’|’”|“{2}|”{2}|''|,,(?=\p{L})/gu, '"')) }));
  const out = [];
  let open = false, glue = false;
  // (whether a lone mark opens: a later word closes before another opens)
  const opens = i => { for (let j = i + 1; j < Math.min(ws.length, i + 40); j++) { const x = ws[j].t; if (/^[(\[]?["“]./.test(x) || /^["”“]$/.test(x)) return /^["”“]$/.test(x) && !open; if (/["”][.,;:!?)\]]*$/.test(x)) return true; } return false; };
  for (const [i, w] of ws.entries()) {
    let t = w.t;
    // (a lone ‘ or ’ before a word stands for “ where a closing ” follows)
    if (/^[‘’'](?:\p{Lu}|$)/u.test(t) && !open && ws.slice(i, i + 25).some((x, j) => (j || x.t.length > 2) && /["”]/.test(x.t.slice(1)))) t = `"${t.slice(1)}`;
    t = t.replace(/^[‘“"']+\*+/, '"');
    if (/^["”]?[.,]?["”]?—["”“‘]+$/.test(t)) { if (out.length) out.push({ ...w, t: t.replace(/["”“‘]+$/, '').replace(/"/g, '”') }); glue = true; open = true; continue; }
    if (/^["“”‘’'][.,;:]?$/.test(t)) {
      if (t.length > 1 || (open && !opens(i)) || (/^[”’']$/.test(t) && !opens(i))) { if (out.length) { const p = out.at(-1); if (!/["”]$/.test(p.t)) p.t = t.length > 1 ? `${p.t.replace(/[.,;:]$/, '')}${t.at(-1)}”` : `${p.t}”`; } open = false; } else if (i < ws.length - 1) { glue = true; open = true; }
      continue;
    }
    t = t.replace(/^([(\[]?)["“”]\s*(?=.)/, (m, p) => { open = true; return `${p}“`; });
    if (glue) { if (!/^“/.test(t)) t = `“${t}`; glue = false; }
    t = t.replace(/["“”](?=[.,;:!?)\]]*$)/, '”').replace(/”([.,])$/, '$1”').replace(/(?<=\p{L})["“”](?=\p{L})/gu, '’');
    if (/”[.,;:!?)\]]*$/.test(t)) open = false;
    out.push({ ...w, t });
  }
  return paired(out);
}

/** The quotation marks of a note's words in pairs: a closing mark with nothing open and another closing one after it is
    the next word's opening ("Tacit.” Annal.”"), an opening one before a small letter while one is open the last word's
    closing ("“History of the Jews “by"), and one mark for two ("“‘", "”’"). */
function paired(ws) {
  // (a stop set off from its word, "LIV. ;": close to it; the same stop twice, or one alone at a line's end after another
  // stop: a speck. The points of an omission, ". . .", stay)
  ws = ws.reduce((out, w, i) => {
    const was = out.at(-1), dots = /^\.+$/.test(w.t) && (/^\.+$/.test(ws[i + 1]?.t || '') || /^\.+$/.test(ws[i - 1]?.t || ''));
    if (!was || dots || !/^[.,;:]$/.test(w.t)) out.push(w);
    else if (!was.t.endsWith(w.t) && !(/[.,;:]$/.test(was.t) && (!ws[i + 1] || ws[i + 1].l !== w.l))) was.t += w.t;
    return out;
  }, []);
  for (let i = ws.length - 1; i > 0; i--) if (/^[(\[]$/.test(ws[i - 1].t)) { ws[i] = { ...ws[i], t: ws[i - 1].t + ws[i].t }; ws.splice(i - 1, 1); }
  ws = ws.map(w => ({ ...w, t: w.t.replace(/(?<=[\p{L}\p{N}.,;:!?])[‘’'“”"]*["“”][‘’'“”"]*$/u, '”') }));
  ws = ws.map(w => ({ ...w, t: w.t.replace(/[“"]['‘’“"]+/g, '“').replace(/['‘’”"]+”|”['‘’"]+/g, '”').replace(/—["“”’‘'*]+\s*(?=[\p{L}]|$)/gu, '—“') }));
  let open = false;
  const next = i => { for (let j = i + 1; j < ws.length; j++) { const m = ws[j].t.match(/[“”]/); if (m) return m[0]; } return ''; };
  for (let i = 0; i < ws.length; i++) {
    let t = ws[i].t;
    // (an opening mark run off the dash before its word: "—“" and "Annals")
    if (/—“$/.test(t) && ws[i + 1]) { ws[i + 1].t = ws[i + 1].t.replace(/^[“"”]*/, '“'); ws[i].t = t.slice(0, -1); continue; }
    if (/^[(\[]?“/.test(t)) {
      if (!open && i && /^“\p{Ll}/u.test(t) && /”$/.test(ws[i - 1].t) && !next(i) && !/”/.test(t)) t = t.slice(1);
      else if (open && i && /^“\p{Ll}/u.test(t) && next(i) !== '”' && !/”/.test(t)) { t = t.slice(1); ws[i - 1].t += '”'; open = false; } else open = true;
    }
    if (/—“/.test(t)) open = true;
    if (/”[^\p{L}\p{N}]*$/u.test(t)) {
      if (!open && i < ws.length - 1 && next(i) === '”' && /^\p{L}/u.test(ws[i + 1].t)) { t = t.replace('”', ''); ws[i + 1].t = `“${ws[i + 1].t}`; } else open = false;
    }
    ws[i].t = t;
  }
  return ws.filter(w => w.t);
}

/* ---------- the pages ---------- */
export function pairPages(A, B, s, { ocrPages, known, log = [] }) {
  const pairs = pagePairs(A, B, s), noteLog = [];
  const sizes = ps => median(ps.flatMap(pg => pg.lines.filter(l => l.words.length >= 4).map(l => l.size)));
  const medA = sizes(pairs.map(p => A[p[0]])), medB = sizes(pairs.map(p => B[p[1]]));
  const pages = [...A], stage = new Map();
  for (const [p, q] of pairs) {
    const a = A[p], fit = fitPages(a, B[q]);
    if (!fit || fit.err > 12) log.push(`p${p}: the witness's page ${q} lies badly over it (${fit ? `${fit.err.toFixed(1)}, ${fit.n} words` : 'no fit'})`);
    const put = b => { const [x0, y0] = fit.map(b[0], b[1]), [x1, y1] = fit.map(b[2], b[3]); return [x0, y0, x1, y1]; };
    const bl = B[q].lines.map(l => ({ size: l.size / medB, words: l.words.map(w => ({ t: w.t, conf: w.conf, b: put(w.b) })), top: B[q].lines[0] === l }));
    for (const l of bl) { l.y0 = median(l.words.map(w => w.b[1])); l.y1 = median(l.words.map(w => w.b[3])); }
    // the running head: the witness's first line, when it is one
    // (not a chapter's own first line, "7. — A Reflection")
    const numbered = l => /^\W*\d{1,3}\W*$|^[ivxl]+$/.test(l.words[0].t) && !/—/.test(lineText(l)) || /^\d{2,3}$/.test(l.words.at(-1).t);
    while (bl.length && bl[0].y0 < 0.16 * a.h && bl[0].words.length <= 10 && (s.furniture.some(re => re.test(lineText(bl[0]).trim())) || (bl[0].words.length <= 6 && numbered(bl[0])))) bl.shift();
    const headY = bl.length ? bl[0].y0 : 0;
    // the measure, from the scan's full lines
    const full = a.lines.filter(l => l.words.length >= 6 && l.size > 0.85 * medA && l.size < 1.3 * medA);
    const L = median(full.map(l => l.bbox[0])), R = median(full.map(l => l.bbox[2])), W = R - L;
    const own = [];
    for (const l of a.lines) {
      // (a word past the margin stays where it is set close to the line's next, on a page with verse set in)
      const words = l.words.filter((w, i) => w.b[0] < R + 0.035 * W && (w.b[2] > L - 0.035 * W || (l.words[i + 1]?.b[0] - w.b[2] < 0.025 * W && w.b[2] > L - 0.12 * W && known(w.t))));
      const y1 = median(l.words.map(w => w.b[3]));
      if (!words.length || y1 < headY + 5) { log.push(`p${p}: furniture "${lineText(l)}"`); continue; }
      if (words.length < l.words.length) log.push(`p${p}: margin "${l.words.filter(w => !words.includes(w)).map(w => w.t).join(' ')}"`);
      own.push(words.length === l.words.length ? l : { ...l, words, bbox: [words[0].b[0], l.bbox[1], words.at(-1).b[2], l.bbox[3]] });
    }
    stage.set(p, { a, q, bl, own, L, R, W, fit });
  }
  // where the notes begin: under the last line full-size in both scans (and any next to it that is so in one, the other
  // having lost it or set its size by its neighbours)
  const pitch = median([...stage.values()].flatMap(g => g.own.slice(1).map((l, i) => l.bbox[1] - g.own[i].bbox[1]).filter(d => d > 0.6 * medA && d < 3 * medA)));
  for (const [p, g] of stage) {
    const over = (w, l) => Math.abs(w.b[3] - median(l.words.map(x => x.b[3]))) < 0.3 * pitch && w.b[2] > l.bbox[0] && w.b[0] < l.bbox[2];
    let last = -1;
    g.own.forEach((l, i) => {
      const hit = g.bl.filter(m => m.words.some(w => over(w, l)));
      l.w = hit.length ? median(hit.map(m => m.size)) : null;
      if (l.size >= 0.85 * medA && l.w != null && l.w >= 0.87) last = i;
    });
    for (let l; (l = g.own[last + 1]); last++) {
      const sz = l.size / medA, t = lineText(l);
      const good = l.words.filter(w => /^\W*\p{L}{2,}\W*$/u.test(w.t) && known(w.t)).length;
      if (!(sz > 0.9 && sz < 1.15 && (l.w == null || l.w >= 0.8 || l.bbox[2] - l.bbox[0] > 0.9 * g.W) && l.words.length >= 5 && good >= 0.6 * l.words.length)
        && !(l.w >= 0.95 && sz > 0.7 && l.words.length <= 3 && /^[\p{L}\W]+$/u.test(t) && /\p{L}{3}/u.test(t))) break;
      log.push(`p${p}: a line of the text by one scan's size alone "${t}"`);
    }
    const baseY = last < 0 ? 0 : median(g.own[last].words.map(w => w.b[3]));
    g.last = last; g.baseY = baseY;
    const tail = g.own.slice(last + 1);
    // a line full-size in one scan only, next under the text: a place to look at
    for (const l of tail.slice(0, 1)) if ((l.w ?? 0) >= 0.87 || (l.size >= 0.85 * medA)) log.push(`p${p}: boundary, first line under the text "${lineText(l)}" size ${(l.size / medA).toFixed(2)} witness ${l.w?.toFixed(2)}`);
    if (last < 0) log.push(`p${p}: boundary, no line of the text`);
  }
  return buildPages({ A, s, pairs, stage, medA, medB, pages, pitch, ocrPages, known, log });
}

const LETTER = /^([a-z])(?=[“‘"'*(\p{Lu}])/u;
/** A line's first token as a note's mark: { label, rest }, rest the token without it ('' for a mark on its own); label
    '?' for a sign the OCR read in a letter's place; null when the token is no mark. */
function opening(words) {
  if (!words.length) return null;
  const t = words[0].t, next = words[1]?.t || '';
  let m;
  if (/^[a-z]$/.test(t)) return { label: t, rest: '' };
  if (/^\*$/.test(t) && next) return { label: '*', rest: '' };
  if ((m = t.match(/^\*(?=[“"‘\p{Lu}])/u))) return { label: '*', rest: t.slice(1) };
  if ((m = t.match(LETTER))) return { label: m[1], rest: t.slice(1) };
  if (/^[^\p{L}\p{N}“‘"'(]{1,2}$/u.test(t) && next) return { label: '?', rest: '' };
  if ((m = t.match(/^[^\p{L}\p{N}“‘"'(]{1,2}(?=[\p{Lu}“"‘])/u))) return { label: '?', rest: t.slice(m[0].length) };
  if ((m = t.match(/^([^\p{L}\s]{1,3}|[a-z]{1,2})(?=[“"]|\p{Lu}\p{Ll})/u))) return { label: /^[a-z]$/.test(m[1]) ? m[1] : '?', rest: t.slice(m[1].length) };
  if (/^\d$/.test(t) && /^["“‘(]?\p{Lu}/u.test(next)) return { label: '?', rest: '' };
  if (/^[\p{L}\W]{1,2}$/u.test(t) && /^["“‘(]?\p{Lu}/u.test(next) && !/^(?:A|I|O|An|In|On|At|As|Is|It|If|Of|Or|So|To|No|He|We|My|Be|By|Do|Go|Me|Up|Us|Mr|St|Dr|de|in|of|to|et|ad|\W+)$/.test(t)) return { label: '?', rest: '' };
  return null;
}

function buildPages({ A, s, pairs, stage, medA, pages, pitch, ocrPages, known, log }) {
  // the text: the scan's lines down to the last, the notes taken off
  for (const [p, g] of stage) pages[p] = { ...A[p], lines: g.own.slice(0, g.last + 1) };
  // the witness's words of the text, each beside the scan's word in the same place, and in their own order
  const theirText = [];
  for (const [, g] of stage) {
    const ws = g.bl.flatMap(l => l.words.filter(w => (w.b[1] + w.b[3]) / 2 <= g.baseY + 0.1 * pitch && w.b[0] < g.R + 0.035 * g.W && w.b[2] > g.L - 0.035 * g.W));
    for (const l of g.own.slice(0, g.last + 1)) for (const w of l.words) {
      let hit = null;
      for (const o of ws) {
        const x = Math.min(o.b[2], w.b[2]) - Math.max(o.b[0], w.b[0]), y = Math.min(o.b[3], w.b[3]) - Math.max(o.b[1], w.b[1]);
        if (x > 0.5 * Math.min(o.b[2] - o.b[0], w.b[2] - w.b[0]) && y > 0 && (!hit || x > hit.x)) hit = { x, o };
      }
      // (the witness sets a question's sign off from its word, "men ?": it is the word's, and no mark misread)
      const after = hit && /[!?]$/.test(w.t) && !/[!?]/.test(hit.o.t) ? ws[ws.indexOf(hit.o) + 1] : null;
      if (hit) { w.wit = hit.o.t + (after && /^[!?]/.test(after.t) && after.b[0] >= hit.o.b[0] ? after.t[0] : ''); hit.o.met = true; }
    }
    // (and "defeat ?f": the sign the word's, the letter the mark)
    for (const l of g.own.slice(0, g.last + 1)) l.words.forEach((w, i) => { if (i && /^[!?][b-z]$/.test(w.t)) { l.words[i - 1].t += w.t[0]; if (l.words[i - 1].wit) l.words[i - 1].wit += w.t[0]; w.t = w.t[1]; if (/^[!?]./.test(w.wit || '')) w.wit = w.wit.slice(1); } });
    const t = g.bl.map(l => l.words.filter(w => ws.includes(w)).map(w => w.t).join(' ')).filter(Boolean);
    theirText.push(...t);
    g.lost = ws.filter(w => !w.met && /\p{L}{2}|\d/u.test(w.t));
    if (g.lost.length) log.push(`p${g.a.p}: text, the witness alone reads "${g.lost.map(w => w.t).join(' ')}"`);
  }
  const body = ocrPages(pages, s.pages.split(',').map(r => r.split('-').map(Number)), { cut: 0, furniture: s.furniture, lettered: s.lettered, columns: s.columns, headLine: s.headLine, capsLine: s.capsLine, signature: s.signature });
  // the second column's margin, as far across the measure as on the book's other pages
  const note = 0.62 * pitch; // a note's line to the next (31 to the text's 58), a little over
  const rowsOf = (lines, g) => {
    const mid = (g.L + g.R) / 2, cols = [[], []];
    for (const l of lines) {
      const part = [[], []];
      for (const w of l.words) part[w.b[0] < mid - 0.004 * g.W ? 0 : 1].push(w);
      part.forEach((ws, c) => { if (ws.length) cols[c].push({ words: ws.sort((x, y) => x.b[0] - y.b[0]), y: median(ws.map(w => (w.b[1] + w.b[3]) / 2)) }); });
    }
    return cols.map(rows => {
      rows.sort((x, y) => x.y - y.y);
      const out = [];
      for (const r of rows) {
        const last = out.at(-1);
        if (last && r.y - last.y < 0.45 * note) { last.words = [...last.words, ...r.words].sort((x, y) => x.b[0] - y.b[0]); } else out.push({ ...r });
      }
      return out;
    });
  };
  const all = [];
  for (const [p, g] of stage) {
    const under = w => (w.b[1] + w.b[3]) / 2 > g.baseY + 0.1 * pitch;
    const junk = t => s.signature?.test(t) || s.furniture.some(re => re.test(t)) || /^vo\S{1,2} ?[IVl1]{1,2}[.,]? ?—.{0,5}$/i.test(t);
    const mine = g.own.slice(g.last + 1).filter(l => !junk(lineText(l).trim())).map(l => ({ words: l.words }));
    const theirs = g.bl.map(l => ({ words: l.words.filter(under) })).filter(l => l.words.length && !junk(lineText(l).trim()));
    // (`oneScan`: pages whose notes' witness lies wrong or is a smear, read from the scan alone)
    const a = rowsOf(mine, g), b = rowsOf(s.oneScan?.includes(p) ? [] : theirs, g);
    // a short note alone is set across the middle of the page, over the gutter: one row
    const across = [], apart = s.apart?.includes(p);
    for (const src of [b, a]) for (const r of src[1]) {
      const l = src[0].find(x => Math.abs(x.y - r.y) < 0.45 * note);
      // (`across`: pages where such a note is set from the margin on; `apart`: pages where none is)
      if (l && !apart && (l.words[0].b[0] > g.L + 0.05 * g.W || s.across?.includes(p)) && r.words[0].b[0] - l.words.at(-1).b[2] < 0.018 * g.W) across.push(r.y);
    }
    for (const src of [b, a]) {
      src[1] = src[1].filter(r => {
        if (!across.some(y => Math.abs(y - r.y) < 0.55 * note)) return true;
        const l = src[0].find(x => Math.abs(x.y - r.y) < 0.45 * note);
        if (l) l.words.push(...r.words); else src[0].push(r);
        return false;
      });
      src[0].sort((x, y) => x.y - y.y);
    }
    if (s.showRows) s.showRows.set(p, { a, b, g });
    g.rows = [0, 1].map(c => {
      const rows = b[c].map(r => ({ y: r.y, b: r.words, a: [] }));
      for (const r of a[c]) for (const w of r.words) {
        // (each word by its own place: a smeared line of the scan's covers two of the notes' lines)
        const y = (w.b[1] + w.b[3]) / 2, near = rows.filter(x => !x.alone).sort((x, z) => Math.abs(x.y - y) - Math.abs(z.y - y))[0];
        if (near && Math.abs(near.y - y) < 0.55 * note) near.a.push(w);
        else {
          const own = rows.find(x => x.alone && Math.abs(x.y - y) < 0.45 * note);
          if (own) own.a.push(w); else rows.push({ y, a: [w], b: [], alone: true });
        }
      }
      return rows.sort((x, z) => x.y - z.y).map(r => ({ ...r, a: r.a.sort((x, z) => x.b[0] - z.b[0]) }));
    });
    all.push([p, g]);
  }
  /* the notes: each line's two readings as one, a note opened by a line set in from its column's margin */
  const used = new Set();
  const real = w => /[\p{L}\p{N}“"‘]/u.test(w.t), MARGIN = [-0.005, 0.518], byPage = new Map();
  for (const [p, g] of all) {
    const at = w => (w.b[0] - g.L) / g.W, lines = [];
    // (a line one scan alone has: most of its letters in words known, two of them at least of three letters)
    const good = ws => { const n = w => plain(w.t).length, ok = ws.filter(w => quality(w.t, known) >= 0.7); return ok.filter(w => n(w) > 2).length > 1 && ok.reduce((t, w) => t + n(w), 0) >= 0.6 * ws.reduce((t, w) => t + n(w), 0); };
    g.rows.forEach((rows, c) => {
      const lefts = rows.map(r => { const xs = [r.b.find(real), r.a.find(real)].filter(Boolean).map(at); return xs.length ? Math.min(...xs) : null; });
      const near = lefts.filter(x => x != null && Math.abs(x - MARGIN[c]) < 0.013), margin = near.length ? near.sort((x, y) => x - y)[Math.floor((near.length - 1) / 3)] : MARGIN[c];
      rows.forEach((r, i) => {
        const ind = lefts[i] == null ? 0 : lefts[i] - margin, oa = opening(r.a), ob = opening(r.b);
        const rest = (ws, o) => (o ? (o.rest ? [{ ...ws[0], t: o.rest }, ...ws.slice(1)] : ws.slice(1)) : ws);
        const said = [oa, ob].filter(Boolean).map(o => o.label);
        const read = opens => {
          const x = opens ? rest(r.a, oa) : r.a, y = opens ? rest(r.b, ob) : r.b, ws = pickWords(x, y, known, m => log.push(`p${p}: notes, ${m}`));
          // (the letter once more, where one scan's reading of it was not known for a letter: "h Voltaire", "0 “Annal.”")
          if (opens && ws.length > 1 && /^[^\s“"‘]{1,2}$/.test(ws[0].t) && [x, y].some(z => z.length && plain(z[0].t) === plain(ws[1].t))) ws.shift();
          return ws;
        };
        if (r.alone && !s.oneScan?.includes(p) && !(r.a.filter(w => quality(w.t, known) >= 0.8 && plain(w.t).length > 2).length >= 0.6 * r.a.length || good(r.a))) { log.push(`p${p}: notes, no line of the witness's at "${r.a.map(w => w.t).join(' ')}"`); return; }
        if (!pickWords(r.a, r.b, known).length) return;
        // (the sheet's number or a page's, alone at the foot between the columns)
        if (lefts[i] > 0.3 && lefts[i] < 0.48 && /^\W*\d{1,3}\W*$/.test((r.b.length ? r.b : r.a).map(w => w.t).join(' '))) { log.push(`p${p}: furniture "${r.a.map(w => w.t).join(' ')}"`); return; }
        // (`noteOpenings`, by page: the words a line begins with, and the letter of the note it opens, '' for none; a letter
        // before words inside a line parts it there: for the places the rule cannot tell, each read in the scans)
        const all = pickWords(r.a, r.b, known), from = j => all.slice(j).map(w => w.t).join(' ').replace(/^[^\p{L}\p{N}]*[a-z]?[^\p{L}\p{N}]*(?=[\p{Lu}\p{N}])|^[^\p{L}\p{N}]+/u, '');
        const hints = Object.entries(s.noteOpenings?.[p] || {}).filter(([w]) => !used.has(`${p} ${w}`)).map(([w, letter]) => ({ w, letter, k: all.findIndex((_, j) => from(j).startsWith(w)) })).filter(h => h.k >= 0).sort((x, z) => x.k - z.k);
        if (hints.length) {
          hints.forEach(h => used.add(`${p} ${h.w}`));
          const lone = j => j >= 0 && /^[^\p{L}\p{N}]*[a-z]?[^\p{L}\p{N}]*$|^bp\W*$/u.test(all[j].t), cut = hints.map((h, n) => (h.letter && lone(h.k - 1) && h.k - 1 > (hints[n - 1]?.k ?? -1) ? h.k - 1 : h.k));
          if (cut[0] > 0) { const head = all.slice(0, cut[0]); lines.push({ p, c, read: opens => (opens ? rest(head, oa?.label && plain(all[0].t) === plain(r.a[0].t) ? oa : ob) : head), said, ind, y: r.y }); }
          hints.forEach((h, n) => lines.push({ p, c, read: () => all.slice(h.letter && lone(h.k) && h.k + 1 < (cut[n + 1] ?? all.length) ? h.k + 1 : h.k, cut[n + 1]).map((w, j) => (j || !h.letter ? w : { ...w, t: w.t.replace(/^(?:[a-z]|[^\p{L}\p{N}“‘"'(])+(?=["“‘'\p{Lu}])/u, '') })), said: [], ind, y: r.y + 1 + n, force: h.letter }));
          return;
        }
        // (two or three short notes on one row across the page: "d Ibid. e Ibid.")
        if (ind >= 0.05 && said.length) {
          const all = read(false), cuts = all.map((w, j) => j).filter(j => j && j < all.length - 1 && /^(?:[a-z]|[^\p{L}\s“”"‘’—&(]|\d)$/u.test(all[j].t) && /[.,”"’)]$/.test(all[j - 1].t) && /^[“"‘(]?\p{Lu}/u.test(all[j + 1].t));
          if (cuts.length) {
            [0, ...cuts].forEach((from, n) => {
              const ws = all.slice(from, cuts[n]), t = ws[0].t, o = opening(ws);
              lines.push({ p, c, read: opens => (opens && o ? (o.rest ? [{ ...ws[0], t: o.rest }, ...ws.slice(1)] : ws.slice(1)) : ws), said: n ? [/^[a-z]$/.test(t) ? t : '?'] : said, ind: n ? 0.02 : ind, y: r.y + n / 10 });
            });
            return;
          }
        }
        lines.push({ p, c, read, said, ind, y: r.y });
      });
    });
    byPage.set(p, lines);
  }
  const lost = Object.entries(s.noteOpenings || {}).flatMap(([p, h]) => Object.keys(h).filter(w => !used.has(`${p} ${w}`)).map(w => `noteOpenings: no line of page ${p}'s notes has "${w}": ${byPage.get(+p).map(l => lineText({ words: l.read(false) })).join(' / ')}`));
  if (lost.length) throw new Error(lost.join('\n'));
  // (a Book begins on the page: its notes' letters begin again)
  const books = new Set(body.filter(pg => pg.body.some(l => l.kind === 'center' && s.restart.test(lineText(l).trim()))).map(pg => pg.p));
  letterNotes([...byPage.values()].flat(), books, log);
  for (const [p, lines] of byPage) {
    const notes = [];
    for (const l of lines) {
      l.words = l.read(Boolean(l.label)).map(w => ({ ...w, l }));
      if (l.label) notes.push({ cont: false, label: l.label, said: l.said, lines: [l], p }); else if (notes.length) notes.at(-1).lines.push(l);
      else notes.push({ cont: true, label: null, lines: [l], p });
    }
    for (const n of notes) {
      const ws = tidy(n.lines.flatMap(l => l.words));
      // (a dash is set close: "—Ed.", "Polit.”—“Ann.", never "— Ed.")
      for (let i = 0; i + 1 < ws.length; i++) if (/—$/.test(ws[i].t) || (/^—/.test(ws[i + 1].t) && !/—$/.test(ws[i].t))) { ws[i + 1].t = ws[i].t + ws[i + 1].t; ws[i + 1].b = ws[i + 1].l === ws[i].l ? [ws[i].b[0], ws[i].b[1], ws[i + 1].b[2], ws[i + 1].b[3]] : ws[i + 1].b; ws.splice(i--, 1); }
      for (const l of n.lines) l.words = ws.filter(w => w.l === l);
      n.lines = n.lines.filter(l => l.words.length);
    }
    // (a page with no note's opening and no words: a smear)
    if (notes.length === 1 && notes[0].cont && notes[0].lines.flatMap(l => l.words).filter(w => (plain(w.t).length > 2 && quality(w.t, known) >= 0.8) || (w.alt && plain(w.t))).length < 2) { log.push(`p${p}: notes, a smear "${notes[0].lines.map(lineText).join(' ')}"`); notes.length = 0; }
    byPage.set(p, notes);
  }
  const last = new Map(body.map(pg => [pg.p, pg]));
  for (const [p] of stage) {
    const pg = last.get(p);
    pg.notes = byPage.get(p).map(n => ({ cont: n.cont, label: n.label, said: n.said, lines: n.lines.map((l, i) => {
      const words = i || n.cont ? l.words : [{ t: n.label, conf: 100, b: l.words[0].b }, ...l.words];
      return { words, bbox: [words[0].b[0], words[0].b[1], words.at(-1).b[2], words.at(-1).b[3]], base: 0, size: 0 };
    }) }));
  }
  body.witness = theirText.join('\n');
  return body;
}

// (a letter as the OCRs read it: those of like shape)
const LIKE = { a: 'aeou', b: 'bhl', c: 'ceo', d: 'dcl', e: 'eco', f: 'ftlj', g: 'gqyp', h: 'hbkl', i: 'ijlt', j: 'jilfy', k: 'khb', l: 'litjf', m: 'mnw', n: 'nmur', o: 'oceau', p: 'pgbr', q: 'qgp', r: 'rnv', s: 'sgz', t: 'tilf', u: 'uvnw', v: 'vyuwr', w: 'wvu', x: 'xz', y: 'yvg', z: 'zsx' };
const SIGN = '[^\\s\\p{L}\\p{N}.,;:!?()\\[\\]—–\\-“”"’‘\'&$£%]';
const AFTER_STOP = new RegExp(`^(.*[\\p{L}\\p{N}][”’")\\]]*[.,;:!?]+(?:[”"]|’’)?|[.,;:]+)([a-z]\\d?|\\d${SIGN}|[a-z]?${SIGN}{1,3}[a-z]?|[’'"]${SIGN}{0,2}|[02-9]|[&$£%]|[!?|]|\\p{Lu}|é)$`, 'u');
const AFTER_WORD = new RegExp(`^(.*\\p{L}{2}[”")]?)(${SIGN}{1,3}[a-z]?)([.,;:]?)$`, 'u');
/** A word's reading with a note's mark at its end: { cut, mark, str } (cut the word without it; mark the letter read, or
    a sign; str how sure), or null. `other` is the other scan's reading of the same word. */
function marked(t, other, known) {
  const L = plain(t), O = other == null ? null : plain(other);
  let m;
  if (/[~¬=]$/.test(t) && other != null && /[-¬]$/.test(other)) return null; // a hyphen at the line's end
  if ((m = t.match(AFTER_STOP))) {
    if (/^[’'"]$/.test(m[2]) && (other == null || /[’'"”]$/.test(other) || (L !== O && O !== plain(m[1])))) return null; // a closing quotation mark
    if (/^[!?]$/.test(m[2]) && /[!?]$/.test(m[1])) return null;
    return { cut: m[1], mark: m[2].match(/[a-z]/)?.[0] || '*', str: /^[’'"]$/.test(m[2]) ? 1.6 : 2 };
  }
  if ((m = t.match(AFTER_WORD))) return { cut: m[1] + m[3], mark: m[2].match(/[a-z]/)?.[0] || '*', str: 2 };
  if ((m = t.match(/^(.*\p{L}{2})([!?])$/u)) && other != null && !/[!?]|[-¬]$/.test(other)) return { cut: m[1], mark: '*', str: 1.6 };
  if (/^\p{Lu}$/u.test(t) && other != null && /^\p{Lu}{1,3}$/u.test(other) && other !== t) return null; // a drop capital's word, "F" for "IF"
  if (/^[b-zB-HJ-NP-Z¢©®@#»«°^*§¥]$/u.test(t) && !/^[XVLCDM]$/.test(t)) return { cut: '', mark: /[a-z]/i.test(t) ? t.toLowerCase() : '*', str: 2 };
  // (a sign standing alone, which the other scan does not read there; £, $ and % and a sum's own signs are the book's)
  // (a sign or a quotation mark beside the other scan's lone letter: "Polybius ” informs", "Polybius n informs")
  if (/^[^\p{L}\s([—–-]{1,3}$/u.test(t) && other != null && (/^[b-hj-z]$/.test(other) || (other === 'a' && !/["'’”“‘.,;:]/.test(t)))) return { cut: '', mark: other, str: 2.5 };
  // (a lone figure the other scan reads as none, "him; 2" beside "him;^")
  if (/^[02-9][a-z]?$/.test(t) && !/^[1-9](?:st|d)$/.test(t) && (other == null || !/[\dA-Za-z]/.test(other) || /^[a-z]\.?$/.test(other))) return { cut: '', mark: t[1] || '*', str: 2 };
  if (t === '$' && other === '*') return { cut: '', mark: 's', str: 2 };
  if (/^[?!][a-z]$/.test(t)) return { cut: '', mark: t[1], str: 2 };
  if (/^[+/\\|~<>{}_*][a-zA-Z]?$/.test(t) && !/^[I1]$/.test(other ?? '') && (other == null || /^[/\\|~<>{}_]/.test(t) || (!/^[+=\d£$—–-]/.test(other) && other !== t))) return { cut: '', mark: t.match(/[a-z]/)?.[0] || '*', str: 2 };
  if ((m = t.match(new RegExp(`^${SIGN}[a-z]$|^[a-z]${SIGN}$`, 'u')))) return { cut: '', mark: t.match(/[a-z]/)[0], str: 2 };
  if ((m = t.match(/^(.*\p{L}{2})([a-zé])([.,;:]?)$/u))) {
    const k = plain(m[1]);
    // ("Ina", "fora" for "In a", "for a": the article run on)
    if (m[2] === 'a' && O === k && /^(?:in|for|is|if|and|but|to|such|as|by|of|on|was|be|it|not|with|at|from|has|had|have|or|than|that)$/i.test(m[1])) return null;
    if (!known(m[1]) && known(t)) return null;
    if (O === k) return { cut: m[1] + m[3], mark: m[2], str: known(t) ? 1.1 : 2.5 };
    // ("Ragusad" in both scans: a mark only where the page has a note d there, and never an s, a word's own)
    if (known(m[1]) && !known(t) && O === L && m[2] !== 's') return { cut: m[1] + m[3], mark: m[2], str: 0.3 };
    // (never where the other scan reads a whole word there, as long: "hali" beside "half")
    if (known(m[1]) && !known(t) && O !== L && (O == null || (O.startsWith(k.slice(0, 3)) && !(known(other) && O.length >= L.length)))) return { cut: m[1] + m[3], mark: m[2], str: 1.9 };
  }
  return null;
}
/** The marks of a page's notes among its text's words, in order: for each note of `own` a word { tok, cut } or a heading
    { head } (`heads`: [{ head, at, mark }]), or null. A mark no note answers to is taken off its word (`off`). */
export function pairMarks(toks, own, heads, wit, known) {
  const list = [];
  toks.forEach((x, at) => {
    const w = wit.get(x.i), run = /^(in|for|is|if|and|but|to|such|as|by|of|on|was|be|it|not|with|at|from|has|had|have|or|than|that)a$/i.exec(x.t);
    if (run && !known(x.t) && w != null && plain(w) === plain(run[1])) x.t = `${run[1]} a`;
    const a = marked(x.t, w, known), b = w == null ? null : marked(w, x.t, known);
    // (the witness's alone: only on the word the scan reads, its own letters the same)
    const same = b && plain(b.cut) === plain(a ? a.cut : x.t) && plain(b.cut);
    // (the word itself where the scan misread it, "shu®" beside the witness's "shut")
    if (a && a.cut && !known(a.cut) && w != null) {
      const u = b && b.str >= 1 ? b.cut : w;
      if (known(u) && !/[^\p{L}.,;:!?’'”"“)\]]/u.test(u) && Math.abs(plain(u).length - plain(a.cut).length) < 2 && plain(u)[0] === plain(a.cut)[0]) a.cut = u.replace(/[.,;:!?]+$/, '') + (a.cut.match(/[.,;:!?]+$/)?.[0] ?? u.match(/[.,;:!?]+$/)?.[0] ?? '');
    }
    // (the stop before the mark, where the witness alone reads it: "Chinas" beside "China.*")
    const lost = same && /\p{L}[.;:!?]$/u.test(b.cut) && !/^[.,;:!?]/.test(toks[at + 1]?.t ?? '') ? b.cut.at(-1) : '';
    if (a && lost && /\p{L}$/u.test(a.cut)) a.cut += lost;
    if (a && same && a.str < 1) { list.push({ tok: x, at, cut: a.cut, marks: [a.mark], str: a.str }); return; }
    if (a && !a.cut && b && !b.cut) list.push({ tok: x, at, cut: '', marks: [a.mark, b.mark], str: 4 });
    else if (a && same) list.push({ tok: x, at, cut: a.cut, marks: [a.mark, b.mark], str: a.str + b.str });
    else if (a) list.push({ tok: x, at, cut: a.cut, marks: [a.mark], str: a.str });
    else if (same) list.push({ tok: x, at, cut: x.t.replace(/([.,;:])[’'"”“]$/, (m, c) => (/[’'"”]$/.test(b.cut) ? m : c)) + (/\p{L}$/u.test(x.t) ? lost : ''), marks: [b.mark], str: b.str * 0.9 });
  });
  for (const h of heads) { const i = list.findIndex(m => m.at >= h.at); list.splice(i < 0 ? list.length : i, 0, { head: h.head, marks: [h.mark], str: 3 }); }
  const fit = (n, m) => {
    if (n.label === '*') return m.marks.includes('*') && !m.marks.some(x => /[a-z]/.test(x)) ? m.str * 0.5 : 0;
    if (m.str < 1) return m.marks.includes(n.label) ? 1.5 : 0;
    const near = m.marks.includes(n.label) ? 3 : m.marks.some(x => (LIKE[n.label] || '').includes(x)) ? 1.2 : m.marks.every(x => x === '*') ? 0.5 : -1.2;
    return Math.max(0, m.str + near - 1);
  };
  const N = own.length, M = list.length, d = Array.from({ length: N + 1 }, () => new Array(M + 1).fill(0));
  for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) { const f = fit(own[i], list[j]); d[i][j] = Math.max(d[i + 1][j], d[i][j + 1], f > 0 ? f + 1 + d[i + 1][j + 1] : 0); }
  const found = new Array(N).fill(null), used = new Set();
  for (let i = 0, j = 0; i < N && j < M;) {
    const f = fit(own[i], list[j]);
    if (f > 0 && Math.abs(d[i][j] - (f + 1 + d[i + 1][j + 1])) < 1e-9) { found[i] = list[j]; used.add(list[j]); i++; j++; } else if (d[i][j] === d[i][j + 1]) j++; else i++;
  }
  // what goes with no note to answer: never a letter at a word's end which the other scan does not read the word without
  // ("bartons" beside "bar-", its line's end); never a letter whose word is one with it ("ceases" beside a smeared "cease^")
  return { found, list, off: list.filter(m => !used.has(m) && m.str >= 1.8 && !(m.tok && /^(.*)[a-z][.,;:]?$/.exec(m.tok.t)?.[1] === m.cut.replace(/[.,;:]$/, '') && /\p{L}{2}$/u.test(m.cut.replace(/[.,;:]$/, '')) && plain(wit.get(m.tok.i) ?? '') !== plain(m.cut)) && !(m.tok && known(m.tok.t) && plain(m.cut) !== plain(m.tok.t))) };
}

/** Which lines open a note, and with what letter: the letters run a, b, c … z, a …, begun again at each Book, so the
    likeliest run over the whole volume is found, line by line, from how far each line is set in and what either scan reads
    at its head (a letter, a sign in a letter's place, nothing). Sets `label` on the lines that open one. */
function letterNotes(lines, books, log) {
  const N = 26, code = c => c.charCodeAt(0) - 97, cost = [], from = [];
  let prev = new Array(N + 1).fill(Infinity); prev[N] = 0; // state N: before any note
  for (const l of lines) {
    if (l.force === '') { cost.push(prev); from.push(prev.map((_, k) => [k, false])); continue; }
    // (set far in, with a letter: a short note alone across the page)
    const set = (l.ind > 0.011 && l.ind < 0.05) || (l.ind >= 0.05 && l.said.some(x => x !== '?')) ? 1 : l.ind > 0.006 && l.ind < 0.05 ? 0.4 : 0;
    const stay = set === 1 ? (l.said.length ? 5 : 1.5) : set ? (l.said.length ? 3 : 0.3) : l.said.some(x => x !== '?') ? 1 : 0;
    const open = k => {
      const c = String.fromCharCode(97 + k);
      if (l.force) return c === l.force ? 0 : Infinity;
      const [x, y] = l.said, both = x === y && x !== '?' && x;
      const read = l.said.includes(c) ? 0 : both && !LIKE[c].includes(both) ? 4 : l.said.some(x => LIKE[c].includes(x)) ? 0.7 : l.said.includes('?') || l.said.includes('*') ? 1 : l.said.length ? 1.8 : 2.5;
      return read + (set === 1 ? 0 : set ? 1 : 4);
    };
    // (a note marked with an asterisk, outside the run: the editor's, or a note on a note)
    const star = l.said.length && l.said.every(x => x === '*' || x === '?') && l.said.includes('*') && l.ind > 0.006 && l.ind < 0.05 ? (l.said.length === 2 && l.said[0] === l.said[1] ? 0.6 : 1.2) : Infinity;
    const cur = new Array(N + 1).fill(Infinity), back = new Array(N + 1).fill(null);
    if (!l.force) for (let k = 0; k <= N; k++) if (prev[k] + stay < cur[k]) { cur[k] = prev[k] + stay; back[k] = [k, false]; }
    for (let k = 0; k <= N; k++) if (prev[k] + star < cur[k]) { cur[k] = prev[k] + star; back[k] = [k, '*']; }
    const [best, second] = prev.map((v, k) => [v, k]).sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < N; k++) {
      const o = open(k);
      const via = [[(k + N - 1) % N, 0], [best[1], k === 0 ? 3 : 5], [second[1], k === 0 ? 3 : 5]];
      if (k === 0) via.push([N, 0], ...(books.has(l.p) ? prev.map((_, j) => [j, 0.5]) : []));
      for (const [j, pay] of via) if (prev[j] + pay + o < cur[k]) { cur[k] = prev[j] + pay + o; back[k] = [j, true]; }
    }
    cost.push(cur); from.push(back); prev = cur;
  }
  let k = prev.indexOf(Math.min(...prev));
  for (let i = lines.length - 1; i >= 0; i--) { const [j, opened] = from[i][k]; if (opened) lines[i].label = opened === '*' ? '*' : String.fromCharCode(97 + k); k = j; }
  let last = null;
  for (const l of lines) {
    const t = () => lineText({ words: l.read(false) }).slice(0, 60);
    if (l.label === '*') log.push(`p${l.p}: letters, a note marked *: ${t()}`);
    else if (l.label) {
      if (last && l.label !== 'a' && code(l.label) !== code(last) + 1) log.push(`p${l.p}: letters, "${l.label}" after "${last}": ${t()}`);
      if (l.label === 'a' && last !== 'z' && last && !books.has(l.p)) log.push(`p${l.p}: letters, "a" after "${last}" in no new Book: ${t()}`);
      if (!l.said.length || l.ind < 0.011) log.push(`p${l.p}: letters, "${l.label}" by the run alone (${l.said.join('')}, ${l.ind.toFixed(3)}): ${t()}`);
      last = l.label;
    } else if (l.ind > 0.011 && l.ind < 0.05) log.push(`p${l.p}: letters, set in but no note (${l.said.join('')}): ${t()}`);
  }
}

/** The notes set after the paragraph that cites them, once the fix list has given back the marks both scans misread (a
    note whose mark was not read stands at its page's foot, which may be under the next chapter's heading). `restart` says
    which heading numbers the notes from 1 again (the reader's numbers, before renumber()). A note no paragraph cites
    stays where it is. */
export function settleNotes(text, { restart }) {
  const blocks = String(text).split('\n\n').map(t => ({ t, note: t.match(/^ \[(\d+)\] /)?.[1] ?? null }));
  let book = 0;
  const at = new Map(), notes = new Map();
  blocks.forEach((b, i) => {
    if (restart(b.t.split('\n')[0])) book++;
    Object.assign(b, { i, own: [] });
    if (b.note) { const k = `${book} ${b.note}`; notes.set(k, [...(notes.get(k) || []), b]); return; }
    if (/^ \[\*\] /.test(b.t)) return;
    let j = 0;
    for (const m of b.t.matchAll(/\[(\d+)\]/g)) { const k = `${book} ${m[1]}`; if (!at.has(k)) at.set(k, { b, j: j++ }); }
  });
  const moved = [];
  for (const [k, list] of notes) {
    if (list.length > 1) continue;
    const note = list[0], to = at.get(k);
    if (!to) continue;
    to.b.own.push({ note, j: to.j });
    note.gone = true;
    let p = note.i - 1;
    while (p >= 0 && blocks[p].note) p--;
    if (blocks[p] !== to.b) moved.push(note.t.slice(1, 60));
  }
  const out = [];
  for (const b of blocks) if (!b.gone) out.push(b.t, ...b.own.sort((x, y) => x.j - y.j).map(x => x.note.t));
  return { text: out.join('\n\n'), moved };
}
