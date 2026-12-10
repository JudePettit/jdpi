// The names an entity's lake record keeps (build.mjs, record), in one place, so the Bibliotheca cast
// (bibliotheca/scripts/cast.mjs, lakeAliases) holds an item's names exactly as the next build will, and the tests check
// the rule itself (tests/bibliotheca-cast.test.mjs, tests/bibliotheca-data.test.mjs).

/** A Wikidata alias as the lake keeps it. A trailing comma, colon, semicolon or space goes ("Venice, " is Venice), and
    so does the full stop after a regnal number, I, V and X, after a name ("Alexander VI." is Alexander VI, "Leo X." Leo
    X): the tagger matches aliases as written, and a term is whole words. Any other full stop stays, since it is an
    abbreviation's or an initial's: Wikidata gives William Withering the botanist's "With.", the University of Oxford
    "Oxon.", the University of London "Lond.", Ramsay MacDonald "J. R. M.", and with the stop gone those would be the
    words "With", "Oxon", "Lond" and the initials "J. R. M", the first of which opens a sentence on nearly every page of
    every book on the Bibliotheca shelf (the monthly refresh re-tags them all against the new lake: 342 Withs). */
export const tidyAlias = s => String(s ?? '').replace(/[\s,;:]+$/, '').replace(/(\p{L}{2,}\s[IVX]+)\.$/u, '$1');

/** Shared alternative names that mislead, dropped from the entry that holds them as an alias (the canon review's F8,
    decided 4 December 2026 under the owner's word of 20 November, WR-22: scratchpad mi-block-decisions.json,
    aliasOverrides). The rule: another lake entry holds the same name, and the holder's own English Wikipedia article,
    read that day, does not give that bare name for it (or Wikipedia's article of exactly that title is the other
    entry's); a bare year is no name at all. Each row: the entry, the name, what a reader was misled about, and the day
    it was read. The drop applies to the names a record keeps (Wikidata's first six after the cut, and a canon item's
    reviewed names), any case, so no new name comes in by it; build.mjs and the Bibliotheca cast drop alike, and the
    build says when Wikidata no longer holds the name, so the row can go. */
export const ALIAS_DROP = [
  { q: 'Q37643', alias: 'Iraq War', why: 'the Gulf War of 1990–91: Wikipedia’s article "Iraq War" is the 2003–11 war (Q545449), so a search or a book’s "Iraq War" gave the earlier war; it keeps "First Iraq War" and "Gulf War I"', read: '2026-12-04' },
  { q: 'Q82664', alias: 'Gulf War', why: 'the Iran–Iraq War: its English Wikipedia article does not give the name, and the article titled Gulf War is the 1990–91 war (Q37643); it keeps "Iraq-Iran War"', read: '2026-12-04' },
  { q: 'Q7876201', alias: 'libertarianism', why: 'civil libertarianism: its article names it "civil libertarianism or cultural libertarianism", never bare libertarianism, whose article is Q178598’s', read: '2026-12-04' },
  { q: 'Q6991797', alias: 'new democracy', why: 'neonationalism: a search for New Democracy gave a kind of nationalism beside the two parties of that name (Q223153, Q16932904); its article names New Democracy only as a Greek party', read: '2026-12-04' },
  { q: 'Q108659011', alias: 'democracy', why: 'pro-democracy: it has no English Wikipedia article, and the article Democracy is Q7174’s', read: '2026-12-04' },
  { q: 'Q136289912', alias: 'Sudan', why: 'Sudan Gurung, a Nepalese politician: his article gives his name only in full, and Sudan is the country (Q1049)', read: '2026-12-04' },
  { q: 'Q237', alias: 'Papal State', why: 'Vatican City, founded in 1929: the Papal States (Q170174) ended in 1870, and its article speaks of them only as history before it', read: '2026-12-04' },
  { q: 'Q4260079', alias: 'Operation Storm', why: 'Operation Pokpoong of 1950: its article (Operation Pokpung) does not give the name, which is the Croatian operation of 1995 (Q769377)', read: '2026-12-04' },
  { q: 'Q85790932', alias: '1965', why: 'Operation Henderson Hill: a bare year is no name, and three operations of the Vietnam War held it', read: '2026-12-04' },
  { q: 'Q55138224', alias: '1965', why: 'Operation Macon: a bare year is no name, and three operations of the Vietnam War held it', read: '2026-12-04' },
  { q: 'Q3553285', alias: '1965', why: 'Operation Niagara: a bare year is no name, and three operations of the Vietnam War held it', read: '2026-12-04' },
  { q: 'Q3289301', alias: 'Honduran general election, 2005', why: 'the 2009 Honduran general election: the name is the 2005 election’s (Q1839545)', read: '2026-12-04' },
  { q: 'Q1396131', alias: 'el pepe', why: 'Wilbur Wright: his article gives no such name, and Emilio Portes Gil (Q380982) held it too', read: '2026-12-04' },
  { q: 'Q380982', alias: 'el pepe', why: 'Emilio Portes Gil: his English article gives no such name either, and no source read gives it', read: '2026-12-04' },
  { q: 'Q524272', alias: 'Operation R', why: 'the South-East Asian theatre of World War II: the Battle of Rabaul’s article (Q1572785) says it was "also known by the Japanese as Operation R", and the theatre’s article does not give the name', read: '2026-12-04' },
  { q: 'Q16000109', alias: 'Kingdom of Israel', why: 'the Herodian kingdom of Judea: its article does not give the name, which is the United Kingdom of Israel’s (Q3185305)', read: '2026-12-04' },
  { q: 'Q2002064', alias: 'STrategic Arms Reduction Treaty', why: 'New START of 2010: the name is START I’s (Q931492); its article names it the New Strategic Arms Reduction Treaty, which it keeps', read: '2026-12-04' },
];
const fold = s => String(s).toLowerCase();
const DROP = new Map();
for (const { q, alias } of ALIAS_DROP) (DROP.get(q) || DROP.set(q, new Set()).get(q)).add(fold(alias));
/** Whether the entry `q` drops the name `name` (ALIAS_DROP, any case). */
export const dropsAlias = (q, name) => !!q && !!DROP.get(q)?.has(fold(name));

