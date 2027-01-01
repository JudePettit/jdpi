// Bibliotheca: the books' pictures (BI-10; VM-BOOK-PICTURES-DESIGN-6DEC.md, sections 5, 6 and 9). Reads the hand-written
// list bibliotheca/data/pictures-wanted.json, asks Wikimedia Commons for each file's title, author, date, licence and
// 500 px thumbnail (file metadata only, in batches of 40, with a generic client name and a pause between requests),
// measures each image's bytes with one HEAD request, and writes bibliotheca/data/pictures/<slug>.json for every book
// listed. The Fixed Stars' pictures are whole figure pages of its manuscript at 500 px through the IIIF service the book
// already uses, credited from the book's own pictures field. No image is downloaded into the repository: the reader
// hot-links the thumbnails, as Kino does.
//   node bibliotheca/scripts/build-pictures.mjs             fetch only what the cache lacks, then write
//   node bibliotheca/scripts/build-pictures.mjs --refresh   refetch cached answers older than 25 days, then write
//   node bibliotheca/scripts/build-pictures.mjs --offline   use the cache only (fails if it lacks something), then write
//   node bibliotheca/scripts/build-pictures.mjs --check     read everything afresh and compare it with the built files:
//                                                           fails loudly if a file is gone, renamed or relicensed, or
//                                                           now breaks a rule below; writes nothing (the monthly job)
// It refuses, and writes nothing, when a picture:
//   - names a Commons file that is missing, or that now redirects to another name (renamed);
//   - has a licence other than public domain, CC0, CC BY or CC BY-SA (no NC, ND, GFDL-only, FAL, Licence Ouverte or
//     bare "Attribution"); a CC BY or CC BY-SA file must give its licence's address, which is kept and shown;
//   - has no author, unless the list says unknownAuthor and the file page dates the flat work before 1900 (decision 5);
//   - (pd-art, pd-old) has a named artist without a death year, or one in 1956 or later, or a death year whose name is
//     not in the file page's author, or whose source is not an address;
//   - (photographer) is a photograph of a three-dimensional thing whose licence is not the photographer's own (a CC or
//     CC0 licence, or public domain only by the photographer's own release, PD-self); a three-dimensional thing is never
//     pd-art or pd-old;
//   - has a thumbnail that is not 500 px wide on Wikimedia's servers (written as upload.wikimedia.org), or an image of
//     more than 150,000 bytes;
//   - (leaf) is one page of a scanned book (a DjVu or PDF file) and is not that page's own 500 px thumbnail, or asks for
//     two pages of one file;
//   - has a place that is not "front" or a range of the book's chapters, a second front, two pictures for one chapter,
//     no alt text, or a motion outside the limits (scale 1 to 1.2, x and y 0 to 100, 16 to 30 seconds; a fade of 2 or 3
//     pictures of one place).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pictureAlt } from '../lib/marks.js';
// What a motion may do: the reader's own limits (one table for the builder, the page and the tests).
import { LIMITS } from '../neo/lib/stills.js';
export { LIMITS };

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WANTED = join(ROOT, 'bibliotheca/data/pictures-wanted.json');
const OUT = join(ROOT, 'bibliotheca/data/pictures');
const BOOKS = join(ROOT, 'bibliotheca/data/books');
const CACHE_FILE = join(ROOT, 'bibliotheca/scripts/pictures-cache.json');
const args = process.argv.slice(2);
const OFFLINE = args.includes('--offline'), REFRESH = args.includes('--refresh'), CHECK = args.includes('--check');
const MAX_AGE = 25 * 86400e3, THUMB = 500, MAX_BYTES = 150000, LAST_DEATH = 1956, UNKNOWN_BEFORE = 1900;
const UA = { 'User-Agent': 'VM-Bibliotheca-pictures/1.0 (https://jdpi.pages.dev; bibliotheca/scripts/build-pictures.mjs)', Accept: 'application/json' };
const today = new Date().toISOString();


