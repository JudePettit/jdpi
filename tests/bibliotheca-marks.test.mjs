// Bibliotheca's marks (bibliotheca/lib/marks.js; order step 4, the marks design of 4 December 2026): the label of a
// book Claude translated, pinned for the four served books (the Xunzi and the Salt and Iron since the owner's decision
// of 5 December 2026 dropped their hold); no mark says a person checked what no person checked; the key a book's signs
// take; the grammar of the doubt signs, one case per rule, on synthetic fixtures ("(字 zi)" and "[A stage word.] X");
// their markup, mask and spoken form; the rights rule for translated books (shelf.mjs checkTranslated) and the index row
// (shelf.mjs indexEntry). Pure: no server, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import * as M from '../bibliotheca/lib/marks.js';
import {
  aiLabel, keyFor, KEYS, KEY_DOUBT, KEY_DOUBT_GAP, KEY_MANUSCRIPT, MARK_KINDS, bracketSentence, parseSigns, scriptRuns,
  signHtml, maskForTags, spokenText, SIGN_NAMES, AI_BYLINE_TAIL, longDate, signDir,
} from '../bibliotheca/lib/marks.js';
import { BOOKS, INDEX, checkTranslated, indexEntry } from '../bibliotheca/scripts/shelf.mjs';
import { expandBook } from '../bibliotheca/lib/terms.js';
import { servedTranslated } from '../bibliotheca/scripts/translated.mjs';
import { PARTS } from '../bibliotheca/scripts/build-translated.mjs';

const read = p => JSON.parse(readFileSync(p, 'utf8'));
const pad2 = n => String(n).padStart(2, '0');
const served = Object.fromEntries(servedTranslated().map(t => [t.slug, expandBook(read(join(BOOKS, `${t.slug}.json`)))]));
const edict = served['diocletian-edict'], stars = served['suwar-al-kawakib-columbia-ms-or-442'];
const xunzi = served['xunzi-four-chapters'], salt = served['salt-and-iron-1'];
// on the shelf since 23 December 2026 (BI-36): Weber's two lectures and the Zhenla fengtu ji (English under CC BY-SA 4.0), and
// the Sousa Santos paper (its original and its English under CC BY 4.0, the licence route)
const politik = served['weber-politik-als-beruf'], wissenschaft = served['weber-wissenschaft-als-beruf'], zhenla = served['zhenla-fengtu-ji'], paper = served['beyond-abyssal-thinking'];

