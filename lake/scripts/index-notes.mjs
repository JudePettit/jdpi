// The notes index.json carries beside a tag (build.mjs, index.json `notes`), which the Explorer shows in a row's chip
// (its short note, to the first comma, and the chip's title) and in a filter's heading (encyclopedia/index.html
// headingNote). The entry page reads each note in full from the entity shards (`tn`).
//
// The Master Index entries block of 4 December 2026 gave notes that differ on each entry (a party membership's years,
// a religion's years, a political alignment's word, years and reference), and index.json, which every visit to the
// Master Index loads, grew from 129 note texts (26 KB) to 1,226 (246 KB): the list took about a quarter longer to show
// (the second readers of 5 December 2026). So index.json carries such a note condensed: what the chip and the heading
// need, the same for every entry it fits, with the rest left to the entry page.

const P1387 = 'political alignment (P1387)';
const VM_MARK = 'VM’s own placement';
// "Wikidata, member of political party (P102), 1912–1953" and "Wikidata, religion or worldview (P140), 610–632: referenced
// there": the source and the property, then years (a digit in them), then what follows the colon.
const DATED = /^(Wikidata, [a-z ]+ \(P\d+\)), ([^:]*\d[^:]*)(:.*)?$/;

/** The note as index.json carries it: a political alignment's note cut to its first words (the chip's short note) and
    the source, a party's or a religion's years taken out; any other note as it is. */
export function indexNote(text) {
  const t = String(text);
  if (t.includes(P1387)) {
    if (t.startsWith(VM_MARK)) return `${VM_MARK}, beside Wikidata’s ${P1387}; each note in full on the entry`;
    return `${t.slice(0, t.indexOf(`, ${P1387}`))}, ${P1387}; its years, reference and the day read on the entry`;
  }
  const m = DATED.exec(t);
  if (m) return `${m[1]}${m[3] || ''}; the years on the entry`;
  return t;
}