/** The aliases a record keeps: Wikidata's first six (English), tidied, less the label and repeats; then the names a
    module's own text uses (a mention's `aliases`: a book's "Duke Valentino" for Cesare Borgia), so the Bibliotheca
    tagger finds the entity in the book. An item of VM's canon list (canon.mjs) keeps its reviewed names instead of
    Wikidata's (`canon`, its `aliases`): each was read against every Wikidata alias, and one left out is left out
    because a book would read it as something else (canon.mjs, the note on `aliases`). With the entry's QID (`q`), a
    name ALIAS_DROP takes from it goes from Wikidata's six and the reviewed names (not from a book's own names). */
export function recordAliases(wikidata = [], label = null, own = [], canon = null, q = null) {
  const kept = a => a && a !== label && !dropsAlias(q, a);
  if (Array.isArray(canon)) return recordAliases([], label, [...canon.map(tidyAlias).filter(kept), ...own]);
  const wd = [...new Set(wikidata.slice(0, 6).map(tidyAlias).filter(kept))];
  return [...wd, ...[...new Set(own)].filter(a => a && a !== label && !wd.includes(a))];
}

/** Wikidata's multilingual ("mul") aliases the record keeps (the small points of 4 December 2026, C17): a name the
    committed record holds that Wikidata now gives only as a mul alias, in Latin script, is kept, so an entry does not
    lose an English name when Wikidata moves it to mul (Carl Linnaeus's six, "The Origin of Species"). No other mul
    alias is read: every new name is a new term to the Bibliotheca tagger, and mul aliases carry other languages' names
    and scripts (Max Weber's "Maks Veber", Cyrillic and Chinese ones). */
export const LATIN = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]+$/u;
export function mulKept(en = [], mul = [], committed = []) {
  const enSet = new Set(en), mulSet = new Set(mul);
  return [...new Set(committed)].filter(a => a && mulSet.has(a) && !enSet.has(a) && LATIN.test(a));
}

// English aliases Wikidata holds vandalised (build.mjs, record; and the Bibliotheca cast, cast.mjs lakeAliases, so the two
// cannot drift: the second readers of 5 December 2026): the record keeps the names given here instead of Wikidata's first six, as
// a canon item keeps its reviewed names (aliases.mjs recordAliases). Each list is the one the lake held before the
// build that met the damage (3 December 2026 for the first two, 10 December 2026 for Cyrus and Cortés), with the day Wikidata was read. An entry leaves the list once Wikidata's English
// aliases are right again.
export const ALIAS_OVERRIDES = [
  { q: 'Q18071930', names: ['Siege of Kobani', 'Siege of Kobane', 'Battle of Kobanê', 'Battle of Kobani', 'Battle of Kobane'], why: 'the Siege of Kobanî: its first English aliases are "Siege of Ken alarabi" and "Siege of en alarab Battle of Kobanê", and "Siege of Kobani", "Siege of Kobane" and "Battle of Kobanê" are gone (its English label is damaged too: LABEL_OVERRIDES)', read: '2026-12-03' },
  { q: 'Q834456', names: ['SARS outbreak'], why: 'the 2002–2004 SARS outbreak: its first English alias is a sentence, not a name ("SARS2outbreak contagios a España en 2002 dejando 80.000 muertos."), and its second "Consalud"; "SARS outbreak" is gone', read: '2026-12-03' },
  { q: 'Q8423', names: ['King of Persia Kyros', 'Cyrus II the Elder', 'King Cyrus', 'King of Persia Cyrus II', 'Kabir Kurushi', 'King of Persia Siroe'], why: 'Cyrus the Great: every English alias is in Thai script (fourteen of them, the first three the Thai for "King of Persia Kyros", "Cyrus II the Elder" and "King Cyrus"), so the Peloponnesian War’s "King Cyrus" lost its entry; the list is the one the lake held before the build of 10 December 2026', read: '2026-12-10' },
  { q: 'Q7326', names: ['Hernando Corteés Valle de Oaxaca', 'Hernan Cortes', 'Hernán, marqués del Valle de Oaxaca Cortés', 'Hernando Corteés, marqueés del Valle de Oaxaca', 'Hernando Cortees Valle de Oaxaca', 'Fernando Cortees'], why: 'Hernán Cortés: his fifth English alias has a greeting added to it ("Hernando Cortees Valle de Oaxaca hola. cómo estás"); the list is the one the lake held before the build of 10 December 2026', read: '2026-12-10' },
];
export const ALIAS_OVERRIDE = new Map(ALIAS_OVERRIDES.map(({ q, names }) => [q, names]));
