// The Bibliotheca shelf: the books Augmented Books reads (their original texts public domain), one entry each, with everything the build needs
// to fetch, split and tag a book, the rights finding that lets PRP redistribute it, and the tagging decisions a human
// took after reading the tagger's report. This file is the one place a book is described; the scripts read it.
//   build-book.mjs  downloads the Gutenberg text, cuts its boilerplate, splits chapters and paragraphs, tags, writes
//   tag-terms.mjs   re-tags a built book in place (after a decision is added here) and prints the report again
// Built files: bibliotheca/data/books/<slug>.json (the data contract is in build-book.mjs) and bibliotheca/data/index.json.
// The books share one lake: the entities a book's cast feeds it (cast.mjs; the Prince's brought Africa, Asia, Sicily,
// Septimius Severus and the Kingdom of Naples) are terms of every book that names them, and a decision here may name
// one (Smith's and Gibbon's Kingdom of Naples is the Prince's cast's). So a cast record dropped, moved to another
// entity or made book-only changes the other books' terms at their next re-tag, and a decision naming an entity no
// cast or module feeds any longer stops tag-terms.mjs: after a change to a cast, re-tag every book and read the counts.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wordCount } from '../../kino/lib/text.js';
import { servedTranslated } from './translated.mjs';
import { SHELF_IDS } from '../lib/marks.js';
import { expandBook, compactBook, isCompact } from '../lib/terms.js';
import { ideaDecisions } from './ideas.mjs';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DATA = join(ROOT, 'bibliotheca', 'data');
export const BOOKS = join(DATA, 'books');
export const INDEX = join(DATA, 'index.json');
// Downloaded source files are kept here between builds and never committed (cache/.gitignore): a Project Gutenberg
// file carries the trademark and licence that the built book must not.
export const CACHE = join(ROOT, 'bibliotheca', 'scripts', 'cache');
// The most a book file may weigh: the page loads a book in one go. The largest on the shelf is a volume of Gibbon,
// text and notes whole; build-book.mjs stops over it and the data test checks every file. A term cost some 54 bytes
// in the full form (its keys, QID and label every time), so a cast of Gibbon's own, thousands of terms more, would
// have needed a volume split; since December 2026 a file stores its terms in the smaller form (bibliotheca/lib/terms.js:
// each entity once in a table at the head, a term only its place and its entity's key, some 12 bytes), and volume I
// with every name its cast settles weighs about 1.83 MB.
export const MAX_BYTES = 2 * 1024 * 1024;

// Tagging decisions that leave strings untagged (decisions below): untag('Italy', 'Greece') is { Italy: null, Greece: null }.
const untag = (...names) => Object.fromEntries(names.map(n => [n, null]));
// A decision for one place in a book (11 December 2026): its key is the paragraph's id in the book file, a colon and the
// string as it stands there, case and all ("c26-p22: Larisa"), and " #2" after it for the second time the string stands
// in that paragraph (an occurrence must be given when it stands more than once); its value an entity's QID or null, so
// untag('c26-p22: Larisa') leaves that one Larisa untagged and 'c24-p35: Cuma #2': 'Q243456' sends the second Cuma of
// c24-p35 to Cumae. It wins over the book's other decisions and over the tagger's choice for that span alone; every other
// term of the paragraph is tagged as before (tag-terms.mjs, the header). Its entity must be in the book's lake (a QID the
// lake has, or the book's own cast gives), and comes into the book by that place alone. A place decision that stops
// standing (the book rebuilt, the paragraph renumbered) fails the data test of the shipped shelf and is listed in the
// tagger's report. Use one where a book uses one name in two senses, rather than a phrase around it: a phrase left
// untagged blocks every other name inside it.
// Many places of one string at once: at('Tacitus', null, 'c12-p09', 'c12-p11#2') is { 'c12-p09: Tacitus': null,
// 'c12-p11: Tacitus #2': null } (the same keys written out; '#2' is the second time the string stands there).
const at = (string, qid, ...places) => Object.fromEntries(places.map(p => {
  const [id, n] = p.split('#');
  return [`${id}: ${string}${n ? ` #${n}` : ''}`, qid];
}));
// Present-day states the lake has under their exact names, which the tagger therefore lets through whatever the book's
// era, and which every book here written before 1900 uses for something older: a region, a Roman province, a colony,
// a kingdom gone since (the Prince's Italy and Greece). The data test would refuse most of them (first dated after
// the text); those it would let pass (Libya 1551, Netherlands 1795) are as wrong. A book that means one of these as the
// lake has it, or has a better entity for it, says so in its own decisions instead.
const LATER_STATES = ['Italy', 'Greece', 'Egypt', 'Syria', 'Armenia', 'India', 'Cyprus', 'Ireland', 'Israel', 'Libya',
  'Mauritania', 'Yemen', 'Albania', 'Jordan', 'Lebanon', 'Iran', 'Turkey', 'Malta', 'Morocco', 'Oman', 'Ethiopia',
  'Croatia', 'Lithuania', 'Finland', 'Iceland', 'Norway', 'Senegal', 'Mauritius', 'Maldives', 'Grenada', 'Dominica',
  'Guyana', 'Peru', 'Ukraine', 'Netherlands', 'Austria', 'Niger', 'New Zealand', 'Guinea', 'Madagascar', 'Australia',
  'South Africa', 'Panama', 'Cape Verde', 'Seychelles', 'Faroe Islands', 'Cameroon', 'Solomon Islands', 'Jamaica',
  'Cuba', 'Angola', 'Germany', 'France'];
// Idioms in which "liberty" is leave or room to act, not the political liberty that is the lake's entry (Q2979): "at
// liberty to", "set at liberty", "take the liberty of". The entry came into the lake with the Master Index block of
// 4 December 2026, and the re-tag that followed read every one of its matches in every book (Smith has fourteen of
// these, Gibbon twelve, Böhm-Bawerk six); a book that uses them leaves them untagged, with any of its own beside.
const LIBERTY_IDIOMS = ['at liberty', 'take the liberty', 'took the liberty', 'taking the liberty', 'takes the liberty'];

/* Rights. A book is written only when both `us` and `uk` say "pd", and build-book.mjs also checks that the dates
   bear the finding out (checkRights below): in the UK copyright lasts until 70 years after the death of the author,
   and of the translator for a translation (CDPA s.12), and of anyone else whose words an edition carries (`editors`:
   an editor's notes and introduction, a preface), so a death year d means public domain from 1 January d + 71;
   in the US a work published before 1978 is in the public domain at most 95 years after its publication: that is the
   longest term any of them can have, and only those published from 1923 that were still protected in 1998 had it
   (the 1998 extension); earlier ones ran out sooner, a 1908 publication by 31 December 1983 at the latest (28 years
   and a renewal, extended to 75 in all). So a publication year before this year − 95 is a safe test; a later one
   fails it whatever its true term, so no book published after 1977 is cleared by its date alone (Cornell, "Copyright
   Term and the Public Domain"). `basis` says it in words, `checked` is the day the finding was made. The research
   report behind these findings is the Bibliotheca feasibility report of 30 October 2026. */

/* The History of the Decline and Fall of the Roman Empire, in six volumes: one book file each (decline-and-fall-1 …
   -6), which `set` ties into one work, described once here. The edition is Henry Hart Milman's (1838–39, revised 1845),
   with the notes of Gibbon, of François Guizot ("G.") and F. A. W. Wenck ("W."), both translated by Milman, and his
   own ("M."); in Chapter XLIV, on the Roman law, "W." is L. A. Warnkönig, whose notes to the French translation of the
   chapter (Liège, 1821) Milman inserted, two of them Gustav Hugo's ("Hugo.—W."), and the chapter opens on Milman's own
   note on his sources, set apart from Gibbon's first paragraph (volume IV's `fix`, `editors` and `carries`). Project
   Gutenberg #731–736, the 1996 set made with every note (the file of the complete work, #25717,
   says so; the 1997 set, #890–895, has no notes in its first five volumes, and #25718 and #25719 are other books).
   The Gutenberg volumes divide the 71 chapters as Milman's do: I–XV, XVI–XXVI, XXVII–XXXVIII, XXXIX–XLVIII, XLIX–LVIII,
   LIX–LXXI (Gibbon's quartos ended the first volume at XVI and the fifth at LVII). Each volume's `work.published` is the
   latest year its chapters first appeared (I–XV in 1776; XVI–XXXVIII in 1781, though XVI closed the quarto of 1776;
   the rest in 1788), the year the era rule tags it by; its era is the span its chapters narrate.
   The layout: a volume's text starts after its contents list (`start`), its chapters are numbered by Gibbon through
   the six (n = 1–71), and each opens on a heading block of the Gutenberg's short title ("Chapter V: Sale Of The Empire
   To Didius Julianus.—Part I.") and then Gibbon's own long title, which is the title kept (in sentence case, by his
   own usage: "Public sale of the empire to Didius Julianus by the Prætorian guards—Clodius Albinus in Britain …").
   The Gutenberg cuts every chapter into parts ("Part II", "Part III" …) that are no divisions of Gibbon's; they are
   joined again. The notes stand after the paragraph that cites them as "12 (return) [ … ]", running over blocks to the
   closing bracket when a later editor's note follows Gibbon's, and the paragraph has "12" (or "12a") standing on its
   own: both become "[12]". Their numbers are the edition's (Gibbon's through each chapter, the editors' insertions
   numbered after the note they follow: 82 then 821), so a reference such as Milman's "see Gibbon, note 16 to chap. L"
   still finds its note. No block is verse: the files' few indented blocks are quotations rewrapped as prose. */
const GIBBON = {
  author: { name: 'Edward Gibbon', qid: 'Q161841', born: 1737, died: 1794 },
  editors: [
    { name: 'H. H. Milman', died: 1868, role: 'editor: notes and preface (1838–39, revised 1845), with his translations of Guizot’s and Wenck’s notes' },
    { name: 'François Guizot', died: 1874, role: 'notes to his French edition (1812), translated by Milman' },
    { name: 'F. A. W. Wenck', died: 1810, role: 'notes to the German translation (1779–), translated by Milman' },
  ],
  set: { slug: 'decline-and-fall', title: 'The History of the Decline and Fall of the Roman Empire', volumes: 6 },
  published: 1845,
  chapter: { heading: /^\s*Chapter ([IVXLC]+)[:.]/, title: 'next', continued: /Part\s*([IVX]+)\.?$/, case: 'text' },
  // Tagging decisions shared by the six volumes (see the Prince's for the form); each volume adds its own, for the
  // words whose meaning moves with the centuries the volume covers (Rome, Germany, Mahomet, Athens).
  decisions: {
    // Come to the lake by a relation of another book's entity (16 December 2026: Heine's, Manzoni's) and not read here.
    'Lord Byron': null, 'Walter Scott': null, Agrigentum: null,
    ...untag(...LATER_STATES, 'Spain', 'Mexico', 'Brazil', 'Canada', 'Romania'),
    // Gibbon's own day, which his text and his notes compare: France is the kingdom of 1788, Hungary the Habsburg
    // kingdom (not the republic the lake has under the bare word), the Swiss the Old Confederacy.
    France: 'Q70972',
    Hungary: 'Q171150',
    Switzerland: 'Q435583', Swiss: 'Q435583',
    // England keeps the entry it has had, the Kingdom of England (the main session's decision of 6 December 2026, as for
    // The Wealth of Nations): the lake has gained an England (Q21) that a re-tag would otherwise move its 119 mentions to.
    England: 'Q179876',
    // "The second, or German Empire of the West" is Charlemagne's and the Ottos', not the empire of 1871.
    'German Empire': 'Q12548',
    // Gibbon's "reformation" is a reform in lower case far more often than his Reformation of the sixteenth century,
    // which the books' rule therefore leaves untagged (a one-word name the book writes in lower case more often:
    // tests/bibliotheca-data.test.mjs; the re-tag after VM's canon list, 25 November 2026).
    Reformation: null,
    // Places the lake's match gets wrong here: Byzantium is the city before Constantine, not the empire named after
    // it; Caledonia, Alba and "Scot" are the Roman north of Britain and its people, not the kingdom of 843; "Saxony" is
    // Charlemagne's and the Saxons', not the Electorate; "Man" is Beausobre's "Hist. de Man[ichée]"; "States" is not the
    // United States, nor Valencia the modern region, nor Tonquin (Tonkin) the French protectorate; Neapolis is Sichem
    // (Nablus) or the Neapolis of Cyprus, not Naples, which Gibbon calls Naples.
    ...untag('Byzantium', 'Caledonia', 'Alba', 'Scot', 'Saxony', 'Man', 'States', 'Valencia', 'Tonquin', 'Tonkin', 'Neapolis'),
    // Abyssinia is most often the Aksumite kingdom of the fourth to sixth centuries (Frumentius, Justinian's Negus and
    // the silk trade, Abrahah), which the lake has no entry for, not the Ethiopian Empire of 1270 to 1975 (Q207521), a
    // polity whose click opens the Omni-Map on those years; so the word is left untagged, as it was until that entry
    // came into the lake on 21 November 2026 (review D2). To be looked at again once a Kingdom of Aksum entry exists.
    Abyssinia: null,
    // "The kingdom of Naples" is the Kingdom (Gibbon's own day's, or the Normans' and Angevins'), the entity the
    // Prince's cast feeds the lake; the bare "Naples" is the city as often, and is left to the lake.
    'kingdom of Naples': 'Q173065',
    // Namesakes of the lake's entities: Saint-Martin, the orientalist of Milman's notes ("St. Martin note to Le Beau");
    // the emperor Zeno and Zeno the Stoic, not Zeno of Elea; Hero and Leander; bishop Eudoxus; Olof Celsius the
    // runologist; T. S. Bayer the orientalist, not the company; the promontory Capella; William von Humboldt; the
    // Trinity, Unity and Independence of the text, not a nuclear test and two parties; Ceres the goddess, not the
    // dwarf planet; the "Tenth"; Hume's "Natural History" of Religion; geographies that are other men's books.
    ...untag('St. Martin', 'Zeno', 'Hero', 'Eudoxus', 'Celsius', 'Bayer', 'Capella', 'Humboldt', 'Republic', 'Trinity',
      'Unity', 'Independence', 'Morena', 'Colossus', 'Ceres', 'Tenth', 'Natural History', 'Geography', 'Geographia'),
    // The notes' "Elements" are Heineccius' of Germanic and civil law, Taylor's of civil law and Watson's of chemistry,
    // never Euclid's.
    ...untag('Elements'),
    // Antiochus is half a dozen Seleucid kings and imperial officials, not Antiochus III alone; Alexander III is the
    // pope of 1159; the Two Sicilies are the medieval kingdom, not the Bourbons' of 1816 (a string left untagged is
    // left whole, so the lake's alias "Sicilies" inside it is not a term either: tag-terms.mjs).
    ...untag('Antiochus', 'Alexander III', 'Two Sicilies'),
    // "Oxon." in a reference is Oxford as a place of printing, and the lake's alias would end a term on its full stop.
    ...untag('Oxon.'),
    // Gibbon's Bulgaria is the Bulgarians' kingdoms of the seventh to fourteenth centuries and the Roman Mæsia ("the
    // kingdom of Bulgaria was destroyed", "the second kingdom of Bulgaria"), his Georgia the Caucasian Iberia ("Iberia,
    // or Georgia") and twice Virgil's Georgics ("the 1st Georgia"): the lake has only the states of 1878 and 1991 under
    // the bare words, and no older Bulgaria or Georgia, so both are left untagged (Wikidata dated them so in 2026).
    ...untag('Bulgaria', 'Georgia'),
    // Russia, where Gibbon speaks of his own day and Milman of 1845 ("Russia now assumes the form of a powerful and
    // civilized empire", "the empire of Russia", "Dorpat in Russia"), is the Russian Empire (1721–1917), not the
    // federation the lake now has under the bare word; the medieval Russia of volumes V and VI is left untagged there,
    // and so is the "Polish Russia" (Red Ruthenia) of chapter XLVIII.
    Russia: 'Q34266',
    ...untag('Polish Russia'),
    // Namesakes of thinkers the lake has gained: Malchus is the Byzantine historian ("the historian Malchus") or Jerome's
    // monk, never Porphyry, whose birth name the lake has as an alias; Gregorius is Gregory of Tours ("Gregorius
    // Florentius Georgius"), Bar-Hebraeus and the popes Gregory II and III, never Gregory of Nyssa; "Scotus" is the
    // chronicler Marianus Scotus, not Eriugena; Porphyry of Gaza is the bishop, and "the Porphyry of Egypt" the stone.
    // Attalus is Priscus Attalus, the emperor Alaric made (chapter XXXI), and the hostage whose escape Gregory of Tours
    // tells (chapter XXXVIII), never the Stoic philosopher who is the lake's only Attalus.
    ...untag('Malchus', 'Gregorius', 'Scotus', 'Porphyry of Gaza', 'Porphyry of Egypt', 'Attalus'),
    // "St. Paul" is the apostle, except in these: St. Paul's Cathedral (Milman's measure), the geographer Charles de
    // St. Paul, Paul of Constantinople, the church and the gate of St. Paul at Rome and the altar of his basilica, and
    // the crusader count of St. Paul (Saint-Pol); the church of St. John the Baptist at Constantinople is the church,
    // not the saint; the Société de Jesus is the Jesuits' order, not Jesus.
    ...untag('St. Paul’s Cathedral', 'Charles de St. Paul', 'St. Paul of Constantinople', 'church of St. Paul', 'gate of St. Paul',
      'altar of St. Paul', 'count of St. Paul', 'church of St. John the Baptist', 'Société de Jesus'),
    // The Sea of Japan is the sea (chapter XXVI), not the Tokugawa shogunate that is Gibbon's Japan elsewhere.
    ...untag('Sea of Japan'),
    // The re-tag of 4 December 2026, after the Master Index block brought Augustus, liberty, monarchy and the Roman
    // Kingdom into the lake, each match read in every volume. Augustus is the first emperor, but Gibbon's "title of
    // Augustus" (37 times), "rank", "name" and "dignity of Augustus", "the titles of Cæsar and Augustus" and the
    // acclamations "Julian Augustus", "Tacitus Augustus" are the imperial title, which every emperor after him bore
    // ("Antoninus Augustus" is the jurist Antonio Agustín's Latin name, "Auxerat Augustus" a poet's Severus); Philip
    // Augustus is Philip II of France, eight times in volumes V and VI. "The Roman monarchy" is the empire under the
    // emperors, not the kingdom of Rome before 509 BC (the Roman Kingdom, which the words reach); "the monarchy of
    // heaven" is the Trinity's. Milman's citations "Middle Ages, vol. i.", "Hallam's Middle Ages" are Hallam's book, not the
    // period (no Hallam is a term of these volumes, so the longer strings take nothing else away). "My
    // liberty" is Gibbon's own leisure after the History (the Preface).
    ...untag(...LIBERTY_IDIOMS, 'my liberty', 'title of Augustus', 'titles of Augustus', 'rank of Augustus', 'name of Augustus',
      'names of Augustus', 'dignity of Augustus', 'honors of Augustus', 'titles of Cæsar and Augustus', 'titles of Caesar and Augustus',
      'titles of Cæsar or Augustus', 'names of Cæsar and Augustus', 'honors of Cæsar and Augustus', 'appellation of Caesar and Augustus',
      'titles of emperor and Augustus', 'names of Emperor and Augustus', 'Augustus and Emperor', 'Julian Augustus', 'Tacitus Augustus',
      'Licinius Augustus', 'Romulus Augustus', 'Invincible Augustus', 'Antoninus Augustus', 'Auxerat Augustus', 'Philip Augustus',
      'Roman monarchy', 'monarchy of heaven', 'Middle Ages, vol', 'Middle Ages, iii', 'Hallam’s Middle Ages', 'Hallam Middle Ages'),
    // The second readers of 5 December 2026, each match read in its paragraph (scratchpad mi-block/fix/ctx2.mjs). More of
    // the imperial title: "the title of Cæsar, and afterwards that of Augustus" (c13-p08), "that of Augustus from the
    // senate" (c10-n92), a man "created", "declared" or "saluted Augustus", "the vacant place of Augustus", "the rank of
    // Caesar, or Augustus", "of Cæsar or of Augustus", "Sebastos or Augustus", "the commands of Augustus" (c22-p11),
    // "the purple of Augustus", "the character, of Augustus" (c69-p69), and the Latin "Subrisit Augustus" and
    // "semper Augustus" of later emperors (Anthemius in c36-n107). The bare "that of Augustus" is not one of them: it is the first emperor in
    // c02-n35, c03-n18 and c20-p105.
    ...untag('afterwards that of Augustus', 'that of Augustus from the senate', 'created Augustus', 'declared Augustus',
      'saluted Augustus', 'place of Augustus', 'rank of Caesar, or Augustus', 'Cæsar or of Augustus', 'Sebastos or Augustus',
      'commands of Augustus', 'purple of Augustus', 'character, of Augustus', 'Subrisit Augustus', 'semper Augustus'),
    // The popes' rule over the Church, "the papal monarchy" (c49-p44, c69-p16), "the monarchy, of the church" (c66-p44)
    // and "the spiritual and temporal monarchy of the popes" (c49-p91), is not the form of government that is the lake's
    // monarchy.
    ...untag('papal monarchy', 'monarchy, of the church', 'monarchy of the popes'),
    // A man's own freedom of person, not political liberty: his "life and liberty" (eight times), "the liberty of choice"
    // of a religion or a successor (eight times), what a freed slave "acquired with his liberty" (c02-p74), and a man who
    // lost, recovered or had restrained "his liberty" (c41-p169, c42-p54, c56-p54, c58-p195, c59-p119). A city's or a
    // people's liberty ("her liberty", Rome's) stays.
    ...untag('life and liberty', 'liberty of choice', 'acquired with his liberty', 'his rank, his liberty', 'recovered his liberty',
      'his liberty restrained', 'restitution of his liberty', 'lost his liberty'),
  },
};
const VOLUME = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
const toRoman = n => [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  .reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
// `editors` and `carries`: others whose words one volume alone carries, and the clause of the rights finding that names
// them (volume IV's chapter XLIV has Warnkönig's notes, and Hugo's through him).
function gibbon(volume, { gutenberg, first, count, start, written, published, appeared, era, front, fix, lower, drop, editors = [], carries = '', decisions = {} }) {
  const [a, b] = [first, first + count - 1].map(toRoman);
  return {
    slug: `decline-and-fall-${volume}`,
    title: `The History of the Decline and Fall of the Roman Empire, Volume ${VOLUME[volume]}`,
    author: { ...GIBBON.author },
    translator: null,
    editors: [...GIBBON.editors, ...editors].map(e => ({ ...e })),
    set: { ...GIBBON.set, volume },
    work: { qid: 'Q313030', written, published },
    era,
    gutenberg,
    published: GIBBON.published,
    edition: `H. H. Milman’s edition, volume ${volume} of 6`,
    rights: {
      us: 'pd', uk: 'pd',
      basis: `Edward Gibbon died on 16 January 1794 and the editor Henry Hart Milman on 24 September 1868; the edition also carries `
        + `the notes of François Guizot (died 1874) and F. A. W. Wenck (died 1810), which Milman translated${carries ? `, ${carries}` : ''}, so the last UK term (life plus `
        + `70 years, CDPA s.12) ended on 31 December 1944. This volume’s chapters (${a}–${b}) were first published in ${appeared}, and Milman’s `
        + 'edition in 1838–39, revised in 1845 (the text here: his preface is dated June 1845); every work published before 1931 is in the '
        + 'public domain in the United States. Project Gutenberg #731–736 are the six volumes with the notes (the file of the complete work, '
        + '#25717, says so); #890–895 are a second set with no notes in its first five volumes, and #25718 and #25719 are other books. The '
        + 'Project Gutenberg licence allows the text to be used freely once its header, footer and licence are removed '
        + '(gutenberg.org/policy/license.html).',
      checked: '2026-10-31',
    },
    layout: {
      start, ...(fix ? { fix } : {}), ...(front ? { front } : {}), ...(lower ? { lower } : {}), ...(drop ? { drop } : {}),
      chapter: { ...GIBBON.chapter, first, count },
      notes: 'return', verse: false, indent: 6,
    },
    decisions: { ...GIBBON.decisions, ...decisions },
  };
}

/* An Inquiry into the Nature and Causes of the Wealth of Nations, in its first edition's two volumes (Books I–III, Books
   IV–V; London: W. Strahan and T. Cadell, 9 March 1776): one book file each (wealth-of-nations-1, -2) tied by `set`,
   since the whole, 380,000 words, is more than one file may weigh (MAX_BYTES) however it is set. The edition is
   Project Gutenberg eBook #3300, which does not name the printing it was made from; it has the chapter Smith added to
   the third edition of 1784 (Book IV, Chapter VIII), so it is that edition's text or a later one's, and no editor's
   introduction or notes. The work's era runs from the Peace of Paris (1763), which ended "the late war" the book keeps
   returning to, to its publication.
   The layout: five books of chapters numbered within each (n = book × 100 + chapter: Book I, Chapter X is 110, unique
   across the two volumes), every line of the text indented six spaces. "BOOK II." and "CHAPTER I." stand flush left
   with their titles in capitals on the lines after them. Books II and IV open with an introduction of their own (200,
   400; Book II's is headed "INTRODUCTION.", Book IV's is not). The parts, articles and digressions inside chapters
   (Book I, Chapter XI's "Digression concerning the variations in the value of silver", Book V's "Part III … Article
   I") are paragraphs of their chapters. The tables of the prices of wheat at the end of Book I, and the accounts of the
   appendix, keep their lines; the file heads the first "# PRICES OF WHEAT", its only "#". */
function smith(volume, { start, end, parts, chapters, sections, decisions = {} }) {
  return {
    slug: `wealth-of-nations-${volume}`,
    title: `The Wealth of Nations, Volume ${VOLUME[volume]}`,
    author: { name: 'Adam Smith', qid: 'Q9381', born: 1723, died: 1790 },
    translator: null,
    set: { slug: 'wealth-of-nations', title: 'The Wealth of Nations', volume, volumes: 2 },
    work: { qid: 'Q233562', written: 1776, published: 1776 },
    era: [1763, 1776],
    gutenberg: 3300,
    published: 1784,
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Adam Smith died on 17 July 1790, so the UK term (life plus 70 years, CDPA s.12) ended on 31 December 1860. The Wealth of '
        + 'Nations was first published in 1776, in two volumes (London: W. Strahan and T. Cadell), the division kept here; this text has '
        + 'the chapter Smith added to the third edition of 1784 (Book IV, Chapter VIII, "Conclusion of the mercantile system"), and every '
        + 'work published before 1931 is in the public domain in the United States. The Gutenberg file does not name the printing it was '
        + 'made from, but it carries no editor’s introduction or notes: the words are Smith’s alone. The Project Gutenberg licence allows '
        + 'the text to be used freely once its header, footer and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-10-31',
    },
    layout: {
      ...(start ? { start } : {}), ...(end ? { end } : {}),
      indent: 6,
      fix: [['      # PRICES OF WHEAT', '      PRICES OF WHEAT']],
      sections,
      part: { heading: /^BOOK ([IVX]+)\.$/, label: 'Book', title: 'block', count: parts },
      chapter: { heading: /^CHAPTER ([IVXL]+)\.$/, title: 'block', within: true, count: chapters },
      intro: { title: 'Introduction', drop: /^\s*INTRODUCTION\.$/ },
      tables: true,
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES, 'Mexico', 'Brazil', 'Canada', 'Paraguay', 'Georgia'),
      // Smith's Europe of 1776: France is the kingdom, Germany the Empire's lands, Prussia the kingdom of 1701, Hungary
      // the Habsburg kingdom, Switzerland the Old Confederacy, Turkey the Ottoman Empire; his Rome is ancient Rome.
      // (Georgia, Canada, Brazil, Mexico and Paraguay are colonies here, not the states of the lake's records.)
      France: 'Q70972', Germany: 'Q12548', Prussia: 'Q27306', Hungary: 'Q171150',
      Switzerland: 'Q435583', Swiss: 'Q435583', Turkey: 'Q12560', Rome: 'Q1747689',
      // "Man" is not the Isle of Man; St Augustine's is the abbey at Canterbury; Alexander III is the king of Scots;
      // Zeno of Citium, not of Elea (whom Smith names in full); Tonquin is not the French protectorate.
      ...untag('Man', 'St Augustine', 'Alexander III', 'Zeno', 'Tonquin'),
      // Smith's Naples is the Kingdom ("the expedition of Charles VIII. to Naples", "the kingdom of Naples"), which the
      // Prince's cast feeds the lake; the lake's bare word was the city.
      Naples: 'Q173065',
      // Smith's Russia is the empire of his day ("the empire of Russia", "the peace between Russia and Turkey"), not the
      // federation the lake now has under the bare word; the Russia company is the Muscovy Company of merchants.
      Russia: 'Q34266',
      ...untag('Russia company'),
      // "At liberty to sell", "set at liberty" (LIBERTY_IDIOMS): leave, not liberty (the re-tag of 4 December 2026).
      // The labourer who "must always lay down the same portion of his ease, his liberty, and his happiness" (volume I,
      // c105-p07) gives up his own leisure, not political liberty (the second readers of 5 December 2026). Volume II's
      // "this liberty" and "the liberty of exporting" are the liberty of trade Smith argues for, and keep the tag.
      ...untag(...LIBERTY_IDIOMS, 'ease, his liberty'),
      // The countries keep the entries they had before the casts (the main session's decision of 6 December 2026), so
      // that their mentions gather on one entry whatever the lake learns: England is the Kingdom of England (the lake
      // gained an England, Q21, with no mentions, which would otherwise take the word), Great Britain the kingdom of
      // 1707, Scotland and Wales the countries, and the others as they were. Smith's Ireland is the Kingdom of Ireland
      // of 1542–1800 ("the union with Ireland", "the common people of Ireland"), and his Britain the kingdom of 1707;
      // his Holland the Dutch Republic ("the republican governments of Holland", "the trade of Holland"), except where
      // he names the province ("The province of Holland"), which the lake has no entry for. The church of Rome is the
      // Catholic Church ("the constitution of the church of Rome"), not ancient Rome, which the lake gives the word.
      England: 'Q179876', 'Great Britain': 'Q161885', Britain: 'Q161885', Scotland: 'Q22', Wales: 'Q25', Spain: 'Q29',
      Portugal: 'Q45', Poland: 'Q172107', China: 'Q29520', Japan: 'Q205662', Sweden: 'Q34', Denmark: 'Q35', Persia: 'Q83311',
      Castile: 'Q217196', Ireland: 'Q215530', Holland: 'Q170072', ...untag('province of Holland'), 'church of Rome': 'Q9592',
      // From volume I's cast of 6 December 2026 (bibliotheca/data/cast/wealth-of-nations-1.json, whose overrides say who
      // each is), the names both volumes use one way: Smith's Romans are the ancient Romans, his America the New World
      // ("the discovery of America"), his Elizabeth Elizabeth I by her statutes ("the 5th of Elizabeth"), his Mr Hume and
      // Mr Locke David Hume and John Locke, his Lyons Lyon; Cochin China is Cochinchina, not China, whose word the lake
      // tags inside it; New Granada the viceroyalty, the South-sea company the South Sea Company of 1711, the Hanseatic
      // league and the Hanse Towns the Hanseatic League. Virginia and Maryland are the colonies of 1776 ("In Virginia and
      // Maryland, the cultivation of tobacco is preferred"), not the present states.
      Romans: 'Q1747689', America: 'Q828', Elizabeth: 'Q7207', Hume: 'Q37160', Locke: 'Q9353', Lyons: 'Q456',
      'Cochin China': 'Q505503', 'New Granada': 'Q8965', 'South-sea company': 'Q1210696', 'Hanseatic league': 'Q42908', 'Hanse Towns': 'Q42908',
      Virginia: 'Q1070529', Maryland: 'Q2452027',
      ...decisions,
    },
  };
}

/* Böhm-Bawerk's Kapital und Kapitalzins in William Smart's translation: Capital and Interest (the history and criticism of
   the theories, 1884; London, 1890) and The Positive Theory of Capital (1889; London, 1891). Neither is on Project
   Gutenberg, so the text is the Internet Archive's scan of the University of Toronto's copy (`scan`), its OCR checked
   word by word against Econlib's transcription of the same edition (`econlib`, its pages `files`), which says "The text
   of this edition is in the public domain", and against the OCR of a second copy (`witness`: Harvard's copy of the 1890
   edition, scanned by Google; Duke's copy of the 1923 reprint): bibliotheca/scripts/scan-text.mjs aligns them, keeps
   the scan's word where it and Econlib agree, Econlib's where the OCR misread, and the scans' where both read a word
   Econlib's own OCR got wrong ("aides" for "sides", "œ100" for "£100") or dropped; and it takes the
   chapters, paragraphs, the notes and their marks from Econlib's pages, leaving out Econlib's own matter (its
   bracketed editorial notes and cross-references, its links and headings). The edition's notes, numbered on each
   page, run 1, 2 … through each chapter here, each after the paragraph that cites it; Smart's are signed "W. S.". The
   two books' rights finding is one: Böhm-Bawerk and Smart died in 1914 and 1915. `copy` and `printing` say which copy
   was scanned and what it is ("the University of Toronto’s copy of the London edition", "Macmillan, 1890");
   `second` is the second copy, and what its record says of its rights (the Internet Archive's records of the two
   Toronto scans give no copyright status: the books are free by the dates alone). */
function bohmBawerk({ slug, title, work, era, published, edition, scan, econlib, files, pages, witness, cut, fix, copy, printing, second, sections, books, chapters, proper, lower, decisions }) {
  return {
    slug, title,
    author: { name: 'Eugen von Böhm-Bawerk', qid: 'Q311535', born: 1851, died: 1914 },
    translator: { name: 'William Smart', died: 1915 },
    work, era, published, edition,
    scan: {
      id: scan, econlib: `https://www.econlib.org/library/BohmBawerk/${econlib}.html`, files, pages, witness, ...(cut ? { cut } : {}), ...(fix ? { fix } : {}),
      licence: `Internet Archive scan ${scan}, ${copy} (${printing}), `
        + `its OCR checked word by word against Econlib’s transcription of the same edition (econlib.org/library/BohmBawerk/${econlib}.html), `
        + `which states that the text of this edition is in the public domain, and against the OCR of a second copy (archive.org/details/${witness}). `
        + 'The words are the edition’s; Econlib’s own notes, links and layout are not used.',
    },
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Eugen von Böhm-Bawerk died on 27 August 1914 and the translator William Smart on 19 March 1915 (Edwin Cannan’s obituary '
        + 'of him, Economic Journal, 1915), so the last term in Ireland and the UK (life plus 70 years: Copyright and Related Rights Act '
        + `2000, s.24; CDPA s.12) ended on 31 December 1985. ${published === 1890 ? 'Smart’s translation was published in London by Macmillan in 1890'
          : `Smart’s translation was published in London by Macmillan in 1891 and reprinted in New York by G. E. Stechert in ${published}, the printing scanned here`}, `
        + 'and every work published before 1931 is in the public domain in the United States. The text is from the Internet Archive’s '
        + `scan of ${copy} (archive.org/details/${scan}), whose record gives no copyright status, read against a second copy `
        + `(archive.org/details/${witness}), ${second}; Econlib, whose `
        + 'transcription the OCR was checked against, says that the text of this edition is in the public domain, and none of Econlib’s own '
        + 'matter is used.',
      checked: '2026-11-07',
    },
    layout: {
      sections,
      part: { heading: /^BOOK ([IVX]+)$/, label: 'Book', title: 'block', count: books },
      chapter: { heading: /^CHAPTER ([IVX]+)$/, title: 'block', within: true, count: chapters },
      // tables of every size, Carey's of one row too (build-book.mjs): scan-text.mjs sets the cells of Econlib's
      // tables in columns, in a quotation or a note as well
      notes: 'bracket', verse: false, tables: 'rows', ...(proper ? { proper } : {}), ...(lower ? { lower } : {}),
    },
    // Tagging decisions (see the Prince's for the form), the two books' and each one's own.
    decisions: {
      ...untag(...LATER_STATES),
      // The economists by the names the books give them, which the lake has in full only. Smith is Adam Smith in
      // both; the bare "Say" is left alone, since a sentence may open on the verb ("Say, then, that …"), and so is
      // "Mill" (James Mill in Book V of the history, J. S. Mill elsewhere); the Physiocrats are physiocracy.
      'Böhm-Bawerk': 'Q311535', Smith: 'Q9381', Ricardo: 'Q160270', Malthus: 'Q13526', Marx: 'Q9061', Menger: 'Q84177',
      Hume: 'Q37160', Bentham: 'Q60887', Quesnay: 'Q13575', Locke: 'Q9353', Proudhon: 'Q5749', 'J. B. Say': 'Q13513',
      Physiocrats: 'Q183244', physiocrats: 'Q183244', Grotius: 'Q154959',
      // Böhm-Bawerk's Rome is the ancient city and its law, his Great Britain the United Kingdom of his day; England
      // in the 1880s has no entry of its time (the lake's is the kingdom of 927–1707). "Man" is mankind, not the Isle;
      // "Elements" are other men's books (Elements of Political Economy); Brutus, John Murray (the publisher) and
      // Walker (Francis A. Walker, the economist) are not the lake's Samuel Morse, John Murray and John Walker.
      Rome: 'Q1747689', 'Great Britain': 'Q174193',
      ...untag('England', 'Man', 'Elements', 'Élements', 'Brutus', 'John Murray', 'Walker'),
      // "At liberty to", "take the liberty of" (LIBERTY_IDIOMS): leave, not liberty (the re-tag of 4 December 2026).
      ...untag(...LIBERTY_IDIOMS),
      ...decisions,
    },
  };
}

// The openings of the twelve parts after the first that the edition of Burke's Reflections sets apart by a row of
// asterisks, as the file has them up to the words that title them here (its entry's layout, below): [number, words].
const BURKE_SECTIONS = [
  ['II', 'On the forenoon of the fourth of November last'],
  ['III', 'The second claim of the Revolution Society'],
  ['IV', 'The third head of right asserted by the pulpit of the Old Jewry'],
  ['V', 'You might, if you pleased, have profited of our example'],
  ['VI', 'This unforced choice, this fond election of evil'],
  ['VII', 'If this be your actual situation'],
  ['VIII', 'The kind of anniversary sermons'],
  ['IX', 'Why do I feel so differently from the Reverend Dr. Price'],
  ['X', 'First I beg leave to speak of our Church Establishment'],
  ['XI', 'This letter is grown to a great length'],
  ['XII', 'Having concluded my few remarks on the constitution of the supreme\npower'],
  ['XIII', 'But am I so unreasonable as to see nothing at all that deserves\ncommendation'],
];
/* The licence route (content order step 8c, 18 December 2026): a work VM carries because its publisher offers it under a
   named open licence, not because its term has run out. Only Creative Commons Attribution (CC BY, any version) is
   taken: no NonCommercial, NoDerivatives or ShareAlike term, and never "free to read" (the owner's decision of
   17 November 2026 that NC and ND works are catalogue entries only; the brief of step 8c for CC BY alone). The entry
   records the licence as read: its name and version, its address, the publisher's statement in its own words, the page
   it was read on and the day (rights.licence); and the attribution the licence asks for (rights.attribution): the
   authors, the title, the journal, the year, the DOI's address, the copyright notice, the licence's address and what VM
   changed. The reader shows that attribution wherever it shows a book's rights (bibliotheca/lib/marks.js,
   licensedCredit). checkRights takes such an entry by this route alone: an entry with a licence and a public-domain
   finding, or with neither, is refused (licenceReasons). */
export const LICENSED_CHANGES = 'The text is the published version, its words unaltered and its typography set as the reader sets every text '
  + '(curled quotation marks, dashes); Vitruvian Manager adds links to the names and ideas in it, breaks it into the reader’s '
  + 'paragraphs, sets each note after the paragraph that cites it, and leaves out the keywords, the figures (their captions are kept) and any '
  + 'quotation the paper credits to another, saying so where each stood.';
const ccBy = v => `https://creativecommons.org/licenses/by/${v}/`;
/** A paper's shelf entry from its own facts: on the Papers shelf, its co-authors named with it ("co-author", as Engels
    is with the Manifesto), its rights the licence route's (above), every word of the basis made from the record. */
function licensedPaper({ slug, title, author, coauthors = [], work, era, published, paper, licence, copyright, positions, positionNone, changesAlso, decisions = {} }) {
  const version = licence.name.match(/^CC BY (\d\.\d)$/)?.[1] ?? null;
  const day = new Date(`${licence.read}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return {
    slug, title, shelf: 'papers',
    author: { ...author },
    translator: null,
    ...(coauthors.length ? { editors: coauthors.map(a => ({ ...a, role: 'co-author' })) } : {}),
    work, era, published, paper,
    rights: {
      licence: { name: licence.name, version, url: licence.url, statement: licence.statement, page: licence.page, read: licence.read, ...(licence.also ? { also: licence.also } : {}) },
      attribution: {
        authors: [author, ...coauthors].map(a => a.name), title, journal: paper.journal,
        citation: `${paper.journal} ${paper.volume}${paper.issue != null ? `(${paper.issue})` : ''}${paper.article != null ? `, article ${paper.article}` : ''}, ${paper.pages ? `pp. ${paper.pages}, ` : ''}${published}`,
        year: published, doi: `https://doi.org/${paper.doi}`, copyright, licence: licence.url, changes: LICENSED_CHANGES + (changesAlso ? ` ${changesAlso}` : ''),
      },
      // (read on the published PDF in a repository's copy where the publisher's page refused this client: paper.copy)
      basis: `Used under the Creative Commons Attribution licence, ${licence.name} (${licence.url}), which `
        + (paper.copy ? `the published PDF states on its first page, as ${paper.copy.name} holds it ` : 'the publisher’s page for the article states ')
        + `(${licence.page}, read ${day}): “${licence.statement}”${licence.also ? ` ${licence.also}` : ''} The licence lets anyone share and adapt `
        + 'the work, commercially too, provided the authors are credited, a link to the licence is given and any change is said. '
        + 'Figures, tables and long quotations the paper credits to others are not the authors’ to license and are not carried.',
      checked: licence.read,
    },
    ...(positions ? { positions } : {}), ...(positionNone ? { positionNone } : {}),
    decisions,
  };
}
const NOT_CC_BY = /non-?commercial|no-?deriv|share-?alike|\bBY-(?:NC|ND|SA)\b|\/by-(?:nc|nd|sa)\b/i;
/** The licence route's reasons, or a throw: the licence is CC BY of a version, at its own address, its statement as read
    names the Creative Commons Attribution licence and no other term, with the page and the day; the attribution has
    every field the licence asks for, and agrees with the entry; and the entry states no public-domain finding. */
export function licenceReasons(entry) {
  const r = entry.rights || {}, l = r.licence, a = r.attribution, p = entry.paper || {};
  const fail = why => { throw new Error(`${entry.slug}: ${why}`); };
  if (!l || typeof l !== 'object') fail('no licence (rights.licence)');
  if (['us', 'uk', 'eu', 'usGovernment'].some(k => k in r)) fail('a work under a licence states no public-domain finding (rights.us, uk, eu or usGovernment): it passes by one route, not both');
  const v = String(l.name || '').match(/^CC BY (\d\.\d)$/)?.[1];
  if (!v || l.version !== v) fail(`the licence "${l.name}" is not CC BY of a version (only CC BY qualifies; its version must be given)`);
  if (l.url !== ccBy(v)) fail(`the licence's address must be ${ccBy(v)}`);
  if (!/Creative Commons Attribution|\bCC[- ]BY\b/.test(l.statement || '') || NOT_CC_BY.test(`${l.statement} ${l.also || ''}`)) fail('the statement as read must name the Creative Commons Attribution licence, with no NonCommercial, NoDerivatives or ShareAlike term');
  if (!/^https:\/\//.test(l.page || '') || !/^\d{4}-\d{2}-\d{2}$/.test(l.read || '')) fail('the licence needs the page it was read on and the day');
  if (!p.doi || !/^https:\/\//.test(p.page || '') || !p.form || !/^\d{4}-\d{2}-\d{2}$/.test(p.read || '')) fail('a paper needs its DOI, its page, the form its text is taken from and the day it was read (paper)');
  if (!a || typeof a !== 'object') fail('no attribution (rights.attribution)');
  for (const k of ['authors', 'title', 'journal', 'citation', 'year', 'doi', 'copyright', 'licence', 'changes']) if (a[k] == null || a[k] === '' || (Array.isArray(a[k]) && !a[k].length)) fail(`the attribution has no ${k}`);
  const names = [entry.author?.name, ...(entry.editors || []).filter(e => /^co-author/.test(e.role || '')).map(e => e.name)];
  if (JSON.stringify(a.authors) !== JSON.stringify(names)) fail(`the attribution’s authors (${a.authors.join(', ')}) are not the entry’s (${names.join(', ')})`);
  if (a.title !== entry.title || a.year !== entry.published || a.doi !== `https://doi.org/${p.doi}` || a.licence !== l.url) fail('the attribution’s title, year, DOI and licence must be the entry’s');
  if (!r.basis || !r.checked) fail('the rights finding needs a basis in words and the date it was checked');
  return [`${l.name} (${l.url}), stated on ${l.page}, read ${l.read}`, `credited to ${a.authors.join(', ')}, ${a.citation}, ${a.doi}`];
}
/* The fourth route (content order step 8d, 18 December 2026): a work of the United States Government, which an officer or
   employee of that Government prepared as part of official duties (a President's message to Congress, an ambassador's
   telegram, a Secretary of State's address as his Department released it, a report of the National Security Council).
   The United States gives such a work no copyright at home (17 U.S.C. § 105, with § 101's definition). Abroad, the
   comparison of terms gives a work from outside the Union, by an author who is not a Union national, no longer a term
   than its country of origin gives it (Directive 2006/116/EC, article 7(1)); the UK's Act has the same rule (CDPA 1988,
   s.12(6)). That a work with no term at home therefore has none in Ireland, the EU and the UK is a reading of those
   rules, not a court's decision read for this record; the owner accepted US government works on that reading (his answer of 17
   November 2026; built in step 8d, 18 December 2026). Each rule below was read on the page named, on the day given, and is quoted in its own words.
   The entry records who made the work and in what office, from a page that says so (rights.usGovernment: made, office,
   page, words, read), and its basis is made from the record (usGovernmentBasis). No life measures the term: checkRights
   takes the entry by this route alone, and refuses it with a licence, an official act's terms or a search for a death
   (usGovernmentReasons). Only the government's own text is carried: no later editor's words. */
const GOV_READ = '2026-12-18';
export const US_GOVERNMENT_LAW = {
  us: [
    { cite: '17 U.S.C. § 105(a)', url: 'https://www.law.cornell.edu/uscode/text/17/105', read: GOV_READ,
      words: 'Copyright protection under this title is not available for any work of the United States Government, but the United States Government '
        + 'is not precluded from receiving and holding copyrights transferred to it by assignment, bequest, or otherwise.' },
    { cite: '17 U.S.C. § 101', url: 'https://www.law.cornell.edu/uscode/text/17/101', read: GOV_READ,
      words: 'A “work of the United States Government” is a work prepared by an officer or employee of the United States Government as part of that '
        + 'person’s official duties.' },
  ],
  // EUR-Lex (eur-lex.europa.eu/eli/dir/2006/116/oj) answered this client with a bot check (HTTP 202, x-amzn-waf-action:
  // challenge), which was not got round: the article was read in the Directive as adopted, which legislation.gov.uk keeps.
  eu: { cite: 'Directive 2006/116/EC, article 7(1)', url: 'https://www.legislation.gov.uk/eudr/2006/116/article/7/adopted', read: GOV_READ,
    words: 'Where the country of origin of a work, within the meaning of the Berne Convention, is a third country, and the author of the work is '
      + 'not a Community national, the term of protection granted by the Member States shall expire on the date of expiry of the protection '
      + 'granted in the country of origin of the work, but may not exceed the term laid down in Article 1.',
    eurLex: 'https://eur-lex.europa.eu/eli/dir/2006/116/oj',
    note: 'EUR-Lex answered with a bot check, which was not got round; the article was read in the text as adopted, on legislation.gov.uk.' },
  // Ireland: the Copyright and Related Rights Act 2000 as enacted (irishstatutebook.ie, its whole text searched for
  // "country of origin", "Berne", "not a national" and its sections 24 to 36 read) has no section found that gives effect
  // to article 7(1). The Regulations of 1995 did (regulation 10(1)); the Act revoked them, and its First Schedule, Part I,
  // paragraph 9(1), keeps them for the duration of copyright in works in which copyright subsisted when its Part II began.
  ireland: { cite: 'European Communities (Term of Protection of Copyright) Regulations, 1995 (S.I. No. 158 of 1995), regulation 10(1)',
    url: 'https://www.irishstatutebook.ie/eli/1995/si/158/made/en/print', read: GOV_READ,
    words: 'where the country of origin (within the meaning of Article 5 (4) of the Berne Convention) of a literary, dramatic, musical or artistic '
      + 'work is a third country and the author of the work is not a national of a Member State of the European Union, the term of protection of '
      + 'that work shall expire on whichever of the following is the earlier, namely— (a) the date of expiry of the term of protection of that '
      + 'work under the law of the country of origin of the work, (b) the date of expiry of the term of protection specified in Regulation 3 of '
      + 'these Regulations.',
    act: 'https://www.irishstatutebook.ie/eli/2000/act/28/enacted/en/print',
    note: 'No section of the Copyright and Related Rights Act 2000 as enacted was found that gives effect to article 7(1); the Act revoked the '
      + 'Regulations of 1995, whose regulation 10(1) did, and keeps them (First Schedule, Part I, paragraph 9(1)) for the duration of copyright in '
      + 'works in which copyright subsisted when its Part II came into force. This record rests on the Directive.' },
  uk: { cite: 'Copyright, Designs and Patents Act 1988, s.12(6)', url: 'https://www.legislation.gov.uk/ukpga/1988/48/section/12', read: GOV_READ,
    words: 'Where the country of origin of the work is not the United Kingdom and the author of the work is not a national of the United Kingdom, '
      + 'the duration of copyright is that to which the work is entitled in the country of origin, provided that does not exceed the period which '
      + 'would apply under subsections (2) to (5).' },
  accepted: 'the owner’s answer of 17 November 2026 that works of the United States Government may be whole texts here; built in content step 8d, 18 December 2026',
};
export const EU_GOV_RULE = 'the comparison of terms: a work whose country of origin is outside the Union, by an author who is not a Union national, '
  + 'has no longer a term than its country of origin gives it (Directive 2006/116/EC, article 7(1)); the United States gives a work of its Government '
  + 'none (17 U.S.C. § 105)';
const PRODUCT_NAME = 'Vitruvian Manager';
const longDay = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** The basis in words of a work of the United States Government, made from its record and the law above. */
export function usGovernmentBasis(entry) {
  const g = entry.rights.usGovernment, L = US_GOVERNMENT_LAW, [s105, s101] = L.us;
  return `${g.made} prepared this text as ${g.office}, as part of ${g.duties}: ${g.page} says so (“${g.words}”, read ${longDay(g.read)}). `
    + `It is therefore a work of the United States Government, which ${s101.cite} defines as “${s101.words.replace(/^A “work of the United States Government” is /, '').replace(/\.$/, '')}”, `
    + `and the United States denies it copyright at home: “Copyright protection under this title is not available for any work of the United States `
    + `Government” (${s105.cite}). Abroad the comparison of terms applies. In the European Union, Directive 2006/116/EC, article 7(1), ends the term `
    + `of a work whose country of origin is not a member state, by an author who is not a Union national, “on the date of expiry of the protection `
    + `granted in the country of origin of the work”. Ireland’s Regulations of 1995 said the same (S.I. No. 158 of 1995, regulation 10(1)); no section `
    + `of the Copyright and Related Rights Act 2000, which revoked them, was found that does, so for Ireland this record rests on the Directive. In `
    + `the United Kingdom “the duration of copyright is that to which the work is entitled in the country of origin” (${L.uk.cite}). `
    + `Whether a work that has no copyright at home therefore has no term in Ireland, the EU and the UK is a reading of those rules, not a decision of `
    + `a court read for this record; ${PRODUCT_NAME}’s owner has accepted works of the United States Government on that reading. The text is the `
    + `government’s own, of ${entry.published}, and carries no later editor’s words.`;
}
/** The fourth route's reasons, or a throw (see above): the record of who made the work, in what office and on what page,
    the law as read, the basis made from them, and no other route's marks. */
export function usGovernmentReasons(entry) {
  const r = entry.rights || {}, g = r.usGovernment;
  const fail = why => { throw new Error(`${entry.slug}: ${why}`); };
  if (!g || typeof g !== 'object') fail('no record of the work’s making (rights.usGovernment)');
  if (r.licence != null || r.official || r.unknown || entry.author?.role === 'parties') fail('a work of the United States Government passes by one route, not by a licence, an official act’s terms or a search for a death as well');
  if (entry.translator || (entry.editors || []).length) fail('a work of the United States Government carries no translator’s or editor’s words');
  if (r.us !== 'pd' || r.uk !== 'pd') fail(`rights are ${r.us || '?'} (US) / ${r.uk || '?'} (UK), not pd/pd; the book is not written`);
  for (const k of ['made', 'office', 'duties', 'words']) if (!g[k]) fail(`the record of its making has no ${k}`);
  if (!/^https:\/\/(history\.state\.gov|www\.archives\.gov|[\w-]+\.presidentiallibraries\.us|www\.trumanlibrary\.gov|www\.eisenhowerlibrary\.gov|www\.fdrlibrary\.org)\//.test(g.page || '')) fail('the page that says who made it must be the Office of the Historian’s, the National Archives’ or a presidential library’s');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.read || '')) fail('the record of its making needs the day it was read');
  if (!Number.isInteger(entry.published)) fail('no year of the text');
  if (r.basis !== usGovernmentBasis(entry) || !r.checked) fail('the basis must be the one made from the record (usGovernmentBasis), with the day it was checked');
  const L = US_GOVERNMENT_LAW;
  return [
    `${g.made}, ${g.office}, as part of ${g.duties} (${g.page}, read ${g.read})`,
    `a work of the United States Government: no copyright in the United States (${L.us.map(x => x.cite).join(', ')}, read ${L.us[0].read})`,
    `the comparison of terms, a reading the owner has accepted: ${L.eu.cite}; ${L.uk.cite}; for Ireland the Directive (${L.ireland.cite}, revoked)`,
  ];
}
export const SHELF = [
  {
    slug: 'the-prince',
    title: 'The Prince',
    author: { name: 'Niccolò Machiavelli', qid: 'Q1399', born: 1469, died: 1527 },
    translator: { name: 'W. K. Marriott', died: 1927 },
    // The work itself: written in 1513, printed in 1532. Its era, for the screens that take a period (the Invention
    // Timeline, Kardashev), runs from Charles VIII's invasion of Italy, the event the book keeps returning to, to the
    // author's death.
    work: { qid: 'Q131719', written: 1513, published: 1532 },
    era: [1494, 1527],
    // The edition: Marriott's translation (London: J. M. Dent, Everyman's Library, 1908), as Project Gutenberg
    // eBook #1232 (plain text, UTF-8).
    gutenberg: 1232,
    published: 1908,
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Machiavelli died in 1527 and the translator W. K. Marriott in 1927, so the UK term (life plus 70 years, '
        + 'CDPA s.12) ended on 31 December 1997. The translation was first published in 1908, and every work published '
        + 'before 1931 is in the public domain in the United States (a 1908 publication could be protected for at most '
        + '75 years, to 31 December 1983; the 95-year term applies only to works published from 1923). The Project '
        + 'Gutenberg licence allows the text to be used freely once its header, footer and licence are removed '
        + '(gutenberg.org/policy/license.html).',
      checked: '2026-10-30',
    },
    // How the Gutenberg file is cut up (text.mjs, splitChapters). A chapter heading stands alone on a line
    // ("CHAPTER XII."; chapter XVIII's carries a footnote mark, "CHAPTER XVIII.[1]"), with the title in capitals on
    // the line or two after it. Marriott's introduction and the two other works his edition appends (the Vitelli
    // murders and the life of Castruccio Castracani) are not The Prince and are left out; the dedication to Lorenzo
    // de' Medici is Machiavelli's own and opens the book as chapter 0. `proper` lists the words that keep their
    // capital when a title is set in sentence case.
    layout: {
      chapter: /^CHAPTER ([IVXL]+)\.(?:\[\d+\])?$/,
      numbering: 'roman',
      count: 26,
      sections: [{ heading: /^DEDICATION$/, n: 0, title: 'Dedication', until: /^THE PRINCE$/ }],
      end: /^DESCRIPTION OF THE METHODS ADOPTED BY THE DUKE VALENTINO/,
      proper: ['Darius', 'Alexander', 'Italy'],
    },
    // Tagging decisions, read after the tagger's report (tag-terms.mjs): a string → the entity it means in this book
    // (added when the lake lacks the word, retargeted when the lake's match is wrong), a string → null to leave it
    // untagged, an entity's QID → null to leave that entity out of this book altogether. Strings are matched whole,
    // as names (case and all) when they start with a capital. A leading "the" is ignored. One place in the book →
    // an entity or null for that place alone ("c26-p22: Larisa", the form at untag above).
    decisions: {
      // Events named by the whole phrase (16 December 2026)
      ...at('battle of Ravenna', 'Q1137980', 'c26-p11'),
      ...at('siege of Syracuse', 'Q18358464', 'c08-p02'),
      // Lorenzo gives his counsellors "only the liberty of speaking the truth to him": leave, not liberty (the re-tag of 4 December 2026).
      ...untag('liberty of speaking'),
      // "France" and "Spain" in a text of 1513 are the kingdoms of the Italian Wars. The lake's bare words are the
      // present-day states (France founded 1958, Spain 1715, both let through by their exact names), and it has the
      // Kingdom of France and the Spanish Empire (1492–1899) under their own names only.
      France: 'Q70972',
      Spain: 'Q80702',
      // The Swiss of 1513 are the Old Swiss Confederacy (1291–1798). The lake's "Switzerland" and "Swiss" are the
      // present-day state, founded on the same day of 1291, which would win the tie by its mentions; Marriott's
      // "Switzers" is a word the lake lacks.
      Switzerland: 'Q435583',
      Swiss: 'Q435583',
      Switzers: 'Q435583',
      // Machiavelli's Germany (chapter X: "the cities of Germany are absolutely free") is the Empire's German lands;
      // the lake's bare word is the Federal Republic of 1949, let through by its exact name.
      Germany: 'Q12548',
      // The Master Index's "Republic" is a party founded in 2021, let through by its exact name; in this book a
      // republic is a form of state, so the word is left untagged.
      Republic: null,
      // Three more exact names of modern states that mean something else here: Pescennius Niger, the rival of
      // Severus (chapter XIX), the people of Israel led by Moses (chapter VI), and Alba Longa, where Romulus was not
      // to remain (chapter VI).
      Niger: null,
      Israel: null,
      Alba: null,
      // Two more, the book's most frequent: the lake has no Italy before the Kingdom of 1861 and no Greece before the
      // state of 1821, so Machiavelli's Italy (the peninsula and its states, 48 times) and his Greece (the Turk's in
      // chapter III, that of Philip and Antiochus about 200 BC, the Spartans', 12 times) are left untagged rather
      // than open the entries of the republic of 1946 and the state of 1821, with their screens from 1926.
      Italy: null,
      Greece: null,
      // Egypt, where Moses found the people of Israel (chapter VI), is Ancient Egypt, not the state of 1922; Marriott's
      // Russia of 1908 (the "artel" that "exist in Russia to-day", and the title of Wallace's book: chapter XXI's note
      // 9) is the Russian Empire, not the federation of 1991. Sigismund, Duke of Austria in 1487 (chapter XII's note
      // 13), ruled none of the Austrias the lake has (the republic of 1918, the empires of 1804 and 1867).
      Egypt: 'Q11768',
      Russia: 'Q34266',
      Austria: null,
      // "The Church" is the papacy as a temporal power, the Papal States (22 times, in chapters III, VII, XI, XII, XXI
      // and XXVI: aggrandized, holding the Romagna, its states robbed); the lake has them as "State of the Church" and
      // "Church State", not the bare word.
      Church: 'Q170174',
      // Machiavelli's Rome is the ancient city and state through kings, republic and emperors (Romulus, Scipio,
      // Severus); the lake's bare "Rome" is an alias of the Roman Republic alone, so the word and the Romans go to
      // Ancient Rome (753 BC–476), which the lake has under that name only.
      Rome: 'Q1747689',
      Romans: 'Q1747689',
      // The Italian states of the book, which the lake knows under their formal names only: Machiavelli says Milan,
      // Venice, Florence and Pisa, and the Milanese, Venetians and Florentines. (Pisa in 1499 was a city in revolt
      // from Florence; the Republic of Pisa is the only Pisa the lake has.)
      Milan: 'Q153529',
      Milanese: 'Q153529',
      Venice: 'Q4948',
      Venetians: 'Q4948',
      Florence: 'Q148540',
      Florentines: 'Q148540',
      Pisa: 'Q1365493',
      Pisans: 'Q1365493',
      // "The Turk" is the Ottoman sultan and his state (chapters IV and XIX); the French, Spaniards and Germans are
      // the armies of the kingdoms and the Empire above.
      Turk: 'Q12560',
      Turks: 'Q12560',
      French: 'Q70972',
      Spaniards: 'Q80702',
      Germans: 'Q12548',
      // The book's own names for people and a state its cast feeds the lake without them ("local" in the cast's
      // overrides, bibliotheca/data/cast/the-prince.json), since elsewhere they mean others: San Giorgio, Cardinal
      // Raffaele Riario's title (a church, a bank, a place elsewhere); Cyrus the Great (Thucydides' is Cyrus the Younger,
      // Gibbon's a river and a bishop); Antiochus III (half a dozen Seleucids in Gibbon); Braccio da Montone; and Naples,
      // every time the Kingdom of Naples ("the kingdom of Naples", "the King of Naples"), not the city.
      'San Giorgio': 'Q966188',
      Cyrus: 'Q8423',
      Antiochus: 'Q3365',
      Braccio: 'Q896536',
      Naples: 'Q173065',
      // Four the cast feeds by its count while the reader marked none of them, so their Master Index lines opened a
      // paragraph with nothing marked (sweep MI-10, 2a): given names the cast keeps the book's ("local"), since they
      // mean other men elsewhere. Scipio Africanus (chapters XIV and XVII), Maximinus Thrax and Didius Julianus (chapter
      // XIX), and Julius Caesar (chapters XIV and XVI); chapter XIX's "title of Caesar" is the title his name became,
      // left whole so that "Caesar" there is no term.
      Scipio: 'Q2253',
      Maximinus: 'Q1777',
      Julian: 'Q1440',
      Caesar: 'Q1048',
      'title of Caesar': null,
      // The whole names before which "Nicolo" stood alone once the lake had "Orsini" and "Machiavelli" (the untagged-
      // names test, 6 December 2026): the author himself in two quotations of the notes (chapter XVIII's note 10,
      // "Nicolo Machiavel, laid down this for a master rule", and chapter XX's note 7, Fortunati's "Nicolo Machiavelli, a
      // learned young Florentine noble"); and two men the lake has no entry for, so their names are left untagged whole:
      // Nicolo Orsini, Count of Pitigliano (1442–1510, chapter XII's note 13), a man, not the House of Orsini his surname
      // alone would open, and Niccolò Vitelli (chapter XX, "Messer Nicolo Vitelli in our times has been seen to demolish
      // two fortresses in Citta di Castello"), father of Paolo and Vitellozzo, the two Vitelli the lake has. "The
      // Sicilian", both times, is Agathocles (chapter VIII, "Agathocles, the Sicilian, became King of Syracuse", and its
      // note 1).
      'Nicolo Machiavel': 'Q1399', 'Nicolo Machiavelli': 'Q1399', Sicilian: 'Q312326',
      ...untag('Nicolo Orsini', 'Nicolo Vitelli'),
      // Sir John Hawkwood "was born about 1320 at Sible Hedingham, a village in Essex" (chapter XII's note 11): the
      // county, not the Anglo-Saxon kingdom (527–825) the lake has under the word.
      ...untag('Essex'),
      // The re-tag of 11 December 2026, after other books' casts gave the lake these strings. "Rouen" is the Cardinal of
      // Rouen, Georges d’Amboise (the cast's skip: "the cap to Rouen", "I spoke at Nantes with Rouen", "consented to
      // Rouen"), not the city, and the lake has no entry for him; Machiavelli's Burgundy (chapter III, with Brittany,
      // Gascony and Normandy "bound to France") is the French duchy, not the lake's Kingdom of Burgundy (411–1030); "Fra
      // Luca", Maximilian's man of affairs (chapter XXIII), is Luca Rainaldi, not Lucca, whose Latin name the lake holds.
      ...untag('Rouen', 'Burgundy', 'Luca'),
      // "His son Antoninus" of Severus (chapter XIX) is Caracalla, as the cast's local name says, not Marcus Aurelius,
      // who has the bare name on Wikidata.
      Antoninus: 'Q1446',
      // "Philip of Macedon" is two kings (the cast's skip): Philip II in chapter XII, Philip V ("not the father of
      // Alexander the Great, but he who was conquered by Titus Quintius") in chapter XXIV. The lake now has the phrase
      // as Philip II's alias, which would take the words from "Macedon", the kingdom both ruled; Philip II, whom this
      // book tags nowhere else, is left out of it, so both stay the kingdom.
      Q130650: null,
    },
  },
  {
    slug: 'peloponnesian-war',
    title: 'The History of the Peloponnesian War',
    author: { name: 'Thucydides', qid: 'Q41683', born: -460, died: -395 },
    translator: { name: 'Richard Crawley', died: 1893 },
    // The work: begun "at the moment that it broke out" (431 BC), left unfinished in the twenty-first year of the war
    // and known after the author's death, about 400 BC. Its era is the war as the book narrates it, from 431 to the
    // winter of 411 BC where the text breaks off (Book I's look back to the Trojan war is a preface to it).
    work: { qid: 'Q639493', written: -431, published: -400 },
    era: [-431, -411],
    // The edition: Crawley's translation (Book I, Oxford: James Parker, 1866; the whole, London: Longmans, Green,
    // 1874), Project Gutenberg eBook #7142, whose header names him ("Translator: Richard Crawley").
    gutenberg: 7142,
    published: 1874,
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Thucydides died about 395 BC, and the translator Richard Crawley on 30 March 1893, so the UK term of the translation '
        + '(life plus 70 years, CDPA s.12) ended on 31 December 1963. Crawley published his first book in 1866 (Oxford: James Parker) '
        + 'and the whole in 1874 (London: Longmans, Green), and every work published before 1931 is in the public domain in the United '
        + 'States. The Gutenberg file’s header names the translator ("Translator: Richard Crawley"). The Project Gutenberg licence '
        + 'allows the text to be used freely once its header, footer and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-10-31',
    },
    // Eight books of 26 chapters numbered once through (Book II opens with Chapter VI), each heading alone on its line
    // ("BOOK II", "CHAPTER VI"), the chapter's title in the block after it, in Crawley's own capitals. Crawley's
    // dedication to Connop Thirlwall is the translator's and is left out with the title page; "THE END" closes the book.
    // The file's title of Chapter XI has lost its first word: the chapter runs from the end of the fifth year to "and
    // with it ended the sixth year of this war", and Crawley's title is "Sixth Year of the War—Campaigns of
    // Demosthenes in Western Greece—Ruin of Ambracia". (The closing bracket of the book's last sentence, an editor's
    // addition, loses the space before it.)
    layout: {
      fix: [['\nYear of the War—Campaigns of Demosthenes', '\nSixth Year of the War—Campaigns of Demosthenes'], ['will be completed. ]', 'will be completed.]']],
      part: { heading: /^BOOK ([IVX]+)$/, label: 'Book', title: 'none', count: 8 },
      chapter: { heading: /^CHAPTER ([IVXL]+)$/, title: 'next', count: 26 },
      end: /^THE END$/,
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      // Events named by the whole phrase (16 December 2026)
      ...at('battle of Marathon', 'Q31900', 'c01-p18'),
      ...at('capture of Troy', 'Q42937', 'c01-p12'),
      ...at('capture of Ilium', 'Q42937', 'c01-p13'),
      ...at('fall of Ilium', 'Q42937', 'c18-p02'),
      ...at('battle at Corcyra', 'Q951932', 'c02-p29'),
      ...at('siege of Potidæa', 'Q1356189', 'c03-p02', 'c03-p03', 'c05-p23', 'c05-p24', 'c07-p14'),
      ...at('battle of Potidæa', 'Q1356189', 'c06-p02'),
      ...at('battle at Oenophyta', 'Q975376', 'c04-p14'),
      ...at('defeat at Delium', 'Q1424844', 'c15-p14'),
      ...at('battle of Amphipolis', 'Q637544', 'c15-p13'),
      ...at('defeat at Amphipolis', 'Q637544', 'c15-p15'),
      // "Water and liberty to anchor" and "the liberty of offence" are leave and the freedom to strike first, not
      // the political liberty of the book's other seventeen (the re-tag of 4 December 2026).
      ...untag('liberty to anchor', 'liberty of offence'),
      // Egypt, which revolted from Artaxerxes, is Ancient Egypt; Samos is the polis of Samos (the lake's "Ancient
      // Samos"), not the island's modern municipality the bare word would reach. Italy (Magna Graecia), Libya (Africa
      // west of Egypt), Cyprus, Ethiopia and the village of Polis are not the lake's states and idea; Hellas, its
      // Greece of 1821, the era rule already skips.
      Egypt: 'Q11768',
      Samos: 'Q13580795',
      ...untag('Italy', 'Libya', 'Cyprus', 'Ethiopia', 'polis', 'Neapolis'),
      // Athenians and Spartans who share a famous name: Hippocrates son of Ariphron, Hipparchus son of Pisistratus,
      // Lycophron the Spartan commissioner, Alcmaeon son of Amphiaraus, Aristotle son of Timocrates, Paches son of
      // Epicurus, Socrates son of Antigenes, Xenophon son of Euripides. (Homer and Thucydides himself are who the lake
      // says.) The village of Polis is the lake's idea "polis" (an idea's name matches in any case, so the decision is
      // the lower-case word) and Neapolis in Thrace is not Naples.
      ...untag('Hippocrates', 'Hipparchus', 'Lycophron', 'Alcmaeon', 'Aristotle', 'Epicurus', 'Socrates', 'Xenophon'),
      // And two fathers: "Xenophon, son of Euripides" is not the playwright, "Lamachus, son of Xenophanes" not the
      // philosopher of Colophon. The "country once called Aeolis, and now Calydon and Pleuron" is in Aetolia, not the
      // Aeolis of Asia whose town is Cyme.
      ...untag('Euripides', 'Xenophanes', 'Aeolis'),
      // The re-tag of 11 December 2026, after the book's cast. The Persia of "the King of Persia" (c01-p16) is the
      // Achaemenid realm, not the lake's Persian Empire to 1979. Thucydides "with Hagnon and Phormio" (c04-p21) is
      // the general of 440 BC and "Thucydides the Pharsalian" (c26-p13) a Thessalian, not the historian; "Isocrates"
      // (c08-p13) is a Corinthian commander, not the orator.
      Persia: 'Q389688',
      ...untag('Thucydides the Pharsalian', 'with thucydides', 'Isocrates'),
      // Hippias, son of Pisistratus, is the tyrant (the cast's override), not the sophist of Elis the lake gave the
      // bare name; Hippias, "the commander of the Arcadians" at Notium (c09-p34), is neither.
      Q210573: null,
      Hippias: 'Q313467',
      ...untag('invited hippias', 'took hippias into'),
      // Namesakes the bare name cannot split (the cast's notes): King Pausanias, son of Pleistoanax (c09-p26), and
      // Pausanias of Macedon (c02-p32) beside the regent; Cyrus the Younger, "the King's son" (c07-p21), beside Cyrus
      // the Great; Aristides, son of Archippus (c13-p09, c14-p01), beside Aristides the Just; the river Eurymedon
      // (c04-p08) beside the general; Salamis in Cyprus beside the island; the Boeotian Erythrae and Hysiae (c09-p24)
      // beside the Ionian and the Argive towns; the Corinthian Chersonese (c13-p01, c13-p02) beside the Thracian.
      ...untag('King Pausanias', 'philip and pausanias', 'king’s son, cyrus', 'aristides, son of archippus',
        'demodocus and aristides', 'river eurymedon', 'Salamis in Cyprus', 'to erythrae and hysiae', 'between chersonese',
        'front of chersonese'),
      // Megara Hyblaea, the Sicilian Megara (c18-p04, c19-p18, c20-p13, c20-p36, c20-p39, c21-p27), and the Amphilochian
      // Argos where the bare name means it (chapters VII and XI).
      ...untag('die in nemea', 'hyblaean megara', 'make megara their', 'fort at megara', 'shore to megara', 'epipolae, looking towards megara',
        'twenty ships at megara'),
      ...untag('this argos and the rest', 'named it argos', 'took argos by storm', 'arrived before argos', 'join them before argos',
        'city of argos upon', 'forces to the relief of argos', 'gone to the relief of argos', 'city of argos and the acarnanian', 'already arrived at argos', 'pursued it to argos',
        'trophy, returned to argos'),
      // The cast's local names (overrides with "local"), given back in this book.
      Pontus: 'Q166', Athene: 'Q37122', Hermione: 'Q994564', Icarus: 'Q209576', Pisander: 'Q1553409',
      Cephallenia: 'Q178488', Clearchus: 'Q530532', Seuthes: 'Q705260', Syme: 'Q429430', Lyncus: 'Q1247667',
      Taenarus: 'Q849911', Tyrrhenia: 'Q206730', Rhodope: 'Q6489', Ceramicus: 'Q630974', Cithaeron: 'Q1147780',
      'Ennea Hodoi': 'Q217414', Pylos: 'Q5035174', Agis: 'Q202826', 'King Agis': 'Q202826', Egesta: 'Q692847',
      'Olympian Zeus': 'Q34201', 'Pythian Apollo': 'Q37340', 'Delian Apollo': 'Q37340', Pegae: 'Q935675',
      Teres: 'Q1172765', Alexander: 'Q297086', Cuma: 'Q243456', Chalce: 'Q917162', Orestheum: 'Q7101662',
      Scandea: 'Q3475000', 'Median War': 'Q76026', 'Nine Ways': 'Q217414', Epipolae: 'Q3589176',
      // And the cast's own book-only names (a given name Wikidata does not give the man in this form).
      Perdiccas: 'Q318426', 'King Artaxerxes': 'Q189689', Nymphodorus: 'Q7071204', 'King Pleistoanax': 'Q371564',
      Demiurgi: 'Q19262713', Panathenaea: 'Q16341464', Polemarchs: 'Q947374',
      // Whole phrases whose last word the cast gave an item, so the first is not left alone: the statue of Apollo
      // Temenites, Asiatic Magnesia, Mount Rhodope and Mount Geraneia. "Hereupon" opens a sentence, and Hipponoidas,
      // one of "the Polemarchs Hipponoidas and Aristocles" (c16-p57), has no item.
      // Crawley spells the Arcadian city Orchomenos (chapter XVI) and the Boeotian Orchomenus; Wikidata gives both items both.
      Orchomenos: 'Q1855083', Orchomenus: 'Q13574822',
      'Apollo Temenites': 'Q37340', 'Asiatic Magnesia': 'Q1432674', 'Mount Rhodope': 'Q6489', 'Mount Geraneia': 'Q749507',
      ...untag('Hereupon', 'Hipponoidas'),
      // Acrae (Akrai) is right in c18-p05, but its Wikidata alias "Acre" would tag Acre in Palestine in the Decline and
      // Fall (24): the cast holds it, and it is left out of the book so the lake drops it.
      Q3607385: null,
      // Read in their sentences after the build (11 Dec). Oenoe is the Athenian fort on the Boeotian border (c06-p21,
      // c26-p19), not Oeneon in Locris, whose Wikidata alias it is; Alcaeus is the archon of 421 (c15-p27, c16-p01),
      // not Heracles, whose alias it is.
      ...untag('Oenoe', 'Alcaeus'),
      // Namesakes with no item of their own, left untagged at their places: the Aeolian Cyme that Crawley also spells
      // Cuma (c24-p26, twice in c24-p35, c26-p21; the Italian Cumae keeps c18-p04), Larisa in the Troad (c26-p22),
      // Atalanta in Macedonia (c08-p30), Chalcis in Aetolia (c04-p14, c08-p13), Phormio's father Asopius (c02-p34), the
      // elder Pharnaces who was Artabazus's father (c05-p11), Nicias of Gortys (c08-p15) and Hagnon's father (c07-p14,
      // c14-p29). Until 11 December 2026 these were the phrases "Cuma, under", "Lectum, Larisa", "son of Nicias" and the
      // like, chosen so that no other name fell inside them; the places tag the book the same.
      ...untag('c24-p26: Cuma', 'c24-p35: Cuma #1', 'c24-p35: Cuma #2', 'c26-p21: Cuma', 'c26-p22: Larisa',
        'c08-p30: Atalanta', 'c04-p14: Chalcis', 'c08-p13: Chalcis', 'c02-p34: Asopius',
        'c05-p11: Pharnaces', 'c08-p15: Nicias', 'c07-p14: Nicias', 'c14-p29: Nicias'),
      Cyrus: 'Q8423',
    },
  },
  {
    slug: 'origin-of-species',
    title: 'On the Origin of Species',
    author: { name: 'Charles Darwin', qid: 'Q1035', born: 1809, died: 1882 },
    translator: null,
    // The work: first published on 24 November 1859. Its era runs from the voyage of the Beagle, where the book's first
    // observations were made (its Introduction begins there), to this sixth edition.
    work: { qid: 'Q20124', written: 1859, published: 1859 },
    era: [1831, 1872],
    // The edition: the sixth (London: John Murray, 1872), "with all additions and corrections", the last Darwin
    // revised: Project Gutenberg eBook #2009, which says so in a note of its own before the title page.
    gutenberg: 2009,
    published: 1872,
    edition: 'the sixth edition',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Charles Darwin died on 19 April 1882, so the UK term (life plus 70 years, CDPA s.12) ended on 31 December 1952. This is the '
        + 'sixth edition (London: John Murray, 1872), the last Darwin revised, and every work published before 1931 is in the public domain '
        + 'in the United States. The words are Darwin’s: the glossary W. S. Dallas compiled for this edition and the index are not part of '
        + 'the book here. The Project Gutenberg licence allows the text to be used freely once its header, footer and licence are removed '
        + '(gutenberg.org/policy/license.html).',
      checked: '2026-10-31',
    },
    // Fifteen chapters ("CHAPTER I." with its title in capitals on the next line; then the chapter's argument, a list of
    // its topics, which is the chapter's first paragraph). Before chapter I come Darwin's three epigraphs, the
    // historical sketch he added in 1861 and his Introduction, which share chapter 0 under their own headings. The
    // file's note on its editions and the title page go (`start`), so do the contents, the detailed contents and the
    // half-title between the sketch and the Introduction (`skip`), and the book ends before Dallas's glossary and the
    // index of page numbers this text does not have (`end`). The sketch's three footnotes are set as Marriott's are
    // ("[1] …"); its one indented block is Darwin's own aside, prose, so no block is verse.
    layout: {
      start: /^“But with regard to the material world/,
      skip: [{ from: /^Contents$/, to: /^ORIGIN OF SPECIES\.$/ }, { from: /^ORIGIN OF SPECIES\.$/, to: /^INTRODUCTION\.$/ }],
      end: /^GLOSSARY OF THE PRINCIPAL SCIENTIFIC TERMS USED IN THE PRESENT VOLUME/,
      front: {
        title: 'Historical sketch and introduction',
        pieces: [
          { heading: /^AN HISTORICAL SKETCH OF THE PROGRESS OF OPINION ON THE ORIGIN OF/, title: 'An historical sketch of the progress of opinion on the origin of species, previously to the publication of the first edition of this work' },
          { heading: /^INTRODUCTION\.$/, title: 'Introduction' },
        ],
      },
      chapter: { heading: /^CHAPTER ([IVXL]+)\.$/, title: 'block', count: 15 },
      notes: 'bracket', verse: false,
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES),
      // Darwin's Italy and Great Britain are the kingdoms of his day (1861, and the United Kingdom of 1801), not the
      // republic of 1946 and the kingdom of 1707–1800; his England (not the kingdom of 927–1707) and Saxony (not the
      // Electorate) have no entry of their time, nor his Brazil, Mexico and Canada any need to be refused (1822, 1821, 1867).
      Italy: 'Q172579',
      'Great Britain': 'Q174193',
      ...untag('England', 'Saxony'),
      // "Man", Darwin's mankind ("Man's power of selection"), is not the Isle of Man; "Caledonia" is New Caledonia;
      // "States" is not the United States (the full name is); "Mexican" is no language; Prion is a genus of petrels (the
      // lake's "prion" is a topic, whose name matches in any case, so the decision is the lower-case word).
      ...untag('Man', 'Mann', 'Caledonia', 'States', 'Mexican', 'prion', 'Unity', 'Natural History'),
      // Namesakes: Elias Fries the botanist, Colonel Hamilton Smith.
      ...untag('Fries', 'Hamilton'),
      // Darwin's Russia ("In Russia the small Asiatic cockroach", Murchison's "great work on Russia") is the empire of
      // his day, not the federation the lake now has under the bare word.
      Russia: 'Q34266',
      // Linnæus, whose names Wikidata moved to its multilingual aliases (read on 25 November 2026: Q1043 had no English
      // alias left); the lake holds them again (lake/scripts/aliases.mjs, mulKept), and this keeps the book's four
      // terms whatever the lake reads. "Origin of Species" is never Darwin's book in it: all four are in the Historical
      // Sketch (chapter 0) and mean the question or another man's work: "the progress of opinion on the Origin of
      // Species", "the papers by Mr. Wallace and myself on the Origin of Species" (of 1858), Freke's "Origin of
      // Species by means of Organic Affinity", Naudin's "paper on the Origin of Species" (the second reader, 26
      // November 2026), so the words are left untagged.
      'Linnæus': 'Q1043', 'Origin of Species': null,
      // Saussure, whose observations on the Alps' glaciers Darwin cites (c06-p27), is Horace-Bénédict de Saussure, not
      // the linguist Ferdinand (born 1857) whose canon names the lake gained; the string is left untagged (the re-tag of 4 December 2026).
      Saussure: null,
      // The re-tag of 11 December 2026. The lake's entries these words do not mean here, left out of this book so the
      // cast sees the names: Valenciennes is the naturalist Achille Valenciennes, not the town; "Matthew" is Patrick
      // Matthew, not the Gospel; "Windsor" is in "Mr. Windsor Earl"; "Solomon" the Solomon Islands ("the Andaman and
      // Solomon groups"), not the king; "Norfolk" is in "Norfolk Island", not the county; Nova Scotia is the province of
      // 1867, not the colony; Persia is Qajar Iran, not the Persian Empire of every age.
      Q163795: null, Q392302: null, Q464955: null, Q37085: null, Q67535211: null, Q98931415: null, Q83311: null,
      // Darwin's Japan of 1872 is the Empire of 1868, not the Tokugawa shogunate; his Cape of Good Hope (its flora, its
      // chalk, "the Cape") is the colony, which has the words as an alias, not the headland, which has them as its label.
      Japan: 'Q188712', 'Cape of Good Hope': 'Q370736',
      // Sir William Thompson is Lord Kelvin, not William III; Alexander Agassiz is "Mr. Agassiz" in c07-p47–49; Patrick
      // Matthew's and Van Mons' given names stay theirs; Isidore Geoffroy is "Isid. Geoffroy" and "Geoffroy St. Hilaire"
      // (the son: the father is "Geoffroy Saint-Hilaire" and "the elder Geoffroy"); Alphonse de Candolle is "A." and
      // "Alph."; Dr. Darwin is Erasmus, Mr. Darwin Charles; Bory de Saint-Vincent is "Bory St. Vincent".
      'William Thompson': 'Q122701', 'Alexander Agassiz': 'Q122968', 'Mr. Agassiz': 'Q122968', 'Van Mons': 'Q445843',
      'Isid. Geoffroy': 'Q521190', 'Geoffroy St. Hilaire': 'Q521190', 'elder Geoffroy': 'Q192428',
      'A. de Candolle': 'Q123807', 'Alph. de Candolle': 'Q123807', 'Alph. De Candolle': 'Q123807',
      'Dr. Darwin': 'Q234050', 'Mr. Darwin': 'Q1035', 'Bory St. Vincent': 'Q1345319', 'Solomon Islands': 'Q148966',
      // His bare Britain is the island's fauna and rocks and the country of its breeds: the state of his Great Britain.
      Britain: 'Q174193',
      // The lake knows Augustin-Pyramus de Candolle under "Candolle" and "De Candolle"; Darwin's bare and "De" forms are
      // Alphonse in c02-p16 and not settled in c07-p14–15, so only "the elder De Candolle" (c03-p04, c05-p25, c14-p35)
      // goes to the father. "Professor Silliman" of the Kentucky caves is Benjamin Silliman, father or son (both Yale
      // professors): the text does not settle which. "Boston" is a word of the "Boston Journal of Nat. Hist." title.
      'elder De Candolle': 'Q123057', ...untag('Candolle', 'De Candolle', 'Silliman', 'Boston'),
      // Colonel Hamilton Smith (c05-p53) is held for review in the cast, so the bare "Smith" inside his name is not given
      // to Frederick Smith below. The cast's own given-name holds, given back: Dr. Günther of the fishes, Dr. Crüger of
      // the Coryanthes, the island of Ascension, the epigraph's BACON, Falconer and Cautley, Hensen's memoir.
      // "Micropterus of Eyton" (c06-p23) is a genus, left untagged as every taxon of the book is.
      ...untag('Colonel Hamilton Smith', 'Micropterus'), Günther: 'Q57514', Crüger: 'Q20987271', Ascension: 'Q46197', BACON: 'Q37388',
      Cautley: 'Q952421', Hensen: 'Q70116',
      // Words the lake tags that mean something else here: "Alpine" is the alpine zone of any range, not the Alps;
      // Aix sponsa is a duck, the Toulouse goose a breed, the Jerusalem artichoke a plant; the telescope's glasses are
      // lenses; "county of Cambridge" is not the university; the globe's "primordial nucleus" is no cell's; "Mr. D.
      // Forbes" is David Forbes, not Edward; "La Plata" is the region (left for review), not the estuary of "the Plata";
      // the Atlas of "Johnston's Physical Atlas" is no mountain range. Darwin's "paper" is nine times a scientific
      // paper (the material only in c10-p15's "strip of paper" and c10-p26's "weighing the paper").
      ...untag('Alpine', 'Aix', 'Toulouse', 'Jerusalem artichoke', 'glasses', 'county of Cambridge', 'nucleus', 'D. Forbes',
        'La Plata', 'Physical Atlas', 'his paper', 'this paper', 'well-known paper', 'short paper', 'admirable paper',
        'paper, by remarking', 'interesting paper', 'able paper', 'remarkable paper'),
      // The "Isles" of Von Buch's French title, "Description Physique des Isles Canaries" (c00-p17), are the Canaries,
      // not the British Isles the lake's alias gave them.
      ...untag('Isles Canaries'),
      // The cast's local names (bibliotheca/data/cast/origin-of-species.json, the overrides' "local"), given back here;
      // eighteen of them (Wollaston, Walsh, Dawson, Baer, Bartlett, Bentham, Eyton, Lowe, Clausen, Elliot, Gardner, Hector,
      // Perrier, Richardson, Natal, Murie, Valenciennes, Persia) Wikidata gives the entity, so the lake has them, and the
      // decisions hold them to Darwin's men and places against any other holder.
      // Floreana Island ("Charles Island", c13-p26) is left out until its Wikidata alias "Charles" is dropped: fed, it
      // tagged every bare Charles of the shelf (the cast holds it for review).
      Q1048209: null,
      Hooker: 'Q157501', Forbes: 'Q1248394', Herbert: 'Q954928', Wells: 'Q3180413',
      Wollaston: 'Q347283', Cordillera: 'Q5456', Falconer: 'Q223013', Smith: 'Q1375075', Hudson: 'Q1359140',
      Walsh: 'Q2896047', Bakewell: 'Q3499315', Dawson: 'Q1702168', Fabre: 'Q313348',
      'Geoffroy Saint-Hilaire': 'Q192428', Jussieu: 'Q377094', Thompson: 'Q122701', Wagner: 'Q4102225',
      Westwood: 'Q1236294', Amazon: 'Q3783', Baer: 'Q57190', Bartlett: 'Q329942', Beagle: 'Q35926',
      Bentham: 'Q731808', Campbell: 'Q3593036', Eyton: 'Q729185', Chatham: 'Q115459', Clarke: 'Q8005870',
      Dalton: 'Q67413', 'Lord Spencer': 'Q386213', Hopkins: 'Q983369', Sebright: 'Q7528054', 'Le Roy': 'Q249412',
      Logan: 'Q937429', Lowe: 'Q938919', Plata: 'Q35827', Sedgwick: 'Q350891', Thuret: 'Q1556688', Andaman: 'Q186233',
      Auckland: 'Q326951', Baker: 'Q376087', Berkeley: 'Q662338', Birch: 'Q2742058', Borrow: 'Q2137717',
      Bosquet: 'Q21502557', Boue: 'Q61610', Brent: 'Q139945922', Broca: 'Q311276', Caroline: 'Q118350',
      Carpenter: 'Q1235238', Clausen: 'Q7173297', Lund: 'Q723809', Cunningham: 'Q7348142', Downing: 'Q505402',
      Elliot: 'Q3565753', Farnham: 'Q643160', Fuegia: 'Q82601', Gardner: 'Q2404423', Geikie: 'Q633167',
      Harcourt: 'Q3048714', Hartung: 'Q89073', Hearne: 'Q715285', Hector: 'Q675726', Hofmeister: 'Q215935',
      Hunter: 'Q505981', Johnston: 'Q1378365', Jukes: 'Q1706597', Knight: 'Q940986',
      Livingstone: 'Q48373', Lockwood: 'Q18911944', 'Lord Morton': 'Q5538590', 'Lord Somerville': 'Q18819532',
      Macleay: 'Q1237875', Martin: 'Q2139341', Matteucci: 'Q280250', Matthews: 'Q3345956', Maupertuis: 'Q164374',
      McDonnell: 'Q18060790', Newton: 'Q935', Pacini: 'Q631304', Paley: 'Q433739', Perrier: 'Q927667',
      Pouchet: 'Q2375353', Radcliffe: 'Q16944064', Rogers: 'Q5720192', Schlegel: 'Q60725', Seemann: 'Q64899',
      Tait: 'Q843488', Ural: 'Q35600', Verneuil: 'Q274483', Watson: 'Q1616636', Busk: 'Q605320', Lewes: 'Q1275943',
      Richardson: 'Q545944', Helena: 'Q34497', Gmelin: 'Q58068', Natal: 'Q1301901', Mississippi: 'Q1497',
      Tasmania: 'Q3593416', Madeira: 'Q30188', Dana: 'Q315366', Freke: 'Q22018662', Babington: 'Q549729',
      Brace: 'Q5080337', Clift: 'Q8006904', Murie: 'Q11865835', Prestwich: 'Q1436290', Traquair: 'Q2275693',
      Whitaker: 'Q1341310', Atlas: 'Q130135', 'Zoological Gardens': 'Q270263', Valenciennes: 'Q340257',
      Matthew: 'Q3345956', Persia: 'Q63158027', Solomon: 'Q148966',
    },
  },
  smith(1, {
    // Smith's Introduction and Plan of the Work (0) and Books I–III; the volume ends where Book IV begins.
    end: /^BOOK IV\.$/, parts: 3, chapters: 20,
    sections: [{ heading: /^INTRODUCTION AND PLAN OF THE WORK\.$/, n: 0, title: 'Introduction and plan of the work' }],
    // The volume's own decisions, from its cast of 6 December 2026 (bibliotheca/data/cast/wealth-of-nations-1.json, whose
    // overrides say who each is): the bare names the volume means one man or place by and the other books, or volume
    // II, may mean another by (Mary I, "Philip and Mary", where volume II's is Mary II; Queen Anne by her statutes; Louis
    // VI, "his son Lewis"; Henry Percy, fifth earl of Northumberland; Warwick the Kingmaker; the regent Orléans; Henry
    // Pelham; Charles Davenant; Blackstone; Richard Burn; Bishop Fleetwood; Dr William Douglass; William Lowndes; John
    // Byron; Tavernier; C. F. Pfeffel; Thomas Madox, J.-B. Denisart and Vettor Sandi in the notes'
    // "See …"; Robert Brady; Palladius on agriculture; Cato the Elder; Timaeus the
    // historian; Diogenes the stoic; Alexander the Great; Homer's Diomedes and Glaucus; Norfolk, Halifax and Newcastle
    // upon Tyne; Stowe and Wilton, the houses; the houses of York and Lancaster and of Suabia, the Hohenstaufen); the
    // Spanish colony of St. Domingo, which volume II's island is not; New York City in "Boston, New-York, and
    // Philadelphia" (the province is the cast's "New York"); Raynal's history by its whole English title; John Law and
    // William Borlase as the volume spells them ("Mr Lawe", "the Rev. Mr Borlace").
    decisions: {
      // Events named by the whole phrase (16 December 2026)
      ...at('conquest of Peru', 'Q636771', 'c111-p167'),
      ...at('down-fall of the Roman empire', 'Q608613', 'c00-p07'), ...at('fall of the Roman empire', 'Q608613', 'c303-p01#1', 'c303-p01#2', 'c303-p16', 'c304-p24'),
      Lawe: 'Q312694', Borlace: 'Q450914',
      Mary: 'Q82674', Anne: 'Q119702', Lewis: 'Q165883', Henry: 'Q3784903', 'Earl of Warwick': 'Q437571', 'Duke of Orleans': 'Q155596',
      Pelham: 'Q244766', Davenant: 'Q2372111', Blackstone: 'Q332449', Burn: 'Q15503531', Fleetwood: 'Q8009143', Douglas: 'Q8007956',
      Lowndes: 'Q8014738', Byron: 'Q507665', Tavernier: 'Q145030', Pfeffel: 'Q2964980', Madox: 'Q15440038',
      Denisart: 'Q3164016', Sandi: 'Q55875476', Brady: 'Q7342306', Palladius: 'Q561353', Cato: 'Q180081',
      Timaeus: 'Q367298', Diogenes: 'Q434203', Alexander: 'Q8409', Diomede: 'Q208256', Glaucus: 'Q1081453',
      Norfolk: 'Q67535211', Halifax: 'Q826561', Newcastle: 'Q1425428', Stowe: 'Q2352431', Wilton: 'Q1429120', York: 'Q105285',
      Lancaster: 'Q105278', 'house of Suabia': 'Q130875', 'House of Suabia': 'Q130875', 'St. Domingo': 'Q2919465', 'New-York': 'Q60',
      'Philosophical and Political History of the Establishment of the Europeans in the two Indies': 'Q3137499',
      // The measures named for Troyes ("our Troyes pound", "a pound, Troyes weight") are not the city; "as at Rome,
      // Versailles" (c203-p12) is the papal city of Smith's day, not ancient Rome, which the lake gives the word; and the
      // "law of James II" of 1449 (c302-p15) is the Scottish king's, where the volume's other James II is England's. The
      // note's "See Sandi Istoria civile de Vinezia" (c303-p19) is Vettor Sandi's history of Venice: "Sandi" is
      // tagged, and "Istoria", left standing after it, is the first word of the title, not a name.
      // Philip is Philip II of Spain, king with Mary ("the reign of Philip and Mary"), except c110-p94's "his father,
      // Philip", Philip II of Macedon, whom the lake has no entry for.
      Philip: 'Q34417',
      ...untag('Troyes pound', 'Troyes weight', 'as at Rome', 'law of James II', 'Istoria', 'father, Philip'),
      // The re-tag of 11 December 2026: Smith's Burgundy (c111-p37, "the wine provinces … Burgundy, Guienne, and the
      // Upper Languedoc") is the French province of his day, not the lake's Kingdom of Burgundy (411–1030); his two
      // Northumberlands (c111-p107, c111-p110) are the fifth earl and his household book, not the county.
      ...untag('Burgundy', 'Northumberland'),
    },
  }),
  smith(2, {
    // Books IV and V, and the appendix Smith added to Book IV in 1784 (the accounts of the herring bounty), which
    // follows its last chapter as a chapter of its own (499: book × 100 + 99).
    start: /^BOOK IV\.$/, parts: 2, chapters: 12,
    sections: [{ heading: /^\s*APPENDIX TO BOOK IV$/, n: 499, title: 'Appendix', part: true }],
    // The volume's own decisions, from its cast of 6 December 2026 (bibliotheca/data/cast/wealth-of-nations-2.json, whose
    // overrides say who or what each is): the bare names the volume means one man, place, company or battle by and other
    // books, or volume I, may mean another by (Mary II, "William and Mary", where volume I's is Mary I; Robert II of
    // France; Ferdinand of Aragon, Isabella's husband; the ministers, writers and colonies of Smith's day; the South
    // Sea, Plymouth and Eastland companies; Hannibal's battles and family); then the phrases that name what the bare
    // word does not (Sir Matthew Decker, where the lake gives "Matthew" to the Gospel; John II of France; the saints'
    // islands, palace and orders; the Hudson's Bay and Mississippi companies; the island of St. Domingo, Hispaniola, and
    // the French colony on it, Saint-Domingue; the statutes' "Geo. I.", "Geo. II.", "Geo. III."; the first and second
    // Punic wars; Hutchinson's history and Du Cange's glossary in the notes; the Teutonic order by its whole phrase, the
    // bare adjective being the Germanic peoples' in other books; Guernsey the island, as Jersey is, not the Bailiwick).
    // "Political Economy" and "Moral Philosophy", which Smith names as sciences, stay this volume's, since other books
    // use the words in titles ("Some Leading Principles of Political Economy"). The court of Rome is the papacy (the lake
    // has no Holy See, so the Catholic Church), not the ancient city the shared decision gives "Rome"; the duchy of Milan
    // is the only Milan the volume names. The ideas: Smith's "mercantile" or "commercial system" is mercantilism; his
    // "agricultural systems" and the French "Economists" are physiocracy; the Stoics and the Peloponnesian war are named
    // as such. Left untagged: "Henry IV. of France" (c503-p03, where the volume's other Henry IV is England's), Hamilcar's
    // "son-in-law Asdrubal" (Hasdrubal the Fair, where the volume's other Asdrubal is Hannibal's brother), and "the
    // council of Plymouth" (the Council for New England, not the Plymouth Company).
    decisions: {
      // Events named by the whole phrase (16 December 2026)
      ...at('conquest of Mexico', 'Q828435', 'c407-p21', 'c407-p86'),
      ...at('siege of Veii', 'Q540205', 'c501-p11'),
      'South Sea': 'Q1210696', 'South-sea': 'Q1210696', Anne: 'Q119702', Sardinia: 'Q165154',
      Asdrubal: 'Q311702', Colbert: 'Q188971', Mary: 'Q130812', Cromwell: 'Q44279', Protector: 'Q44279', Madeira: 'Q30188',
      'Nova Scotia': 'Q98931415', Plymouth: 'Q917078', Bahama: 'Q5363289', Lucyan: 'Q5363289', Carthagena: 'Q657461',
      Congo: 'Q796583', Eastland: 'Q4532868', Milanese: 'Q153529', Mun: 'Q505697',
      Parma: 'Q165040', Pelham: 'Q244766', Surinam: 'Q7646305', Westminster: 'Q5123526', Abbeville: 'Q28520', Academy: 'Q193093',
      Alexander: 'Q8409', Almagro: 'Q207668', Amilcar: 'Q185101', Arbuthnot: 'Q435816', Basil: 'Q78',
      Bell: 'Q4082079', Bouchaud: 'Q3298606', Braganza: 'Q853342', Burman: 'Q730541', Caesar: 'Q1048', Calcraft: 'Q6224781',
      Calvin: 'Q37577', Cannae: 'Q179591', Carreri: 'Q1526119', Cassendi: 'Q192315', Cato: 'Q180081',
      Chatham: 'Q208663', Choiseul: 'Q289149', Cortes: 'Q7326', Davenant: 'Q2372111', Ferdinand: 'Q12860',
      Guastalla: 'Q706596', Jersey: 'Q15706498', Lange: 'Q4253718', Lowndes: 'Q8014738', Lucern: 'Q12121', Luther: 'Q9554',
      Mahomet: 'Q9458', Methuen: 'Q609058', Modena: 'Q252580', Newcastle: 'Q1425428',
      Northumberland: 'Q23079', Oceana: 'Q7727029', Porée: 'Q2960049', Portico: 'Q936234', Riquet: 'Q714166',
      Robert: 'Q178918', Scipio: 'Q2253', Sound: 'Q104662', Swift: 'Q41166', Trebi: 'Q271873', Troll: 'Q942376',
      Tyrol: 'Q3161452', 'United Company of Merchants': 'Q83164', Ustaritz: 'Q4639752', Whitehall: 'Q391620', Zama: 'Q200056',
      'Teutonic order': 'Q48189', Guernsey: 'Q3311985', 'Political Economy': 'Q47555', 'Moral Philosophy': 'Q9465',
      'Matthew Decker': 'Q5619170', 'king John of France': 'Q169992', 'St. James': 'Q272162', 'St. Francis': 'Q676555',
      'St. Christopher': 'Q204989', 'St. Thomas': 'Q463937', 'Hudson’s Bay company': 'Q76039', 'Mississippi company': 'Q1192494',
      'St. Domingo': 'Q25277', 'colony of St. Domingo': 'Q861551', 'colony of St Domingo': 'Q861551',
      'Geo. I': 'Q130805', 'Geo. II': 'Q131981', 'Geo. III': 'Q127318', 'first Punic war': 'Q6286', 'second Punic war': 'Q6271',
      Hutchinson: 'Q1892842', 'Du Cange': 'Q442240', 'court of Rome': 'Q9592', Milan: 'Q153529',
      'mercantile system': 'Q162527', 'commercial system': 'Q162527', 'Commercial System': 'Q162527',
      // The owner's decision of 10 December 2026 (WR-35): Smith's "system of natural liberty" (twice, c409-p51) is
      // economic liberalism, one entry, with laissez-faire offered beside it on the Master Index page by a sourced "See
      // also" (lake/scripts/relations.mjs). The phrase takes the two "liberty" tags inside it; "natural liberty" alone,
      // elsewhere in the two volumes, keeps its "liberty" tag.
      'system of natural liberty': 'Q729119',
      'agricultural systems': 'Q183244', Economists: 'Q183244', economists: 'Q183244', Stoics: 'Q48235', 'Peloponnesian war': 'Q33745',
      // The note "{See the Journal of Mr De Lange, in Bell's Travels}" (c409-p40): "Lange" is tagged, and the words
      // before it, left standing alone, are the note's, not a name.
      ...untag('Henry IV. of France', 'son-in-law Asdrubal', 'council of Plymouth', 'See the Journal of Mr'),
    },
  }),
  gibbon(1, {
    gutenberg: 731, first: 1, count: 15, written: 1775, published: 1776, appeared: '1776 (London: W. Strahan and T. Cadell)',
    // From the age of Trajan and the Antonines to the reunion of the empire under Constantine (324).
    era: [98, 324],
    // Rome, to 476, is Ancient Rome (the lake's bare "Rome" is the Republic alone); Germany is the barbarians' Germania.
    // Moses is more often Moses of Chorene, the historian of Armenia, than the lawgiver; "Marcus Aurelius Antoninus" is
    // Marcus Aurelius as often as Caracalla, whose name the lake files it under. (The bare "Severus": see below.) Cyrus is the founder of Persia every time in this volume ("the empire of
    // Cyrus", Xerxes "the descendant of Cyrus"), a name the Prince's cast feeds the lake without (the later volumes'
    // Cyrus are others).
    // Milman's population table of 1845 (note to chapter II, from the Almanach de Gotha) counts the Poland of the
    // partitions, "Prussian and Austrian Poland" and Russia's Congress Poland ("Russia, including Poland"), not the
    // Commonwealth of 1569–1795 that is Gibbon's Poland beside them ("six in Poland"), so those two phrases are left
    // untagged whole. The volume's "balance of power" (twice, chapter XIV) is the tetrarchy's within one empire, "the
    // balance of power established by Diocletian" among his co-emperors and Constantine's "balance of power in the
    // divided empire", not the lake's balance of power among states (Q1125082), so it is left untagged here (the second
    // reader, 26 November 2026; the four of the later volumes are between powers, and stay).
    // The volume's own cast (step 7, 11 December 2026) settles its namesakes by the place. The bare "Severus" is now
    // Septimius Severus, which it is everywhere but chapter XIV (Severus II, the Caesar and Augustus of 305–307) and one
    // note's "Sulp. Severus", which are left untagged by their places; "Alexander Severus" and "Sulpicius Severus" are
    // terms of their own. "Brutus" is the Brutus of the Ides every time, "Pius" Antoninus Pius every time, and "Maximin"
    // Maximin the Thracian outside chapter XIV, whose Maximin is Daia (left untagged by its places). The bare "Pliny" is
    // left untagged wherever the sentence makes him the younger, who has no entry. "Cæsar" is Julius Caesar (the cast
    // keeps the name its own) except where it is the title, the family name or a book "in Cæsar.". The bare
    // "Antoninus" is Antoninus Pius, Marcus, Caracalla and Elagabalus in turn, the wall of Antoninus and the name passed
    // down as a title, so it is left untagged and each place where the sentence settles the man is given him. "nucleus"
    // (c10-n119, Gatterer's "the nucleus of the Alemannic nation") is a figure, and "Aristo of Pella" (c15-n49) is not
    // Aristotle. "G." is M. Guizot's signature to his notes, not Virgil's Georgics, an alias of which it is.
    // "Herculius" is Maximian ("the one of Jovius, the other of Herculius"), whom Wikidata does not call so, not
    // Constantius Chlorus, whom it does. "Asia" stays the continent, as it was tagged before the cast ("the confines of
    // Europe and Asia"), not the Roman province of Asia the lake also files the name under.
    decisions: { Rome: 'Q1747689', 'Marcus Aurelius Antoninus': null, Cyrus: 'Q8423',
      Severus: 'Q1442', Brutus: 'Q172248', Pius: 'Q1429', Maximin: 'Q1777', Cæsar: 'Q1048', Antoninus: null, 'G.': null,
      Herculius: 'Q46768', Asia: 'Q48',
      // Celsus is the philosopher Origen answers (chapter XV), but the usurper in Africa of chapters X–XI and the jurist
      // Julius Celsus (c02-n158) are others, who have no entry.
      ...at('Celsus', null, 'c02-n158'),
      // The river Po: the tagger takes no proper name under three letters from the dictionary, so each place is given it.
      ...at('Po', 'Q643', 'c01-p100', 'c11-p02', 'c11-p49', 'c14-p84'),
      // Names seen once, which the volume's adopted names gave their entities before its cast and the cast does not
      // look at (it reads names seen twice): kept as they were.
      'Antoninus Caracalla': 'Q1446', 'Didius Julianus': 'Q1440', Heliogabalus: 'Q1762', 'Scipio Africanus': 'Q2253',
      Genoa: 'Q1449', Romagna: 'Q244482', Theseus: 'Q1320718',
      // The cast's book-only names (its report's list: names Wikidata does not give the man, so the lake does not learn
      // them), given back here; the places where the same name is another man are left untagged: Augustus's father
      // C. Octavius, Mahomet the Second, Ruricius Pompeianus (Constantine's war, chapter XIV). "Gen." (Genesis, c15-n99)
      // is a reference's abbreviation, the tag would end on its full stop.
      Vopiscus: 'Q534986', Constantius: 'Q131195', Artaxerxes: 'Q371319', Lyons: 'Q456', Diodor: 'Q171241',
      Matt: 'Q43600', Numa: 'Q200031', Chrysostom: 'Q43706', Helena: 'Q170164', Justinian: 'Q41866',
      Pompeianus: 'Q947726', Mahomet: 'Q9458', Octavius: 'Q1405', Melito: 'Q359945', Papias: 'Q273053', 'Gen.': null,
      ...at('Octavius', null, 'c03-n48#2'), 
      ...at('Pompeianus', null, 'c14-p89#1', 'c14-p89#2', 'c14-p89#3'),
      // c09-n53's "Paul Diaconus" and "Paul's followers" are Paul the Deacon, who has no entry.
      // Whole names, as the cast's run reads them (its own names out of the lake, so "Tertullian de Idololatria" is one
      // run there and "Idololatria" alone in the tagged book): decided here, so that no name the reader leaves untagged
      // is one its cast did not see (the Prince's "Nicolo" and "the Sicilian", closed the same way). A book's title goes to
      // its author; "the Danish Varro" is Suhm, not Varro; the rest are left untagged whole.
      'Tertullian de Idololatria': 'Q174929', 'Cyprian de Lapsis': 'Q190240', 'Apollo Palatine': 'Q37340',
      ...untag('Severini Pannonia', 'Vienna Jahrbuch', 'Danish Varro', 'Friths of Dumbarton', 'Brigantes of Britain',
        'Notitia of Gaul', 'Pytheas of Marseilles', 'Olympus of Scandinavia', 'Lucius Commodus Hercules', 'Balista Victorinus Celsus'),
      ...untag('Prussian and Austrian Poland', 'including Poland', 'balance of power'),
      ...at('nucleus', null, 'c10-n119'), ...at('Aristo', null, 'c15-n49'),
      // Two of the cast's records held at the review of 11 December 2026 and confirmed after the volume's lake build,
      // their book-only names given back here (the third, Aurelius Victor, is fed by its label): "Augustin" is St Augustine
      // of Hippo at each of its nine places (De Civitate Dei, Faustus his adversary, the Donatists), "Anquetil" is
      // Anquetil-Duperron, the Zendavesta's translator, at each of its twelve (chapter VIII's notes). "Venetia" is the
      // Roman province (c14-p89, Verona and the Adige), not the city of Venice, and the lake has no entry for the region:
      // left untagged. "Dion" alone is Dion Cassius at each of its places ("Dion, l. lxxii. p. 1210", "the historian Dion",
      // "the mutilated text of Dion and the imperfect epitome of Xiphilin"); the cast cannot take the bare name, which the
      // book also writes in lower case once (c06-n41), so the shelf gives it.
      Augustin: 'Q8018', Anquetil: 'Q330089', Venetia: null, Dion: 'Q185223',
      // Eutropius → untagged (1): the father of Constantius Chlorus ("Eutropius, his father, was one of the most considerable
      // nobles of Dardania"), not the historian; Epitom → untagged (1): "Livy Epitom.", the epitome of Livy, not the Epitome
      // de Caesaribus that "Victor in Epitom." means elsewhere
      ...at('Eutropius', null, 'c13-p13'), ...at('Epitom', null, 'c03-n16'),
      // Augustus → untagged (4): the imperial title or the name itself ("if to Cæsar and Augustus", "that of Augustus was chosen", "Augustus was therefore a personal, Cæsar a family distinction"), and "St. Augustus", a slip for St. Augustine (c15-n237)
      ...at('Augustus', null, 'c11-n56', 'c15-n237', 'c03-p47#1', 'c03-p47#2'),
      // Cæsar → untagged (62): the title Caesar (a rank, "the new Cæsar", "the Cæsar Galerius"), the name ("Octavianus, surnamed Cæsar", "the house of Cæsar"), and the books named so ("Victor in Cæsar.", "Julian in Cæsar.", "Sueton. in Cæsar.", "Plutarch in Cæsar.", Spanheim's notes on Julian's Caesars), not Julius Caesar
      ...at('Cæsar', null, 'c02-n49', 'c03-p03#1', 'c03-p03#2', 'c03-n05#2', 'c03-p47#1', 'c03-p47#2', 'c03-p47#3', 'c03-n50#1', 'c03-n50#2', 'c03-n50#3', 'c03-n50#4', 'c03-p57', 'c03-p76', 'c03-n83', 'c04-p81', 'c05-n09', 'c05-p25', 'c05-p71#1', 'c05-p71#2', 'c06-n88', 'c06-p101#1', 'c06-p101#2', 'c07-p51', 'c07-p77', 'c07-n87', 'c07-p91', 'c10-n193', 'c10-n227', 'c10-n258', 'c11-n05', 'c11-n26', 'c11-n56', 'c12-p105', 'c13-p08', 'c13-p72', 'c13-p98', 'c13-p104', 'c13-n127#2', 'c13-p154', 'c14-p10#1', 'c14-p10#2', 'c14-n11', 'c14-p15#1', 'c14-p15#2', 'c14-n21', 'c14-p23#1', 'c14-p23#2', 'c14-n29', 'c14-p35', 'c14-p50#1', 'c14-p50#2', 'c14-n51', 'c14-n58', 'c14-p59', 'c14-n109', 'c14-p118', 'c14-p125#1', 'c14-p125#2', 'c14-p128', 'c14-p143', 'c14-p157', 'c15-n303'),
      // Pliny → untagged (2): Pliny the Younger, whom no name form of this volume brings into the lake: his Panegyric and Epistles, his government of Bithynia and his tribunal there ("the younger Pliny", "the humane Pliny"), the friend of Tacitus; and the places the note does not settle (Seneca, Pliny and Plutarch on slaves, c02-n68; a phrase quoted without a book, c11-n74; "the elder and the younger Pliny", c15-p290). Every other bare Pliny is the Elder's Natural History or geography
      ...at('Pliny', null, 'c02-n68', 'c11-n74'),
      // Ptolemy → untagged (2): "King Ptolemy" of Egypt (c15-p13), and "in the time of Ptolemy" (c02-n02), which the note does not settle; every other Ptolemy is the geographer
      ...at('Ptolemy', null, 'c15-p13', 'c02-n02'),
      // Julian → Q1440 (18): Didius Julianus, who bought the empire in 193 (chapter V); every other bare Julian is Julian the Apostate, the author of the Cæsars and the Orations
      ...at('Julian', 'Q1440', 'c05-p16', 'c05-n17', 'c05-p19#1', 'c05-p19#2', 'c05-p19#3', 'c05-n20', 'c05-n21#1', 'c05-n21#2', 'c05-p23#1', 'c05-p23#2', 'c05-p25', 'c05-p40', 'c05-p44#2', 'c05-p46#1', 'c05-p46#2', 'c05-p50', 'c05-p52#1', 'c05-p52#2'),
      // Julian → untagged (3): "the Julian line", the house of Caesar (c03-p47), and the usurper Julian who took the purple at Carthage in Diocletian's reign (c13-p57, c13-n59)
      ...at('Julian', null, 'c03-p47', 'c13-p57', 'c13-n59'),
      // Philip → Q130650 (5): "the son of Philip", Alexander the Great's father, Philip II of Macedon; every other bare Philip is the emperor Philip the Arab
      ...at('Philip', 'Q130650', 'c01-p26', 'c06-p60', 'c08-p03', 'c08-p79', 'c10-p242'),
      // Philip → Q34417 (1): "the last illness of Philip II. of Spain"
      ...at('Philip', 'Q34417', 'c14-n62'),
      // Constantius → untagged (3): Manso's book "Leben Constantius des Grossen" (Constantine's life, c10-n219, c13-n14) and Julius Constantius, Constantine's half-brother (c14-n29); every other bare Constantius is Constantius Chlorus
      ...at('Constantius', null, 'c10-n219', 'c13-n14', 'c14-n29'),
      // Maximian → untagged (1): "the younger Maximian", Galerius (c13-p13); every other Maximian is Maximian Herculius
      ...at('Maximian', null, 'c13-p13#1'),
      // Valerian → untagged (1): Valerian the younger, "the brother of Gallienus"; every other bare Valerian is the emperor
      ...at('Valerian', null, 'c10-n236'),
      // Galerius → untagged (1): "M. Galerius", the son of Antoninus Pius who died young; every other Galerius is the emperor
      ...at('Galerius', null, 'c03-n80'),
      // Antoninus → Q1429 (5): Antoninus Pius ("the elder Antoninus", "the pious Antoninus", "Antoninus had two sons", "Hadrian, Antoninus &c.")
      ...at('Antoninus', 'Q1429', 'c01-p41', 'c03-p72', 'c03-n80#2', 'c03-p82#2', 'c15-n293'),
      // Antoninus → Q1446 (5): Caracalla, who reigned as Antoninus ("son of Antoninus and grandson of Severus", c06-p83)
      ...at('Antoninus', 'Q1446', 'c05-n84', 'c06-n13', 'c06-n22', 'c06-n36', 'c06-p83#3'),
      // Antoninus → Q1762 (5): Elagabalus, who took the name Antoninus ("the victory of Antoninus" over Macrinus, c06-p83)
      ...at('Antoninus', 'Q1762', 'c06-p73', 'c06-p78', 'c06-n80', 'c06-p83#1', 'c06-p87'),
      // Antoninus → Q1430 (1): "M. Antoninus", Marcus Aurelius
      ...at('Antoninus', 'Q1430', 'c03-n62'),
      // Second pass (December 2026): every name another volume of the history links and this one left untagged was
      // read again in its sentence, and each phrase that names an event with an item of its own is the event's,
      // whole. What follows stands over the lines above.
      // Countries and peoples' lands, by the sense the volume's age gives them: Italy is Roman Italy, the peninsula
      // where the sentence is of later ages; Germany is Tacitus's Germania, not modern Germany nor the two provinces
      // on the Rhine; Egypt is the Roman province, the old kingdom for its gods, kings and priests, and the
      // Ptolemies' is left; Greece is ancient Greece, left where the word is a late province or the modern country;
      // Spain is the Roman Hispania
      Italy: 'Q913582',
      ...at('Italy', 'Q145694', 'c00-p10', 'c00-p43', 'c02-n89#1', 'c02-n89#2', 'c04-n56', 'c10-p07#1', 'c10-p07#2', 'c10-p30', 'c15-p132'),
      ...at('Italy', null, 'c05-n07', 'c15-n259'), Germany: 'Q62646',
      ...at('Germany', null, 'c00-p12', 'c02-n89#1', 'c02-n89#2', 'c09-p04#2', 'c09-p27#1', 'c10-n10', 'c10-n119#2', 'c01-p86', 'c01-p95', 'c03-p69', 'c10-p104'),
      Egypt: 'Q202311',
      ...at('Egypt', 'Q11768', 'c05-n34', 'c08-p76', 'c10-p242', 'c12-n141', 'c03-n42', 'c15-n20', 'c15-n22', 'c15-n99'),
      ...at('Egypt', 'Q11696332', 'c04-n56', 'c07-n90'),
      ...at('Egypt', null, 'c01-n124#1', 'c01-n124#2', 'c10-n75', 'c11-p91', 'c02-p53#1', 'c06-p145#1'),
      Greece: 'Q11772',
      ...at('Greece', null, 'c01-p106', 'c01-p115#1', 'c06-n163', 'c14-p131', 'c01-p128', 'c02-n89#1', 'c02-n89#2'),
      Spain: 'Q186513', ...at('Spain', 'Q12837', 'c01-p128#1'),
      ...at('Spain', null, 'c01-p128#2', 'c02-n89#1', 'c02-n89#2', 'c14-n62'), Syria: 'Q13415123', Armenia: 'Q208404',
      ...at('Armenia', null, 'c00-p29', 'c08-n18'), India: 'Q60140', Hindostan: 'Q60140', Mauritania: 'Q309272',
      Numidia: 'Q12901244', Media: 'Q20437507', Iberia: 'Q19083', Albania: 'Q177076', Mæsia: 'Q199499',
      Rhætia: 'Q156789', Campania: 'Q3651807', Aquitaine: 'Q715376',
      ...at('Epirus', 'Q565751', 'c01-p115', 'c02-p101', 'c10-p171'), Cyprus: 'Q2967757', Libya: 'Q2370577',
      Ireland: 'Q22890', ...at('Ireland', null, 'c09-n22#1'), America: 'Q828', ...at('America', null, 'c00-n60'),
      'Great Britain': 'Q23666', Bosphorus: 'Q35958', 'Thracian Bosphorus': 'Q35958',
      ...at('Bosphorus', 'Q321371', 'c01-p26', 'c10-p134#1', 'c10-p134#2', 'c10-p134#3', 'c10-p134#4', 'c10-n138', 'c10-n141', 'c10-p148', 'c10-p166#1'),
      'Cimmerian Bosphorus': 'Q321371',
      // Dacia is the province of Trajan (106-275), then Aurelian's new Dacia south of the Danube, then the country of
      // the Dacians
      Dacia: 'Q971609',
      ...at('Dacia', 'Q1223485', 'c11-p44#2', 'c11-p144', 'c14-p15#1', 'c14-p15#2', 'c14-p128', 'c14-p131'),
      ...at('Dacia', 'Q173082', 'c09-p04', 'c09-n05', 'c11-p44#3', 'c11-n46'),
      // Rulers one name is shared by: each place by its sentence
      Gibbon: 'Q161841', Alexander: 'Q1769',
      ...at('Alexander', 'Q8409', 'c01-p26', 'c01-p115', 'c01-p118', 'c02-p01', 'c02-n02', 'c03-p40', 'c03-n42#1', 'c03-n42#2', 'c05-n74', 'c06-p60#2', 'c06-n63#1', 'c06-n63#2', 'c08-n04', 'c08-n61', 'c08-p72', 'c10-p47', 'c13-p98', 'c15-p10', 'c15-p15', 'c08-p03#1'),
      ...at('Alexander', null, 'c05-n109'), Probus: 'Q187068', ...at('Probus', null, 'c13-p108#1'), Claudius: 'Q1411',
      ...at('Claudius', null, 'c07-n67', 'c04-p22', 'c12-n12'),
      ...at('Claudius', 'Q46762', 'c10-n53', 'c10-n133', 'c10-n173', 'c11-p01', 'c11-p04#1', 'c11-p04#2', 'c11-p06#1', 'c11-p06#2', 'c11-p06#3', 'c11-p06#4', 'c11-p06#5', 'c11-p06#6', 'c11-n10', 'c11-p11#1', 'c11-p11#2', 'c11-p11#3', 'c11-p14#1', 'c11-p14#2', 'c11-p14#3', 'c11-p16', 'c11-p18', 'c11-p20', 'c11-p22', 'c11-p23', 'c11-p24', 'c11-p27#1', 'c11-p27#2', 'c11-p27#3', 'c11-p27#4', 'c11-n28', 'c11-n29', 'c11-p30', 'c11-p40', 'c11-p49', 'c11-n56', 'c11-p88', 'c11-p101', 'c11-p104#1', 'c11-p104#2', 'c12-p41', 'c12-n115', 'c13-p13', 'c14-p143'),
      Victor: 'Q275606',
      ...at('Victor', 'Q426008', 'c04-n80', 'c06-n76', 'c10-n258#1', 'c11-n26#1', 'c11-n26#2', 'c11-n65', 'c11-n78#2', 'c11-n87', 'c11-n139', 'c11-n154', 'c12-n33#2', 'c12-n90#2', 'c13-n02#1', 'c13-n15#2', 'c13-n59', 'c13-n74', 'c13-n162', 'c13-n164', 'c14-n21#1', 'c14-n24', 'c14-n116', 'c14-n162'),
      ...at('Victor', null, 'c12-n95', 'c10-p80', 'c12-n142', 'c06-n28'), Marcus: 'Q1430',
      ...at('Marcus', null, 'c15-p44'), ...at('Marcus Aurelius Antoninus', 'Q1430', 'c03-p84', 'c13-n84'),
      Philip: 'Q1817', ...at('Philip', null, 'c03-n48', 'c06-n181', 'c15-n177', 'c15-n235', 'c15-n289'),
      Moses: 'Q9077', ...at('Moses', 'Q365695', 'c13-n79#2', 'c13-n80', 'c13-n118'),
      ...at('Tacitus', 'Q177988', 'c12-n06', 'c12-p09', 'c12-p11#1', 'c12-p11#2', 'c12-p11#3', 'c12-n15', 'c12-p17#2', 'c12-p19#1', 'c12-p19#2', 'c12-p19#3', 'c12-n20', 'c12-p21#1', 'c12-p21#2', 'c12-p21#3', 'c12-n23', 'c12-p27', 'c12-p29', 'c12-p32#1', 'c12-p32#2', 'c12-p35', 'c12-p36', 'c12-p38#1', 'c12-p38#2', 'c12-p38#3', 'c12-p41'),
      ...at('Severus', 'Q46814', 'c14-p10#1', 'c14-p10#2', 'c14-p23', 'c14-p35', 'c14-p37', 'c14-p38', 'c14-p39#1', 'c14-p39#2', 'c14-p39#3', 'c14-n40', 'c14-p43#1', 'c14-p43#2', 'c14-p50', 'c14-p53', 'c14-p118'),
      ...at('Severus', 'Q336704', 'c15-n264'),
      ...at('Maximin', 'Q189095', 'c14-p10', 'c14-p50#1', 'c14-p50#2', 'c14-n52#1', 'c14-n52#2', 'c14-n58', 'c14-p59#1', 'c14-p59#2', 'c14-n63', 'c14-n109', 'c14-p115#1', 'c14-p115#2', 'c14-p115#3', 'c14-p115#4', 'c14-n116', 'c14-n117', 'c14-p118#1', 'c14-p118#2', 'c14-p118#3', 'c14-p118#4', 'c14-p118#5', 'c14-p118#6', 'c14-p118#7', 'c14-n120', 'c14-p125'),
      Sapor: 'Q191455', Shahpour: 'Q191455', ...at('Sapor', 'Q234860', 'c15-n275', 'c08-n54#2'),
      ...at('Sapor', null, 'c08-n54#1'),
      ...at('Maximus', 'Q1797', 'c07-p46#1', 'c07-p46#2', 'c07-p48', 'c07-p51#1', 'c07-p51#2', 'c07-p51#3', 'c07-n56#1', 'c07-n56#2', 'c07-p61', 'c07-p62', 'c07-p65#1', 'c07-p65#2', 'c07-p69', 'c07-p71#1', 'c07-p71#2', 'c07-p74'),
      Albinus: 'Q237960',
      ...at('Gallus', 'Q171023', 'c10-p71', 'c10-p74', 'c10-n79', 'c10-p80#1', 'c10-p80#2', 'c10-p80#3', 'c10-p85#1', 'c10-p85#2'),
      ...at('Gallus', 'Q380822', 'c01-n05#2', 'c01-n05#3'),
      ...at('Marius', 'Q177975', 'c01-n44', 'c02-p36', 'c03-p36', 'c14-n107'),
      ...at('Marius', 'Q310442', 'c10-p218', 'c10-n221', 'c10-p223', 'c10-n224', 'c10-n225', 'c11-p80'),
      ...at('Saturninus', 'Q437604', 'c12-p78#1', 'c12-p78#2', 'c12-p78#3', 'c12-p81'),
      ...at('Valens', 'Q172471', 'c13-p147'),
      ...at('Valens', 'Q311274', 'c14-p128', 'c14-p131#1', 'c14-p131#2', 'c14-p131#3'),
      ...at('Valens', 'Q656609', 'c10-p218', 'c10-n221', 'c10-p223'),
      ...at('Celsus', 'Q252849', 'c10-n216', 'c10-p218', 'c10-n221', 'c11-p20'), Firmus: 'Q373846',
      ...at('Marinus', 'Q263444', 'c10-p02#1', 'c10-p02#2', 'c10-n03'), Artaban: 'Q316067',
      ...at('Varanes', 'Q310215', 'c08-n54', 'c12-n109'), ...at('Baharam', 'Q310215', 'c12-n109'),
      ...at('Varanes', 'Q299255', 'c12-p107'), ...at('Bahram', 'Q299255', 'c12-p107', 'c12-n111'),
      ...at('Constantine', 'Q46734', 'c14-p131#6', 'c14-n134'),
      ...at('Licinius', 'Q166731', 'c14-p131#5', 'c14-n134'), ...at('Licinius', 'Q184549', 'c14-n52'),
      Theodora: 'Q232094', ...at('Constantia', 'Q238023', 'c14-n29', 'c14-p115', 'c14-p160#1', 'c14-p160#2'),
      'Julius Constantius': 'Q450702', ...at('Eutropia', 'Q291738', 'c14-n29'),
      ...at('Theodosius', 'Q46696', 'c02-n129', 'c13-p147', 'c15-p245'), Antony: 'Q51673', Anthony: 'Q51673',
      'Marc Antony': 'Q51673', ...at('Charles', 'Q32500', 'c13-p151#2', 'c13-p151#3'), 'Charles V': 'Q32500',
      'Charles the Fifth': 'Q32500', ...at('Charles XII', 'Q52934', 'c06-p60'),
      ...at('Charles the Twelfth', 'Q52934', 'c10-p07'),
      ...at('Agrippa', 'Q48174', 'c02-n94', 'c03-p06', 'c06-n28', 'c10-n140'),
      ...at('Agrippa', 'Q313419', 'c02-n91', 'c02-n114'), ...at('Caius', 'Q298162', 'c02-n94', 'c15-n25'),
      ...at('Caius', 'Q313439', 'c02-n158'), ...at('Herod', 'Q51672', 'c15-p10', 'c15-n23'), Camillus: 'Q294862',
      ...at('Camillus', 'Q710717', 'c03-n62#2'), ...at('Camillus Scribonianus', 'Q710717', 'c03-n62'),
      ...at('Julianus', 'Q1440', 'c05-n18', 'c05-n22'), ...at('Salvius Julianus', 'Q533755', 'c02-n158'),
      ...at('Darius', 'Q102865', 'c05-n74', 'c08-p08', 'c08-n80', 'c13-p98'),
      ...at('Darius', 'Q44387', 'c11-p44', 'c08-n17#2'), Tarquin: 'Q193047', ...at('Cato', 'Q180081', 'c03-n102'),
      ...at('Cato', 'Q193506', 'c05-n62'), ...at('Scipio', 'Q2253', 'c13-n10'), Sylla: 'Q483783', Arsaces: 'Q315913',
      Narses: 'Q264903', ...at('Abgarus', 'Q320168', 'c15-n274'), Byzantium: 'Q23725', Kobad: 'Q244071',
      'Servius Tullius': 'Q192998', ...at('Servius', 'Q192998', 'c02-n33'), ...at('Servius', 'Q355350', 'c15-n82'),
      Catiline: 'Q75826', Verres: 'Q368219', 'Frederic II': 'Q130221', ...at('Frederic', 'Q130221', 'c04-n56#2'),
      'Louis XIV': 'Q7742', ...at('Mahomet the Second', 'Q34503', 'c00-p58'), Mohammed: 'Q9458', Timour: 'Q8462',
      Zingis: 'Q720', Omar: 'Q8467', 'Shah Abbas': 'Q171349', Placidia: 'Q237907', Arcadius: 'Q159369',
      'Nicephorus Phocas': 'Q41625', Jovian: 'Q34074', ...at('Theodoric', 'Q110892', 'c09-n100'),
      ...at('Theodoric', 'Q105105', 'c10-p30'), Ajax: 'Q172725', Sesostris: 'Q16879570', Minos: 'Q23168',
      'Pontius Pilate': 'Q17131', ...at('Flavian family', 'Q200565', 'c02-n25'),
      ...at('Flavian house', 'Q200565', 'c03-p66'),
      // The writers the text and its notes cite, named as the notes name them; "Herod." is Herodian in the history of
      // his own age and once Herodotus
      ...at('Herod', 'Q313056', 'c04-n26', 'c04-n68', 'c05-n18', 'c05-n33', 'c05-n35', 'c05-n49', 'c06-n38'),
      ...at('Herod', 'Q26825', 'c15-p12'),
      ...at('Herod', 'Q311879', 'c02-p97#1', 'c02-p97#2', 'c02-p100', 'c02-p101#1', 'c02-p101#2'), Plin: 'Q82778',
      ...at('Plin', 'Q168707', 'c01-n23', 'c01-n56', 'c02-n37', 'c03-n32', 'c03-n33', 'c03-n70', 'c04-n75', 'c06-n177', 'c06-n180', 'c07-n27', 'c15-n144', 'c15-n244', 'c15-n285'),
      ...at('Pliny', 'Q168707', 'c01-n20', 'c02-p93', 'c02-n96', 'c02-n131', 'c03-p101', 'c03-n102', 'c06-p178', 'c06-n185', 'c06-n188', 'c10-n57#2', 'c13-n139#1', 'c13-n139#2', 'c15-p143', 'c15-p239', 'c15-n243', 'c15-p255', 'c15-p284', 'c15-p290', 'c15-n291#1'),
      Spanheim: 'Q70223', ...at('Spanheim', 'Q325341', 'c15-n197', 'c15-n203'), Germania: 'Q428114',
      ...at('Germania', null, 'c09-n12', 'c10-n97', 'c12-n59'),
      ...at('Joseph', 'Q134461', 'c01-n55', 'c01-n68', 'c01-n81', 'c01-n83', 'c02-n23', 'c02-n91', 'c02-n114', 'c02-n118', 'c02-n123', 'c15-n26', 'c15-n101', 'c15-n206', 'c15-n303'),
      ...at('Dionysius', 'Q26204', 'c02-n21', 'c06-n141'), ...at('Dionysius', 'Q328736', 'c10-n249', 'c10-n260'),
      ...at('Dionysius', 'Q679837', 'c15-n220', 'c15-n226', 'c15-n241'), Dionys: 'Q26204',
      ...at('Peter', 'Q964738', 'c10-n31', 'c10-n194', 'c10-n204', 'c10-n207', 'c13-n105#1', 'c13-n105#2', 'c13-n111', 'c13-n113', 'c13-n120'),
      'Peter the Patrician': 'Q964738', ...at('Cassius', 'Q185223', 'c03-n49', 'c03-n94'),
      ...at('Cassius', 'Q299291', 'c03-n62#2', 'c03-n62#3', 'c03-n88', 'c03-n89#2'),
      ...at('Clemens', 'Q188883', 'c15-n65', 'c15-n119', 'c15-n154', 'c15-n155', 'c15-p280'),
      ...at('Clemens', 'Q42887', 'c15-n177', 'c15-n181'), ...at('Justin', 'Q210853', 'c13-n79', 'c15-n21'),
      ...at('Paulus', 'Q248628', 'c05-p111'), ...at('Gregory', 'Q337537', 'c10-n152', 'c15-n242#2'),
      ...at('Gregor', 'Q337537', 'c10-n181'), ...at('Theophilus', 'Q220787', 'c15-p125', 'c15-n131', 'c15-n289'),
      ...at('Demetrius', 'Q559194', 'c15-p249#1', 'c15-p249#2'), ...at('Basil', 'Q78', 'c01-p95'),
      ...at('Basil', 'Q44258', 'c15-n242'), ...at('Nepos', 'Q109594', 'c02-n81', 'c13-n03'),
      ...at('Apollonius', 'Q297040', 'c11-p106'), ...at('Apollonius', 'Q619457', 'c15-n293#1', 'c15-n293#2'),
      Burnet: 'Q715203', ...at('Burnet', 'Q2250014', 'c15-n259'), ...at('Pocock', 'Q1291915', 'c05-n94', 'c10-n162'),
      ...at('Pocock', 'Q1748131', 'c08-n87', 'c15-n180', 'c15-n252'),
      ...at('Valois', 'Q1216298', 'c06-n59#1', 'c06-n59#2', 'c06-n59#3', 'c15-n258'), Schlegel: 'Q157271',
      Gesner: 'Q60116', ...at('Warburton', 'Q1648333', 'c15-n99'), ...at('Rufus', 'Q666127', 'c12-n116'),
      Moyle: 'Q7965683', Jornandes: 'Q131548', Hume: 'Q37160', Malcolm: 'Q1700959', Hyde: 'Q641882',
      'Dr. Hyde': 'Q641882', 'D’Anville': 'Q733907', Maffei: 'Q1587432', 'Le Clerc': 'Q116022', Robertson: 'Q1113461',
      'Le Beau': 'Q2959595', Ossian: 'Q15837802', Nardini: 'Q3064854', Manso: 'Q110090', Marcellin: 'Q172198',
      Middleton: 'Q979071', Wotton: 'Q3404845', Prideaux: 'Q5941597', Beausobre: 'Q608155', Wesseling: 'Q1443967',
      Pagi: 'Q4775521', Bayle: 'Q214816', Michaelis: 'Q68133', Dodwell: 'Q3132744', Reimar: 'Q706888',
      Shaw: 'Q3525561', Dupin: 'Q3261837', Godefroy: 'Q910926', Gothofred: 'Q910926', Chardin: 'Q714834',
      Eutychius: 'Q1378989', 'Bibliotheque Orientale': 'Q124040687', Scaliger: 'Q315163', Lardner: 'Q6969728',
      Fabricius: 'Q61894', Freret: 'Q320870', Donatus: 'Q20203291', Montfaucon: 'Q705306', Bleterie: 'Q3168735',
      Whitaker: 'Q3182731', Heeren: 'Q24139', Muratori: 'Q471529', Jones: 'Q273969', Cellarius: 'Q62674',
      ...at('Cave', 'Q8006641', 'c15-n88', 'c15-n227', 'c15-n232#1', 'c15-n232#2'), Milton: 'Q79759',
      ...at('Camden', 'Q364239', 'c01-n13', 'c12-n72'), Beaufort: 'Q2413971', Mela: 'Q297515', Malthus: 'Q13526',
      Tavernier: 'Q145030', Zeno: 'Q171303', 'Von Hammer': 'Q89546', 'D’Herbelot': 'Q809421', Mariana: 'Q939889',
      Jortin: 'Q6242092', Watson: 'Q7329838', Ernesti: 'Q72076', 'M. de Guignes': 'Q1708317', Havercamp: 'Q3483509',
      Meursius: 'Q547901', Dubos: 'Q432585', Photium: 'Q243187', Photius: 'Q243187', Heyne: 'Q63182',
      Macpherson: 'Q312562', Heineccius: 'Q65409', Mascou: 'Q120965', Synesius: 'Q357027', Procop: 'Q186153',
      Geddes: 'Q6830557', Wetstein: 'Q124713', ...at('Bernard', 'Q188411', 'c15-p132', 'c15-n135'),
      ...at('St. Bernard', null, 'c14-n85#1', 'c14-n85#2'), Corneille: 'Q747', Abulfeda: 'Q311462',
      'Malte-Brun': 'Q980235', Buchanan: 'Q715169', Ockley: 'Q2401430', Giannone: 'Q1379553', Reland: 'Q247320',
      Solinus: 'Q520487', Macrob: 'Q313934', Macrobius: 'Q313934', Arnobius: 'Q342416', Jerom: 'Q44248',
      Chandler: 'Q323506', Gale: 'Q2424128', Arbuthnot: 'Q435816', Reitz: 'Q1684999', Pomponius: 'Q944631',
      Toll: 'Q2180370', Noodt: 'Q707221', Gravina: 'Q727363', Bach: 'Q91884', Baron: 'Q317900', Baronius: 'Q317900',
      Savaron: 'Q4403683', Apoll: 'Q302936', 'Sidonius Apollinaris': 'Q302936', Bacon: 'Q37388', Spon: 'Q1320032',
      Wheeler: 'Q7526946', Horat: 'Q6197', 'Sainte Croix': 'Q3120451', ...at('Croix', 'Q3120451', 'c09-n123'),
      Tiraboschi: 'Q978614', 'Silvestre de Sacy': 'Q507774', Sacy: 'Q507774', Volney: 'Q466093',
      'Cosmas Indicopleustes': 'Q355633', Rousseau: 'Q6527', Abulghazi: 'Q336146', 'Paul Diaconus': 'Q160424',
      'Paulus Diaconus': 'Q160424', ...at('Paul', 'Q160424', 'c09-n53#1', 'c09-n53#2'), 'William Temple': 'Q2248538',
      Tasso: 'Q168962', Olympiodor: 'Q506553', Eginhard: 'Q154526', Banduri: 'Q1091050', Peyssonel: 'Q2976681',
      Praxiteles: 'Q105290', Greaves: 'Q381336', Bonamy: 'Q1440354', 'Isaac Vossius': 'Q3112766', Idatius: 'Q221465',
      Halley: 'Q47434', Prosper: 'Q454652', Noris: 'Q3054644', Fontenelle: 'Q310309', Petavius: 'Q1187608',
      Petav: 'Q1187608', 'Leo Diaconus': 'Q362589', Turner: 'Q3481531', Luther: 'Q9554', Duchesne: 'Q518403',
      'La Mothe': 'Q1451251', Spelman: 'Q5345382', Casaub: 'Q436002', 'Gregory Nazianzen': 'Q44011',
      Amelius: 'Q248624', 'Cardinal de Retz': 'Q353879', 'Jeffrey of Monmouth': 'Q188344', Carte: 'Q3401937',
      Baluze: 'Q289351', ...at('Rufinus', 'Q365835', 'c14-n72'), 'Flaminius Vacca': 'Q527235', Bentley: 'Q712899',
      Selden: 'Q735697', Limborch: 'Q691944', Ludolphus: 'Q66475', Catullus: 'Q163079', Erasmus: 'Q43499',
      Zuinglius: 'Q123034', Barbeyrac: 'Q117818', Blondel: 'Q330538', Renaudot: 'Q710804', Sulp: 'Q336704',
      'Minucius Felix': 'Q319423', ...at('Cyril', 'Q44079', 'c15-n279'),
      // Works, gods and persons of religion
      'Theodosian Code': 'Q4300', 'Theodosian code': 'Q4300', 'Codex Theodos': 'Q4300', 'Cod. Theod': 'Q4300',
      ...at('Code', 'Q4300', 'c14-n136'), 'Academy of Inscriptions': 'Q337526',
      ...at('Saturnalia', 'Q3950848', 'c02-n27', 'c15-n87'), 'Sibylline books': 'Q664251',
      'Esprit des Loix': 'Q514727', 'Alexandrian Chronicle': 'Q1087874', 'Wealth of Nations': 'Q233562',
      Iliad: 'Q8275', Odyss: 'Q35160', Odyssey: 'Q35160', Digest: 'Q838526', Pandects: 'Q838526',
      Misopogon: 'Q1938873', 'Divine Legation of Moses': 'Q7730424', Pentateuch: 'Q162062', Scriptures: 'Q1845',
      'Acts of the Apostles': 'Q40309', Metamorph: 'Q184742', Bodleian: 'Q82133', Jupiter: 'Q4649',
      ...at('Jupiter', null, 'c04-n75'), Ahriman: 'Q223805', Serapis: 'Q214554', Isis: 'Q79876', Venus: 'Q47652',
      ...at('Mars', 'Q112', 'c02-n08', 'c02-n94', 'c10-p80'), ...at('field of Mars', 'Q242839', 'c11-p72'),
      Mercury: 'Q1150', Neptune: 'Q3954', Vesta: 'Q178710', Saturn: 'Q134388', Bacchus: 'Q41680', Cybele: 'Q188236',
      Silenus: 'Q464091',
      ...at('Messiah', 'Q302', 'c15-p40', 'c15-p41#1', 'c15-p41#3', 'c15-p51', 'c15-p64', 'c15-p292'),
      'Son of God': 'Q302', Virgin: 'Q345', 'St. John': 'Q44015', ...at('St. Luke', 'Q128538', 'c15-n70'),
      Ignatius: 'Q44170', 'St. Ignatius': 'Q44170', Polycarp: 'Q192371', Joshua: 'Q47680', Enoch: 'Q213027',
      Elijah: 'Q133507', Isaiah: 'Q188794', Daniel: 'Q171724', Pachomius: 'Q298698', Bede: 'Q154938',
      Reformation: 'Q12562', ...at('theatre of Marcellus', 'Q659138', 'c02-n94'),
      // Cities, seas, rivers and mountains
      Antioch: 'Q200441', ...at('Antioch', null, 'c13-n62', 'c13-n69', 'c15-n289'),
      ...at('Laodicea', 'Q849709', 'c02-p111#1', 'c02-p111#2', 'c02-p111#3', 'c02-n119', 'c02-n120', 'c15-p239'),
      ...at('Cæsarea', 'Q10439273', 'c10-p196#2', 'c15-n200'), ...at('Cæsarea', 'Q319242', 'c15-n26', 'c15-n237'),
      Capitol: 'Q34925', Sirmium: 'Q833060', Borysthenes: 'Q40855', Niester: 'Q131210', 'Mount Atlas': 'Q130135',
      Arles: 'Q48292', Pityus: 'Q11941757', Nice: 'Q739037', Sassanides: 'Q83891', Hadriatic: 'Q13924',
      'Gulf of Persia': 'Q34675', 'Persian Gulf': 'Q34675', 'Mount Hæmus': 'Q170427', Hæmus: 'Q170427',
      ...at('Phasis', 'Q203409', 'c10-p148', 'c12-p29', 'c12-p76'), ...at('Heraclea', 'Q302511', 'c10-p159'),
      ...at('Heraclea', 'Q11815679', 'c11-p155', 'c12-p156', 'c14-p115'), Perinthus: 'Q11815679', Margus: 'Q6760837',
      Singara: 'Q776614', Hadrianople: 'Q43387', Arragon: 'Q199442', ...at('Arragon', null, 'c01-n94#2'),
      Navarre: 'Q200262', Murcia: 'Q12225', Catalonia: 'Q5705', ...at('Gallicia', 'Q369692', 'c06-p155'),
      ...at('Leyden', 'Q43631', 'c01-p95', 'c03-n37'), Pergamus: 'Q18986', Quirinal: 'Q207896', Aventine: 'Q194103',
      Janiculum: 'Q303001', ...at('Western empire', 'Q42834', 'c10-p06'), 'Atlantic Ocean': 'Q97', Atlantic: 'Q97',
      Merab: 'Q335478', Tarragona: 'Q1501940', Brabant: 'Q159856', ...at('Bavaria', 'Q256961', 'c01-p109'),
      Argos: 'Q189901', Halys: 'Q257785', Thoulouse: 'Q7880', Circesium: 'Q1092772', Caffa: 'Q158491',
      Flaminian: 'Q374149', ...at('Chalons', 'Q203645', 'c14-p53'), Hebrus: 'Q204347', Sion: 'Q332444',
      Glasgow: 'Q4093', Tibiscus: 'Q134350', Colchos: 'Q183150', ...at('Brigantes of Britain', null, 'c01-n39'),
      Venusia: 'Q52691', Apulia: 'Q1447', Ebro: 'Q10965', Alsace: 'Q1142', Lorraine: 'Q155019', Savoy: 'Q14118',
      Luxemburgh: 'Q5177890', Flanders: 'Q157070', Ragusa: 'Q1722', Transylvania: 'Q39473', Moldavia: 'Q10957559',
      'Ottoman Porte': 'Q18871', Mingrelia: 'Q19084', Medina: 'Q35484', 'Dead Sea': 'Q23883', Tripoli: 'Q3579',
      Tingi: 'Q126148', Tangier: 'Q126148', Punjab: 'Q169132', Tarentum: 'Q13498', Calabria: 'Q1458', Mantua: 'Q6247',
      Tusculum: 'Q754314', Gloucester: 'Q170497', Utica: 'Q166523', Italica: 'Q658893', Cornwall: 'Q23148',
      Armorica: 'Q641203', 'Low Countries': 'Q476033', Cracow: 'Q31487', Sinope: 'Q599416', Delphi: 'Q75459',
      Metz: 'Q22690', Bourdeaux: 'Q1479', Ostia: 'Q1012797', Sandwich: 'Q26163', Rheims: 'Q41876',
      Brundusium: 'Q13496', Dyrrachium: 'Q83285', Auvergne: 'Q1152', Malabar: 'Q1534252', Ceylon: 'Q4526612',
      Ormuz: 'Q695265', ...at('Issus', 'Q1360503', 'c05-n74'), Hierapolis: 'Q1400802', Carthagena: 'Q2727884',
      Præneste: 'Q243133', Bostra: 'Q272680', Bosra: 'Q272680', Caspian: 'Q5484', 'Indian Ocean': 'Q1239',
      Bagdad: 'Q1530', Brandenburgh: 'Q148499', Luneburgh: 'Q280312', Lapland: 'Q62132', Siberia: 'Q5428',
      Bohemia: 'Q39193', Moravia: 'Q43266', Scandinavia: 'Q21195', Weser: 'Q1650', Mæotis: 'Q35000',
      Archipelago: 'Q34575', Anchialus: 'Q407372', Chalcis: 'Q979091', ...at('Taurus', 'Q172556', 'c10-p252'),
      Placentia: 'Q13329', Mentz: 'Q1720', Bactriana: 'Q132646', Tibur: 'Q159605', Tivoli: 'Q159605',
      Ratisbon: 'Q2978', Frankfort: 'Q1794', Viminiacum: 'Q1231824', Scheldt: 'Q37620', 'Isle of Wight': 'Q9679',
      Kent: 'Q23298', Amiens: 'Q41604', Beauvais: 'Q174257', Troyes: 'Q5489', 'Lower Mæsia': 'Q1227719',
      Nubia: 'Q135028', Kashgar: 'Q170521', Jaxartes: 'Q483159', Atropatene: 'Q260437', Tauris: 'Q80053',
      Ilium: 'Q22647', Saone: 'Q187834', Drave: 'Q171009', Buda: 'Q193478', Chrysopolis: 'Q3515347',
      Scutari: 'Q326339', Memphis: 'Q5715', 'Mount Sinai': 'Q377485', Avignon: 'Q6397', Tiberias: 'Q151920',
      Lipari: 'Q496389', Clairvaux: 'Q647070', Pekin: 'Q956', Philadelphia: 'Q138280', Thebais: 'Q768515',
      Clermont: 'Q42168', Tours: 'Q288',
      // The wars, battles, sieges, councils, games and edicts that have an item of their own: the whole phrase is the
      // event's
      ...at('wall of Antoninus', 'Q210957', 'c01-p15', 'c01-p98', 'c01-p132', 'c02-p124', 'c02-n125', 'c11-p85', 'c14-n16'),
      ...at('taking of Constantinople', 'Q160077', 'c00-p44', 'c00-p50', 'c00-p58'),
      ...at('defeat of Crassus', 'Q205887', 'c01-p02', 'c06-n61'), ...at('slaughter of Varus', 'Q87779', 'c01-n06'),
      ...at('defeat of Varus', 'Q87779', 'c09-p101'), ...at('conquest of Britain', 'Q1258062', 'c01-p10', 'c01-p98'),
      ...at('rebellion of the Jews', 'Q334502', 'c01-n39'),
      ...at('insurrection in the time of Hadrian', 'Q334502', 'c02-n66'), ...at('Jewish war', 'Q202578', 'c02-n66'),
      ...at('Punic wars', 'Q124988', 'c01-p57', 'c06-p140'), ...at('first Punic war', 'Q6286', 'c02-n89', 'c12-p131'),
      ...at('second Punic war', 'Q6271', 'c04-n33'), ...at('destruction of Carthage', 'Q815160', 'c01-p88'),
      ...at('victory of Actium', 'Q160387', 'c01-p88', 'c03-p03'), ...at('battle of Actium', 'Q160387', 'c03-n04'),
      ...at('social war', 'Q677316', 'c02-p29'), ...at('revolt of Claudius Civilis', 'Q576364', 'c03-n61'),
      ...at('Batavian war', 'Q576364', 'c09-p80'),
      ...at('war against the Quadi and Marcomanni', 'Q933963', 'c04-p15'),
      ...at('war against the Marcomanni and Quadi', 'Q933963', 'c04-n16'),
      ...at('Marcomannic war', 'Q933963', 'c10-n35'), ...at('Parthian war under Marcus', 'Q1790268', 'c08-p72'),
      ...at('Parthian war', 'Q1790268', 'c04-n71'), ...at('siege of Rome by the Gauls', 'Q3460799', 'c05-n13'),
      ...at('battle of Lyons', 'Q653482', 'c05-p73'), ...at('siege of Byzantium', 'Q61072709', 'c05-p81'),
      ...at('siege of Byzantium', 'Q3625453', 'c14-p157', 'c14-p160'),
      ...at('secular games', 'Q739680', 'c05-n93', 'c07-p93#1', 'c07-p93#2', 'c07-n94', 'c07-n96', 'c10-p01', 'c12-p128', 'c12-p131', 'c15-n122'),
      ...at('Caledonian war', 'Q3651744', 'c06-p19', 'c06-n22'), ...at('battle of Narva', 'Q155726', 'c06-p60'),
      ...at('battle was fought near the village of Immæ', 'Q2255524', 'c06-n81'),
      ...at('edict of Antoninus Caracalla', 'Q312584', 'c06-p139'), ...at('siege of Veii', 'Q540205', 'c06-p140'),
      ...at('conquest of Veii', 'Q540205', 'c06-p140'), ...at('siege of Aquileia', 'Q11794840', 'c07-n56'),
      ...at('jubilees', 'Q838794', 'c07-n94'), ...at('battle of Arbela', 'Q179670', 'c08-n80'),
      ...at('siege of Troy', 'Q42937', 'c09-p21'), ...at('Peloponnesian war', 'Q33745', 'c10-p134', 'c14-p150'),
      ...at('conquest and conversion of Prussia', 'Q2665664', 'c10-n26'),
      ...at('siege of Philippopolis', 'Q2334735', 'c10-p47', 'c10-p64'),
      ...at('battle near Milan', 'Q2309606', 'c10-p128'),
      ...at('sack of Athens', 'Q65048966', 'c10-p166', 'c10-p182'), ...at('siege of Cæsarea', 'Q3625459', 'c10-p196'),
      ...at('battle of Cassano', 'Q552574', 'c11-n03'), ...at('siege of Milan', 'Q55832300', 'c11-p04', 'c11-p11'),
      ...at('battle was fought near Naissus', 'Q929265', 'c11-p22'), ...at('battle of Naissus', 'Q929265', 'c11-p23'),
      ...at('victory of Claudius over the Goths', 'Q929265', 'c11-p79'),
      ...at('battle was fought near Fano', 'Q762600', 'c11-p64'), ...at('battle of Fano', 'Q762600', 'c11-p69'),
      ...at('battle near Pavia', 'Q1289831', 'c11-p64'),
      ...at('battle, which was fought near Chalons', 'Q1231684', 'c11-p85'),
      ...at('defeat of Emesa', 'Q2530973', 'c11-p110'), ...at('siege of Palmyra', 'Q3625510', 'c11-p117'),
      ...at('battle of Zama', 'Q200056', 'c12-n89'), ...at('plains of Margus', 'Q2479442', 'c12-p161'),
      ...at('victories of Langres', 'Q1759500', 'c13-p50'), ...at('Vindonissa', 'Q1512205', 'c13-p50'),
      ...at('conquest of Egypt by the Arabs', 'Q317519', 'c13-p67'), ...at('Olympian games', 'Q188468', 'c13-p72'),
      ...at('edict of Diocletian', 'Q1643279', 'c13-n149'), ...at('Edict of Diocletian', 'Q1643279', 'c13-n149'),
      ...at('victory of Constantine', 'Q339321', 'c14-n77'), ...at('defeat of Maxentius', 'Q339321', 'c14-p111'),
      ...at('engagement near Brescia', 'Q25420405', 'c14-p89'), ...at('siege of Verona', 'Q1547153', 'c14-p89'),
      ...at('siege and battle of Verona', 'Q1547153', 'c14-n90'), ...at('battles of Turin', 'Q2364744', 'c14-p93'),
      ...at('Verona', 'Q1547153', 'c14-p93'), ...at('battle was fought near Cibalis', 'Q2530931', 'c14-p128'),
      ...at('victory of Cibalis', 'Q2530931', 'c14-n136'), Cibalis: 'Q11913747',
      ...at('plain of Mardia', 'Q1281436', 'c14-p131'), ...at('battle of Hadrianople', 'Q767848', 'c14-p155'),
      ...at('destruction of the temple of Jerusalem', 'Q844886', 'c15-p34'),
      ...at('ruin of Jerusalem', 'Q844886', 'c15-n104'), ...at('council of Laodicea', 'Q1264941', 'c15-n112'),
      ...at('council of Trent', 'Q172991', 'c15-n112'), ...at('council of Illiberis', 'Q1262455', 'c15-n218'),
      ...at('councils of Ancyra', 'Q2985432', 'c15-p224'), ...at('Illiberis', 'Q1262455', 'c15-p224'),
      ...at('persecution of Nero', 'Q3376115', 'c15-p255'),
      ...at('persecution of Diocletian', 'Q1265674', 'c15-n228'),
      ...at('Sibylline verses', 'Q740092', 'c15-n295', 'c15-n299'),
      // names kept whole, which a shorter name decided above would cut
      'Moses of Chorene': 'Q365695', 'Upper Egypt': 'Q203751', 'Gregory of Tours': 'Q67841',
      'Pomponius Mela': 'Q297515', Justin: 'Q185117', ...at('Justin', 'Q183445', 'c15-p245'), Italian: null,
      Patricius: null, 'Peter Patricius': 'Q964738', ...at('Agrippa', null, 'c01-n119', 'c15-n27'),
      ...at('Augustus', null, 'c14-n52#1', 'c14-n52#2'), ...at('Clement of Alexandria', 'Q188883', 'c15-n177'),
      ...at('Saturninus', null, 'c10-p218', 'c10-n221', 'c10-p230', 'c10-p232'), 'Moses Chorenensis': 'Q365695',
      'Claudius Pompeianus': 'Q947726', Balista: 'Q805281', ...at('Ælius Lampridius', 'Q833542', 'c00-p56'),
      ...at('Ælius Gallus', 'Q380822', 'c01-n05'), ...at('Frederick', 'Q130221', 'c01-n119#2'),
      ...at('Frederick Schlegel', 'Q157271', 'c09-n26'), ...at('Hadriatic Gulf', 'Q13924', 'c07-p58'),
    },
    // After the contents: the editor's preface and Gibbon's three share chapter 0 (the Gutenberg heads them all
    // "Introduction", a label of its own that goes). Chapter I's long title is the file's "Introduction." block and
    // the title after it, joined as Milman prints them. Three words of the long titles are broken in the file, in its
    // contents and again at the chapter: "Barbari Ans" (X), "Maxen Tius" and "Licinus" (XIV, for Licinius).
    start: /^ {6}Preface By The Editor\.$/,
    front: {
      title: 'Prefaces',
      pieces: [
        { heading: /^\s*Preface By The Editor\.$/, title: 'Preface by the editor' },
        { heading: /^\s*Preface Of The Author\.$/, title: 'Preface of the author' },
        { heading: /^\s*Preface To The First Volume\.$/, title: 'Preface to the first volume' },
        { heading: /^\s*Preface To The Fourth Volume Of The Original Quarto Edition\.$/, title: 'Preface to the fourth volume of the original quarto edition' },
      ],
    },
    fix: [
      ['      Introduction.\n\n     The Extent And Military Force', '     Introduction.—The Extent And Military Force'],
      ['Barbari Ans', 'Barbarians', 2], ['Maxen Tius', 'Maxentius', 2], ['\n     Licinus.—Reunion', '\n     Licinius.—Reunion', 2],
    ],
  }),
  gibbon(2, {
    gutenberg: 732, first: 16, count: 11, written: 1781, published: 1781, appeared: '1776 (Chapter XVI) and 1781',
    // From Constantine's accession (306) to the Goths' victory at Adrianople (378); Chapter XVI looks back to Nero.
    era: [306, 378],
    start: /^ {6}Chapter XVI:/,
    // The Gutenberg's links to two pictures it chose (the HTML edition's), not Gibbon's; volume V's "[See Table 1 …]"
    // stays, since it stands where Gibbon's own table of the first crusade was (his note 41 there: "See table").
    drop: [/^\[See (Basilica Of Constantinople|The Pantheon: The severe simplicity of the Pantheon)\]$/],
    // Chapter XVII's long title has lost a word, in the contents and at the chapter: "Political system of Constantine".
    fix: [['Political System Constantine', 'Political System Of Constantine', 2]],
    // From here the cast of the Prince the lake now has is mostly other men of the same name: Severus is Sulpicius
    // Severus, Alexander Severus, Severus of Antioch; Cyrus a river, a bishop and a prefect; David of Armenia and the
    // Comneni; Moses still of Chorene. Socrates is the church historian more than the philosopher, Mahomet "Mahomet
    // the Second", Bentivoglio the cardinal and historian.
    // Lucian here is as often the eunuch of Diocletian's household, the martyr Lucian of Antioch and the confessor
    // Lucianus of Cyprian's letters as Lucian of Samosata; Boethius is Hector Boece, the historian of Scotland ("the
    // fancy of Boethius, and the classic elegance of Buchanan"); Syrianus is the duke of Egypt who invested Athanasius's
    // church, not the philosopher; the "acts of St. Paul" are those of Paul of Constantinople. "The three Basilicæ of
    // Rome, St. Peter, St. Paul, and St. John Lateran" of chapter XX are three churches and their estates, not the
    // apostles.
    // The re-tag after VM's canon list (25 November 2026, lake/scripts/canon.mjs) brought in related entries the books
    // read otherwise: "Chi" is the Greek letter (the people of Antioch's attachment "to the Chi, (Christ,) and the
    // Kappa, (Constantius.)"), not the Chinese state of Qi, whose Wikidata alias it is; Geneva is Isaac's see of the
    // fifth century, not the Republic of Geneva the lake has under the word (founded 1534, its entry).
    decisions: {
      ...at('Hems', 'Q131301', 'c23-n126'), // held here: volume V's cast feeds the name since 16 December 2026
      ...at('Corea', null, 'c26-p35'), // held as shipped: NSC-68's cast feeds Korea (Q18097), whose Wikidata aliases bring "Corea", since 18 December 2026
      Rome: 'Q1747689', Germany: null, ...untag('Severus', 'Cyrus', 'David', 'Moses', 'Bentivoglio'),
      ...untag('Lucian', 'Lucianus', 'Boethius', 'Syrianus', 'St. Peter, St. Paul, and St. John Lateran'), ...untag('Chi', 'Geneva'),
      // The second readers of 5 December 2026: the lake's Normans (Q83418) are "a population arising in the medieval Duchy
      // of Normandy from the intermingling between Norse Viking settlers and locals of West Francia" (English Wikipedia,
      // Normans, revision 1385903792, read 5 December 2026), so the "Normans" who ruined the palace of the Merovingian
      // kings at Paris (c22-n12, "the injuries of time and the Normans") are left untagged, the note giving no time to
      // tell them by; and Vadomair, the Alamannic king of chapter XXII who was "promoted from a barbarian kingdom" to a
      // Roman command (c22-n26), ruled no kingdom of the lake's entry.
      ...untag('time and the Normans', 'barbarian kingdom'),
      // The volume's own cast (step 7, 15 December 2026; bibliotheca/data/cast/decline-and-fall-2.json) feeds the men,
      // places and works its sentences settle. The names below are the book's alone: "Constantius" is Constantius II,
      // who fills the volume, "Valens", "Julian" and "Procopius" the emperors and the usurper, "Socrates" the church
      // historian, "Tiranus" the Armenian king Arshak II. Italy, Egypt, Spain, Cyprus, Germany and Armenia are the
      // countries of the fourth century, not the states the lake has under those names. Where the same name is another
      // man or place in some sentence, that place is decided below it; a man whom no name of the volume brings into the
      // lake (Constantine II, Valentinian II, Theodosius II and the general his father, Claudius II, the chamberlain
      // Eusebius) is left untagged there. The words untagged whole and given back by places are those whose commoner
      // sense has no entry: "Cæsar" the title, "Antoninus", "Joseph" and "Paul". "G." is M. Guizot's signature to his
      // notes. The "council of Nice" is the First Council of Nicaea; the city of Nice, alone, has no entry yet.
      Constantius: 'Q46418', Constantinus: 'Q8413', Procopius: 'Q316284', Sallust: 'Q723167', Valois: 'Q1216298',
      Vales: 'Q1216298', Theodosius: 'Q46696', Gibbon: 'Q161841', Godefroy: 'Q910926', Gregory: 'Q44011',
      Greg: 'Q44011', Gregor: 'Q44011', Gallus: 'Q352506', Alexander: 'Q8409', Maximin: 'Q189095', Baron: 'Q317900',
      'Cæsarea': 'Q319242', Plin: 'Q168707', 'Le Clerc': 'Q116022', Para: 'Q936761', Cyril: 'Q298654',
      Marcellus: 'Q16509164', Spanheim: 'Q70223', Guignes: 'Q1708317', Fabricius: 'Q61894', 'Le Beau': 'Q2959595',
      George: 'Q1346458', Arsaces: 'Q568082', Tiranus: 'Q568082', Diran: 'Q2664936', Dion: 'Q185223',
      Lupicinus: 'Q1225891', Optatus: 'Q261992', Symm: 'Q355720', Thebes: 'Q101583', Bingham: 'Q636694',
      Hilary: 'Q44344', Hilar: 'Q44344', Jovinus: 'Q915296', Marcus: 'Q1430', Ursicinus: 'Q731413',
      Wesseling: 'Q1443967', Amm: 'Q172198', Marcellin: 'Q172198', Dupin: 'Q3261837', Rufinus: 'Q365835',
      Rufin: 'Q365835', Thevenot: 'Q1284987', Brucker: 'Q72022', Equitius: 'Q1242982', Probus: 'Q1542092',
      Jortin: 'Q6242092', Mars: 'Q112', Mercury: 'Q1150', Cybele: 'Q188236', Sylvanus: 'Q187489',
      Theophilus: 'Q327256', Thomassin: 'Q943337', 'Ætius': 'Q16442', Claudius: 'Q1411', Dodwell: 'Q3132744',
      Havercamp: 'Q3483509', Ignatius: 'Q44170', Chardon: 'Q6787093', Coche: 'Q18358552', Hume: 'Q37160',
      Liban: 'Q263892', Montfaucon: 'Q705306', Sidonius: 'Q302936', Apollinar: 'Q302936', Taurus: 'Q1542110',
      Alypius: 'Q4738696', Boniface: 'Q892536', Domitilla: 'Q292219', Festus: 'Q302723', Manso: 'Q110090',
      Narses: 'Q264903', Ruinart: 'Q549032', Sophia: 'Q12506', Sulp: 'Q336704', Camden: 'Q364239',
      'Châlons': 'Q203645', Clemens: 'Q280869', Lucilian: 'Q3838782', Fleury: 'Q929742', Heraclea: 'Q11815679',
      Paulinus: 'Q132473', Pocock: 'Q1291915', Tavernier: 'Q145030', Theophanes: 'Q297584', Bonamy: 'Q1440354',
      Constantia: 'Q238023', Dionysius: 'Q328736', Judas: 'Q371624', Kaoti: 'Q7210', 'Mæotis': 'Q35000',
      Marsham: 'Q7527919', Morel: 'Q1479401', Muratori: 'Q471529', Nebridius: 'Q3874102', 'Prætextatus': 'Q541861',
      Sidon: 'Q302936', Spelman: 'Q5345382', Apollonius: 'Q297040', Arbuthnot: 'Q435816', Blondel: 'Q330538',
      'Cæsarius': 'Q256212', 'Cannæ': 'Q179591', Croix: 'Q561423', Eustathius: 'Q511971', Gronov: 'Q642604',
      Horat: 'Q6197', Jones: 'Q273969', Longuerue: 'Q3261757', Marcian: 'Q178004', Meletius: 'Q1352126',
      Michaelis: 'Q68133', Nepotian: 'Q367598', Nicephorus: 'Q939953', Noris: 'Q3054644', Pagi: 'Q4775521',
      Pergamus: 'Q18986', Robertson: 'Q1113461', Scipio: 'Q2253', Sopater: 'Q248969', Tac: 'Q2161',
      Variar: 'Q19740281', Walch: 'Q71319', Bleterie: 'Q3168735', 'La Bleterie': 'Q3168735', Lardner: 'Q6969728',
      Beausobre: 'Q608155', Wagner: 'Q1351449', Warburton: 'Q1648333', 'Cæcilian': 'Q1271062', Petav: 'Q1187608',
      Malcolm: 'Q1700959', Bayle: 'Q214816', 'Beræa': 'Q41183', Buat: 'Q2091115', 'Count de Buat': 'Q2091115',
      Clarke: 'Q962778', Freret: 'Q320870', Mannert: 'Q99077', Marius: 'Q177975', Moyle: 'Q7965683', Planck: 'Q88606',
      Scaliger: 'Q315163', Banduri: 'Q1091050', Beveridge: 'Q12900163', Buchanan: 'Q715169', Heineccius: 'Q65409',
      Hormouz: 'Q313599', 'Mammæa': 'Q235090', Belon: 'Q445560', Estius: 'Q960296', Guichardt: 'Q76140',
      Heylin: 'Q3376642', Heyne: 'Q63182', Macpherson: 'Q312562', Priulf: 'Q15808415', Reitz: 'Q1684999',
      Sematsien: 'Q9372', Sovou: 'Q1280148', Vouti: 'Q7225', Sylla: 'Q483783', Assyria: 'Q3627700', America: 'Q828',
      Whitaker: 'Q3182731', Herod: 'Q26825', Samara: 'Q170047', Sumere: 'Q170047', Hierapolis: 'Q1400802',
      Rufus: 'Q666127', Drusus: 'Q156778', Ptolemais: 'Q45829', Severa: 'Q1233341', Zab: 'Q756018',
      Dufresnoy: 'Q1986633', Socrat: 'Q336198', Zeuxippus: 'Q1756200', Chalcis: 'Q979091', Tripoli: 'Q192435',
      Heliopolis: 'Q191687', Messalla: 'Q508117', Antony: 'Q170547', Anthony: 'Q170547', Joshua: 'Q47680',
      Bos: 'Q432585', Basil: 'Q44258', Egypt: 'Q202311', Spain: 'Q186513', Germany: 'Q62646', Cyprus: 'Q2967757',
      Albania: 'Q177076', Ireland: 'Q22890', Darius: 'Q102865', Hippodrome: 'Q387548', Getulia: 'Q10289365',
      'Proæresio': 'Q385213', Sandwich: 'Q26163', Armenia: 'Q208404', Socrates: 'Q336198', Martin: null,
      'St. Paul': 'Q9200', 'St. John': 'Q44015', 'Council of Nice': 'Q133331',
      Paris: 'Q90', Porphyry: 'Q203445', Asia: 'Q48', Augustin: 'Q8018', Helena: 'Q170164', Numa: 'Q200031',
      Diodor: 'Q171241', Melito: 'Q359945', Chrysostom: 'Q43706', Mahomet: null, Persis: null,
      'Persian history': null, Agathocles: 'Q312326', Bologna: 'Q1891', Capua: 'Q58477', Pertinax: 'Q1436',
      Ravenna: 'Q13364', Tuscany: 'Q1273', Byzantium: 'Q23725', Italy: 'Q913582', Atlantic: 'Q97',
      'Atlantic Ocean': 'Q97', 'Proæresius': 'Q385213', 'Cod. Theod': 'Q4300', 'Cod. Theodos': 'Q4300',
      'Cod. Theodosian': 'Q4300', 'Tarragonese Spain': 'Q216791', Athanas: 'Q44024', Athan: 'Q44024',
      Justinian: 'Q41866', Optat: 'Q261992', Benedictine: 'Q131132', Lyons: 'Q456', Pacatus: 'Q2891791',
      Arethusa: 'Q1867822', Artaxerxes: 'Q371319', Boileau: 'Q188857', Clovis: 'Q82339', Locke: 'Q9353',
      Mentz: 'Q1720', Moriah: 'Q193163', Theonas: 'Q738752', 'Lesser Poland': null, 'Ezekiel Spanheim': 'Q70223',
      'Petronius Probus': 'Q1542092', York: 'Q42462', Julius: null, Vie: null, Rebus: null, Animadvers: null,
      Ann: null, Belgic: null, Cas: null, Dictionnaire: null, Ezekiel: null,
      Heraclius: null, Itinerary: null, Kara: null, Notitiam: null, Petronius: null, Scapulam: null, Troas: null,
      Niebuhr: 'Q57420', John: 'Q44015', Philip: 'Q1817', Symmachus: 'Q355720', Symmach: 'Q355720', Justin: 'Q185117',
      Argos: 'Q189901', Caspian: 'Q5484', Chosroes: 'Q2206497', Iberia: 'Q19083', Savigny: 'Q76892',
      Diogenes: 'Q59180', Donatus: 'Q1268674', Priscus: 'Q780234', Sion: 'Q332444', Iphicles: 'Q109371892',
      Laodicea: 'Q849709', Lutetia: 'Q90', Cluver: 'Q63419', Malthus: 'Q13526', Wolf: 'Q95322', Epiphania: 'Q173545',
      Hammer: 'Q89546', Mauritania: 'Q309272',
      // The later states that bear the names of countries here: left out of the book, so that the cast reads the names.
      Q79: null, Q127861: null, Q29: null, Q3399982: null, Q178038: null, Q5560770: null, Q183: null, Q1206012: null,
      Q41304: null, Q229: null, Q1025: null, Q222: null, Q582781: null, Q1923781: null, Q777147: null, Q27: null, Q399: null,
      // The Goths, whom the lake knows since this build, are a people: counted, not linked, as the other peoples are.
      Q42193: null,
      ...untag('Cæsar', 'Joseph', 'Antoninus', 'Paul', 'G.', 'Gen.'),
      // Constantine → untagged (1): Constantine II, the eldest son ("the younger Constantine"), and the name Zosimus gives another man (c18-n12)
      ...at('Constantine', null, 'c18-n12'),
      // Constantius → Q131195 (9): Constantius Chlorus, the Great Constantine's father; every other bare Constantius is Constantius II
      ...at('Constantius', 'Q131195', 'c16-p212', 'c16-p253#1', 'c16-p253#2', 'c16-p253#3', 'c16-p254', 'c16-n255', 'c16-n256', 'c20-p11', 'c20-p15'),
      // Constantius → untagged (1): a slip for Constantine Porphyrogenitus
      ...at('Constantius', null, 'c18-n63'),
      // Licinius → untagged (1): the Caesar Licinius, the emperor's son
      ...at('Licinius', null, 'c18-p19'),
      // Maximin → Q1777 (4): Maximin the Thracian; the others are Maximin Daia
      ...at('Maximin', 'Q1777', 'c16-p168', 'c16-n175', 'c16-p176', 'c16-n177'),
      // Maximin → untagged (3): Maximin the præfect of Gaul under Valentinian
      ...at('Maximin', null, 'c25-p70', 'c25-p71', 'c25-p209'),
      // Theodosius → untagged (13): Theodosius II, the younger: the wall of 413, the Notitia, the Codes, the laws of 408 and 439
      ...at('Theodosius', null, 'c16-n12', 'c16-n13', 'c17-p41', 'c17-n43', 'c17-n59', 'c17-n71', 'c17-n77', 'c17-n91', 'c17-n208', 'c17-n238', 'c20-p140', 'c20-p145', 'c22-n107'),
      // Eusebius → untagged (4): the chamberlain Eusebius, the eunuch of Constantius II
      ...at('Eusebius', null, 'c19-p01', 'c19-p30', 'c22-p56', 'c22-p82'),
      // Eusebius → untagged (1): Eusebius of Vercellæ and Eusebius of Myndus, the philosopher
      ...at('Eusebius', null, 'c23-p29'),
      // Paul → Q9200 (1): Paul the Apostle; the string itself is untagged
      ...at('Paul', 'Q9200', 'c23-n12'),
      // Gregory → Q191734 (1): "Gregory of Nysea", Gregory of Nyssa
      ...at('Gregory', 'Q191734', 'c20-n89#1'),
      // Alexander → untagged (2): the impostor Alexander (of Abonoteichus) and the bishops Alexander of Alexandria and of Constantinople
      ...at('Alexander', null, 'c16-n205', 'c21-p188'),
      // Cyril → Q44079 (7): Cyril of Alexandria, who answered Julian; every other bare Cyril is the bishop of Jerusalem
      ...at('Cyril', 'Q44079', 'c21-n29', 'c23-n12', 'c23-n17', 'c23-n24', 'c23-n26', 'c23-n41', 'c23-n94'),
      // Procopius → Q186153 (6): Procopius of Cæsarea, the historian; the others are the usurper
      ...at('Procopius', 'Q186153', 'c17-n16', 'c17-n114', 'c25-n180#1', 'c25-n180#2', 'c26-n61', 'c26-n73'),
      // Theophilus → untagged (2): the consular of Syria and the bishops of Alexandria and Antioch
      ...at('Theophilus', null, 'c19-p22', 'c21-n41'),
      // Florentius → untagged (1): the patrician of Theodosius II's day
      ...at('Florentius', null, 'c17-n238'),
      // Socrates → Q913 (5): the philosopher; every other Socrates is the ecclesiastical historian
      ...at('Socrates', 'Q913', 'c21-n17', 'c24-n06', 'c24-p17', 'c24-p126', 'c25-n145'),
      // Pliny → Q168707 (17): Pliny the younger, the governor of Bithynia and the letter-writer
      ...at('Pliny', 'Q168707', 'c16-p25', 'c16-n27', 'c16-n29', 'c16-n37', 'c16-n79', 'c16-p83#1', 'c16-p83#2', 'c16-p83#3', 'c16-n85#1', 'c16-n85#2', 'c16-n95#1', 'c16-n95#2', 'c16-n103', 'c16-n154', 'c17-n94', 'c17-n188', 'c21-p43'),
      // Helena → untagged (2): the town of Helena (Elne), Crispus's wife and Julian's wife; the others are Constantine's mother
      ...at('Helena', null, 'c18-n25#1', 'c18-n25#2'),
      // Antoninus → Q1429 (1): the edict of Antoninus Pius
      ...at('Antoninus', 'Q1429', 'c16-n11'),
      // Antoninus → Q1430 (1): Marcus Aurelius
      ...at('Antoninus', 'Q1430', 'c24-p07'),
      // Claudius → untagged (1): "the Gothic Claudius", Claudius II
      ...at('Claudius', null, 'c18-p10'),
      // Claudius → untagged (1): Claudius Herminianus, governor of Cappadocia
      ...at('Claudius', null, 'c16-n101'),
      // Sylvanus → untagged (1): an advocate at Nisibis
      ...at('Sylvanus', null, 'c24-p166'),
      // Romanus → untagged (1): the Latin adjective
      ...at('Romanus', null, 'c22-n72'),
      // Sallust → Q7170 (3): the historian
      ...at('Sallust', 'Q7170', 'c17-n118', 'c18-n101', 'c24-n81'),
      // Joseph → Q134461 (6): "Joseph. Antiquitat.", Josephus
      ...at('Joseph', 'Q134461', 'c16-n56', 'c16-n62', 'c21-n21', 'c23-n95', 'c23-n106#1', 'c23-n106#2'),
      // Justin → untagged (2): the emperors Justin and Justinus, the epitomator of Trogus
      ...at('Justin', null, 'c17-n149', 'c17-n198'),
      // Dionysius → untagged (1): Dionysius of Byzantium
      ...at('Dionysius', null, 'c17-n06'),
      // Lucifer → untagged (1): Jerome's book against the Luciferians
      ...at('Lucifer', null, 'c21-n92'),
      // Clemens → Q188883 (2): Clement of Alexandria
      ...at('Clemens', 'Q188883', 'c16-n35', 'c16-n43'),
      // Heraclea → untagged (2): Castra Herculis on the Rhine
      ...at('Heraclea', null, 'c19-n124#1', 'c19-n124#2'),
      // Dalmatius → untagged (3): Constantine's brother, the censor; the others are the Cæsar, his son
      ...at('Dalmatius', null, 'c18-p10#1', 'c18-p10#2', 'c21-p124'),
      // Julius → untagged (6): Pope Julius, the master-general Julius and Firmicus
      ...at('Julius', null, 'c21-p136', 'c21-n146', 'c26-p141#1', 'c26-p141#2', 'c26-n143', 'c25-n152'),
      // Narses → untagged (3): Sapor's ambassador and the Armenian patriarch
      ...at('Narses', null, 'c19-p68#1', 'c19-p68#2', 'c19-p68#3'),
      // Plin → Q82778 (10): "Plin. Hist. Natur.", the elder Pliny; the others are the younger's Epistles
      ...at('Plin', 'Q82778', 'c16-n120', 'c17-n25', 'c19-n60', 'c19-n85', 'c21-n219', 'c24-n08', 'c24-n18', 'c24-n108', 'c25-n56', 'c26-n89'),
      // Paul → Q357771 (10): Paul of Samosata
      ...at('Paul', 'Q357771', 'c16-p186#2', 'c16-p186#3', 'c16-p186#4', 'c16-n187', 'c16-n189', 'c16-p192#2', 'c16-p192#3', 'c16-p192#4', 'c16-n193#2', 'c16-n195#2'),
      // Paul → Q1266354 (8): Paul, bishop of Constantinople
      ...at('Paul', 'Q1266354', 'c21-p188#1', 'c21-p188#2', 'c21-p188#3', 'c21-p188#4', 'c21-p188#5', 'c21-n190', 'c21-n191', 'c21-n192'),
      // Cæsar → Q1048 (17): Julius Cæsar, the man and his Commentaries; every other Cæsar is the title
      ...at('Cæsar', 'Q1048', 'c17-p116', 'c17-n119', 'c17-n121', 'c17-n186', 'c17-p241#1', 'c20-n122', 'c22-n40', 'c22-p108', 'c24-p01#2', 'c24-n10', 'c24-p180', 'c24-n158#1', 'c24-n158#2', 'c25-n142#1', 'c25-n142#2', 'c25-n148', 'c26-n138'),
      // Julian → untagged (2): Count Julian, the Apostate's uncle, and the title of Warburton's book
      ...at('Julian', null, 'c25-n46', 'c23-n101'),
      // Gregor → Q191734 (1): Gregory of Nyssa
      ...at('Gregor', 'Q191734', 'c23-n88'),
      // Alexander → Q1769 (4): Alexander Severus
      ...at('Alexander', 'Q1769', 'c16-p168#1', 'c16-p168#2', 'c16-n171', 'c16-n173'),
      // Niebuhr → Q60586 (12): Barthold Niebuhr, the historian, editor of the Byzantines; the others are Carsten, the traveller
      ...at('Niebuhr', 'Q60586', 'c19-n118', 'c22-n02', 'c23-n60', 'c24-n97', 'c24-n131', 'c25-n25', 'c25-n36', 'c25-n49', 'c26-n90', 'c26-n94', 'c26-n121', 'c26-n146'),
      // Fabricius → untagged (1): the Roman Fabricius
      ...at('Fabricius', null, 'c24-p78'),
      // Philip → Q130650 (3): Philip of Macedon
      ...at('Philip', 'Q130650', 'c17-n04', 'c20-p53', 'c22-n24'),
      // Philip → untagged (5): the officer of Constantius, the præfect Philip and others
      ...at('Philip', null, 'c18-p124#1', 'c18-p124#2', 'c18-p124#3', 'c22-n103', 'c23-n41'),
      // Lupicinus → untagged (7): Lupicinus, the count of Thrace; the others are Julian's master of the horse
      ...at('Lupicinus', null, 'c26-p92', 'c26-p93', 'c26-p96#1', 'c26-p96#2', 'c26-p97#1', 'c26-p97#2', 'c26-p97#3'),
      // Optatus → untagged (2): the patrician Optatus
      ...at('Optatus', null, 'c18-p10', 'c18-p74'),
      // Hannibalianus → untagged (1): the uncle, Constantine's brother
      ...at('Hannibalianus', null, 'c18-p10#1'),
      // Valois → untagged (1): Hadrien de Valois
      ...at('Valois', null, 'c19-n132'),
      // Valesius → untagged (1): Hadrien de Valois
      ...at('Valesius', null, 'c19-n132#2'),
      // Marcellin → untagged (1): the presbyter Marcellinus
      ...at('Marcellin', null, 'c21-n187'),
      // Rufin → untagged (1): the præfect Rufinus
      ...at('Rufin', null, 'c23-n164'),
      // Probus → untagged (1): the emperor Probus
      ...at('Probus', null, 'c18-p64'),
      // Mars → untagged (3): the field of Mars
      ...at('Mars', null, 'c19-p130', 'c22-p19', 'c25-n35'),
      // Mercury → untagged (1): the promontory of Mercury
      ...at('Mercury', null, 'c16-n120'),
      // Tripoli → untagged (1): Tripoli in Syria
      ...at('Tripoli', null, 'c20-n109'),
      // Festus → untagged (1): the procurator Festus
      ...at('Festus', null, 'c16-n42'),
      // Châlons → untagged (1): Châlons in Champagne
      ...at('Châlons', null, 'c25-p117'),
      // Paulinus → untagged (3): the bishops of Treves and of Antioch
      ...at('Paulinus', null, 'c21-p158', 'c24-p12', 'c24-n16'),
      // Diogenes → untagged (1): Diogenes Laertius and the Chersonite magistrate
      ...at('Diogenes', null, 'c18-p62'),
      // Claros → untagged (1): the Latin adjective
      ...at('Claros', null, 'c17-n78'),
      // Eustathius → untagged (1): the Cappadocian sophist
      ...at('Eustathius', null, 'c19-n72'),
      // Italica → untagged (1): the Latin adjective
      ...at('Italica', null, 'c26-n122'),
      // Marcian → untagged (1): the Marcian (Black) forest
      ...at('Marcian', null, 'c22-p38'),
      // Sopater → untagged (1): Sopater of Hierapolis
      ...at('Sopater', null, 'c23-n56'),
      // Basil → Q78 (4): Basel on the Rhine
      ...at('Basil', 'Q78', 'c19-p104', 'c22-p23', 'c22-p38', 'c22-n40'),
      // Beræa → untagged (1): Beræa in Thrace
      ...at('Beræa', null, 'c21-p158'),
      // Eusebius → Q321639 (5): Eusebius of Nicomedia
      ...at('Eusebius', 'Q321639', 'c21-p94#3', 'c21-n95#2', 'c21-n97', 'c21-p101', 'c23-p05'),
      // Sapor → untagged (3): the general Sapor, Sapor I and Sapor III
      ...at('Sapor', null, 'c24-n46', 'c24-n74', 'c25-n188#2'),
      // Luke → untagged (1): Luke Holstenius
      ...at('Luke', null, 'c20-n112'),
      // Epiphania → untagged (2): the feast and the town in Cilicia
      ...at('Epiphania', null, 'c22-n31', 'c23-p150'),
      // Drusus → untagged (1): the son of Tiberius
      ...at('Drusus', null, 'c20-n80'),
      // Wolf → untagged (1): the river's name
      ...at('Wolf', null, 'c24-n154'),
      // Zab → untagged (1): both rivers of the name
      ...at('Zab', null, 'c24-n154#2'),
      // Zeuxippus → untagged (1): the epithet of Jupiter
      ...at('Zeuxippus', null, 'c17-n65'),
      // Antony → Q51673 (1): Mark Antony
      ...at('Antony', 'Q51673', 'c24-n10'),
      // Anthony → untagged (1): the church of St. Anthony at Constantinople
      ...at('Anthony', null, 'c17-n42'),
      // America → untagged (1): Robertson's History of America
      ...at('America', null, 'c25-n172'),
      // Assyria → Q41137 (2): the ancient kingdom
      ...at('Assyria', 'Q41137', 'c24-p61', 'c24-n68#1'),
      // Assyria → untagged (4): the country at large
      ...at('Assyria', null, 'c18-n94', 'c19-p75', 'c24-n10', 'c24-n154'),
      // Victor → Q275606 (7): Aurelius Victor
      ...at('Victor', 'Q275606', 'c17-n119', 'c18-n42', 'c18-n23#1', 'c18-n31', 'c18-n47', 'c18-n110', 'c18-n138'),
      // St. Paul → untagged (1): the geographer Charles de St. Paul
      ...at('St. Paul', null, 'c16-n266'),
      // St. Paul → Q1266354 (1): the "acts of St. Paul", bishop of Constantinople
      ...at('St. Paul', 'Q1266354', 'c21-n195'),
      // Marcellus → untagged (7): the pope, the general, the bishop of Ancyra and others; the centurion Marcellus is the one named by the book's cast
      ...at('Marcellus', null, 'c16-n148', 'c19-p104#1', 'c19-p104#2', 'c19-n105', 'c20-n80', 'c22-p88#1', 'c22-p88#2'),
      // John → untagged (7): the other Johns (the martyr, Lateran, of Damascus, of Gischala and others); the one named is St. John the evangelist
      ...at('John', null, 'c16-n231', 'c16-n279', 'c19-n62', 'c21-n64', 'c22-n12', 'c23-n106', 'c25-n149'),
      // Donatus → untagged (1): the architect, the antiquary and Lactantius's friend; the one named is the bishop of the Donatists
      ...at('Donatus', null, 'c20-n56'),
      // Dion → untagged (1): Dion Chrysostom
      ...at('Dion', null, 'c23-n33'),
      // Don → Q185223 (1): "Don. Cass.", the text's slip for Dion Cassius
      ...at('Don', 'Q185223', 'c16-n07'),
      // Jovius → untagged (1): Julian's officer Jovius, not Diocletian
      ...at('Jovius', null, 'c22-p38'),
      // Peter → untagged (2): Peter of Alexandria, the monk Peter and the Czar Peter
      ...at('Peter', null, 'c16-n273', 'c16-n285'),
      // Silvanus → untagged (1): the bishop of Gaza
      ...at('Silvanus', null, 'c16-n279'),
      // Egypt → Q11768 (7): the Egypt of Moses, of its own kings and of its priests; every other is the Roman province
      ...at('Egypt', 'Q11768', 'c16-p155', 'c19-n02', 'c19-p57', 'c20-p105', 'c20-n110', 'c21-p15', 'c23-p90'),
      // Egypt → untagged (3): Letronne's inscriptions, and the Egypt of the Ptolemies
      ...at('Egypt', null, 'c16-n198', 'c21-p19', 'c21-n220'),
      // Spain → untagged (1): Spain under the Goths
      ...at('Spain', null, 'c18-n57'),
      // Germany → untagged (3): Tacitus's Germania, the Protestants of modern Germany, and the Roman province of Upper Germany
      ...at('Germany', null, 'c16-p54', 'c20-p24', 'c25-p124#1'),
      // Armenia → untagged (1): the legions named after Armenia
      ...at('Armenia', null, 'c26-p107'),
      // Greece → Q11772 (18): ancient Greece, its sages, commonwealths, temples and arts; the Greece of Constantine's provinces is untagged, as the state of 1821 is
      ...at('Greece', 'Q11772', 'c16-p18', 'c16-p157', 'c17-n242', 'c19-p01', 'c20-p105', 'c20-p114', 'c20-n144', 'c21-p19', 'c21-n220', 'c22-n43', 'c22-p74', 'c22-p91', 'c22-n103', 'c23-p13#1', 'c23-p13#2', 'c23-p132', 'c26-p55', 'c26-n103'),
      // Darius → Q44387 (6): Darius the son of Hystaspes, who bridged the Bosphorus and the Danube
      ...at('Darius', 'Q44387', 'c17-p05', 'c17-n12', 'c19-p68', 'c26-p23', 'c26-n27', 'c26-p86'),
      // Darius → untagged (1): the Darius set beside Diogenes, whom the sentence does not settle
      ...at('Darius', null, 'c22-p74'),
      // Cassius → Q299291 (1): Avidius Cassius, who rebelled against Marcus
      ...at('Cassius', 'Q299291', 'c17-n147'),
      // Germania → untagged (1): the title of Cluver's Germania Antiqua
      ...at('Germania', null, 'c22-n40'),
      // Hispania → untagged (1): the title Hispania Illustrata
      ...at('Hispania', null, 'c26-n149'),
      // Ptolemy → untagged (1): the martyr Ptolemy, not the geographer
      ...at('Ptolemy', null, 'c16-n148'),
      // Artaxerxes → untagged (2): the old Persian king named beside Cyrus, and Artaxerxes the successor of the great Sapor (Ardashir II)
      ...at('Artaxerxes', null, 'c24-p07', 'c25-n188'),
      // Benedictine → untagged (1): "the learned Benedictine", the editor himself
      ...at('Benedictine', null, 'c23-n103'),
      // Julius → Q450702 (1): "his uncle Julius", Julius Constantius
      ...at('Julius', 'Q450702', 'c18-p74#1'),
      // St. Peter → untagged (1): the basilica of St. Peter
      ...at('St. Peter', null, 'c20-p130'),
      // St. Paul → untagged (1): the basilica of St. Paul
      ...at('St. Paul', null, 'c20-p130'),
      // Asia → Q210718 (11): the Roman province of Asia: its proconsuls, its cities and bishops, “the proconsular Asia”
      ...at('Asia', 'Q210718', 'c16-n34', 'c16-p136#1', 'c16-p136#2', 'c16-n141#1', 'c16-n141#2', 'c16-p161', 'c17-p138', 'c17-n139', 'c17-p180', 'c20-p111', 'c25-p45'),
      // Vienna → Q26849 (3): Vienne in Gaul, Julian’s quarters on the Rhone; the Vienna of the Danube is named with Ratisbon
      ...at('Vienna', 'Q26849', 'c19-p101', 'c22-p06', 'c22-p23'),
      // Ursacius → untagged (1): Ursacius, master of the offices under Valentinian, not the bishop of Singidunum
      ...at('Ursacius', null, 'c25-p117'),
      // Macpherson → untagged (2): Dr. John Macpherson, minister in Sky, not James
      ...at('Macpherson', null, 'c25-n149#1', 'c25-n149#3'),
      // Asclepius → untagged (1): Asclepius the Marcionite, a martyr
      ...at('Asclepius', null, 'c16-n285'),
      // Epictetus → untagged (1): Epictetus, a bishop, the envoy of Constantius, not the Stoic
      ...at('Epictetus', null, 'c22-p28'),
      // Ædesius → untagged (1): Ædesius the martyr, not the Platonist
      ...at('Ædesius', null, 'c16-n279'),
      // Menelaus → untagged (1): Menelaus the archer, at the battle of Mursa
      ...at('Menelaus', null, 'c18-n132'),
      // Hippolitus → untagged (1): a witness Codinus invents
      ...at('Hippolitus', null, 'c18-n29'),
      // Brutus → untagged (1): the elder Brutus, first consul, and Brutus the Trojan; neither has an entry
      ...at('Brutus', null, 'c25-n147'),
      // Diodorus → untagged (1): Diodorus of Antioch, later bishop of Tarsus, and Count Diodorus of Alexandria; not the historian of Sicily
      ...at('Diodorus', null, 'c23-p150'),
      // Ablavius → untagged (2): Ablavius, historian of the Goths, not the præfect of Constantine
      ...at('Ablavius', null, 'c25-n197', 'c26-n99'),
      // Dalmatius → untagged (1): the elder Dalmatius, brother of Constantine; the string is his son, the Cæsar
      ...at('Dalmatius', null, 'c18-n47'),
      // Hannibalianus → untagged (1): the elder Hannibalianus, brother of Constantine; the string is the nephew, king of Pontus
      ...at('Hannibalianus', null, 'c18-n12'),
      // Tiridates → untagged (3): the name Moses gives to Para, and the father of Gnel; not Tiridates the Great
      ...at('Tiridates', null, 'c25-n194#1', 'c25-n194#2', 'c25-n194#3'),
      // Josephus → untagged (3): the “false Josephus”, a medieval Hebrew romance
      ...at('Josephus', null, 'c16-n14#1', 'c16-n14#2', 'c16-n14#3'),
      // Hadrian → untagged (1): Hadrian Valesius (Adrien de Valois), not the emperor
      ...at('Hadrian', null, 'c19-n132'),
      // Nicephorus → untagged (1): the note does not settle which Nicephorus
      ...at('Nicephorus', null, 'c21-n110'),
      // Alexandria → untagged (1): Alexandria Troas, twice, and the Queen Alexandria of the legend of St. George; not the city of Egypt
      ...at('Alexandria', null, 'c23-n157'),
      // Vienna → Q1741 (2): Vienna on the Danube, named with Ratisbon, and the Vienna Jahrbücher
      ...at('Vienna', 'Q1741', 'c22-p38', 'c26-n28'),
      // Trajan → untagged (4): Count Trajan, a general of Valens, not the emperor
      ...at('Trajan', null, 'c25-p179', 'c25-p190', 'c26-p106', 'c26-p124'),
      // Galerius → untagged (1): Galerius Maximus, proconsul of Africa, judge of Cyprian, not the emperor
      ...at('Galerius', null, 'c16-p123'),
      // Chrysostom → untagged (1): Dion Chrysostom, not John; Dion has no entry
      ...at('Chrysostom', null, 'c23-n33'),
      // Lesser Asia → Q51614 (1): Asia Minor, where Julian was educated
      ...at('Lesser Asia', 'Q51614', 'c23-p05'),
      // Domitian → untagged (4): Domitian the Oriental præfect, killed at Antioch under Gallus, not the emperor
      ...at('Domitian', null, 'c19-p22#1', 'c19-p22#2', 'c19-p22#3', 'c19-n24'),
      // Herodotus → untagged (1): “the younger Herodotus”, a witness Codinus invents
      ...at('Herodotus', null, 'c18-n29'),
      // Jovianus → untagged (1): a satrap of Gordyene, not the emperor
      ...at('Jovianus', null, 'c24-n145'),
      // Jovian → untagged (1): the Jovian bands of the guard, not the emperor
      ...at('Jovian', null, 'c22-p77'),
      // Second pass (December 2026): every name another volume of the history links and this one left untagged was
      // read again in its sentence, and each phrase that names an event with an item of its own is the event's,
      // whole. What follows stands over the lines above.
      // strings
      'D’Anville': 'Q733907', Syria: 'Q13415123', India: 'Q60140', Hindostan: 'Q60140', Nice: 'Q739037',
      'Esprit des Loix': 'Q514727', 'Western empire': 'Q42834', 'Eastern empire': 'Q12544', Scriptures: 'Q1845',
      Libya: 'Q2370577', Shaw: 'Q3525561', Novell: 'Q1058995', Capitol: 'Q34925', Campania: 'Q3651807',
      Marmol: 'Q3074895', Brisson: 'Q955752', 'Pietro della Valle': 'Q545024', Elis: 'Q6536845', Gassan: 'Q733668',
      Smyrna: 'Q35997', Aquitain: 'Q715376', Vegetius: 'Q4298', Vistula: 'Q548', Porphyrogenitus: 'Q41608',
      Magdeburgh: 'Q1733', Hilarius: 'Q44344', Omar: 'Q8467', Maffei: 'Q1587432', Lucan: 'Q188646', Jesuits: 'Q36380',
      Gengiscan: 'Q720', Reimar: 'Q706888', Modestinus: 'Q507663', 'Theodosius the younger': 'Q160353',
      Talmud: 'Q43290', Bacchus: 'Q41680', 'Pope Leo I': 'Q43954', Galilee: 'Q83241', Florence: 'Q2044',
      Nardini: 'Q3064854', Ferreras: 'Q3187826', Vitellius: 'Q1417', Hegesippus: 'Q503230', Suet: 'Q10133',
      Mabillon: 'Q354563', Geddes: 'Q6830557', Middleton: 'Q979071', Corneille: 'Q747', Apocalypse: 'Q42040',
      Vienne: 'Q26849', Odenathus: 'Q348583', Prisca: 'Q164210', Tingi: 'Q126148', Sulpicius: 'Q336704',
      Eucherius: 'Q3059471', Sigismund: 'Q57124', Venusia: 'Q52691', Lucania: 'Q1452', Saragossa: 'Q10305',
      'Lucas Holstenius': 'Q322331', Megara: 'Q184864', Chrysopolis: 'Q3515347', Ducas: 'Q439834',
      Leunclavius: 'Q96077', Villehardouin: 'Q5361', Gallipoli: 'Q216907', Archipelago: 'Q34575',
      'William of Malmesbury': 'Q345524', Lysippus: 'Q192222', Alexiad: 'Q177359', Janizaries: 'Q130263',
      Liutprand: 'Q317911', Anthem: 'Q211772', Gildo: 'Q548516', 'Mother of God': 'Q345', Fontenelle: 'Q310309',
      Cantemir: 'Q159933', Carus: 'Q187004', Photium: 'Q243187', Photius: 'Q243187', Phot: 'Q243187',
      Dubos: 'Q432585', Plautus: 'Q47160', Caligula: 'Q1409', Sarus: 'Q910975', Winchester: 'Q172157',
      'Des Brosses': 'Q725718', Corippus: 'Q266239', Verres: 'Q368219', Greaves: 'Q381336', Pelops: 'Q192485',
      Evagrius: 'Q365678', Eckhel: 'Q78749', Gatterer: 'Q68320', Peyssonel: 'Q2976681', Administrat: 'Q463903',
      Frankfort: 'Q1794', Lucullus: 'Q242819', Rousillon: 'Q1541813', Prusa: 'Q40738', Pavia: 'Q6259',
      Semiramis: 'Q234177', Goguet: 'Q18714346', Lampridius: 'Q833542', Petovio: 'Q15906', Styria: 'Q41358',
      Flaminian: 'Q374149', 'Temple of Peace': 'Q1456939', 'Sixtus V': 'Q133350', Buda: 'Q193478', Strymon: 'Q204127',
      Shiraz: 'Q6397066', 'Cherefeddin Ali': 'Q4520456', Ernesti: 'Q72076', Worms: 'Q3852', Lorraine: 'Q155019',
      Brabant: 'Q159856', Soissons: 'Q167152', Bouquet: 'Q268093', Ardennes: 'Q151985', Narbonnese: 'Q26897',
      'Jure Belli et Pacis': 'Q2547202', Bossuet: 'Q294100', Judah: 'Q48685', Theophan: 'Q297584', Florus: 'Q316483',
      Isaiah: 'Q188794', Raynal: 'Q727782', Baronium: 'Q317900', 'Indian Ocean': 'Q1239', Renaudot: 'Q710804',
      'Victor Vitensis': 'Q748621', Libanus: 'Q333711', 'Queen Elizabeth': 'Q7207', Avesta: 'Q83426',
      Proverbs: 'Q4579', Limborch: 'Q691944', Basilides: 'Q345277', 'John of Damascus': 'Q51884', Erasmus: 'Q43499',
      Chartres: 'Q130272', Viminiacum: 'Q1231824', Wetstein: 'Q124713', Padua: 'Q617', Mopsuestia: 'Q555923',
      Tabenne: 'Q2478752', Sacy: 'Q507774', 'Vit. Patrum': 'Q7936712', Cucusus: 'Q939677', Languedoc: 'Q206221',
      'Gerard Vossius': 'Q785925', Merovingian: 'Q59488', Isocrates: 'Q221182', Noricum: 'Q131434',
      'Black Forest': 'Q4204', Salmasius: 'Q605328', Corinth: 'Q1363688', Nicopolis: 'Q943637', Ulysses: 'Q47231',
      Quirinal: 'Q207896', Catullus: 'Q163079', Bostra: 'Q272680', Sardes: 'Q232615', Dexippus: 'Q363468',
      Aldus: 'Q213220', 'Holy Sepulchre': 'Q187702', Wilken: 'Q110207', Sappho: 'Q17892', Sichem: 'Q7951237',
      Mecca: 'Q5806', Ambros: 'Q43689', Spoleto: 'Q20571', 'Seleucus Nicator': 'Q184176', 'La Croze': 'Q681915',
      Priscillianists: 'Q639356', 'Pope Gelasius': 'Q162135', Nazianzus: 'Q1336978', 'Wealth of Nations': 'Q233562',
      Tarentum: 'Q13498', Bentley: 'Q712899', Schultens: 'Q2831550', Saladin: 'Q8581',
      'Academy of Inscriptions': 'Q337526', Callinicum: 'Q283368', Osrhoene: 'Q237234', Damascus: 'Q3766',
      Otter: 'Q16650110', Nineveh: 'Q5680', 'Aulus Gellius': 'Q294800', Modain: 'Q192541', Hyrcania: 'Q48726',
      Hamadan: 'Q28587', Chardin: 'Q714834', 'Quintus Curtius': 'Q5959', Melitene: 'Q165995', Macrobius: 'Q313934',
      Noodt: 'Q707221', 'Frederic II': 'Q130221', 'Edward I': 'Q57798', Paula: 'Q237824', Vesta: 'Q178710',
      Metz: 'Q22690', Champagne: 'Q546266', Mascou: 'Q120965', Avit: 'Q203198', Clermont: 'Q42168', Bede: 'Q154938',
      'Bello Gallico': 'Q106199', Usher: 'Q333481', Fingal: 'Q382610', 'Richard of Cirencester': 'Q2068762',
      Boulogne: 'Q81997', Statius: 'Q243203', 'Leo Africanus': 'Q332790', Ramusio: 'Q1378950', Voss: 'Q3112766',
      Selinga: 'Q75745', Rousseau: 'Q6527', Jaxartes: 'Q483159', 'Nadir Shah': 'Q192868', Irtish: 'Q128102',
      'Marco Polo': 'Q6101', Gaubil: 'Q586221', Bactriana: 'Q132646', 'Malte-Brun': 'Q980235', Froissard: 'Q315000',
      Modena: 'Q279', Parma: 'Q2683', Polyb: 'Q131169', Derar: 'Q12220516', Ockley: 'Q2401430', Nismes: 'Q42807',
      Prosper: 'Q454652', Seville: 'Q8717', Hannibal: 'Q36456', Gallicia: 'Q369692', Candidus: 'Q1033012',
      Alaric: 'Q102371', Promotus: 'Q3922924', Protestants: 'Q23540', 'Nicene council': 'Q133331',
      'Nicene synod': 'Q133331', ...at('Cæsar', 'Q1048', 'c19-p120#1'),
      ...at('Martin', 'Q133704', 'c20-n109#1', 'c20-n109#2', 'c20-n109#3', 'c20-n116'),
      ...at('Victor', 'Q426008', 'c18-n04', 'c18-n23#2', 'c18-n108', 'c18-n111', 'c18-n122', 'c18-n134', 'c18-n135', 'c18-n139', 'c18-n147', 'c19-n48#2', 'c24-n105', 'c24-n137', 'c25-n25', 'c25-n73', 'c25-n130', 'c25-n215', 'c26-n119', 'c26-n129', 'c26-n146', 'c26-n150'),
      ...at('Theodosius', 'Q537126', 'c25-p158#1', 'c25-p158#2', 'c25-p158#3', 'c25-p158#4', 'c25-p158#5', 'c25-p164#1', 'c25-p164#2', 'c25-p164#3', 'c25-p164#4', 'c25-p164#5', 'c25-p164#6', 'c25-p168#1', 'c25-p168#2', 'c25-p170', 'c26-p148#1'),
      ...at('Maximus', 'Q248793', 'c23-p29', 'c23-p55#1', 'c23-p55#2', 'c23-p55#3', 'c23-p55#4', 'c23-p55#5', 'c23-p55#6', 'c23-n59', 'c23-n60', 'c23-n61', 'c24-n103', 'c24-p126', 'c25-n27', 'c25-n40', 'c25-n69'),
      ...at('Maximus', 'Q211396', 'c20-n109', 'c26-p179'),
      ...at('Severus', 'Q1442', 'c16-p161#1', 'c16-p161#2', 'c16-p161#3', 'c16-n163', 'c16-n164', 'c16-p168', 'c17-n68#1', 'c17-n68#2', 'c17-p124', 'c17-n188', 'c23-p70'),
      ...at('Severus', 'Q336704', 'c21-n157'),
      ...at('Notitia', 'Q641178', 'c17-p89', 'c17-n91#1', 'c17-n91#2', 'c17-n92', 'c17-n96', 'c17-n125', 'c17-n161', 'c17-n163', 'c17-p166', 'c17-n192', 'c19-n31', 'c22-n42', 'c25-n156', 'c26-n114'),
      ...at('Notitia', 'Q1246926', 'c17-n44', 'c17-n66', 'c17-n77'),
      ...at('Greece', 'Q11772', 'c17-p50', 'c19-n99', 'c21-p206', 'c22-n101', 'c23-n45'),
      ...at('Marcellus', 'Q102131', 'c16-p259#1', 'c16-p259#2', 'c16-n261#1', 'c16-n261#2'),
      ...at('Marcellus', 'Q519513', 'c21-p68', 'c21-n76#1', 'c21-n76#2'),
      ...at('Marcellinus', 'Q653919', 'c26-n146', 'c26-n163'),
      ...at('Cæsarea', 'Q10439273', 'c18-p43', 'c19-p12', 'c21-n135', 'c21-n189', 'c22-p28', 'c23-p05', 'c23-p172', 'c23-n176', 'c24-n22', 'c25-p53', 'c25-p93#1', 'c25-p93#2'),
      ...at('Cæsarea', 'Q1309531', 'c25-p164'),
      ...at('David', 'Q41370', 'c16-n07', 'c16-n14', 'c16-p66', 'c16-p74', 'c20-p30#1', 'c21-p169', 'c23-n106', 'c23-p140'),
      ...at('Cyrus', 'Q8423', 'c19-n08#1', 'c19-n08#2', 'c24-p07', 'c24-p66', 'c24-n80', 'c24-n139', 'c26-p23'),
      ...at('Cyrus', 'Q156557', 'c25-p179', 'c26-n60'), ...at('Moses', 'Q365695', 'c18-n90#2', 'c18-n91#2'),
      ...at('Constantine', 'Q46734', 'c18-p10#3', 'c18-p28#6', 'c18-p38#1', 'c18-p43#5', 'c18-p78', 'c18-p106#2', 'c18-p107', 'c18-n108', 'c21-p132#3'),
      ...at('Valentinian', 'Q46846', 'c25-p216#7'),
      ...at('Lucian', 'Q177847', 'c16-p18', 'c16-n140', 'c16-n205', 'c23-n25', 'c24-n37'),
      ...at('Lucian', 'Q510737', 'c16-n273', 'c25-n89'), ...at('Antoninus', 'Q1429', 'c16-n89#1', 'c16-n89#2'),
      ...at('wall of Antoninus', 'Q210957', 'c17-p124', 'c25-p151'), ...at('Flavian line', 'Q175454', 'c18-p10'),
      ...at('Flavian house', 'Q175454', 'c18-p10'), ...at('Flavian race', 'Q175454', 'c18-p78'),
      ...at('Flavian family', 'Q175454', 'c19-p104', 'c20-p40', 'c20-p61', 'c21-p188', 'c25-p216'),
      ...at('Eusebius', 'Q181489', 'c21-p158', 'c21-n153', 'c21-n163'),
      ...at('Alexander', 'Q44794', 'c21-p51', 'c21-p94', 'c21-p117', 'c21-n57#1', 'c21-n57#2'),
      ...at('Helena', 'Q23073', 'c18-p109', 'c18-n112'), ...at('Helena', 'Q1001933', 'c19-p40', 'c19-n53', 'c22-p28'),
      ...at('Philip', 'Q776690', 'c21-p188#1', 'c21-p188#2'),
      ...at('Dacia', 'Q1223485', 'c17-p124', 'c18-p106', 'c22-p38'),
      ...at('Dacia', 'Q2348363', 'c17-p138', 'c26-p144'), ...at('Dacia', 'Q173082', 'c18-n57'),
      ...at('Asia', 'Q1223088', 'c17-p67', 'c21-p77'),
      ...at('Valens', 'Q24036366', 'c18-n131', 'c21-p88', 'c21-p104#1', 'c21-p104#2', 'c21-p111', 'c21-n146'),
      ...at('Sallust', 'Q1084333', 'c19-p97', 'c19-n100', 'c19-p127', 'c22-p06', 'c22-p33', 'c22-n37'),
      ...at('St. George', 'Q48438', 'c23-p150', 'c23-n157#1', 'c23-n157#2', 'c23-n158', 'c23-n159#1', 'c23-n159#2'),
      ...at('Saint George', 'Q48438', 'c23-n158'), ...at('Vatican', 'Q1053000', 'c16-p44', 'c20-n07', 'c21-p136'),
      ...at('Paul', 'Q313798', 'c16-n98', 'c25-n174'), ...at('Paul', 'Q963801', 'c18-p140', 'c22-p82'),
      ...at('Gregory', 'Q337537', 'c16-n114'), ...at('Gregory', 'Q309953', 'c18-p85', 'c20-n99'),
      ...at('Gregory', 'Q516257', 'c21-p136', 'c21-n139'),
      ...at('Justin', 'Q210853', 'c20-n58', 'c26-n08', 'c26-n60'), ...at('Assyria', 'Q41137', 'c20-p105'),
      ...at('Seleucia', 'Q11948139', 'c19-p40', 'c21-p111'), ...at('Narses', 'Q983502', 'c24-n46#1', 'c24-n46#2'),
      ...at('Pandects', 'Q838526', 'c17-n99', 'c17-p142', 'c17-n204'), ...at('Novel', 'Q1058995', 'c20-n116'),
      ...at('field of Mars', 'Q242839', 'c24-p180'), ...at('Virgin', 'Q345', 'c21-n26', 'c21-p28', 'c23-n86'),
      ...at('Saturninus', 'Q1230865', 'c26-p112#1', 'c26-p112#2', 'c26-n167'),
      ...at('Donatus', 'Q20203291', 'c16-n52', 'c25-n109'),
      ...at('Joseph', 'Q128267', 'c16-n71#1', 'c16-n71#2', 'c16-n71#3'), ...at('Mary', 'Q345', 'c16-n71'),
      ...at('Henry II', 'Q102140', 'c16-n133', 'c25-n155'), ...at('Burgundy', 'Q13590051', 'c16-n213'),
      ...at('Peter', 'Q8479', 'c18-p19'), ...at('Brutus', 'Q223440', 'c17-p108', 'c25-n17'),
      ...at('Alexandria Troas', 'Q1393407', 'c17-n26'), ...at('Alexandria', 'Q1393407', 'c17-n29'),
      ...at('Theophilus', 'Q365941', 'c20-n150'), ...at('Gelasius', 'Q162135', 'c20-n137', 'c23-n158'),
      ...at('Abyssinia', 'Q139377', 'c20-n103'), ...at('Julian', 'Q33941', 'c22-p11#2', 'c22-p28#7'),
      ...at('Gratian', 'Q1254885', 'c25-p22#1', 'c25-p22#2', 'c25-p22#3'),
      ...at('Italy', 'Q145694', 'c16-n14', 'c20-n144'), ...at('Thomas Becket', 'Q192236', 'c16-n133'),
      ...at('Diogenes Laertius', 'Q59138', 'c16-n208'), ...at('Theodore', 'Q317029', 'c21-n114'),
      ...at('St. John Lateran', 'Q84090', 'c20-p130', 'c19-n63'), ...at('Heraclius', 'Q41852', 'c17-n43'),
      ...at('Code of Justinian', 'Q735763', 'c25-n80'), ...at('Zeno', 'Q183452', 'c17-n150'),
      ...at('Comana', 'Q2140586', 'c17-n194'), ...at('Arcadius', 'Q159369', 'c26-n177'),
      ...at('Isidore', 'Q166876', 'c18-n57'), ...at('Malchus', 'Q721022', 'c26-n157'),
      ...at('Faustus of Byzantium', 'Q285772', 'c19-n80'), ...at('Faustos of Byzantium', 'Q285772', 'c24-n46'),
      ...at('Henry Valesius', 'Q1216298', 'c19-n132'), ...at('Naples', 'Q173065', 'c25-p106'),
      ...at('Clarke', 'Q381073', 'c21-n47', 'c21-n62'), ...at('Diodorus', 'Q729492', 'c21-p181'),
      ...at('Vossius', 'Q3112766', 'c22-n64'), ...at('Vossius', 'Q785925', 'c26-n157'),
      ...at('Herod', 'Q51672', 'c23-n106#1', 'c23-n106#2'), ...at('Heliopolis', 'Q178835', 'c23-p147', 'c24-n14'),
      ...at('Rufin', 'Q363482', 'c26-n98'), ...at('Constantia', 'Q437472', 'c25-p45', 'c25-p209'),
      ...at('Great Britain', 'Q23666', 'c25-p146'), ...at('Ireland', 'Q22890', 'c25-p146#1'),
      ...at('Pius', 'Q1429', 'c16-n93'), ...at('Frederick Spanheim', 'Q325341', 'c16-n179'),
      ...at('Edward', 'Q57798', 'c16-n229'), ...at('Eutropius', 'Q371999', 'c17-n154'),
      ...at('Eutrop', 'Q371999', 'c26-n174'), ...at('Arsaces', 'Q315913', 'c18-p85'),
      ...at('Sophia', 'Q472', 'c18-n120'), ...at('Sultan Soliman', 'Q8474', 'c18-n129'),
      ...at('Meander', 'Q118992', 'c19-n03'), ...at('Mahomet', 'Q9458', 'c19-n74'),
      ...at('P. Daniel', 'Q3093719', 'c19-n95'), ...at('Nicephor', 'Q939953', 'c20-n97'),
      ...at('Sibylline verses', 'Q740092', 'c20-p72'), ...at('Institutes of Justinian', 'Q1055599', 'c17-p151'),
      ...at('Pocock', 'Q1748131', 'c20-n161'), ...at('Theodoric', 'Q105105', 'c21-p14'),
      ...at('Christopher Columbus', 'Q7322', 'c21-n106'), ...at('Cato', 'Q193506', 'c21-n141'),
      ...at('Servius', 'Q355350', 'c21-n219'), ...at('Marius', 'Q177975', 'c22-n02'),
      ...at('Sylla', 'Q483783', 'c22-n02'), ...at('Matthew', 'Q43600', 'c23-p113'),
      ...at('Apollinaris', 'Q367946', 'c23-n118'), ...at('Menander', 'Q118992', 'c23-n118'),
      ...at('Meletius', 'Q433452', 'c24-p12'), ...at('Laodicea', 'Q11931162', 'c24-n14'),
      ...at('Abbas', 'Q293599', 'c24-n140'), ...at('Basilius', 'Q44258', 'c25-n97'),
      ...at('Crimea', 'Q160440', 'c26-p19'), ...at('Mohammed', 'Q520090', 'c26-n59'),
      ...at('Priscus', 'Q311731', 'c26-n99'),
      // events
      ...at('Hadrian’s war', 'Q334502', 'c16-n08'), ...at('destruction of the temple and city', 'Q844886', 'c16-p06'),
      ...at('persecution of Lyons', 'Q3295967', 'c16-n34'),
      ...at('council of Illiberis', 'Q1262455', 'c16-n36', 'c16-n139'),
      ...at('ruin of Jerusalem', 'Q844886', 'c16-p40'), ...at('siege of Jerusalem', 'Q844886', 'c23-n106'),
      ...at('Commentaries of the Gallic war', 'Q106199', 'c26-n138'),
      ...at('Nero’s persecution', 'Q3376115', 'c16-p53', 'c16-p54'),
      ...at('persecution of Decius', 'Q2590336', 'c16-p100', 'c16-n148', 'c16-n154', 'c23-p140'),
      ...at('Marcomannic war', 'Q933963', 'c16-p157', 'c16-n160'),
      ...at('persecution of Diocletian', 'Q1265674', 'c20-n02', 'c20-n16'),
      ...at('council of Tyre', 'Q1291145', 'c16-n277', 'c21-p124', 'c21-p152'),
      ...at('synod of Tyre', 'Q1291145', 'c21-p124', 'c21-p132', 'c21-p152'),
      ...at('siege of Constantinople', 'Q160077', 'c17-p05'), ...at('siege of Byzantium', 'Q3625453', 'c17-p56'),
      ...at('siege of Byzantium by the Macedonians', 'Q16683515', 'c17-n68'),
      ...at('Jugurthine war', 'Q827612', 'c17-n118'), ...at('fields of Philippi', 'Q335330', 'c17-n132'),
      ...at('plains of Hadrianople', 'Q767848', 'c18-p05'), ...at('siege of Nisibis', 'Q3625505', 'c18-p85'),
      ...at('battle of Singara', 'Q2666515', 'c18-p92', 'c18-n97'),
      ...at('battle of Mursa', 'Q1424076', 'c18-p124', 'c18-p128', 'c18-n131', 'c18-n135', 'c18-p136', 'c18-p140', 'c19-p64'),
      ...at('field of battle round Mursa', 'Q1424076', 'c18-p128'), ...at('plains of Mursa', 'Q1424076', 'c21-p104'),
      ...at('fields of Cibalis', 'Q2530931', 'c18-p123'), ...at('combat of Mount Seleucus', 'Q1784785', 'c18-p140'),
      ...at('siege of Amida', 'Q815110', 'c19-n80', 'c19-n81'), ...at('taking of Amida', 'Q815110', 'c22-n07'),
      ...at('ruin of Amida', 'Q815110', 'c19-p83'), ...at('siege of Becabde', 'Q4337359', 'c19-p89'),
      ...at('siege and deliverance of Autun', 'Q585291', 'c19-p101'), 'battle of Strasburgh': 'Q1367199',
      ...at('Peloponnesian war', 'Q33745', 'c19-n116'), 'edict of Milan': 'Q180764',
      ...at('defeat of Maxentius', 'Q339321', 'c20-n43'),
      ...at('victory of the Milvian Bridge', 'Q339321', 'c20-p53'),
      ...at('council of Laodicea', 'Q1264941', 'c20-n116'),
      ...at('council of Rimini', 'Q1258394', 'c20-p130', 'c21-p88', 'c21-n93'),
      ...at('synod of Rimini', 'Q1258394', 'c20-n139', 'c21-p88'),
      ...at('councils of Rimini', 'Q1258394', 'c21-p172'), ...at('Rimini', 'Q1258394', 'c21-n78'),
      ...at('council of Seleucia', 'Q5176499', 'c21-p82'), ...at('Seleucia', 'Q5176499', 'c21-n78', 'c21-p172'),
      ...at('council of Arles', 'Q1271980', 'c20-p158', 'c20-n160'),
      ...at('councils of Arles', 'Q1271980', 'c21-n11'), ...at('Arles', 'Q1271980', 'c21-p07'),
      ...at('synod of Arles', 'Q3988873', 'c21-p152'),
      ...at('councils of Arles', 'Q3988873', 'c21-p158#1', 'c21-p158#2'),
      ...at('council of Milan', 'Q354105', 'c21-p152', 'c21-n153'), 'council of Sardica': 'Q1277136',
      ...at('Sardica', 'Q1277136', 'c21-p152'), ...at('council of Trent', 'Q172991', 'c21-n23'),
      ...at('Trent', 'Q172991', 'c21-n11'), ...at('Nice', 'Q133331', 'c21-n11'),
      ...at('council of Antioch', 'Q1988085', 'c21-p136'), ...at('synod of Antioch', 'Q1988085', 'c21-n137'),
      ...at('first general council', 'Q133331', 'c21-p88'), ...at('general council of Nice', 'Q133331', 'c21-p51'),
      'council of Nice': 'Q133331', ...at('fourth council of the Lateran', 'Q719992', 'c21-n91'),
      ...at('schism of the Donatists', 'Q203204', 'c21-p14'), ...at('synod of Jerusalem', 'Q113556862', 'c21-p101'),
      ...at('Olympic games', 'Q188468', 'c22-n103'), ...at('Nemean games', 'Q527006', 'c22-p91'),
      ...at('games of the Isthmus', 'Q675181', 'c22-p91'), ...at('second Punic war', 'Q6271', 'c23-n16'),
      ...at('Trojan war', 'Q42937', 'c24-p27'), ...at('expedition of Julian', 'Q1229305', 'c24-n42', 'c24-p61'),
      ...at('Persian war', 'Q1229305', 'c22-p61', 'c23-p39', 'c23-p47', 'c23-p70', 'c23-p90', 'c23-p172', 'c24-n11', 'c24-p40', 'c25-p22'),
      ...at('Persian war', 'Q55629507', 'c18-p80', 'c18-p92', 'c18-p117', 'c19-p89', 'c22-p52'),
      ...at('Gothic war', 'Q1366196', 'c26-n105', 'c26-p106', 'c26-p120#1', 'c26-p120#2', 'c26-p141', 'c26-p144#1', 'c26-p144#2'),
      ...at('siege of Perisabor', 'Q1241619', 'c24-p78'), ...at('siege of Maogamalcha', 'Q39049900', 'c24-p75'),
      ...at('plains of Arbela', 'Q179670', 'c24-p104'), ...at('former battle near Thyatira', 'Q2479447', 'c25-n56'),
      ...at('battle of Nancy', 'Q316877', 'c26-n98'), ...at('sack of Magdeburgh', 'Q698045', 'c26-n139'),
      ...at('siege of Hadrianople', 'Q16931381', 'c26-p132'), ...at('battle of Salices', 'Q2154977', 'c26-p107'),
      ...at('Argentaria', 'Q767605', 'c26-n118'), 'battle of Hadrianople': 'Q192473',
      ...at('plains of Hadrianople', 'Q192473', 'c26-p155'), ...at('fields of Cannæ', 'Q179591', 'c26-p125'),
      ...at('field of Cannæ', 'Q179591', 'c26-n128'), ...at('field of Zama', 'Q200056', 'c26-p155'),
      ...at('Brosses', 'Q725718', 'c18-n101'), 'Divine Institutions': 'Q42189049',
      ...at('Institut', 'Q42189049', 'c16-n96', 'c16-n210', 'c16-n244', 'c20-n17', 'c20-n23', 'c20-n31'),
      ...at('Institutions', 'Q42189049', 'c20-n02#2'), Donatists: null, ...at('Euna', null, 'c25-n57'),
      ...at('Augustus', null, 'c22-p11#1', 'c22-p11#2', 'c22-p28#1', 'c22-p28#2', 'c22-p28#3'),
      ...at('Gothic war', null, 'c25-p88', 'c25-p206', 'c25-n208', 'c26-p82'),
      ...at('Olympic games', null, 'c23-p132', 'c23-n136'), ...at('Persian war', null, 'c16-p217', 'c25-n187'),
      ...at('council of Antioch', 'Q127686492', 'c21-p68'),
    },
  }),
  gibbon(3, {
    gutenberg: 733, first: 27, count: 12, written: 1781, published: 1781, appeared: '1781',
    // From Gratian and Theodosius (378) to Clovis and the Saxon conquest of Britain (about 600).
    era: [378, 600],
    start: /^ {6}Chapter XXVII:/,
    // A verb of Chapter XXX's long title that the text, in the past tense, never has ("The Germans Overrun Gaul").
    lower: ['overrun'],
    // Chapter XXXVII's long title has lost a comma, in the contents and at the chapter: "Origin, progress, and effects".
    fix: [['Origin Progress,', 'Origin, Progress,', 2]],
    // Geneva is twice the Burgundian "dependent principality" of Godegisel, "the youngest of his brothers", beside
    // Calvin's city and an eighteenth-century librarian's, so the word is left untagged here (the re-tag after VM's
    // canon list, 25 November 2026: the lake's Geneva is the Republic of 1534 to 1815, its entry). "Plutarch in
    // Pyrrho" is his Life of Pyrrhus, not Pyrrho the sceptic.
    decisions: {
      ...at('Corea', null, 'c30-p77'), // held as shipped: NSC-68's cast feeds Korea (Q18097), whose Wikidata aliases bring "Corea", since 18 December 2026
      // Cynicism, which What Is Property?’s cast reaches through Diogenes (16 December 2026), given back here.
      Cynic: 'Q485459', Cynics: 'Q485459',
      ...at('Walter Scott', null, 'c34-p77'), // held as it stood: the lake has the novelist since the books of 16 December 2026
      ...at('Alcoran', 'Q428', 'c33-n64'), // held here: volume V's cast feeds the name since 16 December 2026
      Rome: 'Q1747689', ...untag('Pyrrho', 'Geneva'),
      // "The secession of such numbers into inactive and unproductive celibacy" (Milman, c38-n229) is no state's
      // secession (the re-tag of 4 December 2026).
      ...untag('secession'),
      // The second readers of 5 December 2026: "The bishopric (in Old Castile) is now worth 20,000 ducats a year" (c27-n66)
      // names a region of Spain in Gibbon's day, not the Crown of Castile, so "Old Castile" is left untagged whole; and
      // Claudian's "Francia" (c30-n108), cited for the Frankish kings "established on the throne by the choice of
      // Stilicho" (c30-p107), is the Franks' land under Rome, before the kingdom that is the lake's Francia ("Frankish
      // Kingdom from 481 to 843", its entry).
      ...untag('Old Castile', 'Francia'),
      // The volume's own cast (step 7, 15 December 2026; bibliotheca/data/cast/decline-and-fall-3.json) feeds the men,
      // places and works its sentences settle. The names below are the book's alone: "Theodosius" is the Great and then
      // his grandson, "Valentinian" the boy of Milan and then Placidia's son, "Maximus" the usurper of Britain and then
      // Petronius Maximus, "Theodoric" two kings of the Visigoths and the Ostrogoth, "Rufinus" and "Eutropius" the
      // ministers of Arcadius, "Gregory" he of Tours, "Vienna" Vienne on the Rhone. Where the same name is another man
      // or place in some sentence, that place is decided below it; a man no item in reach is, is left untagged there.
      // The words given back only by places are those whose commoner sense has no entry: "Augustus" the title,
      // "Antoninus", "John", "Saturninus", "Dacia". Italy, Egypt, Spain, Germany, Ireland and Armenia are the countries
      // of the fifth century, not the states the lake has under those names. "G." and "M." sign the editors' notes.
      // The later states whose entries the lake holds under the names of the ancient countries, and the Goths, since the
      // peoples of the volume are counted and reported, not linked, as in the second volume.
      Q79: null, Q127861: null, Q29: null, Q3399982: null, Q178038: null, Q5560770: null, Q183: null, Q1206012: null,
      Q41304: null, Q229: null, Q1025: null, Q222: null, Q582781: null, Q1923781: null, Q777147: null, Q27: null,
      Q399: null, Q42193: null, Q23693: null, Q42211: null,
      // Left untagged whole: "G." and "Gen."; "Jovius" the prefect and "Venetia" the province, with no item that fits;
      // and the bare words the notes cite works by, or that are part of a longer phrase: Cassian's "Collations", Pagi's
      // "Critica", "the Academy of Soissons", the hill and the Jove called "Capitoline", "de Obitu Valentinian.
      // Consolat.", Fleury's "Discours", Fredegarius "the nameless Epitomizer", Salvian "de Gubernatione Dei", Daru's
      // "Histoire de Bretagne", "James" Godefroy and James of Nisibis, a "Novel" of Theodosius and one of Justinian,
      // Rosweyde's "Onomasticon", the "Sacred History" of Sulpicius, the "Saturnalia" of Lipsius and of Macrobius, and
      // the adjective in "Litorius Scythicos equites".
      Sidonius: 'Q302936', Constantius: 'Q46418', Marcian: 'Q178004', Valois: 'Q1216298', Joshua: 'Q47680',
      Theodosius: 'Q46696', Turon: 'Q67841', Gregory: 'Q67841', Greg: 'Q67841', Vienna: 'Q26849', Maximus: 'Q191940',
      Leo: 'Q183776', Severus: 'Q336704', Sulp: 'Q336704', Sulpicius: 'Q336704', Theodoric: 'Q110892',
      Boniface: 'Q463954', 'Count Boniface': 'Q463954', Orestes: 'Q311149', Placidia: 'Q237907',
      Marcellinus: 'Q653919', Priscus: 'Q311731', Ambrosius: 'Q459606', Apoll: 'Q302936', Apollinar: 'Q302936',
      Apollin: 'Q302936', Sidon: 'Q302936', Paulinus: 'Q132473', Paulin: 'Q3372687', Ruinart: 'Q549032',
      Symmach: 'Q355720', Mascou: 'Q120965', Olympius: 'Q3351722', Antony: 'Q170547', 'D’Anville': 'Q733907',
      Muratori: 'Q471529', Plin: 'Q82778', Montfaucon: 'Q705306', Cassian: 'Q313795', Evagrius: 'Q365678',
      Theophanes: 'Q297584', Martin: 'Q133704', Gibbon: 'Q161841', Godefroy: 'Q910926', 'Le Clerc': 'Q116022',
      Adolphus: 'Q159716', Hunneric: 'Q81140', Valentinian: 'Q170026', Avitus: 'Q203198', Olympiodor: 'Q506553',
      Rufinus: 'Q363482', Rufin: 'Q363482', Isidore: 'Q166876', Eugenius: 'Q313058', 'Gesta Francorum': 'Q1887063',
      Olybrius: 'Q193678', Photium: 'Q243187', Phot: 'Q243187', Syagrius: 'Q207499', Heraclian: 'Q878568',
      Jovinus: 'Q364171', Romulus: 'Q2186', Variar: 'Q19740281', Caesarius: 'Q1158209', Moses: 'Q9077',
      Macrob: 'Q313934', Aeneas: 'Q82732', Clotaire: 'Q28984', Ionian: 'Q37495', Petronius: 'Q47180',
      Turner: 'Q3481531', Stephen: 'Q161775', Augustus: 'Q1405', Alexander: 'Q8409', Scipio: 'Q2253',
      Philip: 'Q130650', Claudius: 'Q1411', Vales: 'Q1216298', Wesseling: 'Q1443967', Pagi: 'Q4775521',
      Palladius: 'Q2047944', Pallad: 'Q2047944', Sophia: 'Q12506', Baron: 'Q317900', Baronium: 'Q317900',
      Daniel: 'Q171724', Fabricius: 'Q61894', Severinus: 'Q458643', Sigismond: 'Q318347', Tatian: 'Q348570',
      Aemona: 'Q148327', Antonines: 'Q3291176', Damophilus: 'Q1293298', Dupin: 'Q3261837', Ferreras: 'Q3187826',
      Guignes: 'Q1708317', Herbert: 'Q954928', Jortin: 'Q6242092', Lydus: 'Q1389145', Marcellus: 'Q23771051',
      Merida: 'Q1583842', Nardini: 'Q3064854', Remigius: 'Q367208', Rutilius: 'Q705919', Toll: 'Q2180370',
      Arbuthnot: 'Q435816', Artasires: 'Q2632689', Ardaschir: 'Q2632689', Bingham: 'Q636694', Bouquet: 'Q268093',
      Callinicum: 'Q283368', Cato: 'Q193506', Cave: 'Q8006641', Chardon: 'Q6787093', Eucherius: 'Q3059471',
      Faelix: 'Q3742239', Fleury: 'Q929742', Gaudentius: 'Q1439430', Hallam: 'Q1234977', Hume: 'Q37160',
      Isaac: 'Q172480', Longuerue: 'Q3261757', Maffei: 'Q1587432', Meletius: 'Q433452', Middleton: 'Q979071',
      Pacat: 'Q2891791', Proba: 'Q1154373', Telemachus: 'Q1115667', Woden: 'Q43610', Anastasius: 'Q173470',
      Anianus: 'Q384117', Avienus: 'Q1131457', Beaufort: 'Q2413971', Bruttium: 'Q10436544', Camillus: 'Q294862',
      Cerca: 'Q1442463', Chandler: 'Q323506', Dardanus: 'Q2292079', Daru: 'Q715144', Flaccilla: 'Q235603',
      Havercamp: 'Q3483509', 'Le Beau': 'Q2959595', Luther: 'Q9554', Mariana: 'Q939889', Mercury: 'Q1150',
      Pan: 'Q132582', Petovio: 'Q15906', Sicard: 'Q2978156', Simeon: 'Q310987', Acholius: 'Q26960309',
      Addison: 'Q206384', Agria: 'Q167109', Bacchus: 'Q41680', 'Codex Justinian': 'Q735763', Concordia: 'Q2189188',
      Corneille: 'Q747', Croix: 'Q561423', Euphemia: 'Q240610', Frigidus: 'Q1074370', Fulgent: 'Q380089',
      Fulgentius: 'Q380089', Geddes: 'Q6830557', Gell: 'Q506472', Gennadius: 'Q373675', Gergovia: 'Q55950714',
      Goguet: 'Q18714346', Gronov: 'Q642604', Heliodor: 'Q2697454', Heroldus: 'Q13103313', Horat: 'Q6197',
      Labat: 'Q558167', Leander: 'Q577125', Lupus: 'Q616354', Maru: 'Q193325', Megara: 'Q184864',
      Nazianzus: 'Q1336978', Placentia: 'Q13329', Pocock: 'Q1748131', 'Robert Stephens': 'Q260921',
      Salisbury: 'Q160642', Thor: 'Q42952', Vopiscus: 'Q534986', Wheeler: 'Q7526946', Boetica: 'Q219415',
      Jupiter: 'Q4649', Heineccius: 'Q65409', Buat: 'Q2091115', 'Count de Buat': 'Q2091115', Whitaker: 'Q3182731',
      Gengiscan: 'Q720', Carte: 'Q3401937', Lardner: 'Q6969728', Walther: 'Q666545', Wetstein: 'Q124713',
      Assemanni: 'Q554853', Bayle: 'Q214816', Rosweyde: 'Q639331', Gale: 'Q2424128', Meroveus: 'Q58165',
      Rugilas: 'Q334273', Bahram: 'Q299271', Varanes: 'Q1439380', Savaron: 'Q4403683', Tabenne: 'Q2478752',
      Beveridge: 'Q12900163', Mentz: 'Q1720', Helyot: 'Q3385489', Osiris: 'Q46491', Isis: 'Q79876', Saturn: 'Q134388',
      Samuel: 'Q6577515', Sylla: 'Q483783', Usher: 'Q333481', 'Archbishop Usher': 'Q333481', Toulun: 'Q2593890',
      Goisvintha: 'Q1274582', Dengisich: 'Q530617', Irnac: 'Q554423', Singeric: 'Q313552', Scaliger: 'Q315163',
      Liternum: 'Q898417', Oxyrinchus: 'Q622640', Sasima: 'Q2092919', Moyle: 'Q7965683', 'Mount Haemus': 'Q170427',
      'James of Sarug': 'Q947711', Janiculum: 'Q303001', 'Jeffrey of Monmouth': 'Q188344', Suicer: 'Q21543865',
      Cowley: 'Q329896', Clitumnus: 'Q1101868', Pityus: 'Q11941757', Warburton: 'Q1648333',
      'William of Malmsbury': 'Q345524', Altinum: 'Q441542', Vesta: 'Q178710', Brotier: 'Q3093650',
      Beausobre: 'Q608155', Gontran: 'Q295086', Serapis: 'Q214554', 'City of God': 'Q212318', Hellebicus: 'Q18246403',
      Muller: 'Q1400377', Petav: 'Q1187608', Simon: 'Q1345478', Probus: 'Q1542092', David: 'Q41370', Galla: 'Q236999',
      Melania: 'Q3306296', Ambros: 'Q43689', Gregor: 'Q67841', Avit: 'Q203198', Procop: 'Q186153', Dionys: 'Q26204',
      Caesar: 'Q1048', Basil: 'Q44258', Basilius: 'Q921632', Marius: 'Q177975', Aquitain: 'Q715376',
      Aquitaine: 'Q715376', Burgundy: 'Q13590051', Rhaetia: 'Q156789', Braga: 'Q3331867', Tarragona: 'Q1501940',
      Tripoli: 'Q3579', Carpathian: 'Q1288', Sibylline: 'Q664251', Camden: 'Q364239', Notitia: 'Q641178',
      Scriptures: 'Q1845', Manso: 'Q110090', Thebes: 'Q101583', Pollentia: 'Q264149', Clermont: 'Q42168',
      Thomassin: 'Q943337', Mars: 'Q112', Gerontius: 'Q1514672', Anthemius: 'Q211772', Servius: 'Q355350',
      'Esprit des Loix': 'Q514727', 'Vit. Patrum': 'Q7936712', Flaminian: 'Q374149', Carbonarian: 'Q728919',
      Asta: 'Q6122', Neisabour: 'Q131350', Wiarda: 'Q1703473', Figliasi: 'Q3805872', 'Lucrine Lake': 'Q432545',
      Graev: 'Q67599', Gennerid: 'Q30933847', 'John of Tinemouth': 'Q16850557', Heldenbuch: 'Q1601743',
      Dureau: 'Q677943', Zeno: 'Q183452', Malchus: 'Q721022', Libya: 'Q2370577', Brutus: 'Q223440', Oasis: 'Q428570',
      Egypt: 'Q202311', Spain: 'Q186513', Germany: 'Q62646', Albania: 'Q177076', Ireland: 'Q22890',
      Armenia: 'Q208404', Italy: 'Q913582', Mauritania: 'Q309272', Byzantium: 'Q23725', Atlantic: 'Q97',
      'Atlantic Ocean': 'Q97', 'Greg. Turon': 'Q67841', Dionysius: 'Q26204', 'De Guignes': 'Q1708317',
      'M. de Guignes': 'Q1708317', Robertson: 'Q1113461', 'Petit de la Croix': 'Q561423', 'Cod. Theod': 'Q4300',
      'Cod. Theodos': 'Q4300', Haemus: 'Q170427', Cyril: 'Q44079', Frederic: 'Q33550', Hilary: 'Q44344',
      Victor: 'Q748621', Prosper: 'Q454652', Asseman: 'Q554853', Jeffrey: 'Q188344', Mably: 'Q202555',
      Nazianzen: 'Q44011', Rutil: 'Q705919', Anthem: 'Q211772', Hippodrome: 'Q387548', Macedonius: 'Q1263119',
      'Dureau de la Malle': 'Q677943', 'M. de la Malle': 'Q677943', Clovis: 'Q82339', Augustin: 'Q8018',
      Chrysostom: 'Q43706', Esprit: 'Q514727', Justinian: 'Q41866', Benedictine: 'Q131132', Hippo: 'Q858024',
      Pacatus: 'Q2891791', Athanas: 'Q44024', Lyons: 'Q456', Nepos: 'Q103860', Arthur: 'Q45792', Childeric: 'Q193869',
      Childebert: 'Q212852', Gelasius: 'Q162135', 'Pope Gelasius': 'Q162135', Mahomet: 'Q9458', Numa: 'Q200031',
      Dagobert: 'Q109860', Diodor: 'Q171241', Nectarius: 'Q1560559', Cerdic: 'Q366048', 'Pope Leo': 'Q43954',
      Baldus: 'Q504929', Chilperic: 'Q243118', Deogratias: 'Q3023445', Theodebert: 'Q274597', Socrates: 'Q336198',
      'Hadrian Reland': 'Q247320', Reland: 'Q247320', 'Alexander Severus': 'Q1769', 'Severus Alexander': 'Q1769',
      Chersonesus: 'Q3774282', Renatus: 'Q1376539', 'Renatus Frigeridus': 'Q1376539', Epirus: 'Q565751',
      Constans: 'Q560559', Eutropius: 'Q371999', Niebuhr: 'Q60586', Theophilus: 'Q365941', Eudoxia: 'Q232981',
      Eudocia: 'Q229307', Olympiodorus: 'Q506553', Ardaburius: 'Q1291252', Argos: 'Q189901', Peter: 'Q33923',
      Paul: 'Q9200', Donatus: 'Q1268674', Eusebius: 'Q142999', Paula: 'Q237824', Corinth: 'Q1363688',
      Savigny: 'Q76892', Balti: 'Q789757', Quirinal: 'Q207896', Ammon: 'Q58373', Anicii: 'Q546397',
      Comana: 'Q2140586', Demetrias: 'Q3625008', Media: 'Q20437507', Zingis: 'Q720', 'Codex Theodos': 'Q4300',
      Cellarius: 'Q62674', 'Mount Atlas': 'Q130135', 'Thracian Bosphorus': 'Q35958', Avernus: 'Q782896',
      Hadrianople: 'Q43387', Borysthenes: 'Q40855', 'Paschal Chronicle': 'Q1087874',
      'Bibliothèque Orientale': 'Q124040687', Epiphanius: 'Q313922', Elis: 'Q6536845',
      'Historia Miscella': 'Q115022516', Brabant: 'Q159856', Thebais: 'Q768515', Chalons: 'Q47135',
      Attalus: 'Q316286', Caracalla: 'Q1446', 'Antoninus Caracalla': 'Q1446', Colonna: 'Q327202', Elagabalus: 'Q1762',
      Forli: 'Q13367', 'Septimius Severus': 'Q1442',
      ...untag('Jovius', 'Venetia', 'G.', 'Gen.', 'Collations', 'Critica', 'Academy', 'Capitoline', 'Consolat', 'Discours',
      'Epitomizer', 'Gubernatione', 'Histoire de Bretagne', 'James', 'Novel', 'Obitu', 'Onomasticon',
      'Sacred History', 'Saturnalia', 'Scythicos'),
      // Theodosius → Q160353 (74): Theodosius II, the younger; every other Theodosius is the Great
      ...at('Theodosius', 'Q160353', 'c28-n83', 'c28-p96', 'c30-p130', 'c32-p19', 'c32-n46', 'c32-p64', 'c32-p76#1', 'c32-p76#2', 'c32-p83#1', 'c32-n85', 'c32-p88#1', 'c32-p88#2', 'c32-p88#3', 'c32-n89', 'c32-n90', 'c32-p91#1', 'c32-p91#2', 'c32-p91#3', 'c32-p91#4', 'c32-p91#5', 'c32-p91#6', 'c32-p91#7', 'c32-p91#8', 'c32-p91#9', 'c32-p98#1', 'c32-p98#2', 'c32-p101', 'c33-p01#2', 'c33-p04#2', 'c33-p06#1', 'c33-p06#2', 'c33-p06#3', 'c33-p06#4', 'c33-p06#5', 'c33-n10', 'c33-p11', 'c33-p59#1', 'c33-p59#2', 'c33-p59#3', 'c33-n61', 'c34-p03', 'c34-p06', 'c34-p22#1', 'c34-p22#2', 'c34-p26#1', 'c34-p26#2', 'c34-p27', 'c34-p45#1', 'c34-p45#2', 'c34-p46', 'c34-n50', 'c34-p51', 'c34-p54#1', 'c34-p54#2', 'c34-p59#1', 'c34-p59#2', 'c34-p70', 'c34-p71', 'c34-p82#1', 'c34-p82#2', 'c34-p82#3', 'c34-p82#4', 'c34-n83', 'c34-n84', 'c34-p85', 'c35-p01', 'c35-n03', 'c35-p36', 'c35-n38', 'c36-p02', 'c36-p84', 'c36-p91', 'c37-p89', 'c37-p175'),
      // Theodosius → untagged (4): a kinsman of Honorius, the infant son of Ataulphus, and a law and a description of Rome the notes leave between the two emperors
      ...at('Theodosius', null, 'c30-n122', 'c31-p200', 'c31-n64', 'c31-p79'),
      // Valentinian → Q46720 (6): Valentinian I
      ...at('Valentinian', 'Q46720', 'c27-p02', 'c27-n03', 'c27-p149#2', 'c28-p01', 'c28-p04', 'c28-n31'),
      // Valentinian → Q46846 (28): Valentinian II, the boy of the chapters on Ambrose and Arbogastes; from chapter XXXI on he is Valentinian III
      ...at('Valentinian', 'Q46846', 'c27-p15', 'c27-n17', 'c27-p73', 'c27-p77', 'c27-n78', 'c27-p79#1', 'c27-p79#2', 'c27-p81', 'c27-p89#1', 'c27-p89#2', 'c27-p93#1', 'c27-p93#2', 'c27-n94', 'c27-p130#1', 'c27-p130#2', 'c27-p130#3', 'c27-p130#4', 'c27-p132#1', 'c27-p132#2', 'c27-p132#3', 'c27-p132#4', 'c27-n134', 'c27-n138', 'c27-p140', 'c27-p149#1', 'c28-p14', 'c28-n16#1', 'c28-n16#2'),
      // Constantine → Q209793 (16): the usurper Constantine III, raised in Britain; every other is the Great
      ...at('Constantine', 'Q209793', 'c30-p116#2', 'c30-p116#3', 'c30-p116#4', 'c30-p116#5', 'c30-p121#1', 'c30-p121#2', 'c30-p121#3', 'c31-p188#1', 'c31-p188#2', 'c31-p188#3', 'c31-p190#1', 'c31-p190#2', 'c31-p192', 'c31-n193', 'c31-p195', 'c31-p219'),
      // Constantine → untagged (1): the presbyter Constantine of Lyons
      ...at('Constantine', null, 'c31-n223'),
      // Constantius → Q201905 (12): Constantius III, the general and husband of Placidia; the others of chapters XXVII-XXXII are Constantius II
      ...at('Constantius', 'Q201905', 'c31-p182', 'c31-p190#1', 'c31-p190#2', 'c31-p190#3', 'c31-p190#4', 'c31-p190#5', 'c31-p192', 'c31-p200', 'c31-p206', 'c33-p01#1', 'c33-p01#2', 'c33-p01#3'),
      // Constantius → untagged (4): Attila's two secretaries
      ...at('Constantius', null, 'c34-p54', 'c34-n56', 'c34-p71', 'c34-p72'),
      // Maximus → Q211396 (35): the usurper Magnus Maximus; from chapter XXXV on he is Petronius Maximus
      ...at('Maximus', 'Q211396', 'c27-p02#1', 'c27-p02#2', 'c27-p02#3', 'c27-n13', 'c27-n14', 'c27-p15#1', 'c27-p15#2', 'c27-p15#3', 'c27-n18', 'c27-p20', 'c27-p21#1', 'c27-p21#2', 'c27-p21#3', 'c27-n42', 'c27-p63', 'c27-p73', 'c27-n88', 'c27-p89#1', 'c27-p89#2', 'c27-p89#3', 'c27-p89#4', 'c27-p89#5', 'c27-p89#6', 'c27-p93#1', 'c27-p93#2', 'c27-p96#1', 'c27-p96#2', 'c27-p96#3', 'c27-p96#4', 'c27-p99', 'c27-p130#1', 'c27-p130#2', 'c27-p149', 'c28-p30', 'c38-n185'),
      // Maximus → untagged (1): Maximus the Cynic, the intruded bishop, named so once: left, as the names seen once are
      ...at('Maximus', null, 'c27-p31'),
      // Maximus → Q550622 (3): the usurper of Gerontius in Spain
      ...at('Maximus', 'Q550622', 'c31-p188#1', 'c31-p188#2', 'c31-p188#3'),
      // Maximus → untagged (5): the title Pontifex Maximus, a son named by Olympiodorus, Fabius Maximus, Marius Maximus and Maximus of Turin, each with his own name or none
      ...at('Maximus', null, 'c28-n08', 'c28-n17', 'c31-n33', 'c38-n223', 'c28-n68'),
      // Rufinus → Q365835 (9): Tyrannius Rufinus, the church writer of Aquileia; every other is the minister
      ...at('Rufinus', 'Q365835', 'c27-n145', 'c28-n43', 'c28-n48', 'c28-n59', 'c30-p29', 'c30-n32', 'c37-n35', 'c37-n40', 'c37-n80'),
      // Severus → Q336704 (1): Sulpicius Severus
      ...at('Severus', 'Q336704', 'c27-n65'),
      // Severus → Q207121 (3): the emperor Libius Severus, Ricimer's creature
      ...at('Severus', 'Q207121', 'c36-n58', 'c36-p73#2', 'c36-n74'),
      // Severus → untagged (2): the blind man healed at Milan and the pagan philosopher
      ...at('Severus', null, 'c27-n86', 'c36-p97'),
      // Theodoric → Q195443 (22): Theodoric II, king of the Visigoths
      ...at('Theodoric', 'Q195443', 'c35-p46#3', 'c36-p19#1', 'c36-p19#2', 'c36-n23', 'c36-p24#1', 'c36-p24#2', 'c36-p24#3', 'c36-p24#4', 'c36-p24#5', 'c36-p24#6', 'c36-n27', 'c36-n29', 'c36-p30#1', 'c36-p30#2', 'c36-p30#3', 'c36-p30#4', 'c36-p30#5', 'c36-p30#6', 'c36-n31', 'c36-p59', 'c36-p117#2', 'c36-p117#3'),
      // Theodoric → Q105105 (13): Theodoric the Great, the Ostrogoth; the others of chapters XXXV and XXXVI are Theodoric I
      ...at('Theodoric', 'Q105105', 'c34-p76', 'c35-p69', 'c36-p73', 'c36-p176', 'c37-n112', 'c38-p26', 'c38-n30#1', 'c38-n30#2', 'c38-p58', 'c38-n62', 'c38-p67', 'c38-n71', 'c38-p72'),
      // Theodoric → Q233461 (6): Theuderic I, the son of Clovis
      ...at('Theodoric', 'Q233461', 'c35-n61', 'c38-p131#1', 'c38-p131#2', 'c38-p131#3', 'c38-p131#4', 'c38-p139'),
      // Leo → Q43954 (8): Pope Leo the Great
      ...at('Leo', 'Q43954', 'c34-n88', 'c35-p76#1', 'c35-p76#2', 'c35-p76#3', 'c35-n79', 'c35-n81', 'c36-p10#1', 'c36-p10#2'),
      // Leo → untagged (11): the general of Eutropius, the cook of Langres, Leo Africanus, named so once, and the lion of a Latin verse
      ...at('Leo', null, 'c32-p23#1', 'c32-p23#2', 'c38-p139#1', 'c38-p139#2', 'c38-p139#3', 'c38-p139#4', 'c38-p139#5', 'c38-p139#6', 'c38-p139#7', 'c33-n37', 'c35-n68'),
      // Alaric → Q110884 (8): Alaric II, the Visigoth whom Clovis slew
      ...at('Alaric', 'Q110884', 'c38-p06', 'c38-p17', 'c38-p58#1', 'c38-p58#2', 'c38-p58#3', 'c38-p64#1', 'c38-p64#2', 'c38-p67'),
      // Alaric → untagged (1): a Gothic prince among the defenders of Aquileia
      ...at('Alaric', null, 'c35-p62'),
      // Eudoxia → Q232329 (12): Licinia Eudoxia, daughter of Theodosius II; the others are Aelia Eudoxia, the wife of Arcadius
      ...at('Eudoxia', 'Q232329', 'c33-p06', 'c35-p92', 'c35-p96#1', 'c35-p96#2', 'c36-p07#1', 'c36-p07#2', 'c36-p07#3', 'c36-p11', 'c36-p81#1', 'c36-p81#2', 'c36-p135', 'c36-n136'),
      // Eudocia → untagged (2): Eudocia Macrembolitissa of the eleventh century and the daughter of Valentinian III
      ...at('Eudocia', null, 'c32-n93#2', 'c36-p81'),
      // Placidia → Q174323 (5): Placidia the younger, wife of Olybrius
      ...at('Placidia', 'Q174323', 'c36-p81', 'c36-p135#1', 'c36-p135#2', 'c36-p138', 'c37-p117'),
      // Zeno → untagged (1): Zeno of Verona
      ...at('Zeno', null, 'c28-n68'),
      // Orestes → untagged (1): the Orestes of fable
      ...at('Orestes', null, 'c36-n115'),
      // Boniface → untagged (3): Pope Boniface IV and St. Boniface of Germany
      ...at('Boniface', null, 'c28-n41', 'c37-n103', 'c38-n162'),
      // Gregory → Q67841 (16): Gregory of Tours
      ...at('Gregory', 'Q67841', 'c35-n24', 'c36-n78', 'c37-n159', 'c38-n11', 'c38-n15', 'c38-n23', 'c38-n32', 'c38-n38', 'c38-n39', 'c38-p64', 'c38-n66', 'c38-n68', 'c38-n137#2', 'c38-n143', 'c38-n144', 'c38-n148#2'),
      // Gregory → Q42827 (3): Pope Gregory the Great
      ...at('Gregory', 'Q42827', 'c37-p149', 'c37-p161', 'c37-p167'),
      // Gregory → untagged (1): Gregory the Illuminator, the apostle of Armenia, named so once: left, as the names seen once are
      ...at('Gregory', null, 'c32-n107'),
      // Gregory → untagged (1): Pope Gregory IV and the bishop of Langres
      ...at('Gregory', null, 'c31-n110'),
      // Eugenius → untagged (2): the chamberlain of Honoria
      ...at('Eugenius', null, 'c35-p36', 'c35-n39'),
      // Anthemius → Q515350 (3): the præfect Anthemius, the emperor's grandfather
      ...at('Anthemius', 'Q515350', 'c32-p79#1', 'c32-p79#2', 'c32-n80#1'),
      // Romulus → untagged (3): Count Romulus of Noricum
      ...at('Romulus', null, 'c35-n13#1', 'c35-n13#2', 'c36-p161#1'),
      // Marcellinus → untagged (12): Marcellinus of Dalmatia, the patrician, whom no item in reach is; every other is the chronicler
      ...at('Marcellinus', null, 'c36-p73#1', 'c36-p73#2', 'c36-p73#3', 'c36-p73#4', 'c36-n75', 'c36-n76', 'c36-p106#1', 'c36-p106#2', 'c36-p111#1', 'c36-p111#2', 'c36-n114', 'c36-p143'),
      // Marcellinus → untagged (1): the brother of the usurper Maximus
      ...at('Marcellinus', null, 'c27-p96'),
      // Avitus → Q225201 (7): Avitus, bishop of Vienna
      ...at('Avitus', 'Q225201', 'c37-n112', 'c38-n41', 'c38-p45', 'c38-n47', 'c38-n48', 'c38-p103', 'c38-n106'),
      // Avitus → untagged (1): Avitus of Braga
      ...at('Avitus', null, 'c28-n97'),
      // Attalus → untagged (7): the kinsman of Gregory of Tours
      ...at('Attalus', null, 'c38-p139#1', 'c38-p139#2', 'c38-p139#3', 'c38-p139#4', 'c38-p139#5', 'c38-n140#1', 'c38-n140#2'),
      // Jovius → untagged (1): the count who shut the temples of Gaul and Africa
      ...at('Jovius', null, 'c28-p30'),
      // Sebastian → untagged (3): the brother of the usurper Jovinus; the others are Boniface's son-in-law
      ...at('Sebastian', null, 'c31-p192#1', 'c31-p192#2', 'c31-p200'),
      // Gaudentius → untagged (2): the count who shut the temples and the son of Aetius
      ...at('Gaudentius', null, 'c28-p30', 'c35-p92'),
      // Victor → untagged (3): the son of Maximus, a Latin word and Victor of Tunnuna
      ...at('Victor', null, 'c27-p96', 'c35-n20', 'c36-n42'),
      // Victor → Q426008 (4): "the younger Victor", the Epitome under Aurelius Victor's name
      ...at('Victor', 'Q426008', 'c27-n08', 'c27-n09', 'c27-n101', 'c27-n106'),
      // Theophilus → untagged (1): the emperor Theophilus of the ninth century
      ...at('Theophilus', null, 'c36-n99'),
      // Alexander → untagged (1): Sulpicius Alexander, named so once: left, as the names seen once are
      ...at('Alexander', null, 'c27-n136'),
      // Julian → untagged (10): the Julian line and harbour, Anicius Julian, the notary, the usurper's son and St. Julian of Brioude
      ...at('Julian', null, 'c31-p14', 'c31-p17', 'c31-n49', 'c31-p112', 'c31-p190', 'c36-p34', 'c36-n40', 'c38-p131#1', 'c38-p131#2', 'c38-n138'),
      // Lucian → Q177847 (1): Lucian of Samosata; the others are the presbyter of Caphargamala and the count of the East
      ...at('Lucian', 'Q177847', 'c31-n77'),
      // Isidore → untagged (2): Isidore of Pelusium and the philosopher of Damascius
      ...at('Isidore', null, 'c28-n57', 'c36-n101'),
      // Claudius → untagged (1): Rutilius's first name and a Barbarian of Gregory of Tours
      ...at('Claudius', null, 'c38-n147'),
      // Marcus → untagged (1): a Roman's first name
      ...at('Marcus', null, 'c31-n45'),
      // Ardaburius → untagged (2): Ardaburius the son of Aspar
      ...at('Ardaburius', null, 'c34-p85', 'c36-p84'),
      // Olympius → untagged (2): the philosopher who defended the Serapeum
      ...at('Olympius', null, 'c28-p51', 'c28-n55'),
      // Aurelian → Q46780 (3): the emperor Aurelian
      ...at('Aurelian', 'Q46780', 'c31-p63', 'c31-n88#1', 'c31-n88#2'),
      // Joseph → Q134461 (1): "Joseph. Antiquitat.", Josephus
      ...at('Joseph', 'Q134461', 'c28-n59'),
      // Philip → Q130650 (1): Philip of Macedon
      ...at('Philip', 'Q130650', 'c38-p220'),
      // Maria → untagged (4): the captive of Carthage
      ...at('Maria', null, 'c33-p57#1', 'c33-p57#2', 'c33-p57#3', 'c33-p57#4'),
      // Syagrius → untagged (1): the son of Timasius; the others are the son of Aegidius
      ...at('Syagrius', null, 'c32-p11'),
      // Petronius → untagged (1): the præfect Petronius Probus
      ...at('Petronius', null, 'c31-p134'),
      // Fulgentius → untagged (2): the quaestor of Petronius Maximus; the others are the bishop of Ruspae
      ...at('Fulgentius', null, 'c36-p03#1', 'c36-p03#2'),
      // Palladius → untagged (1): a messenger of Theodosius II; the others are the bishop of Helenopolis and author of the Lausiac History
      ...at('Palladius', null, 'c32-p98'),
      // Daniel → Q3093719 (2): Father Gabriel Daniel, the historian of France
      ...at('Daniel', 'Q3093719', 'c35-n27', 'c36-n78'),
      // Daniel → Q5219187 (2): Daniel, the first bishop of Winchester
      ...at('Daniel', 'Q5219187', 'c37-n103', 'c37-n104'),
      // Basilius → untagged (3): the senator sent to Alaric, the younger Basilius and the Basilius of 483
      ...at('Basilius', null, 'c31-p95', 'c36-n172#2', 'c36-n174'),
      // Hilarius → Q172377 (1): Pope Hilary
      ...at('Hilarius', 'Q172377', 'c36-n100'),
      // Macedonius → untagged (1): Gratian's master of the offices; the other is the bishop of Constantinople
      ...at('Macedonius', null, 'c27-n18'),
      // Vigilius → Q1749147 (2): Vigilius of Thapsus; the others are Attila's interpreter
      ...at('Vigilius', 'Q1749147', 'c37-p139', 'c37-n145'),
      // Vigilantius → untagged (1): a general of Honorius
      ...at('Vigilantius', null, 'c31-p01'),
      // Ammonius → untagged (2): a monk and a poet; the other is the mathematician of Honorius's Rome
      ...at('Ammonius', null, 'c29-n11', 'c32-n46'),
      // Promotus → untagged (1): the president of Noricum
      ...at('Promotus', null, 'c35-n13'),
      // Heraclius → untagged (2): the eunuch who killed Aetius; the others are the præfect of 468
      ...at('Heraclius', null, 'c35-p92', 'c35-p96'),
      // Sapor → untagged (4): the lieutenant of Theodosius and the Persian prince set on the Armenian throne
      ...at('Sapor', null, 'c27-p45', 'c27-n48', 'c32-n106#1', 'c32-n106#2'),
      // Valens → untagged (4): a general of Honorius and the town of Valence
      ...at('Valens', null, 'c31-p99', 'c31-p112#1', 'c31-p112#2', 'c35-p12'),
      // Justinian → untagged (2): the general of Constantine III and the advocate of Ravenna
      ...at('Justinian', null, 'c30-p116', 'c30-p130'),
      // Epiphanius → Q655381 (7): Epiphanius, bishop of Pavia
      ...at('Epiphanius', 'Q655381', 'c36-p130#1', 'c36-p130#2', 'c36-p130#3', 'c36-n133', 'c36-n134', 'c36-n147', 'c36-n173'),
      // Euphemia → untagged (1): the daughter of the emperor Marcian
      ...at('Euphemia', null, 'c36-p91'),
      // Augustus → Q1405 (27): the first emperor; elsewhere the word is the Imperial title
      ...at('Augustus', 'Q1405', 'c28-n09', 'c28-n61', 'c29-p01', 'c30-p38', 'c30-p72#1', 'c30-p72#2', 'c30-p72#3', 'c30-n90', 'c31-p28', 'c31-n40', 'c31-p63#1', 'c31-p63#2', 'c31-p69', 'c31-p73', 'c31-p79', 'c31-n84', 'c31-n88', 'c31-p112', 'c31-p161', 'c31-p215', 'c32-p101', 'c34-n15', 'c36-n64', 'c36-n139', 'c37-p105', 'c38-p218', 'c38-p239'),
      // John → Q43706 (2): Chrysostom, "whose name was John"
      ...at('John', 'Q43706', 'c32-p47#1', 'c32-p47#2'),
      // John → untagged (1): John Trithemius, named so once: left, as the names seen once are
      ...at('John', null, 'c27-n16'),
      // John → Q2749467 (1): John of Lycopolis, the monk
      ...at('John', 'Q2749467', 'c27-p140'),
      // John → untagged (1): John of Salisbury, named so once: left, as the names seen once are
      ...at('John', null, 'c38-n125'),
      // John → untagged (1): John of Biclar, named so once: left, as the names seen once are
      ...at('John', null, 'c38-n159'),
      // Martin → Q133704 (20): Martin of Tours; the other places are M. Saint-Martin, the editor of Le Beau, born after the book
      ...at('Martin', 'Q133704', 'c27-n19', 'c27-p63#2', 'c27-p63#3', 'c27-n71#1', 'c27-n71#2', 'c27-n74', 'c28-p30#1', 'c28-p30#2', 'c28-n37', 'c28-p101', 'c37-n63#1', 'c37-n63#2', 'c37-n90', 'c37-p161', 'c38-p31#1', 'c38-p31#2', 'c38-n40', 'c38-p64', 'c38-p72', 'c38-n122'),
      // Paulinus → untagged (4): the bishop of Antioch, the master of the offices and Paulinus of Perigord
      ...at('Paulinus', null, 'c32-n85', 'c32-p91#1', 'c32-p91#2', 'c35-n15'),
      // Paulinus → Q3372687 (8): Paulinus the deacon, biographer of Ambrose
      ...at('Paulinus', 'Q3372687', 'c27-n75', 'c27-n117', 'c27-n120', 'c27-n127', 'c27-n156', 'c28-n74', 'c29-n61', 'c30-n95'),
      // Paulinus → Q528220 (1): Paulinus of Pella, of the Eucharisticon
      ...at('Paulinus', 'Q528220', 'c31-n217'),
      // Paulin → Q132473 (1): Paulinus of Nola
      ...at('Paulin', 'Q132473', 'c31-n46'),
      // Plin → Q168707 (1): Pliny the younger’s letters
      ...at('Plin', 'Q168707', 'c31-n76'),
      // Saturninus → Q1230865 (2): Saturninus, consul 383
      ...at('Saturninus', 'Q1230865', 'c32-p11', 'c32-p37'),
      // Donatus → Q20203291 (4): Alessandro Donati, of the Roma Vetus
      ...at('Donatus', 'Q20203291', 'c28-n41', 'c31-n133', 'c36-n13', 'c36-n104'),
      // Eusebius → Q142999 (1): Eusebius of Cæsarea
      ...at('Eusebius', 'Q142999', 'c37-n04'),
      // Antoninus → Q512256 (2): the Itinerary of Antoninus
      ...at('Antoninus', 'Q512256', 'c27-n38', 'c31-n35'),
      // Antony → Q51673 (1): Mark Antony
      ...at('Antony', 'Q51673', 'c28-n49'),
      // Vienna → Q1741 (2): Vienna on the Danube; every other is Vienne on the Rhone
      ...at('Vienna', 'Q1741', 'c35-n65', 'c35-p89'),
      // Cato → untagged (1): the title of a play
      ...at('Cato', null, 'c31-n75'),
      // Evagrius → untagged (1): Evagrius of Antioch, translator of the Life of Antony
      ...at('Evagrius', null, 'c37-n11'),
      // Clotaire → untagged (1): Clotaire II
      ...at('Clotaire', null, 'c38-n96'),
      // Ulphilas → untagged (2): the lieutenant of Constantius
      ...at('Ulphilas', null, 'c31-p190#1', 'c31-p190#2'),
      // Gerontius → untagged (1): the commander at Thermopylæ
      ...at('Gerontius', null, 'c30-p07'),
      // Scipio → Q2307 (3): Scipio Aemilianus, who burnt Carthage
      ...at('Scipio', 'Q2307', 'c33-p47', 'c38-p220', 'c38-n224'),
      // Scipio → Q1587432 (1): Scipione Maffei
      ...at('Scipio', 'Q1587432', 'c35-n70'),
      // Scipio → untagged (1): a Scipio of the second Punic war named with Fabius
      ...at('Scipio', null, 'c38-n223'),
      // Mars → untagged (1): the field of Mars, the Franks’ and the Romans’ assembly ground
      ...at('Mars', null, 'c29-p33'),
      // Mercury → untagged (2): the planet and the promontory of Mercury
      ...at('Mercury', null, 'c31-p43', 'c36-p111'),
      // Stephen → untagged (1): Stephen of Byzantium, named so once: left, as the names seen once are
      ...at('Stephen', null, 'c30-n73'),
      // Peter → untagged (1): Peter, bishop of Alexandria, named so once: left, as the names seen once are
      ...at('Peter', null, 'c27-p24#2'),
      // Peter → untagged (2): the chief of the notaries and the basilica, whose altar Algardi adorned
      ...at('Peter', null, 'c30-n137', 'c35-n84'),
      // Peter → untagged (1): Peter Chrysologus, named so once: left, as the names seen once are
      ...at('Peter', null, 'c35-n94'),
      // Paul → Q160424 (2): Paul the Deacon, son of Warnefrid
      ...at('Paul', 'Q160424', 'c33-n66', 'c35-n65'),
      // Paul → untagged (1): Paul of Thebes, the first hermit, named so once: left, as the names seen once are
      ...at('Paul', null, 'c37-n22'),
      // Paul → untagged (1): Paulus Manutius, the commentator on Cicero, named so once: left, as the names seen once are
      ...at('Paul', null, 'c31-n61'),
      // Paul → untagged (1): the brother of Orestes
      ...at('Paul', null, 'c36-p149'),
      // Dionysius → Q26204 (2): Dionysius of Halicarnassus
      ...at('Dionysius', 'Q26204', 'c28-n05', 'c31-n88'),
      // Philip → untagged (1): the apostle Philip, named so once: left, as the names seen once are
      ...at('Philip', null, 'c27-n153'),
      // Philip → untagged (1): Philippe de Commines, named so once: left, as the names seen once are
      ...at('Philip', null, 'c34-n42'),
      // Philip → untagged (1): a minister of Constantius
      ...at('Philip', null, 'c32-n80'),
      // Claudius → Q1411 (2): the emperor Claudius
      ...at('Claudius', 'Q1411', 'c31-p106', 'c31-n237'),
      // Joshua → Q47680 (1): Joshua; the other is Clovis under his name
      ...at('Joshua', 'Q47680', 'c27-n154'),
      // Daniel → Q171724 (3): the prophet
      ...at('Daniel', 'Q171724', 'c31-n198', 'c32-p91', 'c38-n225'),
      // Varanes → Q299271 (1): Bahram V
      ...at('Varanes', 'Q299271', 'c32-p98'),
      // Varanes → untagged (1): Bahram IV, named so once: left, as the names seen once are
      ...at('Varanes', null, 'c32-n105'),
      // Chosroes → Q2388558 (3): Khosrov IV of Armenia
      ...at('Chosroes', 'Q2388558', 'c32-p101#1', 'c32-p101#2', 'c32-p101#3'),
      // Henry → Q102140 (1): Henry II of England
      ...at('Henry', 'Q102140', 'c38-p207'),
      // Henry → untagged (1): Henry of Huntingdon, named so once: left, as the names seen once are
      ...at('Henry', null, 'c38-n181'),
      // Charles → Q32500 (3): the emperor Charles V
      ...at('Charles', 'Q32500', 'c30-p110', 'c31-p142', 'c31-n144'),
      // Francis → untagged (1): Francis I of France, named so once: left, as the names seen once are
      ...at('Francis', null, 'c30-p110'),
      // Lewis → Q8058 (1): Louis XI
      ...at('Lewis', 'Q8058', 'c34-n42'),
      // Scythia → Q1196595 (4): the Roman province at the mouth of the Danube
      ...at('Scythia', 'Q1196595', 'c33-n13', 'c35-p05', 'c35-p89#1', 'c35-p89#2'),
      // Dacia → untagged (1): the diocese of Dacia, named so once: left, as the names seen once are
      ...at('Dacia', null, 'c29-p01'),
      // Arcadia → Q12898802 (1): the country of the Peloponnesus; the other is a sister of Theodosius II
      ...at('Arcadia', 'Q12898802', 'c30-p18'),
      // Marlborough → Q153803 (1): the duke
      ...at('Marlborough', 'Q153803', 'c36-n46'),
      // Roderic → untagged (1): Rodericus Toletanus, named so once: left, as the names seen once are
      ...at('Roderic', null, 'c31-n177'),
      // Roderic → untagged (1): the last king of the Goths, named so once: left, as the names seen once are
      ...at('Roderic', null, 'c38-p160'),
      // Eusebius → untagged (3): the bishop who left Nicomedia, the eunuch and the Scholasticus
      ...at('Eusebius', null, 'c31-p102#1', 'c31-p102#2', 'c32-n46'),
      // Flaccilla → untagged (1): the daughter of Arcadius
      ...at('Flaccilla', null, 'c32-n86'),
      // Faelix → untagged (1): the Latin adverb
      ...at('Faelix', null, 'c27-n65'),
      // Marcellus → untagged (1): the conqueror of Syracuse
      ...at('Marcellus', null, 'c31-p42'),
      // Anastasius → untagged (1): Pope Anastasius II, named so once: left, as the names seen once are
      ...at('Anastasius', null, 'c38-n41'),
      // Vesta → untagged (1): the title of a treatise by Lipsius
      ...at('Vesta', null, 'c28-n06'),
      // Gregor → Q42827 (2): Gregory the Great
      ...at('Gregor', 'Q42827', 'c37-n154', 'c37-n166'),
      // Caesar → untagged (4): the Imperial title
      ...at('Caesar', null, 'c27-p77', 'c32-p01', 'c32-p71', 'c33-p06'),
      // Marius → Q689903 (2): Marius, bishop of Avenche
      ...at('Marius', 'Q689903', 'c38-n57', 'c38-n73'),
      // Burgundy → untagged (9): the later county and duchy, the king of the Teutonic romance, and the Merovingian kingdom
      ...at('Burgundy', null, 'c31-p211', 'c34-p75', 'c38-n28', 'c38-n51', 'c38-n125', 'c38-n143', 'c38-p145', 'c38-p153#1', 'c38-p153#2'),
      // Notitia → untagged (3): the Notitia of the City, of Hungary and of Gaul
      ...at('Notitia', null, 'c28-n13', 'c34-n04', 'c38-n185'),
      // Chalons → Q203645 (1): Chalon on the Saone
      ...at('Chalons', 'Q203645', 'c27-n18'),
      // Servius → Q192998 (2): king Servius Tullius
      ...at('Servius', 'Q192998', 'c31-n88#1', 'c31-n88#2'),
      // Libya → untagged (1): the province that sends troops with Egypt and Thebais
      ...at('Libya', null, 'c36-p106'),
      // Greece → Q11772 (7): ancient Greece, its fables, gods, heroes and writers; elsewhere the country of Alaric’s day and after, left untagged
      ...at('Greece', 'Q11772', 'c29-p69', 'c30-p07#3', 'c30-p65', 'c37-n147', 'c38-n32', 'c38-n94', 'c38-p236'),
      // Po → Q643 (12): the river of Italy, at every place
      ...at('Po', 'Q643', 'c30-p42#1', 'c30-p42#2', 'c30-n44', 'c30-p57', 'c30-p72#1', 'c30-p72#2', 'c30-p86', 'c31-p05', 'c31-p188', 'c33-p04', 'c35-p62', 'c35-p69'),
      // Seleucia → untagged (1): Seleucia in Pieria and the Seleucia of the synod, not Seleucia on the Tigris: each named so once
      ...at('Seleucia', null, 'c27-n111'),
      // Luke → Q128538 (2): the evangelist himself (his relics, the picture he painted), not his Gospel
      ...at('Luke', 'Q128538', 'c28-p84', 'c32-p91'),
      // Gennadius → untagged (1): the patriarch of Constantinople, named so once; the other is Gennadius of Marseilles
      ...at('Gennadius', null, 'c37-n142'),
      // Theophrastus → untagged (1): the title of the dialogue of Aeneas of Gaza
      ...at('Theophrastus', null, 'c37-n153'),
      // Aeneas → Q137152 (1): "Aeneas Gazaeus", Aeneas of Gaza
      ...at('Aeneas', 'Q137152', 'c37-n153'),
      // Oxford → untagged (1): the place of printing
      ...at('Oxford', null, 'c38-n194'),
      // Ptolemy → untagged (2): the groom of the Imperial stables, not the geographer
      ...at('Ptolemy', null, 'c32-n08#1', 'c32-n08#2'),
      // Don → untagged (2): Don Quixote and Don (Dom) Bouquet, not the river
      ...at('Don', null, 'c28-n37', 'c38-n27'),
      // Cyprian → untagged (1): the Cyprian grove, the grove of Cyprus
      ...at('Cyprian', null, 'c29-p69'),
      // Byzantium → untagged (1): Ducange's "Familiae Byzantinae"
      ...at('Byzantium', null, 'c31-n91'),
      // Ionia → untagged (1): the miscellany ascribed to Eudocia
      ...at('Ionia', null, 'c32-n93'),
      // Salisbury → untagged (1): John of Salisbury, named so once
      ...at('Salisbury', null, 'c38-n125'),
      // Decius → untagged (1): a tragedy, not the emperor
      ...at('Decius', null, 'c31-n75'),
      // Brutus → untagged (1): a tragedy, not the man
      ...at('Brutus', null, 'c31-n75'),
      // Lucian → Q11933557 (3): Lucian, the presbyter of Caphargamala who found the relics of Stephen
      ...at('Lucian', 'Q11933557', 'c28-p96#1', 'c28-p96#2', 'c28-n97'),
      // Lucian → untagged (3): the son of the præfect Florentius, count of the East: no item found
      ...at('Lucian', null, 'c29-p12#1', 'c29-p12#2', 'c29-p12#3'),
      // Appian way → Q189417 (2): the Appian Way, not Appian the historian
      ...at('Appian way', 'Q189417', 'c31-n46', 'c31-p146'),
      // Hadrian → untagged (5): the Egyptian præfect whom Claudian offended (no item), Hadrian Reland and Hadrian de Valois: not the emperor
      ...at('Hadrian', null, 'c30-p145#1', 'c30-p145#2', 'c30-p145#3', 'c30-p145#4', 'c30-n148'),
      // Valois → Q2825298 (2): Adrien (Hadrian) de Valois, of the Notitia Galliarum; his brother Henri is the editor of Ammianus
      ...at('Valois', 'Q2825298', 'c31-n222', 'c38-n142'),
      // Valesius → Q2825298 (2): Adrien (Hadrian) de Valois, of the Notitia Galliarum
      ...at('Valesius', 'Q2825298', 'c31-n223', 'c35-n18'),
      // Vales → Q2825298 (5): Adrien (Hadrian) de Valois, "Vales. Notit. Gall."
      ...at('Vales', 'Q2825298', 'c31-n223', 'c35-n29', 'c35-n31', 'c35-n53', 'c35-n54'),
      // Martin → untagged (2): M. St. Martin, Saint-Martin the orientalist, whose item is first dated after the book
      ...at('Martin', null, 'c37-n94#1', 'c37-n94#2'),
      // Rufin → Q365835 (2): Rufinus of Aquileia, in the Vitae Patrum
      ...at('Rufin', 'Q365835', 'c37-n18', 'c37-n19'),
      // Severus → untagged (1): Severus, bishop of Minorca, named so once
      ...at('Severus', null, 'c28-n105'),
      // Sulpicius → untagged (1): Sulpicius Alexander, the historian, named so once
      ...at('Sulpicius', null, 'c27-n136'),
      // Christ → untagged (1): J. Christ. Zahn, an editor of Ulphilas
      ...at('Christ', null, 'c37-n95'),
      // Honoria → untagged (1): Dryden's tale of Theodore and Honoria
      ...at('Honoria', null, 'c30-n75'),
      // Gratian → Q255143 (3): Gratian, the second usurper in Britain in 407
      ...at('Gratian', 'Q255143', 'c30-p116#1', 'c30-p116#2', 'c30-p116#3'),
      // Procopius → Q316284 (1): the usurper Procopius of 365
      ...at('Procopius', 'Q316284', 'c36-p91#1'),
      // Procopius → untagged (3): the father of the emperor Anthemius, and the son-in-law of Valens who sat in judgment on Timasius
      ...at('Procopius', null, 'c36-p91#2', 'c32-p11#1', 'c32-p11#2'),
      // Pliny → Q168707 (6): Pliny the Younger: his augurate, Panegyric and Epistles
      ...at('Pliny', 'Q168707', 'c28-n07', 'c28-n11', 'c28-n19', 'c31-n48', 'c31-n76', 'c36-n21'),
      // Gregory → Q44011 (19): Gregory of Nazianzus, as in volume II
      ...at('Gregory', 'Q44011', 'c27-p31#1', 'c27-p31#2', 'c27-p31#3', 'c27-p31#4', 'c27-p31#6', 'c27-p31#7', 'c27-n36#2', 'c27-n37#1', 'c27-n39', 'c27-n41', 'c27-n43', 'c27-p45#1', 'c27-p45#2', 'c27-n51#2', 'c27-p55#2', 'c27-p55#3', 'c27-p55#4', 'c27-n56', 'c29-n38'),
      // Asia → Q210718 (1): the proconsul of Asia, the Roman province, as in volume II
      ...at('Asia', 'Q210718', 'c32-p11'),
      // Britain → untagged (1): "the Lesser Britain", Bretagne
      ...at('Britain', null, 'c38-p182'),
      // Britannia → untagged (5): Camden's Britannia, the book, and Britannia Cismarina, Bretagne
      ...at('Britannia', null, 'c27-n68', 'c37-n27', 'c38-n181', 'c38-n193', 'c38-n185'),
      // Campania → untagged (1): Champagne in its Latin name
      ...at('Campania', null, 'c35-n54'),
      // Greaves → Q381336 (3): John Greaves, of the Pyramidographia and the Miscellaneous Works
      ...at('Greaves', 'Q381336', 'c28-n63', 'c36-n55', 'c37-n13'),
      // Amphilochius → Q474872 (1): Amphilochius, bishop of Iconium
      ...at('Amphilochius', 'Q474872', 'c27-n29'),
      // Augustus → untagged (7): the Imperial title
      ...at('Augustus', null, 'c32-p01', 'c32-p71', 'c38-p72', 'c36-n72', 'c36-n74', 'c36-n107', 'c36-n146'),
      // Jure Belli et Pacis → Q2547202 (2): Grotius, De Jure Belli et Pacis
      ...at('Jure Belli et Pacis', 'Q2547202', 'c33-n07', 'c38-n127'),
      // Excidio Britanniae → Q604203 (2): Gildas, De Excidio Britanniae
      ...at('Excidio Britanniae', 'Q604203', 'c38-n167', 'c38-n178'),
      // Vossius → Q3112766 (1): Isaac Vossius, of the Observationes Variae on the greatness of Rome; Gerard Vossius is his father
      ...at('Vossius', 'Q3112766', 'c31-n82'),
      // Institut → Q140462507 (6): Cassian's Institutes; elsewhere Lactantius's
      ...at('Institut', 'Q140462507', 'c37-n45', 'c37-n48', 'c37-n55', 'c37-n61', 'c37-n63', 'c37-n75'),
      // Institutes → Q140462507 (1): Cassian's Institutes
      ...at('Institutes', 'Q140462507', 'c37-n40'),
      // Second pass (December 2026): every name another volume of the history links and this one left untagged was
      // read again in its sentence, and each phrase that names an event with an item of its own is the event's,
      // whole. What follows stands over the lines above.
      // Countries, cities, rivers, peoples' lands and works named plainly
      'Western empire': 'Q42834', 'Eastern empire': 'Q12544', Syria: 'Q13415123', Capitol: 'Q34925',
      Eutrop: 'Q371999', India: 'Q60140', Hindostan: 'Q60140', Nice: 'Q739037', Innocent: 'Q134694', Shaw: 'Q3525561',
      Calabria: 'Q1458', Lindenbrogius: 'Q20980257', Leyden: 'Q43631', Edessa: 'Q1190403', Apollo: 'Q37340',
      Venus: 'Q47652', Puteoli: 'Q72425', Amasia: 'Q170532', 'New Testament': 'Q18813', 'Old Testament': 'Q19786',
      Messina: 'Q13666', Lipari: 'Q496389', ...at('Cyprus', 'Q2967757', 'c32-p31#2', 'c32-p64'), Amida: 'Q83387',
      Maracci: 'Q780362', Guilliman: 'Q1447018', Noris: 'Q3054644', Nepotian: 'Q3947713', Acacius: 'Q2176275',
      Mellobaudes: 'Q982667', Damasus: 'Q130997', Eunomius: 'Q452225', 'Mother of God': 'Q345', 'Virgin Mary': 'Q345',
      ...at('Virgin', 'Q345', 'c32-p91'), Shakspeare: 'Q692', Tyana: 'Q1423615', Isauria: 'Q914218',
      Castille: 'Q217196', Magnentius: 'Q212876', Morel: 'Q1479401', Dodona: 'Q382317', Abulfeda: 'Q311462',
      Michaelis: 'Q68133', Indus: 'Q7348', ...at('St. John', 'Q44015', 'c27-n153'), Lateran: 'Q848394',
      Reiske: 'Q68112', Sinope: 'Q599416', Pergamus: 'Q18986', Cleopatra: 'Q635', 'Isidore of Pelusium': 'Q713530',
      Aeschines: 'Q317089', Freret: 'Q320870', Liban: 'Q263892', Heyne: 'Q63182', Patrae: 'Q133123',
      Achaia: 'Q204772', Smyrna: 'Q35997', Polycarp: 'Q192371', Sion: 'Q332444', Arnobius: 'Q342416',
      'Divine Legation': 'Q7730424', ...at('Basil', 'Q78', 'c29-p21'), Pisa: 'Q13375', Cadmus: 'Q27613',
      Provence: 'Q101081', ...at('Thebes', 'Q11225429', 'c30-p07'), 'Aegean Sea': 'Q34575', Aegean: 'Q34575',
      Eleusis: 'Q204905', Pausanias: 'Q192931', Odyss: 'Q35160', Lycurgus: 'Q211326', Helots: 'Q462484',
      Edinburgh: 'Q23436', Adige: 'Q13696', Philippi: 'Q379652', 'Milvian bridge': 'Q1127325', Dryden: 'Q213355',
      Selinga: 'Q75745', 'River Irtish': 'Q128102', Sarmatia: 'Q2528503', Ticinum: 'Q6259', Dyrrachium: 'Q83285',
      Strasburgh: 'Q6602', Boulogne: 'Q81997', Orpheus: 'Q174353', Tarsus: 'Q134287', Berytus: 'Q3820',
      Statius: 'Q243203', Cremona: 'Q6231', Narni: 'Q10866', Baskerville: 'Q455265', Propertius: 'Q8827',
      Gruter: 'Q64263', Maxentius: 'Q182070', 'Pope Nicholas V': 'Q134588', Columella: 'Q318317', Gesner: 'Q574402',
      Spoleto: 'Q20571', Dion: 'Q185223', 'Camillo Pellegrino': 'Q3651563', 'Dr. Hyde': 'Q641882', Orontes: 'Q188871',
      Dacier: 'Q518173', Reitz: 'Q1684999', Aventine: 'Q194103', Malabar: 'Q1534252', Genesis: 'Q9184',
      Reimar: 'Q706888', Nolli: 'Q2525097', Sybaris: 'Q220583', Athenaeus: 'Q294923', Deipnosophist: 'Q1244416',
      Casaubon: 'Q436002', Caligula: 'Q1409', Rhegium: 'Q8471', Gades: 'Q15682', Cadiz: 'Q15682', Elmacin: 'Q1243803',
      Cardonne: 'Q3022657', Picenum: 'Q510990', Corduba: 'Q5818', Cordova: 'Q5818', Huet: 'Q568497',
      'Richard of Cirencester': 'Q2068762', Phalaris: 'Q452265', Tribonian: 'Q310628', Ajax: 'Q172725',
      Gothofred: 'Q910926', Thyatira: 'Q1135603', Gallipoli: 'Q216907', Cyzicus: 'Q615449',
      ...at('Taurus', 'Q172556', 'c32-p64#2'), Nestorius: 'Q185073', 'Arabian Nights': 'Q8258', Susa: 'Q180773',
      Nisibis: 'Q1553052', Artaxerxes: 'Q371319', Artaxata: 'Q706215', Persarmenia: 'Q2571688', Arzeroum: 'Q122803',
      Amalasuntha: 'Q371670', Hermanric: 'Q28987', 'Histoire Naturelle': 'Q3138032', Optatus: 'Q261992',
      'Optatus Milevitanus': 'Q261992', Locke: 'Q9353', 'Leo African': 'Q332790', Ramusio: 'Q1378950',
      Marmol: 'Q3074895', Calvin: 'Q37577', Getulia: 'Q10289365', Eutychius: 'Q1378989', Bollandists: 'Q670974',
      Renaudot: 'Q710804', Schlozer: 'Q61318', Noah: 'Q81422', Abulpharag: 'Q380295', Abulghazi: 'Q336146',
      Walamir: 'Q558533', 'Lake Maeotis': 'Q35000', Heraclea: 'Q11815679', Chansi: 'Q46913', Delhi: 'Q1353',
      Timour: 'Q8462', Ispahan: 'Q42053', Bagdad: 'Q1530', Belgrade: 'Q3711', Anchialus: 'Q407372',
      Tibiscus: 'Q134350', Rubruquis: 'Q316083', Leipsic: 'Q2079', Thule: 'Q671008',
      'Nicephorus Callistus': 'Q939953', Artois: 'Q159987', Maroboduus: 'Q165144', Auxerre: 'Q167600',
      'Lake of Constance': 'Q4127', ...at('Champagne', 'Q546266', 'c35-n54', 'c35-n58'), Comum: 'Q1308',
      Liutprand: 'Q317911', Friuli: 'Q160570', Grado: 'Q53130', Amelot: 'Q2667383', Palermo: 'Q2656', Titus: 'Q1421',
      'Liber Pontificalis': 'Q309061', Nismes: 'Q42807', Petrarch: 'Q1401', Petrarque: 'Q1401', Saragossa: 'Q10305',
      'St. Angelo': 'Q486382', Verina: 'Q258150', Baiae: 'Q290097', Tusculum: 'Q754314', Cuspinian: 'Q688647',
      'La Mothe': 'Q1451251', Flanders: 'Q157070', 'St. Sabas': 'Q316440', Tentyra: 'Q29019', Hebrides: 'Q123377',
      'Neo-Caesarea': 'Q513980', Buchanan: 'Q715169', ...at('Abyssinia', 'Q139377', 'c37-n84'),
      ...at('Arabia', 'Q31945', 'c37-p89'), Fritigern: 'Q159712', Athanaric: 'Q312598', Kuster: 'Q3266090',
      Mosheim: 'Q65260', Winchester: 'Q172157', Beda: 'Q154938', Gelimer: 'Q294777', Utica: 'Q166523',
      Adrumetum: 'Q180717', Menander: 'Q118992', Canterbury: 'Q29303', Mattaire: 'Q1478736', Rotharis: 'Q312621',
      Solon: 'Q133337', Liege: 'Q3992', Alsace: 'Q1142', Lorraine: 'Q155019', Bohemia: 'Q39193',
      ...at('Constance', 'Q3834', 'c38-n28'), Lausanne: 'Q807', Avignon: 'Q6397', Pandects: 'Q838526',
      Franconia: 'Q150907', Halle: 'Q2814', Eginhard: 'Q154526', ...at('Lothaire I', 'Q150735', 'c38-n91'),
      ...at('Lothaire', 'Q150735', 'c38-n91#2'), 'Aix-la-Chapelle': 'Q1017', Algiers: 'Q3561', Rouen: 'Q30974',
      Bonamy: 'Q1440354', Carlovingian: 'Q133602', Witiza: 'Q350672', Wotton: 'Q3404845', Weser: 'Q1650',
      Gloucester: 'Q170497', Exeter: 'Q134672', Aeneid: 'Q60220', Macpherson: 'Q312562', 'Dr. Johnson': 'Q183266',
      Elizabeth: 'Q7207', 'Queen Elizabeth': 'Q7207', Polyb: 'Q131169', Oxus: 'Q8493', America: 'Q828',
      ...at('Louis XIV', 'Q7742', 'c38-n237'), Newton: 'Q935', ...at('Mithridates', 'Q185126', 'c30-n59'),
      'St. Thomas': 'Q43669',
      // Vatican is the hill and its church; the manuscripts of the Vatican and the picture of Raphael are left
      ...at('Vatican', 'Q1053000', 'c28-p20', 'c28-p84', 'c31-n25', 'c31-p122#1', 'c31-p122#2', 'c31-p125#1', 'c31-p125#2', 'c36-p138', 'c36-n139', 'c37-p20', 'c37-p161'),
      // Greece is ancient Greece here too; elsewhere the country of Alaric's day
      ...at('Greece', 'Q11772', 'c31-p08', 'c30-n08', 'c35-n74'),
      // Dacia is the old country beyond the Danube, where the Goths and the Gepidae lived
      ...at('Dacia', 'Q173082', 'c35-p89', 'c37-p91'),
      // Venetia is the Roman region, not the city of the lagoons
      ...at('Venetia', 'Q649505', 'c27-p89', 'c30-p29', 'c31-p99', 'c35-p69', 'c36-p79'),
      // Laodicea is Laodicea on the sea-coast
      ...at('Laodicea', 'Q11931162', 'c27-p107', 'c27-n111'), ...at('Caesarea', 'Q10439273', 'c27-p31', 'c37-p20'),
      ...at('Caesarea', 'Q1309531', 'c37-p149'), ...at('Code', 'Q4300', 'c28-n31', 'c30-n140'),
      ...at('Marcellin', 'Q653919', 'c27-n32', 'c32-n86', 'c37-n154'),
      ...at('Marcellin', 'Q172198', 'c31-n25', 'c34-n12'), ...at('Sapor', 'Q234860', 'c32-p101'),
      ...at('wall of Antoninus', 'Q210957', 'c30-p121', 'c31-p188', 'c38-p182'),
      ...at('Arsaces', 'Q315913', 'c32-p101#1', 'c32-p101#4', 'c32-n108'),
      ...at('Arsaces', 'Q2636025', 'c32-p101#2', 'c32-p101#3'), ...at('Chosroes', 'Q2388558', 'c32-n105', 'c32-n106'),
      // Jovius is the præfect of Italy in 409
      ...at('Jovius', 'Q3768543', 'c31-p102#1', 'c31-p102#2', 'c31-p102#3', 'c31-p102#4', 'c31-p102#5', 'c31-p112#1', 'c31-p112#2', 'c31-n114', 'c31-p115'),
      // Maria is the daughter of Stilicho and wife of Honorius; the Maria of Carthage is left
      ...at('Maria', 'Q1291385', 'c29-p69#1', 'c29-p69#2', 'c30-p135#1', 'c30-p135#2'),
      ...at('Heraclius', 'Q3656010', 'c36-p106#1', 'c36-p106#2', 'c36-n108', 'c36-n109', 'c36-p111#1', 'c36-p111#2'),
      // Aurelian is the consul of 400; Ambrosius Aurelian the Briton
      ...at('Aurelian', 'Q1131436', 'c30-n31', 'c32-p31', 'c32-p37'),
      ...at('Ambrosius Aurelian', 'Q459606', 'c38-p186'),
      ...at('Flavian', 'Q1559544', 'c27-n53#1', 'c27-n53#2', 'c27-p107'),
      ...at('Paulinus', 'Q1690823', 'c27-p50#1', 'c27-p50#2'), ...at('Eusebius', 'Q321639', 'c27-n32'),
      ...at('Benedict', 'Q126711', 'c28-n87', 'c31-n109'), ...at('Benedict', 'Q44265', 'c37-n49', 'c37-n59'),
      ...at('Malchus', 'Q3079733', 'c37-n22', 'c37-n41'), ...at('Helena', 'Q170164', 'c32-p91'),
      ...at('Areobindus', 'Q3622185', 'c32-p98'), ...at('Symmachus', 'Q160935', 'c36-n174'),
      ...at('Henry IV', 'Q936976', 'c38-p42'), ...at('Lewis', 'Q346', 'c38-n104'),
      ...at('Antony', 'Q170547', 'c37-n86'), ...at('Hadrian Valesius', 'Q2825298', 'c38-n185'),
      ...at('Hadrian de Valois', 'Q2825298', 'c38-n43'), ...at('Julius Firmicus Maternus', null, 'c28-n02'),
      // The events
      ...at('victory of Colmar', 'Q767605', 'c27-p01'),
      ...at('Gothic war', 'Q1366196', 'c27-p21', 'c27-p107', 'c27-p115'), 'council of Nice': 'Q133331',
      ...at('council of Constantinople', 'Q179826', 'c27-p50', 'c27-p55', 'c27-p59'),
      ...at('first general council of Constantinople', 'Q179826', 'c27-n52'), 'Nicene synod': 'Q133331',
      'massacre of Thessalonica': 'Q1155064', ...at('massacre of the people of Thessalonica', 'Q1155064', 'c27-p104'),
      ...at('defeat of Eugenius', 'Q836944', 'c27-p157', 'c28-n23', 'c28-p70'),
      ...at('Alexandrian war', 'Q9377266', 'c28-n49'), ...at('African rebellion', 'Q1891307', 'c29-n45'),
      ...at('African war', 'Q1891307', 'c29-p48', 'c29-p52'), ...at('Moorish war', 'Q1891307', 'c29-n53'),
      ...at('Gildonic war', 'Q1891307', 'c29-n58'), ...at('Getic war', 'Q3625654', 'c30-n30', 'c30-n60'),
      ...at('Gothic war', 'Q3625654', 'c30-n41', 'c30-n87', 'c30-p116'),
      ...at('battle of Polentia', 'Q762717', 'c30-n31'),
      ...at('victory of Pollentia', 'Q762717', 'c30-n55', 'c30-p57', 'c30-p65'),
      ...at('defeat of Pollentia', 'Q762717', 'c30-p57'), ...at('siege of Florence', 'Q7510002', 'c30-p86'),
      ...at('defeat of Radagaisus', 'Q444590', 'c30-p94', 'c30-p103'),
      ...at('passage of the Suevi, the Vandals, the Alani, and the Burgundians', 'Q684915', 'c30-p107'),
      'fall of the Western empire': 'Q608613', ...at('fall of the Roman empire', 'Q608613', 'c30-p77'),
      ...at('Fall Of The Roman Empire In The West', 'Q608613', 'c38-p219'),
      ...at('siege of Capua', 'Q20107791', 'c31-p08'), ...at('Punic war', 'Q6271', 'c31-p08', 'c36-p161'),
      ...at('second Punic war', 'Q6271', 'c31-n11', 'c35-n74'), ...at('first Punic war', 'Q6286', 'c36-p59'),
      ...at('Punic wars', 'Q124988', 'c32-n42'), ...at('Illyrian war', 'Q1647381', 'c31-p17'),
      ...at('battle of Actium', 'Q160387', 'c31-n16'), ...at('field of Cannae', 'Q179591', 'c36-p11'),
      ...at('conquest of Syracuse', 'Q533090', 'c31-p42'),
      ...at('sack of Rome', 'Q1463845', 'c31-n120', 'c31-p125', 'c31-n127#1', 'c31-n127#2', 'c31-n174'),
      ...at('sack of Rome by the Goths', 'Q1463845', 'c31-p195'),
      ...at('siege and sack of Rome', 'Q1463845', 'c31-n140'), ...at('massacre of Rome', 'Q1463845', 'c31-p134'),
      ...at('last siege of Rome', 'Q1463845', 'c31-n169', 'c31-p182'), ...at('siege of Rome', 'Q1463845', 'c31-p192'),
      ...at('sack of Rome by the Vandals', 'Q1463832', 'c36-n17'),
      ...at('taking of Rome by the Gauls', 'Q3460799', 'c31-n143'),
      ...at('conquest of Mexico', 'Q828435', 'c31-p142'), ...at('sieges of Jerusalem', 'Q844886', 'c31-n92'),
      ...at('Paris', 'Q3485984', 'c31-n92'),
      ...at('siege of Arles', 'Q3486069', 'c31-p190#1', 'c31-p190#2', 'c31-p192'),
      ...at('siege within the walls of Arles', 'Q3486069', 'c31-p188'),
      ...at('siege of Arles', 'Q3485818', 'c38-p67'), ...at('council of Rimini', 'Q1258394', 'c31-n240'),
      ...at('synods of Rimini', 'Q1258394', 'c37-n118'), ...at('Seleucia', 'Q5176499', 'c37-n118'),
      ...at('taking of Constantinople by the Turks', 'Q160077', 'c32-p01'),
      ...at('golden bull', 'Q567601', 'c32-n22'), 'synod of the Oak': 'Q1260419', 'council of Chalcedon': 'Q170531',
      ...at('council of Ephesus', 'Q184332', 'c33-n35'), ...at('councils of Ephesus', 'Q184332', 'c37-p175'),
      ...at('Chalcedon', 'Q170531', 'c37-p175'), ...at('Persian war', 'Q2407716', 'c32-p98', 'c32-n100'),
      ...at('conquest of Africa', 'Q11789247', 'c33-p24', 'c33-p46'),
      ...at('conquest of Africa by the Vandals', 'Q11789247', 'c33-p59'),
      ...at('reduction of Carthage', 'Q30742713', 'c33-p46'), ...at('sack of Carthage', 'Q30742713', 'c33-p57'),
      ...at('ruin of Carthage', 'Q30742713', 'c33-p57'), ...at('siege of Hippo', 'Q7510087', 'c33-p43'),
      ...at('persecution of Decius', 'Q2590336', 'c33-n61'),
      ...at('persecution of Diocletian', 'Q1265674', 'c36-n40'), ...at('treaty of Margus', 'Q25475270', 'c34-p26'),
      ...at('battle of Chalons', 'Q139808', 'c35-p56'),
      ...at('defeat of Attila', 'Q139808', 'c33-p11', 'c35-n58', 'c35-p59'),
      ...at('siege of the Aquileia', 'Q7396805', 'c35-p62'), ...at('siege of Aquileia', 'Q7396805', 'c35-n64'),
      ...at('destruction of Aquileia', 'Q7396805', 'c35-n65'),
      ...at('victory of Marius over the Cimbri', 'Q846491', 'c35-n74'),
      ...at('battle of Netad', 'Q841211', 'c35-p89'), ...at('victory of the Goths', 'Q766072', 'c36-p30'),
      ...at('victory of Orleans', 'Q2457256', 'c36-p117'),
      ...at('African war', 'Q125739404', 'c36-p106#1', 'c36-p106#2', 'c36-n116'),
      ...at('Quinisext', 'Q862495', 'c37-n68'), ...at('seventh general council', 'Q187201', 'c37-n68'),
      ...at('council of Toledo', 'Q1236473', 'c37-p161'), ...at('eighth council of Toledo', 'Q3139346', 'c37-n165'),
      ...at('schism of the Greek and Latin churches', 'Q51648', 'c37-p161'),
      ...at('schism of the Greeks and Latins', 'Q51648', 'c38-p227'),
      ...at('defeat of Syagrius', 'Q39154', 'c38-p17'), ...at('victory of Clovis', 'Q264737', 'c38-p26'),
      ...at('defeat of the Alemanni', 'Q264737', 'c38-n30'), ...at('battle of Tolbiac', 'Q264737', 'c38-p31'),
      ...at('victory of Tolbiac', 'Q264737', 'c38-p31'),
      ...at('battle of Poitiers', 'Q851504', 'c38-p67', 'c38-p131'), ...at('defeat of Alaric', 'Q851504', 'c38-n66'),
      ...at('defeat of Ariovistus', 'Q1267513', 'c38-p109'), ...at('siege of Gergovia', 'Q280868', 'c38-n132'),
      ...at('siege of Turin', 'Q693282', 'c38-n237'), ...at('battle of Mount Badon', 'Q595320', 'c38-p180'),
      ...at('Olympic games', 'Q188468', 'c30-n20'), ...at('field of Mars', 'Q242839', 'c35-p96', 'c36-p59'),
      ...at('Gothic war', null, 'c32-n46', 'c38-p58', 'c38-n71', 'c38-p72'), ...at('African war', null, 'c35-p16'),
      Varus: null, ...at('Gregory', 'Q3118517', 'c38-p139#1', 'c38-p139#2', 'c38-n141#1'),
    },
  }),
  gibbon(4, {
    gutenberg: 734, first: 39, count: 10, written: 1787, published: 1788, appeared: '1788',
    // From Zeno and Theodoric (474) through Justinian to Chapter XLVIII's survey of the Greek emperors to 1204.
    era: [474, 1204],
    // Its contents list is set flush left like the text, so the text starts at the second heading of the chapter's
    // first part (the contents list has the first).
    start: { line: /^Chapter XXXIX: Gothic Kingdom Of Italy\.—Part I\.$/, nth: 2 },
    fix: [
      // Chapter XLIV opens on Milman's note on his sources, which the file runs on into Gibbon's first paragraph.
      ['distinguished by the letter W.—M. The vain titles of the', 'distinguished by the letter W.—M.\n\n      The vain titles of the'],
      // Chapter XLVI's long title, in the contents and at the chapter: "Revolutions of Persia after the death of
      // Chosroes or Nushirvan".
      ['Revolutions On Persia', 'Revolutions Of Persia', 2], ['Chosroes On Nushirvan', 'Chosroes Or Nushirvan', 2],
    ],
    // Chapter XLIV's notes on the Roman law are Warnkönig's ("W." there), two of them Hugo's, which Milman translated.
    editors: [
      { name: 'L. A. Warnkönig', died: 1866, role: 'notes to chapter XLIV, from the French translation of the chapter (Liège, 1821), translated by Milman' },
      { name: 'Gustav Hugo', died: 1844, role: 'two notes to chapter XLIV, through Warnkönig’s, translated by Milman' },
    ],
    carries: 'and in Chapter XLIV those of L. A. Warnkönig (died 1866), from the French translation of that chapter (Liège, 1821), two '
      + 'of them Gustav Hugo’s (died 1844)',
    // The volume's own cast (step 7, 15 December 2026; bibliotheca/data/cast/decline-and-fall-4.json) feeds the men,
    // places and works its sentences settle. The strings below are the book's alone. A bare imperial name goes to the
    // emperor who bears it most often here (Justin II, Justinian I, Constantine the Great, Basil I, Romanus II,
    // Nicephorus Phocas, Manuel I, Andronicus I, Chosroes II), and the others of the name are decided place by place
    // below it: the last chapter tells sixty emperors from Heraclius to 1204. The men the book calls only by a name
    // that is another's (Justin I, Justinian II, Leo I, IV and VI, Constantine III and IX, Michael I and IV, the
    // Theodoras and Eudocias, the patriarchs and the authors of the notes) are brought in by the cast's "placed"
    // overrides and have their places here; a man with no item the search offers (the eunuch Solomon, Longinus the
    // exarch, the father-in-law of Maurice's son), and one told of in a single place, is left untagged there. Epirus
    // is the ancient country. Judea is the Roman one. Rome is the city, from the Goths to the popes, and Ancient Rome
    // where the text looks back on the Republic and the emperors or means the empire; Italy is the peninsula; Egypt,
    // Syria, Cyprus and Armenia are the countries of the sixth century, and the Egypt of its own kings, of the
    // Ptolemies or of the Arabs is decided by places. Athens is the commonwealth only in the places that speak of it.
    // Abyssinia and Aethiopia are the kingdom of Aksum under Justinian and the Ethiopian empire under the Portuguese.
    // The Jacobites are the church of Jacob Baradaeus, never the Stuarts' party. The Code, the Pandects, the
    // Institutes and the Novels are Justinian's unless the place says another's. "G." is Guizot's and "M." Milman's
    // signature to a note, "W." Warnkönig's.
    // "Seneca (Excerpt. Controvers. v 4)" is Seneca the Elder, whom the lake lacks; the "Rome and Russia" of Manuel's
    // embassies is the twelfth century's Rus'; "The Persian Wars and Edifices" (c40-n168) are Procopius's books; and
    // "the Porphyry of Egypt" is the stone (the shared block).
    decisions: {
      ...at('Alcoran', 'Q428', 'c42-n71'), // held here: volume V's cast feeds the name since 16 December 2026
      'Abbe Renaudot': 'Q710804', Acacius: 'Q415483', Agnellus: 'Q662424', Albano: 'Q191115', Albinus: 'Q2695924',
      Alciat: 'Q464471', Alexander: 'Q8409', 'Alexander Severus': 'Q1769', Alexius: 'Q41600', Alvarez: 'Q1344575',
      Amelot: 'Q2667383', America: 'Q828', Anastasius: 'Q173470', Anchialus: 'Q407372', Andrew: 'Q43399',
      Andronicus: 'Q41830', 'Anonym. Vales': 'Q432263', 'Anonym. Valesian': 'Q432263', Anthology: 'Q8934183',
      Antonina: 'Q291932', Arethas: 'Q643275', Ariadne: 'Q291756', Arsaces: 'Q315913', Artaban: 'Q1343102',
      Artabazus: 'Q4797308', Artaxerxes: 'Q371319', Asia: 'Q48', Assemanni: 'Q554853', Assyria: 'Q3627700',
      Athenaeum: 'Q294923', Augustin: 'Q8018', Aventine: 'Q194103', Bach: 'Q91884', Bacon: 'Q37388',
      Baharam: 'Q311283', Bahram: 'Q311283', Baian: 'Q45115', Basil: 'Q41592', Bayle: 'Q214816', Beaufort: 'Q2413971',
      Beausobre: 'Q608155', Bela: 'Q86978', Benjamin: 'Q1270733', Bentley: 'Q712899', Beothius: 'Q102851',
      Bernoulli: 'Q122392', Bessas: 'Q13629418', Boethius: 'Q102851', Bologna: 'Q1891', Brenckman: 'Q5716160',
      Brisson: 'Q955752', Brucker: 'Q72022', Bryennius: 'Q1246496', Buat: 'Q2091115', Bulla: 'Q1004205',
      Burgundy: 'Q530670', Butler: 'Q1617267', Buzurg: 'Q3780281', Caesarius: 'Q304832', Caius: 'Q313439',
      Caligula: 'Q1409', Camillus: 'Q294862', Capito: 'Q727589', Cassian: 'Q313795', Cassini: 'Q14279',
      Celestine: 'Q160922', Cellarius: 'Q62674', Chalcis: 'Q979091', Chardin: 'Q714834', Childebert: 'Q312606',
      Chosroes: 'Q212732', Christopher: 'Q2191351', Chrysostom: 'Q43706', Claudius: 'Q1411', Clovis: 'Q82339',
      Code: 'Q735763', 'Code of Theodosius': 'Q4300', Comum: 'Q1308', Constans: 'Q41613', Constantina: 'Q3695445',
      Corneille: 'Q747', Cosmas: 'Q355633', 'Council of Nice': 'Q133331', Crispus: 'Q1291394', Cyril: 'Q44079',
      Cyrus: 'Q8423', Dara: 'Q585145', Darius: 'Q102865', David: 'Q41370', Digest: 'Q838526', Diodor: 'Q171241',
      Diodorus: 'Q171241', Diomede: 'Q208256', Dionysius: 'Q26204', Dioscorus: 'Q467835', Dodwell: 'Q3132744',
      Donatus: 'Q20203291', Ducas: 'Q41660', Duker: 'Q1730302', Dupin: 'Q3261837', 'D’Anville': 'Q733907',
      'Eastern empire': 'Q12544', Egypt: 'Q202311', Epiphanius: 'Q655381', Epirus: 'Q565751', Ernesti: 'Q72076',
      Eudocia: 'Q232223', Eulogius: 'Q2358257', Euphemia: 'Q508645', Eustathius: 'Q453465', Eutychius: 'Q1378989',
      Evagrius: 'Q365678', Fabricius: 'Q61894', Ferrara: 'Q13362', Festus: 'Q302723', Flavian: 'Q509569',
      Fleury: 'Q929742', Foggini: 'Q3382673', 'Fragment. Vales': 'Q432263', Gagnier: 'Q13522418', Gaius: 'Q313439',
      Gaza: 'Q47492', Geddes: 'Q6830557', Gengiscan: 'Q720', Gesner: 'Q574402', Gibbon: 'Q161841',
      Godefroy: 'Q910926', Goguet: 'Q18714346', Grado: 'Q53130', Gravina: 'Q727363', Greg: 'Q42827',
      'Gregoire I': 'Q42827', Gregor: 'Q42827', 'Gregory Bar-Hebraeus': 'Q380295', 'Gregory I': 'Q42827',
      Griesbach: 'Q64902', Guignes: 'Q1708317', Hallam: 'Q1234977', Halley: 'Q47434', Hase: 'Q70329',
      Havercamp: 'Q3483509', Heineccius: 'Q65409', Heraclea: 'Q11815679', Heraclius: 'Q41852',
      Hermodorus: 'Q11925493', Hesychius: 'Q703544', Heyne: 'Q63182', Hierapolis: 'Q1400802', Hira: 'Q310799',
      Hobhouse: 'Q332595', Horat: 'Q6197', Hormouz: 'Q315902', Houssaye: 'Q2667383', Huet: 'Q568497', Hugo: 'Q67446',
      Hume: 'Q37160', Hyde: 'Q641882', Iberia: 'Q19083', India: 'Q60140', Institutes: 'Q1055599', Irene: 'Q206737',
      Isaac: 'Q41643', 'Isaac Newton': 'Q935', Isidor: 'Q166876', Issus: 'Q1360503', Italy: 'Q145694',
      Jablonski: 'Q110313', Jacobite: 'Q210540', Jacobites: 'Q210540', John: 'Q372668', 'John of Antioch': 'Q1284149',
      'John of Cappadocia': 'Q549818', Jones: 'Q273969', Jortin: 'Q6242092', Jove: 'Q4649', Judas: 'Q81018',
      Judea: 'Q1003997', Julian: 'Q33941', Justin: 'Q183813', Justinian: 'Q41866', Kalila: 'Q12064127',
      Klaproth: 'Q77068', Kuster: 'Q3266090', 'La Mothe': 'Q1451251', Laert: 'Q59138', 'Le Beau': 'Q2959595',
      'Le Clerc': 'Q116022', Leontius: 'Q44386', Leyden: 'Q43631', Liberatus: 'Q3114842', Liberius: 'Q1384848',
      Lothaire: 'Q141634212', Ludolph: 'Q66475', Ludolphus: 'Q66475', Lydus: 'Q1389145', Macarius: 'Q3011919',
      Macedonius: 'Q1273634', Macrinus: 'Q1752', Maffei: 'Q1587432', Mahomet: 'Q9458', Mai: 'Q304825',
      Malcolm: 'Q1700959', Manso: 'Q110090', Manuel: 'Q41610', 'Manuel Comnenus': 'Q41610', Marcellin: 'Q653919',
      Marcellinus: 'Q653919', Marcian: 'Q178004', Marcus: 'Q1430', 'Marcus Antoninus': 'Q1430', Mariana: 'Q939889',
      Marinus: 'Q581833', Marius: 'Q177975', Marmol: 'Q3074895', Maron: 'Q365906', Marsham: 'Q7527919',
      Martina: 'Q269941', Mascou: 'Q120965', Mattaire: 'Q1478736', Maurice: 'Q181764', Mead: 'Q3888733',
      Mela: 'Q297515', Memnon: 'Q3305474', Menander: 'Q336070', Methone: 'Q998805', Michael: 'Q210564',
      Michaelis: 'Q68133', Milton: 'Q79759', Milvian: 'Q1127325', Modestinus: 'Q507663', Montfaucon: 'Q705306',
      'Mount Calvary': 'Q170516', Muratori: 'Q471529', Murena: 'Q708570', Nardini: 'Q3064854', Narses: 'Q294781',
      Negra: 'Q27174', Newton: 'Q935', Nicephorus: 'Q41625', 'Nicephorus Callistus': 'Q939953', Nicetas: 'Q3341222',
      Nocera: 'Q20491', Nolli: 'Q2525097', Novel: 'Q1058995', Novell: 'Q1058995', Novels: 'Q1058995', Numa: 'Q200031',
      Nushirwan: 'Q207381', Olearius: 'Q76363', Orestes: 'Q2556077', Ormia: 'Q179665', Oxford: 'Q34217',
      Pagi: 'Q4775521', Paul: 'Q9200', Paulus: 'Q248628', 'Paulus Silentiarius': 'Q518544', Pelagius: 'Q170303',
      Perieget: 'Q1226993', Perozes: 'Q310233', Petavius: 'Q1187608', Petra: 'Q1519037', Petronius: 'Q47180',
      Peyron: 'Q451744', Pharas: 'Q924253', Philoxenus: 'Q973954', Phocas: 'Q31556', Photius: 'Q243187',
      Plin: 'Q82778', Pocock: 'Q1748131', Pompon: 'Q297515', Pomponius: 'Q944631', 'Pope Leo': 'Q43954',
      Porphyry: 'Q203445', Priscus: 'Q1291394', Proclus: 'Q271809', Procopia: 'Q3657821', Procopius: 'Q186153',
      Pyrrhus: 'Q172353', Reimar: 'Q706888', Reitz: 'Q1684999', Renaudot: 'Q710804', Romagna: 'Q244482',
      Romanus: 'Q41847', Rome: 'Q220', Roque: 'Q3175511', Rosamond: 'Q260848', 'Rosenmüller': 'Q213941',
      Rousseau: 'Q6527', Rycaut: 'Q3372144', Sabas: 'Q316440', Sacy: 'Q507774', 'Saint Sophia': 'Q12506',
      'Sainte Croix': 'Q3120451', Sallust: 'Q7170', 'Salvius Julian': 'Q533755', Sarbar: 'Q347447', Sarus: 'Q910975',
      Savigny: 'Q76892', Scaliger: 'Q315163', Schirin: 'Q445432', Schlegel: 'Q57281', Schlosser: 'Q67667',
      Schmidt: 'Q213754', Scipio: 'Q2253', 'Scipio Maffei': 'Q1587432', Sebastopolis: 'Q40811', Selden: 'Q735697',
      Seneca: 'Q2054', 'Septimius Severus': 'Q1442', Sergius: 'Q140013', Servius: 'Q355350',
      'Servius Sulpicius': 'Q435163', 'Servius Tullius': 'Q192998', Severus: 'Q729105', 'Severus Alexander': 'Q1769',
      'Shah Abbas': 'Q171349', Shaw: 'Q3525561', Simplicius: 'Q351518', Sira: 'Q445432', Siroes: 'Q315873',
      Socrates: 'Q336198', Sophia: 'Q271671', 'St. Peter': 'Q33923', 'St. Sophia': 'Q12506', Stephen: 'Q161775',
      Sylla: 'Q483783', Symmachus: 'Q631833', Syria: 'Q13415123', Tarquin: 'Q193047', Tasso: 'Q168962',
      Tauris: 'Q80053', Taurus: 'Q172556', Tavernier: 'Q145030', Tebeste: 'Q12220954', Thebes: 'Q101583',
      Theodatus: 'Q312601', Theodebert: 'Q274597', Theodore: 'Q355664', 'Theodosian Code': 'Q4300',
      Theodosius: 'Q160353', Theon: 'Q354384', Theophan: 'Q297584', Theophanes: 'Q297584', Theophano: 'Q232137',
      Theophilus: 'Q60199', Theophylact: 'Q313504', Thevenot: 'Q956547', Thomas: 'Q43669', Thomassin: 'Q943337',
      Tiberius: 'Q31491', Tripoli: 'Q3579', Vales: 'Q1216298', Valla: 'Q214115',
      Valois: 'Q1216298', Variar: 'Q19740281', Verres: 'Q368219', 'Victor Tunnunensis': 'Q601846', Virg: 'Q1398',
      'Virgin Mary': 'Q345', Vitalian: 'Q878539', Voss: 'Q3112766', Warburton: 'Q1648333', Wesseling: 'Q1443967',
      'Western empire': 'Q42834', Wetstein: 'Q124713', Whiston: 'Q452091', Wilson: 'Q2560881', Xenaias: 'Q973954',
      Zab: 'Q756018', Zeno: 'Q183452', Zeuxippus: 'Q1756200', Zoe: 'Q41659', 'council of Nice': 'Q133331',
      'empire of the East': 'Q12544', 'empire of the West': 'Q42834',
      // Left out of this book altogether, since each holds a name that is another's here and none is named in it: modern
      // Syria and the mandate's administration (Syria is the Roman country), Zeno of Elea (the emperor), Jacobitism (the
      // Syrian church of Jacob Baradaeus), Macedonius I, the battle of the Milvian bridge, Donatus the schismatic, and the
      // Thebes of the mint.
      Q858: null, Q131404661: null, Q7075820: null, Q132157: null, Q212983: null,
      Q1263119: null, Q339321: null, Q1268674: null, Q11225429: null,
      // The Goths, the Visigoths, the Vandals and the Huns (the last from the lake build this cast brought): the peoples of
      // the volume are counted and reported, not linked, as in the first three volumes. Nor Shirakan, a province of old
      // Armenia that came with the same build, also goes by "Persarmenia"; here the word is the Persian part of Armenia.
      Q42193: null, Q23693: null, Q42211: null, Q45813: null, Q2071857: null,
      ...untag('Atticus', 'Bibliotheca Orientalis', 'Breviary', 'Byz', 'Camillo Pellegrini', 'Caput Vada', 'Cassius',
      'Church History', 'Claudian', 'Crassus', 'Decius', 'Dictionnaire', 'Dogmata Theologica', 'Epitome', 'Eumaeus',
      'Hamaker', 'Ibas', 'Levant', 'Liber Pontificalis', 'Macedonian', 'Magistratibus', 'Marcellus',
      'Memoires Ecclesiastiques', 'Meursius', 'Montanists', 'Nicholas', 'Periplus', 'Persian Wars', 'Peter',
      'Petersburg', 'Pragmatic Sanction', 'Rome and Russia', 'Sapor', 'Seneca (Excerpt', 'Solomon', 'Torrentius',
      'Valerian', 'Venetia', 'Vie'),
      // Justin → Q183445 (24): Justin I, "the elder Justin", Justinian’s uncle (518-527)
      ...at('Justin', 'Q183445', 'c39-p01', 'c39-n105', 'c39-n118', 'c40-p01#1', 'c40-p01#2', 'c40-p01#3', 'c40-p01#4', 'c40-p01#5', 'c40-n06', 'c40-p08#1', 'c40-p08#2', 'c40-p08#3', 'c40-p08#4', 'c40-n14', 'c40-p35#1', 'c40-p35#2', 'c40-p35#3', 'c40-p102', 'c40-n178', 'c40-n183', 'c41-p03', 'c42-p54', 'c42-p105', 'c47-n168'),
      // Justin → untagged (1): the first or the second Justin, which the text leaves open
      ...at('Justin', null, 'c46-p50'),
      // Justin → untagged (1): Justin the general, the son of Germanus
      ...at('Justin', null, 'c43-n48'),
      // Justin → Q185117 (2): Justin Martyr, his Dialogue with Trypho
      ...at('Justin', 'Q185117', 'c47-n06#1', 'c47-n06#2'),
      // Anastasius → Q125984 (11): Anastasius the Librarian, under whose name the notes cite the Lives of the popes
      ...at('Anastasius', 'Q125984', 'c39-n104', 'c39-n108', 'c39-n119', 'c40-n43', 'c41-n131', 'c41-n135', 'c41-n155', 'c41-n165', 'c43-n19', 'c43-n30', 'c47-n125'),
      // Anastasius → untagged (2): Anastasius, the grandson of Theodora betrothed to Joannina
      ...at('Anastasius', null, 'c43-p37', 'c43-n40'),
      // Anastasius → untagged (1): St. Anastasius the Persian, the martyr of 628 (no name of the volume brings him, or it, into the lake)
      ...at('Anastasius', null, 'c46-n90'),
      // Anastasius → Q41620 (4): Anastasius the Second (713-715)
      ...at('Anastasius', 'Q41620', 'c48-p19#1', 'c48-p19#2', 'c48-p19#3', 'c48-p20'),
      // Justinian → Q42021 (18): Justinian the Second, the son of Constantine Pogonatus
      ...at('Justinian', 'Q42021', 'c48-p15#1', 'c48-p15#2', 'c48-p15#3', 'c48-p15#4', 'c48-p16#1', 'c48-p16#2', 'c48-p16#3', 'c48-p16#4', 'c48-p17#1', 'c48-p17#2', 'c48-p17#3', 'c48-p17#4', 'c48-p17#5', 'c48-p17#6', 'c48-p19', 'c48-p20', 'c48-p13', 'c48-n21'),
      // Justinian → Q1293376 (5): Justinian the general, the son of Germanus
      ...at('Justinian', 'Q1293376', 'c45-p40#1', 'c45-p40#2', 'c45-p40#3', 'c46-p04#3', 'c46-p04#4'),
      // Theodosius → Q46696 (5): Theodosius the Great
      ...at('Theodosius', 'Q46696', 'c41-p55', 'c43-p113', 'c44-n272', 'c46-p50', 'c46-p68#1'),
      // Theodosius → untagged (16): Antonina’s lover, the brother of Constans II, Theodosiopolis, and the places that do not settle which emperor is meant
      ...at('Theodosius', null, 'c41-p159#1', 'c41-p159#2', 'c41-p159#3', 'c41-p159#4', 'c41-p159#5', 'c41-p164#1', 'c41-p164#2', 'c41-n163', 'c48-p10#1', 'c48-p10#2', 'c48-p10#3', 'c39-p71', 'c43-n54', 'c40-p165', 'c44-p105', 'c44-n171'),
      // Theodosius → Q354997 (4): the eldest son of Maurice
      ...at('Theodosius', 'Q354997', 'c46-p58', 'c46-p62', 'c46-p68#2', 'c46-n71'),
      // Theodosius → Q2428570 (5): the patriarch of Alexandria, the pupil of Severus
      ...at('Theodosius', 'Q2428570', 'c47-p188#1', 'c47-p188#2', 'c47-p193#1', 'c47-p193#2', 'c47-p196'),
      // Theodosius → Q41836 (2): Theodosius the Third (715-717)
      ...at('Theodosius', 'Q41836', 'c48-p19#1', 'c48-p19#2'),
      // Constantine → untagged (3): Constantine Koliades, the name the second Tiberius took, and the Syrian priest
      ...at('Constantine', null, 'c40-n05', 'c45-p42', 'c47-n175'),
      // Constantine → Q131784147 (5): the general put to death by Belisarius in 537
      ...at('Constantine', 'Q131784147', 'c41-p136#1', 'c41-p136#2', 'c41-p136#3', 'c41-n137', 'c41-p159'),
      // Constantine → Q41605 (6): Constantine IV Pogonatus, the orthodox grandson's son of Heraclius
      ...at('Constantine', 'Q41605', 'c47-p133#1', 'c47-p133#2', 'c47-p173', 'c48-p13#1', 'c48-p13#2', 'c48-p13#3'),
      // Constantine → Q41615 (5): Constantine the Third, the eldest son of Heraclius
      ...at('Constantine', 'Q41615', 'c48-p06', 'c48-p07#1', 'c48-p07#2', 'c48-p07#3', 'c48-p09'),
      // Constantine → Q30594 (3): Constantine Monomachus, whom Gibbon numbers the Tenth
      ...at('Constantine', 'Q30594', 'c48-p50#1', 'c48-p50#2', 'c48-p50#3'),
      // Constantine → untagged (5): the eldest son of Basil, the son of Lecapenus, the son of Ducas, the archbishop’s son, and Constantine Angelus, each named once
      ...at('Constantine', null, 'c48-p38#1', 'c48-p38#6', 'c48-p51#3', 'c48-p52', 'c48-p65'),
      // Constantine → Q41635 (2): Constantine V Copronymus
      ...at('Constantine', 'Q41635', 'c48-p22#3', 'c48-p34'),
      // Constantine → Q41661 (7): Constantine VI, the son of Leo IV and Irene
      ...at('Constantine', 'Q41661', 'c48-p24#1', 'c48-p24#2', 'c48-p24#3', 'c48-n26', 'c48-p27#3', 'c48-p27#4', 'c48-p27#5'),
      // Constantine → Q41608 (10): Constantine VII Porphyrogenitus
      ...at('Constantine', 'Q41608', 'c48-p37', 'c48-p38#2', 'c48-p38#3', 'c48-p38#5', 'c48-p38#7', 'c48-p38#8', 'c48-p39#1', 'c48-p39#3', 'c48-p40#1', 'c48-p40#2'),
      // Constantine → Q41663 (5): Constantine VIII, the brother of Basil II, whom Gibbon numbers the Ninth
      ...at('Constantine', 'Q41663', 'c48-p47#1', 'c48-p47#2', 'c48-p47#3', 'c48-p49#2', 'c48-p49#3'),
      // Constantine → Q41660 (2): Constantine X Ducas, whom Gibbon numbers the Eleventh
      ...at('Constantine', 'Q41660', 'c48-p51#1', 'c48-p51#2'),
      // Theodora is Justinian's empress here; said since volume V brought Theophilus's Theodora to the lake by her own
      // name (16 December 2026). The others of the name are told apart at their places below.
      Theodora: 'Q204843',
      // Theodora → Q3621594 (2): the sister of the khan of the Chozars, wife of Justinian II
      ...at('Theodora', 'Q3621594', 'c48-p16#1', 'c48-p16#2'),
      // Theodora → Q230001 (5): the wife of Theophilus, mother of Michael III
      ...at('Theodora', 'Q230001', 'c48-p34#1', 'c48-p34#2', 'c48-p34#3', 'c48-p34#4', 'c48-p36'),
      // Theodora → Q41666 (6): the daughter of Constantine VIII, empress with Zoe
      ...at('Theodora', 'Q41666', 'c48-p49#1', 'c48-p49#2', 'c48-p50#1', 'c48-p50#2', 'c48-p50#3', 'c48-p50#4'),
      // Theodora → Q273606 (3): the queen of Jerusalem, widow of Baldwin III
      ...at('Theodora', 'Q273606', 'c48-p59#1', 'c48-p59#2', 'c48-p61'),
      // Theodora → untagged (2): the niece of Manuel Comnenus, for whom the search offers no item
      ...at('Theodora', null, 'c48-p55', 'c48-p56'),
      // Leo → Q43954 (9): Pope Leo I, his tome to Flavian
      ...at('Leo', 'Q43954', 'c47-p84#1', 'c47-p84#2', 'c47-p88', 'c47-n93', 'c47-p122#1', 'c47-p122#2', 'c47-p188#1', 'c47-n191', 'c47-p193'),
      // Leo → Q31755 (5): Leo III the Isaurian
      ...at('Leo', 'Q31755', 'c48-p19', 'c48-p20#2', 'c48-p20#3', 'c48-n21', 'c48-p22'),
      // Leo → Q41641 (6): Leo V the Armenian
      ...at('Leo', 'Q41641', 'c48-p32#2', 'c48-p32#3', 'c48-p32#4', 'c48-p32#5', 'c48-p32#6', 'c48-p33'),
      // Leo → Q183776 (8): the emperor Leo the First (457-474)
      ...at('Leo', 'Q183776', 'c39-p02', 'c39-p09#1', 'c39-p09#2', 'c39-p09#3', 'c39-p09#4', 'c40-p01', 'c47-p92', 'c48-p36'),
      // Leo → Q41645 (4): Leo the Fourth, the son of Copronymus
      ...at('Leo', 'Q41645', 'c48-p24#1', 'c48-p24#2', 'c48-n25', 'c48-p27'),
      // Leo → Q41618 (11): Leo the Sixth, the philosopher
      ...at('Leo', 'Q41618', 'c40-n215', 'c41-n162', 'c46-n113', 'c48-p38#1', 'c48-p38#2', 'c48-p38#3', 'c48-p38#4', 'c48-p38#5', 'c48-p38#6', 'c48-p38#7', 'c48-p38#8'),
      // Leo → Q211644 (2): Leo Phocas, the brother of Nicephorus
      ...at('Leo', 'Q211644', 'c48-p40', 'c48-p45'),
      // Leo → Q362589 (3): Leo the Deacon, the historian
      ...at('Leo', 'Q362589', 'c48-n43', 'c48-n44', 'c48-n46#2'),
      // Tiberius → Q1407 (8): Tiberius the successor of Augustus
      ...at('Tiberius', 'Q1407', 'c40-p79', 'c41-p52', 'c44-n42', 'c44-n43', 'c44-p81', 'c44-n282', 'c44-p283', 'c48-p62'),
      // Tiberius → Q41637 (1): Apsimar, who reigned as Tiberius III
      ...at('Tiberius', 'Q41637', 'c48-p16'),
      // Tiberius → untagged (3): the brother of Constantine IV, the son of Justinian II, and a pretender
      ...at('Tiberius', null, 'c48-p13', 'c48-p17', 'c48-n21'),
      // Michael → Q45581 (4): the archangel
      ...at('Michael', 'Q45581', 'c40-n38', 'c43-n31', 'c47-p108', 'c48-p36#3'),
      // Michael → Q41652 (4): Michael the First, Rhangabe
      ...at('Michael', 'Q41652', 'c48-p30#1', 'c48-p30#2', 'c48-p30#3', 'c48-p30#4'),
      // Michael → Q41654 (3): Michael the Fourth, the Paphlagonian
      ...at('Michael', 'Q41654', 'c48-p49#1', 'c48-p49#2', 'c48-p49#3'),
      // Michael → Q41640 (7): Michael II the Phrygian
      ...at('Michael', 'Q41640', 'c48-p32#1', 'c48-p32#2', 'c48-p32#3', 'c48-p32#4', 'c48-p32#5', 'c48-p32#7', 'c48-p32#8'),
      // Michael → Q41622 (8): Michael III, the son of Theophilus and Theodora
      ...at('Michael', 'Q41622', 'c48-p34#1', 'c48-p34#3', 'c48-p34#4', 'c48-p34#5', 'c48-p36#1', 'c48-p36#2', 'c48-p37', 'c48-p38'),
      // Michael → Q41838 (3): Michael V Calaphates
      ...at('Michael', 'Q41838', 'c48-p49#4', 'c48-p49#5', 'c48-p50#1'),
      // Michael → Q41681 (2): Michael VI Stratioticus
      ...at('Michael', 'Q41681', 'c48-p51#2', 'c48-p51#3'),
      // Basil → Q44258 (5): Basil of Cæsarea, the father of the church and of the monks' rule
      ...at('Basil', 'Q44258', 'c44-n225', 'c47-p26', 'c47-n28', 'c47-p31', 'c48-p51#2'),
      // Basil → Q41833 (7): Basil II, the Slayer of the Bulgarians
      ...at('Basil', 'Q41833', 'c48-p45', 'c48-p47#1', 'c48-p47#2', 'c48-p47#3', 'c48-p47#5', 'c48-p51#1', 'c48-p66#2'),
      // Romanus → untagged (3): the Latin for a Roman, and the Ordo Romanus
      ...at('Romanus', null, 'c39-n48', 'c39-n65', 'c45-n92'),
      // Romanus → Q41646 (5): Romanus I Lecapenus
      ...at('Romanus', 'Q41646', 'c48-p38#1', 'c48-p38#2', 'c48-p38#3', 'c48-p39#1', 'c48-p39#2'),
      // Romanus → Q41657 (3): Romanus III Argyrus
      ...at('Romanus', 'Q41657', 'c48-p49#2', 'c48-p49#3', 'c48-p49#4'),
      // Romanus → Q41834 (6): Romanus IV Diogenes
      ...at('Romanus', 'Q41834', 'c48-p51#1', 'c48-p51#2', 'c48-p52#1', 'c48-p52#2', 'c48-p52#3', 'c48-p53'),
      // Nicephorus → Q939953 (1): Nicephorus Callistus, the church historian
      ...at('Nicephorus', 'Q939953', 'c47-n44'),
      // Nicephorus → Q116639 (10): Nicephorus the patriarch of Constantinople, his Breviarium
      ...at('Nicephorus', 'Q116639', 'c46-n76', 'c46-n80#1', 'c46-n80#2', 'c46-n101', 'c46-n104', 'c46-n107', 'c46-n116', 'c46-n154', 'c46-n155', 'c46-n157'),
      // Nicephorus → Q208754 (7): Nicephorus I, the treasurer who dethroned Irene
      ...at('Nicephorus', 'Q208754', 'c48-p29#1', 'c48-p29#2', 'c48-p30#1', 'c48-p30#2', 'c48-p30#3', 'c48-p32', 'c48-p42#3'),
      // Nicephorus → Q7034837 (3): the Cæsar, the eldest of the five sons of Copronymus by his third wife
      ...at('Nicephorus', 'Q7034837', 'c48-p24#1', 'c48-p24#2', 'c48-p24#3'),
      // Nicephorus → untagged (2): Bryennius and Botaniates named together, and the brother of Alexius
      ...at('Nicephorus', null, 'c48-p52', 'c48-p53'),
      // Alexius → Q41849 (4): Alexius II, the son of Manuel
      ...at('Alexius', 'Q41849', 'c48-p55#2', 'c48-p61#1', 'c48-p61#2', 'c48-p62#2'),
      // Alexius → Q86978 (1): Bela of Hungary, called Alexius at Constantinople
      ...at('Alexius', 'Q86978', 'c48-p55#1'),
      // Manuel → untagged (3): Manuel Erotikos, the son of John Comnenus, and the son of Andronicus
      ...at('Manuel', null, 'c48-p51', 'c48-p53', 'c48-p62'),
      // Andronicus → untagged (2): the elder Andronicus, the son of Constantine Ducas, and Andronicus Angelus
      ...at('Andronicus', null, 'c48-p51', 'c48-p65#3'),
      // Isaac → Q41643 (3): Isaac I Comnenus
      ...at('Isaac', 'Q41643', 'c48-p51#1', 'c48-p51#4', 'c48-p53#1'),
      // Isaac → Q37135 (3): Isaac II Angelus
      ...at('Isaac', 'Q37135', 'c48-p62#2', 'c48-n64', 'c48-p65'),
      // Zeno → untagged (2): the neighbour of Anthemius
      ...at('Zeno', null, 'c40-p129#1', 'c40-p129#2'),
      // Zeno → Q171303 (2): Zeno of Citium, the Stoic
      ...at('Zeno', 'Q171303', 'c40-p196', 'c44-p74'),
      // Eudocia → Q2619547 (3): the first wife of Heraclius
      ...at('Eudocia', 'Q2619547', 'c46-p103', 'c46-n136#2', 'c48-p06'),
      // Eudocia → Q4809144 (3): Epiphania, or Eudocia, the daughter of Heraclius
      ...at('Eudocia', 'Q4809144', 'c46-p134', 'c46-n136#1', 'c46-n136#3'),
      // Eudocia → untagged (3): the daughter of Constantine VIII, named once, and the niece of Manuel Comnenus, whom none of the items offered fits
      ...at('Eudocia', null, 'c48-p49', 'c48-p56#1', 'c48-p56#2'),
      // Zoe → Q218215 (3): Zoe Carbonopsina, the mother of Constantine VII
      ...at('Zoe', 'Q218215', 'c48-p38#1', 'c48-p38#2', 'c48-p38#3'),
      // Irene → untagged (1): Dioscorus’s concubine
      ...at('Irene', null, 'c47-p85'),
      // Irene → Q232714 (2): the wife of Alexius I
      ...at('Irene', 'Q232714', 'c48-p53', 'c48-p54'),
      // Irene → Q241451 (1): Bertha or Irene of Germany, the first wife of Manuel
      ...at('Irene', 'Q241451', 'c48-p55'),
      // Bertha → Q241451 (1): Bertha or Irene of Germany, the first wife of Manuel
      ...at('Bertha', 'Q241451', 'c48-p55'),
      // Phocas → untagged (1): the prætorian præfect Phocas
      ...at('Phocas', null, 'c40-n128'),
      // Phocas → Q2347035 (2): Bardas Phocas, the rival of Sclerus
      ...at('Phocas', 'Q2347035', 'c48-p47', 'c48-n48'),
      // Peter → Q8479 (3): Peter the Great
      ...at('Peter', 'Q8479', 'c40-n193', 'c40-n216', 'c46-n10'),
      // Alexander → untagged (5): Alexander of Tralles, named once, the logothete and the bishop of Diospolis
      ...at('Alexander', null, 'c40-p129', 'c43-p18#1', 'c43-p18#2', 'c43-n21', 'c44-p273'),
      // Alexander → Q294425 (2): the emperor Alexander, the brother of Leo VI
      ...at('Alexander', 'Q294425', 'c48-p38#1', 'c48-p38#2'),
      // Alexander → Q1769 (1): Severus Alexander
      ...at('Alexander', 'Q1769', 'c44-p71#2'),
      // Gregory → Q42827 (36): Gregory the Great
      ...at('Gregory', 'Q42827', 'c45-n20', 'c45-p46', 'c45-n77', 'c45-p78#1', 'c45-p78#2', 'c45-n79', 'c45-n81', 'c45-n82', 'c45-p84#1', 'c45-p84#2', 'c45-p84#3', 'c45-p84#4', 'c45-p84#5', 'c45-p84#6', 'c45-p84#7', 'c45-n85#1', 'c45-n85#2', 'c45-n86', 'c45-n87', 'c45-n89', 'c45-p91#1', 'c45-p91#2', 'c45-p91#3', 'c45-p91#4', 'c45-p91#5', 'c45-p96#1', 'c45-p96#2', 'c45-p96#3', 'c45-p96#4', 'c45-p96#5', 'c45-n92', 'c45-n95', 'c45-n97', 'c46-p68#1', 'c46-p68#2', 'c46-n71'),
      // Gregory → Q44011 (2): Gregory Nazianzen
      ...at('Gregory', 'Q44011', 'c47-p26', 'c47-n28'),
      // Gregory → Q67841 (1): Gregory of Tours
      ...at('Gregory', 'Q67841', 'c41-n144#2'),
      // Gregory → untagged (2): the Gregorian code's author, the brother of Heraclius the exarch, and the Abyssinian priest of Ludolphus
      ...at('Gregory', null, 'c44-n65', 'c46-p73'),
      // Gregory → Q380295 (1): Gregory Bar-Hebræus, or Abulpharagius
      ...at('Gregory', 'Q380295', 'c47-n30'),
      // Cyril → Q1795183 (2): Cyril of Scythopolis, the biographer of St. Sabas
      ...at('Cyril', 'Q1795183', 'c40-n48', 'c40-n113'),
      // Cyril → untagged (1): Cyril Lucar
      ...at('Cyril', null, 'c47-n194'),
      // Paul → Q160424 (20): Paul Warnefrid, the deacon, historian of the Lombards
      ...at('Paul', 'Q160424', 'c45-n10', 'c45-n15', 'c45-n16', 'c45-n18', 'c45-n19', 'c45-n23', 'c45-n24', 'c45-n27', 'c45-n28', 'c45-n33', 'c45-n43', 'c45-n57', 'c45-n58', 'c45-n60', 'c45-n61#1', 'c45-n61#2', 'c45-n62#2', 'c45-n68', 'c45-n69', 'c45-n72'),
      // Paul → Q248628 (8): the jurist Paul
      ...at('Paul', 'Q248628', 'c44-p71', 'c44-p86', 'c44-n89', 'c44-n130', 'c44-n142', 'c44-n153', 'c44-n246', 'c44-n263'),
      // Paul → Q518544 (1): Paul the Silentiary
      ...at('Paul', 'Q518544', 'c40-n140#2'),
      // Paul → untagged (3): Paul of Cilicia and the patriarch Paul of Tanis
      ...at('Paul', null, 'c43-p42#2', 'c47-p188#1', 'c47-p188#2'),
      // Paul → Q160424 (2): Paul the deacon, the first of the three biographers of Gregory the Great
      ...at('Paul', 'Q160424', 'c45-n86', 'c45-n88'),
      // Julian → untagged (8): the Julian Alps and the Julian laws, St. Julian, and Julian of Halicarnassus
      ...at('Julian', null, 'c42-p84', 'c44-p29', 'c44-p37', 'c44-n41', 'c44-p259', 'c44-p264', 'c44-n265', 'c47-p37'),
      // Julian → Q3189705 (2): the antecessor Julian, who turned the Novels into Latin
      ...at('Julian', 'Q3189705', 'c43-n93', 'c44-n126'),
      // Julian → Q533755 (1): the lawyer Salvius Julianus
      ...at('Julian', 'Q533755', 'c44-n49'),
      // Theophilus → untagged (1): the pretended preceptor of Justinian
      ...at('Theophilus', null, 'c40-n12'),
      // Theophilus → Q1320139 (10): the lawyer Theophilus, who turned the Institutes into Greek
      ...at('Theophilus', 'Q1320139', 'c44-n46', 'c44-p50', 'c44-n58#1', 'c44-n58#2', 'c44-p129', 'c44-n189', 'c44-n203', 'c44-n213', 'c44-n215', 'c44-n261'),
      // Theophilus → Q365941 (8): Theophilus, patriarch of Alexandria
      ...at('Theophilus', 'Q365941', 'c47-n19', 'c47-p26', 'c47-p31#1', 'c47-p31#2', 'c47-p31#3', 'c47-n33', 'c47-p42', 'c47-p80'),
      // Cyrus → untagged (5): the “Roman Cyrus”, the nephew of Solomon, the younger Cyrus, and Cyprus as the text misprints it
      ...at('Cyrus', null, 'c40-p16#2', 'c43-p07', 'c46-n126', 'c47-p152', 'c47-n192'),
      // Cyrus → Q156557 (3): the river Cyrus, the Kur
      ...at('Cyrus', 'Q156557', 'c42-p92#1', 'c42-p92#2', 'c46-n122'),
      // David → Q41370 (5): David, king of Israel
      ...at('David', 'Q41370', 'c41-n63', 'c47-p08', 'c47-n14', 'c48-p59', 'c48-p61'),
      // Severus → Q1442 (4): the emperor Septimius Severus
      ...at('Severus', 'Q1442', 'c44-n53', 'c44-n59', 'c44-p204', 'c44-n266'),
      // Severus → untagged (2): Servius Sulpicius, whom the note misprints, and Severus of Hermopolis
      ...at('Severus', null, 'c44-n75', 'c47-n35'),
      // Socrates → Q913 (7): the philosopher
      ...at('Socrates', 'Q913', 'c40-p196#1', 'c40-p196#2', 'c42-p66', 'c43-p133', 'c43-n139', 'c47-p05', 'c47-n24'),
      // Proclus → untagged (9): the quæstor, the mathematician of the fable of the mirrors, whom the note says is confounded, and the bishop
      ...at('Proclus', null, 'c40-p01', 'c40-n07', 'c42-p54', 'c42-n59', 'c40-p129#1', 'c40-p129#2', 'c40-p129#3', 'c40-n135', 'c47-p72'),
      // Chosroes → Q207381 (46): Chosroes I Nushirvan
      ...at('Chosroes', 'Q207381', 'c40-p188', 'c40-n194', 'c40-p205#1', 'c40-p205#2', 'c40-n210', 'c42-p49', 'c42-p54#1', 'c42-p54#2', 'c42-p54#3', 'c42-p54#4', 'c42-n58', 'c42-p61#1', 'c42-p61#2', 'c42-p61#3', 'c42-p61#4', 'c42-p61#5', 'c42-p66', 'c42-n68', 'c42-p78#1', 'c42-p78#2', 'c42-p78#3', 'c42-p78#4', 'c42-p84#1', 'c42-p84#2', 'c42-p84#3', 'c42-p84#4', 'c42-p84#5', 'c42-p84#6', 'c42-p84#7', 'c42-p84#8', 'c42-p89#1', 'c42-p89#2', 'c42-p89#3', 'c42-p89#4', 'c42-p89#5', 'c42-p92', 'c42-p113', 'c42-p119#1', 'c42-p119#2', 'c42-p124#1', 'c42-p124#2', 'c42-p124#3', 'c42-n126', 'c46-p04#1', 'c46-p04#2', 'c46-p04#3'),
      // Solomon → Q37085 (6): the king of Israel
      ...at('Solomon', 'Q37085', 'c40-p138#1', 'c40-p138#2', 'c40-n141', 'c41-p52', 'c41-n54', 'c46-n145'),
      // Thomas → untagged (1): Thomas of Marga and Thomas the Cappadocian
      ...at('Thomas', null, 'c46-n149'),
      // Antoninus → untagged (1): Antonius Augustinus the scholar, and St. Antoninus of Florence
      ...at('Antoninus', null, 'c45-n83'),
      // Adrian → untagged (1): Adrian Comnenus
      ...at('Adrian', null, 'c48-p53'),
      // Symmachus → Q160935 (1): Pope Symmachus, the rival of Laurence
      ...at('Symmachus', 'Q160935', 'c39-p101'),
      // Symmacho → Q160935 (1): Anastasius in the life of Pope Symmachus
      ...at('Symmacho', 'Q160935', 'c39-n108'),
      // Marcellinus → untagged (1): the jurist Marcellus, whom the note misprints
      ...at('Marcellinus', null, 'c44-n102'),
      // Germanus → untagged (8): the father of the younger Justinian, the father-in-law of Theodosius, and the patriarch
      ...at('Germanus', null, 'c41-n157', 'c45-p40', 'c46-p58', 'c46-p62#1', 'c46-p62#2', 'c46-p62#3', 'c46-p68', 'c48-p13'),
      // Victor → Q601846 (8): Victor Tunnunensis, his Chronicle
      ...at('Victor', 'Q601846', 'c40-n11', 'c40-n14', 'c40-n50', 'c40-n214', 'c47-n106', 'c47-n123', 'c47-n128', 'c47-n190'),
      // Isidore → Q166876 (2): Isidore of Seville, his Chronicle of the Goths
      ...at('Isidore', 'Q166876', 'c41-n70', 'c41-n72'),
      // Isidore → Q310028 (1): Isidore the Milesian, the architect
      ...at('Isidore', 'Q310028', 'c40-p129'),
      // Isidore → Q713530 (1): Isidore of Pelusium
      ...at('Isidore', 'Q713530', 'c47-n48#2'),
      // Isidore → untagged (1): Isidore of Charax
      ...at('Isidore', null, 'c40-n88'),
      // Isidore → Q660170 (4): the philosopher, the scholar of Proclus, whose life Damascius wrote
      ...at('Isidore', 'Q660170', 'c40-p205#1', 'c40-p205#2', 'c40-n208', 'c40-n210'),
      // Joseph → Q134461 (3): Josephus, as the notes shorten him
      ...at('Joseph', 'Q134461', 'c44-n27', 'c44-n180', 'c47-n12'),
      // Joseph → untagged (4): the patriarch, and two later scholars
      ...at('Joseph', null, 'c40-n73', 'c46-n145', 'c47-n147', 'c47-n195'),
      // Joseph → Q128267 (3): the husband of Mary
      ...at('Joseph', 'Q128267', 'c47-p08', 'c47-p21#1', 'c47-p21#2'),
      // Photius → Q3749177 (8): the son of Antonina
      ...at('Photius', 'Q3749177', 'c41-p159#1', 'c41-p159#2', 'c41-n161', 'c41-n163', 'c41-p164#1', 'c41-p164#2', 'c41-p164#3', 'c41-p164#4'),
      // Photius → untagged (1): the patrician who killed himself under Justinian
      ...at('Photius', null, 'c47-p113'),
      // Valentinian → Q170026 (2): Valentinian III, the son of Placidia
      ...at('Valentinian', 'Q170026', 'c44-n95#2', 'c47-p84'),
      // Valentinian → Q46720 (3): Valentinian I
      ...at('Valentinian', 'Q46720', 'c39-p81', 'c39-n85', 'c44-p146'),
      // Valentinian → untagged (2): the text does not say which
      ...at('Valentinian', null, 'c39-p71', 'c44-n150'),
      // Dionysius → untagged (2): the tyrant of Syracuse, and the Syrian chronicler
      ...at('Dionysius', null, 'c45-n61', 'c47-n168'),
      // Dionysius → Q328736 (1): Dionysius of Alexandria
      ...at('Dionysius', 'Q328736', 'c47-p31'),
      // Leontius → Q3298419 (2): the bishop of Neapolis, the biographer of John the Eleemosynary
      ...at('Leontius', 'Q3298419', 'c46-n86', 'c47-n192'),
      // Martin → untagged (4): a slip for Marcian, Martyn the editor of Virgil, and the general of Belisarius
      ...at('Martin', null, 'c39-p09', 'c41-n109', 'c41-p132', 'c43-n35'),
      // Mary → Q240604 (1): the empress Mary, the widow of Manuel
      ...at('Mary', 'Q240604', 'c48-p61#1'),
      // Mary → untagged (1): the daughter of Manuel, named once
      ...at('Mary', null, 'c48-p61#2'),
      // Maria → Q240604 (5): Maria of Antioch, the wife of Manuel
      ...at('Maria', 'Q240604', 'c48-p55#1', 'c48-p55#2', 'c48-p55#3', 'c48-p58', 'c48-p61'),
      // Cosmas → untagged (1): the martyr, with Damian
      ...at('Cosmas', null, 'c47-p108'),
      // Tripoli → Q192435 (2): the province, Tripolitana
      ...at('Tripoli', 'Q192435', 'c41-p07', 'c43-p07'),
      // Caesarea → Q1309531 (2): Cæsarea in Mauritania
      ...at('Caesarea', 'Q1309531', 'c41-p41#1', 'c41-p41#2'),
      // Caesarea → Q10439273 (1): Cæsarea, the metropolis of Cappadocia
      ...at('Caesarea', 'Q10439273', 'c46-p04'),
      // Caesarea → Q319242 (1): Cæsarea in Palestine
      ...at('Caesarea', 'Q319242', 'c46-n90'),
      // Eutychius → untagged (1): St. Eutychius, the patriarch of Constantinople
      ...at('Eutychius', null, 'c47-n111'),
      // Rome → Q1747689 (92): ancient Rome, the state and its people, as the first two volumes have it
      ...at('Rome', 'Q1747689', 'c44-p12#1', 'c44-p12#2', 'c44-n13', 'c44-p18#1', 'c44-p18#2', 'c44-p18#3', 'c44-n27', 'c44-n38', 'c44-p44', 'c44-n46', 'c44-n47#1', 'c44-n47#2', 'c44-n48', 'c44-p50', 'c44-n70', 'c44-p71#1', 'c44-p71#2', 'c44-n78', 'c44-p86', 'c44-n92', 'c44-n95#1', 'c44-n95#2', 'c44-p101', 'c44-p112#1', 'c44-p112#2', 'c44-n116', 'c44-n128', 'c44-p129', 'c44-p133#1', 'c44-p133#2', 'c44-p138', 'c44-n152', 'c44-p160', 'c44-n161', 'c44-n168', 'c44-n169', 'c44-n171', 'c44-p177', 'c44-p188', 'c44-n192', 'c44-p195', 'c44-n201', 'c44-n223', 'c44-p241', 'c44-n247', 'c44-p251', 'c44-n253', 'c44-p264', 'c44-n272', 'c44-p278', 'c44-p279#1', 'c44-p279#2', 'c44-n280', 'c44-n281', 'c44-p283', 'c44-n284', 'c40-p56', 'c40-p71', 'c40-p79#1', 'c40-p79#2', 'c40-p79#3', 'c40-p196', 'c40-p211#1', 'c40-p211#2', 'c40-n216', 'c41-p01#1', 'c41-p09', 'c41-p16#1', 'c41-p16#2', 'c41-p52', 'c41-n91', 'c42-p01', 'c42-p28', 'c42-p43', 'c42-n91', 'c43-n62', 'c43-p117', 'c45-p07#1', 'c45-p07#2', 'c45-p42', 'c46-p01', 'c46-p31', 'c46-p38', 'c46-n39', 'c46-p99', 'c46-p103', 'c46-p110', 'c46-p138', 'c47-p98', 'c47-p141#2', 'c48-p36', 'c48-p05'),
      // Egypt → Q11768 (5): the Egypt of its own kings
      ...at('Egypt', 'Q11768', 'c40-n73', 'c41-n51', 'c42-p92', 'c44-p18', 'c44-p177'),
      // Egypt → untagged (4): the Egypt of the Ptolemies and of the Arabs and Turks after 641
      ...at('Egypt', null, 'c47-n147', 'c47-n195', 'c47-n198', 'c47-p207'),
      // Greece → Q11772 (12): ancient Greece, its arts, letters and commonwealths
      ...at('Greece', 'Q11772', 'c39-p120', 'c40-p16', 'c40-p196', 'c40-n200', 'c42-p66', 'c42-n106', 'c44-n21', 'c44-p96#1', 'c44-p96#2', 'c44-p273', 'c44-p283', 'c47-p25'),
      // Germany → Q62646 (9): the Germany of the barbarian peoples
      ...at('Germany', 'Q62646', 'c39-p50', 'c41-n59', 'c42-p43', 'c43-p46', 'c43-n56', 'c45-p07', 'c45-p17', 'c45-n62', 'c46-p38'),
      // Syria → untagged (1): the Syria of the Seleucids, and of the Arabs and Turks after 637
      ...at('Syria', null, 'c47-n177'),
      // Cyprus → Q2967757 (3): the Roman province, till the Arabs
      ...at('Cyprus', 'Q2967757', 'c40-p26', 'c46-p04', 'c46-p82'),
      // Armenia → Q208404 (4): the kingdom of the Arsacides, whose descendants and whose memory these speak of
      ...at('Armenia', 'Q208404', 'c42-p78#1', 'c42-p78#2', 'c42-n83', 'c48-p36'),
      // Athens → untagged (3): the city of the Roman and the Greek emperors, not the commonwealth, which the lake's entry is
      ...at('Athens', null, 'c47-p148', 'c48-p10', 'c48-p24'),
      // Abyssinia → Q139377 (9): the kingdom of Aksum, the Negus of Justinian's time
      ...at('Abyssinia', 'Q139377', 'c40-p94', 'c42-p128#1', 'c42-p128#2', 'c42-p128#3', 'c42-n129', 'c46-p04#1', 'c46-p04#2', 'c47-p141', 'c47-p196'),
      // Abyssinia → Q207521 (4): the Ethiopian empire of the Portuguese and of later travellers
      ...at('Abyssinia', 'Q207521', 'c42-n130', 'c47-n154', 'c47-n206', 'c47-p207'),
      // Abyssinia → untagged (2): the country of the Abyssinians of Gibbon’s day, named for its people; the country over all the centuries to 1500
      ...at('Abyssinia', null, 'c47-p142', 'c47-n204'),
      // Aethiopia → Q139377 (3): the kingdom of Aksum
      ...at('Aethiopia', 'Q139377', 'c42-p128', 'c46-p04', 'c42-n136'),
      // Aethiopia → Q207521 (5): the Ethiopian empire, in the time of the Portuguese
      ...at('Aethiopia', 'Q207521', 'c47-p202', 'c47-p207#1', 'c47-p207#2', 'c47-p207#3', 'c47-n210'),
      // Heraclius → untagged (5): the elder Heraclius, the exarch; Corneille's tragedy; and the brother and the son of Constantine IV
      ...at('Heraclius', null, 'c46-p73#1', 'c46-n66', 'c46-n155', 'c48-p13#1', 'c48-p13#2'),
      // John → Q44015 (8): St. John the Apostle, his church at Ephesus, his Gospel and first Epistle
      ...at('John', 'Q44015', 'c40-p143', 'c41-p164', 'c47-n12', 'c47-n16#1', 'c47-n16#2', 'c47-n22#1', 'c47-n22#2', 'c47-n27'),
      // John → Q549818 (3): John of Cappadocia, the prætorian præfect
      ...at('John', 'Q549818', 'c40-p121#2', 'c40-n127', 'c40-n128'),
      // John → untagged (1): “not the hero of his poem”: another John, who slew Stoza
      ...at('John', null, 'c43-n04#1'),
      // John → Q1303874 (4): John the Deacon, the biographer of Gregory the Great
      ...at('John', 'Q1303874', 'c45-n86', 'c45-n87', 'c45-n90', 'c45-n94'),
      // John → Q1284149 (1): John, patriarch of Antioch
      ...at('John', 'Q1284149', 'c47-n65'),
      // John → untagged (1): the Monophysite bishop of Asia, John of Ephesus (no name of the volume brings him, or it, into the lake)
      ...at('John', null, 'c47-n116'),
      // John → Q41628 (4): John II Comnenus, the son of Alexius
      ...at('John', 'Q41628', 'c48-p51#2', 'c48-p54#1', 'c48-p56#3', 'c48-p56#4'),
      // John → Q40662 (1): the Baptist, whose church it is
      ...at('John', 'Q40662', 'c46-p62'),
      // Stephen → Q161775 (2): St. Stephen the martyr, his chapel at Verona and his oratory in the palace
      ...at('Stephen', 'Q161775', 'c39-p114', 'c46-n136'),
      // Theodore → Q504529 (3): Theodore of Tarsus, archbishop of Canterbury
      ...at('Theodore', 'Q504529', 'c47-n143#1', 'c47-n143#2', 'c47-n143#3'),
      // Theodore → untagged (1): Theodoret of Cyrrhus, so misnamed, and Theodore Abucara
      ...at('Theodore', null, 'c47-n165'),
      // Theodore → Q355664 (3): Theodore of Mopsuestia
      ...at('Theodore', 'Q355664', 'c47-p26', 'c47-p159', 'c47-p160'),
      // Flavian → untagged (1): Flavian of Antioch
      ...at('Flavian', null, 'c47-n101'),
      // Code → untagged (3): the Papirian and the Gregorian codes, and a collection of canons
      ...at('Code', null, 'c44-n15', 'c44-n261#1', 'c47-n149'),
      // Code → Q4300 (4): the Code of Theodosius II
      ...at('Code', 'Q4300', 'c44-n64#3', 'c44-n95#3', 'c44-n95#4', 'c44-n95#5'),
      // Digest → untagged (1): the Jus Papirianum
      ...at('Digest', null, 'c44-n15'),
      // Institutes → untagged (2): the Divine Institutes of Lactantius, and the Institutes of a jurist
      ...at('Institutes', null, 'c44-n130', 'c44-n131'),
      // Sophia → Q472 (2): the modern town of Sophia, the ancient Sardica
      ...at('Sophia', 'Q472', 'c40-p01', 'c40-p149'),
      // Gregor → Q380295 (1): Gregory Abulpharagius
      ...at('Gregor', 'Q380295', 'c47-n145'),
      // Narses → untagged (2): the Narses of Justin II’s coronation; the name of three warriors at once
      ...at('Narses', null, 'c45-n22#2', 'c46-n29'),
      // Narses → Q716146 (3): the Persarmenian general who restored Chosroes and was burnt by Phocas
      ...at('Narses', 'Q716146', 'c46-p27', 'c46-p77#1', 'c46-p77#2'),
      // Eusebius → untagged (2): the count of Boethius's letters, and Eusebius of Dorylaeum
      ...at('Eusebius', null, 'c39-n132', 'c47-n83'),
      // Epiphanius → Q313922 (1): Epiphanius of Salamis
      ...at('Epiphanius', 'Q313922', 'c47-n17'),
      // Diogenes → Q41834 (1): Romanus Diogenes
      ...at('Diogenes', 'Q41834', 'c48-p51'),
      // Helena → Q2631107 (2): Helena, daughter of Romanus Lecapenus, wife of Constantine VII
      ...at('Helena', 'Q2631107', 'c48-p39#1', 'c48-p39#2'),
      // Marcus → Q1430 (2): Marcus Antoninus
      ...at('Marcus', 'Q1430', 'c40-p196', 'c48-p54'),
      // Symmachus → Q355720 (1): the orator
      ...at('Symmachus', 'Q355720', 'c43-n73'),
      // Vitalian → untagged (1): Pope Vitalian (no name of the volume brings him, or it, into the lake)
      ...at('Vitalian', null, 'c47-n143'),
      // Acacius → untagged (4): the keeper of the bears, Theodora's father
      ...at('Acacius', null, 'c40-p26#1', 'c40-p26#2', 'c40-p35', 'c40-p44'),
      // Nicetas → untagged (1): the son of Copronymus
      ...at('Nicetas', null, 'c48-p24'),
      // Nicetas → Q297340 (2): Nicetas Choniates the historian
      ...at('Nicetas', 'Q297340', 'c47-n186', 'c48-n64'),
      // Arethas → untagged (1): St. Arethas of Negra (no name of the volume brings him, or it, into the lake)
      ...at('Arethas', null, 'c42-n136'),
      // Theophano → untagged (1): the wife of Leo V, and the daughter of Romanus II whom Otho married
      ...at('Theophano', null, 'c48-p32'),
      // Theophano → Q232137 (2): the widow of Romanus II, wife of Nicephorus Phocas
      ...at('Theophano', 'Q232137', 'c48-p42#2', 'c48-p42#3'),
      // Isidor → Q660170 (1): Isidore the philosopher
      ...at('Isidor', 'Q660170', 'c40-n201'),
      // Isidor → Q713530 (1): Isidore of Pelusium
      ...at('Isidor', 'Q713530', 'c47-n53'),
      // Memnon → untagged (1): Memnon the historian of Heraclea
      ...at('Memnon', null, 'c44-n27'),
      // Basilides → untagged (1): Basilides, emperor of Abyssinia
      ...at('Basilides', null, 'c47-p207'),
      // Euphemia → untagged (1): the daughter of John of Cappadocia, and the martyr whose church held the council
      ...at('Euphemia', null, 'c40-p121'),
      // Irenaeus → untagged (1): Count Irenaeus, the friend of Nestorius
      ...at('Irenaeus', null, 'c47-n63'),
      // Isaac → untagged (4): the Armenian general at Rome and other Isaacs
      ...at('Isaac', null, 'c43-p27#1', 'c43-p27#2', 'c46-n29', 'c43-n130'),
      // Marcian → untagged (1): Marcian of Heraclea the geographer
      ...at('Marcian', null, 'c40-n92'),
      // Marcian → Q507652 (2): the jurist Marcian
      ...at('Marcian', 'Q507652', 'c44-n130', 'c44-n149'),
      // Cato → Q193506 (2): the younger Cato
      ...at('Cato', 'Q193506', 'c39-p120', 'c39-p126'),
      // Scipio → untagged (1): several Scipios, whom the sentences do not part
      ...at('Scipio', null, 'c44-p195'),
      // Scipio → Q2253 (3): Scipio Africanus
      ...at('Scipio', 'Q2253', 'c46-p14', 'c46-n16', 'c46-p115'),
      // Moses → Q365695 (1): Moses of Chorene
      ...at('Moses', 'Q365695', 'c42-n71'),
      // Moses → Q9077 (4): the lawgiver of the Jews
      ...at('Moses', 'Q9077', 'c44-n28', 'c44-p273', 'c44-n277', 'c46-p156'),
      // Olearius → untagged (1): Gottfried Olearius, the editor of Philostratus
      ...at('Olearius', null, 'c40-n202'),
      // Corneille → untagged (1): Corneille le Bruyn the traveller (no name of the volume brings him, or it, into the lake)
      ...at('Corneille', null, 'c40-n189'),
      // Dacia → Q173082 (1): the Dacia of Trajan beyond the Danube
      ...at('Dacia', 'Q173082', 'c46-p50'),
      // Calabria → Q1458 (4): the toe of Italy
      ...at('Calabria', 'Q1458', 'c39-p34', 'c43-p89', 'c45-p47', 'c45-p50'),
      // Bavaria → Q256961 (1): the electorate of Buat's day
      ...at('Bavaria', 'Q256961', 'c39-n63'),
      // Paulus → untagged (1): Aemilius Paulus the historian of France
      ...at('Paulus', null, 'c41-n51'),
      // Caius → untagged (1): Caius or Publius Papirius
      ...at('Caius', null, 'c44-n15'),
      // Plin → Q168707 (1): the younger Pliny, his letters
      ...at('Plin', 'Q168707', 'c44-n61'),
      // Diodorus → Q729492 (2): Diodorus of Tarsus, the teacher of Theodore
      ...at('Diodorus', 'Q729492', 'c47-p26', 'c47-n50'),
      // Priscian → untagged (1): Priscian of Lydia, the philosopher
      ...at('Priscian', null, 'c40-p205'),
      // Taurus → untagged (2): the philosopher, and the town of Tauris
      ...at('Taurus', null, 'c44-n145', 'c46-n117'),
      // Olympus → untagged (1): the gods' Olympus
      ...at('Olympus', null, 'c47-p49'),
      // Isaac → Q246434 (2): the brother of Alexius I
      ...at('Isaac', 'Q246434', 'c48-p53#2', 'c48-p53#3'),
      // Isaac → Q392653 (4): the Sebastocrator, son of Alexius I and father of Andronicus
      ...at('Isaac', 'Q392653', 'c48-p54', 'c48-p56#1', 'c48-p56#2', 'c48-p56#3'),
      // Isaac → Q1235662 (2): the son of John II, brother of Manuel
      ...at('Isaac', 'Q1235662', 'c48-p55#1', 'c48-p55#2'),
      // Cato → Q180081 (8): Cato the Censor
      ...at('Cato', 'Q180081', 'c44-p71', 'c44-p106', 'c44-p160', 'c44-n161#1', 'c44-n161#2', 'c44-p196', 'c44-n202', 'c44-n226'),
      // Helena → Q170164 (1): St. Helena, the mother of Constantine, whose churches at Jerusalem these are
      ...at('Helena', 'Q170164', 'c46-p82'),
      // Diogenes → Q59180 (1): Diogenes the Cynic
      ...at('Diogenes', 'Q59180', 'c47-n48'),
      // Institut → Q1055599 (12): the Institutes of Justinian, as the notes shorten them
      ...at('Institut', 'Q1055599', 'c44-n57', 'c44-n58', 'c44-n84', 'c44-n89', 'c44-n90', 'c44-n144', 'c44-n178', 'c44-n189', 'c44-n192', 'c44-n222', 'c44-n246', 'c44-n280'),
      // Novellae → untagged (1): the Novels added to the Theodosian Code
      ...at('Novellae', null, 'c44-n64'),
      // Novell → untagged (1): the Novels of the emperor Leo the philosopher
      ...at('Novell', null, 'c40-n215'),
      // Novel → untagged (1): a tale of Boccaccio's
      ...at('Novel', null, 'c45-n70'),
      // Tarquin → untagged (1): the elder Tarquin, to whom Pliny gives the sewers and the crucified bodies
      ...at('Tarquin', null, 'c44-p283'),
      // Antoninus → Q1446 (1): Antoninus Caracalla
      ...at('Antoninus', 'Q1446', 'c44-n60'),
      // paper → untagged (2): a document, not the material
      ...at('paper', null, 'c47-p80', 'c48-p52'),
      // Ariadne → untagged (1): the Ariadne of the myth, a comparison
      ...at('Ariadne', null, 'c41-p159'),
      // Achilles → untagged (1): Achilles Tatius, the novelist
      ...at('Achilles', null, 'c41-n30'),
      // Anecdota → untagged (1): Villoison's Anecdota Graeca
      ...at('Anecdota', null, 'c39-n16'),
      // Eutropius → untagged (1): the harbour of Eutropius at Chalcedon
      ...at('Eutropius', null, 'c46-n64'),
      // Reich → untagged (1): the title of Manso's book on the Ostrogothic kingdom
      ...at('Reich', null, 'c39-n55'),
      // Gen → untagged (1): Histoire Gen. des Voyages, not Genesis
      ...at('Gen', null, 'c39-n59'),
      // Marius → Q689903 (3): Marius of Avenches, the chronicler
      ...at('Marius', 'Q689903', 'c39-n85', 'c40-n214', 'c41-n144'),
      // Jones → untagged (1): Inigo Jones
      ...at('Jones', null, 'c39-n96'),
      // Cyprian → untagged (1): the fair Cyprian, a courtesan, not the bishop
      ...at('Cyprian', null, 'c40-p26'),
      // Stephen → untagged (7): the physician of Edessa; the king of England; the favourite of Justinian II; a son of Romanus; the minister of Irene
      ...at('Stephen', null, 'c42-n72', 'c44-n08', 'c48-p17#1', 'c48-p17#2', 'c48-p38#1', 'c48-p38#2', 'c48-n64'),
      // Diomede → untagged (1): St. Diomede, the martyr
      ...at('Diomede', null, 'c48-p36'),
      // Venus → untagged (1): the planet
      ...at('Venus', null, 'c43-p117#1'),
      // Abraham → untagged (3): Abraham the nephew of John Maron; Abraham Ecchellensis the scholar
      ...at('Abraham', null, 'c47-p173', 'c47-n149', 'c47-n195'),
      // Gulf → untagged (4): the Ionian Gulf, the Gulf of Ambracia, the Gulf of Scanderoon
      ...at('Gulf', null, 'c42-p20', 'c43-n45', 'c43-n94', 'c46-p110'),
      // Tibesh → Q12220954 (2): the modern name of Tebeste
      ...at('Tibesh', 'Q12220954', 'c43-n09#1', 'c43-n09#2'),
      // Jupiter → untagged (1): Jupiter Ammon
      ...at('Jupiter', null, 'c47-n75'),
      // Chersonesus → Q3774282 (2): the Thracian Chersonesus
      ...at('Chersonesus', 'Q3774282', 'c40-p149#2', 'c43-p102'),
      // Ponticus → untagged (1): Heraclides Ponticus
      ...at('Ponticus', null, 'c44-n27'),
      // Xiphilin → untagged (1): the patriarch John Xiphilinus, not the epitomator of Dion
      ...at('Xiphilin', null, 'c48-p52'),
      // Brutus → untagged (1): Lucius Brutus the first consul; Brutus the jurist
      ...at('Brutus', null, 'c44-n116'),
      // Lateran → untagged (2): the councils of the Lateran, not the palace
      ...at('Lateran', null, 'c47-p133#2', 'c47-n143#1'),
      // Honorius → Q159798 (1): the emperor Honorius, who fortified the tomb of Hadrian
      ...at('Honorius', 'Q159798', 'c41-n118'),
      // Tagina → untagged (1): the town, one end of the distance, not the battle
      ...at('Tagina', null, 'c43-p59#1'),
      // Busta Gallorum → untagged (2): the place, and the victory of Camillus, not the battle of 552
      ...at('Busta Gallorum', null, 'c43-n61', 'c43-n62'),
      // Claudius → untagged (1): Claudius Quadrigarius the annalist
      ...at('Claudius', null, 'c44-n145'),
      // Tertullian → untagged (1): the Tertullian decree of the senate
      ...at('Tertullian', null, 'c44-p196'),
      // Florentinus → untagged (1): a prætorian præfect, not the jurist
      ...at('Florentinus', null, 'c44-n95'),
      // Arius → untagged (2): a Roman father of the time of Augustus, from Seneca
      ...at('Arius', null, 'c44-p146', 'c44-n148'),
      // Isaiah → untagged (1): a bishop of Rhodes
      ...at('Isaiah', null, 'c44-p273'),
      // Darius → Q44387 (3): Darius son of Hystaspes, of the seven, who met the Scythians
      ...at('Darius', 'Q44387', 'c46-n19', 'c46-n132#1', 'c46-n132#2'),
      // Maximian → untagged (1): the patriarch of Constantinople
      ...at('Maximian', null, 'c47-p72'),
      // Elamites → untagged (1): a people, in a list of peoples
      ...at('Elamites', null, 'c47-p152'),
      // Apollinaris → untagged (1): St. Apollinaris of Ravenna; Sidonius Apollinaris
      ...at('Apollinaris', null, 'c39-n96'),
      // Apollinaris → Q2858442 (4): the patriarch of Alexandria whom Justinian sent
      ...at('Apollinaris', 'Q2858442', 'c47-p188#1', 'c47-p188#2', 'c47-p188#3', 'c47-p193'),
      // Dioscorus → untagged (1): the lawyer, brother of Anthemius
      ...at('Dioscorus', null, 'c40-p129'),
      // Athanasius → untagged (3): the Catholics' party chief and the præfect of Africa; a bishop of Malabar
      ...at('Athanasius', null, 'c41-p07', 'c43-n05', 'c47-n163'),
      // Constantinus → Q8413 (1): Constantine the Great, whose law was found at Milan
      ...at('Constantinus', 'Q8413', 'c44-n95'),
      // Irene → untagged (1): the second Irene, a name for Theodora
      ...at('Irene', null, 'c48-p34'),
      // Pocock → Q1291915 (2): Richard Pococke, the Description of the East, not Edward the orientalist
      ...at('Pocock', 'Q1291915', 'c43-n130', 'c47-n77'),
      // Oxford → Q34433 (1): the University, where St. John's College stands
      ...at('Oxford', 'Q34433', 'c39-n96'),
      // John → Q549818 (1): John of Cappadocia
      ...at('John', 'Q549818', 'c40-p121#1'),
      // John → Q41603 (1): John Zimisces
      ...at('John', 'Q41603', 'c48-p45'),
      // John → Q41628 (1): John II Comnenus
      ...at('John', 'Q41628', 'c48-p54#3'),
      // John → Q3767041 (1): John Comnenus, the brother of the emperor Isaac
      ...at('John', 'Q3767041', 'c48-p51#1'),
      // John → untagged (15): St. John's College; John the Armenian; John the rebel in Africa; Christian names of scholars (Schweighaeuser, Gronovius, Schaeffer, Simon Asseman, Bermudez); John of Salisbury; Prester John; the Jacobite patriarch; the eunuch brother of Michael IV; the Cæsar John Ducas; John brother of Isaac Comnenus; John son of Isaac
      ...at('John', null, 'c42-n55', 'c39-n96', 'c41-p31', 'c42-n107', 'c43-n04#2', 'c44-n56', 'c44-n222', 'c45-n83', 'c46-n59', 'c47-n165', 'c47-n195', 'c47-n206', 'c48-p49', 'c48-p52', 'c48-p56#2'),
      // John Comnenus → Q3767041 (1): the brother of the emperor Isaac and father of Alexius
      ...at('John Comnenus', 'Q3767041', 'c48-p53'),
      // Macedonia → untagged (2): an attendant of Antonina, not the country
      ...at('Macedonia', null, 'c41-p159#1', 'c41-p159#2'),
      // Pompey → untagged (2): the patrician, nephew of Anastasius
      ...at('Pompey', null, 'c40-p67', 'c40-p69'),
      // Thebes → untagged (1): the Egyptian or the Greek city, not settled
      ...at('Thebes', null, 'c45-p84'),
      // Marcellin → Q172198 (2): Ammianus Marcellinus, not the Count
      ...at('Marcellin', 'Q172198', 'c39-n06', 'c43-n100'),
      // Christ → untagged (8): a short title: Constantinopolis Christiana, Topographia Christiana, Rebus Christianorum, Institutiones Historiae Christianae, Histoire du Christianisme
      ...at('Christ', null, 'c40-n96', 'c40-n140', 'c40-n146', 'c40-n177', 'c40-n178', 'c47-n115', 'c47-n179', 'c47-n182'),
      // Vatican → untagged (2): the library and the see, not the hill
      ...at('Vatican', null, 'c40-n19#2', 'c40-n30'),
      // Kobad → untagged (1): the grandson of the king
      ...at('Kobad', null, 'c43-p52'),
      // Procopius → untagged (1): Procopius of Gaza, the panegyrist
      ...at('Procopius', null, 'c39-n16'),
      // Sergius → untagged (8): the interpreter of Agathias, the governor of Africa, the banker of the conspiracy
      ...at('Sergius', null, 'c42-n70', 'c43-n03', 'c43-n106', 'c43-p07#1', 'c43-p07#2', 'c43-p07#3', 'c43-p104#1', 'c43-p104#2'),
      // Gaza → untagged (1): Gandzaca of Media, not the city of Palestine
      ...at('Gaza', null, 'c46-n120'),
      // Po → Q643 (12): the river Po; the tagger takes no proper name under three letters from the dictionary
      ...at('Po', 'Q643', 'c41-p139#1', 'c41-p139#2', 'c41-p148#1', 'c41-p148#2', 'c43-p16', 'c43-n17', 'c43-p52', 'c43-p65', 'c43-p70', 'c43-p78', 'c45-p17', 'c45-p31'),
      // Butler → untagged (1): Dr. Butler, bishop of Lichfield
      ...at('Butler', null, 'c43-n45'),
      // Christopher → untagged (2): Christopher Persona, and a son of Copronymus
      ...at('Christopher', null, 'c40-n19', 'c48-p24'),
      // Anne → Q179284 (2): Anna Comnena
      ...at('Anne', 'Q179284', 'c48-p54#1', 'c48-p54#2'),
      // Mahomet → Q34503 (2): Mahomet the Second, the conqueror of Constantinople
      ...at('Mahomet', 'Q34503', 'c48-p04', 'c48-p56'),
      // Mahomet → untagged (1): Leo the Deacon's reproach, which the sentence does not settle
      ...at('Mahomet', null, 'c48-n44'),
      // Leo I → Q183776 (1): the emperor Leo, whose diplomas of 470 are meant, not the pope
      ...at('Leo I', 'Q183776', 'c44-n63'),
      // Servius → Q192998 (2): King Servius Tullius, who divided the citizens into classes
      ...at('Servius', 'Q192998', 'c44-p12#2', 'c44-p37'),
      // Maximus → Q206842 (3): the abbot Maximus, the Confessor
      ...at('Maximus', 'Q206842', 'c47-p133', 'c47-n135', 'c47-n137'),
      // Caesar → Q1048 (10): Julius Cæsar himself, not the title
      ...at('Caesar', 'Q1048', 'c41-n29', 'c43-p02', 'c43-p117', 'c44-n15', 'c44-p44', 'c44-p101', 'c44-n255', 'c45-p91', 'c46-p57', 'c46-p103'),
      // Orestes → untagged (1): a Roman senator of 546
      ...at('Orestes', null, 'c43-p28'),
      // Herodian → untagged (1): the officer who gave up Spoleto to the Goths, not the historian
      ...at('Herodian', null, 'c43-p37'),
      // Bardanes → untagged (1): Bardanes the rebel against Nicephorus I, not the emperor Philippicus
      ...at('Bardanes', null, 'c48-p32'),
      // Leptis → Q1820152 (2): Leptis on the coast of Byzacium, between Sullecte and Adrumetum
      ...at('Leptis', 'Q1820152', 'c41-p26', 'c41-n29'),
      // Leptis → untagged (1): one of the two towns of the name; the sentence does not settle which
      ...at('Leptis', null, 'c41-p41'),
      // Vandalic War → Q110739416 (1): Procopius's book of that name, cited by book and chapter, not the war
      ...at('Vandalic War', 'Q110739416', 'c41-n162'),
      // Second pass (December 2026): the names another volume links and this one left because they stood once, after D’ or at
      // the head of a note; and the events by their whole phrase ("battle of Nineveh"), the cast feeding those the lake does
      // not hold ("placed", "event").
      'Major Rennel': 'Q965945', 'Larcher': 'Q3383111', 'Hercynian wood': 'Q699675', // fed by volume VI’s cast
      ...at('Lami', 'Q551722', 'c44-n63'), // Giovanni Lami, De eruditione apostolorum
      'battle of Verona': 'Q368842', 'fields of Margus': 'Q16701458', 'siege of Troy': 'Q42937', 'Trojan war': 'Q42937',
      'siege of Syracuse': 'Q533090', 'siege of Amida': 'Q16206566', 'Nika': 'Q162665', 'Nika sedition': 'Q162665', 'Gothic war': 'Q477973',
      'African war': 'Q1136575', 'Lazic war': 'Q2082222', 'first Punic war': 'Q6286', 'second Punic war': 'Q6271', 'Punic wars': 'Q124988',
      'siege of Rimini': 'Q56327895', 'siege of Urbino': 'Q85801103', 'siege of Osimo': 'Q60839290', 'siege of Ravenna': 'Q3625516',
      'siege of Naples': 'Q3625499', 'battle of Faenza': 'Q1895789', 'field of Tagina': 'Q769358', 'field of Taginas': 'Q769358',
      Reimer: 'Q706888', Mongol: null, Pere: null, // “the Pere Montfaucon”: a title
      'field of Tebeste': 'Q11688174', 'battle of Casilinum': 'Q1458166', 'battle of Pharsalia': 'Q203681', 'siege of Petra': 'Q12868103',
      'siege of Archaeopolis': 'Q12861926', 'victory of the Phasis': 'Q7510308', 'siege of Dara': 'Q16931414', 'battle of Melitene': 'Q1235371',
      'sack of Caesarea': 'Q137800159', 'battle of Nineveh': 'Q755966', 'sack of Thessalonica': 'Q2154485', 'taking of Constantinople': 'Q160077',
      'council of Chalcedon': 'Q170531', 'synod of Chalcedon': 'Q170531', 'second synod of Ephesus': 'Q1258045', 'synod of the Oak': 'Q1260419',
      'fifth general council': 'Q205227', 'fourth general council': 'Q170531', 'sixth general council of Constantinople': 'Q208037',
      'first Lateran council': 'Q2642234', 'synod of Hatfield': 'Q5176417', 'synod of Diamper': 'Q420399', 'schism of the East and West': 'Q415434',
      'schism of the three chapters': 'Q7431499', 'schism of the Greeks': 'Q51648', 'first crusade': 'Q51649', 'third crusades': 'Q51655',
      'plague of Athens': 'Q758173', 'great plague': 'Q821711', 'plague of Gallienus': 'Q2321578', 'Theodore of Cyrrhus': 'Q317029',
      'Varanes': 'Q311283', 'Institut. Divin': 'Q42189049', 'Vatican library': 'Q213678', 'Vatican Library': 'Q213678', 'Flaminian gate': 'Q1760057',
      'Great Greece': 'Q184313', 'Antoninus Augustinus': 'Q2535060', 'Sabinians': 'Q929501', 'Theodoric the son of Triarius': 'Q671809',
      'Isaurian dynasty': 'Q1165543', 'Comnenian': 'Q163814', 'Venetia': 'Q649505', 'Procop': 'Q186153', 'D’Herbelot': 'Q809421',
      'Campania': 'Q3651807', 'Flaminian way': 'Q374149', 'Jesuits': 'Q36380', 'Nice': 'Q739037', 'Virgin': 'Q345', 'Baron': 'Q317900',
      'Esprit des Loix': 'Q514727', 'Malchus': 'Q721022', 'theatre of Marcellus': 'Q659138', 'Cod. Theodos': 'Q4300', 'Merovingian': 'Q59488',
      'Protestant': 'Q23540', 'Annali d’ Italia': 'Q3617891', 'Annali d’Italia': 'Q3617891', 'Benedictine': 'Q131132', 'Hammer': 'Q89546',
      'Appian way': 'Q189417', 'Phot': 'Q243187', 'Photium': 'Q243187', 'Albania': 'Q177076', 'Charles the Twelfth of Sweden': 'Q52934',
      'Anician': 'Q546397', 'Historia Miscella': 'Q115022516', 'Banduri': 'Q1091050', 'Brandenburgh': 'Q148499', 'Sale': 'Q5544232',
      'Scriptures': 'Q1845', 'Vienna': 'Q1741', 'Quintilian': 'Q193769', 'Paphlagonia': 'Q622032', 'Hindostan': 'Q60140', 'Hippodrome': 'Q387548',
      'Alexiad': 'Q177359', 'Freret': 'Q320870', 'Martyropolis': 'Q945404', 'Gog and Magog': 'Q629060', 'Sophocles': 'Q7235', 'Meursius': 'Q547901',
      'Tunis': 'Q3572', 'Messina': 'Q13666', 'Labat': 'Q558167', 'Ostia': 'Q1012797', 'Faesulae': 'Q82670', 'Greg. Turon': 'Q67841',
      'Velleius Paterculus': 'Q316098', 'Geougen': 'Q155361', 'Halle': 'Q2814', 'Tusculan': 'Q1233156', 'Leipzig': 'Q2079', 'Beretti': 'Q11762604',
      'Irak': 'Q3627700', 'Protestants': 'Q23540', 'Leo Diaconus': 'Q362589', 'Nibelungen': 'Q131554', 'Carnuntum': 'Q508815', 'Candidus': 'Q1033012',
      'Dexippus': 'Q363468', 'Eunapius': 'Q343018', 'Valesius': 'Q1216298', 'Levesque': 'Q3382927', 'Edda': 'Q108652', 'Osiris': 'Q46491',
      'Lapland': 'Q62132', 'Rhaetia': 'Q156789', 'Agamemnon': 'Q128176', 'Mansi': 'Q939189', 'Quirinal': 'Q207896', 'Lyons': 'Q456',
      'Savoy': 'Q14118', 'Noris': 'Q3054644', 'Biographia Britannica': 'Q4914866', 'Rhone': 'Q602', 'Hermanric': 'Q28987', 'Hody': 'Q5941448',
      'Leonard Aretin': 'Q314488', 'Ausonius': 'Q234593', 'Nola': 'Q72288', 'Herodias': 'Q230091', 'Menelaus': 'Q171839', 'Vitellius': 'Q1417',
      'Gregory Nazianzen': 'Q44011', 'Sidon': 'Q163490', 'Divine Legation': 'Q7730424', 'Brotier': 'Q3093650', 'Flavius Vopiscus': 'Q534986',
      'Smyrna': 'Q35997', 'Sogdiana': 'Q486244', 'Jaxartes': 'Q483159', 'Mannert': 'Q99077', 'Heeren': 'Q24139', 'Hackluyt': 'Q185510',
      'Sharokh': 'Q553204', 'Solinus': 'Q520487', 'Duhalde': 'Q1354427', 'Zosimus': 'Q226858', 'Zosim': 'Q226858', 'Tralles': 'Q170457',
      'Neptune': 'Q3954', 'Codinus': 'Q302990', 'George Palaeologus': 'Q2618491', 'Greaves': 'Q381336', 'Prideaux': 'Q5941597', 'Thessaly': 'Q166919',
      'Gallipoli': 'Q216907', 'Sestus': 'Q593737', 'Marsigli': 'Q470543', 'Pancirolus': 'Q15711374', 'Pyrenees': 'Q12431',
      'Lesser Armenia': 'Q1148125', 'lesser Armenia': 'Q1148125', 'Elephantine': 'Q284009', 'Azoph': 'Q102762', 'Languedoc': 'Q206221',
      'Coxe': 'Q2614067', 'Theodosiopolis': 'Q122803', 'Firouz': 'Q310233', 'Phirouz': 'Q310233', 'Petit de la Croix': 'Q561423',
      'd’Olearius': 'Q76363', 'D’Olearius': 'Q76363', 'Athenaeus': 'Q294923', 'Minerva': 'Q126916', 'Ruinart': 'Q549032', 'Fulgentius': 'Q380089',
      'Abydus': 'Q336446', 'Argos': 'Q189901', 'Guichardt': 'Q76140', 'Thuanus': 'Q1312086', 'Delphi': 'Q75459', 'Optat': 'Q261992',
      'Venantius Fortunatus': 'Q44934', 'La Bleterie': 'Q3168735', 'Old Testament': 'Q19786', 'Galatia': 'Q26847', 'Lusatia': 'Q32530',
      'Cadiz': 'Q15682', 'Dubos': 'Q432585', 'Dagobert': 'Q109860', 'Tangier': 'Q126148', 'Joshua': 'Q47680', 'Cyropæd': 'Q1145374',
      'Leo Africanus': 'Q332790', 'Paros': 'Q201272', 'Lysippus': 'Q192222', 'Barberini': 'Q807815', 'Orvieto': 'Q541', 'Lorraine': 'Q155019',
      'Ardennes': 'Q151985', 'De Jure Belli et Pacis': 'Q2547202', 'Magdeburgh': 'Q1733', 'Malte Brun': 'Q980235', 'Batou': 'Q175138',
      'Columella': 'Q318317', 'Philippi': 'Q379652', 'Irtish': 'Q128102', 'Von Hammer': 'Q89546', 'Abulghazi Khan': 'Q336146', 'Temugin': 'Q720',
      'Rubruquis': 'Q316083', 'Niester': 'Q131210', 'Persepolis': 'Q129072', 'Chorasan': 'Q2352322', 'Phaedrus': 'Q52166', 'Maracci': 'Q780362',
      'Pachymer': 'Q318365', 'Galland': 'Q319399', 'Cardonne': 'Q3022657', 'Gassan': 'Q733668', 'Palmyra': 'Q5747', 'Delisle': 'Q1389662',
      'Brosses': 'Q725718', 'Spelman': 'Q5345382', 'Pietro della Valle': 'Q545024', 'Gothofred': 'Q910926', 'Transoxiana': 'Q183324',
      'Arabia Faelix': 'Q544230', 'Saana': 'Q2471', 'Axum': 'Q139377', 'Walch': 'Q71319', 'Gottingen': 'Q3033', 'Catilina': 'Q75826',
      'Lycia': 'Q18927', 'Pola': 'Q4656', 'Nicopolis': 'Q943637', 'Monte Testaceo': 'Q781595', 'Lucas Holstenius': 'Q322331', 'Gothland': 'Q1027830',
      'Euseb': 'Q142999', 'Otranto': 'Q52174', 'Trent': 'Q3376', 'Denina': 'Q556342', 'Ammian': 'Q172198', 'Noah': 'Q81422', 'Watson': 'Q7329838',
      'Maundrell': 'Q3557871', 'Necker': 'Q123062', 'Liege': 'Q3992', 'Bohemia': 'Q39193', 'Edward I': 'Q57798', 'Agrigentum': 'Q13678',
      'Pericles': 'Q80398', 'Bonamy': 'Q1440354', 'Phalaris': 'Q452265', 'Macrob': 'Q313934', 'Arbuthnot': 'Q435816', 'Spanheim': 'Q70223',
      'Moyle': 'Q7965683', 'Academy of Inscriptions': 'Q337526', 'Nerva': 'Q1424', 'Pamphylia': 'Q585250', 'Elijah': 'Q133507', 'Boileau': 'Q188857',
      'Louis XIV': 'Q7742', 'Suicer': 'Q21543865', 'Utrecht': 'Q803', 'Crusades': 'Q12546', 'Apuleius': 'Q170512', 'Bingham': 'Q636694',
      'Chardon': 'Q6787093', 'Aurelius Victor': 'Q275606', 'Deuteronomy': 'Q42614', 'Gronov': 'Q642604', 'Catullus': 'Q163079',
      'Lampridius': 'Q833542', 'Codex Theodos': 'Q4300', 'Joinville': 'Q328747', 'Mahmud': 'Q189271', 'Gazna': 'Q173731', 'Padua': 'Q617',
      'Mantua': 'Q6247', 'Placentia': 'Q13329', 'Brescia': 'Q6221', 'Lewis the Pious': 'Q43974', 'Sidonius Apollinaris': 'Q302936',
      'Avitus': 'Q203198', 'Temple of Peace': 'Q1456939', 'Platina': 'Q455140', 'Benedictines': 'Q131132', 'Mabillon': 'Q354563', 'Ismael': 'Q470988',
      'Seleucus': 'Q184176', 'Moscow': 'Q649', 'Silesia': 'Q81720', 'Schlozer': 'Q61318', 'Fredegarius': 'Q947108', 'Mount Haemus': 'Q170427',
      'Galilee': 'Q83241', 'Memphis': 'Q5715', 'Ancyra': 'Q3640', 'Baronium': 'Q317900', 'Mohammed': 'Q9458', 'Hegira': 'Q131482', 'Halys': 'Q257785',
      'Otter': 'Q16650110', 'Timur': 'Q8462', 'Sherefeddin Ali': 'Q4520456', 'Holwan': 'Q1625297', 'Lausanne': 'Q807', 'Petav': 'Q1187608',
      'Judah': 'Q48685', 'Papias': 'Q273053', 'Hieronym': 'Q44248', 'Lucifer': 'Q715214', 'Ignatius': 'Q44170', 'Middleton': 'Q979071',
      'Polycarp': 'Q192371', 'Clemens': 'Q188883', 'Bollandists': 'Q670974', 'Ptolemies': 'Q131976', 'Synesius': 'Q357027', 'Cybele': 'Q188236',
      'Lycopolis': 'Q29962', 'Placidia': 'Q237907', 'Sichem': 'Q7951237', 'Ireland': 'Q22890', 'Wilfrid': 'Q719721', 'Abulpharag': 'Q380295',
      'Balch': 'Q182159', 'Seleucia': 'Q1136681', 'Fra Paola': 'Q1349158', 'Arbela': 'Q132754', 'Ecbatana': 'Q696193', 'Orosius': 'Q311456',
      'Orontes': 'Q188871', 'Anquetil': 'Q330089', 'Burckhardt': 'Q39691', 'Barbary': 'Q28227', 'Edrisi': 'Q173441', 'Delhi': 'Q1353',
      'Paulicians': 'Q334727', 'Godfrey of Bouillon': 'Q76721', 'Timour': 'Q8462', 'Seljuk': 'Q5670642', 'Othman': 'Q83100', 'Sinope': 'Q599416',
      'Semiramis': 'Q234177', 'Amorium': 'Q174270', 'Sassanides': 'Q83891', 'Genesius': 'Q385651', 'Patras': 'Q133123', 'Danielis': 'Q3294742',
      'Basilics': 'Q810134', 'Wolodomir': 'Q14974', 'Bourbon': 'Q58389', 'Crete': 'Q34374', 'Basilacius': 'Q195670', 'Corfu': 'Q121378',
      'Mopsuestia': 'Q555923', 'Naissus': 'Q129259', 'Carpathian': 'Q1288', 'Kiow': 'Q1899', 'Philadelphia': 'Q138280',
      'Lewis the Seventh': 'Q134259',
      ...at('Gothic war', null, 'c43-n77'),
      // the first, which gave Rome Sicily
      ...at('Punic war', 'Q6286', 'c41-p82'),
      // Justin’s and Tiberius’s, 572-591
      ...at('Persian war', 'Q2320020', 'c45-p42#1', 'c45-p42#2', 'c45-p46', 'c46-n06'),
      // Heraclius’s, 602-628
      ...at('Persian war', 'Q2326099', 'c46-n80', 'c46-n83', 'c47-p133'),
      // by Vitiges, 537-538
      ...at('siege of Rome', 'Q1834148', 'c41-p122', 'c41-p136', 'c41-p156'),
      // by Totila, 549-550
      ...at('siege of Rome', 'Q13554386', 'c43-p42'),
      ...at('siege of Auximum', 'Q60839290', 'c41-n150'),
      ...at('Marathon', 'Q31900', 'c43-n87'),
      ...at('Plataea', 'Q204636', 'c43-n87'),
      ...at('Plataea', 'Q742538', 'c40-p149'),
      // the battles, in “the trophies of Salamis and Platea”
      ...at('Salamis', 'Q178850', 'c48-p01'),
      ...at('Platea', 'Q204636', 'c48-p01'),
      ...at('conquest of Jerusalem', 'Q2915236', 'c46-p82', 'c46-n84'),
      // by the Latins, 1204
      ...at('conquest of Constantinople', 'Q1750892', 'c48-p65'),
      ...at('Chalcedon', 'Q170531', 'c47-p122#1'),
      ...at('Nice', 'Q133331', 'c47-p122'),
      ...at('Constantinople', 'Q179826', 'c47-p122#1'),
      ...at('Ephesus', 'Q184332', 'c47-p122'),
      // the council of 431
      ...at('synod of Ephesus', 'Q184332', 'c47-n59', 'c47-p64', 'c47-n66', 'c47-n71', 'c47-p141', 'c47-p148'),
      ...at('second synod', 'Q1258045', 'c47-p80#2'),
      // the synod of 449, where Leo’s legates were insulted
      ...at('synod of Ephesus', 'Q1258045', 'c47-p84'),
      // Flavian’s, 448
      ...at('synod of Constantinople', 'Q113558672', 'c47-n86'),
      // the sixth general council, where Macarius spoke
      ...at('synod of Constantinople', 'Q208037', 'c47-p173'),
      ...at('vth general council of Constantinople', 'Q205227', 'c47-n125'),
      ...at('vth general council', 'Q205227', 'c47-n129'),
      ...at('vith general council', 'Q208037', 'c40-n217'),
      ...at('Lateran synod', 'Q2642234', 'c47-p133'),
      ...at('schism of thirty-four years', 'Q415434', 'c40-p08'),
      // Armenia under the Persian governors
      ...at('Armenia', 'Q2571688', 'c46-n07'),
      // the Arsacid kingdom, in the second century
      ...at('Armenia', 'Q208404', 'c46-n135'),
      // the country and its mountains, at no date of one of its kingdoms
     
      ...at('Armenia', 'Q211263', 'c40-p79', 'c40-p87', 'c40-n144', 'c40-p165#2', 'c40-n169', 'c40-p174', 'c42-n15', 'c42-p89', 'c46-p27', 'c46-p110', 'c46-p115#1', 'c46-p115#2', 'c46-p115#3', 'c46-n116', 'c46-p134', 'c47-p141', 'c47-p142', 'c47-p173', 'c47-p180#1', 'c47-p180#2', 'c47-n182'),
      ...at('Sulpicius', 'Q435163', 'c44-n75', 'c44-p106'),
      // Thomas the Slav
      ...at('Thomas', 'Q313838', 'c48-p32#1', 'c48-p32#2', 'c48-p32#3'),
      // Gregory the Abyssinian, Ludolphus’s friend
      ...at('Gregory', 'Q305763', 'c47-n205', 'c47-n209', 'c47-n210#1', 'c47-n210#2'),
      // the see, not the hill
      ...at('Vatican', 'Q159583', 'c47-p49', 'c47-p88', 'c47-p122'),
      // the African Pentapolis
      ...at('Pentapolis', 'Q165198', 'c40-p26', 'c43-p07'),
      ...at('Grande Grece', 'Q184313', 'c44-n26'),
      ...at('Antoninus Augustus', 'Q2535060', 'c44-n103'),
      // the orator
      ...at('Crassus', 'Q710877', 'c44-n31', 'c44-n76'),
      ...at('Raymond', 'Q437271', 'c48-p55', 'c48-p58'),
      // the patriarch
      ...at('Pyrrhus', 'Q1286697', 'c47-n135', 'c48-p08'),
      ...at('Gregorian', 'Q640000', 'c44-p50', 'c44-n64', 'c44-n95', 'c44-p101', 'c44-n261'),
      ...at('Hermogenian', 'Q2655491', 'c44-p50', 'c44-n64', 'c44-n95', 'c44-p101'),
      ...at('Proculians', 'Q3922456', 'c44-p86', 'c44-n90'),
      // the Sibyl of Cumae, by her cave
      ...at('Sibyl', 'Q762835', 'c43-p71', 'c43-n76'),
      ...at('son of Triarius', 'Q671809', 'c39-p17#2', 'c39-p22'),
      ...at('Heraclian', 'Q1607787', 'c48-p19', 'c48-p66'),
      ...at('Isaurian', 'Q1165543', 'c48-p66#1'),
      ...at('Macedonian dynasty', 'Q332531', 'c48-p49'),
      ...at('Basilian dynasty', 'Q332531', 'c48-p50'),
      ...at('Basilian', 'Q332531', 'c48-p66'),
      ...at('Comnenian', null, 'c48-p51#1', 'c48-p59'),
      ...at('Martin', 'Q172390', 'c47-n137'),
      // the Roman province and the Goths’ Spain
     
      ...at('Spain', 'Q186513', 'c39-p62', 'c39-n69', 'c39-p136', 'c39-n140', 'c41-p47', 'c41-p69#1', 'c41-p69#2', 'c41-p69#3', 'c41-p69#4', 'c41-p77', 'c42-p01', 'c45-p55', 'c45-n85', 'c45-p91#1', 'c45-p91#2', 'c47-n129', 'c47-p130'),
      // the peninsula: Spain of the Goths’ law and of the Arabs
      ...at('Spain', 'Q12837', 'c44-n156', 'c48-p03'),
      ...at('Campania', null, 'c39-p93', 'c43-n72'),
      // the city of antiquity; the dukes’ Athens and the Franks’ stay untagged
     
      ...at('Athens', 'Q844930', 'c39-p120', 'c39-n123', 'c39-p131', 'c40-p149', 'c40-p195', 'c40-p196#5', 'c40-p196#6', 'c40-p196#7', 'c40-p196#8', 'c40-p196#9', 'c40-p205#1', 'c40-p205#2', 'c40-n209', 'c47-p37'),
      // ancient Greece and its language and country
     
      ...at('Greece', 'Q11772', 'c39-p02', 'c39-p22', 'c40-p139', 'c40-p149', 'c41-p132', 'c42-p20', 'c42-n56', 'c43-p42', 'c43-p102', 'c44-p210', 'c45-p91', 'c47-p84'),
      // the Roman province
      ...at('Egypt', 'Q202311', 'c40-n142', 'c47-p193#3', 'c47-p202'),
      // the country of the mysteries, before the Ptolemies
      ...at('Egypt', 'Q2320005', 'c40-p196'),
      // the kingdom of old
      ...at('Egypt', 'Q11768', 'c47-p193#2'),
      // the country under the khalifs and the sultans
      ...at('Egypt', 'Q11696332', 'c47-p142', 'c47-n162', 'c47-p196', 'c48-p04', 'c48-p55'),
      // the region above Egypt
     
      ...at('Aethiopia', 'Q410453', 'c39-n18', 'c40-p71', 'c40-p165', 'c42-p78', 'c42-p105', 'c43-p133', 'c46-p82', 'c47-p72', 'c47-p196', 'c47-n198', 'c47-n209'),
      // the kingdom of Axum
      ...at('Aethiopia', 'Q139377', 'c47-p25', 'c47-n204'),
      ...at('Syria', 'Q93180', 'c46-n10'),
     
      ...at('Syria', 'Q13415123', 'c47-p142', 'c47-n145', 'c47-n147', 'c47-p148#1', 'c47-p148#2', 'c47-p173#1', 'c47-p173#2', 'c48-p04', 'c48-p45', 'c48-p54'),
      // the first kingdom of the Bulgarians
      ...at('Bulgaria', 'Q203817', 'c42-n15#3', 'c42-n15#4', 'c48-p22', 'c48-p36', 'c48-p47', 'c48-p51'),
      ...at('Julian', 'Q2575123', 'c47-p188'),
      ...at('Baron', null, 'c44-n26'),
      ...at('Prester John', 'Q118192', 'c47-n154'),
      ...at('Presbyter John', 'Q118192', 'c47-p152'),
      ...at('Germany', 'Q12548', 'c44-n08', 'c44-n09', 'c47-p148', 'c48-p03'),
      ...at('Germany', 'Q62646', 'c44-p133'),
      ...at('Peter', 'Q964738', 'c41-n83', 'c41-p89'),
      ...at('Oasis', 'Q428570', 'c47-p72', 'c47-n75#5'),
      ...at('London', 'Q84', 'c43-n134', 'c44-n27', 'c44-n228', 'c47-n210'),
      ...at('Dionys', 'Q1226993', 'c40-n178', 'c42-n97'),
      ...at('Dionys', 'Q26204', 'c40-n197', 'c44-n15', 'c44-n155'),
      ...at('Appian', 'Q189417', 'c41-p103#2', 'c41-p125#1', 'c41-p125#2', 'c41-n126', 'c45-p78'),
      ...at('Simon', 'Q1345478', 'c47-n10', 'c47-n146'),
      ...at('Scipio', 'Q2307', 'c41-p09', 'c44-n78', 'c44-n201'),
      ...at('Ducas', 'Q36148', 'c48-p52#1', 'c48-p52#2', 'c48-p53#2'), // the house of Ducas; “the sons of Ducas” are Constantine X’s
      ...at('Mauritania', 'Q309272', 'c41-p37', 'c43-p02'),
      ...at('Philip', 'Q130650', 'c42-p20'),
      ...at('Philip the Second', 'Q34417', 'c43-p113'),
      ...at('Valer’us Maximus', 'Q379991', 'c44-n260'),
      ...at('Andronicus', 'Q37067', 'c43-p113'),
      ...at('Henry IV', 'Q936976', 'c41-p108'),
      ...at('Angelus Politianus', 'Q250414', 'c44-n103'),
      ...at('Angelus', 'Q37135', 'c48-p62#2'),
      ...at('Macedonian Alexander', 'Q8409', 'c48-p36'),
      ...at('Cyprus', 'Q644636', 'c48-p58', 'c48-p62#1', 'c48-p62#2'),
      ...at('Otho III', 'Q151090', 'c39-n134'),
      ...at('Otho', 'Q151090', 'c39-p131'),
      ...at('Vossius', 'Q785925', 'c40-n17', 'c40-n19'),
      ...at('Tiberias', 'Q151920', 'c40-n73'),
      ...at('Euphemia', 'Q240610', 'c47-p84'),
      ...at('Basil', 'Q78', 'c40-n130', 'c43-n110'),
      ...at('Dion', 'Q185223', 'c40-n151#2'),
      ...at('Brutus', 'Q223440', 'c40-p211'),
      ...at('Ammon', 'Q58373', 'c47-n75'),
      ...at('St. Angelo', 'Q486382', 'c41-n119'),
      ...at('Daniel', 'Q3093719', 'c43-n86'),
      ...at('Daniel', 'Q171724', 'c46-n159'),
      ...at('Richard the First', 'Q42305', 'c48-p55'),
      ...at('Chaldeans', 'Q200969', 'c43-p117'),
      ...at('Lombardy', 'Q854415', 'c45-p25', 'c45-p55'),
      ...at('Liber Pontificalis', 'Q309061', 'c47-n125'),
      ...at('Jacob a Vitriaco', 'Q654608', 'c47-n156'),
      ...at('Theophano', 'Q464081', 'c48-p42#1'),
      ...at('Anne', 'Q2042216', 'c48-p42'),
      ...at('Russia', 'Q1108445', 'c48-p55'),
      ...at('Alaric', 'Q110884', 'c39-p62'),
      ...at('Alaric', 'Q102371', 'c41-p69'),
      ...at('Notitia', 'Q641178', 'c39-n76'),
      ...at('Gabriel', 'Q81989', 'c40-n38'),
      ...at('Mars', 'Q112', 'c40-p63'),
      ...at('Salmas', 'Q605328', 'c40-n93'),
      ...at('Menander', 'Q118992', 'c40-p94'),
      ...at('Petra', 'Q5788', 'c47-p72'),
      ...at('Asseman', 'Q554853', 'c47-n195'),
      ...at('Tripoli', 'Q168954', 'c47-p173'),
      ...at('Hippo', 'Q858024', 'c41-n48#2'),
      ...at('Cæsarea', 'Q1309531', 'c41-p62'),
      ...at('Roger', 'Q193901', 'c41-n99'),
      ...at('Saturn', 'Q134388', 'c42-n55'),
      ...at('Soliman', 'Q8474', 'c42-n76'),
      ...at('Constantius', 'Q46418', 'c42-n133'),
      ...at('Heraclea', 'Q302511', 'c44-n27'),
      ...at('Luke', 'Q39939', 'c44-n176'),
      ...at('Eudoxia', 'Q2619547', 'c46-p73'),
      ...at('Epiphania', 'Q4809144', 'c46-n136'),
      ...at('Apollonius', 'Q180109', 'c47-p37'),
      ...at('Poland', 'Q577867', 'c48-p04'),
      ...at('Artemius', 'Q41620', 'c48-p19'),
      ...at('Porphyrogenitus', 'Q41608', 'c48-p39'),
      ...at('Romanus Argyrus', 'Q41657', 'c48-p49'),
      ...at('Anna', 'Q179284', 'c48-p53#2'),
      ...at('Rome', 'Q220', 'c48-p55'),
      ...at('Sergius and his companion Bacchus', 'Q140013', 'c46-n34'),
    },
  }),
  gibbon(5, {
    gutenberg: 735, first: 49, count: 10, written: 1787, published: 1788, appeared: '1788',
    // From Mahomet's birth (570) and the worship of images to the First Crusade (1099).
    era: [570, 1099],
    start: /^ {6}Chapter XLIX:/,
    // The volume's own cast (step 7, 15 December 2026; bibliotheca/data/cast/decline-and-fall-5.json) feeds the men,
    // places and works its sentences settle. The strings below are the book's alone. A bare royal name goes to the man
    // who bears it most often here (Leo VI, Constantine the Great, Basil I, Nicephorus Phocas, Romanus Diogenes, Gregory
    // II, Henry IV, Otho the Great, Charlemagne by his own name), and the others of the name are decided place by place
    // below it. Rome is the city of the popes, and Ancient Rome where the text looks back on the Republic and the
    // Caesars; Italy and Spain are the peninsulas, Syria the country of the Greeks and the caliphs, and Egypt medieval
    // Egypt from the conquest of Amrou, the Roman province before it and the Egypt of its own kings by places. Greece is
    // ancient Greece in its places and left elsewhere.
    // Germany is the Empire's ("the constitution of the Germanic body") and France the Kingdom of France; Charlemagne's
    // and the Merovingians' France, the kingdom of the East Franks and the Germany of the old peoples are decided by
    // places. Russia is the Russia of the princes of Kiow in the ninth to the eleventh century (Kievan Rus') in its
    // places; the Russia of Gibbon's and Milman's own century (Bayer's service, Coxe's travels, the empress) is the
    // Russian Empire. Poland is the dukes' and kings' of the tenth and eleventh centuries ("the dukes
    // of Poland and Bohemia", "the duke of Poland" of 1000), which the lake's Polish–Lithuanian Commonwealth (1569) is
    // not and its Kingdom of Poland (1025–1385) only in part, so it is left untagged. Francia is the France the crusaders
    // left (c58-n43, "qui in Francia residerant"), the Kingdom of France; Muscovy the realm whose dukes preserved the
    // Byzantine ceremonies "in the last age" (c53-p59), the century before Gibbon wrote: the Tsardom of Russia ("from 1547
    // to 1721", its entry), not the Grand Principality of Moscow. The University of Paris of Milman's note to chapter
    // LVIII (its students' joke "not later than A.D. 1200") is the Master Index's University of Paris, whose entry is the
    // university of 1150 to 1970 although Wikidata now prefers its refoundation of 1896 for the date (the data test
    // allows it, with this decision).
    // "Human rights" are men's as against God's ("the imperfection of human rights was supplied and armed by the
    // plenitude of divine power"), and "the dearest of human rights, religion and property": not the doctrine of the
    // lake's entry. "The triumph of Unitarianism" (c57-n103) is in Milman's note on "the religion of the Druses", not the
    // Christian movement of the lake's entry. Octavian, the grandson and heir of the Roman house, is tagged by his name as
    // pope, John XII, and not by his own (the second readers’ decision of 5 December 2026); "Cesar Octavian" (c51-n224)
    // is Augustus. The other peoples are counted and not linked, but the
    // Normans of Italy and of the crusade keep their entry (the second readers' decision of 5 December 2026, which a test
    // holds): the lake's Normans (Q83418) are the people of the Duchy of Normandy (English Wikipedia, Normans, revision
    // 1385903792), so chapter LV's, the Northmen of Russia and the Baltic, and those whose "destructive progress"
    // Charlemagne beheld before 911 (c49-p148) are left untagged.
    // "St. Martin" in Milman's notes is M. Saint-Martin, the editor of Le Beau. "G." is Guizot's and "M." Milman's signature.
    decisions: {
      Aaron: 'Q51676', Abbas: 'Q293599', 'Abbe de Mably': 'Q202555', 'Abbe de Vertot': 'Q1529470',
      Abdallah: 'Q423552', Abdalrahman: 'Q29000', Abdelaziz: 'Q307133', Abderame: 'Q29000',
      'Abdol Motalleb': 'Q380479', 'Abu Ayub': 'Q334813', 'Abu Sophian': 'Q335430', 'Abu Taher': 'Q325220',
      'Abu Taleb': 'Q297913', 'Abu Talib': 'Q297913', Abubeker: 'Q334923', Abulpharag: 'Q380295', Abydus: 'Q336446',
      Achelous: 'Q203923', Acre: 'Q126084', 'Acts of the Apostles': 'Q40309', Adam: 'Q70899', Adhemar: 'Q49967',
      'Administrando Imperio': 'Q463903', Administrat: 'Q463903', 'Administratione Imperii': 'Q463903',
      Adrian: 'Q103292', 'Adrian the First': 'Q103292', Aegean: 'Q34575', Agamemnon: 'Q128176', Agathias: 'Q233136',
      Agiles: 'Q4273', Agnellus: 'Q662424', Agrigentum: 'Q13678', 'Aix-la-Chapelle': 'Q1017', Akbah: 'Q423772',
      'Al Beidawi': 'Q287573', Alankavah: 'Q2504245', Alberic: 'Q506632', Alcoran: 'Q428', Alexander: 'Q8409',
      'Alexander Severus': 'Q1769', 'Alexander the Third': 'Q160116', Alexius: 'Q41600', 'Alexius Comnenus': 'Q41600',
      Algezire: 'Q484552', Ali: 'Q39619', Almansor: 'Q31066', Almus: 'Q250708', Amiens: 'Q41604', Amina: 'Q257935',
      Ammian: 'Q172198', Anacletus: 'Q314025', Anastasius: 'Q125984', Anbar: 'Q2829204', Andalusia: 'Q123559',
      Andronicus: 'Q41830', Anjou: 'Q107426', Anna: 'Q179284', Anne: 'Q179284', Antwerp: 'Q12892', Apennine: 'Q1285',
      Aphdal: 'Q551601', Apocalypse: 'Q42040', Apollo: 'Q37340', Apollonius: 'Q180109', Aquitain: 'Q7703611',
      Arbela: 'Q132754', Arcadius: 'Q159369', 'Archbishop Baldric': 'Q804774', Archipelago: 'Q34575',
      Ardennes: 'Q151985', Argos: 'Q189901', Arnobius: 'Q342416', Arnulph: 'Q154936', Arragon: 'Q199442',
      Artavasdes: 'Q235097', Asia: 'Q48', Assyria: 'Q3627700', Athenaeus: 'Q294923', Athos: 'Q130321',
      Attila: 'Q36724', Augustin: 'Q8018', Augustus: 'Q1405', Austrasia: 'Q105098', Awsites: 'Q777586',
      Azzo: 'Q706730', Balch: 'Q182159', Baldric: 'Q804774', Baldwin: 'Q51717', Banduri: 'Q1091050',
      Baratier: 'Q95831', Bartolus: 'Q439050', Basil: 'Q41592', Basilacius: 'Q195670', Basiliscus: 'Q193056',
      Bayle: 'Q214816', Beausobre: 'Q608155', Beder: 'Q486124', Beidawi: 'Q287573', Belisarius: 'Q174943',
      Beretti: 'Q11762604', Bernard: 'Q188411', Bertha: 'Q60040730', 'Besançon': 'Q37776', Bianchini: 'Q1440942',
      Blondel: 'Q330538', Bodleian: 'Q82133', Boetica: 'Q219415', Bohadin: 'Q253568', Bohemond: 'Q220806',
      Bongarsius: 'Q1440822', Borak: 'Q332242', Borneo: 'Q36117', Botoniates: 'Q41689', Bouillon: 'Q843310',
      Boulogne: 'Q81997', Bouquet: 'Q268093', Bourbon: 'Q58389', Bourdeaux: 'Q1479', Brandenburgh: 'Q148499',
      Brosses: 'Q725718', Bryennius: 'Q1246496', Buda: 'Q193478', Burckhardt: 'Q39691', Burnet: 'Q2250014',
      Cadmus: 'Q27613', Caesarea: 'Q319242', Cahina: 'Q284295', Calabria: 'Q1458', Caled: 'Q26918', Calvin: 'Q37577',
      Camden: 'Q364239', Cannae: 'Q568611', Capetian: 'Q179544', Caracalla: 'Q1446',
      Carbeas: 'Q3082181', Cardonne: 'Q3022657', Carloman: 'Q191003', Carthagena: 'Q2727884', Casaub: 'Q436002',
      Cashgar: 'Q170521', Cassiodorus: 'Q192365', Castille: 'Q217196', 'Castle of St. Angelo': 'Q486382',
      Catana: 'Q1903', Cato: 'Q193506', Cava: 'Q20410033', 'Ceremoniale Aulae Byzant': 'Q2336046',
      'Cesar Octavian': 'Q1405', Chaibar: 'Q27125', Chalcedon: 'Q337381', Chalcis: 'Q979091', Chardin: 'Q714834',
      Charegites: 'Q581780', Charles: 'Q3301', 'Charles Martel': 'Q3301', 'Charles du Fresne du Cange': 'Q442240',
      Charrae: 'Q3660711', Cherson: 'Q638445', Childeric: 'Q295157', Chosroes: 'Q212732',
      'Chosroes Nushirvan': 'Q207381', Chrysopolis: 'Q3515347', Chrysostom: 'Q43706', Civitella: 'Q61100',
      Clarke: 'Q962778', Claudian: 'Q205947', Claudius: 'Q1411', Clermont: 'Q42168', Clovis: 'Q82339',
      Cogni: 'Q79857', Coliseum: 'Q10285', Columella: 'Q318317', Comana: 'Q2140586', Conde: 'Q2362149',
      Constance: 'Q3834', Constans: 'Q41613', Constantia: 'Q170335', Constantine: 'Q8413', Corduba: 'Q5818',
      Corfu: 'Q121378', Corinth: 'Q1363688', Cotelier: 'Q1054508', 'Council of Nice': 'Q133331',
      'Count Baldwin': 'Q51717', 'Count Julian': 'Q2990983', 'Count Raymond': 'Q299612', Coxe: 'Q2614067',
      Crescentius: 'Q178289', Crusades: 'Q12546', Curland: 'Q185072', Cutulmish: 'Q2720703', Cyclades: 'Q171132',
      Cyril: 'Q44079', Cyropaedia: 'Q1145374', Cyrrhus: 'Q536924', Cyrus: 'Q8423', Cyzicus: 'Q615449',
      'Cæsarea': 'Q319242', Dacier: 'Q518173', Dagobert: 'Q109860', Damascen: 'Q51884', Dandulus: 'Q353193',
      Daniel: 'Q171724', Danielis: 'Q3294742', Dardania: 'Q827501', Darius: 'Q44387', David: 'Q41370',
      Deipnosophist: 'Q1244416', Delisle: 'Q1389662', Derar: 'Q12220516', Desiderius: 'Q297520',
      Deuteronomy: 'Q42614', Dioclesian: 'Q43107', Diocletian: 'Q43107', Diodor: 'Q171241', Dion: 'Q185223',
      'Dion Cassius': 'Q185223', 'Dion. Cassius': 'Q185223', Dionysius: 'Q1226993', Dodwell: 'Q3132744',
      Dorylaeum: 'Q1250866', Dow: 'Q2833104', Drogo: 'Q426192', Dupin: 'Q3261837', 'Eastern empire': 'Q12544',
      Ebro: 'Q10965', Edris: 'Q438601', 'Edward I': 'Q57798', 'Edward VI': 'Q83229', Egypt: 'Q11696332',
      Elzevir: 'Q602323', Enoch: 'Q213027', Epidamnus: 'Q83285', Epiphanius: 'Q313922', Epirus: 'Q565751',
      Este: 'Q34607', Eudes: 'Q269536', Eudocia: 'Q232223', Eusebius: 'Q142999', Eustathius: 'Q453465',
      Eutychius: 'Q1378989', Evagrius: 'Q365678', Fabricius: 'Q61894', Fatima: 'Q180123', Fatimite: 'Q160307',
      Fatimites: 'Q160307', Ferrara: 'Q13362', Firouz: 'Q1362174', Fischer: 'Q4485192', Flanders: 'Q157070',
      Fleury: 'Q929742', Forster: 'Q60082641', 'Fra Paolo': 'Q1349158', Fraehn: 'Q77445', France: 'Q70972',
      Francia: 'Q70972', Frankfort: 'Q1794', Fredegarius: 'Q947108', Frederic: 'Q79789', 'Frederic I': 'Q79789',
      'Frederic the First': 'Q79789', Freret: 'Q320870', 'Friar Bacon': 'Q171677', Fulcher: 'Q5630',
      Gabriel: 'Q81989', Gagnier: 'Q13522418', Gaillard: 'Q3093558', Galatia: 'Q26847', Gallicia: 'Q369692',
      Gassan: 'Q733668', Gatterer: 'Q68320', Gaubil: 'Q586221', Geisa: 'Q298298', Genesius: 'Q385651',
      'George Palaeologus': 'Q2618491', Germania: 'Q62646', Germany: 'Q12548', Gibbon: 'Q161841', Glaber: 'Q708539',
      Glycas: 'Q581550', Gnosticism: 'Q48420', Goar: 'Q3159003', Godfrey: 'Q76721', 'Gog and Magog': 'Q629060',
      Gratian: 'Q549041', Gregor: 'Q133063', Gregory: 'Q103321', 'Gregory I': 'Q42827', 'Gregory II': 'Q103321',
      'Gregory the Great': 'Q42827', 'Gregory the Second': 'Q103321', Gronov: 'Q642604', Guibert: 'Q4289',
      Guibertus: 'Q4289', Guicciardini: 'Q44601', Guignes: 'Q1708317', Guiscard: 'Q203792', Guizot: 'Q157324',
      'Gulf of Finland': 'Q14686', Hadrian: 'Q1427', Hakem: 'Q342137', Hallam: 'Q1234977', Halle: 'Q2814',
      Halys: 'Q257785', Hamadanites: 'Q837187', Hamburgh: 'Q1055', Hamza: 'Q770033', Hannibal: 'Q36456',
      Haran: 'Q3660711', Harun: 'Q131002', 'Harun Al Rashid': 'Q131002', 'Harun al Rashid': 'Q131002', Hase: 'Q70329',
      Hashem: 'Q553241', Hashemites: 'Q4987', Hassan: 'Q182914', Heliopolis: 'Q178835', Helots: 'Q462484',
      Hems: 'Q131301', Henda: 'Q1093767', Henry: 'Q60094', 'Henry I': 'Q150620', 'Henry the Fourth': 'Q60094',
      'Henry the Sixth': 'Q150953', 'Henry the Third': 'Q153023', Heraclea: 'Q302511', Heraclius: 'Q41852',
      Hercules: 'Q122248', Hierapolis: 'Q1400802', 'Hilary of Poitiers': 'Q44344', Hincmar: 'Q712257',
      Hindostan: 'Q60140', Hira: 'Q310799', Hobhouse: 'Q332595', Holwan: 'Q1625297', 'Holy Sepulchre': 'Q187702',
      Honain: 'Q2300090', Honorius: 'Q159798', Hosein: 'Q112128', Hugh: 'Q328755', 'Hugh Capet': 'Q159575',
      'Hugh the Great': 'Q328755', Hugo: 'Q378763', Hume: 'Q37160', Humphrey: 'Q982697', Hyde: 'Q641882',
      Iconium: 'Q79857', Igor: 'Q203501', India: 'Q60140', Ingulphus: 'Q947245', Institutes: 'Q1055599',
      'Ionian Sea': 'Q37495', Irak: 'Q3627700', Irene: 'Q206737', Isaac: 'Q37135', 'Isaac Newton': 'Q935',
      Isauria: 'Q914218', 'Isidore Pacensis': 'Q19060329', 'Isidore of Badajoz': 'Q19060329', Ismael: 'Q470988',
      Isocrates: 'Q221182', Istria: 'Q639912', Italia: 'Q145694', Italy: 'Q145694', Jaafar: 'Q1147498',
      Jabalah: 'Q2083483', Jacob: 'Q45261', Jacobite: 'Q210540', Jacobites: 'Q210540',
      'Jacobus de Vitriaco': 'Q654608', 'Jacques de Vitry': 'Q654608', 'James Gronovius': 'Q642604',
      'James II': 'Q126188', 'James a Vitriaco': 'Q654608', 'James de Vitry': 'Q654608', Jaroslaus: 'Q188943',
      Jauffer: 'Q1147498', Jerom: 'Q44248', Jerome: 'Q44248', 'John Malala': 'Q312491', 'John Sagorninus': 'Q3768443',
      'John the Baptist': 'Q40662', Johnson: 'Q183266', Joinville: 'Q328747', Josephus: 'Q134461', Joshua: 'Q47680',
      Judah: 'Q48685', Julian: 'Q2990983', Justinian: 'Q41866', Katona: 'Q1105585', Kemaleddin: 'Q846536',
      Kerman: 'Q171714', Khaled: 'Q26918', 'Kilidge-Arslan': 'Q345544', 'Kilidje Arslan': 'Q345544',
      Kinnisrin: 'Q979091', Kinnoge: 'Q614890', Kirman: 'Q171714', Klaproth: 'Q77068', 'La Roque': 'Q3175511',
      Laconia: 'Q11931074', Lactantius: 'Q209102', Lampridius: 'Q833542', Laodicea: 'Q200030', Lardner: 'Q6969728',
      Latium: 'Q1048669', Launoy: 'Q6171754', 'Le Beau': 'Q2959595', 'Le Blanc': 'Q21441138', 'Le Clerc': 'Q116022',
      Lenfant: 'Q6120679', Leo: 'Q41618', 'Leo Grammaticus': 'Q1625599', 'Leo the Fourth': 'Q228205',
      'Leo the Third': 'Q31755', Leon: 'Q175276', Leucadia: 'Q190138', Leveque: 'Q3382927', Levesque: 'Q3382927',
      Lewis: 'Q43974', 'Lewis II': 'Q215204', 'Lewis the Fat': 'Q165883', 'Lewis the Pious': 'Q43974',
      'Lewis the Second': 'Q215204', Limborch: 'Q691944', Longuerue: 'Q3261757', Lorraine: 'Q155019',
      Lothaire: 'Q77189', 'Lothaire the Second': 'Q77189', 'Louis VI': 'Q165883', 'Louis the Fat': 'Q165883',
      'Louis the Pious': 'Q43974', 'Louis the Sixth': 'Q165883', 'Low Countries': 'Q476033', Lucania: 'Q1452',
      'Lucas Holstenius': 'Q322331', Lucca: 'Q13373', Luther: 'Q9554', Luxemburgh: 'Q5177890', Lychnidus: 'Q1456371',
      Lycia: 'Q18927', Lycurgus: 'Q211326', Mahadi: 'Q293482', Mahadia: 'Q466054', Mahmud: 'Q189271',
      'Mahmud the Gaznevide': 'Q189271', Mahomet: 'Q9458', Maillet: 'Q2896680', Majo: 'Q578280', Malazkerd: 'Q746811',
      Malcolm: 'Q1700959', Malek: 'Q311482', 'Malte Brun': 'Q980235', Manasses: 'Q561934', Maniaces: 'Q367718',
      Mansi: 'Q939189', Mantua: 'Q6247', Manuel: 'Q41610', Mariana: 'Q939889', Marius: 'Q177975',
      'Mark Antony': 'Q51673', Marmol: 'Q3074895', Marsham: 'Q7527919', Marsigli: 'Q470543', Martin: 'Q133704',
      'Martin of Tours': 'Q133704', Martyropolis: 'Q945404', Maru: 'Q193325', Massoud: 'Q936594', Maurice: 'Q181764',
      Meander: 'Q211089', Melo: 'Q168393', Menander: 'Q118992', Mentz: 'Q1720', Merab: 'Q335478', Merida: 'Q1583842',
      Merou: 'Q193325', Merovingians: 'Q59488', Mervan: 'Q128371', Meursius: 'Q547901', Michael: 'Q210564',
      Michaelis: 'Q68133', Michaud: 'Q1041329', Milan: 'Q490', Moawiyah: 'Q181154', Moctader: 'Q201465',
      Mohammed: 'Q9458', Mokawkas: 'Q1651009', Montasser: 'Q284012', Moravia: 'Q43266', Moses: 'Q9077',
      Moslemah: 'Q31974', Motassem: 'Q284550', Motaz: 'Q281989', 'Mount Athos': 'Q130321',
      'Mount Garganus': 'Q763332', 'Mount Haemus': 'Q170427', 'Mount Hera': 'Q850602', Muratori: 'Q471529',
      Musa: 'Q301261', Muscovy: 'Q186096', Narbonnese: 'Q26897', Narni: 'Q10866',
      Navarre: 'Q200262', Necker: 'Q123062', Nehavend: 'Q603549', 'Neo-Caesarea': 'Q513980', Neptune: 'Q3954',
      Nestor: 'Q320935', Nicephor: 'Q41625', Nicephorus: 'Q41625', 'Nicephorus Bryennius': 'Q383003',
      Nicetas: 'Q297340', Nicopolis: 'Q943637', Nismes: 'Q42807', Nissa: 'Q129259', Nizam: 'Q298427',
      Nocera: 'Q51933', Novogorod: 'Q2235', Numidia: 'Q12901244', Nuremberg: 'Q2090', Obeidollah: 'Q2617539',
      Olearius: 'Q76363', Oleg: 'Q6131983', Olga: 'Q193198', Omar: 'Q8467', Ommiyah: 'Q2746812', Orosius: 'Q311456',
      Ossian: 'Q15837802', Othman: 'Q37731', Otho: 'Q43915', 'Otho the First': 'Q43915', 'Otho the Great': 'Q43915',
      'Otho the Third': 'Q151090', Otter: 'Q16650110', Pagi: 'Q4775521', Patrae: 'Q133123', Pausanias: 'Q192931',
      Pekin: 'Q956', Pelagius: 'Q14655', Pelops: 'Q192485', Pentapolis: 'Q1746044', Pepin: 'Q81212',
      Pergamus: 'Q18986', Pericles: 'Q80398', Peristhlaba: 'Q243616', Petavius: 'Q1187608', Peter: 'Q311845',
      Petra: 'Q5788', Pfeffel: 'Q2964980', Phasis: 'Q203409', Phidias: 'Q177302', Philip: 'Q58907',
      'Philip the First': 'Q58907', Philopoemen: 'Q366117', Philostorg: 'Q380943', Photius: 'Q243187',
      Picardy: 'Q1249603', Placentia: 'Q13329', Plautus: 'Q47160', Plin: 'Q82778', Po: 'Q643', Pocock: 'Q1748131',
      Poitiers: 'Q6616', 'Pomponius Mela': 'Q297515', 'Pope Adrian': 'Q103292', 'Pope Adrian the First': 'Q103292',
      Porphyry: 'Q203445', Prideaux: 'Q5941597', Procop: 'Q186153', Procopius: 'Q186153', Puy: 'Q184359',
      Pyrrhus: 'Q172353', 'Queen Elizabeth': 'Q7207', Quintilian: 'Q193769', Radulph: 'Q266447', Rainulf: 'Q559516',
      Rashid: 'Q131002', Raumer: 'Q70855', Raymond: 'Q299612', 'Raymond of Tholouse': 'Q299612', Raynal: 'Q727782',
      Reggio: 'Q8471', Rei: 'Q636188', Renaudot: 'Q710804', Rimini: 'Q13369', Robert: 'Q203792',
      'Robert Guiscard': 'Q203792', Robertson: 'Q1113461', Roderic: 'Q243573', Roger: 'Q193901', Roma: 'Q220',
      Romagna: 'Q244482', Romanus: 'Q41834', 'Romanus Diogenes': 'Q41834', Rome: 'Q220',
      'Romuald of Salerno': 'Q1095179', Roum: 'Q975405', Ruric: 'Q7990', Rustam: 'Q937670', Rycaut: 'Q3372144',
      Saana: 'Q2471', Sabianism: 'Q2144747', Sacy: 'Q507774', Sagorninus: 'Q3768443', Sale: 'Q5544232',
      Salmas: 'Q605328', Samara: 'Q170047', Sanut: 'Q1898561', Saone: 'Q187834', Sardinia: 'Q1462',
      Sarmatia: 'Q2528503', Sassanides: 'Q83891', Savary: 'Q2627488', Savigny: 'Q76892', Schlosser: 'Q67667',
      Schmidt: 'Q1927962', Scutari: 'Q326339', Sebectagi: 'Q32853', Seine: 'Q1471', Selden: 'Q735697',
      Selinus: 'Q952173', Seljukides: 'Q3708255', Serapis: 'Q214554', Seth: 'Q107626', Shaw: 'Q3525561',
      'Shaw Abbas': 'Q171349', Sidon: 'Q163490', Sienna: 'Q2751', Sihon: 'Q483159', Silesia: 'Q81720',
      Silvester: 'Q47149', Simeon: 'Q192264', Simon: 'Q1345478', 'Simon Metaphrastes': 'Q439491',
      'Simon the Metaphrast': 'Q439491', Sirmond: 'Q352520', Socrates: 'Q913', Soissons: 'Q167152',
      Soliman: 'Q730338', Solon: 'Q133337', Sonna: 'Q234764', Sophronius: 'Q317773', Sozopetra: 'Q18280896',
      Spain: 'Q12837', Spanheim: 'Q325341', Spitalfields: 'Q123219', 'St. Andrew': 'Q43399',
      'St. Andrew the Apostle': 'Q43399', 'St. Basil': 'Q44258', 'St. Bernard': 'Q188411', 'St. George': 'Q48438',
      'St. Luke': 'Q128538', 'St. Martin of Tours': 'Q133704', 'St. Maurice': 'Q316599', 'St. Michael': 'Q45581',
      'St. Peter': 'Q33923', 'St. Sophia': 'Q12506', 'St. Theodore': 'Q2363350', Stephen: 'Q316006',
      'Stephen of Chartres': 'Q316006', 'Stephen the Third': 'Q211789', Strasburg: 'Q6602', Stritter: 'Q15060970',
      Struvius: 'Q1016438', Strymon: 'Q204127', Sueton: 'Q10133', Sufetula: 'Q1536583', Susa: 'Q180773',
      Swinburne: 'Q2413284', Syria: 'Q13415123', Tadmor: 'Q5747', Tagus: 'Q14294', Taherites: 'Q373981',
      Taitsong: 'Q9701', Tamerlane: 'Q8462', Tancred: 'Q51720', Tarik: 'Q230497', Tasso: 'Q168962', Tauris: 'Q80053',
      Tavernier: 'Q145030', Tayef: 'Q182640', Telha: 'Q1647787', Tephrice: 'Q743587', Thames: 'Q19686',
      Thapsacus: 'Q1284954', Thebais: 'Q768515', Thebes: 'Q11225429', Theobald: 'Q3322658', Theodemir: 'Q1236376',
      Gengiscan: 'Q720', Assemanni: 'Q554853', Heineccius: 'Q65409',
      Theodora: 'Q230001', Theodoret: 'Q317029', Theodoric: 'Q105105', Theodosius: 'Q46696', Theophan: 'Q297584',
      Theophanes: 'Q297584', Theophano: 'Q464081', Theophilus: 'Q60199', Thevenot: 'Q956547', Tholouse: 'Q7880',
      Thomassin: 'Q943337', Thoulouse: 'Q7880', Thuanus: 'Q1312086', Thule: 'Q671008', Tiberias: 'Q151920',
      Tiberius: 'Q1407', Tillemont: 'Q1361139', Titus: 'Q1421', Togrul: 'Q144565', Transylvania: 'Q39473',
      Tripoli: 'Q3579', Troyes: 'Q5489', Turin: 'Q495', 'University of Paris': 'Q209842', 'Upper Egypt': 'Q203751',
      Urban: 'Q30578', Usher: 'Q333481', Utica: 'Q166523', Valens: 'Q172471', Valla: 'Q214115', Vell: 'Q316098',
      Venusia: 'Q52691', Verdun: 'Q154748', Vermandois: 'Q328755', Vienna: 'Q1741', 'Virgin Mary': 'Q345',
      Vitriaco: 'Q654608', Vossius: 'Q785925', Walid: 'Q284003', Watson: 'Q7329838', Wesseling: 'Q1443967',
      Wessex: 'Q105313', 'Western empire': 'Q42834', Wetstein: 'Q124713', Wilken: 'Q110207', 'William I': 'Q367415',
      'William II': 'Q367387', 'William Jones': 'Q273969', 'William Rufus': 'Q102005', 'William of Apulia': 'Q168443',
      'William of Malmsbury': 'Q345524', 'William the Bad': 'Q367415', 'William the First': 'Q367415',
      'William the Second': 'Q367387', Wiscard: 'Q203792', Witikind: 'Q320348', Wolf: 'Q95322', Wotton: 'Q3404845',
      Xerxes: 'Q129165', Yathreb: 'Q35484', Yermouk: 'Q194226', Yermuk: 'Q194226', Yezid: 'Q217442', Zeid: 'Q34418',
      Zeineb: 'Q144396', Zeirides: 'Q205718', Zendavesta: 'Q83426', Zenobia: 'Q189705',
      Zobeir: 'Q293565', Zuinglius: 'Q123034', 'castle of St. Angelo': 'Q486382', 'council of Nice': 'Q133331',
      crusades: 'Q12546', 'eastern empire': 'Q12544', 'empire of the East': 'Q12544', 'empire of the West': 'Q42834',
      'holy sepulchre': 'Q187702',
      // Left out of this book altogether: the peoples (Goths, Visigoths, Vandals), counted and not linked, as in
      // the earlier volumes; Jacobitism (the Stuarts' party: the Jacobites here are the church of Jacob Baradaeus); and
      // modern Syria.
      Q42193: null, Q23693: null, Q42211: null, Q212983: null, Q858: null,
      ...untag('Afer', 'Alcaeus', 'Amid', 'Burgundy', 'Caesar', 'Carte', 'Claudius Rich', 'Conrad', 'Constantinus',
      'Curopalata', 'Dane', 'Don Quixote', 'Dromones', 'Franciscan', 'Frisingen', 'Gentoos', 'George', 'Gerard',
      'Gulf', 'Itinerary', 'John', 'John, or Mansur', 'Levant', 'Life of Charlemagne', 'Lombardy', 'Macedonian',
      'Mansur', 'Memoirs', 'Mercator', 'Normans, the Hungarians', 'Normans, who had so long', 'Octavian', 'Pharaohs',
      'Poland', 'Pope Alexander', 'Rome, Italy', 'Russians and Normans', 'Sergius', 'Sicard', 'Siculus', 'Sir',
      'Sophia', 'Spaniard', 'Specimen Historiae Arabum', 'St. Martin', 'Swedes and Normans', 'Teutonici', 'Thomas',
      'Tudele', 'Unitarianism', 'Waset', 'Werdan', 'enriched by the Normans', 'human rights',
      'progress of the Normans', 'same people as the Normans'),
      // Leo → Q31755 (17): Leo III the Isaurian
      ...at('Leo', 'Q31755', 'c49-n19', 'c49-p23#2', 'c49-p27#1', 'c49-p27#2', 'c49-p27#3', 'c49-n30', 'c49-n31', 'c49-n33', 'c49-p44#1', 'c49-p44#2', 'c49-p44#3', 'c49-p49#1', 'c49-p49#2', 'c49-n53', 'c49-n54', 'c49-p62', 'c52-p16'),
      // Leo → Q41645 (1): Leo IV the Chazar, the son of Copronymus
      ...at('Leo', 'Q41645', 'c53-p69'),
      // Leo → Q41641 (2): Leo V the Armenian
      ...at('Leo', 'Q41641', 'c54-p14', 'c49-p102'),
      // Leo → Q132086 (7): Pope Leo III, who crowned Charlemagne
      ...at('Leo', 'Q132086', 'c49-n120', 'c49-p116#1', 'c49-p116#2', 'c49-p116#3', 'c49-p116#4', 'c49-p116#5', 'c49-p116#6'),
      // Leo → Q228205 (5): Pope Leo IV, who walled the Vatican
      ...at('Leo', 'Q228205', 'c49-n171#2', 'c52-p115#2', 'c52-p118#1', 'c52-p118#2', 'c52-p118#4'),
      // Leo the Fourth → Q228205 (2): Pope Leo IV, not the emperor
      ...at('Leo the Fourth', 'Q228205', 'c52-p115', 'c52-p118'),
      // Leo the Fourth → Q41645 (1): the emperor Leo IV
      ...at('Leo the Fourth', 'Q41645', 'c49-p101'),
      // Leo → Q58559 (4): Pope Leo IX, taken by the Normans at Civitella
      ...at('Leo', 'Q58559', 'c56-p37#2', 'c56-p42', 'c56-n43', 'c56-n52'),
      // Leo → Q49237 (2): Pope Leo X
      ...at('Leo', 'Q49237', 'c49-n98', 'c51-n181#2'),
      // Leo → Q332790 (2): Leo Africanus, the geographer
      ...at('Leo', 'Q332790', 'c51-n181#3', 'c51-n213#2'),
      // Leo → Q681601 (3): Leo the Philosopher, archbishop of Thessalonica
      ...at('Leo', 'Q681601', 'c53-p128#1', 'c53-n129#1', 'c53-n129#2'),
      // Leo → Q362589 (5): Leo the Deacon
      ...at('Leo', 'Q362589', 'c52-n160#1', 'c52-n160#2', 'c52-n162#1', 'c55-n87#2', 'c56-n28'),
      // Leo → untagged (1): Leo of Ostia, the chronicler of Cassino (no name of the volume brings him, or it, into the lake)
      ...at('Leo', null, 'c56-n32'),
      // Leo → untagged (1): Leo, archbishop of Ravenna
      ...at('Leo', null, 'c49-n90'),
      // Leo → Q183776 (1): Leo I the emperor (A.D. 470)
      ...at('Leo', 'Q183776', 'c53-n53'),
      // Constantine → Q41635 (8): Constantine V Copronymus
      ...at('Constantine', 'Q41635', 'c49-p23#1', 'c49-p23#2', 'c49-p101', 'c49-n54#2', 'c49-p27', 'c49-n30', 'c49-n31', 'c54-p27'),
      // Constantine the Fourth → Q41635 (1): the father of Leo IV, whom the sentence means, is Constantine V Copronymus
      ...at('Constantine the Fourth', 'Q41635', 'c53-p69'),
      // Constantine → Q41615 (2): Constantine III, the eldest son of Heraclius
      ...at('Constantine', 'Q41615', 'c51-p111', 'c51-n113#2'),
      // Constantine → Q41608 (27): Constantine VII Porphyrogenitus
      ...at('Constantine', 'Q41608', 'c51-n122', 'c53-p01#2', 'c53-p01#3', 'c53-n03', 'c53-n05', 'c53-p09#1', 'c53-p09#2', 'c53-p09#3', 'c53-n15', 'c53-n20', 'c53-n26', 'c53-n45', 'c53-p69#1', 'c53-n74', 'c53-p93#2', 'c53-p93#3', 'c53-n94', 'c53-n97', 'c53-n107', 'c53-p109', 'c55-n24#1', 'c55-n24#2', 'c55-n61', 'c55-p62', 'c55-n68', 'c56-n31', 'c57-n07'),
      // Constantine → Q41605 (2): Constantine IV Pogonatus, the grandson’s son of Heraclius
      ...at('Constantine', 'Q41605', 'c52-n06', 'c55-p01#1'),
      // Constantine → Q41661 (2): Constantine VI, the son of Irene
      ...at('Constantine', 'Q41661', 'c52-p100#1', 'c52-p100#2'),
      // Constantine → Q323972 (4): Constantine Sylvanus, the founder of the Paulicians
      ...at('Constantine', 'Q323972', 'c54-p03#1', 'c54-p03#2', 'c54-p03#3', 'c54-p14'),
      // Constantine → Q30594 (3): Constantine IX Monomachus
      ...at('Constantine', 'Q30594', 'c57-n103#3', 'c56-p37#2', 'c56-p42#1'),
      // Constantine → untagged (1): Constantine the African (no name of the volume brings him, or it, into the lake)
      ...at('Constantine', null, 'c56-p59'),
      // Constantine → Q727828 (2): the son of Michael VII, betrothed to Guiscard’s daughter
      ...at('Constantine', 'Q727828', 'c56-p75#1', 'c56-p75#2'),
      // Constantine → untagged (1): Constantine X Ducas (no name of the volume brings him, or it, into the lake)
      ...at('Constantine', null, 'c57-n53'),
      // Constantine → untagged (3): Constantine l’Empereur the Hebraist, and the emperor of a letter which the note leaves between two
      ...at('Constantine', null, 'c53-n44', 'c57-n103#1', 'c57-n103#2'),
      // Gregory → untagged (2): "the second and third Gregory", two popes in one name
      ...at('Gregory', null, 'c49-p36', 'c49-p49#2'),
      // Gregory → Q103268 (1): the note corrects "the first" to Gregory III
      ...at('Gregory', 'Q103268', 'c49-p68'),
      // Gregory → Q133063 (6): Pope Gregory VII
      ...at('Gregory', 'Q133063', 'c56-p102#2', 'c56-p102#3', 'c56-p102#4', 'c56-p102#5', 'c56-p110', 'c58-p15'),
      // Gregory → Q718985 (5): the præfect of Africa slain at Sufetula
      ...at('Gregory', 'Q718985', 'c51-p178#1', 'c51-p178#2', 'c51-n182', 'c51-p183#1', 'c51-p183#2'),
      // Gregory → Q337537 (2): Gregory Thaumaturgus, bishop of Neo-Cæsarea
      ...at('Gregory', 'Q337537', 'c54-p14', 'c54-n18#1'),
      // Gregor → Q133063 (2): the letters of Pope Gregory VII
      ...at('Gregor', 'Q133063', 'c51-n275', 'c58-n07'),
      // Greg → Q44011 (1): Gregory Nazianzen
      ...at('Greg', 'Q44011', 'c50-n207'),
      // Adrian → Q1427 (1): the temple of the emperor Hadrian at Cyzicus
      ...at('Adrian', 'Q1427', 'c53-n40'),
      // Hadrian → Q103292 (4): Pope Adrian I
      ...at('Hadrian', 'Q103292', 'c49-n89', 'c49-n108', 'c49-n114', 'c49-n120'),
      // Stephen → Q211789 (3): the pope who crossed the Alps to Pepin, now numbered Stephen II
      ...at('Stephen', 'Q211789', 'c49-p68#2', 'c49-p68#3', 'c49-p84'),
      // Stephen the Third → Q211789 (2): the pope who crossed the Alps to Pepin, now numbered Stephen II
      ...at('Stephen the Third', 'Q211789', 'c49-p68', 'c49-p75'),
      // Stephen IV → Q320531 (1): the pope who opposed the Lombard marriage, now numbered Stephen III
      ...at('Stephen IV', 'Q320531', 'c49-n72'),
      // Stephanus III → Q211789 (1): the successor of Zachary in the Codex, now numbered Stephen II
      ...at('Stephanus III', 'Q211789', 'c49-n42'),
      // Stephanus IV → Q320531 (1): the successor of Paul in the Codex, now numbered Stephen III
      ...at('Stephanus IV', 'Q320531', 'c49-n42'),
      // Stephen → untagged (3): Stephen of Perche, Stephen of Albemarle, and the saint of the gate of Jerusalem
      ...at('Stephen', null, 'c56-n157', 'c58-n109', 'c58-p155'),
      // Charles → Q3044 (2): Charlemagne
      ...at('Charles', 'Q3044', 'c49-p116', 'c49-n162'),
      // Charles → Q155669 (4): the emperor Charles IV
      ...at('Charles', 'Q155669', 'c49-p201#2', 'c49-p201#3', 'c49-p204#1', 'c49-p208'),
      // Carloman → Q83066 (3): Coloman king of Hungary, as the note says
      ...at('Carloman', 'Q83066', 'c58-p82#1', 'c58-p82#2', 'c58-n83'),
      // Pepin → Q91392 (2): "the elder Pepin", of Herstal
      ...at('Pepin', 'Q91392', 'c52-p36', 'c52-p45'),
      // Otho → untagged (1): Otho the Illustrious, duke of Saxony, the father of Henry the Fowler (no name of the volume brings him, or it, into the lake)
      ...at('Otho', null, 'c49-n157'),
      // Otho → untagged (1): "the second Otho" (no name of the volume brings him, or it, into the lake)
      ...at('Otho', null, 'c49-p178#4'),
      // Otho → Q151090 (2): Otho the Third
      ...at('Otho', 'Q151090', 'c49-p178#6', 'c53-p70#2'),
      // Otho → Q435942 (3): Otho, bishop of Frisingen, the historian
      ...at('Otho', 'Q435942', 'c58-n54', 'c49-n190', 'c56-n141'),
      // Henry → Q150620 (2): Henry the Fowler
      ...at('Henry', 'Q150620', 'c55-p46#2', 'c55-p46#3'),
      // Henry I → Q150620 (1): Henry I the Fowler, king of Germany
      ...at('Henry I', 'Q150620', 'c49-n159'),
      // Henry I → untagged (1): Henry I king of France (no name of the volume brings him, or it, into the lake)
      ...at('Henry I', null, 'c53-p70'),
      // Henry I → untagged (1): Henry I king of England (no name of the volume brings him, or it, into the lake)
      ...at('Henry I', null, 'c56-n116'),
      // Henry the Third → Q60094 (1): "Henry the Third or Fourth", the king of Germany and Italy who is the fourth of the name
      ...at('Henry the Third', 'Q60094', 'c56-p102'),
      // Henry the Fourth → untagged (1): Shakespeare’s play, its First Part
      ...at('Henry the Fourth', null, 'c58-n27'),
      // Henry → Q153023 (1): Henry III, who sent the Germans of Civitella
      ...at('Henry', 'Q153023', 'c56-p42'),
      // Henry → Q150953 (3): the emperor Henry VI
      ...at('Henry', 'Q150953', 'c56-p167#1', 'c56-p167#2', 'c56-n171'),
      // Henry → untagged (3): Henry Valesius and Henry Brencman
      ...at('Henry', null, 'c53-n08', 'c56-n07', 'c56-n62'),
      // Lewis → Q215204 (3): the emperor Lewis II, who took Bari
      ...at('Lewis', 'Q215204', 'c56-p01#1', 'c56-p01#2', 'c56-p06'),
      // Lewis → untagged (1): Lewis the Child, the son of Arnulph (no name of the volume brings him, or it, into the lake)
      ...at('Lewis', null, 'c55-p39'),
      // Lothaire → Q150735 (2): the emperor Lothaire I
      ...at('Lothaire', 'Q150735', 'c49-p153#1', 'c49-p153#2'),
      // Conrad → untagged (1): Conrad the Red, duke of the Franconians, slain at the Lech (no name of the volume brings him, or it, into the lake)
      ...at('Conrad', null, 'c55-p46'),
      // Conrad → untagged (1): Conrad, the rebel son of Henry IV (no name of the volume brings him, or it, into the lake)
      ...at('Conrad', null, 'c58-p06'),
      // Robert → Q220994 (5): Robert duke of Normandy
      ...at('Robert', 'Q220994', 'c58-p62#1', 'c58-p62#2', 'c58-p62#3', 'c58-n109', 'c58-n131'),
      // Robert → Q333306 (1): Robert II count of Flanders
      ...at('Robert', 'Q333306', 'c58-p62#4'),
      // Robert → Q5376 (7): Robert the Monk, the historian of the crusade
      ...at('Robert', 'Q5376', 'c58-n13', 'c58-n20', 'c58-n22', 'c58-n86', 'c58-n111', 'c58-n130', 'c58-n134'),
      // Robert → untagged (3): the baron supposed to be Robert of Paris
      ...at('Robert', null, 'c58-p101#1', 'c58-p101#2', 'c58-n102'),
      // Roger → Q315297 (8): Roger I, the great count of Sicily
      ...at('Roger', 'Q315297', 'c56-p67#1', 'c56-p67#2', 'c56-p67#3', 'c56-p67#4', 'c56-p67#5', 'c56-n68', 'c56-p102', 'c56-p121#1'),
      // Roger → Q468687 (4): Roger Borsa, the son of Guiscard and brother of Bohemond
      ...at('Roger', 'Q468687', 'c56-p75', 'c56-p110', 'c58-n119#1', 'c58-n119#2'),
      // William → Q559539 (2): William of the iron arm, count of Apulia
      ...at('William', 'Q559539', 'c56-p37', 'c56-p47'),
      // William of Apulia → untagged (1): the duke, the grandson of Guiscard, not the poet (no name of the volume brings him, or it, into the lake)
      ...at('William of Apulia', null, 'c56-p121'),
      // William II → Q37594 (2): William the Conqueror, the second duke of the name in Normandy
      ...at('William II', 'Q37594', 'c56-n50#1', 'c56-n50#2'),
      // William → Q367415 (1): William I of Sicily
      ...at('William', 'Q367415', 'c56-p155#2'),
      // William → untagged (2): both Williams of Sicily, and the viscount of Melun
      ...at('William', null, 'c56-p155#1', 'c58-p135'),
      // William → Q311822 (2): William, archbishop of Tyre
      ...at('William', 'Q311822', 'c57-n22', 'c57-n91'),
      // William → Q367387 (1): William II of Sicily
      ...at('William', 'Q367387', 'c56-p155#5'),
      // Tancred → Q26731 (3): Tancred of Hauteville
      ...at('Tancred', 'Q26731', 'c56-p47#1', 'c56-n50#2', 'c56-p67'),
      // Tancred → untagged (1): Tancred, the last Norman king of Sicily (no name of the volume brings him, or it, into the lake)
      ...at('Tancred', null, 'c56-p167'),
      // Raymond → Q4273 (3): Raymond d’Aguilers, the chaplain and historian
      ...at('Raymond', 'Q4273', 'c58-n73', 'c58-n111', 'c58-n145'),
      // Hugh → Q378763 (1): Hugh, king of Italy, the husband of Marozia
      ...at('Hugh', 'Q378763', 'c49-p178'),
      // Hugh → Q159575 (1): Hugh Capet
      ...at('Hugh', 'Q159575', 'c58-p15#2'),
      // Hugh → untagged (2): Hugh the son of Azzo, and Hugh de Reiteste
      ...at('Hugh', null, 'c56-n77', 'c58-n43'),
      // Peter → Q328156 (2): Peter of Sicily, the historian of the Paulicians
      ...at('Peter', 'Q328156', 'c54-n11', 'c54-n02'),
      // Peter → untagged (1): Petrus Teutoburgicus
      ...at('Peter', null, 'c55-n67'),
      // Alexius → Q37065 (1): the Alexius whose Life Nicetas wrote: Alexius III Angelus
      ...at('Alexius', 'Q37065', 'c56-n171#2'),
      // Alexius Comnenus → Q37065 (1): the degenerate successor of 1197 is Alexius III Angelus
      ...at('Alexius Comnenus', 'Q37065', 'c56-n171'),
      // Alexius → Q177359 (1): "the Alexius of Anna Comnena", the Alexiad
      ...at('Alexius', 'Q177359', 'c49-n107'),
      // Theodora → untagged (2): the Theodora of Marozia’s family
      ...at('Theodora', null, 'c49-p167', 'c49-n171'),
      // Theophilus → untagged (1): Theophilus of Edessa, the Maronite who translated Homer (no name of the volume brings him, or it, into the lake)
      ...at('Theophilus', null, 'c52-n95'),
      // Theophilus → untagged (1): one of Justinian’s triumvirs
      ...at('Theophilus', null, 'c53-n119'),
      // Michael → Q41652 (1): Michael I Rangabe
      ...at('Michael', 'Q41652', 'c49-n164'),
      // Michael → Q41640 (1): Michael II the Stammerer
      ...at('Michael', 'Q41640', 'c49-p102#2'),
      // Michael → Q45581 (3): the archangel
      ...at('Michael', 'Q45581', 'c53-p25', 'c54-p22#2', 'c56-p18'),
      // Michael → Q41622 (3): Michael III, the son of Theophilus and Theodora
      ...at('Michael', 'Q41622', 'c53-p34', 'c54-p22#1', 'c55-p70'),
      // Michael → untagged (4): the impostor of Salerno, and Michael the son of Seljuk
      ...at('Michael', null, 'c56-p75#2', 'c56-p75#3', 'c56-p92', 'c57-p27'),
      // Basil → Q41833 (6): Basil II
      ...at('Basil', 'Q41833', 'c55-p91', 'c53-p34#2', 'c53-n37', 'c55-p15', 'c57-p39', 'c57-p40#1'),
      // Basil → Q78 (2): Basel, where the books were printed
      ...at('Basil', 'Q78', 'c53-n06', 'c53-n137'),
      // Basil → untagged (1): Basil, a monk
      ...at('Basil', null, 'c54-n32'),
      // Nicephorus → Q116639 (10): Nicephorus the patriarch, the author of the Breviary
      ...at('Nicephorus', 'Q116639', 'c49-n24', 'c51-n17#1', 'c51-n17#2', 'c51-n147', 'c51-n207', 'c52-n05', 'c52-n10', 'c52-n23', 'c52-n25', 'c55-n05'),
      // Nicephorus → Q208754 (12): Nicephorus I, the enemy of Harun and of the Bulgarians
      ...at('Nicephorus', 'Q208754', 'c49-p102', 'c49-p160#1', 'c49-p160#2', 'c49-n166', 'c52-p100#1', 'c52-p100#2', 'c52-p101#1', 'c52-p101#2', 'c54-p14', 'c55-p15#1', 'c55-p15#2', 'c55-p15#3'),
      // Nicephorus → Q383003 (1): Nicephorus Bryennius the historian
      ...at('Nicephorus', 'Q383003', 'c57-n56'),
      // Nicephorus → untagged (1): "of either chief Nicephorus was the common name"
      ...at('Nicephorus', null, 'c57-p80'),
      // Romanus → Q41847 (4): Romanus II, the son of Constantine Porphyrogenitus
      ...at('Romanus', 'Q41847', 'c52-p155', 'c53-p69#2', 'c53-p70#3', 'c53-p70#4'),
      // Romanus → Q41646 (5): Romanus I Lecapenus
      ...at('Romanus', 'Q41646', 'c53-n43', 'c53-p69#1', 'c53-p70#1', 'c53-p70#2', 'c55-p15'),
      // Romanus → untagged (4): the Ordo Romanus, the governor of Bosra, and the father named in a letter the note leaves open
      ...at('Romanus', null, 'c49-n121', 'c51-p72#1', 'c51-p72#2', 'c57-n103'),
      // John → Q317632 (1): John Philoponus, the last disciple of Ammonius
      ...at('John', 'Q317632', 'c51-p148'),
      // St. John → Q44015 (1): the apostle of Ephesus
      ...at('St. John', 'Q44015', 'c54-p22'),
      // Manuel → untagged (2): Manuel, the general of Heraclius at Yermuk
      ...at('Manuel', null, 'c51-p90', 'c51-n91'),
      // Simeon → untagged (2): Simeon the Byzantine officer who became Titus of the Paulicians
      ...at('Simeon', null, 'c54-p14#1', 'c54-p14#2'),
      // Anastasius → untagged (1): the patriarch of the Iconoclasts
      ...at('Anastasius', null, 'c49-n31'),
      // Anastasius → Q41620 (2): Anastasius II, whose name was Artemius
      ...at('Anastasius', 'Q41620', 'c52-p15#1', 'c52-p15#2'),
      // Paul → Q160424 (2): Paul the Deacon, who wrote of the Lombards
      ...at('Paul', 'Q160424', 'c53-n117', 'c55-n06'),
      // Alexander → Q1165462 (2): Natalis Alexander, the historian of the church
      ...at('Alexander', 'Q1165462', 'c49-n109', 'c49-n110'),
      // Alexander → untagged (1): "this Mahometan Alexander", and Colonel Dow
      ...at('Alexander', null, 'c51-p193'),
      // Phocas → untagged (1): John Phocas, the pilgrim
      ...at('Phocas', null, 'c51-n105'),
      // Justinian → Q42021 (2): "the second Justinian", the tyrant
      ...at('Justinian', 'Q42021', 'c52-p08', 'c52-p15'),
      // Theodosius → Q160353 (1): the laws of Theodosius the younger
      ...at('Theodosius', 'Q160353', 'c49-p178'),
      // Theodosius → untagged (2): the deacon Theodosius of Syracuse
      ...at('Theodosius', null, 'c52-p110', 'c52-n113'),
      // Isaac → untagged (1): the son of Abdalrahman, and the brother of Alexius
      ...at('Isaac', null, 'c51-p247'),
      // Ali → untagged (1): Ali Bey the Spaniard, Ali Bochari, Cherefeddin Ali, Ali the grandfather of the first Abbasside, and the father of Hamza the Druse
      ...at('Ali', null, 'c50-n113'),
      // Omar → Q298403 (6): Omar the son of Abdalaziz, the caliph of 717
      ...at('Omar', 'Q298403', 'c51-n284', 'c52-p15', 'c52-n21#1', 'c52-n21#2', 'c52-n22', 'c52-p51'),
      // Abdallah → Q423600 (2): Abdallah the son of Abbas, the cousin of the prophet
      ...at('Abdallah', 'Q423600', 'c50-p47', 'c50-n218'),
      // Abdallah → Q34408 (9): the father of Mahomet
      ...at('Abdallah', 'Q34408', 'c50-n63', 'c50-p75#1', 'c50-p75#2', 'c50-p75#3', 'c50-p83', 'c50-p143', 'c50-p172', 'c50-p178', 'c50-p196'),
      // Abdallah → Q1111126 (2): Abdallah, the third commander at Muta
      ...at('Abdallah', 'Q1111126', 'c50-p183#1', 'c50-p183#2'),
      // Abdallah → Q1112978 (3): Abdallah the son of Jaafar
      ...at('Abdallah', 'Q1112978', 'c51-p78#1', 'c51-p78#2', 'c51-p78#3'),
      // Abdallah → Q307665 (2): Abdallah the son of Zobeir
      ...at('Abdallah', 'Q307665', 'c51-p198', 'c51-n202'),
      // Abdallah → Q4666107 (2): Abdallah, the uncle of the first Abbasside caliphs
      ...at('Abdallah', 'Q4666107', 'c52-p51#2', 'c52-p51#3'),
      // Abdallah → untagged (2): Hosein’s infant child, the son of Musa, and the son of Abbas’s line
      ...at('Abdallah', null, 'c50-n244', 'c51-p246'),
      // Yezid → Q314791 (2): Yezid II, the enemy of images
      ...at('Yezid', 'Q314791', 'c49-n19', 'c49-n20'),
      // Yezid → untagged (1): Yezid III, the son of Walid (no name of the volume brings him, or it, into the lake)
      ...at('Yezid', null, 'c51-n59'),
      // Yezid → untagged (1): Yezid the son of Abu Sophian, the general (no name of the volume brings him, or it, into the lake)
      ...at('Yezid', null, 'c51-p107'),
      // Hassan → Q1767524 (6): Hassan the governor of Egypt, who destroyed Carthage
      ...at('Hassan', 'Q1767524', 'c51-p199#1', 'c51-p199#2', 'c51-p199#3', 'c51-p205', 'c51-p206', 'c51-p211'),
      // Soliman → Q284233 (6): the caliph Soliman, the brother of Walid
      ...at('Soliman', 'Q284233', 'c51-p246', 'c52-p15#1', 'c52-p15#2', 'c52-n20#1', 'c52-n20#2', 'c52-n20#3'),
      // Soliman → Q345544 (9): Kilidge Arslan, whom the Latins and Gibbon call Soliman
      ...at('Soliman', 'Q345544', 'c58-p53', 'c58-n64', 'c58-p112#1', 'c58-p112#2', 'c58-n113#1', 'c58-p118#1', 'c58-p118#2', 'c58-p118#3', 'c58-p118#4'),
      // Mohammed → untagged (3): the son of Abubeker, Mirchond’s name, the father of the first Abbassides, the son of Ali, and a Seljukian sultan
      ...at('Mohammed', null, 'c51-n59', 'c52-p134', 'c58-n148'),
      // Abdalrahman → Q190418 (2): Abdalrahman III, the builder of Zehra
      ...at('Abdalrahman', 'Q190418', 'c52-p60', 'c52-p70'),
      // Abbas → Q171349 (1): Shah Abbas of Persia
      ...at('Abbas', 'Q171349', 'c50-n64'),
      // Abbas → untagged (2): Aboul Abbas the first caliph of the line, the son of Motassem’s predecessor, and the Latin for an abbot
      ...at('Abbas', null, 'c52-p122#2', 'c58-n31'),
      // Hashem → Q128332 (3): the caliph Hashem of the Ommiades
      ...at('Hashem', 'Q128332', 'c51-p247', 'c52-p41', 'c52-p57'),
      // Said → untagged (2): the father of Abdallah, and Abu Said the Carmathian
      ...at('Said', null, 'c51-p178', 'c52-p134'),
      // Jaafar → untagged (1): Jaafar the sixth imam (no name of the volume brings him, or it, into the lake)
      ...at('Jaafar', null, 'c50-n250'),
      // Jaafar → untagged (1): Jaafar, the brother of Togrul (no name of the volume brings him, or it, into the lake)
      ...at('Jaafar', null, 'c57-p27'),
      // Aaron → Q131002 (1): Harun al Rashid, "or Aaron"
      ...at('Aaron', 'Q131002', 'c52-p100'),
      // Martin → Q172390 (2): Pope Martin I, carried to exile by Constans
      ...at('Martin', 'Q172390', 'c49-p44#1', 'c49-p44#2'),
      // Julian → untagged (4): the Julian years and calendar, the poet of the Anthology, and the antecessor
      ...at('Julian', null, 'c51-n223', 'c57-p64', 'c53-n40', 'c53-n119'),
      // Sergius → untagged (2): Sergius Tychicus the Paulician, and the duke of Naples
      ...at('Sergius', null, 'c54-p14', 'c56-n26'),
      // Cyrus → Q2528423 (2): Cyrus, patriarch of Alexandria
      ...at('Cyrus', 'Q2528423', 'c51-n141#1', 'c51-n141#2'),
      // Cyrus → untagged (1): the hero of Ramsay’s romance
      ...at('Cyrus', null, 'c50-n86'),
      // Philip → Q130650 (1): Philip of Macedon, the father of Alexander
      ...at('Philip', 'Q130650', 'c49-p123'),
      // Philip → Q58907 (1): Philip I of France
      ...at('Philip', 'Q58907', 'c58-p15#2'),
      // Titus → untagged (1): Titus, the disciple of St. Paul
      ...at('Titus', null, 'c54-p03'),
      // David → Q345544 (1): David, surnamed Kilidje Arslan
      ...at('David', 'Q345544', 'c58-n57'),
      // David → untagged (1): Johann David Michaelis
      ...at('David', null, 'c51-n176'),
      // Caesar → Q1048 (7): Julius Cæsar; elsewhere the title
      ...at('Caesar', 'Q1048', 'c49-p155', 'c51-p107', 'c51-p149', 'c51-n248', 'c56-p87', 'c56-n91', 'c56-n114'),
      // Augustus → untagged (8): the title
      ...at('Augustus', null, 'c49-p116', 'c49-p153', 'c49-p156', 'c49-p178', 'c53-p47#1', 'c53-p47#2', 'c53-p47#3', 'c56-n40'),
      // Mary → Q263779 (5): Mary the Egyptian concubine of Mahomet
      ...at('Mary', 'Q263779', 'c50-p201#1', 'c50-p201#2', 'c50-p201#3', 'c50-n202', 'c50-p210'),
      // Adam → Q109244 (1): Adam of Bremen
      ...at('Adam', 'Q109244', 'c55-n67#2'),
      // Ismael → untagged (3): Ismael Abulfeda, and the son of Seljuk
      ...at('Ismael', null, 'c50-n138', 'c57-p21#1', 'c57-p21#2'),
      // Severus → Q2637658 (2): Severus of Ashmunein, the Jacobite historian of the patriarchs
      ...at('Severus', 'Q2637658', 'c51-n142', 'c51-n145'),
      // Pocock → Q1291915 (7): Richard Pococke, the traveller, whose Description of the East it is
      ...at('Pocock', 'Q1291915', 'c51-n84', 'c51-n88', 'c51-n108', 'c51-n134', 'c51-n137', 'c51-n144', 'c58-n129'),
      // Rome → Q1747689 (21): ancient Rome, its empire, its arts and its history
      ...at('Rome', 'Q1747689', 'c49-n57', 'c49-p148', 'c49-p178#1', 'c49-p208', 'c50-p25', 'c50-p54', 'c51-p51', 'c51-p119', 'c51-p149', 'c51-n195', 'c51-p218', 'c51-p272#1', 'c51-p272#2', 'c52-p94#1', 'c52-p94#2', 'c52-p94#3', 'c53-p09', 'c53-p14#1', 'c53-p128', 'c55-p86', 'c56-n71'),
      // Rome → Q12544 (8): the empire of Constantinople, whose subjects, provinces or Caesar these are
      ...at('Rome', 'Q12544', 'c49-p18', 'c50-p150', 'c51-n59', 'c51-p90', 'c52-p01', 'c52-p26', 'c57-p39', 'c57-p50'),
      // Rome → untagged (3): the Roman world at large, the "New Rome" that is Constantinople, and the Rome paired with Babylon
      ...at('Rome', null, 'c50-p01', 'c52-p02', 'c58-p155'),
      // Greece → Q11772 (13): ancient Greece, its arts, letters and commonwealths
      ...at('Greece', 'Q11772', 'c49-p62', 'c50-p47', 'c50-n60', 'c51-p119', 'c52-p78#1', 'c52-p78#2', 'c52-p94', 'c53-p09', 'c53-n11', 'c53-p25#1', 'c53-n27', 'c53-p128', 'c53-p139#1'),
      // Egypt → Q11768 (6): the Egypt of its own kings
      ...at('Egypt', 'Q11768', 'c50-n43', 'c50-p54', 'c51-n171', 'c56-n93', 'c58-n50', 'c58-n176'),
      // Egypt → Q202311 (26): the Roman province, till the Arabs took it, and the story of their conquest
      ...at('Egypt', 'Q202311', 'c49-p18', 'c49-n112', 'c50-p03', 'c50-p172', 'c51-p15', 'c51-p73', 'c51-p78', 'c51-p129#2', 'c51-p129#3', 'c51-p129#4', 'c51-p131', 'c51-n132', 'c51-p138#1', 'c51-p138#2', 'c51-p138#3', 'c51-n140', 'c51-n141', 'c51-p143#2', 'c51-p143#3', 'c51-p143#4', 'c51-n145', 'c53-p114', 'c53-p124', 'c53-n40', 'c55-p01', 'c52-n93'),
      // Spain → Q186513 (4): the Roman province, of Cæsar, of Augustus and of Mela
      ...at('Spain', 'Q186513', 'c56-n91', 'c51-n194', 'c51-n224#1', 'c51-n224#2'),
      // Spain → untagged (2): the Spain of the kings after Ferdinand and Isabella
      ...at('Spain', null, 'c54-n47', 'c51-n234'),
      // France → Q146246 (12): the Franks’ kingdom of Charles Martel, Pepin and Charlemagne
      ...at('France', 'Q146246', 'c49-p68#1', 'c49-p68#2', 'c49-p75', 'c49-p102', 'c49-p111', 'c49-p136#1', 'c49-p136#2', 'c49-p138#1', 'c52-p36', 'c52-p41', 'c52-p45', 'c52-p57'),
      // France → untagged (1): "Oriental France", the Franconia of the later circle
      ...at('France', null, 'c49-p138#2'),
      // France → Q153080 (2): "Oriental France", the kingdom of the East Franks
      ...at('France', 'Q153080', 'c55-n12', 'c55-p39#1'),
      // Germany → Q62646 (3): the Germany of the barbarian peoples and of Tacitus
      ...at('Germany', 'Q62646', 'c53-p14', 'c58-p77', 'c58-p30'),
      // Germany → Q153080 (3): the kingdom of the East Franks, before the Empire of 962
      ...at('Germany', 'Q153080', 'c49-p153#1', 'c49-p155', 'c55-p39'),
      // Russia → Q1108445 (16): the Russia of the princes of Kiow, in the ninth to eleventh centuries
      ...at('Russia', 'Q1108445', 'c53-p34', 'c53-p70', 'c53-n79', 'c55-p54#1', 'c55-p54#2', 'c55-n55#3', 'c55-n60', 'c55-p83', 'c55-p86', 'c55-p91', 'c55-n93', 'c55-p97#1', 'c55-p97#2', 'c55-p62#2', 'c55-n63#1', 'c55-n63#2'),
      // Saxony → Q164092 (4): the duchy
      ...at('Saxony', 'Q164092', 'c49-p138', 'c49-p155', 'c55-p97', 'c56-p37'),
      // Bulgaria → Q203817 (11): the kingdom of the Bulgarians on the Danube, till Basil II
      ...at('Bulgaria', 'Q203817', 'c53-p14', 'c53-p19', 'c54-p27', 'c55-p03#2', 'c55-p15#1', 'c55-p15#2', 'c55-p15#3', 'c55-p15#4', 'c55-p39', 'c55-p86', 'c55-p97'),
      // Macedonia → untagged (4): the province of the Greek empire, not the ancient kingdom, which the lake’s entry is
      ...at('Macedonia', null, 'c53-p14', 'c53-p84', 'c54-p27', 'c57-p46'),
      // Athens → untagged (5): the city of the Greek empire, not the commonwealth, which the lake’s entry is
      ...at('Athens', null, 'c49-n113', 'c53-p25', 'c53-p124', 'c56-p135#1', 'c56-p135#2'),
      // Tripoli → Q168954 (7): Tripoli in Phœnicia
      ...at('Tripoli', 'Q168954', 'c51-p78#1', 'c51-p78#2', 'c51-p111', 'c51-n152', 'c52-p155', 'c58-p151', 'c58-p174#1'),
      // Tripoli → Q272033 (4): the crusaders’ county
      ...at('Tripoli', 'Q272033', 'c58-p174#2', 'c58-p174#3', 'c58-p195', 'c58-n196'),
      // Vienna → Q26849 (1): Vienne on the Rhone, whose judges sat upon Servetus
      ...at('Vienna', 'Q26849', 'c54-n47'),
      // Burgundy → Q3271735 (3): the kingdom of Burgundy or Arles
      ...at('Burgundy', 'Q3271735', 'c49-p156', 'c55-p46', 'c58-p62'),
      // Burgundy → untagged (1): the duchy (no name of the volume brings him, or it, into the lake)
      ...at('Burgundy', null, 'c58-n17'),
      // Arles → Q3271735 (3): the kingdom
      ...at('Arles', 'Q3271735', 'c49-p153', 'c49-p156', 'c58-p62'),
      // Scylla → Q483783 (1): Sulla, the rival of Marius, as Gibbon spells him
      ...at('Scylla', 'Q483783', 'c50-p172'),
      // Ambrose → untagged (1): the cathedral of Milan
      ...at('Ambrose', null, 'c49-p201'),
      // Vossius → untagged (1): the note does not say which Vossius
      ...at('Vossius', null, 'c53-n16'),
      // Tiberius → Q31491 (2): Tiberius the Second, six hundred years after Augustus
      ...at('Tiberius', 'Q31491', 'c53-p114', 'c53-n120'),
      // Maurice → untagged (1): the abbey
      ...at('Maurice', null, 'c49-p68'),
      // Isidore → untagged (2): the author of the false decretals, who borrowed the name
      ...at('Isidore', null, 'c49-p91', 'c49-n92'),
      // Theodore → untagged (1): Theodore Studites (no name of the volume brings him, or it, into the lake)
      ...at('Theodore', null, 'c49-n105'),
      // Theodore → Q2363350 (1): the saint of the soldiers
      ...at('Theodore', 'Q2363350', 'c56-p135'),
      // Andronicus → untagged (1): Andronicus Ducas, whom the sentence does not name further
      ...at('Andronicus', null, 'c57-p50'),
      // Dionysius → untagged (1): Dionysius of Telmar (no name of the volume brings him, or it, into the lake)
      ...at('Dionysius', null, 'c51-n120'),
      // Dionysius → untagged (1): the tyrant of Syracuse (no name of the volume brings him, or it, into the lake)
      ...at('Dionysius', null, 'c56-n123'),
      // Hugo → Q159575 (1): Hugh Capet
      ...at('Hugo', 'Q159575', 'c53-p70#2'),
      // Heliopolis → Q191687 (4): the city of Egypt
      ...at('Heliopolis', 'Q191687', 'c50-n43', 'c51-p129', 'c51-n132', 'c52-n28'),
      // Assyria → Q41137 (1): the old empire
      ...at('Assyria', 'Q41137', 'c51-n43'),
      // Assyria → untagged (2): a country loosely named
      ...at('Assyria', null, 'c52-n158', 'c57-p108'),
      // Scutari → Q131638 (2): the city of Albania
      ...at('Scutari', 'Q131638', 'c58-n85#1', 'c58-n85#2'),
      // Fischer → untagged (1): the editor of Plato (no name of the volume brings him, or it, into the lake)
      ...at('Fischer', null, 'c50-n198'),
      // Cato → untagged (1): the legions of Cato: neither Cato is marked
      ...at('Cato', null, 'c53-p09'),
      // Edris → untagged (1): the son, Idris II, born after his father’s death; the father alone has a name here
      ...at('Edris', null, 'c52-n143#1'),
      // Jacob → Q654608 (1): Jacobus a Vitriaco
      ...at('Jacob', 'Q654608', 'c58-n181'),
      // Bernard → untagged (4): other men of the name
      ...at('Bernard', null, 'c51-n172', 'c51-n268', 'c57-n49', 'c57-n97'),
      // Bertha → Q747591 (2): the great Bertha, the mother of Hugo
      ...at('Bertha', 'Q747591', 'c53-p70#2', 'c53-p70#3'),
      // Phirouz → Q1362174 (1): the son of Yezdegerd
      ...at('Phirouz', 'Q1362174', 'c51-n59'),
      // George Palaeologus → Q2618491 (2): George Palæologus
      ...at('George Palaeologus', 'Q2618491', 'c56-p82', 'c56-p97'),
      // Palaeologus → Q3856737 (2): Michael Palæologus, the lieutenant of Manuel
      ...at('Palaeologus', 'Q3856737', 'c56-p139', 'c56-p147'),
      // Walpole → untagged (1): Horace Walpole, of the Walpole of the Royal and Noble Authors (no name of the volume brings him, or it, into the lake)
      ...at('Walpole', null, 'c55-n48'),
      // Zab → untagged (1): the Zab of Africa
      ...at('Zab', null, 'c51-p188'),
      // Sylvanus → untagged (1): the disciple of St. Paul
      ...at('Sylvanus', null, 'c54-p03#1'),
      // Simon → untagged (1): another Simon
      ...at('Simon', null, 'c56-n103'),
      // Simon → Q439491 (1): the Metaphrast
      ...at('Simon', 'Q439491', 'c53-n10'),
      // Caesarea → untagged (1): the metropolis of Cappadocia (no name of the volume brings him, or it, into the lake)
      ...at('Caesarea', null, 'c57-p40'),
      // Daniel → untagged (1): Daniel Hoeschel
      ...at('Daniel', null, 'c53-n08'),
      // Apollonius → Q297040 (1): Apollonius of Tyana
      ...at('Apollonius', 'Q297040', 'c49-n10'),
      // Darius → Q102865 (1): the last Darius
      ...at('Darius', 'Q102865', 'c51-n47'),
      // Eudocia → untagged (2): the maiden of Damascus
      ...at('Eudocia', null, 'c51-p77#1', 'c51-p77#2'),
      // Anne → Q2042216 (4): Anne, the daughter of Romanus the Second and wife of Wolodomir
      ...at('Anne', 'Q2042216', 'c53-p70#1', 'c53-p70#2', 'c53-p70#3', 'c53-n78'),
      // Benjamin → Q318820 (3): Benjamin of Tudela
      ...at('Benjamin', 'Q318820', 'c52-n61', 'c53-n18', 'c53-n35'),
      // Benjamin → untagged (1): the tribe
      ...at('Benjamin', null, 'c58-n176'),
      // Ibrahim → untagged (1): the son of Mahomet (no name of the volume brings him, or it, into the lake)
      ...at('Ibrahim', null, 'c50-p210'),
      // Ibrahim → untagged (1): the son of Tarik’s house
      ...at('Ibrahim', null, 'c51-p247'),
      // Ibrahim → untagged (1): the founder of the Aglabites (no name of the volume brings him, or it, into the lake)
      ...at('Ibrahim', null, 'c52-p140'),
      // Cyprus → Q213638 (3): the Latin kingdom
      ...at('Cyprus', 'Q213638', 'c58-p189', 'c58-n190', 'c58-n204'),
      // Menander → untagged (1): Menander the Protector (no name of the volume brings him, or it, into the lake)
      ...at('Menander', null, 'c50-n34'),
      // Mahadi → Q8917042 (2): the twelfth imam
      ...at('Mahadi', 'Q8917042', 'c50-p246', 'c50-n248'),
      // Nicephor → Q116639 (1): the patriarch and historian
      ...at('Nicephor', 'Q116639', 'c51-n141'),
      // Lombardy → Q914498 (5): the theme of the Greeks in the south of Italy
      ...at('Lombardy', 'Q914498', 'c53-p14', 'c56-p06#1', 'c56-p06#2', 'c56-p27#1', 'c56-p27#2'),
      // Lombardy → Q854415 (2): the kingdom of the Lombards
      ...at('Lombardy', 'Q854415', 'c49-p68', 'c49-p79'),
      // Leon → untagged (5): the emperor Leo in the titles of references, and Leon de Laborde
      ...at('Leon', null, 'c49-n13', 'c49-n28', 'c50-n29', 'c53-n103', 'c56-n10'),
      // Martin → untagged (15): M. Saint-Martin, the editor of Le Beau
      ...at('Martin', null, 'c50-n35', 'c50-n80', 'c50-n146', 'c50-n193', 'c50-n216', 'c50-n234', 'c51-n58', 'c51-n64#1', 'c51-n64#2', 'c51-n120', 'c51-n152#1', 'c51-n152#2', 'c51-n164', 'c52-n12', 'c52-n29'),
      // Bouillon → untagged (1): a reference
      ...at('Bouillon', null, 'c58-n66#1'),
      // Luxemburgh → untagged (1): the duchy of the age of Charles the Fourth (no name of the volume brings him, or it, into the lake)
      ...at('Luxemburgh', null, 'c49-p204'),
      // St. George → untagged (1): the arm of St. George, the strait
      ...at('St. George', null, 'c57-p83'),
      // Lewis IX → Q346 (1): St. Louis
      ...at('Lewis IX', 'Q346', 'c51-n145'),
      // St. Angelo → Q486382 (1): the castle of St. Angelo
      ...at('St. Angelo', 'Q486382', 'c49-p178#2'),
      // George → Q982702 (5): the admiral of Sicily
      ...at('George', 'Q982702', 'c56-p128', 'c56-p135#1', 'c56-p135#2', 'c56-p135#3', 'c56-p135#4'),
      // Henry → untagged (2): Henry the Seventh and Henry II, by a cut of their names
      ...at('Henry', null, 'c49-p201', 'c56-n26'),
      // Dagobert → Q598142 (1): "Daimbert or Dagobert", the patriarch
      ...at('Dagobert', 'Q598142', 'c58-n172'),
      // Vatican → untagged (3): manuscripts of the Vatican library
      ...at('Vatican', null, 'c56-n05', 'c56-n57#1', 'c56-n57#2'),
      // Constantinus → Q41608 (1): Constantine VII, de Thematibus
      ...at('Constantinus', 'Q41608', 'c53-n04'),
      // Charegites → Q189570 (2): the fanatics who killed Ali, not the tribe of Medina
      ...at('Charegites', 'Q189570', 'c50-p220', 'c50-p225'),
      // Honain → untagged (1): Honain the physician, of one place
      ...at('Honain', null, 'c52-n81'),
      // Charles II → untagged (1): Charles II of Anjou, king of Naples, of one place
      ...at('Charles II', null, 'c56-n170'),
      // Razis → Q8192126 (1): the historian of Cordova
      ...at('Razis', 'Q8192126', 'c51-n221'),
      // Amid → untagged (1): Ebn Amid, a name of Elmacin
      ...at('Amid', null, 'c51-n18'),
      // Clarke → untagged (1): Samuel Clarke the divine, of one place
      ...at('Clarke', null, 'c54-n49'),
      // Fatima → untagged (1): Hosein’s sister, whom the text calls Fatima
      ...at('Fatima', null, 'c50-p241'),
      // Gratianus → untagged (1): a magister militum of the ninth century
      ...at('Gratianus', null, 'c52-n116'),
      // Hamadan → Q837187 (2): the tribe and dynasty of Hamadan
      ...at('Hamadan', 'Q837187', 'c52-p140', 'c52-p155'),
      // Hassan → untagged (1): Hassan Sabek, founder of the Assassins, of one place
      ...at('Hassan', null, 'c57-n71'),
      // Michael → untagged (2): Michael Psellus, of one note
      ...at('Michael', null, 'c53-n133#1', 'c53-n133#2'),
      // Pantheon → untagged (1): the chronicle of Godfrey of Viterbo
      ...at('Pantheon', null, 'c49-n183'),
      // Silvester → untagged (1): Silvester II, of one place
      ...at('Silvester', null, 'c55-n99'),
      // Theophania → untagged (1): Theophano the widow of Romanus II, of one place
      ...at('Theophania', null, 'c52-p155'),
      // paper → untagged (2): articles in a journal
      ...at('paper', null, 'c52-n12#1', 'c52-n12#2'),
      // Western empire → Q12548 (1): the Empire of the Othos
      ...at('Western empire', 'Q12548', 'c49-p167'),
      // Judea → Q1003997 (1): the country
      ...at('Judea', 'Q1003997', 'c58-n163'),
      // Life of Charlemagne → untagged (2): the book of G. P. R. James, not Einhard’s
      ...at('Life of Charlemagne', null, 'c49-n73', 'c49-n151'),
      // Leo → Q332790 (1): John Leo, the African
      ...at('Leo', 'Q332790', 'c56-n73'),
      // Nicephor → Q383003 (1): Nicephorus Bryennius the historian
      ...at('Nicephor', 'Q383003', 'c57-n49'),
      // Charles → untagged (2): Charles the Simple, and Charles Annibal Fabrot
      ...at('Charles', null, 'c49-n142', 'c53-n06'),
      // Macedonian → Q41592 (2): Basil the Macedonian
      ...at('Macedonian', 'Q41592', 'c52-n108', 'c54-p22'),
      // Gregory → untagged (1): Gregory Abulpharagius, whose name is tagged by itself
      ...at('Gregory', null, 'c50-n10'),
      // Hadrianus → Q103292 (2): Pope Adrian I
      ...at('Hadrianus', 'Q103292', 'c49-n42', 'c49-n61'),
      // Hadrian → untagged (3): Hadrian Valesius, the geographer of Gaul
      ...at('Hadrian', null, 'c49-n185', 'c52-n39', 'c58-n17'),
      // Lewis → untagged (1): Lewis of Bavaria, and Lewis the Germanic
      ...at('Lewis', null, 'c52-n50'),
      // Stephen → Q177903 (5): St. Stephen, king of Hungary
      ...at('Stephen', 'Q177903', 'c55-n38', 'c55-n99', 'c55-n102', 'c57-p100', 'c57-n106'),
      // Stephen → untagged (1): Stephen Katona, the historian of Hungary
      ...at('Stephen', null, 'c55-n22'),
      // Roderic → Q562428 (3): Roderic Ximenes, archbishop of Toledo, the historian
      ...at('Roderic', 'Q562428', 'c51-n217', 'c51-n232', 'c52-n47'),
      // Abderame → Q220228 (7): the general slain at Tours
      ...at('Abderame', 'Q220228', 'c52-n37', 'c52-p41#1', 'c52-p41#2', 'c52-p42#1', 'c52-p42#2', 'c52-p45#1', 'c52-p45#2'),
      // Gulf → Q34675 (4): the Persian Gulf
      ...at('Gulf', 'Q34675', 'c50-p181', 'c51-p01', 'c51-p28', 'c51-p46'),
      // Rasis → Q8192126 (2): the historian of Cordova
      ...at('Rasis', 'Q8192126', 'c51-n254#1', 'c51-n254#2'),
      // Ibrahim → Q3827910 (3): Ibrahim the Imam, the brother of Saffah
      ...at('Ibrahim', 'Q3827910', 'c52-p51#1', 'c52-p51#2', 'c52-p51#3'),
      // Ibrahim → untagged (1): an article of d’Herbelot, which the note does not settle
      ...at('Ibrahim', null, 'c52-n56'),
      // Babylon → Q2421968 (4): the Babylon of Egypt
      ...at('Babylon', 'Q2421968', 'c51-p131#1', 'c51-p131#2', 'c51-n145', 'c51-p183'),
      // Michaelis → untagged (1): the genitive of Michael (Casiri)
      ...at('Michaelis', null, 'c51-n256'),
      // Chosroes → untagged (3): the hall of Ctesiphon and the dynasty of the name, not one king
      ...at('Chosroes', null, 'c51-n43', 'c51-n59', 'c52-n12'),
      // Russia → Q186096 (1): "the dukes of Muscovy or Russia", the last age before Gibbon’s
      ...at('Russia', 'Q186096', 'c53-p59'),
      // Russia → untagged (2): the Russia of a frontier of 1326, and the country of a language
      ...at('Russia', null, 'c55-n67', 'c55-p62#1'),
      // Rome → Q220 (3): "Rome, Italy", a list of two names and not one
      ...at('Rome', 'Q220', 'c49-p91#1', 'c53-p70', 'c56-p18#1'),
      // Italy → Q145694 (3): "Rome, Italy", a list of two names and not one
      ...at('Italy', 'Q145694', 'c49-p91', 'c53-p70#5', 'c56-p18#2'),
      // Candia → Q34374 (1): the whole island, under "the corrupt and modern appellation of Candia"
      ...at('Candia', 'Q34374', 'c52-p106'),
      // Bartholemy → Q450666 (2): Peter Bartholemy
      ...at('Bartholemy', 'Q450666', 'c58-p141#2', 'c58-p141#3'),
      // Ceremoniis → Q2336046 (1): the book of ceremonies, "de Ceremoniis"
      ...at('Ceremoniis', 'Q2336046', 'c53-n43'),
      // Ceremonial → Q2336046 (1): the book of ceremonies
      ...at('Ceremonial', 'Q2336046', 'c53-n98'),
      // Pacensis → Q19060329 (1): Isidore of Badajoz
      ...at('Pacensis', 'Q19060329', 'c51-n217'),
      // Roderic Ximines → Q562428 (1): the archbishop of Toledo
      ...at('Roderic Ximines', 'Q562428', 'c51-n234'),
      // Constantinum → Q8413 (1): the title of Mosheim, "de Rebus Christianis ante Constantinum"
      ...at('Constantinum', 'Q8413', 'c54-n13'),
      // Constantinum → Q41608 (1): the Porphyrogenitus, "ad Constantinum de Ceremoniis"
      ...at('Constantinum', 'Q41608', 'c53-n43'),
      // Nice → Q739037 (20): the city of Bithynia, Nicæa
      ...at('Nice', 'Q739037', 'c49-p102#1', 'c49-p102#2', 'c52-n17', 'c53-p14', 'c54-p22', 'c57-p73', 'c57-p80', 'c57-p83', 'c57-p108', 'c58-p53', 'c58-n57', 'c58-n91', 'c58-p95', 'c58-p104#1', 'c58-p112#1', 'c58-p112#2', 'c58-p112#4', 'c58-n115', 'c58-p126#1', 'c58-p146'),
      // Nicene Council → Q187201 (2): the second, of 787
      ...at('Nicene Council', 'Q187201', 'c49-n13', 'c49-n45'),
      // Council of Nice → Q187201 (1): the second, of 787
      ...at('Council of Nice', 'Q187201', 'c49-n104'),
      // Nicene synod → Q187201 (1): the second, against which the Carolines were written
      ...at('Nicene synod', 'Q187201', 'c49-n108'),
      // Job → Q4577 (5): the book of the Bible; the man himself is left untagged
      ...at('Job', 'Q4577', 'c50-n43', 'c50-p108', 'c50-n112#1', 'c50-n112#2', 'c50-n112#3'),
      // Greaves → Q381336 (3): John Greaves, the translator of Abulfeda
      ...at('Greaves', 'Q381336', 'c50-n04', 'c50-n146', 'c51-n62'),
      // Innocent → Q170386 (2): Innocent the Second, the rival of Anacletus
      ...at('Innocent', 'Q170386', 'c56-p121#1', 'c56-p121#2'),
      // Pandects → Q838526 (3): the Digest
      ...at('Pandects', 'Q838526', 'c49-p193', 'c53-p114', 'c53-n119'),
      // Code → Q735763 (2): Justinian's
      ...at('Code', 'Q735763', 'c53-p114', 'c53-n119'),
      // Virgin → Q345 (10): the Virgin Mary
      ...at('Virgin', 'Q345', 'c49-n16', 'c49-p23#1', 'c49-p23#2', 'c49-n26', 'c49-n29', 'c49-p49', 'c49-p68', 'c54-p01', 'c54-p44', 'c58-p141'),
      // Baron → Q317900 (4): the Annals of Baronius
      ...at('Baron', 'Q317900', 'c51-n109', 'c52-n108', 'c58-n10#1', 'c58-n10#2'),
      // Hammer → Q89546 (1): M. von Hammer, the orientalist
      ...at('Hammer', 'Q89546', 'c50-n138'),
      // Hippodrome → Q387548 (1): of Constantinople
      ...at('Hippodrome', 'Q387548', 'c53-n67'),
      // Scylla → Q193115 (1): the rock of the strait, with Charybdis
      ...at('Scylla', 'Q193115', 'c56-p67'),
      // Reformation → Q12562 (2): the Protestant Reformation
      ...at('Reformation', 'Q12562', 'c54-n43', 'c54-p44'),
      // Diogenes → Q41834 (1): Romanus Diogenes
      ...at('Diogenes', 'Q41834', 'c57-p46#2'),
      // Great Britain → Q23666 (1): the island
      ...at('Great Britain', 'Q23666', 'c49-p148'),
      // Holland → Q170072 (1): "the free governments of Holland and England": the Dutch Republic
      ...at('Holland', 'Q170072', 'c54-p44'),
      // Job → untagged (5): the man of Uz, for whom no item was found; not the book
      ...at('Job', null, 'c50-p42', 'c50-p143', 'c50-n144', 'c52-p02', 'c52-n07'),
      // Names volumes I to IV link and this one had left (16 December 2026): the cast never offers a name after D’, and
      // what stood once here had no entry until volume IV brought it. Each place was read.
      'D’Herbelot': 'Q809421', 'D’Anville': 'Q733907', 'Petit de la Croix': 'Q561423', Merovingian: 'Q59488',
      Hallam: 'Q1234977', Ireland: 'Q22890', Belon: 'Q445560', Abulghazi: 'Q336146', America: 'Q828',
      'Esprit des Loix': 'Q514727', Dara: 'Q585145', 'Alexander Severus': 'Q1769', Addison: 'Q206384',
      'James of Sarug': 'Q947711', 'Theophylact Simocatta': 'Q313504', Alsace: 'Q1142', Carpathian: 'Q1288',
      Tibur: 'Q159605', Maffei: 'Q1587432', Gravina: 'Q727363', Simplicius: 'Q351518', Numa: 'Q200031',
      Scaliger: 'Q315163', Nineveh: 'Q5680', Heyne: 'Q63182', Visdelou: 'Q1029392', Sumatra: 'Q3492',
      Aeschines: 'Q317089', Hyrcania: 'Q48726', Bactriana: 'Q132646', Ernesti: 'Q72076', Aelian: 'Q313782',
      Nubia: 'Q135028', 'Noctes Atticae': 'Q660519', Goguet: 'Q18714346', Cyrene: 'Q44112', Buchanan: 'Q715169',
      Tarragona: 'Q1501940', Anquetil: 'Q330089', Kleuker: 'Q1693599', 'Cherefeddin Ali': 'Q4520456',
      Boileau: 'Q188857', Lyons: 'Q456', Modain: 'Q192541', Milton: 'Q79759', Bentley: 'Q712899',
      Circassia: 'Q1408764', Guichardt: 'Q76140', Corippus: 'Q266239', Variar: 'Q19740281', Arbuthnot: 'Q435816',
      Verona: 'Q2028', Malchus: 'Q721022', Tzetzes: 'Q530515', Theopompus: 'Q4318', Middleton: 'Q979071',
      Montfaucon: 'Q705306', Whiston: 'Q452091', Halley: 'Q47434', Locke: 'Q9353', Metamorph: 'Q184742',
      'Malte-Brun': 'Q980235', Lazica: 'Q136884', Adrianople: 'Q43387', Camillus: 'Q294862', Sybaris: 'Q220583',
      Bollandists: 'Q670974', Tiraboschi: 'Q978614', Thibet: 'Q17252', Schlegel: 'Q57281', Mirkhond: 'Q1377629',
      'Mount Caucasus': 'Q5477', Gyllius: 'Q2292575',
      ...at('London', 'Q84', 'c50-n127', 'c53-p17'),
      ...at('Joseph', 'Q134461', 'c51-n103'),
      ...at('Athens', 'Q844930', 'c53-p124'),
      ...at('Scriptures', 'Q1845', 'c50-n74', 'c54-p03', 'c54-p44', 'c55-p20'),
      ...at('Hammer', 'Q89546', 'c50-n79', 'c51-n08', 'c57-n37#2', 'c57-n38'),
      ...at('Constantine', 'Q41660', 'c57-n53'),
      ...at('Sylvanus', 'Q323972', 'c54-p14#2', 'c54-p14#3'),
      ...at('Mauritania', 'Q309272', 'c51-p212', 'c51-p238', 'c52-p57'),
      ...at('Valesius', 'Q2825298', 'c49-n139', 'c49-n185'), ...at('Valesii', 'Q2825298', 'c52-n39'), ...at('Valesius', 'Q1216298', 'c53-n08'),
      ...at('Vales', 'Q2825298', 'c58-n17', 'c58-n65'),
      ...at('Benjamin', 'Q1270733', 'c51-p138', 'c51-n142'),
      ...at('Libya', 'Q2370577', 'c49-n112', 'c56-n93'),
      ...at('Illyricum', 'Q753824', 'c49-n113'),
      ...at('Abyssinia', 'Q139377', 'c50-p17', 'c50-p75'),
      ...at('Aethiopia', 'Q139377', 'c50-p137', 'c50-p143'),
      ...at('Phot', 'Q243187', 'c51-n17', 'c55-n92'),
      ...at('Sicard', 'Q2978156', 'c51-n137'),
      ...at('Christopher', 'Q2191351', 'c53-p70'),
      ...at('Ulysses', 'Q47231', 'c56-p47'),
      ...at('Diaconus', 'Q160424', 'c49-n42'),
      ...at('Beaufort', 'Q2413971', 'c49-n57'),
      ...at('Flaminian', 'Q374149', 'c49-p79'),
      ...at('France', 'Q153080', 'c49-p138#2'),
      ...at('Menander', 'Q336070', 'c50-n34'),
      ...at('Marcus', 'Q1430', 'c50-n34'),
      ...at('Clemens', 'Q188883', 'c50-n60'),
      ...at('Marcellin', 'Q172198', 'c50-n203'),
      ...at('Nazianzen', 'Q44011', 'c50-n207'),
      ...at('Statius', 'Q243203', 'c50-n208'),
      ...at('Artaxerxes', 'Q371319', 'c51-p15'),
      ...at('Sapor', 'Q234860', 'c51-p119'),
      ...at('Nushirvan', 'Q207381', 'c51-p119'),
      ...at('Mela', 'Q297515', 'c51-n194#2'),
      ...at('Festus', 'Q302723', 'c51-n210'),
      ...at('Salisbury', 'Q160642', 'c52-n68'),
      ...at('Sarus', 'Q910975', 'c52-p155'),
      ...at('Anthology', 'Q8934183', 'c53-n12'),
      ...at('Antony', 'Q51673', 'c53-n72'),
      ...at('Novels', 'Q1058995', 'c53-n118'),
      ...at('Petronius', 'Q47180', 'c53-n136'),
      ...at('Melitene', 'Q165995', 'c54-p27'),
      ...at('Holland', 'Q170072', 'c54-n49'),
      ...at('Horat', 'Q6197', 'c56-n85'),
      ...at('Donatus', 'Q20203291', 'c56-n109'),
      ...at('Scipio', 'Q2253', 'c56-p128'),
      ...at('Wilson', 'Q2560881', 'c57-p10'),
      ...at('Caesarea', 'Q10439273', 'c57-p40'),
      ...at('Sion', 'Q332444', 'c58-p155'),
      ...at('Theophilus', 'Q1320139', 'c53-n119'),
      ...at('Julian', 'Q3189705', 'c53-n119'),
      ...at('Messiah', null, 'c50-p168', 'c58-n51'), // the one the Jews still waited for, not Jesus
      // Second pass (December 2026): the names another volume links and this one left because they stood once, after D’ or at
      // the head of a note; and the events by their whole phrase ("battle of Hastings"), the cast feeding those the lake does
      // not hold ("placed", "event").
      'Great Greece': 'Q184313', 'Major Rennel': 'Q965945', 'Rennel': 'Q965945', 'Macedonian dynasty': 'Q332531', 'Basilian race': 'Q332531',
      'Trojan war': 'Q42937', // fed by volumes IV and VI
      ...at('Joubert', 'Q21013638', 'c49-n61'),
      ...at('Livonia', 'Q183464', 'c58-p30'),
      ...at('Basilian', 'Q332531', 'c53-p38'),
      ...at('Ducas', 'Q36148', 'c56-p75'), // the Imperial family
      'John Lami': 'Q551722', 'Leunclavius': 'Q96077', 'John XI': 'Q181959', 'St. John the Eleemosynary': 'Q372668',
      'Protestants': 'Q23540', 'Protestant': 'Q23540', 'l’Esprit des Loix': 'Q514727', 'Mohammed, the son of Ali, the son of Abdallah': 'Q6892574',
      'Mohammed Emir Khoondah Shah': 'Q1377629', 'Abul Abbas': 'Q252087', 'Aboul Abbas': 'Q252087', 'Lewis of Bavaria': 'Q57161',
      'Turkestan': 'Q1315785', 'Benedict III': 'Q172445', 'Otho of Frisingen': 'Q435942', 'Otho Frisingen': 'Q435942', 'Andrew Dandolo': 'Q353193',
      'Alexander Severus': 'Q1769', 'Alexander the Third': 'Q160116', 'Hanckius': 'Q1903965', 'Rufus Avienus': 'Q366793',
      'Demetrius Poliorcetes': 'Q59734', 'Isaac Vossius': 'Q3112766', 'Bonfinius': 'Q266482', 'Aeneas Sylvius': 'Q101437',
      'St. Dominic Loricatus': 'Q3496527', 'Baskerville': 'Q455265', 'St. Sabas': 'Q316440', 'Benedictine': 'Q131132', 'Eugenius IV': 'Q167561',
      'Catalonia': 'Q5705', 'Gunther Ligurinus': 'Q712537', 'Sade': 'Q1677850', 'Exeter': 'Q134672', 'Ayoubites': 'Q180114', 'Cantemir': 'Q159933',
      'Astracan': 'Q3927', 'Laonicus Chalcondyles': 'Q324534', 'Socrat': 'Q913', 'Damietta': 'Q189383', 'Timour': 'Q8462',
      'Cherefeddin Ali': 'Q4520456', 'Mostasem': 'Q293454', 'Valois': 'Q1216298', 'Pachymer': 'Q318365', 'Revelations': 'Q42040',
      'Pope Innocent III': 'Q128076', 'Nicephorus Gregoras': 'Q372109', 'Irtish': 'Q128102', 'Septizonium': 'Q1234446',
      'Louis the Seventh': 'Q134259', 'Louis le Gros': 'Q165883', 'Philip Augustus': 'Q34428', 'Frangipani': 'Q588429', 'Isaac Angelus': 'Q37135',
      'Mainfroy': 'Q164889', 'Matreo Villani': 'Q777092', 'Assassins': 'Q187715', 'Cantacuzene': 'Q37084', 'Pandulphus Pisanus': 'Q1106691',
      'Suger': 'Q137934', 'Montferrat': 'Q10985042', 'Froissard': 'Q315000', 'Dugdale': 'Q783318', 'Malek Shaw': 'Q311482', 'Sangiar': 'Q337506',
      'Marinus Sanutus': 'Q1898561', 'Vertot': 'Q1529470', 'Godfrey of Viterbo': 'Q614256', 'Richard de St. Germano': 'Q349351',
      'Bernard Thesaurarius': 'Q108306726', 'Phirouz, or Azzerrad': 'Q3072917', 'Clement the Third': 'Q336684', 'Hamza, the son of Ali': 'Q615555',
      'George Cordinus': 'Q302990', 'first crusade': 'Q51649', 'first Crusade': 'Q51649', 'council of Illiberis': 'Q1262455', 'Byzantine synod': 'Q519139',
      'second Nicene council': 'Q187201', 'Council of Frankfort': 'Q637220', 'siege and surrender of Milan': 'Q12041939',
      'diet of Roncaglia': 'Q479844', 'league of Lombardy': 'Q623476', 'treaty of Constance': 'Q693411', 'captivity of Avignon': 'Q202558',
      'council of Constance': 'Q154001', 'war of Dahes and Gabrah': 'Q12211202', 'siege of Medina': 'Q826083', 'battle of Ohud': 'Q488278',
      'field of Ohud': 'Q488278', 'defeat of Ohud': 'Q488278', 'field of Beder': 'Q486124', 'conquest of Mecca': 'Q2092033',
      'reduction of Mecca': 'Q2092033', 'war of Honain': 'Q2300090', 'field of Honain': 'Q2300090', 'siege of Tayef': 'Q3087968',
      'battle of Muta': 'Q1639459', 'Day of the Camel': 'Q1133574', 'first siege of Constantinople': 'Q399482',
      'second siege of Constantinople': 'Q27900', 'last siege of Constantinople': 'Q160077', 'taking of Constantinople': 'Q160077',
      'siege of Jerusalem': 'Q815154', 'conquest of Omar': 'Q815154', 'battle of Cadesia': 'Q836844', 'defeat of Cadesia': 'Q836844',
      'sack of Ctesiphon': 'Q4118093', 'Jalula': 'Q2700721', 'battle of Nehavend': 'Q603549', 'victory of victories': 'Q603549',
      'battle of Arbela': 'Q179670', 'conquest of Persia': 'Q887684', 'conquest of Transoxiana': 'Q4817850', 'invasion of Syria': 'Q248984',
      'invasion of Egypt': 'Q317519', 'siege of Damascus': 'Q639827', 'battle of Yermuk': 'Q194226', 'victory of Pharsalia': 'Q203681',
      'siege of Rhodes': 'Q648993', 'siege of Memphis': 'Q48795853', 'siege of Babylon': 'Q48795853', 'synod of Chalcedon': 'Q170531',
      'siege of Alexandria': 'Q815105', 'conquest of Africa': 'Q925960', 'reduction of Africa': 'Q925960', 'conquest of Spain': 'Q1455917',
      'battle of Xeres': 'Q504172', 'field of Xeres': 'Q504172', 'captivity of Babylon': 'Q175447', 'sieges of Tyana': 'Q815221',
      'field of Tours': 'Q173077', 'invasion of France': 'Q129124', 'sack of Tauromenium': 'Q105123499', 'loss of Sicily': 'Q3687154',
      'loss of Syracuse': 'Q815213', 'invasion of Rome': 'Q979633', 'siege of Amorium': 'Q1669285', 'civil wars of the sons of Harun': 'Q3778593',
      'siege of Candia': 'Q43085092', 'siege of Patras': 'Q13842749', 'crusade, and persecution against the Albigeois': 'Q51657',
      'battle of Augsburgh': 'Q17515491', 'siege of Kiow': 'Q16683521', 'conquest of Bulgaria': 'Q2991800', 'field of Crotona': 'Q703523',
      'siege of Salerno': 'Q104871836', 'battle of Civitella': 'Q61100', 'field of Ceramio': 'Q85859789', 'siege of Palermo': 'Q136288506',
      'invasion of Sicily': 'Q135172832', 'conquest of Apulia and Sicily': 'Q74011', 'battle of Hastings': 'Q83224', 'battle of Durazzo': 'Q1987213',
      'fields of Durazzo': 'Q1987213', 'unfortunate crusade': 'Q51654', 'second crusade': 'Q51653', 'sack of Thessalonica': 'Q2154485',
      'day of Zendecan': 'Q26493', 'victory of Zendecan': 'Q26493', 'first general synod of the Catholics': 'Q133331', 'siege of Nice': 'Q642117',
      'conquest of Nice': 'Q642117', 'siege of Antioch': 'Q741098', 'victory of Antioch': 'Q40037480', 'battle of Antioch': 'Q40037480',
      'defeat of Kerboga': 'Q40037480', 'battle of Dorylaeum': 'Q12428', 'loss of Jerusalem': 'Q456993', 'siege of Titus': 'Q844886',
      'battle of Ascalon': 'Q827472', 'siege of Tripoli': 'Q1723525', 'siege of Sidon': 'Q3431465', 'siege of Acre': 'Q815116',
      'council of Clermont': 'Q49964', 'synod of Placentia': 'Q1999788', 'council of Placentia': 'Q1999788', 'siege of Amalphi': 'Q51987595',
      'council of Nice': 'Q133331',
      // the country and its mountains, at no date of one of its kingdoms, as in volume IV
     
      ...at('Armenia', 'Q211263', 'c51-p46', 'c52-p72', 'c52-p122', 'c53-p17', 'c54-p03', 'c54-p14', 'c54-p22', 'c54-p27', 'c54-n30', 'c57-p39', 'c57-p40#1', 'c57-p40#2', 'c57-p46', 'c57-n48', 'c57-p108', 'c58-p123'),
      ...at('Lami', 'Q551722', 'c52-n31'),
      // the historian of Hungary; “Pray,” at c55-n87 is the verb
      ...at('Pray', 'Q84755', 'c55-n22', 'c55-n23', 'c55-n25', 'c55-n29', 'c55-n33', 'c55-n44', 'c55-n51'),
      // the old Bulgaria of the Volga and the Azoph
      ...at('Bulgaria', 'Q191484', 'c55-p03#1', 'c55-n05'),
      ...at('London', 'Q84', 'c50-n50#1', 'c50-n50#2', 'c50-n138', 'c51-n43', 'c52-n83', 'c52-n96', 'c54-n40', 'c58-n50'),
      // the island, before the Latin kingdom
      ...at('Cyprus', 'Q644636', 'c50-p238', 'c51-p119', 'c51-n122', 'c52-p101', 'c52-p157', 'c53-p14#1', 'c53-p14#2'),
      ...at('Cyprus', 'Q213638', 'c58-n193'),
      // the land of the tribes beyond the Rhine, till Charlemagne subdued it
      ...at('Germany', 'Q62646', 'c49-p75', 'c49-p148#1', 'c49-p148#2', 'c49-p148#3', 'c49-p148#4', 'c51-p246', 'c52-p45'),
      // the Poland of Gibbon’s own map
      ...at('Poland', 'Q172107', 'c49-p138', 'c52-p42'),
      ...at('Gulf', 'Q13924', 'c55-p03', 'c56-p01#2'),
      ...at('Mohammed', 'Q6892574', 'c52-p51#2'),
      ...at('Conrad', 'Q157133', 'c56-n141'),
      // the duchy of the tenth and eleventh centuries
      ...at('Bavaria', 'Q47261', 'c55-p39#2', 'c55-p46#1', 'c55-p46#2', 'c58-p06'),
      ...at('Hallam', 'Q1234977', 'c49-n127#2', 'c49-n189', 'c54-n02#1'),
      ...at('Benedict', 'Q172445', 'c49-n171#2'),
      ...at('Frisingen', 'Q435942', 'c49-n190'),
      ...at('Theodosius', 'Q41836', 'c52-p15'),
      ...at('Avienus', 'Q366793', 'c51-n87#2'),
      // Poliorcetes, before Rhodes
      ...at('Demetrius', 'Q59734', 'c51-p119'),
      ...at('Isaac', 'Q246434', 'c53-p47'),
      ...at('Andronicus', 'Q37067', 'c53-n52'),
      ...at('Middle Ages', null, 'c49-n189', 'c54-n02'), // Hallam’s book, whose author is linked beside it
      ...untag('Acquisitione Terrae Sanctae'), // the title of Bernardus Thesaurarius’s book, whose author is linked beside it
      ...at('St. Dominic', 'Q3496527', 'c58-p33'),
      ...at('Aethiopia', 'Q139377', 'c50-p03'),
      ...at('Soliman', 'Q8474', 'c50-n28'),
      ...at('Heraclius', 'Q31513', 'c51-n113'),
      ...at('Mauritania', 'Q309272', 'c51-p193'),
      ...at('Valesii', 'Q2825298', 'c58-n02'),
      ...at('Ulysses', 'Q47231', 'c58-p126'),
      ...at('Bernardus Thesaurarius', 'Q108306726', 'c58-n24', 'c58-n177'),
      ...at('Bernard. Thesaur', 'Q108306726', 'c58-n67'),
      // the armourer who betrayed Antioch
      ...at('Phirouz', 'Q3072917', 'c58-p126#1', 'c58-p126#2'),
      ...at('Guibert of Ravenna', 'Q336684', 'c58-p06'),
      ...at('Hamza', 'Q615555', 'c57-n103#2'),
      ...at('golden bull', 'Q567601', 'c49-p204'),
      // the battle named from the ditch of Medina
      ...at('ditch', 'Q826083', 'c50-n167', 'c50-p160'),
      // the first, of 674-678
      ...at('siege of Constantinople', 'Q399482', 'c50-p240', 'c52-p02', 'c52-n04'),
      // the second, of 717-718
      ...at('siege of Constantinople', 'Q27900', 'c52-n23'),
      // of 1453
      ...at('conquest of Constantinople', 'Q160077', 'c52-p03'),
      // of 1204, which Nicetas saw
      ...at('fall of Constantinople', 'Q1750892', 'c56-n154'),
      ...at('conquest of Syria', 'Q248984', 'c51-n67', 'c51-p83'),
      // Amrou’s
      ...at('conquest of Egypt', 'Q317519', 'c51-n67', 'c51-p124#1', 'c51-p124#2', 'c51-n130', 'c51-n142', 'c51-n174'),
      ...at('conquest of Damascus', 'Q639827', 'c51-p83'),
      ...at('loss of Alexandria', 'Q815105', 'c51-p143', 'c51-n147'),
      ...at('taking of Alexandria', 'Q815105', 'c51-n145'),
      ...at('conquest of Alexandria', 'Q815105', 'c51-p149'),
      ...at('defeat of the Arabs', 'Q173077', 'c52-n37'),
      // the Arabs’
      ...at('conquest of Sicily', 'Q3687154', 'c56-p27'),
      // the Normans’
      ...at('conquest of Sicily', 'Q135172832', 'c56-n69', 'c56-p75'),
      // the Fatimites’
      ...at('conquest of Egypt', 'Q85760625', 'c56-p128'),
      ...at('conquest of Jerusalem', 'Q456993', 'c58-n140', 'c58-p195'),
      // “the synods of Constance and Placentia”
      ...at('Placentia', 'Q1999788', 'c58-p06#1'),
    },
  }),
  gibbon(6, {
    gutenberg: 736, first: 59, count: 13, written: 1787, published: 1788, appeared: '1788',
    // From the crusades (1096) to the fall of Constantinople and the ruins of Rome in the fifteenth century.
    era: [1096, 1500],
    start: /^ {6}Chapter LIX:/,
    // Chapter LXV's long title has lost a comma: "Georgia, Tartary, Russia, India" (the file has the title once).
    fix: [['Tartary Russia', 'Tartary, Russia']],
    // The volume's own cast (step 7, 16 December 2026; bibliotheca/data/cast/decline-and-fall-6.json) feeds the men,
    // places and works its sentences settle. The strings below are the book's alone. A bare royal name goes to the man
    // who bears it at that place (the Palaeologi, the Latin emperors, the kings of the crusades, the popes and the
    // sultans are each decided place by place below them); a few stand by default for the man who bears them most
    // often here (Richard the First, Innocent the Third, the doge Henry Dandolo, Anna Comnena).
    // Rome is the city of the popes, and Ancient Rome where the text looks back on the Republic and the Caesars; Italy
    // and Spain are the peninsulas, Syria the country of the crusades, Egypt medieval Egypt. Germany is the Empire's
    // and France the Kingdom of France. Jerusalem is the city, and the crusaders' kingdom only where the sentence
    // speaks of the state or its crown; Nice, Trebizond and Epirus are the places, and the Greek empires and the
    // despot's state by places; Naples is the city, and the kingdom by places. Colonna is the house of Rome.
    // Russia is the great dukes' and the khans' of the twelfth to fifteenth centuries ("the great dukes of Russia",
    // "the conquest of Russia" by the Moguls), not the empire of 1721; Poland the medieval kingdom ("the kings of
    // Poland and Bohemia" of 1147, "Ladislaus of Poland"), split in the lake between its kingdoms of 1025–1385 and
    // 1386–1569 and not the Commonwealth of 1569; Japan is Cublai's target of the 1270s and the Buddhists' Japan, not
    // the Tokugawa shogunate. Poland and Japan are left untagged, and Russia is tagged in its places. The Song of
    // Chapter LXIV ("the dynasty of the Song", in italics in the file) are the Song dynasty, a word the text also has
    // in lower case. The Jubilee's "apostolic churches of St. Peter and St. Paul" (chapter LXIX) are the two basilicas
    // of Rome, not the apostles. Geneva is the Lake of Geneva of a note and Robert of Geneva, "Clement the Seventh",
    // neither the Republic of 1534 to 1815 the lake has under the word, its entry (the re-tag after VM's canon list,
    // 25 November 2026).
    // Pisani "abandoned to his rivals the sovereignty of the sea" (c63-p73): naval mastery, not the doctrine of
    // sovereignty; the phrase is left untagged whole, so the volume's other uses of "sovereignty" keep their tag (the
    // small points of 4 December 2026, C17). The Latin colony at Constantinople, "New France" as it was styled
    // (c61-p50), is not the French colony in North America; left untagged whole, so its "France" is no term either (the
    // re-tag of 4 December 2026).
    // The second readers of 5 December 2026: "alumna Francia" in the epithets of the countries of Europe that chapter
    // LXIV's note copies (c64-n53, beside Hispania, Anglia, Italia) is the France of the volume's centuries (it opens
    // in 1096), not the Frankish kingdom of 481 to 843 that is the lake's Francia, so it is left untagged whole (the
    // bare word of c71-n40, in "the Saxon poet, (A.D. 887—899,)" on Charlemagne, is that kingdom, and stays). The
    // Normans who overwhelmed the West with the "Saracens, and Hungarians" (c61-p90) and those against whom Robert the
    // Strong, "(A.D. 863—873,)", was slain (c61-n103) came before the settlements of 911 that made the Normans of the
    // lake's entry (English Wikipedia, Normans, revision 1385903792), so both are left untagged.
    // "G." is Guizot's and "M." Milman's signature.
    decisions: {
      ...at('Corea', null, 'c64-p35'), // held as shipped: NSC-68's cast feeds Korea (Q18097), whose Wikidata aliases bring "Corea", since 18 December 2026
      'Abu Ayub': 'Q334813', Abulpharag: 'Q380295', Abydus: 'Q336446', Achaia: 'Q332005', Acre: 'Q126084',
      Addison: 'Q206384', Agamemnon: 'Q128176', Agathias: 'Q233136', Aidin: 'Q717112', Aimoin: 'Q1283657',
      Aix: 'Q1017', Aladin: 'Q61964', Albans: 'Q17645367', Aldus: 'Q213220', Alexias: 'Q177359',
      'Alexius Comnenus': 'Q41600', Ali: 'Q39619', Amalric: 'Q311808', Amaury: 'Q311808', America: 'Q828',
      'Ammianus Marcellinus': 'Q172198', 'Annali d’ Italia': 'Q3617891', Anne: 'Q179284', Annibaldi: 'Q3618046',
      Antichrist: 'Q174546', Antonines: 'Q3291176', 'Antoninus Caracalla': 'Q1446', Apennine: 'Q1285',
      Apollo: 'Q37340', Appian: 'Q190368', Aquitain: 'Q7703611', Arcadius: 'Q159369', Archipelago: 'Q34575',
      Argos: 'Q189901', Arnold: 'Q456806', Arragon: 'Q199442', Arras: 'Q131329', Arrian: 'Q31845', Artois: 'Q159987',
      Asan: 'Q748091', Asia: 'Q48', Asseman: 'Q554853', Assemannus: 'Q554853', Assyria: 'Q41137', Asti: 'Q6122',
      Atho: 'Q3143527', Athos: 'Q130321', 'Atlantic Ocean': 'Q97', Attica: 'Q122443', 'Atticâ': 'Q122443',
      Attila: 'Q36724', Augustin: 'Q8018', Augustus: 'Q1405', Ausonius: 'Q234593', Bacchus: 'Q41680',
      Balch: 'Q182159', 'Baldwin II': 'Q269573', Banduri: 'Q1091050', Barberini: 'Q807815', Barcelona: 'Q1492',
      Barkok: 'Q248996', Baskerville: 'Q455265', Bayle: 'Q214816', Beaufort: 'Q2413971', Beda: 'Q154938',
      Bekker: 'Q77606', Belisarius: 'Q174943', Belon: 'Q445560', 'Benedict XI': 'Q169301', Berlin: 'Q64',
      Bernard: 'Q188411', Berytus: 'Q3820', Bessarion: 'Q299446', Bibars: 'Q192960', Blois: 'Q160927',
      Bodleian: 'Q82133', Bohadin: 'Q253568', Bohemond: 'Q220806', Boileau: 'Q188857', Bollandists: 'Q670974',
      Borneo: 'Q36117', Bouillaud: 'Q711273', Boulogne: 'Q81997', Bourbon: 'Q58389', Bourdeaux: 'Q1479',
      Brancaleone: 'Q3643614', Brindisi: 'Q13496', Bruges: 'Q12994', Brundusium: 'Q13496', Buda: 'Q193478',
      Byzantium: 'Q23725', Calabria: 'Q1458', Callimachus: 'Q722544', 'Campagna of Rome': 'Q1030086',
      Candia: 'Q34374', 'Cannæ': 'Q179591', Cantacuzen: 'Q37084', Cantacuzeni: 'Q1642698', Cantacuzenus: 'Q37084',
      Cantemir: 'Q159933', Capua: 'Q58477', Caracalla: 'Q1446', Carmelites: 'Q186277', Carpathian: 'Q1288',
      Castille: 'Q217196', Catharine: 'Q229190', Cato: 'Q193506', Cedrenus: 'Q360883', Chalcedon: 'Q337381',
      Chalcis: 'Q979091', Chandler: 'Q323506', Chardin: 'Q714834', 'Cherefeddin Ali': 'Q4520456',
      Chersonesus: 'Q638445', Chosroes: 'Q212732', Chrysoloras: 'Q434356', Chrysostom: 'Q43706', Clarke: 'Q962778',
      'Clement VII': 'Q320371', 'Clement the Seventh': 'Q320371', Clermont: 'Q42168', Clotaire: 'Q28984',
      Clovis: 'Q82339', Coliseum: 'Q10285', Colonna: 'Q327202', Columella: 'Q318317', 'Conrad III': 'Q157133',
      Conti: 'Q3688910', Corfu: 'Q121378', Corinth: 'Q1363688', Cornwall: 'Q23148', Cybele: 'Q188236',
      Cydnus: 'Q3515829', Cyprus: 'Q644636', Cyrus: 'Q8423', Cyzicus: 'Q615449', Dandolo: 'Q205688', Dante: 'Q1067',
      Darius: 'Q44387', Daru: 'Q715144', Dexippus: 'Q363468', Diarbekir: 'Q83387', Diocletian: 'Q43107',
      Diodorus: 'Q171241', 'Diodorus Siculus': 'Q171241', 'Dion Cassius': 'Q185223', Dominic: 'Q44091',
      Donatus: 'Q20203291', Dow: 'Q2833104', Dryden: 'Q213355', Dubos: 'Q432585', Dugdale: 'Q783318',
      Dupin: 'Q3261837', 'D’Anville': 'Q733907', 'D’Herbelot': 'Q809421', 'Eastern empire': 'Q12544',
      'Ebn Schounah': 'Q31301558', Egypt: 'Q11696332', Elbe: 'Q1644', Epirus: 'Q565751', 'Esprit des Loix': 'Q514727',
      Este: 'Q34607', 'Eugenius IV': 'Q167561', Eunapius: 'Q343018', Exeter: 'Q134672', Fabricius: 'Q61894',
      Falconet: 'Q33083155', Farnese: 'Q859466', Fatimite: 'Q160307', Fatimites: 'Q160307', Ferrara: 'Q13362',
      Flaminian: 'Q374149', Flanders: 'Q157070', Fleury: 'Q929742', 'Fra Paolo': 'Q1349158', France: 'Q70972',
      Franconia: 'Q150907', Frangipani: 'Q588429', Frankfort: 'Q1794', 'Frederic I': 'Q79789',
      'Frederic III': 'Q150966', 'Frederic the First': 'Q79789', Frisingen: 'Q435942', Gale: 'Q2424128',
      Galerius: 'Q172168', Gallienus: 'Q104475', Gaubil: 'Q586221', Germania: 'Q62646', Germany: 'Q12548',
      Gibbon: 'Q161841', Goguet: 'Q18714346', Gothland: 'Q1027830', Greaves: 'Q381336', Greg: 'Q372109',
      Gregoras: 'Q372109', Gronov: 'Q642604', Gruter: 'Q64263', Guicciardini: 'Q44601', Guignes: 'Q1708317',
      Guiscard: 'Q203792', Gunther: 'Q712537', Guntherus: 'Q712537', Gyllius: 'Q2292575', Hadrian: 'Q1427',
      Hallam: 'Q1234977', Halys: 'Q257785', Hamburgh: 'Q1055', Hannibal: 'Q36456', Havercamp: 'Q3483509',
      Heeren: 'Q24139', Hems: 'Q131301', 'Henry the Fourth': 'Q60094', 'Henry the Seventh': 'Q675493',
      Hercules: 'Q122248', Herod: 'Q26825', Heyne: 'Q63182', Hindostan: 'Q60140', 'History of the Decline': 'Q313030',
      Hobhouse: 'Q332595', Hocsemius: 'Q27964782', Holland: 'Q102911', Honorius: 'Q159798',
      Horat: 'Q6197', Hosein: 'Q112128', 'Hugh Capet': 'Q159575', Hume: 'Q37160', 'Hæmus': 'Q170427',
      Iconium: 'Q79857', Ilderim: 'Q128358', India: 'Q60140', Innocent: 'Q128076', 'Innocent III': 'Q128076',
      Institutes: 'Q116689540', Institutions: 'Q116689540', Ionia: 'Q620874', 'Ioniâ': 'Q620874', Ireland: 'Q22890',
      Isa: 'Q1085744', 'Island of Cyprus': 'Q644636', 'Isle of Candia': 'Q34374', Isocrates: 'Q221182',
      Istria: 'Q639912', Italia: 'Q145694', Italy: 'Q145694', Jacobite: 'Q210540', Jacobites: 'Q210540',
      Jesuits: 'Q36380', Jodelle: 'Q289801', Johnson: 'Q183266', Joinville: 'Q328747', Joscelin: 'Q51719',
      Joshua: 'Q47680', 'Julius II': 'Q80516', Justinian: 'Q41866', Kerman: 'Q171714', Kipzak: 'Q79965',
      Klaproth: 'Q77068', Labat: 'Q558167', Lancelot: 'Q56006861', Larissa: 'Q178405', Laugier: 'Q1892528',
      Lausanne: 'Q807', 'Le Beau': 'Q2959595', 'Le Clerc': 'Q116022', Leipsic: 'Q2079', Lenfant: 'Q6120679',
      'Leo III': 'Q132086', Leonardus: 'Q3271549', 'Leonardus Chiensis': 'Q3271549', 'Leontius Pilatus': 'Q1248865',
      Levesque: 'Q3382927', Liege: 'Q3992', Lisbon: 'Q597', Locke: 'Q9353', Longuerue: 'Q3261757',
      'Low Countries': 'Q476033', Lucca: 'Q13373', Lydus: 'Q1389145', Lyons: 'Q456', Maffei: 'Q1587432',
      Mahomet: 'Q9458', Mamaluke: 'Q947784', Mamalukes: 'Q947784', Mantua: 'Q6247', 'Manuel Comnenus': 'Q41610',
      Marcian: 'Q178004', Mariana: 'Q939889', Marino: 'Q242926', 'Marinus Barletius': 'Q464230',
      'Marinus Sanutus': 'Q1898561', 'Mark of Ephesus': 'Q738727', Marsigli: 'Q470543', 'Matt. Paris': 'Q369366',
      Maximian: 'Q46768', Mentz: 'Q1720', Merou: 'Q193325', Mesopotamia: 'Q11767', Michaud: 'Q1041329', Milan: 'Q490',
      Minorbino: 'Q23203', Montfaucon: 'Q705306', Morad: 'Q131394', Moses: 'Q9077', 'Mount Athos': 'Q130321',
      'Mount Atlas': 'Q130135', 'Mount Hymettus': 'Q1232266', Murad: 'Q131394', Muratori: 'Q471529',
      Muzalon: 'Q2568187', 'Mæotis': 'Q35000', Namur: 'Q134121', Naples: 'Q2634', Napoli: 'Q202337',
      Nardini: 'Q3064854', Narni: 'Q10866', Navarre: 'Q200262', Navona: 'Q463400', Neptune: 'Q3954',
      'Nic. Greg': 'Q372109', Nicetas: 'Q297340', 'Nicholas III': 'Q170859', Noah: 'Q81422', Novogorod: 'Q2235',
      Numa: 'Q200031', Numidia: 'Q12901244', 'Odericus Raynaldus': 'Q3349145', 'Old Testament': 'Q19786',
      Omar: 'Q8467', Orosius: 'Q311456', 'Othman Empire': 'Q12560', Pagi: 'Q4775521', Pandulph: 'Q1106691',
      Paul: 'Q9200', Pekin: 'Q956', Pera: 'Q501817', Pergamus: 'Q18986', Pericles: 'Q80398', Petavius: 'Q1187608',
      'Petit de la Croix': 'Q561423', Peysonnel: 'Q2976681', Phasis: 'Q203409', Phidias: 'Q177302',
      Philippi: 'Q379652', Philostrat: 'Q2274948', 'Phocæa': 'Q428732', Phot: 'Q243187', Phrygia: 'Q32579',
      Pilatus: 'Q1248865', Pisani: 'Q12797448', Platner: 'Q990955', Plin: 'Q82778', Po: 'Q643',
      Pocock: 'Q1748131', Poitiers: 'Q6616', Porcaro: 'Q967257', Procida: 'Q1227361', Procopius: 'Q186153',
      Ptolemies: 'Q131976', Punjab: 'Q169132', Pylades: 'Q494886', Pyrrhus: 'Q172353', Quirinal: 'Q207896',
      Raphael: 'Q5597', Remusat: 'Q716743', Renaudot: 'Q710804', Revelations: 'Q42040', Rheims: 'Q41876',
      Richard: 'Q42305', Rienzi: 'Q433189', Rimini: 'Q13369', 'Robert Stephens': 'Q260921', Robertson: 'Q1113461',
      Roma: 'Q220', Romagna: 'Q244482', Rome: 'Q220', Roum: 'Q975405', Rowland: 'Q207535', Rycaut: 'Q3372144',
      Sade: 'Q1677850', Salisbury: 'Q160642', Sallust: 'Q7170', Sanuto: 'Q781378', Sanutus: 'Q1898561',
      Saphadin: 'Q285133', Sapor: 'Q234860', Sardinia: 'Q1462', Sarmatia: 'Q2528503', Sarukhan: 'Q1968654',
      Savary: 'Q2627488', Savelli: 'Q3271493', Saxony: 'Q164092', Scaliger: 'Q315163', Scandinavia: 'Q21195',
      Schmidt: 'Q1927962', Scutari: 'Q326339', Seine: 'Q1471', Selden: 'Q735697', Seneca: 'Q2054',
      Sennacherib: 'Q207140', 'Servius Tullius': 'Q192998', Severus: 'Q1442', Shakspeare: 'Q692', Sidon: 'Q163490',
      Sienna: 'Q2751', Sihon: 'Q483159', Silesia: 'Q81720', 'Simon of Montfort': 'Q303703', Sinope: 'Q599416',
      'Sir John Marsham': 'Q7527919', Socrates: 'Q913', Soissons: 'Q167152', Song: 'Q7462', Spain: 'Q12837',
      Spon: 'Q1320032', Spond: 'Q493670', Spondanum: 'Q493670', 'St. Andrew': 'Q43399', 'St. Peter': 'Q33923',
      'St. Sophia': 'Q12506', 'Stephen Colonna': 'Q3497957', Strasburg: 'Q6602', Strymon: 'Q204127', Sueton: 'Q10133',
      Swinburne: 'Q2413284', 'Sylvester Syropulus': 'Q247133', Syria: 'Q13415123', Tamerlane: 'Q8462',
      Tana: 'Q102762', Tancred: 'Q51720', Tarentum: 'Q13498', Tarsus: 'Q134287', Tavernier: 'Q145030',
      Tempe: 'Q258540', Thames: 'Q19686', Thebais: 'Q768515', Theodoric: 'Q105105', Theodosius: 'Q46696',
      Theseus: 'Q1320718', Thibaut: 'Q282436', Thomassin: 'Q943337', Thuanus: 'Q1312086', Thyatira: 'Q1135603',
      Tiberias: 'Q151920', Timour: 'Q8462', Titus: 'Q1421', Toledo: 'Q5836', Tournay: 'Q173219', Tralles: 'Q170457',
      Transylvania: 'Q39473', Trebizond: 'Q45301', Troyes: 'Q5489', Tuli: 'Q7517', Turin: 'Q495',
      Turkestan: 'Q1315785', Urbino: 'Q2759', Usher: 'Q333481', Venus: 'Q47652', Vienna: 'Q1741', Villani: 'Q704179',
      Villaret: 'Q1708179', Villehardouin: 'Q5361', Virgin: 'Q345', 'Virgin Mary': 'Q345', Vistula: 'Q548',
      Vitellius: 'Q1417', Vitriaco: 'Q654608', Vossius: 'Q785925', Wading: 'Q1771793', 'Walter de Brienne': 'Q721440',
      'Wealth of Nations': 'Q233562', 'Western empire': 'Q42834', Wheeler: 'Q7526946', Wilken: 'Q110207',
      'William of Malmsbury': 'Q345524', Winchester: 'Q172157', Xiphilin: 'Q1362318', Yolande: 'Q232147',
      Yuen: 'Q7313', Zagatai: 'Q487543', Zeugma: 'Q196987', Zuinglius: 'Q123034', 'castle of St. Angelo': 'Q486382',
      // Champagne is the county and Montferrat the marquisate wherever they stand alone (16 December 2026, each read).
      Champagne: 'Q546266', Montferrat: 'Q10985042',
      crusades: 'Q12546', 'empire of the East': 'Q12544',
      // Left out of this book altogether: the peoples (Huns, Goths, Visigoths, Vandals), counted and not linked, as in
      // the earlier volumes; Jacobitism (the Stuarts' party: the Jacobites here are the church of Jacob Baradaeus); and
      // modern Syria.
      Q45813: null, Q42193: null, Q23693: null, Q42211: null, Q212983: null, Q858: null,
      ...untag('Annales Turcici', 'Bay', 'Bec', 'Burgundy', 'Caroccio', 'Carte', 'Cencio', 'Concile', 'Conrad', 'Dacia',
      'Dane', 'Ecclesiastical Annals', 'Elizabeth', 'Essay', 'Familiæ Byzantinæ', 'Franciscan', 'Geneva', 'Gentoos',
      'George', 'Georgiis', 'Gerard', 'Græcis Illustribus', 'Gulf', 'Index Geographicus', 'Italian Historians',
      'Itinerary', 'Japan', 'John', 'Lenc', 'Levant', 'Lombardy', 'Macedonian', 'Malatesta', 'Memoirs', 'New France',
      'Normans, Saracens', 'Pharaohs', 'Poland', 'Reggio', 'Roma Antica', 'Siculus', 'Sir', 'Sophia', 'Spaniard',
      'St. Martin', 'Stato Militaire', 'Sylloge', 'Teutonici', 'Thomas', 'William', 'alumna Francia',
      'churches of St. Peter and St. Paul', 'country against the Normans', 'sovereignty of the sea'),
      // Louis → untagged (1): a coin, and Louis de Beaufremont
      ...at('Louis', null, 'c61-n107'),
      // Louis → Q346 (22): St. Louis (Louis IX)
      ...at('Louis', 'Q346', 'c59-n68', 'c59-n81', 'c59-p119#2', 'c59-p119#3', 'c59-n120', 'c59-n122', 'c59-p124#1', 'c59-p124#2', 'c59-p124#3', 'c59-n126', 'c59-n127', 'c59-n128', 'c59-p129#1', 'c59-p129#2', 'c59-n130', 'c61-p66', 'c61-n75', 'c61-p104', 'c62-n20', 'c62-p51#1', 'c62-p51#2', 'c62-p51#4'),
      // Louis → untagged (1): Louis, count of Blois and Chartres (no name of the volume brings him, or it, into the lake)
      ...at('Louis', null, 'c60-p34'),
      // Louis → Q7742 (4): Louis XIV
      ...at('Louis', 'Q7742', 'c61-n71', 'c70-n09', 'c70-n130#1', 'c70-n130#2'),
      // Louis → Q134259 (10): Louis VII, the leader of the second crusade
      ...at('Louis', 'Q134259', 'c59-p13', 'c59-p20', 'c59-n23', 'c59-p26#1', 'c59-p26#2', 'c59-p26#3', 'c59-p26#4', 'c59-n28#1', 'c59-n28#2', 'c59-n30'),
      // John → Q37088 (4): John IV Lascaris, the child whom Michael Palaeologus blinded
      ...at('John', 'Q37088', 'c61-p72', 'c61-p76', 'c62-p08#2', 'c62-p18#1'),
      // John → Q294439 (3): Calo-John, king of the Bulgarians
      ...at('John', 'Q294439', 'c60-p27', 'c61-p30', 'c61-n43'),
      // John → Q37074 (3): John of Selybria (John VII), the son of Andronicus
      ...at('John', 'Q37074', 'c64-p112#2', 'c64-p115#1', 'c64-p115#2'),
      // John → Q37062 (3): John VIII Palaeologus
      ...at('John', 'Q37062', 'c65-p109', 'c65-n111', 'c66-n38'),
      // John → Q118192 (1): Prester John
      ...at('John', 'Q118192', 'c64-n06'),
      // John → Q315149 (1): John de Plano Carpini
      ...at('John', 'Q315149', 'c64-n24'),
      // John → Q129308 (1): John, king of England
      ...at('John', 'Q129308', 'c59-p107'),
      // John → Q298901 (2): John, count of Nevers, afterwards duke of Burgundy
      ...at('John', 'Q298901', 'c64-p103', 'c66-p19'),
      // John → Q126084 (3): St. John d’Acre, the town
      ...at('John', 'Q126084', 'c59-n92#1', 'c59-p132', 'c60-n87'),
      // John → Q187549 (2): the knights of St. John
      ...at('John', 'Q187549', 'c64-p73', 'c64-p82'),
      // John → untagged (1): John Sagorninus, the Venetian chronicler (no name of the volume brings him, or it, into the lake)
      // John → Q775414 (1): John Boivin, the editor
      ...at('John', 'Q775414', 'c61-n73'),
      // John → untagged (1): John of Lancaster (John of Gaunt) (no name of the volume brings him, or it, into the lake)
      ...at('John', null, 'c61-p109'),
      // John → untagged (1): John Galeazzo Visconti (no name of the volume brings him, or it, into the lake)
      ...at('John', null, 'c66-n22'),
      // John → untagged (1): John of Ravenna, the scholar of Petrarch (no name of the volume brings him, or it, into the lake)
      ...at('John', null, 'c66-p116'),
      // John → untagged (1): John Castriot, the father of Scanderbeg (no name of the volume brings him, or it, into the lake)
      ...at('John', null, 'c67-p49#2'),
      // John → untagged (1): John of Salisbury (no name of the volume brings him, or it, into the lake)
      ...at('John', null, 'c69-n14'),
      // John → Q27964782 (1): John Hocsemius
      ...at('John', 'Q27964782', 'c70-n18'),
      // John → Q67214758 (1): John Pepin, count of Minorbino
      ...at('John', 'Q67214758', 'c70-p65'),
      // John → untagged (1): John Gaudier (no name of the volume brings him, or it, into the lake)
      ...at('John', null, 'c64-n72'),
      // John → untagged (8): the Colonnas of the name, the feast of St. John, John Chrysoloras and others met once, and the prince of Trebizond the note names
      ...at('John', null, 'c59-n92#2', 'c60-p51', 'c61-n27', 'c65-p82', 'c66-n96', 'c69-p117', 'c70-p60', 'c71-n85'),
      // Michael → Q443671 (3): Michael Choniates, the brother of Nicetas
      ...at('Michael', 'Q443671', 'c61-n14', 'c62-n82#2', 'c62-n82#3'),
      // Michael → untagged (1): Michael Panaretus (no name of the volume brings him, or it, into the lake)
      ...at('Michael', null, 'c61-n26'),
      // Michael → Q441429 (2): Michael Angelus, despot of Epirus
      ...at('Michael', 'Q441429', 'c61-p19', 'c61-p47'),
      // Michael → Q37098 (5): Michael IX, the son of the elder Andronicus
      ...at('Michael', 'Q37098', 'c62-p65', 'c62-n74', 'c63-p10#1', 'c63-p10#2', 'c63-p10#3'),
      // Michael → Q439834 (1): Michael Ducas, the historian
      ...at('Michael', 'Q439834', 'c64-n91'),
      // Michael → untagged (1): St. Michael the archangel (no name of the volume brings him, or it, into the lake)
      ...at('Michael', null, 'c68-p21'),
      // Michael → untagged (1): Michael Catharus
      ...at('Michael', null, 'c63-n13'),
      // Michael → untagged (1): Michael Angelo Buonarotti (no name of the volume brings him, or it, into the lake)
      ...at('Michael', null, 'c71-p92'),
      // Michael → Q200033 (28): Michael VIII Palaeologus
      ...at('Michael', 'Q200033', 'c61-p76#1', 'c61-p76#2', 'c61-n77', 'c62-p14#2', 'c62-p14#3', 'c62-p14#4', 'c62-p14#5', 'c62-p18#1', 'c62-p18#2', 'c62-p23#1', 'c62-p23#2', 'c62-p28#1', 'c62-p28#2', 'c62-p28#3', 'c62-n31', 'c62-p32', 'c62-p38#1', 'c62-p38#2', 'c62-n39', 'c62-p40#1', 'c62-p40#2', 'c62-p46#1', 'c62-p46#2', 'c62-n48', 'c62-p51#1', 'c62-p51#2', 'c62-p59', 'c66-p01'),
      // Andronicus → Q41830 (4): Andronicus I Comnenus
      ...at('Andronicus', 'Q41830', 'c60-p17', 'c60-p24#1', 'c60-p24#2', 'c61-p19'),
      // Andronicus → untagged (2): a prince of Trebizond, and Andronicus of Thessalonica
      ...at('Andronicus', null, 'c61-n27', 'c66-n126'),
      // Andronicus → Q37078 (4): Andronicus IV, the son of John Palaeologus
      ...at('Andronicus', 'Q37078', 'c64-p112', 'c66-p09#2', 'c66-p11', 'c66-n18'),
      // Andronicus → Q2631753 (2): Andronicus the despot of Thessalonica, the son of Manuel II
      ...at('Andronicus', 'Q2631753', 'c66-p36', 'c67-p62'),
      // Andronicus → Q37063 (29): Andronicus the younger (Andronicus III)
      ...at('Andronicus', 'Q37063', 'c63-p06', 'c63-p10#2', 'c63-p10#4', 'c63-p10#5', 'c63-p10#6', 'c63-n13', 'c63-p14#1', 'c63-p14#2', 'c63-p14#3', 'c63-n15', 'c63-n16', 'c63-p17#2', 'c63-p17#3', 'c63-p23#2', 'c63-p23#3', 'c63-n24', 'c63-p32#1', 'c63-p32#2', 'c63-p52#1', 'c63-p52#2', 'c63-p57', 'c64-n76', 'c64-p82', 'c66-p01#2', 'c66-p01#3', 'c66-p01#4', 'c66-p05', 'c66-p09#1', 'c63-p37'),
      // Andronicus → Q37067 (26): Andronicus the elder (Andronicus II)
      ...at('Andronicus', 'Q37067', 'c62-p38', 'c62-p40', 'c62-p46', 'c62-p65#1', 'c62-p65#2', 'c62-p65#3', 'c62-p65#4', 'c62-n72', 'c62-n73', 'c63-p01', 'c63-p03#1', 'c63-p03#2', 'c63-p03#3', 'c63-n04', 'c63-n08', 'c63-n09', 'c63-p10#1', 'c63-p10#3', 'c63-p17#1', 'c63-p17#4', 'c63-p23#1', 'c63-p52#3', 'c63-p63', 'c63-p71', 'c66-p01#1', 'c67-n05'),
      // Manuel → untagged (1): Manuel, the son of Andronicus I (no name of the volume brings him, or it, into the lake)
      ...at('Manuel', null, 'c61-n26'),
      // Manuel → Q41610 (15): Manuel I Comnenus
      ...at('Manuel', 'Q41610', 'c59-n11', 'c59-p20#2', 'c59-p20#3', 'c59-p20#4', 'c59-p26', 'c59-n28', 'c60-p17#1', 'c60-p17#3', 'c60-n19', 'c60-n21', 'c60-n22', 'c60-n53', 'c60-n67', 'c60-p69', 'c61-p19'),
      // Manuel → untagged (3): the brother of the younger Andronicus, and the son of Thomas Palaeologus
      ...at('Manuel', null, 'c63-p10', 'c68-p126#1', 'c68-p126#2'),
      // Manuel → Q434356 (1): Manuel Chrysoloras
      ...at('Manuel', 'Q434356', 'c66-p116#3'),
      // Manuel → Q37097 (37): Manuel II Palaeologus
      ...at('Manuel', 'Q37097', 'c64-p112#1', 'c64-p112#2', 'c64-p112#3', 'c64-p112#4', 'c64-n113', 'c64-p115#1', 'c64-p115#2', 'c64-p115#3', 'c65-p82', 'c65-p109#1', 'c65-p109#2', 'c65-p109#3', 'c65-p109#4', 'c65-n111', 'c65-p114', 'c66-p09', 'c66-p11', 'c66-n18', 'c66-p19#1', 'c66-p19#2', 'c66-p19#3', 'c66-p19#4', 'c66-p19#5', 'c66-p19#6', 'c66-n23', 'c66-n24', 'c66-p27', 'c66-p36#1', 'c66-p36#2', 'c66-p36#3', 'c66-p36#4', 'c66-p36#5', 'c66-n38', 'c66-p42', 'c66-p116#1', 'c67-p62', 'c68-p16'),
      // Constantine → Q37142 (21): the last Constantine (Palaeologus)
      ...at('Constantine', 'Q37142', 'c66-p36', 'c66-p42', 'c67-p62#1', 'c67-p62#2', 'c67-p62#3', 'c67-n63', 'c67-p65#1', 'c67-p65#2', 'c68-p16', 'c68-p21#1', 'c68-p21#2', 'c68-p43', 'c68-p47', 'c68-p53', 'c68-p63', 'c68-p71', 'c68-p83', 'c68-n84', 'c68-p89', 'c68-p116', 'c68-p126'),
      // Constantine → untagged (1): Constantine, the brother of Michael Palaeologus (no name of the volume brings him, or it, into the lake)
      ...at('Constantine', null, 'c62-p38'),
      // Constantine → untagged (1): Constantine Lascaris, the grammarian (no name of the volume brings him, or it, into the lake)
      ...at('Constantine', null, 'c66-n140'),
      // Constantine → untagged (1): the son of the elder Andronicus
      ...at('Constantine', null, 'c63-n13'),
      // Constantine → Q8413 (43): Constantine the Great
      ...at('Constantine', 'Q8413', 'c59-p20', 'c60-p05', 'c60-p93', 'c60-p100', 'c61-p01', 'c61-p19', 'c61-p30', 'c61-p47', 'c62-p23', 'c62-p77', 'c62-n81', 'c63-n39', 'c63-p46', 'c65-p41', 'c65-n110', 'c66-p11', 'c66-p19', 'c66-p64', 'c66-p84', 'c66-p116', 'c67-p01', 'c68-n07', 'c68-p96', 'c68-p109', 'c68-p120', 'c69-p01', 'c69-p03', 'c69-p08', 'c69-p44', 'c69-p61', 'c69-n63', 'c69-p65', 'c69-p69', 'c70-p50#1', 'c70-p50#2', 'c70-p50#3', 'c70-n52', 'c70-n86', 'c70-n103', 'c70-p115', 'c71-p07#1', 'c71-p07#2', 'c71-p82'),
      // Theodore → Q37086 (8): Theodore I Lascaris
      ...at('Theodore', 'Q37086', 'c60-p84', 'c61-p19#1', 'c61-p19#2', 'c61-p19#3', 'c61-p50#2', 'c62-p01#1', 'c62-p01#2', 'c62-p14#1'),
      // Theodore → Q37082 (9): the younger Theodore Lascaris (Theodore II)
      ...at('Theodore', 'Q37082', 'c61-p72', 'c62-p08#1', 'c62-p08#2', 'c62-p08#3', 'c62-n10', 'c62-p14#2', 'c62-p14#3', 'c62-p18#1', 'c62-p18#2'),
      // Theodore → Q371668 (3): Theodore Angelus, despot of Epirus
      ...at('Theodore', 'Q371668', 'c61-p47#1', 'c61-p47#2', 'c61-p50#1'),
      // Theodore → untagged (1): Theodore Palaeologus, marquis of Montferrat (no name of the volume brings him, or it, into the lake)
      ...at('Theodore', null, 'c63-n11'),
      // Theodore → untagged (1): Theodore, despot of the Morea, the son of Manuel II (no name of the volume brings him, or it, into the lake)
      ...at('Theodore', null, 'c66-p36'),
      // Isaac → untagged (1): Isaac Ducas
      ...at('Isaac', null, 'c60-n99'),
      // Isaac → Q37135 (17): Isaac Angelus
      ...at('Isaac', 'Q37135', 'c59-n12', 'c60-p24#2', 'c60-p24#3', 'c60-n26', 'c60-p27#1', 'c60-p30#2', 'c60-p30#3', 'c60-p30#4', 'c60-n32', 'c60-n65', 'c60-n66', 'c60-p75', 'c60-p84', 'c60-p88', 'c60-n92', 'c60-p93', 'c61-p19'),
      // Alexius → Q41600 (7): Alexius I Comnenus
      ...at('Alexius', 'Q41600', 'c59-p01#1', 'c59-p01#2', 'c59-p01#3', 'c59-p01#4', 'c59-p20', 'c60-p45', 'c66-p01'),
      // Alexius → Q41849 (2): Alexius II, the son of Manuel
      ...at('Alexius', 'Q41849', 'c60-p17#2', 'c60-p17#3'),
      // Alexius → Q37065 (13): Alexius III Angelus
      ...at('Alexius', 'Q37065', 'c60-p30#1', 'c60-p30#2', 'c60-n32', 'c60-n33', 'c60-n66', 'c60-p75#1', 'c60-p75#2', 'c60-p78', 'c60-p84', 'c61-p19#1', 'c61-p19#2', 'c61-p19#3', 'c61-n12'),
      // Alexius → Q37069 (19): the young Alexius (Alexius IV)
      ...at('Alexius', 'Q37069', 'c60-p30#3', 'c60-p30#4', 'c60-p63#1', 'c60-p63#2', 'c60-n64', 'c60-p88#1', 'c60-p88#2', 'c60-p88#3', 'c60-p88#4', 'c60-p93#1', 'c60-p93#2', 'c60-n94', 'c60-p97#1', 'c60-p97#3', 'c60-p97#4', 'c60-n99', 'c60-p100#1', 'c60-p100#2', 'c60-n101'),
      // Alexius → Q37076 (1): Alexius Mourzoufle
      ...at('Alexius', 'Q37076', 'c60-p97#2'),
      // Alexius → Q314442 (6): Alexius, duke of Trebizond
      ...at('Alexius', 'Q314442', 'c61-p19#4', 'c61-p19#5', 'c61-n26#1', 'c61-n26#2', 'c61-n27#1', 'c61-n27#2'),
      // Alexius → Q471132 (4): Alexius Strategopulus
      ...at('Alexius', 'Q471132', 'c61-p76#2', 'c61-p76#3', 'c61-p76#4', 'c62-p23'),
      // Baldwin → Q51718 (2): Baldwin II of Jerusalem (Baldwin of Bourg)
      ...at('Baldwin', 'Q51718', 'c59-p76#1', 'c61-p97'),
      // Baldwin → untagged (1): Baldwin III of Jerusalem (no name of the volume brings him, or it, into the lake)
      ...at('Baldwin', null, 'c59-p76#2'),
      // Baldwin → untagged (1): Baldwin IV, the leper (no name of the volume brings him, or it, into the lake)
      ...at('Baldwin', null, 'c59-p76#3'),
      // Baldwin → Q345687 (2): Baldwin V, the child
      ...at('Baldwin', 'Q345687', 'c59-p76#4', 'c59-p86'),
      // Baldwin → untagged (1): Baldwin de Brioniis
      ...at('Baldwin', null, 'c61-p109'),
      // Baldwin → Q269573 (16): the second Baldwin of Constantinople
      ...at('Baldwin', 'Q269573', 'c61-p50', 'c61-p53#1', 'c61-p53#2', 'c61-p60#1', 'c61-p60#2', 'c61-p60#3', 'c61-p60#4', 'c61-p66#1', 'c61-p66#2', 'c61-p72', 'c61-p76', 'c61-p101#1', 'c61-p101#2', 'c62-p23', 'c62-p40', 'c62-p51'),
      // Baldwin → Q298896 (21): Baldwin of Flanders, the first Latin emperor
      ...at('Baldwin', 'Q298896', 'c60-n18', 'c60-p34', 'c60-n44', 'c60-p88', 'c60-n96', 'c60-n102', 'c60-n105', 'c60-n107', 'c60-n109', 'c60-n114', 'c61-p01#1', 'c61-p01#2', 'c61-p01#3', 'c61-p33', 'c61-p35#1', 'c61-p35#2', 'c61-n37', 'c61-n38', 'c61-p40#1', 'c61-p40#2', 'c61-p40#3'),
      // Henry → Q269235 (22): Henry of Flanders, the second Latin emperor
      ...at('Henry', 'Q269235', 'c60-p34', 'c60-n44', 'c60-p78', 'c60-p100', 'c60-n122', 'c61-p30', 'c61-p33', 'c61-p35', 'c61-p40#1', 'c61-p40#2', 'c61-p40#3', 'c61-p40#4', 'c61-p40#5', 'c61-p40#6', 'c61-p40#7', 'c61-p40#8', 'c61-p40#9', 'c61-n41', 'c61-n45', 'c61-n46#1', 'c61-n46#2', 'c61-p47'),
      // Henry → Q102140 (3): Henry II of England
      ...at('Henry', 'Q102140', 'c61-p109', 'c62-n21', 'c69-n15'),
      // Henry → Q160311 (1): Henry III of England
      ...at('Henry', 'Q160311', 'c59-p132'),
      // Henry → Q161866 (1): Henry IV of England
      ...at('Henry', 'Q161866', 'c66-p19#2'),
      // Henry → untagged (1): Henry V of England (no name of the volume brings him, or it, into the lake)
      ...at('Henry', null, 'c70-n103#1'),
      // Henry → Q38370 (3): Henry VIII
      ...at('Henry', 'Q38370', 'c61-p111#2', 'c61-p111#3', 'c70-n103#2'),
      // Henry → Q70828 (2): Henry the Wonderful, duke of Brunswick
      ...at('Henry', 'Q70828', 'c63-n25#1', 'c63-n26'),
      // Henry → untagged (1): Henry the Lion (no name of the volume brings him, or it, into the lake)
      ...at('Henry', null, 'c63-n25#2'),
      // Henry → untagged (1): Henry of Brunswick, called the Greek (no name of the volume brings him, or it, into the lake)
      ...at('Henry', null, 'c63-n25#3'),
      // Henry → untagged (1): Henry III of Castille (no name of the volume brings him, or it, into the lake)
      ...at('Henry', null, 'c65-n89'),
      // Henry → untagged (1): Robert Henry, the historian (no name of the volume brings him, or it, into the lake)
      ...at('Henry', null, 'c66-n101'),
      // Peter → Q311845 (3): Peter the Hermit
      ...at('Peter', 'Q311845', 'c59-p37', 'c59-n45', 'c60-p34#1'),
      // Peter → untagged (1): Peter, the brother of Asan (no name of the volume brings him, or it, into the lake)
      ...at('Peter', null, 'c60-p27'),
      // Peter → untagged (1): Peter Zani (no name of the volume brings him, or it, into the lake)
      ...at('Peter', null, 'c61-n13'),
      // Peter → Q354672 (2): Peter of Courtenay, the Latin emperor
      ...at('Peter', 'Q354672', 'c61-p47#2', 'c61-p50'),
      // Peter → Q531495 (3): Peter of France, the son of Louis the Fat
      ...at('Peter', 'Q531495', 'c61-p101#1', 'c61-p101#2', 'c61-p109'),
      // Peter → Q312311 (4): Peter of Arragon
      ...at('Peter', 'Q312311', 'c62-p55#1', 'c62-p55#2', 'c62-p55#4', 'c62-n57'),
      // Peter → untagged (1): Peter Ranzanus (no name of the volume brings him, or it, into the lake)
      ...at('Peter', null, 'c67-n48'),
      // Peter → untagged (1): Peter Navarro, the engineer (no name of the volume brings him, or it, into the lake)
      ...at('Peter', null, 'c68-n61'),
      // Peter → untagged (1): Peter de Rupibus, bishop of Winchester (no name of the volume brings him, or it, into the lake)
      ...at('Peter', null, 'c69-n82'),
      // Peter → Q310371 (1): Peter de Luna (Benedict XIII)
      ...at('Peter', 'Q310371', 'c70-p98#1'),
      // Peter → untagged (1): Peter, the son of Leo (no name of the volume brings him, or it, into the lake)
      ...at('Peter', null, 'c69-p110#1'),
      // Peter → untagged (4): Colonnas of the name, du Puis, and Petrus Antonius
      ...at('Peter', null, 'c69-p117#1', 'c70-p37', 'c70-p60', 'c70-n99'),
      // Robert → Q365620 (7): Robert of Courtenay, the Latin emperor
      ...at('Robert', 'Q365620', 'c61-p50#1', 'c61-p50#2', 'c61-p50#3', 'c61-p50#4', 'c61-n51', 'c61-n52', 'c61-p101'),
      // Robert → Q178918 (1): Robert, the son of Hugh Capet
      ...at('Robert', 'Q178918', 'c61-p97'),
      // Robert → Q433440 (1): Robert the Strong
      ...at('Robert', 'Q433440', 'c61-n103#2'),
      // Robert → untagged (4): a cousin of Champlitte, and Courtenays of the name
      ...at('Robert', null, 'c61-n18#1', 'c61-n18#2', 'c61-p104', 'c61-p109'),
      // Robert → untagged (1): Robert Valturio (no name of the volume brings him, or it, into the lake)
      ...at('Robert', null, 'c68-n06'),
      // Robert → Q290720 (3): Robert, king of Naples
      ...at('Robert', 'Q290720', 'c70-n51', 'c71-p36', 'c71-n41'),
      // Robert → untagged (1): Sir Robert Wingfield (no name of the volume brings him, or it, into the lake)
      ...at('Robert', null, 'c70-n103'),
      // Philip Augustus → Q34428 (7): Philip Augustus, king of France
      ...at('Philip Augustus', 'Q34428', 'c59-p86', 'c59-n91', 'c59-p93', 'c60-p17', 'c60-p34', 'c61-p47', 'c61-p53'),
      // Philip → Q34428 (3): Philip Augustus
      ...at('Philip', 'Q34428', 'c59-p93#2', 'c59-p93#3', 'c59-n94'),
      // Philip → Q121130 (1): Philip of Swabia
      ...at('Philip', 'Q121130', 'c60-p63'),
      // Philip → untagged (1): Philip Mouskes (no name of the volume brings him, or it, into the lake)
      ...at('Philip', null, 'c61-n58'),
      // Philip → Q888405 (6): Philip of Courtenay, the titular emperor
      ...at('Philip', 'Q888405', 'c61-p60', 'c61-p76#1', 'c61-n82', 'c62-p51#1', 'c62-p51#2', 'c62-p51#3'),
      // Philip → Q130969 (2): Philip the Fair
      ...at('Philip', 'Q130969', 'c69-p92#2', 'c69-p117'),
      // Philip → Q130650 (1): Philip of Macedon
      ...at('Philip', 'Q130650', 'c63-p14'),
      // Philip → Q239337 (3): Philip, duke of Burgundy
      ...at('Philip', 'Q239337', 'c67-p23', 'c68-p139#1', 'c68-p139#2'),
      // William → untagged (1): William de Champlitte (no name of the volume brings him, or it, into the lake)
      ...at('William', null, 'c61-n18'),
      // William → untagged (1): the first prince of Orange (no name of the volume brings him, or it, into the lake)
      ...at('William', null, 'c67-n50#2'),
      // William → untagged (1): Sir William Courtenay, the tutor’s pupil
      ...at('William', null, 'c61-n96#1'),
      // Frederic → Q150966 (2): Frederic the Third, the emperor
      ...at('Frederic', 'Q150966', 'c67-p23', 'c70-p105'),
      // Frederic → untagged (1): Frederic of Sicily (no name of the volume brings him, or it, into the lake)
      ...at('Frederic', null, 'c62-p65#1'),
      // Frederic → Q130221 (7): Frederic the Second
      ...at('Frederic', 'Q130221', 'c59-p113#2', 'c59-p113#3', 'c59-p113#4', 'c59-p113#5', 'c59-p113#6', 'c61-p66', 'c62-p01'),
      // Frederic → Q79789 (12): Frederic Barbarossa
      ...at('Frederic', 'Q79789', 'c59-n19', 'c59-p20#1', 'c59-p20#2', 'c59-n22', 'c59-p26#2', 'c59-n34', 'c59-n35', 'c69-p32#2', 'c69-n52', 'c69-p69#2', 'c69-p69#3', 'c69-p69#4'),
      // Conrad → Q169329 (5): Conrad of Montferrat
      ...at('Conrad', 'Q169329', 'c59-p86#2', 'c59-p86#3', 'c59-n97', 'c60-n66#1', 'c60-n66#2'),
      // Conrad → untagged (1): Conrad, the son of Frederic the Second (no name of the volume brings him, or it, into the lake)
      ...at('Conrad', null, 'c59-p113'),
      // Conrad → Q157133 (14): Conrad the Third
      ...at('Conrad', 'Q157133', 'c59-p13#1', 'c59-p13#2', 'c59-p13#3', 'c59-n19', 'c59-p20', 'c59-p26#1', 'c59-p26#2', 'c59-p26#3', 'c59-p26#4', 'c59-n28#1', 'c59-n28#2', 'c59-p37', 'c60-p17', 'c69-p65#2'),
      // Richard → untagged (1): Richard de St. Germano (no name of the volume brings him, or it, into the lake)
      ...at('Richard', null, 'c59-n114'),
      // Boniface → Q165561 (1): Pope Boniface IX
      ...at('Boniface', 'Q165561', 'c70-p89'),
      // Boniface → untagged (1): Pope Boniface IV (no name of the volume brings him, or it, into the lake)
      ...at('Boniface', null, 'c71-n34'),
      // Boniface → Q134646 (4): Pope Boniface VIII
      ...at('Boniface', 'Q134646', 'c69-p92#2', 'c69-p92#3', 'c69-p103#2', 'c70-p60'),
      // Boniface → Q312369 (16): Boniface, marquis of Montferrat
      ...at('Boniface', 'Q312369', 'c60-p56#1', 'c60-p56#2', 'c60-p63', 'c60-p93', 'c60-p110', 'c61-p01#1', 'c61-p01#2', 'c61-p08', 'c61-n12', 'c61-n14', 'c61-p19', 'c61-p40#1', 'c61-p40#2', 'c61-n42', 'c61-p47', 'c61-p50'),
      // Innocent → Q170386 (2): Pope Innocent II
      ...at('Innocent', 'Q170386', 'c69-n84', 'c71-n68'),
      // Innocent → untagged (1): Pope Innocent IV (no name of the volume brings him, or it, into the lake)
      ...at('Innocent', null, 'c69-n60'),
      // Innocent → Q169288 (1): Pope Innocent VI
      ...at('Innocent', 'Q169288', 'c66-p09#2'),
      // Innocent → untagged (1): Pope Innocent VII (no name of the volume brings him, or it, into the lake)
      ...at('Innocent', null, 'c70-p89'),
      // Innocent → untagged (1): Pope Innocent XI (no name of the volume brings him, or it, into the lake)
      ...at('Innocent', null, 'c70-n130'),
      // Gregory → untagged (1): Pope Gregory IX (no name of the volume brings him, or it, into the lake)
      ...at('Gregory', null, 'c59-p113'),
      // Gregory → Q227694 (2): Pope Gregory XII
      ...at('Gregory', 'Q227694', 'c70-p98#2', 'c70-p98#3'),
      // Gregory → untagged (1): Pope Gregory XIII (no name of the volume brings him, or it, into the lake)
      ...at('Gregory', null, 'c70-p110'),
      // Gregory → untagged (1): Gregory Palamas (no name of the volume brings him, or it, into the lake)
      ...at('Gregory', null, 'c63-p57'),
      // Gregory → untagged (1): the patriarch Gregory III Mammas (no name of the volume brings him, or it, into the lake)
      ...at('Gregory', null, 'c68-p47'),
      // Gregory → untagged (2): the patriarch Gregory, bishop of Adrianople, and a Gregory met once
      ...at('Gregory', null, 'c62-p32', 'c69-n39'),
      // Urban → Q169305 (1): Pope Urban IV
      ...at('Urban', 'Q169305', 'c62-p40'),
      // Urban → Q133046 (3): Pope Urban V
      ...at('Urban', 'Q133046', 'c66-p11#2', 'c66-p11#3', 'c70-p80#3'),
      // Urban → Q171626 (3): Pope Urban VI
      ...at('Urban', 'Q171626', 'c70-p89#2', 'c70-n91', 'c70-n93'),
      // Urban → untagged (1): Pope Urban II (no name of the volume brings him, or it, into the lake)
      // Clement → Q131463 (1): Pope Clement V
      ...at('Clement', 'Q131463', 'c69-p96'),
      // Clement → Q320371 (2): Clement VII of Avignon
      ...at('Clement', 'Q320371', 'c70-n91#1', 'c70-n93'),
      // Clement → untagged (1): Pope Clement VIII (no name of the volume brings him, or it, into the lake)
      ...at('Clement', null, 'c70-n121'),
      // Clement → Q170863 (5): Pope Clement VI
      ...at('Clement', 'Q170863', 'c66-p05#2', 'c66-p05#3', 'c69-n101', 'c70-p50', 'c70-p71'),
      // Eugenius → Q167561 (18): Pope Eugenius IV
      ...at('Eugenius', 'Q167561', 'c66-p42', 'c66-p44#2', 'c66-p44#3', 'c66-p52#1', 'c66-p52#2', 'c66-n53', 'c66-p64', 'c66-p69', 'c66-p74', 'c66-p84#1', 'c66-p84#2', 'c66-p84#3', 'c66-p84#4', 'c67-p09', 'c67-p23', 'c67-p41', 'c70-p105#2', 'c70-p105#3'),
      // Nicholas → untagged (1): Pope Nicholas I (no name of the volume brings him, or it, into the lake)
      ...at('Nicholas', null, 'c60-p12'),
      // Nicholas → Q170859 (2): Pope Nicholas III
      ...at('Nicholas', 'Q170859', 'c62-p55', 'c69-p117#3'),
      // Nicholas → Q134588 (5): Pope Nicholas V
      ...at('Nicholas', 'Q134588', 'c66-p133#2', 'c66-p133#3', 'c70-p105#3', 'c70-p115#1', 'c70-p115#2'),
      // Nicholas → untagged (1): Nicholas Canabus (no name of the volume brings him, or it, into the lake)
      ...at('Nicholas', null, 'c60-n98'),
      // Nicholas → Q1608381 (1): Nicholas III, marquis of Este
      ...at('Nicholas', 'Q1608381', 'c66-p64'),
      // Nicholas → Q326037 (2): Nicholas Perotti
      ...at('Nicholas', 'Q326037', 'c66-n125', 'c66-n126'),
      // Nicholas → Q433189 (4): Nicholas (Cola di) Rienzi
      ...at('Nicholas', 'Q433189', 'c70-n21', 'c70-p22', 'c70-n44', 'c70-p45'),
      // Nicholas → untagged (1): Nicholas de Jamsilla (no name of the volume brings him, or it, into the lake)
      ...at('Nicholas', null, 'c69-n62'),
      // Nicholas → untagged (1): Nicholas Querini, the Venetian lender
      ...at('Nicholas', null, 'c61-p66'),
      // Martin → Q85784044 (4): Martin, abbot of Pairis
      ...at('Martin', 'Q85784044', 'c60-n58', 'c60-n68', 'c60-n87', 'c60-n129'),
      // Martin → Q227719 (2): Pope Martin IV
      ...at('Martin', 'Q227719', 'c62-p51#2', 'c69-p61#2'),
      // Martin → Q72906 (1): Martin Crusius
      ...at('Martin', 'Q72906', 'c68-n17'),
      // Martin → untagged (1): Martin du Bellay (no name of the volume brings him, or it, into the lake)
      ...at('Martin', null, 'c68-n57'),
      // Martin → Q133704 (2): St. Martin
      ...at('Martin', 'Q133704', 'c70-p60', 'c70-n61'),
      // Martin → untagged (1): Martin Ursini
      ...at('Martin', null, 'c70-p37'),
      // Sixtus → Q163514 (2): Pope Sixtus IV
      ...at('Sixtus', 'Q163514', 'c68-p139', 'c70-p117'),
      // Sixtus → Q133350 (1): Pope Sixtus V
      ...at('Sixtus', 'Q133350', 'c70-n129'),
      // Charles → Q203829 (14): Charles of Anjou
      ...at('Charles', 'Q203829', 'c62-p51#1', 'c62-p51#2', 'c62-p51#3', 'c62-p51#4', 'c62-p51#5', 'c62-p51#6', 'c62-p51#7', 'c62-p55#1', 'c62-p55#2', 'c62-n56', 'c62-p59#1', 'c62-p59#2', 'c66-p01', 'c69-p61#2'),
      // Charles → Q52934 (1): Charles XII of Sweden
      ...at('Charles', 'Q52934', 'c61-n17'),
      // Charles → untagged (1): Charles of Valois (no name of the volume brings him, or it, into the lake)
      ...at('Charles', null, 'c61-p76'),
      // Charles → untagged (1): Charles Martel (no name of the volume brings him, or it, into the lake)
      // Charles → untagged (1): Charles IV of France, the Fair (no name of the volume brings him, or it, into the lake)
      ...at('Charles', null, 'c63-n31'),
      // Charles → Q160349 (1): Charles VI of France
      ...at('Charles', 'Q160349', 'c66-p19#2'),
      // Charles → untagged (1): Charles VII of France (no name of the volume brings him, or it, into the lake)
      ...at('Charles', null, 'c65-n89'),
      // Charles → Q155669 (1): the emperor Charles IV
      ...at('Charles', 'Q155669', 'c70-p50'),
      // Charles → Q122553 (1): Charles II of England
      ...at('Charles', 'Q122553', 'c66-n61'),
      // Charles → Q134452 (1): Charles VIII of France
      ...at('Charles', 'Q134452', 'c68-n137'),
      // Charles → Q442240 (1): Charles du Cange
      ...at('Charles', 'Q442240', 'c68-n144'),
      // Charles → untagged (1): Charles the Bald (no name of the volume brings him, or it, into the lake)
      // Charles → untagged (2): others, met once
      ...at('Charles', null, 'c59-n143', 'c61-n107'),
      // Raymond → Q354389 (7): Raymond, count of Tripoli
      ...at('Raymond', 'Q354389', 'c59-p76#1', 'c59-p76#2', 'c59-n79', 'c59-n80#1', 'c59-n80#2', 'c59-n80#3', 'c59-n80#5'),
      // Reginald → Q316831 (2): Reginald of Chatillon
      ...at('Reginald', 'Q316831', 'c59-p76#3', 'c59-n81'),
      // Reginald → Q2616254 (5): Reginald of Courtenay
      ...at('Reginald', 'Q2616254', 'c61-p101#1', 'c61-p101#3', 'c61-n102', 'c61-p109#2', 'c61-p109#4'),
      // Alexander → Q160116 (3): Pope Alexander III
      ...at('Alexander', 'Q160116', 'c69-p83', 'c69-n84', 'c69-n124'),
      // Alexander → Q312903 (1): Alexander Farnese, duke of Parma
      ...at('Alexander', 'Q312903', 'c67-n50'),
      // Alexander → untagged (1): Pope Alexander VII (no name of the volume brings him, or it, into the lake)
      ...at('Alexander', null, 'c69-n87'),
      // Alexander → untagged (1): Alexander V (no name of the volume brings him, or it, into the lake)
      ...at('Alexander', null, 'c70-p102'),
      // Alexander → Q108316 (1): Pope Alexander VI
      ...at('Alexander', 'Q108316', 'c70-p120'),
      // Alexander → Q1769 (1): Alexander Severus, whose baths they were
      ...at('Alexander', 'Q1769', 'c71-p07'),
      // Alexander → Q8409 (14): Alexander the Great
      ...at('Alexander', 'Q8409', 'c59-n35', 'c59-n50', 'c63-p14', 'c64-p63', 'c64-n68', 'c64-p103', 'c65-p33', 'c65-n36', 'c67-p49#1', 'c67-p49#2', 'c68-p01', 'c68-n07#1', 'c68-n07#3', 'c71-n88'),
      // Othman → Q37731 (2): the caliph Othman
      ...at('Othman', 'Q37731', 'c59-p55', 'c64-p70#1'),
      // Othman → untagged (4): the Ottoman empire by its founder’s name
      ...at('Othman', null, 'c59-p132', 'c64-n72', 'c65-n111', 'c67-p14'),
      // Othman → Q83100 (12): Othman, the founder of the Ottoman house
      ...at('Othman', 'Q83100', 'c64-p70#2', 'c64-p70#3', 'c64-p70#4', 'c64-p70#5', 'c64-p73#1', 'c64-p73#2', 'c64-n81', 'c64-p82', 'c64-p90', 'c64-n101', 'c65-p117', 'c65-p121'),
      // Orchan → untagged (1): the fugitive prince of chapter LXVIII
      ...at('Orchan', null, 'c68-p16'),
      // Orchan → Q133168 (19): Orchan, the second sultan
      ...at('Orchan', 'Q133168', 'c64-p70', 'c64-n72', 'c64-p73#1', 'c64-p73#2', 'c64-p73#3', 'c64-p73#4', 'c64-p73#5', 'c64-n76', 'c64-n77', 'c64-p82#1', 'c64-p82#2', 'c64-n85', 'c64-p86#1', 'c64-p86#2', 'c64-p86#3', 'c64-p90', 'c64-n94', 'c65-p121', 'c67-n22'),
      // Amurath → Q96261 (14): the first Amurath
      ...at('Amurath', 'Q96261', 'c64-n72', 'c64-p90#1', 'c64-p90#2', 'c64-p90#3', 'c64-p90#4', 'c64-n94', 'c64-n95#1', 'c64-n95#2', 'c64-n96', 'c64-p97', 'c64-p112#1', 'c64-p112#2', 'c65-p121', 'c66-p11'),
      // Amurath → untagged (1): Amurath IV (no name of the volume brings him, or it, into the lake)
      ...at('Amurath', null, 'c68-n10'),
      // Amurath → Q131394 (37): the second Amurath
      ...at('Amurath', 'Q131394', 'c65-p98', 'c65-p105#1', 'c65-p105#2', 'c65-p109#1', 'c65-p109#2', 'c65-p114', 'c65-p126', 'c66-p36', 'c66-p52', 'c66-n57#1', 'c66-n57#2', 'c67-p09', 'c67-p14#1', 'c67-p14#2', 'c67-p14#3', 'c67-p18#1', 'c67-p18#2', 'c67-n21', 'c67-n22', 'c67-p23', 'c67-p36#1', 'c67-p36#2', 'c67-p36#3', 'c67-p49#1', 'c67-p49#3', 'c67-p49#4', 'c67-n57', 'c67-p62', 'c67-p65', 'c67-n69', 'c68-p01', 'c68-p11#1', 'c68-p11#2', 'c68-p16#1', 'c68-p16#2', 'c68-p16#3', 'c68-p28'),
      // Bajazet → Q165983 (2): the second Bajazet
      ...at('Bajazet', 'Q165983', 'c64-n72', 'c66-n137'),
      // Bajazet → untagged (1): Bajazet the vizier
      ...at('Bajazet', null, 'c65-p98#3'),
      // Bajazet → Q128358 (60): Bajazet, surnamed Ilderim
      ...at('Bajazet', 'Q128358', 'c64-p97#1', 'c64-p97#2', 'c64-p97#3', 'c64-p97#4', 'c64-p97#5', 'c64-n98', 'c64-p103#1', 'c64-p103#2', 'c64-p103#3', 'c64-p103#4', 'c64-p103#5', 'c64-p103#6', 'c64-p103#7', 'c64-n110#1', 'c64-n110#2', 'c64-n111#1', 'c64-n111#2', 'c64-p112', 'c64-n114', 'c64-p115#1', 'c64-p115#2', 'c64-p115#3', 'c65-p41#1', 'c65-p41#2', 'c65-p41#3', 'c65-p41#4', 'c65-p41#5', 'c65-n44', 'c65-p56#1', 'c65-p56#2', 'c65-p56#3', 'c65-p56#4', 'c65-p56#5', 'c65-p56#6', 'c65-p56#7', 'c65-p65#1', 'c65-p65#2', 'c65-p67#1', 'c65-p67#2', 'c65-p67#3', 'c65-n70', 'c65-n77', 'c65-p79#1', 'c65-p79#2', 'c65-p79#3', 'c65-n81#1', 'c65-n81#2', 'c65-p82', 'c65-p98#1', 'c65-p98#2', 'c65-p98#4', 'c65-n99', 'c65-p109#1', 'c65-p109#2', 'c65-p109#3', 'c66-p19#1', 'c66-p19#2', 'c66-n22', 'c66-p36', 'c67-p14'),
      // Soliman → Q3087653 (5): Soliman, the son of Orchan
      ...at('Soliman', 'Q3087653', 'c64-p86#1', 'c64-p86#2', 'c64-p86#3', 'c64-n88', 'c64-p90'),
      // Soliman → Q1095044 (11): Soliman, the son of Bajazet
      ...at('Soliman', 'Q1095044', 'c65-p56#1', 'c65-p56#2', 'c65-p82', 'c65-p98#1', 'c65-p98#2', 'c65-p98#3', 'c65-p98#4', 'c65-n101', 'c65-p109#1', 'c65-p109#2', 'c65-p109#3'),
      // Soliman → Q8474 (6): Soliman the Magnificent
      ...at('Soliman', 'Q8474', 'c65-p67', 'c65-p117', 'c65-n119', 'c68-n10', 'c68-n17', 'c68-n44'),
      // Soliman → untagged (1): Soliman Shah, the father of Orthogrul (no name of the volume brings him, or it, into the lake)
      ...at('Soliman', null, 'c64-p70'),
      // Mousa → untagged (1): the prophet Moses under the prince’s name, in a play upon the names
      ...at('Mousa', null, 'c65-p98#2'),
      // Mousa → Q1095287 (11): Mousa, the son of Bajazet
      ...at('Mousa', 'Q1095287', 'c65-p65#1', 'c65-p65#2', 'c65-p79', 'c65-p98#1', 'c65-p98#3', 'c65-p98#4', 'c65-p98#5', 'c65-p98#6', 'c65-p98#7', 'c65-p98#8', 'c65-p109'),
      // Mahomet → Q9458 (31): the prophet
      ...at('Mahomet', 'Q9458', 'c59-p20', 'c59-p76', 'c59-p83', 'c59-p113', 'c59-p129', 'c59-p141', 'c63-n58', 'c64-p10', 'c64-p38', 'c64-n43', 'c64-p51', 'c64-p57', 'c64-p73', 'c64-p82', 'c64-p86', 'c64-p115', 'c65-p21', 'c65-p33', 'c65-n35', 'c65-p49#1', 'c65-p49#2', 'c65-p82', 'c65-p98#2', 'c65-p114', 'c65-n115', 'c67-p18', 'c67-n22', 'c67-p30', 'c68-p49#2', 'c68-p78#4', 'c71-p95'),
      // Mahomet → Q168769 (8): the first Mahomet of the Ottoman house
      ...at('Mahomet', 'Q168769', 'c65-p98#1', 'c65-p98#3', 'c65-p98#4', 'c65-p98#5', 'c65-p98#6', 'c65-p109', 'c65-n111', 'c66-p36'),
      // Mahomet → Q34503 (51): Mahomet the Second
      ...at('Mahomet', 'Q34503', 'c67-n17', 'c68-p01#2', 'c68-n03', 'c68-n07#1', 'c68-n07#2', 'c68-n09', 'c68-p11#1', 'c68-p11#2', 'c68-p16#1', 'c68-p16#2', 'c68-p21#1', 'c68-p21#2', 'c68-p21#3', 'c68-n24', 'c68-p28#1', 'c68-p28#2', 'c68-p33#1', 'c68-p33#2', 'c68-p39#1', 'c68-p39#2', 'c68-p49#1', 'c68-p53', 'c68-p59', 'c68-p63#1', 'c68-p63#2', 'c68-n69', 'c68-p71#1', 'c68-p71#2', 'c68-p71#3', 'c68-n75', 'c68-p78#1', 'c68-p78#2', 'c68-p78#3', 'c68-n80#1', 'c68-n80#2', 'c68-p87', 'c68-p100#1', 'c68-p100#2', 'c68-p109', 'c68-p116#1', 'c68-p116#2', 'c68-n117', 'c68-p120#2', 'c68-p120#3', 'c68-p120#4', 'c68-n123', 'c68-n125', 'c68-p126#1', 'c68-p126#2', 'c68-n129', 'c68-n142'),
      // Mohammed → untagged (1): a Mamaluke sultan of Egypt
      ...at('Mohammed', null, 'c59-n135'),
      // Mohammed → Q520090 (5): Mohammed, sultan of Carizme
      ...at('Mohammed', 'Q520090', 'c64-n16', 'c64-p28#1', 'c64-p28#2', 'c64-p28#3', 'c64-p28#4'),
      // Ladislaus → Q317593 (2): Ladislaus, king of Naples
      ...at('Ladislaus', 'Q317593', 'c70-p95#1', 'c70-p95#2'),
      // Ladislaus → Q54053 (10): Ladislaus, king of Poland and Hungary
      ...at('Ladislaus', 'Q54053', 'c67-p23', 'c67-p30', 'c67-n32', 'c67-p33#1', 'c67-p33#2', 'c67-p33#3', 'c67-p33#4', 'c67-p36#1', 'c67-p36#2', 'c67-p44#1'),
      // Cantacuzene → untagged (4): others of the family
      ...at('Cantacuzene', null, 'c67-p65', 'c67-n71', 'c68-n135', 'c68-p89'),
      // Cantacuzene → Q37084 (71): the emperor John Cantacuzene
      ...at('Cantacuzene', 'Q37084', 'c63-p06#1', 'c63-n09', 'c63-n12', 'c63-n13', 'c63-n15', 'c63-n18', 'c63-n20', 'c63-n24', 'c63-n29', 'c63-n30', 'c63-p32#2', 'c63-p32#3', 'c63-p32#4', 'c63-n34', 'c63-n36', 'c63-p37#1', 'c63-p37#2', 'c63-p42#1', 'c63-p42#2', 'c63-n43', 'c63-n45', 'c63-p46#1', 'c63-p46#2', 'c63-p46#3', 'c63-n48', 'c63-n49', 'c63-p52#2', 'c63-p52#3', 'c63-p52#4', 'c63-p52#5', 'c63-p52#6', 'c63-p52#7', 'c63-n53', 'c63-n55', 'c63-n56', 'c63-p57#1', 'c63-p57#2', 'c63-n58', 'c63-n62', 'c63-p63', 'c63-n65', 'c63-p71#1', 'c63-p71#2', 'c63-p71#3', 'c63-n72', 'c63-p73#1', 'c63-p73#2', 'c63-n74', 'c63-n77', 'c63-n78#1', 'c63-n78#2', 'c63-n78#3', 'c64-n76', 'c64-p82#1', 'c64-p82#2', 'c64-p82#3', 'c64-p82#4', 'c64-p82#5', 'c64-n83', 'c64-p86#1', 'c64-p86#2', 'c64-p86#3', 'c64-n87', 'c64-n88', 'c64-n91', 'c66-p05#1', 'c66-p05#2', 'c66-p05#3', 'c66-n08', 'c66-p09', 'c66-p102'),
      // Villehardouin → untagged (1): William of Villehardouin, prince of Achaia (no name of the volume brings him, or it, into the lake)
      ...at('Villehardouin', null, 'c61-p72'),
      // Villehardouin → untagged (1): the village
      ...at('Villehardouin', null, 'c60-n40'),
      // Stephen → untagged (1): Stephen of Chartres (no name of the volume brings him, or it, into the lake)
      // Stephen → untagged (1): Stephen of Moldavia (no name of the volume brings him, or it, into the lake)
      ...at('Stephen', null, 'c64-n99'),
      // Stephen → Q3497957 (4): the elder Stephen Colonna
      ...at('Stephen', 'Q3497957', 'c69-p117#2', 'c69-n123#1', 'c69-n123#2', 'c70-n62'),
      // Stephen → Q967257 (2): Stephen Porcaro
      ...at('Stephen', 'Q967257', 'c70-p115#1', 'c70-p115#2'),
      // Stephen → Q161775 (2): St. Stephen, whose churches they were
      ...at('Stephen', 'Q161775', 'c60-n38', 'c60-p69'),
      // Demetrius → untagged (1): Demetrius, the son of Boniface of Montferrat (no name of the volume brings him, or it, into the lake)
      ...at('Demetrius', null, 'c61-p50'),
      // Demetrius → untagged (1): a Palaeologus of Thessalonica
      ...at('Demetrius', null, 'c61-p72'),
      // Demetrius → Q175714 (16): Demetrius Palaeologus, despot of the Morea
      ...at('Demetrius', 'Q175714', 'c66-p36', 'c66-p52', 'c66-n65', 'c66-n71', 'c66-p78', 'c67-n02', 'c67-p09', 'c67-p62#1', 'c67-p62#2', 'c67-p62#3', 'c67-p62#4', 'c68-p126#1', 'c68-p126#2', 'c68-p126#3', 'c68-p126#4', 'c68-p126#5'),
      // Mustapha → untagged (1): the sultan Mustapha II (no name of the volume brings him, or it, into the lake)
      ...at('Mustapha', null, 'c64-n72'),
      // Mustapha → Q944433 (10): the true or false Mustapha, the son of Bajazet
      ...at('Mustapha', 'Q944433', 'c65-p98#1', 'c65-p98#2', 'c65-p98#3', 'c65-p98#4', 'c65-p98#5', 'c65-n99', 'c65-p105', 'c65-p109#1', 'c65-p109#2', 'c66-p36'),
      // Dandolo → Q353193 (6): Andrew Dandolo, the doge who wrote the chronicle
      ...at('Dandolo', 'Q353193', 'c60-n82#1', 'c60-n82#2', 'c60-n87', 'c60-n91', 'c60-n101', 'c60-n109'),
      // Arsenius → Q704711 (14): the patriarch Arsenius
      ...at('Arsenius', 'Q704711', 'c62-p08', 'c62-p18', 'c62-p28#1', 'c62-p28#2', 'c62-n30#1', 'c62-n30#2', 'c62-p32#1', 'c62-p32#2', 'c62-p32#3', 'c62-p32#4', 'c62-n33#1', 'c62-n33#2', 'c62-n34', 'c63-p37'),
      // Ducas → untagged (1): the house of Ducas, and Isaac Ducas
      ...at('Ducas', null, 'c60-n99#2'),
      // Ducas → Q439834 (53): the historian Ducas
      ...at('Ducas', 'Q439834', 'c63-n55', 'c64-n87', 'c64-n91', 'c64-n95#1', 'c64-n95#2', 'c64-n95#3', 'c64-n113', 'c64-n116#1', 'c64-n116#2', 'c65-n64', 'c65-p67', 'c65-n77', 'c65-n99', 'c65-n104', 'c65-n106', 'c65-n111', 'c65-n122', 'c65-n129', 'c66-n21', 'c66-n80', 'c66-n81', 'c67-n08', 'c67-n17', 'c67-n28', 'c68-n15', 'c68-n17', 'c68-n19', 'c68-n20', 'c68-p21', 'c68-n26', 'c68-n32', 'c68-p43', 'c68-n48', 'c68-n56', 'c68-n64', 'c68-n68', 'c68-n69', 'c68-n70', 'c68-n79', 'c68-n88', 'c68-n90', 'c68-n91', 'c68-p96', 'c68-n98', 'c68-n99', 'c68-n108', 'c68-n110', 'c68-n114', 'c68-n117', 'c68-n118', 'c68-n121', 'c68-n128', 'c68-n130'),
      // Courtenay → Q908694 (6): the town and castle of Courtenay
      ...at('Courtenay', 'Q908694', 'c61-n48#2', 'c61-n63#1', 'c61-n63#2', 'c61-p97#1', 'c61-p97#3', 'c61-p104#1'),
      // Courtenay → Q429499 (17): the house of Courtenay
      ...at('Courtenay', 'Q429499', 'c61-p53', 'c61-p76', 'c61-p94', 'c61-p95', 'c61-n96#1', 'c61-p97#2', 'c61-p97#4', 'c61-p101#3', 'c61-p104#2', 'c61-n105#1', 'c61-n105#2', 'c61-n105#3', 'c61-n105#4', 'c61-p109#3', 'c61-p111#1', 'c61-p111#2', 'c62-p51'),
      // Lascaris → Q37086 (9): Theodore Lascaris
      ...at('Lascaris', 'Q37086', 'c60-p84', 'c61-p19', 'c61-p50', 'c62-p01#1', 'c62-p01#2', 'c62-p01#3', 'c62-p01#4', 'c62-n03', 'c62-p14'),
      // Lascaris → Q37088 (1): John Lascaris, the young emperor
      ...at('Lascaris', 'Q37088', 'c62-p32'),
      // Lascaris → Q498547 (1): Janus Lascaris
      ...at('Lascaris', 'Q498547', 'c66-n137#2'),
      // Lascaris → untagged (1): Constantine Lascaris (no name of the volume brings him, or it, into the lake)
      ...at('Lascaris', null, 'c66-n140'),
      // Lascaris → untagged (1): the family of Lascaris (no name of the volume brings him, or it, into the lake)
      ...at('Lascaris', null, 'c66-n127'),
      // Comnenus → Q37065 (1): Alexius Angelus, who took the name of Comnenus
      ...at('Comnenus', 'Q37065', 'c60-n33'),
      // Comnenus → Q441429 (1): Michael Angelus of Epirus
      ...at('Comnenus', 'Q441429', 'c61-p47'),
      // Comnenus → Q503069 (1): David Comnenus, the last emperor of Trebizond
      ...at('Comnenus', 'Q503069', 'c68-p126'),
      // Angelus → Q37135 (1): Isaac Angelus
      ...at('Angelus', 'Q37135', 'c59-p20#2'),
      // Angelus → Q37065 (2): Alexius Angelus
      ...at('Angelus', 'Q37065', 'c60-p30#2', 'c60-n33'),
      // Angelus → untagged (1): the house of Angelus
      ...at('Angelus', null, 'c60-n99'),
      // Angelus → Q441429 (1): Michael Angelus of Epirus
      ...at('Angelus', 'Q441429', 'c61-p47'),
      // Angelus → Q371668 (1): Theodore Angelus of Epirus
      ...at('Angelus', 'Q371668', 'c61-p50'),
      // Lusignan → Q294192 (4): Guy of Lusignan
      ...at('Lusignan', 'Q294192', 'c59-p76#2', 'c59-p76#3', 'c59-p86', 'c59-p93'),
      // Lusignan → Q378193 (2): the house of Lusignan
      ...at('Lusignan', 'Q378193', 'c59-p141#1', 'c60-p24'),
      // Lusignan → untagged (2): later kings of Cyprus
      ...at('Lusignan', null, 'c59-p141#2', 'c64-p103'),
      // Leo → Q132086 (2): Pope Leo III
      ...at('Leo', 'Q132086', 'c60-p05#1', 'c60-p05#2'),
      // Leo → untagged (1): Leo VI, the Philosopher (no name of the volume brings him, or it, into the lake)
      ...at('Leo', null, 'c61-n22'),
      // Leo → untagged (2): Leo Sgurus, and Leo Baptista Alberti
      ...at('Leo', null, 'c62-n82', 'c70-n116'),
      // Leo → Q1248865 (5): Leo, or Leontius, Pilatus
      ...at('Leo', 'Q1248865', 'c66-p111#1', 'c66-p111#2', 'c66-p111#3', 'c66-p111#4', 'c66-n115'),
      // Leo → Q58559 (1): Pope Leo IX
      ...at('Leo', 'Q58559', 'c69-p110#1'),
      // Leo → untagged (1): Leo the Deacon (no name of the volume brings him, or it, into the lake)
      // Leo → untagged (2): the baptized Jew, the ancestor of the Pierleoni
      ...at('Leo', null, 'c69-p110#2', 'c69-p110#3'),
      // Thomas → untagged (1): Thomas Wikes (no name of the volume brings him, or it, into the lake)
      ...at('Thomas', null, 'c59-n138'),
      // Thomas → untagged (2): Thomas Fortifiocca (no name of the volume brings him, or it, into the lake)
      ...at('Thomas', null, 'c70-n70', 'c70-n132'),
      // Thomas → Q472427 (10): Thomas Palaeologus, despot of the Morea
      ...at('Thomas', 'Q472427', 'c66-p36', 'c67-n02', 'c67-p62#1', 'c67-p62#2', 'c67-p62#3', 'c68-p21', 'c68-p126#1', 'c68-p126#2', 'c68-n128', 'c68-n136'),
      // Julian → untagged (1): the Julian calendar
      ...at('Julian', null, 'c68-n110'),
      // Julian → Q578021 (8): the cardinal Julian Caesarini
      ...at('Julian', 'Q578021', 'c67-n31', 'c67-p33', 'c67-n34', 'c67-p41#1', 'c67-p41#2', 'c67-p41#3', 'c67-p41#4', 'c67-p44'),
      // Paul → untagged (1): the count of St. Paul, or St. Pol (no name of the volume brings him, or it, into the lake)
      ...at('Paul', null, 'c60-p110'),
      // Paul → untagged (1): Pope Paul II (no name of the volume brings him, or it, into the lake)
      ...at('Paul', null, 'c66-n142'),
      // Paul → untagged (1): Pope Paul IV (no name of the volume brings him, or it, into the lake)
      ...at('Paul', null, 'c70-n124'),
      // Paul → Q133001 (1): Pope Paul III
      ...at('Paul', 'Q133001', 'c71-p76'),
      // Otho → Q435942 (3): Otho, bishop of Frisingen
      ...at('Otho', 'Q435942', 'c69-n26', 'c69-n33', 'c69-n66'),
      // Otho → Q717710 (2): Otho de la Roche, duke of Athens
      ...at('Otho', 'Q717710', 'c62-p77#1', 'c62-p77#2'),
      // Otho → untagged (1): Otho III (no name of the volume brings him, or it, into the lake)
      // Otho → Q43915 (6): Otho the Great
      ...at('Otho', 'Q43915', 'c69-p03', 'c69-n30', 'c69-p44', 'c69-p69#1', 'c69-p69#2', 'c69-p83'),
      // Joseph → untagged (1): Joseph ben Meir (ha-Kohen) (no name of the volume brings him, or it, into the lake)
      ...at('Joseph', null, 'c59-n43'),
      // Joseph → Q8581 (2): Saladin, whose own name was Joseph
      ...at('Joseph', 'Q8581', 'c59-n69', 'c59-n73'),
      // Joseph → Q506575 (3): the patriarch Joseph II
      ...at('Joseph', 'Q506575', 'c66-p52', 'c66-p78', 'c67-p06'),
      // Joseph → Q783730 (3): the patriarch Joseph I
      ...at('Joseph', 'Q783730', 'c62-p32', 'c62-p40', 'c62-p46'),
      // Joseph → untagged (1): St. Joseph of Arimathea (no name of the volume brings him, or it, into the lake)
      ...at('Joseph', null, 'c70-n103'),
      // Joseph → untagged (1): Joseph Maria Suares
      ...at('Joseph', null, 'c71-n65'),
      // Jane → Q235381 (5): Jane, queen of Naples
      ...at('Jane', 'Q235381', 'c69-p96', 'c69-n101', 'c70-p39', 'c70-n42#1', 'c70-n42#2'),
      // Jane → Q240407 (2): Anne, or Jane, of Savoy
      ...at('Jane', 'Q240407', 'c63-p23', 'c63-n30'),
      // Jane → untagged (1): the countess of Flanders
      ...at('Jane', null, 'c61-p35'),
      // Anne → Q240407 (7): Anne of Savoy, the empress
      ...at('Anne', 'Q240407', 'c63-p23', 'c63-n30', 'c63-p46#2', 'c63-p46#3', 'c64-p86#1', 'c64-p86#2', 'c66-p05'),
      // Anne → untagged (1): Anne, or Constance, the daughter of Frederic the Second (no name of the volume brings him, or it, into the lake)
      ...at('Anne', null, 'c62-p01'),
      // Irene → untagged (1): Irene Angelina, the wife of Philip of Swabia (no name of the volume brings him, or it, into the lake)
      ...at('Irene', null, 'c60-p30'),
      // Irene → untagged (1): Irene, the daughter of Theodore Lascaris (no name of the volume brings him, or it, into the lake)
      ...at('Irene', null, 'c62-p01'),
      // Irene → Q3622649 (2): Irene (Adelaide) of Brunswick
      ...at('Irene', 'Q3622649', 'c63-p23', 'c63-n25'),
      // Irene → Q2574542 (4): Irene, the wife of Cantacuzene
      ...at('Irene', 'Q2574542', 'c63-p42', 'c63-p71', 'c64-p82#1', 'c64-p82#2'),
      // Irene → untagged (3): Johnson’s tragedy (no name of the volume brings him, or it, into the lake)
      ...at('Irene', null, 'c68-n09', 'c68-n42', 'c68-n80'),
      // Agnes → Q3622649 (3): Agnes, called Irene in Greece
      ...at('Agnes', 'Q3622649', 'c63-p23', 'c63-n25#1', 'c63-n25#2'),
      // Agnes → untagged (2): others, met once
      ...at('Agnes', null, 'c61-p97', 'c69-n66'),
      // Mary → untagged (1): Mary, the daughter of Conrad of Montferrat (no name of the volume brings him, or it, into the lake)
      ...at('Mary', null, 'c61-p53'),
      // Mary → Q82674 (1): Queen Mary of England
      ...at('Mary', 'Q82674', 'c61-p111'),
      // Mary → untagged (1): Mary of Scotland (no name of the volume brings him, or it, into the lake)
      ...at('Mary', null, 'c70-n42'),
      // Mary → untagged (1): Mary, queen of Bulgaria (no name of the volume brings him, or it, into the lake)
      ...at('Mary', null, 'c62-p46'),
      // Mary → Q345 (2): the Virgin Mary
      ...at('Mary', 'Q345', 'c62-p23', 'c64-p73'),
      // Maria → Q452777 (2): the daughter of the Servian despot
      ...at('Maria', 'Q452777', 'c67-p65#1', 'c67-p65#2'),
      // Maria → untagged (1): Maria, the daughter of Manuel Comnenus (no name of the volume brings him, or it, into the lake)
      ...at('Maria', null, 'c60-n66'),
      // Maria → untagged (1): Maria, the natural daughter of Palaeologus (no name of the volume brings him, or it, into the lake)
      ...at('Maria', null, 'c64-p63'),
      // Maria → untagged (2): churches of the name, and a man’s second name
      ...at('Maria', null, 'c71-n65', 'c71-p69'),
      // George → Q318365 (1): George Pachymer
      ...at('George', 'Q318365', 'c62-n02#2'),
      // George → Q2618491 (1): George Palaeologus
      ...at('George', 'Q2618491', 'c62-p14'),
      // George → Q2568187 (1): George Muzalon
      ...at('George', 'Q2568187', 'c62-p08#2'),
      // George → untagged (1): George Stella (no name of the volume brings him, or it, into the lake)
      ...at('George', null, 'c63-n75'),
      // George → Q381211 (1): George Scholarius (Gennadius)
      ...at('George', 'Q381211', 'c68-n51'),
      // George → untagged (1): George Amiroutzes (no name of the volume brings him, or it, into the lake)
      ...at('George', null, 'c68-n134'),
      // George → Q161740 (1): for Gregory the Tenth
      ...at('George', 'Q161740', 'c69-p83'),
      // George → Q2348467 (3): James, cardinal of St. George
      ...at('George', 'Q2348467', 'c69-n116', 'c69-n126', 'c71-n58'),
      // George → untagged (2): George of Sienna, and a church
      ...at('George', null, 'c68-n61', 'c70-p32'),
      // Isidore → Q707663 (6): Isidore, metropolitan of Kiow, the cardinal
      ...at('Isidore', 'Q707663', 'c66-p78', 'c67-p09#1', 'c67-p09#2', 'c67-n10', 'c67-p62', 'c68-p47'),
      // Andrew → Q271104 (2): Andrew, king of Hungary
      ...at('Andrew', 'Q271104', 'c61-p47#1', 'c61-p47#2'),
      // Andrew → untagged (1): Andrew, the husband of Jane of Naples (no name of the volume brings him, or it, into the lake)
      ...at('Andrew', null, 'c70-n41'),
      // Andrew → Q499876 (1): Andrew Palaeologus
      ...at('Andrew', 'Q499876', 'c68-p126#2'),
      // Andrew → untagged (1): Andrew d’Amboise
      ...at('Andrew', null, 'c60-n106'),
      // Edward → Q57798 (2): Edward the First
      ...at('Edward', 'Q57798', 'c59-p132', 'c59-n137'),
      // Edward → Q160341 (1): Edward the Fourth
      ...at('Edward', 'Q160341', 'c61-p111#1'),
      // Edward → Q129247 (2): Edward the Third
      ...at('Edward', 'Q129247', 'c61-p111#3', 'c65-n128'),
      // Edward → untagged (1): Edward the Fifth (no name of the volume brings him, or it, into the lake)
      ...at('Edward', null, 'c61-n116'),
      // Edward → untagged (3): Courtenays of the name, and a count of Savoy
      ...at('Edward', null, 'c61-p109', 'c61-p111#2', 'c63-n30'),
      // Francis → Q676555 (4): St. Francis of Assisi
      ...at('Francis', 'Q676555', 'c59-p119', 'c69-n45', 'c70-n08', 'c70-n128'),
      // Francis → Q4622 (1): Francis Philelphus
      ...at('Francis', 'Q4622', 'c66-n95'),
      // Francis → untagged (1): Francis I of France (no name of the volume brings him, or it, into the lake)
      ...at('Francis', null, 'c66-n127'),
      // Francis → untagged (1): Francis Pipin, the chronicler (no name of the volume brings him, or it, into the lake)
      ...at('Francis', null, 'c69-n74'),
      // Matthew → Q329708 (2): Matthew Cantacuzene
      ...at('Matthew', 'Q329708', 'c63-p52', 'c63-n53'),
      // Matthew → untagged (1): Matthew of Miechow (no name of the volume brings him, or it, into the lake)
      ...at('Matthew', null, 'c64-n22'),
      // Roger → untagged (1): Roger de Loria (no name of the volume brings him, or it, into the lake)
      ...at('Roger', null, 'c62-p59'),
      // Roger → Q436817 (3): Roger de Flor
      ...at('Roger', 'Q436817', 'c62-p65#2', 'c62-p65#3', 'c62-p65#4'),
      // Roger → untagged (1): the last Courtenay
      ...at('Roger', null, 'c61-n107'),
      // Hugh → untagged (1): Hugh, duke of Burgundy (no name of the volume brings him, or it, into the lake)
      ...at('Hugh', null, 'c59-n100'),
      // Hugh → untagged (2): earls of Devon
      ...at('Hugh', null, 'c61-p109', 'c61-p111'),
      // Lewis → Q53998 (2): Lewis, king of Hungary
      ...at('Lewis', 'Q53998', 'c61-n32', 'c70-p39'),
      // Lewis → Q43974 (1): Lewis the Pious
      ...at('Lewis', 'Q43974', 'c69-n30'),
      // Lewis → Q57161 (1): Lewis of Bavaria, the emperor
      ...at('Lewis', 'Q57161', 'c69-p83#2'),
      // Pepin → Q299645 (2): Pepin, the son of Charlemagne
      ...at('Pepin', 'Q299645', 'c60-p45', 'c60-n47'),
      // Pepin → Q81212 (1): Pepin, the father of Charlemagne
      ...at('Pepin', 'Q81212', 'c69-p08'),
      // Pepin → Q67214758 (2): John Pepin, count of Minorbino
      ...at('Pepin', 'Q67214758', 'c70-p65', 'c70-p69'),
      // Benedict → Q170389 (1): Pope Benedict XII
      ...at('Benedict', 'Q170389', 'c66-p05'),
      // Benedict → Q169301 (1): Pope Benedict XI
      ...at('Benedict', 'Q169301', 'c69-p92'),
      // Benedict → Q310371 (2): Benedict XIII of Avignon
      ...at('Benedict', 'Q310371', 'c70-p98#2', 'c70-p102#3'),
      // Benedict → untagged (1): Pope Benedict XIV (no name of the volume brings him, or it, into the lake)
      ...at('Benedict', null, 'c71-p76'),
      // Adrian → Q1427 (3): the emperor, whose mole it was
      ...at('Adrian', 'Q1427', 'c69-p76', 'c69-p110', 'c71-p50'),
      // Adrian → Q132845 (2): Pope Adrian IV
      ...at('Adrian', 'Q132845', 'c69-p32#1', 'c69-p32#2'),
      // Sophia → untagged (1): St. Sophia, which is tagged by its whole name
      ...at('Sophia', null, 'c67-p30'),
      // Theodora → Q12812195 (4): Theodora, the daughter of Cantacuzene
      ...at('Theodora', 'Q12812195', 'c64-p82#1', 'c64-p82#2', 'c64-p82#3', 'c64-p82#4'),
      // Theodora → untagged (2): others, met once
      ...at('Theodora', null, 'c60-n66', 'c66-n97'),
      // Rome → Q1747689 (12): ancient Rome, its men, its arts and its empire
      ...at('Rome', 'Q1747689', 'c62-p28', 'c66-n98', 'c66-p99', 'c66-p141#1', 'c66-p141#2', 'c67-p44', 'c68-n07', 'c69-n42', 'c69-p117#4', 'c70-p115#3', 'c70-p126#2', 'c71-p82'),
      // Rome → untagged (5): the new or second Rome, and the empire of the Romans in a table of four kingdoms
      ...at('Rome', null, 'c66-n30#1', 'c66-n30#2', 'c67-p01#4', 'c69-p01#1', 'c70-n103'),
      // Egypt → Q11768 (1): the old dynasties of Egypt
      ...at('Egypt', 'Q11768', 'c60-n65'),
      // Nice → Q181254 (9): the Greek empire of Nice
      ...at('Nice', 'Q181254', 'c61-p19#2', 'c61-n23', 'c61-p40#1', 'c61-p40#2', 'c61-p50', 'c61-p53', 'c61-p72#1', 'c61-p72#2', 'c62-p01#2'),
      // Nice → untagged (2): the councils and the creed of Nice
      ...at('Nice', null, 'c66-p64', 'c66-p74#2'),
      // Trebizond → Q178913 (18): the empire of Trebizond
      ...at('Trebizond', 'Q178913', 'c61-p19#2', 'c61-p19#3', 'c61-n23', 'c61-n25', 'c61-n26#1', 'c61-n27', 'c62-p46', 'c64-p112', 'c65-p98', 'c66-p42', 'c67-p62', 'c67-p65#1', 'c68-p126#1', 'c68-p126#2', 'c68-n127', 'c68-n129', 'c68-n132', 'c68-n137'),
      // Epirus → Q187684 (10): the despotate of Epirus
      ...at('Epirus', 'Q187684', 'c61-p19#2', 'c61-n23', 'c61-p40#1', 'c61-p40#2', 'c61-p47#1', 'c61-p47#3', 'c61-p50', 'c61-p72#1', 'c61-p72#2', 'c62-p14'),
      // Greece → Q11772 (4): ancient Greece
      ...at('Greece', 'Q11772', 'c61-p08#2', 'c66-p141', 'c68-p104', 'c71-p15'),
      // Greece → untagged (36): the Greece of the Latins, the Turks and the travellers
      ...at('Greece', null, 'c59-p86#1', 'c59-p86#2', 'c60-p45', 'c60-n59', 'c60-p75', 'c60-p88', 'c61-p08#1', 'c61-n14', 'c61-n15', 'c61-n62', 'c61-p86#1', 'c61-p86#2', 'c62-p51', 'c62-p65', 'c62-n76', 'c62-p77#1', 'c62-p77#2', 'c62-n84#1', 'c62-n84#2', 'c62-n84#3', 'c62-n87', 'c63-p23', 'c64-p97', 'c66-p01#1', 'c66-p01#2', 'c66-p99', 'c66-p102#1', 'c66-p102#2', 'c66-p111', 'c66-p133#1', 'c66-p133#2', 'c67-p49', 'c68-p43', 'c68-p63', 'c68-p71', 'c71-p36'),
      // Bulgaria → Q203817 (1): the first kingdom of Bulgaria
      ...at('Bulgaria', 'Q203817', 'c60-p12'),
      // Bulgaria → Q420759 (12): the second kingdom of Bulgaria
      ...at('Bulgaria', 'Q420759', 'c60-p27#1', 'c60-p27#2', 'c61-p35', 'c61-p53', 'c62-p08#1', 'c62-p08#2', 'c62-p46', 'c62-n72', 'c63-p42', 'c64-p51', 'c64-p63', 'c64-n64'),
      // Bulgaria → untagged (7): the country, and the Paulicians of it
      ...at('Bulgaria', null, 'c63-p46', 'c65-p25', 'c65-p121', 'c67-p33', 'c67-p44', 'c69-p24', 'c69-n25'),
      // Athens → Q334714 (6): the duchy of Athens
      ...at('Athens', 'Q334714', 'c62-p46', 'c62-p77#2', 'c62-p77#3', 'c62-p77#4', 'c62-p77#5', 'c62-n78'),
      // Athens → Q844930 (5): ancient Athens
      ...at('Athens', 'Q844930', 'c66-p52', 'c66-p93', 'c66-p141', 'c70-n10', 'c70-p126'),
      // Athens → untagged (18): the modern city
      ...at('Athens', null, 'c61-p08', 'c61-n14#1', 'c61-n14#2', 'c62-p77#1', 'c62-p77#6', 'c62-n80', 'c62-n82#1', 'c62-n82#2', 'c62-p83#1', 'c62-p83#2', 'c62-p83#3', 'c62-n84#1', 'c62-n84#2', 'c62-n87#1', 'c62-n87#2', 'c67-p01', 'c67-n03#1', 'c67-n03#2'),
      // Russia → Q1108445 (2): the Russia of the princes whom the Tartars conquered
      ...at('Russia', 'Q1108445', 'c64-p47#1', 'c64-p57#2'),
      // Russia → untagged (17): later Russia, of many princes
      ...at('Russia', null, 'c62-n81', 'c64-p57#1', 'c64-p57#3', 'c64-p63', 'c65-p25#1', 'c65-p25#2', 'c65-n28', 'c65-p82', 'c65-p87', 'c65-p91', 'c65-n110', 'c66-p52', 'c66-n70', 'c66-p78', 'c67-n12', 'c68-p47', 'c68-n54'),
      // Macedonia → untagged (9): the province of the Greek empire, not the ancient kingdom
      ...at('Macedonia', null, 'c60-p27', 'c60-p30', 'c61-p08', 'c61-p72', 'c62-p65', 'c62-n76', 'c63-p42', 'c64-p97', 'c65-p121'),
      // Poland → untagged (8): left, as in volume V
      ...at('Poland', null, 'c59-p13', 'c64-n22', 'c64-p47', 'c64-p57', 'c67-p23', 'c67-n26', 'c67-n40', 'c67-p44'),
      // Servia → Q878319 (3): the despotate of Servia
      ...at('Servia', 'Q878319', 'c67-p23', 'c67-p33', 'c67-n71'),
      // Servia → Q1406298 (4): the Servia of Stephen Dushan
      ...at('Servia', 'Q1406298', 'c63-p42', 'c63-n44', 'c63-p52', 'c64-p82'),
      // Servia → untagged (4): the country
      ...at('Servia', null, 'c63-p46', 'c64-p51', 'c65-p121', 'c67-p30'),
      // Naples → Q173065 (19): the kingdom of Naples
      ...at('Naples', 'Q173065', 'c66-n136', 'c67-p49#1', 'c67-p49#2', 'c69-p96', 'c69-n101', 'c70-p39', 'c70-n42', 'c70-n43', 'c70-n51', 'c70-p71', 'c70-p80', 'c70-p89', 'c70-p95', 'c70-p98', 'c70-p102', 'c70-p120#3', 'c66-p01', 'c62-p59', 'c61-p101'),
      // Naples → untagged (6): the kingdom before 1282, when it was still that of Sicily
      ...at('Naples', null, 'c59-p113#1', 'c61-n55', 'c62-n06', 'c62-p38', 'c62-p51#1', 'c62-p51#2'),
      // Basil → Q41592 (1): Basil the Macedonian, the emperor
      ...at('Basil', 'Q41592', 'c60-p12#2'),
      // Basil → untagged (1): the second Basil (no name of the volume brings him, or it, into the lake)
      ...at('Basil', null, 'c60-p27'),
      // Basil → Q44258 (2): St. Basil, whose monks they were
      ...at('Basil', 'Q44258', 'c66-p102', 'c66-n104'),
      // Basil → Q694141 (17): the council of Basil and its fathers
      ...at('Basil', 'Q694141', 'c66-p44#2', 'c66-n47', 'c66-p52#1', 'c66-p52#2', 'c66-n54', 'c66-p69', 'c66-p74#1', 'c66-p84#1', 'c66-n91', 'c66-n92', 'c66-n53', 'c66-p42', 'c67-p41#2', 'c67-n42', 'c70-n104#1', 'c70-n104#2', 'c70-p105'),
      // Basil → Q78 (11): the city of Basil
      ...at('Basil', 'Q78', 'c60-n58', 'c60-n129', 'c63-n58', 'c64-n17', 'c66-n48#2', 'c68-n17#1', 'c68-n17#2', 'c69-n26', 'c70-n07', 'c70-n73', 'c71-n67'),
      // Cæsar → Q1048 (9): Julius Caesar
      ...at('Cæsar', 'Q1048', 'c61-n85', 'c62-n76', 'c63-p06', 'c63-n08', 'c64-p112', 'c66-n35', 'c70-p22', 'c71-n28', 'c61-p40'),
      // Cæsar → untagged (23): a title
      ...at('Cæsar', null, 'c60-p12', 'c60-p63', 'c61-n26', 'c61-p76#1', 'c61-p76#2', 'c61-p76#3', 'c61-p76#4', 'c62-p18', 'c62-p23', 'c62-p65#1', 'c62-p65#2', 'c65-n03', 'c65-p41', 'c65-n48', 'c65-p79', 'c65-n80', 'c65-n84', 'c66-p52', 'c68-p28', 'c69-p03', 'c69-p32', 'c69-p65', 'c69-p117'),
      // Burgundy → Q4712 (17): the duchy of Burgundy
      ...at('Burgundy', 'Q4712', 'c59-p13', 'c59-p93', 'c59-n100', 'c64-p103#1', 'c64-p103#2', 'c64-p103#3', 'c64-n108', 'c64-n110', 'c66-p19#1', 'c66-p19#2', 'c66-p27', 'c66-p69', 'c67-p23', 'c67-n24', 'c67-p33', 'c68-p139#1', 'c68-p139#2'),
      // Burgundy → untagged (4): the province, and its wines
      ...at('Burgundy', null, 'c59-p37', 'c61-p50', 'c62-p77', 'c70-p80'),
      // Thebes → Q11225429 (7): Thebes in Boeotia
      ...at('Thebes', 'Q11225429', 'c61-p08', 'c62-p46', 'c62-p77#1', 'c62-p77#2', 'c62-n81#1', 'c62-n81#2', 'c67-p14'),
      // Tripoli → Q3579 (1): Tripoli in Africa
      ...at('Tripoli', 'Q3579', 'c59-p63'),
      // Tripoli → Q272033 (5): the county of Tripoli
      ...at('Tripoli', 'Q272033', 'c59-p76#1', 'c59-p76#2', 'c59-n80', 'c59-p102', 'c59-p141'),
      // Tripoli → Q168954 (2): Tripoli in Syria, the town
      ...at('Tripoli', 'Q168954', 'c59-p76#3', 'c59-p132'),
      // Gennadius → Q381211 (6): Gennadius, the patriarch, whose name had been George Scholarius
      ...at('Gennadius', 'Q381211', 'c68-n03', 'c68-p49#1', 'c68-p49#2', 'c68-n51', 'c68-p120', 'c68-n124'),
      // Jacob → Q654608 (3): Jacob a Vitriaco
      ...at('Jacob', 'Q654608', 'c59-n77', 'c59-n91', 'c59-n98'),
      // Jacob → untagged (2): the patriarch Jacob, and Volaterranus
      ...at('Jacob', null, 'c70-n31', 'c70-n132'),
      // Marinus → Q464230 (4): Marinus Barletius
      ...at('Marinus', 'Q464230', 'c67-n52', 'c67-n53#1', 'c67-n53#2', 'c67-n54'),
      // Gaza → Q47492 (1): the town of Gaza
      ...at('Gaza', 'Q47492', 'c59-p55'),
      // Gaza → Q287485 (1): Theodore Gaza
      ...at('Gaza', 'Q287485', 'c66-p133'),
      // Heraclea → Q11815679 (2): Heraclea in Thrace
      ...at('Heraclea', 'Q11815679', 'c62-p23', 'c67-p06'),
      // Heraclea → untagged (1): Heraclea, whose woods supplied the timber
      ...at('Heraclea', null, 'c68-p21'),
      // Ignatius → Q359824 (3): Ignatius, the patriarch whom Photius displaced
      ...at('Ignatius', 'Q359824', 'c60-p12#1', 'c60-p12#2', 'c60-p12#3'),
      // Marcellus → Q659138 (3): the theatre of Marcellus
      ...at('Marcellus', 'Q659138', 'c71-p07', 'c71-p50', 'c71-n57'),
      // Ptolemais → Q126084 (2): Acre by its Greek name
      ...at('Ptolemais', 'Q126084', 'c59-p86', 'c59-p132'),
      // Nicephorus → Q372109 (3): Nicephorus Gregoras
      ...at('Nicephorus', 'Q372109', 'c61-n73', 'c63-n41', 'c63-n47'),
      // Valois → Q182135 (2): the house of Valois
      ...at('Valois', 'Q182135', 'c61-p101', 'c61-p104'),
      // Valois → untagged (2): names of persons
      ...at('Valois', null, 'c61-p76', 'c61-n82'),
      // Romanus → untagged (7): a gate of Constantinople
      ...at('Romanus', null, 'c68-p39', 'c68-p59#1', 'c68-p59#2', 'c68-p71', 'c68-p89', 'c68-p109', 'c69-n39'),
      // Anjou → Q939200 (2): the house of Anjou at Naples
      ...at('Anjou', 'Q939200', 'c62-p55', 'c62-p65'),
      // Anjou → Q107426 (3): the county of Anjou
      ...at('Anjou', 'Q107426', 'c59-p76', 'c61-n103', 'c62-p51'),
      // Abbas → Q293599 (3): Abbas, the ancestor of the caliphs
      ...at('Abbas', 'Q293599', 'c64-p38#1', 'c64-p38#2', 'c64-p97'),
      // Brutus → untagged (1): the modern Brutus, Rienzi
      ...at('Brutus', null, 'c70-p22'),
      // Brutus → Q172248 (1): the younger Brutus
      ...at('Brutus', 'Q172248', 'c70-p115'),
      // Antonine → Q1429 (2): Antoninus, whose column it was called (Marcus Aurelius)
      ...at('Antonine', 'Q1429', 'c70-n128', 'c71-p07'),
      // Constance → untagged (1): Anne, or Constance, the daughter of Frederic the Second (no name of the volume brings him, or it, into the lake)
      ...at('Constance', null, 'c62-p01'),
      // Constance → Q154001 (9): the council of Constance
      ...at('Constance', 'Q154001', 'c66-n37', 'c69-n120', 'c70-n103#2', 'c66-p44#1', 'c66-p44#2', 'c66-n47', 'c70-n100', 'c70-n104#1', 'c70-n104#2'),
      // Constance → Q3834 (5): the city of Constance
      ...at('Constance', 'Q3834', 'c59-p37', 'c66-p116', 'c69-p24', 'c70-p102#2', 'c70-n103#1'),
      // Pelagius → Q703852 (2): Pelagius, the pope’s legate
      ...at('Pelagius', 'Q703852', 'c59-p107', 'c61-p40'),
      // Crescentius → Q178289 (2): Crescentius of the tenth century
      ...at('Crescentius', 'Q178289', 'c69-p110', 'c70-n46'),
      // Cogni → Q79857 (1): the city, Iconium
      ...at('Cogni', 'Q79857', 'c59-p01'),
      // Cogni → Q975405 (4): the sultans of Cogni
      ...at('Cogni', 'Q975405', 'c59-p20', 'c59-n33', 'c59-n34', 'c61-p60'),
      // Photius → Q243187 (9): Photius, the patriarch
      ...at('Photius', 'Q243187', 'c60-n04', 'c60-n11', 'c60-p12#1', 'c60-p12#2', 'c60-p12#3', 'c60-p12#4', 'c60-p12#5', 'c60-n13', 'c60-n14'),
      // Laodicea → Q849709 (4): Laodicea in Phrygia, on the Lycus
      ...at('Laodicea', 'Q849709', 'c59-p01', 'c59-p20', 'c59-p26', 'c64-p73'),
      // Laodicea → untagged (1): Laodicea on the coast of Syria (no name of the volume brings him, or it, into the lake)
      ...at('Laodicea', null, 'c59-p132'),
      // Palæologus → Q2618491 (3): George Palæologus, who was present at the first battle of Alexius
      ...at('Palæologus', 'Q2618491', 'c62-p14#1', 'c62-p14#3', 'c62-p14#4'),
      // Palæologus → untagged (1): the family name in a note
      ...at('Palæologus', null, 'c62-n15'),
      // Palæologus → Q200033 (23): Michael Palæologus, the emperor who recovered Constantinople
      ...at('Palæologus', 'Q200033', 'c61-p72#2', 'c62-p18#1', 'c62-p18#2', 'c62-p18#3', 'c62-p18#4', 'c62-n19', 'c62-p23', 'c62-p28#1', 'c62-p28#2', 'c62-p28#3', 'c62-p38', 'c62-p46#1', 'c62-p46#2', 'c62-p46#3', 'c62-p51#1', 'c62-p51#2', 'c62-p55', 'c62-n63', 'c62-p65', 'c64-p63#2', 'c64-p70', 'c66-p01', 'c66-p05'),
      // Palæologus → Q37070 (17): John Palæologus, the son of the younger Andronicus
      ...at('Palæologus', 'Q37070', 'c63-p52#1', 'c63-p52#2', 'c63-p52#3', 'c64-p112#2', 'c64-p112#3', 'c64-p112#4', 'c64-p112#6', 'c66-p09#2', 'c66-p09#3', 'c66-p09#4', 'c66-p11#1', 'c66-p11#2', 'c66-p11#3', 'c66-p11#4', 'c66-n12', 'c66-n17', 'c66-p19'),
      // Palæologus → Q37062 (11): John Palæologus the second, the emperor of the council of Florence
      ...at('Palæologus', 'Q37062', 'c66-p42#2', 'c66-p44', 'c66-p52#1', 'c66-p52#2', 'c66-p52#3', 'c66-n56', 'c66-p64#1', 'c66-p64#2', 'c66-p69', 'c67-p09', 'c67-p14'),
      // Palæologus → Q37142 (3): Constantine Palæologus, the last emperor
      ...at('Palæologus', 'Q37142', 'c68-p78', 'c68-p83', 'c68-p89#1'),
      // Palæologus → Q207585 (2): the house
      ...at('Palæologus', 'Q207585', 'c68-p89#2', 'c68-p126#1'),
      // Palæologus → Q175714 (1): Demetrius Palæologus, the despot
      ...at('Palæologus', 'Q175714', 'c68-p126#2'),
      // Andrew Palæologus → Q499876 (1): Andrew Palæologus, the son of Thomas
      ...at('Andrew Palæologus', 'Q499876', 'c68-n137'),
      // Courtenay → Q908694 (1): the lordship of Courtenay, the town
      ...at('Courtenay', 'Q908694', 'c61-p60'),
      // Palæologus → untagged (1): Manuel, the second son of Thomas, met once
      ...at('Palæologus', null, 'c68-p126#3'),
      // Stephen → untagged (1): the count of Romagna under Nicholas IV, whom the sentence does not join to the elder Stephen
      ...at('Stephen', null, 'c69-p117#1'),
      // Greg → untagged (1): George Acropolita, miswritten
      ...at('Greg', null, 'c62-n05'),
      // Roum → untagged (4): the country of the Ottomans, or the Romans' name
      ...at('Roum', null, 'c64-p73', 'c65-p41', 'c65-n64', 'c65-n84'),
      // Nicopolis → Q943637 (1): the colony of Augustus in Epirus
      ...at('Nicopolis', 'Q943637', 'c60-p120'),
      // Nicopolis → Q409102 (1): the city on the Danube
      ...at('Nicopolis', 'Q409102', 'c66-n22'),
      // Cæsarea → Q319242 (1): the port of Palestine
      ...at('Cæsarea', 'Q319242', 'c59-p93'),
      // Cæsarea → Q10439273 (2): the city of Cappadocia
      ...at('Cæsarea', 'Q10439273', 'c65-p56', 'c65-n58'),
      // Cazan → untagged (1): the city on the Volga (no name of the volume brings him, or it, into the lake)
      ...at('Cazan', null, 'c64-p47'),
      // Cazan → Q334496 (4): the khan of Persia
      ...at('Cazan', 'Q334496', 'c64-n14', 'c64-p63', 'c64-n68#1', 'c64-n68#2'),
      // Asan → untagged (2): a later Asan
      ...at('Asan', null, 'c62-n72#1', 'c62-n72#2'),
      // Joscelin → untagged (1): the second count of the name (no name of the volume brings him, or it, into the lake)
      ...at('Joscelin', null, 'c61-p97#3'),
      // Joscelin → untagged (1): the third, who was only titular count (no name of the volume brings him, or it, into the lake)
      ...at('Joscelin', null, 'c61-p97#4'),
      // Joscelin → untagged (1): another Joscelin of Courtenay
      ...at('Joscelin', null, 'c61-p101#2'),
      // Thevenot → Q956547 (2): Melchisedec Thevenot, of the collection of voyages
      ...at('Thevenot', 'Q956547', 'c65-n86', 'c65-n90'),
      // Thevenot → Q1284987 (3): Jean de Thevenot, the traveller
      ...at('Thevenot', 'Q1284987', 'c68-n66', 'c68-n113', 'c68-n121'),
      // Artois → untagged (2): the count, the brother of St. Louis
      ...at('Artois', null, 'c59-p124#1', 'c59-p124#2'),
      // Beda → untagged (1): the Mongol word
      ...at('Beda', null, 'c64-n02'),
      // Walter de Brienne → untagged (1): the son, the titular duke (no name of the volume brings him, or it, into the lake)
      ...at('Walter de Brienne', null, 'c62-p77#2'),
      // Zagatai → Q487829 (8): the khanate and its country
      ...at('Zagatai', 'Q487829', 'c64-p57', 'c65-p09#2', 'c65-p09#3', 'c65-p09#4', 'c65-p21', 'c65-p25', 'c65-p56', 'c65-p87'),
      // Iberia → untagged (2): Georgia, beside its other name
      ...at('Iberia', null, 'c67-p65', 'c68-n129'),
      // Henry the Fourth → Q936976 (2): Henry IV of France
      ...at('Henry the Fourth', 'Q936976', 'c61-p104', 'c62-n61'),
      // Henry the Fourth → Q161866 (1): Henry IV of England
      ...at('Henry the Fourth', 'Q161866', 'c66-p19'),
      // Aladin → untagged (1): the vizier, the brother of Orchan
      ...at('Aladin', null, 'c64-p73'),
      // Clement the Seventh → untagged (1): the Medici pope of the sack of Rome (no name of the volume brings him, or it, into the lake)
      ...at('Clement the Seventh', null, 'c70-p120'),
      // Bernard → untagged (5): Bernard the Treasurer, and Bernard Guido
      ...at('Bernard', null, 'c69-n17'),
      // Napoli → untagged (2): the title of Giannone's history
      ...at('Napoli', null, 'c59-n114', 'c66-n104'),
      // Aidin → untagged (2): the chieftain, not his emirate
      ...at('Aidin', null, 'c64-p73', 'c64-p82'),
      // Sarukhan → untagged (1): the chieftain, not his emirate
      ...at('Sarukhan', null, 'c64-p73'),
      // Frisingen → untagged (1): the bishop's see
      ...at('Frisingen', null, 'c69-n30'),
      // council of Nice → untagged (1): the second council of Nice
      // empire of the West → Q12548 (1): Sigismond's, the Empire
      ...at('empire of the West', 'Q12548', 'c66-p52'),
      // David → Q503069 (3): the last emperor of Trebizond
      ...at('David', 'Q503069', 'c68-p126#1', 'c68-p126#2', 'c68-n129'),
      // David → Q41370 (1): the king of Israel
      ...at('David', 'Q41370', 'c70-n31'),
      // Kipzak → untagged (4): the steppe, before or beside the horde
      ...at('Kipzak', null, 'c59-n133', 'c64-p47', 'c64-n49#1', 'c64-n49#2'),
      // Catalans → untagged (7): the people of Catalonia and their fleet
      ...at('Catalans', null, 'c62-p65#1', 'c62-n66', 'c63-p73#1', 'c63-p73#2', 'c63-p73#3', 'c63-p73#4', 'c63-n78'),
      // Ursini → untagged (4): single members of the house by their own names
      ...at('Ursini', null, 'c70-p37#2', 'c70-p37#3', 'c70-p69#2', 'c71-p69#2'),
      // Mamalukes → Q282428 (8): the sultans of Egypt and their state
      ...at('Mamalukes', 'Q282428', 'c59-n133', 'c59-n134', 'c64-n25', 'c64-n41', 'c64-p38', 'c64-p63', 'c64-p97', 'c65-p49#1'),
      // Mamaluke → Q282428 (2): the sultans' state
      ...at('Mamaluke', 'Q282428', 'c64-n19', 'c67-p09'),
      // Sanut → untagged (1): the family of the dukes of Naxos
      ...at('Sanut', null, 'c61-p08'),
      // London → Q84 (7): the city
      ...at('London', 'Q84', 'c61-p109', 'c65-n03', 'c66-p19', 'c66-p27', 'c66-n32', 'c66-n87', 'c66-p133'),
      // Niebuhr → Q60586 (3): Barthold Georg Niebuhr, the historian of Rome and editor of the Byzantines
      ...at('Niebuhr', 'Q60586', 'c63-n36', 'c68-n144', 'c69-n45'),
      // Schmidt → Q213754 (4): Isaac Jacob Schmidt, the Mongol scholar
      ...at('Schmidt', 'Q213754', 'c64-n02', 'c64-n05', 'c64-n25', 'c64-n56'),
      // Fleury → untagged (1): the abbey
      ...at('Fleury', null, 'c61-n98'),
      // Roma → untagged (5): titles of books, an imprint and half a word
      ...at('Roma', null, 'c69-n39', 'c69-n45', 'c69-n79', 'c71-n66', 'c71-n91'),
      // Roma → Q1747689 (2): ancient Rome
      ...at('Roma', 'Q1747689', 'c71-n19', 'c71-n84'),
      // Nice → Q739037 (23): the city of Bithynia
      ...at('Nice', 'Q739037', 'c59-p20', 'c60-n122', 'c61-p08', 'c61-p19#1', 'c61-n56', 'c61-p72#3', 'c62-p01#1', 'c62-p14#1', 'c62-p14#2', 'c62-p18#1', 'c62-p18#2', 'c64-p63#1', 'c64-p63#2', 'c64-n65', 'c64-p73', 'c64-n76#1', 'c64-n76#2', 'c65-p56', 'c66-p01', 'c66-p52', 'c66-p74#1', 'c66-p78', 'c66-p84'),
      // John Palæologus → Q37062 (8): John Palæologus the Second, the emperor who went to Florence
      ...at('John Palæologus', 'Q37062', 'c65-p114', 'c66-p36', 'c66-p42', 'c66-p52', 'c67-n02#1', 'c67-n02#2', 'c67-p62', 'c68-p47'),
      // Alexius Comnenus → Q37065 (1): the usurper Alexius Angelus, who took the name of Comnenus
      ...at('Alexius Comnenus', 'Q37065', 'c60-n92'),
      // Hugh the Great → untagged (1): Hugh of Vermandois, named whole in this place alone
      ...at('Hugh the Great', null, 'c59-p13'),
      // Count Raymond → Q354389 (1): Raymond the Third of Tripoli
      ...at('Count Raymond', 'Q354389', 'c59-n80'),
      // Count Raymond → untagged (1): the count of Toulouse of the Albigensian heresy
      ...at('Count Raymond', null, 'c69-n100'),
      // Henry I → untagged (2): the king of England, and the emperor Henry the Second
      ...at('Henry I', null, 'c59-n05', 'c69-n41'),
      // Philip of Courtenay → untagged (1): the count of Namur, son of Peter of Courtenay
      ...at('Philip of Courtenay', null, 'c61-p50'),
      // Henry IV → Q161866 (1): the king of Shakespeare’s play
      ...at('Henry IV', 'Q161866', 'c66-n25'),
      // Nicholas III → Q1608381 (1): Nicholas of Este
      ...at('Nicholas III', 'Q1608381', 'c66-n67'),
      // Philip III → untagged (1): the king of France, in this place alone
      ...at('Philip III', null, 'c69-n100'),
      // Stephen Colonna → Q3497957 (1): the elder, whose character and children are told
      ...at('Stephen Colonna', 'Q3497957', 'c69-p117#1'),
      // Stephen Colonna → Q28374267 (3): the younger Stephen Colonna
      ...at('Stephen Colonna', 'Q28374267', 'c69-p117#2', 'c69-n130', 'c70-p60'),
      // Henry the Seventh → untagged (1): the emperor, in this place alone
      ...at('Henry the Seventh', null, 'c70-n24'),
      // Charles V → untagged (1): the king of France, in this place alone
      ...at('Charles V', null, 'c70-n93'),
      // Philip II → Q34417 (1): the king of Spain
      ...at('Philip II', 'Q34417', 'c70-n124'),
      // Isa → untagged (1): a play upon the names of Jesus and Moses
      ...at('Isa', null, 'c65-p98#2'),
      // Numa → untagged (1): the palace Jehan Numa at Adrianople
      ...at('Numa', null, 'c68-p28'),
      // Antoninus → untagged (1): St. Antoninus, archbishop of Florence, not the emperor
      ...at('Antoninus', null, 'c68-n41'),
      // Andreas → untagged (2): Andreas de Redusiis and Phranza’s son, not the apostle
      ...at('Andreas', null, 'c65-n31', 'c68-n27'),
      // Athanasius → Q606457 (6): the patriarch of Constantinople under Andronicus the elder
      ...at('Athanasius', 'Q606457', 'c63-p01#1', 'c63-p01#2', 'c63-p03#1', 'c63-p03#2', 'c63-p03#3', 'c63-n05'),
      // Jovius → Q437543 (2): Paulus Jovius, the Italian biographer
      ...at('Jovius', 'Q437543', 'c66-n117', 'c68-n02'),
      // Germania → untagged (1): the book of Tacitus
      ...at('Germania', null, 'c63-n28'),
      // Britannia → untagged (1): the book of Camden
      ...at('Britannia', null, 'c61-n113'),
      // Atho → Q130321 (1): Mount Athos
      ...at('Atho', 'Q130321', 'c66-n137'),
      // Chrysostom → untagged (1): the patriarch Athanasius, called a second Chrysostom
      ...at('Chrysostom', null, 'c63-n05'),
      // Juvenal → untagged (1): Juvenal des Ursins, not the poet
      ...at('Juvenal', null, 'c66-n23'),
      // Babylon → untagged (1): the soldan’s Babylon is Cairo
      ...at('Babylon', null, 'c70-n43'),
      // Florus → untagged (2): Prince Florus of Courtenay, not the historian
      ...at('Florus', null, 'c61-p109', 'c61-n114'),
      // Tiberius → Q1407 (1): the emperor
      ...at('Tiberius', 'Q1407', 'c71-p82'),
      // Vespasian → untagged (1): Vespasian of Florence, not the emperor
      ...at('Vespasian', null, 'c66-n134'),
      // Pantheon → untagged (1): the chronicle of Godfrey of Viterbo
      ...at('Pantheon', null, 'c59-n17'),
      // glasses → untagged (1): drinking glasses
      ...at('glasses', null, 'c68-p49'),
      // Atticâ → untagged (1): an adjective of speech
      ...at('Atticâ', null, 'c66-n97'),
      // Nicetas → untagged (1): a Greek general of the tenth century, not the historian
      ...at('Nicetas', null, 'c68-n74'),
      // Matthew Villani → Q777092 (1): the brother and continuator of John
      ...at('Matthew Villani', 'Q777092', 'c63-n55'),
      // Rubruquis → Q316083 (2): the friar William Rubruquis
      ...at('Rubruquis', 'Q316083', 'c64-n24', 'c64-n59'),
      // Serai → Q477152 (2): the capital of the Golden Horde on the Volga
      ...at('Serai', 'Q477152', 'c64-p51', 'c65-p25'),
      // Assassins → Q187715 (4): the Assassins, or Ismaelians, of Persia and Syria
      ...at('Assassins', 'Q187715', 'c64-p38', 'c64-n40#1', 'c64-n40#2', 'c64-n41'),
      // Ismaelians → Q187715 (3): the Assassins, or Ismaelians, of Persia and Syria
      ...at('Ismaelians', 'Q187715', 'c64-p38#1', 'c64-p38#2', 'c64-n41'),
      // holy sepulchre → Q187702 (17): the church of Jerusalem
      ...at('holy sepulchre', 'Q187702', 'c59-p01', 'c59-p09', 'c59-p37', 'c59-p83', 'c59-p102', 'c59-p113#1', 'c59-p113#2', 'c59-p113#3', 'c59-n116', 'c59-p141', 'c60-p24', 'c60-p63', 'c61-n44', 'c64-p70', 'c64-p103', 'c66-p01', 'c67-p23'),
      // Cyprus → Q213638 (5): the kingdom of the house of Lusignan
      ...at('Cyprus', 'Q213638', 'c59-p141#1', 'c64-p82', 'c64-p103', 'c70-p80', 'c70-p89'),
      // Salisbury → untagged (1): John of Salisbury
      ...at('Salisbury', null, 'c69-n14'),
      // Campania → Q3651807 (1): the province
      ...at('Campania', 'Q3651807', 'c69-p32'),
      // Campania → untagged (1): Champagne, in Latin
      ...at('Campania', null, 'c60-n39'),
      // Sigismond → Q57124 (8): the emperor, king of Hungary
      ...at('Sigismond', 'Q57124', 'c64-p97#1', 'c64-p97#2', 'c64-p103', 'c66-p44#1', 'c66-p44#2', 'c66-p52', 'c66-n56', 'c70-p102'),
      // Albania → Q177076 (1): the Albania of the Caucasus, or Shirwan
      ...at('Albania', 'Q177076', 'c65-p21'),
      // Apollonius → Q297040 (1): the philosopher of Tyana
      ...at('Apollonius', 'Q297040', 'c60-p120'),
      // Niebuhr → Q57420 (1): Carsten Niebuhr, the traveller in Arabia
      ...at('Niebuhr', 'Q57420', 'c60-n83'),
      // Godfrey → Q76721 (1): Godfrey of Bouillon
      ...at('Godfrey', 'Q76721', 'c59-p83'),
      // Dion → Q185223 (1): Dion Cassius
      ...at('Dion', 'Q185223', 'c66-n35#1'),
      // Code → Q735763 (2): the Code of Justinian
      ...at('Code', 'Q735763', 'c69-p37', 'c71-p50'),
      // St. Angelo → Q486382 (1): the castle
      ...at('St. Angelo', 'Q486382', 'c70-p115'),
      // Ibrahim → Q4887634 (3): the vizier of the house of Gendereli
      ...at('Ibrahim', 'Q4887634', 'c65-p98#1', 'c65-p98#2', 'c65-n104'),
      // Urban → Q2994652 (2): the Hungarian founder of cannon
      ...at('Urban', 'Q2994652', 'c68-n25', 'c68-p33'),
      // Valla → Q214115 (1): Laurentius Valla
      ...at('Valla', 'Q214115', 'c66-n126'),
      // Laurentius Valla → Q214115 (1): the translator
      ...at('Laurentius Valla', 'Q214115', 'c66-p111'),
      // Hyde → Q641882 (2): Dr. Thomas Hyde, the orientalist
      ...at('Hyde', 'Q641882', 'c65-n14', 'c68-n80'),
      // Caucasus → Q5477 (2): the mountains
      ...at('Caucasus', 'Q5477', 'c64-n11', 'c64-p47'),
      // Bongarsius → Q1440822 (2): the editor of the Gesta Dei per Francos
      ...at('Bongarsius', 'Q1440822', 'c59-n87', 'c59-n110'),
      // Judas Machabæus → Q111559 (1): the hero of the Jews
      ...at('Judas Machabæus', 'Q111559', 'c61-p53'),
      // Judas Machabeus → Q111559 (1): the hero of the Jews
      ...at('Judas Machabeus', 'Q111559', 'c61-n58'),
      // Andrew Dandulus → Q353193 (1): Andrew Dandolo, the doge and chronicler
      ...at('Andrew Dandulus', 'Q353193', 'c63-n75'),
      // Honorius → Q160182 (2): Pope Honorius III
      ...at('Honorius', 'Q160182', 'c61-p47', 'c61-n49'),
      // Cato → Q180081 (1): Cato the Censor, who learned Greek in his old age
      ...at('Cato', 'Q180081', 'c66-p102'),
      // Augustin → untagged (1): Augustin Patricius, an Italian of the fifteenth century
      ...at('Augustin', null, 'c66-n92'),
      // Pyrrhus → untagged (1): Pyrrhus Ligorius, the antiquary
      ...at('Pyrrhus', null, 'c71-n94'),
      // Martianus → untagged (1): Marlianus, the topographer of Rome, so misprinted
      ...at('Martianus', null, 'c71-n94'),
      // Chalcis → untagged (1): Chalcis in Euboea
      ...at('Chalcis', null, 'c60-n73'),
      // Chersonesus → untagged (1): the Thracian Chersonese
      ...at('Chersonesus', null, 'c64-p86'),
      // Germania → Q12548 (1): Germany in the Latin of the thirteenth century
      ...at('Germania', 'Q12548', 'c64-n53'),
      // Sarmatia → untagged (1): the book of Matthew of Michou
      ...at('Sarmatia', null, 'c64-n22'),
      // paper → untagged (3): waste paper, or a writing
      ...at('paper', null, 'c62-n48', 'c63-p01', 'c70-n21'),
      // Benedict XI → Q170389 (1): the Avignon pope between John XXII and Clement VI: Benedict XII, misnumbered
      ...at('Benedict XI', 'Q170389', 'c69-n98'),
      // Metrophanes → Q321662 (2): the patriarch Metrophanes II, of Cyzicus
      ...at('Metrophanes', 'Q321662', 'c67-p06#1', 'c67-p06#2'),
      // Varietate Fortunæ → Q127602375 (3): Poggius's dialogue
      ...at('Varietate Fortunæ', 'Q127602375', 'c65-n72', 'c71-n53', 'c71-n90'),
      // l’Académie des Inscriptions → Q337526 (10): the Paris academy
      ...at('l’Académie des Inscriptions', 'Q337526', 'c59-n97', 'c61-n103', 'c64-n105', 'c66-n87', 'c66-n95', 'c68-n05', 'c68-n17', 'c68-n102', 'c68-n137', 'c71-n77'),
      // l’Acad. des Inscriptions → Q337526 (1): the Paris academy
      ...at('l’Acad. des Inscriptions', 'Q337526', 'c66-n132'),
      // Academy of Inscriptions → Q337526 (2): the Paris academy
      ...at('Academy of Inscriptions', 'Q337526', 'c61-n73', 'c64-n40'),
      // Elizabeth → Q7207 (1): the princess Elizabeth, Mary's sister
      ...at('Elizabeth', 'Q7207', 'c61-p111'),
      // Augustus → untagged (1): the title, with that of Cæsar
      ...at('Augustus', null, 'c69-p03'),
      // Aix la Chapelle → Q1017 (2): Aachen, Charlemagne's city
      ...at('Aix la Chapelle', 'Q1017', 'c71-p36', 'c71-n42'),
      // Names volumes I to V link and this one had left (16 December 2026): most stand once. Each place was read.
      ...at('Glycas', 'Q581550', 'c59-n04'),
      ...at('Albert Aquensis', 'Q4323', 'c59-n10'),
      ...at('Struvius', 'Q1016438', 'c59-n11'),
      ...at('Hugh the Great', 'Q328755', 'c59-p13'),
      ...at('Stephen of Chartres', 'Q316006', 'c59-p13'),
      ...at('Chorasan', 'Q2352322', 'c59-p26'),
      ...at('Malek Shaw', 'Q311482', 'c59-p48'),
      ...at('Pelusium', 'Q1145715', 'c59-p55'),
      ...at('Abubeker', 'Q334923', 'c59-p55'),
      ...at('Tabari', 'Q192124', 'c59-n97'),
      ...at('Nubia', 'Q135028', 'c59-p132'),
      ...at('Laodicea', 'Q200030', 'c59-p132'),
      ...at('Gabala', 'Q175923', 'c59-p132'),
      ...at('Volney', 'Q466093', 'c59-n136'),
      ...at('Carte', 'Q3401937', 'c59-n138'),
      ...at('Basil', 'Q41833', 'c60-p27'),
      ...at('Theobald', 'Q282436', 'c60-p34'),
      ...at('Chartres', 'Q130272', 'c60-p34'),
      ...at('Beretti', 'Q11762604', 'c60-n47'),
      ...at('Administrat', 'Q463903', 'c60-n48'),
      ...at('Liutprand of Cremona', 'Q317911', 'c60-n48'),
      ...at('John Sagorninus', 'Q3768443', 'c60-n50'),
      ...at('Katona', 'Q1105585', 'c60-n60'),
      ...at('Arpad', 'Q210207', 'c60-n60'),
      ...at('Fulcherius Carnotensis', 'Q5630', 'c60-n89'),
      ...at('Ragusa', 'Q1722', 'c61-p08'),
      ...at('Tzetzes', 'Q530515', 'c61-n22'),
      ...at('Eustathius', 'Q453465', 'c61-n26'),
      ...at('Raumer', 'Q70855', 'c61-n38'),
      ...at('Huet', 'Q568497', 'c61-n85'),
      ...at('Metamorphoses', 'Q184742', 'c61-n85'),
      ...at('Andalusia', 'Q123559', 'c61-p86'),
      ...at('Forster', 'Q60082641', 'c61-n93'),
      ...at('Assises', 'Q2867198', 'c61-n100'),
      ...at('Glaber', 'Q708539', 'c61-n103'),
      ...at('Charles Martel', 'Q3301', 'c61-n103'),
      ...at('Saragossa', 'Q10305', 'c62-p55'),
      ...at('Hallam', 'Q1234977', 'c62-n58'),
      ...at('Gesner', 'Q574402', 'c63-n35'),
      ...at('Maracci', 'Q780362', 'c63-n58'),
      ...at('Hase', 'Q70329', 'c63-n74'),
      ...at('Adam', 'Q70899', 'c64-n14'),
      ...at('Selinga', 'Q75745', 'c64-p57'),
      ...at('Chersonesus', 'Q3774282', 'c64-p86'),
      ...at('Tauris', 'Q80053', 'c65-p41'),
      ...at('Sale', 'Q5544232', 'c65-n45'),
      ...at('Moawiyah', 'Q181154', 'c65-p49'),
      ...at('Yezid', 'Q217442', 'c65-p49'),
      ...at('Pisidia', 'Q621805', 'c65-p65'),
      ...at('Eutychius', 'Q1378989', 'c65-n80'),
      ...at('Nadir Shah', 'Q192868', 'c65-n96'),
      ...at('Watson', 'Q7329838', 'c65-n127'),
      ...at('Reimar', 'Q706888', 'c66-n35'),
      ...at('Escurial', 'Q28471', 'c66-n39'),
      ...at('Theophylact', 'Q313504', 'c66-n39'),
      ...at('Commachio', 'Q95097', 'c66-n67'),
      ...at('Meursius', 'Q547901', 'c66-n94'),
      ...at('Rossano', 'Q53952', 'c66-n104'),
      ...at('Politian', 'Q250414', 'c66-p133'),
      ...at('Bentley', 'Q712899', 'c66-p133'),
      ...at('Greek Anthology', 'Q8934183', 'c66-n137'),
      ...at('Mattaire', 'Q1478736', 'c66-n140'),
      ...at('Sophia', 'Q472', 'c67-p30'),
      ...at('Narses', 'Q294781', 'c67-n50'),
      ...at('Heraclea', 'Q302511', 'c68-p21'),
      ...at('Baron de Tott', 'Q2619069', 'c68-n38'),
      ...at('Scipio', 'Q2307', 'c68-n115'),
      ...at('Leo Diaconus', 'Q362589', 'c68-n144'),
      ...at('Corippus', 'Q266239', 'c68-n144'),
      ...at('Urban II', 'Q30578', 'c69-n07'),
      ...at('Paulician', 'Q334727', 'c69-p24'),
      ...at('Paulicians', 'Q334727', 'c69-n25'),
      ...at('Charles the Bald', 'Q71231', 'c69-n30'),
      ...at('Otho III', 'Q151090', 'c69-n41'),
      ...at('Milvian bridge', 'Q1127325', 'c69-p65'),
      ...at('Albano', 'Q191115', 'c69-p76'),
      ...at('Valesii', 'Q2825298', 'c69-n100'),
      ...at('Anacletus', 'Q314025', 'c69-p110'),
      ...at('Lothaire I', 'Q150735', 'c69-n112'),
      ...at('Tasso', 'Q168962', 'c70-p01'),
      ...at('Statius', 'Q243203', 'c70-n11'),
      ...at('Ernesti', 'Q72076', 'c70-n29'),
      ...at('Aventine', 'Q194103', 'c70-p32'),
      ...at('Holy See', 'Q159583', 'c70-p80'),
      ...at('Bari', 'Q3519', 'c70-p89'),
      ...at('Tarquin', 'Q193047', 'c70-n97'),
      ...at('Tribonian', 'Q310628', 'c70-n113'),
      ...at('Constans', 'Q41613', 'c71-p36'),
      ...at('Totila', 'Q159707', 'c71-p27'),
      ...at('Liber Pontificalis', 'Q309061', 'c71-n34'),
      ...at('Burgundy', 'Q4712', 'c59-p37'),
      ...at('Benedictine', 'Q131132', 'c59-n38', 'c64-p57', 'c71-n43', 'c71-n94'),
      ...at('Sanut', 'Q1898561', 'c61-n54', 'c61-n65'),
      ...at('Nice', 'Q739037', 'c66-p64', 'c66-p74#2'),
      ...at('Hegira', 'Q131482', 'c65-n80', 'c67-p18'),
      ...at('Jeremiah', 'Q158825', 'c68-n97'),
      ...at('Pandects', 'Q838526', 'c69-p37'),
      ...at('Pius', 'Q101437', 'c67-p49', 'c68-p139'),
      // Second pass (December 2026): the names another volume links and this one left because they stood once, after D’ or at
      // the head of a note; and the events by their whole phrase ("battle of Hastings"), the cast feeding those the lake does
      // not hold ("placed", "event").
      'Bernard Thesaurarius': 'Q108306726', 'Bernard Thesaur': 'Q108306726', 'Babylonish captivity': 'Q175447', // fed by volume V’s cast
      ...at('jubilees', 'Q838794', 'c70-p95'), // those of 1390 and 1400
      'Protestants': 'Q23540', 'Protestant': 'Q23540', 'Adriatic Gulf': 'Q13924', 'Templars': 'Q41300', 'Georgia': 'Q154667',
      'Macedonian hero': 'Q8409', 'Basil the Macedonian': 'Q41592', 'house of Ducas': 'Q36148', 'Nocera': 'Q51933', 'Robert of Geneva': 'Q320371', 'Robert Guiscard': 'Q203792',
      'Eginhart': 'Q154526', 'Flavian amphitheatre': 'Q10285', 'Urban VIII': 'Q131579', 'Nolli': 'Q2525097', 'Circus Agonalis': 'Q463400',
      'circus Agonalis': 'Q463400', 'Société de Jesus': 'Q36380', 'Teutonic order': 'Q48189', 'Oliver Cromwell': 'Q44279', 'Bernier': 'Q375438',
      'Lorenzo de Medici': 'Q177854', 'Lorenzo of Medicis': 'Q177854', 'Livonia': 'Q183464', 'Sybilla': 'Q234782', 'Evander': 'Q837699',
      'Keraites': 'Q1116691', 'Major Rennel': 'Q965945', 'Hercynian forest': 'Q699675', 'Mount Sipylus': 'Q532698', 'Rialto': 'Q1190585',
      'Ripaille': 'Q964638', 'Freher': 'Q108664', 'Père Joubert': 'Q21013638', 'John Argyropulus': 'Q26648', 'George Gemistus Pletho': 'Q220313',
      'Philippe de Comines': 'Q437423', 'Philip de Comines': 'Q437423', 'Francisco de Moncada': 'Q2270219', 'Theodosius Zygomalas': 'Q331240',
      'Simon Grynæus': 'Q87636', 'Robert Creyghton': 'Q7343189', 'Giovanni Sagredo': 'Q3107337', 'Paul Petroni': 'Q41617453',
      'Peter Antonius': 'Q41569173', 'Thomas Walsingham': 'Q3525652', 'William of Nogaret': 'Q726980', 'Cardinal Albornoz': 'Q709181',
      'Castriots': 'Q1290080', 'St. Maria of Araceli': 'Q318660', 'sepulchre of Cæcilia Metella': 'Q1540920', 'Rimius': 'Q55874936',
      'first crusade': 'Q51649', 'second crusade': 'Q51654', 'third crusade': 'Q51655', 'third crusades': 'Q51655', 'fourth crusade': 'Q51656',
      'fifth crusade': 'Q51659', 'vth crusade': 'Q51659', 'sixth crusades': 'Q51661', 'crusade of Frederic II': 'Q51660',
      'crusade of Louis the Seventh': 'Q51654', 'last crusade of St. Louis': 'Q243684', 'seventh and last of the crusades': 'Q243684',
      'crusade against the Albigeois': 'Q51657', 'Hungarian crusade': 'Q14366850', 'first conquest of Nice': 'Q642117', 'loss of Nice': 'Q642117',
      'first conquest of Jerusalem': 'Q456993', 'council of Clermont': 'Q49964', 'parliament of Vezelay': 'Q65120859', 'siege of Damascus': 'Q382967',
      'siege of Acre': 'Q815116', 'conquest of Acre': 'Q815116', 'surrender of Acre': 'Q815116', 'loss of Edessa': 'Q2083368',
      'battle of Babain': 'Q4872816', 'battle of Tiberias': 'Q233568', 'battle of Hittin': 'Q233568', 'siege of Tiberias': 'Q18008339',
      'general council of the Lateran': 'Q243702', 'council of Placentia': 'Q1999788', 'loss of Damietta': 'Q742693', 'siege of Damietta': 'Q742693',
      'loss of Antioch': 'Q815112', 'conquest of Tyre': 'Q51933216', 'schism of the Greeks': 'Q51648', 'Greek schism': 'Q51648',
      'conquest of Zara': 'Q604739', 'siege of Zara': 'Q604739', 'first siege and conquest of Constantinople': 'Q767844',
      'second siege of Constantinople': 'Q1750892', 'second siege and conquest of Constantinople': 'Q1750892',
      'pillage of Constantinople': 'Q1750892', 'sack of Constantinople': 'Q1750892', 'capture of Constantinople': 'Q1750892',
      'last conquest of Constantinople': 'Q160077', 'recovery of Constantinople': 'Q1400402', 'fall of Constantinople': 'Q160077',
      'first siege of the Arabs': 'Q399482', 'conquest of Thessalonica': 'Q2426040', 'field of Rusium': 'Q3544435',
      'revolt of the Bulgarians and Walachians': 'Q196176', 'battle of Benevento': 'Q283062', 'Sicilian Vespers': 'Q207327',
      'peace of Sicily': 'Q661425', 'Spanish victory of the Black Prince': 'Q1631158', 'field of Poitiers': 'Q201692', 'siege of Pekin': 'Q954923',
      'conquest of Japan': 'Q208156', 'siege of Siengyangfou': 'Q1205096', 'conquest of Bagdad': 'Q369560', 'battle of Lignitz': 'Q159512',
      'invasion of Hungary': 'Q23929646', 'great invasion of Europe': 'Q852171', 'conquest of Prusa': 'Q1099263', 'loss of Prusa': 'Q1099263',
      'battle of Cossova': 'Q179288', 'plain of Cossova': 'Q698706', 'battle of Nicopolis': 'Q212220', 'field of Azincour': 'Q188495',
      'battle of Angora': 'Q209387', 'conquest of Moultan': 'Q123739063', 'invasion of India': 'Q12910863', 'battle of Salankanen': 'Q690481',
      'siege of Vienna': 'Q200855', 'great schism of the West': 'Q26189', 'peace of Bretigny': 'Q1334924', 'wars of France and England': 'Q12551',
      'council of Pisa': 'Q1349804', 'council of Basil': 'Q694141', 'council of Constance': 'Q154001', 'synod of Constance': 'Q154001',
      'council of Florence': 'Q321032', 'synod of Florence': 'Q321032', 'synod of Ferrara': 'Q321032', 'synods of Ferrara and Florence': 'Q321032',
      'second council of Nice': 'Q187201', 'council of Chalcedon': 'Q170531', 'siege of Nuys': 'Q506846', 'field of Varna': 'Q32832',
      'field of Warna': 'Q32832', 'battle of Warna': 'Q32832', 'defeat of Warna': 'Q32832', 'rebellion of Scanderbeg': 'Q61116375',
      'victory of Actium': 'Q160387', 'battle of Actium': 'Q160387', 'siege of Rhodes': 'Q767935', 'sack of Carthage': 'Q815160',
      'conquest of Trebizond': 'Q9366875', 'surrender of Trebizond': 'Q9366875', 'conquest of the Morea': 'Q122842001',
      'council of Mantua': 'Q3686242', 'siege and sack of Otranto': 'Q695198', 'battle of Tusculum': 'Q1138687', 'fields of Thrasymene': 'Q207250',
      'victory of Lepanto': 'Q165425', 'captivity of Boniface': 'Q2031421', 'first Punic war': 'Q6286',
      'expedition of Charles the Eighth': 'Q1355145', 'invasion of Robert the Norman': 'Q2259892',
      // the country and its mountains, at no date of one of its kingdoms, as in volumes IV and V
      ...untag('Medailles', 'Novus Orbis'), // words of titles, whose authors are linked beside them
      ...at('Armenia', 'Q211263', 'c59-p63', 'c65-p56', 'c65-p91', 'c69-n25'),
      // the kingdom of Cilicia, whose king went to the court of the Moguls
      ...at('Armenia', 'Q335088', 'c64-p57'),
      // the Byzantine theme
      ...at('Lombardy', 'Q914498', 'c61-n04'),
      // the Poland of Gibbon’s time, to which Lemberg belonged
      ...at('Poland', 'Q172107', 'c67-n10'),
      ...at('Bavaria', 'Q47261', 'c59-p13'),
      ...at('Dacia', 'Q173082', 'c60-n29'),
      // the empire of Charlemagne, not that of Honorius
      ...at('Western empire', 'Q31929', 'c71-p36', 'c71-p95'),
      ...at('Macedonian', 'Q8409', 'c64-p63'),
      ...at('Ducas', 'Q36148', 'c60-n99#1'),
      ...at('Bacon', 'Q171677', 'c61-n88#2'),
      ...at('Daniel', 'Q3093719', 'c64-n106'),
      ...at('Ionian', 'Q620874', 'c65-p105'),
      // the cardinal, legate at the last siege
      ...at('Isidor', 'Q707663', 'c68-n42'),
      ...at('Pope Adrian', 'Q103292', 'c71-n39'),
      ...at('Gravina', 'Q727363', 'c71-n46'),
      ...at('Judas', 'Q81018', 'c71-n73'),
      ...at('Maximus', 'Q207808', 'c71-p07'),
      ...at('Agonalis', 'Q463400', 'c71-p07'),
      // the house of Zenghi; the title itself (c59-p48) stays untagged
      ...at('Atabeks', 'Q189545', 'c59-p63#1', 'c59-p63#2', 'c59-n51#1', 'c61-p97'),
      ...at('Cromwell', 'Q44279', 'c70-n40#2', 'c70-p115'),
      ...at('Lorenzo', 'Q177854', 'c66-p133'),
      ...at('Larcher', 'Q3383111', 'c65-n107', 'c66-n29'),
      ...at('Rennel', 'Q965945', 'c65-n40'),
      ...at('Sipylus', 'Q532698', 'c62-n12'),
      ...at('Argyropulus', 'Q26648', 'c66-n126'),
      ...at('Gemistus Pletho', 'Q220313', 'c66-n142'),
      ...at('Comines', 'Q437423', 'c67-n58'),
      ...at('Moncada', 'Q2270219', 'c62-n66'),
      ...at('Theodosius Zygomala', 'Q331240', 'c68-n17'),
      ...at('Grynæus', 'Q87636', 'c64-n22'),
      ...at('Creyghton', 'Q7343189', 'c66-n59', 'c66-n62'),
      ...at('John Sagredo', 'Q3107337', 'c68-n143'),
      ...at('Sagredo', 'Q3107337', 'c68-n143#2'),
      ...at('Petroni', 'Q41617453', 'c70-n132'),
      ...at('Walsingham', 'Q3525652', 'c66-n24'),
      ...at('Nogaret', 'Q726980', 'c69-p92#2'),
      ...at('Giles Albornoz', 'Q709181', 'c70-n75'),
      ...at('Albornoz', 'Q709181', 'c70-p74#2'),
      ...at('Araceli', 'Q318660', 'c69-n45'),
      ...at('sepulchre of Metella', 'Q1540920', 'c71-p50'),
      // the holy year of the Roman church, not the jubilee of Moses
      ...at('jubilee', 'Q838794', 'c66-p19', 'c69-p103', 'c70-p71'),
      // the fourth, under Innocent III
      ...at('council of the Lateran', 'Q719992', 'c59-p107#1', 'c59-p107#2'),
      ...at('first synod of Placentia', 'Q1999788', 'c59-p107'),
      // 869
      ...at('synod of Constantinople', 'Q732816', 'c60-n14'),
      // 1351, for Palamas
      ...at('synod of Constantinople', 'Q1076411', 'c63-n53'),
      ...at('schism of Constantinople', 'Q51648', 'c60-p01'),
      // 1204
      ...at('conquest of Constantinople', 'Q1750892', 'c61-p01', 'c61-p08'),
      // the first pass's links, kept: the run's name of one place no longer carries them
      ...at('Crete', 'Q34374', 'c61-p08#1', 'c61-p08#2'),
      ...at('Frederic II', 'Q130221', 'c61-n55'),
      // 1204
      ...at('taking of Constantinople', 'Q1750892', 'c60-n131', 'c62-n02', 'c68-p126'),
      // 1453
      ...at('taking of Constantinople', 'Q160077', 'c64-n91', 'c66-n127', 'c67-n69', 'c68-n123'),
      // 1261, by the Latins
      ...at('loss of Constantinople', 'Q1400402', 'c61-p76', 'c61-n81', 'c62-p01'),
      // 1422
      ...at('siege of Constantinople', 'Q700886', 'c65-p109', 'c65-n113', 'c65-p126', 'c65-n129', 'c66-p36'),
      ...at('first siege of Constantinople', 'Q700886', 'c67-p14'),
      // 1453
     
      ...at('siege of Constantinople', 'Q160077', 'c68-p01', 'c68-p16', 'c68-n17#1', 'c68-n17#2', 'c68-p21', 'c68-p39', 'c68-n57', 'c68-p59', 'c68-p78', 'c68-n90'),
      // 1453
      ...at('loss of Constantinople', 'Q160077', 'c68-p89'),
      // 1245
      ...at('council of Lyons', 'Q831522', 'c60-n116'),
      ...at('general council of Lyons', 'Q831522', 'c61-p60'),
      ...at('general council of Lyons', 'Q10951', 'c62-p40'),
      // 1274
      ...at('council of Lyons', 'Q10951', 'c62-n43', 'c62-n44'),
      ...at('siege and massacre at Thessalonica', 'Q2426040', 'c67-n15'),
      ...at('conquest of Russia', 'Q1134220', 'c64-n21', 'c64-p47'),
      ...at('loss of Pekin', 'Q954923', 'c64-p35'),
      ...at('schism of the West', 'Q26189', 'c65-p105'),
      ...at('great schism', 'Q26189', 'c66-p19'),
      // the council, in a phrase that joins it to Constance
      ...at('Pisa', 'Q1349804', 'c66-p44', 'c66-n47', 'c70-n100'),
      ...at('Ferrara', 'Q321032', 'c66-n92'),
      ...at('Florence', 'Q321032', 'c66-n92'),
      ...at('revolt of Scanderbeg', 'Q61116375', 'c67-p14'),
      ...at('Turkish invasion of the kingdom of Naples', 'Q695198', 'c68-n143'),
      ...at('battles of Tusculum', 'Q1138687', 'c69-p76'),
      // those of 1494 and after; the older ones stay untagged
      ...at('wars of Italy', 'Q273348', 'c67-n58', 'c68-n61'),
      // the siege of 1203 or of 1204, which the sentence does not say
      ...at('siege of Constantinople', null, 'c61-p40'),
    },
  }),
  {
    slug: 'on-war',
    title: 'On War',
    author: { name: 'Carl von Clausewitz', qid: 'Q76430', born: 1780, died: 1831 },
    translator: { name: 'J. J. Graham', died: 1883 },
    // Others whose words this edition carries: the author's widow, who published the work and prefaced it, and the
    // editor of the revised translation, whose introduction opens it and whose notes run through it. (The notes signed
    // "TR." are Graham's.)
    editors: [
      { name: 'Marie von Clausewitz', died: 1836, role: 'preface to the first edition (1832)' },
      { name: 'F. N. Maude', died: 1933, role: 'editor: introduction and notes to the revised edition (1908)' },
    ],
    // The work: written from 1816 to 1830 and left unrevised at the author's death; published by his widow, 1832–34.
    // Its era is the wars of the French Revolution and of Napoleon, which the book keeps returning to.
    work: { qid: 'Q1981770', written: 1830, published: 1832 },
    era: [1792, 1815],
    // The edition: Colonel J. J. Graham's translation (London: N. Trübner, 1873, from the third German edition) as revised
    // by Colonel F. N. Maude (London: Kegan Paul, Trench, Trübner, 1908): Project Gutenberg eBook #1946, whose header
    // names Graham ("Translator: J. J. Graham"; its catalogue, author 4650, is Wikidata's James John Graham, Q29584485,
    // 1808–1883). Its title page says "1874 was 1st edition of this translation. 1909 was the London reprinting."
    gutenberg: 1946,
    published: 1908,
    edition: 'J. J. Graham’s translation as revised by F. N. Maude',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Carl von Clausewitz died on 16 November 1831 and his widow Marie, whose preface opens the first edition, on 28 January 1836; '
        + 'the translator Colonel J. J. Graham died in 1883 and the editor Colonel F. N. Maude, whose introduction and notes this revised '
        + 'edition adds, in 1933, so the last UK term (life plus 70 years, CDPA s.12) ended on 31 December 2003. Graham’s translation was '
        + 'first published in 1873 (London: N. Trübner; the Gutenberg file says 1874) and Maude’s revision of it in 1908 (London: Kegan '
        + 'Paul, Trench, Trübner; the file calls its source the London reprinting of 1909), and every work published before 1931 is in the '
        + 'public domain in the United States. Graham’s dates are those of Wikidata’s James John Graham (Q29584485, 1808–1883), whom the '
        + 'Gutenberg catalogue names as the translator. The Project Gutenberg licence allows the text to be used freely once its header, '
        + 'footer and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-10-31',
    },
    // Five pieces before Book I, each a chapter of its own (0–4): Maude's introduction, Marie von Clausewitz's
    // preface, the author's notice of 1827 and his own introduction, and Graham's memoir of him. Then eight books of
    // chapters numbered within each (n = book × 100 + chapter), headings flush left with the title on the line
    // ("BOOK I. ON THE NATURE OF WAR", "CHAPTER III. The Genius for War", a long title running on to the next line).
    // The text starts at the second "INTRODUCTION" (the contents list has the first). Fixes: the file numbers Book
    // VI's Chapter XXII "XX" (its contents, and the order, have XXII); Books VII and VIII are headed "SKETCHES FOR BOOK
    // VII …", which the heading keeps as "(sketches)". Chapter titles stay as Graham capitalised them (War, Defence);
    // chapters XX of Book VI and III and VI of Book VIII are in two sections, A and B, the B's heading a paragraph.
    // The notes are Maude's and Graham's, "(*)" in the text and "(*) …" after it ("(**)" for a second), two of them on
    // a chapter's title (IV.IX, VII.XXII), so they come first. The Bhagavad Gita that Maude quotes keeps its lines.
    layout: {
      start: { line: /^INTRODUCTION$/, nth: 2 },
      fix: [
        ['CHAPTER XX. The Cordon', 'CHAPTER XXII. The Cordon'],
        ['SKETCHES FOR BOOK VII THE ATTACK', 'BOOK VII. THE ATTACK (SKETCHES)'],
        ['SKETCHES FOR BOOK VIII PLAN OF WAR', 'BOOK VIII. PLAN OF WAR (SKETCHES)'],
        // Four titles broken over two lines lose the dash the contents list gives them.
        ['More Precisely Defined\nOverthrow of the Enemy', 'More Precisely Defined—Overthrow of the Enemy'],
        ['More Precisely Defined (_continued_) Limited\nObject', 'More Precisely Defined (_continued_)—Limited Object'],
        ['(_continued_) Successive\nResistance.', '(_continued_)—Successive Resistance.'],
        ['(_continued_) When no Decision\nis Sought for.', '(_continued_)—When no Decision is Sought for.'],
        // The chapters in two sections take the second's title too, as the contents list has both ("B. War as an
        // Instrument of Policy" is one to find); the B heading stays where it is in the text.
        ['CHAPTER XX. A. Defence of Swamps', 'CHAPTER XX. A. Defence of Swamps.—B. Inundations'],
        ['CHAPTER III. A. Interdependence of the Parts in War', 'CHAPTER III. A. Interdependence of the Parts in War.—B. On the Magnitude of the Object of the War, and the Efforts to be Made'],
        ['CHAPTER VI. A. Influence of the Political Object on the Military Object', 'CHAPTER VI. A. Influence of the Political Object on the Military Object.—B. War as an Instrument of Policy'],
      ],
      sections: [
        { heading: /^INTRODUCTION$/, n: 0, title: 'Introduction' },
        { heading: /^PREFACE TO THE FIRST EDITION$/, n: 1, title: 'Preface to the first edition' },
        { heading: /^NOTICE$/, n: 2, title: 'Notice' },
        { heading: /^THE INTRODUCTION OF THE AUTHOR$/, n: 3, title: 'The introduction of the author' },
        { heading: /^BRIEF MEMOIR OF GENERAL CLAUSEWITZ$/, n: 4, title: 'Brief memoir of General Clausewitz' },
      ],
      part: { heading: /^BOOK ([IVX]+)\.?\s+(.+)$/, label: 'Book', title: 'line', count: 8 },
      chapter: { heading: /^CHAPTER ([IVXL]+)\.\s+(.+)$/, title: 'line', within: true, count: 125 },
      notes: 'star',
      keep: [/^This Life within all living things/],
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      // Events named by the whole phrase (16 December 2026)
      ...at('siege of Mantua', 'Q815175', 'c205-p35', 'c205-p37'),
      ...at('fall of Mantua', 'Q815175', 'c205-p50'),
      ...at('taking of Paris', 'Q780921', 'c301-p35'),
      ...at('siege of Prague', 'Q7510328', 'c413-p08'),
      ...at('battles at Fleurus', 'Q1612417', 'c506-p03'),
      ...at('siege of Olmütz', 'Q508088', 'c511-p15', 'c624-p05', 'c717-p15', 'c718-p04'),
      ...at('siege of Schwednitz', 'Q815230', 'c617-p09'),
      ...at('capture of Schwednitz', 'Q138417119', 'c630-p22'),
      ...at('battle of Züllichau', 'Q473706', 'c628-p54'),
      ...untag(...LATER_STATES),
      // Clausewitz's Europe of 1792–1830: Prussia is the kingdom (1701), Hungary the Habsburg kingdom, Turkey the
      // Ottoman Empire, the "German Empire" whose army fought in 1792 the Holy Roman Empire; Great Britain the United
      // Kingdom of 1801. His France (the Republic and Napoleon's empire), Italy (the Army of Italy, 1796), Germany and
      // England have no entry of their time in the lake, so they are left untagged.
      Prussia: 'Q27306', Hungary: 'Q171150', Turkey: 'Q12560', 'German Empire': 'Q12548', 'Great Britain': 'Q174193',
      // Austria is the Austrian Empire of 1804 (the lake's, and Clausewitz's when he wrote); Holland, the campaigns of
      // 1672 to 1795, the Dutch Republic.
      Austria: 'Q131964', Holland: 'Q170072',
      ...untag('England'),
      // Graham's "States" are states, not the United States; "King’s" is no college; Marshal Luxembourg is not the
      // grand duchy; a Bologna phial is not the city; the North German Confederation of a plan of 1830 is not 1867's.
      ...untag('States', 'King\'s', 'Unity', 'Republic', 'Luxembourg', 'Bologna', 'North German Confederation'),
      // Russia, of 1812 and of the Emperor Alexander (and Maude's of 1887), is the Russian Empire, not the federation
      // the lake now has under the bare word. Switzerland is the country of 1799, 1814 and the plan of 1830, after the
      // Old Confederacy (to 1798) and before the federal state of 1848, neither of which it is: the lake has nothing
      // between, so the word is left untagged. (Clausewitz's Poland, partitioned "for a hundred years" talked of, is
      // the Commonwealth the lake gives it.)
      Russia: 'Q34266',
      Switzerland: null,
      // The "German Confederation" that Austria tows "like a small vessel behind her" after Charles V's abdication
      // (Book VIII, chapter III, from Louis XI to Louis XIV) is Graham's word for the Empire of the sixteenth and
      // seventeenth centuries, the Holy Roman Empire, not the Confederation of 1815.
      'German Confederation': 'Q12548',
      // The Vendeans' "Revolutionary War" is France's, the French Revolutionary Wars, not the American war whose
      // Wikidata alias the bare words are (the re-tag after VM's canon list, 25 November 2026).
      'Revolutionary War': 'Q207318',
      // Bare "Borodino" (twelve times: c404-p34, c412-p16 three times, c603-p20, c612-p18, c625-p21 twice, c625-p46,
      // c625-p47 twice, c629-p03) and "battle of Borodino" (c503-p05, c512-p13, c625-p47) name the battle of 1812, and
      // the battle falls in the book's era (the small points of 4 December 2026, C17). Once (c625-p21, "Borodino is
      // ninety miles from the frontier") it is the place, a distance on the map, which the lake holds no entry for: left
      // untagged (the second readers of 5 December 2026).
      Borodino: 'Q184320', 'battle of Borodino': 'Q184320', ...untag('Borodino is ninety miles'),
      // The re-tag of 4 December 2026: "at liberty in their movements" (LIBERTY_IDIOMS), "the liberty of choice" and
      // "liberty of action" are a general's room to act, not political liberty; the "natural law of the mind", "of the
      // element" and "of the combat" are laws of nature, not the philosophy of law that is the lake's natural law; a
      // victory's "sphere of influence" (c627-p06) is its reach, not the international-relations concept; Prince
      // Augustus of Prussia (c04-p01) is not the Roman emperor.
      ...untag(...LIBERTY_IDIOMS, 'liberty of choice', 'liberty of action', 'natural law', 'sphere of influence', 'Prince Augustus'),
      // The cast of 10 December 2026 (step 7, BI-18). Its book-only names (the cast file's "local" overrides: surnames
      // and places other books give other men, and battles named by their places), given back to their entities here.
      Daun: 'Q93365', York: 'Q65432', Luxemburg: 'Q357136', Schwartzenburg: 'Q163755', Schwarzenberg: 'Q163755',
      Laudon: 'Q440276', Eugene: 'Q152428', Scharnhorst: 'Q170340', Bulow: 'Q63023', Hohenlohe: 'Q696782',
      'Prince Charles': 'Q158232', Archduke: 'Q84201', 'Crown Prince': 'Q57180', 'Russian Emperor': 'Q15193',
      'Emperor Francis': 'Q130834', Barclay: 'Q157632', Moreau: 'Q333806', Villars: 'Q158654', Bagration: 'Q239260',
      Fink: 'Q72350', 'Fouqué': 'Q554431', Marlborough: 'Q153803', Massena: 'Q242609', Murat: 'Q151173',
      Bassano: 'Q1277480', Beaulieu: 'Q563424', Bellegarde: 'Q698430', Carnot: 'Q310767', Choiseul: 'Q289149',
      Lichtenberg: 'Q57554', Mela: 'Q112009', Melas: 'Q112009', Montalembert: 'Q1093666', Mortier: 'Q273883', Ney: 'Q40756',
      'Ségur': 'Q2087497', Vaudancourt: 'Q706624', Wedel: 'Q72388', Wrede: 'Q64759', Wittgenstein: 'Q432580',
      Tempelhof: 'Q105781', Templehof: 'Q105781', Moltke: 'Q44205', Lloyd: 'Q1606988', Mack: 'Q93489',
      Massenbach: 'Q84477', Jerome: 'Q151087', Schwerin: 'Q70874', 'Prince Louis': 'Q555336', Brunswick: 'Q58773',
      Dohna: 'Q1085211', Pahlen: 'Q481283', Puysegur: 'Q794545', Cesar: 'Q1048', Elector: 'Q152727',
      Fabius: 'Q274545', Hanau: 'Q543994', Eylau: 'Q331347', Narva: 'Q155726', Ratisbon: 'Q337960',
      Ratisbonne: 'Q337960', Ulm: 'Q159072', Hochkirch: 'Q695925', Soor: 'Q695314', Sohr: 'Q695314',
      Wagram: 'Q467777', Brienne: 'Q763551', Friedland: 'Q241108', Kollin: 'Q127299', Ligny: 'Q855429',
      Maxen: 'Q699758', Rosbach: 'Q573972', Montereau: 'Q976655', Montmirail: 'Q745543', Arcis: 'Q776552',
      Blenheim: 'Q154635', 'Champ-Aubert': 'Q642517', Freiberg: 'Q677892', Goehrde: 'Q541647',
      'Gross Beeren': 'Q339052', Hohenlinden: 'Q705813', Kesselsdorf: 'Q695325', Kesseldorf: 'Q695325',
      Kealteldorf: 'Q695325', Leoben: 'Q1346429', Liegnitz: 'Q701139', Leignitz: 'Q701139', Lodi: 'Q900945',
      Maltsch: 'Q4870989', Marathon: 'Q31900', Mergentheim: 'Q913821', Mariendal: 'Q913821', Minden: 'Q683044',
      Montenotte: 'Q974166', Neerwinden: 'Q1767332', Stienkirk: 'Q1636652',
      Neresheim: 'Q1217073', Rivoli: 'Q1069936', Tarutino: 'Q1083718', Tauroggen: 'Q1736806', Valmy: 'Q4411',
      Wartenburg: 'Q1099951', Wavre: 'Q920107', Leuthen: 'Q313435', Katzbach: 'Q1085401', Katsbach: 'Q1085401',
      Dennewitz: 'Q647827', Kunersdorf: 'Q170400', Czaslau: 'Q688504', 'Dürrenstein': 'Q699665', Lowositz: 'Q694478',
      'Malo Jaroslewetz': 'Q598090', Marengo: 'Q273011', Aspern: 'Q541626', Kulm: 'Q48253', Hennersdorf: 'Q657406',
      'Katholisch Hennersdorf': 'Q657406', Torgau: 'Q688802', Bautzen: 'Q170265', Laon: 'Q426026',
      Gorschen: 'Q329534', Lutzen: 'Q329534', 'Gross-gorschen': 'Q329534', 'Grosz Gorchen': 'Q329534',
      Landshut: 'Q219110', Directory: 'Q219817', 'Condé': 'Q310837', 'Prince Henry': 'Q50993',
      // and the names the cast keeps the book's by itself (one-word names Wikidata has a given-name item of):
      Wilna: 'Q216', Newton: 'Q935', Bernadotte: 'Q52927', Thielman: 'Q70858', Benedek: 'Q78563', Elster: 'Q44729',
      Wladimir: 'Q2684', Ziethen: 'Q67913', 'General Von Clausewitz': 'Q76430',
      Coblentz: 'Q3104', // the memoir's "in the year 1816, at Coblentz": Koblenz, the cast's Coblenz
      // The one idea of the book's own the Master Index has an entry for: strategy, "the theory of the use of combats
      // for the object of the War" (Book II, chapter 1), which the lake holds as military strategy without the bare word.
      strategy: 'Q219087', Strategy: 'Q219087', STRATEGY: 'Q219087',
      // Names the lake gives other men, which here are the sentence's: "Frederick", "Frederick II." and "Frederick the
      // Second" are Frederick the Great (not the emperor of 1194–1250 the lake gives "Frederick II"); "Alexander" is
      // Alexander the Great ("could not be an Alexander") and the "Emperor Alexander" Alexander I, as is the "firmness
      // of Alexander" of 1812 (c205-p66), which is left untagged, as is the bare "Charles" of "After Charles’s
      // abdication" (Charles V: a decision for the bare word would take the "Charles" of the Archduke's and Prince
      // Charles's names from the cast); "Duke Charles of Lorraine" is Prince Charles Alexander, "Alexander Farnese"
      // the Duke of Parma, the "Louis" of "Turenne and Louis in person" Louis XIV; Maude's "Darwin" Charles Darwin and
      // his "Great Emperor" and Clausewitz's "Conqueror of the World" Napoleon; the Prince of Orange of 1672 William
      // III; the Crown Prince of Sweden Bernadotte; the Prince Eugene of c313-p14 Eugen of Württemberg (1788–1857).
      Frederick: 'Q33550', 'Frederick II': 'Q33550', 'Frederick the Second': 'Q33550',
      Alexander: 'Q8409', 'Emperor Alexander': 'Q15193', ...untag('firmness of Alexander'),
      'Duke Charles': 'Q158232', Louis: 'Q7742', Darwin: 'Q1035', 'Alexander Farnese': 'Q312903',
      'Great Emperor': 'Q517', 'Conqueror of the World': 'Q517', 'Prince of Orange': 'Q129987',
      'Crown Prince of Sweden': 'Q52927', 'Prince Eugene of Wurtemberg': 'Q706514',
      // The lake's bare entries that this book's names do not mean: Brunswick is always the Duke (seven times: 1787,
      // 1792, 1806), never the city; Ulm the battle and capitulation of 1805 three times in four (c611-p11 is the
      // city, in a list of towns); "Prince Henry" Frederick's brother Henry of Prussia (1726–1802), not Henry Frederick,
      // Prince of Wales. Leaving the lake's city, city and prince out of this book lets the cast see the names.
      Q2773: null, Q3012: null, Q82631: null,
      // The "Maine" of "the army of Wrede to the Maine" and "Frankfort on the Maine" is the river Main, not the French
      // province the lake gives the word (left out of this book).
      Q732738: null, Maine: 'Q1670',
      // "Henry IV. (of France)" (c103-p70) and "Under Henry IV." (c803-p39) are Henry IV of France, whose Wikidata
      // alias the bare words are, as they are England's Henry IV's: fed, the words would be both kings' in every book,
      // so they are left untagged here. "the Princess William" (Marianne of Hesse-Homburg, wife of Prince William of
      // Prussia) is not William III; Maude's "the ethics of the struggle" is not the discipline.
      ...untag('Henry IV', 'Princess William', 'ethics'),
      // Battles named by their places: Jena is the battle of 1806 ten times in twelve, the town where "near Jena"
      // (twice); Auerstadt the same battle; Leipsic the battle of 1813 ten times in fourteen (three times the town,
      // once the campaign, the German campaign of 1813: "the Leipsic Campaign"); Belle-Alliance, Waterloo.
      Jena: 'Q154426', ...untag('near Jena'), Auerstadt: 'Q154426', Leipsic: 'Q151005', 'Leipsic Campaign': 'Q814235',
      'Belle-Alliance': 'Q48314', 'Belle Alliance': 'Q48314', 'La Belle Alliance': 'Q48314', 'La Belle-Alliance': 'Q48314',
      // Wars: "the first Silesian War" is the war of 1740–1742, "the Silesian wars" all three; "the second Punic War",
      // the wars of the Austrian and the Spanish Succession; the French "Revolutionary Wars".
      'first Silesian War': 'Q559181', 'first Silesian war': 'Q559181', 'Silesian wars': 'Q699849', 'second Punic War': 'Q6271',
      'Austrian Succession': 'Q32929', 'Spanish Succession': 'Q150701', 'War of the Spanish': 'Q150701', 'Revolutionary Wars': 'Q207318',
      // Places the lake has under other names: Brandenburg is the Margraviate ("the Mark"), Nuremburg Nuremberg.
      Brandenburg: 'Q148499', Nuremburg: 'Q2090',
      // "Memel", where "the Campaign of 1812 terminate[s]", is the town (Klaipėda); Wikidata gives the river (the
      // Neman, the book's "Niemen") the same alias.
      Memel: 'Q776965',
      // The Condé who is a town (c809-p102, "Condé and Valenciennes"); Bülow the writer (c630-p76 "in Bulow", c413-n07
      // "Lloyd Bülow", c301-n08 "Lloyd, Bülow"), whom no name of the book feeds alone, so his name is left untagged.
      ...untag('Condé and Valenciennes', 'in Bulow', 'Lloyd Bülow', 'Lloyd, Bülow'),
      // Read against their sentences on 10 December 2026: the "Burgundy" of "the canal of Burgundy" (c625-p48) and of
      // Charles V's monarchy, "composed of Spain, Burgundy, Germany, and Italy" (c803-p44: the Burgundian lands of the
      // Low Countries), is not the Kingdom of Burgundy the lake gives the word; a "nucleus of resistance" (four
      // times) is no cell's. "Mockern (Leipsic)" (c512-p16) is York's combat of 16 October 1813, a part of the battle
      // of Leipzig, and Wikidata's Battle of Möckern is the action of 5 April 1813, so the cast holds the name for
      // review and it stays untagged.
      ...untag('Burgundy', 'nucleus'),
    },
  },
  {
    slug: 'communist-manifesto',
    title: 'Manifesto of the Communist Party',
    author: { name: 'Karl Marx', qid: 'Q9061', born: 1818, died: 1883 },
    translator: { name: 'Samuel Moore', died: 1911 },
    // The book has two authors; the contract has one, so the second stands with the others whose words the edition
    // carries, his part named (the page's byline and shelf row give both names: app.js).
    editors: [{ name: 'Frederick Engels', died: 1895, role: 'co-author; preface to the English edition (1888) and its notes' }],
    // The work: written in December 1847 and January 1848 for the Communist League, printed in London in February
    // 1848. Its era runs from the League's congress that commissioned it (November 1847) to Engels's preface of 1888.
    work: { qid: 'Q40591', written: 1848, published: 1848 },
    era: [1847, 1888],
    // The edition: Samuel Moore's authorised translation (London: William Reeves, 1888), with Engels's preface of 30
    // January 1888 and his notes, in the New York Labor News Company's reprint of 1908: Project Gutenberg eBook #31193
    // (its preface: "The present translation is by Mr. Samuel Moore"; Gutenberg #61 has neither the preface nor the
    // notes). The reprint spells in the American way ("specter", "labor").
    gutenberg: 31193,
    published: 1908,
    edition: 'Samuel Moore’s authorised translation of 1888, edited and annotated by Engels',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Karl Marx died on 14 March 1883 and Frederick Engels, his co-author, who wrote the preface of 1888 and its notes, on 5 '
        + 'August 1895; the translator Samuel Moore died in 1911, so the last term in Ireland and the UK (life plus 70 years: '
        + 'Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 1981. Moore’s translation was first published in '
        + 'London in 1888 (William Reeves) with Engels’s preface and notes; this text is the New York Labor News Company’s reprint of 1908, '
        + 'and every work published before 1931 is in the public domain in the United States. The reprint’s own words are left out: its '
        + 'notice in the preface’s second note ("To be had from the N. Y. Labor News Co. …") and its advertisements after the text. The '
        + 'Project Gutenberg licence allows the text to be used freely once its header, footer and licence are removed '
        + '(gutenberg.org/policy/license.html).',
      checked: '2026-11-07',
    },
    // Engels's preface to the English edition of 1888 (its signature and date kept; headed "Preface" as printed), then the Manifesto's own opening, under its title, share chapter
    // 0; its four sections ("I." alone on a line, the title in capitals in the block after it) are numbered once
    // through and called sections, as the book calls them ("Section IV."). Engels's notes are lettered through each
    // section and set together at its end, "(a) …"; the mark "(a)" stands against its word, and Section I's first is on
    // the section's title. The title page and the reprint's notice and advertisements go (`start`, `fix`, `end`), and
    // the three lines of the Manifesto's title (`drop`). Section III's subheadings ("I. REACTIONARY SOCIALISM.", "(a)
    // Feudal Socialism.") are paragraphs of the section, as printed.
    layout: {
      start: /^PREFACE$/,
      end: /^THE END\.$/,
      fix: [['  To be had\nfrom the N. Y. Labor News Co., 28 City Hall Place, New York.', '']],
      front: {
        title: 'Preface and preamble',
        pieces: [
          { heading: /^PREFACE$/, title: 'Preface' },
          { heading: /^MANIFESTO$/, title: 'Manifesto of the Communist Party' },
        ],
      },
      drop: [/^OF THE$/, /^COMMUNIST PARTY\.$/, /^BY KARL MARX AND FREDERICK ENGELS\.$/],
      chapter: { heading: /^([IV]+)\.$/, title: 'next', count: 4, label: 'Section' },
      notes: 'letter', verse: false,
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      // Events named by the whole phrase (16 December 2026)
      ...at('Parisian insurrection of June, 1848', 'Q671542', 'c00-p03'),
      ...untag(...LATER_STATES),
      // The authors by the names the preface gives them, which the lake has only in full; Saint-Simon, Fourier and
      // Proudhon as the text names them (Section III, the preface). Robert Owen is not in the lake, and its bare "Owen"
      // is Richard Owen the anatomist; England in 1848 and 1888 is no entry of its time (the lake's is the kingdom of
      // 927–1707); ancient Rome is Ancient Rome, not the Republic alone; the "nucleus" of the Manifesto is no topic.
      Marx: 'Q9061', Engels: 'Q34787', 'St. Simon': 'Q82934', Fourier: 'Q181707', Proudhon: 'Q5749',
      // and the preface's Darwin, Herzen (his "Kolokol") and Bakunin, whom Moore's English spells as the French do
      Darwin: 'Q1035', Herzen: 'Q201221', Bakounine: 'Q27645',
      Rome: 'Q1747689',
      ...untag('Owen', 'England', 'nucleus'),
      // Engels's Russia, where "Haxthausen discovered common ownership of land", is the Russian Empire, not the federation
      // the lake now has under the bare word; Poland, whose party "fomented the insurrection of Cracow in 1846", is the
      // partitioned nation, neither the Commonwealth of 1569–1795 nor the state of 1918, so it is left untagged.
      Russia: 'Q34266',
      Poland: null,
      // The preface's Geneva, where the Russian translations were published "about 1863" and in 1882, is the city, not
      // the Republic of Geneva (1534 to 1815, its entry) the lake has under the word (the re-tag after VM's canon list,
      // 25 November 2026).
      Geneva: null,
      // "The social New Jerusalem" (Section III, twice) is a figure, not the crusaders' Kingdom of Jerusalem, which the lake
      // gives the bare word since the fourth volume of Gibbon brought Saladin's battles into it (15 December 2026).
      'New Jerusalem': null,
      // The book itself: its heading, and "the Manifesto" fourteen times in the preface, always this one.
      'Manifesto of the Communist Party': 'Q40591', Manifesto: 'Q40591',
      // The ideas the Master Index has that the book names by their adherents or an adjective (BI-18, 6 December 2026):
      // "the Communists" (23), "the Communist" party, literature and revolution, "Communistic" are communism's; "Socialists"
      // socialism's; "Christian Socialism" and "the Utopian Communism" of Cabet and Weitling (the preface) the entries of their
      // names; the bare "Christian" ("Christian ideas", "Christian asceticism") Christianity's. "The Congress of the League"
      // and "the League was formally dissolved" (the preface) are the Communist League.
      Communists: 'Q6186', Communist: 'Q6186', Communistic: 'Q6186', Socialists: 'Q7272',
      'Christian Socialism': 'Q739609', 'Utopian Communism': 'Q192447', Christian: 'Q5043', League: 'Q642562',
      // "The Prussian police" of 1852 and "the Prussian bourgeoisie" are the Kingdom of Prussia's; "Egyptian pyramids, Roman
      // aqueducts" (Section I) ancient Egypt's and ancient Rome's.
      Prussian: 'Q27306', Egyptian: 'Q11768', Roman: 'Q1747689',
      // The book's own names for people and works its cast feeds the lake without them ("local" in the cast's overrides,
      // bibliotheca/data/cast/communist-manifesto.json): New York, the city of the translation of 1872 (Smith's New York is
      // the colony); the Cape of Good Hope ("the rounding of the Cape"); Europe as "European" and "the Continent"; Maurer
      // and Morgan of Engels's note to Section I; Weitling, whom the name finder reads only inside "Germany of Weitling";
      // and two titles tagged whole, never by their words: Proudhon's Philosophie de la Misère (1846) and Engels's
      // Condition of the Working Class in England, as the preface and its note cite it. Engels's signature in capitals
      // under the preface goes to him, whom the lake has already.
      'FREDERICK ENGELS': 'Q34787', 'New York': 'Q60', Cape: 'Q4092', European: 'Q46', Continent: 'Q46',
      Maurer: 'Q78126', Morgan: 'Q313458', Weitling: 'Q215808',
      // Vera Zasulich, born in 1849, whose translation of 1882 the preface of 1888 names: the tagger's era rule (the work's
      // year, 1848) passes over a later person named short of her full name, as the translation spells her.
      'Vera Zasulitch': 'Q234980',
      'Philosophie de la Misère': 'Q3962164', 'Condition of the Working Class in England': 'Q339624', 'condition of the Working Class in England in 1844': 'Q339624',
    },
  },
  bohmBawerk({
    slug: 'capital-and-interest',
    title: 'Capital and Interest',
    // The work: Kapital und Kapitalzins, volume I, Geschichte und Kritik der Kapitalzins-Theorien (Innsbruck, 1884),
    // the history and criticism of the theories of interest. Its era runs from the Wealth of Nations (1776), where the
    // book has the modern problem begin (Book I, Chapter IV), to the book; Book I's survey of the canonists and of the
    // sixteenth to eighteenth centuries is its preface.
    work: { qid: 'Q4212911', written: 1884, published: 1884 },
    era: [1776, 1884],
    // Smart's translation (London: Macmillan, 1890), "translated with a preface and analysis".
    published: 1890,
    edition: 'William Smart’s translation (London: Macmillan, 1890)',
    scan: 'capitalinterestc00bhuoft', econlib: 'bbCI', files: 31, copy: 'the University of Toronto’s copy of the London edition', printing: 'Macmillan, 1890',
    second: 'Harvard’s, scanned by Google, which the Internet Archive’s record marks as not in copyright',
    // The scan's pages: Smart's preface (9–26) and the text (53–481); not his "Analysis" (27–52) or the index.
    // The transcription's slips that the merge leaves (one scan's reading alone, or a word of the edition's foreign
    // quotations that the shelf does not know), each read again in the scans: a stop and a comma for a space, and
    // the letters its own OCR got wrong ("soprappi\uFFFD" for "soprappiù").
    pages: '9-26,53-481', witness: 'capitalandinter00smargoog',
    fix: [['but.not destroyed', 'but not destroyed'], ['Nations,book', 'Nations, book'], ['Nutzung voll Grundstücken', 'Nutzung von Grundstücken'],
      ['soprappi\uFFFD', 'soprappiù'], ['justIce', 'justice'], ['Sozialwirthscaftslehre', 'Sozialwirthschaftslehre'], ['Undarum Foenus', 'Unciarum Foenus'],
      ['lucrum aliqod', 'lucrum aliquod'], ['huc deterta est', 'huc detorta est'], ['censequetur', 'consequetur'], ['(si’l n’avait', '(s’il n’avait'],
      ['Handlungswisenschaft', 'Handlungswissenschaft'], ['etc. , 1849', 'etc., 1849'], ['(p. 21 , etc.)', '(p. 21, etc.)'],
      // Econlib's slips that are words too, where both scans read the edition's ("quid lex dicat", "After saying",
      // "Here he puts", "Thus, instead"), a stop for a comma; and its own matter ending two notes: its next heading
      // ("Introduction") and a stray "s".
      ['quid leg dicat', 'quid lex dicat'], ['After saving that', 'After saying that'], ['Here be puts down', 'Here he puts down'],
      ['interest. This, instead of the existence', 'interest. Thus, instead of the existence'], ['wrong name to one of them,\n', 'wrong name to one of them.\n'],
      ['April 1889. Introduction\n', 'April 1889.\n'], ['etc. (p. 93).s\n', 'etc. (p. 93)\n'], ['economical loss.’ “\n', 'economical loss.’”\n']],
    // Smart's preface (0, signed and dated at Glasgow, April 1890) and the Introduction (1); seven books of chapters
    // numbered within each (n = book × 100 + chapter), Book V's one chapter under the book's own title (its three
    // groups, English, French and German, are headings in it, as printed), and the Conclusion after Book VII (800).
    // Smart's "Analysis", the contents in detail, is a contents list and goes, as does the index of authors.
    sections: [
      { heading: /^TRANSLATOR’S PREFACE$/, n: 0, title: 'Translator’s preface' },
      { heading: /^INTRODUCTION$/, n: 1, title: 'Introduction: the problem of interest' },
      { heading: /^CONCLUSION$/, n: 800, title: 'Conclusion', after: true },
    ],
    books: 7, chapters: 28,
    // The Say-Hermann school keeps both its names in the titles of Book III, Chapters IV and VI.
    proper: ['Say-Hermann'],
    // "The secession of such prominent men as Pufendorf and Leibnitz to the new doctrine" is no state's secession (the
    // re-tag of 4 December 2026).
    decisions: { ...untag('secession'),
      // The cast of 6 December 2026 (bibliotheca/data/cast/capital-and-interest.json, whose overrides say who each is,
      // by the work and date the text or its note cites). The book's local names (its overrides' "local"): surnames other
      // books' men share, a given name, a word: F. B. W. von Hermann, the Earl of Lauderdale, H. C. Carey, Dumoulin
      // (Molinaeus), Henry George ("George's interest theory"), Courcelle-Seneuil, Calvin, Lotz, Pellegrino Rossi, Canard,
      // A. F. Riedel, Sir James Steuart, Storch, the physiocrat Mirabeau (the father, not the orator), Adolph Wagner, Justi,
      // Étienne Laspeyres, Count Soden, Joseph Droz, Bastiat's Harmonies, Bruno Hildebrand ("Hildebrand's Jahrbücher"),
      // Molinari, J. H. Böhmer, F. X. Funk, L. J. Gerstner, J. G. Hoffmann, Karl Marlo, Rau, Schönberg ("Schönberg's
      // Handbuch"), Vasco, Bacon, Bernhardi, Cairnes, Cato the Elder, Cherbuliez, Josiah Child ("Child's Discourses"),
      // Cossa, Daire, Heinrich Dietzel ("H. Dietzel"; Karl Dietzel is named in full), Gaius the jurist, Germain Garnier
      // (the bare "Garnier" after "Germain Garnier, Canard, and Droz"), Justinian, Kozak, Platter, Schmalz, Scrope,
      // Wollemborg as a note spells him, Aveling and Moore (the translators of Das Kapital), Büsch, Chalmers, Chrysostom,
      // F. K. von Fulda, J. C. Glaser, William Godwin, Levin Goldschmidt, the Index of forbidden books, L. H. von Jakob,
      // Richard Jones, C. J. Kraus, Lassalle as the translation misspells him, Lueder, Luther, Lyon, Melanchthon, Melon, Erwin Nasse, Dudley North, Daniel Sanders, G. F. Sartorius, Johann
      // Schön and "the holy Thomas" (Aquinas).
      Hermann: 'Q91166', Lauderdale: 'Q333300', Carey: 'Q957065', Dumoulin: 'Q2341395', George: 'Q355245', Courcelle: 'Q3166064',
      Calvin: 'Q37577', Lotz: 'Q55125091', Rossi: 'Q673256', Canard: 'Q3339958', Riedel: 'Q365353', Steuart: 'Q257107', Storch: 'Q108814',
      Mirabeau: 'Q947485', Wagner: 'Q58845', Justi: 'Q64145', Laspeyres: 'Q64618', Soden: 'Q103911', Droz: 'Q2615445', Harmonies: 'Q14911216',
      Hildebrand: 'Q77667', Molinari: 'Q468473', Böhmer: 'Q76243', Funk: 'Q91494', Gerstner: 'Q1874618', Hoffmann: 'Q124523', Marlo: 'Q90667',
      Rau: 'Q216111', Schönberg: 'Q86922', Vasco: 'Q18559953', Bacon: 'Q37388', Bernhardi: 'Q214288', Cairnes: 'Q324037', Cato: 'Q180081',
      Cherbuliez: 'Q772409', Child: 'Q707695', Cossa: 'Q707884', Daire: 'Q18012159', Dietzel: 'Q3741978', Gaius: 'Q313439', Garnier: 'Q3104116',
      Justinian: 'Q41866', Kozak: 'Q59533135', Platter: 'Q6051557', Schmalz: 'Q214603', Scrope: 'Q707126', Wollenborg: 'Q3830563',
      Aveling: 'Q2735441', Büsch: 'Q214583', Chalmers: 'Q563069', Chrysostom: 'Q43706', Fulda: 'Q15906434', Glaser: 'Q94827192',
      Godwin: 'Q188569', Goldschmidt: 'Q71335', Index: 'Q22765', Jakob: 'Q91535', Jones: 'Q4160426', Kraus: 'Q77881', Lasalle: 'Q75784',
      Lueder: 'Q101944', Luther: 'Q9554', Lyons: 'Q456', Melanchthon: 'Q76325', Melon: 'Q778125', Moore: 'Q19551496',
      Nasse: 'Q98448', North: 'Q2493511', Sanders: 'Q65791', Sartorius: 'Q73090', Schön: 'Q49464503', Thomas: 'Q9438',
      // Men the lake has from the other casts, by this book's forms: Nassau Senior, the first apostle of the Abstinence
      // theory (Book IV); Robert Torrens, "this diffuse and short-sighted writer" (Book I, chapter V), his Essay on the
      // Production of Wealth (London, 1821); "the Salmasian doctrine" (Book I, chapter II), Salmasius's; Wilhelm Roscher
      // and Karl Menger by their given names and surnames; the translator's signature in capitals.
      Senior: 'Q687552', Torrens: 'Q1346375', Salmasian: 'Q605328', 'Wilhelm Roscher': 'Q62842', 'Karl Menger': 'Q84177', GLASGOW: 'Q4093',
      // Whole names the cast feeds without their parts: E. Peshine Smith, whose bare "Smith" the lake gives Adam Smith; the
      // physiocrat Mercier de la Rivière; Proudhon's Système des contradictions économiques, ou Philosophie de la misère, by
      // the two forms the book cites (its bare words are never tagged).
      'Peshine Smith': 'Q27999694', 'Mercier de la Rivière': 'Q1926227', 'Philosophie de la Misère': 'Q3962164', 'Contradictions Economiques': 'Q3962164',
      // "Das Kapital": Marx's in the five notes of Book VI, chapter III ("I quote from Das Kapital as the book in which Marx
      // stated his views last and most in detail"); Rodbertus's in the one of chapter II ("published under Rodbertus's
      // bequest by Adolf Wagner and Kozak under the name Das Kapital"), which is left untagged whole, so the lake's string
      // (Marx's Capital) does not give Rodbertus's book to Marx.
      ...untag('name Das Kapital'),
      // The bare "Smith" of Book II, chapter III's pages on Carey's disciple is E. Peshine Smith, not Adam Smith, whom the
      // lake gives the word: "Smith obviously considers it self-evident", "where Smith speaks for the first time of
      // profit", "Smith begins to apply his rules", "Smith makes it with all deliberation", "Smith is able, finally, to
      // proclaim Carey's ..."; the five are left untagged (the decisions tag a whole string, and the word alone is Adam
      // Smith's everywhere else in the book).
      ...untag('Smith obviously considers', 'where Smith speaks', 'Smith begins to apply', 'Smith makes it with', 'Smith is able'),
      // "this liberal decision of Rome, 18th August 1830" (Book I, chapter II, note) is the Holy See's, not ancient Rome's,
      // which the lake gives the word (rightly, in Book I, chapter I's "In Rome, after the Twelve Tables").
      ...untag('decision of Rome'),
      // The one idea of the book the Master Index has an entry for under another form: "the leading representatives of the
      // historical school in Germany" (Book II, chapter III), the German historical school of economics.
      'historical school': 'Q1366712' },
  }),
  bohmBawerk({
    slug: 'positive-theory-of-capital',
    title: 'The Positive Theory of Capital',
    // The work: Kapital und Kapitalzins, volume II, Positive Theorie des Kapitales (Innsbruck, 1889; the author's
    // preface is dated November 1888). Its era runs from Menger's Grundsätze (1871), from which the book's theory of
    // value comes, to the book.
    work: { qid: null, written: 1888, published: 1889 },
    era: [1871, 1889],
    // Smart's translation (London: Macmillan, 1891) in G. E. Stechert's New York reprint of 1923, the copy the
    // University of Toronto has and the Internet Archive scanned (no scan of the London printing is public). The OCR of
    // both copies' title pages reads its year "1928" and "i9‘J8", the 3 taken for an 8; the catalogues read "reprint,
    // 1923" (HathiTrust's record of the University of California's copy, OCLC 1632238, LCCN agr23001126, which also
    // holds Duke's), as do both scans' records.
    published: 1923,
    edition: 'William Smart’s translation (London: Macmillan, 1891), reprinted New York: G. E. Stechert, 1923',
    scan: 'positivetheoryof00bhuoft', econlib: 'bbPTC', files: 53, copy: 'the University of Toronto’s copy of the New York reprint',
    printing: 'G. E. Stechert, 1923; first published London: Macmillan, 1891',
    second: 'Duke University’s, whose record gives no copyright status either and which HathiTrust, holding the same scan, classes as public domain',
    // The scan's pages: the two prefaces (9–32) and the text (45–470); not the "Analysis" or the index. Its notes are
    // set close to the text's size, so a line under 50 (the OCR's x_size) is a note. The transcription's slips that the
    // merge leaves, each read again in the scans (two commas for a space, "Walrus" for Walras, "Loris" for Lexis), and
    // one word both scans misread alike ("alio" for the Italian "allo").
    pages: '9-32,45-470', witness: 'positivetheoryof01bohm', cut: 50,
    fix: [['Élements,d’Économie', 'Élements d’Économie'], ['above,p.', 'above, p.'], ['alio scopo', 'allo scopo'], ['pi\uFFFD la sua', 'più la sua'],
      ['Ziepulnkt', 'Zielpunkt'], ['Steurlehre', 'Steuerlehre'], ['Rechtsprinicip', 'Rechtsprincip'], ['theoretischen Staatswirthshaft', 'theoretischen Staatswirthschaft'],
      ['twelve oclock', 'twelve o’clock'], ['B 5‘s horse', 'B 5’s horse'], ['See Manger’s', 'See Menger’s'], ['Emil has (', 'Emil Sax ('],
      ['tortures aye must', 'tortures we must'], ['L. Walrus', 'L. Walras'], ['and Walrus,', 'and Walras,'], ['log but', 'log-hut'], ['future—conipete', 'future—compete'],
      ['successivea', 'successiva'], ['Arbeitskal und', 'Arbeitskapital und'], ['und irh Grundbegriff', 'und ihr Grundbegriff'],
      ['Staatswirthschaftstlehre', 'Staatswirthschaftslehre'], ['of Loris (', 'of Lexis ('], ['Grudsätze', 'Grundsätze'], ['shape[2] :—', 'shape[2]:—'],
      // Econlib's slips that are words too, where both scans read the edition's: Walras's year, the title of the
      // author's Rechte und Verhältnisse (three times), "hand to mouth", "as", "he", "an", "my", "buy", "now", "in",
      // "hand", the French "que" and "ne", Smart's "labour", "pp." for two pages.
      ['Lausanne, 1814', 'Lausanne, 1874'], ['Rechte and Verhältnisse', 'Rechte und Verhältnisse', 3], ['from hand to month', 'from hand to mouth'],
      ['distinguishes them an “', 'distinguishes them as “'], ['clear of themselves se we go on', 'clear of themselves as we go on'], ['p. 50) be makes', 'p. 50) he makes'],
      ['quoi quo ce soit', 'quoi que ce soit'], ['frais de production no sont', 'frais de production ne sont'], ['bring me all intensity', 'bring me an intensity'],
      ['In 1889 be has', 'In 1889 he has'], ['as equivalent, be gives', 'as equivalent, he gives'], ['produced by the labor of his', 'produced by the labour of his'],
      ['Einkommens, p. 155, 168', 'Einkommens, pp. 155, 168'], ['the utility, us will be', 'the utility, as will be'], ['on the other band,', 'on the other hand,'],
      ['compelled to bay,', 'compelled to buy,'], ['another plan than new,', 'another plan than now,'], ['figures given is the text', 'figures given in the text'],
      ['in taking it is a strong', 'in taking it as a strong'], ['majority of many readers', 'majority of my readers'],
      // Note ends Econlib cut short (a word, three stops) or ran on into its next heading.
      ['had perhaps a dim\n', 'had perhaps a dim presentiment.\n'], ['to his economical position\n', 'to his economical position.\n'],
      ['out of his rent, and so on\n', 'out of his rent, and so on.\n'], ['zero, not 100.—W. S. Book III, Chapter V\n', 'zero, not 100.—W. S.\n'],
      // Two sentences of Book II, Chapter V that Econlib breaks at its tables: "The" opens the first table's first row,
      // and "1 million labour-years." ends the paragraph before the second (the edition's "an addition of 1 million
      // labour-years. The 3d class needs an addition of 1 ” ”").
      ['circles. The\n\n1st circle contains', 'circles.\n\nThe 1st circle contains'],
      [`an addition of\n\n${' '.repeat(40)}1 million labour-years.\n`, 'an addition of 1 million labour-years.\n\n']],
    // Smart's preface (0, Glasgow, June 1891), the author's (1, Innsbruck, November 1888) and the Introduction (2);
    // seven books of chapters numbered within each, and the "Appendix to page 327" (Book VI, Chapter V) after Book VII
    // (800). The book's tables keep their columns; its figure, the concentric circles of Book II, Chapter V, is a
    // picture and is not here (the text describes it); its two worked averages (Book II, Chapter II) are set in one
    // line each.
    sections: [
      { heading: /^TRANSLATOR’S PREFACE$/, n: 0, title: 'Translator’s preface' },
      { heading: /^AUTHOR’S PREFACE$/, n: 1, title: 'Author’s preface' },
      { heading: /^INTRODUCTION$/, n: 2, title: 'Introduction' },
      { heading: /^APPENDIX TO PAGE 327$/, n: 800, title: 'Appendix to page 327: amount of subsistence fund necessary before entering on a production period of given length', after: true },
    ],
    books: 7, chapters: 49,
    // A chapter that carries one on is "(continued)", in lower case, as Darwin's are.
    lower: ['continued'],
    // The book's own "degree of capitalism" is how roundabout a process of production is, and "the joint capitalism of
    // the worker" his share in owning capital: neither is capitalism the economic system (its "Capitalism and
    // Socialism" is). Wikidata's alias "The African" for Alfonso XIII (born 1886) loses its "The" and matches the
    // adjective of Book I's "An African tribe".
    // The re-tag of 4 December 2026: the "natural law" under which a good comes into existence (five times, Books I
    // and II) is a law of nature, not the philosophy of law that is the lake's entry (natural law); a science that
    // allows "its representatives liberty to call" ten things capital gives leave, not liberty.
    decisions: { ...untag('degree of capitalism', 'degrees of capitalism', 'joint capitalism', 'degrees of “Capitalism', 'African'),
      ...untag('natural law', 'liberty to call'),
      // The cast of 6 December 2026 (bibliotheca/data/cast/positive-theory-of-capital.json, whose overrides say who each
      // is). Men and places the lake has from the other casts, by the book's forms: Emil Sax, "E. Sax (Grundlegung der
      // theoretischen Staatswirthschaft)", sixteen times; Johannes Conrad, every time "Conrad's Jahrbücher"; Nassau Senior
      // ("Senior calls it Abstinence"); N. G. Pierson's Leerboek (Haarlem, 1884); Charles Gide's Principes d'Économie
      // Politique (Paris, 1884); the two prefaces' signatures in capitals; Leipzig as Smart spells it ("Leipsic, 1885").
      Sax: 'Q85337', Conrad: 'Q86753', Senior: 'Q687552', Pierson: 'Q1375247', Gide: 'Q1064547', GLASGOW: 'Q4093', INNSBRUCK: 'Q1735', Leipsic: 'Q2079',
      // The cast's local names (its overrides' "local"), surnames other books' men share or words: Adolph Wagner, Gustav
      // Cohn, Camillo Supino, F. B. W. von Hermann, Gustav von Schönberg ("Schönberg's Handbuch"), Robert Meyer, the Earl
      // of Lauderdale, Luigi Cossa, H. C. Carey, F. J. Neumann, Simon Spitzer ("Spitzer's Tables"), N.-F. Canard, Ernst
      // Engel, Bruno Hildebrand ("Hildebrand's Jahrbücher"), J. F. E. Lotz, John Rae, K. H. Rau, Johann Schön, Karl Diehl,
      // Albert Maria Weiss, Heinrich Dietzel ("H. Dietzel"), Wilhelm Lexis (both of whose surnames the cast keeps the book's,
      // as given names Wikidata does not give them); and "the discovery of America", the Americas.
      Dietzel: 'Q3741978', Lexis: 'Q64383',
      Wagner: 'Q58845', Cohn: 'Q71853', Supino: 'Q3651576', Hermann: 'Q91166', Schönberg: 'Q86922', Meyer: 'Q12049516', Lauderdale: 'Q333300',
      Cossa: 'Q707884', Carey: 'Q957065', Neumann: 'Q104321', Spitzer: 'Q40566172', Canard: 'Q3339958', Engel: 'Q61664', Hildebrand: 'Q77667',
      Lotz: 'Q55125091', Rae: 'Q1381624', Rau: 'Q216111', Schön: 'Q49464503', Diehl: 'Q109449', Weiss: 'Q23854140', America: 'Q828',
      // Whole names: "Glossarium of Dufresne du Cange" (the man; his Glossarium, which has no item the book's words
      // settle, is left untagged, so that the word does not stand alone before his name); "Anton Menger, Das Recht auf
      // den vollen Arbeitsertrag" (Carl Menger's brother, whom the bare "Menger" would make Carl); "Professor M'Cormick,
      // of Dundee".
      'Dufresne du Cange': 'Q442240', 'Anton Menger': 'Q428255', 'M’Cormick': 'Q8019024', ...untag('Glossarium'),
      // Works by the whole titles the book cites: the author's first volume as Smart's preface gives its German title,
      // and Menger's Grundsätze as the notes spell it (every time Menger's); the bare words are never tagged.
      'Geschichte und Kritik der Kapitalzins-Theorieen': 'Q4212911', 'Grundsätze der Volkswirthschaftslehre': 'Q4338113',
      // The ideas and peoples the Master Index has, by the book's words: Bonar's article "The Austrian economists and their
      // view of value" (the Austrian school); "the Socialists" who call profit surplus value (socialism, as the
      // Manifesto's are); "a mine opened by the Romans" (Ancient Rome).
      'Austrian economists': 'Q203411', Socialists: 'Q7272', Romans: 'Q1747689',
      // "Das Kapital" here is mostly Rodbertus's (1884: "Rodbertus (Das Kapital, p. 301)", eight more) and Umpfenbach's Das
      // Kapital in seiner Kulturbedeutung (1879, three times), and Marx's only three times ("Marx (Das Kapital, i. second
      // edition, p. 619)"); the lake's string is Marx's Capital, so the title is left untagged rather than give the other
      // two men's books to Marx. "Mit der nackten Faust" (Book I, chapter II) is the German fist, not the Faust of the legend
      // the lake has from Natural Value.
      ...untag('Das Kapital', 'Faust') },
  }),
  /* Carl Menger's essay on the origin of money, written for The Economic Journal and published there in Caroline A.
     Foley's translation (vol. 2, no. 6, June 1892, pp. 239–255), signed "Karl Menger". No transcription of it is free to
     reuse (JSTOR's, the Mises Institute's and the Online Library of Liberty's carry their sites' terms), so the text is the
     scan's own OCR (scan-text.mjs, `scan` with no `econlib`): the Internet Archive's microfilm of the journal's second
     volume, its images 244–260 the article's seventeen pages, read against a second copy (Google's scan of the volume,
     whose OCR of the article's first page is torn and of the rest good), which puts the scan's misreadings right and is
     used for nothing else. The running heads ("240 THE ECONOMIC JOURNAL", "ON THE ORIGIN OF MONEY 241") and the issue's
     signature line ("No. 6.—VOL. II.") go. */
  {
    slug: 'origin-of-money',
    title: 'On the Origin of Money',
    author: { name: 'Carl Menger', qid: 'Q84177', born: 1840, died: 1921 },
    // Caroline Augusta Foley, later Rhys Davids (27 September 1857 – 26 June 1942: Wikidata Q622047, Who Was Who).
    translator: { name: 'Caroline A. Foley', died: 1942 },
    // The work: written for the journal and first printed there, in English. Its era runs from Menger's Grundsätze
    // (1871), whose chapter on money the essay cites, to the essay.
    work: { qid: null, written: 1892, published: 1892 },
    era: [1871, 1892],
    published: 1892,
    edition: 'Caroline A. Foley’s translation, The Economic Journal, vol. 2, no. 6 (June 1892), pp. 239–255',
    scan: {
      id: 'sim_economic-journal_march-december-1892_2_5-8', pages: '244-260', witness: 'economicjournal00socigoog',
      witnessFrom: 'OX  THE  Oiil-rl', witnessTo: 'Translated  by  Caroline  A.  Foley,  M.A.',
      furniture: [/^(?:\d{3} )?THE ECONOMIC JOURNAL(?: \d{3})?$/, /^ON THE ORIGIN OF MONEY \S{2,3}$/, /^No\. 6\.—VO[LU]\. [IV1l]+/i],
      // the OCR's readings of the sections' numerals ("[.—", "IT.—", "ILL.", "LV.")
      restart: /^[[IVXLT]{1,5}\.(?:—| )/,
      // Section VI's note is on its heading
      marks: { 252: ['h:EXCHANGE:.\''] },
      // The OCR's slips that the witness did not put right (the two misread a word differently, or the scan's reading is a
      // word too), each read again in both scans: the sections' numerals and two headings' letters; the list items of
      // Section V that the OCR took for headings (set in capitals); the Greek of notes 5 and 6, which the OCR read as
      // Latin letters (both scans: "dapyvpiov", "iipyvpiov"; "véuioua", "vS/xiafia"); "i.e." and "e.g." read "¢.e."
      // and "¢.¢."; and the German and French titles' accents.
      fix: [['[.—INTRODUCTION.', 'I.—INTRODUCTION.'], ['IT.—ATRREMPRS AT SOLUTION', 'II.—ATTEMPTS AT SOLUTION'], ['ILL. THR PROBLEM', 'III. THE PROBLEM'],
        ['LV. COMMODITIES', 'IV. COMMODITIES'], ['DEGREES OF”\n\nSALEABLENESS', 'DEGREES OF\nSALEABLENESS'], ['MEDIA OF EXCHANGE:.', 'MEDIA OF EXCHANGE.'],
        ['VII. Tuer Process oF DIFFERENTIATION', 'VII. THE PROCESS OF DIFFERENTIATION'], ['THE PRECTIOUS METALS', 'THE PRECIOUS METALS'],
        ['3. THE COST OF PRESERVING AND STORING THEM.', '3. The cost of preserving and storing them.'], ['4. The rate of interest.:', '4. The rate of interest.'],
        ['5. THE PERIODICITY OF A MARKET FOR THE SAME.', '5. The periodicity of a market for the same.'], ['of timebargains', 'of time-bargains'],
        ['togethe1 subsequently', 'together subsequently'], ['thinker lke Savigny', 'thinker like Savigny'], ['to what. still obtains', 'to what still obtains'],
        ['much less-testifying', 'much less testifying'], ['my Grundsdtze der', 'my Grundsätze der'], ['Les Progrés de la', 'Les Progrès de la'],
        ['at what hes first', 'at what lies first'], ['saleabieness (Absatzfihigkeit)', 'saleableness (Absatzfähigkeit)'], ['economic lfe—namely', 'economic life—namely'],
        ['and im a given market', 'and in a given market'], ['does not le within', 'does not lie within'], ['of cloth ‘or silk-stuffs', 'of cloth or silk-stuffs'],
        ['consulting the, greater', 'consulting the greater'], ['only finda sale', 'only find a sale'], ['depends. upon', 'depends upon'],
        ['durability, ¢.e. their', 'durability, i.e. their'], ['markets, ¢.i.e. within', 'markets, i.e. within'], ['for, ¢.i.e. has already', 'for, i.e. has already'],
        ['Consider, ¢.¢., the owner', 'Consider, e.g., the owner'], ['at any time, 7.¢. at any', 'at any time, i.e. at any'],
        ['the Handwirterbuch der', 'the Handwörterbuch der'], ['the Greek dapyvpiov,', 'the Greek ἀργύριον,'], ['argent, &e.', 'argent, &c.'],
        ['the Greek véuioua, Ke.', 'the Greek νόμισμα, &c.'], ['things of whreh he', 'things of which he'], ['my Grundsétze der', 'my Grundsätze der'],
        ['practical life, Inasmuch', 'practical life, inasmuch'], ['to market,.the more', 'to market, the more'], ['wants at.a market', 'wants at a market'],
        ['in return foi money', 'in return for money'], ['discernment cf the', 'discernment of the'], ['of traffic— goods', 'of traffic—goods'],
        ['reason of them costliness', 'reason of their costliness'], ['must im the first', 'must in the first'], ['a state-Imstitution.', 'a state-institution.'],
        ['at ecomomic prices', 'at economic prices'], ['CAROLINE A. Foury, M.A.', 'CAROLINE A. FOLEY, M.A.'],
        // the dash that closes "respects—personally …", lost at a line's end in the scan, which the witness reads
        // ("temporally — as the precious metals"). (Note 8's "the Polish pienondze" stands as the scan reads it; the
        // witness reads "pieiumdzCy", and the printed form wants the page image.)
        ['and temporally as the precious metals', 'and temporally—as the precious metals']],
      licence: 'Internet Archive scan sim_economic-journal_march-december-1892_2_5-8, the Internet Archive’s microfilm of The Economic Journal, vol. 2 '
        + '(London: Macmillan, 1892), pp. 239–255, its OCR checked word by word against the OCR of a second copy of the volume '
        + '(archive.org/details/economicjournal00socigoog, scanned by Google). No transcription is used. The words are the journal’s, '
        + 'and the article is in the public domain.',
    },
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Carl Menger died on 26 February 1921 and the translator, Caroline A. Foley (later Caroline Rhys Davids), on 26 June 1942 '
        + '(Wikidata Q84177 and Q622047; Who Was Who), so the last term in Ireland and the UK (life plus 70 years: Copyright and Related '
        + 'Rights Act 2000, s.24; CDPA s.12) ended on 31 December 2012. Her translation was published in The Economic Journal, vol. 2, '
        + 'no. 6, in June 1892, and every work published before 1931 is in the public domain in the United States. The text is from the '
        + 'Internet Archive’s microfilm of the journal’s second volume (archive.org/details/sim_economic-journal_march-december-1892_2_5-8), '
        + 'read against a second copy (archive.org/details/economicjournal00socigoog, scanned by Google, whose front page asks for '
        + 'non-commercial use and attribution: requests, not a licence; it is used only to check the OCR). No transcription is used.',
      checked: '2026-11-07',
    },
    // Nine sections, numbered "I.—Introduction.", "II.—Attempts at Solution hitherto.", then "III. The Problem …" (the
    // dash only in the first two, as printed), called sections; the signature and the translator's line close
    // Section IX, as printed. The article's title goes (`start`).
    layout: {
      start: /^I\.—/,
      chapter: { heading: /^([IVX]+)\.(?:—|\s)\s*(.+)$/, title: 'line', count: 9, label: 'Section' },
      notes: 'bracket', verse: false, tables: 'rows',
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES),
      Menger: 'Q84177', Smith: 'Q9381',
      // The signature in capitals (Section IX), which the lake has only as Carl Menger; "the Roman jurists" (Section II),
      // named with Plato and Aristotle as holding money a creation of the state, are ancient Rome's.
      'KARL MENGER': 'Q84177', Roman: 'Q1747689',
      // The translator in the closing line, "Translated by CAROLINE A. FOLEY, M.A.", Caroline Rhys Davids as she became,
      // whom the book's cast feeds the lake without either half of the name ("local" in its overrides,
      // bibliotheca/data/cast/origin-of-money.json): tagged as the whole name, never by its halves.
      'CAROLINE A. FOLEY': 'Q622047',
    },
  },
  /* Böhm-Bawerk's Zum Abschluss des Marxschen Systems (1896), his essay on the third volume of Marx's Capital, in Alice M.
     Macdonald's translation (London: T. Fisher Unwin, 1898) with James Bonar's preface. The only transcriptions (the
     Online Library of Liberty's, the Mises Institute's) carry their sites' own terms, so the text is the scan's own OCR
     (scan-text.mjs, `scan` with no `econlib`): the Internet Archive's scan of a copy of the London edition, read against a
     second copy (the University of Michigan's, scanned by Google), which puts the scan's misreadings right and is used for
     nothing else. The 1949 and 1966 New York reprints, which add Paul Sweezy's introduction and Hilferding's reply, are
     not used. The translator's death date was not found (rights below). */
  {
    slug: 'karl-marx-and-the-close-of-his-system',
    title: 'Karl Marx and the Close of His System',
    author: { name: 'Eugen von Böhm-Bawerk', qid: 'Q311535', born: 1851, died: 1914 },
    // She signs as "Mrs. Murray Macdonald" in Bonar's preface; no death date was found (rights.unknown).
    translator: { name: 'Alice M. Macdonald', died: null },
    editors: [{ name: 'James Bonar', died: 1941, role: 'preface (13 January 1898)' }],
    // The work: written for the essays in honour of Karl Knies (Staatswissenschaftliche Arbeiten: Festgaben für Karl
    // Knies, Berlin, 1896). Its era runs from the first volume of Capital (1867) to the essay.
    work: { qid: null, written: 1896, published: 1896 },
    era: [1867, 1896],
    published: 1898,
    edition: 'Alice M. Macdonald’s translation, with a preface by James Bonar (London: T. Fisher Unwin, 1898)',
    scan: {
      // its notes are set close to the text's size: a line under 50 (the OCR's x_size) is a note's
      id: 'karlmarxcloseofh0000euge', pages: '9-21,25-225', witness: 'karlmarxandclos00macdgoog', cut: 50,
      witnessFrom: 'PREFACE', witnessTo: 'but no abiding future.',
      // the witness's running heads and page numbers (its copy ends three pages short, at "no abiding future.")
      witnessDrop: [/^[|\d\s.:a]*Kar[l!1]\]? Marx$/, /^[|_\s]*(?:Preface|Introduction|Theory of Value|Average Rate of Profit|The Question of the Contradiction|Error in the Marxian System|Werner Sombart.?s A ?pology)\s+\S{1,4}$/,
        /^\d{1,3}\s+(?:Preface|Introduction)$/, /^[|\s]*\d{1,3}\s*[.|]*$/],
      // the pages where the OCR lost a note's mark, or read a sign of the text as one ("alas!"): the tokens that carry the marks
      marks: { 34: ['23)!', 'market.'], 41: ['2?!'], 169: ['them.!', '2'], 175: ['!', 'conditions.2'], 219: ['complementary?’’!)'] },
      // The OCR's slips that the witness did not put right, each read again in both scans (the comments in the list say which)
      fix: [
        // the openings: a drop capital the OCR read as another letter, its line set apart; the chapters' titles a block of
        // their own
        ['“T*HE work here translated was one of a\n\nseries of', '“The work here translated was one of a series of'],
        ['Fanuary 13, 1898.', 'January 13, 1898.'],
        ['INTRODUCTION\n\njs an author Karl Marx was enviably fortu-\n\nnate. ', 'INTRODUCTION\n\nAs an author Karl Marx was enviably fortunate. '],
        ['\n\n9\n\nCHAPTER I\n\nTHE THEORY OF VALUE AND SURPLUS\n\nVALUE\n\ni Siae pillars of the system of Marx are his\n\nconception', '\n\nCHAPTER I\nTHE THEORY OF VALUE AND SURPLUS VALUE\n\nThe pillars of the system of Marx are his conception'],
        ['CHAPTER <I\n\nTHE THEORY OF THE AVERAGE RATE OF PROFIT AND OF THE PRICE OF PRO- DUCTION.\n\nHAT result is as follows. The “organic\n\ncomposition”',
          'CHAPTER II\nTHE THEORY OF THE AVERAGE RATE OF PROFIT AND OF THE PRICE OF PRODUCTION.\n\nThat result is as follows. The “organic composition”'],
        ['CHAPTER III\n\nTHE QUESTION OF THE CONTRADICTION ANY years ago, long before the above-\n\nmentioned', 'CHAPTER III\nTHE QUESTION OF THE CONTRADICTION\n\nMany years ago, long before the above-mentioned'],
        ['CHAPTER LY.\n\nTHE ERROR IN THE MARXIAN SYSTEM—\n\nITS ORIGIN AND RAMIFICATIONS\nSECTION I\n\nHe evidence that an author has contra-\n\ndicted',
          'CHAPTER IV\nTHE ERROR IN THE MARXIAN SYSTEM—ITS ORIGIN AND RAMIFICATIONS\n\nSECTION I\n\nThe evidence that an author has contradicted'],
        ['WERNER SOMBART’S APOLOGY\n\nre apologist of Marx, as intelligent as he is\n\nardent,', 'WERNER SOMBART’S APOLOGY\n\nThe apologist of Marx, as intelligent as he is ardent,'],
        ['SEECOND ARGUMENT.', 'SECOND ARGUMENT.'], ['FOURTTH ARGUMENT.', 'FOURTH ARGUMENT.'],
        // a paragraph that opens a page with no indent, run into the one before
        ['as such exchange for each other.[4] In many places', 'as such exchange for each other.[4]\n\nIn many places'],
        // the OCR's quotation marks: a double one read as two or three ("‘“‘average”", "variable capital”’")
        [/‘“‘/, '“', 13], [/“‘/, '“', 29], [/‘“/, '“', 12], [/’”’/, '”', 4], [/”’/, '”', 45],
        // the references: "seq." read "seg.", the volumes' numerals read with figures and other strokes, "p." with a hyphen
        ['seg.s Schmidt', 'seq.; Schmidt'], ['seg.5 finally', 'seq.; finally'], [/(?<=\s)seg(?=[.,;)\s-]|$)/, 'seq', 25],['seqg.3 English', 'seq.; English'],
        [/\((?:111|iil|ili|ill|itl)\./, '(iii.', 17], [' ili. (1892)', ' iii. (1892)'], ['(1. ', '(i. ', 3], ['(Gi. 142):', '(i. 142).'], ['(it. 133-4)', '(iii. 133-4)'],
        ['by ui. the first section', 'by iii. the first section'], [' p- ', ' p. ', 2], [' P- 590', ' p. 590'], [' pp- 211', ' pp. 211'],
        // the Preface and the Introduction's notes
        ['Wendell Holmes: “JT was just', 'Wendell Holmes: “I was just'], ['among illwritten manuscripts', 'among ill-written manuscripts'],
        ['(compare Marx Mills. 374, and: 1. Ist 31,9, s2tit040 amas himself', '(compare Marx iii. i. 374, and i. 1st 313, 2nd 340). Marx himself'],
        ['cf. 426, Ist ed. 376', 'cf. 426, 1st ed. 376'], ['i., ist edition', 'i., 1st edition'],
        ['Nor-has the fact', 'Nor has the fact'], ['Lexis, Fahrbicher fir Nationalokonomie', 'Lexis, Jahrbücher für Nationalökonomie'],
        ['Tébinger Zeitschrift', 'Tübinger Zeitschrift'], ['Loria in the Fahrbicher fur Nationalokonomie', 'Loria in the Jahrbücher für Nationalökonomie'],
        ['Das Ratsel der', 'Das Rätsel der'], ['Fahrb. f. Nationalok., third', 'Jahrb. f. Nationalök., third', 1], ['Fahrb. f. Nationalck., third', 'Jahrb. f. Nationalök., third'],
        ['Newe Zeit, 1892-3', 'Neue Zeit, 1892-3'], ['(Karl Marx’ Nationalokonomische Irrlehren', '(Karl Marx’ Nationalökonomische Irrlehren'],
        ['Dopera postuma ai Carlo Marx, Nuova Antologia, February)1, 1895, pp.’ 20, 225,23:', 'L’opera postuma di Carlo Marx, Nuova Antologia, February 1, 1895, pp. 20, 22, 23.'],
        ['a mvystification.”', 'a mystification.”'], ['(labdicazione pit esplicita', '(l’abdicazione più esplicita'],
        // Chapter I
        ['Kritik der Kapitalzinstheoricen', 'Kritik der Kapitalzinstheorieen'], ['as Marx calls it?![', 'as Marx calls it?['],
        ['benefit (exp/oité),', 'benefit (exploité),'], ['benefit (explate) .i. 207 seq.). If, .for instance,~the | working', 'benefit (exploité) (i. 207 seq.). If, for instance, the working'],
        ['“surplus value” | without', '“surplus value” without'], ['reckoned at 1OOF,:', 'reckoned at 100%.'],
        ['with equimarents (sec 1,150,183). It is true that. in', 'with equivalents” (see i. 150, 183). It is true that in'], ['exchange of commoities’ (i. 142).', 'exchange of commodities” (i. 142).'],
        ['Volkswirtschaft, Tubingen, 1887', 'Volkswirtschaft, Tübingen, 1887'],
        // Chapter II: the figures of the text; Marx's two tables of the five capitals (iii. 132, 135) are printed with their
        // headings set sideways, which neither OCR reads, and the rows of the second table are read only in part: they are left
        // out, and a note in brackets (the shelf's, as Gutenberg's "[Illustration]") says so where each stands
        [/\n\nEE\n\nCapitals\. Fo ea[^]*?(?=\n\nWe see that this table)/, '\n\n[Table not reproduced: Marx’s table of the five capitals I.–V. (iii. 132); its column headings are printed sideways, and neither scan’s OCR reads them.]'],
        [/\n\n; 4 Ze\n\nA ONL[^]*?\| \+17(?=\n\n“Taken together)/, '\n\n[Table not reproduced: Marx’s second table of the five capitals I.–V. (iii. 135), with the cost price of each; its column headings are printed sideways, and neither scan’s OCR reads them or all its rows.]'],
        ['produced = 1103 and', 'produced = 110; and'], ['produced=610.', 'produced = 610.'], ['of which J. to V. form', 'of which I. to V. form'], ['the cardingroom,', 'the carding-room,'],
        ['would be 500=390 C+ 110 V, or 78% C+ 22% V.', 'would be 500 = 390 C + 110 V, or 78% C + 22% V.'], ['as being + of the aggregate', 'as being ⅕ of the aggregate'],
        ['equal to V+ used-up C.', 'equal to V + used-up C.'], ['is= 500;', 'is = 500;'], ['and 8418 under', 'and 8 + 18 under'], ['2+7+17=26 over', '2 + 7 + 17 = 26 over'],
        ['(iii. 1§1, 152)', '(iii. 151, 152)'], ['time—z.e., an', 'time—i.e., an'], [/(?<=[ ,])7\.e\.,/, 'i.e.,', 3],
        // Chapter III
        ['‘Tt is, however,', '“It is, however,'], ['1 |b. of gold', '1 lb. of gold'], ['of iron saken together', 'of iron taken together'],
        ['price—4o,o01 |bs.—corresponds', 'price—40,001 lbs.—corresponds'], ['(iii. 136; 1515) Teg,eage, 176).', '(iii. 136, 151, 159, 175, 176).'],
        ['but Aistorically prior', 'but historically prior'], ['contrary to all Pee tacten ol experience. It is true-that. as', 'contrary to all the facts of experience. It is true that as'],
        [' JII. 175 seq.', ' III. 175 seq.'], [' TII. 169. See also above.', ' III. 169. See also above.'], ['Ido not think', 'I do not think'], ['145, 184, 191= Jeg, “197! seq. meas and often', '145, 184, 191 seq., 197 seq., and often'],
        ['production was ro shillings', 'production was 10 shillings'],
        ['particular pricedeterminant—which', 'particular price-determinant—which'],
        // the two tables of A, B and C, as both scans read them (the OCR's 8 for the s of shillings put right), their
        // headings of two lines each in one
        ['illustrates this assumption: —-', 'illustrates this assumption:—'],
        [/:    Expended\.    Capital \|Average pro-\| Production[^]*?Total— 30 1508\. 1,500s\. 150s, 30038\./,
          'Commodity.    Expended Time.    Wages.    Capital Employed.    Average profit accruing.    Production price.\nA             10                50s.      500s.                50s.                        100s.\nB             6                 30s.      700s.                70s.                        100s.\nC             14                70s.      300s.                30s.                        100s.\nTotal—        30                150s.     1,500s.              150s.                       300s.'],
        [/Expended\.    Capital Average pro-\} Production[^]*?Total— 30 180s\. 1,500s\. 120s\. 300s\./,
          'Commodity.    Expended Time.    Wages.    Capital employed.    Average profit accruing.    Production price.\nA             10                60s.      500s.                40s.                        100s.\nB             6                 36s.      700s.                56s.                        92s.\nC             14                84s.      300s.                24s.                        108s.\nTotal—        30                180s.     1,500s.              120s.                       300s.'], ['in the Tubinger Zeitschrift', 'in the Tübinger Zeitschrift'],
        // Chapter IV
        ['in self-contra-diction', 'in self-contradiction'], ['let it be-noticed', 'let it be noticed'], ['(See Das Ge/d, Berlin', '(See Das Geld, Berlin'],
        ['Kritik, Tiibingen, 1887', 'Kritik, Tübingen, 1887'], ['just as well:-have chosen?.an example', 'just as well have chosen an example'],
        ['be disregarded”»—these', 'be disregarded”—these'], ['position of “competttion i in the system', 'position of “competition” in the system'],
        ['given by tra- _ dition.”', 'given by tradition.”'], ['these pro- _ portions', 'these proportions'],
        ['(iii. 155 in connection with il.) 17 5 Séq.):', '(iii. 155 in connection with iii. 175 seq.).'],
        // Chapter V
        ['refuge left—+the thought', 'refuge left—the thought'], ['For example, i.25; Equivalent', 'For example, i. 25; Equivalent'], ['equivalent for ro lbs.', 'equivalent for 10 lbs.'],
        ['Pid.. Po S756 aT 52.', 'Ibid., p. 575.\n\n [*] I. 52.'], ['comes down over one’s head.” 2. Even', 'comes down over one’s head.”[*] Even'],
        ['Zur Kritik der chkonomischen System von Karl Marx, P- 574-', 'Zur Kritik der ökonomischen System von Karl Marx, p. 574.'],
        ['without any arritre pensée', 'without any arrière pensée'], ['of old oaktrees', 'of old oak-trees'], [' PR 7O%\n', ' P. 576.\n'],
        ['Ibid., pp. §74, 582.', 'Ibid., pp. 574, 582.'], ['part 4, PP: §71 seq.', 'part 4, pp. 571 seq.'], ['Ibid., pp. $91 seq.', 'Ibid., pp. 591 seq.'],
        ['Lbid., BD. 550:', 'Ibid., p. 556.'], ['standpoint of hisown method', 'standpoint of his own method'], ['complementary?”!)', 'complementary?”)'],
        ['[bid., Pp. 593-', 'Ibid., p. 593.'], ['[bid., pp. 443 seq.', 'Ibid., pp. 443 seq.'], ['given (Jéid., p. 564)', 'given (Ibid., p. 564)'],
        ['Of all sorts of scienee EOS d tific systems', 'Of all sorts of scientific systems'], ['“drop of social oil”? with', '“drop of social oil” with'],
        ['ideas will result. from this', 'ideas will result from this'],
        ['according to differences Error in the Marxian System My erg of quality', 'according to differences of quality'],
        // the margin's specks read as strokes ("how- | ever", "as_ his"), and other letters the OCR misread throughout
        ['withdraws itself, how- | ever,', 'withdraws itself, however,'], ['solely dy | the actual', 'solely by the actual'], [/ \| /, ' ', 6],
        ['sufficiency as_ his wages', 'sufficiency as his wages'], ['which yields a_ higher profit', 'which yields a higher profit'], ['from the _production', 'from the production'],
        ['supply? _ Or that', 'supply? Or that'], ['and pre-_ cisely then', 'and precisely then'], ['rather indefinite - statements', 'rather indefinite statements'],
        ['(iii. 175—-6)', '(iii. 175–6)'], [/i\.¢\.,/, 'i.e.,', 2], ['appears as an © immense', 'appears as an “immense'], ['there is no » “unskilled', 'there is no “unskilled'],
        ['value. « That I have toiled', 'value. “That I have toiled'], ['to the /oéa/ capital', 'to the total capital'], ['of {£50 is added', 'of £50 is added'],
        ['proportions of g to 1,', 'proportions of 9 to 1,'], ['The /aw of value', 'The law of value'], ['could not be /adour.', 'could not be labour.'],
        ['economic expression ” (p. 577)', 'economic expression” (p. 577)'], ['1 quarter wheat = I cwt. iron', '1 quarter wheat = 1 cwt. iron'],
        // Knies's equations, their unknowns in italic (a, c), which the OCR read as signs ("@", "¢")
        ['the equation, I quarter wheat=a cwts. wild grown wood = 4 acres of virgin soil = ¢ acres', 'the equation, 1 quarter wheat = a cwts. wild grown wood = 4 acres of virgin soil = c acres'],
        ['the equation, I quarter wheat = @ cwts. of forest-grown', 'the equation, 1 quarter wheat = a cwts. of forest-grown'], ['determined @ priori by', 'determined a priori by'],
        ['“* Let us examine now', '“Let us examine now'], ['labour “* counts', 'labour “counts'], ['capitals of /ower composition', 'capitals of lower composition'],
        ['sequence, the /Jaw of value', 'sequence, the law of value'], ['labour (sic /), and', 'labour (sic!), and'], ['« What then, we ask', '“What then, we ask'],
        ['“« The salient point', '“The salient point'], [':t «The cost price', '“The cost price'], ['“<The state of the case', '“The state of the case'],
        ['internal connection —<is not apposite', 'internal connection—is not apposite'], ['(iii. 1$5, 156)', '(iii. 155, 156)'], ['“© What would Marx', '“What would Marx'],
        ['the opinion, which |I have', 'the opinion, which I have'], [/B[bdéo]hm Bawerk/, 'Böhm Bawerk', 5],
        // words both scans misread alike, or the scan alone where the witness's reading is the edition's (each read again
        // in both): a word run into the next ("asa", "atime"), a broken word's hyphen kept, the italic "this" and "value"
        // with a stroke for a letter, "one" read "ove", the references' volumes and stops, the umlauts of German titles
        ['Engl Transl. 01893, pp.- 60 seq:)', 'Engl. Transl. 1893, pp. 60 seq.)'], ['the co-opera-tive', 'the co-operative', 2],
        ['of new systems.- General', 'of new systems. General'], [/(?<= )asa(?= )/, 'as a', 4], ['It isa kind', 'It is a kind'],
        ['price of production”? (ii. 136)', 'price of production” (iii. 136)'], ['are his- ‘torically the earlier', 'are historically the earlier'],
        ['vice versd.', 'vice versâ.'], ['to an ageregate which', 'to an aggregate which'], ['a triple homceopathic dilution', 'a triple homœopathic dilution'],
        ['Zur Kritik des ok. Systems', 'Zur Kritik des ök. Systems'], ['Zur Kritik des Okonomischen Systems', 'Zur Kritik des Ökonomischen Systems'],
        ['Zur Kritik des chonomischen Systems', 'Zur Kritik des ökonomischen Systems'], ['in proper proportions” (ie 2)):', 'in proper proportions” (i. 12).'],
        ['For any ove combination', 'For any one combination'], ['proportion”?; we therefore', 'proportion”; we therefore'], ["of his funda-' mental principle", 'of his fundamental principle'],
        ['viz., unskilled - labour.', 'viz., unskilled labour.'], ['its va/ue makes', 'its value makes'], ['For atime he', 'For a time he'],
        ['In order to “get “on the track aren value', 'In order to “get on the track” of value'], ['claims for /shis idea', 'claims for this idea'],
        ['ennuyeux.’ 1 allow', 'ennuyeux.” I allow'], ['the last resort” (iu. 188)', 'the last resort” (iii. 188)'],
        ['collection of commodities’?? And', 'collection of commodities”? And'],
        // the closing double mark after Marx's inner quotation, which the witness reads (“… time and place.’” Exchange value)
        ['time and place.’ Exchange value', 'time and place.’” Exchange value'], ['the “General Sections’” of', 'the “General Sections” of'],
        // The quotation marks: the edition sets a quotation in double marks (275 pairs as the OCR reads them), a quotation
        // inside one in single (11); where the OCR read an opening double mark as a single (‘…”) or a closing one as a single
        // (“…’), with no other mark between them, the pair is double.
        [/‘(?=[^“”‘’\n]{1,200}”)/, '“', 35], [/(?<=“[^“”‘’\n]{1,200})’(?![\p{L}])/u, '”', 29],
      ],
      // the half-title before Chapter I, and the running heads, their page numbers misread as often as not ("The Question
      // of the Contradiction a7", "Error in the Marxian System rz")
      furniture: [/^KARL MARX$/, /^(?:\S{1,4} )?(?:Preface|Prejace|Introduction|Karl\]? Marx|Kar! Marx)(?: \S{1,4})?$/,
        /^[_|]?\s*(?:\S{1,4} )?(?:Theory of Value|Average Rate of Prof\w*|The Question of the Contradiction|Error in the Marxian System|Werner Sombart.?s A ?pology)(?: \S{1,4})?$/],
      licence: 'Internet Archive scan karlmarxcloseofh0000euge, a copy of the London edition (T. Fisher Unwin, 1898), '
        + 'its OCR checked word by word against the OCR of a second copy (archive.org/details/karlmarxandclos00macdgoog, the University '
        + 'of Michigan’s, scanned by Google, which the Internet Archive’s record marks as not in copyright). No transcription is used. '
        + 'Chapter II’s two tables of Marx’s five capitals (iii. 132, 135) are not reproduced: their column headings are printed '
        + 'sideways, which neither scan’s OCR reads, and a note in the text marks where each stands. The words are the edition’s; '
        + 'the edition is in the public domain in the United States and is treated as free in Ireland (rights below).',
    },
    rights: {
      us: 'pd', uk: 'pd',
      // A person whose death date was not found after a reasonable search: who, what was searched and when, and whose
      // decision it is that the edition is treated as free on that basis (checkRights).
      unknown: [{
        name: 'Alice M. Macdonald',
        searched: 'the book itself (Bonar’s preface: “Mrs. Murray Macdonald desires to express her obligations …”); the Library of Congress '
          + 'name authorities; Wikidata; the Internet Archive’s records and the Online Books Page; HathiTrust record 001309786; the History '
          + 'of Parliament and Debrett’s House of Commons (1922), on J. A. Murray Macdonald, MP, who married Alice Mary Noel in 1885; '
          + 'web searches for her obituary and family. Not reached: the Online Library of Liberty and the National Library of Ireland '
          + 'catalogue (HTTP 403); the UK probate calendar and FreeBMD (search forms needing a year of death, not submitted)',
        checked: '2026-11-07',
        decision: 'the decision of Vitruvian Manager’s editor of 7 November 2026 (“accept upon reasonable search”)',
      }],
      basis: 'Eugen von Böhm-Bawerk died on 27 August 1914 and James Bonar, who wrote the preface, on 18 January 1941, so their terms in '
        + 'Ireland and the UK (life plus 70 years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 1984 and '
        + '31 December 2011. The translator’s death date was not found after a reasonable search on 7 November 2026: Alice M. Macdonald, '
        + 'who signs as Mrs. Murray Macdonald (probably Alice Mary Macdonald, née Noel, who married J. A. Murray Macdonald in 1885), was '
        + 'looked for in the book itself, the Library of Congress name authorities, Wikidata, the Internet Archive’s records, the Online '
        + 'Books Page, HathiTrust, the History of Parliament and Debrett’s, and the newspaper and genealogy sources reachable on the web; '
        + 'the Online Library of Liberty, the National Library of Ireland catalogue and the probate indexes could not be reached. On that '
        + 'basis, by the decision of Vitruvian Manager’s editor of 7 November 2026, the translation is treated as free of copyright in '
        + 'Ireland; this is a judgement of risk, not a rule of law. The title page names Alice M. Macdonald alone as translator; Bonar’s '
        + 'preface thanks the author and Professor Wieser for revising her work in proof and Miss Louise Markup “for help in '
        + 'translation”, help acknowledged, not credited, so she is not treated as an author of the translation. Her death date was not '
        + 'found either (Wikidata and a web search for her name, 12 November 2026, found nothing); Friedrich von Wieser died in 1926. '
        + 'The translation was published in London by T. Fisher Unwin in 1898, '
        + 'and every work published before 1931 is in the public domain in the United States (HathiTrust classes the edition, record '
        + '001309786, as public domain). The text is from the Internet Archive’s scan of a copy of the London edition '
        + '(archive.org/details/karlmarxcloseofh0000euge), whose record gives no copyright status, read against a second copy '
        + '(archive.org/details/karlmarxandclos00macdgoog), the University of Michigan’s, scanned by Google, which the Internet Archive’s '
        + 'record marks as not in copyright. No transcription is used.',
      checked: '2026-11-07',
    },
    // Bonar's preface and the author's introduction share chapter 0, each under its title; five chapters numbered once
    // through, Chapter IV in three sections whose headings ("SECTION I", "SECTION 2", "SECTION 3", as both scans read
    // them) stand in it as printed. The title page, the contents and the printer's imprint go (`pages`). Chapter III's
    // two tables of the commodities A, B and C are set as tables; Chapter II's two tables of Marx's five capitals (from
    // iii. 132 and 135) are not here: their column headings are printed sideways, which neither OCR reads, and the
    // second's rows are read only in part (the text around them gives their sense and their totals); a note in brackets
    // stands in the place of each, and the edition's licence line says so.
    layout: {
      front: {
        title: 'Preface and introduction',
        pieces: [{ heading: /^PREFACE$/, title: 'Preface' }, { heading: /^INTRODUCTION$/, title: 'Introduction' }],
      },
      chapter: { heading: /^CHAPTER ([IVX]+)$/, title: 'block', count: 5 },
      notes: 'bracket', verse: false, tables: 'rows',
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES),
      // The law of value as "an overruling natural law", "the natural law of equilibrium", "a natural law of human
      // action" is a law of nature in Marx's and Böhm-Bawerk's sense, not the philosophy of law that is the lake's
      // natural law (the re-tag of 4 December 2026).
      ...untag('natural law'),
      // Bonar writes the author's name unhyphenated, "Professor Böhm Bawerk"
      'Böhm-Bawerk': 'Q311535', 'Böhm Bawerk': 'Q311535', Marx: 'Q9061', Engels: 'Q34787', Smith: 'Q9381', Ricardo: 'Q160270', Hegel: 'Q9235',
      // The book's own names for three men its cast feeds the lake without them ("local" in the cast's overrides,
      // bibliotheca/data/cast/karl-marx-and-the-close-of-his-system.json), since elsewhere the bare surnames mean others or
      // are words: Conrad Schmidt (Gibbon's Schmidt is a historian of the Mongols), Georg Adler and "Prof. Smart", William Smart.
      Schmidt: 'Q1126986', Adler: 'Q95287', Smart: 'Q8018517',
      // The author's Geschichte und Kritik der Kapitalzinstheorieen (Innsbruck, 1884), the first volume of Capital and
      // Interest, tagged as the whole title the text cites, never by its bare first word (the cast's record brings the work
      // into the lake): in full, short, and in English (chapter IV, "my History and Criticism of Theories of Capital and Interest").
      'Geschichte und Kritik der Kapitalzinstheorieen': 'Q4212911', 'Geschichte und Kritik': 'Q4212911', 'History and Criticism of Theories of Capital and Interest': 'Q4212911',
      // The ideas the Master Index has that the book names by an adjective: "the Marxian system", "the Marxian theory", "the
      // Marxian literature" (64 times) are Marxism's; "the so-called Austrian economists" (chapter V) are the Austrian school;
      // Bonar's "French Economists of the eighteenth century, who assigned it to land" (the preface) are the physiocrats.
      Marxian: 'Q7264', 'Austrian economists': 'Q203411', 'French Economists': 'Q183244',
    },
  },
  /* Wieser's Der natürliche Werth (Vienna, 1889) in Christian A. Malloch's translation, edited by William Smart: Natural
     Value (London and New York: Macmillan, 1893). Its transcriptions (Econlib's, the Online Library of Liberty's) carry
     their sites' own terms, so the text is the scan's own OCR (scan-text.mjs, `scan` with no `econlib`): the Internet
     Archive's scan of the University of California's copy, read against a second scan (Google's of a University of
     California copy, naturalvalue00smargoog), which puts the scan's misreadings right and is used for nothing else. The 1956 New York reprint is not used. Smart's
     "Analytical Table of Contents", the contents in detail, is a contents list and goes, as his "Analysis" of Capital and
     Interest does. The translator's death date was not found (rights below). */
  {
    slug: 'natural-value',
    title: 'Natural Value',
    author: { name: 'Friedrich von Wieser', qid: 'Q84482', born: 1851, died: 1926 },
    // "Mrs. Malloch", one of Smart's former students (his preface); no death date was found (rights.unknown).
    translator: { name: 'Christian A. Malloch', died: null },
    editors: [{ name: 'William Smart', died: 1915, role: 'editor; Editor’s preface, and the translation of the Author’s preface' }],
    // The work: Der natürliche Werth (Vienna, 1889). Its era runs from Menger's Grundsätze (1871), where the theory of
    // value it builds on begins, to the book.
    work: { qid: null, written: 1889, published: 1889 },
    era: [1871, 1889],
    published: 1893,
    edition: 'Christian A. Malloch’s translation, edited by William Smart (London and New York: Macmillan, 1893)',
    scan: {
      // the prefaces (10–41) and the text (52–294); not the title page, Smart's analytical table of contents (42–51) or
      // the printer's imprint
      // The witness is Google's scan of a University of California copy (naturalvalue00smargoog), whose OCR reads far
      // better than that of the University of Toronto's copy (naturalvalue00wiesuoft), which has whole pages torn into
      // letters; both are marked not in copyright.
      id: 'naturalvalue00wiesiala', pages: '10-41,52-294', witness: 'naturalvalue00smargoog',
      witnessDrop: [/^CHAP[.,]? \S+ .*\s\S{1,4}$/, /^\S{1,4} [A-Z][A-Z' ,.-]+ (?:book|BOOK|bouk) [ivxlhnIVX]+\.?$/, /^[xvil]+ (?:EDITOR|AUTHOR).?S PREFACE$/,
        /^(?:EDITOR|AUTHOR).?S PREFACE [xvil]+$/, /^\d{1,3}$/],
      // the running heads of the scan that stand below their place ("ORIGIN OF VALUE BOOK i", "132 THE IMPUTATION … BK. iii",
      // "CHAP. v AS COMPARED WITH ORDINARY VALUATION 241"), and a reader's pencilled scribbles in the margins (scribbles)
      furniture: [/^EDITOR.?S PREFACE$/, /^(?:\S{1,4} )?[A-Z][A-Z0-9' ,.:]+ (?:BOOK|BK\.|UK\.)[:.]? ?[ivxlhnIVXL1 ]{0,7}$/, /^CHAP[.,] \S{1,5}\b.*$/],
      scribbles: true,
      // words the scan lost inside a paragraph, under a scribble or a flaw, which the witness reads, go in (scan-text.mjs)
      fill: true,
      // the witness's OCR misreads more often than the scan's: a word the scan reads as a word stands, however low the
      // OCR's confidence in it ("far", "I", "resist", which the witness reads "fat", "T", "resists")
      trustScan: true,
      // a chapter's number and its title stand two lines and more apart: one heading
      headGap: 2.5,
      // the pages where the OCR lost a note's mark, ran it into a figure ("50 x 5 1.1" for "50 x 51.¹") or read it as a
      // letter ("goods l"); "h:l", the mark on a heading (Book V, Chapter XIII)
      marks: { 85: ['1.1'], 98: ['l', 'demand.2'], 111: ['l'], 150: ['8.1'], 192: [':'], 261: ['h:l'] },
      // The OCR's slips that the witness did not put right, each read again in both scans (the comments in the list say which)
      fix: [
        // The headings: the OCR reads this printing's capital R as E or K ("CHAPTEE", "KETUEN", "KICARDO'S"), a closing
        // bracket as a brace, and it lost four headings over pencilled pages or a flaw (the Author's Preface, Book I
        // Chapter IV, Book III Chapter XIX, Book V's title page; each as both the witness and the running heads give it), and
        // three chapters' numbers (Book III Chapter VI, Book V Chapter XIII, Book VI Chapter V). A title of two lines set
        // apart, and a chapter's first words run into its title, are put back where they stand.
        [/CHAP ?TE[EK](?= [IVXL]+\n)/, 'CHAPTER', 42], ['EDITOB\'S PKEFACE', 'EDITOR\'S PREFACE'],
        ['GLASGOW, 1893.\n\nIT has been said', 'GLASGOW, 1893.\n\nAUTHOR\'S PREFACE\n\nIt has been said'],
        ['F. WIESEE.', 'F. WIESER.'], ['THE ELEMENTARY THEOEY OF VALUE', 'THE ELEMENTARY THEORY OF VALUE'], ['THE OEIGIN OF VALUE', 'THE ORIGIN OF VALUE'],
        ['from hunger to love. IF we were to follow', 'from hunger to love.\n\nCHAPTER IV\nTHE SCALES OF SATIATION\n\nIf we were to follow'],
        ['THE VALUATION OF GOODS IN STOCKS. THE LAW OF MAEGINAL\n\nUTILITY THE GENERAL LAW OF VALUE', 'THE VALUATION OF GOODS IN STOCKS. THE LAW OF MARGINAL\nUTILITY THE GENERAL LAW OF VALUE'],
        [/(?<=CHAPTER [IVXL]+)\n\n(?=THE VALUATION OF GOODS IN STOCKS)/, '\n'],
        ['EXCHANGE VALUE AND NATUEAL VALUE', 'EXCHANGE VALUE AND NATURAL VALUE'],
        ['BOOK III\n\nTHE NATUEAL IMPUTATION OF THE KETUEN\n\nFEOM PEODUCTION\n\nPART I\nTHE GENEEAL PRINCIPLES OF IMPUTATION\n\nCHAPTER I\nEETUEN VALUE\n\nPkoduction goods',
          'BOOK III\nTHE NATURAL IMPUTATION OF THE RETURN FROM PRODUCTION\n\nCHAPTER I\nRETURN VALUE\n\nPART I. THE GENERAL PRINCIPLES OF IMPUTATION\n\nProduction goods'],
        ['CHAPTER III\n\nTHE SOCIALIST READING OF THE PROBLEM. THE CLAIM OF THE\n\nLABOURER TO THE ENTIRE RETURN', 'CHAPTER III\nTHE SOCIALIST READING OF THE PROBLEM. THE CLAIM OF THE\nLABOURER TO THE ENTIRE RETURN'],
        ['PEEVIOUS ATTEMPTS AT SOLUTION', 'PREVIOUS ATTEMPTS AT SOLUTION'],
        ['CHAPTER V\n\nTHE PRINCIPLE OF SOLUTION. THE PRODUCTIVE CONTRIBUTION SUPPOSE that a hunter', 'CHAPTER V\nTHE PRINCIPLE OF SOLUTION. THE PRODUCTIVE CONTRIBUTION\n\nSuppose that a hunter'],
        ['\n\nTHE PRINCIPLE OF SOLUTION (CONTINUED}. CONTRIBUTION\nAND CO-OPERATION', '\n\nCHAPTER VI\nTHE PRINCIPLE OF SOLUTION (CONTINUED). CONTRIBUTION\nAND CO-OPERATION'],
        ['THE INDIVIDUAL FACTOES OF IMPUTATION', 'THE INDIVIDUAL FACTORS OF IMPUTATION'], ['THE INDIVIDUAL FACTOKS OF IMPUTATION', 'THE INDIVIDUAL FACTORS OF IMPUTATION', 2],
        ['IMPUTATION (CONTINUED).\n\nIV. THE IMPUTATION TO COST GOODS AND TO MONOPOLY GOODS WHAT has been said', 'IMPUTATION (CONTINUED).\nIV. THE IMPUTATION TO COST GOODS AND TO MONOPOLY GOODS\n\nWhat has been said'],
        ['CHAPTER XIII\n\nTHE INDIVIDUAL FACTORS OF IMPUTATION (continued}. V.— THE IMPUTATION TO PRODUCTIVE FACTORS OF PREFERABLE\n\nQUALITY\n\nOF two production',
          'CHAPTER XIII\nTHE INDIVIDUAL FACTORS OF IMPUTATION (CONTINUED). V.—THE IMPUTATION TO PRODUCTIVE FACTORS OF PREFERABLE QUALITY\n\nOf two production'],
        ['PART II\nNATURAL LAND KENT\n\nCHAPTER XIV\nKICARDO\'S DIFFERENTIAL RENT: THE FIRST PART\n\nKicardo, in his famous', 'CHAPTER XIV\nRICARDO\'S DIFFERENTIAL RENT: THE FIRST PART\n\nPART II. NATURAL LAND RENT\n\nRicardo, in his famous'],
        ['CRITICISM OF RICAEDO\'S THEORY', 'CRITICISM OF RICARDO\'S THEORY'],
        ['PART III\nTHE NATURAL RETURN TO CAPITAL\n\nCHAPTER XVII\nTHE PRODUCTIVITY OF CAPITAL\n\n', 'CHAPTER XVII\nTHE PRODUCTIVITY OF CAPITAL\n\nPART III. THE NATURAL RETURN TO CAPITAL\n\n'],
        ['CHAPTER XVIII\n\nTHE CALCULATION OF RETURN TO CAPITAL IN PRIMITIVE AND\n\nIN DEVELOPED ECONOMIES', 'CHAPTER XVIII\nTHE CALCULATION OF RETURN TO CAPITAL IN PRIMITIVE AND\nIN DEVELOPED ECONOMIES'],
        ['developed modern capital?\n\nWE have said that capital', 'developed modern capital?\n\nCHAPTER XIX\nTHE IMPUTATION OF GROSS RETURN AND OF NET RETURN\n\nWe have said that capital'],
        ['BOOK IV\n\nTHE NATURAL VALUE OF LAND, CAPITAL,\n\nAND LABOUR', 'BOOK IV\nTHE NATURAL VALUE OF LAND, CAPITAL,\nAND LABOUR'],
        ['CAPITAL\n(CONTINUED}. II. — THE RATE OF INTEREST', 'CAPITAL\n(CONTINUED). II.—THE RATE OF INTEREST'],
        ['CHAPTER IV\n\nTHE VALUE OF CAPITAL AND THE INTEREST ON CAPITAL (continued).      III. THE LAW OF THE UNIFORM CALCULATION\n\nOF THE INTEREST RATE',
          'CHAPTER IV\nTHE VALUE OF CAPITAL AND THE INTEREST ON CAPITAL (CONTINUED). III.—THE LAW OF THE UNIFORM CALCULATION OF THE INTEREST RATE'],
        ['CHAPTER V\n\nTHE VALUE OF CAPITAL AND THE INTEREST ON CAPITAL (con-\n\nTINUED).      IV. CHANGE IN THE RATE OF INTEREST',
          'CHAPTER V\nTHE VALUE OF CAPITAL AND THE INTEREST ON CAPITAL (CONTINUED). IV.—CHANGE IN THE RATE OF INTEREST'],
        ['(CONTINUED). V. — THE VALUATION OR FIXED CAPITAL', '(CONTINUED). V.—THE VALUATION OF FIXED CAPITAL'], ['(CONTINUED). VI. — CAPITALISATION', '(CONTINUED). VI.—CAPITALISATION'],
        ['INTEREST ON THE CONSUMPTION LOAN. HOUSE EEXT', 'INTEREST ON THE CONSUMPTION LOAN. HOUSE RENT'],
        ['\n\nCHAPTER I\nTHE LAW OF COSTS\n\n', '\n\nBOOK V\nTHE NATURAL COST VALUE OF PRODUCTS\n\nCHAPTER I\nTHE LAW OF COSTS\n\n'],
        ['THE LAW OF COSTS AND THE GENEKAL LAW OF VALUE', 'THE LAW OF COSTS AND THE GENERAL LAW OF VALUE'], ['Whatevek economic', 'Whatever economic'],
        [/\(CONTINUED\}/, '(CONTINUED)', 5],
        ['THE SEKVICE OF INDIVIDUAL ECONOMIC VALUE IN\nNATIONAL ECONOMY L', 'THE SERVICE OF INDIVIDUAL ECONOMIC VALUE IN\nNATIONAL ECONOMY'],
        ['VALUE IN THE NATUKAL ECONOMY OF THE STATE', 'VALUE IN THE NATURAL ECONOMY OF THE STATE'],
        ['\n\nPRINTED BY R. & R. CLARK, EDINBURGH.\n', '\n'],
        // a book's or a chapter's title set apart from its number, and a title's second line from its first
        [/(?<=^(?:BOOK|CHAPTER) [IVXL]+)\n\n(?=[A-Z][^a-z\n]*$)/m, '\n', 5],
        [/(?<=^(?:BOOK|CHAPTER) [IVXL]+\n[A-Z][^a-z\n]*(?: THE| AND| OF| IN|,))\n\n(?=[A-Z][^a-z\n]*$)/m, '\n', 1],
        // The capital R read as E, K, B or P in the text too ("Eicardo", "Eobinson"), "w" read as "Av", and the shelf's
        // spelling of the Austrians' names, which this OCR reads without the umlaut or with another letter for it
        [/(?<![\p{L}])[EKBP](?=icardo)/u, 'R', 27], [/Pdcardo|Pueardo/, 'Ricardo', 2],
        ['Eegeln', 'Regeln'], [/(?<![\p{L}])Eent(?![\p{L}])/u, 'Rent', 2], ['Eobinson', 'Robinson', 3], ['Eodbertus', 'Rodbertus', 2], ['Natural Ptights', 'Natural Rights'],
        [/(?<![\p{L}])Av(?=ho|ill|ith|orn)(?=\p{Ll}+(?![\p{L}]))/u, 'w', 6],
        [/Bb'hm-Bawerk/, 'Böhm-Bawerk', 2], [/(?<![\p{L}])B[bo]hm(?![\p{L}])/u, 'Böhm', 29], ['Böhm - Bawerk', 'Böhm-Bawerk', 4],
        [/(?<![\p{L}])(?:Monger|Meuger)(?=[’',.]|\s)/u, 'Menger', 3],
        [/Thtinen|Thiinen/, 'Thünen', 8], ['Isolirtcr', 'Isolirter'], [/Urspntng|Urspruny/, 'Ursprung', 2], [/Werthcs/, 'Werthes', 3],
        ['Gnindsdtze', 'Grundsätze'], ['Grundsdtze der Volkswirthschaftslehre', 'Grundsätze der Volkswirthschaftslehre'],
        ['oiir', 'our'], ['iised.', 'used.'], ['witli', 'with'], ['eacli', 'each'], [/(?<![\p{L}])rny(?![\p{L}])/u, 'my'], [/(?<![\p{L}])rne(?![\p{L}])/u, 'me', 1],
        ['the whole worjd according', 'the whole world according'], ['oll\'enee', 'offence'], ['measured fret1 trade', 'measured free trade'],
        ['costs of tinfactory\'s products', 'costs of the factory\'s products'], ['decide for them!I In the end', 'decide for them! In the end'],
        ['no part of free goods receives value;J neither', 'no part of free goods receives value; neither'],
        // the Author's Preface and its notes: two notes the OCR ran together, the mark of the second lost; the titles' letters
        ['and Leon Walras Gossen\'s statement', 'and Leon Walras.[*] Gossen\'s statement'], ['Vienna, 1871. 5 fiUments d\'economie politique pure ou Theorie de', 'Vienna, 1871.\n\n [*] Éléments d\'économie politique pure ou Théorie de'],
        ['Lausanne, 1874-77. — Thtorie mathtmatique de', 'Lausanne, 1874–77.—Théorie mathématique de'], ['Lausanne, 1883. — Thtorie de la Monnaie', 'Lausanne, 1883.—Théorie de la Monnaie'],
        ['his “concrete Gcbrauchswerth”', 'his “concrete Gebrauchswerth”'], ['emolumentum qfferre suinmae bonorum', 'emolumentum afferre summae bonorum'],
        ['des menschlichen Verlxhrs und dsr daraus fliessenden Regelnfur das', 'des menschlichen Verkehrs und der daraus fliessenden Regeln für das'],
        ['Leerboek der staathuishaiuikunde', 'Leerboek der staathuishoudkunde'], ['Principes d\'iconomie politique', 'Principes d\'économie politique'],
        ['Mathematische Begriindung dcr Volkswirthschaftslehrc', 'Mathematische Begründung der Volkswirthschaftslehre'], ['Grundziige der Theorie des wirthschaftlichen Giiterwerths. Conrad\'s Jahrbiicher', 'Grundzüge der Theorie des wirthschaftlichen Güterwerths. Conrad\'s Jahrbücher'],
        ['His Untwicldung der Gesetze des menscklicken Verkehrs und der darausfiiessenden Regeln fur', 'His Entwicklung der Gesetze des menschlichen Verkehrs und der daraus fliessenden Regeln für'],
        ['a Copernicau fame Any one', 'a Copernican fame. Any one'], ['Journal des Ewrwmutes', 'Journal des Economistes'],
        ['de la Richesse et de I\'Origine de la Valeur', 'de la Richesse et de l\'Origine de la Valeur'], ['Dupuit\'s De I\'influence des Peages', 'Dupuit\'s De l\'influence des Péages'],
        // Book I. Chapter III, pp. 8–9 of the edition: the scan's copy has a long pencilled note over these lines, which the
        // OCR broke into pieces and in part lost; they are as the witness reads them, its slips put right
        ['merit of having independently of each other', 'merit of having, independently of each other'],
        ['was published in Brunswick in 854, but it almost entirely disappeared from sight in Germany although', 'was published in Brunswick in 1854, but it almost entirely disappeared from sight in Germany, although'],
        ['as of its faults — both of which are great.', 'as of its faults, — both of which are great.'],
        [/Jevons, in the introduction to the I edition[^]*?\n\nwants, which recur periodically, as, for instance, the /,
          'Jevons, in the introduction to the second edition of his Theory of Political Economy, and also Walras, in an essay which appeared in the Journal des Economistes in 1885, have given somewhat detailed accounts of both book and author. Economics owes a great debt to Gossen, and it is with this feeling that I call the law of the satiation of want Gossen\'s Law, although my statement of it is not entirely in accordance with his.\n\nIt scarcely requires illustration. Gossen himself added to its clearness by the following addition. Alongside of the weakening effect which continued satisfaction has upon desire, we find also, in certain circumstances, the opposite tendency; that the desire grows by repetition and exercise, inasmuch as it is thus developed, gets to know itself, its own end and its own means, becomes purified and elevated. Thus, during the period of development, the law of diminishing desire meets with an opposite tendency, and the law applies unlimitedly only to wants which are entirely developed. Granting this, however, it applies to every want without exception.\n\nThere can be no doubt that it applies to those coarser material wants, which recur periodically, as, for instance, the '],
        // Book III, Chapter IV: its third note run into the second, its mark read as a figure
        ['return of 10. - The other attempts at solution', 'return of 10.\n\n [*] The other attempts at solution'], ['secured by its possession.2\n', 'secured by its possession.[*]\n'],
        // Book III, Chapter XII: a short note set centred, which the OCR took for a heading
        ['calculations of cost.1 They', 'calculations of cost.[*] They'], ['\n\n, * SEE BELOW, BOOK V.\n\n', '\n\n [*] See below, Book V.\n\n'],
        // specks, stray signs and broken letters of the scan, each read again in the witness
        ['spoken of as “want }>: the want as', 'spoken of as “want”: the want as'], ['because its ^usefulness is', 'because its usefulness is'],
        ['the community has had, \\we may assume,', 'the community has had, we may assume,'],
        ['\n\n,•*\n\n', '\n\n'], ['accurately describes ^^o\\ne trade', 'accurately describes one trade'], ['according to Menger*s definition', 'according to Menger\'s definition'],
        [/(?<=the wounds of poverty\.\[\d+\]) «\./, ''], ['\n\n• No productive', '\n\nNo productive'], ['if lie did not know. Happily', 'if he did not know. Happily'],
        ['calculating the contributions. «', 'calculating the contributions.'],
        ['greater “rentability “• —to use', 'greater “rentability”—to use'], ['\n\n*/ t/\n\n', '\n\n'], ['to touch at* least upon', 'to touch at least upon'],
        ['the interest is -£$g of the capital value', 'the interest is 1/20 of the capital value'], ['must first be made from* the gross', 'must first be made from the gross'],
        ['The conflict which \\we may observe', 'The conflict which we may observe'], ['paves the way for\\ \\ politics', 'paves the way for politics'],
        ['exemption from the * physical', 'exemption from the physical'],
        ['Whence do things get their value-?', 'Whence do things get their value?'],
        // figures the OCR read with spaces between their digits, and an x read as "a?"
        ['the successful result at 1 0 0; all', 'the successful result at 100; all'], ['lies in the equation a?+y = 100.', 'lies in the equation x + y = 100.'],
        ['residual value of 1 0 0 transformed', 'residual value of 100 transformed'], ['If a return of 1 0 5 can be', 'If a return of 105 can be'],
        ['THE INTEREST ON CAPITAL\n\n(CONTINUED). V.—THE VALUATION OF FIXED CAPITAL', 'THE INTEREST ON CAPITAL\n(CONTINUED). V.—THE VALUATION OF FIXED CAPITAL'],
        ['to indi- A\'idual factors', 'to individual factors'], ['originating;\n\nf JL \' O O from value', 'originating from value'], ['Die Positive TJicorie des', 'Die Positive Theorie des'],
        ['according to tlu> measure', 'according to the measure'], ['Böhm-Bawerk\'s Wcrth, p. 510', 'Böhm-Bawerk\'s Werth, p. 510'], ['too\'great as regards', 'too great as regards'],
        // Book I
        ['viz. sixteen (S x 2 and 4 x 4)', 'viz. sixteen (8 x 2 and 4 x 4)'], ['“Werth des Ictztcn Atoms”', '“Werth des letzten Atoms”'], ['“<Final degree of utility,”', '“Final degree of utility,”'],
        ['dernier bcsoin satis/ait (rarett)”', 'dernier besoin satisfait (rareté)”'], ['plays the r6le so readily', 'plays the rôle so readily'], ['own raison d\'etre', 'own raison d\'être'],
        ['“value in use” (Gebrauchswcrth)', '“value in use” (Gebrauchswerth)'], ['Werththeorien und Jferthgesclz, in Conrad\'s Jahrbucfier', 'Werththeorien und Werthgesetz, in Conrad\'s Jahrbücher'],
        ['common Productionsvei^wandt, which', 'common Productionsverwandt, which'], ['is paid 1 5s. a week', 'is paid 15s. a week'],
        // Book I, Chapter X: the tables of a stock of eleven goods, as both scans read their figures (3 x 8, which both read
        // "8x8", as the product 24 under it has it); the third table's label, set beside a brace, neither scan reads, and its
        // two rows of figures stand without it
        ['When he has 123456789 10 11\n\nthe value is 1x10 2x9 8x8 4x7 5x6 6x5 7x4 8x3 9x2 10x1 11x0 units of value.\n\n= 10 18 24 28 30 30 28 24 18 10 0',
          'When he has    1    2    3    4    5    6    7    8    9    10    11    goods,\nthe value is    1 x 10    2 x 9    3 x 8    4 x 7    5 x 6    6 x 5    7 x 4    8 x 3    9 x 2    10 x 1    11 x 0    units of value.\n    =    10    18    24    28    30    30    28    24    18    10    0'],
        ['With 123456789 10 11 goods, there will be 10 9876543210 units of value.', 'With    1    2    3    4    5    6    7    8    9    10    11    goods,\nthere will be    10    9    8    7    6    5    4    3    2    1    0    units of value.'],
        [/With 12 34 5 67 89 10 11 goods, \* hne>talho 19 27 34 40 45 49 52 54 55 55 f ™j\* mentis \( \(10\+9\)\(19\+8\)\(27\+'7\)\(34\+6\)<40\+5\)\(45\+4\)\(49\+3\)\(52\+2\)\(54\+1\)\(55\+0\)1 vaiue /,
          'With    1    2    3    4    5    6    7    8    9    10    11    goods,\n    10    19    27    34    40    45    49    52    54    55    55\n    (10 + 9)    (19 + 8)    (27 + 7)    (34 + 6)    (40 + 5)    (45 + 4)    (49 + 3)    (52 + 2)    (54 + 1)    (55 + 0)\n\n'],
        ['With a stock of 1 23456789 10 H goods, the minus is 0 1 3 6 10 15 21 28 36 45 55 units of value.', 'With a stock of    1    2    3    4    5    6    7    8    9    10    11    goods,\nthe minus is    0    1    3    6    10    15    21    28    36    45    55    units of value.'],
        ['123456789 10 11 GOODS.\n\nPositive ( +) 10 19 27 34 40 45 49 52 54 55 55 units of value. Negative (-) 0 1 3 6 10 15 21 28 36 45 55\n\nResidual ( +) 10 18 24 28 30 30 28 24 18 10 0',
          '    1    2    3    4    5    6    7    8    9    10    11    goods.\nPositive (+)    10    19    27    34    40    45    49    52    54    55    55    units of value.\nNegative (−)    0    1    3    6    10    15    21    28    36    45    55\nResidual (+)    10    18    24    28    30    30    28    24    18    10    0'],
        // Book III, Chapter V: the equations, which the OCR set in capitals as a heading; Chapters XIV and XV, Ricardo's
        // returns, set in capitals the same way, the ditto marks as the witness reads them and the sign "∴" as the scan does
        ['equation x + y = 100, the following:—\n\nX + Y = 100.\n2Z + 3Z = 290.\n4Y + 5Z = 590.', 'equation x + y = 100, the following:—\n\nx + y = 100.\n2x + 3z = 290.\n4y + 5z = 590.'],
        ['equalition: — x + y=IQQ.', 'equalition: — x + y = 100.'],
        // the low-confidence words where the witness's reading is the edition's ("for", "class", "account", "gives",
        // "land", "off"), and the readings both scans have wrong ("Ursprung and", "Ib." for lb., "into Banks")
        ['Wieser\'s Ursprung and Hauptgesetze', 'Wieser\'s Ursprung und Hauptgesetze'], ['the things far which they exchange', 'the things for which they exchange'],
        ['Ib. of coal', 'lb. of coal', 2], ['confined to the c/a*.s of which', 'confined to the class of which'], ['as well on count of the peculiarities', 'as well on account of the peculiarities'],
        ['into Ranks, and value', 'into ranks, and value'], ['he divides oft\' all those', 'he divides off all those'], ['and wives him at the same time', 'and gives him at the same time'],
        ['The more fertile laud, the land', 'The more fertile land, the land'], ['in Book I. chapter XL\n', 'in Book I. chapter xi\n'],
        ['OF THE 1ST QUALITY PRODUCE A RETURN OF 120 QRS. WITH A VALUE OF £240,\nOF THE 2ND „ „ „ 100 „ “ “200,\nOF THE 3RD „ „ “80 „ „ “160,',
          'of the 1st quality produce a return of 120 qrs. with a value of £240,\nof the 2nd    „    „    „    100    „    „    „    200,\nof the 3rd    „    „    „    80    „    „    „    160,'],
        ['TO A FIRST £200 OF EXPENSES THE RETURN IS 120 QRS., AND THE VALUE £240.\n\nto a second £200 “ “100 “    „    200.\n\n~7\\ TO £400 ~ ~ 220 “ ~ 440L\nTO A THIRD £200 „ 80 “ „ 160.\n. \'. TO £600 ~ ~ 300 “ ~ 600T',
          'to a first £200 of expenses the return is 120 qrs., and the value £240.\nto a second £200    „    „    100    „    „    200.\n∴ to £400    „    „    220    „    „    440.\nto a third £200    „    „    80    „    „    160.\n∴ to £600    „    „    300    „    „    600.'],
        ['combination 10a-|- 1 Ob + lOc possesses', 'combination 10a + 10b + 10c possesses'],
        // the per cent sign, which the OCR reads "°/Q" or "°/o"; stops the OCR read in specks before a word or between two;
        // compounds whose hyphen it set apart, and a dash it read as a hyphen; "chap." read "chap,"; and other letters
        // both scans or the scan alone misread ("u-nits", "hy", "riot", "versd" for the italic â of "vice versâ")
        [/°\/[Qo]/, '%', 12], ['the sensation .of. want', 'the sensation of want'], [/(?<= )\.(?=\p{Ll})/u, '', 6], [/(?<=\p{Ll}) \.(?= \p{Ll})/u, '', 2],
        ['high - water', 'high-water'], ['would - be buyers', 'would-be buyers'], ['newly - acquired', 'newly-acquired'], ['over - congested', 'over-congested'],
        ['re - employed', 're-employed'], ['far - reaching', 'far-reaching'], ['employing it productively - cannot', 'employing it productively — cannot'],
        ['non- satisfaction', 'non-satisfaction'], ['inter- competition', 'inter-competition'], ['consumption- wealth', 'consumption-wealth'],
        ['income- winning', 'income-winning'], ['high- water', 'high-water'], ['once- established', 'once established'], ['exceptional circumstances- that', 'exceptional circumstances that'],
        ['10 u-nits', '10 units'], ['choice of obje\'cts', 'choice of objects'], ['their own\'utility', 'their own utility'], ['lOa+lOb+lOc', '10a + 10b + 10c', 2],
        ['overwhelmingly large,- — as a rule, and in the] long run', 'overwhelmingly large, — as a rule, and in the long run'], ['possible return of £200.- From', 'possible return of £200. From'],
        ['or hy calculating', 'or by calculating'], ['riot having', 'not having'], ['so longas', 'so long as'], ['its rdle', 'its rôle'],
        ['vice, versd', 'vice versâ'], ['vice versd', 'vice versâ', 4], [/(?<=Book [IV]+\. )chap, (?=[xvil]+\b)/, 'chap. ', 10],
        ['Principles of Economics, “2nd edit.', 'Principles of Economics, 2nd edit.'], ['Isolirter Stoat', 'Isolirter Staat'],
        // Book IV, Chapter II's title of two lines, its item "I. DISCOUNTING" on the second: one title with its stop, as
        // Book III, Chapter IX's "THE INDIVIDUAL FACTORS OF IMPUTATION. I. SUPPLY" is printed
        ['THE INTEREST ON CAPITAL\nI. DISCOUNTING\n', 'THE INTEREST ON CAPITAL. I. DISCOUNTING\n'],
        // Book II, Chapter II: a speck both scans read as "1" in the broken word, and the first note's mark, read "l",
        // left against its word; a dash read as a hyphen, a compound broken at a line's end and set apart, and a
        // pencilled stroke read as letters ("ol w"), each read again in the witness
        ['possessions other- 1 wise', 'possessions otherwise'], ['other goods l[', 'other goods['], ['up grade,”- and', 'up grade,” — and'],
        ['Böhm- Bawerk', 'Böhm-Bawerk', 2], ['influences ol w national', 'influences of national'],
      ],
      licence: 'Internet Archive scan naturalvalue00wiesiala, the University of California’s copy of the London edition (Macmillan, 1893), '
        + 'its OCR checked word by word against the OCR of a second scan (archive.org/details/naturalvalue00smargoog, a University of '
        + 'California copy scanned by Google); the Internet Archive’s records mark both as not in copyright. No transcription is used. The words are the edition’s; '
        + 'the edition is in the public domain in the United States and is treated as free in Ireland (rights below).',
    },
    rights: {
      us: 'pd', uk: 'pd',
      unknown: [{
        name: 'Christian A. Malloch',
        searched: 'the book itself (Smart’s preface: the translation was put “into the hands of one of my former students”, and “the translation '
          + 'is Mrs. Malloch’s”); the Library of Congress name authorities (nr94005253, “Malloch, Christian”, no dates; its sources Lyrics from '
          + 'the French, 1919, and the British Library catalogue); the University of Pennsylvania’s catalogue; Wikidata; the Online Books Page; '
          + 'HathiTrust records 006593883, 103385327 and 009077899; web searches for her with Glasgow, Queen Margaret College and Smart. Not '
          + 'reached: the Archives Hub description of Smart’s papers (did not load); the UK probate calendar (a search form needing a year of '
          + 'death, not submitted)',
        checked: '2026-11-07',
        decision: 'the decision of Vitruvian Manager’s editor of 7 November 2026 (“accept upon reasonable search”)',
      }],
      basis: 'Friedrich von Wieser died on 22 July 1926 and William Smart, who edited the translation, wrote its preface and translated the '
        + 'author’s, on 19 March 1915, so their terms in Ireland and the UK (life plus 70 years: Copyright and Related Rights Act 2000, s.24; '
        + 'CDPA s.12) ended on 31 December 1996 and 31 December 1985. The translator’s death date was not found after a reasonable search on '
        + '7 November 2026: Christian A. Malloch (Mrs. Malloch, a former student of Smart’s, perhaps the Christian Malloch of Lyrics from the '
        + 'French, 1919) was looked for in the book itself, the Library of Congress name authorities, the University of Pennsylvania’s '
        + 'catalogue, Wikidata, the Online Books Page, HathiTrust, and the sources reachable on the web; the Archives Hub description of '
        + 'Smart’s papers did not load and the probate indexes could not be searched. On that basis, by the decision of Vitruvian Manager’s '
        + 'editor of 7 November 2026, the translation is treated as free of copyright in Ireland; this is a judgement of risk, not a rule of '
        + 'law. The translation was published in London and New York by Macmillan in 1893, and every work published before 1931 is in the '
        + 'public domain in the United States (HathiTrust classes the edition, records 006593883 and 103385327, as public domain). The text '
        + 'is from the Internet Archive’s scan of the University of California’s copy (archive.org/details/naturalvalue00wiesiala), read '
        + 'against a second scan (archive.org/details/naturalvalue00smargoog), a University of California copy scanned by Google; the '
        + 'Internet Archive’s records mark both as not in copyright. No transcription is used.',
      checked: '2026-11-07',
    },
    // Smart's preface (0, Glasgow, 1893) and the author's (1, translated by Smart); six books of chapters numbered within
    // each (n = book × 100 + chapter), Book III's nineteen in three parts, each part's heading ("PART II", and its title)
    // opening its first chapter, as printed.
    layout: {
      end: /^THE END$/,
      sections: [
        { heading: /^EDITOR.S PREFACE$/, n: 0, title: 'Editor’s preface' },
        { heading: /^AUTHOR.S PREFACE$/, n: 1, title: 'Author’s preface' },
      ],
      part: { heading: /^BOOK ([IVX]+)$/, label: 'Book', title: 'block', count: 6 },
      chapter: { heading: /^CHAPTER ([IVXL]+)$/, title: 'block', within: true, count: 66 },
      // (the name keeps its capital in Book III, Chapter XVI's title, "CRITICISM OF RICARDO'S THEORY", though the text
      // writes it with its curled apostrophe only: titleCase looks a word up with either form)
      notes: 'bracket', verse: false, tables: 'rows',
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES),
      // "At liberty to purchase" (LIBERTY_IDIOMS) and "the only liberty I have taken" are leave, not liberty (the re-tag of 4 December 2026).
      ...untag(...LIBERTY_IDIOMS, 'liberty I have taken'),
      'Böhm-Bawerk': 'Q311535', Menger: 'Q84177', Smith: 'Q9381', Ricardo: 'Q160270', Marx: 'Q9061', Malthus: 'Q13526',
      // Jevons's "paper before the British Association" is no material; Walras's Éléments are not Euclid's
      ...untag('paper', 'Éléments', 'Elements'),
      // The book's own forms of men and things the lake has (the cast of 6 December 2026): "the classical theory of Mill"
      // and "Cairnes's attack on Mill" (John Stuart Mill); "Marshall, Principles of Economics" and "Marshall's
      // Principles" in Smart's notes (Alfred Marshall); "the mathematician Daniel Bernoulli … Bernoulli maintains";
      // Proudhon's antinomy of value; the Phoenicians of the fable of glass; "European consumption"; the editor's
      // signature in capitals; the school the editor's preface names four times, whose lake entry is "Austrian school".
      Mill: 'Q50020', Marshall: 'Q13529', Bernoulli: 'Q122366', Proudhon: 'Q5749', Phoenicians: 'Q41642', European: 'Q46',
      'WILLIAM SMART': 'Q8018517', 'Austrian School': 'Q203411',
      // Smart's "Professor Wieser", three times: the cast, which reads the book without its own entities, sees the whole
      // name, and the reader, which tags "Wieser", would leave "Professor" standing alone
      'Professor Wieser': 'Q84482',
      // Menger's Grundsätze as note 4 spells it (the lake's alias has the later spelling, Volkswirtschaftslehre), and
      // Böhm-Bawerk's Geschichte und Kritik der Capitalzinstheorien (1884), "translated as Capital and Interest"; the
      // bare words of either title are never tagged.
      'Grundsätze der Volkswirthschaftslehre': 'Q4338113', 'Geschichte und Kritik der Capitalzinstheorien': 'Q4212911',
      // Smart's note of 1893 cites Marshall's Principles of Economics (1890), whose words the lake gives to Menger's
      // Grundsätze (its English title); Marshall's book is after the book's own year, so the cast cannot feed it.
      ...untag('Principles of Economics'),
      // the cast's local names (the overrides' notes say who each is)
      Sax: 'Q85337', Conrad: 'Q86753', Senior: 'Q687552', Pierson: 'Q1375247', Torrens: 'Q1346375', Faust: 'Q332885',
      PRAG: 'Q1085', GLASGOW: 'Q4093', Cairnes: 'Q324037',
    },
  },
  /* Mill's On Liberty (London: John W. Parker, 1859), in the Walter Scott Publishing Co.'s edition with William Leonard
     Courtney's introduction, signed "London, July 5th, 1901": Project Gutenberg eBook #34901. The words are Mill's and
     Courtney's alone. */
  {
    slug: 'on-liberty',
    title: 'On Liberty',
    author: { name: 'John Stuart Mill', qid: 'Q50020', born: 1806, died: 1873 },
    translator: null,
    editors: [{ name: 'W. L. Courtney', died: 1928, role: 'introduction (1901)' }],
    // The work: published in 1859 (Courtney's introduction says so, and that its revision was never finished). Its era
    // runs from 1851, the year of the Maine Law it argues against and of Mill's marriage to Harriet Taylor, with whom he
    // planned it (the introduction), to the introduction's own year.
    work: { qid: 'Q1055881', written: 1859, published: 1859 },
    era: [1851, 1901],
    gutenberg: 34901,
    published: 1901,
    edition: 'the Walter Scott Publishing Co.’s edition, with an introduction by W. L. Courtney',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'John Stuart Mill died on 8 May 1873 and W. L. Courtney, who wrote the introduction, on 1 November 1928 (Wikidata Q50020 and '
        + 'Q8014491; Wikisource gives the same years), so the last term in Ireland and the UK (life plus 70 years: Copyright and Related '
        + 'Rights Act 2000, s.24; CDPA s.12) ended on 31 December 1998. The text is the Walter Scott Publishing Co.’s edition (London and '
        + 'Felling-on-Tyne), whose title page has no year and whose introduction is dated 5 July 1901, and every work published before 1931 '
        + 'is in the public domain in the United States. The Project Gutenberg licence allows the text to be used freely once its header, '
        + 'footer and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-12-16',
    },
    // The position: VM's Politics course teaches Mill by this book, "John Stuart Mill, in On Liberty (1859), defended
    // individual freedom limited only by the harm principle", in its unit on the centre (fe/learning/politics.md, "Centre ·
    // Liberal centrism and the Third Way", "Thinkers of the centre"), and the Master Index tags him so by that unit
    // (lake/scripts/thinkers.mjs). No other source is cited.
    positions: [{ value: 'Centre', by: 'vm-course', source: null }],
    // Mill's dedication to his wife, Courtney's introduction in three numbered parts, and the epigraph from Humboldt
    // under the book's own title share chapter 0; then the five chapters, each with its title in capitals in the block
    // after its number. The title page and the contents go (`start`, `skip`); the epigraph, which the file sets just
    // before the half-title "ON LIBERTY.", is put just after it (`fix`), so that it stands under the book's title and not
    // under Courtney's name. The fourteen notes, numbered through the book, are listed under "FOOTNOTES:" at each
    // chapter's end (`notes`: 'end').
    layout: {
      start: /^_To the beloved and deplored memory/,
      fix: [['The grand, leading principle, towards which every argument\nunfolded in these pages directly converges, is the absolute and\nessential importance of human development in its richest\ndiversity.--WILHELM VON HUMBOLDT: _Sphere and Duties of\nGovernment_.\n\n\n\n\nON LIBERTY.\n',
        'ON LIBERTY.\n\nThe grand, leading principle, towards which every argument\nunfolded in these pages directly converges, is the absolute and\nessential importance of human development in its richest\ndiversity.--WILHELM VON HUMBOLDT: _Sphere and Duties of\nGovernment_.\n']],
      skip: [{ from: /^CONTENTS\.$/, to: /^ON LIBERTY\.$/ }],
      front: {
        title: 'Dedication and introduction',
        pieces: [{ heading: /^INTRODUCTION\.$/, title: 'Introduction' }, { heading: /^ON LIBERTY\.$/, title: 'On Liberty' }],
      },
      chapter: { heading: /^CHAPTER ([IVX]+)\.$/, title: 'next', count: 5 },
      notes: 'end', verse: false,
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      // The author, his father ("the elder Mill") and his wife as Courtney's introduction names them; his brother George
      // has no entry. "Mr. Taylor's house" is her first husband's.
      Mill: 'Q50020', 'elder Mill': 'Q271666', 'George Mill': null,
      'Mrs. Taylor': 'Q240782', 'Mrs. John Taylor': 'Q240782', 'Mrs. Mill': 'Q240782',
      // The book by its own title ("Mill wrote his Liberty", "the treatise on Liberty", "the tract on Liberty", "Mill's
      // Liberty"), and the half-title over the epigraph; the "Liberty of the Will" Mill sets aside is free will, not the
      // liberty he writes of, and the doctrine opposed to it, "Philosophical Necessity", determinism.
      'On Liberty': 'Q1055881', ...at('Liberty', 'Q1055881', 'c00-p05', 'c00-p08#1', 'c00-p08#2', 'c00-p15', 'c00-p19#1', 'c00-p19#2', 'c00-p20#1', 'c00-p20#2'),
      'Liberty of the Will': null, 'Philosophical Necessity': 'Q131133',
      'Miss Harriet Martineau': 'Q234570', 'Emperor Marcus Aurelius': 'Q1430', 'Baron Wilhelm von Humboldt': 'Q77888', Bombay: 'Q1156',
      'Walter Scott': null, // the publisher of the Life the first note cites, not the novelist
      // Mill's other works as the introduction names them, and Carlyle's French Revolution, whose manuscript was burnt in
      // Mill's keeping (twice; once, in Chapter I, the words are the event). "Unsettled Questions in Political Economy" is
      // tagged whole.
      'Political Economy': 'Q5946782', 'System of Logic': 'Q4659938', ...at('Logic', 'Q4659938', 'c00-p05#2', 'c00-p19'),
      'Essays on Unsettled Questions in Political Economy': 'Q5399415', 'Subjection of Women': 'Q3407659',
      ...at('French Revolution', 'Q7735255', 'c00-p05', 'c00-p09'),
      'Philosophie Positive': 'Q3490518', 'Traité de Politique Positive': 'Q3509336', Apologia: 'Q273668',
      'George Barnwell': 'Q7748056',
      // People by the names the book gives them. Humboldt is Wilhelm, who wrote the Sphere and Duties of Government, never
      // Alexander, whom the lake gives the bare surname; Bentham is Jeremy in Chapter V ("preappointed evidence") and his
      // brother the general in the introduction; "Antoninus" and "Marcus Antoninus" are Marcus Aurelius.
      Humboldt: 'Q77888', 'Von Humboldt': 'Q77888', 'Wilhelm von Humboldt': 'Q77888',
      Bentham: 'Q60887', 'Sir Samuel Bentham': 'Q464168',
      Carlyle: 'Q151403', 'Mrs. Carlyle': 'Q6152913', Grote: 'Q1364848', 'Mrs. Grote': 'Q5664138', 'Mrs. Austin': 'Q519645',
      Roebuck: 'Q6219504', 'W. J. Fox': 'Q1755603', 'Harriet Martineau': 'Q234570', 'W. H. Smith': 'Q176472',
      'Dr. Bain': 'Q384882', 'Dr. Garnett': 'Q718512', Comte: 'Q12718', Coleridge: 'Q82409', Michelet: 'Q310791',
      Tennyson: 'Q173869', Guizot: 'Q157324', Hume: 'Q37160', Ricardo: 'Q160270', Egeria: 'Q582268', Sterling: 'Q6259067', 'Lord Stanley': 'Q332789',
      Rousseau: 'Q6527', Locke: 'Q9353', Kant: 'Q9312', 'Dr. Johnson': 'Q183266', 'de Tocqueville': 'Q140694',
      'Marcus Antoninus': 'Q1430', Antoninus: 'Q1430', Constantine: 'Q8413', Luther: 'Q9554', Calvin: 'Q37577',
      'Charles II': 'Q122553', 'Queen Mary': 'Q82674', 'Queen Elizabeth': 'Q7207', 'Saint Paul': 'Q9200', 'St. Paul': 'Q9200',
      Tudors: 'Q101978', Newtonian: 'Q935', Goethian: 'Q5879', Fichtean: 'Q102585', ...at('Knox', 'Q189937', 'c02-p34'),
      // Faiths and schools by their adherents or their adjective, as the Manifesto's "Christian" is Christianity's (the
      // Master Index's entries); the Church of Rome is the Catholic Church, "the Catholic church of the first five
      // centuries" too; "non-Catholics" and "anti-Christian" likewise.
      Christian: 'Q5043', Christians: 'Q5043', Protestants: 'Q23540', Catholic: 'Q9592', 'Roman Catholic': 'Q9592',
      'Christian Church': 'Q5043', Calvinism: 'Q101849', Calvinistic: 'Q101849', Calvinists: 'Q101849', Methodists: 'Q33203',
      Unitarian: 'Q106687', Evangelical: 'Q194253', Mahomedans: 'Q432', Mahomedan: 'Q432', Mussulmans: 'Q432',
      Hindoos: 'Q9089', Hindoo: 'Q9089', Buddhist: 'Q748', Confucian: 'Q9581', Mormonite: 'Q747802', Mormon: 'Q747802',
      Stoical: 'Q48235', atheists: 'Q7066', atheist: 'Q7066', Socialist: 'Q7272', 'St. Simonians': 'Q632032',
      'laisser-faire': 'Q171990', Platonic: 'Q859', Socratic: 'Q913', Lollards: 'Q731652', Albigeois: 'Q161696', Jesuit: 'Q36380',
      // Places and states. England in 1859 is the country, not the kingdom of 927–1707, save where Mill names it in history
      // beside Greece and Rome and in Queen Mary's reign; "Great Britain at the time of the Commonwealth" is the island
      // under the Commonwealth of England (1649–1660), which "Commonwealth" names there; Greece with "Rome, and England" is
      // ancient Greece, and Rome ancient Rome, not the Republic alone. The "New England States" are New England's.
      England: 'Q21', ...at('England', 'Q179876', 'c01-p02', 'c02-p18'),
      'New England': 'Q18389', 'New England States': 'Q18389',
      'Great Britain': 'Q23666', ...at('Commonwealth', 'Q330362', 'c04-p17'), ...at('Commonwealth', null, 'c00-p19'),
      ...at('Greece', 'Q11772', 'c01-p02#1', 'c01-p02#2'), Rome: 'Q1747689', Spartans: 'Q5690', Helots: 'Q462484',
      'Austrian empire': 'Q153136', 'Russian empire': 'Q34266', 'Roman empire': 'Q2277', 'Western Empire': 'Q42834', European: 'Q46', America: 'Q828',
      'Western India': 'Q60140', ...at('India', 'Q60140', 'c00-p05#4'), 'India House': 'Q866804', Pekin: 'Q956', Niagara: 'Q34221',
      Bodmin: 'Q889888', Alliance: 'Q17056522', 'Sepoy insurrection': 'Q129864',
    },
  },
  /* Keynes's Economic Consequences of the Peace (London: Macmillan, December 1919), in the first American edition (New
     York: Harcourt, Brace and Howe, 1920), whose figures are in dollars: Project Gutenberg eBook #15776. The words are
     Keynes's alone; his preface is dated November 1919. */
  {
    slug: 'economic-consequences-of-the-peace',
    title: 'The Economic Consequences of the Peace',
    author: { name: 'John Maynard Keynes', qid: 'Q9317', born: 1883, died: 1946 },
    translator: null,
    // The work, written in the months after he left Paris in June 1919 and published that December. Its era runs from
    // 1870, where his Europe before the war begins ("Before 1870", "After 1870": Chapter II), to the edition's year.
    work: { qid: 'Q2299605', written: 1919, published: 1919 },
    era: [1870, 1920],
    gutenberg: 15776,
    published: 1920,
    edition: 'the first American edition (New York: Harcourt, Brace and Howe, 1920)',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'John Maynard Keynes died on 21 April 1946 (Wikidata Q9317; Wikisource gives the same year), so the term in Ireland and the UK '
        + '(life plus 70 years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 2016. The book was '
        + 'published in 1919 and this edition in 1920, and every work published before 1931 is in the public domain in the United States. '
        + 'The Project Gutenberg licence allows the text to be used freely once its header, footer and licence are removed '
        + '(gutenberg.org/policy/license.html).',
      checked: '2026-12-16',
    },
    // No position: VM's Economics course teaches Keynes by the General Theory of 1936 and places neither him nor this
    // book on the scale, the Politics course does not name it, and no source that places the book was read. So the row
    // has no `positions` and shows "Not placed by any source yet"; `positionNone` ("No position applies") would be
    // untrue of a book of political argument.
    //
    // The preface, then seven chapters, each with its title in the block after its number; the contents and the
    // half-title go (`skip`), and so do the rows of asterisks between sections and "THE END" (`drop`). Chapters II and V
    // keep their sections' headings ("I. Population") as paragraphs. The 168 notes are numbered through the book and
    // listed under "FOOTNOTES:" at each chapter's end (`notes`: 'end'); five of them hold a table. Every table of figures
    // keeps its columns (`tables`), and only the lines of verse (Hardy's Dynasts, Macbeth, Shelley's Prometheus Unbound and
    // the line on America), the Prime Minister's six points and the five classes of exports keep their lines (`keep`).
    layout: {
      start: /^PREFACE$/,
      // The file's accented letters were read in the wrong alphabet ("rÙle", "TrËves"): each word is put right, as the
      // book prints it (Wikisource's copy of the same text reads rôle, régime, Trèves).
      fix: [
        ['rÙle', 'rôle', 4], ['rÈgime', 'régime', 7], ['RÈgime', 'Régime'], ['TrËves', 'Trèves', 2], ['kilomËtres', 'kilomètres', 2], [' mËtres', ' mètres'],
        ['financiËre', 'financière'], ['HervÈ', 'Hervé'], ['RenÈ', 'René'], ['Ch‚teau', 'Château'], ['Elektrizit‰ts', 'Elektrizitäts'], ['Kˆlnische', 'Kölnische'],
        // Hardy's speakers, on lines of their own above their speeches, go with them.
        ['_Spirit of the Years_\n\n', '_Spirit of the Years_\n', 2], ['_Spirit of the Pities_\n\n', '_Spirit of the Pities_\n'],
        // The headings of the three tables of trade in the notes (151, 152, 157) go with their figures, whose columns they head.
        ['Average          $1,000      $1,000      $1,000\n\n', 'Average          $1,000      $1,000      $1,000\n', 3],
      ],
      skip: [{ from: /^CONTENTS$/, to: /^CHAPTER I$/ }],
      front: { title: 'Preface', pieces: [{ heading: /^PREFACE$/, title: 'Preface' }] },
      chapter: { heading: /^CHAPTER ([IVX]+)$/, title: 'next', count: 7 },
      drop: [/^\*(\s+\*)+$/, /^THE END$/],
      notes: 'end', verse: false, tables: true,
      keep: [/^\s+_Spirit of the (Years|Pities)_$/, /^\s+Fair is foul/, /^\s+"1\. Trial of the Kaiser/, /^\s+\(1\) Iron goods/, /^\s+Remote from Europe/,
        /^\s+In each human heart/],
    },
    // Tagging decisions (see the Prince's for the form). The states of 1919 are given to the polity of the day: "Germany"
    // is the republic born on 9 November 1918 (the Weimar Republic) but where the sentence is of the Germany before or in
    // the war (all of Chapter II, the Note exchanges of October 1918, the trade figures of 1913 …), which is the Empire;
    // "Austria" is the republic of 12 November 1918, "Russia" the country, but the Empire in the sentences on the years
    // before 1914. "The Treaty", "the Conference", "the President", "the Prime Minister", "the League", "the Congress"
    // and "the Commission" each mean one thing in this book, and were read place by place for the exceptions below.
    decisions: {
      ...untag(...LATER_STATES, ...['Scotland', 'Republic', 'paper', 'Paper', 'telephone', 'liberty', 'Titan', 'Koch', 'Potassium', 'Phosphorus',
        'States', 'Kingdom of Poland', 'Brussels Agreement', 'Cambridge', 'North', 'New States', 'Swiss', 'Roumanian']),
      Germany: 'Q41304', France: 'Q70802', Italy: 'Q172579', Greece: 'Q209065', India: 'Q129286', Japan: 'Q188712', Turkey: 'Q12560', Austria: 'Q40',
      'Austrian Republic': 'Q40', Australia: 'Q408', Norway: 'Q20', England: 'Q21', 'Great Britain': 'Q174193', Britain: 'Q174193', Holland: 'Q55',
      Serbia: 'Q241748', Montenegro: 'Q386496', 'Jugo-Slavia': 'Q15102440', 'Serb-Croat-Slovene State': 'Q15102440', Luxemburg: 'Q32', 'Grand Duchy': 'Q32',
      America: 'Q30', 'South America': 'Q18', 'North America': 'Q49', 'North and South America': 'Q828', 'New World': 'Q828', European: 'Q46', Continent: 'Q46',
      'Turkish Empires': 'Q12560', 'Central Empires': 'Q152283', Saar: 'Q170361', Sarre: 'Q170361', 'Saar Basin': 'Q170361', Brandenburg: 'Q700264',
      Breslan: 'Q1799', // "Breslan", as the edition prints it
      ...at('Germany', 'Q43287', 'c01-p01', 'c01-p04#2', 'c02-p07#1', 'c02-p07#2', 'c02-p07#3', 'c02-n08', 'c02-p10', 'c02-p12', 'c02-p17', 'c02-p19#1',
        'c02-p19#2', 'c02-p19#3', 'c02-p20#1', 'c02-p20#2', 'c02-p21', 'c02-p22', 'c02-p23#1', 'c02-p23#2', 'c03-p08#1', 'c03-p08#2', 'c03-p09#1', 'c03-p09#2',
        'c03-p09#3', 'c03-p11#1', 'c04-p04#1', 'c04-p04#2', 'c04-p05#1', 'c04-p05#2', 'c04-p05#3', 'c04-p05#4', 'c04-p07#1', 'c04-p07#2', 'c04-p07#3', 'c04-n24',
        'c04-p36#2', 'c04-n38#1', 'c04-n38#2', 'c04-n66', 'c04-n106#1', 'c04-p110#3', 'c04-p117', 'c04-n118', 'c04-p120#1', 'c04-p120#2', 'c04-p120#3',
        'c04-p121#1', 'c04-p130#2', 'c04-n147', 'c05-p02#1', 'c05-p02#2', 'c05-n04', 'c05-p05', 'c05-p22#2', 'c05-p33', 'c05-p74#1', 'c05-p97#2', 'c05-p97#3',
        'c05-p103', 'c05-p139', 'c05-p150', 'c05-n152#2', 'c05-p155', 'c05-p161#1', 'c05-p161#2', 'c05-p187', 'c05-p191#1', 'c05-p191#2', 'c05-p192',
        'c05-p198#1', 'c05-p198#5', 'c05-n199', 'c05-p200#1', 'c05-p200#2', 'c05-n201', 'c05-p203', 'c05-v205#1', 'c05-v205#2', 'c05-p207#2', 'c05-p209',
        'c05-p214#2', 'c05-p222#1', 'c05-p225#2', 'c05-p225#3', 'c05-p226#3', 'c06-p05#1', 'c06-p05#2', 'c06-p05#3', 'c06-p09', 'c07-p32#3', 'c07-p32#5',
        'c07-p39', 'c07-p61#6'),
      ...at('Russia', 'Q34266', 'c02-p12#1', 'c02-p12#2', 'c02-p12#3', 'c02-p17', 'c02-p20#1', 'c02-p20#2', 'c02-p22', 'c02-p23', 'c02-p37', 'c05-p161',
        'c05-p203', 'c05-v205', 'c07-p39', 'c07-p89#1'),
      ...at('Austria', 'Q28513', 'c06-p34', 'c06-n47'), ...at('Russian', 'Q34266', 'c04-p50'), ...at('Austro-Hungarian', 'Q28513', 'c04-p50', 'c07-p35'),
      ...at('Egypt', 'Q11768', 'c02-p28'), ...at('America', 'Q828', 'c02-p37#1'), ...at('Poland', 'Q221457', 'c02-n13'), ...at('Cambridge', 'Q350', 'c05-p78'),
      'King’s College, Cambridge': 'Q924289',
      // Persons by their office or a part of their name.
      Washington: 'Q61', 'George Washington': 'Q877351', // the ship that carried the President, both times
      President: 'Q34296', Wilson: 'Q34296', 'Prime Minister': 'Q134982', ...at('Prime Minister', 'Q367132', 'c06-p40'), ...at('Mr. George', 'Q134982', 'c05-p85'),
      Dubois: 'Q3261768', 'J.M. Keynes': 'Q9317',
      // Names the book gives by a surname, an old spelling or a part, to the person, place or paper the cast feeds.
      ...{ Hoover: 'Q35236', Klotz: 'Q179586', Lenin: 'Q1394', Schleswig: 'Q26167', Loucheur: 'Q2788498', Bismarck: 'Q8442', 'Carthaginian Peace': 'Q3888431',
        Hughes: 'Q152666', Orlando: 'Q297793', Spartacism: 'Q156607', Barnes: 'Q746232', Bilinski: 'Q688332', Boulogne: 'Q81997', Malthus: 'Q13526',
        'Pas de Calais': 'Q12689', Balfour: 'Q19008', Ballod: 'Q506620', 'Brockdorff-Rantzau': 'Q213622', Democratic: 'Q29552', Foch: 'Q192615', Freudian: 'Q9215',
        Hardy: 'Q132805', Hervé: 'Q764182', 'Inter-Allied Rhineland Commission': 'Q1665901', Newcastle: 'Q1425428', Nicholas: 'Q40787',
        'Professor Starling': 'Q739275', Republican: 'Q29468', Schmoller: 'Q62833', Siam: 'Q869', Sinai: 'Q377485', Strassburg: 'Q6602', Tardieu: 'Q346648',
        Temps: 'Q639137', Tolstoy: 'Q7243', Times: 'Q50008', 'Dr. Stamp': 'Q3810352', 'J.C. Stamp': 'Q3810352',
        'Arbeiter Zeitung': 'Q627083', 'Council of Foreign Bondholders': 'Q5172538', 'Liberal Party': 'Q622441', 'New York': 'Q60',
        'Sartorius v. Waltershausen': 'Q4408811' },
      // The war, its sides, and the treaties and conferences.
      'European War': 'Q361', 'European Civil War': 'Q361', 'late German war': 'Q361', 'Franco-German war': 'Q46083', ...at('War', 'Q361', 'c06-p03#1', 'c06-p03#2', 'c06-p05'),
      'Allied and Associated Powers': 'Q215669', 'Allied and Associated Governments': 'Q215669', 'Allied and Associated States': 'Q215669',
      'Allied or Associated Power': 'Q215669', 'Allied or Associated States': 'Q215669', 'Allied Powers': 'Q215669', 'Allied Governments': 'Q215669', 'Allied Government': 'Q215669',
      'Allied States': 'Q215669',
      Treaty: 'Q8736', Conference: 'Q199820', 'Peace of Paris': 'Q199820', League: 'Q38130', Congress: 'Q11268', Armistice: 'Q253224', Reparation: 'Q687013',
      'Peace Treaty': 'Q8736', 'Treaty of Peace': 'Q8736', 'Treaty of Peace with Germany': 'Q8736', 'Treaty with Germany': 'Q8736', 'Peace of Versailles': 'Q8736',
      ...at('Treaty', null, 'c03-p36#2', 'c04-p53#2'), ...at('Treaty of Paris', 'Q740724', 'c04-p77#1'), ...at('Treaty of Paris', 'Q233688', 'c04-p77#2'),
      ...at('Peace Treaty', 'Q192924', 'c06-n46'), ...at('Treaty', 'Q192924', 'c06-n46#2'), 'Austrian Treaty': 'Q192924', 'Bulgarian Treaty': 'Q269267',
      'Paris Conference': 'Q199820', 'Conference of Paris': 'Q199820', 'Peace Conference': 'Q199820', 'Paris Peace Conference': 'Q199820',
      Covenant: 'Q1769635', ...at('Blockade', 'Q2906848', 'c06-p05#1', 'c06-p05#2', 'c06-p22'), ...at('blockade', 'Q2906848', 'c04-p100', 'c06-p23'),
      ...at('General Election', 'Q3042701', 'c05-p70', 'c05-p74', 'c05-p90', 'c07-p43'), ...at('Revolution', 'Q170306', 'c05-p187'),
      // The Commission: the Reparation Commission, but for the other commissions by their own names.
      Commission: 'Q2144947', 'American Commission of Relief': 'Q466663', 'Relief Commission': 'Q1780279',
      ...untag('Allied Commission', 'Coal Commission', 'expert Commission', 'Allied Governing Commission', 'Elbe Commission', 'Oder Commission', 'Rhine Commission',
        'Danube Commission', 'Budget Commission', 'Inter-Ally Commission of Control', 'Inter-Ally Commission', 'separate Commission',
        'German Financial Commission', 'German Economic Commission', 'Commission of Doctors'),
      ...at('Treasury', null, 'c07-n54#2', 'c07-p57#2', 'c07-n69#1', 'c07-n69#3', 'c07-p73'), // the American one
      ...at('Senate', 'Q33785776', 'c05-p46'), ...at('Senate', 'Q66096', 'c07-p15'),
      'Journal of the Royal Statistical Society': 'Q1692699', 'Journal of Royal Statistical Society': 'Q1692699',
      ...at('Customs Union', 'Q218819', 'c04-n134'), 'Free Trade Union': 'Q200435', 'non-intervention': 'Q1203128',
      'Marshal Foch': 'Q192615', 'Count Brockdorff-Rantzau': 'Q213622',
      // What the name finder leaves of a longer name once its other words are linked; no item is meant by any of them.
      ...untag('South-Eastern', 'Supreme Council', 'Councils', 'Governments of the Principal', 'Immanent Will', 'Medical Faculties', 'Mission', 'Powers of Continental',
        'Report of the German Economic Commission'),
    },
  },
  /* Proudhon's What Is Property? (Qu'est-ce que la propriété?, Paris 1840) with his second memoir, the Letter to M.
     Blanqui (1841), in Benjamin R. Tucker's English (Princeton, Massachusetts, 1876): Project Gutenberg eBook #360. The
     volume opens with J. A. Langlois's life of Proudhon, from the first volume of Proudhon's correspondence, and the
     preface carries Adolphe Blanqui's letter to the author: every one of the four died more than 70 years ago. */
  {
    slug: 'what-is-property',
    title: 'What Is Property?',
    author: { name: 'Pierre-Joseph Proudhon', qid: 'Q5749', born: 1809, died: 1865 },
    translator: { name: 'Benjamin R. Tucker', died: 1939 },
    editors: [{ name: 'J. A. Langlois', died: 1902, role: 'the life of Proudhon' }, { name: 'Adolphe Blanqui', died: 1854, role: 'the letter in the preface' }],
    // The work: the first memoir was published in 1840 (its dedication to the Academy of Besançon is dated 30 June 1840),
    // the second, the Letter to M. Blanqui, is dated 1 April 1841. Its era runs from 1789, whose declarations of rights
    // and constitutions Chapter II takes to pieces, to the translation's own year: Langlois's life, which the volume opens
    // with, tells Proudhon's years to 1865 and was written after 1873 (it dates a daughter's death to that year).
    work: { qid: 'Q2713465', written: 1840, published: 1840 },
    era: [1789, 1876],
    gutenberg: 360,
    published: 1876,
    edition: 'Benjamin R. Tucker’s translation (Princeton, Massachusetts, 1876), with the second memoir and J. A. Langlois’s life of Proudhon',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Pierre-Joseph Proudhon died on 19 January 1865, Adolphe Blanqui, whose letter the preface prints, on 29 January 1854, Amédée Jérôme '
        + 'Langlois, who wrote the life, on 25 September 1902, and Benjamin R. Tucker, the translator, on 22 June 1939 (Wikidata Q5749, '
        + 'Q365753, Q2844675 and Q505871; Wikisource or Wikipedia gives the same years), so the last term in Ireland and the UK (life plus 70 '
        + 'years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 2009. Wikisource’s copy of the translation is dated 1876, and every '
        + 'work published before 1931 is in the public domain in the United States. The Project Gutenberg licence allows the text to be '
        + 'used freely once its header, footer and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-12-16',
    },
    // The position: VM's Politics course teaches Proudhon by this book ("Anarchists such as Pierre-Joseph Proudhon
    // ("Property is theft", 1840)") in its unit on the far left (fe/learning/politics.md). No other source is cited.
    positions: [{ value: 'Far left', by: 'vm-course', source: null }],
    // Langlois's life, the preface (the letter to the Academy of Besançon, Blanqui's answer) and the first memoir's
    // epigraph share chapter 0; then the first memoir's five chapters, whose sections ("§ 1.", in the file "% 1."),
    // propositions and parts are paragraphs of their own, and the second memoir as a chapter after them. The title page, the
    // contents and the half-titles go (`start`, `drop`). The notes are numbered 1 to 75 through the book and listed
    // under "FOOTNOTES:" at its end (`notes`: 'end'); four more the file left in their places, every one numbered 1, are
    // here 76 to 79 (`fix`), so that no two share a number.
    layout: {
      start: /^P\. J\. PROUDHON: HIS LIFE AND HIS WORKS\.$/,
      fix: [
        // The translator's note on the life: the file left its second half in the text.
        ['He would, however, caution readers against accepting the biographer\'s\ninterpretation of the author\'s views as in any sense authoritative;\nadvising them, rather, to await the publication of the remainder\nof Proudhon\'s writings, that they may form an opinion for\nthemselves.--Translator.\n', ''],
        ['introducing the author to the American public.]', 'introducing the author to the American public. He would, however, caution readers against accepting the biographer\'s interpretation of the author\'s views as in any sense authoritative; advising them, rather, to await the publication of the remainder of Proudhon\'s writings, that they may form an opinion for themselves.--Translator.]'],
        // The sections' sign; Chapters II and V have their full titles in a block under the heading.
        ['\n% ', '\n§ ', 17],
        ['CHAPTER II. PROPERTY CONSIDERED AS A NATURAL RIGHT\n\n     PROPERTY CONSIDERED AS A NATURAL RIGHT.--OCCUPATION AND\n     CIVIL', 'CHAPTER II. PROPERTY CONSIDERED AS A NATURAL RIGHT.--OCCUPATION AND\nCIVIL'],
        ['CHAPTER V. PSYCHOLOGICAL EXPOSITION OF THE IDEA OF JUSTICE\n\n\n     PSYCHOLOGICAL EXPOSITION OF THE IDEA OF JUSTICE AND\n', 'CHAPTER V. PSYCHOLOGICAL EXPOSITION OF THE IDEA OF JUSTICE AND\n'],
        // The four notes left in their places, and a mark the second memoir has not (the print has "society!").
        ['capacity.[1]\n\n[1] In St. Simon\'s', 'capacity.[76]\n\n[76] In St. Simon\'s'], ['arithmetic.[1]\n\n[1] Fourier, having', 'arithmetic.[77]\n\n[77] Fourier, having'],
        ['primary cause.[1] Now', 'primary cause.[78] Now'], ['\n[1] "The financial situation', '\n[78] "The financial situation'],
        ['\n[1] "The problem of the origin of language', '\n[79] "The problem of the origin of language'], ['words by\ninstinct;[1] he', 'words by\ninstinct;[79] he'],
        ['long-deluded society[1] know', 'long-deluded society! know'],
        // Note 58's mark is printed as a second 59.
        ['_wehrgeld_ [59] peculiar', '_wehrgeld_ [58] peculiar'],
        // Verse and figures: the line from Horace on its own, the two rows in their columns, Auber's couplet in its lines.
        ['nihil non arroget armis_," [27]\nand by', 'nihil non arroget armis_," [27]\n\nand by'],
        ['          100 .  200 .  300 .  400 .  500.\n           3  .   6  .   9  .   12 .   15.\n', '          100 .   200 .   300 .   400 .   500.\n            3 .     6 .     9 .    12 .    15.\n'],
        ['[Footnote 42:               _Seme le champ, proletaire; C\'est l l\'oisif\nqui recoltera_.]', '[Footnote 42: _Sème le champ, prolétaire;_\n\n_C\'est l\'oisif qui récoltera._]'],
        // What the file's reader could not read or misread in the notes, as the print has it (Wikisource's proof-read copy of
        // the same edition): the Greek words, the Latin of Sallust and St. Cyprian, and the proof-reader's own question.
        ['{GREEK e ncg } examiner', 'σκεπτικος, examiner'], ['({GREEK n n f e },from which', '(ελεημοσυνη, from which'], ['{GREEK, ?n n \'},--greater', 'Πλεονεξια,--greater'],
        ['no more,--{GREEK, \' nf g h g g."}--Michelet:Origin', 'no more,--και εμιγνυντο φιλοτητι."--Michelet: Origin'],
        ['distant relative of the Translator.]', 'distant relative of the author.--Translator.]'], ['on{sic} such', 'on such'],
        ['{--NOTE: what does this refer to? This is\nat bottom of pg 341 in MS} ', ''],
        ['animal--{GREEK \' c g}--said', 'animal--ζωον λογικον και πολιτικον--said'],
        ['Greek {GREEK m }, from {GREEK m }, Latin', 'Greek φορ, from φηρω, Latin'], ['latter from {GREEK \'i }, I play', 'latter from λαθρω, I play'], ['from {GREEK i }, Latin _lateo_', 'from ληθω, Latin _lateo_'],
        ['{GREEK ncg }, from {GREEK ncg }, I filch', 'κλεπτης, from κλεπτω, I filch'], ['as those of {GREEK \' cg }, I cover', 'as those of καλυπτω, I cover'],
        ['strongest, {GREEK \' eg }, and', 'strongest, αριστος, and'], ['best, {GREEK \' eg }, is', 'best, αριστος, is'], ['equality, {GREEK g e  }, seriously refutes.  It', 'equality, τον ισον, seriously refutes. It'],
        ['and {GREEK, \' k }; hence', 'and κληροι Ουανδιλων; hence'], ['GUNIUS {???}, and FORTUNE', 'GENIUS and FORTUNE'],
        ['auctertas', 'auctoritas'], ['lendingat interest', 'lending at interest'], ['Nov. 27,1840', 'Nov. 27, 1840'], ['put him or their\nlevel', 'put him on their\nlevel'],
        ['_Dees hominesque', '_Deos hominesque'], ['foeneraterum, plerique patriae, sed omncsfarna atque', 'foeneratorum, plerique patriae, sed omnes fama atque'],
        ['amisso patrimonio, libferum corpus', 'amisso patrimonio, liberum corpus'], ['divina prouratione contempta', 'divina procuratione contempta'],
        ['saeularium fieri, derelicta cathedra, plebe leserta', 'saecularium fieri, derelicta cathedra, plebe deserta'],
        ['nundinas au uucu-,\npari, esurientibus', 'nundinas aucupari,\nesurientibus'], ['argentum largitur velle', 'argentum largiter velle'], ['fundos insidi.sis fraudibus', 'fundos insidiosis fraudibus'],
        // Accents the file leaves off and words it misreads, as Wikisource’s copy of the same edition prints them.
        ['L\'iniquite a menti a elle-meme', 'L\'iniquité a menti à elle-même'], ['CONDITION OF THE MERE NUMEROUS', 'CONDITION OF THE MORE NUMEROUS'],
        ['Revolution Democratique', 'Révolution Démocratique'], ['proprietor a l\'engrais', 'proprietor à l\'engrais'],
        ['PROPERTY the sum these', 'PROPERTY the sum of these'], ['a trough is a coward', 'a trough is a cow-yard'], ['excellent resume of', 'excellent résumé of'],
        ['Revue Democratique', 'Revue Démocratique'], ['complete resume of', 'complete résumé of'], ['Comedie-Francaise', 'Comédie-Française'],
        ['after a days walk', 'after a day\'s walk'], ['ne quis re re sua', 'ne quis re sua'], ['Theatre-Francais', 'Théâtre-Français', 2],
        ['benefit the role', 'benefit the rôle'], ['a l\'americaine', 'à l\'américaine'], ['l\'Indifference', 'l\'Indifférence'],
        ['chef-d\'\noeuvre', 'chef-d\'oeuvre'], ['of their role;', 'of their rôle;'], ['Franche-Comte', 'Franche-Comté', 2], ['the resume of', 'the résumé of'],
        ['--a resume of', '--a résumé of'], ['can easily e\n', 'can easily be\n'], ['Independante', 'Indépendante'], ['Representant', 'Représentant', 5],
        ['Poissonniere', 'Poissonnière', 2], ['His role and', 'His rôle and'], ['Coup d\' Etat', 'Coup d\'État'], ['Considerant', 'Considérant', 21],
        ['reestablish', 'reëstablish'], ['Now my role', 'Now my rôle'], ['in exorable', 'inexorable'], ['coup d\'Etat', 'coup d\'État', 2],
        ['Coup d\'Etat', 'Coup d\'État'], ['coup d\'etat', 'coup d\'état', 2], ['Duchatelet', 'Duchâtelet'], ['seign iors', 'seigniors'],
        ['Mouillere', 'Mouillère', 2], ['Stephanie', 'Stéphanie', 2], ['Publicite', 'Publicité'], ['nouvelete', 'nouveleté'], ['monu-ment', 'monument'],
        ['OPINIONSS', 'OPINIONS'], ['Tournesi', 'Tournési'], ['maitrise', 'maîtrise'], ['Explique', 'Expliqué'], ['facultes', 'facultés'], ['proteges', 'protégés'],
        ['confrere', 'confrère'], ['Besancon', 'Besançon', 24], ['with out', 'without', 2], ['Pelagie', 'Pélagie', 3], ['Piegard', 'Piégard'],
        ['Duchene', 'Duchêne'], ['chateau', 'château', 2], ['entites', 'entités', 9], ['emeutes', 'émeutes', 2], ['regime ', 'régime ', 4],
        ['regime,', 'régime,', 2], ['regime.', 'régime.', 2], ['Amedde', 'Améddé'], ['Eugene', 'Eugène'], ['Resume', 'Résumé'], ['Senart', 'Sénart'],
        ['Sieyes', 'Sieyès', 2], ['Equite', 'Equité', 5], ['verite', 'vérité'], ['debris', 'débris'], ['perira', 'périra'], ['Jerome', 'Jérôme'],
        ['equite', 'équité', 12], ['entite', 'entité', 8], ['Drome', 'Drôme'], ['Felix', 'Félix', 2], ['Helie', 'Hélie'], ['roles', 'rôles'], ['Pages', 'Pagès', 4],
        ['RUGHT', 'RIGHT'], ['Abbe', 'Abbé', 4], ['Grun', 'Grün', 2],
      ],
      front: {
        title: 'Life and preface',
        pieces: [{ heading: /^P\. J\. PROUDHON: HIS LIFE AND HIS WORKS\.$/, title: 'P. J. Proudhon: His Life and His Works' }, { heading: /^PREFACE\.$/, title: 'Preface' },
          { heading: /^FIRST MEMOIR\.$/, title: 'First Memoir' }],
      },
      chapter: { heading: /^CHAPTER ([IVX]+)\. (.*)$/, title: 'line', count: 5 },
      sections: [{ heading: /^WHAT IS PROPERTY\? SECOND MEMOIR$/, n: 6, title: 'Second Memoir: A Letter to M. Blanqui on Property', after: true }],
      drop: [/^WHAT IS PROPERTY\? OR,/, /^AN INQUIRY INTO THE PRINCIPLE OF RIGHT AND OF GOVERNMENT\.$/, /^END OF FIRST MEMOIR\.$/, /^A LETTER TO M\. BLANQUI\.$/, /^SECOND MEMOIR\.$/],
      notes: 'end', verse: false, tables: 'rows',
      keep: [/^\s+_Adversus hostem/, /^\s+Against the enemy/, /^\s+_Ego primam tollo/, /^\s+"I am the contractor/, /^\s+Seme le champ/],
    },
    // Tagging decisions (see the Prince's for the form). The French state of the July Monarchy has no entry, so "France" is
    // plain; "Rome" and "the Romans" are ancient Rome, whose Republic and Empire the second memoir follows as one history.
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS, 'States', 'US', 'paper', 'Simon', 'Peter', 'Persian', 'Hebrews', 'Mosaic', 'TEN THOUSAND',
        'Leon Durocher', 'Chamber of Deputies', 'Translation', 'Cuviers', 'Christian era', 'Christian Church', 'Italian Republics'),
      Rome: 'Q1747689', Romans: 'Q1747689', England: 'Q21', 'Great Britain': 'Q174193', Latin: 'Q397', ...at('China', 'Q8733', 'c06-p72', 'c06-p74'),
      Christian: 'Q5043', 'Roman Catholicism': 'Q9592', ...at('Church', 'Q9592', 'c00-p77#1', 'c00-p77#2', 'c00-p78'), Jerusalem: 'Q1218', 'Cape of Good Hope': 'Q4092',
      ...at('Egypt', 'Q491507', 'c06-p71'), ...at('Ireland', 'Q22890', 'c05-p176', 'c06-p72'),
      // The life: the people, the papers, the events of 1848 to 1861.
      'jurist Proudhon': 'Q3557519', Weiss: 'Q2960427', Suard: 'Q786579', 'Madame Suard': 'Q2844776', 'Abbé Bergier': 'Q977519', Mauvais: 'Q16027002',
      'Améddé Jaubert': 'Q1378109', Reinaud: 'Q1123408', 'Abbé Doney': 'Q3167639', Vivien: 'Q2833344', Blanqui: 'Q365753', BLANQUI: 'Q365753',
      Tissot: 'Q16650492', 'Academy of Moral and Political Sciences': 'Q337543', 'Academy of Moral Sciences': 'Q337543', 'Academy of Sciences': 'Q188771',
      'Academy of Inscriptions and Belles-lettres': 'Q337526', 'Academy of Inscriptions': 'Q337526', Institute: 'Q377066', Moniteur: 'Q1410997',
      'La Phalange': 'Q63532991', 'System of Economical Contradictions': 'Q3962164', 'Philosophy of Misery': 'Q3962164', 'Federative Principle': 'Q3704890',
      'Confessions of a Revolutionist': 'Q19209537', Lacordaire: 'Q605534', 'Charles Grün': 'Q69543', Guillaumin: 'Q3105737',
      'Le Représentant du Peuple': 'Q71521550', 'La Voix du Peuple': 'Q71521951', Luxembourg: 'Q657529', 'fatal days of June': 'Q671542',
      'national workshops': 'Q1330971', 'National workshops': 'Q1330971', 'NATIONAL WORKSHOPS': 'Q1330971',
      'election of a President of the Republic': 'Q2997855', 'coup d’État': 'Q1315743', 'Coup d’État': 'Q1315743', ...at('coup d’état', null, 'c06-p89', 'c06-p99'), '13th of June, 1849': 'Q3187019',
      Thiers: 'Q5738', 'General Cavaignac': 'Q379702', Sénart: 'Q587009', Dufaure: 'Q182701', 'Mathieu of Drôme': 'Q3298925',
      'Louis Bonaparte': 'Q7721', Raspail: 'Q682230', 'Rue de Chabrol': 'Q3450641', 'Rue du Faubourg-Poissonnière': 'Q3452298', 'Gare du Nord': 'Q745942',
      'Sainte-Pélagie': 'Q1641986', Leroux: 'Q704649', Bastiat: 'Q13515', Cremieux: 'Q260047', Seine: 'Q1142326', Duchêne: 'Q28044851',
      'concordat of 1802': 'Q1428015', 'Monseigneur Mathieu': 'Q2518312', 'Chaix d’Est Ange': 'Q3121249', 'Italian war': 'Q540978',
      'treaties of 1815': 'Q46362', 'treaty of Westphalia': 'Q150995', ...at('expedition', 'Q228284', 'c00-p83'), 'battle of Castelfidardo': 'Q1887932',
      'Italian Unity': 'Q51122', 'Italian unity': 'Q51122', Vaud: 'Q12771', 'Faubourg d’Ixelles': 'Q208713', Ponsart: 'Q617539', Bopp: 'Q76934',
      Helvetius: 'Q190302', Holbach: 'Q7104', Bailly: 'Q1685301', Tennemann: 'Q90617', Hume: 'Q37160', Bacon: 'Q37388', Locke: 'Q9353',
      'contrat social': 'Q190126', Charron: 'Q463846', Mountain: 'Q820122', Montagnards: 'Q820122', Hegelian: 'Q906313',
      ...at('federation', 'Q204886', 'c00-p83#1', 'c00-p85'), 'Revue Indépendante': 'Q3821109', 'Stock Exchange': 'Q178513', 'Stock-Exchange': 'Q178513',
      // The jurists, economists and philosophers.
      Toullier: 'Q2958572', Duranton: 'Q11685281', Pothier: 'Q666880', Cousin: 'Q434346', Say: 'Q13513', ...at('Say', null, 'c02-p111'),
      Comte: 'Q2958772', 'Ch. Comte': 'Q2958772', 'Charles Comte': 'Q2958772', Wolowski: 'Q707676', Guizot: 'Q157324', Michelet: 'Q310791', Meyer: 'Q2442486',
      Giraud: 'Q2959217', Rossi: 'Q673256', Humann: 'Q1684870', Arago: 'Q154353', 'Garnier-Pagès': 'Q289785', 'Louis Blanc': 'Q355112',
      Raybaud: 'Q3263003', 'De Tocqueville': 'Q140694', 'Democracy in the United States': 'Q784882', Droz: 'Q2615445', Duchatel: 'Q713867',
      Malthus: 'Q13526', Ricardo: 'Q160270', MacCulloch: 'Q1388348', Mill: 'Q271666', ...at('Smith', 'Q9381', 'c04-p52', 'c04-p68'),
      'Parent Duchâtelet': 'Q2833944', Pinheiro: 'Q10371546', 'Pinheiro-Ferreira': 'Q10371546', Reid: 'Q316347', Ancillon: 'Q643868', Hennequin: 'Q15969142',
      Bonald: 'Q316674', Flourens: 'Q964160', Cuvier: 'Q467962', 'Frederic Cuvier': 'Q467962', Vico: 'Q178709', Nicole: 'Q719942', Arnaud: 'Q353887',
      Escobar: 'Q129402', 'Provincial Letters': 'Q1279437', Burlamaqui: 'Q966930', Wolf: 'Q76510', Heineccius: 'Q65409', Deutz: 'Q3484254', Damiron: 'Q743006',
      Noel: 'Q506728', Chapsal: 'Q1063429', Montalembert: 'Q577504', Portalis: 'Q519797', Lanjuinais: 'Q344816', Savigny: 'Q76892', Grimm: 'Q6701',
      Corneille: 'Q747', Mazaniello: 'Q735619', 'Lord Ripon': 'Q312591', Grouchy: 'Q333821', Augereau: 'Q314135', Mandrin: 'Q136684', Beranger: 'Q324998',
      Duprez: 'Q583649', Baboeuf: 'Q189714', Marat: 'Q122290', 'Discourse on Universal History': 'Q22908977', 'Louis Philippe': 'Q7771', Newton: 'Q935',
      Franklin: 'Q34969', Vanini: 'Q553128', Bergmann: 'Q1462886', Nicholas: 'Q130734', 'L’Imitation': 'Q670350', 'Le Roi s’amuse': 'Q1473603', Papinius: 'Q315765',
      'St. Simon': 'Q82934', 'Saint Simon': 'Q82934', 'St. Simonians': 'Q632032', 'St. Simonian': 'Q632032', 'St.-Simonian': 'Q632032',
      Fourierists: 'Q18355989', Fourierist: 'Q18355989', Fourieristic: 'Q18355989', Fourierstic: 'Q18355989',
      // Kings, states and their institutions.
      'King John': 'Q169992', 'James II': 'Q126188', 'Charles II': 'Q122553', William: 'Q129987', Elizabeth: 'Q7207', 'Francis I': 'Q129857', Richelieu: 'Q26702',
      ...at('Convention', 'Q219825', 'c01-p72', 'c04-p221', 'c06-p440'), Directory: 'Q219817', ...at('Consul', 'Q877619', 'c01-p72'),
      ...at('Emperor', 'Q517', 'c01-p72', 'c06-p487'), ...at('Restoration', 'Q207162', 'c06-p487'), 'revolution of July': 'Q214028',
      ...at('Constituent Assembly', null, 'c00-p57', 'c00-p61', 'c00-p62#1', 'c00-p62#2'), ...at('Constituent', 'Q876424', 'c03-p31'),
      'Revolution of 1789': 'Q6534', 'Revolution of ’89': 'Q6534', ...at('Revolution', 'Q6534', 'c04-p83#2', 'c06-p195', 'c06-p197#1'),
      'Revolution of 1848': 'Q622774', 'National Guard': 'Q1059047', 'Code Napoleon': 'Q151060', 'Civil Code': 'Q151060', ...at('Code', 'Q151060', 'c02-p47', 'c06-p329'),
      'charters of 1814': 'Q601516', ...at('1830', 'Q2578326', 'c01-p80'), 'Declaration of Rights': 'Q1899798', 'Declaration of ’93': 'Q1899798',
      'Constitution of ’93': 'Q598887', 'constitution of 1793': 'Q598887', 'State Council': 'Q769657', 'Council of the State': 'Q769657', 'Council of State': null,
      Conservatory: 'Q524289', 'Palace of the Tuileries': 'Q234364', 'Le Journal des Debats': 'Q2565164', 'Oriental question': 'Q735165', Lyons: 'Q456',
      // Antiquity.
      ...at('Senate', 'Q130614', 'c06-p99', 'c06-p106', 'c06-p112', 'c06-p117#1', 'c06-p117#2', 'c06-p117#3', 'c06-p117#4', 'c06-p122', 'c06-p124', 'c06-p130', 'c06-p134#1', 'c06-p134#2'),
      Fabricius: 'Q1196109', Menenius: 'Q396971', 'Menenius Agrippa': 'Q396971', Pausanias: 'Q314518', Sylla: 'Q483783', Gracchi: 'Q3135206', Marius: 'Q177975',
      Brutus: 'Q172248', ...at('Cato', 'Q193506', 'c05-p117', 'c06-p124', 'c06-p125'), ...at('Cato', 'Q180081', 'c06-p162'), Gaius: 'Q313439', Antoninus: 'Q1429',
      'Tancred de Hauteville': 'Q26731', Apollonius: 'Q297040', 'bishop of Hippo': 'Q8018', Antium: 'Q241717', Balthasar: 'Q225198', Mahomet: 'Q9458',
      'Persian war': 'Q76026', 'Persian War': 'Q76026', 'battle of Salamis': 'Q178850', 'battle of Pharsalus': 'Q203681', 'conspiracy of Catiline': 'Q1051202',
      'Bellum Catilinarium': 'Q776615', 'secession of the commonalty': 'Q845114', 'Mons Sacer': 'Q1234576', 'captivity of Babylon': 'Q175447',
      'Twelve Tables': 'Q203686', 'TWELVE TABLES': 'Q203686',
      // The sects, the schools, and the persons of plays and tales.
      Arian: 'Q83922', Arians: 'Q83922', 'Semi-Arian': 'Q3296549', 'Semi-Arians': 'Q3296549', Manichean: 'Q131165', Manicheans: 'Q131165', Manlchean: 'Q131165',
      Gnostic: 'Q48420', Gnostics: 'Q48420', Pelagian: 'Q122398', Pelagians: 'Q122398', Socinian: 'Q848929', Socinians: 'Q848929', Jansenists: 'Q1287',
      Sceptic: 'Q1395219', Platonist: 'Q193589', Platonists: 'Q193589', stoics: 'Q48235', 'Real Presence': 'Q2134873',
      Socialist: 'Q7272', socialists: 'Q7272', Communist: 'Q6186', communist: 'Q6186', communists: 'Q6186',
      anarchist: 'Q6199', ...at('anarchy', 'Q6199', 'c05-p196', 'c05-n198', 'c05-p219', 'c05-p247'),
      // Names the lake gives to more than one entity, each one man or thing in this book.
      Proudhon: 'Q5749', PROUDHON: 'Q5749', Rousseau: 'Q6527', 'Jean Jacques': 'Q6527', 'J. J. Rousseau': 'Q6527', Caesar: 'Q1048', Numa: 'Q200031', Pascal: 'Q1290', Lamartine: 'Q188697', Galileo: 'Q307', Robespierre: 'Q44197',
      Clovis: 'Q82339', Po: 'Q643',
      ...at('Italy', 'Q913582', 'c06-p96', 'c06-p121', 'c06-p122', 'c06-p132', 'c06-p142', 'c06-p143#1', 'c06-p143#2', 'c06-p143#3'), ...at('Italy', 'Q145694', 'c06-p197#1', 'c06-p197#2', 'c06-p203'),
      ...at('CHRISTIANITY', 'Q5043', 'c01-p55'),
      Alexander: 'Q8409', Fourier: 'Q181707', Fallot: 'Q1556706', Delescluze: 'Q621029', 'actress Rachel': 'Q267985', ...at('Catherine', 'Q36450', 'c03-p239#2'),
      ...at('Bonaparte', 'Q517', 'c02-p47', 'c05-p114', 'c06-p510'), 'd’Alembert': 'Q153232', Mohatra: 'Q6893719', Guelphs: 'Q12363203', Ghibellines: 'Q1010181',
      Gorgias: 'Q264241', 'Essai sur l’Indifférence': 'Q42189561', Epicureans: 'Q179541', Confucian: 'Q9581', 'Aristotelian philosophy': 'Q263307',
      'Psalm 139': 'Q41064', ...at('Gen', 'Q9184', 'c05-p150'), ...at('Scriptures', 'Q1845', 'c04-p30', 'c06-p86'), ...at('Scripture', 'Q1845', 'c06-p384'),
      ...at('Syria', 'Q13415123', 'c06-p71', 'c06-p72'), European: 'Q46', 'Eternal City': 'Q1747689', Montalte: 'Q1290', Jesuit: 'Q36380', scepticism: 'Q1395219',
      'prince of cynics': 'Q485459',
      'Robert Macaire': 'Q3435797', 'Blue Beard': 'Q161138', 'Ass’s Skin': 'Q835505', 'Perrin-Dandin': 'Q3375585', 'Sans-Souci': 'Q151330',
      'Treaties of 1815': 'Q46362', 'Victor Considérant': 'Q2628355', 'Antoine Escobar de Valladolid': 'Q129402', Aix: 'Q47465',
      // What the name finder leaves of a longer name once its other words are linked; no item is meant by any of them.
      ...untag('ADMITTED HIS ERROR', 'Cardinal-Archbishop', 'Father', 'Fourth Class', 'His Highness', 'Le Messager', 'Members of the Academy', 'Police Magistrate', 'Trismegistus',
        'SHOULD BE IN OPERATION ONLY DURING PERIODS OF STAGNATION IN ORDINARY INDUSTRIES', 'SHOULD DEEM BEST FITTED FOR A LITERARY OR SCIENTIFIC CAREER'),
    },
  },
  /* Burke's Reflections on the Revolution in France (1790), from the third of the twelve volumes of his Works (London: John
     C. Nimmo, 1887): Project Gutenberg eBook #15679, which has the book with other pieces of Burke's before it (`start`);
     the volume's notes stand together at its end (layout.notes 'end'). Gutenberg has no file of the book alone. */
  {
    slug: 'reflections-on-the-revolution-in-france',
    title: 'Reflections on the Revolution in France',
    author: { name: 'Edmund Burke', qid: 'Q165792', born: 1729, died: 1797 },
    translator: null,
    // The work: begun as a letter late in 1789 and published in November 1790 (Wikidata Q2287584). Its era is the two years
    // of the Revolution it judges, from the Estates General of 1789 to the army's condition in the summer of 1790.
    work: { qid: 'Q2287584', written: 1790, published: 1790 },
    era: [1789, 1790],
    gutenberg: 15679,
    published: 1887,
    edition: 'The Works of the Right Honourable Edmund Burke, in twelve volumes, volume III, London: John C. Nimmo',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Edmund Burke died on 9 July 1797, so the term in Ireland and the UK (life plus 70 years: Copyright and Related Rights Act '
        + '2000, s.24; CDPA s.12) ended on 31 December 1867. The book was first published in November 1790, and this text is that of the '
        + 'third volume of his Works (London: John C. Nimmo, 1887); every work published before 1931 is in the public domain in the '
        + 'United States. The edition names no editor, and its notes are unsigned: they are printed as Burke’s own. One of them (“See '
        + 'the fate of Bailly and Condorcet”, in the eighth section) speaks of deaths of 1793 and 1794, so it was added after the first edition, and '
        + 'the edition does not say by whom. The Project Gutenberg licence allows the text to be used freely once its header, footer '
        + 'and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-12-16',
    },
    // The position of the work is VM's own course's: the unit of the Politics course on the right teaches Burke by this
    // book (fe/learning/politics.md, "Edmund Burke … attacked the French revolutionaries in Reflections on the Revolution
    // in France (1790)"; lake/scripts/thinkers.mjs gives him the unit's position).
    positions: [{ value: 'Right', by: 'vm-course', source: null }],
    // Burke wrote one letter with no chapters. The edition breaks it twelve times (a row of asterisks), and those breaks
    // open the sections here; as the book gives them neither number nor title, each is numbered by its place and titled
    // by its own opening words. Burke's note on how the letter came to be written stands before it (chapter 0), under the
    // last line of the title page. The note's number is the order in its section; the file's run through the volume (77 to 133).
    layout: {
      start: /^It may not be unnecessary to inform the reader/,
      notesFrom: /^FOOTNOTES:$/,
      end: /^END OF VOL\. III\.$/,
      fix: [
        ['\nDear Sir,--You are pleased to call again,', '\n§ I. Dear Sir,--You are pleased to call again\n\nDear Sir,--You are pleased to call again,'],
        ...BURKE_SECTIONS.map(([n, words]) => [`\n       *       *       *       *       *\n\n${words}`, `\n§ ${n}. ${words.replace('\n', ' ')}\n\n${words}`]),
        ["whilst 't is changed", 'whilst ’t is changed'], ["on 'Change,", 'on ’Change,'], ["'Twixt our best", '’Twixt our best'],
        // Five slips of the file's typing, each put right from its own sentence.
        ['the detail. Ho spent', 'the detail. He spent'], ['allowance? Prom the', 'allowance? From the'], ['upon any pretest of', 'upon any pretext of'],
        ['fait des reconvrements', 'fait des recouvrements'], ['\nscront à votre charge', '\nseront à votre charge'],
      ],
      drop: [/^REFLECTIONS$/, /^ON$/, /^THE REVOLUTION IN FRANCE\.$/],
      front: { title: 'In a letter intended to have been sent to a gentleman in Paris', pieces: [] },
      chapter: { heading: /^§ ([IVX]+)\. (.+)$/, title: 'line', count: 13, label: 'Section' },
      notes: 'end-list', tables: true,
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      Bailly: 'Q1685301',
      // The Revolution is England's of 1688 by default; France's is said by its place or its whole phrase.
      'the Revolution': 'Q189508', 'Revolution in France': 'Q6534', 'Revolution in 1688': 'Q189508',
      ...at('the Revolution', 'Q6534', 'c10-p64', 'c10-p75', 'c10-n93', 'c11-p78', 'c11-p91', 'c12-p04', 'c12-p27'),
      ...at('Revolution', 'Q6534', 'c08-p33', 'c10-p70', 'c10-p88', 'c10-p94', 'c10-p118', 'c11-p62', 'c11-p78#2'),
      ...at('Révolution', 'Q6534', 'c10-n128#1', 'c10-n128#2'),
      // Mary I in "Queen Mary and Queen Elizabeth" and in her own statute; Rome under the emperors is no republic.
      'c02-p22: Queen Mary': 'Q82674', 'c02-n23: Mary': 'Q82674',
      ...at('Rome', 'Q1747689', 'c11-p41', 'c12-p27#1', 'c12-p27#2', 'c12-p27#3'), 'c10-p77: United Kingdom': 'Q161885',
      'Servant of the People': null, 'paper': null, 'c11-p67: Normans': null, 'rule of law': null, 'c12-p26: gunpowder': null,
      'Long Parliament': 'Q535158', 'Parliament of Paris': 'Q1242473', 'Petition of Right': 'Q584063',
      'c02-p29: Conquest': 'Q200485', 'c06-p19: civil war #2': 'Q673175',
      France: 'Q70972', Germany: 'Q12548', Prussia: 'Q27306',
      'taken the liberty': null, 'c11-p40: Greece': 'Q11772',
      // the Houses of 1688 are England's; the titles and the jest of an exchange of prisoners name no one
      'c07-p07: House of Lords #2': null, 'c07-p07: House of Commons #2': null, Memoirs: null, 'Popish Archbishop': null, Rabbin: null,
      // ideas and bodies named in the book's own small letters
      'third estate': 'Q909656', 'c03-p10: just war': 'Q847198', Italy: 'Q145694', education: 'Q2512021',
      // Names the cast feeds that Wikidata does not give the item, or that stand only as part of another name.
      Mary: 'Q130812', 'Queen Mary': 'Q130812', Mississippi: 'Q1192494', 'South Sea': 'Q1210696', 'Lord Stanhope': 'Q334067',
      'King James': 'Q126188', Peters: 'Q5932277', 'La Tour': 'Q666715', 'Princess Sophia': 'Q57224', Romans: 'Q1747689',
      'massacre of St. Bartholomew': 'Q163891', 'King Charles': 'Q81506', Durham: 'Q3028559', Winchester: 'Q3300687',
      Elizabeth: 'Q7207', 'Princess Elizabeth': 'Q158252', 'Encyclopædia': 'Q447', 'Rabaut de St. Étienne': 'Q322697',
      'Gulliver’s Travels': 'Q181488', Malabar: 'Q473181', Pisgah: 'Q680161', Stoic: 'Q48235', Tac: 'Q2161', Turk: 'Q12560',
      Whitehall: 'Q391620', 'Declaration of Right': 'Q219447', 'House of Commons': 'Q5914852', 'British House of Commons': 'Q5914852',
      'House of Lords': 'Q110314449', 'House of Peers': 'Q110314449', 'Cardinal Archbishop of Rouen': 'Q2256452',
      Machiavelian: 'Q1399', 'La Bruyère': 'Q314975', Bossuet: 'Q294100', Circean: 'Q187602', 'Solemn League and Covenant': 'Q1500894',
      Freethinkers: 'Q210115', 'Fifth Monarchy': 'Q1908027', Latonian: 'Q103107', 'Duke de Saint-Simon': 'Q463728',
      'Non-Conformity': 'Q1144064', 'Quinze-Vingt': 'Q1460618', Regent: 'Q155596', Mariuses: 'Q177975', Serbonian: 'Q1587523',
      'Ætnam': 'Q16990', 'Revolution of 1688': 'Q189508', 'Cooper’s Hill': 'Q77089685', 'Cardinal of Lorraine': 'Q712264',
      Restoration: 'Q846848', 'British Constitution': 'Q784210', 'King John': 'Q129308', Canada: 'Q251668', Necker: 'Q123062',
      Rousseau: 'Q6527', Blackstone: 'Q332449', Bolingbroke: 'Q332470', Burnet: 'Q2250014', Cato: 'Q193506', Cromwell: 'Q44279',
      Sully: 'Q379953', Arist: 'Q868', Calvin: 'Q37577', Cethegus: 'Q711766', Collins: 'Q573040', Corneille: 'Q747',
      Garrick: 'Q222390', Goth: 'Q42193', Hume: 'Q37160', Lyons: 'Q456', Pitt: 'Q208663', Selden: 'Q735697', Siddons: 'Q234746',
      Tindal: 'Q1381974', Toland: 'Q335820',
    },
  },
  /* The Federalist (1787 to 1788), the eighty-five papers signed "Publius": Project Gutenberg eBook #18, which keeps the
     papers' own notes and gives the papers whose author is disputed as disputed; #1404 gives those to Madison and marks
     none. The file's text was "compiled for Project Gutenberg by scholars who drew on many available versions of the
     papers" (the Library of Congress, guides.loc.gov/federalist-papers/full-text, read 16 December 2026). */
  {
    slug: 'the-federalist',
    title: 'The Federalist',
    // Three authors: the contract has one, so the other two stand with the editors, their part named, as Engels does.
    // Hamilton's birth is 1757 on Gutenberg's page; Wikidata (Q178903) has 1755 beside it.
    author: { name: 'Alexander Hamilton', qid: 'Q178903', born: 1757, died: 1804 },
    translator: null,
    editors: [
      { name: 'James Madison', died: 1836, role: 'co-author' },
      { name: 'John Jay', died: 1829, role: 'co-author' },
    ],
    work: { qid: 'Q858036', written: 1788, published: 1788 },
    era: [1787, 1788],
    gutenberg: 18,
    published: 1788,
    edition: 'the papers as compiled for Project Gutenberg from several editions',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Alexander Hamilton died on 12 July 1804, John Jay on 17 May 1829 and James Madison on 28 June 1836, so the last term in '
        + 'Ireland and the UK (life plus 70 years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 1906. The '
        + 'papers were printed in New York newspapers from October 1787 and as a book in 1788, and every work published before 1931 is in '
        + 'the public domain in the United States. The text carries no editor’s words: its notes are the papers’ own. Each paper gives its author as '
        + 'this text does. Who wrote some of them is disputed: Nos. 49 to 57, 62 and 63 stand here as “Hamilton or Madison”, and Nos. 18 '
        + 'to 20 as “Hamilton and Madison”, as they do in the Library of Congress’s list, which says that the assignment of authorship may '
        + 'vary with different editions (guides.loc.gov/federalist-papers/full-text, read on 16 December 2026); nothing here settles it. '
        + 'The Project Gutenberg licence allows the text to be used freely once its header, footer and licence are removed '
        + '(gutenberg.org/policy/license.html).',
      checked: '2026-12-16',
    },
    // No position: neither the site's course nor a source read for this entry places the papers on the line from left to
    // right (they argue for ratifying a constitution, before the words left and right had that sense).
    positionNone: 'applies-none',
    // The eighty-five papers, "No. I." to "No. LXXXV.", each a title, the newspaper and day, the author and the paper,
    // its notes "[1] …" at its end. The half-title over each ("THE FEDERALIST.") goes with the contents list. The file
    // prints No. LXX twice, the second differing in a paragraph break and a slip ("good se se"): the first is kept, and
    // the file's two lines about it go.
    layout: {
      start: /^No\. I\.$/,
      fix: [
        ['THE FEDERALIST.\nNo. ', 'No. ', 86],
        ['(There are two slightly different versions of No. 70 included here.)\n\n', ''],
        // Slips of this file's typing (a letter dropped or changed, a hyphen or a space lost, the bracketed "(says he)"
        // misread), each right in Project Gutenberg's other text of the papers (ebook 1404, read on 16 December 2026),
        // whose readings these are. Where the two texts differ in a word that makes sense in both, this one stands. No. LXX
        // stands twice in the file, so its slips do too.
        ['wellbalanced', 'well-balanced'], ['widespreading', 'wide-spreading'], ['pursuaded', 'persuaded'], ['pursuade the', 'persuade the'],
        ['can have a good pretext', 'can have no good pretext'], ['wellconstructed', 'well-constructed'], ['fluctations', 'fluctuations'],
        ['inperceptible', 'imperceptible'], ['wash there shores', 'wash their shores'], ['inbecility', 'imbecility'],
        ['the Abb 300 de St. Croix', 'the Abbe de St. Croix'], ['heriditary', 'hereditary'], ['accomodating', 'accommodating'],
        ['confedracy', 'confederacy'], ['reason to reget', 'reason to regret'], ['Deleware', 'Delaware'], ['indispensible', 'indispensable'],
        ['of their bils of', 'of their bills of'], ['perserverance', 'perseverance'], ['calamaties', 'calamities'],
        ['selfpreservation', 'self-preservation', 2], ['culumniated', 'calumniated'], ['co monly', 'commonly'], ['secureties', 'securities'],
        ['State government will have the advant', 'State governments will have the advant'], ['preorgatives', 'prerogatives'],
        ['selfappointed', 'self-appointed'], ['are numberous', 'are numerous'], ['under on alarm', 'under an alarm'],
        ['by t\ne local affairs', 'by the local affairs'], ['regulatious', 'regulations'], ['sixtyfive', 'sixty-five'], ['must allbe', 'must all be'],
        ['primative', 'primitive'], ['uniformed mass', 'uninformed mass'], ['introduce a a system', 'introduce a system'],
        ['wellestablished', 'well-established'], ['Pennsylvanis', 'Pennsylvania'], ['to fill up ?? VACANCIES', 'to fill up ALL VACANCIES'],
        ['anycounterbalancing', 'any counterbalancing', 2], ['scrunity', 'scrutiny', 2], ['repub lican', 'republican', 2],
        ['pub lic', 'public', 2], ['is nattainable', 'is unattainable', 2], ['selfdefense', 'self-defense'], ['welltimed', 'well-timed'],
        ['judicary', 'judiciary'], ['inconviences', 'inconveniences'], ['judical power', 'judicial power'], ['AUTHORUZE', 'AUTHORIZE'],
        ['rules of COMMONSENSE', 'rules of COMMON SENSE'], ['life, Usays he,e or by', 'life, (says he) or by'],
        ['society Usays hee, whether', 'society (says he), whether'],
      ],
      skip: [{ from: /^\*There are two slightly different versions/, to: /^No\. LXXI\.$/ }],
      chapter: { heading: /^No\. ([IVXL]+)\.$/, title: 'next', titleMore: /^\(/, count: 85, label: 'No.' },
      notes: 'end-list', verse: false,
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      // The Revolution is America's; England's of 1688 by its place. The late war is America's own, the treaty of peace its end.
      'the Revolution': 'Q192769', ...at('revolution', 'Q192769', 'c23-p14', 'c37-p19', 'c85-p09'),
      'c26-p07: revolution #2': 'Q189508', 'c26-p08: revolution': 'Q189508', 'c52-p06: revolution': 'Q189508',
      ...at('late war', 'Q40949', 'c22-p11', 'c25-p12', 'c29-p19', 'c34-p12'),
      ...at('treaty of peace', 'Q217450', 'c03-p13', 'c07-p05', 'c14-p10'),
      'c19-p11: war of thirty years': 'Q2487', ...at('Annapolis', 'Q2996243', 'c40-p05#1', 'c40-p05#2', 'c40-p06'),
      // New York the city in an edition's imprint and where a sentence says so; Philip V of Macedon and Philip II.
      ...at('New York', 'Q60', 'c57-p10#1', 'c61-p06#3', 'c61-p06#4', 'c78-p01', 'c79-p01', 'c80-p01', 'c81-p01', 'c82-p01', 'c83-p01', 'c84-p01', 'c85-p01'),
      ...at('Philip', 'Q237248', 'c18-p22#1', 'c18-p22#2'),
      // Holland the province; Pennsylvania's own Bill of Rights.
      ...at('Holland', 'Q762943', 'c20-p19', 'c20-p23'), 'c25-p13: Bill of Rights': null,
      England: 'Q179876', France: 'Q70972', Germany: 'Q12548', Prussia: 'Q27306', Lacedaemon: 'Q5690', 'at full liberty': null, States: null, 'paper': null, 'barometer': null, 'c61-p06: Cambridge': null,
      // The Constitution by the phrases that can mean no other (the bare word is left: it is also a State's or any), and the Confederation, the Articles'.
      'proposed Constitution': 'Q11698', 'new Constitution': 'Q11698', 'federal Constitution': 'Q11698', Confederation: 'Q493620',
      'articles of Confederation': 'Q493620', 'articles of confederation': 'Q493620', 'ARTICLES OF THE CONFEDERATION': 'Q493620', 'articles of the Confederation': 'Q493620',
      ...at('federal Constitution', null, 'c39-p19', 'c40-p05', 'c41-p04'),
      'c07-p04: federal constitution': null,
      'Lycian confederacy': 'Q1485014',
      // Number 13's Flanders is the county; number 1's and 80's capitals name the Constitution proposed; the rest of the
      // capitals are emphasis, the Cosmi the magistrates of Crete (no entry), and the Protest of Pennsylvania's minority has none.
      'PROPOSED CONSTITUTION': 'Q11698', Flanders: 'Q157070', Cosmi: null, 'FUNDAMENTAL PRINCIPLES': null, 'President of Confederated': null,
      'ALTERATIONS AND PROVISIONS IN': null, 'ARE THE ONLY INSTANCES IN WHICH': null, 'Protest of the Minority of the Convention': null,
      'DIRECTLY CONTEMPLATES THE COGNIZANCE OF DISPUTES BETWEEN THE CITIZENS OF THE SAME STATE': null,
      'TO THE ATTAINMENT OF THIS OBJECT THE CONFORMITY': null,
      'TO THE TRUE PRINCIPLES OF REPUBLICAN GOVERNMENT ITS ANALOGY TO YOUR OWN STATE CONSTITUTION': null,
      // ideas named in small letters; the Ireland of its own Parliament; Italy the peninsula
      'common law': 'Q30216', Ireland: 'Q215530', Italy: 'Q145694', Protestant: 'Q23540', education: 'Q2512021', 'c31-p05: ethics': 'Q9465',
      // Names the cast feeds that Wikidata does not give the item, or that stand only as part of another name.
      'New York': 'Q1384', MADISON: 'Q11813', JAY: 'Q310847', Britain: 'Q161885', 'Rhode Island': 'Q1387', 'North Carolina': 'Q1454',
      Georgia: 'Q1428', Vermont: 'Q16551', Kentucky: 'Q1603', Maine: 'Q724', 'State of North Carolina': 'Q1454',
      'State of Rhode Island': 'Q1387', Lacedaemonians: 'Q5690', Lacedaemonian: 'Q5690', Athenians: 'Q844930', Achaeans: 'Q244796',
      'Achaean league': 'Q244796', 'Amphictyonic council': 'Q182875', 'Amphictyonic confederacy': 'Q182875', Amphictyons: 'Q182875',
      Locrians: 'Q3836325', Philip: 'Q130650', Alexander: 'Q8409', 'second Punic War': 'Q6271', 'PELOPONNESIAN war': 'Q33745',
      'battle of Leuctra': 'Q461599', 'war with Xerxes': 'Q1122337', AEtolians: 'Q245273', Thebans: 'Q5760', SAMNIANS: 'Q156882',
      MEGARENSIANS: 'Q184864', Delphos: 'Q75459', Greeks: 'Q11772', Romans: 'Q1747689', Mississippi: 'Q1497',
      'West India Islands': 'Q669037', Holland: 'Q170072', 'Union of the Netherlands': 'Q216165', 'union of Utrecht': 'Q216165',
      Commentaries: 'Q2986212', Essays: 'Q5399391', 'Abbe Mably': 'Q202555', 'Abbe Milot': 'Q949412', Thuanus: 'Q1312086',
      Pfeffel: 'Q2964980', Encyclopedia: 'Q447', Neckar: 'Q123062', 'Notes on the State of Virginia': 'Q4261404', Lolme: 'Q116870',
      Rutherford: 'Q7793697', Martin: 'Q540530', 'Prince of Orange': 'Q129987', Marlborough: 'Q19176', 'treaty of Hanover': 'Q2472006',
      'peace of Westphalia': 'Q150995', 'treaty of Westphalia': 'Q150995', 'Imperial Chamber': 'Q707604', Donawerth: 'Q53742',
      Doge: 'Q3712541', Venice: 'Q4948', Ottoman: 'Q12560', 'PETITION OF RIGHT': 'Q584063', 'Bill of Rights': 'Q219447',
      'Long Parliament of Charles I': 'Q535158', 'House of Commons': 'Q5914852', 'British House of Commons': 'Q5914852',
      'House of Lords': 'Q110314449', 'Scotch Parliament': 'Q1650523', 'British Constitution': 'Q784210', Montgomery: 'Q487572',
      'Montgomery County': 'Q487572', Saratoga: 'Q518097', Wyoming: 'Q604264', 'Polish Diet': 'Q2660626',
      'Roman Tribuneship': 'Q11704729', 'American Revolution': 'Q192769', 'Congress of 1774': 'Q252612',
      'existing Congress': 'Q1195929', 'present Congress': 'Q1195929', 'late convention': 'Q405475', 'revolution in 1688': 'Q189508',
      'Annapolis Convention': 'Q2996243', 'Philip V of Macedon': 'Q237248', 'Declaration of Independence': 'Q127912',
      Canada: 'Q251668', America: 'Q30', Blackstone: 'Q332449', Brutus: 'Q223440', Burgh: 'Q6130488', Caesar: 'Q1048',
      Cromwell: 'Q44279', Fox: 'Q438131', Hume: 'Q37160', Jefferson: 'Q11812', Jenkinson: 'Q2654558', Maximilian: 'Q150726',
      Numa: 'Q200031', Scipio: 'Q2253', Wolsey: 'Q206512',
    },
  },
  /* Georges Sorel's Reflections on Violence (1908), in T. E. Hulme's authorised translation (London: George Allen &
     Unwin, 1915). Project Gutenberg has no edition; English Wikisource has the book's pages typed from a scan and
     checked against it (wikisource.mjs reads them). */
  {
    slug: 'reflections-on-violence',
    title: 'Reflections on Violence',
    author: { name: 'Georges Sorel', qid: 'Q313666', born: 1847, died: 1922 },
    translator: { name: 'T. E. Hulme', died: 1917 },
    // The work: articles in the Mouvement Socialiste in the first six months of 1906 (the book's own note), a book in
    // May 1908 (the note to the third French edition). Its era is those years, from the strikes of 1905 it speaks of.
    work: { qid: 'Q7307304', written: 1906, published: 1908 },
    era: [1905, 1908],
    wikisource: {
      work: 'Reflections on Violence',
      index: 'Georges Sorel, Reflections On Violence (1915).djvu',
      // The dedication, the note to the third French edition, the text and the appendix; not the half-title, the title page,
      // the contents and the publisher's list of other books.
      pages: '9,11,15-56,57-65,66-87,88-113,114-139,140-181,182-218,219-265,266-309,311-313',
      read: '2026-12-16',
      licence: 'English Wikisource, Reflections on Violence, typed from a scan of T. E. Hulme’s translation (London: George Allen & Unwin, '
        + '1915), each page marked there as proofread. The book is in the public domain; Wikisource and its contributors, whose own additions are '
        + 'under CC BY-SA 4.0, are credited for the typing. The headers, page numbers and links of their pages have been removed.',
    },
    published: 1915,
    edition: 'T. E. Hulme’s authorised translation, London: George Allen & Unwin',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Georges Sorel died on 29 August 1922 and the translator Thomas Ernest Hulme on 28 September 1917, so the last term in '
        + 'Ireland and the UK (life plus 70 years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 1992. The '
        + 'book first appeared in Paris in 1908 and this translation in London in 1915, and every work published before 1931 is in the '
        + 'public domain in the United States. The edition carries no one else’s words: its notes are Sorel’s, with a few of the translator’s.',
      checked: '2026-12-16',
    },
    // No position: the site's course does not teach Sorel, and no source read for this entry places this book by one of
    // the five values. Its place is disputed: he wrote it as a revolutionary syndicalist, and was close to the
    // nationalist right a few years later. Two sources that differ would be shown side by side here (marks.js).
    positionNone: 'applies-none',
    // The dedication and the note to the third French edition share chapter 0; the letter to Halévy (the book's
    // Introduction) is 1, the introduction to the first publication 2, the seven chapters 101 to 107 and the appendix
    // 800. A chapter opens with its summary, as printed, and its parts are numbered "I", "II" ….
    layout: {
      // Slips of the typing at Wikisource (a scanner's readings left standing: "Pamell" for "Parnell"), each put back to
      // the word the edition prints: the whole text was compared with the OCR of two copies of the edition at the
      // Internet Archive (reflectionsonvio00soreuoft, cu31924074961735), and the names read on the first one's page images. A slip that
      // is the edition's own stays ("catholiques soceaun", "De Mutz", "Gérault-Richaurd", "Anatol France").
      fix: [
        ['upside dovn', 'upside down'], ['difiicult', 'difficult'], ['corporative exclusivehess', 'corporative exclusiveness'],
        ['Système hisiorique', 'Système historique'], ['This miltary epic', 'This military epic'], ['municipahty', 'municipality'],
        ["conditions of'modern", 'conditions of modern'], ['their ontemporaries', 'their contemporaries'], ['pimishment', 'punishment'],
        ['This poUcy', 'This policy'], ['the poUticians', 'the politicians'], ['des syndieats', 'des syndicats'],
        ['socicaldémocratie', 'socialdémocratie'], ['Études socicalistes', 'Études socialistes'], ['Socialisme thorique', 'Socialisme théorique'],
        ['Insegnamenti sodali', 'Insegnamenti sociali'], ['Insegnanitnti sociali', 'Insegnamenti sociali'], ['syndicates o£', 'syndicates of'],
        ['disappeared;one', 'disappeared; one'], ['that the the was bound', 'that the type was bound'], ['how as the formation', 'how was the formation'],
        ['Due de Guise', 'Duc de Guise'], ['Pamell', 'Parnell', 4], ['Femand Pelloutier', 'Fernand Pelloutier'], ['Léon de Sellhac', 'Léon de Seilhac'],
        ['says Hamack', 'says Harnack'], ['observed that bis conception', 'observed that his conception'], ['Vut according to Molinari', 'But according to Molinari'], ['la 1égalité', 'la légalité'], ['Febniary', 'February'], ['Member of Parhament', 'Member of Parliament'],
        ['Petite Répuhlique', 'Petite République'], ['Fé1ix Faure', 'Félix Faure'], ['F. de Pressensè', 'F. de Pressensé'], ['workmen\'s féte', 'workmen\'s fête'],
      ],
      opens: /^(A NOTE TO THE THIRD|INTRODUCTION\b|CHAPTER [IVX]+$|APPENDIX$)/,
      start: /^A LA MÉMOIRE/,
      end: /^THE END$/,
      drop: [/^INTRODUCTION$/, /^APOLOGY FOR VIOLENCE$/],
      front: {
        title: 'A note to the third French edition',
        pieces: [{ heading: /^A NOTE TO THE THIRD FRENCH EDITION$/, title: 'A note to the third French edition' }],
      },
      sections: [
        { heading: /^LETTER TO DANIEL HALEVY$/, n: 1, title: 'Introduction: letter to Daniel Halevy' },
        { heading: /^INTRODUCTION TO THE FIRST PUBLICATION/, n: 2, title: 'Introduction to the first publication' },
        { heading: /^APPENDIX$/, n: 800, title: 'Appendix: apology for violence', after: true },
      ],
      chapter: { heading: /^CHAPTER ([IVX]+)$/, title: 'next', count: 7, base: 100 },
      notes: 'end-list', verse: false,
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      // "Japan" is given back to the entity it had (the Tokugawa shogunate, Q205662): the lake build of 18 December 2026
      // (step 8e) gave the Empire of Japan more mentions, which would have moved this book's Japan to it. Sorel's Japan of
      // 1905–1908 (c107-p72) is the Empire in fact: a change for a later pass to make, not this step's.
      Japan: 'Q205662',
      // The Revolution is France's of 1789; that of 1848 by its place, and the proletarian one to come left untagged.
      'the Revolution': 'Q6534', 'c101-n72: the Revolution': 'Q622774',
      ...at('the Revolution', null, 'c104-p80', 'c107-p77', 'c107-p123', 'c107-p124#1', 'c107-p124#2'),
      'Spanish war in the time of Napoleon': 'Q152499',
      // The League is the Catholic one of the wars of religion, but that of the Rights of Man in chapter 6's later pages.
      ...at('League', 'Q1429947', 'c106-p88#1', 'c106-p88#3', 'c106-p88#4'),
      'c102-p51: Georges Renard': 'Q14869771', 'c102-n53: Renard #1': null, 'c106-n116: Georges Renard': null,
      ...at('Empire', 'Q2277', 'c102-p77#1', 'c102-p77#2', 'c102-p80'),
      'liberty of the slaughter-houses': null,
      ...at('Emperor', 'Q517', 'c103-p22', 'c107-n151'),
      ...at('Empire', 'Q71084', 'c102-p71', 'c102-p72#1', 'c102-p72#2', 'c103-p13', 'c107-p148', 'c800-p09'), 'c106-p98: Empire': 'Q71092',
      // Rome under the emperors is no republic, and the Rome of the popes and of 1871 is neither; the Republic is France's third.
      ...at('Rome', 'Q1747689', 'c102-p77', 'c102-p78', 'c107-p72'), ...at('Rome', null, 'c104-n69', 'c106-p114', 'c106-p155'),
      ...at('Republic', 'Q70802', 'c101-n25', 'c101-p37', 'c103-p64', 'c106-p80', 'c106-p105', 'c107-p16'), 'c106-p79: Republic': 'Q17167',
      // Parties: the French ones of 1908, not their later or foreign namesakes.
      ...untag('Republic', 'Conservatives', 'Republicans', 'Republican Party', 'Liberals', 'Congress', 'paper', 'nucleus', 'barometer', 'Geneva'),
      // Antimilitarism (Q506674) came into the lake on 19 December 2026 as an ideology of the Revolutionary Socialist
      // Workers' Party (Wikidata's item as read then), after this book was tagged; the one mention, in the chapter's
      // summary at its head, stays plain as it shipped (its cast lists it).
      ...untag('Antimilitarism'),
      'Unified Socialist Party': 'Q1332068', England: 'Q21', Bruno: 'Q36330', Ruskin: 'Q179126', 'Giordano Bruno': 'Q36330', Shakespeare: 'Q692', 'wars of Liberty': 'Q207318', 'd’Estournelles de Constant': 'Q238731',
      'c103-p36: King’s': null, 'c01-p37: Jerusalem': null, 'c102-p43: natural law': null, 'c105-n61: Saxony': 'Q153015', 'c107-n40: Saxe-Weimar': 'Q155570',
      // the volume of Jaurès's history, not the party of 2023 that bears the name
      'La Convention': null,
      Owen: 'Q179374', Capital: 'Q58784', 'Queen Nathalie': 'Q263949',
      Madame: null, 'Municipal Council': null, Northern: null, 'Sixteenth-century': null,
      // ideas named in small letters, and the reviews as the notes write them
      'class war': 'Q1744607', education: 'Q2512021', ethics: 'Q9465', Protestant: 'Q23540', Protestants: 'Q23540', protestantism: 'Q23540',
      'anti-Semitism': 'Q22649', antisemites: 'Q22649', 'Mouvement socialiste': 'Q4473337', 'Cahiers de la quinzaine': 'Q2933126',
      'Journal des économistes': 'Q3186872', 'l’Humanité': 'Q1137404', 'c102-p12: Ireland': 'Q22890',
      'wars of liberty': 'Q207318',
      // Names the cast feeds that Wikidata does not give the item, or that stand only as part of another name.
      Church: 'Q9592', 'Louis Dreyfus': 'Q3262554', 'Dreyfus affair': 'Q173457', 'Origin of Tragedy': 'Q1053359',
      'Généalogie': 'Q230302', Molinari: 'Q468473', Provinciales: 'Q1279437', 'Roman Empire': 'Q2277',
      'Chamber of Deputies': 'Q320283', 'General André': 'Q666579', League: 'Q696189', 'L’Humanité': 'Q1137404', Bureau: 'Q61764346',
      Commune: 'Q133132', Greeks: 'Q11772', Romans: 'Q1747689', 'Foundations of the Metaphysic of Custom': 'Q1550565',
      'L’Ancien Régime': 'Q3178724', 'Guérard': 'Q3059912', Bon: 'Q294572', Bourdeau: 'Q2956366', Concordat: 'Q1428015',
      Guieysse: 'Q8323043', Maine: 'Q1195523', Acilii: 'Q11924317', Allemanistes: 'Q2705289', Bonnier: 'Q1063760',
      'Court of Cassation': 'Q1138599', 'battle of Fleurus': 'Q678227', Renard: 'Q14869771', Mountain: 'Q820122',
      'Saint Simon': 'Q82934', 'Abbé Loisy': 'Q918361', Alexander: 'Q8409', 'Anatol France': 'Q42443',
      'Minna von Barnhelm': 'Q1209859', Blanquists: 'Q881698', Braunschvieg: 'Q951066', 'Bréhier': 'Q81497', Brentano: 'Q62830',
      'Brentano of Munich': 'Q62830', 'Champ-de-Flore': 'Q28303', Buffet: 'Q2847400', 'Lur-Saluces': 'Q3060240', Cavaignac: 'Q573739',
      'Chant du Départ': 'Q1365006', 'Chénier': 'Q736424', 'Confédération Générale du Travail': 'Q1125638',
      'Confédération du Travail': 'Q1125638', Corsica: 'Q14112', 'Time and Free Will': 'Q185825', Creusot: 'Q329664', Croce: 'Q192348',
      'd’Hulst': 'Q3301022', 'Robert Owen': 'Q179374', Duma: 'Q1649453', Roy: 'Q274358', Flocon: 'Q3068564', 'Méline': 'Q459914',
      'Grand Duke Sergius': 'Q248900', Guesdistes: 'Q2451197', 'Hébrard': 'Q2825190', Holland: 'Q170072', Jansen: 'Q67635',
      Jansenist: 'Q1287', Jellinck: 'Q61954', Jemmapes: 'Q855271', Valmy: 'Q4411', Jeremiah: 'Q131590', Judet: 'Q3057017',
      Kapital: 'Q58784', Manifesto: 'Q40591', 'Struggles of the Classes': 'Q8486557', Leipzig: 'Q151005', Seilhac: 'Q55672250',
      'Don Juan': 'Q210372', Nimrod: 'Q201861', 'Victor Hugo': 'Q535', 'Paul Tennery': 'Q177139', Peguy: 'Q334965', Quixotes: 'Q480',
      Raynal: 'Q727782', 'Saint Polycarpe': 'Q192371', 'society of Saint Vincent de Paul': 'Q1528836', 'Saint-Cyr': 'Q1132066',
      Sudekum: 'Q123399', 'Tammany Hall': 'Q432139', 'Théodore Koerner': 'Q84204', Tousseil: 'Q445317', Turot: 'Q3132097',
      Vandevelde: 'Q286556', 'Vendéens': 'Q8628', 'Vilredo Pareto': 'Q11031', Crusades: 'Q12546', 'War of Secession': 'Q8676',
      'war of 1870': 'Q46083', 'coup d’état of 1851': 'Q1315743', 'revolution of 1848': 'Q622774',
      'Declaration of the Rights of Man': 'Q169759', 'League of the Rights of Man': 'Q1429947', 'Bourses du Travail': 'Q17049335',
      'Bourse du Travail': 'Q17049335', 'Napoleon III': 'Q7721', 'Professor Bougie': 'Q710052', 'Débats': 'Q2565164',
      Correspondant: 'Q591512', 'Cahiers de la Quinzaine': 'Q2933126', 'Panama scandal': 'Q766534', 'Panama affair': 'Q766534',
      Temps: 'Q639137', 'insurrection of the month of June': 'Q671542', 'English Parliament': 'Q2739604', 'New York': 'Q60',
      Monceau: 'Q457728', 'Monceaules Mines': 'Q457728', 'Pressensé': 'Q3081753', Algeria: 'Q218272', Florac: 'Q20097', Marx: 'Q9061',
      'Jaurès': 'Q12688', Renan: 'Q157155', Hartmann: 'Q77057', Pascal: 'Q1290', Taine: 'Q297726', America: 'Q30', Sorel: 'Q313666',
      Allard: 'Q970329', Tocqueville: 'Q140694', Escobar: 'Q129402', Newman: 'Q44490', Rousseau: 'Q6527', Robespierre: 'Q44197', Aurore: 'Q2599521', Parnell: 'Q317436',
      Witte: 'Q155329', 'Hervé': 'Q764182', Mazzini: 'Q187336', 'Métin': 'Q2831425', 'Vogüé': 'Q16053', Boileau: 'Q188857',
      Calvin: 'Q37577', Deville: 'Q1489558', 'Louis-Philippe': 'Q7771', Luther: 'Q9554', Malet: 'Q589205', Murat: 'Q151173',
      Priscilla: 'Q2462868', Spencer: 'Q144535', Vico: 'Q178709', Bellamy: 'Q455776', Blackstone: 'Q332449', Caesar: 'Q1048',
      Carnegie: 'Q484265', Galileo: 'Q307', Gervinus: 'Q61648', MacMahon: 'Q158838', Mahomet: 'Q9458', Matin: 'Q3224404',
      Morny: 'Q965335', Roosevelt: 'Q33866', Zola: 'Q504',
    },
  },
  /* Mahan's The Influence of Sea Power upon History, 1660–1783 (Boston: Little, Brown, 1890), in its twelfth edition:
     Project Gutenberg eBook #13529. The words are Mahan's alone; his preface is dated December 1889. */
  {
    slug: 'influence-of-sea-power-upon-history',
    title: 'The Influence of Sea Power upon History, 1660–1783',
    author: { name: 'Alfred Thayer Mahan', qid: 'Q142988', born: 1840, died: 1914 },
    translator: null,
    // The work: the preface signed in December 1889, the book published in 1890 (its copyright notice; Wikisource gives
    // the same year). Its era is the one its title and its preface give it, "from 1660 … to 1783, the end of the American
    // Revolution".
    work: { qid: 'Q1139846', written: 1889, published: 1890 },
    era: [1660, 1783],
    gutenberg: 13529,
    published: 1890,
    edition: 'the twelfth edition (Boston: Little, Brown and Company)',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Alfred Thayer Mahan died on 1 December 1914 (Wikidata Q142988; Wikisource gives the same year), so the term in Ireland and the '
        + 'UK (life plus 70 years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 1984. The book was first '
        + 'published in 1890; the text is that of the twelfth edition, whose title page has no year and whose notices give Mahan’s '
        + 'copyright of 1890 and its renewal by Ellen Lyle Mahan in 1918, the last year of the first term of 28 years; every work '
        + 'published before 1931 is in the public domain in the United States. The edition carries no one else’s words. The Project '
        + 'Gutenberg licence allows the text to be used freely once its header, footer and licence are removed '
        + '(gutenberg.org/policy/license.html).',
      checked: '2026-12-17',
    },
    // No position: the site's course does not teach Mahan, the Master Index gives him a field (geopolitics, strategic
    // studies) and no place on the line from left to right, and no source read for this entry places this naval history
    // on it.
    positionNone: 'applies-none',
    // The preface and the introductory chapter, which the book numbers with neither, share chapter 0; then fourteen
    // chapters, each with its long title in the block after its number. The title page, the contents, the lists of maps
    // and plans, the half-title and the index of pages go (`start`, `skip`, `drop`, `end`). The 245 notes are numbered
    // through the book and listed under "FOOTNOTES:" at each chapter's end (`notes`: 'end'). Its indented blocks are
    // quotations, set as prose, but for Macaulay's eight lines. The plates are not shown, and each keeps its place in the
    // text as its caption in brackets, with "Plate" for the file's "Pl." and, where the plate has its number alone, the
    // name the book's own list of plans gives it (I, II, III and VIII).
    layout: {
      start: /^PREFACE\.$/,
      fix: [
        // Chapter II's title loses the dash the contents list gives it.
        ['1665-1667. SEA\n', '1665-1667.--SEA\n'],
        ['[Illustration: MEDITERRANEAN SEA]', '[Map: Mediterranean Sea]'],
        ['[Illustration: ENGLISH CHANNEL AND NORTH SEA.]', '[Map: English Channel and North Sea]'],
        ['[Illustration: PENINSULA OF INDIA AND CEYLON.]', '[Map: Peninsula of India and Ceylon]'],
        ['[Illustration: NORTH ATLANTIC OCEAN.]', '[Map: North Atlantic Ocean]'],
        ['[Illustration: Pl. I.]', '[Plate I. Four Days’ Battle, 1666]'],
        ['[Illustration: Pl. II.]', '[Plate II. Four Days’ Battle, 1666]'],
        ['[Illustration: Pl. III.]', '[Plate III. Battle of Solebay, 1672]'],
        ['[Illustration: Pl. IV. TEXEL. Aug. 21, 1673.]', '[Plate IV. Texel. Aug. 21, 1673]'],
        ['[Illustration: Pl. V. STROMBOLI JAN. 8, 1676. Pl. Va. POCOCK AND\n   D\'ACHÉ 1758.]', '[Plate V. Stromboli Jan. 8, 1676. Plate Va. Pocock and D’Aché 1758]'],
        ['[Illustration: Pl. VI. LA HOUGUE MAY 29, 1692. Pl. VIa. BEACHY\n   HEAD JULY 10, 1690.]', '[Plate VI. La Hougue May 29, 1692. Plate VIa. Beachy Head July 10, 1690]'],
        ['[Illustration: Pl. VII. MATTHEWS. FEB., 1744., Pl. VIIa. BYNG.\n   MAY, 1756.]', '[Plate VII. Matthews. Feb., 1744. Plate VIIa. Byng. May, 1756]'],
        ['[Illustration: Pl. VIII.]', '[Plate VIII. Hawke and Conflans, 1759]'],
        ['[Illustration: Pl. IX. KEPPEL OFF USHANT JULY 27, 1778.]', '[Plate IX. Keppel off Ushant July 27, 1778]'],
        ['[Illustration: Pl. X. D\'ESTAING AND BYRON JULY 6, 1779]', '[Plate X. D’Estaing and Byron July 6, 1779]'],
        ['[Illustration: Pl. XI. RODNEY & GUICHEN APRIL 17, 1780.]', '[Plate XI. Rodney & Guichen April 17, 1780]'],
        ['[Illustration: Pl. XII. ARBUTHNOT & DESTOUCHES. MARCH 16, 1781.]', '[Plate XII. Arbuthnot & Destouches. March 16, 1781]'],
        ['[Illustration: Pl. XIII. PORTO PRAYA. APRIL 16, 1781.]', '[Plate XIII. Porto Praya. April 16, 1781]'],
        ['[Illustration: Pl. XIV. SUFFREN & HUGHES. FEB. 17. 1782.]', '[Plate XIV. Suffren & Hughes. Feb. 17, 1782]'],
        ['[Illustration: Pl. XV. SUFFREN & HUGHES. APRIL 12, 1782.]', '[Plate XV. Suffren & Hughes. April 12, 1782]'],
        ['[Illustration: Pl. XVI. SUFFREN & HUGHES. JULY 6, 1782.]', '[Plate XVI. Suffren & Hughes. July 6, 1782]'],
        ['[Illustration: Pl. XVII. SUFFREN AND HUGHES SEPT. 3, 1782.]', '[Plate XVII. Suffren and Hughes Sept. 3, 1782]'],
        ['[Illustration: Pl. XVIII. HOOD & DE GRASSE. JAN. 25 & 26, 1782.]', '[Plate XVIII. Hood & De Grasse. Jan. 25 & 26, 1782]'],
        ['[Illustration: Pl. XIX. HOOD & DE GRASSE. JAN. 25, 1782.]', '[Plate XIX. Hood & De Grasse. Jan. 25, 1782]'],
        ['[Illustration: Pl. XX. RODNEY & DE GRASSE. APRIL 9, 1782.]', '[Plate XX. Rodney & De Grasse. April 9, 1782]'],
        ['[Illustration: Pl. XXI. RODNEY & DE GRASSE. APRIL 12, 1782.]', '[Plate XXI. Rodney & De Grasse. April 12, 1782]'],
      ],
      skip: [{ from: /^CONTENTS\.$/, to: /^INFLUENCE$/ }],
      drop: [/^INFLUENCE$/, /^OF$/, /^SEA POWER UPON HISTORY\.$/, /^\*(\s+\*)+$/],
      front: {
        title: 'Preface and introductory',
        pieces: [{ heading: /^PREFACE\.$/, title: 'Preface' }, { heading: /^INTRODUCTORY\.$/, title: 'Introductory' }],
      },
      chapter: { heading: /^CHAPTER ([IVX]+)\.$/, title: 'next', count: 14 },
      end: /^INDEX\.$/,
      notes: 'end', verse: false, keep: [/^\s+"Then on both sides the leaders$/],
      proper: ['Anglo-Dutch', 'Four', 'Days', 'League', 'Succession', 'Head', 'Great', 'Aix-la-Chapelle', 'D’Aché', 'Regency'],
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      // Names this book keeps to itself, since other books on the shelf hold them as their own too (the casts’ local names,
      // 18 December 2026): each is given back to its entity here.
      'New York': 'Q60', 'New World': 'Q828', Marlborough: 'Q153803', Choiseul: 'Q289149', Blenheim: 'Q154635',
      Mississippi: 'Q1497', Malabar: 'Q473181', 'House of Commons': 'Q5914852', Ottoman: 'Q12560',
      Franklin: 'Q34969', Richelieu: 'Q26702', Alexander: 'Q8409',
      // "Japan" is given back to the entity it had (the Tokugawa shogunate, Q205662): the lake build of 18 December 2026
      // (step 8e) gave the Empire of Japan more mentions, which would have moved this book's Japan to it. Mahan's Japan of the
      // seventeenth-century trade (c02-p16) is the shogunate's.
      Japan: 'Q205662',
      // “Pl. Va.” is the plate’s number (V a), not Virginia’s abbreviation.
      'Va.': null,
      // “The wars of the French Republic and the First Empire” (c01-p02, c01-p11, c14-p02): the First Republic of 1792, not
      // the France of today, whose alias the name is.
      'French Republic': 'Q58296',
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      // The later states this book means in an older sense, as the other books here send them: France the kingdom, India
      // the subcontinent, Austria the Habsburg monarchy, Italy the peninsula, the Netherlands the Low Countries (the
      // Spanish and Austrian provinces), Germany the Empire's lands, Ireland the island, Egypt the Ottoman province,
      // Turkey the Ottoman Empire, Peru the viceroyalty, and the islands as islands or colonies. Malta, Dominica, Panama,
      // Australia, Guinea, Senegal and Greece stay plain: the lake has only their present-day states. So do Norway (the
      // state of 1905, not the coast "from Cape Finisterre … to Norway" of 1650), the Philippines (the republic of 1946)
      // and the Bahamas (the state of 1973), the Spanish and British colonies of the book's wars (18 December 2026).
      France: 'Q70972', India: 'Q60140', Austria: 'Q153136', Italy: 'Q145694', Netherlands: 'Q476033', Germany: 'Q12548',
      Ireland: 'Q22890', Egypt: 'Q491507', Turkey: 'Q12560', Peru: 'Q211435', Norway: null, Philippines: null, Bahamas: null, Cyprus: 'Q644636',
      Mauritius: 'Q2656389', 'Cape Verde': 'Q31878253', Jamaica: 'Q2526023', Cuba: 'Q2039931', Grenada: 'Q3116419',
      // The longer names these would otherwise cut (Santiago de Cuba and French India, which stand once, are left whole and plain).
      'House of Austria': 'Q65968', 'Santiago de Cuba': null, 'French India': null,
      // The cast's book-only names (bibliotheca/data/cast/influence-of-sea-power-upon-history.json, 17 December 2026): a
      // surname, a title or a short name the book gives a man or a place, which Wikidata does not give the item.
      Holland: 'Q170072', Rodney: 'Q332426', Hughes: 'Q3048560', America: 'Q828', Howe: 'Q332616', Lucia: 'Q760', Colbert: 'Q188971',
      Walpole: 'Q104190', Monk: 'Q335106', Keppel: 'Q332972', Hyder: 'Q1569078', Rooke: 'Q128983', Rupert: 'Q76930', Bussy: 'Q2959500',
      Byron: 'Q507665', Hasdrubal: 'Q311702', Clive: 'Q162296', Cromwell: 'Q44279', Protector: 'Q44279', Graves: 'Q334087', Matthews: 'Q278125',
      'King James': 'Q126188', Fayette: 'Q186652', Clinton: 'Q450734', Boscawen: 'Q695276', Hoste: 'Q2425021', Johnstone: 'Q3101673',
      Collingwood: 'Q335267', Herbert: 'Q336660', Lally: 'Q1374634', Barrington: 'Q941326', Burgoyne: 'Q436775', Witt: 'Q318362', Arnold: 'Q887226',
      Frederick: 'Q33550', Jervis: 'Q335254', Arbuthnot: 'Q3294852', Pretender: 'Q211681', Macaulay: 'Q315989',
      Russell: 'Q333596', Benbow: 'Q592237', Camden: 'Q1539513', Nero: 'Q441191', Helena: 'Q34497', Jena: 'Q154426', Montcalm: 'Q453589',
      Vernon: 'Q713145', Watson: 'Q5083387', Braddock: 'Q113412', Pellew: 'Q335338', Keith: 'Q337525', Mary: 'Q130812', Saxe: 'Q76723',
      Africanus: 'Q2253', Blake: 'Q320959', Bonaparte: 'Q517', Burke: 'Q165792', Jefferson: 'Q11812', Jenkins: 'Q1536332', Malo: 'Q163108',
      Valetta: 'Q23800', Wolfe: 'Q379812',
      // Names after D’, which the cast never offers (its overrides marked "placed" feed the three admirals).
      'D’Estaing': 'Q694048', 'D’Aché': 'Q2850964', 'D’Orvilliers': 'Q933791',
      // Battles, sieges and wars by their whole phrase, to the event and not to the place in it.
      'battle of the Nile': 'Q243979', 'battle of the Boyne': 'Q644960', 'battle of Malaga': 'Q694502', 'battle of the Texel': 'Q2064362',
      'battle of Trafalgar': 'Q171416', 'battle of Stromboli': 'Q1814863', 'battle of Ushant': 'Q1343040',
      'battle of Navarino': 'Q238440', 'battle of Bantry Bay': 'Q2096337', 'battle of Beachy Head': 'Q1248605', 'battle of La Hougue': 'Q2265686',
      'battle of Plassey': 'Q203233', 'battle of Porto Praya': 'Q2732287', 'battle of Trincomalee': 'Q2601158', 'battle of Toulon': 'Q677929',
      'siege of Londonderry': 'Q3776135', 'siege of Gibraltar': 'Q815145',
      'War of the League of Augsburg': 'Q152218', 'war of the American Revolution': 'Q40949', 'War of the American Revolution': 'Q40949',
      'American War of Secession': 'Q8676',
      // Namesakes the dictionary gives the wrong item: Washington is the general (the city only where it is burned in 1814),
      // Congress the Continental Congress, Arnold the traitor of 1780 (Thomas Arnold only where the book quotes his History
      // of Rome), Dubois the abbé and cardinal, Georgia the colony, the Ohio its river, Wilmington the town in North Carolina
      // that Cornwallis fell back on, Porto the Porto Novo of the Coromandel coast, Ceylon the island, the Quadruple Alliance
      // that of 1718, Hindustan the peninsula; "paper" is a State paper or a paper blockade.
      Washington: 'Q23', ...at('Washington', 'Q61', 'c01-p23', 'c02-p113'),
      Congress: 'Q26718', Arnold: 'Q298237', ...at('Arnold', 'Q887226', 'c00-p03'), Dubois: 'Q542800', Georgia: 'Q785035',
      Ohio: 'Q4915', Wilmington: 'Q659400', 'Porto Novo': 'Q2542786', Ceylon: 'Q4526612', 'Quadruple Alliance': 'Q3536825',
      Hindustan: 'Q60140', ...untag('paper'),
      // Ideas the Master Index has, where the sentence means them: international law (the declarations of 1778 to 1780,
      // Suffren's conduct); the liberty of putting into Spanish harbours (c06-p20) is a permission, not the idea.
      'international law': 'Q4394526', 'International law': 'Q4394526', ...at('liberty', null, 'c06-p20'),
      // "States" is the common noun (the maritime States, the Italian States, the Southern States), never the United States;
      // and three ships named after places, each set in quotation marks: the ironclad ‘Solferino’, the ‘Yarmouth’, ‘L’Orient’.
      ...untag('States'), ...at('Solferino', null, 'c02-p58'), ...at('Yarmouth', null, 'c08-p52'), ...at('L’Orient', null, 'c12-p47'),
      // The Armed Neutrality of 1780 (the cast's local name for the league, and the “armed neutrality” of c08-p58 that
      // the same paragraph dates twenty years after 1760); the western hemisphere in lower case, as the cast has it in capitals.
      'Armed Neutrality': 'Q5146014', 'armed neutrality': 'Q5146014', 'western hemisphere': 'Q181982',
      // The reading of 17 December 2026 (vm-workflows/reader-5dec/step8-b2.txt). A ship's name is no link: it stands in
      // quotation marks (“Hannibal,” “Ville de Paris”), and every capitalised link inside quotation marks was read.
      ...untag('Ville de Paris'), ...at('Alabama', null, 'c02-p113'), ...at('United States', null, 'c03-n58'), ...at('Brooklyn', null, 'c09-p56'),
      ...at('Cornwall', null, 'c10-p23', 'c10-p27', 'c10-p28'), ...at('Hannibal', null, 'c12-p05', 'c12-p09#1', 'c12-p09#2', 'c12-p11', 'c12-p17', 'c12-p19'),
      ...at('Canada', null, 'c13-p12'), ...at('Barfleur', null, 'c13-p15', 'c13-p52'), ...at('Marlborough', null, 'c13-p46#1', 'c13-p46#2'),
      ...at('Namur', null, 'c13-p54'),
      // "West India" (the islands, their trade, their fleets) is the West Indies, not India; "East India" where it means
      // the region (an East India company, an East India ship) the East Indies, and the Company by its whole name: the
      // Dutch one founded in 1602 (c02-p16) and the French one revived under Fleuri, whose ships served La Bourdonnais and
      // went to the Coromandel coast (c06-p17, c07-p23, c08-p50); England's stays the English Company. The Dutch West India
      // Company is left whole and plain: Wikidata's item for it (Q617066, read 17 December 2026) dates its founding to 2015.
      'West India': 'Q669037', 'West India Company': null, 'East India': 'Q213137',
      ...at('East India Company', 'Q159766', 'c02-p16'), ...at('East India Company', 'Q213663', 'c06-p17', 'c07-p23', 'c08-p50'),
      // "Monarchy" where it means a state (the Spanish monarchy, that extensive monarchy, the old monarchy of France) is
      // no link; it stays where it means the form of government (Montesquieu's spirit of monarchy, an absolute monarchy).
      // The "New Universal Monarchy" that Louis XIV was feared to seek is the idea of universal monarchy.
      ...at('monarchy', null, 'c01-p64', 'c01-p93', 'c03-p64', 'c05-p07#1', 'c05-p07#2', 'c05-p09', 'c05-p11', 'c05-p26', 'c06-p25', 'c08-p97', 'c14-p58'),
      'Universal Monarchy': 'Q5670212',
      // The States-General of 1789 are France's; the others are the Dutch Republic's. The Province of Holland is the
      // county that was a province of the Republic until 1795. De Witt's link takes the "De".
      ...at('States-General', 'Q207304', 'c09-p16'), 'Province of Holland': 'Q762943', 'De Witt': 'Q318362',
      // The states by the items of the years the sentence is of. Great Britain the kingdom of 1707 to 1800; but the
      // United Kingdom where Mahan writes of his own day or after 1801 (Britain now, Jomini's principle, the Queen's
      // title of Empress, the peace after Napoleon, a war of commerce-destroying today, the manoeuvres of 1888), and the
      // island where the sentence is of the years before the union of 1707 (William and Mary) or of both ages at once, or
      // stands in a book's title (James's Naval History). Russia the empire proclaimed in 1721, but the tsardom before it
      // (the Great Northern War, Alberoni's diplomacy of 1718). Prussia the kingdom of 1701. Naples the kingdom, but the
      // city where ships anchor before it or threaten to bombard it (c06-p07, c06-p28, c07-p15).
      'Great Britain': 'Q161885', ...at('Great Britain', 'Q174193', 'c01-p26', 'c01-n65#1', 'c01-n65#2', 'c06-p17', 'c14-p02', 'c14-p65#1', 'c14-n66'),
      ...at('Great Britain', 'Q23666', 'c04-p09', 'c14-p65#2', 'c14-n56'),
      Russia: 'Q34266', ...at('Russia', 'Q186096', 'c02-p26', 'c05-p52#1', 'c05-p52#2', 'c05-p52#3', 'c06-p07', 'c06-p14#1', 'c06-p14#2'),
      Prussia: 'Q27306', Naples: 'Q173065', ...at('Naples', 'Q2634', 'c06-p07', 'c06-p28#2', 'c07-p15#1', 'c07-p15#3'),
      // The book's ideas (17 December 2026), each by the Wikidata item whose label and description were read that day:
      // sea power, the book's subject, is "maritime power" (Q11308878, "military power over the oceans", which Wikidata
      // also calls "sea power"); where "a sea power" or "a great sea power" is a state that holds it (England, Holland,
      // the South) it is left untagged. The control of the sea is the command of the sea (Q1761621, its alias "sea
      // control"); "commerce-destroying" and "guerre de course" are commerce raiding (Q986676); the blockade (Q273976),
      // neutrality (Q9049677), naval strategy (Q11559269), the secret treaty of 1701 (Q1498487) and the right of search
      // that Spain claimed over English ships (Q604627, "right of visit": a state's warships stopping and inspecting
      // foreign merchant ships). Privateering's item has no description, contraband's is of goods outlawed (not
      // contraband of war), and "colony" is mostly the American colonies: those stay untagged.
      'sea power': 'Q11308878', 'Sea Power': 'Q11308878',
      ...at('sea power', null, 'c01-p09', 'c01-p22', 'c01-p32', 'c01-p33#2', 'c02-p113#1', 'c02-p113#2', 'c03-p04', 'c03-p61#2', 'c03-p65#2',
        'c05-p29', 'c05-p50', 'c08-p14', 'c09-p35', 'c09-p39'),
      'control of the sea': 'Q1761621', 'commerce-destroying': 'Q986676', 'guerre de course': 'Q986676',
      blockade: 'Q273976', blockades: 'Q273976', neutrality: 'Q9049677', 'naval strategy': 'Q11559269',
      'secret treaty': 'Q1498487', 'right of search': 'Q604627', ...at('maritime power', null, 'c01-p64'),
      // The second sample of 60 links (17 December 2026): "the German Empire" of 1672 and 1681 (c03-p48, c04-p01) is the Holy
      // Roman Empire, not the empire of 1871; the "Straits of Calais" (c02-p94) are the strait, not the town.
      'German Empire': 'Q12548', ...at('Calais', null, 'c02-p94'),
      // The book's own names for the people and places its cast was given on 17 December 2026 (local: Wikidata does not give
      // the entity these names, so this book alone gives them; each item's label, description and dates are in the cast's note).
      'Comte d’Estrées': 'Q1685583', 'La Galissonière': 'Q1638357', 'Lamotte-Picquet': 'Q2446788', Missiessy: 'Q3580044',
      Evertzen: 'Q956175', 'Count de Rochambeau': 'Q508363', 'Straits of Malacca': 'Q48359', 'Cadiz Bay': 'Q662059',
      'Southern Confederacy': 'Q81931', Zama: 'Q200056', Trebia: 'Q271873', 'Admiral Cordova': 'Q3068000', 'Admiral Digby': 'Q7343544',
      'Admiral Hosier': 'Q5481325', 'Admiral Kempenfeldt': 'Q4219274', Calder: 'Q714425', 'Colonel Laurens': 'Q3181906',
      Destouches: 'Q2960245', 'Commodore Destouches': 'Q2960245', Hotham: 'Q3568715', 'Commodore Hotham': 'Q3568715',
      'General Gates': 'Q365124', 'Major General Greene': 'Q366113', 'Huguenot Schomberg': 'Q61718', 'Marshal Schomberg': 'Q61718',
      Langara: 'Q2790369', 'Marshal de Conflans': 'Q222743', Willaumez: 'Q3164355',
      // Two names the lake already gives their entities, which the cast does not feed again (its overrides say why).
      Strasburg: 'Q6602', Reggio: 'Q8471',
      // Saint Lucia under its whole name, not "Lucia" alone inside it; and words round a name that are no name of their
      // own (a title, an office, a book's title, a pass of the Mississippi's delta), which the test of names left
      // untagged would otherwise ask the cast to account for (18 December 2026).
      ...at('Santa Lucia', 'Q760', 'c13-p28'), ...at('Dutch Provinces', null, 'c02-p04'), ...at('English Admiral', null, 'c07-p21'),
      ...at('Letters of Lord', null, 'c14-n39'), ...at('Life of Lord', null, 'c07-n26'), ...at('Lord', null, 'c13-p75'),
      ...at('Mistresses', null, 'c02-p13'), ...at('North-German', null, 'c05-p10'), ...at('Pensionary', null, 'c03-p44'),
      ...at('Private Letter', null, 'c12-n110'), ...at('South Pass', null, 'c01-p19'), ...at('Dutch West India Company', null, 'c02-p18'),
      // Four places the cast feeds that the era rule held back (their items are dated after 1890 by a later status: the
      // national park round the fortress, Puerto Rico as a territory, Sint Eustatius as a municipality): the places are meant.
      'Brimstone Hill': 'Q200521', 'Porto Rico': 'Q1183', 'St. Eustatius': 'Q26180',
    },
  },

  {
    // The treaty that ended the war with Germany (order of 17 December 2026), whole: the fifteen parts with their annexes
    // and tables, Part I being the Covenant of the League of Nations. It has no author: `author` names its makers as
    // its title does, with the role "parties", and no Wikidata item.
    slug: 'treaty-of-versailles',
    title: 'The Treaty of Peace with Germany (Treaty of Versailles, 1919)',
    author: { name: 'The Allied and Associated Powers and Germany', qid: null, born: null, died: null, role: 'parties' },
    translator: null,
    work: { qid: 'Q8736', written: 1919, published: 1919 },
    era: [1914, 1919],
    wikisource: {
      work: 'Treaty of Versailles',
      index: 'Treaty of Peace - Versailles (1919) Ottawa.djvu',
      pages: '5-171',
      read: '2026-12-17',
      headings: 'line',
      licence: 'English Wikisource, Treaty of Versailles, typed from a scan of the English text printed for the Parliament of Canada (Ottawa: '
        + 'J. de Labroquerie Taché, 1919; Sessional Paper No. 41), each page marked there as proofread or validated. The treaty is in the '
        + 'public domain; Wikisource and its contributors, whose own additions are under CC BY-SA 4.0, are credited for the typing. The headers, '
        + 'page numbers and links of their pages have been removed. The text was read word by word against two other printings, Harper’s '
        + 'Pictorial Library of the World War, volume XII (Project Gutenberg #44213), and the Avalon Project’s: where both agree against it, a '
        + 'slip of the typing or of the Ottawa print itself has been put right (as “1886” for 1865 in Article 40); where they differ, the print stands.',
    },
    published: 1919,
    edition: 'the English text as printed for the Parliament of Canada, Ottawa, 1919',
    rights: {
      us: 'pd', uk: 'pd',
      // No person's life measures the term: it runs from the act (officialTerms). Each rule read on the page it names.
      official: [
        // The Crown copyright of a work published before the 1988 Act: its Schedule 1, paragraph 41 (read 17 December 2026),
        // applies to the existing works to which section 163 applies, and keeps a published literary work's copyright
        // until it would have expired under the 1956 Act; the Copyright Act 1956, s.39(3)(b) (legislation.gov.uk/ukpga/
        // Eliz2/4-5/74/section/39/enacted, read the same day), ended it fifty years from the end of the calendar year of
        // first publication. The longest term the 1988 Act gives a work of unknown authorship (s.12(3), read by the
        // builder the same day) ended in 1989.
        { where: 'United Kingdom', ended: 1969, read: '2026-12-17', url: 'https://www.legislation.gov.uk/ukpga/1988/48/schedule/1/paragraph/41',
          rule: 'a work of the Crown published in 1919: under the Copyright, Designs and Patents Act 1988, Schedule 1, paragraph 41(2)(a), the Crown '
            + 'copyright in a published literary work lasted until it would have expired under the Copyright Act 1956, section 39, fifty years from '
            + 'the end of the year of first publication, so to the end of 1969 (were it a work of unknown authorship instead, its longest term, 70 years '
            + 'from the end of the year in which it was made available, s.12(3) of the 1988 Act, ended in 1989)' },
        { where: 'Ireland', ended: 1989, read: '2026-12-17', url: 'https://www.irishstatutebook.ie/eli/2000/act/28/section/24/enacted/en/html',
          rule: 'an anonymous work: 70 years after it was first lawfully made available to the public (Copyright and Related Rights Act 2000, s.24(2)); as a '
            + 'work of a Government its term was shorter, 50 years from the end of the year in which it was made (s.191)' },
      ],
      basis: 'A treaty is an official act and names no author: no life measures its term. It was signed on 28 June 1919, and this English text was '
        + 'published in 1919. In the United Kingdom, as a work of the Crown published before the Copyright, Designs and Patents Act 1988, its copyright '
        + 'lasted, by that Act’s Schedule 1, paragraph 41(2)(a), only until it would have expired under the Copyright Act 1956, section 39: fifty years '
        + 'from the end of the year of first publication, so to the end of 1969 (and the longest term the 1988 Act gives a work of unknown authorship, '
        + '70 years from the end of the year in which it was made available, s.12(3), would have ended in 1989). In Ireland its term (70 years after it '
        + 'was made available: Copyright and Related Rights Act 2000, s.24(2)) ended in 1989; as a work of a Government (s.191) it ended sooner; and every '
        + 'work published before 1931 is in the public domain in the United States (17 U.S.C. § 304).',
      checked: '2026-12-17',
    },
    // No position: a treaty is an act of its parties, not a work of argument by an author; the site's course does not name
    // it (fe/learning), and no source read for this entry places it on the line from left to right.
    positionNone: 'applies-none',
    // The fifteen parts are its chapters; the title, the Powers and their plenipotentiaries before Part I are chapter 0. The
    // headings of sections, chapters, annexes and articles stand in the text as paragraphs, the lists and tables keep their
    // lines, and the clause of signature with the signatures closes Part XV as in the print.
    // The typed text was read whole against two others, word by word: the treaty in Harper's Pictorial Library of the World
    // War, volume XII (Project Gutenberg #44213), and the Avalon Project's (avalon.law.yale.edu/imt/partiii.asp and its
    // fellows). Its articles run from 1 to 440 with none missing. Where both of the others agree against it, it has been
    // corrected (the first list below: slips of the typing and a few of the Ottawa print itself, "1886" and "1896" for the
    // treaties of 1865 and 1866 in Article 40, "17, 1898" for 1868 in Article 354); where they differ between themselves, or
    // only in spelling ("authorized", "authorised"), the print stands. The second list holds slips the print's own pages put
    // right (a name its preamble or its signatures spell) and three of its numbering: the first of two "Article 125" is
    // 123. The signatures stood in two columns, the right-hand one of the first page (Bolivia, Brazil) set after the
    // left-hand one of the second.
    layout: {
      fix: [
        ['Any full self-governing', 'Any fully self-governing'], ['be constitued to', 'be constituted to'], ['a report of the', 'a report by the'],
        ['its convenants under', 'its covenants under'], ['upon conditions', 'upon such conditions'], ['Eucador', 'Ecuador'], ['the riyer Bartsch', 'the river Bartsch'],
        ['Kosel, Schreihersdorf', 'Kosel, Schreibersdorf'], ['of Unruhstad and', 'of Unruhstadt and'], ['Schwerin, Binbaum', 'Schwerin, Birnbaum'],
        ['boundary separting', 'boundary separating'], ['river Bheda about', 'river Rheda about'], ['at the head of the', 'at the bend of the'],
        ['or chanriel which', 'or channel which'], ['25, 1886, August', '25, 1865, August'], ['18, 1896, February', '18, 1866, February'],
        ['of Mettlaeh, with', 'of Mettlach, with'], ['of Koschberg, east', 'of Roschberg, east'], ['cession by Grermany to', 'cession by Germany to'],
        ['MINING PROPERTIES', 'MINING PROPERTY'], ['purposes shall also be', 'purposes shall always be'], ['and Bailways) of', 'and Railways) of'],
        ['with Gerinany, France\'s', 'with Germany, France\'s'], ['may create prior', 'may create a prior'], ['any obligation of', 'any obligations of'],
        ['Thone persons who', 'Those persons who'], ['Lorrainers for the purpose of the', 'Lorrainers for the purposes of the'], ['immovable pioperty', 'immovable property'],
        ['Lorraine im 1913', 'Lorraine in 1913'], ['VIII (Separation', 'VIII (Reparation'], ['from the coining into', 'from the coming into'],
        ['and coining from', 'and coming from'], ['August 3, 1911, by', 'August 3, 1914, by'], ['May 10, I871, of', 'May 10, 1871, of'],
        ['in acordance with', 'in accordance with'], ['November 11, 191S', 'November 11, 1918'], ['the Kuthenians to', 'the Ruthenians to'],
        ['Powers and other', 'Powers and the other'], ['every discription', 'every description'], ['Prussia with the', 'Prussia which the'],
        ['Kreis of Ealkenberg', 'Kreis of Falkenberg'], ['passing east of Ziilz', 'passing east of Zülz'], ['the statement of', 'the settlement of'],
        ['the Separation Commission', 'the Reparation Commission'], ['of the Kogat and', 'of the Nogat and'], ['Kelpin, Pulvermiihl', 'Kelpin, Pulvermühl'],
        ['Sygum, Fdngsberg', 'Sygum, Ringsberg'], ['and Osternau and', 'and Ostenau and'], ['Fohr and Antrum and', 'Fohr and Amrum and'],
        ['Landräthe, Amlsvorsteher', 'Landräthe, Amtsvorsteher'], ['necessary force, shall', 'necessary forces, shall'], ['commune (Gemende', 'commune (Gemeinde'],
        ['west of Euttebiill', 'west of Ruttebüll'], ['right to option must', 'right to opt must'], ['financial and other', 'financial or other'],
        ['September 23, 1912', 'September 28, 1912'], ['February 26, 1S85, the', 'February 26, 1885, the'], ['which ate situated', 'which are situated'],
        ['Eor this purpose', 'For this purpose'], ['these intruments', 'these instruments'], ['of judical organization', 'of judicial organization'],
        ['the Egyption Government', 'the Egyptian Government'], ['Egyption goods entering', 'Egyptian goods entering'], ['with referrence', 'with reference'],
        ['of Kiachow, railways', 'of Kiaochow, railways'], ['said school will', 'said schools will'], ['the Germany Navy', 'the German Navy'],
        ['Emit Georg von Strauss', 'Emil Georg von Strauss'], ['to be fitted to', 'to be fit to'], ['to Commissioners', 'to Commissions'],
        ['The finding of the', 'The findings of the'], ['the payments above', 'the payments mentioned above'], ['but not take any', 'but not to take any'],
        ['and for the payment', 'and for payment'], ['2) Prom time to', '2) From time to'], ['Powers or neutral', 'Powers or of neutral'],
        ['shall determined', 'shall determine'], ['following years', 'following five years'], ['in such forms as', 'in such form as'],
        ['present arrangements', 'present arrangement'], ['such liability under', 'such liabilities under'], ['the current agreed', 'the current or agreed'],
        ['January 10, 1919', 'January 16, 1919'], ['operating in and of', 'operating in any of'], ['Treasury Ponds deposited', 'Treasury Bonds deposited'],
        ['Article 292 Part', 'Article 292 of Part'], ['of Haniburg, Bremen', 'of Hamburg, Bremen'], ['as concern them', 'as concerns them'],
        ['outbreak of the war', 'outbreak of war'], ['to take other proceedings', 'to take such other proceedings'], ['regard the decision of', 'regard the decisions of'],
        ['Treaty will be considered', 'Treaty will not be considered'], ['Tribunal provided for by Section VI or', 'Tribunal provided for in Section VI or'],
        ['by the Arbitrator', 'by an Arbitrator'], ['the restitutions', 'the restitution'], ['of liquidation effected', 'of liquidations effected'],
        ['be paid by the State', 'be paid by that State'], ['and imports upon', 'and imposts upon'], ['position obtained', 'position obtaining'],
        ['adequate compensations', 'adequate compensation'], ['paragraph (a), the', 'paragraph (d), the'], ['orders, directors', 'orders, directions'],
        ['Ador, if be is willing', 'Ador, if he is willing'], ['State had the rights', 'State had rights'], ['may be had at any', 'may be made at any'],
        ['the Allied or Associated national', 'the Allied and Associated national'], ['and concession granted', 'and concessions granted'],
        ['from the date of demand', 'from the date of the demand'], ['with the law or', 'with the laws or'], ['Other Insurance', 'Other Insurances'],
        ['re-insurance existing', 're-insurances existing'], ['liquidation of business or', 'liquidation of businesses or'],
        ['manufactured, or literary', 'manufactured, or of literary'], ['consider is necessary', 'consider it necessary'], ['company or other', 'company or any other'],
        ['in, or exercise', 'in, or to exercise'], ['or transmit duty', 'or transit duty'], ['the Older (Odra', 'the Oder (Odra'],
        ['same shall reply to', 'same shall apply to'], ['the date of which', 'the date on which'], ['during the fire years', 'during the five years'],
        ['of the coining into', 'of the coming into'], ['and improvements', 'and improvement'], ['17, 1898, together', '17, 1868, together'],
        ['the abovementioned Conventions', 'the abovementioned Convention'], ['Article 238 above', 'Article 338 above'], ['most favourabie', 'most favourable'],
        ['the normal condition of', 'the normal conditions of'], ['which objection', 'which such objection'], ['the Government concerned', 'the Governments concerned'],
        ['the recommendation contained', 'the recommendations contained'], ['request it apply', 'request it to apply'], ['the conventions are', 'the convention is'],
        ['Gex districts are', 'Gex district are'], ['Article which has been', 'Article which had been'], ['Workmens’', 'Workmen’s'],
        ['Sections in and IV', 'Sections III and IV'], ['CLAUSES RELATING TO THE MOSELLE', 'CLAUSES RELATING TO THE RHINE AND THE MOSELLE'],
        ['line off Flensburg Ejord', 'line of Flensburg Fjord'], ['of any kind in and in any condition', 'of any kind and in any condition'],
        ['Noldau, Sterinersdorf', 'Noldau, Steinersdorf'], ['for those of higher calibre, of which is', 'for those the calibre of which is'],
        ["1924      }   8½   ——\nand each of the following five years   }", "1924          8½   ——\nand each of the following five years"], ['Germany undertakes to deliver to Italy', '4. Germany undertakes to deliver to Italy'],
        ['The above expression "dyestuffs', '5. The above expression "dyestuffs'], ['by Hr. Gustav Ador', 'by Mr. Gustave Ador'],
        ['fro mthe', 'from the'], ['Masssey', 'Massey'], ['Portugese', 'Portuguese'], ['King; of the Belgians', 'King of the Belgians'],
        ['Minister for Foreign Affaire,', 'Minister for Foreign Affairs,'], ['Sionzi', 'Saionzi'], ['Ismael Monties', 'Ismael Montes'], ['Rodrigo Ocgavio', 'Rodrigo Octavio'],
        ['Joseph Cook. G.C.M.G.', 'Joseph Cook, G.C.M.G.'], ["Article 125.\n\nThe provisions of Article 260 ", "Article 123.\n\nThe provisions of Article 260 "],
        ['Each batallion', 'Each battalion'], ['\nbatallion comprises 2', '\nbattalion comprises 2'], ['Article. 147.', 'Article 147.'], ['Article. 178.', 'Article 178.'], ["\n\ni.\n\n", "\n\n1. "], ["SECTION I.\n\nBelgium.", 'SECTION I. Belgium.'],
        ['SECTION 1. German', 'SECTION I. German'],
        // Part XI's heading alone is typed in title case: set in capitals as the others are, the builder gives it their
        // sentence case ("Aerial navigation", with `lower` below); the heading's words are unchanged.
        ['PART XI. Aerial Navigation.', 'PART XI. AERIAL NAVIGATION.'],
        ["\n\n[41]\n\n", "\n\n"],
        ["Lloyd George.\n    (L. S.) Ismael Montes.\n    (L. S.) Calogeras.\n    (L. S.)\n    (L. S.) Rodrigo Octavio.\n    (L. S.)\n    (L. S.)\n\n", "Lloyd George.\n"],
        ["(L. S.) Emile Vandervelde.\n", "(L. S.) Emile Vandervelde.\n    (L. S.) Ismael Montes.\n    (L. S.) Calogeras.\n    (L. S.)\n    (L. S.) Rodrigo Octavio.\n    (L. S.)\n    (L. S.)\n"],
      ],
      opens: /^PART [IVX]+\b/,
      front: { title: 'The Powers and their plenipotentiaries', pieces: [] },
      chapter: { heading: /^PART ([IVX]+)\.? (.+)$/, title: 'line', label: 'Part', count: 15 },
      tables: 'gaps',
      lower: ['clauses', 'navigation'], // Part XI is "Aerial navigation", in the sentence case of the others
      proper: ['League', 'Nations', 'Germany', 'German', 'Europe'],
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      // Names this book keeps to itself, since other books on the shelf hold them as their own too (the casts’ local names,
      // 18 December 2026): each is given back to its entity here.
      'New York': 'Q60', Klotz: 'Q179586', Schleswig: 'Q26167', 'Lloyd George': 'Q134982', Luxemburg: 'Q32',
      ...untag(...LIBERTY_IDIOMS, 'paper', 'States', 'Republic'),
      // The states of 1919 by the items of their day, where the lake's exact names would give the present-day state (as
      // the Economic Consequences of the Peace sends them): Japan the Empire, Great Britain the United Kingdom of 1801 to
      // 1922, India the British Raj, Turkey the Ottoman Empire, France the Third Republic, Poland the Second Republic,
      // Hungary the kingdom, Bulgaria, Greece, Serbia and Roumania their kingdoms, Egypt the Sultanate under the protectorate,
      // Morocco the French protectorate, Persia Qajar Iran, South Africa the Union; Washington and Rome the capitals.
      Japan: 'Q188712', 'Great Britain': 'Q174193', India: 'Q129286', Turkey: 'Q12560', Poland: 'Q207272', France: 'Q70802', 'French Republic': 'Q70802',
      Hungary: 'Q171150', Bulgaria: 'Q147909', Greece: 'Q209065', Serbia: 'Q241748', Egypt: 'Q370173', Morocco: 'Q907234', Roumania: 'Q203493',
      Persia: 'Q63158027', 'South Africa': 'Q193619', Washington: 'Q61', Rome: 'Q220',
      // Austria the First Republic of 1919, as the treaty sees the state it binds Germany to respect (Section VI of Part
      // III, the lists of Germany's former allies), but Austria-Hungary where an article speaks of the frontier of 1914
      // or the old boundary (c02-p15, c03-p329, c03-p334), and no link where an article reaches back to the treaties and
      // grants Germany made with "Austria" since 1 August 1914, the monarchy then and the republic after (c10-p127,
      // c10-p129); the Upper Austria of the frontier of 1914 is the crown land, left whole. China the Republic of 1912,
      // but the Qing empire of the treaty of 6 March 1898 (c04-p107) and of the instruments carried away in 1900–1901
      // (c04-p36). Russia is the country, as the Economic Consequences of the Peace gives it, but
      // the Russian Empire where an article speaks of 1914 or of its old frontier, and Germany of August 1914 the Empire.
      Austria: 'Q518101', ...at('Austria', 'Q28513', 'c02-p15#1', 'c03-p329', 'c03-p334'), ...at('Austria', null, 'c10-p127', 'c10-p129'),
      ...untag('Upper Austria'), China: 'Q13426199', ...at('China', 'Q8733', 'c04-p36#2', 'c04-p107'),
      ...at('Russia', 'Q34266', 'c00-p10', 'c02-p59', 'c02-p60', 'c02-p62', 'c03-p322', 'c03-p334', 'c03-p435', 'c10-p132#2', 'c10-p134#2'),
      ...at('Germany', 'Q43287', 'c00-p10'),
      // Salvador is the given name of Salvador Chamorro, Nicaragua's plenipotentiary, not El Salvador.
      ...at('Salvador', null, 'c00-p57', 'c15-v50'),
      // The treaty's ideas (17 December 2026), each by the Wikidata item whose label and description were read that day:
      // reparation is war reparations (Q194181, "compensation payments made after a war by the vanquished to the
      // victors"), but not the Covenant's reparation for a breach of an international obligation (c01-p56) nor the
      // Reparation Commission broken over a line (c08-p123); the plebiscite is the referendum (Q43109, whose alias it
      // is); arbitration (Q207946), but not the names of two courts (c04-p74, c10-p189); the protectorate (Q164142) only
      // where it is no named one (c10-p154); the League of Nations mandate (Q426759) in Article 22, not the Danube
      // Commission's mandate of 1856; the customs tariff (Q52389, "tax on the import and export of goods"), not the
      // railway and port tariffs; most favoured nation (Q827518); colonies in general (Q133156), not the Secretary of
      // State for the Colonies; and the neutrality of Luxembourg (Q9049677).
      reparation: 'Q194181', reparations: 'Q194181', ...at('reparation', null, 'c01-p56'), ...at('Reparation', null, 'c08-p123'),
      plebiscite: 'Q43109', arbitration: 'Q207946', ...at('Arbitration', null, 'c04-p74', 'c10-p189'),
      ...at('Protectorate', 'Q164142', 'c10-p154'), ...at('Protectorate', null, 'c04-p65', 'c04-p82', 'c08-p192'),
      ...at('mandate', 'Q426759', 'c01-p94', 'c01-p98'), ...at('mandates', 'Q426759', 'c01-p100'),
      ...at('tariff', 'Q52389', 'c04-p29', 'c10-p73'), ...at('tariffs', 'Q52389', 'c10-p71#1', 'c10-p71#2'),
      'most favoured nation': 'Q827518', colonies: 'Q133156', Colony: 'Q133156', ...at('Colonies', null, 'c00-v15'),
      ...at('neutrality', 'Q9049677', 'c03-p31'),
      // East Prussia is the province (the Master Index's Q103801), not the whole of Prussia its last word would take; West
      // Prussia has no entry, so it is left untagged rather than given to Prussia (the second sample, 17 December 2026).
      'East Prussia': 'Q103801', 'West Prussia': null,
      // The plenipotentiaries' names as the preamble and the signatures give them, which Wikidata does not give them (the
      // cast's local names, 17 December 2026: each item's label, description and dates read, the office in the cast's note).
      Bustamente: 'Q436585', 'Highness Prince Charoon': 'Q6581535', 'Venisélos': 'Q205545', 'Eleftherios Veniselos': 'Q205545',
      Crespi: 'Q2286799', Sonnino: 'Q320922', Makino: 'Q920993', 'Baron Makino': 'Q920993', Chinda: 'Q723859', 'Viscount Chinda': 'Q723859',
      Milner: 'Q356361', 'Right Honourable Viscount Milner': 'Q356361', Barnes: 'Q746232', 'Right Honourable George Nicoll Barnes': 'Q746232',
      Doherty: 'Q2959485', 'Honourable Charles Joseph Doherty': 'Q2959485', 'Honourable Arthur Lewis Sifton': 'Q363738',
      Hughes: 'Q152666', 'Right Honourable William Morris Hughes': 'Q152666', Massey: 'Q923806',
      'Right Honourable William Ferguson Massey': 'Q923806', Montagu: 'Q332572', 'Right Honourable Edwin Samuel Montague': 'Q332572',
      Coanda: 'Q515187', Bonilla: 'Q433531', 'Lieutenant-General the Right Honourable Jan Christian Smuts': 'Q214321',
      Heuvel: 'Q142627', 'Den Heuvel': 'Q142627', 'Honourable Charles Dunbar Burgess King': 'Q730622', 'Affonso Costa': 'Q383401',
      'Affonso Augusto da Costa': 'Q383401',
      // The territory of the Saar Basin that Section IV sets up (Q170361, founded 1920) and Hankow, the city (Q1208250): fed by
      // the cast, held back by the era rule as their items are dated after 1919.
      'Saar Basin': 'Q170361', Hankow: 'Q1208250',
      // Two names the lake already gives their entities, which the cast does not feed again (its overrides say why).
      Strasburg: 'Q6602', Smuts: 'Q214321',
      // The Maharaja of Bikaner under his whole style, as the other plenipotentiaries are; Prussian Moresnet, the Prussian
      // part, which is not Neutral Moresnet ("Moresnet" alone there was a wrong link); and words that are no name of
      // their own: a style, a museum and a king left unnamed, a general act and a convention the lake has no entry for
      // (18 December 2026).
      'Right Honourable': null, ...at('Major-General His Highness Maharaja Sir Ganga Singh Bahadur', 'Q5521008', 'c00-v25'),
      ...at('Prussian Moresnet', null, 'c03-p07'), ...at('Museum', null, 'c08-p197', 'c08-p198'), ...at('General Act', null, 'c04-p21#1', 'c04-p21#2'),
      ...at('His Majesty the King', null, 'c08-p191'), ...at('Protection of Industrial Property', null, 'c10-p380'),
      // The treaty's own bodies and sides: the Allied and Associated Powers (the Principal ones among them), the League and
      // its Covenant, the Armistice of 11 November 1918, the Free City of Danzig that Part III sets up.
      'Allied and Associated Powers': 'Q215669', 'Principal Allied and Associated Powers': 'Q215669', League: 'Q38130',
      Covenant: 'Q1769635', Armistice: 'Q253224', 'Free City of Danzig': 'Q216173', 'German Government': 'Q41304',
      // Book-only names the cast proposes (bibliotheca/data/cast/treaty-of-versailles.json).
      Siam: 'Q869', Holland: 'Q55', Bell: 'Q458248', Constanza: 'Q79808',
      // The ships Article 185 and the naval clauses list by name, not the places they are named after; the former Kingdom of
      // Poland, Congress Poland; Hanover, the city of a wireless station, which the lake has only as the old kingdom.
      ...at('Helgoland', null, 'c05-v129'), ...at('Posen', null, 'c05-v129'), ...at('Stettin', null, 'c05-v131'), ...at('Danzig', null, 'c05-v131'),
      ...at('Berlin', null, 'c05-v138'), ...at('Dania', null, 'c05-v140'), ...at('Schleswig', null, 'c05-v140'),
      'Kingdom of Poland': 'Q221457', ...untag('Hanover', 'liberty'), 'European Commission': 'Q1377293', // of the Danube
      // The Pas de Calais of the coal mines is the department; the Memel of Article 28 is the river (the Niemen).
      'Pas de Calais': 'Q12689', ...at('Memel', 'Q5622', 'c02-p62'),
      // The treaty's longer names for states, rivers and bodies the lake knows by others; the governments by their states.
      'Czecho-Slovak State': 'Q33946', 'Serb-Croat-Slovene State': 'Q15102440', 'Grand Duchy of Luxemburg': 'Q32',
      'Sherifian Empire': 'Q907234', 'Central Rhine Commission': 'Q190650', 'Nogat River': 'Q980095', 'Russstrom-Memel-Niemen': 'Q5622',
      'French Government': 'Q70802', 'Polish Government': 'Q207272', 'Belgian Government': 'Q31', 'Danish Government': 'Q35',
      'Egyptian Government': 'Q370173', 'Turkish Government': 'Q12560', 'Siamese Government': 'Q869',
      // Names the cast feeds as the book's own (local in bibliotheca/data/cast/treaty-of-versailles.json).
      'Opium Convention': 'Q751398', 'Abdul Hadi Aouni': 'Q2874705', 'Rustem Haidar': 'Q22948760', 'Rustem Haïdar': 'Q22948760',
      'Council of the Administration of the Ottoman Public Debt': 'Q358779',
      // The Roumanian plenipotentiary by his whole name, initials and all (the cast's "Ion I" would cut it at the first).
      'Ion I. C. Bratiano': 'Q462175',
      // The Final Protocol of Peking, 7 September 1901 (the Boxer Protocol), at its two places in the section on China.
      ...at('final Protocol', 'Q672556', 'c04-p26'), ...at('Final Protocol', 'Q672556', 'c04-p34'),
      // Ideas the Master Index has: international law, and the German customs union.
      // ("International Law" with capitals stands only in a professor's chair and a society's name, in the preamble.)
      'international law': 'Q4394526', ...untag('International Law'), Zollverein: 'Q155707',
    },
  },

  {
    // President Wilson's address to Congress on the terms of peace, whole: the Fourteen Points are its middle part.
    slug: 'fourteen-points-address',
    title: 'Address to Congress, 8 January 1918 (The Fourteen Points)',
    author: { name: 'Woodrow Wilson', qid: 'Q34296', born: 1856, died: 1924 },
    translator: null,
    work: { qid: 'Q157648', written: 1918, published: 1918 },
    era: [1914, 1918],
    gutenberg: 17427,
    published: 1918,
    edition: 'President Wilson’s Addresses (New York: Henry Holt and Company)',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Woodrow Wilson died on 3 February 1924 (Wikidata Q34296; Wikisource gives the same year), so the term in Ireland and the UK (life '
        + 'plus 70 years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 1994. The text is that of '
        + 'President Wilson’s Addresses, published in 1918 (copyright by Henry Holt and Company, 1918); its editor’s introduction and notes are '
        + 'not carried, only the title under which the book prints the address, “The Conditions of Peace” (its editor, George McLean '
        + 'Harper, died in 1947: Project Gutenberg’s page for the book, read 17 December 2026); and every work published before 1931 is in the public domain in the United States. The Project Gutenberg '
        + 'licence allows the text to be used freely once its header, footer and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-12-17',
    },
    // No position: the site's course does not name Wilson or the address (fe/learning), and no source read for this entry
    // places the address on the line from left to right.
    positionNone: 'applies-none',
    // One address of that book, under the title the book gives it; its line in brackets, "[Address delivered at a joint
    // session of the two Houses of Congress, January 8, 1918.]", is the editor's and goes. Read against the text of
    // Harper's "In Our First Year of War" (Project Gutenberg #24668: the same but for seven words and for the five words "in
    // the months to come", which it leaves out) and Wikisource's. The file writes the print's "coöperation" "cooeperation"
    // (Gutenberg's own page of the book has the right form).
    layout: {
      start: /^THE CONDITIONS OF PEACE$/,
      fix: [['cooeperation', 'coöperation', 17]],
      sections: [{ heading: /^THE CONDITIONS OF PEACE$/, n: 1, title: 'The Conditions of Peace' }],
      chapter: { heading: /^CHAPTER ([IVX]+)\.$/, title: 'next', count: 0 },
      drop: [/^\[Address delivered at a joint session/],
      end: /^FORCE TO THE UTMOST$/,
    },
    // Tagging decisions (see the Prince's for the form). The address is of 8 January 1918, in the war: Germany is the German
    // Empire, Austria (with Germany, the Central Empires) Austria-Hungary, and the other states the polities of that day, as the
    // Economic Consequences of the Peace gives them; Russia stays the country, as there.
    decisions: {
      ...untag(...LIBERTY_IDIOMS),
      Germany: 'Q43287', Austria: 'Q28513', France: 'Q70802', 'Great Britain': 'Q174193', Turkey: 'Q12560', Serbia: 'Q241748',
      Montenegro: 'Q386496', Rumania: 'Q203493', 'Central Empires': 'Q152283', Balkan: 'Q23522',
      // "Mr. Lloyd George", the British Prime Minister, a name Wikidata does not give him (the Economic Consequences of
      // the Peace keeps it local too).
      'Lloyd George': 'Q134982',
      // The second point's idea, the freedom of the seas, by the Master Index's entry for it.
      'freedom of navigation upon the seas': 'Q3566048', 'international law': 'Q4394526',
      // "the wrong done to France by Prussia in 1871": the Kingdom of Prussia (Q27306, 1701-1918). The first point's
      // secret covenants and understandings are secret treaties (Q1498487, "treaties between sovereign states hidden from
      // public knowledge", its alias "secret agreement"); the territorial integrity of the Balkan states, of Turkey's
      // peoples and of every state (Q526594, the principle of international law). Read in Wikidata 17 December 2026.
      Prussia: 'Q27306', 'territorial integrity': 'Q526594',
      ...at('secret covenants', 'Q1498487', 'c01-p06'), ...at('secret understandings', 'Q1498487', 'c01-p06'),
      // The Reichstag's resolutions "of the ninth of July last" (the cast leaves the whole name unresolved): the words
      // before "Reichstag", which is tagged, are no name of their own (18 December 2026).
      ...at('Resolutions of the German', null, 'c01-p03'),
    },
  },

  /* ---------- Step 8e, first batch (18 December 2026) ----------
     Books held only for one fact each (a death year, a translator, a printing), read now on the pages each entry names. */
  {
    // John Reed's account of the Bolshevik revolution in Petrograd and Moscow, whole: his preface, his notes and
    // explanations, the twelve chapters with his footnotes, and his appendix of documents to each chapter (they are his
    // book: he gathered and, as he says of the word "Soviet", translated them; the book names no other translator).
    slug: 'ten-days-that-shook-the-world',
    title: 'Ten Days That Shook the World',
    author: { name: 'John Reed', qid: 'Q310800', born: 1887, died: 1920 },
    translator: null,
    // The work: the preface is signed "New York, January 1st 1919", the book published by Boni and Liveright that year.
    // Its era is the autumn of 1917 it tells, from "the end of September, 1917" (chapter I) to the Peasants' Congress of
    // November and December (chapter XII and its appendix); the documents it prints are of those months.
    work: { qid: 'Q30925', written: 1919, published: 1919 },
    era: [1917, 1917],
    // The edition: Project Gutenberg eBook #3076, whose file names no printing; the page numbers its notes give the
    // book's pictures, its footnotes and its text are those of the first printing (New York: Boni and Liveright, 1919),
    // as compared with the Internet Archive's scan of that printing (tendaysthatshook00reed_1, its OCR read 18 December
    // 2026) at three places: footnote [1] ("Part of the famous “Sisson Documents.”"), footnote [7] (whose
    // "revolutionary" the file misspells "revoloutionary": the one slip put back, `fix`) and the Konovalov
    // scribbled pages of chapter IV, whose facsimile the file places at page 104, as the scan does.
    gutenberg: 3076,
    published: 1919,
    edition: 'the first edition (New York: Boni and Liveright, 1919)',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'John Reed died in Moscow on 17 October 1920 (English Wikipedia, John Reed (journalist), and Wikidata Q310800, date of death; '
        + 'Wikisource, Author:John Reed, gives 1887–1920; all read 18 December 2026), so the term in Ireland and the UK (life plus 70 years: '
        + 'Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 1990. The book was published in New York in 1919, and '
        + 'every work published before 1931 is in the public domain in the United States. The documents of its appendix are the Russian '
        + 'parties’, Soviets’ and governments’ of 1917, in English as the book gives them; the book names no translator but Reed ("I have '
        + 'translated it “Council”"), and the documents’ own makers are bodies and men of 1917 whose words, published then, are out of any '
        + 'term today. The Project Gutenberg licence allows the text to be used freely once its header, footer and licence are removed '
        + '(gutenberg.org/policy/license.html).',
      checked: '2026-12-18',
    },
    // No position: the site's course does not name Reed or the book (fe/learning, read 18 December 2026), and no source read
    // for this entry places the book on the line from left to right (the suggestions file's "Far left" is a suggestion with
    // no source and is not used).
    positionNone: 'applies-none',
    // Reed's preface and his "Notes and Explanations" share chapter 0 under their own headings; then twelve chapters, each
    // "Chapter I" with its title on the next line; then the twelve appendices, one to each chapter, each a chapter of its
    // own after the last (n = 101–112), their numbered sections ("1.") kept as the book sets them. The file's redactor's
    // note and the contents go (`start`), so does the half-title before chapter I, and so do the file's seventeen notes
    // where a picture stood ("[Graphic, page 33: …]", the redactor's words, not Reed's): Reed's own caption or
    // translation after each stays. The footnotes are numbered through the book and stand after the paragraph that cites
    // them ('bracket'). The tables of wages and prices keep their columns, and the passes and certificates their lines.
    layout: {
      start: /^Preface$/,
      fix: [['revoloutionary internationalist', 'revolutionary internationalist'],
        // Chapter XI's heading carries the file's reference to the appendix, which goes before the chapter's first
        // paragraph as a line of its own, so the title is the contents list's.
        ['The Conquest of Power (See App. XI, Sect. 1)\n', 'The Conquest of Power\n\n(See App. XI, Sect. 1)\n'],
        // The two tables of prices in the appendix to chapter I, whose rows the file runs together (a row's first word
        // ending the line before): set out again a row to a line, every word and figure as the file has it.
        ["_August_ 1914     _August_ 1917     _% Increase_ Black\nbread     _(Fund)_     .02 1/2     .12     330 White\nbread     _(Fund)_     .05     .20     300 Beef     _(Fund)_     .22\n     1.10     400 Veal     _(Fund)_     .26      2.15     727\nPork     _(Fund)_     .23     2.     770\nHerring     _(Fund)_     .06     .52     767\nCheese     _(Fund)_     .40     3.50     754\nButter     _(Fund)_     .48     3.20     557\nEggs     (Doz.)     .30     1.60     443\nMilk     _(Krushka)_     .07     .40     471","                                August 1914   August 1917   % Increase\nBlack bread         (Fund)      .02 1/2       .12           330\nWhite bread         (Fund)      .05           .20           300\nBeef                (Fund)      .22           1.10          400\nVeal                (Fund)      .26           2.15          727\nPork                (Fund)      .23           2.            770\nHerring             (Fund)      .06           .52           767\nCheese              (Fund)      .40           3.50          754\nButter              (Fund)      .48           3.20          557\nEggs                (Doz.)      .30           1.60          443\nMilk                (Krushka)   .07           .40           471"],
        ["_August_ 1914     _August_ 1917     % _Increase_ Calico     _(Arshin)_\n.11     1.40     1173 Cotton cloth     _(Arshin)_     .15     2.     1233\nDress Goods     _(Arshin)_     2.     40.     1900 Castor\nCloth     _(Arshin)_     6.     80.     1233 Men’s\nShoes     (Pair)     12.     144.     1097 Sole\nLeather          20.     400.     1900\nRubbers     (Pair)     2.50     15.     500 Men’s\nClothing     (Suit)     40.     400.–455.     900–1109\nTea     _(Fund)_     4.50     18.     300\nMatches     (Carton)     .10     .50     400\nSoap     _(Pood)_     4.50     40.     780\nGasoline     _(Vedro)_     1.70     11.     547\nCandles     _(Pood)_     8.50     100.     1076\nCaramel     _(Fund)_     .30     4.50     1400 Fire\nWood     (Load)     10.     120.     1100\nCharcoal          .80     13.     1525 Sundry Metal\nWare          1.     20.     1900\n","                                August 1914   August 1917   % Increase\nCalico              (Arshin)    .11           1.40          1173\nCotton cloth        (Arshin)    .15           2.            1233\nDress Goods         (Arshin)    2.            40.           1900\nCastor Cloth        (Arshin)    6.            80.           1233\nMen’s Shoes         (Pair)      12.           144.          1097\nSole Leather                    20.           400.          1900\nRubbers             (Pair)      2.50          15.           500\nMen’s Clothing      (Suit)      40.           400.–455.     900–1109\nTea                 (Fund)      4.50          18.           300\nMatches             (Carton)    .10           .50           400\nSoap                (Pood)      4.50          40.           780\nGasoline            (Vedro)     1.70          11.           547\nCandles             (Pood)      8.50          100.          1076\nCaramel             (Fund)      .30           4.50          1400\nFire Wood           (Load)      10.           120.          1100\nCharcoal                        .80           13.           1525\nSundry Metal Ware               1.            20.           1900"]],
      drop: [/^Ten Days That Shook The World$/, /^\[Graphic, page \d+/],
      front: {
        title: 'Preface and notes and explanations',
        pieces: [{ heading: /^Preface$/, title: 'Preface' }, { heading: /^Notes and Explanations$/, title: 'Notes and explanations' }],
      },
      chapter: { heading: /^Chapter ([IVX]+)$/, title: 'block', count: 12 },
      sections: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'].map((r, i) => ({
        heading: new RegExp(`^APPENDIX TO CHAPTER ${r}$`), n: 101 + i, title: `Appendix to chapter ${r}`, after: true })),
      notes: 'bracket', tables: true,
    },
    // Tagging decisions (see the Prince's for the form). The book is of October to December 1917, in the war: Germany is
    // the German Empire, Austria Austria-Hungary, England the United Kingdom (the Economic Consequences of the Peace and the
    // Fourteen Points give them so), Rumania and Serbia the
    // kingdoms of the day, Persia Qajar Iran, Finland the Grand Duchy (which declared its independence on 6 December
    // 1917, after the book's days) and Ukraine the Ukrainian People's Republic of 20 November 1917;
    // Russia stays the country, as in the Economic Consequences of the Peace. Read in
    // Wikidata 18 December 2026.
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      Germany: 'Q43287', Austria: 'Q28513', France: 'Q70802', England: 'Q174193', Rumania: 'Q203493', Serbia: 'Q241748',
      Persia: 'Q63158027', Finland: 'Q62633', Ukraine: 'Q243610',
      // Bosnia and Herzegovina was Austria-Hungary's (Q609233, which the lake has no entry for): left plain, as is the phrase
      // "Serbia and Montenegro", whose item is the union of 1992.
      'Bosnia and Herzegovina': null, 'Serbia and Montenegro': null,
      // The lake's matches that are not the book's: "Congress" is the Congress of Soviets, mostly, and sometimes the
      // Peasants' (the Indian National Congress, which the lake gives the bare word, is not); "Republic" a word (a Slovak
      // party of 2021); "Social Democrats", "Liberals", "Progressive Party" and "Labor Party" Russian and American parties,
      // not the Danish, British, Icelandic and British ones; "Rus" a word of the paper Novaya Rus; "Tenth" a number;
      // "CAN" a word of a table; "Rumanian" an adjective, not the language; "paper" is the newspaper, not the material.
      ...untag('Congress', 'Republic', 'Social Democrats', 'Social Democracy', 'Social Democrat', 'Democrats', 'Democrat', 'Liberals',
        'Progressive Party', 'Labor Party', 'Rus', 'Tenth', 'CAN', 'Rumanian', 'paper', 'Paper'),
      // The book's own names for the cast's entities, which the lake does not get (the cast report's book-only names):
      // Lenin, which Wikidata has as a given name; the Kaiser's "Wilhelm"; surnames Wikidata has as given names or other
      // men's ("Dan", "Gotz", "Lieber", "Abramovitch", "Williams", "Carlyle"); "Peter-Paul", the fortress.
      Lenin: 'Q1394', LENIN: 'Q1394', 'Peter-Paul': 'Q38646', Dan: 'Q588449', Gotz: 'Q4147135', Wilhelm: 'Q2677', Lieber: 'Q3856328',
      Abramovitch: 'Q2127059', Carlyle: 'Q151403', Williams: 'Q3890740',
      // "Tolstoy" is kept to the book as well (Keynes's Economic Consequences holds the surname as its own): Leo Tolstoy.
      Tolstoy: 'Q7243',
      // "Alexander Feodorvitch" (c04-p35, and with the surname in c10-p04) is Kerensky by his name and patronymic; "Ward"
      // is the city's district ("Ward Soviets", "Ward Dumas"), and "a Federated Republic of Europe" Trotsky's proposal, no
      // state: both left plain.
      'Alexander Feodorvitch Kerensky': 'Q48211', 'Alexander Feodorvitch': 'Q48211', Ward: null, 'Federated Republic': null,
      // "the Powers of the Entente" (c11-p164) are the Allies of the war; "Entente" in c00-p85 and c103-p48 is the French
      // newspaper of Petrograd. Left plain, with no entry to take them: the Moscow "Military Revolutionary Commitee" (so
      // spelt, c10-p48, c10-p59), not Petrograd's; the Petrograd "Military District", its "Staff Headquarters", the "Central
      // Duma" of the city, its "Council of Trade Unions", the parties' "Military Section"s, the Soviets' "Central Executive
      // Committees" (plural: the workers' and the peasants'), the Kremlin's "Spasskaya Gate", and the "All Workers" of the
      // proclamations' headings.
      Entente: 'Q215669', ...at('Entente', null, 'c00-p85', 'c103-p48'),
      ...untag('Military Revolutionary Commitee', 'Military District', 'Staff Headquarters', 'Central Duma', 'Council of Trade Unions',
        'Military Section', 'Central Executive Committees', 'Spasskaya Gate', 'All Workers'),
      // The ideas the book names that the Master Index has entries for (read in the lake 18 December 2026), each a term
      // wherever it stands: the proletariat and the bourgeoisie, the classes; civil war; self-determination of peoples;
      // private property (of the land); freedom of the press; the general strike; the secret treaties the Soviet published.
      proletariat: 'Q132603', bourgeoisie: 'Q52090', 'civil war': 'Q8465', 'Civil war': 'Q8465', 'self-determination': 'Q156595',
      'private property': 'Q555911', 'freedom of the press': 'Q22688', 'Freedom of the press': 'Q22688', 'general strike': 'Q49775',
      'secret treaties': 'Q1498487',
      // "the armies of the Western Front" (c12-p43) are Russia's front against Germany, not the front in France (the lake's).
      ...at('Western Front', null, 'c12-p43'),
      // "Tolstoy's “Death of Ivan the Terrible”" is A. K. Tolstoy's play; the cast's Tolstoy is Leo, whom the book names twice.
      ...at('Tolstoy', null, 'c01-p52'),
    },
  },

  {
    // Hilaire Belloc's essay on the tendency of capitalist industrial society towards the re-establishment of slavery,
    // whole: its introduction, nine sections, the appendix on "buying-out" and the conclusion, with his notes.
    slug: 'servile-state',
    title: 'The Servile State',
    author: { name: 'Hilaire Belloc', qid: 'Q333106', born: 1870, died: 1953 },
    translator: null,
    // The work: published in London by T. N. Foulis in 1912 (Wikisource's list of Belloc's works and the title page of
    // the scan below). Its era is the one its argument runs through, from "the Servile institution in Pagan antiquity"
    // to "the Insurance Act" of 1911 (its synopsis and Section Nine); the classical and medieval centuries are its
    // premise, the years it studies the English ones from the confiscation of the monastic land to its own day: the era
    // runs from the year it gives for the end of the monasteries' economic power ("All this economic power lay until 1535
    // in the hands of the …", Section Four) to the year of publication.
    work: { qid: 'Q7763395', written: 1912, published: 1912 },
    era: [1535, 1912],
    // The edition: Project Gutenberg eBook #64882, whose title page reads "T.N. Foulis London & Edinburgh 1912", the first
    // edition. Compared with the Internet Archive's scan of that printing (servilestate00belluoft, "London ; Edinburgh :
    // T.N. Foulis", 1912, its OCR read 18 December 2026) at three places: the epigraph ("there is no third course"), the
    // first note ("Save in this special sense of “Collectivist,” the word “Socialist” …", a footnote on its page there,
    // which the file sets with the others at the end) and the last words of the Conclusion ("Videat Deus").
    gutenberg: 64882,
    published: 1912,
    edition: 'the first edition (London and Edinburgh: T. N. Foulis, 1912)',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Hilaire Belloc died on 16 July 1953 (Wikidata Q333106, date of death, read 18 December 2026; Wikisource, Author:Hilaire Belloc, '
        + 'gives 1870–1953 and lists The Servile State, 1912), so the term in Ireland and the UK (life plus 70 years: Copyright and Related '
        + 'Rights Act 2000, s.24; CDPA s.12) ended on 31 December 2023. The book was published in 1912, and every work published before 1931 is '
        + 'in the public domain in the United States. The edition carries no one else’s words. The Project Gutenberg licence allows the text to '
        + 'be used freely once its header, footer and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-12-18',
    },
    // No position: the site's course does not name Belloc or the book (fe/learning, read 18 December 2026), and no source read
    // for this entry places it on the line from left to right (the suggestions file calls it "a third position", with no
    // source, and that is not used).
    positionNone: 'applies-none',
    // The epigraph and the dedication open chapter 0, the Introduction ("The Subject of This Book"); the title page's
    // imprint, the synopsis (the book's analytical contents) and the rules of asterisks go (`drop`, `skip`). Then nine
    // sections, "Section One" with its title on the next line (numbered in words, as the printing heads them; the headings
    // here give the numbers as the book's own synopsis does, "Section I": build-book.mjs, numbering 'words'), the appendix
    // on "buying-out" standing inside Section Eight under its own heading (it follows that section and comes before
    // Section Nine; the book numbers it with neither), and the Conclusion, whose heading the file runs into its first
    // sentence (`fix`). The notes, which the printing sets at the foot of the page and the file at the end under
    // "Endnotes", are set after the paragraph that cites each, numbered through each chapter ('end-list').
    layout: {
      start: /^"\.\.\. If we do not restore the Institution of Property/,
      // The file marks some italics with slashes ("/Servile State/") as it marks others with underscores; the slashes go, as
      // the underscores do (the builder's typography), and the Conclusion's heading, which the file runs into its first
      // sentence, stands alone.
      fix: [['Conclusion It is possible to portray', 'Conclusion\n\nIt is possible to portray'],
        ['/by the establishment', 'by the establishment'],
        ['who do/.', 'who do.'],
        ['/The Servile\nState/', 'The Servile\nState'],
        ['/Capitalism/', 'Capitalism'],
        ['/The Servile State/', 'The Servile State'],
        ['/Servile State/', 'Servile State', 3],
        ['/Villae/', 'Villae'],
        ['/Distributive State/', 'Distributive State', 2],
        ['/Capitalist/', 'Capitalist'],
        ['/Collectivist State/', 'Collectivist State'],
        ['/Servile/ State', 'Servile State']],
      drop: [/^T\.N\. Foulis London & Edinburgh 1912$/, /^\* \* \*$/],
      skip: [{ from: /^Synopsis of the Servile State$/, to: /^Introduction$/ }],
      front: { title: 'Introduction', pieces: [{ heading: /^Introduction$/, title: 'Introduction: the subject of this book' }] },
      chapter: { heading: /^Section (One|Two|Three|Four|Five|Six|Seven|Eight|Nine)$/, numbering: 'words', label: 'Section', title: 'block', count: 9 },
      sections: [{ heading: /^Conclusion$/, n: 10, title: 'Conclusion', after: true }],
      notes: 'end-list', notesFrom: /^Endnotes$/,
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      // The states of 1912: England is the country across the centuries the book covers (its sixteenth century and its
      // "England to-day"), so the country, not the Kingdom of 1707; Great Britain is the United Kingdom, "including that
      // small, alien, and exceptional corner of Ireland" (Introduction), save where the Insurance Act's reach is drawn
      // round the island, "Great Britain (not in Ireland)" (c09-p12); France is the Third Republic, "North Germany" the
      // German Empire's, Prussia the Kingdom; Ireland the island, part of the United Kingdom in 1912.
      England: 'Q21', 'Great Britain': 'Q174193', ...at('Great Britain', 'Q23666', 'c09-p12'), Ireland: 'Q22890',
      France: 'Q70802', Germany: 'Q43287', Prussia: 'Q27306',
      // "European" is kept to the book (the Communist Manifesto holds the adjective as its own: the casts' local names,
      // name-clashes, 18 December 2026) and given back to Europe here.
      European: 'Q46',
      // "The Church" of the Middle Ages and the Reformation, "the Growth of the Church" in the Roman world, the Church that
      // held "rather more than a quarter" of England's land: the Catholic Church (the cast's Christian Church keeps "the
      // experiment called the Christian Church", c02-p26). Parliament in Section Four is England's, of the dissolution
      // of the monasteries and the seventeenth century; elsewhere the United Kingdom's of 1912.
      Church: 'Q9592', ...at('Parliament', 'Q1130737', 'c04-p21', 'c04-p23#1', 'c04-p23#2', 'c04-p23#3', 'c04-p24'),
      // "the laws of Paganism", "the last generations of Paganism", "our original Paganism": the idea's entry. "Pagan" is
      // the adjective ("the old Pagan slavery"), not Bagan in Burma; "paper" is the bond's bit of paper; Belloc's
      // "Conservatives or Traditionalists" (Section Seven) are a temper, not the party.
      Paganism: 'Q29536', Pagan: null, paper: null, Conservatives: null,
      // "Western Europe" (c03-p05) is the place; "Western" elsewhere is an adjective ("the Northern and Western societies
      // of the Celtic tribes", "any other Western European country"), and in "Western Christendom", for which Wikidata
      // has no item (the cast's unresolved names), Christendom is the term.
      'Western Europe': 'Q27496', Western: null,
      // "Charles I himself" and "under Charles I" (Section Four): England's king; "Watt’s introduction of the condenser"
      // after "Newcomen’s" engine of 1705 (c04-p35); "the neighbourhood of Oxford" (c08-p61), the city, not the
      // university; "locomotives in the Argentine" (a note to Section Eight), the republic.
      'Charles I': 'Q81506', Watt: 'Q9041', Newcomen: 'Q193042', Oxford: 'Q34217', Argentine: 'Q414',
      // The book's ideas that have Master Index entries, which the tagger passes over as common words: the institution
      // of slavery it defines in Section One, the proletariat ("a class composed of such men we call a proletariat"), the
      // means of production, private property.
      slavery: 'Q8463', Slavery: 'Q8463', proletariat: 'Q132603', Proletariat: 'Q132603',
      'means of production': 'Q260747', 'Means of Production': 'Q260747', 'private property': 'Q555911',
    },
  },

  {
    // Gustave Le Bon's study of the French Revolution and of revolutions in general, in Bernard Miall's translation, whole:
    // the introduction, three parts (the first two in books) and the conclusions, with Le Bon's notes.
    slug: 'psychology-of-revolution',
    title: 'The Psychology of Revolution',
    author: { name: 'Gustave Le Bon', qid: 'Q294572', born: 1841, died: 1931 },
    translator: { name: 'Bernard Miall', died: 1953 },
    // The work: La Révolution française et la psychologie des révolutions (Paris, 1912: Wikisource's Author:Gustave Le Bon
    // lists it so, with the English as its translation), in English in 1913. Its era is the French Revolution's and what
    // followed it, from the meeting of the States-General to the book's own day: the table of its last note sets the
    // population of the Great Powers in "1789." against "1906.", and its last part follows "the progress of democratic
    // beliefs since the Revolution" to the syndicalism of its own years.
    work: { qid: 'Q20417066', written: 1912, published: 1912 },
    era: [1789, 1912],
    // The edition: Project Gutenberg eBook #448, whose file names neither the translator nor the printing (its catalogue
    // page says only "Translation of the author's La révolution française et la psychologie des révolutions"). The Internet
    // Archive's scan of the London printing (cu31924024309753, Cornell University Library) has on its title page "Translated
    // by Bernard Miall", "T. Fisher Unwin, London: Adelphi Terrace" and "English Translation first published 1913"; the file's
    // text was compared with that scan's OCR (read 18 December 2026) at four places, the Introduction's first sentence ("The
    // present age is not merely an epoch of discovery"), the first note ("The doctrine of predestination is still taught in
    // Protestant catechisms"), the note on the population of the Great Powers and the Conclusions' last words ("the Barbarians
    // achieved the second"), and is that translation.
    gutenberg: 448,
    published: 1913,
    edition: 'Bernard Miall’s translation (London: T. Fisher Unwin, 1913)',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Gustave Le Bon died on 13 December 1931 (Wikidata Q294572, date of death, read 18 December 2026; Wikisource, Author:Gustave Le '
        + 'Bon, gives 1841–1931), and the translator Bernard Miall in 1953 (Wikisource, Author:Bernard Miall, gives 1876–1953, and Wikidata '
        + 'Q16943961, "translator (1876–1953)", date of death 1953, both read 18 December 2026), so the last term in Ireland and the UK (life '
        + 'plus 70 years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December 2023. The translation was first '
        + 'published in 1913 (its title page: London, T. Fisher Unwin; New York, G. P. Putnam’s Sons, the same year), and every work published '
        + 'before 1931 is in the public domain in the United States. The Project Gutenberg licence allows the text to be used freely once its '
        + 'header, footer and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-12-18',
    },
    // No position: the site's course does not name Le Bon or the book (fe/learning, read 18 December 2026), and no source read
    // for this entry places it on the line from left to right (the suggestions file's "Right" is a suggestion with no source
    // and is not used).
    positionNone: 'applies-none',
    // The Introduction ("The Revision of History") is chapter 0; then three Parts, the first of two Books and the second of
    // three, each Book of chapters "CHAPTER I" with the title in the next block, and the third Part of chapters alone
    // (`whole`: Part I, Book II, Chapter III is n = 1203; Part III's Chapter II 3002); then the Conclusions (n = 4000). Each
    // chapter keeps its numbered sections' headings ("1. Classification of Revolutions.") as paragraphs. The file's scanning
    // note and contents go (`start`) and so does the index (`end`). The fourteen notes are numbered through the book and stand
    // after the paragraph that cites them ('bracket'); the table of the last but one keeps its lines. The file's quotation
    // marks, typed `` and '', are set as the builder sets every other text's (`fix`).
    // The words the file breaks at a line's end on their own hyphen ("to-" / "day", "ex-" / "military") are joined, the
    // hyphen kept, as the printing has them.
    layout: {
      start: /^INTRODUCTION$/,
      fix: [['``', '“', 269], ["''", '”', 258],
        ['sabre-\ncuts', 'sabre-cuts'], ['self-\nlove', 'self-love'], ['short-\nsightedness', 'short-sightedness'], ['to-\nday', 'to-day', 4],
        ['ready-\nmade', 'ready-made'], ['sans-\nculottes', 'sans-culottes'], ['sub-\nlieutenant', 'sub-lieutenant'], ['re-\nread', 're-read'],
        ['forty-\neight', 'forty-eight'], ['battle-\nfield', 'battle-field'], ['Billaud-\nVarenne', 'Billaud-Varenne'],
        ['re-\nestablishing', 're-establishing'], ['twenty-\nfive', 'twenty-five'], ['re-\nestablished', 're-established'],
        ['sub-\nprefect', 'sub-prefect'], ['long-\nlived', 'long-lived'], ['working-\nman', 'working-man'], ['working-\nclasses', 'working-classes'],
        ['To-\nmorrow', 'To-morrow'], ['ex-\nmilitary', 'ex-military']],
      drop: [/^THE REVISION OF HISTORY$/],
      sections: [{ heading: /^INTRODUCTION$/, n: 0, title: 'Introduction: the revision of history' },
        { heading: /^CONCLUSIONS$/, n: 4000, title: 'Conclusions', after: true }],
      whole: { heading: /^PART ([IVX]+)$/, label: 'Part', title: 'next' },
      part: { heading: /^BOOK ([IVX]+)$/, label: 'Book', title: 'next', count: 6 },
      chapter: { heading: /^CHAPTER ([IVX]+)$/, title: 'next', within: true, count: 26 },
      end: /^INDEX$/,
      notes: 'bracket', keep: [/^Russia\s+\.\.\./],
    },
    // Tagging decisions (see the Prince's for the form). France stays plain, as LATER_STATES leaves it: the book's France
    // is the kingdom of the Valois and of Louis XVI, the Republic of the Convention, Napoleon's Empire and the Republic of
    // its own day, often in one paragraph, and no one state is the term.
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      // The book's own names for the cast's entities, which the lake does not get (the cast report's book-only names):
      // surnames Wikidata gives other men or none ("Robespierre", "Taine", "Calvin", "Thiers", "Sorel", "Roland" is Mme.
      // Roland), "Catherine" for Catherine de' Medici, "Bartholomew" for the massacre, "Helena" for St. Helena, "Valmy"
      // for the battle; and Bonaparte, Lyons and Darwin, whom the lake has as Napoleon, Lyon and Charles Darwin.
      Robespierre: 'Q44197', Taine: 'Q297726', Calvin: 'Q37577', Michelet: 'Q310791', Marat: 'Q122290', 'Louis-Philippe': 'Q7771',
      Bartholomew: 'Q163891', Hebert: 'Q209901', Catherine: 'Q131552', Rambaud: 'Q163159', Rousseau: 'Q6527', Helena: 'Q34497',
      Luther: 'Q9554', Thiers: 'Q5738', Madelin: 'Q586479', Mohammed: 'Q9458', Sorel: 'Q1278915', Valmy: 'Q4411', Ferrer: 'Q354202',
      Jourdan: 'Q250003', Marius: 'Q177975', Monge: 'Q206832', Pasteur: 'Q529', Roland: 'Q236554',
      Bonaparte: 'Q517', Lyons: 'Q456', Darwin: 'Q1035',
      // Names this book keeps to itself, since other books on the shelf hold them as their own too (the casts' local names,
      // name-clashes, 18 December 2026): each is given back to its entity here.
      European: 'Q46', Mountain: 'Q820122', Carnot: 'Q310767', Moniteur: 'Q1410997', Necker: 'Q123062',
      'Francis I': 'Q129857', Richelieu: 'Q26702', Tocqueville: 'Q140694',
      // The states, as the book's places have them. England is the kingdom of the Conquest, of the Reformation and of the
      // two revolutions where the book looks back (Kingdom of England), Great Britain of 1789 and of the wars of 1793–1798, and the
      // United Kingdom of 1830 and of the book's own day. Prussia is the kingdom of 1792; Russia the Empire of 1792, 1812
      // and 1912, but Peter the Great's Russia the Tsardom; Japan the Empire of Tsushima and of "the last century"; Poland
      // the Commonwealth of the sixteenth century and of the partition, and no state in "the last century" and the rising of
      // 1830, where the book's Poland had none; Belgium the land France took in 1793–1795, a state only "to-day" (1912).
      England: 'Q174193', ...at('England', 'Q179876', 'c1102-p12', 'c1104-p12#1', 'c2101-p22', 'c2102-p19', 'c2103-p10'),
      ...at('England', 'Q161885', 'c1104-p12#2', 'c2206-p13', 'c2206-p14', 'c2301-p45'),
      Prussia: 'Q27306', Russia: 'Q34266', ...at('Russia', 'Q186096', 'c1103-p28'), Japan: 'Q188712',
      ...at('Poland', null, 'c1103-p02', 'c2303-p43'), Belgium: null, ...at('Belgium', 'Q31', 'c2303-p38'),
      // Rome is ancient Rome, but the city of the Pope (c1102-p09); "Rome and Geneva" (c1202-p21) and "the Church of Rome"
      // (c3002-p06) are the two Churches, and the Rome that bowed before Muhammad's armies (c00-p37) the Empire of the East.
      Rome: 'Q1747689', ...at('Rome', 'Q220', 'c1102-p09'), ...at('Rome', null, 'c00-p37', 'c1202-p21', 'c3002-p06'), Geneva: null,
      // "the Emperor Alexander I." whose wife Elizabeth wrote of 1812 is Alexander I of Russia; the book's "Islamism" is the
      // faith (Buddhism, Islamism, the Reformation …), not the political movement the lake has for the word.
      'Alexander I': 'Q15193', Islamism: 'Q432',
      // The "Russian Revolution" that "proved that a government which defends itself energetically may finally triumph"
      // (c1103) is the revolution of 1905, which the Tsar's government survived: the book was written in 1912.
      'Russian Revolution': 'Q184928',
      // Algeria, to which the insurgents of 1848 were deported (c2303-p45), is French Algeria, as Sorel's is; the Philippines of 1898
      // (c1104-p16, c1104-p18), Spain's and then the United States', are no state the lake has for its time (its
      // Philippines is the republic of 1946), so they are left plain, as Mahan's are.
      Algeria: 'Q218272', Philippines: null,
      // The lake's matches that are not the book's: "Republic" is the French Republic of 1792, 1848 or 1870 (the lake has a
      // Slovak party of 2021 for the word); "States" is the States General; "Congress" the syndicalists' congress, not the
      // Indian National Congress; "Liberals" and "Conservatives" French parties, not the British; "Swiss" the king's Swiss
      // Guards; "Luxembourg" the palace; "Charlotte" Charlotte Corday, "Togo" Admiral Tōgō, "Hamilton" General Ian Hamilton,
      // and "Brutus" one of the Romans of the tribune, none the lake's; "Humboldt" either brother; "paper" the paper money;
      // "nucleus" a figure of speech; "Liberte" the battleship Liberté; "Messiah" the saviour a people calls for (c1201) and the one Robespierre was told he was, not Jesus.
      ...untag('Republic', 'States', 'Congress', 'Liberals', 'Conservatives', 'Swiss', 'Luxembourg', 'Charlotte', 'Togo', 'Hamilton',
        'Brutus', 'Humboldt', 'paper', 'nucleus', 'Liberte', 'Messiah'),
      // "President of the Republic" is the office, of 1848 (c2303-p46) and of 1871 (c2303-p52), two republics; the lake has
      // no entry for either office.
      ...untag('President of the Republic'),
      // The bodies and events the book names that the Master Index has entries for (read in the lake 18 December 2026), by
      // the whole phrase: the States General, the National Convention (not the "Convention" a town formed "in imitation of
      // that of Paris", c2206-p25), the Directory, the Consulate, the Declaration of the Rights of Man (the lake's "Rights of
      // Man" is Paine's book), the Second Empire, the Commune of 1871, the Inquisition, the Sicilian Vespers, the battle of
      // Tsushima.
      'States General': 'Q207304', Convention: 'Q219825', ...at('Convention', null, 'c2206-p25'), Directory: 'Q219817',
      DIRECTORY: 'Q219817', Consulate: 'Q877619', 'Declaration of the Rights of Man': 'Q169759', 'Second Empire': 'Q71092',
      'Commune of 1871': 'Q133132', Inquisition: 'Q43173', 'Sicilian Vespers': 'Q207327', 'battle of Tsushima': 'Q208127',
      // The ideas the book names that the Master Index has entries for (read in the lake 18 December 2026), each a term
      // wherever it stands: the ancien régime, the Huguenots and Jansenists (Jansenism), universal suffrage, equality,
      // despotism, tyranny, anarchy, the bourgeoisie, predestination, fanaticism, civil war, the divine right of kings
      // (not the "Divine right" the book's rationalist claims for his own views, c1202-p22, nor that of "a petty oligarchy", c3001-p28), emigration, the plebiscite.
      'ancien regime': 'Q234081', 'Ancien Regime': 'Q234081', 'ANCIEN REGIME': 'Q234081', Huguenots: 'Q101935', Jansenists: 'Q1287',
      'universal suffrage': 'Q319891', 'Universal suffrage': 'Q319891', 'Universal Suffrage': 'Q319891',
      equality: 'Q773009', Equality: 'Q773009', despotism: 'Q179352', Despotism: 'Q179352', tyranny: 'Q22082330',
      anarchy: 'Q31895', Anarchy: 'Q31895', ANARCHY: 'Q31895', bourgeoisie: 'Q52090', Bourgeoisie: 'Q52090',
      predestination: 'Q193203', fanaticism: 'Q489750', 'civil war': 'Q8465', 'Civil war': 'Q8465',
      'Divine right of kings': 'Q839452', 'Divine right': 'Q839452', 'divine right': 'Q839452', ...at('Divine right', null, 'c1202-p22', 'c3001-p28#2'),
      emigration: 'Q187668', plebiscite: 'Q43109',
    },
  },

  /* ---------- Step 8e, second batch (18 December 2026): the race theory of the 1910s and 1920s ----------
     The owner asked on 17 November 2026 for works from far left to far right where they are free (ledger BI-29, BI-32),
     and said of the two race-theory books "Yes, whole texts"; each carries the context mark (BI-32, q6: a small "!" that
     gives a generic note on hover), kind "sensitive", with the class a named source gives it. Their racial categories
     (Nordic, Alpine, Mediterranean, the "yellow" and "brown" races and the like) are the authors' constructs, not peoples,
     states or items of any kind: they are left plain everywhere, and so are the ideas the books promote, which are linked
     to no Master Index entry that could read as an endorsement. Mussolini's My Autobiography (1928), held with these
     two, is not on the shelf: English Wikipedia's My Autobiography (Mussolini book), the lead and Background, and its
     Luigi Barzini Jr., read 18 December 2026, say that Barzini (died 30 March 1984) ghostwrote it with Richard Washburn
     Child, so the words of a joint author who died in 1984 may be in it and its term in Ireland and the UK runs to 2054. */
  {
    // Madison Grant's racial history of Europe, in its fourth revised edition: Osborn's two prefaces, Grant's two
    // introductions, the two Parts and the Appendix on the maps.
    slug: 'passing-of-the-great-race',
    title: 'The Passing of the Great Race',
    author: { name: 'Madison Grant', qid: 'Q1337762', born: 1865, died: 1937 },
    translator: null,
    // Henry Fairfield Osborn wrote the preface (13 July 1916) and the preface to the second edition (December 1917) that
    // the edition carries.
    editors: [{ name: 'Henry Fairfield Osborn', died: 1935, role: 'author of the two prefaces' }],
    // The work: first published in New York by Charles Scribner's Sons in October 1916 (the edition's own record of its
    // printings: "Published October, 1916"). Its era is the span of the racial history it tells, from the Neolithic,
    // "which began about 7000 B. C." (Part II, Chapter I), to the book's own day (the census of 1911 and the war of its
    // Introduction to the fourth edition); its Paleolithic chapters reach further back, which no screen of the site measures.
    work: { qid: 'Q7756256', written: 1916, published: 1916 },
    era: [-7000, 1921],
    // The edition: Project Gutenberg eBook #68185, made by Distributed Proofreaders from the Internet Archive's images,
    // whose title page reads "Fourth revised edition with a documentary supplement ... New York, Charles Scribner's Sons,
    // 1923", its verso "Copyright, 1916, 1918, 1921 ... Fourth edition, revised, Published August, 1921, Reprinted ...
    // February, September, 1923": the fourth revised edition of 1921, in its printing of 1923. It is the only edition of
    // the book in a proofread text (the first edition of 1916 is in scans whose OCR alone gives its words); Grant's
    // Introduction to it says the text "stands substantially unchanged" from the first, and it carries both of Osborn's
    // prefaces and that Introduction besides. Left out: the Documentary Supplement (pp. 275–415 of the printing, some
    // 48,000 words), whose notes quote at length the works of many other writers and the letters of correspondents, some
    // unnamed ("a British officer in Howrah, Bengal, India, in October, 1919"), whose deaths were not each read, as the
    // rights rule asks of every person whose words an edition carries; and the bibliography and the index.
    gutenberg: 68185,
    published: 1921,
    edition: 'the fourth revised edition (New York: Charles Scribner’s Sons, 1921), its printing of 1923, without the Documentary Supplement',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Madison Grant died on 30 May 1937 (English Wikipedia, Madison Grant, the lead and the infobox; Project Gutenberg’s page for '
        + 'eBook #68185 gives 1865–1937; both read 18 December 2026), and Henry Fairfield Osborn, whose two prefaces the edition carries, on '
        + '6 November 1935 (English Wikipedia, Henry Fairfield Osborn, the infobox; Wikisource, Author:Henry Fairfield Osborn, gives '
        + '1857–1935; both read 18 December 2026), so the last term in Ireland and the UK (life plus 70 years: Copyright and Related Rights Act '
        + '2000, s.24; CDPA s.12) ended on 31 December 2007. The one note of an editor the text carries (Part II, Chapter II: “The Middle '
        + 'Paleolithic Period is suggested here for the first time.—EDITOR’S NOTE.”) names no one, and an anonymous work’s term (70 years from '
        + 'its publication, 1921: Directive 2006/116/EC, article 1(3); CDPA s.12(3)) ended long ago. The edition was published in 1921, and '
        + 'every work published before 1931 is in the public domain in the United States. The Documentary Supplement, which quotes other '
        + 'writers and correspondents at length, is left out. The Project Gutenberg licence allows the text to be used freely once its '
        + 'header, footer and licence are removed (gutenberg.org/policy/license.html).',
      checked: '2026-12-18',
    },
    // The context mark (BI-32): a race theory the owner asked to be carried whole, as a source for study.
    context: {
      kind: 'sensitive', decided: 'BI-32', lawChecked: null,
      describedAs: { text: 'scientific racism', source: { name: 'English Wikipedia, The Passing of the Great Race', url: 'https://en.wikipedia.org/wiki/The_Passing_of_the_Great_Race', read: '2026-12-18', locator: 'the lead (a racist and pseudoscientific book) and Reception and influence (Gould on American scientific racism)' } },
    },
    // No position: the site's course does not name Grant or the book (fe/learning, read 18 December 2026), and no source read
    // for this entry places it on the line from left to right (English Wikipedia's The Passing of the Great Race gives it no
    // place; its Madison Grant reports one historian's view of Grant as a conservative and calls it an outlier; the
    // suggestions file's "Right or Far right" is a suggestion with no source and is not used).
    positionNone: 'applies-none',
    // Chapter 0 holds Osborn's Preface and his Preface to the second edition, Grant's Introduction and his Introduction to
    // the fourth revised edition, each under its own heading; the dedication, the contents and the list of charts and maps
    // go (`start`, `skip`), so does the half-title before Part I (`drop`). Then two Parts, "PART I" in italics with its
    // title under it, of chapters numbered within each ("I" with its title under it: Part II, Chapter III is n = 203); the
    // headings inside a chapter ("THE NORDIC HABITAT") stay paragraphs. The Appendix, on the four coloured maps, follows
    // the last chapter (n = 300); the maps themselves, which the file has as captions ("[Illustration: …]"), are not in the
    // text. The book ends before the Documentary Supplement (`end`). The two tables, the classification of the races and
    // the chronological table, keep their lines and columns; no other block is verse. The three footnotes ("Footnote 1:"
    // and the note indented under it) are set as notes after the paragraph that cites them (`fix` gives them the "[n]"
    // the builder reads; the second cites the chronological table's heading).
    layout: {
      start: /^ +PREFACE$/,
      fix: [['Footnote 1:\n\n  The Middle Paleolithic', '[1] The Middle Paleolithic'],
        ['Footnote 2:\n\n  After Henry Fairfield Osborn', '[2] After Henry Fairfield Osborn'],
        ['Footnote 3:\n\n  Procopius tells', '[3] Procopius tells']],
      skip: [{ from: /^ +CONTENTS$/, to: /^ +INTRODUCTION$/ }, { from: /^\[Illustration:$/, to: /^ +THE PRESENT DISTRIBUTION OF EUROPEAN RACES$/ }],
      drop: [/^THE PASSING OF THE GREAT RACE$/, /^\[Illustration/],
      front: {
        title: 'Prefaces and introductions',
        pieces: [
          { heading: /^ +PREFACE$/, title: 'Preface' },
          { heading: /^ +PREFACE TO SECOND EDITION$/, title: 'Preface to second edition' },
          { heading: /^ +INTRODUCTION$/, title: 'Introduction' },
          { heading: /^ +INTRODUCTION TO THE FOURTH REVISED EDITION$/, title: 'Introduction to the fourth revised edition' },
        ],
      },
      part: { heading: /^ +_PART (I|II)_$/, label: 'Part', title: 'block', count: 2 },
      chapter: { heading: /^ +([IVX]+)$/, title: 'block', within: true, count: 21 },
      sections: [{ heading: /^ +APPENDIX$/, n: 300, title: 'Appendix', after: true }],
      end: /^ +DOCUMENTARY SUPPLEMENT$/,
      notes: 'bracket', verse: false, tables: true,
      // "THE NEOLITHIC AND BRONZE AGES": the age's name, as the contents list sets it (the text writes "bronze" of the metal)
      proper: ['Bronze'],
    },
    // Tagging decisions (see the Prince's for the form). The book's racial categories (Nordic, Alpine, Mediterranean, Aryan,
    // Teutonic, Iberian, Baltic, Celtic, Slavic and their synonyms in its classification table) are left plain: the cast
    // skips them (its overrides), and "Latin" ("the Latin race", the Latin tongue) and "Neo-Latin" stay plain with them.
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      ...untag('Latin', 'Neo-Latin'),
      // Words that stand alone once the cast's own names are terms ("the Cantabrian Alps", "the Dalmatian Alps"), which the
      // cast's first step, reading the book against the lake less the cast, does not see: adjectives and a period left plain.
      ...untag('Cantabrian', 'Dalmatian', 'Miocene', 'Mohammedan', 'Neolithic Period', 'Scottish'),
      // The states and lands, as the book's places have them. England is the country across the ages the book covers (the
      // Saxon England of the Conquest and the England of its own day), not the kingdom of 927–1707; Russia and Poland are
      // the plains of the Stone Age and the lands of 1916 in one breath (Poland no state in 1916), and stay plain; the
      // book's "Rome" is ancient Rome; "old Saxony" is the Saxons' old land, the duchy; Georgia is the American state
      // ("The whites in Georgia, in the Bahamas", "Georgia, Alabama or Mississippi"); Algeria the French Algeria of 1916.
      England: 'Q21', Rome: 'Q1747689', Saxony: 'Q164092', Georgia: 'Q1428', Algeria: 'Q218272',
      ...untag('Russia', 'Poland'),
      // "New York" is the city where the book says so ("the city of New York", "New York and other Northern cities", "New
      // York is becoming a cloaca gentium"), and plain where it is the colony or the state of the eighteenth century.
      'New York': null, ...at('New York', 'Q60', 'c00-p12', 'c101-p07', 'c103-p15', 'c107-p41'),
      // The lake's matches that are not the book's: "States" is the Southern, Gulf, Western or Balkan States, not the Union;
      // "Republic" the Roman (the lake has a party of 2021); "African" an adjective (the lake has it as a name of Alfonso
      // XIII); "Rumanian" the speech; "Scot" and "Swiss" a man and a people; "Brutus" a Roman of the Republic, not the
      // lake's; "Humboldt" either brother; "Congress" the United States'; "Independence" is in "Declaration of
      // Independence" (below); "conservatism" is caution ("fixed with extreme conservatism"); "Manx" the language;
      // "Hindustan" India of the Aryan invasions and of 1916 alike, not the British Raj; "Tunis" the coast of the Bronze
      // Age, not the protectorate; "Benin" the Bight; the Philippines of 1916 no state the lake has for its time;
      // "Moscovy" Grant's word for Russia proper; "Hanover" and "Burgundy" lands, not the kingdoms the lake has.
      ...untag('States', 'Republic', 'African', 'Rumanian', 'Scot', 'Swiss', 'Brutus', 'Humboldt', 'Congress', 'Independence', 'conservatism',
        'Manx', 'Hindustan', 'Tunis', 'Benin', 'Philippines', 'Moscovy', 'Hanover', 'Burgundy'),
      // The lake's Bahamas and Liguria are the state of 1973 and the region of 1970, after the book.
      ...untag('Bahamas', 'Liguria'),
      // The events the book names that the Master Index has entries for, by the whole phrase: the Declaration of
      // Independence, the Great War and "the present world war" (1914–1918), the Conquest of England (c00-p28), the
      // victory over Attila at Châlons in 451 (c213-p24).
      'Declaration of Independence': 'Q127912', 'Great War': 'Q361', 'world war': 'Q361', ...at('Conquest', 'Q200485', 'c00-p28'),
      ...at('Châlons', 'Q1231684', 'c213-p24'),
      // The ideas the book names that the Master Index has entries for (read in the lake 18 December 2026), neutral
      // entries for the ideas themselves: heredity, aristocracy, slavery, equality, feudalism. Eugenics, caste and the
      // "Melting Pot" have no entry; the book's racial theory itself is linked to none.
      heredity: 'Q178694', aristocracy: 'Q123432', slavery: 'Q8463', equality: 'Q773009', feudalism: 'Q37739',
      // Alexander is Alexander the Great throughout ("The troops of Philip and Alexander", "Alexander’s time"): the bare name is other
      // books' own for other men (their casts' local names), so it is given here, not fed by the cast.
      Alexander: 'Q8409',
      // The cast's book-only names (given names Wikidata does not give the men), given back here: Cæsar is Julius Caesar
      // ("Cæsar’s Gaul", "Cæsar’s conquest"), Darius is Darius I ("the Old Persian of Darius"), Marius is Gaius Marius ("destroyed by
      // Marius in southern Gaul").
      Cæsar: 'Q1048', Darius: 'Q44387', Marius: 'Q177975',
    },
  },
  {
    // Lothrop Stoddard's survey of the white and the "coloured" worlds after the Great War, with Madison Grant's
    // Introduction: the Preface, the Introduction, three Parts of twelve chapters.
    slug: 'rising-tide-of-color',
    title: 'The Rising Tide of Color Against White World-Supremacy',
    author: { name: 'Lothrop Stoddard', qid: 'Q1871107', born: 1883, died: 1950 },
    translator: null,
    // Madison Grant wrote the Introduction (dated New York, 1 March 1920).
    editors: [{ name: 'Madison Grant', died: 1937, role: 'author of the introduction' }],
    // The work: "Published April, 1920" (the edition's own record of its printings). Its era is the span of the history it
    // tells, from the Persian Wars of the fifth century BC that Grant's Introduction names to the book's own day (its
    // Preface is dated 28 February 1920).
    work: { qid: 'Q7760921', written: 1920, published: 1920 },
    era: [-500, 1920],
    // The edition: Project Gutenberg eBook #37408, made by Distributed Proofreaders from the Internet Archive's images
    // (Canadian Libraries), whose title page reads "New York, Charles Scribner's Sons, 1921", its verso "Copyright, 1920 ...
    // Published April, 1920. Reprinted June, July, September, October, 1920; February, 1921": the first edition, in its
    // printing of February 1921. Left out: the contents, the list of maps and the index; the three maps, which the file has
    // as captions only.
    gutenberg: 37408,
    published: 1920,
    edition: 'the first edition (New York: Charles Scribner’s Sons, 1920), its printing of February 1921',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Lothrop Stoddard died on 1 May 1950 (English Wikipedia, Lothrop Stoddard, the lead and the infobox; Wikisource, Author:Lothrop '
        + 'Stoddard, gives 1883–1950; both read 18 December 2026), and Madison Grant, whose Introduction the edition carries, on 30 May 1937 '
        + '(English Wikipedia, Madison Grant, the lead and the infobox; Project Gutenberg’s page for eBook #68185 gives 1865–1937; both read 18 '
        + 'December 2026), so the last term in Ireland and the UK (life plus 70 years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) '
        + 'ended on 31 December 2020. The book was published in 1920, and every work published before 1931 is in the public domain in the '
        + 'United States. The Project Gutenberg licence allows the text to be used freely once its header, footer and licence are removed '
        + '(gutenberg.org/policy/license.html).',
      checked: '2026-12-18',
    },
    // The context mark (BI-32): a race theory the owner asked to be carried whole, as a source for study.
    context: {
      kind: 'sensitive', decided: 'BI-32', lawChecked: null,
      describedAs: { text: 'racialist geopolitics', source: { name: 'English Wikipedia, The Rising Tide of Color Against White World-Supremacy', url: 'https://en.wikipedia.org/wiki/The_Rising_Tide_of_Color_Against_White_World-Supremacy', read: '2026-12-18', locator: 'the lead (a book about racialism and geopolitics) and the infobox (subject: racial theory)' } },
    },
    // No position: the site's course does not name Stoddard or the book (fe/learning, read 18 December 2026), and no source
    // read for this entry places either on the line from left to right.
    positionNone: 'applies-none',
    // Chapter 0 holds Stoddard's Preface and Grant's Introduction, each under its own heading; the contents and the list of
    // maps go (`skip`), and so does the index (`skip`, up to the notes). Then three Parts, "PART I" in italics with its
    // title on the next line, of chapters numbered once through the book ("CHAPTER I" with its title on the next line:
    // Chapter VI is n = 6). The 191 notes are numbered through the book and listed under "FOOTNOTES:" at its end
    // (`notes`: 'end'); each is set after the paragraph that cites it. The three maps, which the file has as captions
    // ("[Illustration: …]"), are not in the text (`drop`). The one poem (Kipling’s lines at the close) keeps its lines; the rows of stars that part the Introduction go (`drop`).
    layout: {
      start: /^PREFACE$/,
      skip: [{ from: /^CONTENTS$/, to: /^INTRODUCTION$/ }, { from: /^INDEX$/, to: /^FOOTNOTES:$/ }],
      drop: [/^\[Illustration/, /^\*(\s+\*)+$/],
      front: {
        title: 'Preface and introduction',
        pieces: [
          { heading: /^PREFACE$/, title: 'Preface' },
          { heading: /^INTRODUCTION$/, title: 'Introduction' },
        ],
      },
      part: { heading: /^_PART (I|II|III)_$/, label: 'Part', title: 'next', count: 3 },
      chapter: { heading: /^CHAPTER ([IVX]+)$/, title: 'next', count: 12 },
      keep: [/^ +"Our Fathers in a wondrous age,$/, /^ +Then, fretful, murmur not they gave$/],
      notes: 'end',
    },
    // Tagging decisions (see the Prince's for the form). The book's racial categories (the white, yellow, brown, black and
    // red races or "men", Nordic, Alpine, Mediterranean and the like) are left plain: the cast skips them (its overrides).
    // So are "white supremacy", the book's own cause, and "eugenics", its programme (BI-32: the ideas the book promotes
    // are linked to no entry).
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      ...untag('white supremacy', 'eugenics', 'Eugenics'),
      // "Mediterranean" is the lake's name of the sea, and the book's name of a racial category ("the Mediterranean race",
      // "the little brunet Mediterranean"): left plain, and the sea given back where the word means it.
      Mediterranean: null,
      ...at('Mediterranean', 'Q4918', 'c02-p74', 'c03-p06', 'c03-p51', 'c03-p62', 'c04-p02', 'c04-p11', 'c04-p27'),
      // The states of 1920, as the book has them: England the country (not the kingdom of 927–1707), Great Britain the
      // United Kingdom of the day, the book's "Rome" ancient Rome, Algeria the French Algeria of 1920, Serbia the kingdom
      // of the war ("other millions died in Turkey and Serbia"), the "South African Union" the Union of South Africa;
      // China and Persia the Republic of China and Qajar Persia of the book's day ("Persia is virtually a protectorate of
      // the British Empire"), but in Grant's Introduction, where they are the lands the Mongols laid waste (c00-p71).
      // Russia and Poland run from the Mongol invasions to 1920 in one breath and stay plain, as do the colonies and lands
      // the lake has only as today's states (the Philippines, Mongolia, Chad, Somaliland, Uganda, Nigeria, the Sudan,
      // "Malaysia" for the Malay lands).
      England: 'Q21', 'Great Britain': 'Q174193', Rome: 'Q1747689', Algeria: 'Q218272', Serbia: 'Q241748', 'South African Union': 'Q193619',
      China: 'Q13426199', ...at('China', null, 'c00-p71#1', 'c00-p71#2'), Persia: 'Q63158027', ...at('Persia', null, 'c00-p71'),
      ...untag('Russia', 'Poland', 'Philippines', 'Mongolia', 'Chad', 'Somaliland', 'Uganda', 'Nigeria', 'Sudan', 'Malaysia'),
      // The lake's matches that are not the book's: "African" an adjective (the lake has it as a name of Alfonso XIII);
      // "States" the Balkan States; "Madison" is Madison Grant (whose whole name the cast feeds); "Columbia" British
      // Columbia; "Oxford" the bishop's see; "Han" the "Sons of Han"; "Congress" the Pan-African and the Trades-Union
      // congresses; "Jerusalem" the city; "Dubois" W. E. B. Du Bois (whose whole name the cast feeds), not the lake's
      // Eugène Dubois; "conservatism" a man's habit of mind; "Francia" Doctor Francia of Paraguay; "Humboldt" either
      // brother; "Moscovy" Russia proper; "nucleus", "paper" and "Colossus" words of the book's own.
      ...untag('African', 'States', 'Madison', 'Columbia', 'Oxford', 'Han', 'Congress', 'Jerusalem', 'Dubois', 'conservatism', 'Francia',
        'Humboldt', 'Moscovy', 'nucleus', 'paper', 'Colossus'),
      // Words that stand alone once the cast's own names are terms ("The London Saturday Review", "the Tokio Yorodzu",
      // "Professor E. A. Ross", "the pre-Nordic Neolithic Mediterranean element"), which the cast's first step, reading the
      // book against the lake less the cast, does not see: two newspapers, a title and a period left plain.
      ...untag('Saturday Review', 'Yorodzu', 'Professor', 'Neolithic'),
      // The lake's Singapore is the state of 1965, after the book.
      ...untag('Singapore'),
      // The battles, wars and treaties the book names that the Master Index has entries for (read in the lake 18 December
      // 2026), by the whole phrase or by place: the fall of Constantinople "in 1453", Tours "in 732" (c00-p67), Vienna "in
      // 1683" (c00-p72), the Hundred Years' War, the Boxer rising of 1900 (c02-p15 and note 12's "Boxer Movement"), the
      // Balkan War of 1912 that followed the raid on Tripoli (c03-p40), the Versailles Conference, and "Versailles", the
      // peace settlement and its treaty, wherever the book names it alone.
      'fall of Constantinople': 'Q160077', ...at('Tours', 'Q173077', 'c00-p67'), ...at('Vienna', 'Q200855', 'c00-p72'),
      'Hundred Years’ War': 'Q12551', ...at('Boxer', 'Q150229', 'c02-p15'), 'Boxer Movement': 'Q150229', 'Balkan War': 'Q177918',
      'Versailles Conference': 'Q199820', Versailles: 'Q8736',
      // Names other books keep to themselves (their casts' local names), given here and not fed by the cast: Alexander is
      // Alexander the Great ("Alexander’s conquest of western Asia"), New York the city (the notes' places of publication,
      // "NEW YORK, March 1, 1920"), the New World the Americas.
      Alexander: 'Q8409', 'New York': 'Q60', 'New World': 'Q828',
      // The cast's book-only names, given back here: "Balkan" the Balkans ("the Balkan States"), Mohammed the Prophet
      // (not in the note naming the writer Shah Mohammed Naimatullah).
      Balkan: 'Q23522', Mohammed: 'Q9458', ...at('Mohammed', null, 'c03-n44'),
    },
  },

  /* ---------- Works of the United States Government (content order step 8d, 18 December 2026) ----------
     Six documents of the early Cold War and the war before it, each a work an officer of the United States Government
     made as part of his duties (the fourth route of the rights rule: US_GOVERNMENT_LAW, usGovernmentReasons above), in
     the government's own text: the Department of State's file copy as Foreign Relations of the United States prints it
     (the Office of the Historian's page), or the National Archives' transcript of the document it holds. A speech is the
     act of whoever delivered it. Nothing of a later editor is carried: FRUS's headings, source notes, numbered footnotes
     and its editors' corrections in italic brackets are left out (webtext.mjs, frusText), and each entry says what else. */
  {
    // Kennan's telegram 511 from Moscow, whole: the five parts its opening lists, and that opening.
    slug: 'long-telegram',
    title: 'Telegram from Moscow, 22 February 1946 (The Long Telegram)',
    author: { name: 'George F. Kennan', qid: 'Q156058', born: 1904, died: 2005 },
    translator: null,
    work: { qid: 'Q4162638', written: 1946, published: 1946 },
    // The years it speaks of in its own words: from Stalin's words "in 1927 to a delegation of American workers" to the
    // post-war outlook of its day, February 1946.
    era: [1927, 1946],
    web: {
      site: 'frus', document: 'd475', url: 'https://history.state.gov/historicaldocuments/frus1946v06/d475', read: '2026-12-18',
      source: 'Foreign Relations of the United States', id: '1946, Eastern Europe, The Soviet Union, Volume VI, document 475',
      // The volume's year of printing, from its page (history.state.gov/historicaldocuments/frus1946v06, read 18 December
      // 2026: "Publisher: United States Government Printing Office, Washington", "Publication year: 1969").
      printed: 1969,
      licence: 'The telegram as the Department of State received it, from the Office of the Historian’s text of Foreign Relations of the United '
        + 'States. The series’ heading and file number for it, its editors’ two footnotes and their four corrections in italic brackets (“13” for '
        + 'the date of the Department’s telegram 284, two missing words and the title of Part 5) are left out; the bracketed words of the telegram '
        + 'as received (“[apparent omission]”, “[by?]”, “[ugliness?]”) stand. A work of the United States Government.',
    },
    published: 1946,
    edition: 'Foreign Relations of the United States, 1946, Volume VI (Washington: United States Government Printing Office, 1969): the Department of State’s copy of the telegram as received',
    rights: {
      us: 'pd', uk: 'pd',
      usGovernment: {
        made: 'George F. Kennan', office: 'the United States’ Chargé in the Soviet Union', duties: 'his duties, answering the Department of State’s telegram 284',
        page: 'https://history.state.gov/historicaldocuments/frus1946v06/d475', words: 'The Chargé in the Soviet Union (Kennan) to the Secretary of State', read: '2026-12-18',
      },
      checked: '2026-12-18',
    },
    // No position: the site's course does not name Kennan or the telegram (fe/learning), and no source read for this
    // entry places it on the line from left to right.
    positionNone: 'applies-none',
    // The opening (the telegram's heading lines, its answer to the Department and its list of five parts) is chapter 0,
    // under the words it opens with; each part is a chapter whose heading line stays as its first paragraph and whose
    // title is the telegram's own for it in that list. Read word by word against English Wikisource's The Long Telegram,
    // typed from the Truman Library's copy of the telegram (Index:The Long Telegram.pdf): every part and paragraph is
    // there; it differs in some 88 small places, the copy received at Moscow's other end ("(One)" for "(1)", "sec" for
    // "see", "[ugliness?] of picture" for "ugliness of the picture").
    layout: {
      front: { title: 'Answer to Dept’s 284', pieces: [] },
      chapter: {
        heading: /^_?Part_? (\d):/, numbering: 'arabic', label: 'Part', count: 5, keep: true,
        titles: { 1: 'Basic features of post-war Soviet outlook', 2: 'Background of this outlook', 3: 'Its projection in practical policy on official level', 4: 'Its projection on unofficial level', 5: 'Practical deductions from standpoint of US policy' },
      },
    },
    // Tagging decisions (see the Prince's for the form; read 18 December 2026). The states are those of February 1946:
    // Russia is the Soviet Union wherever the telegram means the state of its day, the Russian Empire where Marxism
    // "blazed for first time in Russia" (c02-p08) and the "Tsardom" its strains once taxed (c05-p05), and no one state
    // where Russia's whole history is meant ("as Russia came into contact with economically advanced West", c02-p07).
    // Germany is Nazi Germany where the war's enemy is meant ("elimination of Germany and Japan", "Hitlerite Germany") and
    // allied-occupied Germany in the present (c03-p10, c03-p11); Japan the Empire; England, in Stalin's words of 1927
    // and in "Labor Government in England", the United Kingdom; Iran the Pahlavi state of 1946 (the cast's placed
    // record); Azerbaijan, among the "racial groups within Soviet Union" (c04-p08), the Azerbaijan SSR.
    decisions: {
      ...untag(...LIBERTY_IDIOMS),
      Russia: 'Q15180', ...at('Russia', 'Q34266', 'c02-p08'), ...at('Russia', null, 'c02-p07'), ...at('Tsardom', 'Q34266', 'c05-p05'),
      'Soviet Government': 'Q15180', Germany: 'Q7318', ...at('Germany', 'Q2415901', 'c03-p10', 'c03-p11'), Japan: 'Q188712', England: 'Q145',
      Iran: 'Q107258515', ...at('Azerbaijan', 'Q131337', 'c04-p08'),
      // "North Persian regime" (c04-p09): the words are no name of their own (not Northern Ireland).
      ...at('North', null, 'c04-p09'),
      // People and bodies the lake has under longer names: Stalin, Lenin, the telegram's signature, the United Nations
      // Organization, the Department of State whose telegram 284 it answers, the Communist Party of the Soviet Union
      // (c05-p05), the Chinese Communists (so spelt in the telegram), the Western world, the Strait of Gibraltar.
      Stalin: 'Q855', Lenin: 'Q1394', Kennan: 'Q156058', UNO: 'Q1065', Dept: 'Q789915', ...at('Department', 'Q789915', 'c03-p03'),
      ...at('Communist Party', 'Q79854', 'c05-p05'), 'Chinese Comunists': 'Q17427', ...at('West', 'Q160381', 'c02-p07'),
      'Gibraltar Strait': 'Q36124',
      // "this inner core" of the Communist Parties abroad (c04-p03), not the Earth's.
      'inner core': null,
    },
  },
  {
    // Franklin D. Roosevelt's annual message to the Congress of 6 January 1941, whole: one address, one chapter.
    slug: 'four-freedoms',
    title: 'Annual Message to Congress, 6 January 1941 (The Four Freedoms)',
    author: { name: 'Franklin D. Roosevelt', qid: 'Q8007', born: 1882, died: 1945 },
    translator: null,
    work: { qid: 'Q646350', written: 1941, published: 1941 },
    // The years it speaks of in its own words: from "the permanent formation of our Government under the Constitution,
    // in 1789" to the day of the message.
    era: [1789, 1941],
    web: {
      site: 'nara', url: 'https://www.archives.gov/milestone-documents/president-franklin-roosevelts-annual-message-to-congress', read: '2026-12-18',
      source: 'National Archives', id: 'Milestone Documents: President Franklin Roosevelt’s Annual Message (Four Freedoms) to Congress (1941)',
      licence: 'The message as the National Archives transcribes it on its Milestone Documents page from the copy in the records of the '
        + 'United States Senate (SEN 77A-H1, Record Group 46); the page’s own introduction is left out. A work of the United States Government.',
    },
    published: 1941,
    edition: 'The National Archives’ transcript of the message in the records of the United States Senate (SEN 77A-H1, Record Group 46)',
    rights: {
      us: 'pd', uk: 'pd',
      // The page's citation and its first words on the speech (read 18 December 2026).
      usGovernment: {
        made: 'Franklin D. Roosevelt', office: 'President of the United States', duties: 'his annual message to the Congress on the state of the Union',
        page: 'https://www.archives.gov/milestone-documents/president-franklin-roosevelts-annual-message-to-congress',
        words: 'This speech, delivered by President Franklin Roosevelt on January 6, 1941', read: '2026-12-18',
      },
      checked: '2026-12-18',
    },
    // No position: the site's course names Roosevelt only for the New Deal and places neither him nor the message on the
    // line from left to right (fe/learning/politics.md), and no source read for this entry does.
    positionNone: 'applies-none',
    // The message is one chapter under the National Archives' name for it; its salutation, the transcript's first line,
    // stays its first paragraph. Read word by word against English Wikisource's text (Franklin Delano Roosevelt's Eighth
    // State of the Union Address): the same words, but for three dashes.
    layout: {
      sections: [{ heading: /^Mr\. President, Mr\. Speaker, Members of the Seventy-seventh Congress:$/, n: 1, title: 'Annual Message to Congress', keep: true }],
      chapter: { heading: /^Part (\d+)$/, numbering: 'arabic', count: 0 },
    },
    // Tagging decisions (see the Prince's for the form; read 18 December 2026). The Congress is the United States', the
    // Union the United States and the Constitution theirs; the wars and the peace by their whole names ("the Napoleonic
    // struggles", "the Peace of 1919" in the paragraph that calls it the Peace of Versailles); "this Hemisphere" the
    // Western. In the Napoleonic struggles (c01-p07) France is the First French Empire and Great Britain the United
    // Kingdom of that day; the "forty-eight States" (c01-p03) are no one state.
    decisions: {
      ...untag(...LIBERTY_IDIOMS),
      Congress: 'Q11268', Union: 'Q30', ...at('America', 'Q30', 'c01-p16', 'c01-p62'), Constitution: 'Q11698', 'freedom of speech': 'Q22692', 'freedom of religion': 'Q171899', 'War of 1812': 'Q26013', 'Napoleonic struggles': 'Q78994',
      'Peace of 1919': 'Q8736', 'Peace of Versailles': 'Q8736', Hemisphere: 'Q181982',
      Munich: 'Q154255', Maximilian: 'Q84192', Mediterranean: 'Q4918', 'British Navy': 'Q172771',
      ...at('France', 'Q71084', 'c01-p07'), ...at('Great Britain', 'Q174193', 'c01-p07'), ...at('States', null, 'c01-p03#2'),
    },
  },
  {
    // Harry S. Truman's message to a joint session of the Congress of 12 March 1947, whole: one address, one chapter.
    slug: 'truman-doctrine',
    title: 'Message to Congress, 12 March 1947 (The Truman Doctrine)',
    author: { name: 'Harry S. Truman', qid: 'Q11613', born: 1884, died: 1972 },
    translator: null,
    // Wikidata's Truman Doctrine (Q171375) is the policy, not the message: the work has no item of its own.
    work: { qid: null, written: 1947, published: 1947 },
    // The years it speaks of in its own words: from Greece's invasion "Since 1940" to the aid it asks for "until June 30,
    // 1948".
    era: [1940, 1948],
    web: {
      site: 'nara', url: 'https://www.archives.gov/milestone-documents/truman-doctrine', read: '2026-12-18',
      source: 'National Archives', id: 'Milestone Documents: Truman Doctrine (1947)',
      licence: 'The message as the National Archives transcribes it on its Milestone Documents page from the copy in the records of the '
        + 'United States House of Representatives (Document 171, 80th Congress, 1st Session, Record Group 233); the page’s own introduction is '
        + 'left out. A work of the United States Government.',
    },
    published: 1947,
    edition: 'The National Archives’ transcript of the message in the records of the United States House of Representatives (Document 171, 80th Congress, 1st Session, Record Group 233)',
    rights: {
      us: 'pd', uk: 'pd',
      // The page's citation and its first words on the message (read 18 December 2026).
      usGovernment: {
        made: 'Harry S. Truman', office: 'President of the United States', duties: 'his message to the Congress asking assistance for Greece and Turkey',
        page: 'https://www.archives.gov/milestone-documents/truman-doctrine',
        words: 'On March 12, 1947, President Harry S. Truman presented this address before a joint session of Congress', read: '2026-12-18',
      },
      checked: '2026-12-18',
    },
    // No position: the site's course does not name Truman or the message (fe/learning), and no source read for this entry
    // places it on the line from left to right.
    positionNone: 'applies-none',
    // The message is one chapter under the National Archives' name for it; its salutation, the transcript's first line,
    // stays its first paragraph. Read word by word against English Wikisource's Truman Doctrine: the same words, but for
    // figures and spellings ("85 percent" for "eighty-five per cent") and one word ("this" for "that").
    layout: {
      sections: [{ heading: /^Mr\. President, Mr\. Speaker, Members of the Congress of the United States:$/, n: 1, title: 'Message to Congress', keep: true }],
      chapter: { heading: /^Part (\d+)$/, numbering: 'arabic', count: 0 },
    },
    // Tagging decisions (see the Prince's for the form; read 18 December 2026). The states are those of March 1947: Greece
    // the Kingdom, Bulgaria the People's Republic (from 1946), Yugoslavia the Federal People's Republic, Poland the
    // People's Republic as Wikidata dates it (from 1947), Rumania the Kingdom (to December 1947); in "the war with Germany
    // and Japan" Nazi Germany and the Empire. The Congress is the United States'; the Yalta agreement the Yalta
    // Conference's, by its whole name.
    decisions: {
      ...untag(...LIBERTY_IDIOMS),
      Greece: 'Q209065', Congress: 'Q11268', Bulgaria: 'Q121932', Yugoslavia: 'Q1290149', Poland: 'Q211274', Rumania: 'Q203493',
      Germany: 'Q7318', Japan: 'Q188712', 'Yalta agreement': 'Q161227',
      // The idea, by the words the message uses for the system: "totalitarian regimes".
      'totalitarian regimes': 'Q128135',
    },
  },
  {
    // George C. Marshall's remarks at Harvard University of 5 June 1947, whole, as the Department of State's press release
    // of 4 June gave them: one address, one chapter.
    slug: 'marshall-harvard-address',
    title: 'Remarks at Harvard University, 5 June 1947 (The Marshall Plan)',
    author: { name: 'George C. Marshall', qid: 'Q151414', born: 1880, died: 1959 },
    translator: null,
    // Wikidata has no item for the address as a work (its Marshall Plan, Q151482, is the programme).
    work: { qid: null, written: 1947, published: 1947 },
    // The years it speaks of in its own words, counted from June 1947: "For the past ten years conditions have been highly
    // abnormal" (from 1937) to "Europe's requirements for the next three or four years" (to 1951).
    era: [1937, 1951],
    web: {
      site: 'frus', document: 'd140', url: 'https://history.state.gov/historicaldocuments/frus1947v03/d140', read: '2026-12-18',
      source: 'Foreign Relations of the United States', id: '1947, The British Commonwealth; Europe, Volume III, document 140',
      // The volume's year of printing, from its page (history.state.gov/historicaldocuments/frus1947v03, read 18 December
      // 2026: "Publisher: United States Government Printing Office, Washington", "Publication year: 1972").
      printed: 1972,
      licence: 'The Department of State’s press release of the remarks, from the Office of the Historian’s text of Foreign Relations of the '
        + 'United States. The series’ heading and file number for it are left out, and two stray characters of that text (“I” and “5”), '
        + 'which the National Archives’ transcript of the speech does not have, are taken out. A work of the United States Government.',
    },
    published: 1947,
    edition: 'Foreign Relations of the United States, 1947, Volume III (Washington: United States Government Printing Office, 1972): the Department of State’s press release of 4 June 1947',
    rights: {
      us: 'pd', uk: 'pd',
      // The release's own line, under the volume's heading "Press Release Issued by the Department of State, June 4, 1947"
      // (read 18 December 2026).
      usGovernment: {
        made: 'George C. Marshall', office: 'Secretary of State', duties: 'his remarks at Harvard University, which the Department of State gave out as a press release',
        page: 'https://history.state.gov/historicaldocuments/frus1947v03/d140',
        words: 'Remarks by the Honorable George C. Marshall, Secretary of State, at Harvard University on June 5, 1947', read: '2026-12-18',
      },
      checked: '2026-12-18',
    },
    // No position: the site's course does not name Marshall or the address (fe/learning), and no source read for this
    // entry places it on the line from left to right.
    positionNone: 'applies-none',
    // The release is one chapter: its date and its line naming the remarks stay its first paragraphs. Read word by word
    // against the National Archives' transcript of the speech (Milestone Documents: Marshall Plan (1948)): the same words
    // but for figures, a few words the transcript lacks ("preparation for war and the more feverish", "and of later support
    // of such a program") and the two stray characters of the Historian's text, "against I any country" and
    // "desperation and 5 chaos", which the fixes take out. The Marshall Foundation's text, a private body's, is not used.
    layout: {
      sections: [{ heading: /^June 4, 1947$/, n: 1, title: 'Remarks at Harvard University', keep: true }],
      chapter: { heading: /^Part (\d+)$/, numbering: 'arabic', count: 0 },
      fix: [['directed not against I any country', 'directed not against any country', 1], ['desperation and 5 chaos', 'desperation and chaos', 1]],
    },
    // Tagging decisions (see the Prince's for the form; read 18 December 2026). In June 1947 the Germany and Austria a peace
    // settlement is still to be made with are the occupied countries; "Nazi rule" is Nazi Germany's; America the United
    // States; the speaker by the name the release gives him (the cast’s placed record; the lake has the name too).
    decisions: {
      ...untag(...LIBERTY_IDIOMS),
      Germany: 'Q2415901', Austria: 'Q596239', 'Nazi rule': 'Q7318', America: 'Q30', 'George C. Marshall': 'Q151414',
      // “the Honorable”, the style the release’s heading gives him, is no name.
      ...untag('Honorable'),
      // The idea, by the release's own words.
      'division of labor': 'Q207449',
    },
  },
  {
    // NSC 68, the report of the Secretaries of State and Defense to the President of 7 April 1950, which the National
    // Security Council's Executive Secretary sent round as NSC 68 on 14 April: the report whole, its Terms of Reference,
    // its nine sections of Analysis and its Conclusions and Recommendations.
    slug: 'nsc-68',
    title: 'NSC 68: United States Objectives and Programs for National Security',
    // Its makers, a body of the government with no Wikidata item: the Office of the Historian's note to the record of its
    // meeting of 27 February 1950 (FRUS 1950, vol. I, document 64, note 1) says the group was "organized to draft the
    // study requested by President Truman in his directive of January 31"; its Milestones page (NSC-68, 1950) says the
    // report was completed by the Department of State's Policy Planning Staff on 7 April 1950 and "was not declassified
    // until 1975" (both read 18 December 2026).
    author: { name: 'The State–Defense Policy Review Group', qid: null, born: null, died: null, role: 'body' },
    translator: null,
    work: { qid: 'Q3367946', written: 1950, published: 1950 },
    // The years it speaks of in its own words: "Within the past thirty-five years the world has experienced two global
    // wars" (from 1915) to "not be able to oppose even by 1960 the Soviet armed forces" (1960).
    era: [1915, 1960],
    web: {
      site: 'frus', document: 'd85', url: 'https://history.state.gov/historicaldocuments/frus1950v01/d85', read: '2026-12-18',
      source: 'Foreign Relations of the United States', id: '1950, National Security Affairs; Foreign Economic Policy, Volume I, document 85',
      // The volume's year of printing, from its page (history.state.gov/historicaldocuments/frus1950v01, read 18 December
      // 2026: "Publisher: United States Government Printing Office, Washington", "Publication year: 1977").
      printed: 1977,
      licence: 'The report as the Office of the Historian gives it in Foreign Relations of the United States. Left out: the series’ headings, '
        + 'source note, numbered footnotes and corrections in square brackets; the Executive Secretary’s covering note and the President’s letter '
        + 'printed before the report, which are not the report’s makers’ words; and the report’s table of contents, whose page numbers are those '
        + 'of the typescript. A work of the United States Government.',
    },
    published: 1950,
    edition: 'Foreign Relations of the United States, 1950, Volume I (Washington: United States Government Printing Office, 1977): the report as enclosed in NSC 68 of 14 April 1950',
    rights: {
      us: 'pd', uk: 'pd',
      usGovernment: {
        made: 'The State–Defense Policy Review Group', office: 'a working group of officers of the Department of State and the Department of Defense',
        duties: 'the study President Truman asked of the Secretaries of State and Defense in his directive of 31 January 1950',
        page: 'https://history.state.gov/historicaldocuments/frus1950v01/d64',
        words: 'The State–Defense Policy Review Group, organized to draft the study requested by President Truman in his directive of January 31 (p. 141), first met on February 8',
        read: '2026-12-18',
      },
      checked: '2026-12-18',
    },
    // No position: the site's course does not name NSC 68 (fe/learning), and no source read for this entry places it on
    // the line from left to right.
    positionNone: 'applies-none',
    // The report from its date line: its Terms of Reference a chapter 0, its sections I to IX chapters 1 to 9 under the
    // report's own numbers (its heading "Analysis" over them goes, as the chapters carry them), its Conclusions and
    // Recommendations chapter 10. The source's own footnotes (*, †, ‡, §, ║) are notes; its tables of figures rows. The
    // Historian's correction "[prevent]" after the source's "present" (in section VIII) is an editor's, and goes: the
    // source's word stays. The bracketed "[Washington,]" before the report's date is the editors', and goes too.
    layout: {
      start: /^\[Enclosure 2\]$/,
      skip: [{ from: /^Contents$/, to: /^Terms of Reference$/ }],
      fix: [['[Washington,] April 7, 1950.', 'April 7, 1950.', 1]],
      drop: [/^\[Enclosure 2\]$/, /^Terms of Reference$/, /^Analysis$/],
      sections: [
        { heading: /^TOP SECRET$/, n: 0, title: 'Terms of Reference', keep: true },
        { heading: /^Conclusions and Recommendations$/, n: 10, title: 'Conclusions and Recommendations', after: true },
      ],
      // The sections' headings, in capitals in the source, set in sentence case here, as the builder sets others; given
      // in full, as its rule would make "U.S." "U.s." and read the full stop after it as a sentence's end.
      chapter: {
        heading: /^([IVX]+)\. (.+)$/, count: 9, label: 'Section',
        titles: {
          1: 'Background of the present crisis', 2: 'Fundamental purpose of the United States', 3: 'Fundamental design of the Kremlin',
          4: 'The underlying conflict in the realm of ideas and values between the U.S. purpose and the Kremlin design',
          5: 'Soviet intentions and capabilities', 6: 'U.S. intentions and capabilities—actual and potential', 7: 'Present risks',
          8: 'Atomic armaments', 9: 'Possible courses of action',
        },
      },
      notes: 'bracket',
      tables: 'rows',
    },
    // Tagging decisions (see the Prince's for the form; read 18 December 2026). The states are those of April 1950:
    // Austria the occupied country, Greece the Kingdom, Iran the Imperial State, Yugoslavia the Federal People's Republic;
    // "Russia" the Soviet state ("the government in power in Russia"); in "the defeat of Germany and Japan" Nazi Germany
    // and the Empire, "Western Germany" West Germany. Elsewhere "Germany" (the peace treaty still to be made, "the
    // situation in Germany") is the divided, occupied country, which the lake has no item of in 1950 (its allied-occupied
    // Germany, Q2415901, ends in 1949; Q183 is the present-day state), so it is left untagged; so are France, whose Fourth
    // Republic the lake has no entry for (Q142 is the present-day state), and India, the Republic of January 1950, which
    // Wikidata gives only as the present-day state (Q668), which the Books shelf keeps out. "This Republic" is the United States; "the
    // Congress" the United States' but for "a Party Congress", the Soviet party's, which has no one item. The Charter,
    // the Bolshevik party, the United Nations' atomic energy commission and the North American continent by their whole
    // names; "nucleus" and "paper" common words.
    decisions: {
      ...untag(...LIBERTY_IDIOMS),
      Austria: 'Q596239', Greece: 'Q209065', Iran: 'Q107258515', Yugoslavia: 'Q1290149', Russia: 'Q15180', Republic: 'Q30',
      Germany: null, France: null, India: null,
      ...at('Germany', 'Q7318', 'c01-p02'), ...at('Japan', 'Q188712', 'c01-p02'), 'Western Germany': 'Q713750',
      Congress: 'Q11268', ...at('Congress', null, 'c04-p07'), 'Soviet Government': 'Q15180',
      'United Nations’ Charter': 'Q171328', 'U.N. Charter': 'Q171328', 'Bolshevik party': 'Q79854',
      'United Nations Atomic Energy Commission': 'Q677422', 'North American continent': 'Q49',
      nucleus: null, paper: null,
      // "Western" alone an adjective (the Western Powers, Western orientation): the Western world is tagged as "the West".
      Western: null,
      // The report's own names for bodies, places and people the lake has under longer ones (the cast's book-only names):
      // the United States' services, commission, bank and Constitution; Alaska the Territory of 1950; the Iberian and the
      // Scandinavian peninsulas; the Soviet Zone of Germany by its whole name; Acheson, Lilienthal and Vyshinski.
      Alaska: 'Q1811372', 'Atomic Energy Commission': 'Q939090', Constitution: 'Q11698', 'Point IV': 'Q1073779', 'Point IV Program': 'Q1073779',
      'Scandinavian Peninsulas': 'Q73169', Acheson: 'Q214758', 'Air Force': 'Q11223', Army: 'Q9212', 'Export-Import Bank': 'Q1384697',
      Iberian: 'Q12837', ITO: 'Q922554', Lilienthal: 'Q5233191', Navy: 'Q11220', 'Reciprocal Trade Agreements': 'Q7302459',
      'Soviet Zone of Germany': 'Q55300', Vyshinski: 'Q155860', 'Communist Party': 'Q79854', 'International Bank': 'Q191384',
      // "the Communist Party and the secret police" are the Soviet Union's (c05-p09); "the International Bank" beside the
      // Monetary Fund is the International Bank for Reconstruction and Development (c06-p52). The title "Economic Survey
      // of Europe, 1948" (the United Nations' Economic Commission for Europe's; no item) and "Invasions" opening a list
      // item are no names.
      ...untag('Economic Survey of Europe', 'Invasions'),
      // The report's initials without their last full stop, as a term ends on a letter (tag-terms.mjs, longest): the
      // lake's own "U.S.S.R.", "U.S." and "U.N." end off a word.
      'U.S.S.R': 'Q15180', 'U.S': 'Q30', 'U.N': 'Q1065',
      // “a market for free trade in ideas” (Section IV): a figure of speech, not the trade policy Q200435.
      'free trade': null,
    },
  },
  {
    // Dwight D. Eisenhower's farewell address, broadcast on 17 January 1961, whole: one address, one chapter.
    slug: 'eisenhower-farewell',
    title: 'Farewell Address, 17 January 1961',
    author: { name: 'Dwight D. Eisenhower', qid: 'Q9916', born: 1890, died: 1969 },
    translator: null,
    work: { qid: 'Q5349907', written: 1961, published: 1961 },
    // The years it speaks of in its own words: "after half a century in the service of our country" (from 1911) to the
    // day "Three days from now" when he lays down the office (1961).
    era: [1911, 1961],
    web: {
      site: 'nara', url: 'https://www.archives.gov/milestone-documents/president-dwight-d-eisenhowers-farewell-address', read: '2026-12-18',
      source: 'National Archives', id: 'Milestone Documents: President Dwight D. Eisenhower’s Farewell Address (1961)',
      licence: 'The address as the National Archives transcribes it on its Milestone Documents page from the copy in the Eisenhower Library '
        + '(Final TV Talk 1/17/61 (1), Box 38, Speech Series, Papers of Dwight D. Eisenhower as President, 1953–61); the page’s own introduction '
        + 'is left out. A work of the United States Government.',
    },
    published: 1961,
    edition: 'The National Archives’ transcript of the address from the Eisenhower Library (Final TV Talk 1/17/61 (1), Box 38, Speech Series, Papers of Dwight D. Eisenhower as President, 1953–61)',
    rights: {
      us: 'pd', uk: 'pd',
      // The page's own words on the address (read 18 December 2026).
      usGovernment: {
        made: 'Dwight D. Eisenhower', office: 'President of the United States', duties: 'his farewell address to the American people, broadcast from the White House',
        page: 'https://www.archives.gov/milestone-documents/president-dwight-d-eisenhowers-farewell-address',
        words: 'on January 17, 1961, President Dwight Eisenhower delivered his political farewell to the American people on national television from the Oval Office of the White House',
        read: '2026-12-18',
      },
      checked: '2026-12-18',
    },
    // No position: the site's course does not name Eisenhower or the address (fe/learning), and no source read for this
    // entry places it on the line from left to right.
    positionNone: 'applies-none',
    // The address is one chapter; its salutation, the transcript's first line, stays its first paragraph. The rows of
    // asterisks the transcript sets between its parts go, as the shelf drops such rows in other books.
    layout: {
      sections: [{ heading: /^My fellow Americans:$/, n: 1, title: 'Farewell Address', keep: true }],
      chapter: { heading: /^Part (\d+)$/, numbering: 'arabic', count: 0 },
      drop: [/^\*+$/],
    },
    // Tagging decisions (see the Prince's for the form; read 18 December 2026): the Congress is the United States', and
    // America the United States; "Korea" in "the fighting men of World War II or Korea" is the Korean War.
    decisions: {
      ...untag(...LIBERTY_IDIOMS),
      Congress: 'Q11268', America: 'Q30', Korea: 'Q8663',
    },
  },
  {
    // Mark Twain's article in the North American Review of February 1901, whole: one article, one chapter, on the
    // Articles shelf (Augmented Articles, marks.js), its first text. English Wikisource has it on one page with no scan,
    // naming the printing; webtext.mjs reads the page at one revision.
    slug: 'person-sitting-in-darkness',
    title: 'To the Person Sitting in Darkness',
    shelf: 'articles',
    author: { name: 'Mark Twain', qid: 'Q7245', born: 1835, died: 1910 },
    translator: null,
    work: { qid: 'Q17025851', written: 1901, published: 1901 },
    // The years it speaks of in its own words: from the day "Dewey destroyed the Spanish fleet" at Manila (the Battle of
    // Manila Bay, 1 May 1898: Wikidata Q528550, read 18 December 2026) to "the new century" it asks the country not to
    // commit to the game (1901), by way of "the dispatches of November 18, 1900".
    era: [1898, 1901],
    web: {
      site: 'wikisource', title: 'To the Person Sitting in Darkness', revision: 16278252,
      url: 'https://en.wikisource.org/w/index.php?oldid=16278252', read: '2026-12-18',
      source: 'Wikisource', id: 'To the Person Sitting in Darkness',
      licence: 'English Wikisource, To the Person Sitting in Darkness (revision 16278252), a text with no scan that names its printing, the '
        + 'North American Review of February 1901, and was read here against that printing. The article is in the public domain; Wikisource '
        + 'and its contributors, whose own additions are under CC BY-SA 4.0, are credited for the typing. The page’s header, its notes and its '
        + 'links have been removed.',
    },
    published: 1901,
    edition: 'The North American Review, vol. 172, no. 531 (February 1901), pp. 161–176, as typed by English Wikisource',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Mark Twain (Samuel Langhorne Clemens) died on 21 April 1910 (Wikidata Q7245, date of death, read 18 December 2026), so the '
        + 'term in Ireland and the UK (life plus 70 years: Copyright and Related Rights Act 2000, s.24; CDPA s.12) ended on 31 December '
        + '1980. The article was published in the North American Review in February 1901, and every work published before 1931 is in the '
        + 'public domain in the United States. The newspaper passages it quotes, as it prints them, were published in 1900 or before, and '
        + 'their writers are not named; a work of unknown authorship is protected for 70 years from its publication (Directive 2006/116/EC, '
        + 'article 1(3); CDPA s.12(3)), so no term of theirs runs today either.',
      checked: '2026-12-18',
    },
    // No position: the site's course does not name Twain or the article (fe/learning), and no source read for this entry
    // places it on the line from left to right.
    positionNone: 'applies-none',
    // The article is one chapter under its title; it opens with the passages it quotes from the New York Tribune and The
    // Sun, which stay its first paragraphs, and ends with its signature. The list of the Blessings of Civilization, a
    // table of two columns on the page, is kept as its six rows (layout.tables). Read word by word against the printing the page names (the
    // OCR of the North American Review, vol. 172, at the Internet Archive, northamericanrev1721webs, pp. 161–176) and
    // against the Anti-Imperialist League's pamphlet reprint (Project Gutenberg #62636): the page's words are the
    // Review's but for two, each a slip of the typing put back to the Review's (its "judgment"; its footnote's
    // "word—don't"). The pamphlet's own differences ("rivers", "Spaniards", "column-contains" and three others) are not
    // the Review's and are not taken.
    layout: {
      fix: [['in my judgement,', 'in my judgment,'], ['funny word--Don\'t let', 'funny word--don\'t let']],
      sections: [{ heading: /^"Christmas will dawn in the United States over a people full of hope/, n: 1, title: 'To the Person Sitting in Darkness', keep: true }],
      chapter: { heading: /^Part (\d+)$/, numbering: 'arabic', count: 0 },
      tables: true,
    },
    // Tagging decisions (see the Prince's for the form; read 18 December 2026). The article is of the winter of 1900–1901:
    // the states are those of that day, England (as the article calls Britain) the United Kingdom of Great Britain and
    // Ireland, Germany the German Empire, Russia the Russian Empire, France the Third Republic, Japan the Empire of Japan
    // and China the Qing state; America, the Congress and "the Great Republic" (c01-p31) the United States'. Washington is
    // George Washington ("their Washington—Aguinaldo"), General MacArthur Arthur MacArthur Jr. (not his son), and
    // Civilization the idea Twain mocks. "South Africa" is the region of the war, which the Master Index has no entry for
    // (it has the modern state only); the Philippines ("the Archipelago") have no item of the time in Wikidata (Q928 is
    // the state of 1946; in 1899–1901 the First Philippine Republic and the United States contested the islands), so
    // neither name is linked; "the Trinity of our national gods" and the "Torches of Progress and Enlightenment" are
    // figures.
    decisions: {
      ...untag(...LIBERTY_IDIOMS),
      England: 'Q174193', Germany: 'Q43287', Russia: 'Q34266', France: 'Q70802', Japan: 'Q188712', China: 'Q8733', America: 'Q30',
      Congress: 'Q11268', Republic: 'Q30', Washington: 'Q23', Civilization: 'Q8432', 'South Africa': null, African: null, Trinity: null,
      Enlightenment: null, Philippines: null,
      // The article's own names for people and things the lake has under longer ones (the cast's book-only names).
      Chamberlain: 'Q315999', Ament: 'Q8018218', 'Reverend Ament': 'Q8018218', Kaiser: 'Q2677', Emperor: 'Q2677',
      Aguinaldo: 'Q188939', Dewey: 'Q467093', Kitchener: 'Q216129', 'New York': 'Q60', 'American Board of Foreign Missions': 'Q463587',
      CHRISTIANITY: 'Q5043', EQUALITY: 'Q773009', 'Civil Commission': 'Q2387608', Croker: 'Q7324972', Czar: 'Q40787', 'French Government': 'Q70802',
      'General MacArthur': 'Q710526', Lincoln: 'Q91', Magersfontein: 'Q1388058', McKinley: 'Q35041', Methuen: 'Q336745',
      'Province of Chili': 'Q2604022', Treaty: 'Q847137', Venice: 'Q4948',
    },
  },
  {
    // Kipling's poem, whole: seven stanzas, the Articles shelf's second text (step 8e, 18 December 2026), beside Twain's
    // article of 1901, which answers it. It appeared in McClure's Magazine of February 1899 (vol. 12, no. 4) and in The
    // Times of 4 February 1899; the text here is the one Kipling collected in The Five Nations (New York: Doubleday,
    // Page & Co., 1903), as English Wikisource types it from a scan of that book, its three pages validated there.
    slug: 'white-mans-burden',
    title: 'The White Man’s Burden',
    shelf: 'articles',
    author: { name: 'Rudyard Kipling', qid: 'Q34743', born: 1865, died: 1936 },
    translator: null,
    work: { qid: 'Q908734', written: 1899, published: 1899 },
    // The poem names no year or event; its years are those of its first printing, February 1899, the month the United
    // States Senate ratified the treaty that ceded the Philippines (the McClure's printing's subtitle, "The United States
    // and the Philippine Islands", which The Five Nations does not carry).
    era: [1899, 1899],
    wikisource: {
      work: 'The Five Nations/The White Man\'s Burden',
      index: 'The Five Nations.djvu',
      pages: '99-101',
      read: '2026-12-18',
      verse: true,
      licence: 'English Wikisource, The Five Nations/The White Man’s Burden, typed from a scan of The Five Nations (New York: Doubleday, Page & '
        + 'Co., 1903), pp. 79–81, each page marked there as validated (Page revisions 8351345, 8351308 and 8351309). The poem is in the public '
        + 'domain; Wikisource and its contributors, whose own additions are under CC BY-SA 4.0, are credited for the typing. The headers, page '
        + 'numbers and links of their pages have been removed.',
    },
    published: 1903,
    edition: 'The Five Nations (New York: Doubleday, Page & Co., 1903), pp. 79–81, as typed by English Wikisource',
    rights: {
      us: 'pd', uk: 'pd',
      basis: 'Rudyard Kipling died on 18 January 1936 (Wikidata Q34743, date of death, read 18 December 2026; Wikisource, Author:Rudyard '
        + 'Kipling, gives 1865–1936), so the term in Ireland and the UK (life plus 70 years: Copyright and Related Rights Act 2000, s.24; '
        + 'CDPA s.12) ended on 31 December 2006. The poem was first published in February 1899 and the text here is that of The Five Nations '
        + '(1903), and every work published before 1931 is in the public domain in the United States. The edition carries no one else’s words.',
      checked: '2026-12-18',
    },
    // No position: the site's course does not name Kipling or the poem (fe/learning, read 18 December 2026), and no source read
    // for this entry places it on the line from left to right (the suggestions file's "Right" is a suggestion with no source
    // and is not used).
    positionNone: 'applies-none',
    // The poem under its title, one chapter; each stanza a block of verse, its lines as the book sets them. Compared with
    // the scan of McClure's Magazine of February 1899 (Internet Archive, sim_new-mcclures-magazine_mcclures-magazine_1899-02_12_4,
    // its OCR read 18 December 2026, which has the poem's last three stanzas only, its first page wanting), at the three
    // places it has: the 1903 text is Kipling's revision, and differs from the 1899 printing in words as well as stops —
    // stanza five "And reap his old reward:" (1899 "reward—"), stanza six "To cloak your weariness; / By all ye cry or
    // whisper, … The silent, sullen peoples / Shall weigh your Gods and you" (1899 "cloke", "will or whisper", "silent
    // sullen", "your God"), stanza seven "The lightly proffered laurel, / The easy, ungrudged praise." (1899
    // "lightly-proffered", "easy ungrudged praise:") and "The judgment of your peers!" (1899 "peers."). The text kept is
    // the 1903 book's, word for word as Wikisource types it.
    layout: {
      opens: /^THE WHITE MAN'S BURDEN$/,
      sections: [{ heading: /^THE WHITE MAN'S BURDEN$/, n: 1, title: 'The White Man’s Burden' }],
      chapter: { heading: /^Part (\d+)$/, numbering: 'arabic', count: 0 },
    },
    // Tagging decisions (see the Prince's for the form).
    decisions: {
      ...untag(...LATER_STATES, ...LIBERTY_IDIOMS),
      // "the White Man’s burden": the man of the refrain, not the Isle of Man. The poem names no person, place or state;
      // its Famine, Sloth, Folly and Freedom are personified ideas, left plain.
      ...untag('Man'),
    },
  },

  /* ---------- Augmented Papers (content order step 8c, 18 December 2026) ----------
     Recent papers carried under the open licence their publishers state, not books out of copyright: each is on the
     Papers shelf (marks.js SHELVES, the owner's three modules of 17 November 2026), its text the published version from
     the publisher's own HTML or, where it offers no other form, its PDF (paper.mjs), and its right the licence
     (rights.licence and rights.attribution: checkRights's second route, licensedPaper below). The authors are living
     scholars: each is named as the paper's byline names them, linked to a Wikidata item only where the item is plainly the
     same person (read 18 December 2026), and nothing else about them is recorded (no dates).
     Five were chosen (VM-BIBLIOTHECA-CONTENT-SUGGESTIONS.md, E1, items 1 to 5); three are here. Left out, 18 December 2026:
       Marlies Glasius, "What authoritarianism is … and is not: a practice perspective" (International Affairs 94(3), 2018,
       DOI 10.1093/ia/iiy060): the publisher's page refused this client (academic.oup.com, HTTP 403, as did its PDF); the
       one open copy of the published version, the University of Amsterdam's (UvA-DARE, pure.uva.nl/ws/files/25513840/
       Glasius_2018.pdf, read 18 December 2026), carries on its first page "Creative Commons Attribution NonCommercial
       License (http://creativecommons.org/licenses/by-nc/4.0/)", which does not qualify (CC BY only), and has only its
       pages 515 to 523 of 533. Crossref's record gives CC BY 4.0, but that is metadata, not the page.
       Therése Pettersson and Magnus Öberg, "Organized violence, 1989–2019" (Journal of Peace Research 57(4), 2020, DOI
       10.1177/0022343320934986): the publisher's pages refused this client (academic.oup.com and journals.sagepub.com,
       HTTP 403); Europe PMC has no copy; Uppsala University's DiVA record is of the submitted version and answered with a
       bot check, which was not got round. No copy of the published version with its licence statement could be read. */
  licensedPaper({
    slug: 'in-defence-of-new-wars',
    title: 'In Defence of New Wars',
    // Mary Kaldor, of the London School of Economics (the byline's footnote): Wikidata Q6779977, "British economist",
    // whose English Wikipedia article is hers (read 18 December 2026).
    author: { name: 'Mary Kaldor', qid: 'Q6779977' },
    // The work: Wikidata Q21265033 ("In Defence of New Wars", scientific article, published 2013), read 18 December 2026.
    work: { qid: 'Q21265033', written: 2013, published: 2013 },
    // The span it studies, by its own words: "the conflicts of the 1990s" (Are new wars 'New'?), which "New Wars are the
    // wars of the era of globalisation" (The logic of new wars) carries on to the paper's own day, the wars in Iraq,
    // Afghanistan, Somalia and Pakistan and the displacement figures of 2010.
    era: [1990, 2013],
    published: 2013,
    paper: {
      doi: '10.5334/sta.at', page: 'https://stabilityjournal.org/articles/10.5334/sta.at', form: 'ubiquity-html', read: '2026-12-18',
      journal: 'Stability: International Journal of Security and Development', volume: 2, issue: 1, article: 4, pages: '1–16', pdfPages: 16,
      // The epigraph of the Introduction, the World Bank's words, set off as a block quotation, and its credit line.
      leaveOut: [{ find: /^Global systems of the 20th century were designed/, credit: 'World Bank 2011', also: /^\(World Bank 2011\)$/,
        line: 'The quotation that opens this section in the published paper is not reproduced: it is credited to World Bank 2011. It is on the publisher’s page, https://stabilityjournal.org/articles/10.5334/sta.at.' }],
    },
    licence: {
      name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', page: 'https://stabilityjournal.org/articles/10.5334/sta.at', read: '2026-12-18',
      statement: '© 2013 The Author(s). This is an Open Access article distributed under the terms of the Creative Commons Attribution 4.0 license (unless stated otherwise) which permits unrestricted use, distribution, and reproduction in any medium, provided the original work is properly cited.',
      // The PDF as published (stabilityjournal.org/articles/24/files/submission/proof/24-1-211-2-10-20130520.pdf, its 16
      // pages, read the same day) states the licence of 2013, which is CC BY too.
      also: 'The PDF as published in 2013 states on its first page: “Copyright: © 2013 The Author(s). This is an open-access article distributed under the terms of the Creative Commons Attribution 3.0 Unported License (CC-BY 3.0), which permits unrestricted use, distribution, and reproduction in any medium, provided the original author and source are credited.”',
    },
    copyright: '© 2013 The Author(s)',
    // No position: a review of a scholarly debate on the character of contemporary war, which places no party or programme on
    // the line from left to right; the site's course does not name it or its author (fe/learning, searched 18 December 2026).
    positionNone: 'applies-none',
    // The name pass (18 December 2026): the scholars the paper cites by surname, each tied to his or her item by the
    // reference list (bibliotheca/data/cast/in-defence-of-new-wars.json, overrides, with the reference read); a surname
    // is not the person's name on Wikidata, so it is the paper's own and given back here.
    decisions: {
      // "the best policy response is containment": the common word, not the United States' Cold War policy (Q29071).
      containment: null,
      Kaldor: 'Q6779977', Berdal: 'Q16195897', 'Correlates of War Project': 'Q5172839', Kalyvas: 'Q41558870',
      Mueller: 'Q6249691', 'Human Security Report': 'Q5937540', Strachan: 'Q1750295', 'Van Creveld': 'Q729094',
      Eppler: 'Q71360', Gleditsch: 'Q7037389', Holsti: 'Q11228680', Howard: 'Q431106', Malesovic: 'Q7524414',
      Munkler: 'Q108088', Roberts: 'Q4679686',
      // Organisations and men by their whole names, which the cast places (its "placed" overrides): the lake's Stockholm,
      // Iraq and "Centre" are parts of them; and the lake's Smith is another man (the references' Smith, R 2005).
      'Stockholm International Peace Research Institute': 'Q1140407', SIPRI: 'Q1140407',
      'Uppsala Conflict Data Programme': 'Q7899166', UCDP: 'Q7899166',
      'Internal Displacement Monitoring Centre': 'Q30324772', 'Iraq Body Count': 'Q1778569',
      Smith: 'Q7380361', 'Milton Leitenberg': 'Q88186154', 'c08-p30: Leitenberg': 'Q88186154',
      // (a place each for SIPRI and the UCDP, whose whole names stand once: the cast's placed record needs two places)
      'c08-p43: SIPRI': 'Q1140407', 'c04-p05: UCDP': 'Q7899166',
      // Wars by their whole phrase: "the Bosnia war", "the Iraq war", "as in Korea or the Gulf War" and "The first Gulf
      // war between Iraq and Iran".
      'Bosnia war': 'Q181533', 'Iraq war': 'Q545449', 'c03-p03: Korea': 'Q8663', 'c03-p07: first Gulf war': 'Q82664',
      // The references' places of publication are the towns, not the universities (whose presses keep the universities);
      // "Zed" (Books), "Naval" (War College Review), the "Centre" of a longer name and the word "paper" are no entities.
      Cambridge: 'Q350', 'Cambridge University': 'Q35794', Oxford: 'Q34217', 'Oxford University': 'Q34433',
      Zed: null, Naval: null, Centre: null, paper: null,
    },
  }),
  licensedPaper({
    slug: 'regimes-of-the-world',
    title: 'Regimes of the World (RoW): Opening New Avenues for the Comparative Study of Political Regimes',
    // The byline: Anna Lührmann (the corresponding author), Marcus Tannenberg and Staffan I. Lindberg, of the V-Dem
    // Institute, University of Gothenburg. Wikidata Q85933 (Anna Lührmann, German political scientist, whose English
    // Wikipedia article names her V-Dem work) and Q20022437 (Staffan I. Lindberg, Swedish political scientist, director of
    // the V-Dem Institute) are plainly theirs; Marcus Tannenberg's item (Q131163943) says too little to be sure of, so he
    // is named and not linked (read 18 December 2026).
    author: { name: 'Anna Lührmann', qid: 'Q85933' },
    coauthors: [{ name: 'Marcus Tannenberg' }, { name: 'Staffan I. Lindberg', qid: 'Q20022437' }],
    // The work: Wikidata Q130106205 (the article, published 2018), read 18 December 2026.
    work: { qid: 'Q130106205', written: 2018, published: 2018 },
    // The span it studies, by its own words: a typology "with vast coverage (almost all countries from 1900 to 2016)".
    era: [1900, 2016],
    published: 2018,
    paper: {
      doi: '10.17645/pag.v6i1.1214', page: 'https://www.cogitatiopress.com/politicsandgovernance/article/view/1214', form: 'pdf', read: '2026-12-18',
      // The article page offers the paper as a PDF only (its "PDF" link; Crossref's record gives the same, a PDF).
      file: 'https://www.cogitatiopress.com/politicsandgovernance/article/download/1214/714',
      journal: 'Politics and Governance', volume: 6, issue: 1, pages: '60–77', pdfPages: 18,
      pdf: {
        drop: [/^Politics and Governance, 2018, Volume 6, Issue 1, Pages 60–77 \d+$/],
        start: 'Abstract',
        skip: [
          // the keywords, the issue the article is part of, and the licence line (the rights record carries it)
          { from: 'Keywords', to: 'tion 4.0 International License (CC BY).' },
          // the authors' short biographies: nothing about the authors beyond the byline is carried (the shelf's rule)
          { from: 'About the Authors', to: 'Press, 2009).', line: 'The authors’ biographies, which the published paper prints here under “About the Authors”, are not reproduced: Vitruvian Manager records nothing about a living author beyond the byline. They are in the PDF on the publisher’s page, https://www.cogitatiopress.com/politicsandgovernance/article/view/1214.' },
        ],
        headings: {
          Abstract: 0, '1. Introduction': 2, '2. Prior Approaches to Drawing the Line between Regime Types': 2,
          '2.1. In-Kind/Qualitative Approaches': 3, '2.2. Degree/Quantitative Approaches': 3, '3. The RoW Typology': 2,
          '3.1. Operationalization with V-Dem Data': 3, '3.2. Accounting for Ambiguity: Lower and Upper Bounds of Regime Categories': 3,
          '4. Opening New Perspectives in Regime Studies': 2, '5. Comparing RoW to Dichotomous Measures of Democracy': 2,
          '6. Conclusions': 2, Acknowledgements: 2, 'Conflict of Interests': 2, References: [2, 3], Appendix: 2,
          '1. Threshold between Closed and Electoral Autocracies in Detail': 3, '2. RoW by Country for 2016.': 3,
        },
        figures: [
          { page: 5, first: 'MulƟparty elecƟons', caption: 'Figure 1.' },
          { page: 7, first: '1900', caption: 'Figure 2.' },
          { page: 8, first: '1900 1910 1920 1930', caption: 'Figure 3.' },
          { page: 8, first: 'RoW Regime Type', caption: 'Figure 4.' },
          { page: 10, first: '1970', caption: 'Figure 5.', lines: 2 },
          { page: 11, first: 'Polity Score', caption: 'Figure 6.', lines: 3 },
        ],
        tables: [
          { page: 4, caption: 'Table 1.', last: 'or the legislature and the legislature satisfied satisfied' },
          { page: 9, caption: 'Table 2.', last: '(93.3%) (0.9%) (4.6%)', after: 3 },
          { page: 17, caption: null, first: 'Liberal Democracy Electoral Democracy Electoral Autocracy Closed Autocracy', last: 'Jamaica Mauritania' },
          { page: 18, caption: null, first: 'Liberal Democracy Electoral Democracy Electoral Autocracy Closed Autocracy', last: 'Sierra Leone −', after: 2 },
        ],
        hanging: ['References'],
        // the Appendix, which the PDF prints after the reference list, stands before it (the references last)
        move: { from: 'Appendix', before: 'References' },
      },
    },
    licence: {
      name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', page: 'https://www.cogitatiopress.com/politicsandgovernance/article/view/1214', read: '2026-12-18',
      statement: '© Anna Lührmann, Marcus Tannenberg, Staffan I. Lindberg. This is an open access article distributed under the terms of the Creative Commons Attribution 4.0 license (http://creativecommons.org/licenses/by/4.0), which permits any use, distribution, and reproduction of the work without further permission provided the original author(s) and source are credited.',
      also: 'The PDF as published states on its first page: “© 2018 by the authors; licensee Cogitatio (Lisbon, Portugal). This article is licensed under a Creative Commons Attribution 4.0 International License (CC BY).”',
    },
    copyright: '© 2018 by the authors; licensee Cogitatio (Lisbon, Portugal)',
    // No position: a measure of regime types for comparative research, which places no party or programme on the line
    // from left to right; the site's course does not name it or its authors (fe/learning, searched 18 December 2026).
    changesAlso: 'In this paper it also leaves out the authors’ biographies (“About the Authors”), saying so where they stood, and sets the Appendix before the References.',
    positionNone: 'applies-none',
    // The name pass (18 December 2026): the scholars the paper cites by surname, each tied to his or her item by the
    // reference list (bibliotheca/data/cast/regimes-of-the-world.json, overrides, with the reference read); a surname is
    // not the person's name on Wikidata, so it is the paper's own and given back here.
    decisions: {
      Lührmann: 'Q85933', Lindberg: 'Q20022437', Dahl: 'Q83907', Przeworski: 'Q350659', Diamond: 'Q3218045',
      Levitsky: 'Q7614979', Huntington: 'Q19074', Boix: 'Q16178904', Geddes: 'Q62129808', Coppedge: 'Q67229123',
      Skaaning: 'Q60659136', Welzel: 'Q15728993', Merkel: 'Q2590579', Sartori: 'Q358529', Gurr: 'Q7693664',
      Gleditsch: 'Q17064389', Bollen: 'Q15039952', Svolik: 'Q111603179', Vanhanen: 'Q978240', Hadenius: 'Q108286316',
      Limongi: 'Q10281408', Vreeland: 'Q6144705',
      // The Federalist's authors (Hamilton, Madison, & Jay, 1787/2009): the lake's Hamilton and Madison are others.
      Hamilton: 'Q178903', Madison: 'Q11813', Jay: 'Q310847',
      // V-Dem, the project and data of the V-Dem Institute; Polity, the data series; Human Rights Watch (the cast places
      // them: the lake's "Human Rights" is part of the last).
      'V-Dem': 'Q96413535', 'V-Dem Institute': 'Q96413535', Polity: 'Q290494', 'Human Rights Watch': 'Q187052',
      // The reference list's places of publication: New York is the city (the cast's NY, New York State, stands after
      // it); Washington, DC is the capital (the lake's Washington is a university, its DC a party); New Haven, CT is in
      // Connecticut (the lake's CT is a medical scan); Oxford and Cambridge are the towns, and Princeton too, which the
      // lake has not.
      'New York': 'Q60', Washington: 'Q61', DC: 'Q61', CT: 'Q779', Oxford: 'Q34217', Cambridge: 'Q350', Princeton: null,
      // Not names here: "Working Paper" (a paper), the "Dean" of a college, the University of California San Diego (the
      // lake's University of California is another), the journal "Geopolitics, History, and International Relations",
      // "African" (the lake's is a king), the Luxemburg the cast took for the city (it is the country).
      Paper: null, paper: null, Dean: null, 'University of California': null, Geopolitics: null, African: null,
      Luxemburg: 'Q32',
      // The states as they stood in 2016, the year the paper classifies: Macedonia is the republic (the lake's is the ancient
      // kingdom), China the People's Republic (the lake's China is the cultural region).
      Macedonia: 'Q221', China: 'Q148',
      // Fernando Limongi Neto by his whole surname ("Cheibub, Przeworski, Limongi Neto, & Alvarez, 1996"); the V-Dem "Data
      // Set" and its "Liberal Component Index", which stand alone once V-Dem is a term, are no entities.
      'Limongi Neto': 'Q10281408', 'Data Set': null, 'Liberal Component Index': null,
    },
  }),
  licensedPaper({
    slug: 'global-polycrisis',
    title: 'Global polycrisis: the causal mechanisms of crisis entanglement',
    // The byline: Michael Lawrence (the corresponding author), Thomas Homer-Dixon, Scott Janzwood, Johan Rockström, Ortwin
    // Renn and Jonathan F. Donges. Wikidata Q1106359 (Thomas Homer-Dixon, Canadian political scientist), Q6075610 (Johan
    // Rockström, Swedish environmental scientist) and Q2032293 (Ortwin Renn, German sociologist) are plainly theirs, each
    // known for this work (systemic risk, planetary boundaries, the Cascade Institute); no item was found that is plainly
    // Michael Lawrence's, Scott Janzwood's or Jonathan F. Donges's, so they are named and not linked (read 18 December 2026).
    author: { name: 'Michael Lawrence', qid: null },
    coauthors: [
      { name: 'Thomas Homer-Dixon', qid: 'Q1106359' }, { name: 'Scott Janzwood' }, { name: 'Johan Rockström', qid: 'Q6075610' },
      { name: 'Ortwin Renn', qid: 'Q2032293' }, { name: 'Jonathan F. Donges' },
    ],
    // The work: Wikidata Q128279449 (the article, published January 2024), read 18 December 2026.
    work: { qid: 'Q128279449', written: 2024, published: 2024 },
    // The span it studies, by its own words: the present polycrisis and the two before it "in the last half century",
    // "the oil shocks of the 1970s" and the financial crisis of 2008–09 (Are we in a global polycrisis?), to the paper's
    // own day, the World Economic Forum's meeting at Davos "in January 2023" (What is a (global) polycrisis?).
    era: [1970, 2023],
    published: 2024,
    paper: {
      doi: '10.1017/sus.2024.1', page: 'https://www.cambridge.org/core/journals/global-sustainability/article/global-polycrisis-the-causal-mechanisms-of-crisis-entanglement/06F0F8F3B993A221971151E3CB054B5E',
      form: 'cambridge-html', read: '2026-12-18',
      // Cambridge Core's article page gives the whole text as HTML (its JATS); its PDF (16 pages, read the same day) was
      // read only for the check that the text is whole, and not kept.
      journal: 'Global Sustainability', volume: 7, article: 'e6', pages: '1–16', pdfPages: 16,
    },
    licence: {
      name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', read: '2026-12-18',
      page: 'https://www.cambridge.org/core/journals/global-sustainability/article/global-polycrisis-the-causal-mechanisms-of-crisis-entanglement/06F0F8F3B993A221971151E3CB054B5E',
      statement: 'This is an Open Access article, distributed under the terms of the Creative Commons Attribution licence (http://creativecommons.org/licenses/by/4.0/), which permits unrestricted re-use, distribution and reproduction, provided the original article is properly cited.',
      // The PDF's first page says the same; the erratum (doi 10.1017/sus.2024.48, read the same day) corrects only the
      // spelling of Johan Rockström's name, which the page and the PDF now give rightly.
      also: 'The PDF as published states the same on its first page, and its copyright: “© The Author(s), 2024. Published by Cambridge University Press.” The one correction the publisher issued (doi:10.1017/sus.2024.48) mends the spelling of Johan Rockström’s name in the byline, and the page carries it.',
    },
    copyright: '© The Author(s), 2024. Published by Cambridge University Press',
    // No position: a theoretical framework for global crises and their causal links, which places no party or programme on
    // the line from left to right; the site's course does not name it or its authors (fe/learning, searched 18 December 2026).
    positionNone: 'applies-none',
    // The name pass (18 December 2026): the scholars and officials the paper cites by surname, each tied to his or her
    // item by the reference list (bibliotheca/data/cast/global-polycrisis.json, overrides, with the reference read); a
    // surname is not the person's name on Wikidata, so it is the paper's own and given back here. "America" is the United
    // States of the references' titles ("Can America and China escape Thucydides's trap?").
    decisions: {
      'Homer-Dixon': 'Q1106359', Renn: 'Q2032293', Lenton: 'Q3528661', Smil: 'Q528111', Rodrik: 'Q559838',
      Scheffer: 'Q15616424', Folke: 'Q5735344', Holling: 'Q5006830', Schellnhuber: 'Q74301', Carpenter: 'Q7610304',
      Levin: 'Q3819820', Goldin: 'Q5981666', Tooze: 'Q351075', Morin: 'Q317880', Meadows: 'Q271226',
      Allison: 'Q2663882', Buzan: 'Q2634998', Koselleck: 'Q61271', Gilpin: 'Q557507', Jervis: 'Q3435538',
      Nye: 'Q210362', Ikenberry: 'Q3809362', Drezner: 'Q5217004', Monbiot: 'Q390147', Malpass: 'Q5237086',
      Pierson: 'Q743605', Arthur: 'Q911761', Helbing: 'Q104013', Havlin: 'Q1632961', Dahl: 'Q83907', Blom: 'Q72001',
      Lakatos: 'Q296249', Musgrave: 'Q2636792', Strogatz: 'Q1384920', Perrow: 'Q363706', Roubini: 'Q313923',
      Georgieva: 'Q265277', Guterres: 'Q311440', Juncker: 'Q57661', Summers: 'Q317953', Wolf: 'Q2993421',
      America: 'Q30',
      // The lake's matches that are other things here: the references' Walker (two men, B. and W. E.), Smith (K. F.),
      // Cornell (S. E.) and Qin (D.) are co-authors with no item; the "Paper" of a working paper; the "Centre" for European
      // Policy Studies; "Oxford" Open Climate Change, a journal; the RPR report's file name; "Sustainability In The
      // Digital Age", a programme; "An African perspective"; "activation", the word; and the "little ice age" of the
      // seventeenth century, which is not an ice age (the lake has no Little Ice Age).
      Walker: null, Smith: null, Cornell: null, Qin: null, Paper: null, Centre: null, Oxford: null, RPR: null,
      'Digital Age': null, African: null, activation: null, 'ice age': null, 'Ice Age': null,
      // the office of "United Nations Secretary-General António Guterres" (the man is linked), not a name
      'Secretary-General': null,
      // Places of the references: Washington, DC (the lake's Washington is a university, its DC a party) and Geneva, the
      // city (the lake's is the old republic).
      Washington: 'Q61', DC: 'Q61', Geneva: 'Q71',
      // China the state, one of "assertive authoritarian regimes (including China and Russia)" (the lake's China is the
      // cultural region).
      China: 'Q148',
      // The war by its whole phrase ("Russia's war on Ukraine", "Russia's war in Ukraine"), and the pandemic as the text
      // spells it.
      'Russia’s war on Ukraine': 'Q110999040', 'Russia’s war in Ukraine': 'Q110999040', 'Covid-19 pandemic': 'Q81068910',
    },
  }),

  /* ---------- Augmented Papers, step 8e (19 December 2026): the papers known only through OpenAlex, first batch ----------
     Items 6 to 11 of VM-BIBLIOTHECA-CONTENT-SUGGESTIONS.md, E1, which OpenAlex gave as CC BY: that is metadata, so each
     licence was read on the publisher's page or, where the publisher refused this client, on an open copy of the
     published version that carries the statement itself. Three are here. Left out, 19 December 2026:
       Shawn Davies, Therése Pettersson and Magnus Öberg, "Organized violence 1989–2022, and the return of conflict
       between states" (Journal of Peace Research 60(4), 2023, DOI 10.1177/00223433231185169): the DOI leads to
       academic.oup.com, which refused this client (HTTP 403), as journals.sagepub.com did; Europe PMC has no copy; the
       one repository copy, Uppsala University's DiVA (diva2:1794582), is the submitted version, not the published one,
       and its address did not answer through the KB resolver. No copy of the published version with its licence
       statement could be read.
       Jonathan Grix and Donna Lee, "Soft Power, Sports Mega-Events and Emerging States: The Lure of the Politics of
       Attraction" (Global Society 27(4), 2013, DOI 10.1080/13600826.2013.827632): www.tandfonline.com refused this client
       (HTTP 403, the article page and its PDF), and so did the University of Birmingham's research portal (HTTP 403);
       Europe PMC has no copy; the University of Bradford's copy (hdl.handle.net/10454/7195) is the accepted manuscript
       ("Version: Accepted manuscript", read 19 December 2026), Kent's and Manchester Metropolitan's the submitted
       version, none of them the published version with its statement.
       Christian Bueger, "What is maritime security?" (Marine Policy 53, 2015, DOI 10.1016/j.marpol.2014.12.005):
       www.sciencedirect.com refused this client ("Client Request Error", HTTP 400), and Cardiff University's ORCA, whose
       copy is the publisher's PDF, answered with a verification page (HTTP 403), which was not got round; Elsevier's own
       full-text interface (api.elsevier.com) gives without a key only the record (it states CC BY 4.0, which is
       metadata), and no key is entered; Europe PMC has no copy, nor Bueger's own site (bueger.info, its publications
       page read 19 December 2026). */
  licensedPaper({
    slug: 'illiberal-turn-or-swerve',
    title: 'The Illiberal Turn or Swerve in Central Europe?',
    // The byline: Lenka Bustikova (the corresponding author; the byline and the page spell her name so, with no marks) of
    // Arizona State University and Petra Guasti of Goethe University Frankfurt. Wikidata has Q112342736 ("Lenka
    // Bustikova", born 1973) and Q95142141 ("Petra Guasti", born 1978), each with no description, no English Wikipedia
    // article and nothing the shelf's client reads that ties it to the byline, so neither is linked (read 19 December 2026).
    author: { name: 'Lenka Bustikova', qid: null },
    coauthors: [{ name: 'Petra Guasti' }],
    // The work: no Wikidata item for the article was found (wbsearchentities for its title, 19 December 2026).
    work: { qid: null, written: 2017, published: 2017 },
    // The span it studies, by its own words: "the immediate post-1989 period" (Introduction), "the polities of the V4
    // countries after 1989" (Illiberal Swerving and the EU), to "As of 2017" (Conclusion) and the elections of October and
    // November 2017.
    era: [1989, 2017],
    published: 2017,
    paper: {
      doi: '10.17645/pag.v5i4.1156', page: 'https://www.cogitatiopress.com/politicsandgovernance/article/view/1156', form: 'pdf', read: '2026-12-19',
      // The article page offers the paper as a PDF only (its "PDF (free download)" link).
      file: 'https://www.cogitatiopress.com/politicsandgovernance/article/download/1156/697',
      journal: 'Politics and Governance', volume: 5, issue: 4, pages: '166–176', pdfPages: 11,
      pdf: {
        drop: [/^Politics and Governance, 2017, Volume 5, Issue 4, Pages 166–176 \d+$/],
        start: 'Abstract',
        skip: [
          // the keywords, the issue the article is part of, and the licence line (the rights record carries it)
          { from: 'Keywords', to: 'tion 4.0 International License (CC BY).' },
          // the authors' short biographies: nothing about the authors beyond the byline is carried (the shelf's rule)
          { from: 'About the Authors', to: 'Post-Communist Studies and European Political Science.', line: 'The authors’ biographies, which the published paper prints here under “About the Authors”, are not reproduced: Vitruvian Manager records nothing about a living author beyond the byline. They are in the PDF on the publisher’s page, https://www.cogitatiopress.com/politicsandgovernance/article/view/1156.' },
        ],
        headings: {
          Abstract: 0, '1. Introduction': 2, '2. Illiberal Swerves and Turns': 2, '3. Illiberal Swerving and the EU': 2,
          '4. Illiberal Swerving and Refugee Crisis': 2, '5. Illiberal Swerving and the Global Economic Crisis': 2, '6. Conclusion': 2,
          Acknowledgments: 2, 'Conflict of Interests': 2, References: 2,
        },
        figures: [
          // Figure 1 is a picture: the text layer has its caption alone
          { page: 6, first: null, caption: 'Figure 1.', lines: 4 },
          { page: 7, first: '0.0%', caption: 'Figure 2.', lines: 2 },
        ],
        // the three conditions, a numbered list, each on a line
        items: [/^\d\) /],
        // words the text prints with a hyphen that a line's end splits: the radical-right parties, the populist anti-refugee
        // storm, and Communist and Post-Communist Studies (and Basta and Bustikova's "post-communist Czechoslovakia")
        hyphens: ['radical-right', 'anti-refugee', 'Post-Communist'],
        hanging: ['References'],
        // "Kukiz’15", the Polish movement, stands where note 15 is the next mark
        notMarks: ['Kukiz’15'],
        addresses: true,
      },
    },
    licence: {
      name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', page: 'https://www.cogitatiopress.com/politicsandgovernance/article/view/1156', read: '2026-12-19',
      statement: '© Lenka Bustikova, Petra Guasti. This is an open access article distributed under the terms of the Creative Commons Attribution 4.0 license (http://creativecommons.org/licenses/by/4.0), which permits any use, distribution, and reproduction of the work without further permission provided the original author(s) and source are credited.',
      also: 'The PDF as published states on its first page: “© 2017 by the authors; licensee Cogitatio (Lisbon, Portugal). This article is licensed under a Creative Commons Attribution 4.0 International License (CC BY).”',
    },
    copyright: '© 2017 by the authors; licensee Cogitatio (Lisbon, Portugal)',
    changesAlso: 'In this paper it also leaves out the authors’ biographies (“About the Authors”), saying so where they stood.',
    // No position: a comparative study of democratic decline in four states of Central Europe, which describes parties of
    // every kind and places no party or programme of its own on the line from left to right; the site's course does not
    // name it or its authors (fe/learning, searched 19 December 2026).
    positionNone: 'applies-none',
    // Tagging decisions (see the Prince's for the form), from the cast of 19 December 2026
    // (bibliotheca/data/cast/illiberal-turn-or-swerve.json, whose overrides give each reason).
    decisions: {
      // The book-only names the cast feeds: the leaders and parties by the paper's short names, the scholars of the
      // references by surname, and the courts, bodies and events as the paper names them.
      V4: 'Q244323', EU: 'Q458', Orbán: 'Q57641', Babiš: 'Q10819807', Fico: 'Q57606', Kaczyński: 'Q55917',
      Okamura: 'Q2223090', Zeman: 'Q29032', Kiska: 'Q12762303', Szydło: 'Q4877021',
      SMER: 'Q821929', 'Self-Defence': 'Q1128266', 'National-Radical Camp': 'Q1969244', 'Our Slovakia': 'Q2532168',
      'Constitutional Tribunal': 'Q1636999', 'Constitutional Court': 'Q923292',
      // Four parties by their initials or Slovak name, each where it stands once (the cast places each party by its
      // name and by these): the lake's LPR is the Luhansk People's Republic.
      'c02-p05: LPR': 'Q687574', 'c02-p05: SRP': 'Q1128266', 'c02-p13: ONR': 'Q1969244',
      'c02-p10: Ľudová strana Naše Slovensko': 'Q2532168',
      // Okamura's two parties and Kotleba, each named once, are below the cast's two mentions and are left; the party
      // names are left whole, so the lake's "direct democracy", the idea, does not tag them.
      'Dawn of Direct Democracy': null, 'Freedom and Direct Democracy': null,
      'World Governance Indicators': 'Q4163513', 'Bertelsmann Foundation': 'Q317555', OLAF: 'Q1138377',
      'United Nations High Commissioner for Refugees': 'Q132551', 'Day of Independence': 'Q1342323',
      'refugee crisis': 'Q20857240', 'Euro crisis': 'Q217197',
      Vachudova: 'Q133830248', 'Deegan-Krause': 'Q111649877', 'Grzymala-Busse': 'Q29834029', Mudde: 'Q2116277',
      Rupnik: 'Q3159941', Bermeo: 'Q20011411', Greskovits: 'Q112471654', Chambers: 'Q115005708', Czesnik: 'Q68125622',
      Dearden: 'Q108542711', Ginsburg: 'Q16199435', Gyárfášová: 'Q112367838', Huq: 'Q79969382', Innes: 'Q113145588',
      Jasiewicz: 'Q14629232', Kitschelt: 'Q5734806', Kopecky: 'Q63798888', Kopstein: 'Q55614998', Kriesi: 'Q41554439',
      Markowski: 'Q9302587', Schimmelfennig: 'Q108591', Sikk: 'Q135244180', Stockemer: 'Q42345737', Thelen: 'Q30069795',
      Toka: 'Q112475445',
      // The Constitutional Court of c02-p02 is Slovakia's (Mečiar's gambit "failed due to political opposition and the
      // Constitutional Court (2000)"), which the cast cannot place under a name it gives Hungary's court: left untagged.
      'c02-p02: Constitutional Court': null,
      // Václav Klaus Jr. (c02-p05), "the nationalist Eurosceptic" who "ran on the ballot of his father’s former party": the
      // son, not the lake's Václav Klaus, and named once, so left untagged. ODS is that party, the Civic Democratic Party
      // (the lake's ODS is a war's operation); the "mainstream Social Democrats" of the 2017 Czech elections are the
      // Czech Social Democratic Party.
      'c02-p05: Václav Klaus': null, ODS: 'Q828099', 'Social Democrats': 'Q341148',
      // The reference list's places of publication, as in Regimes of the World: Oxford and Cambridge are the towns,
      // Princeton is left; "Glasgow, UK" is the United Kingdom of today. The Oxford of "The Oxford handbook" is a title.
      Oxford: 'Q34217', Cambridge: 'Q350', Princeton: null, UK: 'Q145',
      'c09-p08: Oxford #1': null, 'c09-p27: Oxford #1': null,
      // Not names here: "Paper presented at …", "Swiss Political Science Review" and the "UCLA Law Review" (journals),
      // the "Manifesto of the White Heterosexual Man" (a title).
      Paper: null, paper: null, Swiss: null, UCLA: null, Man: null,
      // Titles standing alone (the Polish President of c01-p08, PM Fico): no names.
      President: null, PM: null,
      // Iyanatul Islam, the co-author of the references' Verick and Islam (2010), is not the religion.
      ...at('Islam', null, 'c05-p02', 'c09-p55'),
      // The wars, by their whole phrase (c04-p01, "refugees from the Yugoslav wars"): the lake writes Wars.
      'Yugoslav wars': 'Q242352',
    },
  }),
  licensedPaper({
    slug: 'global-nationalism-covid-19',
    title: 'Global Nationalism in Times of the COVID-19 Pandemic',
    // The byline: Florian Bieber alone. Wikidata Q1429596 (Florian Bieber, "Austrian political scientist", born 1973,
    // with an English Wikipedia article of that name) is plainly his: the paper cites his own Debating Nationalism (2020)
    // and thanks the University of Graz (read 19 December 2026). Nothing beyond the byline is recorded.
    author: { name: 'Florian Bieber', qid: 'Q1429596' },
    // The work: Wikidata Q95624604 (the article, "published on 27 April 2020", its first publication online), read 19
    // December 2026; the issue that carries it is of January 2022.
    work: { qid: 'Q95624604', written: 2020, published: 2020 },
    // The span it studies, by its own words: nationalism's recent trajectory, since the far right "has entered the
    // political mainstream after 2001" (Recent Trajectory of Nationalism, after Mudde), to the pandemic's first weeks, the
    // reports of "March 19–April 1, 2020" (Disease, Nationalism, and Bias).
    era: [2001, 2020],
    published: 2020,
    paper: {
      doi: '10.1017/nps.2020.35', page: 'https://www.cambridge.org/core/journals/nationalities-papers/article/global-nationalism-in-times-of-the-covid19-pandemic/3A7F44AFDD6AC117AE05160F95738ED4',
      form: 'cambridge-html', read: '2026-12-19',
      // Cambridge Core's article page gives the whole text as HTML (its JATS): the abstract, the opening section, the two
      // sections with their subsections, the financial support and disclosure, five notes and the references. The issue
      // is Volume 50, Issue 1 (the Special Issue on Pandemic Nationalism), January 2022, pp. 13–25: thirteen pages.
      journal: 'Nationalities Papers', volume: 50, issue: 1, pages: '13–25', pdfPages: 13,
      // The paper prints its opening section, after its epigraph, with no heading; the reader's table of contents needs a
      // title for it, and VM's is the plain one (the page's own contents list begins with the next section).
      opening: 'Introduction',
    },
    licence: {
      name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', read: '2026-12-19',
      page: 'https://www.cambridge.org/core/journals/nationalities-papers/article/global-nationalism-in-times-of-the-covid19-pandemic/3A7F44AFDD6AC117AE05160F95738ED4',
      statement: 'This is an Open Access article, distributed under the terms of the Creative Commons Attribution licence (http://creativecommons.org/licenses/by/4.0/), which permits unrestricted re-use, distribution, and reproduction in any medium, provided the original work is properly cited.',
      also: 'The article page gives its copyright beside the licence: “Copyright © The Author(s), 2020. Published by Cambridge University Press.” Europe PMC and PubMed Central carry the same text under the same licence (PMC7242772).',
    },
    copyright: '© The Author(s), 2020. Published by Cambridge University Press',
    // The epigraph, "We are all nationalists now.", is Nigel Farage's (the references' Farage 2020): five words, kept as
    // the paper prints them, with its credit, as a short quotation in a work under review; the leave-out rule is for a
    // figure, a table or a long quotation credited to someone else (decision of 19 December 2026).
    // No position: a survey of how the pandemic bears on nationalism around the world, which places no party or programme
    // of its own on the line from left to right; the site's course does not name it or its author (fe/learning, searched
    // 19 December 2026).
    positionNone: 'applies-none',
    decisions: {
      // The book's own names that Wikidata does not give its item (the cast's local overrides, given back here), and the
      // paper's EU throughout (the European Union, which the lake has; as on Bustikova and Guasti's paper).
      EU: 'Q458', Trump: 'Q22686', Bieber: 'Q1429596', 'New York Times': 'Q9684', 'High Commissioner on National Minorities': 'Q2472167',
      // Other forms of the cast's names: the HCNM of the citations, the FRA's and the two offices' whole names (which
      // keep "Human Rights", "UN" and "European Union" inside them from being tagged alone), the film's German title.
      HCNM: 'Q2472167', 'Fundamental Rights Agency': 'Q48790', 'Office for Democratic Institutions and Human Rights': 'Q2992941',
      'Office of the United Nations High Commissioner for Human Rights': 'Q656812', 'Der Ewige Jude': 'Q165642', 'Ewige Jude': 'Q165642',
      'Alternative for Germany': 'Q6721203', // the party by its whole name (c02-p19, c02-p27): the lake wrote Germany
      // At one place each: the initials, the British spelling and the surname of names the cast places by their whole form.
      'c02-p12: Pew Research Centre': 'Q1635722', 'c02-p27: FPÖ': 'Q131692', 'c06-p22: Farage': 'Q318471', 'c06-p19: Erlanger': 'Q3499215',
      'c06-p60: Spinney': 'Q30152437',
      // Scholars and writers cited by surname (the cast's local overrides), and the full names the text gives two of them.
      Krastev: 'Q2340462', 'Ivan Krastev': 'Q2340462', Rachman: 'Q5559654', 'Gideon Rachman': 'Q5559654', Harari: 'Q2484404',
      Snyder: 'Q747312', Sunstein: 'Q956164', Vermeule: 'Q4685407', 'Malešević': 'Q7524414', Horowitz: 'Q4144804', Eberhardt: 'Q18098124',
      Nagle: 'Q50591750', Capoccia: 'Q5563799', Kelemen: 'Q104865410', Bonikowski: 'Q96125582', Ozkirimli: 'Q6048963', Dzankic: 'Q100324360',
      Rantanen: 'Q112843159', Speit: 'Q500735', Tisdall: 'Q7519902', Strittmatter: 'Q1721347', Daragahi: 'Q4946933', Bartholomew: 'Q50365765',
      Jeung: 'Q107294825', Koch: 'Q1515600',
      // The lake's own entries under the paper's forms: Cas Mudde (Mudde 2019, 2020) and Stephen M. Walt (c03-p01).
      Mudde: 'Q2116277', Walt: 'Q535356', 'Stephen M. Walt': 'Q535356',
      // Regions, parties, a revolution and two crises by their whole phrase (the lake keeps them for other books).
      'North America': 'Q49', 'Latin America': 'Q12585', 'Central Europe': 'Q27509', // the lake wrote North alone as Northern Ireland
      Republicans: 'Q29468', Democrats: 'Q29552', // the US parties’ supporters (c02-p12): the lake picked a French party
      'Fratelli d’Italia': 'Q1757843', // Brothers of Italy (c02-p19)
      'Russian revolution': 'Q8729', // “the end of World War I, the Russian revolution, and the breakup of major empires” (c02-p02)
      // The two crises by the paper's phrases (the cast's overrides): the European sovereign-debt
      // crisis, “the Eurozone crisis between 2010–2012” (c02-p36), and the European migrant crisis, “the so-called
      // migration crisis” of 2015–2016 (c02-p10, c02-p13, c02-p38).
      'Eurozone crisis': 'Q217197', 'migration crisis': 'Q20857240',
      'German Federal Republic': 'Q183', // “the current German Federal Republic” (c02-p45): the lake wrote Republic alone
      // Ideas the Master Index has, in the paper's words (the lake keeps these forms for other books).
      'far right': 'Q204481', 'nation-state': 'Q179671', citizenship: 'Q42138', naturalization: 'Q841440',
      // Not these: other people of the same surname (Steven P. Wallace, Rita Chin, Lili Bayer, a Johnson of the Financial
      // Times; the given names Rita, Maria, Matthew), the newspapers and publishers of the references, and the European
      // New Right (Sharpe 2017; the lake's New Right is an Israeli party).
      Wallace: null, Chin: null, Bayer: null, 'c06-p35: Johnson': null, Rita: null, Maria: null, Matthew: null,
      'Washington Post': null, 'LA Times': null, Bloomsbury: null, 'European New Right': null,
      // Places of publication, as on the other papers: Oxford and Cambridge the cities, Princeton left; the presses and a
      // journal named for a university left whole.
      Oxford: 'Q34217', Cambridge: 'Q350', Princeton: null, 'Oxford University Press': null, 'Cambridge University Press': null,
      'Princeton University Press': null, 'University of California Press': null, 'Cambridge Review of International Affairs': null,
    },
  }),

  /* ---------- Augmented Papers, step 8e (19 December 2026): the papers known only through OpenAlex, second batch ----------
     Items 11, 18, 15 and 16 of VM-BIBLIOTHECA-CONTENT-SUGGESTIONS.md, E1, in that order; each licence read as in the
     first batch, on the publisher's page or, where the publisher refused this client, on an open copy of the published
     version that carries the statement itself. */
  licensedPaper({
    slug: 'renewable-energy-and-geopolitics',
    title: 'Renewable energy and geopolitics: A review',
    // The byline: Roman Vakulchuk (the corresponding author) and Indra Overland, of the Norwegian Institute of
    // International Affairs (NUPI), and Daniel Scholten, of Delft University of Technology; the byline spells Overland so.
    // Wikidata Q6026842 ("Indra Øverland", "Norwegian political scientist", with "Indra Overland" among its names and an
    // English Wikipedia article) is plainly his: the paper is NUPI's and cites his own work on the geopolitics of
    // renewable energy (Overland [3], [19], Overland et al. [101]). Q136568358 ("Roman Vakulchuk") and Q133265809
    // ("Daniel Scholten") have no description and nothing the shelf's client reads that ties them to the byline (and
    // Q1162595, "Daniel Scholten", is a German writer), so neither is linked (read 19 December 2026).
    author: { name: 'Roman Vakulchuk', qid: null },
    coauthors: [{ name: 'Indra Overland', qid: 'Q6026842' }, { name: 'Daniel Scholten' }],
    // The work: Wikidata Q126398066 ("Renewable energy and geopolitics: A review", scholarly article, published April
    // 2020), read 19 December 2026. The volume is of April 2020; the PDF gives "Available online 7 January 2020".
    work: { qid: 'Q126398066', written: 2019, published: 2020 },
    // The span it studies, by its own words: "literature from the period 1950–2019" (Introduction), the energy
    // geopolitics literature "From the late 1950s onwards" (Origin of the literature) to the Global Commission's
    // findings "published in 2019" (Resurgence of the topic).
    era: [1950, 2019],
    published: 2020,
    paper: {
      doi: '10.1016/j.rser.2019.109547', page: 'https://www.sciencedirect.com/science/article/pii/S1364032119307555', form: 'pdf', read: '2026-12-19',
      // The publisher's page (www.sciencedirect.com, to which the DOI leads through linkinghub.elsevier.com) sent this
      // client to Elsevier's sign-in service (id.elsevier.com), which was not followed (19 December 2026). The published
      // PDF, as the publisher set it (its masthead, page numbers 1 to 12 and licence line), is in NUPI's open archive,
      // Brage NUPI, now in Nasjonalt vitenarkiv (handle 11250/2651947), whose record gives the file as the publisher's
      // version under CC BY 4.0; the file is fetched through the archive's file service, which answers with its
      // address (paper.mjs, fetchPaper).
      copy: { name: 'the Norwegian Institute of International Affairs’ open archive (Brage NUPI, in Nasjonalt vitenarkiv)', page: 'https://hdl.handle.net/11250/2651947', read: '2026-12-19' },
      file: 'https://api.nva.unit.no/publication/0198cc65b6bc-f510c920-e3b0-4a97-b3e3-6d9219cd244a/filelink/3177bfc3-ff6f-44ae-be11-e4d8a002e479',
      journal: 'Renewable and Sustainable Energy Reviews', volume: 122, article: '109547', pdfPages: 12,
      pdf: {
        // The running heads and feet and the page numbers; the first page's foot (the corresponding author's line and
        // the e-mail line, which no rule writes out, the journal's masthead, the DOI and the dates). The masthead, the
        // licence line, the byline, the addresses and the keywords stand before the abstract and go with it (start).
        drop: [/^Renewable and Sustainable Energy Reviews 122 \(2020\) 109547$/, /^(?:[2-9]|1[0-2])$/, /^R\. Vakulchuk et al\.$/,
          /^\* Corresponding author\.$/, /^E-mail address:/, /^Contents lists available at ScienceDirect$/, /^Renewable and Sustainable Energy Reviews$/,
          /^journal homepage: /, /^https:\/\/doi\.org\/10\.1016\/j\.rser\.2019\.109547$/, /^Received 8 June 2019; /],
        start: 'A B S T R A C T',
        // TeX's accents and degree sign, which the text layer gives as U+FFFD or "€" before the line that holds their
        // letter: the PDF's font (TeX_CM_Roman) shows the acute (code 0x13) on every one but one, the grave (0x12) of
        // "Libèrent" (the sixteenth on page 11, the last), and the diaeresis (0x7F) four times on page 10; the degree
        // is TeX's maths circle (TeX_CM_Maths_Symbols, 0x0E) after "1.5" (read in the PDF's own streams, 19 December
        // 2026). Table 2's note mark "a" and its note, set as the reader sets a note's mark.
        glyphs: [
          { find: '1.5 �C', to: '1.5 °C' }, { find: 'Lib�\nerent', to: 'Libèrent' },
          { find: /�\n?([A-Za-z])/g, to: '$1́' }, { find: /€\n?([A-Za-z])/g, to: '$1̈' },
          { find: 'Opinions vary greatlya', to: 'Opinions vary greatly[a]' }, { find: /^a See the discussion/m, to: '[a] See the discussion' },
        ],
        skip: [
          // two block quotations credited to others, each where it stood
          { from: 'Current US energy systems (fuels and electricity) are highly vulner­', to: 'resources (p. 2).', block: true,
            line: 'The quotation that stands here in the published paper is not reproduced: it is credited to the California Academy of Sciences [58]. It is in the published PDF, https://hdl.handle.net/11250/2651947.' },
          { from: '… facilitate new oligopolies, and a higher market concentration', to: 'Southeast Asia (and Latin America) (p. 4).', block: true,
            line: 'The quotation that stands here in the published paper is not reproduced: it is credited to Goldthau and Westphal [151]. It is in the published PDF, https://hdl.handle.net/11250/2651947.' },
          // three tables credited to others: Table 3's three columns to the works it compares, Table 4 to Heinonen et
          // al., Table 5's data to the IISD and IRENA (decision of 19 December 2026: the tables the authors credit to no
          // one, 1 and 2, and the list of abbreviations are kept)
          { from: 'Table 3', to: '� Yemen (156)',
            line: 'Table 3 of the published paper, “Typologies of winners and losers”, is not reproduced: its three columns are credited to Sweijs et al. [70], Smith Stegen [99] and Overland et al. [101]. It is in the published PDF, https://hdl.handle.net/11250/2651947.' },
          { from: 'Table 4', to: 'Source: Heinonen et al. [152].',
            line: 'Table 4 of the published paper, “Four transformative scenarios with possible fossil fuel industry backlashes”, is not reproduced: it is credited to Heinonen et al. [152]. It is in the published PDF, https://hdl.handle.net/11250/2651947.' },
          { from: 'Table 5', to: 'Source of data: IISD [180], IRENA [76].',
            line: 'Table 5 of the published paper, “Critical materials for clean-energy technologies”, is not reproduced: its data are credited to the IISD [180] and IRENA [76]. It is in the published PDF, https://hdl.handle.net/11250/2651947.' },
        ],
        headings: {
          'A B S T R A C T': 0, '1. Introduction': 2, '2. History of the field': 2, '2.1. Defining the field': 3,
          '2.2. Origin of the literature': 3, '2.3. Resurgence of the topic': 3, '3. Core themes': 2,
          '3.1. More conflict or more peace?': 3, '3.2. Geopolitical winners and losers': 3, '3.3. Impact on relations between states': 3,
          '3.4. Critical materials': 3, '3.5. Cybersecurity': 3, '4. Discussion': 2, '5. Conclusions': 2, Acknowledgements: 2, References: 2,
        },
        // the list of abbreviations and Table 1 stand in the left and right columns of page 2 beside the text; Table 2
        // spans page 3
        tables: [
          { page: 2, caption: 'List of abbreviations', last: 'VUCA Volatility, uncertainty, complexity, ambiguity', cols: [0, 79] },
          { page: 2, caption: 'Table 1', lines: 2, last: 'Scopus 100 38', cols: [79] },
          { page: 3, caption: 'Table 2', lines: 2, last: 'Key market aspects Demand and supply, exports and imports Storage, intermittency, infrastructure management', after: 1 },
        ],
        hanging: ['References'], entries: /^\[\d+\] /,
        softHyphens: true, notes: false, addresses: true,
      },
    },
    licence: {
      name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', page: 'https://hdl.handle.net/11250/2651947', read: '2026-12-19',
      statement: '1364-0321/© 2019 The Authors. Published by Elsevier Ltd. This is an open access article under the CC BY license (http://creativecommons.org/licenses/by/4.0/).',
      also: 'The archive’s record of the file (Nasjonalt vitenarkiv, read the same day) gives it as the publisher’s version (“PublishedVersion”) under https://creativecommons.org/licenses/by/4.0. The publisher’s own page sent this client to a sign-in service, which was not followed.',
    },
    copyright: '© 2019 The Authors. Published by Elsevier Ltd',
    changesAlso: 'In this paper it also leaves out Tables 3, 4 and 5, which the paper credits to others, saying so where each stood.',
    // No position: a review of the literature on the geopolitics of renewable energy, which places no party or
    // programme on the line from left to right; the site's course does not name it or its authors (fe/learning,
    // searched 19 December 2026).
    positionNone: 'applies-none',
    decisions: {
      // The book's own names that Wikidata does not give its item (the cast's local overrides, given back here): the
      // scholars and writers the paper cites by surname and, in the references, by surname and initial.
      Overland: 'Q6026842', 'Overland I': 'Q6026842', Dalby: 'Q7518566', 'Dalby S': 'Q7518566', Criekemans: 'Q103843213',
      'Criekemans D': 'Q103843213', Westphal: 'Q113716553', 'Westphal K': 'Q113716553', 'O’Sullivan': 'Q6809043', 'O’Sullivan M': 'Q6809043',
      Rothkopf: 'Q1176391', Bazilian: 'Q67207802', 'Bazilian M': 'Q67207802', Sovacool: 'Q3301372', 'Sovacool B': 'Q3301372',
      Goldthau: 'Q100997932', 'Goldthau A': 'Q100997932', 'Ó Tuathail': 'Q5550178', 'Ó Tuathail G': 'Q5550178', 'Van de Graaf': 'Q55232875',
      Yergin: 'Q714148', 'Yergin D': 'Q714148', Agnew: 'Q938959', Dodds: 'Q94917', 'Dodds K': 'Q94917', Gawel: 'Q1353915', 'Klare M': 'Q6831919',
      Lovins: 'Q474194', Pitron: 'Q63301813',
      // The paper's EU throughout (the European Union, which the lake has; as on the other papers).
      EU: 'Q458',
      // The cast's two placed names, by their whole phrase: the Desertec plan, and the foundation, whose name holds
      // Konrad Adenauer's.
      Desertec: 'Q602632', 'Konrad Adenauer Stiftung': 'Q324555',
      // Regions and bodies by their whole phrase (the lake wrote North alone as Northern Ireland, and Sustainable
      // Development and European Union inside the bodies' names).
      'Middle East and North Africa': 'Q984212', 'North Africa': 'Q27381', 'International Institute for Sustainable Development': 'Q1666648',
      'European Union Institute for Security Studies': 'Q289256',
      // Places of publication as on the other papers: Oxford the city, Washington, DC the capital; the MIT Press's
      // Cambridge is Cambridge, Massachusetts (c07-p36), which the lake does not have, and Princeton and the
      // university presses are left; the Hague Centre for Strategic Studies, a publisher of the references, is left
      // whole (no item of it read), so its Centre and Strategic Studies are not tagged.
      Oxford: 'Q34217', 'Oxford University Press': null, Washington: 'Q61', DC: null, Cambridge: null, Princeton: null,
      'Princeton University Press': null, 'The Hague Centre for Strategic Studies': null,
      // Wrong same-name picks: authors of the references whose surnames the lake gives to others (Smith of Smith Stegen
      // [99] and Smith A [38], Raman [79], Walker [111], Salman [145], Johnson [194], Koch [143], Ireland [46]); the
      // North of “the North and the South” (c03-p11); initials of a magazine (FP, Foreign Policy), of authors (JA, TI)
      // and a publisher (Zed Books); the databases Google Scholar and ISI Web of Science (c01-p04, Table 1); a member of
      // the Global Commission named once (Maria van der Hoeven, c02-p22: not the hurricane); the word "paper"; and
      // Rifkin's "Third Industrial Revolution" (c03-p39, the references), not the Industrial Revolution.
      Smith: null, Raman: null, Walker: null, Salman: null, Johnson: null, Koch: null, Ireland: null, North: null,
      FP: null, JA: null, TI: null, Zed: null, 'Google Scholar': null, ISI: null, Web: null, 'Maria van der Hoeven': null, paper: null,
      'Third Industrial Revolution': null, 'third Industrial Revolution': null,
    },
  }),
  licensedPaper({
    slug: 'theory-of-migration',
    title: 'A theory of migration: the aspirations-capabilities framework',
    // The byline: Hein de Haas alone, of the University of Amsterdam. Wikidata Q65071278 ("Hein de Haas", "social
    // geographer from the Netherlands (*1969)", with an English Wikipedia article of that name) is plainly his: the paper
    // cites his own work on migration theory throughout (de Haas 2010a, 2011, 2014 …) and thanks the MADE project of the
    // European Research Council it was written under (read 19 December 2026). Nothing beyond the byline is recorded.
    author: { name: 'Hein de Haas', qid: 'Q65071278' },
    // The work: Wikidata Q139729634 (the article, "published 24 February 2021"), read 19 December 2026. It was received
    // on 11 May 2020 and accepted on 27 October 2020 (the published PDF).
    work: { qid: 'Q139729634', written: 2020, published: 2021 },
    // The span it studies, by its own words: the theories that have emerged "Since the late-nineteenth century" (Paradigmatic
    // classification of migration theories), from Ravenstein's laws of migration (Ravenstein 1885), to the time of writing
    // (its latest references, 2020).
    era: [1885, 2020],
    published: 2021,
    paper: {
      doi: '10.1186/s40878-020-00210-4', page: 'https://link.springer.com/article/10.1186/s40878-020-00210-4', form: 'pdf', read: '2026-12-19',
      // The publisher's page (Springer Nature Link, to which the DOI and the journal's own site lead) sent this client
      // through Springer's sign-in service (idp.springer.com) to a "Client Challenge" page that asks for JavaScript, which
      // was not answered; its PDF went the same way, and PubMed Central's copy of the PDF (PMC7902564) asks for a
      // proof-of-work check, not answered either (19 December 2026). PubMed Central's HTML of the article holds the text
      // but sets the references in its own style, not the paper's. The published PDF, as the publisher set it (its 35
      // pages, "Page 1 of 35" to "Page 35 of 35", and its licence line), is in the University of Amsterdam's repository,
      // UvA-DARE, whose record gives it as the "Final published version" under CC BY; the repository puts a cover page
      // of its own before it (the file's page 1, which goes with the text before the abstract).
      file: 'https://pure.uva.nl/ws/files/68703166/s40878_020_00210_4.pdf',
      copy: { name: 'the University of Amsterdam’s repository, UvA-DARE', page: 'https://hdl.handle.net/11245.1/c0f9d39e-f48d-4324-900d-6c0d02d265c2', read: '2026-12-19' },
      journal: 'Comparative Migration Studies', volume: 9, article: '8', pdfPages: 35,
      pdf: {
        // The running heads (the journal, the volume and the page, "de Haas Comparative Migration Studies (2021) 9:8
        // Page 2 of 35"; the first page's, with the DOI) and the dates after the back matter. The masthead, the title,
        // the byline and the author's address (the corresponding author's line, which no rule writes out) stand before
        // the abstract and go with it (start).
        drop: [/^de Haas Comparative Migration Studies \(2021\) 9:8(?: Page \d+ of 35)?$/, /^https:\/\/doi\.org\/10\.1186\/s40878-020-00210-4$/,
          /^Received: 11 May 2020 Accepted: 27 October 2020$/],
        start: 'Abstract',
        // The bullet of the paper's four lists, which the text layer gives as U+000F; Table 1's note marks "a", "b" and
        // "c" and its notes, set as the reader sets a note's mark
        glyphs: [
          { find: '\u000F', to: '•' },
          { find: 'Involuntary immobilitya', to: 'Involuntary immobility[a]' }, { find: 'Acquiescent immobilityb', to: 'Acquiescent immobility[b]' },
          { find: '‘soft deportation’)c', to: '‘soft deportation’)[c]' },
          { find: 'a(Carling 2002); b Schewel (2015, 2020); c See Boersema et al. (2014)', to: '[a] (Carling 2002); [b] Schewel (2015, 2020); [c] See Boersema et al. (2014)' },
        ],
        skip: [
          // the keywords, as on the papers before; the licence line at the first page's foot, which the rights record
          // carries; the Publisher's Note after the references, the publisher's own words
          { from: 'Keywords: Migration, Migration theory, Social theory, Development, Social', to: 'transformation' },
          { from: '© The Author(s). 2021 Open Access This article is licensed under a Creative Commons Attribution 4.0 International License, which', to: 'copy of this licence, visit http://creativecommons.org/licenses/by/4.0/.' },
          { from: 'Publisher’s Note', to: 'Springer Nature remains neutral with regard to jurisdictional claims in published maps and institutional affiliations.' },
          // the one block quotation, Massey and his colleagues' (Massey et al. 1993, p. 432), in Theoretical exclusivism
          // versus conceptual eclecticism
          { from: 'A full understanding of contemporary migration processes will not be achieved by', to: 'that incorporates a variety of perspectives, levels and assumptions.', block: true,
            line: 'The quotation that stands here in the published paper is not reproduced: it is credited to Massey et al. (1993, p. 432). It is in the published PDF, https://hdl.handle.net/11245.1/c0f9d39e-f48d-4324-900d-6c0d02d265c2.' },
        ],
        // every heading at one level, as the paper sets them; the back matter each a piece of its own
        headings: {
          Abstract: 0, Introduction: 2, 'Migration theory: what is the problem?': 2, 'The ‘migration is too complex’ fallacy': 2,
          'Paradigmatic classification of migration theories': 2, 'Limitations of functionalist and historical-structural theories': 2,
          'Towards a more meaningful understanding of migratory agency': 2, 'Theoretical exclusivism versus conceptual eclecticism': 2,
          'Migration as an intrinsic part of broader social change': 2, 'Conceptualising structure and agency in migration processes': 2,
          'Migration as a function of capabilities and aspirations': 2, 'The vital intrinsic dimension of migration aspirations': 2,
          'Migration as freedom': 2, 'Redefining human mobility': 2, 'Positive and negative liberty as manifestations of structural conditions': 2,
          'The structural formation of migration aspirations and capabilities': 2, 'Towards new migration categories': 2, Conclusion: 2,
          Acknowledgments: 2, 'Author’s contributions': 2, Funding: 2, 'Availability of data and materials': 2, 'Competing interests': 2, References: 2,
        },
        // the paper's own two figures (their captions kept) and two tables (Table 1's notes after it); Table 2 stands
        // where the PDF sets it, at the head of page 27 before the section that cites it
        figures: [
          { page: 14, first: null, caption: 'Fig. 1 Migration as an intrinsic part of broader social change' },
          { page: 26, first: null, caption: 'Fig. 2 Expanded aspirations–capabilities framework for conceptualising migratory agency' },
        ],
        tables: [
          { page: 23, caption: 'Table 1 Aspirations–capabilities-derived individual mobility types', last: '(e.g. refugees, ‘soft deportation’)[c]', after: 1 },
          { page: 28, caption: 'Table 2 Theoretical migration categories based on positive and negative liberty types', last: 'transition)', modeLast: 'labour-market; mobility transition)' },
        ],
        // each bulleted item a paragraph; the paragraph Fig. 1 interrupts at page 13's foot goes on at page 14's head;
        // the compounds the line's end splits (each read with its hyphen in PubMed Central's text of the article)
        bullets: /^• /, runOn: ['between 1850 and 1914 (Hatton and Williamson 1998), also seem to confirm the transi-'],
        hyphens: ['medium-term', 'theory-making', 'social-science', 'higher-skilled', 'income-focused', 'life-threatening', 'rural-agrarian',
          // "historial-structural" as the paper prints it once (c09), split by the line's end
          'historial-structural'],
        spacedDashes: true,
        hanging: ['References'], notes: 'tight', addresses: true,
      },
    },
    licence: {
      name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', read: '2026-12-19',
      page: 'https://hdl.handle.net/11245.1/c0f9d39e-f48d-4324-900d-6c0d02d265c2',
      statement: 'Open Access This article is licensed under a Creative Commons Attribution 4.0 International License, which permits use, sharing, adaptation, distribution and reproduction in any medium or format, as long as you give appropriate credit to the original author(s) and the source, provide a link to the Creative Commons licence, and indicate if changes were made.',
      also: 'It goes on: the images or other third party material in the article are included in its Creative Commons licence unless a credit line to the material says otherwise (the paper’s two figures and two tables carry none). UvA-DARE’s record gives the file as the final published version under CC BY, and PubMed Central’s page for the article (PMC7902564, read the same day) gives the same statement; the publisher’s own page refused this client.',
    },
    copyright: '© The Author(s). 2021',
    // No position: a theory of migration, which places no party or programme on the line from left to right; the site's
    // course does not name it or its author (fe/learning, searched 19 December 2026).
    positionNone: 'applies-none',
    decisions: {
      // The book's own names that Wikidata does not give its item (the cast's local overrides, given back here): the
      // scholars the paper cites by surname, the author's own "de Haas" (and "De Haas", as some references print it)
      // by its whole phrase.
      Haas: 'Q65071278', 'de Haas': 'Q65071278', 'De Haas': 'Q65071278', Massey: 'Q1252392', Sen: 'Q132489', Berlin: 'Q205162',
      Carling: 'Q6321458', Stark: 'Q30069166', Kuhn: 'Q184980', Mabogunje: 'Q20675582', Piore: 'Q6831489', Todaro: 'Q6834908',
      Appadurai: 'Q560986', Hatton: 'Q30069205', Williamson: 'Q6175994', Zelinsky: 'Q4190499', Castles: 'Q95274725', Clemens: 'Q1927167',
      Wallerstein: 'Q494287', Wimmer: 'Q100913229', Emirbayer: 'Q17385883', Faist: 'Q2423787', Hirschman: 'Q215949', Myrdal: 'Q152452',
      Portes: 'Q4714631', Ravenstein: 'Q64757', Sassen: 'Q239419', Urry: 'Q1701990', Vertovec: 'Q50825611',
      // Places of publication as on the other papers: New York the city (not the state), Oxford the city, Washington, DC
      // the capital, Cambridge (Cambridge University Press's) the English city; the university presses and the
      // universities of the references are left whole, so the cities inside their names are not tagged.
      'New York': 'Q60', Oxford: 'Q34217', 'Oxford University Press': null, Washington: 'Q61', DC: null, Cambridge: 'Q350',
      'Cambridge University Press': null, 'Princeton University Press': null, 'University of Amsterdam': null, 'Unversiteit van Amsterdam': null,
      Princeton: null, Rome: 'Q220', Essex: null, 'Stanford University Press': null, 'University of Chicago Press': null,
      'University College London Press': null,
      // England today, not the old kingdom (undocumented migrants in England, Bloch et al. 2011: c11-p05, the
      // references); North America by its whole phrase, and the North of "South-North" migration (c05-p13) left.
      England: 'Q21', 'North America': 'Q49', North: null,
      // Wrong same-name picks: the word "paper"; Robin Cohen of the references (Cohen 1997, Global diasporas; 2007),
      // not Stanley Cohen; María Villares-Varela, whom the Acknowledgments thank, not the hurricane; "African migrants"
      // (c11-p05), not a king; "Centre" of the references' bodies.
      paper: null, Paper: null, Cohen: null, 'María': null, African: null, Centre: null,
      // Ideas the Master Index has, by the paper's own spelling: globalisation, urbanisation, the industrial revolution
      // (c08-p03) and world systems theory (Wallerstein's, c04-p02).
      globalisation: 'Q7181', urbanisation: 'Q161078', 'industrial revolution': 'Q2269', 'world systems theory': 'Q1061896',
    },
  }),
  licensedPaper({
    slug: 'contact-hypothesis-re-evaluated',
    // The title as the publisher's page and PDF print it (VM's list of suggestions gives it as "The Contact Hypothesis
    // Revisited"; the DOI is the same).
    title: 'The contact hypothesis re-evaluated',
    // The byline: Elizabeth Levy Paluck (Princeton University), Seth A. Green (Code Ocean, the corresponding author) and
    // Donald P. Green (Columbia University). Wikidata Q54861491 ("Betsy Levy Paluck", "Psychologist", with "Elizabeth
    // Levy Paluck" among its names and an English Wikipedia article) is plainly hers: the byline's name and her
    // department of psychology; Q92492919 ("Elizabeth Levy Paluck", "researcher" with an ORCID) is a second item with
    // nothing the shelf's client reads beyond the name, not linked. Q17385991 ("Donald Green", "American political
    // scientist", with "Donald P. Green" among its names and an English Wikipedia article) is plainly his: the byline's
    // name and Columbia's department of political science. Wikidata has no item for Seth A. Green (searched 19 December
    // 2026). Nothing beyond the byline is recorded.
    author: { name: 'Elizabeth Levy Paluck', qid: 'Q54861491' },
    coauthors: [{ name: 'Seth A. Green' }, { name: 'Donald P. Green', qid: 'Q17385991' }],
    // The work: Wikidata Q129561144 ("The contact hypothesis re-evaluated", scholarly article, published 10 July 2018),
    // read 19 December 2026. Submitted 23 February 2018 and accepted 28 February 2018 (the PDF); published online on 10
    // July 2018 (the page), in the issue of November 2019. The year is the first publication's, online, as on Bieber's
    // paper (decision of 19 December 2026).
    work: { qid: 'Q129561144', written: 2018, published: 2018 },
    // The span it studies, by its own words: the contact literature, Pettigrew and Tropp's studies "dating from the 1940s
    // through the year 2000", and the experiments the paper adds, "published (or available as working papers) by July
    // 2016" (The canonical meta-analytic result …; Assembling studies for meta-analysis).
    era: [1940, 2016],
    published: 2018,
    paper: {
      doi: '10.1017/bpp.2018.25', page: 'https://www.cambridge.org/core/journals/behavioural-public-policy/article/contact-hypothesis-reevaluated/142C913E7FA9E121277B29E994124EC5',
      form: 'cambridge-html', read: '2026-12-19',
      // Cambridge Core's article page gives the whole text as HTML (its JATS): the abstract, the sections with their
      // subsections, the acknowledgements, the supplementary material's line, eleven footnotes and the references; its
      // two figures are pictures with their captions. Its three tables are pictures only, and its reference list is set
      // in the page's own style, not the paper's ("Clunies-Ross, G. and O’Meara, K." where the paper prints
      // "Clunies-Ross, G. and K. O’Meara"): both are read from the publisher's PDF (paper.fromPdf), whose text layer runs
      // the words of some lines together ("moststrategyfor…"), so the rest of the text is the page's; the page's list
      // decides only the hyphens of words the PDF's lines split. Its two formulas are the page's TeX on one line each
      // (texLine). The issue is Volume 3, Issue 2 (November 2019), pp. 129–158: thirty pages.
      // The first page's two notes on the byline, the corresponding author's address and the replication code's place
      // (Code Ocean), are the masthead's, as the addresses are: left out (decision of 19 December 2026).
      journal: 'Behavioural Public Policy', volume: 3, issue: 2, pages: '129–158', pdfPages: 30,
      // The four quotations the paper sets apart, each credited to another (the page and the paper's citation before
      // it): Allport's (1954, p. 281), Pettigrew and Tropp's two (2006, p. 766 and p. 762) and Amir's (1969, p. 337).
      // The shorter quotations within the paragraphs are the paper's own way of citing, and stay.
      leaveOut: [
        { find: /^may be reduced by equal status contact between majority and minority groups/, credit: 'Allport (1954, p. 281)' },
        { find: /^Indeed, the generalization of contact’s effects appears to be far broader/, credit: 'Pettigrew and Tropp (2006, p. 766)' },
        { find: /^originally developed to address racial and ethnic prejudices/, credit: 'Pettigrew and Tropp (2006, p. 762)' },
        { find: /^if most studies have appeared to prove that contact between ethnic groups reduces prejudice/, credit: 'Amir (1969, p. 337)' },
      ],
      fromPdf: {
        file: 'https://www.cambridge.org/core/services/aop-cambridge-core/content/view/142C913E7FA9E121277B29E994124EC5/S2398063X18000258a.pdf/div-class-title-the-contact-hypothesis-re-evaluated-div.pdf',
        // the list from the PDF's page 27 (the journal's 155) to its end, without the running heads and feet
        references: { page: 27, drop: [/^\d+ E L I Z A B E T H L E V Y P A L U C K E T A L \.$/, /^The contact hypothesis re-evaluated \d+$/, /^https:\/\/doi\.org\/10\.1017\/bpp\.2018\.25 Published online by Cambridge University Press$/] },
        // the PDF's pages 10, 16 and 21 (the journal's 138, 144 and 149)
        tables: {
          tab01: { page: 10, caption: 'Table 1.', last: 'Age (n=1) 1 0 0 0' },
          tab02: { page: 16, caption: 'Table 2.', lines: 4, last: '2010s 8' },
          tab03: { page: 21, caption: 'Table 3.', last: 'Intercept −0.014 0.216 −0.06 0.949 −0.458 0.430' },
        },
      },
    },
    licence: {
      name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', read: '2026-12-19',
      page: 'https://www.cambridge.org/core/journals/behavioural-public-policy/article/contact-hypothesis-reevaluated/142C913E7FA9E121277B29E994124EC5',
      statement: 'This is an Open Access article, distributed under the terms of the Creative Commons Attribution licence (http://creativecommons.org/licenses/by/4.0/), which permits unrestricted re-use, distribution, and reproduction in any medium, provided the original work is properly cited.',
      also: 'The article page gives its copyright beside the licence: “Copyright © Cambridge University Press 2018”; the published PDF’s first page prints the same statement after “© Cambridge University Press”. The figures and tables are the authors’ own (their meta-analysis), with no credit to another.',
    },
    copyright: '© Cambridge University Press 2018',
    // No position: a meta-analysis of experiments on intergroup contact and prejudice, which places no party or programme
    // on the line from left to right; the site's course does not name it or its authors (fe/learning, searched 19
    // December 2026).
    positionNone: 'applies-none',
    decisions: {
      // The book's own names that Wikidata does not give its item (the cast's local overrides, given back here): the
      // scholars the paper cites by surname, and two the text names in full.
      Paluck: 'Q54861491', Allport: 'Q310741', Pettigrew: 'Q104861280', 'Thomas Pettigrew': 'Q104861280', Tropp: 'Q125705078',
      Myrdal: 'Q152452', Ioannidis: 'Q6251482', Bertrand: 'Q1805905', Duflo: 'Q434509', Kelman: 'Q10294993', Fiske: 'Q7647829',
      Rosenthal: 'Q1365573', Campbell: 'Q729038', Stanley: 'Q6307609', Cook: 'Q55419740', Hewstone: 'Q6851411', Amir: 'Q7006074',
      Broockman: 'Q107131692', Nosek: 'Q22096791', Simonsohn: 'Q24259798', Olken: 'Q41800150', Enos: 'Q112528860', 'Ryan Enos': 'Q112528860',
      // The first author's full name in the acknowledgements (c08-p01): Wikidata's alias has two spaces (“Elizabeth  Levy Paluck”).
      'Elizabeth Levy Paluck': 'Q54861491',
      // ("Green" alone is three people's, Donald P. Green's, Seth A. Green's and Michael Green's: the cast's skip.)
      // Bodies and places by their whole names: Brigham Young University – Hawaii, the Young Women's Christian
      // Association, New York the city (the places of publication, “New York, NY”), Pennsylvania (“PA”).
      'Brigham Young University – Hawaii': 'Q3243730', 'Young Women’s Christian Association': 'Q643370', 'New York': 'Q60', PA: 'Q1400',
      NY: 'Q1384', USA: 'Q30', // the state of the places of publication (“New York, NY”); the paper's USA throughout
      // Other places of publication: Washington, DC the capital (c10-p04), the University of Washington whole
      // (c10-p65), Thousand Oaks, CA in California (c10-p72); the North of North Holland Publishing (c10-p06).
      Washington: 'Q61', DC: null, 'University of Washington': null, CA: 'Q99', 'North Holland': null,
      // The UK's Equality and Human Rights Commission (c01-p10), whole, and the Human Rights of Abrams's reference.
      'Equality and Human Rights Commission': null, 'Human Rights': null,
      // Wrong same-name picks: the word "paper"; F. T. Smith (1943) and Smith et al. (2009), not a judge; Cohen's d (Jacob
      // Cohen) and E. G. Cohen (Cohen & Roper, 1972), not Stanley Cohen; Ford (1986), not the president; Jason Chin,
      // whom the acknowledgements thank, not the dynasty; the Proceedings of the National Academy of Sciences (c10-p20);
      // Google Scholar, the search the authors made (c03-p07), not the company.
      paper: null, Paper: null, Smith: null, Cohen: null, Ford: null, Chin: null, 'National Academy of Sciences': null, 'Google Scholar': null,
    },
  }),
];

/* The EU term (S0 of the scholar design, 16 November 2026). Copyright in the European Union lasts for the life of the
   author and 70 years after the death, counted from 1 January of the year after it (Directive 2006/116/EC, articles 1
   and 8), and the same holds for a translator's or an editor's own words; Ireland's Copyright and Related Rights Act
   2000, s.24, gives the same term. So an edition is "pd" in the EU only when the author and everyone else whose words
   the hosted text carries (`translator`, `editors`) died in or before this year − 71, each death year read from a
   source named below; a death year not found makes it "unconfirmed", with what is missing. The Irish and UK "treated
   as free" of `rights.unknown` is a decision on risk, not a death year, so it does not make a book "pd" here.
   `rights.eu` is a plain string ("pd" or "unconfirmed") that the quotation test reads (quotes.mjs); `rights.euBasis`
   holds the rule, every death with its source, what is missing, and the day. A careful record, not legal advice.
   Every death year below was read on 16 November 2026, from the Wikidata item named (date of death, P570), or as said. */
const EU_CHECKED = '2026-11-16';
export const EU_RULE = 'life plus 70 years, from 1 January of the year after the death (Directive 2006/116/EC, articles 1 and 8; '
  + 'Ireland, Copyright and Related Rights Act 2000, s.24)';
const wd = (qid, died, day = '16 November 2026') => `Wikidata ${qid}, date of death (P570) ${died < 0 ? `${-died} BC` : died}, read ${day}`;
// The books added on 16 December 2026 (their findings' `checked` is the day theirs were read).
const wdDec = (qid, died, page) => `${wd(qid, died, '16 December 2026')}; Wikisource, ${page}, gives the same year, read the same day`;
const wdLater = (qid, died, day) => `Wikidata ${qid}, date of death (P570) ${died}, read ${day}`;
const DEATH_SOURCES = {
  'Niccolò Machiavelli': wd('Q1399', 1527),
  // The second reader (16 November 2026): the two are no independent record of each other, and no other was found.
  'W. K. Marriott': 'Wikisource, Author:William Kenaz Marriott, which lists his translation of The Prince (1908) and gives 1927 as '
    + 'his death year, and Wikidata Q15983758, the item that page belongs to, date of death (P570) 1927; both read 16 November 2026. '
    + 'They are no independent record of each other: the page shows the item\'s dates, and the item\'s statement cites English '
    + 'Wikisource and Project Gutenberg (author 564, as Wikidata retrieved it on 9 October 2017; Project Gutenberg\'s site was down for '
    + 'maintenance when tried on 16 and 17 November 2026). The Library of Congress (no93033524) and the GND (13366712X) give no dates. '
    + 'The finding stands: born 1847 by the same item, he would have had to live to 1956, aged 109, for his words to be protected in 2026',
  'Edward Gibbon': wd('Q161841', 1794),
  'H. H. Milman': wd('Q4269655', 1868),
  'François Guizot': wd('Q157324', 1874),
  'F. A. W. Wenck': wd('Q1458262', 1810),
  'L. A. Warnkönig': wd('Q85842', 1866),
  'Gustav Hugo': wd('Q67446', 1844),
  'Adam Smith': wd('Q9381', 1790),
  'Eugen von Böhm-Bawerk': wd('Q311535', 1914),
  'William Smart': wd('Q8018517', 1915),
  'Thucydides': wd('Q41683', -395),
  'Richard Crawley': wd('Q7324958', 1893),
  'Charles Darwin': wd('Q1035', 1882),
  'Carl von Clausewitz': wd('Q76430', 1831),
  'J. J. Graham': `${wd('Q29584485', 1883)}. The statement has no reference, and no independent record was found: Wikisource's `
    + '1808–1883 shows the same item\'s dates, and the Library of Congress (no91024077) gives none. The finding stands: born 1808 by the '
    + 'same item, he would have had to live to 1956, aged 148, for his words to be protected in 2026',
  'Marie von Clausewitz': 'Wikidata Q71317 (Marie von Brühl, her name before her marriage; "Marie von Clausewitz" is one of its '
    + 'names), date of death (P570) 1836, read 16 November 2026',
  'F. N. Maude': wd('Q16872712', 1933),
  'Karl Marx': wd('Q9061', 1883),
  'Frederick Engels': wd('Q34787', 1895),
  'Samuel Moore': wd('Q19551496', 1911),
  'Carl Menger': wd('Q84177', 1921),
  'Caroline A. Foley': 'Wikidata Q622047 (Caroline Rhys Davids, her married name), date of death (P570) 1942, read 16 November 2026',
  'James Bonar': wd('Q5581489', 1941),
  'Friedrich von Wieser': wd('Q84482', 1926),
  'John Stuart Mill': wdDec('Q50020', 1873, 'Author:John Stuart Mill'),
  'W. L. Courtney': wdDec('Q8014491', 1928, 'Author:William Leonard Courtney'),
  'John Maynard Keynes': wdDec('Q9317', 1946, 'Author:John Maynard Keynes'),
  'Pierre-Joseph Proudhon': wdDec('Q5749', 1865, 'Author:Pierre-Joseph Proudhon'),
  'Benjamin R. Tucker': wdDec('Q505871', 1939, 'Author:Benjamin Ricketson Tucker'),
  'J. A. Langlois': `${wd('Q2844675', 1902, '16 December 2026')}; the French Wikipedia’s Amédée Jérôme Langlois gives 25 September 1902, read the same day`,
  'Adolphe Blanqui': `${wd('Q365753', 1854, '16 December 2026')}; the French Wikisource’s Auteur:Adolphe Blanqui gives the same year, read the same day`,
  // The books of 16 December 2026.
  'Edmund Burke': wdLater('Q165792', 1797, '16 December 2026'),
  'Alexander Hamilton': wdLater('Q178903', 1804, '16 December 2026'),
  'James Madison': wdLater('Q11813', 1836, '16 December 2026'),
  'John Jay': wdLater('Q310847', 1829, '16 December 2026'),
  'Georges Sorel': wdLater('Q313666', 1922, '16 December 2026'),
  'T. E. Hulme': wdLater('Q2624836', 1917, '16 December 2026'),
  // The books of 17 December 2026.
  'Alfred Thayer Mahan': `${wdLater('Q142988', 1914, '17 December 2026')}; Wikisource, Author:Alfred Thayer Mahan, gives the same year, read the same day`,
  'Woodrow Wilson': `${wdLater('Q34296', 1924, '17 December 2026')}; Wikisource, Author:Thomas Woodrow Wilson, gives the same year, read the same day`,
  // Step 8d (18 December 2026): the Articles shelf's first text.
  'Mark Twain': `${wdLater('Q7245', 1910, '18 December 2026')} (21 April 1910); Wikisource, Author:Samuel Langhorne Clemens, lists the article (1901), read the same day`,
  // Step 8e, first batch (18 December 2026).
  'John Reed': `${wdLater('Q310800', 1920, '18 December 2026')} (17 October 1920); English Wikipedia, John Reed (journalist), gives `
    + '17 October 1920, and Wikisource, Author:John Reed, 1887–1920, both read the same day',
  'Rudyard Kipling': `${wdLater('Q34743', 1936, '18 December 2026')} (18 January 1936); Wikisource, Author:Rudyard Kipling, gives 1865–1936, read the same day`,
  'Hilaire Belloc': `${wdLater('Q333106', 1953, '18 December 2026')} (16 July 1953); Wikisource, Author:Hilaire Belloc, gives 1870–1953 and lists The Servile State (1912), read the same day`,
  'Gustave Le Bon': `${wdLater('Q294572', 1931, '18 December 2026')} (13 December 1931); Wikisource, Author:Gustave Le Bon, gives 1841–1931, read the same day`,
  'Bernard Miall': `${wdLater('Q16943961', 1953, '18 December 2026')} (the item: "translator (1876–1953)"); Wikisource, Author:Bernard Miall, gives `
    + '1876–1953, read the same day. They are no independent record of each other (the page shows the item\'s dates), and no other was read; the '
    + 'title page of the 1913 printing (Internet Archive, cu31924024309753) names him as the translator',
  // Step 8e, second batch (18 December 2026).
  'Madison Grant': `${wdLater('Q1337762', 1937, '18 December 2026')} (30 May 1937); English Wikipedia, Madison Grant, the lead and the infobox, gives `
    + 'died 30 May 1937, and Project Gutenberg, eBook #68185 and #37408, gives 1865–1937; all read 18 December 2026',
  'Henry Fairfield Osborn': 'English Wikipedia, Henry Fairfield Osborn, the infobox: died 6 November 1935; Wikisource, Author:Henry Fairfield '
    + 'Osborn, gives 1857–1935; both read 18 December 2026',
  'Lothrop Stoddard': 'English Wikipedia, Lothrop Stoddard, the lead and the infobox: died 1 May 1950; Wikisource, Author:Lothrop Stoddard, '
    + 'gives 1883–1950 and lists The Rising Tide of Color Against White World-Supremacy (1920); both read 18 December 2026',
};
// What is missing for an "unconfirmed" book, beyond the bare fact that a death year was not found.
const EU_MISSING = {
  'Alice M. Macdonald': 'Alice M. Macdonald (translator): death year not found; the search of 7 November 2026 is recorded in '
    + 'rights.unknown. (Miss Louise Markup, thanked in the preface for help in translation but not credited, has no death year '
    + 'found either.)',
  'Christian A. Malloch': 'Christian A. Malloch (translator): death year not found; the search of 7 November 2026 is recorded in '
    + 'rights.unknown.',
};
// A translator of kind "ai" (a book Claude translated, translated.mjs) is never a person: no death year, no term.
// The makers of an official act (author.role "parties": the Treaty of Versailles) are States, not a person: the term is the
// act's own, stated in rights.official and checked by officialTerms below.
const isParties = entry => entry.author?.role === 'parties';
const people = entry => [
  entry.author && !isParties(entry) && { ...entry.author, role: 'author' },
  entry.translator && entry.translator.kind !== 'ai' && { ...entry.translator, role: 'translator' },
  ...(entry.editors || []).map(e => ({ ...e, role: e.role || 'editor' })),
].filter(Boolean);
/** The terms of an official act, which has no author whose life a term could run from: rights.official lists them, each
    { where, rule, url, read, ended } (the statute's rule in words, its page, the day it was read, the year whose
    31 December ended the term). The United Kingdom and Ireland must both be there and every term over; throws otherwise. */
export function officialTerms(entry, year = new Date().getUTCFullYear()) {
  const terms = entry.rights?.official || [];
  for (const t of terms) if (!t.where || !t.rule || !/^https:\/\//.test(t.url || '') || !/^\d{4}-\d{2}-\d{2}$/.test(t.read || '') || !Number.isInteger(t.ended)) throw new Error(`${entry.slug}: a term of rights.official needs where, rule, url, read and ended`);
  for (const w of ['United Kingdom', 'Ireland']) if (!terms.some(t => t.where === w)) throw new Error(`${entry.slug}: made by its parties, so rights.official must give the term in ${w}`);
  const open = terms.find(t => t.ended >= year);
  if (open) throw new Error(`${entry.slug}: the term in ${open.where} runs to 31 December ${open.ended}`);
  return terms.map(t => ({ ...t }));
}
/** The EU finding for a shelf entry, as of `year`: { eu, euBasis }. */
export function euFinding(entry, year = Number(EU_CHECKED.slice(0, 4))) {
  // a work of the United States Government: no life measures it; the comparison of terms, on the reading the owner accepted
  if (entry.rights.usGovernment) return { eu: 'pd', euBasis: { rule: EU_GOV_RULE, deaths: [], usGovernment: { ...US_GOVERNMENT_LAW.eu }, checked: entry.rights.checked } };
  const all = people(entry);
  const deaths = all.filter(p => Number.isFinite(p.died)).map(p => ({ name: p.name, role: p.role, died: p.died, source: DEATH_SOURCES[p.name] || '' }));
  const missing = all.filter(p => !Number.isFinite(p.died)).map(p => EU_MISSING[p.name] || `${p.name} (${p.role}): death year not found.`);
  const official = isParties(entry) ? officialTerms(entry, year) : null;
  const clear = !missing.length && deaths.every(d => d.died + 70 < year && d.source);
  return { eu: clear ? 'pd' : 'unconfirmed', euBasis: { rule: EU_RULE, deaths, ...(official ? { official } : {}), ...(missing.length ? { missing } : {}), checked: entry.rights.checked > EU_CHECKED ? entry.rights.checked : EU_CHECKED } };
}
// (a work under an open licence has no term to reckon: its right is the licence, licenceReasons)
for (const e of SHELF) if (e.rights.usGovernment) e.rights.basis = usGovernmentBasis(e);
for (const e of SHELF) if (!e.rights.licence) Object.assign(e.rights, euFinding(e));
// The ideas the books name (ideas.mjs, 17 December 2026) are shelf decisions too, kept in a file of their own, idea by
// idea; a book's decisions are its own here and its ideas' there, and the two may not disagree on a string.
for (const e of SHELF) {
  const own = e.decisions || {}, ideas = ideaDecisions(e.slug);
  for (const [k, v] of Object.entries(ideas)) if (k in own && own[k] !== v) throw new Error(`${e.slug}: "${k}" is ${own[k]} in shelf.mjs and ${v} in ideas.mjs`);
  if (Object.keys(ideas).length) e.decisions = { ...own, ...ideas };
}

export const shelfEntry = slug => {
  const e = SHELF.find(b => b.slug === slug);
  if (!e) throw new Error(`"${slug}" is not on the shelf (bibliotheca/scripts/shelf.mjs has ${SHELF.map(b => b.slug).join(', ')})`);
  return e;
};

/** Refuses a book that may not be redistributed: both rights findings must say "pd", and the death years and the
    publication year must agree with them by the term rules above (so a finding copied in error is caught). Returns the
    reasons the book is clear; throws otherwise.
    A person whose death date could not be found (`died: null`) passes only with a record of the search in
    `rights.unknown` ({ name, searched, checked, decision }: what was searched, the day, and whose decision it is that the
    edition is treated as free on that basis) and a basis that says in words that the date was "not found after a
    reasonable search"; the edition must also be one the US test clears by its date. This is the editor's decision of
    7 November 2026 for two translators of the 1890s (Alice M. Macdonald, Christian A. Malloch): a judgement of risk, not
    a rule of law, and the record says so. */
export function checkRights(entry, year = new Date().getUTCFullYear()) {
  const r = entry.rights || {};
  // The second route (18 December 2026): a work under an open licence (licenceReasons). An entry passes by one route only.
  if (r.licence != null) return licenceReasons(entry);
  // The fourth route (18 December 2026): a work of the United States Government (usGovernmentReasons).
  if (r.usGovernment != null) { const reasons = usGovernmentReasons(entry); checkEuRights(entry, year); return reasons; }
  if (r.us !== 'pd' || r.uk !== 'pd') throw new Error(`${entry.slug}: rights are ${r.us || '?'} (US) / ${r.uk || '?'} (UK), not pd/pd; the book is not written`);
  if (!r.basis || !r.checked) throw new Error(`${entry.slug}: the rights finding needs a basis in words and the date it was checked`);
  const reasons = [];
  // A year BC is negative (Thucydides died in 395 BC: -395); the rule is the same, and says so in the right era.
  const y = n => (n < 0 ? `${-n} BC` : String(n));
  if (isParties(entry)) for (const t of officialTerms(entry, year)) reasons.push(`${t.where}: an official act's term ended 31 December ${t.ended}`);
  for (const who of [isParties(entry) ? null : entry.author, entry.translator, ...(entry.editors || [])].filter(Boolean)) {
    const unknown = who.died === null && (r.unknown || []).find(u => u.name === who.name);
    if (unknown) {
      if (!unknown.searched || !/^\d{4}-\d{2}-\d{2}$/.test(unknown.checked || '') || !unknown.decision) throw new Error(`${entry.slug}: the search for ${who.name}'s death date needs what was searched, the day and the decision`);
      if (!r.basis.includes(who.name) || !/not found after a reasonable search/.test(r.basis)) throw new Error(`${entry.slug}: the basis must say that ${who.name}'s death date was not found after a reasonable search`);
      reasons.push(`${who.name}: death date not found after a reasonable search (${unknown.checked}); treated as free by ${unknown.decision}`);
      continue;
    }
    if (!Number.isFinite(who.died)) throw new Error(`${entry.slug}: ${who.name} has no death year, so the UK term cannot be checked`);
    if (who.died + 70 >= year) throw new Error(`${entry.slug}: ${who.name} died in ${who.died}, so the UK term runs to 31 December ${who.died + 70}; the finding "uk: pd" is wrong`);
    reasons.push(`${who.name} died ${y(who.died)}: UK term ended 31 December ${y(who.died + 70)}`);
  }
  if (!Number.isFinite(entry.published)) throw new Error(`${entry.slug}: no publication year, so the US term cannot be checked`);
  if (entry.published + 95 >= year) throw new Error(`${entry.slug}: published ${entry.published} is not before ${year - 95}, so the date alone cannot confirm "us: pd"`);
  reasons.push(`published ${entry.published}, before ${year - 95}: public domain in the US`);
  checkEuRights(entry, year);
  return reasons;
}

/** Refuses an EU finding the record does not bear out (the EU term above): `eu` must be "pd" or "unconfirmed"; every
    person whose words the edition carries has a death with its source in `euBasis.deaths`, or a line in
    `euBasis.missing`; "pd" only when nothing is missing and every death is 70 years past by this year; "unconfirmed"
    only when something is missing or a term still runs. A book "unconfirmed" in the EU is still written: it shows "EU
    rights unconfirmed" and is not quoted (quotes.mjs). */
export function checkEuRights(entry, year = new Date().getUTCFullYear()) {
  const r = entry.rights || {}, b = r.euBasis || {};
  if (r.usGovernment) {
    if (r.eu !== 'pd' || b.rule !== EU_GOV_RULE || b.deaths?.length !== 0 || b.usGovernment?.cite !== US_GOVERNMENT_LAW.eu.cite || !/^\d{4}-\d{2}-\d{2}$/.test(b.checked || '')) throw new Error(`${entry.slug}: a work of the United States Government has the EU finding of the comparison of terms (EU_GOV_RULE), no deaths, and the day`);
    return;
  }
  if (!['pd', 'unconfirmed'].includes(r.eu)) throw new Error(`${entry.slug}: rights.eu must be "pd" or "unconfirmed" (it is ${r.eu})`);
  if (!b.rule || !/^\d{4}-\d{2}-\d{2}$/.test(b.checked || '') || !Array.isArray(b.deaths)) throw new Error(`${entry.slug}: the EU finding needs its rule, its deaths and the day it was checked (rights.euBasis)`);
  const y = n => (n < 0 ? `${-n} BC` : String(n));
  let open = false;
  for (const who of people(entry)) {
    if (!Number.isFinite(who.died)) {
      if (!(b.missing || []).some(m => m.includes(who.name))) throw new Error(`${entry.slug}: ${who.name} has no death year, so the EU finding must name it in euBasis.missing`);
      if (r.eu === 'pd') throw new Error(`${entry.slug}: the EU finding "pd" is wrong: ${who.name}'s death year was not found`);
      open = true;
      continue;
    }
    const d = b.deaths.find(x => x.name === who.name);
    if (!d || d.died !== who.died) throw new Error(`${entry.slug}: the EU finding does not record ${who.name}'s death (${y(who.died)})`);
    if (!d.source) throw new Error(`${entry.slug}: ${who.name}'s death year needs the source it was read from`);
    if (who.died + 70 >= year) {
      if (r.eu === 'pd') throw new Error(`${entry.slug}: ${who.name} died in ${y(who.died)}, so the EU term runs to 31 December ${y(who.died + 70)}; the finding "eu: pd" is wrong`);
      open = true;
    }
  }
  if (r.eu === 'unconfirmed' && !open) throw new Error(`${entry.slug}: every death is sourced and past its EU term, so the finding should be "pd"`);
}

/** The rights rule for a book Claude translated (translated.mjs; order step 4), as of `year`: { us, uk, eu, reasons,
    blocks }. checkRights and checkEuRights above stay the rule for the SHELF. The people whose words the book carries
    are its author, the translator of its source (sourceTranslator: the Fixed Stars' Persian) and its editors; Claude
    is not a person and has no term. Each finding is computed, never filled in:
      R1  rights.english is null (no licence is stated for the English), or it is the licence the owner decided for it,
          CC BY-SA 4.0 with that licence's address and the day of the decision (ENGLISH_LICENCE; the Xunzi and the Salt
          and Iron, 5 December 2026); a block otherwise;
      R1b a person the record names in rights.notCarried, with the day of the owner's decision and the record's own
          words for why, carries no words into the served text: no term is reckoned for them (the Xunzi's Zhang Yuanji);
      R2  the author (or issuer, or compiler: book.author) with no death year passes only when the book's era is two
          finite years with a source (eraSource) and ends before 1700; the era dates the work, so it says nothing of
          when an editor or the source's translator died: any of those with no death year is a block;
      R2b a death year given as text passes only when every year of three or four digits in it is before 1700 (a year
          marked AH, A.H., H, Sh., SH or AP counted 622 years later) and the era ends before 1700;
          a death year passes the UK and EU terms when 70 years have run out by `year`; the EU finding is "pd" only
          when each such year has its source (diedSource, or rights.euBasis.deaths);
      R3  the US: published (edition.published) more than 95 years before `year`, or, with no publication year, an
          era that ends before 1700.
    Every "pd" the record states must be one the rule computes; a book whose rule fails, or whose stated "pd" the
    rule does not bear out, has blocks. A careful record, not legal advice. */
/** The one licence the owner has decided for an English Claude made (5 December 2026, the Xunzi and the Salt and Iron). */
export const ENGLISH_LICENCE = { licence: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
export const englishLicenceOk = e => !!e && typeof e === 'object' && Object.keys(e).join() === 'licence,url,decided'
  && e.licence === ENGLISH_LICENCE.licence && e.url === ENGLISH_LICENCE.url && /^\d{4}-\d{2}-\d{2}$/.test(e.decided || '');
export function checkTranslated(book, year = new Date().getUTCFullYear()) {
  const r = book.rights || {}, reasons = [], blocks = [];
  const y = n => (n < 0 ? `${-n} BC` : String(n));
  if (r.english !== null && !englishLicenceOk(r.english)) blocks.push(`${book.slug}: rights.english must be null (no licence is stated for the English) or CC BY-SA 4.0 with its address and the day the owner decided it`);
  const notCarried = new Map((Array.isArray(r.notCarried) ? r.notCarried : []).filter(x => x?.name && /^\d{4}-\d{2}-\d{2}$/.test(x.decided || '') && x.why).map(x => [x.name, x]));
  const era = book.era;
  const eraOk = Array.isArray(era) && era.length === 2 && era.every(Number.isFinite) && typeof book.eraSource === 'string' && book.eraSource.trim() !== '';
  const early = eraOk && era[1] < 1700;
  const euSources = new Map(((r.euBasis || {}).deaths || []).filter(d => d.source).map(d => [d.name, d.source]));
  let uk = 'pd', eu = 'pd';
  const who = [
    book.author && { ...book.author, role: book.author.role || 'author', isAuthor: true },
    book.translator && book.translator.kind !== 'ai' && { ...book.translator, role: 'translator' },
    book.sourceTranslator && { ...book.sourceTranslator, role: 'translator of the source' },
    ...(book.editors || []).map(e => ({ ...e, role: e.role || 'editor' })),
  ].filter(Boolean);
  for (const p of who) {
    const nc = !p.isAuthor && notCarried.get(p.name);
    if (nc) { reasons.push(`${p.name} (${p.role}): carries no words into the text, by the owner's decision of ${nc.decided}`); continue; }
    if (p.died == null) {
      if (early && p.isAuthor) reasons.push(`${p.name}: no death year; the book's sourced era ends in ${y(era[1])}, before 1700`);
      else if (!p.isAuthor) { blocks.push(`${p.name} (${p.role}): no death year, and the book's era dates the work, not the ${p.role}`); uk = eu = 'unconfirmed'; }
      else { blocks.push(`${p.name}: no death year, and ${eraOk ? `the book's era ends in ${y(era[1])}, not before 1700` : 'the book has no era with a source'}`); uk = eu = 'unconfirmed'; }
    } else if (typeof p.died === 'string') {
      // a year of the Hijri or the Persian solar calendar ("672 AH", "1348 Sh.") is read as at most 622 years later in
      // the Common Era, the latest it can be (second readers, step 4: code 7)
      const years = [...p.died.matchAll(/\b(\d{3,4})\b(?:\s*(AH|A\.H\.|Sh\.|SH|AP|H)(?!\p{L}))?/gu)].map(m => Number(m[1]) + (m[2] ? 622 : 0));
      if (years.length && years.every(v => v < 1700) && early) reasons.push(`${p.name}: died ${p.died}, every year in it before 1700, and the book's sourced era ends in ${y(era[1])}`);
      else { blocks.push(`${p.name}: the death year "${p.died}" is not one every year of which is before 1700${early ? '' : ', or the era does not end before 1700'}`); uk = eu = 'unconfirmed'; }
    } else if (Number.isFinite(p.died)) {
      if (p.died + 70 < year) {
        reasons.push(`${p.name} died ${y(p.died)}: UK and EU terms ended 31 December ${y(p.died + 70)}`);
        if (!p.diedSource && !euSources.has(p.name)) eu = 'unconfirmed';
      } else { blocks.push(`${p.name} died in ${y(p.died)}, so the UK and EU terms run to 31 December ${y(p.died + 70)}`); uk = eu = 'unconfirmed'; }
    } else { blocks.push(`${p.name}: the death year is neither a number, a text nor null`); uk = eu = 'unconfirmed'; }
  }
  let us = 'unconfirmed';
  const published = book.edition?.published ?? null;
  if (Number.isFinite(published)) {
    if (published + 95 < year) { us = 'pd'; reasons.push(`published ${published}, before ${year - 95}: public domain in the US`); }
    else blocks.push(`published ${published} is not before ${year - 95}, so the date alone cannot clear it in the US`);
  } else if (early) { us = 'pd'; reasons.push(`no publication year; the book's sourced era ends in ${y(era[1])}, before 1700: public domain in the US`); }
  else blocks.push('no publication year, and no sourced era ending before 1700, so the US term cannot be checked');
  for (const [k, v] of [['us', us], ['uk', uk], ['eu', eu]]) if (r[k] === 'pd' && v !== 'pd') blocks.push(`the record states ${k}: "pd", which the rule does not bear out`);
  return { us, uk, eu, reasons, blocks };
}

export const bookPath = slug => join(BOOKS, `${slug}.json`);
/** A book file, its terms in the full form ({ s, e, qid, label } on each paragraph: bibliotheca/lib/terms.js). */
export const readBook = slug => expandBook(JSON.parse(readFileSync(bookPath(slug), 'utf8')));

/** The book file's text: the head and each chapter's fields pretty-printed, every paragraph on one line of its own,
    so the file diffs by paragraph when a book is rebuilt and stays well under the size a page loads in one go. The
    terms are written in the stored form (bibliotheca/lib/terms.js: the entities table at the head, each paragraph's
    terms as `t`), from a book in either form. */
export function bookJson(book) {
  const { chapters, ...head } = compactBook(isCompact(book) ? expandBook(structuredClone(book)) : book);
  const out = ['{'];
  for (const [k, v] of Object.entries(head)) out.push(` ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
  out.push(' "chapters": [');
  chapters.forEach((c, i) => {
    const { paragraphs, ...fields } = c;
    out.push('  {');
    for (const [k, v] of Object.entries(fields)) out.push(`   ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
    out.push('   "paragraphs": [');
    paragraphs.forEach((p, j) => out.push(`    ${JSON.stringify(p)}${j < paragraphs.length - 1 ? ',' : ''}`));
    out.push('   ]', `  }${i < chapters.length - 1 ? ',' : ''}`);
  });
  out.push(' ]', '}');
  return out.join('\n') + '\n';
}

export function writeBook(book) {
  mkdirSync(BOOKS, { recursive: true });
  writeFileSync(bookPath(book.slug), bookJson(book));
}

/** The authors' names as a line gives them: "A", "A and B", "A, B and C". */
const andNames = names => (names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(' and '));
/** One shelf entry per built book, in shelf order: the data contract's { slug, title, author, year, words, chapters,
    terms }, plus the era, the translator and the paragraph count, which a shelf card can show, and for one volume of a
    work in several its `set` ({ slug, title, volume, volumes }: the six rows of The Decline and Fall share one). */
// A book Claude translated (translated.mjs) adds translatorKind "ai", takes its author's name or, with no author, its
// attribution, and counts the words of its prose paragraphs only (kind "para": not the Fixed Stars' table rows, remarks
// and gaps), as its chapters' words do; every other row is as it was.
// Every row carries its book's shelf (order step 5), and the book's context and positions where it has them (the marks
// design (c) and (d); no book has a context yet).
export function indexEntry(book) {
  const paragraphs = book.chapters.flatMap(c => c.paragraphs);
  const ai = book.translator?.kind === 'ai';
  return {
    // a co-author (an editor whose part is "co-author …": Engels, of the Manifesto) is named with the author
    slug: book.slug, title: book.title, shelf: book.shelf,
    author: andNames([book.author?.name ?? book.attribution, ...(book.editors || []).filter(e => /^co-author/.test(e.role || '')).map(e => e.name)]),
    translator: book.translator?.name || null,
    ...(ai ? { translatorKind: 'ai' } : {}),
    year: book.work.published, era: book.era,
    words: paragraphs.reduce((n, p) => n + (ai && p.kind !== 'para' ? 0 : wordCount(p.text)), 0),
    chapters: book.chapters.length, paragraphs: paragraphs.length,
    terms: paragraphs.reduce((n, p) => n + p.terms.length, 0),
    generated: book.generated,
    ...(book.set ? { set: { ...book.set } } : {}),
    ...(book.context ? { context: structuredClone(book.context) } : {}),
    ...(book.positions?.length ? { positions: structuredClone(book.positions) } : {}),
    ...(book.positionNone ? { positionNone: book.positionNone } : {}),
  };
}

/** The shelf a text stands on (order step 5, BI-32; bibliotheca/lib/marks.js SHELVES): its entry's own `shelf`, else
    "books". Every book of today's shelf is on Books; the three ancient texts Claude translated (the Edict, the Xunzi and
    the Salt and Iron) stay on Books until the Augmented Antiquity design (order step 9) decides where they stand. An
    entry naming a shelf the table does not list stops the build. */
export function shelfFor(entry) {
  const s = entry?.shelf ?? 'books';
  if (!SHELF_IDS.includes(s)) throw new Error(`${entry?.slug}: shelf "${s}" is not one of ${SHELF_IDS.join(', ')}`);
  return s;
}

/** The index: the SHELF's built books in shelf order, then the served translated books (translated.mjs) whose files
    exist, in that file's order. A held book is never listed. Beside it goes a stamp (bibliotheca/data/stamp.json: the
    index's time and its count of works), which is what the sidebar of every page reads for this shelf's date: the index
    itself grows with every work (17 KB at 41 works, 18 December 2026) and is read only by the pages that list them. */
export const STAMP = join(DATA, 'stamp.json');
export function writeIndex() {
  const books = [...SHELF, ...servedTranslated()].filter(b => existsSync(bookPath(b.slug))).map(b => indexEntry(readBook(b.slug)));
  mkdirSync(DATA, { recursive: true });
  const generated = new Date().toISOString();
  writeFileSync(INDEX, JSON.stringify({ generated, books }, null, 1) + '\n');
  writeFileSync(STAMP, JSON.stringify({ generated, books: books.length }) + '\n');
  return books;
}