const sleep = ms => new Promise(r => setTimeout(r, ms));
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const strip = s => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
// Commons templates leave QuickStatements residue ("title QS:P1476,…", "date QS:P571,…") in the metadata.
const noQS = s => String(s ?? '').replace(/\s*\([^()]*\bQS:[^()]*\)/g, '').replace(/\s*\b(title|label|date)\s+QS:.*$/i, '').trim();
// A title given in another language first ("French: Lycurgue Lycurgus") is the page's own English title when it has one;
// with none, the language's name goes, and a title the page repeats once in full ("French: A title A title") is given once.
const once = s => { const m = /^[A-Z][a-z]+: (.+)$/.exec(s); if (!m) return s; const h = m[1].split(' '), n = h.length / 2; return Number.isInteger(n) && h.slice(0, n).join(' ') === h.slice(n).join(' ') ? h.slice(0, n).join(' ') : s; };
export const pageTitle = s => (/^[A-Z][a-z]+: /.test(s ?? '') && /\blabel QS:Len,"\s*([^"]+?)\s*"/.exec(s)?.[1]) || once(noQS(s));
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cut = (s, n) => (s.length <= n ? s : `${s.slice(0, s.lastIndexOf(' ', n - 1) > n / 2 ? s.lastIndexOf(' ', n - 1) : n - 1)}…`);

// The four licences the build accepts, by Commons' machine code (extmetadata License).
const LICENCE_OK = /^(pd|cc0|cc-by-\d(\.\d)?|cc-by-sa-\d(\.\d)?)$/;
const LICENCE_BAD = /\b(nc|nd|gfdl|fal|lo|attribution only)\b/i;
const isCc = code => /^cc-by(-sa)?-/.test(code || '');
// (and, since 23 December 2026, "Unknown engraver": the file page's words for an engraving whose engraver is not known)
// (and, since 1 January 2027, "unknown graphic artist": the file page's words for the title page of the Code civil of 1804)
const UNKNOWN = /^(anonymous\s*)?(unknown (author|engraver|graphic artist)\s*)+$|^anonymous$/i;

