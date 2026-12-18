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

// "Broader idea" between two ideas, kept in the same way (the IDEAS build of 17 December 2026): one row per pair, an idea
// `q` and the idea it is a kind or a part of, `broader`. Each row names the source that says so, read that day: the
// title, the address of the revision read, the day, and in `why` the words of it that say so. Wikidata's own "subclass
// of" (P279) and "part of" (P361) statements are a source where they were read and are sensible for the two ideas (not
// every one is: a school of thought is not a kind of "concept", nor usury a kind of price gouging); nothing is inferred
// from a label, a shared tag or a chain of statements.
//
// The entry `q` shows "Broader idea" `broader`; the broader idea's entry shows "Narrower ideas" `q`; both cite the row's
// source. The build puts them on the records it writes after the See also pass (applyBroader below), made again from
// this table every time, in the same form: rel[key] holds [other QID, other label] and relSrc[key] beside it [other QID,
// source title, source URL, day read]. A row whose entry the lake does not hold is named on the console and skipped. The
// pass adds no relation the build's "kept as someone's related entry" rule reads (PAGE_RELATIONS), so it neither keeps
// nor drops an entry.
export const BROADER = [
  // Read on 17 December 2026 and left out, the statement not being sensible for the two ideas:
  //   law of Moses (Q837443) part of New Testament (Q18813): the law of Moses is the Torah’s, not a part of the New Testament.
  //   tax (Q8161) subclass of tribute (Q748289): a tax is not a kind of tribute.
  //   money (Q1368) subclass of legal tender (Q1643989): money is not a kind of legal tender (legal tender is a kind of money).
  //   citizenship (Q42138) part of State (polity) (Q7275): citizenship is a status within a state, not a part of the state as an idea.
  //   persecution (Q851824) subclass of violence (Q124490): persecution need not be violence.
  //   despotism (Q179352) subclass of monarchy (Q7269): despotism is absolute rule, by one or not, and not a kind of monarchy as such.
  //   confederation (Q170156) part of international law (Q4394526): a confederation is a union of states, not a part of international law.
  //   majority rule (Q27636) subclass of democracy (Q7174): majority rule is a rule of decision, not a kind of democracy.
  //   idolatry (Q840665) part of polytheism (Q9163): idolatry is not a part of polytheism.
  //   logos (Q180832) subclass of logic (Q8078): the Logos of the books is the Word of the theologians and the philosophers, not a kind of logic.
  //   indulgence (Q44777) part of canon law (Q188462): an indulgence is a remission of punishment, which canon law governs, not a part of canon law.
  //   struggle for existence (Q3510630) subclass of natural selection (Q43478): the struggle for existence is what natural selection works through, not a kind of it.
  //   domestication (Q11395) subclass of evolution (Q1063): domestication is a practice of men, not a kind of evolution.
  //   exchange value (Q1935127) part of labor theory of value (Q584987): exchange value is a notion every theory of value treats, Böhm-Bawerk’s and Wieser’s as much as Marx’s, not a part of the labour theory.
  //   use value (Q1497178) part of labor theory of value (Q584987): use value likewise belongs to every theory of value, not to the labour theory alone (its row under utility stays).
  //   economic rent (Q264259) subclass of economic profit (Q26911): the books set rent, profit and wages side by side as three shares of income (Smith, Böhm-Bawerk); rent is not a kind of profit.
  //   aristocracy (Q123432) subclass of oligarchy (Q79751): the books set aristocracy, rule by the best, against oligarchy, rule by the rich few, as its corruption; it is not a kind of it.
  //   Circumcellions (Q395317) subclass of Donatism (Q203204): the Circumcellions were bands of men, Donatist partisans, not a kind of the doctrine; the entry is typed a topic.
  //   sexual selection (Q206913) subclass of natural selection (Q43478): Darwin sets sexual selection beside natural selection as a second, less rigorous agency, not as a kind of it.
  { q: 'Q1888807', broader: 'Q729119', source: { title: 'Manchester liberalism (Q1888807)', url: 'https://www.wikidata.org/w/index.php?title=Q1888807&oldid=2560780941', revision: 2560780941, read: '2026-12-17' },
    why: 'Wikidata, "Manchester liberalism (Q1888807)" (revision 2560780941), states subclass of (P279): economic liberalism (Q729119)' },
  { q: 'Q1113011', broader: 'Q1671781', source: { title: 'fixed capital (Q1113011)', url: 'https://www.wikidata.org/w/index.php?title=Q1113011&oldid=2566029622', revision: 2566029622, read: '2026-12-17' },
    why: 'Wikidata, "fixed capital (Q1113011)" (revision 2566029622), states subclass of (P279): capital good (Q1671781)' },
  { q: 'Q1497178', broader: 'Q466707', source: { title: 'use value (Q1497178)', url: 'https://www.wikidata.org/w/index.php?title=Q1497178&oldid=2553222362', revision: 2553222362, read: '2026-12-17' },
    why: 'Wikidata, "use value (Q1497178)" (revision 2553222362), states subclass of (P279): utility (Q466707)' },
  { q: 'Q157188', broader: 'Q170924', source: { title: 'usury (Q157188)', url: 'https://www.wikidata.org/w/index.php?title=Q157188&oldid=2567796555', revision: 2567796555, read: '2026-12-17' },
    why: 'Wikidata, "usury (Q157188)" (revision 2567796555), states subclass of (P279): interest (Q170924)' },
  { q: 'Q156595', broader: 'Q4394526', source: { title: 'self-determination (Q156595)', url: 'https://www.wikidata.org/w/index.php?title=Q156595&oldid=2581609835', revision: 2581609835, read: '2026-12-17' },
    why: 'Wikidata, "self-determination (Q156595)" (revision 2581609835), states part of (P361): international law (Q4394526)' },
  { q: 'Q275038', broader: 'Q86757', source: { title: 'confiscation (Q275038)', url: 'https://www.wikidata.org/w/index.php?title=Q275038&oldid=2577244517', revision: 2577244517, read: '2026-12-17' },
    why: 'Wikidata, "confiscation (Q275038)" (revision 2577244517), states subclass of (P279): expropriation (Q86757)' },
  { q: 'Q43109', broader: 'Q171174', source: { title: 'referendum (Q43109)', url: 'https://www.wikidata.org/w/index.php?title=Q43109&oldid=2578089419', revision: 2578089419, read: '2026-12-17' },
    why: 'Wikidata, "referendum (Q43109)" (revision 2578089419), states subclass of (P279): direct democracy (Q171174)' },
  { q: 'Q178790', broader: 'Q49780', source: { title: 'labor union (Q178790)', url: 'https://www.wikidata.org/w/index.php?title=Q178790&oldid=2582437961', revision: 2582437961, read: '2026-12-17' },
    why: 'Wikidata, "labor union (Q178790)" (revision 2582437961), states part of (P361): trade unionism (Q49780)' },
  { q: 'Q250843', broader: 'Q200303', source: { title: 'primogeniture (Q250843)', url: 'https://www.wikidata.org/w/index.php?title=Q250843&oldid=2582220799', revision: 2582220799, read: '2026-12-17' },
    why: 'Wikidata, "primogeniture (Q250843)" (revision 2582220799), states subclass of (P279): inheritance (Q200303)' },
  { q: 'Q341744', broader: 'Q162314', source: { title: 'agrarian law (Q341744)', url: 'https://www.wikidata.org/w/index.php?title=Q341744&oldid=2522141735', revision: 2522141735, read: '2026-12-17' },
    why: 'Wikidata, "agrarian law (Q341744)" (revision 2522141735), states subclass of (P279): Roman law (Q162314)' },
  { q: 'Q188759', broader: 'Q7174', source: { title: 'representative democracy (Q188759)', url: 'https://www.wikidata.org/w/index.php?title=Q188759&oldid=2583097645', revision: 2583097645, read: '2026-12-17' },
    why: 'Wikidata, "representative democracy (Q188759)" (revision 2583097645), states subclass of (P279): democracy (Q7174)' },
  { q: 'Q285950', broader: 'Q42008', source: { title: 'popular sovereignty (Q285950)', url: 'https://www.wikidata.org/w/index.php?title=Q285950&oldid=2563306981', revision: 2563306981, read: '2026-12-17' },
    why: 'Wikidata, "popular sovereignty (Q285950)" (revision 2563306981), states subclass of (P279): sovereignty (Q42008)' },
  { q: 'Q319891', broader: 'Q185387', source: { title: 'universal suffrage (Q319891)', url: 'https://www.wikidata.org/w/index.php?title=Q319891&oldid=2561351037', revision: 2561351037, read: '2026-12-17' },
    why: 'Wikidata, "universal suffrage (Q319891)" (revision 2561351037), states subclass of (P279): active suffrage (Q185387)' },
  { q: 'Q22692', broader: 'Q8458', source: { title: 'freedom of speech (Q22692)', url: 'https://www.wikidata.org/w/index.php?title=Q22692&oldid=2578284901', revision: 2578284901, read: '2026-12-17' },
    why: 'Wikidata, "freedom of speech (Q22692)" (revision 2578284901), states subclass of (P279): human rights (Q8458)' },
  { q: 'Q844212', broader: 'Q268919', source: { title: 'mutualism (Q844212)', url: 'https://www.wikidata.org/w/index.php?title=Q844212&oldid=2583679567', revision: 2583679567, read: '2026-12-17' },
    why: 'Wikidata, "mutualism (Q844212)" (revision 2583679567), states subclass of (P279): market socialism (Q268919)' },
  { q: 'Q132781', broader: 'Q124490', source: { title: 'torture (Q132781)', url: 'https://www.wikidata.org/w/index.php?title=Q132781&oldid=2574144447', revision: 2574144447, read: '2026-12-17' },
    why: 'Wikidata, "torture (Q132781)" (revision 2574144447), states subclass of (P279): violence (Q124490)' },
  { q: 'Q39689', broader: 'Q269323', source: { title: 'alchemy (Q39689)', url: 'https://www.wikidata.org/w/index.php?title=Q39689&oldid=2583297636', revision: 2583297636, read: '2026-12-17' },
    why: 'Wikidata, "alchemy (Q39689)" (revision 2583297636), states part of (P361): natural philosophy (Q269323)' },
  { q: 'Q193203', broader: 'Q131133', source: { title: 'predestination (Q193203)', url: 'https://www.wikidata.org/w/index.php?title=Q193203&oldid=2581552469', revision: 2581552469, read: '2026-12-17' },
    why: 'Wikidata, "predestination (Q193203)" (revision 2581552469), states subclass of (P279): determinism (Q131133)' },
  { q: 'Q1454489', broader: 'Q380351', source: { title: 'manumission (Q1454489)', url: 'https://www.wikidata.org/w/index.php?title=Q1454489&oldid=2575086429', revision: 2575086429, read: '2026-12-17' },
    why: 'Wikidata, "manumission (Q1454489)" (revision 2575086429), states subclass of (P279): emancipation (Q380351)' },
  { q: 'Q183091', broader: 'Q5043', source: { title: 'monophysitism (Q183091)', url: 'https://www.wikidata.org/w/index.php?title=Q183091&oldid=2576255396', revision: 2576255396, read: '2026-12-17' },
    why: 'Wikidata, "monophysitism (Q183091)" (revision 2576255396), states subclass of (P279): Christianity (Q5043)' },
  { q: 'Q1276913', broader: 'Q5043', source: { title: 'Novatianism (Q1276913)', url: 'https://www.wikidata.org/w/index.php?title=Q1276913&oldid=2550745015', revision: 2550745015, read: '2026-12-17' },
    why: 'Wikidata, "Novatianism (Q1276913)" (revision 2550745015), states part of (P361): Christianity (Q5043)' },
  { q: 'Q35856', broader: 'Q5043', source: { title: 'baptism (Q35856)', url: 'https://www.wikidata.org/w/index.php?title=Q35856&oldid=2567743817', revision: 2567743817, read: '2026-12-17' },
    why: 'Wikidata, "baptism (Q35856)" (revision 2567743817), states part of (P361): Christianity (Q5043)' },
  { q: 'Q168414', broader: 'Q5043', source: { title: 'Nestorianism (Q168414)', url: 'https://www.wikidata.org/w/index.php?title=Q168414&oldid=2582008287', revision: 2582008287, read: '2026-12-17' },
    why: 'Wikidata, "Nestorianism (Q168414)" (revision 2582008287), states subclass of (P279): Christianity (Q5043)' },
  { q: 'Q207674', broader: 'Q160598', source: { title: 'Docetism (Q207674)', url: 'https://www.wikidata.org/w/index.php?title=Q207674&oldid=2578473486', revision: 2578473486, read: '2026-12-17' },
    why: 'Wikidata, "Docetism (Q207674)" (revision 2578473486), states subclass of (P279): heresy (Q160598)' },
  { q: 'Q4590543', broader: 'Q183091', source: { title: 'Eutychianism (Q4590543)', url: 'https://www.wikidata.org/w/index.php?title=Q4590543&oldid=2577375669', revision: 2577375669, read: '2026-12-17' },
    why: 'Wikidata, "Eutychianism (Q4590543)" (revision 2577375669), states subclass of (P279): monophysitism (Q183091)' },
  { q: 'Q214500', broader: 'Q1841', source: { title: 'transubstantiation (Q214500)', url: 'https://www.wikidata.org/w/index.php?title=Q214500&oldid=2574159160', revision: 2574159160, read: '2026-12-17' },
    why: 'Wikidata, "transubstantiation (Q214500)" (revision 2574159160), states part of (P361): Catholicism (Q1841)' },
  { q: 'Q75617', broader: 'Q52090', source: { title: 'petite bourgeoisie (Q75617)', url: 'https://www.wikidata.org/w/index.php?title=Q75617&oldid=2554204589', revision: 2554204589, read: '2026-12-17' },
    why: 'Wikidata, "petite bourgeoisie (Q75617)" (revision 2554204589), states part of (P361): bourgeoisie (Q52090)' },
  { q: 'Q15680550', broader: 'Q192386', source: { title: 'military theory (Q15680550)', url: 'https://www.wikidata.org/w/index.php?title=Q15680550&oldid=2549632168', revision: 2549632168, read: '2026-12-17' },
    why: 'Wikidata, "military theory (Q15680550)" (revision 2549632168), states subclass of (P279): military science (Q192386)' },
  { q: 'Q1985622', broader: 'Q219087', source: { title: 'defense (Q1985622)', url: 'https://www.wikidata.org/w/index.php?title=Q1985622&oldid=2557410358', revision: 2557410358, read: '2026-12-17' },
    why: 'Wikidata, "defense (Q1985622)" (revision 2557410358), states part of (P361): military strategy (Q219087)' },
  { q: 'Q1427134', broader: 'Q207645', source: { title: 'flanking maneuver (Q1427134)', url: 'https://www.wikidata.org/w/index.php?title=Q1427134&oldid=2489693293', revision: 2489693293, read: '2026-12-17' },
    why: 'Wikidata, "flanking maneuver (Q1427134)" (revision 2489693293), states subclass of (P279): military tactics (Q207645)' },
  { q: 'Q11639276', broader: 'Q207645', source: { title: 'pursuit (Q11639276)', url: 'https://www.wikidata.org/w/index.php?title=Q11639276&oldid=2582179073', revision: 2582179073, read: '2026-12-17' },
    why: 'Wikidata, "pursuit (Q11639276)" (revision 2582179073), states subclass of (P279): military tactics (Q207645)' },
  { q: 'Q188055', broader: 'Q273976', source: { title: 'siege (Q188055)', url: 'https://www.wikidata.org/w/index.php?title=Q188055&oldid=2572067621', revision: 2572067621, read: '2026-12-17' },
    why: 'Wikidata, "siege (Q188055)" (revision 2572067621), states subclass of (P279): blockade (Q273976)' },
  { q: 'Q1460770', broader: 'Q1063', source: { title: 'Transmutation of species (Q1460770)', url: 'https://www.wikidata.org/w/index.php?title=Q1460770&oldid=2429995840', revision: 2429995840, read: '2026-12-17' },
    why: 'Wikidata, "Transmutation of species (Q1460770)" (revision 2429995840), states subclass of (P279): evolution (Q1063)' },
  { q: 'Q43478', broader: 'Q1063', source: { title: 'natural selection (Q43478)', url: 'https://www.wikidata.org/w/index.php?title=Q43478&oldid=2577265603', revision: 2577265603, read: '2026-12-17' },
    why: 'Wikidata, "natural selection (Q43478)" (revision 2577265603), states part of (P361): evolution (Q1063)' },
  { q: 'Q602963', broader: 'Q49367', source: { title: 'glacial period (Q602963)', url: 'https://www.wikidata.org/w/index.php?title=Q602963&oldid=2556087524', revision: 2556087524, read: '2026-12-17' },
    why: 'Wikidata, "glacial period (Q602963)" (revision 2556087524), states part of (P361): ice age (Q49367)' },
  { q: 'Q13167784', broader: 'Q485680', source: { title: 'dimorphism (Q13167784)', url: 'https://www.wikidata.org/w/index.php?title=Q13167784&oldid=2385981315', revision: 2385981315, read: '2026-12-17' },
    why: 'Wikidata, "dimorphism (Q13167784)" (revision 2385981315), states subclass of (P279): polymorphism (Q485680)' },
  { q: 'Q2353993', broader: 'Q49780', source: { title: 'revolutionary syndicalism (Q2353993)', url: 'https://www.wikidata.org/w/index.php?title=Q2353993&oldid=2576714954', revision: 2576714954, read: '2026-12-17' },
    why: 'Wikidata, "revolutionary syndicalism (Q2353993)" (revision 2576714954), states subclass of (P279): trade unionism (Q49780)' },
  { q: 'Q49775', broader: 'Q49776', source: { title: 'general strike (Q49775)', url: 'https://www.wikidata.org/w/index.php?title=Q49775&oldid=2538813368', revision: 2538813368, read: '2026-12-17' },
    why: 'Wikidata, "general strike (Q49775)" (revision 2538813368), states subclass of (P279): strike (Q49776)' },
  { q: 'Q12827256', broader: 'Q9134', source: { title: 'myth (Q12827256)', url: 'https://www.wikidata.org/w/index.php?title=Q12827256&oldid=2582118227', revision: 2582118227, read: '2026-12-17' },
    why: 'Wikidata, "myth (Q12827256)" (revision 2582118227), states part of (P361): mythology (Q9134)' },
  { q: 'Q3059233', broader: 'Q79896', source: { title: 'judicial independence (Q3059233)', url: 'https://www.wikidata.org/w/index.php?title=Q3059233&oldid=2546149577', revision: 2546149577, read: '2026-12-17' },
    why: 'Wikidata, "judicial independence (Q3059233)" (revision 2546149577), states part of (P361): separation of powers (Q79896)' },
];