// ---- The labels (the architect's specification 2.3; the Edict's is the design's l.88). Changed in step 4 round 3 to
// their new true wording, by the main session's rulings: R3 names [row oN] and [outside n] in the manuscript key and
// says not every red word is marked; R7 (a) gives the sentence on the copy's end as "The copy breaks off in the
// Southern Fish chapter: …". Changed again on 5 December 2026 to their new true wording, by the owner's decisions: the
// redaction sentence ("[…] stands where a note quoted the words of another translator or editor …") is gone, since
// nothing is cut from the notes; the Chinese books' labels end with the English's licence (ENGLISH_CC_BY_SA). Changed
// in order step 5 (BI-32): the manuscript key's ⟨?⟩ entry no longer promises a note on every doubtful reading (the
// Fixed Stars' 2,606 doubt signs stand in passages with no note of their own; each page with one has page notes, which
// may or may not explain it), so it says a note on the page may explain one.
const EDICT_LABEL = `This English, with its introduction and notes, was made by Claude, an AI model, for Vitruvian Manager on 25 November 2026, from Theodor Mommsen's Latin and Greek text of the edict, as printed in Hugo Blümner, Der Maximaltarif des Diocletian (Berlin, 1893). It is a selection: the titles and preamble, chapter 7, and chapter 17, lines 1 to 5. The Latin and Greek were typed by the same AI model from pictures of the 1893 print, keeping Mommsen's own signs; no person has compared them with the print. It has not been checked by a scholar of Latin or Greek; the readers who checked it were also AI models. ⟨?⟩ marks a doubtful word or reading and ⟨gap⟩ a gap in the source, each explained in the passage's notes. In chapter 7, words in square brackets rest on Mommsen's conjecture. Numbers are Mommsen's: his sections in the preamble (I,1 to IV,1.2) and his chapter and line in chapters 7 and 17.`;
// The key and the bracket sentence, pinned here as the specification (2.2) gives them.
const KEY_MANUSCRIPT_TEXT = "⟨?⟩ marks a doubtful reading, which a note on the page may explain; ⟨…⟩ or ⟨… 3 words⟩ words that could not be read; ⟨blank⟩ a space or cell the scribe left empty; ⟨margin: …⟩, ⟨above the line: …⟩, ⟨later hand: …⟩ and ⟨catchword: …⟩ writing outside the main lines; (red) words in red ink, as {…} and (سرخ) do in the Persian and labels such as [caption, red] in the English, though not every word in red ink is marked; [row n] Vitruvian Manager's count of a table row whose number is empty, and [out row n], [outside row n], [outside n], [below row n] and [row oN] are the same readers' labels for other rows; other words in ⟨ ⟩ say what else is on the page, such as a struck word.";
const NOT_ON_PAGE = "Words in square brackets are not on the page and stand only where the sentence cannot be read without them; [Editor's note: …] is Vitruvian Manager's, and so are the other bracketed remarks on the page or its reading, such as [so written; see note] or [picture: …], and the pointers [continued from image 125] and [continues on image 126].";
const STARS_LABEL = `This English, with its introduction, notes and descriptions of the pictures, was made by Claude, an AI model, for Vitruvian Manager on 4 December 2026, from the page pictures of one manuscript: Columbia University, Rare Book & Manuscript Library, MS Or 442, Kitāb-i Ṣuwar al-kawākib, which is undated. The Persian text shown is Claude's reading of those pictures, checked by other AI readers and by no person; its signs are Vitruvian Manager's, as in the key. Columbia's catalogue names no translator. Vitruvian Manager's AI survey identifies the text from its wording, with high confidence but not certainty, as Naṣīr al-Dīn al-Ṭūsī's Persian translation of al-Ṣūfī's Book of the Fixed Stars, finished in 1250. The opening is lost, with the translator's preface and name. Leaves are lost in several chapters, the Corvus chapter entirely. The Triangulum description was never copied. The copy breaks off in the Southern Fish chapter: its table and any colophon are lost. Some leaves are bound out of order; they are shown here in the order of the text, each with its image number. Each gap is noted where it falls. It has not been checked by a scholar of Persian or of the history of astronomy; the readers who checked it were also AI models. Each number is shown as the letters read on the page, followed by the value Claude reads in them; a doubtful one is marked in both and never guessed. ${KEY_MANUSCRIPT_TEXT} ${NOT_ON_PAGE} Leaf numbers [f. 26r] follow the manuscript's pencil foliation, counted on from the nearest numbered leaf where none is visible; [image 118] is the scan's image number. Page pictures: Columbia University, Rare Book & Manuscript Library, MS Or 442, public domain (Public Domain Mark 1.0), via OPenn and the Internet Archive (ldpd_14649868_000). Digitised by the Muslim World Manuscripts Project, funded by CLIR.`;
const CHINESE_TAIL = 'The Chinese text is from Chinese Wikisource under CC BY-SA 4.0; credits, revisions and changes are given below the text. The English is offered under CC BY-SA 4.0.';
const XUNZI_LABEL = `This English, with its introduction, notes and glossaries, was made by Claude, an AI model, for Vitruvian Manager on 25 November 2026, from the Sibu congkan (四部叢刊) facsimile of the Li family's reproduction of a Song print (景上海涵芬樓藏黎氏景宋刊本), as typed on Chinese Wikisource. It is a selection: chapters 9, 10, 15 and 23. The Chinese is Wikisource's typing, marked there as not yet proofread; AI readers compared 2 of its 163 pages with the scan. It has not been checked by a scholar of Classical Chinese; the readers who checked it were also AI models. ⟨?⟩ marks a doubtful word or reading, explained in the passage's notes. Chapter numbers are the work's own; passage numbers, marked VM, are Vitruvian Manager's. ${CHINESE_TAIL}`;
const SALT_LABEL = `This English, with its introduction, notes and glossaries, was made by Claude, an AI model, for Vitruvian Manager on 25 November 2026, from the Sibu congkan facsimile of a Ming print (景長沙葉氏觀古堂藏明刊本) as typed on Chinese Wikisource (revision 2653286). It is a selection: book 1 (juan 1), chapters 1 to 6. The Chinese is Wikisource's typing, marked there as not yet proofread; AI readers compared 7 of its 37 pages with the scan. It has not been checked by a scholar of Classical Chinese; the readers who checked it were also AI models. ⟨?⟩ marks a doubtful word or reading, explained in the passage's notes. Words in square brackets, such as [The Literati continue.], are Vitruvian Manager's additions. Chapter numbers are the work's own; passage numbers, marked VM, are Vitruvian Manager's. ${CHINESE_TAIL}`;
// the four of 23 December 2026 (BI-36), as the reader makes them
const POLITIK_LABEL = `This English, with its introduction, notes and glossaries, was made by Claude, an AI model, for Vitruvian Manager on 23 December 2026, from the German of the first edition (Munich and Leipzig: Duncker & Humblot, 1919) as transcribed on German Wikisource (revision 3778108). The German is Wikisource's typing, marked there as finished (level 4, proofread twice); AI readers compared single words or places with the scans on 9 of its 65 text pages. It has not been checked by a scholar of German; the readers who checked it were also AI models. Words between asterisks, *so*, are Weber's emphasis (letter-spaced in the 1919 print), marked the same way in the German and the English. ⟨?⟩ marks a doubtful word or reading and ⟨gap⟩ a gap in the source, each explained in the passage's notes. Words in square brackets, such as [the statute of the Guelf party], are Vitruvian Manager's additions. The lecture has no chapters of its own: its parts and passage numbers, marked VM, are Vitruvian Manager's, and p. gives the page of the 1919 print. The German text is from German Wikisource under CC BY-SA 4.0; credits, revisions and changes are given below the text. The English is offered under CC BY-SA 4.0.`;
const WISSENSCHAFT_LABEL = `This English, with its introduction, notes and glossaries, was made by Claude, an AI model, for Vitruvian Manager on 23 December 2026, from the first edition of Max Weber's Wissenschaft als Beruf (München und Leipzig: Duncker & Humblot, 1919) as transcribed on German Wikisource (revision 1865926). The German is Wikisource's typing, marked there as finished (level 4, proofread twice); AI readers compared 3 of its 35 pages with the scans. It has not been checked by a scholar of German; the readers who checked it were also AI models. Words between asterisks, *so*, are Weber's emphasis (letter-spaced in the 1919 print), marked the same way in the German and the English. ⟨?⟩ marks a doubtful word or reading, explained in the passage's notes. The lecture has no chapters of its own: its parts and passage numbers, marked VM, are Vitruvian Manager's, and p. gives the page of the 1919 print. The German text is from German Wikisource under CC BY-SA 4.0; credits, revisions and changes are given below the text. The English is offered under CC BY-SA 4.0.`;
const ZHENLA_LABEL = `This English, with its introduction, notes and glossaries, was made by Claude, an AI model, for Vitruvian Manager on 23 December 2026, from the Siku quanshu copy of the text (欽定四庫全書, 文淵閣本) as typed on Chinese Wikisource (revision 14234104). The Chinese is Wikisource's typing, marked there as not yet proofread; AI readers compared 16 of its 16 pages with the scan. It has not been checked by a scholar of Classical Chinese; the readers who checked it were also AI models. ⟨?⟩ marks a doubtful word or reading, explained in the passage's notes. The section headings are the copy's own, but not their numbers: the section numbers (§, the preface 0), the four parts and the passage numbers, marked VM, are Vitruvian Manager's. The Chinese text is from Chinese Wikisource under CC BY-SA 4.0; credits, revisions and changes are given below the text. The English is offered under CC BY-SA 4.0.`;
const PAPER_LABEL = `This English, with its introduction, notes and glossaries, was made by Claude, an AI model, for Vitruvian Manager on 23 December 2026, from the Portuguese text of Boaventura de Sousa Santos, “Para além do Pensamento Abissal: Das linhas globais a uma ecologia de saberes”, Revista Crítica de Ciências Sociais 78 (October 2007), pp. 3-46, as OpenEdition Journals gives it (https://journals.openedition.org/rccs/753, DOI 10.4000/rccs.753). The Portuguese is the publisher's own web text, not a typing of a scan; a script found each of its 60 paragraphs and 61 notes again in the page's text, and 2,196 of its 2,219 stretches of 40 letters in the text of the print PDF, the other 23 at page turns. It has not been checked by a scholar of Portuguese; the readers who checked it were also AI models. The Portuguese of the author's key terms stands in round brackets beside the English at its first use in each part. The author's note calls are written [^1] ([^*] for the title note) in the English and the Portuguese; his notes follow the passages of each part, and the years in square brackets in the reference list are his. Words between <i> and </i> are the author's italics, written so in the English and the Portuguese. The reference list is kept as printed; only its Portuguese bibliographic words are put into English. Words the author quotes from other writers are put into English from his Portuguese, not taken from the works he cites. ⟨?⟩ marks a doubtful word or reading, explained in the passage's notes. Words in square brackets, such as [pensamento abissal], are Vitruvian Manager's additions. The parts follow the paper's own sections and subsections, under its headings, except the first two (“Title and abstract” and “Opening”), whose headings are Vitruvian Manager's; the passage numbers, marked VM, are Vitruvian Manager's, p. gives the page of the 2007 print, and each of the author's notes keeps his number. Translated from: Boaventura de Sousa Santos, “Para além do Pensamento Abissal: Das linhas globais a uma ecologia de saberes”, Revista Crítica de Ciências Sociais 78 (October 2007), pp. 3-46, https://journals.openedition.org/rccs/753 (https://doi.org/10.4000/rccs.753), used under the Creative Commons Attribution 4.0 International licence (https://creativecommons.org/licenses/by/4.0/). This is a translation into English made by Claude, an AI model, for Vitruvian Manager on 23 December 2026; changes were made (see the list). The author and the journal did not make, check or endorse it. This English is offered under CC BY 4.0, with the credit above.`;