/* ---------- the network, polite ---------- */
let last = 0;
async function polite(url, init = {}) {
  for (let attempt = 1; ; attempt++) {
    const wait = last + 1500 - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    try {
      const r = await fetch(url, { ...init, headers: UA, signal: AbortSignal.timeout(60000) });
      // "Too many requests": wait and ask again, never round it.
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      return r;
    } catch (e) { if (attempt >= 5) throw e; await sleep(5000 * attempt); }
  }
}
async function commons(params) {
  const r = await polite('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params }));
  const j = await r.json();
  if (j.error?.code === 'maxlag') { await sleep(10000); return commons(params); }
  if (j.error) throw new Error(`Commons: ${j.error.code} ${j.error.info}`);
  return j;
}
/** The image's bytes and type: one HEAD request; a server that does not say its length is asked once with GET and the
    body counted in memory (nothing is kept). */
async function measure(src) {
  let r = await polite(src, { method: 'HEAD' });
  let bytes = Number(r.headers.get('content-length')), type = r.headers.get('content-type') || '';
  if (!r.ok) return { status: r.status, bytes: null, type };
  if (!Number.isFinite(bytes) || bytes <= 0) { r = await polite(src); bytes = (await r.arrayBuffer()).byteLength; type = r.headers.get('content-type') || type; }
  return { status: r.status, bytes, type };
}

/* ---------- reading Commons ---------- */
function fromPage(p, asked) {
  const ii = p.imageinfo?.[0];
  if (p.missing !== undefined || !ii) return { missing: true };
  const m = ii.extmetadata || {};
  const cats = (p.categories || []).map(c => c.title.replace(/^Category:/, ''));
  return {
    page: ii.descriptionurl, thumburl: ii.thumburl || null, thumbwidth: ii.thumbwidth || null, thumbheight: ii.thumbheight || null,
    width: ii.width, height: ii.height, mime: ii.mime,
    artist: strip(m.Artist?.value) || null, credit: strip(m.Credit?.value) || null,
    licence: strip(m.LicenseShortName?.value) || null, licenceCode: m.License?.value || null, licenceUrl: m.LicenseUrl?.value || null,
    date: noQS(strip(m.DateTimeOriginal?.value)) || null,
    object: pageTitle(strip(m.ObjectName?.value)) || null, description: strip(m.ImageDescription?.value).replace(/\bw:(?=[A-Z])/g, '') || null,
    pdSelf: cats.includes('PD-self'), title: p.title, asked,
  };
}
/** Commons' answers for the titles, as { title: record }; redirects are recorded (a renamed file is refused). leafOf:
    the page wanted of a scanned book, by title ({ title: page number in the file }); such a file is asked for alone. */
async function readCommons(titles, leafOf = {}) {
  const out = {};
  for (const batch of [...chunks(titles.filter(t => !leafOf[t]), 40), ...titles.filter(t => leafOf[t]).map(t => [t])]) {
    const leaf = leafOf[batch[0]];
    const j = await commons({ action: 'query', titles: batch.join('|'), redirects: '1', prop: 'imageinfo|categories', clshow: '!hidden', cllimit: 'max', iiprop: 'url|size|mime|extmetadata', iiurlwidth: String(THUMB), ...(leaf ? { iiurlparam: `page${leaf}-${THUMB}px` } : {}) });
    const norm = Object.fromEntries((j.query?.normalized || []).map(n => [n.to, n.from]));
    const redir = Object.fromEntries((j.query?.redirects || []).map(r => [r.to, norm[r.from] || r.from]));
    // Hidden categories are where PD-self lives; ask for them too.
    const hidden = await commons({ action: 'query', titles: batch.join('|'), redirects: '1', prop: 'categories', clshow: 'hidden', cllimit: 'max' });
    const hiddenOf = Object.fromEntries((hidden.query?.pages || []).map(p => [p.title, p.categories || []]));
    for (const p of j.query?.pages || []) {
      const asked = redir[p.title] || norm[p.title] || p.title;
      p.categories = [...(p.categories || []), ...(hiddenOf[p.title] || [])];
      out[asked] = { ...fromPage(p, asked), ...(leaf ? { leaf } : {}), ...(redir[p.title] ? { renamedTo: p.title } : {}) };
    }
  }
  return out;
}

/* ---------- the rules ---------- */
const yearIn = s => { const m = /\b(\d{3,4})\b/.exec(String(s ?? '')); return m ? +m[1] : null; };
function motionProblems(mo, ids, pic, pics) {
  const out = [], inRange = (v, [a, b]) => Number.isFinite(v) && v >= a && v <= b;
  if (!mo || !['still', 'pan', 'fade'].includes(mo.kind)) return [`motion "${mo?.kind}" is not still, pan or fade`];
  for (const k of ['from', 'to']) if (mo[k] !== undefined) {
    const [x, y, s] = Array.isArray(mo[k]) ? mo[k] : [];
    if (!inRange(x, LIMITS.xy) || !inRange(y, LIMITS.xy) || !inRange(s, LIMITS.scale)) out.push(`motion ${k} [${mo[k]}] is outside x, y 0 to 100 and scale 1 to 1.2`);
  }
  if (mo.kind === 'pan') {
    if (!mo.from || !mo.to) out.push('a pan needs from and to');
    if (!inRange(mo.seconds, LIMITS.seconds)) out.push(`a pan of ${mo.seconds} seconds (16 to 30)`);
  }
  if (mo.kind === 'fade') {
    const others = Array.isArray(mo.ids) ? mo.ids : [];
    if (others.length + 1 < LIMITS.fade[0] || others.length + 1 > LIMITS.fade[1]) out.push('a fade shows 2 or 3 pictures');
    for (const id of others) {
      const o = pics.find(q => q.id === id);
      if (!ids.has(id) || !o) out.push(`a fade names "${id}", which is not a picture of the book`);
      else if (JSON.stringify(o.place) !== JSON.stringify(pic.place)) out.push(`a fade's picture "${id}" has another place`);
    }
  }
  return out;
}
/** Every reason to refuse one picture, given Commons' record (null for the Fixed Stars' IIIF pages). */
export function refusals(w, rec, { chapters, book }) {
  const out = [];
  if (!w.id || !/^[a-z0-9-]+$/.test(w.id)) out.push(`id "${w.id}" is not lower-case words joined by hyphens`);
  if (w.iiif == null && !String(w.alt || '').trim()) out.push('no alt text');
  if (w.place !== 'front') {
    const r = w.place?.chapters;
    if (!Array.isArray(r) || r.length !== 2 || !chapters.has(r[0]) || !chapters.has(r[1]) || r[0] > r[1]) out.push(`place ${JSON.stringify(w.place)} is not "front" or a range of the book's chapters`);
  }
  if (w.iiif != null) {
    if (!book?.pictures?.service) out.push('iiif is only for a book with its own pictures field');
    if (!Number.isInteger(w.iiif) || w.iiif < 1) out.push(`iiif image ${w.iiif} is not an image number`);
    return out;
  }
  if (!w.file) return [...out, 'no file named'];
  if (w.leaf !== undefined && (!Number.isInteger(w.leaf) || w.leaf < 1)) out.push(`leaf ${w.leaf} is not a page number`);
  if (!rec || rec.missing) return [...out, `Commons has no ${w.file}`];
  if (rec.renamedTo) return [...out, `${w.file} now redirects to ${rec.renamedTo} (renamed): name the new file`];
  // Licence.
  if (!LICENCE_OK.test(rec.licenceCode || '') || LICENCE_BAD.test(rec.licence || '')) out.push(`licence "${rec.licence}" (${rec.licenceCode}) is not public domain, CC0, CC BY or CC BY-SA`);
  if (isCc(rec.licenceCode) && !rec.licenceUrl) out.push(`licence "${rec.licence}" gives no address`);
  // Author.
  const unknown = !rec.artist || UNKNOWN.test(rec.artist);
  if (unknown) {
    if (!w.unknownAuthor) out.push('the file page gives no author (unknownAuthor is not set)');
    else {
      const y = yearIn(rec.date);
      if (w.basis !== 'pd-art' || w.threeD) out.push('an unknown author is allowed only for a flat work (pd-art)');
      if (y == null || y >= UNKNOWN_BEFORE) out.push(`an unknown author is allowed only for a work the file page dates before 1900 (date: "${rec.date}")`);
    }
  } else if (w.unknownAuthor) out.push(`unknownAuthor is set, but the file page names "${rec.artist}"`);
  // Basis.
  const own = isCc(rec.licenceCode) || rec.licenceCode === 'cc0' || (rec.licenceCode === 'pd' && rec.pdSelf);
  if (w.basis === 'pd-art' || w.basis === 'pd-old') {
    if (w.threeD) out.push('a three-dimensional thing is used only under its photographer\'s licence (basis photographer)');
    if (rec.licenceCode !== 'pd') out.push(`basis ${w.basis}, but the licence is "${rec.licence}"`);
    if (!unknown) {
      const died = Array.isArray(w.died) ? w.died : [];
      if (!died.length) out.push(`a named artist ("${rec.artist}") with no death year`);
      for (const d of died) {
        if (!Number.isInteger(d.year) || d.year >= LAST_DEATH) out.push(`${d.name} died ${d.year}: not before 1956`);
        if (!/^https:\/\/(www\.wikidata\.org\/wiki\/Q\d+|commons\.wikimedia\.org\/wiki\/)/.test(d.source || '')) out.push(`${d.name}'s death year has no address it was read at (Wikidata or Commons)`);
        if (!fold(rec.artist).includes(fold(d.name))) out.push(`${d.name} is not in the file page's author ("${rec.artist}")`);
      }
      // Each person the author line names ("A / B", "A and B", "A; B") needs a death year of his own: a restorer or a
      // second hand named beside the artist counts.
      for (const part of rec.artist.split(/\s+\/\s+|\s+and\s+|;\s*/).map(s => s.trim()).filter(Boolean)) {
        if (died.length && !died.some(d => fold(part).includes(fold(d.name)))) out.push(`"${part}", named in the author ("${rec.artist}"), has no death year`);
      }
    }
  } else if (w.basis === 'photographer') {
    if (!w.threeD) out.push('basis photographer is for a photograph of a three-dimensional thing (threeD)');
    if (!own) out.push(`a photograph of a three-dimensional thing, but its licence ("${rec.licence}") is not the photographer's own`);
  } else if (w.basis === 'cc') {
    if (w.threeD) out.push('a three-dimensional thing takes basis photographer');
    if (!own) out.push(`basis cc, but the licence ("${rec.licence}") is not the author's own`);
  } else out.push(`basis "${w.basis}" is not pd-art, pd-old, photographer or cc`);
  // Thumbnail.
  let u = null;
  try { u = new URL(rec.thumburl); } catch { /* none */ }
  if (!u || !/^(upload|thumb)\.wikimedia\.org$/.test(u.hostname) || !u.pathname.includes('/thumb/') || !u.pathname.includes(w.leaf ? `/page${w.leaf}-${THUMB}px-` : `/${THUMB}px-`) || rec.thumbwidth !== THUMB) {
    out.push(`no ${THUMB} px thumbnail on Wikimedia's servers (the original is ${rec.width} px wide; Commons gave ${rec.thumbwidth} px at ${rec.thumburl})`);
  }
  return out;
}
/** The thumbnail's address on upload.wikimedia.org, without Commons' tracking query. */
export const uploadSrc = thumburl => { const u = new URL(thumburl); return `https://upload.wikimedia.org${u.pathname}`; };

/* ---------- main ---------- */
const readJson = f => JSON.parse(readFileSync(f, 'utf8'));
async function main() {
  const wanted = readJson(WANTED);
  const cache = existsSync(CACHE_FILE) ? readJson(CACHE_FILE) : {};
  cache.files ||= {}; cache.heads ||= {};
  const stale = e => !e || CHECK || (REFRESH && Date.now() - Date.parse(e.at || 0) > MAX_AGE);
  const slugs = Object.keys(wanted.books);
  const books = Object.fromEntries(slugs.map(s => [s, existsSync(join(BOOKS, `${s}.json`)) ? readJson(join(BOOKS, `${s}.json`)) : null]));
  const problems = [];
  for (const s of slugs) if (!books[s]) problems.push(`${s}: no such book in bibliotheca/data/books`);

  // 1. Commons: every file named.
  const titles = [...new Set(slugs.flatMap(s => wanted.books[s].pictures.filter(p => p.file).map(p => p.file)))];
  const leafOf = {};
  for (const s of slugs) for (const p of wanted.books[s].pictures.filter(p => p.file)) {
    if (p.file in leafOf && leafOf[p.file] !== p.leaf) problems.push(`${s} · ${p.id}: two pages of ${p.file} are asked for; one page of a file at most`);
    leafOf[p.file] = p.leaf;
  }
  const want = titles.filter(t => stale(cache.files[t]) || cache.files[t].leaf !== leafOf[t]);
  const fresh = {};
  if (want.length) {
    if (OFFLINE) throw new Error(`--offline, but the cache lacks ${want.join(', ')}`);
    Object.assign(fresh, await readCommons(want, leafOf));
    for (const t of want) if (!fresh[t]) fresh[t] = { missing: true };
  }
  const recOf = t => (CHECK ? fresh[t] : (fresh[t] ? (cache.files[t] = { ...fresh[t], at: today }) : cache.files[t]));
  if (!CHECK) for (const t of want) recOf(t);

  // 2. Each picture: the rules, then the image's bytes.
  const files = {};
  for (const slug of slugs) {
    const book = books[slug];
    if (!book) continue;
    const chapters = new Set((book.chapters || []).map(c => c.n));
    const pics = wanted.books[slug].pictures, ids = new Set(pics.map(p => p.id)), out = [];
    if (ids.size !== pics.length) problems.push(`${slug}: two pictures share an id`);
    if (pics.filter(p => p.place === 'front').length > 1) problems.push(`${slug}: more than one front picture`);
    const taken = new Map();
    for (const w of pics) {
      const rec = w.file ? recOf(w.file) : null;
      const mo = w.motion || wanted.books[slug].motion || { kind: 'still' };
      const errs = [...refusals(w, rec, { chapters, book }), ...motionProblems(mo, ids, w, pics)];
      if (w.place?.chapters && !pics.some(o => o.motion?.kind === 'fade' && o.motion.ids?.includes(w.id))) {
        for (const c of book.chapters.filter(c => c.n >= w.place.chapters[0] && c.n <= w.place.chapters[1])) {
          if (taken.has(c.n)) errs.push(`chapter ${c.n} already has ${taken.get(c.n)}`); else taken.set(c.n, w.id);
        }
      }
      let pic;
      if (w.iiif != null && !errs.length) {
        const p = book.pictures, id = String(w.iiif - 1).padStart(4, '0'), service = p.service.split('{NNNN}').join(id);
        const src = `${service}/full/${THUMB},/0/default.jpg`;
        pic = {
          id: w.id, place: w.place, file: null, page: `${service}/full/max/0/default.jpg`, src, width: THUMB, height: Math.round(THUMB * p.height / p.width),
          title: pictureAlt(w.iiif), author: book.refScheme?.edition || book.edition?.citation || null,
          date: String(book.refScheme?.yearNote || '').split('; ').slice(1).join('; ') || null,
          licence: 'Public domain', licenceUrl: null, licenceText: book.rights?.images || null, basis: 'pd-art', credit: p.credit, iiif: w.iiif,
        };
      } else if (!errs.length) {
        const title = cut((w.titleFrom === 'description' ? rec.description : rec.object) || rec.object || w.file.replace(/^File:/, '').replace(/\.\w+$/, ''), 160);
        pic = {
          id: w.id, place: w.place, file: w.file, ...(w.leaf ? { leaf: w.leaf } : {}), page: rec.page, src: uploadSrc(rec.thumburl), width: rec.thumbwidth, height: rec.thumbheight,
          title, author: UNKNOWN.test(rec.artist || '') || !rec.artist ? 'Unknown author' : rec.artist, ...(w.unknownAuthor ? { unknownAuthor: true } : {}),
          date: rec.date ? cut(rec.date, 60) : null, licence: rec.licence, licenceUrl: rec.licenceCode === 'pd' || rec.licenceCode === 'cc0' ? null : rec.licenceUrl,
          basis: w.basis, ...(w.threeD ? { threeD: true } : {}), ...(w.died ? { died: w.died } : {}),
        };
      }
      if (pic) {
        let head = CHECK || (OFFLINE ? cache.heads[pic.src] : (stale(cache.heads[pic.src]) ? null : cache.heads[pic.src]));
        if (!head || head === true) {
          if (OFFLINE) throw new Error(`--offline, but the cache has no size for ${pic.src}`);
          const m = await measure(pic.src);
          head = { ...m, at: today };
          if (!CHECK) cache.heads[pic.src] = head;
        }
        if (head.status !== 200) errs.push(`the image answers HTTP ${head.status} (${pic.src})`);
        else if (!/^image\//.test(head.type)) errs.push(`the image is "${head.type}", not an image (${pic.src})`);
        else if (head.bytes > MAX_BYTES) errs.push(`the image is ${head.bytes} bytes, over ${MAX_BYTES} (${pic.src})`);
        pic.bytes = head.bytes;
        const readAt = w.iiif != null ? head.at : rec.at || today;
        pic.read = String(readAt).slice(0, 10);
        pic.alt = w.iiif != null && !w.alt ? pictureAlt(w.iiif) : w.alt;
        pic.motion = mo;
      }
      for (const e of errs) problems.push(`${slug} · ${w.id}: ${e}`);
      if (pic && !errs.length) out.push(pic);
    }
    files[slug] = { slug, built: today.slice(0, 10), note: 'Pictures for this book, each under its own licence; written by bibliotheca/scripts/build-pictures.mjs from bibliotheca/data/pictures-wanted.json. Never edited by hand.', pictures: out };
  }

  const sorted = o => Object.fromEntries(Object.entries(o).sort());
  const saveCache = () => {
    if (CHECK) return; // --check writes nothing
    const text = JSON.stringify({ note: 'Commons answers and image sizes for bibliotheca/scripts/build-pictures.mjs; safe to delete (the next run asks again).', files: sorted(cache.files), heads: sorted(cache.heads) }, null, 1) + '\n';
    if (!existsSync(CACHE_FILE) || readFileSync(CACHE_FILE, 'utf8') !== text) writeFileSync(CACHE_FILE, text);
  };
  if (problems.length) {
    saveCache(); // what was read is kept, so the next run does not ask again
    for (const p of problems) console.error(`✗ ${p}`);
    console.error(`${problems.length} problem(s); nothing written.`);
    process.exit(1);
  }

  // --check: what the built files say against what Commons says now.
  if (CHECK) {
    const drift = [];
    for (const slug of slugs) {
      const f = join(OUT, `${slug}.json`);
      if (!existsSync(f)) { drift.push(`${slug}: not built`); continue; }
      const built = readJson(f), now = new Map(files[slug].pictures.map(p => [p.id, p]));
      for (const p of built.pictures) {
        const n = now.get(p.id);
        if (!n) { drift.push(`${slug} · ${p.id}: no longer wanted or no longer passes`); continue; }
        if (n.page !== p.page) drift.push(`${slug} · ${p.id}: the file page moved (${p.page} → ${n.page})`);
        if (n.licence !== p.licence || n.licenceUrl !== p.licenceUrl) drift.push(`${slug} · ${p.id}: relicensed (${p.licence} → ${n.licence})`);
        if (n.author !== p.author) drift.push(`${slug} · ${p.id}: the author now reads "${n.author}" (built: "${p.author}")`);
        if (n.src !== p.src) drift.push(`${slug} · ${p.id}: the thumbnail moved (${p.src} → ${n.src})`);
      }
    }
    if (drift.length) { for (const d of drift) console.error(`✗ ${d}`); console.error(`${drift.length} change(s) on Commons: rebuild with node bibliotheca/scripts/build-pictures.mjs --refresh and look at each.`); process.exit(1); }
    console.log(`✓ ${titles.length} Commons files and ${slugs.reduce((a, s) => a + files[s].pictures.filter(p => p.iiif).length, 0)} manuscript pages as built; nothing written.`);
    return;
  }

  // 3. Write: a file whose pictures did not change keeps its old "built" date, so a rebuild without changes leaves it
  // untouched.
  mkdirSync(OUT, { recursive: true });
  let written = 0;
  for (const [slug, obj] of Object.entries(files)) {
    const f = join(OUT, `${slug}.json`);
    if (existsSync(f)) { try { const old = readJson(f); if (JSON.stringify({ ...old, built: null }) === JSON.stringify({ ...obj, built: null })) obj.built = old.built; } catch { /* rewrite */ } }
    const text = JSON.stringify(obj, null, 1) + '\n';
    if (!existsSync(f) || readFileSync(f, 'utf8') !== text) { writeFileSync(f, text); written++; }
  }
  // The list of the books that have a picture file, so the reader asks only for a file that is there (index.json; no
  // date in it, so it changes only when a book is added or taken out).
  const index = { note: 'The books that have a picture file in this folder; written by bibliotheca/scripts/build-pictures.mjs.', books: [...slugs].sort() };
  const indexFile = join(OUT, 'index.json'), indexText = JSON.stringify(index, null, 1) + '\n';
  if (!existsSync(indexFile) || readFileSync(indexFile, 'utf8') !== indexText) { writeFileSync(indexFile, indexText); written++; }
  saveCache();
  const n = Object.values(files).reduce((a, f) => a + f.pictures.length, 0);
  console.log(`✓ ${n} pictures for ${slugs.length} books · ${written} file(s) written`);
}

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
  main().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
}
