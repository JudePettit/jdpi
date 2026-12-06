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