test('marks-label-facts: the four served books carry the pinned labels, with every fact their records check', () => {
  assert.equal(KEY_MANUSCRIPT.text, KEY_MANUSCRIPT_TEXT, 'the manuscript key as specified');
  assert.equal(bracketSentence({ kind: 'not-on-page' }), NOT_ON_PAGE, 'the not-on-page sentence as specified');
  for (const [book, want] of [[edict, EDICT_LABEL], [stars, STARS_LABEL], [xunzi, XUNZI_LABEL], [salt, SALT_LABEL], [politik, POLITIK_LABEL], [wissenschaft, WISSENSCHAFT_LABEL], [zhenla, ZHENLA_LABEL], [paper, PAPER_LABEL]]) {
    const L = aiLabel(book);
    assert.equal(L.text, want, `${book.slug}: the label`);
    assert.equal(L.text, [L.first, L.selection, L.original, L.extra, L.notChecked, L.afterCheck, L.key, L.numbering, L.licences].filter(Boolean).join(' '), `${book.slug}: the parts in order`);
    assert.deepEqual(L.open, [L.first, L.original, L.notChecked], `${book.slug}: what the box shows first`);
    for (const ph of book.labelCheck.phrases) assert.ok(L.text.toLowerCase().includes(String(ph).toLowerCase()), `${book.slug}: the label has "${ph}"`);
    assert.equal(book.refScheme.key, L.numbering, `${book.slug}: refScheme.key is the label's numbering sentence`);
  }
});

test('marks-label-facts: the English\'s licence is in the label only where the owner decided one (the Chinese books, 5 December 2026)', () => {
  assert.equal(M.ENGLISH_CC_BY_SA, 'The English is offered under CC BY-SA 4.0.');
  for (const b of [xunzi, salt, politik, wissenschaft, zhenla]) {
    const L = aiLabel(b);
    assert.ok(L.licences.endsWith(M.ENGLISH_CC_BY_SA), `${b.slug}: the label's licences end with the English's`);
    assert.ok(L.text.endsWith(M.ENGLISH_CC_BY_SA), `${b.slug}: the label ends with it`);
  }
  for (const b of [edict, stars]) assert.ok(!aiLabel(b).text.includes('The English is offered'), `${b.slug}: no licence for its English`);
  // the paper's English is offered under CC BY 4.0, after the credit its licence asks for (the record's own sentence, BI-36)
  assert.equal(M.ENGLISH_CC_BY, 'This English is offered under CC BY 4.0, with the credit above.');
  assert.ok(aiLabel(paper).licences.endsWith(M.ENGLISH_CC_BY) && aiLabel(paper).text.endsWith(M.ENGLISH_CC_BY), 'the paper: the label ends with its English\'s licence');
  assert.ok(aiLabel(paper).licences.startsWith('Translated from: '), 'the paper: the credit comes first');
  // a licence the label has no sentence for throws, as an unknown text licence does
  // (CC BY 4.0 has its sentence since 23 December 2026, the Sousa Santos paper's: a licence with none is CC BY-NC)
  assert.throws(() => aiLabel({ ...xunzi, rights: { ...xunzi.rights, english: { ...xunzi.rights.english, licence: 'CC BY-NC 4.0' } } }), /licen/i);
});

