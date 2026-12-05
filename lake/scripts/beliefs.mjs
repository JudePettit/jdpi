// What an entry believes, who founded it, what it branches from and who influenced it, read from Wikidata (stage IP-0 of
// VM-IDEOLOGY-PATTERNS-ASSESSMENT.md, built 4 December 2026 with the religions of VM's canon list, canon.mjs). The
// assessment names six properties; build.mjs reads them for persons, parties and ideas (and the churches, which the lake
// types as organisations) through the rules below, and tests/master-index.test.mjs holds them to the cases read from
// Wikidata that day:
//   P140  religion or worldview   a "Religion or worldview" relation, with its years where Wikidata dates it
//                                 (Muhammad: Hanif 570–610, Islam 610–632), and a tag for each one not ended (since
//                                 5 December 2026: Disraeli, Judaism until 1817, is no Judaism tag; the relation keeps
//                                 it with its years; one that ends in the year of death was held to the end, and stays); never for a living person (the assessment's rule 7: a living
//                                 person gets only public-role statements; a religion is not one)
//   P112  founded by              a "Founded by" tag and relation on a party, an idea or a church (Islam: Muhammad;
//                                 the CPSU: Lenin), as Wikidata records it
//   P737  influenced by           an "Influenced by" tag on a person or an idea (the relation was read already)
//   P279  subclass of, with P361 part of: a "Branch of" tag on an idea or a religion for each entry of the canon list it
//                                 reaches walking up by Wikidata ID (Protestantism, Western Christianity, Christianity),
//                                 P361 only from a religion of the canon list (P361 is noisier: tanning is "part of"
//                                 Islam on Wikidata), never P461 "opposite of" and never by a word in a label, so
//                                 anti-communism is never a branch of communism
//   P1317 floruit                 a fact "Active", and the century tag where no birth, date, start or founding gives one,
//                                 only inside a known life (Mill's floruit 1900, after his death in 1873, is left out)
//   P102  member of political party, with its start (P580) and end (P582): the years beside the party (Stalin: the CPSU,
//                                 1912–1953); a membership with no years stays undated, never lifelong
// Each tag says where it comes from (the record's `tn`, which the page shows beside it): the property, the years where
// Wikidata gives them, and whether the statement has a reference beyond an import from a Wikimedia project ("no
// reference there, so unverified"; most P737 and P140 statements have none).
import { wikidataDate, bestClaim } from './dates.mjs';

export const BELIEF_PROPS = { P140: 'religion or worldview', P112: 'founded by', P737: 'influenced by', P279: 'subclass of', P361: 'part of', P102: 'member of political party', P1317: 'floruit' };
export const BELIEF_GROUPS = { P140: 'Religion or worldview', P112: 'Founded by', P737: 'Influenced by' };
export const BRANCH_GROUP = 'Branch of';
// The properties each type is read for (an organisation: a church; the other organisations rarely carry them).
export const BELIEFS_BY_TYPE = { person: ['P140', 'P737'], party: ['P140', 'P112'], idea: ['P112', 'P737'], organisation: ['P140', 'P112'] };
// A reference that only says where a bot copied the statement from (imported from a Wikimedia project, its URL, the
// day retrieved) is no source: the statement counts as unreferenced (the assessment's rule 8).
const IMPORT_ONLY = new Set(['P143', 'P4656', 'P813']);
const live = list => (list || []).filter(c => c && c.rank !== 'deprecated');
const idOf = c => c.mainsnak?.datavalue?.value?.id || null;
export const values = (e, p) => [...new Set(live(e?.claims?.[p]).map(idOf).filter(Boolean))];
export const referenced = c => (c?.references || []).some(r => Object.keys(r.snaks || {}).some(p => !IMPORT_ONLY.has(p)));

const yearOf = time => { const m = /^([+-]?)(\d+)-/.exec(String(time || '')); if (!m) return null; const y = +m[2]; return m[1] === '-' ? -y : y; };
const yearText = y => (y < 0 ? `${-y} BC` : String(y));
// The years of a statement from its start (P580) and end (P582) qualifiers: "1912–1953", "from 1920", "until 610".
export function spanOf(c) {
  const a = yearOf(c?.qualifiers?.P580?.[0]?.datavalue?.value?.time), b = yearOf(c?.qualifiers?.P582?.[0]?.datavalue?.value?.time);
  return a !== null && b !== null ? `${yearText(a)}–${yearText(b)}` : a !== null ? `from ${yearText(a)}` : b !== null ? `until ${yearText(b)}` : '';
}
// Whether every statement of a value has ended (an end, P582, on each) before `lifeEnd`, the year the person died or the
// body was dissolved, where Wikidata gives one: a religion or worldview held no longer. One that Wikidata ends in the year
// of death was held to the end, not left (Muhammad: Islam, 610–632; Masaryk: the Evangelical Church of Czech Brethren,
// 1918–1937; the lake of 4 December 2026).
export const ended = (claims, lifeEnd = null) => claims.length > 0 && claims.every(c => { const y = yearOf(c?.qualifiers?.P582?.[0]?.datavalue?.value?.time); return y !== null && (lifeEnd === null || y < lifeEnd); });
// The year an entity's life ended: its death (P570) or its dissolution (P576), the best statement's, or null.
export const lifeEndOf = e => { for (const p of ['P570', 'P576']) { const d = wikidataDate(bestClaim(e?.claims?.[p])); if (d) { const y = parseInt(d.v, 10); if (!Number.isNaN(y)) return y; } } return null; }; // d.v: "0632-06-08", "-0322" (BC)
// Each value's years, every dated statement of it in order ("1912–1920, 1925–1953").
export function spans(e, p) {
  const out = new Map();
  for (const c of live(e?.claims?.[p])) { const v = idOf(c), s = spanOf(c); if (v && s) out.set(v, out.has(v) ? `${out.get(v)}, ${s}` : s); }
  return out;
}

