// War Focus build rules: pure functions, no I/O. scripts/build.mjs uses them and tests/warfocus.test.mjs tests them.
// Review of 15 November 2026 (a historian, a professor and a strategist) found four faults that start here: battles of
// one war filed under another, Wikidata dates taken unchecked, UCDP period estimates counted on one day, and a
// Correlates of War total spread over years it does not cover.

/** Days between two ISO dates, inclusive. */
const dayNo = d => Date.parse(d + 'T00:00:00Z') / 864e5;
const iso = n => new Date(n * 864e5).toISOString().slice(0, 10);

/**
 * A Wikidata time value as a date: the first (or, atEnd, the last) day of its day, month or year. Precision 11 is a
 * day, 10 a month, 9 a year; a decade (8) or anything coarser is no date at all ("the 2020s" is not 31 December 2020).
 */
export function wdDate(value, precision, atEnd = false) {
  const s = String(value || '').slice(0, 10), p = +(precision ?? 11);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || p < 9) return null;
  if (p >= 11) return s;
  if (p === 10) return atEnd ? new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 0)).toISOString().slice(0, 10) : s.slice(0, 7) + '-01';
  return atEnd ? s.slice(0, 4) + '-12-31' : s.slice(0, 4) + '-01-01';
}
const PREC = p => (+p >= 11 ? null : +p === 10 ? 'm' : 'y');
const FIRST = { null: d => d, m: d => d.slice(0, 7) + '-01', y: d => d.slice(0, 4) + '-01-01' };

// An item whose name says it lasted: a point in time given for it is when it began, not its whole span.
const LASTING = /\b(campaigns?|offensives?|counteroffensives?|counter-offensives?|sieges?|occupations?|fronts?|insurgency|blockades?|war)\b/i;
// A name's closing "in World War II", "during the Spanish Civil War": the war it was part of, which says nothing of how
// long the item itself lasted. Read off a name with several points in time, so that the bombing of Kobe in World War II
// (4 February and 5 June 1945) keeps both its raids (review of 27 November 2026).
export const IN_WAR = name => String(name || '').replace(/\s+(?:in|during)\s+(?:the\s+)?(?:\S+\s+){0,4}war\b.*$/i, '');

/**
 * A battle's dates from Wikidata's start (P580), end (P582) and point in time (P585), each [{ v, p }] (value and
 * precision). Returns { s, e, p, pe, u, eW }, { s: null, u: 'undated', dec } when its only date is a decade
 * (undatedOf), or null when it has no date at all:
 *   s, e   start and end (ISO); e is null when there is no end to show as a span, and u says why:
 *          'end'   no end recorded (a start with no end is not a one-day battle)
 *          'order' Wikidata's end (eW) is before its start: the end is dropped, the start kept and both are doubtful
 *          'after' Wikidata's end (eW) is after the war's own end: the battle is not drawn running past the war
 *   p, pe  the precision of the start ('m' month, 'y' year, null day) and, when it differs, of the end ('d' a day)
 *   pts    for a battle of several points in time, the days themselves (below); otherwise absent
 * Points in time alone run from the first to the last (one point: a one-day battle), unless its name says it lasted (a
 * campaign, an offensive, a siege, an occupation), when the first is its start; of several points, a closing "in World
 * War II" is not read as such a name (IN_WAR: the bombing of Kobe in World War II, 4 February and 5 June 1945, Wikidata
 * read 27 November 2026). Several points are several days, not a
 * span: the separate raids of the bombing of Yawata (June 1944, 20 August 1944, 8 August 1945) or of the Vatican (5
 * November 1943, 1 March 1944) were not under way in the months between. Their s and e are still the first and the
 * last, for sorting, and `pts` lists each, sorted and distinct, at its precision ('1944-08-20' a day, '1944-06' a
 * month, '1944' a year), so the page lists them and draws the battle only in their months (the atomic bombings of
 * Hiroshima and Nagasaki, Q488: 6 and 9 August 1945, not 6 August alone; review front-pages-10, 25 November 2026).
 * A point that holds a finer one is the same date recorded twice, not a span (Operation Martin, Q19384597: "1943"
 * with no reference and "March 1943" with one): only the finer is kept.
 */
export function battleDates({ start = [], end = [], point = [], name = '', warEnd = null }) {
  const pick = (list, atEnd) => list.map(x => ({ d: wdDate(x.v, x.p, atEnd), p: PREC(x.p ?? 11) })).filter(x => x.d)
    .sort((a, b) => (a.d < b.d ? -1 : 1));
  const prec = x => +(x.p ?? 11);
  const points = finestOf(point).filter(x => wdDate(x.v, x.p));
  const st = pick(start)[0], pt = pick(points)[0], en = pick(end, true).at(-1), ptEnd = pick(points, true).at(-1);
  const first = st || pt;
  if (!first) return undatedOf([...start, ...point, ...end]);
  const out = { s: first.d, e: null, p: first.p, pe: null, u: null, eW: null };
  let last = en, several = false;
  if (!last && !st && pt && !LASTING.test(points.length > 1 ? IN_WAR(name) : name)) { last = ptEnd; several = true; }
  if (!last) { out.u = 'end'; return out; }
  if (last.d < out.s) return { ...out, u: 'order', eW: last.d };
  if (warEnd && FIRST[last.p](last.d) > warEnd) return { ...out, u: 'after', eW: last.d };
  out.e = last.d;
  if (last.p !== out.p) out.pe = last.p || 'd';
  if (several) {
    const cut = { 11: 10, 10: 7, 9: 4 };
    const days = [...new Set(points.map(x => String(x.v).slice(0, cut[Math.min(11, prec(x))])))].sort();
    if (days.length > 1) out.pts = days;
  }
  return out;
}

