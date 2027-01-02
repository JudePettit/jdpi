// The Master Index's entity types, from an entity's Wikidata statements (P31 "instance of", with P569, P36 and P576 as
// signs): person, election, conflict, party, polity, period, idea, series, site, place, organisation, event or topic.
// typeOf reads them in this order: a person; an election by its label; a treaty or a partition (an event); a conflict
// by its class; a party; a polity (a state that no longer exists); a period, unless a war word in its label makes it a
// conflict; an idea by its class; a conflict by a war word in its label, unless its class is no war; an idea by its
// "-ism"; a series (an entry that is only a grouping of others); a site; a place by its class; an international
// organisation; a place by its capital; an organisation; a thing (a topic); an event by its date; else a topic.
// lake/scripts/build.mjs types every record by typeOf and names the type by TYPE_NAMES; tests/master-index.test.mjs
// tests both. Moved out of build.mjs (a script, which a test cannot import) on 16 November 2026 (S0), when the polis and
// the ancient city became places.
// Corrected on 18 November 2026 (MI-12, step F3 of VM-MASTER-INDEX-CANON-REVIEW.md, fault 7; and row 10 of
// VM-ATLAS-TOPICS-SUGGESTIONS.md part D), each class read from Wikidata that day: see the notes at each set.
// Polity, Period, Site and Series came on 21 November 2026 (MI-12, MI-13 and MI-07; the atlas review's question 3 of
// part E, PRP-SCHOLAR-USP-DESIGN.md 7.1), each class read from Wikidata that day: see the notes at POLITY and after.

// Every type typeOf gives, and the name a reader sees for it (the "Type:" tag, the page, the catalogue).
export const TYPE_NAMES = { person: 'Person', place: 'Place or state', polity: 'Polity', period: 'Period', site: 'Site', series: 'Series',
  conflict: 'War or conflict', election: 'Election', party: 'Political party', idea: 'Idea or school of thought', organisation: 'Organisation', event: 'Event', topic: 'Topic' };
export const TYPES = Object.keys(TYPE_NAMES);

export const PERSON = new Set(['Q5']), CONFLICT = new Set(['Q198', 'Q180684', 'Q350604', 'Q178561', 'Q8465', 'Q103495', 'Q645883', 'Q1261499', 'Q124734', 'Q831663', 'Q2001676', 'Q1006311', 'Q3119160', 'Q188055']);
// The treaty (Q131569) was here until 18 November 2026, so the Paris Agreement, START II and the Schengen Agreement were
// places; a treaty is an event (EVENT).
export const PLACE = new Set(['Q6256', 'Q3624078', 'Q3024240', 'Q7275', 'Q48349', 'Q417175', 'Q1250464', 'Q133442', 'Q1763527', 'Q107390', 'Q35657', 'Q34876', 'Q515', 'Q5119', 'Q15634554', 'Q28171280', 'Q112099', 'Q161243',
  // A polis and an ancient city (S0, 16 November 2026: Sparta, Q5690, was a topic).
  'Q148837', 'Q15661340',
  // A Chinese dynasty and an ancient Chinese state (18 November 2026: the Zhou dynasty, Q35216, which has no capital in
  // Wikidata, was a topic, while the Shang, which has one, was a place).
  'Q12857432', 'Q836688']);
// A political party in Germany, a defunct political party and a state party (18 November 2026: the Nazi Party, Q7320,
// carries these and no other party class, and was a topic).
// The kinds of party below them were also topics; each is a subclass (P279) of political party (Q7278) in Wikidata,
// walked up on 18 November 2026: a social democratic party (the Norwegian Labour Party), a Nordic agrarian party, a
// former liberal party, a political party in Spain, a Soviet republic's Communist party, a political party in
// Bulgaria, a political party in Croatia, a European political party (the European People's Party), a green party
// (the Green Party of Canada) and a political party in the Ottoman Empire.
export const PARTY = new Set(['Q7278', 'Q233591', 'Q1393724', 'Q6440541', 'Q2510446', 'Q2023214', 'Q40482169', 'Q1469680',
  'Q108564724', 'Q3282509', 'Q23702035', 'Q6065085', 'Q115326462', 'Q43791339', 'Q43639983', 'Q24649', 'Q3778417', 'Q136193351']);