// A person counts as living unless Wikidata gives a death (a date or an unknown value) or a birth before 1906.
export function living(e) {
  if (live(e?.claims?.P570).length) return false;
  const b = wikidataDate(bestClaim(e?.claims?.P569));
  return !(b && parseInt(b.v, 10) < 1906);
}

// Where a tag comes from: the property, its years, and whether Wikidata gives it a reference.
export function sourceNote(p, claims, { span = '', unknown = '' } = {}) {
  const ref = claims.some(referenced);
  return `Wikidata, ${BELIEF_PROPS[p]} (${p})${span ? `, ${span}` : ''}: ${ref ? 'referenced there' : 'no reference there, so unverified'}${unknown}`;
}

// The tags P140, P112 and P737 give an entry of this type: [[tag, note]]. `labelOf(q)` is the value's name, or null.
export function beliefTags(e, type, labelOf) {
  const out = [], lifeEnd = lifeEndOf(e);
  for (const p of BELIEFS_BY_TYPE[type] || []) {
    if (p === 'P140' && type === 'person' && living(e)) continue;
    const claims = live(e?.claims?.[p]);
    const some = claims.filter(c => c.mainsnak?.snaktype === 'somevalue');
    const unknown = p === 'P140' && some.length ? (some.some(c => c.rank === 'preferred') ? '; Wikidata’s preferred statement is an unknown value' : '; Wikidata also gives an unknown value') : '';
    for (const v of values(e, p).slice(0, 15)) {
      const l = labelOf(v);
      if (!l || /^Q\d+$/.test(l)) continue;
      const of = claims.filter(c => idOf(c) === v);
      // A religion the person left is no tag: the facet would count Disraeli (Judaism until 1817) among Jews. It stays
      // in the relation, with its years (build.mjs DATED_REL; the second readers of 5 December 2026).
      if (p === 'P140' && ended(of, lifeEnd)) continue;
      out.push([`${BELIEF_GROUPS[p]}:${l.replace(/^./, ch => ch.toUpperCase())}`, sourceNote(p, of, { span: p === 'P140' ? of.map(spanOf).filter(Boolean).join(', ') : '', unknown })]);
    }
  }
  return out;
}

// The entries an idea or a religion reaches walking up P279 (and P361, where `p361`) by Wikidata ID, through the
// entities `entityOf` holds, as far as `maxDepth`: [[q, the property of the first step]] for each `isTarget(q)`. A
// class the lake does not hold ends the walk there. P461 ("opposite of") is never walked.
export function branchesOf(q, entityOf, { isTarget = () => true, p361 = false, maxDepth = 8 } = {}) {
  const out = [], seen = new Set([q]);
  let frontier = [[q, null]];
  for (let d = 0; d < maxDepth && frontier.length; d++) {
    const next = [];
    for (const [x, via0] of frontier) {
      const e = entityOf(x);
      if (!e) continue;
      for (const p of p361 ? ['P279', 'P361'] : ['P279']) for (const y of values(e, p)) {
        if (seen.has(y)) continue;
        seen.add(y);
        const via = via0 || p;
        if (isTarget(y)) out.push([y, via]);
        next.push([y, via]);
      }
    }
    frontier = next;
  }
  return out;
}
// Whether `q` is `x` or one of its branches, by Wikidata ID alone.
export const inFamily = (q, x, entityOf, { p361 = false } = {}) => q === x || branchesOf(q, entityOf, { isTarget: y => y === x, p361 }).some(([y]) => y === x);
// The values of `p` an entry holds now: each with a statement that has no end (Disraeli's Judaism, until 1817, is not one).
export const heldValues = (e, p) => values(e, p).filter(v => !ended(live(e?.claims?.[p]).filter(c => idOf(c) === v), lifeEndOf(e)));
// Whether an entry holds belief `x`: a value of its religion (P140) or ideology (P1142) that it holds now (heldValues,
// since 5 December 2026, as beliefTags) and that is x or one of its branches.
export const holds = (e, x, entityOf, props = ['P140', 'P1142']) => props.some(p => heldValues(e, p).some(v => inFamily(v, x, entityOf)));
// The "Branch of" tags of an idea or a religion: each target it reaches, with the walk's first step as its source.
export function branchTags(q, entityOf, labelOf, { isTarget, p361 = false }) {
  return branchesOf(q, entityOf, { isTarget, p361 }).map(([y, via]) => [y, labelOf(y), via]).filter(([, l]) => l && !/^Q\d+$/.test(l))
    .map(([, l, via]) => [`${BRANCH_GROUP}:${l.replace(/^./, ch => ch.toUpperCase())}`, `Wikidata, ${BELIEF_PROPS[via]} (${via}), walked up by Wikidata ID`]);
}

// The floruit (P1317) claim to show, or null: none outside a known life (before a birth or after a death Wikidata dates).
export function floruitClaim(e) {
  const c = bestClaim(e?.claims?.P1317), f = wikidataDate(c);
  if (!f) return null;
  const y = parseInt(f.v, 10), b = wikidataDate(bestClaim(e.claims?.P569)), d = wikidataDate(bestClaim(e.claims?.P570));
  if ((b && y < parseInt(b.v, 10)) || (d && y > parseInt(d.v, 10))) return null;
  return c;
}
export const FLORUIT_NOTE = 'Wikidata, floruit (P1317): the years the person is known to have been active, no birth or other date being given';
