// The names each book adopted: names another book's cast gave the lake, which the book was tagged with and read at its
// landing before the rule of 11 December 2026 (BI-18; tag-terms.mjs, the header's three sources), kept in this book
// alone. Written by bibliotheca/scripts/adopt.mjs from the books' committed terms (the migration of 11 December 2026:
// HEAD 824ee7aa), not by hand: { slug: { the lake's string: the QID it tags } }. The tagger (tag-terms.mjs bookLake) puts
// each name back on its entity in that book's lake, bringing the entity by that name alone where the book's lake
// lacks it, and a cast's run reads it too (cast.mjs lakeWithoutCast), so the name is not found again as the book's own.
// Each line says the entity, the casts the name or entity came from ("name": the entity is the lake's or this
// book's, the name another cast's; "entity": only other casts give the entity) and the times the book was tagged with
// it then. A name leaves the list when the book's own cast takes it, or a reader decides otherwise by a shelf decision.
export const ADOPTED = {
  "capital-and-interest": {
    "Adolf Wagner": "Q58845", // Adolph Wagner; name from positive-theory-of-capital; 1 term
    "Barbon": "Q1984850", // Nicholas Barbon; entity from karl-marx-and-the-close-of-his-system; 1 term
    "Berlin": "Q64", // Berlin; entity from decline-and-fall-3, karl-marx-and-the-close-of-his-system; 19 terms
    "Bologna": "Q1891", // Bologna; entity from decline-and-fall-3, the-prince; 2 terms
    "Claudius Salmasius": "Q605328", // Claudius Salmasius; entity from decline-and-fall-1, positive-theory-of-capital; 1 term
    "Crusoe": "Q12292447", // Robinson Crusoe; entity from natural-value; 3 terms
    "Das Kapital": "Q58784", // Capital: A Critique of Political Economy; entity from karl-marx-and-the-close-of-his-system; 5 terms
    "Edward Caird": "Q1247054", // Edward Caird; entity from positive-theory-of-capital; 1 term
    "Erlangen": "Q3126", // Erlangen; entity from positive-theory-of-capital; 2 terms
    "Europe": "Q46", // Europe; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 6 terms
    "Friedrich Kleinwächter": "Q90213", // Friedrich von Kleinwächter; entity from positive-theory-of-capital; 1 term
    "Genovesi": "Q602201", // Antonio Genovesi; entity from natural-value; 1 term
    "Innsbruck": "Q1735", // Innsbruck; entity from karl-marx-and-the-close-of-his-system, positive-theory-of-capital; 3 terms
    "James Bonar": "Q5581489", // James Bonar; entity from positive-theory-of-capital; 1 term
    "Jena": "Q3150", // Jena; entity from origin-of-money; 3 terms
    "Jevons": "Q312546", // William Stanley Jevons; name from natural-value; 18 terms
    "Kleinwächter": "Q90213", // Friedrich von Kleinwächter; entity from positive-theory-of-capital; 2 terms
    "Knies": "Q64265", // Karl Knies; entity from karl-marx-and-the-close-of-his-system; 48 terms
    "Lassalle": "Q75784", // Ferdinand Lassalle; name from communist-manifesto; 10 terms
    "Leipzig": "Q2079", // Leipzig; entity from natural-value; 9 terms
    "London": "Q84", // London; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 11 terms
    "M’Culloch": "Q1388348", // John Ramsay McCulloch; entity from positive-theory-of-capital; 31 terms
    "M’Leod": "Q1606691", // Henry Dunning Macleod; entity from positive-theory-of-capital; 4 terms
    "Mailand": "Q490", // Milan; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, positive-theory-of-capital; 1 term
    "Mangoldt": "Q90493", // Hans von Mangoldt; entity from positive-theory-of-capital; 2 terms
    "Mataja": "Q114707", // Viktor Mataja; entity from positive-theory-of-capital; 1 term
    "Mithoff": "Q12376824", // Theodor Mithoff; entity from positive-theory-of-capital; 1 term
    "Paisley": "Q211870", // Paisley; entity from positive-theory-of-capital; 1 term
    "Paris": "Q90", // Paris; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 22 terms
    "Quarterly Journal of Economics": "Q2066504", // Quarterly Journal of Economics; entity from positive-theory-of-capital; 1 term
    "Robinson Crusoe": "Q12292447", // Robinson Crusoe; entity from natural-value; 1 term
    "Rodbertus": "Q63695", // Johann Karl Rodbertus; name from karl-marx-and-the-close-of-his-system; 119 terms
    "Roscher": "Q62842", // Wilhelm Georg Friedrich Roscher; entity from origin-of-money; 31 terms
    "Rothschilds": "Q159386", // Rothschild family; entity from positive-theory-of-capital; 1 term
    "Salmasius": "Q605328", // Claudius Salmasius; entity from decline-and-fall-1, positive-theory-of-capital; 53 terms
    "Schaffle": "Q70650", // Albert Schäffle; entity from natural-value; 40 terms
    "Sismondi": "Q124073", // Jean Charles Léonard de Sismondi; entity from communist-manifesto, decline-and-fall-3; 11 terms
    "Stuttgart": "Q1022", // Stuttgart; entity from karl-marx-and-the-close-of-his-system; 5 terms
    "The Theory of Political Economy": "Q4455149", // The Theory of Political Economy; entity from natural-value; 1 term
    "The Wealth of Nations": "Q233562", // The Wealth of Nations; entity from natural-value; 5 terms
    "Thünen": "Q76787", // Johann Heinrich von Thünen; entity from natural-value; 37 terms
    "Tübingen": "Q3806", // Tübingen; entity from karl-marx-and-the-close-of-his-system; 7 terms
    "Turgot": "Q221303", // Anne Robert Jacques Turgot; entity from positive-theory-of-capital; 50 terms
    "Vienna": "Q1741", // Vienna; entity from decline-and-fall-1, natural-value; 7 terms
  },
  "communist-manifesto": {
    "Stuttgart": "Q1022", // Stuttgart; entity from karl-marx-and-the-close-of-his-system; 1 term
  },
  "decline-and-fall-1": {
    "Judea": "Q1003997", // Judaea; name from decline-and-fall-2; 1 term
    "Justin": "Q185117", // Justin Martyr; name from decline-and-fall-2; 11 terms
    "Porphyry": "Q203445", // Porphyry; entity from decline-and-fall-2; 4 terms
  },
  "decline-and-fall-4": {
    "Achilles": "Q41746", // Achilles; entity from decline-and-fall-2, decline-and-fall-3, the-prince; 6 terms
    "Africa": "Q15", // Africa; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 90 terms
    "Antoninus Caracalla": "Q1446", // Caracalla; entity from decline-and-fall-1, decline-and-fall-2, the-prince; 1 term
    "Asia": "Q48", // Asia; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 71 terms
    "Bologna": "Q1891", // Bologna; entity from decline-and-fall-3, the-prince; 1 term
    "Capua": "Q58477", // Capua; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 5 terms
    "Caracalla": "Q1446", // Caracalla; entity from decline-and-fall-1, decline-and-fall-2, the-prince; 5 terms
    "Commodus": "Q1434", // Commodus; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 4 terms
    "Elagabalus": "Q1762", // Elagabalus; entity from decline-and-fall-1, decline-and-fall-2, the-prince; 4 terms
    "Faenza": "Q52981", // Faenza; entity from the-prince; 4 terms
    "Ferrara": "Q13362", // Ferrara; entity from the-prince; 1 term
    "Genoa": "Q1449", // Genoa; entity from decline-and-fall-3, the-prince; 7 terms
    "Island of Sicily": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
    "Macrinus": "Q1752", // Macrinus; entity from decline-and-fall-1, the-prince; 1 term
    "Perugia": "Q3437", // Perugia; entity from the-prince; 2 terms
    "Ravenna": "Q13364", // Ravenna; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 63 terms
    "Rimini": "Q13369", // Rimini; entity from decline-and-fall-2, decline-and-fall-3, the-prince; 10 terms
    "Romagna": "Q244482", // Romagna; entity from the-prince; 1 term
    "Romulus": "Q2186", // Romulus; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 11 terms
    "Septimius Severus": "Q1442", // Septimius Severus; entity from decline-and-fall-1, the-prince; 1 term
    "Sicilia": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 2 terms
    "Sicily": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 58 terms
    "Sparta": "Q5690", // Sparta; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince, peloponnesian-war, wealth-of-nations-2; 3 terms
    "St. Paul": "Q9200", // Paul the Apostle; entity from decline-and-fall-1, decline-and-fall-3; 5 terms
    "Tuscany": "Q1273", // Tuscany; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 5 terms
    "Urbino": "Q2759", // Urbino; entity from the-prince; 3 terms
    "Xenophon": "Q129772", // Xenophon; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 12 terms
  },
  "decline-and-fall-5": {
    "Achilles": "Q41746", // Achilles; entity from decline-and-fall-2, decline-and-fall-3, the-prince; 6 terms
    "Africa": "Q15", // Africa; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 68 terms
    "African continent": "Q15", // Africa; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
    "Asia": "Q48", // Asia; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 81 terms
    "Bologna": "Q1891", // Bologna; entity from decline-and-fall-3, the-prince; 2 terms
    "Capua": "Q58477", // Capua; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 13 terms
    "Caracalla": "Q1446", // Caracalla; entity from decline-and-fall-1, decline-and-fall-2, the-prince; 1 term
    "Ferrara": "Q13362", // Ferrara; entity from the-prince; 1 term
    "Genoa": "Q1449", // Genoa; entity from decline-and-fall-3, the-prince; 4 terms
    "Island of Sicily": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
    "Lacedaemon": "Q5690", // Sparta; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince, peloponnesian-war, wealth-of-nations-2; 1 term
    "Moses": "Q9077", // Moses; entity from decline-and-fall-3, the-prince; 23 terms
    "Philopoemen": "Q366117", // Philopoemen; entity from the-prince; 1 term
    "Porphyry": "Q203445", // Porphyry; entity from decline-and-fall-2; 3 terms
    "Ravenna": "Q13364", // Ravenna; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 19 terms
    "Regno di Napoli": "Q173065", // Kingdom of Naples; entity from capital-and-interest, decline-and-fall-1, decline-and-fall-3, wealth-of-nations-2, natural-value, on-war, the-prince; 1 term
    "Rimini": "Q13369", // Rimini; entity from decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
    "Romagna": "Q244482", // Romagna; entity from the-prince; 1 term
    "Romulus": "Q2186", // Romulus; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 3 terms
    "Sicily": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 76 terms
    "Sienna": "Q2751", // Siena; entity from the-prince; 1 term
    "Sparta": "Q5690", // Sparta; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince, peloponnesian-war, wealth-of-nations-2; 3 terms
    "St. John the Baptist": "Q40662", // John the Baptist; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 2 terms
    "St. Paul": "Q9200", // Paul the Apostle; entity from decline-and-fall-1, decline-and-fall-3; 14 terms
    "Tuscany": "Q1273", // Tuscany; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 3 terms
    "Xenophon": "Q129772", // Xenophon; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 3 terms
  },
  "decline-and-fall-6": {
    "Africa": "Q15", // Africa; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 5 terms
    "Alexander the Sixth": "Q108316", // Alexander VI; entity from the-prince; 1 term
    "Antoninus Caracalla": "Q1446", // Caracalla; entity from decline-and-fall-1, decline-and-fall-2, the-prince; 1 term
    "Asia": "Q48", // Asia; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 94 terms
    "Bologna": "Q1891", // Bologna; entity from decline-and-fall-3, the-prince; 10 terms
    "Capua": "Q58477", // Capua; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 1 term
    "Charles VIII": "Q134452", // Charles VIII of France; entity from the-prince; 1 term
    "Colonna": "Q327202", // House of Colonna; entity from the-prince; 60 terms
    "Ferrara": "Q13362", // Ferrara; entity from the-prince; 22 terms
    "Genoa": "Q1449", // Genoa; entity from decline-and-fall-3, the-prince; 26 terms
    "John Hawkwood": "Q323446", // John Hawkwood; entity from the-prince; 1 term
    "Julius II": "Q80516", // Julius II; entity from the-prince; 1 term
    "Julius the Second": "Q80516", // Julius II; entity from the-prince; 2 terms
    "King David": "Q41370", // David; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 1 term
    "Moses": "Q9077", // Moses; entity from decline-and-fall-3, the-prince; 5 terms
    "Perugia": "Q3437", // Perugia; entity from the-prince; 3 terms
    "Ravenna": "Q13364", // Ravenna; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 7 terms
    "Rimini": "Q13369", // Rimini; entity from decline-and-fall-2, decline-and-fall-3, the-prince; 3 terms
    "Romagna": "Q244482", // Romagna; entity from the-prince; 2 terms
    "Romulus": "Q2186", // Romulus; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 2 terms
    "Sicilia": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
    "Sicily": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 21 terms
    "Sienna": "Q2751", // Siena; entity from the-prince; 4 terms
    "Sparta": "Q5690", // Sparta; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince, peloponnesian-war, wealth-of-nations-2; 4 terms
    "St. John the Baptist": "Q40662", // John the Baptist; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "St. Paul": "Q9200", // Paul the Apostle; entity from decline-and-fall-1, decline-and-fall-3; 7 terms
    "Theseus": "Q1320718", // Theseus; entity from the-prince; 1 term
    "Tuscany": "Q1273", // Tuscany; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 5 terms
    "Urbino": "Q2759", // Urbino; entity from the-prince; 2 terms
    "Xenophon": "Q129772", // Xenophon; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 6 terms
  },
  "natural-value": {
    "Capital and Interest": "Q4212911", // Capital and Interest; entity from karl-marx-and-the-close-of-his-system; 3 terms
    "Europe": "Q46", // Europe; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Innsbruck": "Q1735", // Innsbruck; entity from karl-marx-and-the-close-of-his-system, positive-theory-of-capital; 2 terms
    "Jena": "Q3150", // Jena; entity from origin-of-money; 1 term
    "Lassalle": "Q75784", // Ferdinand Lassalle; entity from capital-and-interest, communist-manifesto; 1 term
    "London": "Q84", // London; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Macmillan": "Q2108217", // Macmillan Publishers; entity from karl-marx-and-the-close-of-his-system; 2 terms
    "Paris": "Q90", // Paris; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Rodbertus": "Q63695", // Johann Karl Rodbertus; entity from capital-and-interest, karl-marx-and-the-close-of-his-system; 2 terms
    "William Smart": "Q8018517", // William Smart; entity from karl-marx-and-the-close-of-his-system; 1 term
  },
  "on-war": {
    "Africa": "Q15", // Africa; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
    "Alpine": "Q1286", // Alps; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, positive-theory-of-capital; 1 term
    "Alps": "Q1286", // Alps; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, positive-theory-of-capital; 12 terms
    "Alsace": "Q1142", // Alsace; entity from decline-and-fall-2, wealth-of-nations-2; 7 terms
    "Amsterdam": "Q727", // Amsterdam; entity from capital-and-interest; 3 terms
    "Asia": "Q48", // Asia; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 4 terms
    "Atlantic": "Q97", // Atlantic Ocean; entity from wealth-of-nations-2; 1 term
    "Berlin": "Q64", // Berlin; entity from decline-and-fall-3, karl-marx-and-the-close-of-his-system; 9 terms
    "Black Sea": "Q166", // Black Sea; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, peloponnesian-war, wealth-of-nations-1; 1 term
    "Brussels": "Q239", // Brussels; entity from communist-manifesto; 2 terms
    "Carthage": "Q2429397", // Ancient Carthage; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-2, wealth-of-nations-1; 1 term
    "Charles V": "Q32500", // Charles V, Holy Roman Emperor; entity from decline-and-fall-2, wealth-of-nations-1; 1 term
    "Charles VIII": "Q134452", // Charles VIII of France; entity from the-prince; 1 term
    "Charles XII": "Q52934", // Carl XII of Sweden; name from wealth-of-nations-2; 8 terms
    "Cologne": "Q365", // Cologne; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Cossacks": "Q47805", // Cossacks; entity from wealth-of-nations-2; 3 terms
    "Danube": "Q1653", // Danube; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 5 terms
    "David": "Q41370", // David; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 1 term
    "education": "Q2512021", // education; entity from wealth-of-nations-2; 7 terms
    "Europe": "Q46", // Europe; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 43 terms
    "Ferdinand the Catholic": "Q12860", // Ferdinand II of Aragon; entity from the-prince, wealth-of-nations-2; 1 term
    "Flanders": "Q157070", // County of Flanders; entity from decline-and-fall-2, wealth-of-nations-1; 5 terms
    "Genoa": "Q1449", // Genoa; entity from decline-and-fall-3, the-prince; 1 term
    "Haarlem": "Q9920", // Haarlem; entity from natural-value; 2 terms
    "Hannibal": "Q36456", // Hannibal; entity from decline-and-fall-1, decline-and-fall-3, wealth-of-nations-2; 5 terms
    "Holstein": "Q111224", // Holstein; entity from wealth-of-nations-2; 1 term
    "London": "Q84", // London; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Lorraine": "Q1137", // Lorraine; entity from wealth-of-nations-2; 8 terms
    "Louis XI": "Q8058", // Louis XI of France; entity from the-prince; 1 term
    "Louis XIV": "Q7742", // Louis XIV of France; name from capital-and-interest; 12 terms
    "Meuse": "Q41986", // Meuse; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 1 term
    "Munich": "Q1726", // Munich; entity from positive-theory-of-capital; 6 terms
    "Nimeguen": "Q47887", // Nijmegen; entity from wealth-of-nations-2; 2 terms
    "Paris": "Q90", // Paris; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 24 terms
    "Prague": "Q1085", // Prague; entity from natural-value; 11 terms
    "Provence": "Q101081", // Provence; entity from decline-and-fall-1, wealth-of-nations-2; 1 term
    "Pyrenees": "Q12431", // Pyrenees; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, positive-theory-of-capital; 5 terms
    "Rhine": "Q584", // Rhine; entity from capital-and-interest, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 57 terms
    "Riga": "Q1773", // Riga; entity from wealth-of-nations-1; 2 terms
    "Silesia": "Q81720", // Silesia; entity from decline-and-fall-1, wealth-of-nations-2; 34 terms
    "Troyes": "Q5489", // Troyes; entity from decline-and-fall-3, wealth-of-nations-1; 2 terms
    "Utrecht": "Q803", // Utrecht; entity from wealth-of-nations-2; 1 term
    "Vienna": "Q1741", // Vienna; entity from decline-and-fall-1, natural-value; 13 terms
    "Würzburg": "Q2999", // Würzburg; entity from positive-theory-of-capital; 3 terms
  },
  "origin-of-money": {
    "Xenophon": "Q129772", // Xenophon; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
  },
  "origin-of-species": {
    "Africa": "Q15", // Africa; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 25 terms
    "Alps": "Q1286", // Alps; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, positive-theory-of-capital; 2 terms
    "American continent": "Q828", // Americas; entity from decline-and-fall-2, positive-theory-of-capital, wealth-of-nations-1; 4 terms
    "Atlantic": "Q97", // Atlantic Ocean; entity from wealth-of-nations-2; 3 terms
    "Atlantic Ocean": "Q97", // Atlantic Ocean; entity from wealth-of-nations-2; 4 terms
    "Attica": "Q122443", // Attica; entity from capital-and-interest, decline-and-fall-3; 1 term
    "Azores": "Q4058447", // Azores archipelago; entity from wealth-of-nations-2; 4 terms
    "Baltic": "Q545", // Baltic Sea; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 1 term
    "Bohemia": "Q42585", // Kingdom of Bohemia; name from on-war, wealth-of-nations-1; 1 term
    "British Association": "Q918782", // British Science Association; entity from natural-value; 1 term
    "Canaries": "Q23988230", // Canary Islands; entity from wealth-of-nations-2; 2 terms
    "Celebes": "Q3812", // Sulawesi; entity from wealth-of-nations-2; 1 term
    "Edinburgh": "Q23436", // Edinburgh; entity from capital-and-interest, decline-and-fall-1; 1 term
    "Europe": "Q46", // Europe; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 81 terms
    "European continent": "Q46", // Europe; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Glasgow": "Q4093", // Glasgow; entity from capital-and-interest, decline-and-fall-2, natural-value; 1 term
    "Huxley": "Q184366", // Thomas Henry Huxley; name from on-war; 5 terms
    "London": "Q84", // London; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 3 terms
    "Malacca": "Q61089", // Malacca; entity from wealth-of-nations-2; 1 term
    "Manchester": "Q18125", // Manchester; entity from decline-and-fall-3, wealth-of-nations-1; 2 terms
    "North America": "Q49", // North America; entity from wealth-of-nations-1; 33 terms
    "North and South America": "Q828", // Americas; entity from decline-and-fall-2, positive-theory-of-capital, wealth-of-nations-1; 1 term
    "Paris": "Q90", // Paris; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Pyrenees": "Q12431", // Pyrenees; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, positive-theory-of-capital; 4 terms
    "Siberia": "Q5428", // Siberia; entity from communist-manifesto, decline-and-fall-2; 3 terms
    "Sicily": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
    "South America": "Q18", // South America; entity from natural-value; 50 terms
    "Sussex": "Q23346", // Sussex; entity from decline-and-fall-3, wealth-of-nations-2; 1 term
    "The Mediterranean": "Q4918", // Mediterranean Sea; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 6 terms
    "the New World": "Q828", // Americas; entity from decline-and-fall-2, positive-theory-of-capital, wealth-of-nations-1; 1 term
    "Vienna": "Q1741", // Vienna; entity from decline-and-fall-1, natural-value; 1 term
    "West Indies": "Q669037", // West Indies; entity from wealth-of-nations-1; 1 term
    "Yorkshire": "Q163", // Yorkshire; entity from wealth-of-nations-1; 2 terms
  },
  "peloponnesian-war": {
    "Achilles": "Q41746", // Achilles; entity from decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
    "Aegean": "Q34575", // Aegean Sea; entity from decline-and-fall-1, wealth-of-nations-2; 1 term
    "Aegean Sea": "Q34575", // Aegean Sea; entity from decline-and-fall-1, wealth-of-nations-2; 1 term
    "Agamemnon": "Q128176", // Agamemnon; entity from decline-and-fall-2, decline-and-fall-3, wealth-of-nations-2; 3 terms
    "Agrigentum": "Q13678", // Agrigento; entity from wealth-of-nations-2; 4 terms
    "Asia": "Q48", // Asia; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 8 terms
    "Attica": "Q122443", // Attica; entity from capital-and-interest, decline-and-fall-3; 66 terms
    "Carthage": "Q2429397", // Ancient Carthage; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-2, wealth-of-nations-1; 5 terms
    "Danube": "Q1653", // Danube; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 3 terms
    "Delphi": "Q75459", // Delphi; entity from decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 17 terms
    "Dercyllidas": "Q1200215", // Dercylidas; entity from wealth-of-nations-2; 2 terms
    "education": "Q2512021", // education; entity from wealth-of-nations-2; 2 terms
    "Europe": "Q46", // Europe; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 3 terms
    "Euxine": "Q166", // Black Sea; name from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 4 terms
    "Locri": "Q54619", // Locri; entity from wealth-of-nations-2; 4 terms
    "Marseilles": "Q23482", // Marseille; entity from decline-and-fall-1, decline-and-fall-3, wealth-of-nations-2; 1 term
    "Nile": "Q3392", // Nile; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 2 terms
    "Peloponnese": "Q78967", // Peloponnese; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-2; 157 terms
    "Sicily": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 174 terms
    "Tarentum": "Q13498", // Taranto; entity from decline-and-fall-3, wealth-of-nations-2; 10 terms
    "Theseus": "Q1320718", // Theseus; entity from the-prince; 5 terms
  },
  "positive-theory-of-capital": {
    "Berlin": "Q64", // Berlin; entity from decline-and-fall-3, karl-marx-and-the-close-of-his-system; 4 terms
    "Brunswick": "Q2773", // Brunswick; entity from natural-value; 1 term
    "Capital and Interest": "Q4212911", // Capital and Interest; entity from karl-marx-and-the-close-of-his-system; 31 terms
    "Crusoe": "Q12292447", // Robinson Crusoe; entity from natural-value; 12 terms
    "Emil Sax": "Q85337", // Emil Sax; entity from natural-value; 2 terms
    "Glasgow": "Q4093", // Glasgow; entity from capital-and-interest, decline-and-fall-2, natural-value; 1 term
    "Gossen": "Q62835", // Hermann Heinrich Gossen; entity from natural-value; 2 terms
    "Haarlem": "Q9920", // Haarlem; entity from natural-value; 1 term
    "Jena": "Q3150", // Jena; entity from origin-of-money; 1 term
    "Jevons": "Q312546", // William Stanley Jevons; name from natural-value; 45 terms
    "Karl Knies": "Q64265", // Karl Knies; entity from karl-marx-and-the-close-of-his-system; 2 terms
    "Knies": "Q64265", // Karl Knies; entity from karl-marx-and-the-close-of-his-system; 52 terms
    "Lassalle": "Q75784", // Ferdinand Lassalle; entity from capital-and-interest, communist-manifesto; 4 terms
    "Launhardt": "Q78098", // Wilhelm Launhardt; entity from natural-value; 3 terms
    "Lausanne": "Q807", // Lausanne; entity from natural-value; 2 terms
    "London": "Q84", // London; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Loria": "Q2256907", // Achille Loria; entity from karl-marx-and-the-close-of-his-system; 2 terms
    "Paris": "Q90", // Paris; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 2 terms
    "Robinson Crusoe": "Q12292447", // Robinson Crusoe; entity from natural-value; 1 term
    "Rodbertus": "Q63695", // Johann Karl Rodbertus; entity from capital-and-interest, karl-marx-and-the-close-of-his-system; 27 terms
    "Roscher": "Q62842", // Wilhelm Georg Friedrich Roscher; entity from origin-of-money; 21 terms
    "Schaffle": "Q70650", // Albert Schäffle; entity from natural-value; 5 terms
    "Scharling": "Q6096410", // H. William Scharling; entity from natural-value; 17 terms
    "Stuttgart": "Q1022", // Stuttgart; entity from karl-marx-and-the-close-of-his-system; 2 terms
    "The Theory of Political Economy": "Q4455149", // The Theory of Political Economy; entity from natural-value; 7 terms
    "The Wealth of Nations": "Q233562", // The Wealth of Nations; entity from natural-value; 2 terms
    "Thünen": "Q76787", // Johann Heinrich von Thünen; entity from natural-value; 6 terms
    "Vienna": "Q1741", // Vienna; entity from decline-and-fall-1, natural-value; 5 terms
    "Walras": "Q13509", // Léon Walras; name from natural-value; 8 terms
    "Wieser": "Q84482", // Friedrich von Wieser; entity from natural-value; 7 terms
  },
  "the-prince": {
    "Brittany": "Q327", // Brittany; entity from wealth-of-nations-2; 3 terms
    "Carthage": "Q2429397", // Ancient Carthage; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-2, wealth-of-nations-1; 1 term
    "Constantinople": "Q16869", // Constantinople; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Edward III": "Q129247", // Edward III of England; entity from wealth-of-nations-1; 1 term
    "Fabius Maximus": "Q274545", // Quintus Fabius Maximus Verrucosus; entity from on-war; 1 term
    "Goliath": "Q192785", // Goliath; entity from on-war; 1 term
    "Gracchi": "Q3135206", // Gracchi; entity from wealth-of-nations-2; 1 term
    "Hannibal": "Q36456", // Hannibal; entity from decline-and-fall-1, decline-and-fall-3, wealth-of-nations-2; 1 term
    "Hellespont": "Q6514", // Dardanelles; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, peloponnesian-war; 1 term
    "Henry VII": "Q675493", // Henry VII of England; entity from wealth-of-nations-1; 1 term
    "Ionia": "Q620874", // Ionia; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, peloponnesian-war; 1 term
    "Lucca": "Q13373", // Lucca; entity from wealth-of-nations-1; 1 term
    "Mantua": "Q6247", // Mantua; entity from decline-and-fall-3, on-war; 1 term
    "Normandy": "Q15878", // Normandy; entity from wealth-of-nations-2; 1 term
    "Philistine": "Q7185566", // Philistia; entity from on-war; 1 term
    "Thebes": "Q11225429", // Thebes; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, peloponnesian-war; 1 term
    "Thrace": "Q41741", // Thrace; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, peloponnesian-war; 1 term
  },
  "wealth-of-nations-1": {
    "Africa": "Q15", // Africa; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 3 terms
    "Alps": "Q1286", // Alps; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, positive-theory-of-capital; 1 term
    "Amsterdam": "Q727", // Amsterdam; entity from capital-and-interest; 3 terms
    "Asia": "Q48", // Asia; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 7 terms
    "Charles VIII": "Q134452", // Charles VIII of France; entity from the-prince; 2 terms
    "Copenhagen": "Q1748", // Copenhagen; entity from communist-manifesto; 1 term
    "Edinburgh": "Q23436", // Edinburgh; entity from capital-and-interest, decline-and-fall-1; 32 terms
    "education": "Q2512021", // education; entity from wealth-of-nations-2; 19 terms
    "Edward VI": "Q83229", // Edward VI of England; entity from capital-and-interest; 1 term
    "Europe": "Q46", // Europe; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 197 terms
    "Genoa": "Q1449", // Genoa; entity from decline-and-fall-3, the-prince; 3 terms
    "Glasgow": "Q4093", // Glasgow; entity from capital-and-interest, decline-and-fall-2, natural-value; 4 terms
    "Henry VIII": "Q38370", // Henry VIII of England; name from capital-and-interest; 3 terms
    "Languedoc": "Q206221", // Languedoc; entity from decline-and-fall-1, decline-and-fall-3, wealth-of-nations-2; 1 term
    "London": "Q84", // London; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 87 terms
    "Paris": "Q90", // Paris; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 10 terms
    "Queen Elizabeth": "Q7207", // Elizabeth I of England; name from capital-and-interest; 1 term
    "Rhine": "Q584", // Rhine; entity from capital-and-interest, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 1 term
    "Siberia": "Q5428", // Siberia; entity from communist-manifesto, decline-and-fall-2; 2 terms
    "Sicily": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 3 terms
    "Tuscany": "Q1273", // Tuscany; entity from decline-and-fall-1, decline-and-fall-3, the-prince; 1 term
    "Vienna": "Q1741", // Vienna; entity from decline-and-fall-1, natural-value; 1 term
  },
  "wealth-of-nations-2": {
    "Achilles": "Q41746", // Achilles; entity from decline-and-fall-2, decline-and-fall-3, the-prince; 1 term
    "Africa": "Q15", // Africa; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 22 terms
    "Amsterdam": "Q727", // Amsterdam; entity from capital-and-interest; 26 terms
    "Antwerp": "Q12892", // Antwerp; entity from wealth-of-nations-1; 2 terms
    "Arabia": "Q31945", // Arabian Peninsula; entity from decline-and-fall-1, decline-and-fall-2, wealth-of-nations-1; 1 term
    "Asia": "Q48", // Asia; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 14 terms
    "Baltic": "Q545", // Baltic Sea; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 3 terms
    "Barbary": "Q501768", // Barbary Coast; entity from wealth-of-nations-1; 1 term
    "Bengal": "Q80338", // Bengal; entity from wealth-of-nations-1; 7 terms
    "Berne": "Q70", // Bern; entity from wealth-of-nations-1; 7 terms
    "Birmingham": "Q2256", // Birmingham; entity from wealth-of-nations-1; 1 term
    "Bohemia": "Q42585", // Kingdom of Bohemia; name from on-war, wealth-of-nations-1; 3 terms
    "Boston": "Q100", // Boston; entity from wealth-of-nations-1; 1 term
    "Bourdeaux": "Q1479", // Bordeaux; entity from decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 1 term
    "Brazils": "Q2088324", // Colonial Brazil; name from wealth-of-nations-1; 3 terms
    "Cádiz": "Q15682", // Cádiz; entity from decline-and-fall-1, wealth-of-nations-1; 7 terms
    "Calcutta": "Q1348", // Kolkata; entity from wealth-of-nations-1; 6 terms
    "Cape of Good Hope": "Q4092", // Cape of Good Hope; entity from communist-manifesto; 9 terms
    "Caspian": "Q5484", // Caspian Sea; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 1 term
    "Charles II": "Q122553", // Charles II of England; entity from wealth-of-nations-1; 17 terms
    "Charles V": "Q32500", // Charles V, Holy Roman Emperor; entity from decline-and-fall-2, wealth-of-nations-1; 1 term
    "Chili": "Q763808", // Captaincy General of Chile; entity from wealth-of-nations-1; 2 terms
    "Constantinople": "Q16869", // Constantinople; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 3 terms
    "Dantzic": "Q1792", // Gdańsk; entity from wealth-of-nations-1; 1 term
    "Doomsday-book": "Q19867", // Domesday Book; entity from wealth-of-nations-1; 1 term
    "East Indies": "Q213137", // East Indies; entity from wealth-of-nations-1; 55 terms
    "Edinburgh": "Q23436", // Edinburgh; entity from capital-and-interest, decline-and-fall-1; 2 terms
    "Edward III": "Q129247", // Edward III of England; entity from wealth-of-nations-1; 3 terms
    "Edward IV": "Q160341", // Edward IV of England; entity from wealth-of-nations-1; 1 term
    "Edward VI": "Q83229", // Edward VI of England; entity from capital-and-interest; 5 terms
    "English East India": "Q83164", // East India Company; name from wealth-of-nations-1; 4 terms
    "Europe": "Q46", // Europe; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 208 terms
    "Euxine": "Q166", // Black Sea; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, peloponnesian-war, wealth-of-nations-1; 1 term
    "Flanders": "Q157070", // County of Flanders; entity from decline-and-fall-2, wealth-of-nations-1; 4 terms
    "French East India": "Q213663", // French East India Company; entity from wealth-of-nations-1; 1 term
    "Ganges": "Q5089", // Ganges; entity from wealth-of-nations-1; 2 terms
    "Genoa": "Q1449", // Genoa; entity from decline-and-fall-3, the-prince; 5 terms
    "George I": "Q130805", // George I of Great Britain; entity from wealth-of-nations-1; 4 terms
    "George II": "Q131981", // George II of Great Britain; entity from wealth-of-nations-1; 3 terms
    "George III": "Q127318", // George III of Great Britain; entity from wealth-of-nations-1; 3 terms
    "Gorgias": "Q179785", // Gorgias; entity from wealth-of-nations-1; 1 term
    "Hamburgh": "Q1055", // Hamburg; name from wealth-of-nations-1; 8 terms
    "Henry II": "Q102140", // Henry II of England; entity from wealth-of-nations-1; 1 term
    "Henry VIII": "Q38370", // Henry VIII of England; entity from capital-and-interest, wealth-of-nations-1; 4 terms
    "Hippias": "Q210573", // Hippias; entity from wealth-of-nations-1; 1 term
    "Indies": "Q213137", // East Indies; entity from wealth-of-nations-1; 3 terms
    "Indostan": "Q60140", // Indian subcontinent; entity from wealth-of-nations-1; 16 terms
    "Isocrates": "Q221182", // Isocrates; entity from wealth-of-nations-1; 1 term
    "James I": "Q79972", // James VI and I; name from wealth-of-nations-1; 1 term
    "James II": "Q126188", // James II of England; entity from wealth-of-nations-1; 1 term
    "Josiah Child": "Q707695", // Sir Josiah Child, 1st Baronet; entity from capital-and-interest; 3 terms
    "King William": "Q129987", // William III of England; entity from wealth-of-nations-1; 1 term
    "Lima": "Q2868", // Lima; entity from wealth-of-nations-1; 1 term
    "Lisbon": "Q597", // Lisbon; entity from wealth-of-nations-1; 16 terms
    "London": "Q84", // London; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 44 terms
    "Mercier de la Rivière": "Q1926227", // Pierre-Paul Lemercier de La Rivière de Saint-Médard; entity from capital-and-interest; 1 term
    "Moluccas": "Q3827", // Maluku Islands; entity from wealth-of-nations-1; 3 terms
    "New Testament": "Q18813", // New Testament; entity from capital-and-interest, decline-and-fall-1; 1 term
    "New York": "Q769668", // Province of New York; entity from wealth-of-nations-1; 6 terms
    "Nile": "Q3392", // Nile; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 1 term
    "North America": "Q49", // North America; entity from wealth-of-nations-1; 13 terms
    "Paris": "Q90", // Paris; entity from communist-manifesto, decline-and-fall-1, decline-and-fall-2, decline-and-fall-3; 13 terms
    "Pekin": "Q956", // Beijing; entity from decline-and-fall-2, wealth-of-nations-1; 1 term
    "Pennsylvania": "Q2475732", // Province of Pennsylvania; entity from wealth-of-nations-1; 8 terms
    "Philadelphia": "Q1345", // Philadelphia; entity from wealth-of-nations-1; 1 term
    "Plutarch": "Q41523", // Plutarch; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 1 term
    "Queen Elizabeth": "Q7207", // Elizabeth I of England; name from capital-and-interest; 1 term
    "Riga": "Q1773", // Riga; entity from wealth-of-nations-1; 1 term
    "Scythia": "Q845909", // Scythia; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 1 term
    "Shetland": "Q47134", // Shetland Islands; entity from wealth-of-nations-1; 1 term
    "Sicily": "Q4951156", // Sicily; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 3 terms
    "Tartary": "Q83971", // Tartary; entity from decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 1 term
    "Terra Firma": "Q8965", // Viceroyalty of New Granada; entity from wealth-of-nations-1; 1 term
    "The Mediterranean": "Q4918", // Mediterranean Sea; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 12 terms
    "the New World": "Q828", // Americas; entity from decline-and-fall-2, positive-theory-of-capital, wealth-of-nations-1; 1 term
    "Ulloa": "Q470306", // Antonio de Ulloa; entity from wealth-of-nations-1; 2 terms
    "Venice": "Q641", // Venice; entity from decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, wealth-of-nations-1; 9 terms
    "West Indies": "Q669037", // West Indies; entity from wealth-of-nations-1; 28 terms
    "William": "Q129987", // William III of England; entity from wealth-of-nations-1; 7 terms
    "William III": "Q129987", // William III of England; entity from wealth-of-nations-1; 12 terms
  },
};