export const BROADER_KEY = 'Broader idea', NARROWER_KEY = 'Narrower ideas';

/** The pairs as each entry shows them: [{ q, other, key, source }] (both directions of every row). */
export function broaderPairs(rows = BROADER) {
  return rows.flatMap(r => [{ q: r.q, other: r.broader, key: BROADER_KEY, source: r.source }, { q: r.broader, other: r.q, key: NARROWER_KEY, source: r.source }]);
}

/** Puts the table's "Broader idea" and "Narrower ideas" on `records` (Map qid → record), made again from the table, as
    applySeeAlso does. Returns { on: entries given either, skipped: rows not applied, each with its reason }. */
export function applyBroader(records, rows = BROADER) {
  for (const r of records.values()) for (const key of [BROADER_KEY, NARROWER_KEY]) {
    if (r.rel && key in r.rel) delete r.rel[key];
    if (r.relSrc) { delete r.relSrc[key]; if (!Object.keys(r.relSrc).length) delete r.relSrc; }
  }
  const on = new Set(), skipped = [];
  for (const row of rows) {
    const missing = [row.q, row.broader].filter(q => !records.has(q));
    if (missing.length) { skipped.push(`${row.q} under ${row.broader}: the lake holds no entry for ${missing.join(' or ')}`); continue; }
    for (const { q, other, key, source } of broaderPairs([row])) {
      const r = records.get(q), o = records.get(other);
      r.rel ||= {};
      const list = r.rel[key] || (r.rel[key] = []);
      if (list.some(([x]) => x === other)) continue;
      list.push([other, o.label]);
      r.relSrc ||= {};
      (r.relSrc[key] ||= []).push([other, source.title, source.url, source.read]);
      on.add(q);
    }
  }
  return { on: [...on], skipped };
}