// A school of economic thought (Q3048444) and a doctrine (Q117850) since 18 November 2026: Keynesian, Austrian, Chicago,
// classical, post-Keynesian and New Keynesian economics were topics, and just war theory a war by its label. Artificial
// intelligence (Q11660) is no longer here: AlphaFold, software, carries it as a class.
export const IDEA = new Set(['Q12909644', 'Q179805', 'Q7257', 'Q1387659', 'Q2198855', 'Q12345877', 'Q5891', 'Q4692', 'Q3048444', 'Q117850']);
export const ORG = new Set(['Q4830453', 'Q6881511', 'Q891723', 'Q43229', 'Q783794', 'Q484652', 'Q163740', 'Q245065',
  // The canon review's open points, decided 4 December 2026 (MI-12; each label read from Wikidata that day): an
  // international non-governmental organization, an international financial institution, a specialized agency of the
  // United Nations, a multilateral development bank, a political international, a principal organ of the United Nations,
  // an international court, a language-based geopolitical organization, an international parliamentary assembly, a
  // politburo, a congressional caucus, a military alliance, an organization established by the United Nations, a think
  // tank. Of the 45 entries that carried one that day, two changed type: the Mecca Defence Alliance (Q140932341) had
  // been an event by its date, the U.S.-Japan Caucus (Q28154497) a topic; the rest were organisations already, most of
  // them by canon.mjs CANON_TYPES rows, which stay. A treaty that is also a military alliance stays an event (EVENT first).
  'Q1194093', 'Q1345691', 'Q15925165', 'Q105758271', 'Q2716508', 'Q15899789', 'Q1262438', 'Q137290726', 'Q1470641', 'Q309118',
  'Q2943071', 'Q1127126', 'Q15285626', 'Q155271']);
// International organisations come before a capital (18 November 2026: the European Union, Q458, a regional
// organisation and a supranational union with no place class but a capital, P36, was a place): international,
// intergovernmental and regional organisations, a supranational union, a political and economic union. A place's own
// classes still come first.
export const INTERNATIONAL_ORG = new Set(['Q484652', 'Q245065', 'Q4120211', 'Q1335818', 'Q120121699']);
// Events whatever their dates or their other classes: a treaty, with the kinds of treaty that entries carry without the
// class itself (a peace treaty, a multilateral treaty, a United Nations treaty, a treaty of the European Union, a free
// trade agreement: the Treaty on European Union, the Convention against Torture and NAFTA were topics), and a partition
// (18 November 2026: the partition of India, Q129053, which Wikidata also makes a war and a civil war, was a conflict).
export const EVENT = new Set(['Q131569', 'Q625298', 'Q6934728', 'Q1691434', 'Q11122', 'Q3536928', 'Q518554']);
// Things, not ideas or events, whatever their label or dates: an archaeological artefact (the Antikythera mechanism,
// Q182324, was an idea by its label's "-ism" and has a start time, P580).
export const THING = new Set(['Q220659']);

// ---- Polity: a state or other body that ruled territory and no longer exists (21 November 2026). A state that exists
// today stays a place ("Place or state"), as do cities, regions and continents; so a polity is decided only among what
// would otherwise be a place, by its classes, never by a word in its label.
// Classes every instance of which is a state that no longer exists: a historical country, a historical unrecognised
// state, a historical Chinese state, a Chinese dynasty, an ancient Chinese state, a Hellenistic kingdom, a historic state
// of Italy, a state in the Holy Roman Empire, a state of the German Confederation, a state in the Confederation of the
// Rhine, a Napoleonic client state, a republic of the Soviet Union, a subdivision of the Socialist Federal Republic of
// Yugoslavia, a League of Nations mandate, a han (a Japanese domain), a crown land of Austria, a shogunate and a former
// administrative territorial entity. The Soviet Union, the Holy Roman Empire, the Republic of Florence and the Ming
// dynasty are also a sovereign state in Wikidata (as they were), and polities by these classes.
export const POLITY = new Set(['Q3024240', 'Q99541706', 'Q50068795', 'Q12857432', 'Q836688', 'Q3932025', 'Q107230986', 'Q26830017', 'Q113136497',
  'Q26879769', 'Q26879763', 'Q236036', 'Q12959600', 'Q426759', 'Q841985', 'Q681026', 'Q1074150', 'Q19953632']);