// The names each cast's run knows (cast.mjs lakeWithoutCast) though the lake less the casts lacks them: names the run
// found in the lake through another book's cast before 11 December 2026, so they were not this cast's to find. Written
// by adopt.mjs (knownNames) at the same migration: { slug: { the lake's string: the QID it tagged for the run } }. The
// tagger does not read this list. Each line says the entity, the name the run would otherwise find, the casts feeding
// the entity then and the spans of the book the lake before tagged so.
export const KNOWN = {
  "capital-and-interest": {
    "Ferdinand Lassalle": "Q75784", // Ferdinand Lassalle; for "Ferdinand"; fed by communist-manifesto; 1 span
    "Glasgow": "Q4093", // Glasgow; for "Glasgow University"; fed by decline-and-fall-2, natural-value; 1 span
  },
  "on-war": {
    "Bavaria": "Q256961", // Electorate of Bavaria; for "Bavaria"; fed by wealth-of-nations-1; 2 spans
    "Würtemberg": "Q159626", // Württemberg; for "Prince Eugene of Wurtemberg"; fed by decline-and-fall-2; 1 span
  },
  "origin-of-species": {
    "William": "Q129987", // William III of England; for "William Thompson"; fed by wealth-of-nations-1; 2 spans
  },
  "peloponnesian-war": {
    "Lacedaemon": "Q5690", // Sparta; for "Lacedaemon"; fed by decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 178 spans
    "Sparta": "Q5690", // Sparta; for "Sparta"; fed by decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 27 spans
  },
  "positive-theory-of-capital": {
    "Innsbruck": "Q1735", // Innsbruck; for "Innsbruck"; fed by karl-marx-and-the-close-of-his-system; 3 spans
  },
  "wealth-of-nations-2": {
    "Lacedaemon": "Q5690", // Sparta; for "Lacedaemon"; fed by decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, the-prince; 1 span
    "Marco Polo": "Q6101", // Marco Polo; for "Marco Polo"; fed by wealth-of-nations-1; 3 spans
    "Matthew": "Q43600", // Matthew the Apostle; for "Matthew Decker"; fed by decline-and-fall-1; 5 spans
    "Milan": "Q490", // Milan; for "Milan"; fed by decline-and-fall-1, decline-and-fall-2, decline-and-fall-3, positive-theory-of-capital; 4 spans
  },
};