/** Whether point in time x holds a finer y (each { v, p }, a Wikidata time and its precision): y is to the month or
 *  the day and falls within x, a year or a month, so the two are one date given twice (Operation Martin, "1943" and
 *  "March 1943"). A value wdDate cannot read holds nothing and is held by nothing. */
export const holdsFiner = (x, y) => {
  const px = +(x.p ?? 11), py = +(y.p ?? 11), a = wdDate(x.v, x.p), b = wdDate(y.v, y.p);
  return py > px && !!a && !!b && a <= b && wdDate(y.v, y.p, true) <= wdDate(x.v, x.p, true);
};
/** Points in time without those that hold a finer one (holdsFiner): the rule battleDates reads them by, and the
 *  Omni-Map's battles layer too (omni/scripts/build-battles.mjs finestPoints), so both pages give a battle the same
 *  dates. Each point keeps whatever else it carries (the Omni-Map's carry their Wikidata statement). */
export const finestOf = points => points.filter(x => !points.some(y => y !== x && holdsFiner(x, y)));

/** A Wikidata time from a SPARQL row ({ value } and its precision's { value }) added to a list of { v, p }, each value
 *  and precision once (build.mjs reads a battle's every start, end and point in time so). */
export const addTime = (list, v, p) => { if (v && !list.some(x => x.v === v.value && x.p === p?.value)) list.push({ v: v.value, p: p?.value ?? 11 }); };

/**
 * A war's battles from the rows of build.mjs battlesOf's query (?b ?bLabel ?bDescription ?pt ?ptp ?st ?stp ?en ?enp
 * ?article, a row for each combination of an item's values): Map q → { q, n, desc, deaths, cas, t, dvals, coords, w },
 * for each item `within` the war (partsWithin). Its name n is VM's where `names` keeps one (build.mjs passes
 * names-kept.mjs NAMES, the Omni-Map's table too), else Wikidata's English label (the label service's), so a label
 * lately changed away from the battle's English Wikipedia title does not reach the page (the killing of Yahya Sinwar);
 * an item with neither (the label service gives its Q-id) is left out. t holds its every start, end and point in time
 * (addTime), for battleDates; w its English Wikipedia title. `cas`, `deaths` and `coords` are the facts deathsAndParts
 * asked of it apart (Maps by q). The table is passed in, not imported, so this file keeps no imports (the Battlefield's
 * realtime build and its tests read it alone).
 */
export function battlesFromRows(rows, within, { cas = new Map(), deaths = new Map(), coords = new Map(), names = {} } = {}) {
  const by = new Map();
  for (const r of rows) {
    const q = r.b.value.split('/').pop();
    if (!within.has(q)) continue; // reached only through a campaign outside the war (partsWithin)
    const b = by.get(q) || { q, n: names[q] || r.bLabel?.value, desc: r.bDescription?.value || '', deaths: 0, cas: cas.get(q) || 0, t: { start: [], end: [], point: [] }, dvals: deaths.get(q) || [], coords: coords.get(q) || [] };
    if (b.n === q) continue; // no English label
    addTime(b.t.start, r.st, r.stp); addTime(b.t.end, r.en, r.enp); addTime(b.t.point, r.pt, r.ptp);
    if (r.article) b.w = decodeURIComponent(r.article.value.split('/wiki/')[1]).replace(/_/g, ' ');
    by.set(q, b);
  }
  return by;
}

/**
 * Whether an item reaches one of `types` by its classes without passing through the class `avoid`: `start` the items
 * or classes to walk up from, `up` the links upward [[item or class, its class or superclass]] (P31, then P279).
 * build.mjs asks it of the items under "peacetime military operations" (Q2739113), which Wikidata made a subclass of
 * military operation on 21 November 2026: an item that reaches a battle type only through it is not a battle, as before
 * that day (the second reader of War Focus's build of 3 December 2026).
 */
export function reachesTypeWithout(start, up, types, avoid) {
  const next = new Map(), seen = new Set(), todo = start.filter(c => c !== avoid);
  for (const [a, b] of up) (next.get(a) || next.set(a, []).get(a)).push(b);
  while (todo.length) {
    const c = todo.pop();
    if (seen.has(c)) continue;
    seen.add(c);
    if (types.has(c)) return true;
    for (const n of next.get(c) || []) if (n !== avoid) todo.push(n);
  }
  return false;
}

/** The months (yyyy-mm) of a battle's several points in time (battleDates' pts); a point dated only to its year is in
 *  no month, as a battle dated only to its year weighs none (monthWeights). */
export const pointMonths = pts => (pts || []).filter(d => d.length >= 7).map(d => d.slice(0, 7));

/**
 * A battle's dates (battleDates) with a date correction applied: `fix` { s, e? }, an entry of build.mjs DATE_FIXES, gives
 * its start to the day from the source the entry names, where Wikidata's has no reference and the battle's own article
 * says otherwise (the Battle of Iwo Jima, 19 February 1945, not Wikidata's 8 February; review front-pages-9, 25 November
 * 2026). Wikidata's start is kept in sW, at its own precision in sWp ('m' a month, 'y' a year, absent a day), so the
 * page can say both; the end keeps its own precision, unless `e` gives the end too (below). With no entry, or once
 * Wikidata gives the same dates, the dates are returned as they were. Refused, so that no correction stops applying
 * unseen: a battle with no start (undated, or no date at all), one of several separate days (pts), and a start after
 * the battle's end.
 */
