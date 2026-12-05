// Political positions from evidence (the canon review's F7, decided 4 December 2026 under the owner's word of 20
// November, WR-22: scratchpad mi-block-decisions.json, positions and licences). Two sources, each shown as it is:
//   Wikidata P1387 "political alignment" (CC0): every statement that is not deprecated, on a person, a party, an idea,
//     an organisation or a topic (never a war, an election, a country or a period, whatever Wikidata gives: the review's
//     E1), filed under one of the five positions the lake already has (VM's own course placements: Far left, Left,
//     Centre, Right, Far right) by the table below, with the source's own word, its years, its reference (or that it
//     has none) and the day it was read in the tag's note. Centre-left goes under Left and centre-right under Right:
//     the owner's rule (MI-12, choice 4), said in the note. A value of the property's own list that is not one of the
//     seven positions of the left–right line (big tent, syncretic politics, radical left, an ideology) is filed under
//     none of the five and is no Political position tag (the group holds the five and nothing else): it is shown beside
//     them as the source's word with its note, the record's `pa` and the Encyclopedia's "Political alignment" row
//     (unfiledAlignments). A value outside the table (three lake statements give an ideology, as national conservatism)
//     is not shown; the build names them.
//   ParlGov, release 2024 (Döring and Manow, Harvard Dataverse, DOI 10.7910/DVN/2VZ5ZC, licence CC0 1.0, read 4 December
//     2026): a party's left–right score, the unweighted mean of expert surveys on a 0 to 10 scale, shown as given beside
//     the position ("6.9 of 10: the mean of expert surveys from 1983 to 2006 (ParlGov, release 2024)"), and it is
//     never turned into one of the five, since neither the owner nor a source gives the cut-points. Only a party's own mean (not a
//     value ParlGov imputes from the party family's mean: its codebook, "Party positions"), told apart by the left/right
//     surveys ParlGov's view_party.tab names for the party (Castles/Mair 1983, Huber/Inglehart 1995, Benoit/Laver 2006,
//     CHES 1999 to 2006), not by the decimals of the number as stored: the codebook says a mean has five decimals and an
//     imputed value one, but the file writes a mean of one survey as 8.3 (the second readers of 5 December 2026; the
//     snapshot was made again that day and its `rule` counts what each step left out). Joined to the lake only through
//     the English Wikipedia link ParlGov's own party table carries (resolved to its article's Wikidata item).
//     ParlGov has retired, so parlgov-2024.json is one fixed snapshot: nothing in how live data is refreshed changes.
// Where the sources disagree every value is kept: two placements that hold now, more than one position apart, are
// "Disputed" in each note, which names the others; VM's own course placement stays, marked as VM's. A position Wikidata
// dates as ended is no dispute and no tag: the position changed (Fidesz, centre-left 1988–1993 and right-wing from 1993,
// is filed under Right only), and the note of the one that holds now names the earlier ones with their years
// (currentAndEarlier, the second readers of 5 December 2026).
// Left out: CHES (no licence or terms anywhere read, 4 December 2026) and V-Party ("All rights reserved", its codebook).

/** The day the table's labels were read from Wikidata. */
export const POSITION_READ = '2026-12-04';
export const POSITION_GROUP = 'Political position';
/** The five positions of the left–right line, in order: the lake's group (VM's placements). */
export const POSITIONS = ['Far left', 'Left', 'Centre', 'Right', 'Far right'];
/** The types that take a position; every other type takes none (the review's E1). */
export const POSITION_TYPES = new Set(['person', 'party', 'idea', 'organisation', 'topic']);
/** P1387's values as read on 4 December 2026: the Wikidata label, its English Wikipedia article, and the position it is
    filed under (null: shown as the source's word only), with why where it is not the plain one. */
export const ALIGNMENT = {
  Q1129409: { label: 'far-left politics', enwiki: 'Far-left politics', bucket: 'Far left' },
  Q15141601: { label: 'radical left', enwiki: null, bucket: null, why: 'not one of the seven positions; its Wikidata description does not call it far-left' },
  Q164597: { label: 'left-wing', enwiki: 'Left-wing politics', bucket: 'Left' },
  Q737014: { label: 'centre-left', enwiki: 'Centre-left politics', bucket: 'Left', why: 'the owner’s rule (MI-12, choice 4)' },
  Q6587194: { label: 'centrism', enwiki: 'Centrism', bucket: 'Centre' },
  Q3448005: { label: 'radical centrism', enwiki: 'Radical centrism', bucket: null, why: 'an ideology (its Wikidata description), not a position' },
  Q844072: { label: 'centre-right', enwiki: 'Centre-right politics', bucket: 'Right', why: 'the owner’s rule (MI-12, choice 4)' },
  Q76074: { label: 'right-wing', enwiki: 'Right-wing politics', bucket: 'Right' },
  Q204481: { label: 'right-wing extremism', enwiki: 'Far-right politics', bucket: 'Far right', why: 'its description reads "political alignment on the extreme end of right-wing politics" and its English Wikipedia article is Far-right politics' },
  Q127869500: { label: 'far-right', enwiki: null, bucket: 'Far right' },
  Q21848959: { label: 'radical right', enwiki: null, bucket: null, why: 'not one of the seven positions' },
  Q23018230: { label: 'alt-right', enwiki: 'Alt-right', bucket: null, why: 'a movement, not a position' },
  Q30325066: { label: 'alt-lite', enwiki: 'Alt-lite', bucket: null, why: 'a movement, not a position' },
  Q3289782: { label: 'syncretic politics', enwiki: 'Political syncretism', bucket: null, why: 'its description: it combines elements from across the line' },
  Q1030814: { label: 'big tent', enwiki: 'Big tent', bucket: null, why: 'a party spanning the line, by its description' },
  Q6199: { label: 'anarchism', enwiki: 'Anarchism', bucket: null, why: 'an ideology; P1142 gives Ideology' },
  Q6186: { label: 'communism', enwiki: 'Communism', bucket: null, why: 'an ideology' },
  Q7272: { label: 'socialism', enwiki: 'Socialism', bucket: null, why: 'an ideology' },
};
/** A value of the table as the source's word marks it: its position, or the source's own word marked as Wikidata's
    ("Big tent (Wikidata)"), which is no tag (unfiledAlignments). */