// A polis and a city-state: a polity (Sparta, Classical Athens), unless it is also a city lived in today (Hong Kong,
// Macau, the island of Samos).
export const CITY_STATE = new Set(['Q148837', 'Q133442']);
// Classes of a state or a ruled territory that may still exist: a polity only with a date it was dissolved (P576), and
// only where it would otherwise be a place. A sovereign state, a country, a state, a republic, an empire, a colonial
// empire, a kingdom, a realm, a colony, a crown colony, a protectorate, a confederation, a federation, a puppet, vassal,
// satellite, client or rump state, a duchy, a grand duchy, a principality, a landgraviate, a sultanate, a caliphate, a
// khanate, a state with limited recognition, a self-proclaimed state, a quasi-state, a de facto regime, a soviet
// republic, a military occupation, an occupied territory, a dependent territory, a territory, a political territorial
// entity, a federated state, an overseas province of Portugal. (Italian Libya, the Crown Colony of Malta, the
// Confederation of the Rhine and the British Empire carry no historical-country class; Oman, a sultanate, and Greenland,
// a dependent territory, have no date of dissolution and stay places.)
export const STATE = new Set(['Q3624078', 'Q6256', 'Q7275', 'Q7270', 'Q48349', 'Q1790360', 'Q417175', 'Q1250464', 'Q133156', 'Q1351282', 'Q164142',
  'Q170156', 'Q43702', 'Q208164', 'Q1371288', 'Q325261', 'Q1151405', 'Q1088391', 'Q154547', 'Q165116', 'Q208500', 'Q20856058', 'Q12759805', 'Q131401',
  'Q331644', 'Q10711424', 'Q21512251', 'Q23037160', 'Q1179466', 'Q1075404', 'Q188686', 'Q2577883', 'Q161243', 'Q4835091', 'Q1048835', 'Q107390', 'Q333542']);
// A city lived in today stays a place, whatever older classes Wikidata also gives it: a city, a big city, a metropolis,
// a capital city, a national capital, a largest city, a port city, a comune of Italy, a special administrative region of
// China, an island. (Venice is also an "Italian city-state", Hong Kong a city-state, Samos a polis, Byblos and Jericho
// an archaeological site or a tell.)
export const LIVING = new Set(['Q515', 'Q1549591', 'Q200250', 'Q5119', 'Q108178728', 'Q51929311', 'Q2264924', 'Q747074', 'Q779415', 'Q23442']);
// A sovereign state or a country with no date it was dissolved (P576) exists today and stays a place, whatever older
// classes Wikidata also gives it: the United States and Indonesia are also a "historical unrecognized state", Georgia a
// republic of the Soviet Union, Liechtenstein a state in the Confederation of the Rhine, Monaco and Vatican City a
// city-state (read 21 November 2026). The Soviet Union, the Republic of Florence and the Ming dynasty, sovereign states
// in Wikidata too, have their dates of dissolution.
export const CURRENT = new Set(['Q3624078', 'Q6256']);

// ---- Period: a named span of history (21 November 2026): a historical period, an era, a periodisation, a golden age,
// an archaeological age, an archaeological period, an age (the Middle Ages, the Age of Discovery). A polity's classes
// come first (the Zhou, Shang, Tang and Ming dynasties are also historical periods in Wikidata), and so do a war's (World
// War II, the Russo-Ukrainian war), and a war word in the label (the Cold War, which VM holds as a conflict). A
// movement Wikidata also classes as a period is a period (the High Renaissance); one it does not stays an idea (the
// Renaissance and the Age of Enlightenment are a cultural movement in Wikidata, read 21 November 2026, not a period).
export const PERIOD = new Set(['Q11514315', 'Q6428674', 'Q816829', 'Q238526', 'Q15401699', 'Q15401633', 'Q17522177']);
// A historical event or a revolution that Wikidata also calls a period is an event (the French Revolution).
export const NOT_PERIOD = new Set(['Q13418847', 'Q10931']);

