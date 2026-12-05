// Bibliotheca's marks (order step 3, the marks design of 4 December 2026, VM-MARKS-DESIGN-4DEC.md; built in step 4):
// the one table of the words every page, script and served file takes its mark wording from, the label of a book
// Claude translated (built from the book's own fields, so no two books can drift apart), and the doubt signs: their
// grammar, their key, their markup and what the narrator says for them. Plain JavaScript with no imports and no DOM, so
// the build (node) and the pages (the browser) read the same words and the same grammar, as lib/sources.js does.
//
// The marks:
//   (a) "Written by AI": text an AI model wrote for VM (a summary, a note), its chip and its sentence;
//   (b) "Translated by AI": the label at the top of a book Claude translated, its chip, its byline, its spoken form,
//       the catalogue's and the Master Index's lines;
//   (c) the context mark "!" (its strings only; the component is step 5's);
//   (e) numbering: a passage's ref and the label's numbering key.
// Wording the design gives is here verbatim; wording step 4 added for the reader's interface is marked "step 4's
// wording" below and waits for the main session's word (the architect's specification, 10.3).
//
// The doubt signs stay visible in the text exactly as the key prints them, so a copy keeps them. parseSigns finds them
// by scope:
//   'plain'       the Edict's and the Chinese books' English: ⟨…⟩ only;
//   'manuscript'  the Book of the Fixed Stars' English: ⟨…⟩, (red …) and the square-bracket signs ([f. 26r], [image n],
//                 [row n], [caption, red], [Editor's note: …] and the other remarks); a square bracket that is none of
//                 these is a supplied word ("[star]"), not a sign: it is shown and spoken;
//   'persian'     the Fixed Stars' Persian lines and table strings: ⟨…⟩, (red …) and (سرخ), {…} and [row n].
// The parser never runs on notes, glossaries, picture descriptions, the introduction, the label, the Edict's original
// (Mommsen's own signs stay text) or the Chinese originals.

/* ---------- (a) "Written by AI" ---------- */
export const WRITTEN_BY_AI = 'Written by AI';
export function writtenSentence({ from = null, reviewedBy = 'none', reviewer = null } = {}) {
  return `Written for Vitruvian Manager by an AI model (Claude)${from ? `, from ${from}` : ''}; ${reviewedBy === 'person' && reviewer?.name && reviewer?.date ? `read before publication by ${reviewer.name} on ${reviewer.date}` : 'no person checked it'}.`;
}
export const HOME_LINE_HEAD = 'Written by AI.';
export const HOME_LINE = 'Some text in Bibliotheca was written for Vitruvian Manager by an AI model (Claude): the English of the books marked "Translated by AI", with their introductions and notes, and any note or summary marked "Written by AI". Each is marked where it appears and says whether any person checked it. The primary- and secondary-source tags are AI judgements too, and say so where they appear. The books\' original texts come from the editions and manuscripts named on their pages; each page says who typed or read them.';
export const SPOKEN_WRITTEN = {
  before: 'The next passage was written by an AI model, Claude,',
  none: 'and no person checked it.',
  read: name => `and was read before publication by ${name}.`,
};
export const CATALOGUE_WRITTEN = 'Text marked "Written by AI" was written for Vitruvian Manager by an AI model (Claude); each such record carries authorship "ai" and says whether a person read it.';

/* ---------- (c) the context mark ---------- */
export const CONTEXT_NAME = 'Context note';
export const CONTEXT_SENTENCE = 'Bibliotheca carries this text as a source for study and comparison, not as an endorsement of it.';
export const classedAs = (text, source) => `Classed as ${text} by ${source}.`;
export const RESTRICTED_LINE = 'Whether this text may lawfully be published or read in each country has not yet been checked.';