export const alignmentValue = q => { const a = ALIGNMENT[q]; return a ? a.bucket || `${a.label.replace(/^./, c => c.toUpperCase())} (Wikidata)` : null; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayText = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

const yearOf = time => { const m = /^([+-]?)(\d+)-/.exec(String(time || '')); if (!m) return null; const y = +m[2]; return m[1] === '-' ? -y : y; };
const startOf = c => yearOf(c?.qualifiers?.P580?.[0]?.datavalue?.value?.time), endOf = c => yearOf(c?.qualifiers?.P582?.[0]?.datavalue?.value?.time);
const yearsOf = c => {
  const a = startOf(c), b = endOf(c);
  return a !== null && b !== null ? `${a}–${b}` : a !== null ? `from ${a}` : b !== null ? `until ${b}` : '';
};
// The parts of a reference said in words beside the ones above (the second readers of 5 December 2026: a bare
// "reference P50 Q98821823" or "reference P577" told a reader nothing). Any other part (an identifier, a language, a
// page) is left out.
const REF_WORDS = { P1476: 'title', P50: 'author', P2093: 'author', P123: 'publisher', P577: 'published', P356: 'DOI' };
/** A statement's reference, as the note says it: "imported from English Wikipedia", "stated in …", a URL, a work's title,
    author, publisher and year in words, or that Wikidata gives none. The day retrieved (P813) is not a source and is not
    said. */
export function referenceText(c, labelOf = () => null) {
  const parts = [];
  for (const r of c?.references || []) for (const [p, snaks] of Object.entries(r.snaks || {})) for (const s of snaks) {
    const v = s.datavalue?.value;
    if (p === 'P813' || v == null) continue;
    if (p === 'P143') parts.push(`imported from ${labelOf(v.id) || v.id}`);
    else if (p === 'P4656') parts.push('imported from a Wikimedia project (Wikimedia import URL)');
    else if (p === 'P248') parts.push(`stated in ${labelOf(v.id) || v.id}`);
    else if (p === 'P854') parts.push(`reference URL ${v}`);
    else if (REF_WORDS[p]) {
      const word = v.id ? labelOf(v.id) : typeof v === 'string' ? v : v.text ? `“${v.text}”` : v.time ? yearOf(v.time) : null;
      if (word !== null && word !== undefined && word !== '') parts.push(`${REF_WORDS[p]} ${word}`);
    }
  }
  return parts.length ? [...new Set(parts)].join('; ') : 'Wikidata gives no reference';
}
/** The items a P1387 reference names (P143, P248, an author's or a publisher's item), whose labels the build fetches so
    the note reads as names. */
export const referenceItems = e => [...new Set((e?.claims?.P1387 || []).flatMap(c => (c.references || []).flatMap(r => ['P143', 'P248', 'P50', 'P123'].flatMap(p => (r.snaks?.[p] || []).map(s => s.datavalue?.value?.id)))).filter(Boolean))];

/** The P1387 statements of an entity that the table holds, not deprecated: { v, label, value, bucket, years, ref, rank,
    from, to } (from and to: the years of P580 and P582, or null). `offList` gathers the values outside the table, which
    are not shown. */
export function alignments(e, labelOf = () => null, offList = null) {
  const out = [];
  for (const c of e?.claims?.P1387 || []) {
    if (!c || c.rank === 'deprecated') continue;
    const v = c.mainsnak?.datavalue?.value?.id;
    if (!v) continue;
    if (!ALIGNMENT[v]) { offList?.push(`${e.id} ${v}`); continue; }
    out.push({ v, label: ALIGNMENT[v].label, value: alignmentValue(v), bucket: ALIGNMENT[v].bucket, years: yearsOf(c), ref: referenceText(c, labelOf), rank: c.rank || 'normal', from: startOf(c), to: endOf(c) });
  }
  return out;
}

const statementText = s => [s.label, s.bucket && ALIGNMENT[s.v].why?.startsWith('the owner') ? `filed under ${s.bucket} by VM’s rule (centre-left under Left, centre-right under Right)` : '', s.years, s.ref].filter(Boolean).join(', ');
/** A position tag's note from its Wikidata statements: the source's words first, so the chip's short note (to the first
    comma) reads "Wikidata: centre-left"; `earlier`, the statements of the positions it changed from, with their years. */
export const wikidataNote = (list, read, earlier = []) => `Wikidata: ${[...new Set(list.map(s => s.label))].join(' and ')}, political alignment (P1387): ${list.map(statementText).join('; ')}${earlier.length ? `; the position changed, earlier: ${earlier.map(statementText).join('; ')}` : ''}; read ${dayText(read)}`;
export const VM_MARK = 'VM’s own placement';

/** Which of an entity's statements hold now and which it held before (the second readers of 5 December 2026: Fidesz,
    centre-left 1988–1993 and right-wing from 1993, was "Disputed" and filed under Left as well as Right). A statement
    holds now when Wikidata ranks it preferred or gives it no end (an undated one too); where every statement has ended
    (a party dissolved), those that end last. The others ended before: the position changed, which is no dispute.
    `earlier` is in the order of their years. */
export function currentAndEarlier(list) {
  let current = list.filter(s => s.rank === 'preferred' || s.to === null);
  if (!current.length) { const last = Math.max(...list.map(s => s.to)); current = list.filter(s => s.to === last); }
  const when = s => s.from ?? s.to;
  return { current, earlier: list.filter(s => !current.includes(s)).sort((a, b) => when(a) - when(b)) };
}

/** The Political position tags of an entity, with their notes: [[tag, note]]. `vm` is VM's own placement (the value of
    a Political position tag a module gave with its note, which stays and is marked as VM's), or null. Only the
    statements that hold now give tags (currentAndEarlier); the earlier ones are named, with their years, in the note.
    Two placements that hold now more than one position apart, Wikidata's or VM's, make every note of the group say
    "Disputed" and name the others, each once. */
export function positionTags(e, type, { labelOf = () => null, read = POSITION_READ, vm = null, vmNote = '', offList = null } = {}) {
  if (!POSITION_TYPES.has(type)) return [];
  const all = alignments(e, labelOf, offList).filter(s => s.bucket);
  if (!all.length) return [];
  const { current: list, earlier } = currentAndEarlier(all);
  const byValue = new Map();
  for (const s of list) (byValue.get(s.value) || byValue.set(s.value, []).get(s.value)).push(s);
  const placed = [...new Set([...list.map(s => s.bucket).filter(Boolean), ...(vm ? [vm] : [])])];
  const at = placed.map(p => POSITIONS.indexOf(p)).filter(i => i >= 0);
  const disputed = at.length > 1 && Math.max(...at) - Math.min(...at) > 1;
  const sayOf = value => [...(byValue.get(value) || []).map(s => `Wikidata: ${s.label}`), ...(vm === value ? ['VM: ' + vm] : [])];
  const out = [];
  const values = [...byValue.keys(), ...(vm && !byValue.has(vm) ? [vm] : [])];
  for (const value of values) {
    const wd = byValue.get(value);
    const others = disputed && POSITIONS.includes(value) ? [...new Set(placed.filter(p => p !== value).flatMap(sayOf))] : [];
    const base = [vm === value ? vmNote : '', wd ? wikidataNote(wd, read, earlier) : ''].filter(Boolean).join('. Also ');
    out.push([`${POSITION_GROUP}:${value}`, others.length ? `Disputed (also ${others.join('; ')}). ${base}` : base]);
  }
  return out;
}

/** The statements filed under none of the five (big tent, syncretic politics, radical left …), shown beside the
    positions and never as one: [[the source's word, its note]], one per value, on the five types only. */
export function unfiledAlignments(e, type, { labelOf = () => null, read = POSITION_READ } = {}) {
  if (!POSITION_TYPES.has(type)) return [];
  const by = new Map();
  for (const s of alignments(e, labelOf).filter(x => !x.bucket)) (by.get(s.label) || by.set(s.label, []).get(s.label)).push(s);
  return [...by].map(([label, list]) => [label, wikidataNote(list, read)]);
}

/** ParlGov's score as the page shows it, with the years of the surveys behind it (its codebook, "Party positions":
    Castles/Mair 1983, Huber/Inglehart 1995, Benoit/Laver 2006, CHES 1999, 2002 and 2006): "6.9 of 10: the mean of
    expert surveys from 1983 to 2006 (ParlGov, release 2024)". Until 5 December 2026 it read "6.9 of 10, ParlGov 2024",
    a score for 2024 to a reader, while 2024 is only the release (the second readers). */
export const PARLGOV_SOURCE = 'ParlGov, release 2024 (Döring and Manow, Harvard Dataverse, DOI 10.7910/DVN/2VZ5ZC), CC0 1.0';
export const parlgovText = v => `${(Math.round(v * 10) / 10).toFixed(1)} of 10: the mean of expert surveys from 1983 to 2006 (ParlGov, release 2024)`;
