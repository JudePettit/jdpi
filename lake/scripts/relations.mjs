// "See also" between two lake entries, kept by hand (the owner's decision of 10 December 2026, WR-35), in the manner of
// ALIAS_DROP (aliases.mjs): the rule stated here, each row sourced and dated.
//
// The rule: a "See also" between two lake entries is made by hand only where a named source, read that day, relates
// the two, and Wikidata states no relation between them that the lake already shows (a Wikidata relation the lake
// shows is a Facts row of its own and needs no row here). Nothing is inferred: no row from a shared tag, a shared
// Ideology or a word in a label.
//
// One row per pair; the inverse is derived. A row's entry `q` shows "See also" its `target`, citing `source`: an
// article, of `q`'s own subject, that names the target. The target shows "See also" `q`, citing `back.source`: an
// article, of the target's own subject, that names `q`. So each direction cites the source that names the other entry.
// A row whose one source relates both may leave `back` out, and both directions cite that source. `why` (and
// `back.why`) quote the words the relation rests on, from the revision the URL holds; `read` is the day it was read.
//
// The build (build.mjs, applySeeAlso below) puts the rows on the records it is about to write, in a full build and in
// --only alike, made again from this table every time: rel['See also'] holds [other QID, other label], the form every
// relation has, and relSrc['See also'] beside it holds [other QID, source title, source URL, day read], which the Master
// Index page shows beside the link (encyclopedia/index.html). A row whose entry the lake does not hold is named on the
// console and skipped; no entry is made for it. The pass adds no relation the build's "kept as someone's related entry"
// rule reads (PAGE_RELATIONS), so it neither keeps nor drops an entry.
export const SEE_ALSO = [
  {
    q: 'Q171990', target: 'Q729119',
    source: { title: 'Laissez-faire', url: 'https://en.wikipedia.org/w/index.php?title=Laissez-faire&oldid=1385566308', revision: 1385566308, read: '2026-12-10' },
    why: 'English Wikipedia, "Laissez-faire" (revision 1385566308 of 13 November 2026), says of liberism, "a term for the economic doctrine of laissez-faire capitalism", that "it is synonymous with economic liberalism"',
    back: {
      source: { title: 'Economic liberalism', url: 'https://en.wikipedia.org/w/index.php?title=Economic_liberalism&oldid=1388126769', revision: 1388126769, read: '2026-12-10' },
      why: 'English Wikipedia, "Economic liberalism" (revision 1388126769 of 26 November 2026), quotes Donohue: "[A]t the center of classical liberal theory [in Europe] was the idea of laissez-faire"',
    },
    // Wikidata, read 10 December 2026: laissez-faire (Q171990) is a subclass of capitalism, economic policy and
    // parenting style; economic liberalism (Q729119) of liberalism; neither statement names the other.
    wikidata: 'no relation between Q171990 and Q729119 (read 2026-12-10)',
  },
];

const KEY = 'See also';

/** The pairs as each entry shows them: [{ q, other, source }] (both directions of every row). */
export function seeAlsoPairs(rows = SEE_ALSO) {
  return rows.flatMap(r => [{ q: r.q, other: r.target, source: r.source }, { q: r.target, other: r.q, source: r.back?.source || r.source }]);
}

/** Puts the table's "See also" on `records` (Map qid → record, as the build is about to write them), made again from
    the table: any "See also" a record carries already (a committed record kept by --only) goes first. Returns
    { on: entries given a See also, skipped: rows not applied, each with its reason }. */
export function applySeeAlso(records, rows = SEE_ALSO) {
  for (const r of records.values()) {
    if (r.rel && KEY in r.rel) delete r.rel[KEY];
    if (r.relSrc) { delete r.relSrc[KEY]; if (!Object.keys(r.relSrc).length) delete r.relSrc; }
  }
  const on = new Set(), skipped = [];
  for (const row of rows) {
    const missing = [row.q, row.target].filter(q => !records.has(q));
    if (missing.length) { skipped.push(`${row.q} and ${row.target}: the lake holds no entry for ${missing.join(' or ')}`); continue; }
    for (const { q, other, source } of seeAlsoPairs([row])) {
      const r = records.get(q), o = records.get(other);
      r.rel ||= {};
      const list = r.rel[KEY] || (r.rel[KEY] = []);
      if (list.some(([x]) => x === other)) continue;
      list.push([other, o.label]);
      r.relSrc ||= {};
      (r.relSrc[KEY] ||= []).push([other, source.title, source.url, source.read]);
      on.add(q);
    }
  }
  return { on: [...on], skipped };
}