/* ---------- (b) "Translated by AI" ---------- */
export const TRANSLATED_BY_AI = 'Translated by AI';
export const SHELF_SUFFIX = ' · Translated by AI';
export const SPOKEN_LABEL = 'This English was made by an AI model, Claude, for Vitruvian Manager. No scholar has checked it.';
export const META_AUTHORSHIP = 'Translated by an AI model (Claude) for Vitruvian Manager; not checked by a scholar';
export const LAKE_AI = 'English by AI';
export const OMNI_AI = ' · translated by AI';
export const catalogueTranslated = n => `${n} books are English translations made for Vitruvian Manager by an AI model (Claude), not checked by a scholar; each says so at its top and in its record (translator.kind "ai").`;
export const ORIGINAL_BADGE = 'Original text public domain';
export const TRANSLATION_HEAD = 'Translation.';
export const PICTURES_HEAD = 'Pictures.';
export const ORIGINAL_KEY_HEAD = ed => `${ed}'s signs.`;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** An ISO date ("2026-11-25", or a full time) as the en-GB long date in UTC: "25 November 2026". */
export function longDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  if (!m) throw new Error(`longDate: "${iso}" is not an ISO date`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
export const AI_BYLINE_TAIL = made => `, translated by Claude, an AI model, for Vitruvian Manager, ${longDate(made)}`;
/** After the author, a book translated from an earlier translation names it (R4, step 4 round 3), from its record's
    sourceTranslator: ", from the Persian translation identified as Naṣīr al-Dīn al-Ṭūsī's". */
export const SOURCE_TRANSLATION_TAIL = st => (st?.name && st?.language ? `, from the ${st.language} translation identified as ${st.name}'s` : '');
export const aiByline = (author, made, sourceTranslator = null) => author + SOURCE_TRANSLATION_TAIL(sourceTranslator) + AI_BYLINE_TAIL(made);

/* ---------- step 4's wording for the reader (the architect's specification, 10.3: for the main session's word) ---------- */
export const LABEL_MORE = 'The full label, with its key';
export const INTRO_HEAD = 'Introduction';
export const NOTES_HEAD = 'Notes';
export const UNTAGGED = "This book is not marked with the Master Index's terms yet.";
export const META_RIGHTS_AI = k => `${k} translated by AI: rights on each book's page`;
/** What the reading room holds, said of every book without calling an English made by AI public domain (R10, step 4
    round 3): neo/index.html's description and heading and llms.txt take these words. */
export const ORIGINAL_TEXTS_PD = 'whose original texts are public domain';
/** A gap's cause in words, before its text (R9, step 4 round 3), one phrase per cause value the builder gives. */
export const GAP_CAUSE = { lost: 'Lost from this copy', 'never-copied': 'Never copied into this copy', 'repeat-photo': 'A repeated photograph' };
/** The book front's count of words: the manuscript's counts its prose only (R5). */
export const WORDS_PROSE = 'words of prose (tables and remarks not counted)';
/** The unit a translated book's front counts (R6): a book whose units are a selection counts parts, not chapters. */
export const unitWord = (b, n) => `${b?.selection ? 'part' : 'chapter'}${n === 1 ? '' : 's'}`;
export const SHOW_PICTURE = 'Show the picture';
export const fullPicture = n => `Full picture (image ${n})`;
export const pictureAlt = n => `Image ${n} of the manuscript`;
export const SIGN_NAMES = {
  doubt: 'Doubtful reading', gap: 'Gap in the source', unread: 'Words not read', blank: 'Left blank',
  margin: 'In the margin', above: 'Above the line', laterhand: 'In a later hand', catchword: 'Catchword',
  red: 'Red ink', row: "Vitruvian Manager's row label", leaf: 'Leaf number', image: 'Image of the scan',
  editorNote: "Vitruvian Manager's remark", other: 'What is on the page',
};

/** "a", "a and b", "a, b and c" (no comma before "and", as the labels have it). */
export const listAnd = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** The CC BY-SA credit of a Chinese book's text, as segments [{ text, href? }] a page links: "The Chinese text: Chinese
    Wikisource and its contributors, index page (revision R), contents page (revision C) and {each juan page with its
    revision}, under CC BY-SA 4.0 ({licenceUrl}). Changes: {changes}". indexUrl may be null (a book whose edition is one
    juan page), and contentsUrl (the Xunzi's edition.contents, with its revision); a page is { label, url, revision }
    (label: the juan as the edition names it). */
export function textCcBySa({ indexUrl = null, indexRevision = null, contentsUrl = null, contentsRevision = null, pages = [], licenceUrl, changes = [] } = {}) {
  const out = [{ text: 'The Chinese text: Chinese Wikisource and its contributors, ' }];
  const items = [];
  if (indexUrl) items.push([{ text: 'index page', href: indexUrl }, { text: indexRevision != null ? ` (revision ${indexRevision})` : '' }]);
  if (contentsUrl) items.push([{ text: 'contents page', href: contentsUrl }, { text: contentsRevision != null ? ` (revision ${contentsRevision})` : '' }]);
  for (const p of pages) items.push([{ text: String(p.label ?? p.juan ?? 'the juan page'), href: p.url }, { text: p.revision != null ? ` (revision ${p.revision})` : '' }]);
  items.forEach((it, i) => {
    if (i) out.push({ text: i === items.length - 1 ? ' and ' : ', ' });
    out.push(...it.filter(s => s.text));
  });
  out.push({ text: ', under ' }, { text: 'CC BY-SA 4.0', href: licenceUrl }, { text: ` (${licenceUrl}).` });
  if (changes.length) out.push({ text: ` Changes: ${changes.join(' ')}` });
  return out;
}
/** The original text's own rights, the 'pd' findings for the US and the UK only: never "null". */
export function rightsOriginal(names, r = {}) {
  const where = [r.us === 'pd' && 'the United States', r.uk === 'pd' && 'the United Kingdom'].filter(Boolean);
  return `The ${names} text and its edition: ${where.length ? `public domain in ${listAnd(where)}.` : 'no public-domain finding is recorded for it here.'}`;
}
export const EU_ORIGINAL_SUBJECT = names => `the ${names} text`;
export const PICTURES_RIGHTS = r => `Page pictures: ${r.images}. Catalogue description: ${r.metadata}.`;
/** The picture addresses of image n (book.pictures: the Fixed Stars'): {NNNN} is n − 1 in four digits (image 29 is
    _0028, as the book's iiif field states). */
export function pictureUrls(pictures, n) {
  const id = String(n - 1).padStart(4, '0');
  const fill = s => String(s).split('{service}').join(pictures.service).split('{NNNN}').join(id);
  return { small: fill(pictures.small), full: fill(pictures.full) };
}

/* ---------- the doubt signs: kinds and keys ---------- */
export const MARK_KINDS = ['doubt', 'gap', 'unread', 'blank', 'margin', 'above', 'laterhand', 'catchword', 'red', 'row', 'leaf', 'image', 'editorNote', 'other'];
export const KEY_DOUBT = { kinds: ['doubt'], text: "⟨?⟩ marks a doubtful word or reading, explained in the passage's notes." };
export const KEY_DOUBT_GAP = { kinds: ['doubt', 'gap'], text: "⟨?⟩ marks a doubtful word or reading and ⟨gap⟩ a gap in the source, each explained in the passage's notes." };
export const KEY_MANUSCRIPT = {
  kinds: ['doubt', 'unread', 'blank', 'margin', 'above', 'laterhand', 'catchword', 'red', 'row', 'image', 'editorNote', 'other'],
  text: '⟨?⟩ marks a doubtful reading, with the Persian as read in the note; ⟨…⟩ or ⟨… 3 words⟩ words that could not be read; ⟨blank⟩ a space or cell the scribe left empty; ⟨margin: …⟩, ⟨above the line: …⟩, ⟨later hand: …⟩ and ⟨catchword: …⟩ writing outside the main lines; (red) words in red ink, as {…} and (سرخ) do in the Persian and labels such as [caption, red] in the English, though not every word in red ink is marked; [row n] Vitruvian Manager\'s count of a table row whose number is empty, and [out row n], [outside row n], [outside n], [below row n] and [row oN] are the same readers\' labels for other rows; other words in ⟨ ⟩ say what else is on the page, such as a struck word.',
};
export const KEYS = [KEY_DOUBT, KEY_DOUBT_GAP, KEY_MANUSCRIPT];
/** The key whose kinds are the book's marksUsed, as a set; throws when none is. */
export function keyFor(marksUsed) {
  const want = new Set(marksUsed || []);
  const k = KEYS.find(x => x.kinds.length === want.size && x.kinds.every(y => want.has(y)));
  if (!k) throw new Error(`no key lists exactly the signs ${[...want].join(', ') || '(none)'}`);
  return k;
}
/** What the square brackets of a book's English mean (book.brackets). */
export function bracketSentence(b) {
  if (!b) return '';
  if (b.kind === 'vm-addition') return `Words in square brackets, such as ${b.example}, are Vitruvian Manager's additions.`;
  if (b.kind === 'editor-conjecture') return `In ${b.scope}, words in square brackets rest on ${b.by}'s conjecture.`;
  if (b.kind === 'not-on-page') return "Words in square brackets are not on the page and stand only where the sentence cannot be read without them; [Editor's note: …] is Vitruvian Manager's, and so are the other bracketed remarks on the page or its reading, such as [so written; see note] or [picture: …], and the pointers [continued from image 125] and [continues on image 126].";
  throw new Error(`brackets of kind "${b.kind}" have no sentence`);
}

/* ---------- the label ---------- */
const NUMBERING = {
  'work-chapter+vm': () => "Chapter numbers are the work's own; passage numbers, marked VM, are Vitruvian Manager's.",
  editor: n => `Numbers are ${n.editor}'s: his sections in the preamble (${n.sections}) and his chapter and line in chapters ${n.chapters}.`,
  foliation: () => "Leaf numbers [f. 26r] follow the manuscript's pencil foliation, counted on from the nearest numbered leaf where none is visible; [image 118] is the scan's image number.",
};
const LICENCES = { 'cc-by-sa-wikisource': 'The Chinese text is from Chinese Wikisource under CC BY-SA 4.0; credits, revisions and changes are given below the text.' };
/** The English's own licence, where the record gives one (rights.english: the Xunzi's and the Salt and Iron's, by the
    owner's decision of 5 December 2026): the design's sentence (VM-MARKS-DESIGN-4DEC.md, C2), after the licences. A book
    whose rights.english is null says nothing of the English's rights. */
export const ENGLISH_CC_BY_SA = 'The English is offered under CC BY-SA 4.0.';
export const ENGLISH_LICENCES = { 'CC BY-SA 4.0': ENGLISH_CC_BY_SA };

/** The label of a book Claude translated, from its fields: { first, selection, original, extra, notChecked,
    afterCheck, key, numbering, licences, open, rest, text }. open is what the box shows at first view, rest what its
    details hold; text is the whole, in the order of the parts. Throws for a book that is not an AI translation, or one
    whose record says a person read it (that label is not written yet). */
export function aiLabel(book) {
  const t = book?.translator;
  if (t?.kind !== 'ai') throw new Error(`${book?.slug}: aiLabel is for a book whose translator is of kind "ai"`);
  if (t.reviewedBy === 'person') throw new Error(`${book.slug}: a label for English a person read is not written yet`);
  const F = book.labelFacts || {}, A = book.apparatus || [];
  const first = `This English${A.length ? `, with its ${listAnd(A)},` : ''} was made by Claude, an AI model, for Vitruvian Manager on ${longDate(t.made)}, from ${book.edition.citation}.`;
  const selection = book.selection?.text ? `It is a selection: ${book.selection.text}.` : '';
  const o = F.original || {}, checked = o.checked ?? book.original?.checked;
  const original = o.kind === 'wikisource-typing' ? `The ${o.lang} is Wikisource's typing, marked there as not yet proofread; ${checked}.`
    : o.kind === 'ai-transcription' ? `The ${o.lang} were typed by the same AI model from pictures of the ${o.printYear} print, keeping ${o.editor}'s own signs; ${checked}.`
      : o.kind === 'ai-reading' ? `The ${o.lang} text shown is Claude's reading of those pictures, checked by other AI readers and by no person; its signs are Vitruvian Manager's, as in the key.`
        : (() => { throw new Error(`${book.slug}: no original sentence for "${o.kind}"`); })();
  const extra = (F.extra || []).join(' ');
  const notChecked = `It has not been checked by a scholar of ${book.language.scholarOf}; the readers who checked it were also AI models.`;
  const afterCheck = (F.afterCheck || []).join(' ');
  const key = keyFor(book.marksUsed).text + (book.brackets ? ' ' + bracketSentence(book.brackets) : '');
  const nk = typeof F.numbering === 'string' ? F.numbering : F.numbering?.kind;
  if (!NUMBERING[nk]) throw new Error(`${book.slug}: no numbering sentence for "${nk}"`);
  const numbering = NUMBERING[nk](F.numbering);
  const textLicence = F.licences == null ? '' : typeof F.licences === 'string' ? LICENCES[F.licences] : F.licences.text;
  if (textLicence === undefined) throw new Error(`${book.slug}: no licence sentence for "${F.licences}"`);
  const en = book.rights?.english ?? null;
  const englishLicence = en == null ? '' : ENGLISH_LICENCES[en.licence];
  if (englishLicence === undefined) throw new Error(`${book.slug}: no sentence for the English's licence "${en.licence}"`);
  const licences = [textLicence, englishLicence].filter(Boolean).join(' ');
  const open = [first, original, notChecked];
  const rest = [selection, extra, afterCheck, key, numbering, licences].filter(Boolean);
  const text = [first, selection, original, extra, notChecked, afterCheck, key, numbering, licences].filter(Boolean).join(' ');
  return { first, selection, original, extra, notChecked, afterCheck, key, numbering, licences, open, rest, text };
}

/* ---------- the doubt signs: the grammar ---------- */
const OPEN = '⟨', CLOSE = '⟩';
const LEAF = /^\[f\. [^\]]+\]$/;
const IMAGE = /^\[(image \d+|continued from image \d+|continues on image \d+|continued from the previous image|the table continues on image \d+|Line \d+ continues the sentence that ends image \d+\.)\]$/;
const ROW = /^\[(row|out row|outside row|outside|below row) o?\d+\]$/;
const RED = /^\[(heading|caption|sub-heading|table title), red\]$/;
const EDITOR = /^\[(Editor's note: .*|heading|(so|as) written.*|.*; see note|the verb is .*|a word not understood.*|picture(: .*)?|Blank page\.|Empty space: .*|Red label on the beam.*|A closing mark follows: .*|margin)\]$/s;
const SCOPES = new Set(['plain', 'manuscript', 'persian']);

// What an angle sign is, by its body, and what is said for it (null: nothing).
function angleKind(body, scope) {
  const say = x => spokenText(String(x).trim(), { scope }).text;
  let m;
  if (body.startsWith('?')) return ['doubt', say(body.slice(1))];
  if (body.trim() === 'gap') return ['gap', 'gap'];
  if ((m = /^…\s+(\d+)\s+words?$/.exec(body))) return ['unread', `${m[1]} word${+m[1] === 1 ? '' : 's'} unread`];
  if (body.startsWith('…')) return ['unread', 'words unread'];
  if (/^blank(?![\p{L}])/u.test(body)) return ['blank', 'blank'];
  if ((m = /^margin:/.exec(body))) return ['margin', 'in the margin: ' + say(body.slice(m[0].length))];
  if ((m = /^above the line(:?)/.exec(body))) return ['above', m[1] ? 'above the line: ' + say(body.slice(m[0].length)) : null];
  if (/^later hand/.test(body)) { const k = body.indexOf(':'); return ['laterhand', k < 0 ? null : 'in a later hand: ' + say(body.slice(k + 1))]; }
  if (/^catchword:/.test(body)) return ['catchword', null];
  if (/^red sign:/.test(body) || /^(a |two )?short red stroke/.test(body) || body.startsWith('خط کوتاه سرخ')) return ['red', null];
  return ['other', null];
}
// A square bracket's kind in a scope, or null when it is no sign (a supplied word).
function squareKind(s, scope) {
  if (scope === 'persian') return ROW.test(s) ? 'row' : null;
  if (LEAF.test(s)) return 'leaf';
  if (IMAGE.test(s)) return 'image';
  if (ROW.test(s)) return 'row';
  if (RED.test(s)) return 'red';
  if (EDITOR.test(s)) return 'editorNote';
  return null;
}

/** The signs of a text in a scope: [{ s, e, kind, say, depth, bs, be }], sorted by s with the outer before the inner
    (s, e: UTF-16 offsets of the whole sign, its delimiters included; bs, be: its body, inside the delimiters; say: what
    the narrator says for it, or null; depth: how many signs it stands inside). An unbalanced ⟨ or ⟩ (or { or } in the
    Persian), or two signs that cross, throws. */
export function parseSigns(text, { scope = 'manuscript' } = {}) {
  if (!SCOPES.has(scope)) throw new Error(`parseSigns: unknown scope "${scope}"`);
  const t = String(text ?? ''), raw = [], squares = []; // squares: the supplied words' brackets, which are no signs
  const balanced =(open, close, type) => {
    const stack = [];
    for (let i = 0; i < t.length; i++) {
      if (t[i] === open) stack.push(i);
      else if (t[i] === close) {
        if (!stack.length) throw new Error(`unbalanced ${close} at ${i} in "${t.slice(Math.max(0, i - 40), i + 20)}"`);
        const s = stack.pop();
        raw.push({ s, e: i + 1, bs: s + 1, be: i, type });
      }
    }
    if (stack.length) throw new Error(`unbalanced ${open} at ${stack[0]} in "${t.slice(Math.max(0, stack[0] - 20), stack[0] + 40)}"`);
  };
  balanced(OPEN, CLOSE, 'angle');
  if (scope !== 'plain') {
    for (const m of t.matchAll(/\(red(?:\)|[ ,;][^()]*\))/g)) raw.push({ s: m.index, e: m.index + m[0].length, bs: m.index + 4, be: m.index + m[0].length - 1, type: 'red' });
    for (const m of t.matchAll(/\[[^[\]]*\]/g)) {
      const kind = squareKind(m[0], scope);
      if (kind) raw.push({ s: m.index, e: m.index + m[0].length, bs: m.index + 1, be: m.index + m[0].length - 1, type: 'square', kind });
      else squares.push([m.index, m.index + m[0].length]);
    }
  }
  if (scope === 'persian') {
    // "(سرخ)", and the older form with the readers' words after a comma ("(سرخ، راست)": red, and where or how faint),
    // which the conventions keep for marks that record a position or a faded state
    for (const m of t.matchAll(/\(سرخ(?:\)|[،,;][^()]*\))/g)) raw.push({ s: m.index, e: m.index + m[0].length, bs: m.index + 1, be: m.index + m[0].length - 1, type: 'red', fixed: true });
    balanced('{', '}', 'brace');
  }
  raw.sort((a, b) => a.s - b.s || b.e - a.e);
  // nesting: each sign lies inside the open ones it starts in, wholly; a crossing throws
  const open = [];
  for (const x of raw) {
    while (open.length && open.at(-1).e <= x.s) open.pop();
    const p = open.at(-1);
    if (p && (x.e > p.e || x.s < p.bs || x.e > p.be)) throw new Error(`signs cross at ${x.s} in "${t.slice(Math.max(0, x.s - 30), x.e + 10)}"`);
    x.depth = open.length;
    open.push(x);
  }
  // a supplied word's brackets may hold a sign or stand inside one, never cross one ("[a ⟨?x] y⟩")
  for (const [s, e] of squares) {
    const x = raw.find(r => (s < r.s && e > r.s && e < r.e) || (s > r.s && s < r.e && e > r.e));
    if (x) throw new Error(`signs cross at ${s} in "${t.slice(Math.max(0, s - 30), e + 10)}"`);
  }
  return raw.map(x => {
    let kind, say = null;
    if (x.type === 'angle') [kind, say] = angleKind(t.slice(x.bs, x.be), scope);
    else if (x.type === 'square') kind = x.kind;
    else kind = 'red';
    return { s: x.s, e: x.e, kind, say, depth: x.depth, bs: x.fixed ? x.e : x.bs, be: x.fixed ? x.e : x.be };
  });
}