export function fixDates(d, fix) {
  if (!fix?.s) return d;
  if (!d?.s) throw new Error(`date correction ${fix.q || ''}: the battle has no start in Wikidata to correct`);
  if (d.pts) throw new Error(`date correction ${fix.q || ''}: the battle is several separate days (${d.pts.join(', ')}), not a start and an end`);
  // An end the same source gives (fix.e, to the day) where Wikidata gives none or another: shown as the source gives
  // it, so the battle is no longer "end not recorded" and is weighed across its months (3 December 2026). Wikidata's
  // own end, if any, is kept in eW.
  const end = fix.e && fix.e !== d.e ? fix.e : null;
  if (end && end < fix.s) throw new Error(`date correction ${fix.q || ''}: end ${end} is before its start ${fix.s}`);
  const ended = end ? { e: end, u: null, ...(d.e ? { eW: d.e } : {}) } : {};
  if (d.s === fix.s) return end ? { ...d, ...ended, pe: d.p ? 'd' : null } : d;
  if (!end && d.e && fix.s > d.e) throw new Error(`date correction ${fix.q || ''}: start ${fix.s} is after its end ${d.e}`);
  const endP = end ? null : d.e ? (d.pe === 'd' ? null : d.pe || d.p) : null;
  // sWo where Wikidata's only date is the end the entry gives (a point in time, read as a start with no end), so that
  // the page says Wikidata gives only that date, from this record and not from a comparison of dates that can agree
  // for other reasons (the code reader of 4 December 2026).
  const only = end && !d.e && !d.eW && d.s === end ? { sWo: 1 } : {};
  return { ...d, s: fix.s, p: null, pe: endP, sW: d.s, ...(d.p ? { sWp: d.p } : {}), ...ended, ...only };
}

/**
 * A battle Wikidata dates only to a decade (precision 8: Siege of Tigray, "the 2020s"): kept, with no date, as
 * { s: null, e: null, u: 'undated', dec } (dec the decade's first year), so it is listed with its war but counted in no
 * month and not drawn on the map. A battle with no date at all, or only a century or coarser, is null: left out.
 */
function undatedOf(times) {
  const decs = times.filter(x => +(x.p ?? 11) === 8 && /^\d{4}-/.test(String(x.v || ''))).map(x => Math.floor(+String(x.v).slice(0, 4) / 10) * 10);
  if (!decs.length) return null;
  return { s: null, e: null, p: null, pe: null, u: 'undated', eW: null, dec: Math.min(...decs) };
}

/** Whether a battle dated only to a decade (battleDates' dec) can fall within a war's years. */
export const decadeFits = (dec, warStart, warEnd) => dec <= +String(warEnd).slice(0, 4) && dec + 9 >= +String(warStart).slice(0, 4);

/**
 * The items that are part of a war, from Wikidata's "part of" (P361) links within it: edges [{ c, parent }] and each
 * item's dates (Map q → { s, e }, either null). Walks down from the war, and does not go through an item that cannot be
 * part of it: one that began after the war ended or ended before it began (a wider or later campaign such as the war
 * against the Islamic State, 2014 on, which Wikidata also makes part of the Iraq War through the Iraqi insurgency, and
 * of which it makes the War in Afghanistan a part).
 * And where the war's theatre is known, it does not go from an item that is also part of something outside the war (a
 * wider operation, as Operation Enduring Freedom, part of both the War in Afghanistan and the War on Terror) to a part
 * of it fought elsewhere: `places` (Map q → [lon, lat], the item's coordinates or its location's) against the theatre.
 * The theatre is the area (1st–99th percentile, widened by 5° each way) of `points` (the war's UCDP events) and of the
 * places of the items reached without passing below such a shared item, together with each part of a side's or the
 * contested state's territory that reaches into that area (`states`, [w, s, e, n] boxes from stateBoxes, widened the
 * same): India and Pakistan for the Bangladesh Liberation War's western front of December 1971, not the United States
 * for the War in Afghanistan. A war fought across the world (an area wider than 120° of longitude: World War II) is not
 * checked. Operation Enduring Freedom – Philippines and – Horn of Africa and the capture of the So San in the Arabian
 * Sea are then not battles of the War in Afghanistan, nor battles in Afghanistan and Mali of the Syrian civil war.
 * Returns the set of items reached.
 */
export function partsWithin(edges, dates, root, span, { places = null, points = [], states = [] } = {}) {
  const kids = new Map(), parents = new Map();
  for (const { c, parent } of edges) {
    (kids.get(parent) || kids.set(parent, new Set()).get(parent)).add(c);
    (parents.get(c) || parents.set(c, new Set()).get(c)).add(parent);
  }
  const fits = q => {
    const d = dates.get(q); if (!d) return true;
    if (d.s && span.end && d.s > span.end) return false;
    if (d.e && (!d.s || d.e >= d.s) && d.e < span.start) return false;
    return true;
  };
  const walk = (may = () => true) => {
    const seen = new Set([root]), queue = [root];
    while (queue.length) { const p = queue.shift(); for (const c of kids.get(p) || []) if (!seen.has(c) && fits(c) && may(p, c)) { seen.add(c); queue.push(c); } }
    return seen;
  };
  let seen = walk();
  if (places) {
    const shared = new Set([...seen].filter(q => q !== root && [...(parents.get(q) || [])].some(p => !seen.has(p))));
    const core = walk(p => !shared.has(p));
    const pts = [...points, ...[...core].map(q => places.get(q)).filter(Boolean)];
    if (shared.size && pts.length >= 5) {
      const q = (arr, f) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.floor(f * (s.length - 1))))]; };
      const lon = pts.map(x => x[0]), lat = pts.map(x => x[1]);
      const wide = b => [b[0] - 5, b[1] - 5, b[2] + 5, b[3] + 5];
      const box = wide([q(lon, 0.01), q(lat, 0.01), q(lon, 0.99), q(lat, 0.99)]);
      const meets = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
      const area = [box, ...states.map(wide).filter(b => meets(b, box))];
      const inside = (x, b) => x[0] >= b[0] && x[0] <= b[2] && x[1] >= b[1] && x[1] <= b[3];
      const away = c => { const x = places.get(c); return !!x && !area.some(b => inside(x, b)); };
      if (box[2] - box[0] <= 130) seen = walk((p, c) => !(shared.has(p) && away(c)));
    }
  }
  seen.delete(root);
  return seen;
}