// ---- Site: an archaeological site, a monument or a building of historical note (21 November 2026): an archaeological
// site and its kinds (an Ancient Greek or Roman archaeological site, a settlement site, a Bronze Age or Neolithic
// settlement, a tell, the Samian ware discovery sites), a monument, an ancient monument, a tomb, a mausoleum, the
// Egyptian pyramids and the step and smooth-sided pyramids, a Roman or ancient Greek temple, an ancient Roman
// structure, a ruined religious building, a Roman amphitheatre, an acropolis, a henge, a cromlech, a castle, a palace,
// a royal palace, a historic building, a former cathedral, a destroyed building or structure. A museum, a university,
// a school or college building and a heritage designation are not among them: the British Museum, the Sorbonne and
// Trinity College are institutions. A polis or a city-state that is also an archaeological site is a polity (Classical
// Athens); a city lived in today stays a place (Byblos, Jericho).
export const SITE = new Set(['Q839954', 'Q93342462', 'Q21752084', 'Q1708422', 'Q65064889', 'Q106491339', 'Q755017', 'Q102202066', 'Q4989906', 'Q3395377',
  'Q381885', 'Q162875', 'Q175582', 'Q1456099', 'Q4363262', 'Q867143', 'Q267596', 'Q14752696', 'Q96352513', 'Q7362268', 'Q131668', 'Q1035294', 'Q935773',
  'Q23413', 'Q16560', 'Q53536964', 'Q35112127', 'Q97588309', 'Q19860854']);

// ---- Series: an entry that is itself only a grouping of other entries (21 November 2026; MI-07): every class it has is
// a series, a series of wars, the wars of one sovereign, the events of a year or time period ("2006 in Iceland"), a
// series of creative works or a group of literary works. An entry with a class of its own besides is not only a grouping
// (the 2011–2012 Iranian protests, the Yugoslav Wars, an ethnic conflict too; the Hippocratic Corpus, a written work
// too). A war that has battles stays a war: Wikidata's war or civil war class (the Napoleonic Wars, the Punic Wars), or
// the war word in its label (the War in the Sahel), comes first; it gains its members under MI-07.
export const SERIES = new Set(['Q20937557', 'Q104212151', 'Q130525743', 'Q18340514', 'Q7725310', 'Q17518870']);

