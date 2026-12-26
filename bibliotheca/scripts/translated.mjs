// The books Claude translated for Vitruvian Manager (order step 4; the marks design of 4 December 2026): which are
// served from bibliotheca/data (all four since 5 December 2026; a held book would be built outside the repository),
// and where their sources are. They are not on
// the SHELF (shelf.mjs): their rights rule is checkTranslated, not checkRights, and euFinding stays over the SHELF.
// This file imports nothing from shelf.mjs (shelf.mjs imports it), so it finds the repository's root itself.
import { existsSync, realpathSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Where the translations' own folders are (book.json, REPORT.md and their sources): beside the repository. */
export const VM_TRANSLATIONS = process.env.VM_TRANSLATIONS || join(ROOT, '..', 'vm-translations');

/** slug: the book's slug on the site; from: its folder in VM_TRANSLATIONS; served: written to bibliotheca/data and
    listed in index.json; tag: tagged with the Master Index's terms (tag-terms.mjs); decisions: the tagger's decisions
    for the book (tag-terms.mjs buildAliasIndex); held: why a book is not served (none is today: the capability, and
    its guard against writing a held book inside the repository, stay); english: the English's own licence, by the
    owner's decision ({ licence, decided }; the licence's address is the book's own licence.sourceText.url);
    notCarried: people the book's record names whom the owner decided the served text carries no words of, by name,
    with the record's own words for why (checkTranslated reads them). */
// The owner's decision of 5 December 2026 (C2 of the marks design, VM-MARKS-DESIGN-4DEC.md, settled): the hold on the
// Xunzi and the Salt and Iron is dropped and their English is published under CC BY-SA 4.0, the course their records
// give as the safe one (licence.english); the Xunzi's Zhang Yuanji decision is kept (the Xunzi's editors[]: "series
// editor of the Sibu congkan (chose the copy reproduced; did not edit its words)").
const DECIDED_C2 = '2026-12-05';
// What the reader is told of a Chinese book's rights (the main session's wording of 5 December 2026, when the two
// books went on the shelf): the record's own rights.basis is a working note ("Not set by this file … A finding must be
// written by the owner or the build"), so the page gives instead what Chinese Wikisource and Wikimedia Commons state
// and the author's dates, each as the record has it, and says that Vitruvian Manager has made no finding of its own.
// rests: the record's fields that must hold each fact (the build refuses the book when one is missing).
const NO_OWN_FINDING = 'The typed Chinese is taken from Chinese Wikisource under CC BY-SA 4.0. Vitruvian Manager records no finding of its own for the United States, the United Kingdom or the European Union.';
const XUNZI_BASIS = {
  text: `Chinese Wikisource marks the work as in the public domain worldwide (the PD-old box of its index page, read 25 November 2026), and Wikimedia Commons marks each scan file PD-scan (PD-old-100-expired). Xunzi lived c. 310 to after 238 BC (en.wikipedia, read 25 November 2026). ${NO_OWN_FINDING}`,
  rests: [['licence.work', '此作品在全世界都属于公有领域'], ['licence.work', '{{PD-old}} box on the index page, as read by the source stage on 25 November 2026'], ['licence.scan', '{{PD-scan|PD-old-100-expired}} on each Commons scan file'],
    ['author.dates', 'c. 310 to after 238 BC (en.wikipedia, read 25 November 2026'], ['licence.sourceText.url', 'https://creativecommons.org/licenses/by-sa/4.0/']],
};
const SALT_BASIS = {
  text: `Chinese Wikisource marks the work as in the public domain worldwide (the licence box of its main page, revision 1398237), and Wikimedia Commons marks the scan as public domain, "a mere mechanical scan or photocopy of a public domain original" (its file page, revision 834750916). Huan Kuan is given as of the 1st century BC (Wikimedia Commons, file description, read 25 November 2026). ${NO_OWN_FINDING}`,
  rests: [['licence.work', '此作品在全世界都屬於公有領域'], ['licence.work', 'main page licence box'], ['licence.work', 'oldid 1398237'], ['licence.scan', "'a mere mechanical scan or photocopy of a public domain original'"], ['licence.scan', 'revision 834750916'],
    ['author.dates', 'fl. 1st century BC (Wikimedia Commons, file description, read 25 November 2026'], ['licence.sourceText.url', 'https://creativecommons.org/licenses/by-sa/4.0/']],
};
// Weber's two lectures and the Zhenla fengtu ji (BI-36, 23 December 2026): their English goes out under CC BY-SA 4.0,
// as the main session decided on 23 December 2026 under the owner's delegation of open questions (each record's
// licence.english says so). Their rights wording, like the Chinese books', gives only facts each record holds, and
// says Vitruvian Manager makes no finding of its own (each record's rights.basis is a working note: "Not set by this
// file … A finding must be written by the owner or the build").
const DECIDED_BI36 = '2026-12-23';
const NO_OWN_FINDING_DE = 'The typed German is taken from German Wikisource under CC BY-SA 4.0. Vitruvian Manager records no finding of its own for the United States, the United Kingdom or the European Union.';
const POLITIK_BASIS = {
  text: `Max Weber died on 14 June 1920 in Munich (German Wikipedia, "Max Weber", revision 272490480, read 23 December 2026), and the lecture was printed in 1919 (its title page). German Wikisource does not mark the text as anything other than public domain. ${NO_OWN_FINDING_DE}`,
  rests: [['author.dates', 'died 14 June 1920 in Munich'], ['author.dates', 'German Wikipedia, “Max Weber”, revision 272490480, read 23 December 2026'], ['licence.work', 'the text was printed in 1919 (title page)'],
    ['licence.work', 'German Wikisource does not mark the text as anything other than public domain'], ['licence.sourceText.url', 'https://creativecommons.org/licenses/by-sa/4.0/']],
};
const WISSENSCHAFT_BASIS = {
  text: `Max Weber died on 14 June 1920 in Munich (German Wikipedia, revision 272490480, read 23 December 2026), and the lecture was printed in 1919 (its title page). Wikidata gives the work (Q1530590) the copyright status "public domain" (read 23 December 2026). ${NO_OWN_FINDING_DE}`,
  rests: [['author.dates', 'died 14 June 1920 in Munich (German Wikipedia'], ['author.dates', 'revision 272490480, read 23 December 2026'], ['edition.printDate', '1919 (title page'],
    ['licence.work', 'Wikidata gives the work (Q1530590) the copyright status “public domain”'], ['licence.work', 'read 23 December 2026'], ['licence.sourceText.url', 'https://creativecommons.org/licenses/by-sa/4.0/']],
};
const ZHENLA_BASIS = {
  text: `Chinese Wikisource marks the work as in the public domain worldwide (the PD-old box at the foot of its page, revision 14234104), and Wikimedia Commons marks the scan PD-scan (PD-old-100-expired; its file page, revision 1044435266). Zhou Daguan was born about 1270 (en.wikipedia, "Zhou Daguan", revision 1341871817, read 23 December 2026) and stayed at Angkor between 1296 and 1297, the stay the book describes. ${NO_OWN_FINDING}`,
  rests: [['licence.work', '此作品在全世界都屬於公有領域'], ['licence.work', '{{PD-old}} box at the foot of the page'], ['licence.work', 'revision 14234104'], ['licence.scan', '{{PD-scan|PD-old-100-expired}} on the Commons file page'],
    ['licence.scan', 'file-page revision 1044435266'], ['author.dates', "c. 1270–? (en.wikipedia 'Zhou Daguan', revision 1341871817, read 23 December 2026"], ['work.date', 'Zhou stayed at Angkor between 1296 and 1297'],
    ['licence.sourceText.url', 'https://creativecommons.org/licenses/by-sa/4.0/']],
};
// The Sousa Santos paper's (BI-36): not a public-domain finding but the licence route, each fact in the record.
const PAPER_BASIS = {
  text: 'The paper is in copyright: its author, Boaventura de Sousa Santos, was born on 15 November 1940 and is living, as far as the pages read on 23 December 2026 say (English Wikipedia and Wikidata Q2907553). It is used under the licence its publisher states on OpenEdition’s page for it (https://journals.openedition.org/rccs/753, read 23 December 2026): “The text only may be used under licence CC BY 4.0.” The licence’s deed lets anyone “Adapt — remix, transform, and build upon the material for any purpose, even commercially”, provided they “give appropriate credit, provide a link to the license, and indicate if changes were made”: the credit, the link and the changes are given here. The paper has no illustrations.',
  rests: [['author.dates', 'Born 15 November 1940 in Coimbra; living, as far as the pages read today say (English Wikipedia'], ['author.dates', 'Wikidata Q2907553'], ['author.dates', 'read 23 December 2026'],
    ['rights.licence.page', 'https://journals.openedition.org/rccs/753'], ['rights.licence.read', '2026-12-23'], ['rights.licence.statement', 'The text only may be used under licence CC BY 4.0.'],
    ['licence.sourceText.deed', 'Adapt — remix, transform, and build upon the material for any purpose, even commercially'], ['licence.sourceText.deed', 'You must give appropriate credit, provide a link to the license, and indicate if changes were made'],
    ['licence.sourceText.appliesTo', 'The paper has no illustrations.'], ['licence.english', 'decided that VM’s English of this paper goes out under CC BY 4.0'], ['licence.sourceText.url', 'https://creativecommons.org/licenses/by/4.0/']],
};
// shelf: the reader's shelf the book stands on (order step 5, BI-32; bibliotheca/lib/marks.js SHELVES; shelf.mjs
// shelfFor). The three ancient texts (the Edict, the Xunzi and the Salt and Iron) stay on Books, with the Fixed Stars,
// until the Augmented Antiquity design (order step 9) decides where they stand.
export const TRANSLATED = [
  // "Augustus" in the Edict is the rulers' title (c00-p01: "… Diocletianus, Pious, Fortunate, Unconquered, Augustus"),
  // which the tagger took for the emperor Augustus (Q1405): left untagged (Builder A's decision of 5 December 2026,
  // after reading the tagging report; for the main session's word).
  { slug: 'diocletian-edict', from: 'diocletian-edict', shelf: 'books', served: true, tag: true, decisions: { Augustus: null } },
  { slug: 'suwar-al-kawakib-columbia-ms-or-442', from: 'fixed-stars', shelf: 'books', served: true, tag: false, why: 'No person has read a tagging report for this book; it is served untagged in step 4.' },
  // The Xunzi's English writes both 紂, the last Shang king, and 周, the dynasty, as "Zhou": of the nine the tagger sent
  // to the Zhou dynasty (Q35216), six are the king (c15-p17 three times, c15-p31, c15-p34, c15-p37 "Zhou (紂) cut open
  // Bigan") and one is the Duke of Zhou (c09-p54), a person; the tagger cannot tell them apart, so "Zhou" is left
  // untagged (the builder's decision of 5 December 2026, after reading the tagging report; for the main session's word).
  { slug: 'xunzi-four-chapters', from: 'xunzi', shelf: 'books', served: true, tag: true, decisions: { Zhou: null }, english: { licence: 'CC BY-SA 4.0', decided: DECIDED_C2 }, notCarried: { 'Zhang Yuanji': { decided: DECIDED_C2 } }, basis: XUNZI_BASIS },
  // The Salt and Iron's wrong terms in its tagging report, each left untagged as the span the text gives (the builder's
  // decisions of 5 December 2026, for the main session's word): "Yi Yin" (c02-p12, c02-p20), a minister of the Shang,
  // is no "Yin" (the Shang dynasty); "Zhou of Shang" (c02-p31) and "captured Zhou (紂)" (c06-p23) are the king, no Zhou
  // dynasty; "balance of power" (c06-p23, for 𫝑變) is not the modern doctrine (Q1125082); and "Han" as the Han
  // dynasty where it is the Han river or the land of Hanzhong ("Shu and Han", c01-p41, c03-p04; "Han and Shu",
  // c04-p29; "the Ru and Han rivers", c02-p14) or the Warring States state of Han ("Xingyang in Han", c03-p01; "Song,
  // Wei, Han and Liang", c03-p10; "Zou, Lu, Zhou and Han", c03-p14). "Han" for the dynasty (c02-p22, c04-p14, c04-p25)
  // stays a term.
  { slug: 'salt-and-iron-1', from: 'salt-and-iron', shelf: 'books', served: true, tag: true, english: { licence: 'CC BY-SA 4.0', decided: DECIDED_C2 }, basis: SALT_BASIS,
    decisions: { 'Yi Yin': null, 'Zhou of Shang': null, 'captured Zhou': null, 'balance of power': null, 'Shu and Han': null, 'Han and Shu': null, 'Han rivers': null, 'Xingyang in Han': null, 'Han and Liang': null, 'Zhou and Han': null } },
  // Weber's two lectures (BI-36, 23 December 2026), from German Wikisource's pages at its level 4.
  // The Politik's wrong picks in its tagging report, settled by the builder (BI-36): "England" is the country (Q21), not
  // the Kingdom of England, which ended in 1707; "Germany" and the "Reich" of 1919 are the German Reich of 1871 to 1945
  // (Q1206012), neither the Weimar Republic alone nor the Holy Roman Empire; "Social Democracy" and the "Social
  // Democratic Party" are the German party (Q49768), not the Danish and Icelandic ones, save c04-p35, where the words
  // mean such parties in general ("above all that of Germany"); "Centre" and "Centre Party" are the German Zentrum
  // (Q157537), not the Swiss and Finnish parties; "Washington" (c05-p17) is George Washington, not the university in
  // St. Louis; "Independence" (c08-p12, "the War of Independence") is the American war, not the Israeli party; "India"
  // is the subcontinent (Q60140), as on the shelf, not the Republic of 1947; "Japan" and "Mongolia" (c03-p11, Buddhist
  // Japan and Lamaist Mongolia over the centuries) are left untagged, the lake having the present-day states only (the
  // data test's era check, 24 December 2026); "Liberal Party" is Gladstone's (Q622441), not
  // the Greek party; and the second "India" of c03-p11 is in "Further India", which is no India. And names the lake
  // holds under another spelling or by the full name only, sent to their entries: Weber's German spellings (Macchiavelli,
  // Trozkij, Perikles, Kleon, Krischna, Arduna, Apollon, Dionysos, "Josef Chamberlain"), surnames alone
  // (Gladstone, Chamberlain, Disraeli, Fichte, Northcliffe, Ostrogorski, Lincoln, Shakespeare), "Emperor Max" (c02-p27,
  // the reforms of Maximilian I), "Saint Francis", the cities and Pennsylvania of the Quakers (the province, c08-p12), the
  // Okhrana ("Ochrana"), the Tammany Hall, the Salvation Army, the Reichsbank, the Red Guard of the Bolsheviks (c08-p17),
  // the federal Senate and House of Representatives of the United States, and the Reichstag of the Empire where Weber
  // speaks of it before 1918 (c05-p13, c06-p11; not the Reichstag to come of c06-p18). "Christ" of c08-p10 ("long before
  // Christ") is left unlinked: it dates the Arthashastra, and the entry the lake gained on 24 December 2026, Christ the
  // title (Q642420), is not what the words mean. "Dostojewski" (c08) is left untagged: tagging him made the lake fetch
  // his entry's page relations, which brought Christ the title in, and that entry takes the word "Christ" from Jesus
  // Christ (Q302) in fifteen other books (the dry re-tag of every book, 24 December 2026).
  { slug: 'weber-politik-als-beruf', from: 'weber-politik-als-beruf', shelf: 'books', served: true, tag: true, english: { licence: 'CC BY-SA 4.0', decided: DECIDED_BI36 }, basis: POLITIK_BASIS,
    // "France" in the lecture of 1919 is the France of Weber’s own day, the Third Republic (Q70802: its prefects, its
    // deputies and its office hunters), not the present-day state (the main session, 24 December 2026).
    decisions: { England: 'Q21', Germany: 'Q1206012', France: 'Q70802', Reich: 'Q1206012', 'Social Democracy': 'Q49768', 'Social Democratic Party': 'Q49768', 'c04-p35: Social Democratic Party': null, Centre: 'Q157537', 'Centre Party': 'Q157537', Washington: 'Q23', Independence: 'Q40949', India: 'Q60140', Japan: null, Mongolia: null, 'Liberal Party': 'Q622441', 'c03-p11: India #2': null, 'c08-p10: Christ': null,
      Macchiavelli: 'Q1399', Trozkij: 'Q33391', Perikles: 'Q80398', Kleon: 'Q298220', Dostojewski: null, Krischna: 'Q42891', Arduna: 'Q185790', Apollon: 'Q37340', Dionysos: 'Q41680', Hera: 'Q38012', 'Josef Chamberlain': 'Q315999', Chamberlain: 'Q315999',
      Gladstone: 'Q160852', Disraeli: 'Q82006', Fichte: 'Q102585', Northcliffe: 'Q335193', Ostrogorski: 'Q330199', Lincoln: 'Q91', Shakespeare: 'Q692', 'Emperor Max': 'Q150726', 'Saint Francis': 'Q676555',
      Berlin: 'Q64', Munich: 'Q1726', Dresden: 'Q1731', Karlsruhe: 'Q1040', Birmingham: 'Q2256', Florence: 'Q2044', Europe: 'Q46', Pennsylvania: 'Q2475732', Ochrana: 'Q138503', 'Tammany Hall': 'Q432139', 'Salvation Army': 'Q188307', Reichsbank: 'Q560183', 'Red Guard': 'Q1418376',
      Senate: 'Q66096', 'House of Representatives': 'Q11701', 'c05-p13: Reichstag': 'Q160208', 'c06-p11: Reichstag': 'Q160208' } },
  // The Wissenschaft's wrong picks, settled by the builder (BI-36): the "Reich" of c02-p27 is a realm ("hinterweltliches
  // Reich"), no empire; "the liberty" of c02-p04 is the idiom "took the liberty", and "this rule of law" of c03-p10 a
  // legal rule (Rechtsregel), not the ideas of those names; "Italy" of the Renaissance (c02-p32) is the peninsula
  // (Q145694), as on the shelf, not the kingdom of 1861, and "India" the subcontinent (Q60140), not the Republic of 1947
  // (the data test's era check, 24 December 2026). And names the lake holds by the full name only, sent to their
  // entries: Goethe, Tolstoy, Galileo, Bacon, Leonardo, Nietzsche, Kant, "Old Mill" (John Stuart Mill, c03-p31), Berlin,
  // Manichaeism, Gnosticism, Parsism (Zoroastrianism), Apollo and Edom.
  { slug: 'weber-wissenschaft-als-beruf', from: 'weber-wissenschaft-als-beruf', shelf: 'books', served: true, tag: true, english: { licence: 'CC BY-SA 4.0', decided: DECIDED_BI36 }, basis: WISSENSCHAFT_BASIS,
    // "France" (c01-p31: "Unlike France, however, we have no body of the “Immortals” of science") is the France of
    // 1917, the Third Republic (Q70802), not the present-day state (the main session, 24 December 2026).
    decisions: { 'c02-p27: Reich': null, 'c02-p04: liberty': null, 'c03-p10: rule of law': null, Italy: 'Q145694', France: 'Q70802', India: 'Q60140',
      Goethe: 'Q5879', Tolstoy: 'Q7243', Galileo: 'Q307', Bacon: 'Q37388', Leonardo: 'Q762', Nietzsche: 'Q9358', Kant: 'Q9312', Mill: 'Q50020', Berlin: 'Q64',
      Manichaeism: 'Q131165', Gnosticism: 'Q48420', Parsism: 'Q9601', Apollo: 'Q37340', Edom: 'Q208475',
      // Left plain, as the book was: Pietism came into the Master Index with Franklin's Autobiography, as Spangenberg's
      // movement (26 December 2026).
      Pietist: null } },
  // The Zhenla fengtu ji (BI-36, 23 December 2026), from Chinese Wikisource's typing of the Siku quanshu copy. The
  // Siku quanshu office copied the work and signed the editors' notice, which is not served; the record's own role for
  // them says no words of theirs are in the text, so the builder decided (BI-36, under the owner's delegation of open
  // questions) that they carry none, as the owner decided for the Xunzi's Zhang Yuanji. The tagger's decisions (the
  // builder's, BI-36): "Buddha Village" (c01-p05) is a village's name, and the Cambodians "call him Buddha" (c02-p92) of
  // a Chinese, so neither is the Buddha; Mingzhou and Siming are former names of Ningbo, as the record's notes say
  // (en.wikipedia 'Ningbo'). Zhou's "Daoists" are Cambodian devotees named in Chinese terms (the record's intro), so they
  // are left untagged.
  { slug: 'zhenla-fengtu-ji', from: 'zhenla-fengtu-ji', shelf: 'books', served: true, tag: true, english: { licence: 'CC BY-SA 4.0', decided: DECIDED_BI36 }, notCarried: { 'The Siku quanshu office (四庫全書館)': { decided: DECIDED_BI36 } }, basis: ZHENLA_BASIS,
    decisions: { 'c01-p05: Buddha': null, 'c02-p92: Buddha': null, Mingzhou: 'Q42780', Siming: 'Q42780' } },
  // Boaventura de Sousa Santos's paper of 2007 (BI-36, 23 December 2026), from OpenEdition's Portuguese web text. Its
  // author is living, so it stands on the record's own shelf, Papers, and goes by the licence route (CC BY 4.0, the
  // credit in the label and the rights), not by death years; its English goes out under CC BY 4.0, as the main session
  // decided under the owner's delegation (the record's licence.english). Its references and the author's notes are
  // set as notes (build-translated.mjs adaptPaper), and the reference list is not tagged (marks.js tagMask).
  // Its namesakes (vm-builder-t1's decisions of 23 December 2026, after reading the tagging report): "African" (a
  // person or peasant of Africa) is not Alfonso XIII; "North" (the global North, North America) is not Northern
  // Ireland; "paper" is this paper, not the material; "Tully", "Johnson", "Chew", "Dean", "Chang" and "Cohen" are
  // scholars cited by surname (James Tully, Rebecca Johnson ...), not Cicero, Boris Johnson, the Zhou and Shang
  // dynasties, a hurricane or Stanley Cohen; "below the radar" is a figure of speech; "States" (c02-p24) is states in
  // general. "Human Rights Watch" is the organisation, not "human rights"; "Macedonia" beside Bulgaria, Ukraine and
  // Kosovo in 2007 (c02-n49) is the country now North Macedonia, not the ancient kingdom; "Palestine", where the
  // Israeli wall stands (c02-p13, citing the ICJ's opinion on the wall "in the Occupied Palestinian Territory",
  // c13-r209) and in "from Iraq to Palestine and Darfur" (c01-p27), is the occupied territory, not the State of Palestine.
  // "Kosovo" of c02-n49 (secret prisons by the report of November 2006) is left untagged: the lake has the Republic of
  // 2008 alone, after the paper (the data test's era check, 24 December 2026).
  { slug: 'beyond-abyssal-thinking', from: 'sousa-santos-paper', shelf: 'papers', served: true, tag: true, english: { licence: 'CC BY 4.0', decided: DECIDED_BI36 }, basis: PAPER_BASIS,
    decisions: { African: null, North: null, paper: null, Tully: null, Johnson: null, Chew: null, Dean: null, Chang: null, Cohen: null, radar: null, 'c02-p24: States': null,
      'Human Rights Watch': 'Q187052', Macedonia: 'Q221', Palestine: 'Q407199', 'c02-n49: Kosovo': null } },
];

/** The entry for a slug, or null. */
export const translatedEntry = slug => TRANSLATED.find(t => t.slug === slug) || null;
/** The served entries, in TRANSLATED order. */
export const servedTranslated = () => TRANSLATED.filter(t => t.served);
/** The folder a held book is built into, and a served book's lists are written to (QUOTES.txt, WORKING-REFS.txt):
    VM_TRANSLATIONS/<from>/built (outside the repository). */
export const heldOut = t => join(VM_TRANSLATIONS, t.from, 'built');
/** The book.json a translated book is built from. */
export const sourceBook = t => join(VM_TRANSLATIONS, t.from, 'book.json');

const fold = p => (process.platform === 'win32' ? p.toLowerCase() : p);
/** Whether a path is the repository's root or lies below it: the real path of its nearest existing ancestor (so a
    link or a junction is followed), compared case-folded on Windows. */
export function insideRepo(p) {
  let at = resolve(p);
  while (!existsSync(at)) {
    const up = dirname(at);
    if (up === at) break;
    at = up;
  }
  const real = fold(existsSync(at) ? realpathSync.native(at) : at).replace(/[\\/]+$/, '');
  const root = fold(realpathSync.native(ROOT)).replace(/[\\/]+$/, '');
  return real === root || real.startsWith(root + '\\') || real.startsWith(root + '/');
}
