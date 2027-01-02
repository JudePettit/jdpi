// What the two volumes of MacNutt's Letters of Cortes (shelf.mjs, letters-of-cortes-1 and -2) share: how the scans are read, the
// chapters, the rights finding, the context marks and the entry itself (2 January 2027). The text is the English G. P. Putnam's Sons
// printed in New York and London in 1908, read by the single-scan reader (scan-text.mjs) from the University of Toronto's copies.
// Every word set right was read on the page image; the list of them, by printed page, is cortes-words.mjs. Nothing is taken from the
// Spanish, from another edition or from another translation, and the print's own spellings and misprints stay.
import { WORDS_READ, SIDE_HEADINGS, PARAGRAPHS } from './cortes-words.mjs';
import { CORTES_NAMES } from './cortes-names.mjs';

// The books whose vocabulary the reading may use, all on the shelf when it was made, so that it does not drift as the shelf grows.
const WORDS = ['decline-and-fall-1', 'decline-and-fall-2', 'decline-and-fall-3', 'decline-and-fall-4', 'decline-and-fall-5', 'decline-and-fall-6',
  'spirit-of-laws-1', 'spirit-of-laws-2', 'wealth-of-nations-1', 'wealth-of-nations-2', 'discourses-on-livy', 'the-prince', 'peloponnesian-war',
  'leviathan', 'influence-of-sea-power-upon-history', 'autobiography-of-benjamin-franklin', 'personal-memoirs-of-u-s-grant-1',
  'personal-memoirs-of-u-s-grant-2', 'bismarck-the-man-and-the-statesman-1', 'bismarck-the-man-and-the-statesman-2', 'origin-of-species',
  'democracy-in-america-1', 'democracy-in-america-2', 'on-war', 'treaty-of-tordesillas'];

// The pages taken (the scan's leaves). Left out: the title pages, the contents, the lists of illustrations, the half-titles, the plates and
// maps with their blank backs (volume I: 211, 212, 225, 226; volume II: 30, 31, 252, 253, 372, 373) and the index.
const PAGES = {
  1: '15-18,25-95,99-120,123-141,145-193,197-204,207-210,213-224,227-349,353-380',
  2: '20-29,32-167,170-174,178-239,242-245,248-251,254-371,374-378,382-388',
};

// The heading that opens a chapter here, by its page: how many lines the print gives it, and the line the layout knows it by. The letters'
// appendices are numbered from I again after each letter, so the letter stands in the line (the running heads name it so too).
const HEADINGS = {
  1: { 15: [1, 'PREFACE'], 25: [2, 'CHAPTER I EARLY DAYS'], 30: [2, 'CHAPTER II COLONIAL LIFE IN CUBA'], 47: [2, 'CHAPTER III THE CONQUEROR'], 74: [2, 'CHAPTER IV MARQUES DEL VALLE'],
    99: [1, 'LAST WILL AND TESTAMENT'], 123: [1, 'BIBLIOGRAPHICAL NOTE'], 145: [1, 'FIRST LETTER'], 197: [1, 'FIRST LETTER APPENDIX I'], 199: [1, 'FIRST LETTER APPENDIX II'],
    201: [1, 'FIRST LETTER APPENDIX III'], 203: [1, 'FIRST LETTER APPENDIX IV'], 207: [1, 'SECOND LETTER'], 353: [2, 'SECOND LETTER APPENDIX I'], 356: [2, 'SECOND LETTER APPENDIX II'],
    362: [2, 'SECOND LETTER APPENDIX III'], 366: [2, 'SECOND LETTER APPENDIX IV'], 371: [2, 'SECOND LETTER APPENDIX V'], 375: [2, 'SECOND LETTER APPENDIX VI'], 377: [2, 'SECOND LETTER APPENDIX VII'] },
  2: { 20: [1, 'THIRD LETTER'], 170: [2, 'THIRD LETTER APPENDIX'], 178: [1, 'FOURTH LETTER'], 242: [2, 'FOURTH LETTER APPENDIX'], 248: [1, 'FIFTH LETTER'], 382: [1, 'FIFTH LETTER APPENDIX'] },
};

// The sheets' signatures at a page's foot, "VOL. I.-7" (an opening page prints its number there too); volume II's layer is a larger one, brought to volume I's measure; the type of the notes, by its height on the layer's page; the pages whose small print at
// the foot is notes (the letters').
const SIGNATURE = /^VOL[.,] ?I{1,2}[.,]? ?[-–—]* ?\S{1,3}(?: \d{1,3})?$/, SMALL = 52, SCALE = { 1: 1, 2: 0.82 };
const NOTED = { 1: p => (p >= 145 && p <= 193) || (p >= 207 && p <= 349), 2: p => (p >= 20 && p <= 167) || (p >= 178 && p <= 239) || (p >= 248 && p <= 378) };
const wanted = (volume, p) => PAGES[volume].split(',').some(r => { const [a, b = a] = r.split('-').map(Number); return p >= a && p <= b; });