/**
 * The bounding boxes [w, s, e, n] of each part (polygon) of each state's territory on Cliopatria's borders (a quantized
 * TopoJSON of the Omni-Map's, omni/data/borders, or one of War Focus's spans of it), for the rows of some year from
 * `from` to `to` (years, inclusive). A row is a state's where `placeOf(row id, year)` gives the state's Q-id (the
 * Retrospective Battlefield's crosswalk, places.json `rows`); a composite, a row with no shape and a row with no place
 * give none (21 November 2026: until then CShapes 2.0's borders, by Gleditsch–Ward number).
 * Cliopatria's rows can draw the same land twice: its Kingdom of Great Britain of 1969–2023 carries a part over Oman,
 * Qatar and Bahrain, each also a row of its own; its British Colonial Empire of 1947–57 carries Newfoundland, part of
 * Canada's row from 1949. A part whose box is mostly another place's part in the same years (overlap at least half of
 * the two boxes together) goes to the place whose land it is: `whose(a, b, polygon, year)` (lands.mjs makeLands, the
 * one of the two whose rows alone hold it in the nearest year after, failing that before; second review X3), so Oman,
 * Qatar and Bahrain are not Britain's and Newfoundland is Canada's. Where `whose` is not given or names neither, the
 * part goes to the place for which it is the larger share of its territory, so a state's area never reaches lands
 * another row holds. A part on land that another place holds by its reference land (`holder(q, polygon, year, key)`,
 * lands.mjs makeLands, rule 2) in every year the part is the state's is not the state's either, whether or not a row
 * of the other's draws it then (third review R3: the United States' part over Japan in 1950–51, Japan having no row
 * of 1946–51); Newfoundland stays Canada's.
 * Returns Map Q → [[w, s, e, n], ...].
 */
export function stateBoxes(topo, from, to, placeOf, whose = null, holder = null) {
  const [sx, sy] = topo.transform?.scale || [1, 1], [tx, ty] = topo.transform?.translate || [0, 0];
  const arcBox = topo.arcs.map(arc => {
    let x = 0, y = 0, b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [dx, dy] of arc) {
      x += dx; y += dy;
      const X = x * sx + tx, Y = y * sy + ty;
      b = [Math.min(b[0], X), Math.min(b[1], Y), Math.max(b[2], X), Math.max(b[3], Y)];
    }
    return b;
  });
  const area = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  // A part's polygon as [lon, lat] rings, decoded only when `whose` is asked about it.
  const arcPts = new Map(), arcOf = i => {
    if (!arcPts.has(i)) { let x = 0, y = 0; arcPts.set(i, topo.arcs[i].map(([dx, dy]) => (topo.transform ? [(x += dx) * sx + tx, (y += dy) * sy + ty] : [dx, dy]))); }
    return arcPts.get(i);
  };
  const ringOf = idx => { const out = []; for (const i of idx) { const a = i < 0 ? arcOf(~i).slice().reverse() : arcOf(i); if (out.length) out.pop(); out.push(...a); } return out; };
  const parts = [], total = new Map(); // { id, qs, a, z, box, poly }, and each place's summed part areas
  for (const g of Object.values(topo.objects)[0].geometries) {
    const p = g.properties || {};
    if (!(p.f <= to && p.t >= from) || p.k !== 'POLITY' || /^\(.+\)$/.test(p.n || '')) continue;
    const qs = new Set(), a = Math.max(from, p.f), z = Math.min(to, p.t);
    for (let y = a; y <= z; y++) { const q = placeOf(p.id, y); if (q) qs.add(q); }
    if (!qs.size) continue;
    const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
    for (const poly of polys) {
      let b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const ring of poly) for (const i of ring) { const x = arcBox[i < 0 ? ~i : i]; b = [Math.min(b[0], x[0]), Math.min(b[1], x[1]), Math.max(b[2], x[2]), Math.max(b[3], x[3])]; }
      if (!isFinite(b[0])) continue;
      parts.push({ id: p.id, qs, a, z, box: b, poly });
      for (const q of qs) total.set(q, (total.get(q) || 0) + area(b));
    }
  }
  // Parts bucketed by the 10° cells their boxes touch, so each is checked only against its neighbours.
  const cells = new Map(), cellsOf = b => { const out = []; for (let i = Math.floor(b[0] / 10); i <= Math.floor(b[2] / 10); i++) for (let j = Math.floor(b[1] / 10); j <= Math.floor(b[3] / 10); j++) out.push(i + ',' + j); return out; };
  parts.forEach((x, k) => { for (const c of cellsOf(x.box)) (cells.get(c) || cells.set(c, []).get(c)).push(k); });
  const share = x => Math.max(...[...x.qs].map(q => area(x.box) / (total.get(q) || 1)));
  const out = new Map();
  parts.forEach((x, k) => {
    const near = new Set(cellsOf(x.box).flatMap(c => cells.get(c)));
    for (const m of near) {
      const o = parts[m];
      if (m === k || o.a > x.z || o.z < x.a || [...o.qs].some(q => x.qs.has(q))) continue;
      const i = [Math.max(x.box[0], o.box[0]), Math.max(x.box[1], o.box[1]), Math.min(x.box[2], o.box[2]), Math.min(x.box[3], o.box[3])], ia = area(i);
      if (!(ia > 0 && ia >= 0.5 * (area(x.box) + area(o.box) - ia))) continue;
      const y = Math.max(x.a, o.a), qx = placeOf(x.id, y), qo = placeOf(o.id, y);
      const w = whose && qx && qo ? whose(qx, qo, x.poly.map(ringOf), y) : null;
      if (w ? w === qo : share(o) > share(x)) return;
    }
    let rings = null;
    for (const q of x.qs) {
      let all = !!holder;
      for (let y = x.a; y <= x.z && all; y++) if (placeOf(x.id, y) === q && !holder(q, rings ||= x.poly.map(ringOf), y, `${x.id}#${x.box}`)) all = false;
      if (!all) (out.get(q) || out.set(q, []).get(q)).push(x.box);
    }
  });
  return out;
}