/** Original-script runs inside the English: [{ s, e, lang, dir }]. A run is a stretch of Han, Greek or Arabic letters
    (with their marks and joiners), white space and punctuation between two letters of the same script joining them;
    a run never crosses a sign's start, end or delimiters, so each nests inside its innermost sign. */
export const SCRIPT_LANG = { Han: 'lzh-Hant', Greek: 'grc', Arabic: 'fa' };
const SCRIPTS = [['Han', /\p{Script=Han}/u], ['Greek', /\p{Script=Greek}/u], ['Arabic', /\p{Script=Arabic}/u]];
const scriptOf = c => { if (!/[\p{L}\p{N}]/u.test(c)) return null; for (const [k, re] of SCRIPTS) if (re.test(c)) return k; return null; };
// « » bound a run (the English quotes the Persian in them), so they never join two runs and stay outside each
const EXTEND = /[\p{M}‌‍]/u, JOIN = /(?![«»])[\s\p{P}ـ‎‏]/u;
export function scriptRuns(text, signs = null) {
  const t = String(text ?? ''), n = t.length;
  const sg = signs || parseSigns(t);
  const region = new Int32Array(n).fill(-1); // the innermost sign whose body holds the character; -2: a delimiter
  [...sg].map((x, i) => ({ ...x, i })).sort((a, b) => a.depth - b.depth).forEach(x => {
    region.fill(-2, x.s, x.e);
    if (x.be > x.bs) region.fill(x.i, x.bs, x.be);
  });
  const out = [];
  const at = i => (t.codePointAt(i) > 0xffff ? t.slice(i, i + 2) : t[i]); // a whole character, astral ones included
  for (let i = 0; i < n;) {
    const ch = at(i);
    const sc = region[i] === -2 ? null : scriptOf(ch);
    if (!sc) { i += ch.length; continue; }
    let last = i + ch.length - 1;
    for (let j = i + ch.length; j < n;) {
      if (region[j] !== region[i]) break;
      const c = at(j);
      if (scriptOf(c) === sc) { last = j + c.length - 1; j += c.length; continue; }
      if (EXTEND.test(c) && j === last + 1) { last = j + c.length - 1; j += c.length; continue; }
      if (JOIN.test(c) || EXTEND.test(c)) { j += c.length; continue; }
      break;
    }
    out.push({ s: i, e: last + 1, lang: SCRIPT_LANG[sc], dir: sc === 'Arabic' ? 'rtl' : 'ltr' });
    i = last + 1;
  }
  return out;
}