// The pages a piece of the print opens on: they carry no running head. Every other page's first line is its running head.
const OPENINGS = {
  1: [15, 25, 30, 47, 74, 99, 123, 145, 197, 199, 201, 203, 207, 353, 356, 362, 366, 371, 375, 377],
  2: [20, 170, 178, 242, 248, 382],
};

// Short notes the print sets side by side in one line at a page's foot: each opens a line here, so that each is read as a note.
const ROWS = { 1: { 343: ['2 Zozolla.', '3 Tamazollan.'] }, 2: {} };

// Pages with a numbered list set hanging, its lines at several margins: the lines that open a paragraph there; every other line runs on.
const HUNG = { 1: { 359: /^(?:Their state|[IVX]+\. )/, 360: /^(?:[IVX]+\. |Three features|Sumptuary|The crown|Alongside)/, 361: /^(?:[IVX]+\. |Even from|It is not)/ }, 2: {} };

/** The pages set right before the reader reads them: a box of the scan's text layer that holds two words is parted; the words read on the
    page image go in; and the side headings the print sets into the edge of the letters' text (SIDE_HEADINGS, the boxes they fill) go out,
    the lines beside them given the page's full measure again; the running head of every page goes out with its number. PARAGRAPHS: lines that open a paragraph, or do not, where the scan's slant
    hides it. */