/**
 * Whole numbers in proportion to `weights` that add up to Math.round(total) exactly (largest remainder), so a spread
 * figure sums back to its source: Correlates of War's 1,000,000 stays 1,000,000, not 999,999.
 */
export function apportion(total, weights) {
  const n = Math.round(total), sum = weights.reduce((s, w) => s + w, 0);
  if (!weights.length) return [];
  if (!(sum > 0)) return apportion(n, weights.map(() => 1));
  const raw = weights.map(w => (n * w) / sum), out = raw.map(Math.floor);
  let left = n - out.reduce((s, v) => s + v, 0);
  const order = raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]]++;
  return out;
}

/**
 * The months an event's deaths fall in: UCDP dates some events only to a period (date_prec above 1, from date_start to
 * date_end: a week, a month, two months, a year). Those deaths are shared out over the days of the period that fall
 * within [from, to] (the war's months), in whole deaths; an event within one month stays in it.
 * Returns [[yyyy-mm, deaths]].
 */
export function eventMonths(dStart, dEnd, deaths, from, to) {
  const a = Math.max(dayNo(dStart), dayNo(from)), z = Math.min(dayNo(dEnd && dEnd >= dStart ? dEnd : dStart), dayNo(to));
  if (!(z >= a) || iso(a).slice(0, 7) === iso(z).slice(0, 7)) return [[(z >= a ? iso(a) : dStart).slice(0, 7), deaths]];
  const days = new Map();
  for (let n = a; n <= z; n++) { const m = iso(n).slice(0, 7); days.set(m, (days.get(m) || 0) + 1); }
  const ms = [...days.keys()], share = apportion(deaths, ms.map(m => days.get(m)));
  return ms.map((m, i) => [m, share[i]]);
}

/**
 * How much each month weighs when a yearly or whole-war total is spread by recorded battles (no UCDP events): 1, plus
 * one for each battle under way in it. Only a battle whose start and end are known at least to the month weighs: one
 * Wikidata dates only to its year (p 'y', or an end pe 'y') could fall in any month of it, so it weighs none, where it
 * used to weigh all twelve (S0, the spread fix, 16 November 2026: "Battle of Łódź", 1939, weighed January to August,
 * before the war began). `months` are yyyy-mm; a battle { s, e, p, pe } as scripts/rules.mjs battleDates gives it.
 */
// A battle of several separate days (battleDates' pts) weighs only the months of its days, not those between.
export function monthWeights(months, battles) {
  const endPrec = b => (b.pe === 'd' ? null : b.pe || b.p);
  const known = (battles || []).filter(b => b.s && (b.pts || (b.p !== 'y' && endPrec(b) !== 'y')));
  const on = (b, m) => (b.pts ? pointMonths(b.pts).includes(m) : b.s.slice(0, 7) <= m && (b.e || b.s).slice(0, 7) >= m);
  return months.map(m => 1 + known.filter(b => on(b, m)).length);
}

const MONTH_NO = Object.fromEntries(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].map((m, i) => [m, i + 1]));
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
/**
 * The end date in an English Wikipedia article's infobox (the lead section's wikitext): the last date, to the day or
 * the month, in the infobox's `date` field, once its references, notes and templates are taken out ("July 2022 –
 * 20 May 2023" → 20 May 2023). Returns { d, p } (d the last day at its precision, p 'm' for a month, null a day), or
 * null when the field says the fighting is ongoing, ends with a year alone, or cannot be read.
 */