/** The direction of a sign in the Persian: left to right when its first letter is Latin (the readers' English,
    "⟨… 3 words⟩", "⟨above the line: …⟩"), right to left otherwise, a sign with no letter at all ("{۷}", "⟨?۲⟩",
    "⟨…⟩") included, so its "?" and its delimiters stand as those of a sign of Persian letters do. ("auto" would set a
    sign with no letter left to right.) */
export function signDir(sign) {
  const m = /\p{L}/u.exec(String(sign ?? ''));
  return m && /\p{Script=Latin}/u.test(m[0]) ? 'ltr' : 'rtl';
}

const escChar = c => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : c === "'" ? '&#39;' : c === '\n' ? '<br>' : c);
const attr = s => String(s).replace(/[&<>"']/g, escChar);
/** The text as HTML with its signs and runs marked: escaped, "\n" as <br>, each sign a <span class="bk-doubt"> whose
    characters stay visible, each original-script run a <span class="bk-run" lang dir> (none in the Persian). A doubt or
    gap sign outside the Persian opens the passage's notes (notesId) when one is given. */
export function signHtml(text, { scope = 'manuscript', notesId = null } = {}) {
  const t = String(text ?? '');
  const signs = parseSigns(t, { scope });
  const runs = scope === 'persian' ? [] : scriptRuns(t, signs);
  const spans = [
    ...signs.map(x => {
      const live = notesId && scope !== 'persian' && (x.kind === 'doubt' || x.kind === 'gap');
      return { s: x.s, e: x.e, o: 0, tag: `<span class="bk-doubt" data-mark="${x.kind}" title="${attr(SIGN_NAMES[x.kind])}"${scope === 'persian' ? ` dir="${signDir(t.slice(x.s, x.e))}"` : ''}${live ? ` tabindex="0" role="button" aria-controls="${attr(notesId)}" data-notes="${attr(notesId)}"` : ''}>` };
    }),
    ...runs.map(r => ({ s: r.s, e: r.e, o: 1, tag: `<span class="bk-run" lang="${r.lang}" dir="${r.dir}">` })),
  ].sort((a, b) => a.s - b.s || b.e - a.e || a.o - b.o);
  let html = '', k = 0;
  const stack = [];
  for (let i = 0; i <= t.length; i++) {
    while (stack.length && stack.at(-1).e === i) { stack.pop(); html += '</span>'; }
    if (i === t.length) break;
    while (k < spans.length && spans[k].s === i) { stack.push(spans[k]); html += spans[k].tag; k++; }
    html += escChar(t[i]);
  }
  return html;
}

/** The text with every character of a sign (delimiters included) and of an original-script run made a space: the same
    length, so a tagger's offsets on it are offsets into the text, and no term can fall in or across a sign. */
export function maskForTags(text, { scope = 'manuscript' } = {}) {
  const t = String(text ?? ''), signs = parseSigns(t, { scope });
  const a = Array.from({ length: t.length }, (_, i) => t[i]);
  for (const x of [...signs, ...scriptRuns(t, signs)]) for (let i = x.s; i < x.e; i++) a[i] = ' ';
  return a.join('');
}

/** What the narrator says for a translated book's English: { text, map }, map[i] the offset in the text of spoken
    character i (a substituted word maps to its sign's first offset). Dropped: signs with nothing to say, the
    original-script runs (with any « » left holding only white space) and, with stage, a leading "[…]" (the Salt and
    Iron's stage words). Substituted: what each other sign says ("⟨?word⟩" is "word", "⟨gap⟩" is "gap"). White space is
    collapsed as narrate.js does, and no space stands after "(" or before ")", ",", ";" or ":", no ",", ";" or ":"
    before ")", and no empty "()". */
// The Roman symbols (U+10190 to U+101CF: the denarius sign 𐆖 of the Edict's English), which a voice cannot say
const ANCIENT_SYMBOL = /^[\u{10190}-\u{101CF}]/u;
export function spokenText(text, { stage = false, scope = 'manuscript' } = {}) {
  const t = String(text ?? '');
  const signs = parseSigns(t, { scope });
  const runs = scriptRuns(t, signs);
  let start = 0;
  if (stage) { const m = /^\[[^\]]*\]\s*/.exec(t); if (m) start = m[0].length; }
  const topSign = new Map(signs.filter(x => x.depth === 0).map(x => [x.s, x]));
  const runAt = new Map(runs.map(r => [r.s, r]));
  let out = []; // [character, offset]
  for (let i = start; i < t.length;) {
    const x = topSign.get(i);
    if (x) { if (x.say != null) for (const c of x.say) out.push([c, x.s]); i = x.e; continue; }
    const r = runAt.get(i);
    if (r) { i = r.e; continue; }
    if (ANCIENT_SYMBOL.test(t.slice(i, i + 2))) { i += 2; continue; } // "𐆖", the denarius sign: not said
    out.push([t[i], i]); i++;
  }
  const ws = c => /\s/.test(c);
  // « » that hold only white space once their run is gone
  for (let changed = true; changed;) {
    changed = false;
    for (let a = 0; a < out.length; a++) {
      if (out[a][0] !== '«') continue;
      let b = a + 1;
      while (b < out.length && ws(out[b][0])) b++;
      if (b < out.length && out[b][0] === '»') { out.splice(a, b - a + 1); changed = true; break; }
    }
  }
  const collapse = list => {
    const res = [];
    let pend = null;
    for (const p of list) {
      if (ws(p[0])) { if (res.length) pend = p; continue; }
      if (pend) { res.push([' ', pend[1]]); pend = null; }
      res.push(p);
    }
    return res;
  };
  out = collapse(out);
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const c = out[i][0], next = out[i + 1]?.[0], prev = out[i - 1]?.[0];
      if (c === ' ' && (prev === '(' || [')', ',', ';', ':'].includes(next))) { out.splice(i, 1); changed = true; break; }
      if ([',', ';', ':'].includes(c) && next === ')') { out.splice(i, 1); changed = true; break; }
      if (c === '(' && next === ')') { out.splice(i, 2); changed = true; break; }
      if (c === '(' && [',', ';', ':'].includes(next)) { out.splice(i + 1, 1); changed = true; break; }
    }
    if (changed) out = collapse(out);
  }
  if (out.length && out.at(-1)[0] === ' ') out.pop();
  return { text: out.map(p => p[0]).join(''), map: out.map(p => p[1]) };
}