const prepare = volume => pages => {
  const missing = [], k = SCALE[volume], small = b => b.map(x => Math.round(k * x));
  if (k !== 1) for (const pg of pages) { pg.w = Math.round(k * pg.w); pg.h = Math.round(k * pg.h); for (const l of pg.lines) { l.size *= k; l.base = Math.round(k * l.base); l.bbox = small(l.bbox); for (const w of l.words) w.b = small(w.b); } }
  for (const pg of pages) for (const l of pg.lines) {
    if (!l.words.some(w => / /.test(w.t))) continue;
    l.words = l.words.flatMap(w => {
      const t = w.t.split(/\s+/); if (t.length === 1) return [w];
      const [x0, y0, x1, y1] = w.b, n = w.t.length, one = Math.min((x1 - x0) / n, 0.5 * l.size); let at = 0;
      // (the first words stand from the box's left and the last ends on its right: where they stand far apart, a side heading began between them)
      const put = t.map((s, i) => { const a = at, b = at + s.length; at = b + 1; const last = i === t.length - 1; return { ...w, t: s, b: [Math.round(last ? x1 - one * s.length : x0 + one * a), y0, Math.round(last ? x1 : x0 + one * b), y1] }; });
      // (each runs on to the next, as the layer's own words do: a gap between them would read as a table's column)
      for (let i = 0; i < put.length - 1; i++) put[i].b[2] = Math.max(put[i].b[2], put[i + 1].b[0] - 1);
      return put;
    });
  }
  // (every place is found on the page as the layer has it, then the words go in from a line's last to its first; "<x|word": x closes the word before)
  for (const [p, list] of Object.entries(WORDS_READ[volume])) {
    const spots = [];
    for (const [bad, good, nth = 1] of list) {
      const find = bad.split(' '); let n = 0, spot = null;
      for (const l of pages[p].lines) for (let i = 0; i + find.length <= l.words.length && !spot; i++) if (find.every((f, k) => l.words[i + k].t === f) && ++n === nth) spot = { l, i, k: find.length, good, end: find.at(-1).length };
      if (spot) spots.push(spot); else missing.push(`${p}: ${bad}${nth > 1 ? ` (${nth})` : ''}`);
    }
    for (const { l, i, k, good, end } of spots.sort((a, b) => b.i - a.i)) {
      const [, close, text] = good.match(/^<(.)\|(.*)$/) || [null, '', good], g = text.split(' ').filter(Boolean), at = l.words.slice(i, i + k), more = at.at(-1).t.slice(end);
      if (more && g.length) g.push(g.pop() + more); // (what the word after it has closed it with)
      const b = [at[0].b[0], at[0].b[1], at.at(-1).b[2], at[0].b[3]], w = (b[2] - b[0]) / Math.max(1, g.length);
      if (close) l.words[i - 1].t += close;
      if (!g.length && i) l.words[i - 1].b[2] = at.at(-1).b[2]; // (the word's other half, which the layer parted from it: the word runs on over it)
      l.words.splice(i, k, ...g.map((t, j) => ({ t, conf: 100, read: true, b: g.length === k ? at[j].b : [Math.round(b[0] + w * j), b[1], Math.round(b[0] + w * (j + 1)), b[3]] })));
    }
  }
  // (a quotation mark the layer parted from its word, one sign or its two halves: it closes what the mark before it on the page opened, and opens elsewhere)
  for (const pg of pages) {
    const all = [...pg.lines].sort((a, b) => a.bbox[1] - b.bbox[1]).flatMap(l => l.words.map((w, i) => ({ w, l, lone: /^("|''|“|”)$/.test(w.t) || (w.t === "'" && l.words[i + 1]?.t === "'" ? 2 : false) })));
    const sign = t => (/^[(]*("|''|“)/.test(t) ? 1 : 0) + (/("|''|”)[\d,.;:)]*$/.test(t) && !/^("|''|“)$/.test(t) ? 2 : 0); let open = null;
    for (let k = 0; k < all.length; k++) {
      const { w, l, lone } = all[k], s = lone ? 0 : sign(w.t); if (!lone) { if (s) open = s === 1; continue; }
      if (open === null) { const next = all.slice(k + 1).find(x => x.lone || sign(x.w.t)); open = !!next && !next.lone && sign(next.w.t) !== 2; }
      const i = l.words.indexOf(w), to = l.words[open ? i - 1 : i + (lone === 2 ? 2 : 1)]; if (i < 0 || !to) continue;
      to.t = open ? to.t + '”' : '“' + to.t; open = !open; l.words.splice(i, lone === 2 ? 2 : 1);
    }
  }
  // (a comma or a stop the layer parted from its word)
  for (const pg of pages) if (wanted(volume, pg.p)) for (const l of pg.lines) for (let i = l.words.length - 1; i > 0; i--) if (/^,$/.test(l.words[i].t) && /[\p{L}\d)”.]$/u.test(l.words[i - 1].t) || /^\.$/.test(l.words[i].t) && /[\p{L}\d)”]$/u.test(l.words[i - 1].t) && !/^\p{Ll}/u.test(l.words[i + 1]?.t || '')) { l.words[i - 1].t += l.words[i].t; l.words[i - 1].b[2] = l.words[i].b[2]; l.words.splice(i, 1); }
  if (missing.length) throw new Error(`cortes-words: not on the page: ${missing.join(' | ')}`);
  for (const [p, [n, text]] of Object.entries(HEADINGS[volume])) {
    const pg = pages[p], top = pg.lines.filter(l => /\p{L}{3}/u.test(l.words.map(w => w.t).join(' '))).sort((a, b) => a.bbox[1] - b.bbox[1]).slice(0, n); if (top.some(l => /\p{Ll}{2}/u.test(l.words.map(w => w.t).join('')))) throw new Error(`cortes-letters: ${p} opens in no heading`);
    const first = top[0], W = pg.w, b = [Math.round(0.3 * W), first.bbox[1], Math.round(0.7 * W), first.bbox[3]]; pg.lines = [{ ...first, bbox: b, words: text.split(' ').map((t, i, a) => ({ t, conf: 100, b: [Math.round(b[0] + (b[2] - b[0]) * i / a.length), b[1], Math.round(b[0] + (b[2] - b[0]) * (i + 1) / a.length) - 10, b[3]] })) }, ...pg.lines.filter(l => l.bbox[1] > top.at(-1).bbox[3] - 10)];
  }
  for (const pg of pages) {
    if (OPENINGS[volume].includes(pg.p)) continue;
    const mid = l => (l.bbox[1] + l.bbox[3]) / 2, head = pg.lines.filter(l => l.words.length > 1).sort((a, b) => mid(a) - mid(b))[0];
    if (head) pg.lines = pg.lines.filter(l => mid(l) > mid(head) + 50);
  }
  for (const [p, boxes] of Object.entries(SIDE_HEADINGS[volume])) {
    const pg = pages[p], body = pg.lines.filter(l => l.words.length >= 6);
    const mid = k => { const s = body.map(l => l.bbox[k]).sort((a, b) => a - b); return s[s.length >> 1]; };
    const L = mid(0), R = mid(2);
    for (const [x0, y0, x1, y1] of boxes.map(small)) for (const l of pg.lines) {
      const cy = (l.bbox[1] + l.bbox[3]) / 2, left = x1 < pg.w / 2;
      // (a word's box runs on to the next word, so its middle is reckoned from its first letter)
      // (a word set right is the text's, wherever the box of its garbled reading runs: no side heading is among them)
      const keep = l.words.filter(w => { if (w.read) return true; const x = w.b[0] + Math.min(w.b[2] - w.b[0], 0.5 * l.size * w.t.length) / 2, y = (w.b[1] + w.b[3]) / 2; return !(x > x0 && x < x1 && y > y0 && y < y1); });
      if (keep.length !== l.words.length) { l.words = keep; if (!keep.length) continue; l.bbox = [left ? Math.max(keep[0].b[0], keep[0].read ? x1 : 0) : l.bbox[0], Math.min(...keep.map(w => w.b[1])), left ? l.bbox[2] : keep.at(-1).b[2], Math.max(...keep.map(w => w.b[3]))]; }
      if (cy > y0 - 60 && cy < y1 + 60) { if (left && l.bbox[0] >= x1 - 30 && l.bbox[0] < x1 + 140) l.bbox[0] = L; if (!left && l.bbox[2] > x0 - 140) l.bbox[2] = R; }
    }
  }
  for (const pg of pages) pg.lines = pg.lines.filter(l => l.words.length && !SIGNATURE.test(l.words.map(w => w.t).join(' ')) && !/^END OF VOLUME I\W*$/i.test(l.words.map(w => w.t).join(' ')) && !(OPENINGS[volume].includes(pg.p) && l.bbox[1] > 0.8 * pg.h && /^\d{1,3}$/.test(l.words.map(w => w.t).join(''))));
  // (and one the layer parts within a line, "Cardinal- Regent", is one word)
  for (const pg of pages) for (const l of pg.lines) for (let i = l.words.length - 1; i > 0; i--) if (/\p{Ll}-$/u.test(l.words[i - 1].t) && /^\p{Lu}\p{Ll}/u.test(l.words[i].t)) l.words[i - 1].t += l.words.splice(i, 1)[0].t;
  // a word of two parts broken at its hyphen keeps it ("Captain- / General", "self- / laudation")
  for (const pg of pages) for (let i = 1; i < pg.lines.length; i++) {
    const end = pg.lines[i - 1].words.at(-1), next = pg.lines[i].words;
    if ((/\p{Ll}-$/u.test(end.t) && /^\p{Lu}\p{Ll}/u.test(next[0].t) || /^\W*(?:self|well|mountain)-$/i.test(end.t) && !/^ish/.test(next[0].t)) && Math.abs(pg.lines[i - 1].size - pg.lines[i].size) < 6 && next.length > 1) { end.t += next.shift().t; }
  }
  for (const [p, starts] of Object.entries(ROWS[volume])) for (const start of starts.toReversed()) {
    const pg = pages[p], l = pg.lines.find(x => x.words.map(w => w.t).join(' ').includes(' ' + start)); if (!l) throw new Error(`cortes-letters: no note ${start} on ${p}`);
    const words = l.words.map(w => w.t), k = words.findIndex((w, i) => i && words.slice(i).join(' ').startsWith(start)), dy = 55 * (starts.indexOf(start) + 1), dx = l.bbox[0] - l.words[k].b[0];
    pg.lines.push({ ...l, base: l.base + dy, bbox: [l.bbox[0], l.bbox[1] + dy, l.bbox[2], l.bbox[3] + dy], words: l.words.splice(k).map(w => ({ ...w, b: [w.b[0] + dx, w.b[1] + dy, w.b[2] + dx, w.b[3] + dy] })) });
  }
  // a note that runs over onto the next page is carried back to the page it opens on: the small lines at a page's foot that
  // stand before its first numbered note go to the end of the page before (from the last page to the first, so that one that
  // runs over two pages comes home too)
  for (let i = pages.length - 1; i > 0; i--) {
    const pg = pages[i], foot = []; if (!NOTED[volume](pg.p) || !wanted(volume, pg.p)) continue;
    const ls = [...pg.lines].sort((a, b) => a.bbox[1] - b.bbox[1]); while (ls.length && ls.at(-1).size <= SMALL) foot.unshift(ls.pop());
    const first = foot.findIndex(l => /^[1-9]$/.test(l.words[0].t) && l.words.length > 1), over = first < 0 ? foot : foot.slice(0, first); if (!over.length) continue;
    let j = i - 1; while (!pages[j].lines.length || !wanted(volume, pages[j].p)) j--;
    const home = pages[j], last = [...home.lines].sort((a, b) => a.bbox[1] - b.bbox[1]).at(-1), edge = ls => Math.min(...ls.filter(l => l.size <= SMALL).map(l => l.bbox[0]));
    const dx = edge(home.lines) - edge(over); let y = last.bbox[1]; if (last.size > SMALL) continue; // (no note is open: the small lines are the page's own)
    pg.lines = pg.lines.filter(l => !over.includes(l));
    for (const l of over) { y += 55; const dy = y - l.bbox[1], move = b => [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy]; home.lines.push({ ...l, base: l.base + dy, bbox: move(l.bbox), words: l.words.map(w => ({ ...w, b: move(w.b) })) }); }
  }
  // (the appendices are set in a smaller type than the letters, and no note stands under them: their lines are no notes by their size)
  for (const pg of pages) if (wanted(volume, pg.p) && !NOTED[volume](pg.p)) for (const l of pg.lines) if (l.size > 30 && l.size < 64) l.size = 64;
  for (const [p, opens] of Object.entries(HUNG[volume])) {
    // (an opening line stands further in than the line below it, so that one-line items that follow each other are parted too)
    const pg = pages[p], ls = [...pg.lines].sort((a, b) => a.bbox[1] - b.bbox[1]), long = ls.filter(l => l.words.length >= 5), edge = Math.min(...long.map(l => l.bbox[0])), step = Math.round(0.028 * (Math.max(...long.map(l => l.bbox[2])) - edge)); let below = 0;
    for (const l of ls.toReversed()) { below = opens.test(l.words.map(w => w.t).join(' ')) ? below + step : 0; l.bbox = [edge + below, ...l.bbox.slice(1)]; }
  }
  // (a line that opens a paragraph is set in from the page's edge, one that does not is set on it)
  for (const [p, list] of Object.entries(PARAGRAPHS[volume])) for (const [start, opens] of list) {
    const l = pages[p].lines.find(x => x.words.map(w => w.t).join(' ').startsWith(start)); if (!l) throw new Error(`cortes-words: no line on ${p} begins ${start}`);
    const near = pages[p].lines.filter(x => x !== l && x.words.length >= 5 && Math.abs(x.size - l.size) < 8).sort((a, b) => Math.abs(a.bbox[1] - l.bbox[1]) - Math.abs(b.bbox[1] - l.bbox[1])).slice(0, 7).map(x => x.bbox[0]).sort((a, b) => a - b);
    const edge = near[near.length >> 1]; l.bbox = [edge + (opens ? Math.round(0.03 * pages[p].w) : 0), ...l.bbox.slice(1)];
  }
  return pages;
};

// The second copy (the Wellcome Collection's): its OCR, and that of three more, was laid against the scan's word by word to find the places
// to look at on the page image; what was read there stands in cortes-words.mjs, and the reader takes no word from a copy.
const WITNESS = { 1: 'b24883505_0001', 2: 'b24883505_0002' };
const scan = volume => ({ id: `lettersofcorts0${volume}cortuoft`, witness: WITNESS[volume], pages: PAGES[volume], words: WORDS, restart: /^(?!)/, dropCaps: true, keepCase: true, ...(volume === 2 ? { marks: { 344: ['1'] } } : {}), prepare: prepare(volume) });
export { scan as cortesScan };

/** The chapters: the print's pieces in its order, numbered through both volumes (volume I: 0 the Preface, 1 to 4 the Biographical Note's own
    chapters, which the half-title before them names so, then the Will, the Bibliographical Note, and each letter with its appendices). */
const CHAPTERS = {
  1: [
    [0, 'PREFACE', 'Preface'],
    [1, 'CHAPTER I EARLY DAYS', 'Biographical Note, Chapter I: Early Days'],
    [2, 'CHAPTER II COLONIAL LIFE IN CUBA', 'Biographical Note, Chapter II: Colonial Life in Cuba'],
    [3, 'CHAPTER III THE CONQUEROR', 'Biographical Note, Chapter III: The Conqueror'],
    [4, 'CHAPTER IV MARQUES DEL VALLE', 'Biographical Note, Chapter IV: Marques del Valle'],
    [5, 'LAST WILL AND TESTAMENT', 'Last Will and Testament'],
    [6, 'BIBLIOGRAPHICAL NOTE', 'Bibliographical Note'],
    [7, 'FIRST LETTER', 'First Letter'],
    [8, 'FIRST LETTER APPENDIX I', 'First Letter, Appendix I'],
    [9, 'FIRST LETTER APPENDIX II', 'First Letter, Appendix II'],
    [10, 'FIRST LETTER APPENDIX III', 'First Letter, Appendix III'],
    [11, 'FIRST LETTER APPENDIX IV', 'First Letter, Appendix IV'],
    [12, 'SECOND LETTER', 'Second Letter'],
    [13, 'SECOND LETTER APPENDIX I', 'Second Letter, Appendix I: Marina'],
    [14, 'SECOND LETTER APPENDIX II', 'Second Letter, Appendix II: Mexico-Tenochtitlan'],
    [15, 'SECOND LETTER APPENDIX III', 'Second Letter, Appendix III: Origins of Mexican Civilisation'],
    [16, 'SECOND LETTER APPENDIX IV', 'Second Letter, Appendix IV: Quetzalcoatl'],
    [17, 'SECOND LETTER APPENDIX V', 'Second Letter, Appendix V: The Temple'],
    [18, 'SECOND LETTER APPENDIX VI', 'Second Letter, Appendix VI: Massacre of the Mexican Nobles'],
    [19, 'SECOND LETTER APPENDIX VII', 'Second Letter, Appendix VII: Death of Montezuma'],
  ],
  2: [
    [20, 'THIRD LETTER', 'Third Letter'],
    [21, 'THIRD LETTER APPENDIX', 'Third Letter, Appendix: The Fall of Mexico'],
    [22, 'FOURTH LETTER', 'Fourth Letter'],
    [23, 'FOURTH LETTER APPENDIX', 'Fourth Letter, Appendix: Encomienda System'],
    [24, 'FIFTH LETTER', 'Fifth Letter'],
    [25, 'FIFTH LETTER APPENDIX', 'Fifth Letter, Appendix: Fragment of a Letter from Bishop Zumárraga'],
  ],
};
const layout = volume => ({
  sections: CHAPTERS[volume].map(([n, head, title]) => ({ heading: new RegExp(`^${head}$`), n, title })),
  chapter: { heading: /^(?!)/, count: 0 },
  notes: 'bracket',
  keep: [/^Padre, cuya suerte/], // the epitaph's four lines of verse (Biographical Note, chapter IV)
});

/** The rights finding, in words. */
const RIGHTS = 'Hernán Cortés died on 2 December 1547 (English Wikipedia, Hernán Cortés, revision 1393796863, read 2 January 2027), and Francis Augustus MacNutt, who translated and edited the letters and wrote the introduction, '
  + 'the appendices and the notes, on 30 December 1927 (English Wikipedia, Francis Augustus MacNutt, revision 1354026453, read 2 January 2027), so the term of the translation in Ireland and the UK '
  + '(life plus 70 years: Copyright and Related Rights Act 2000, s.24(1), read 2 January 2027; Copyright, Designs and Patents Act 1988, s.12(2), read 25 December 2026) ended on 31 December 1997. The title pages and the '
  + 'front matter of both volumes, read on the page images on 2 January 2027, name no other hand: the Preface (Rome, October 1907) claims the translation and the notes, and the fragment of Bishop Zumárraga’s letter at the end of '
  + 'volume II is, by the words that stand before it, MacNutt’s translation too. The book was published in New York and London in 1908 (title pages; “Copyright, 1908”), and every work published before 1931 is in the public domain in the United States.';

const WP = (title, revision) => ({ name: `English Wikipedia, ${title}`, url: `https://en.wikipedia.org/wiki/${title.replace(/ /g, '_')}`, read: '2027-01-02', revision });
const wp = ({ revision, ...s }) => s;
const LIFE = WP('Hernán Cortés', 1393796863), CONQUEST = WP('Spanish conquest of the Aztec Empire', 1393882231), SIEGE = WP('Fall of Tenochtitlan', 1390386065);
const book = volume => ({ name: `the book itself (Internet Archive scan lettersofcorts0${volume}cortuoft)`, url: `https://archive.org/details/lettersofcorts0${volume}cortuoft`, read: '2027-01-02' });

/** The credit line: how the text was read, and where it parts from the print. */
const credit = volume => `Internet Archive scan lettersofcorts0${volume}cortuoft, the University of Toronto’s copy of the edition (New York and London: G. P. Putnam’s Sons, 1908), volume ${volume === 1 ? 'I' : 'II'}. The words are those of its text layer, `
  + `its OCR checked word by word against the OCR of a second copy of the same printing (archive.org/details/${WITNESS[volume]}) and of three more; where they differed, and for every figure, the page image decided. No transcription is used, and nothing is supplied from the Spanish or from another `
  + 'translation. The print’s spellings and misprints are kept, its many forms of one name among them. The text parts from the print in its setting: the letters’ notes, numbered from 1 on each page, are numbered through each chapter and follow the paragraph that '
  + 'cites them, a note of several paragraphs runs on as one, a chapter’s title names the letter its appendix belongs to, italics are not carried, and lines of verse quoted in the notes run on as prose. ' + (volume === 1 ? 'The last line of page 317, which the printer set a page too late, stands where the print has it. ' : 'On page 341 a few types that the print has upside down are given upright. ') + 'Left out are the short headings the print sets in the outer margin of the letters, '
  + `the ${volume === 1 ? 'portraits and plates' : 'portrait, the plan and the maps'} with their captions, the title page, the contents list, the list of illustrations${volume === 1 ? ', the closing line “End of Volume I”' : ', the index'} and the running heads. The text is in the public domain.`;

/** The facts of the context mark, each in its source's terms. */
const CONTEXT = volume => [
  { text: 'Cortés, a Spanish conquistador, is best known for the expedition that led to the Spanish conquest of the Aztec Empire and that brought large parts of what is now mainland Mexico under the King of Castile.', source: wp(LIFE) },
  { text: 'The article counts the letters, which he wrote to the king during the campaign in Mexico, as probably the best source on him, and adds that they must be read critically, since their set purpose was to put what he did in a favourable light.', source: wp(LIFE) },
  { text: 'The accounts of the conquest, the Spanish and the indigenous alike, have their biases and exaggerations.', source: wp(CONQUEST) },
  ...(volume === 1 ? [
    { text: 'His own first letter was considered lost, and the letter of the municipality of Veracruz takes its place.', source: wp(LIFE) },
    { text: 'In the Second Letter (page 218) Cortés tells the king that at Cholula, where he says he forestalled a plot against his men, he shut up the lords of the city and had the crowd near his quarters attacked, and that more than three thousand persons had perished in two hours. The translator’s note (pages 218 and 219) says that “Nothing can excuse the wholesale massacre of a defenceless population taken in a trap”.', source: book(1) },
  ] : [
    { text: 'The Third Letter (page 126) reckons that, when the city of Mexico fell, more than fifty thousand of its people had perished from the salt water they drank, from starvation and from pestilence. The translator’s appendix (page 153) adds Cortés’s figure of 67,000 killed in the last three assaults, and sets beside it Ixtlilxochitl’s, written from the Mexican standpoint, of 240,000 dead from all causes.', source: book(2) },
    { text: 'Cortés reports that captives of a rising were made slaves, branded and sold by auction (Fourth Letter, page 166), and that he had Quauhtemotzin, whom the translator names the last of the Aztec sovereigns, hanged on a charge of conspiracy (Fifth Letter, page 262). The translator’s note to that page calls the hanging “the blackest deed of his life”.', source: book(2) },
  ]),
  { text: 'The first wave of smallpox, in 1520, killed five to eight million people.', source: wp(CONQUEST) },
  { text: 'The siege article gives 100,000 to 240,000 killed in the campaign overall, warriors and civilians together, and at least 40,000 Aztec civilians killed and captured.', source: wp(SIEGE) },
  { text: `The judgements of the ${volume === 1 ? 'introduction, the ' : ''}appendices and the notes are the translator’s, of his own day: he signed the Preface${volume === 1 ? '' : ', which stands in volume I,'} at Rome in October 1907.`, source: book(1) },
];

const NUMERAL = { 1: 'I', 2: 'II' };

/** The entry of one volume: its tagging decisions are those of its names (cortes-names.mjs) and the entry's own `decisions` (shelf.mjs). */
export const cortesEntry = (volume, { decisions }) => ({
  slug: `letters-of-cortes-${volume}`,
  title: `Letters of Cortés, Volume ${NUMERAL[volume]}`,
  author: { name: 'Hernán Cortés', qid: 'Q7326', born: 1485, died: 1547 },
  translator: { name: 'Francis Augustus MacNutt', died: 1927 },
  set: { slug: 'letters-of-cortes', title: 'Letters of Cortés', volume, volumes: 2 },
  // The work: Wikidata Q5753862, Letters from Hernán Cortés to Charles V (Cartas de relación), written 1519 to
  // 1526; the first in print was the Second, at Seville in 1522 (this edition's Bibliographical Note).
  work: { qid: 'Q5753862', written: 1526, published: 1522 },
  era: [1519, 1526],
  scan: { ...scan(volume), licence: credit(volume) },
  published: 1908,
  edition: 'Letters of Cortes: The Five Letters of Relation from Fernando Cortes to the Emperor Charles V, “translated, and edited, with a biographical introduction and notes compiled from original sources”, by Francis Augustus MacNutt, two volumes (New York and London: G. P. Putnam’s Sons, 1908)',
  rights: { us: 'pd', uk: 'pd', basis: RIGHTS, checked: '2027-01-02' },
  positionNone: 'applies-none',
  // The context mark (card 16.1; the brief of 2 January 2027): the sources' own sentences are in the builder's notes.
  context: {
    kind: 'sensitive', decided: 'BI-32', lawChecked: null,
    describedAs: { text: 'a series of letters to the Spanish monarch Charles V, giving a contemporary account of the conquest from his point of view, in which he justified his actions', source: { ...wp(CONQUEST), locator: `the section Sources for the conquest of Mesoamerica (revision ${CONQUEST.revision})` } },
    facts: CONTEXT(volume),
  },
  layout: layout(volume),
  decisions: { ...CORTES_NAMES[volume], ...decisions },
});

// READINGS KEPT AS PRINTED, each read on the page image (the number is the printed page; the print's many spellings of one name are not
// listed one by one). The print is uneven in its names, its accents and its stops, and the shelf changes none of them.
// I, p. 46 | "the future welfare of the country, hap / developed" (had)
// I, p. 68 | "Los Tres Siglos de Mexico": the e of "de" is printed upside down; set right
// I, p. 46 | "compatible ... however, / or the Emperor to free himself" (for)
// I, p. 87 | "are to he arranged only" (be)
// I, p. 91 | a raised space of the printer between "cotton-fields" and "and other purpose" (not a mark)
// I, p. 16 | "Itinerario de larmata" (l'armata; also in the Bibliographical Note, p. 118)
// I, p. 29 | "Pedro Melgarejo de Urea" (Urrea)
// I, p. 39 | "quiesence"; I, p. 44 "patiarchal"; I, p. 46 "precedessors"; I, p. 55 "doweries"; I, p. 58 "delapidation"; I, p. 96 "fufill"
// I, p. 118 | "Itinerario de larmata"; "Diego Muñoz Camargo (Tlascalan), Historia Tlascala"; "Voyage 1626"
// I, p. 118 | a brace joins the first three titles to "in Icazbalceta's Documentos Inéditos, volume i."; here those words follow the third title
// I, p. 119 | "Historiadoses Primitiros de las Indias Occidentales"; "Riradeneira's Biblioteca"; "D. Vincente Riva Palacio"
// I, p. vi "leisure hours" without its stop; I, p. 62 "those holy apostles seems"; I, p. 95 "XLI. Item" after LX; I, p. 105 note marks stand on Palos(1) and Alaminos(2) while note 1 is on Alaminos and note 2 on the port; I, p. 101 the quotation "Our knowledge" not closed at the first paragraph
// I, p. 124 "cap ix.", "your Royal Highnesses"; I, p. 125 "trat iii."; I, p. 127 "[thus in the MS. ," never closed; I, p. 129 "lib / xvii.", "de Cisereros"; I, p. 132 "Sacrifios"; I, p. 133 "Captain Gonzalo", "Vicente/Vincente Yañez"; I, p. 149 "nstantly,"; I, p. 154 "an / swered" (no hyphen; carried as one word); I, p. 155 "mightpr ofit", "tom, iv.", bracket "(which was to trade" never closed; I, p. 157 "endas" (at the end as); I, p. 162 note "unknown in Europe" without its stop
// I, p. 13 "lib. iii, cap. xxvii.)"; I, p. 6 "Anacoana"; I, p. 118 "Cordillieres"; I, p. 173 "of which Cortes makes no mention was made", "great mens' ante-chambers"; I, p. 174 "long since lost, their knowledge"; I, p. 175 "poeple", "known, to you"; I, p. 176 "Papantzin, Her life"; I, p. 177 "October, 1512", "Casa de Contractacion"
// I, p. 188 (leaf 210): the note to "Cempoal," (mark 1) is numbered 2 at the foot
// I, p. 249 (leaf 275): the note to "Cacamazin," (mark 1) is numbered "56." at the foot: kept as the note's first word
// I, p. 317 (leaf 343): the page's last line, "because he was a bastard. Thus it was settled, and in", belongs at the foot of p. 316 (after "he could not inherit"; p. 317 opens "my presence they gave obedience"): the printer set it a page late; it stands where the print has it
// I, p. 317 (leaf 343): "them- / sevles"
// I, p. 238 (leaf 260): a stroke like an opening bracket, never closed, stands before "See Appendix III."; taken for a raised space and dropped
// I, p. 249, 256, 259 (leaves 275, 282): "haev", "frmo", "ciroular," as printed
// I, p. 338 (leaf 360): "There we were regularly graduated", "lighting purpose" as printed
// I, p. 196-358, name spellings as printed: Guajocingo, Izzunca, Tepejaca, Questzalli, Incazbalceta, Chicimeca, Chichineca, Olemchs, Ixtlitxochitl, Ixtlilochitl, Tascaltecal and its variants; "Xicotencatl's. device" (p. 200)
// I, p. 97 (leaf 119): "Marquesa Dona Juaña" (the tilde one word late) as printed
// I, p. 193 (leaf 217): the mark after "castellanos" is a second 1, its note is numbered 2 (the word is the note's own)
// I, p. 193 (leaf 217): a stroke like an opening bracket before "three thousand", never closed: a raised space, dropped
// I, p. 329 (leaf 355): a stroke like an opening bracket before "p. 12", never closed: a raised space, dropped
// I, p. 6 (leaf 28): "Cap. III;" is set in three strokes that stand alike for small capitals and for the figure 111; read as III
// II, p. 21 (leaf 40): "be wondered at. as the boy" (a full stop where a comma is meant), as printed
// II, p. 145 (leaf 164): "that he himself": the a of "that" stands turned upside down in the print; read as the a it is
// II, p. 189 (leaf 208): "So, with mutula" (for mutual), as printed
// II, p. 196 (leaf 215): "Uclatan" in the text, "Ucatlan." in its note, as printed
// II, p. 218 (leaf 237): "Dec., III lib. 5;" as printed
// II, p. 225 (leaf 244): "labourers could", "find" p. 218: marks of a risen space in the print beside the word, no letters
// II, p. 204 (leaf 223) note: "l'etain" without its accent, as printed; p. 51 (leaf 70) note: "A Roma come de ardia.", "esta Cortes", as printed
// II, p. 169 (leaf 188) note: "gravissimos", as printed
// II, p. 235 (leaf 256): "Cagoatan" without the cedilla it has elsewhere; p. 248 note: "Singuatepecpan" (leaf 269); p. 261: "Tetepanguçal" and "Tetepangueçal" (leaf 282); p. 279 note: "Easter fell in the year 1525, on May 15th." (leaf 300), all as printed
// II, p. 286 (leaf 307): "watre," for "water," as printed
// II, p. 341 (leaf 362): three pieces of a line are turned upside down in the print ("his alcalde mayor," and the end of "entreating"); the words are given upright, as their types read
// II, p. 218 (leaf 237): "propo- / gate", as printed
// II, p. 289 (leaf 310): "delivered me in such because I am", as printed
// II, p. 365 (leaf 388): "to suceed"; "Nuñez de Guzman" for Nuño at the close, as printed
// II, p. 359 (leaf 382): "FRAGMENT OF A LETTER FROM BISHOP ZUMARRAGA TO CHARLES V. INTRODUCTORY NOTE" stands between the introductory note and the letter, as printed
// II, p. 323 (leaf 344): "is settled¹) as now": a bracket closes that was never opened, as printed
// II, p. 250 (leaf 271): the note's last line, the one word "name.", is in no line of the text layer; read on the page and put in
// II, p. 196 (leaf 215): "inter / rupted" has no hyphen at the line's end; carried as one word
// I, p. 288 (leaf 314): "mases of Indians", as printed
// I, p. 38 "was of a martial complexion. / beholding in the symbol" (a stop where a comma is meant)

// READINGS NOT TAKEN. The layers of four other copies of the same printing were laid against this text word by word only to find the places
// to look at; no word is taken from them, and where the page image and a layer differ the image decides. Strokes and specks that the
// layer reads as signs (a raised space of the printer's, a fold, a library's stamp) are dropped.