// ---- No mark says a person checked what no person checked.
const CLAIM = /(checked|read|reviewed) by (a |the )?(person|scholar|human|editor)/i;
// The denials are no claim: the specification names "not been checked by a scholar" and "by no person"; its own
// META_AUTHORSHIP and catalogueTranslated say "not checked by a scholar", the same denial, so it is excepted too.
const DENIALS = ['not been checked by a scholar', 'not checked by a scholar', 'by no person'];
const claims = s => CLAIM.test(DENIALS.reduce((x, d) => x.split(d).join(' '), String(s)));
function strings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach(x => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach(x => strings(x, out));
  return out;
}
test('marks-no-human-claim: no mark, label or byline says a person, a scholar or an editor checked the English', () => {
  const made = '2026-11-25', r = { us: 'pd', uk: 'pd', images: 'public domain', metadata: 'CC0 1.0' };
  const all = [
    ...Object.values(M).flatMap(v => (typeof v === 'function' ? [] : strings(v))),
    M.writtenSentence(), M.writtenSentence({ from: 'a source', reviewedBy: 'person', reviewer: { name: 'A Reader', date: '5 December 2026' } }),
    M.SPOKEN_WRITTEN.read('A Reader'), M.classedAs('a class', 'a source'), M.catalogueTranslated(4), M.ORIGINAL_KEY_HEAD('Mommsen'),
    M.AI_BYLINE_TAIL(made), M.aiByline('Diocletian', made), M.aiByline('al-Ṣūfī', made, stars.sourceTranslator), M.SOURCE_TRANSLATION_TAIL(stars.sourceTranslator), M.META_RIGHTS_AI(4), M.fullPicture(29), M.pictureAlt(29),
    M.rightsOriginal('Latin and Greek', r), M.rightsOriginal('Persian', {}), M.EU_ORIGINAL_SUBJECT('Latin'), M.PICTURES_RIGHTS(r),
    ...strings(M.textCcBySa({ indexUrl: 'https://example.org/i', indexRevision: 1, contentsUrl: 'https://example.org/c', contentsRevision: 3, pages: [{ label: 'a juan', url: 'https://example.org/j', revision: 2 }], licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', changes: ['One change.'] })),
    ...['vm-addition', 'editor-conjecture', 'not-on-page'].map(kind => bracketSentence({ kind, example: '[A word.]', by: 'An Editor', scope: 'chapter 1' })),
    ...KEYS.map(k => k.text),
  ];
  const books = [edict, stars, xunzi, salt, politik, wissenschaft, zhenla, paper];
  for (const b of books) all.push(...Object.values(aiLabel(b)).flatMap(v => strings(v)));
  const bad = all.filter(claims);
  assert.deepEqual(bad, [], 'a claim of a human check');
  assert.ok(all.length > 100, `${all.length} strings read`);
  assert.ok(!claims('It has not been checked by a scholar of Latin; checked by other AI readers and by no person.'), 'the label\'s own denials are not claims');
  assert.ok(claims('This English was checked by a scholar.') && claims('read by the editor'), 'a claim is found');
  for (const b of books) assert.equal(b.translator.reviewedBy, 'ai', `${b.slug}: reviewedBy`);
  assert.throws(() => aiLabel({ ...edict, translator: { ...edict.translator, reviewedBy: 'person' } }), /person read/, 'a label for English a person read is not written yet');
  assert.throws(() => aiLabel({ ...edict, translator: { ...edict.translator, kind: 'human' } }), /kind "ai"/);
});

test('marks-doubt-key: each book takes the key of exactly its signs; a set no key lists throws', () => {
  const books = [edict, stars, xunzi, salt, politik, wissenschaft, zhenla, paper];
  const setOf = xs => [...new Set(xs)].sort();
  for (const b of books) {
    assert.deepEqual(setOf(keyFor(b.marksUsed).kinds), setOf(b.marksUsed), `${b.slug}: the key's kinds are its signs`);
    assert.deepEqual(b.marksUsed, MARK_KINDS.filter(k => b.marksUsed.includes(k)), `${b.slug}: marksUsed in MARK_KINDS order`);
  }
  assert.equal(keyFor(edict.marksUsed), KEY_DOUBT_GAP);
  assert.equal(keyFor(stars.marksUsed), KEY_MANUSCRIPT);
  assert.equal(keyFor(['doubt']), KEY_DOUBT);
  assert.equal(keyFor(['gap', 'doubt']), KEY_DOUBT_GAP, 'as a set');
  assert.throws(() => keyFor(['doubt', 'margin']), /no key/);
  assert.throws(() => keyFor([]), /no key/);
});

// ---- The grammar (2.4): one case per rule, each with its kind and what is said.
const one = (text, scope) => {
  const s = parseSigns(text, { scope });
  assert.equal(s.length, 1, `one sign in "${text}" (${scope}): ${JSON.stringify(s)}`);
  return s[0];
};
const kindSay = (text, scope = 'manuscript') => { const x = one(text, scope); return [x.kind, x.say]; };
test('grammar: the angle signs, by their bodies', () => {
  assert.deepEqual(kindSay('a ⟨?word⟩ b', 'plain'), ['doubt', 'word']);
  assert.deepEqual(kindSay('⟨? two words⟩'), ['doubt', 'two words']);
  assert.deepEqual(kindSay('⟨gap⟩', 'plain'), ['gap', 'gap']);
  assert.deepEqual(kindSay('⟨… 3 words⟩'), ['unread', '3 words unread']);
  assert.deepEqual(kindSay('⟨… 1 word⟩'), ['unread', '1 word unread']);
  assert.deepEqual(kindSay('⟨… 2⟩'), ['unread', 'words unread']);
  assert.deepEqual(kindSay('⟨… hidden by a loose slip; …⟩'), ['unread', 'words unread']);
  assert.deepEqual(kindSay('⟨…⟩'), ['unread', 'words unread']);
  assert.deepEqual(kindSay('⟨blank⟩'), ['blank', 'blank']);
  assert.deepEqual(kindSay('⟨margin: a note on the star⟩'), ['margin', 'in the margin: a note on the star']);
  assert.deepEqual(kindSay('⟨above the line: two⟩'), ['above', 'above the line: two']);
  assert.deepEqual(kindSay('⟨above the line⟩'), ['above', null]);
  assert.deepEqual(kindSay('⟨later hand⟩'), ['laterhand', null]);
  assert.deepEqual(kindSay('⟨catchword: the next word⟩'), ['catchword', null]);
  assert.deepEqual(kindSay('⟨red sign: a dot⟩'), ['red', null]);
  assert.deepEqual(kindSay('⟨short red stroke⟩'), ['red', null]);
  assert.deepEqual(kindSay('⟨a short red stroke over the word⟩'), ['red', null]);
  assert.deepEqual(kindSay('⟨two short red strokes⟩'), ['red', null]);
  assert.deepEqual(kindSay('⟨خط کوتاه سرخ⟩', 'persian'), ['red', null]);
  assert.deepEqual(kindSay('⟨struck: a word⟩'), ['other', null]);
  // nesting: a doubt inside a later hand, one level down; what is said for the outer speaks the inner
  const n = parseSigns('⟨later hand: a ⟨?on⟩ b⟩', { scope: 'manuscript' });
  assert.deepEqual(n.map(x => [x.kind, x.depth, x.s, x.e]), [['laterhand', 0, 0, 23], ['doubt', 1, 15, 20]]);
  assert.equal(n[0].say, 'in a later hand: a on b');
  assert.equal(n[1].say, 'on');
  assert.throws(() => parseSigns('a ⟨?word b', { scope: 'plain' }), /unbalanced ⟨/);
  assert.throws(() => parseSigns('a word⟩ b', { scope: 'plain' }), /unbalanced ⟩/);
});

test('grammar: red ink, braces and the square-bracket signs, by scope', () => {
  assert.deepEqual(kindSay('the (red) word'), ['red', null]);
  assert.deepEqual(kindSay('the (red, faded) word'), ['red', null]);
  assert.deepEqual(parseSigns('the (red) word', { scope: 'plain' }), [], 'no (red) in the plain scope');
  assert.deepEqual(parseSigns('the (redder) word', { scope: 'manuscript' }), []);
  const rn = parseSigns('(red ⟨?word⟩)', { scope: 'manuscript' });
  assert.deepEqual(rn.map(x => [x.kind, x.depth]), [['red', 0], ['doubt', 1]], 'an angle sign nests in (red …)');
  assert.deepEqual(kindSay('کلمه (سرخ)', 'persian'), ['red', null]);
  assert.deepEqual(parseSigns('a (سرخ) b', { scope: 'manuscript' }), [], '(سرخ) is the Persian\'s');
  // the older form, with the readers' words after a Persian comma (second reader, fidelity, fault 2)
  assert.deepEqual(kindSay('کلمه (سرخ، راست)', 'persian'), ['red', null]);
  assert.deepEqual(kindSay('کلمه (سرخ، red, faint)', 'persian'), ['red', null]);
  assert.deepEqual(parseSigns('کلمه (سرخها) b', { scope: 'persian' }), [], 'only (سرخ) and (سرخ، …)');
  assert.deepEqual(kindSay('{بسم الله}', 'persian'), ['red', null]);
  assert.deepEqual(parseSigns('{x}', { scope: 'manuscript' }), [], 'braces are the Persian\'s');
  assert.throws(() => parseSigns('{بسم', { scope: 'persian' }), /unbalanced \{/);
  const sq = [
    ['[f. 26r]', 'leaf'], ['[image 118]', 'image'], ['[continued from image 125]', 'image'], ['[continues on image 126]', 'image'],
    ['[continued from the previous image]', 'image'], ['[the table continues on image 196]', 'image'],
    ['[Line 3 continues the sentence that ends image 40.]', 'image'],
    ['[row 3]', 'row'], ['[out row o4]', 'row'], ['[outside row 2]', 'row'], ['[below row 12]', 'row'],
    ['[caption, red]', 'red'], ['[heading, red]', 'red'], ['[table title, red]', 'red'],
    ["[Editor's note: a remark.]", 'editorNote'], ['[so written; see note]', 'editorNote'], ['[as written]', 'editorNote'],
    ['[the verb is plural]', 'editorNote'], ['[a word not understood]', 'editorNote'], ['[picture]', 'editorNote'],
    ['[picture: two horse heads]', 'editorNote'], ['[Blank page.]', 'editorNote'], ['[Empty space: a line]', 'editorNote'],
    ['[margin]', 'editorNote'], ['[heading]', 'editorNote'],
  ];
  for (const [s, k] of sq) assert.deepEqual(kindSay(`a ${s} b`), [k, null], s);
  assert.deepEqual(parseSigns('the [star] of it', { scope: 'manuscript' }), [], '"[star]" is a supplied word');
  assert.deepEqual(parseSigns('the [f. 26r] [image 1]', { scope: 'plain' }), [], 'no square signs in the plain scope');
  assert.deepEqual(kindSay('[row 3]', 'persian'), ['row', null]);
  assert.deepEqual(parseSigns('[f. 26r] [caption, red]', { scope: 'persian' }), [], 'only [row n] in the Persian');
  // sorted by start, the outer first
  const order = parseSigns('[f. 1r] ⟨margin: ⟨?a⟩⟩ (red) ⟨gap⟩', { scope: 'manuscript' });
  assert.deepEqual(order.map(x => x.kind), ['leaf', 'margin', 'doubt', 'red', 'gap']);
  assert.ok(order.every((x, i) => !i || order[i - 1].s <= x.s));
  assert.throws(() => parseSigns('x', { scope: 'nowhere' }), /scope/);
  // a supplied word's brackets may hold a sign or stand in one, never cross one (second reader, code, fault 5)
  assert.throws(() => parseSigns('[a ⟨?x] y⟩', { scope: 'manuscript' }), /cross/);
  assert.throws(() => parseSigns('⟨?a [x⟩ y]', { scope: 'manuscript' }), /cross/);
  assert.deepEqual(parseSigns('[a ⟨?x⟩ y] ⟨?b [star] c⟩', { scope: 'manuscript' }).map(x => x.kind), ['doubt', 'doubt']);
});
test('signDir: a sign in the Persian runs right to left unless its first letter is Latin', () => {
  for (const [s, d] of [['{۷}', 'rtl'], ['⟨?۲⟩', 'rtl'], ['⟨…⟩', 'rtl'], ['{⟨?۸⟩}', 'rtl'], ['⟨?فرع⟩', 'rtl'], ['(سرخ)', 'rtl'], ['⟨… 3 words⟩', 'ltr'], ['⟨above the line: ب⟩', 'ltr'], ['[row 2]', 'ltr']]) assert.equal(signDir(s), d, s);
  assert.match(signHtml('ب {۷} ج', { scope: 'persian' }), /<span class="bk-doubt" data-mark="red" title="Red ink" dir="rtl">\{۷\}<\/span>/);
});

// ---- Runs, markup and the mask.
const FIXTURES = [
  ['a ⟨?word⟩ b ⟨gap⟩ (字 zi) and Greek ἀγαθός.', 'plain'],
  ['[A stage word.] X ⟨?字⟩', 'plain'],
  ['[f. 26r] the star ⟨?رامی⟩ «رامی» (Rāmī, «رامی») [row 3] (red ⟨… 2⟩) ⟨later hand: a ⟨?on⟩ b⟩ [star] [image 4]', 'manuscript'],
  ["[continued from image 125] the [caption, red] ⟨margin: ⟨?غ⟩ two⟩ & <i> \"q\" 'x'\nline [Editor's note: a remark.]", 'manuscript'],
  ['⟨above the line: x⟩ ⟨above the line⟩ ⟨blank⟩ ⟨catchword: y⟩ ⟨short red stroke⟩ ⟨struck: z⟩ ⟨… 3 words⟩', 'manuscript'],
  ['کلمه {سرخ} (سرخ) ⟨?بود⟩ [row 2] ⟨… 1 word⟩\nسطر', 'persian'],
];
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
function htmlSpans(html) {
  const out = [], stack = [];
  let plain = '', last = 0, m;
  const re = /<span([^>]*)>|<\/span>|<br>|&(amp|lt|gt|quot|#39);|[^<&]+/g;
  while ((m = re.exec(html))) {
    assert.equal(m.index, last, `the markup parses at ${last}: ${html.slice(last, last + 40)}`);
    last = re.lastIndex;
    if (m[0].startsWith('<span')) stack.push({ attrs: m[1], s: plain.length });
    else if (m[0] === '</span>') { assert.ok(stack.length, 'a </span> with no open span'); out.push({ ...stack.pop(), e: plain.length }); }
    else if (m[0] === '<br>') plain += '\n';
    else if (m[2]) plain += ENT[m[2]];
    else plain += m[0];
  }
  assert.equal(last, html.length, 'the markup parses to its end');
  assert.equal(stack.length, 0, 'every span closed');
  return { plain, out };
}
// Every span closed in order, and the spans exactly the signs and runs: a run that crossed a sign could not be closed
// in order, so it would not be found here.
function checkMarkup(text, scope, notesId = null) {
  const html = signHtml(text, { scope, notesId });
  const { plain, out } = htmlSpans(html);
  assert.equal(plain, text, 'the text is kept, every sign character visible');
  const signs = parseSigns(text, { scope }), runs = scope === 'persian' ? [] : scriptRuns(text, signs);
  const key = xs => xs.map(x => `${x.s}-${x.e}-${x.k}`).sort();
  const got = out.map(x => {
    const mark = /data-mark="([^"]+)"/.exec(x.attrs), run = /^ class="bk-run" lang="([^"]+)" dir="(ltr|rtl)"$/.exec(x.attrs);
    if (mark) {
      assert.match(x.attrs, /^ class="bk-doubt" /);
      assert.ok(x.attrs.includes(`title="${SIGN_NAMES[mark[1]].replace(/'/g, '&#39;')}"`), `${mark[1]}: its name`);
      // a direction in the Persian only: rtl, or ltr when the sign's first letter is Latin (never "auto", which sets a
      // sign with no letter, "{۷}", left to right)
      const dir = /dir="(ltr|rtl|auto)"/.exec(x.attrs)?.[1] ?? null;
      const first = /\p{L}/u.exec(text.slice(x.s, x.e))?.[0];
      assert.equal(dir, scope === 'persian' ? (first && /\p{Script=Latin}/u.test(first) ? 'ltr' : 'rtl') : null, `the direction of "${text.slice(x.s, x.e)}"`);
      const live = !!notesId && scope !== 'persian' && (mark[1] === 'doubt' || mark[1] === 'gap');
      assert.equal(x.attrs.includes(`tabindex="0" role="button" aria-controls="${notesId}" data-notes="${notesId}"`), live, `${mark[1]}: opens the notes only when it should`);
      return { s: x.s, e: x.e, k: mark[1] };
    }
    assert.ok(run, `a span is a sign or a run: ${x.attrs}`);
    return { s: x.s, e: x.e, k: `${run[1]}/${run[2]}` };
  });
  assert.deepEqual(key(got), key([...signs.map(x => ({ ...x, k: x.kind })), ...runs.map(r => ({ ...r, k: `${r.lang}/${r.dir}` }))]));
  // no run crosses a sign: each lies outside it, or inside its body
  for (const r of runs) for (const x of signs) assert.ok(r.e <= x.s || r.s >= x.e || (r.s >= x.bs && r.e <= x.be), `the run ${r.s}-${r.e} crosses the sign ${x.s}-${x.e} in "${text.slice(0, 60)}"`);
}
test('nesting: the markup closes every span in order and no run crosses a sign (fixtures, the served English, the Persian)', () => {
  for (const [text, scope] of FIXTURES) { checkMarkup(text, scope); checkMarkup(text, scope, 'notes-c01-p01'); }
  for (const c of edict.chapters) for (const p of c.paragraphs) checkMarkup(p.text, 'plain', `notes-${p.id}`);
  for (const c of stars.chapters) for (const p of c.paragraphs) checkMarkup(p.text, 'manuscript', `notes-${p.id}`);
  for (const n of stars.parts.chapters) for (const pg of read(join(PARTS, stars.slug, `c${pad2(n)}.json`)).pages) checkMarkup(pg.persian, 'persian');
});

test('maskForTags keeps the length and blanks every sign and run; scriptRuns gives the lang and dir', () => {
  for (const [text, scope] of FIXTURES) {
    const masked = maskForTags(text, { scope }), signs = parseSigns(text, { scope }), runs = scriptRuns(text, signs);
    assert.equal(masked.length, text.length);
    const blank = new Set();
    for (const x of [...signs, ...runs]) for (let i = x.s; i < x.e; i++) blank.add(i);
    for (let i = 0; i < text.length; i++) assert.equal(masked[i], blank.has(i) ? ' ' : text[i], `"${text}" at ${i}`);
  }
  const t = 'Greek ἀγαθός, Persian رامی and Han 字.';
  assert.deepEqual(scriptRuns(t, parseSigns(t, { scope: 'plain' })).map(r => [t.slice(r.s, r.e), r.lang, r.dir]), [['ἀγαθός', 'grc', 'ltr'], ['رامی', 'fa', 'rtl'], ['字', 'lzh-Hant', 'ltr']]);
  const two = 'the رامی و زبان words';
  assert.deepEqual(scriptRuns(two).map(r => two.slice(r.s, r.e)), ['رامی و زبان'], 'white space between letters of one script joins them');
  const cut = 'رامی ⟨?رامی⟩ رامی';
  assert.deepEqual(scriptRuns(cut).map(r => [r.s, r.e]), [[0, 4], [7, 11], [13, 17]], 'a run is cut at a sign');
  assert.deepEqual(scriptRuns('«رامی» «رامی»').map(r => [r.s, r.e]), [[1, 5], [8, 12]], '« » bound a run');
  assert.deepEqual(scriptRuns('𠀀字').map(r => [r.s, r.e, r.lang]), [[0, 3, 'lzh-Hant']], 'a character outside the BMP is one character');
});

// ---- What the narrator says.
const UNSAID = /[⟨⟩{}«»\p{Script=Han}\p{Script=Greek}\p{Script=Arabic}]|\[f\.|\[row|\[image|\[continue|, red\]|\[Editor's note/u;
function spokenOk(text, opts) {
  const r = spokenText(text, opts);
  assert.equal(r.map.length, r.text.length, `map and text of "${text.slice(0, 50)}"`);
  r.map.forEach((v, i) => assert.ok(!i || v >= r.map[i - 1], `the map rises in "${text.slice(0, 50)}"`));
  r.map.forEach(v => assert.ok(v >= 0 && v < text.length));
  assert.doesNotMatch(r.text, UNSAID, `nothing unsaid is said: "${r.text.slice(0, 80)}"`);
  assert.doesNotMatch(r.text, /\s\s|^\s|\s$|\(\s|\s[),;:]|[,;:]\)|\(\)/, `clean: "${r.text}"`);
  return r;
}
test('spokenText: the invariants over every sign form and over the Fixed Stars\' English; what each sign says', () => {
  for (const [text, scope] of FIXTURES) { spokenOk(text, { scope }); spokenOk(text, { scope, stage: true }); }
  for (const c of stars.chapters) for (const p of c.paragraphs) spokenOk(p.text, { scope: 'manuscript' });
  for (const c of edict.chapters) for (const p of c.paragraphs) spokenOk(p.text, { scope: 'plain' });
  assert.equal(spokenText('(Rāmī, «رامی»)', { scope: 'manuscript' }).text, '(Rāmī)');
  assert.equal(spokenText('(字 zi)', { scope: 'plain' }).text, '(zi)');
  // the denarius sign is not said (second reader, page, fault 6)
  assert.equal(spokenText('2 denarii (𐆖, the denarius, the unit)', { scope: 'plain' }).text, '2 denarii (the denarius, the unit)');
  for (const c of edict.chapters) for (const p of c.paragraphs) assert.doesNotMatch(spokenText(p.text, { scope: 'plain' }).text, /[\u{10190}-\u{101CF}]/u, p.id);
  assert.equal(spokenText('[A stage word.] X', { scope: 'plain', stage: true }).text, 'X');
  assert.equal(spokenText('[A stage word.] X', { scope: 'plain' }).text, '[A stage word.] X', 'the stage words go only when asked');
  assert.equal(spokenText('the [star] of [f. 26r] it (red) ⟨catchword: x⟩ ends', { scope: 'manuscript' }).text, 'the [star] of it ends', 'a supplied word is said; a sign with nothing to say is not');
  const d = spokenText('a ⟨?word⟩ b ⟨gap⟩ c', { scope: 'plain' });
  assert.equal(d.text, 'a word b gap c');
  assert.deepEqual(d.map.slice(2, 6), [2, 2, 2, 2], 'a sign\'s words map to its start');
  assert.equal(spokenText('⟨… 3 words⟩ and ⟨margin: two⟩', { scope: 'manuscript' }).text, '3 words unread and in the margin: two');
  assert.equal(spokenText('x ⟨later hand: a ⟨?on⟩ b⟩ y', { scope: 'manuscript' }).text, 'x in a later hand: a on b y');
});

// ---- The rights rule for translated books (3.5).
const YEAR = 2026;
const fixture = over => ({
  slug: 'fixture', author: { name: 'An Issuer', died: null }, attribution: null,
  translator: { name: 'Claude', kind: 'ai', model: 'Claude', died: null, made: '2026-11-25', reviewedBy: 'ai' },
  editors: [], era: [301, 301], eraSource: 'a dated source', edition: { published: 1893 }, rights: { english: null }, ...over,
});
test('rights: a translator of kind ai is left out, and the English carries no licence but the one the owner decided', () => {
  // a late book whose author died long enough ago: were the AI translator a person, its null death year would block
  const late = fixture({ author: { name: 'A Late Author', died: 1800, diedSource: 'a source' }, era: [1780, 1790], edition: { published: 1900 } });
  const r = checkTranslated(late, YEAR);
  assert.deepEqual(r.blocks, []);
  assert.ok(![...r.reasons, ...r.blocks].some(s => s.includes('Claude')), 'Claude is no person of the rule');
  assert.deepEqual([r.us, r.uk, r.eu], ['pd', 'pd', 'pd']);
  const licensed = checkTranslated(fixture({ rights: { english: 'CC BY 4.0' } }), YEAR);
  assert.ok(licensed.blocks.some(b => /rights\.english must be null/.test(b)), 'a licence on the English blocks');
  assert.ok(checkTranslated(fixture({ rights: {} }), YEAR).blocks.some(b => /rights\.english/.test(b)), 'so does no rights.english at all');
  for (const b of [edict, stars]) {
    assert.equal(b.rights.english, null, `${b.slug}: no licence on the English`);
    assert.ok(!JSON.stringify(b).includes('©'), `${b.slug}: no ©`);
  }
  // the licence the owner decided for the Chinese books' English (5 December 2026): CC BY-SA 4.0, its address and the
  // day, and nothing else
  const cc = { licence: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/', decided: '2026-12-05' };
  assert.deepEqual(checkTranslated(fixture({ rights: { english: cc } }), YEAR).blocks, [], 'the decided licence passes');
  for (const bad of [{ ...cc, url: 'https://creativecommons.org/licenses/by/4.0/' }, { ...cc, decided: 'today' }, { licence: cc.licence, url: cc.url }, { ...cc, note: 'x' }]) {
    assert.ok(checkTranslated(fixture({ rights: { english: bad } }), YEAR).blocks.some(b => /rights\.english/.test(b)), `${JSON.stringify(bad)} blocks`);
  }
  for (const b of [xunzi, salt]) {
    assert.deepEqual(b.rights.english, cc, `${b.slug}: the decided licence on the English`);
    assert.ok(!JSON.stringify(b).includes('©'), `${b.slug}: no ©`);
  }
  // the books of 23 December 2026 (BI-36): the same licence, decided that day under the owner's delegation; the paper's
  // English under CC BY 4.0, as its original is, with the credit (the licence route)
  for (const b of [politik, wissenschaft, zhenla]) assert.deepEqual(b.rights.english, { ...cc, decided: '2026-12-23' }, `${b.slug}: the decided licence on the English`);
  assert.deepEqual(paper.rights.english, { licence: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', decided: '2026-12-23' }, 'the paper: CC BY 4.0 on the English');
  assert.ok(checkTranslated(fixture({ rights: { english: { licence: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', decided: '2026-12-23' } } }), YEAR).blocks.some(b => /CC BY 4\.0 goes only with an original under CC BY/.test(b)), 'CC BY 4.0 on the English of a public-domain original blocks');
});
test('rights: a person the owner decided carries no words into the text is left out of the rule, by name, with the day and the reason (rights.notCarried)', () => {
  const ed = [{ name: 'An Editor', role: 'series editor', died: 1959 }];
  assert.deepEqual(checkTranslated(fixture({ editors: ed }), YEAR).blocks, ['An Editor died in 1959, so the UK and EU terms run to 31 December 2029']);
  const r = checkTranslated(fixture({ editors: ed, rights: { english: null, notCarried: [{ name: 'An Editor', decided: '2026-12-05', why: 'chose the copy' }] } }), YEAR);
  assert.deepEqual(r.blocks, []);
  assert.ok(r.reasons.includes("An Editor (series editor): carries no words into the text, by the owner's decision of 2026-12-05"), r.reasons.join(' | '));
  for (const nc of [{ name: 'An Editor', why: 'x' }, { name: 'An Editor', decided: '2026-12-05' }, { name: 'Another', decided: '2026-12-05', why: 'x' }]) {
    assert.equal(checkTranslated(fixture({ editors: ed, rights: { english: null, notCarried: [nc] } }), YEAR).blocks.length, 1, `${JSON.stringify(nc)} is no decision for An Editor`);
  }
  // the author is never left out this way
  assert.ok(checkTranslated(fixture({ author: { name: 'An Issuer', died: 1990 }, rights: { english: null, notCarried: [{ name: 'An Issuer', decided: '2026-12-05', why: 'x' }] } }), YEAR).blocks.length >= 1, 'the author');
});
test('rights: an ancient author with no death year passes only when the sourced era ends before 1700', () => {
  const ok = checkTranslated(fixture(), YEAR);
  assert.deepEqual(ok.blocks, []);
  assert.ok(ok.reasons.includes("An Issuer: no death year; the book's sourced era ends in 301, before 1700"), ok.reasons.join(' | '));
  assert.ok(checkTranslated(fixture({ era: [1650, 1720] }), YEAR).blocks.some(b => b.startsWith('An Issuer:')), 'an era ending in 1720 blocks');
  assert.ok(checkTranslated(fixture({ eraSource: '' }), YEAR).blocks.some(b => b.startsWith('An Issuer:')), 'an era with no source blocks');
  assert.ok(checkTranslated(fixture({ era: [301] }), YEAR).blocks.some(b => b.startsWith('An Issuer:')), 'an era of one year blocks');
});
test('rights: the early era clears only the author; an editor or a source translator with no death year blocks', () => {
  // an ancient author with a modern translator of the source or a modern editor whose death year is not known: the
  // era dates the work, not them (second reader, code, fault 1)
  const st = checkTranslated(fixture({ sourceTranslator: { name: 'A Source Translator', died: null }, edition: { published: null } }), YEAR);
  assert.ok(st.blocks.some(b => b.startsWith('A Source Translator ')), st.blocks.join(' | '));
  assert.deepEqual([st.uk, st.eu], ['unconfirmed', 'unconfirmed']);
  const ed = checkTranslated(fixture({ editors: [{ name: 'An Editor', died: null }] }), YEAR);
  assert.ok(ed.blocks.some(b => b.startsWith('An Editor ')), ed.blocks.join(' | '));
  assert.deepEqual([ed.uk, ed.eu], ['unconfirmed', 'unconfirmed']);
  assert.ok(!ed.blocks.some(b => b.startsWith('An Issuer')), 'the author is still cleared by the era');
});
test('rights: a death year given as text passes only when every year in it is before 1700', () => {
  const base = { era: [903, 986], eraSource: 'a source', edition: { published: null } };
  const ok = checkTranslated(fixture({ ...base, sourceTranslator: { name: 'A Translator', died: '672 AH (1273/74)' } }), YEAR);
  assert.deepEqual(ok.blocks, []);
  assert.ok(ok.reasons.some(s => s.startsWith('A Translator: died 672 AH (1273/74)')));
  assert.ok(checkTranslated(fixture({ ...base, sourceTranslator: { name: 'A Translator', died: 'died in the 1950s' } }), YEAR).blocks.some(b => b.startsWith('A Translator:')));
  assert.ok(checkTranslated(fixture({ ...base, sourceTranslator: { name: 'A Translator', died: '1650 or 1702' } }), YEAR).blocks.some(b => b.startsWith('A Translator:')));
  assert.ok(checkTranslated(fixture({ ...base, era: [1690, 1750], sourceTranslator: { name: 'A Translator', died: '1650' } }), YEAR).blocks.some(b => b.startsWith('A Translator:')), 'and the era must end before 1700');
  // a Hijri or Persian solar year is no Common Era year (second readers, step 4: code 7): 1380 AH is about 1960
  for (const died of ['1380 AH', '1380 A.H.', '1348 Sh.', '1100 H']) {
    assert.ok(checkTranslated(fixture({ ...base, sourceTranslator: { name: 'A Translator', died } }), YEAR).blocks.some(b => b.startsWith('A Translator:')), `"${died}" blocks`);
  }
  assert.deepEqual(checkTranslated(fixture({ ...base, sourceTranslator: { name: 'A Translator', died: '1000 AH' } }), YEAR).blocks, [], '1000 AH (before 1622) passes');
});
test('rights: a work with no publication year is cleared in the US only when its era ends before 1700', () => {
  const ok = checkTranslated(fixture({ era: [903, 986], edition: { published: null } }), YEAR);
  assert.equal(ok.us, 'pd');
  assert.deepEqual(ok.blocks, []);
  const late = checkTranslated(fixture({ era: [1750, 1800], edition: { published: null } }), YEAR);
  assert.equal(late.us, 'unconfirmed');
  assert.ok(late.blocks.some(b => /^no publication year/.test(b)));
  const recent = checkTranslated(fixture({ edition: { published: 1950 } }), YEAR);
  assert.equal(recent.us, 'unconfirmed');
  assert.ok(recent.blocks.some(b => /published 1950/.test(b)));
});
test('rights: a public-domain finding the record states must be one the rule bears out (nothing is filled in)', () => {
  const r = checkTranslated(fixture({ edition: { published: 1950 }, rights: { english: null, us: 'pd' } }), YEAR);
  assert.ok(r.blocks.includes('the record states us: "pd", which the rule does not bear out'), r.blocks.join(' | '));
  const eu = checkTranslated(fixture({ author: { name: 'A Late Author', died: 1800 }, era: [1780, 1790], rights: { english: null, eu: 'pd' } }), YEAR);
  assert.equal(eu.eu, 'unconfirmed', 'an EU finding needs a source for the death year');
  assert.ok(eu.blocks.some(b => /states eu/.test(b)));
  const none = checkTranslated(fixture(), YEAR);
  assert.ok(!('us' in fixture().rights) && none.us === 'pd', 'the rule computes; the record is not written to');
  const z = checkTranslated(fixture({ editors: [{ name: 'An Editor', died: 1959 }] }), YEAR);
  assert.deepEqual(z.blocks, ['An Editor died in 1959, so the UK and EU terms run to 31 December 2029']);
});
test('rights: the Edict is cleared by the rule as its record states', () => {
  const r = checkTranslated(edict);
  assert.deepEqual(r.blocks, []);
  assert.deepEqual([r.us, r.uk, r.eu], ['pd', 'pd', 'pd']);
  assert.deepEqual([edict.rights.us, edict.rights.uk, edict.rights.eu], ['pd', 'pd', 'pd'], 'as its record states');
  const s = checkTranslated(stars);
  assert.deepEqual(s.blocks, [], 'the Fixed Stars: no blocks');
  for (const b of [xunzi, salt, politik, wissenschaft, zhenla, paper]) assert.deepEqual(checkTranslated(b).blocks, [], `${b.slug}: no blocks`);
  // the paper is cleared by the licence route (its author is living): no term reckoned, no finding stated
  assert.deepEqual([checkTranslated(paper).us, checkTranslated(paper).uk, checkTranslated(paper).eu], [null, null, null], 'the paper: no public-domain finding');
  assert.ok(checkTranslated(paper).reasons.some(r => r.startsWith('CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), stated on https://journals.openedition.org/rccs/753')), checkTranslated(paper).reasons.join(' | '));
  assert.ok(checkTranslated({ ...paper, rights: { ...paper.rights, licence: { ...paper.rights.licence, name: 'CC BY-NC 4.0' } } }).blocks.length, 'a licence that is not CC BY blocks');
  assert.ok(checkTranslated({ ...paper, rights: { ...paper.rights, attribution: { ...paper.rights.attribution, authors: ['Another'] } } }).blocks.length, 'a credit to another author blocks');
  assert.ok(!['us', 'uk', 'eu'].some(k => k in stars.rights), 'the Fixed Stars states no finding (so it shows no badge)');
});

// ---- The index row (3.6).
test('index: a translated book\'s row takes the issuer\'s name, and an attribution when there is no author', () => {
  const book = {
    slug: 'a-fixture', title: 'A Fixture', shelf: 'books', author: null, attribution: 'Anonymous',
    translator: { name: 'Claude', kind: 'ai', model: 'Claude', died: null, made: '2026-11-25', reviewedBy: 'ai' }, editors: [],
    work: { published: null }, era: [100, 200], generated: '2026-12-05T00:00:00.000Z',
    chapters: [{ n: 0, words: 3, paragraphs: [{ id: 'c00-p01', kind: 'para', text: 'One two three.', terms: [] }, { id: 'c00-r02', kind: 'row', text: 'a | b | c', terms: [] }, { id: 'c00-g03', kind: 'gap', text: 'A leaf is lost.', terms: [], cause: 'lost' }] }],
  };
  const row = indexEntry(book);
  assert.equal(row.author, 'Anonymous');
  assert.equal(row.translatorKind, 'ai');
  assert.equal(row.translator, 'Claude');
  assert.equal(row.year, null);
  assert.equal(row.words, 3, 'words count the paragraphs read aloud only');
  assert.equal(row.paragraphs, 3);
  assert.deepEqual(Object.keys(row), ['slug', 'title', 'shelf', 'author', 'translator', 'translatorKind', 'year', 'era', 'words', 'chapters', 'paragraphs', 'terms', 'generated']);
  const index = read(INDEX);
  const er = index.books.find(b => b.slug === 'diocletian-edict');
  assert.equal(edict.author.role, 'issuer');
  assert.equal(er.author, edict.author.name, 'the Edict\'s row names its issuer');
  assert.equal(er.translatorKind, 'ai');
  assert.equal(er.year, 301);
  assert.equal(index.books.find(b => b.slug === stars.slug).year, null, 'the Fixed Stars has no year');
  assert.ok(!('translatorKind' in index.books.find(b => b.slug === 'the-prince')), 'a shelf book\'s row is unchanged');
  assert.equal(longDate(edict.translator.made), '25 November 2026');
  assert.equal(AI_BYLINE_TAIL(stars.translator.made), ', translated by Claude, an AI model, for Vitruvian Manager, 4 December 2026');
});

// ---- The main session's rulings R4, R5, R6, R9 and R10 (step 4 round 3), each in marks.js's words.
test('marks-byline: a book Claude translated from a translation names that translation from its own record (R4)', () => {
  const st = stars.sourceTranslator;
  assert.ok(st?.name && st?.language, 'the Fixed Stars\' record names its source translation');
  assert.equal(M.SOURCE_TRANSLATION_TAIL(st), `, from the ${st.language} translation identified as ${st.name}'s`);
  assert.equal(M.aiByline('al-Ṣūfī', stars.translator.made, st), `al-Ṣūfī, from the Persian translation identified as Naṣīr al-Dīn al-Ṭūsī's${AI_BYLINE_TAIL(stars.translator.made)}`);
  assert.equal(M.SOURCE_TRANSLATION_TAIL(edict.sourceTranslator), '', 'the Edict was translated from its original: no tail');
  assert.equal(M.aiByline('Diocletian', edict.translator.made), `Diocletian${AI_BYLINE_TAIL(edict.translator.made)}`, 'unchanged with no source translation');
  const app = readFileSync('bibliotheca/neo/app.js', 'utf8');
  assert.match(app, /SOURCE_TRANSLATION_TAIL\(b\.sourceTranslator\)/, 'the reader\'s byline takes the tail from the record');
});

test('marks-front: the Fixed Stars counts its prose words and the Edict its parts, in marks.js\'s words (R5, R6)', () => {
  const words = b => b.chapters.reduce((x, c) => x + (c.words || 0), 0);
  assert.equal(M.WORDS_PROSE, 'words of prose (tables and remarks not counted)');
  assert.equal(words(stars), 88483, 'the Fixed Stars\' front: 88,483 words of prose (the ruling\'s figure, from the chapters\' own counts)');
  assert.ok(stars.manuscript && !edict.manuscript, 'only the manuscript book says "of prose"');
  assert.equal(edict.chapters.length, 3);
  assert.equal(`${edict.chapters.length} ${M.unitWord(edict, edict.chapters.length)}`, '3 parts', 'the Edict\'s front: a selection counts parts');
  assert.equal(M.unitWord(stars, 48), 'chapters');
  assert.equal(M.unitWord(stars, 1), 'chapter');
  const app = readFileSync('bibliotheca/neo/app.js', 'utf8');
  assert.match(app, /unitWord\(b, nc\)/, 'the front takes the unit from marks.js');
  assert.match(app, /esc\(WORDS_PROSE\)/, 'and the prose words');
});

test('marks-gap-cause: every gap\'s cause has its words in marks.js (R9)', () => {
  const causes = new Set(stars.chapters.flatMap(c => c.paragraphs).filter(p => p.kind === 'gap').map(p => p.cause));
  assert.deepEqual([...causes].sort(), ['lost', 'never-copied', 'repeat-photo']);
  for (const c of causes) assert.ok(typeof M.GAP_CAUSE[c] === 'string' && M.GAP_CAUSE[c].length > 5, `${c}: words`);
  assert.deepEqual(M.GAP_CAUSE, { lost: 'Lost from this copy', 'never-copied': 'Never copied into this copy', 'repeat-photo': 'A repeated photograph' });
});

test('marks-public-domain: Augmented Books\' page and llms.txt call the original texts public domain, not every book (R10)', async () => {
  const html = readFileSync('bibliotheca/neo/index.html', 'utf8');
  assert.equal(M.ORIGINAL_TEXTS_PD, 'whose original texts are public domain');
  assert.ok(html.includes(`content="Classics ${M.ORIGINAL_TEXTS_PD}, read on screen:`), 'the description');
  // the dek's first sentence is Books' line (order step 5: marks.js SHELVES, which the page writes for the open shelf)
  assert.ok(html.includes(`<p class="prp-dek"><span id="shelf-line">Classics ${M.ORIGINAL_TEXTS_PD}, read on screen.</span>`), 'the dek');
  assert.ok(!/public-domain classics|public-domain books/i.test(html), 'no "public-domain classics"');
  const { llmsTxt } = await import('../integration/scripts/llms.mjs');
  const txt = llmsTxt({ datasets: [] });
  assert.ok(txt.includes(`a reading room of books ${M.ORIGINAL_TEXTS_PD}, with the Master Index's terms`), 'llms.txt\'s Bibliotheca line');
  assert.ok(!/public-domain books/i.test(txt));
});