export function infoboxEnd(wikitext) {
  const t = String(wikitext || ''), i = t.search(/\{\{\s*Infobox military (conflict|operation|campaign)/i);
  if (i < 0) return null;
  // References first (they hold cite templates with dates of their own, over several lines), then the field to the
  // next parameter of the infobox itself: the first "|" outside every template and link in the field, or the infobox's
  // closing braces, as scripts/infobox.mjs infoboxOf splits the box. Until 4 December 2026 the field ran to the next
  // line that began "| name =" with no digit in the name, so it ran on past "| combatant1 =" into the sides' fields
  // (the second readers of that day), and it stopped inside a template whose parameters stood on lines of their own
  // ("{{Age in years, months, weeks and days\n |year1=2025 …}}"). Over the 3,363 revisions cached for the builds of 3
  // December 2026, 14 answers change with this and the list templates opened below, each from no date to the field's
  // own last date, and no battle's dates move (evening build of 4 December 2026).
  let box = t.slice(i).replace(/<ref[^>]*\/>/gi, ' ').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  // The box must close, and is read only to its closing braces: where a template in it is left open ("{{efn|note" with
  // no "}}"), the field's end cannot be told, and the scan below would run on past the box into the article's prose and
  // read a date from there (the second reader of the evening build of 4 December 2026). All 2,875 military infoboxes
  // of the 3,363 cached revisions close. A "<nowiki>…</nowiki>" is passed over with what it holds, line breaks and all,
  // here and in the field below, so braces or a "|" in it neither close nor keep open the box nor end the field (the
  // second round read "1 May 1940<nowiki>{{</nowiki> – 10 May 1940" as no end, and with "}}" as ending on 1 May); one
  // that never closes is plain text, as MediaWiki reads it, and only its opening tag is passed over (the third reader
  // of the evening build of 4 December 2026).
  const nowikiEnd = (x, k) => {
    const o = x.slice(k, k + 20).match(/^<nowiki\s*>/i);
    if (!o) return -1;
    const c = /<\/nowiki\s*>/gi;
    c.lastIndex = k + o[0].length;
    const m = c.exec(x);
    return m ? m.index + m[0].length : -1;
  };
  let shut = -1;
  for (let k = 0, d = 0; k < box.length; k++) {
    const two = box.slice(k, k + 2), nw = box[k] === '<' ? nowikiEnd(box, k) : -1;
    if (nw > 0) k = nw - 1;
    else if (two === '{{') { d++; k++; } else if (two === '}}') { d--; k++; if (!d) { shut = k + 1; break; } }
  }
  if (shut < 0) return null;
  box = box.slice(0, shut);
  const at = box.match(/\n\s*\|\s*date\s*=/i);
  if (!at) return null;
  const from = at.index + at[0].length;
  // An HTML tag is passed over whole, so that a "|" in one of its attributes ('<span title="a|b">') does not end the
  // field. A link still open at the field's end ("[[Battle of X|1 May 1940" with no "]]") has run over the parameters
  // after it: no end is read. A tag is a name and its attributes, a "|" only inside a value: a "<" that opens no tag
  // ("<then rebuilt", its ">" in a later parameter) is a character of the field, and the field still ends at its "|"
  // (the first round passed over any "<" to the next ">", parameters and all). A "<nowiki>…</nowiki>" is passed over
  // with what it holds (nowikiEnd above), so its "|" does not end the field (the first round read
  // "1 May 1940<nowiki>|</nowiki> – 10 May 1940" as ending on 1 May). The last reader of the evening build of 4
  // December 2026. A value is an attribute's as HTML has it: a quoted one may hold "<" and ">", a bare one "|", so that
  // '<span title="a>b|c">' and "<span title=a|b>" are passed over whole as well (the second round read no end; the
  // third reader of that build). A tag may run over a line break, as HTML's may ('<span\ntitle="a|b">' was read
  // before that build, and the third round read no end), but none of its lines may begin as a parameter does ("| name
  // =", digits in the name or not): that line is the box's next parameter, as the field was cut before that build (the
  // fourth round of the same build).
  const TAG = /^<\/?[a-z][a-z0-9]*(?:\s+[^\s<>|"'=\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>"'=`]+))?)*\s*\/?>/i;
  let k = from, sq = 0;
  for (let d = 0; k < box.length; k++) {
    const two = box.slice(k, k + 2), nw = box[k] === '<' ? nowikiEnd(box, k) : -1;
    let tag = nw < 0 && box[k] === '<' && box.slice(k, k + 400).match(TAG);
    if (tag && /\n\s*\|\s*[\w ]+?\s*=/.test(tag[0])) tag = null;
    if (nw > 0) k = nw - 1;
    else if (tag) k += tag[0].length - 1;
    else if (two === '{{') { d++; k++; } else if (two === '}}') { if (!d) break; d--; k++; }
    else if (two === '[[') { sq++; k++; } else if (two === ']]') { if (sq) sq--; k++; }
    else if (box[k] === '|' && !d && !sq) break;
  }
  if (sq) return null;
  let s = box.slice(from, k);
  const clean = x => {
    for (let n = 0; n < 10 && /\{\{[^{}]*\}\}/.test(x); n++) x = x.replace(/\{\{[^{}]*\}\}/g, ' ');
    return x.replace(/<[^>]+>/g, ' ').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/&nbsp;/g, ' ');
  };
  const MON = 'January|February|March|April|May|June|July|August|September|October|November|December';
  const re = new RegExp(`(?:(\\d{1,2})\\s+(${MON})|(${MON})(?:\\s+(\\d{1,2}),)?)\\s+(\\d{4})|\\b(\\d{4})\\b`, 'gi');
  const when = x => { // a date as [its first day, its last day]; null for a day its month does not have
    const y = +x[5], mo = MONTH_NO[(x[2] || x[3]).toLowerCase()], day = +(x[1] || x[4] || 0), z = lastDay(y, mo);
    if (!day) return [z.slice(0, 8) + '01', z];
    if (day > +z.slice(8)) return null;
    const d = `${y}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return [d, d];
  };
  // The lists read since the evening build of 4 December 2026 (below: a list template opened, a list that starts on the
  // date line, the lines under a lead that gives only a start) are read by their own items, not the lines set under
  // them ("**", ":*"), which date parts of an item as Operation Inherent Resolve's lines do; and a list whose last date
  // is not its latest, a date before it falling after it, gives a whole and then its parts (or its items out of order):
  // its last date is not the end, and the list is not read as a list (the second reader of that build). The last date
  // is taken at its first day here, so that a month that may begin before a date above it is not read as the end
  // ("Began 15 July 1916", then "* Preliminary: July 1916", which the earlier rounds read as ending on 31 July; the
  // fourth round of the same build). A list that says "since" is an operation still under way, its dates its parts'
  // ("* Libya since 13 November 2015"): none of these lists is read where "since" stands in it, and the field is read
  // as it was before that build. The fourth round found the third reading "Began 15 June 2014", then "* Libya since 13
  // November 2015", as ending in 2015, and "Began 1 July 1916", then "** Phase: 3 July 1916", as ending on 3 July: the
  // lines under a lead that gives only a start were read whole, sub-items and all.
  const since = x => /\bsince\b/i.test(clean(x));
  const items = x => x.split('\n').filter(l => !/^[ \t]*[*#:;]{2,}/.test(l)).join('\n');
  const backwards = x => {
    const ds = [...clean(x).matchAll(re)].filter(m => !m[6]).map(when).filter(Boolean);
    return ds.slice(0, -1).some(w => w[0] > ds[ds.length - 1][0]);
  };
  // What was read before that build: the lead line where it holds a year, else the whole field; and the end that gives,
  // its last date once templates, tags and links are taken out (a month at its last day, marked "m").
  const before = x => { const l = x.split(/\n\s*\*/)[0]; return /\d{4}/.test(l) ? l : x; };
  const read = x => {
    x = clean(x);
    if (/\b(ongoing|present)\b/i.test(x)) return null;
    let last = null;
    for (const m of x.matchAll(re)) last = m;
    if (!last || last[6]) return null; // nothing, or a year alone at the end
    const end = when(last);
    return end && { d: end[1], p: end[0] === end[1] ? null : 'm' };
  };
  // A list or a line the field is wrapped in is opened, its items kept ("{{ubl|10–11 December 1940|(…)}}", the Battle
  // of Sidi Barrani, revision 1380693827), so the template is not taken out with its dates below; but only where the
  // field, read as before that build, gives no date at all, so that no date read before that build changes: "10–28 May
  // 1940 {{nowrap|(rebuilt 1946)}}" still ends on 28 May, and "15 June 2014 – 30 September 2026 {{ubl|Libya: 13
  // November 2015 – 29 September 2019}}" on 30 September 2026 (the first round opened the template and read its dates
  // as the field's). Where the field gave no date and there is nothing to open, or what is opened says "since"
  // ("{{nowrap|Since 15 June 2014}}", an operation under way, whose start the first round read as its end), there is no
  // end, as there was none before (the fourth round of the same build). What is opened is a list, held to the rules
  // above however it is read below, by its lead line (a ubl's items on one line) or whole, and given no end where it
  // runs back: so too the Plainlist's items on lines of their own ("{{flatlist|\n* 15 June 2014 – 30 September 2026\n*
  // Libya: … – 29 September 2019}}", which the first round read as ending in 2019). The fourth round's reader of the
  // same build found three shapes where that changed what was read before, each mended there (the fifth round):
  // - Before that build the field was cut at a line that closes braces or begins "| name =" (no digit in the name),
  //   inside a template or not, so a list template whose items stand on lines of their own was read by its items and
  //   gave an end ("{{Plainlist|\n* 3 June 1940 – 4 July 1940\n* Mopping up: July 1940\n}}", 31 July 1940): where
  //   that cut gives an end, it is given, not the rules for lists read since (the fourth round read no end there).
  // - Only a field that begins with its one template to open is opened. Beside a date the field's own templates give
  //   ("{{Start date|…}} – {{End date|…}} {{nowrap|(…)}}"), or beside another template to open ("{{nowrap|10–28 May
  //   1940}} {{hlist|aftermath 3 June 1946}}"), a template to open may hold a remark, not the field's dates.
  // - Nothing is opened where a year stands in a parenthesis in it ("{{ubl|1 May 1940 – 10 May 1940|(occupation until
  //   8 May 1945)}}"): a remark's date, not the end (the rounds before read 8 May 1945).
  const OPEN = /\{\{\s*(?:plain ?list|ubli?|unbulleted list|bulleted ?list|flat ?list|hlist|nowrap)\s*\|/gi;
  let opened = false;
  if (clean(before(s)).search(re) < 0) {
    const was = read(before(s.split(/\n\s*\}\}|\n\s*\|\s*[a-z_ ]+?\s*=/i)[0]));
    if (was) return was;
    const o = s.replace(OPEN, ' ');
    if (s.match(OPEN)?.length !== 1 || s.search(OPEN) !== s.search(/\S/) || since(o)
      || /\([^()]*\d{4}[^()]*\)/.test(clean(o))) return null;
    s = o;
    opened = true;
  }
  // Only the field's lead line, where that line holds a year: bulleted lines under it give the dates of parts of the
  // whole, and the last of them is not the whole's end. Operation Inherent Resolve, revision 1388623670, gives "15 June
  // 2014 – 30 September 2026" and then lines for Iraq, Syria and Libya, the last ending on 29 September 2019, which was
  // read as the operation's end until 4 December 2026. A field whose first line is itself a bullet has no lead line:
  // it is a list from the start, read whole ("* 1 May 1940 – 10 May 1940" and "* 3 June 1940 – 4 July 1940" end on 4
  // July, not 10 May; the second readers of 4 December 2026), save where it runs back. A lead line that says the
  // fighting began on one date, with no span ("Began 5 October 2024", then "* Ended 19 January 2025"), gives the start
  // only, so the field is read whole (the second reader of the evening build of 4 December 2026); but not where its
  // dates run back before the lead's own ("Began 1 July 1916", then "* Preliminary bombardment from 24 June 1916"): no
  // end is read. A lead of one date that does not say it began is a one-day battle's date, the lines under it its
  // parts ("6 June 1944", then "* Breakout: 25 July 1944"), and a lead that says "Since" is an operation still under
  // way: each is read by its lead line alone, as before that build (the last reader of the same build, who found the
  // first round reading 25 July 1944, and the Libya line's 29 September 2019 under "Since 15 June 2014").
  const lead = s.split(/\n\s*\*/)[0], c = clean(lead), ds = [...c.matchAll(re)].filter(x => !x[6]);
  // "began", "started" or "from" must stand just before the date ("Began 5 October 2024", "Fighting began on 1 July
  // 1916", "Began: 1 July 1916"): earlier in the line it is a word of another sense ("Fought from dawn, 1 July 1916",
  // "The battle began and ended on 1 July 1916"), and the lead is a one-day battle's (the third reader of the same
  // build).
  const startOnly = lead !== s && ds.length === 1
    && /\b(began|started|from)(\s+(on|in))?[\s:,]*$/i.test(c.slice(0, ds[0].index)) && !/[–—-]|\b(to|until)\b/i.test(c);
  if (/^[ \t]*\*/.test(s) && !since(s)) {
    // A list on the date line that runs back is read as it was before that build, by its first line ("* 15 June 2014 –
    // 30 September 2026", then "* Libya: 13 November 2015 – 29 September 2019": 30 September 2026, where the second
    // round read no end); one opened from a template had no end then, and has none.
    const x = items(s);
    if (!backwards(x)) s = x;
    else if (opened) return null;
    else s = before(s);
  } else if (startOnly && !since(s)) {
    s = items(s);
    if (backwards(s)) return null;
  } else if (/\d{4}/.test(lead)) {
    s = lead;
    if (opened && backwards(s)) return null;
  } else if (opened) {
    s = items(s);
    if (backwards(s)) return null;
  }
  return read(s);
}

/**
 * A battle's end checked against its Wikipedia article (infoboxEnd): where Wikidata ends it (its end e, or eW when that
 * is after the war) more than a month after the article does, and the article's end falls within the battle's start
 * and the war's end, the battle is drawn to the article's end, the earlier, which both sources agree it lasted to, and
 * marked u 'conflict' with Wikidata's end in eW and the article's in eA. Battle of Bakhmut: Wikidata 7 January 2024,
 * Wikipedia 20 May 2023, when the city fell. Otherwise the dates are returned as they were, and always for a battle of
 * several separate days (pts), which has no end to check: its last day is a day of its own.
 */
export function endAgainstArticle(d, wp, warEnd = null) {
  if (d?.pts) return d;
  const wd = d && (d.e || (d.u === 'after' ? d.eW : null));
  if (!wd || !wp || !d.s || wp.d < d.s || (warEnd && FIRST[wp.p](wp.d) > warEnd)) return d;
  if (dayNo(wd) - dayNo(wp.d) <= 31) return d;
  return { ...d, e: wp.d, pe: (wp.p || null) === d.p ? null : wp.p || 'd', u: 'conflict', eW: wd, eA: wp.d };
}

// ---- The second reader of the whole-and-parts rule (16 November 2026), WF2-06 and WF2-09.

/** An item's casualties from its P1590 statements ([{ v, rank, about }], `about` its P805 qualifier, "statement is
 *  subject of"): the preferred statements, else the normal ones, never a deprecated one, and never one about something
 *  else (the atomic bombings' 201,779, P805 hibakusha, counts living survivors, not casualties); the largest, or null. */
export function casualtiesOf(statements = []) {
  const ok = statements.filter(s => s.rank !== 'deprecated' && s.v > 0);
  const best = ok.some(s => s.rank === 'preferred') ? ok.filter(s => s.rank === 'preferred') : ok;
  const own = best.filter(s => !s.about);
  return own.length ? Math.max(...own.map(s => s.v)) : null;
}

/** The order of a war's battles: by start, the undated last, and battles that start together by QID number, so a
 *  rebuild gives the same order whatever order Wikidata answered in. */
export const byStart = (a, b) => (!a.s !== !b.s ? !a.s - !b.s : a.s && a.s !== b.s ? (a.s < b.s ? -1 : 1) : +a.q.slice(1) - +b.q.slice(1));

/** One place for an item Wikidata gives several ([lat, lon] each, its best-ranked coordinates): the one nearest its
 *  first part's place where it has parts with places (the atomic bombings at Hiroshima), else the southern-most, then
 *  western-most, the same on every run; null with none. */
export function pickCoord(coords = [], partCoords = []) {
  if (!coords.length) return null;
  if (coords.length === 1) return coords[0];
  const p = partCoords[0], d = c => (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2;
  return [...coords].sort((x, y) => (p ? d(x) - d(y) : 0) || x[0] - y[0] || x[1] - y[1])[0];
}