// The few entries whose classes cannot tell them apart from what they are not, each with its reason (18 November 2026).
export const TYPE_OVERRIDES = {
  // "The Vandalic War" is Procopius's book ("work of Procopius", class written work, Q47461344): the word "War" in its
  // name made it a conflict. The war itself is Q1136575.
  Q110739416: 'topic',
  // Justinian's Institutes and Digest are law books, not events: filed as his Code (Q735763) is.
  Q1055599: 'topic', Q838526: 'topic',
  // The Peace and Truce of God was a movement of the medieval Church against private war, not a war.
  Q924432: 'topic',
  // The Catalan Company is a company of soldiers and the Mamluks were soldiers; their classes read as events.
  Q1501196: 'organisation', Q947784: 'topic',
  // Gibbon's second pass (16 December 2026): Livonia, the Rialto, Mount Sipylus, the Hercynian Forest, Dacia Aureliana, the
  // Armenian Highlands, Elne, Cyrenaica, Magna Graecia; the Aracoeli, Ripaille, the Porta del Popolo; the diet of Roncaglia, the
  // persecution at Lyons, the synods of Antioch, Vézelay; the Lombard League; the diocese of Dacia.
  Q183464: 'place', Q1190585: 'place', Q532698: 'place', Q699675: 'place', Q1223485: 'place', Q211263: 'place', Q23073: 'place', Q165198: 'place', Q184313: 'place',
  Q318660: 'site', Q964638: 'site', Q1760057: 'site',
  Q479844: 'event', Q3295967: 'event', Q127686492: 'event', Q65120859: 'event',
  Q623476: 'organisation',
  // Burke's Reflections, The Federalist, Sorel's Reflections on Violence (16 December 2026)
  Q457728: 'place', Q604264: 'place', Q28271: 'place', Q20097: 'place', Q28303: 'place', Q16554: 'place', Q1027800: 'place', Q680161: 'place',
  Q81126: 'place', Q202487: 'place', Q7084306: 'place', Q24861: 'place', Q27433: 'place', Q105261: 'place', Q1587523: 'place', Q217925: 'place',
  Q5419553: 'place', Q68467: 'place', Q5492: 'place', Q49042: 'place', Q209821: 'place', Q12191: 'place', Q329664: 'place', Q1002432: 'place',
  Q40898: 'place', Q518097: 'place', Q53742: 'place', Q208889: 'place', Q318535: 'place', Q45656: 'place', Q473181: 'place', Q16990: 'place',
  Q134750: 'place', Q46178: 'place', Q7094482: 'place',
  Q2981: 'site', Q20746232: 'site', Q1460618: 'site',
  Q3300687: 'polity', Q3028559: 'polity',
  Q13417577: 'organisation', Q535158: 'organisation', Q161806: 'organisation', Q166079: 'organisation', Q707604: 'organisation', Q1485014: 'organisation', Q138747619: 'organisation', Q5914852: 'organisation',
  Q1114852: 'organisation', Q17049335: 'organisation', Q2660626: 'organisation', Q2862890: 'organisation', Q1649453: 'organisation', Q220979: 'organisation', Q133957: 'organisation', Q1132066: 'organisation',
  Q1650523: 'organisation', Q1528836: 'organisation', Q2739604: 'organisation', Q1195929: 'organisation', Q1138599: 'organisation', Q215987: 'organisation', Q110314449: 'organisation', Q1412050: 'organisation',
  Q1470431: 'organisation', Q182875: 'organisation', Q320283: 'organisation',
  Q185733: 'idea', Q179805: 'idea', Q30216: 'idea',
  // On Liberty, The Economic Consequences of the Peace, What Is Property? (16 December 2026)
  Q4198: 'place', Q1647: 'place', Q44160: 'place', Q1545354: 'place', Q1234576: 'place', Q41185: 'place', Q3030249: 'place', Q234: 'place',
  Q3450641: 'place', Q193826: 'place', Q27449: 'place', Q889888: 'place', Q208713: 'place', Q27468: 'place', Q27479: 'place', Q27496: 'place',
  Q27509: 'place', Q899: 'place', Q3452298: 'place', Q34221: 'place', Q151993: 'place', Q69055: 'place', Q79815: 'place', Q18389: 'place',
  Q182744: 'place', Q23522: 'place', Q61: 'place', Q189960: 'place', Q743521: 'place', Q1142326: 'place',
  Q35525: 'site', Q1641986: 'site', Q1194829: 'site', Q138101: 'site', Q745942: 'site', Q731635: 'site', Q866804: 'site', Q1779710: 'site',
  Q524289: 'organisation', Q657529: 'organisation', Q769657: 'organisation', Q924289: 'organisation', Q219825: 'organisation', Q578269: 'organisation', Q769779: 'organisation', Q11005: 'organisation',
  Q11007: 'organisation', Q11010: 'organisation', Q1692699: 'organisation', Q910619: 'organisation', Q685918: 'organisation', Q7645030: 'organisation', Q1242473: 'organisation', Q7228779: 'organisation',
  Q1665901: 'organisation', Q222595: 'organisation', Q876424: 'organisation', Q11268: 'organisation', Q1060756: 'organisation', Q938903: 'organisation', Q33785776: 'organisation', Q160208: 'organisation',
  Q66096: 'organisation', Q130614: 'organisation', Q560183: 'organisation', Q155707: 'organisation', Q178513: 'organisation', Q215669: 'organisation',
  Q3366274: 'party',
  Q218819: 'idea', Q3566048: 'idea', Q2134873: 'idea', Q222249: 'idea', Q3888431: 'idea',
  Q1072140: 'polity',
  Q845114: 'event',
  Q161531: 'topic', Q397: 'topic', Q309135: 'topic',
  Q2348363: 'polity',
  // Wikidata makes it a school of thought, as it does the Frankfurt School; it was a group of philosophers and
  // scientists ("former group of philosophers and scientists", its Wikidata description), so an organisation.
  Q208238: 'organisation',
  // The Virginia school of political economy has no class (P31) in Wikidata at all; its Wikidata description is
  // "school of economic thought", as the Chicago and Austrian schools' class is.
  Q3482308: 'idea',
  // Pre-Socratic philosophy: its one class is "philosophical schools and traditions" (Q12765852), in no class set here,
  // and Wikidata gave it a start (P580, the 6th century BC, at a century's precision) and an end (P582, 400 BC) at 00:44 UTC on 4 December 2026, so typeOf made
  // it an event by its date (a topic until then). A school of thought: an idea (read from Wikidata 5 December 2026; the
  // second readers of the Master Index entries block).
  Q178540: 'idea',
  // The ideas the books name (bibliotheca/scripts/ideas.mjs, 17 December 2026): each is an idea, whatever its classes
  // read as (a word for a doctrine, a practice or a theory: "natural selection" was an election by its label, the
  // general strike and the siege events, usury and tithes topics); a body of law, an institution or a body of men they
  // name (the Salic law, the Navigation Acts, the guilds, the militia, the general staff) is a topic.
  Q333: 'idea', Q543: 'idea', Q566: 'idea', Q1063: 'idea', Q1069: 'idea', Q1368: 'idea', Q7205: 'idea',
  Q7270: 'idea', Q7755: 'idea', Q8078: 'idea', Q8161: 'idea', Q8432: 'idea', Q8454: 'idea', Q8463: 'idea',
  Q8465: 'idea', Q9134: 'idea', Q9476: 'idea', Q10931: 'idea', Q11395: 'idea', Q17946: 'idea', Q18237: 'idea',
  Q22688: 'idea', Q22692: 'idea', Q26911: 'idea', Q27636: 'idea', Q31895: 'idea', Q34178: 'idea', Q34362: 'idea',
  Q35277: 'idea', Q35865: 'idea', Q37090: 'idea', Q39689: 'idea', Q42138: 'idea', Q42621: 'idea', Q43109: 'idea',
  Q43478: 'idea', Q43637: 'idea', Q44777: 'idea', Q45393: 'idea', Q47433: 'topic', Q49775: 'idea', Q49776: 'idea',
  Q49822: 'idea', Q52090: 'idea', Q52106: 'idea', Q66086: 'idea', Q75617: 'idea', Q81741: 'idea', Q86757: 'idea',
  Q93190: 'idea', Q103350: 'idea', Q123432: 'idea', Q123509: 'idea', Q124490: 'idea', Q131156: 'idea',
  Q131683: 'idea', Q132603: 'idea', Q132781: 'idea', Q133182: 'idea', Q134737: 'idea', Q152074: 'idea',
  Q156223: 'idea', Q156595: 'idea', Q157188: 'idea', Q159579: 'idea', Q160128: 'idea', Q160598: 'idea',
  Q166656: 'idea', Q168247: 'idea', Q170156: 'idea', Q170585: 'idea', Q170924: 'idea', Q171899: 'idea',
  Q175490: 'idea', Q178074: 'idea', Q178694: 'idea', Q179179: 'idea', Q179742: 'idea', Q180095: 'idea',
  Q180107: 'idea', Q180832: 'idea', Q181543: 'idea', Q183236: 'idea', Q183252: 'idea', Q184186: 'idea',
  Q184664: 'idea', Q184840: 'idea', Q187668: 'idea', Q188055: 'idea', Q188759: 'idea', Q189445: 'idea',
  Q191159: 'idea', Q191296: 'idea', Q191778: 'idea', Q192386: 'idea', Q192627: 'idea', Q192796: 'idea',
  Q200303: 'idea', Q205302: 'idea', Q205884: 'idea', Q206735: 'idea', Q206913: 'idea', Q207449: 'idea',
  Q207645: 'idea', Q207946: 'idea', Q208171: 'idea', Q214500: 'idea', Q217123: 'idea', Q220596: 'idea',
  Q224180: 'idea', Q230683: 'idea', Q241588: 'idea', Q250843: 'idea', Q260747: 'idea', Q264259: 'idea',
  Q269323: 'idea', Q273976: 'idea', Q275038: 'idea', Q277569: 'idea', Q282825: 'idea', Q313326: 'idea',
  Q319622: 'idea', Q319891: 'idea', Q328293: 'idea', Q332425: 'idea', Q341744: 'idea', Q380351: 'idea',
  Q395317: 'topic', Q419763: 'idea', Q420062: 'idea', Q442593: 'idea', Q466707: 'idea', Q476300: 'idea',
  Q478641: 'idea', Q480498: 'idea', Q483921: 'idea', Q484830: 'idea', Q544394: 'idea', Q555911: 'idea',
  Q576645: 'idea', Q580750: 'idea', Q580995: 'idea', Q584987: 'idea', Q602963: 'idea', Q616175: 'idea',
  Q623282: 'idea', Q629589: 'idea', Q721322: 'idea', Q721368: 'idea', Q736562: 'idea', Q748289: 'idea',
  Q760113: 'idea', Q773009: 'idea', Q788874: 'idea', Q820602: 'idea', Q837076: 'idea', Q840665: 'idea',
  Q841440: 'idea', Q842271: 'idea', Q851824: 'idea', Q862685: 'idea', Q863946: 'idea', Q866338: 'idea',
  Q899409: 'idea', Q915342: 'idea', Q922903: 'idea', Q945895: 'idea', Q949973: 'idea', Q995745: 'idea',
  Q1043197: 'idea', Q1056721: 'idea', Q1113011: 'idea', Q1117368: 'idea', Q1130390: 'idea', Q1155875: 'idea',
  Q1210930: 'idea', Q1297822: 'idea', Q1329506: 'idea', Q1393724: 'idea', Q1427134: 'idea', Q1454489: 'idea',
  Q1460770: 'idea', Q1497178: 'idea', Q1497716: 'idea', Q1643989: 'idea', Q1644573: 'idea', Q1671781: 'idea',
  Q1759266: 'idea', Q1759670: 'idea', Q1935127: 'idea', Q1966981: 'idea', Q1985622: 'idea', Q2001676: 'idea',
  Q2086472: 'idea', Q2088231: 'idea', Q2112141: 'idea', Q2145286: 'idea', Q2251325: 'idea', Q2251551: 'idea',
  Q2472954: 'idea', Q2575868: 'idea', Q2997437: 'idea', Q3024789: 'idea', Q3059233: 'idea', Q3510630: 'idea',
  Q3561101: 'idea', Q3748888: 'idea', Q3884056: 'idea', Q4227971: 'idea', Q4348173: 'idea', Q4445093: 'idea',
  Q4669923: 'idea', Q4895359: 'idea', Q5421303: 'idea', Q6151747: 'idea', Q6498684: 'idea', Q6821213: 'idea',
  Q7132455: 'idea', Q7247853: 'idea', Q7524588: 'idea', Q8272977: 'idea', Q10953913: 'idea', Q11071039: 'idea',
  Q11105360: 'idea', Q11400177: 'idea', Q11639276: 'idea', Q11917765: 'idea', Q12827256: 'idea', Q12964976: 'idea',
  Q13368786: 'idea', Q13573188: 'idea', Q15121024: 'idea', Q15680550: 'idea', Q16847489: 'idea', Q20773771: 'idea',
  Q20859012: 'idea', Q22082330: 'idea', Q46999986: 'idea',
  // Added on the second reading (17 December 2026): subsidy, tariff, protectorate, catastrophism, harm principle,
  // disarmament, fog of war, levée en masse, monopoly price, phlogiston theory.
  Q52389: 'idea', Q164142: 'idea', Q193219: 'idea', Q331662: 'idea', Q826716: 'idea', Q831403: 'idea',
  Q1140228: 'idea', Q1821974: 'idea', Q12352799: 'idea', Q120999319: 'idea',
  Q170161: 'topic', Q152507: 'topic',
  // The ideas MacNutt's Letters of Cortes name (2 January 2027; each item's label and description read in Wikidata that
  // day): human sacrifice, cannibalism, the encomienda and the repartimiento (systems of labour, as serfdom is above). The
  // trial of residence, a proceeding at law, stays a topic.
  Q119094: 'idea', Q396287: 'idea', Q2853058: 'idea', Q2993888: 'idea',
  // The ideas of Mahan's Influence of Sea Power upon History, the Treaty of Versailles and the Fourteen Points (17 December
  // 2026; each item's label and description read in Wikidata that day): maritime power ("sea power"), the blockade,
  // commerce raiding, neutrality, naval strategy, the secret treaty, the right of visit, universal monarchy, war
  // reparations, the referendum (plebiscite), arbitration, the protectorate, the League of Nations mandate, the tariff,
  // most favoured nation, the colony and territorial integrity. Ideas the books discuss, not places or events.
  // (the blockade, the referendum, arbitration, the protectorate and the tariff are typed with the books' ideas above)
  Q11308878: 'idea', Q986676: 'idea', Q9049677: 'idea', Q11559269: 'idea', Q1498487: 'idea', Q604627: 'idea',
  Q5670212: 'idea', Q194181: 'idea', Q426759: 'idea', Q827518: 'idea', Q133156: 'idea', Q526594: 'idea',
};
// Classes that are no war, whatever a war word in the label says (18 November 2026: "protests against the 2026 Iran
// war", "international sanctions during the Russo-Ukrainian war" and the "Twelve-Day War ceasefire" were conflicts): a
// protest, an international sanction, a ceasefire, an arrest warrant, a Wikimedia list article, humanitarian aid, an
// international reaction. Such an entry is typed by the rules after the war word (an event by its date, else a topic).
export const NOT_CONFLICT = new Set(['Q273120', 'Q2061202', 'Q208383', 'Q584041', 'Q13406463', 'Q826745', 'Q100886746']);
// A label's "-ism" makes an idea, but not a mechanism or a magnetism (the Higgs mechanism, electromagnetism).
const ISM = /ism$/i, NOT_ISM = /(mechanism|magnetism)$/i;
import { wikidataDate, bestClaim } from './dates.mjs';
import { CANON_TYPES } from './canon.mjs';
const WAR_WORD = /\b(war|battle|siege|invasion|insurgency|conflict|revolt|rebellion|uprising|massacre|genocide|coup)\b/i;
export function typeOf(e) {
  if (e.id && TYPE_OVERRIDES[e.id]) return TYPE_OVERRIDES[e.id];
  // An item of VM's canon list whose classes read otherwise today, each with its reason there (canon.mjs CANON_TYPES).
  if (e.id && CANON_TYPES[e.id]) return CANON_TYPES[e.id].type;
  // A date counts as a sign only when it is the date the record will show (dates.mjs datedFacts reads it the same way):
  // Wikidata's best statement, never a deprecated one, and one that states a time. A "no value" or "unknown value"
  // statement, or only a deprecated date, ends nothing (second review X1, 21 November 2026: a state of today whose
  // dissolution is stated as "no value" was a polity, with no date to show for it).
  const dated = p => Boolean(wikidataDate(bestClaim(e.claims?.[p])));
  const p31 = (e.claims?.P31 || []).map(c => c.mainsnak.datavalue?.value?.id).filter(Boolean);
  const label = e.labels?.en?.value || '';
  const has = s => p31.some(x => s.has(x));
  if (has(PERSON) || e.claims?.P569) return 'person';
  if (/election|referendum/i.test(label)) return 'election';
  if (has(EVENT)) return 'event';
  if (has(CONFLICT)) return 'conflict';
  if (has(PARTY)) return 'party';
  // A polity before a period (a Chinese dynasty is also a historical period) and before an idea, among what would
  // otherwise be a place: a place's class, a polity's, or a capital with no international organisation's class.
  const living = has(LIVING), dissolved = dated('P576');
  // Among a state's or a ruled territory's classes, an end time (P582) stands for a date of dissolution: Wikidata records
  // the end of a military occupation so (the Ukrainian occupation of Kursk Oblast, Q129167851, has P582 May 2025 and no
  // P576, read 21 November 2026). A sovereign state or a country still needs its P576 to be a polity (CURRENT), and a
  // period's end time ends a span, not a state: Ottoman Palestine (Q2909425, a historical period and a dependent
  // territory with an end time) stays a period.
  const ended = dissolved || (dated('P582') && !has(PERIOD));
  const placeLike = has(PLACE) || has(POLITY) || (Boolean(e.claims?.P36) && !has(INTERNATIONAL_ORG));
  if (!(has(CURRENT) && !dissolved) && (has(POLITY) || (!living && has(CITY_STATE)) || (placeLike && !living && has(STATE) && ended))) return 'polity';
  const warByLabel = WAR_WORD.test(label) && !has(NOT_CONFLICT);
  // A period before an idea (the High Renaissance is an art movement too), but a war word keeps a conflict (the Cold War).
  if (has(PERIOD) && !has(NOT_PERIOD) && !warByLabel) return 'period';
  // An idea's classes before the war words in a label: just war theory is a doctrine.
  if (has(IDEA)) return 'idea';
  if (warByLabel) return 'conflict';
  if (ISM.test(label) && !NOT_ISM.test(label)) return 'idea';
  if (p31.length && p31.every(x => SERIES.has(x))) return 'series';
  // A site before a place (Pompeii is also an ancient city), unless it is a city lived in today.
  if (has(SITE) && !living) return 'site';
  // A place's classes first (the Soviet Union is a country and also, in Wikidata, a supranational union), then an
  // international organisation, then a capital as the sign of a place.
  if (has(PLACE)) return 'place';
  if (has(INTERNATIONAL_ORG)) return 'organisation';
  if (e.claims?.P36) return 'place';
  if (has(ORG)) return 'organisation';
  if (has(THING)) return 'topic';
  if (e.claims?.P585 || e.claims?.P580) return 'event';
  return 'topic';
}
