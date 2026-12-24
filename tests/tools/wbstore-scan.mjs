// The source scan behind tests/lake-wbstore.test.mjs (a): which files the lake build runs, and every property ID and
// every read over a whole `claims` map in them, each with what it is (a token the code uses, or words in a comment or a
// sentence). No network, no build:   import { buildFiles, propertyIds, claimReads, jsonIds } from './tools/wbstore-scan.mjs'
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const relTo = (root, f) => relative(root, f).split(sep).join('/');
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(x => x.isDirectory() ? walk(join(d, x.name)) : [join(d, x.name)]);
// Wikipedia's text, which the build writes and never reads as properties; and the store itself (its lists name them all).
export const NOT_SCANNED = new Set(['lake/scripts/summary-cache.json', 'lake/scripts/wbstore.mjs']);

/** The files the build runs or reads beside it: every module build.mjs imports, at any depth and in any folder (and the
 *  JSON they import), and every .mjs, .js, .cjs and .json file under lake/scripts, in any subfolder. */
export function buildFiles(root = ROOT) {
  const seen = new Set(), todo = [resolve(root, 'lake/scripts/build.mjs')];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f) || !existsSync(f)) continue;
    seen.add(f);
    if (f.endsWith('.json')) continue;
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:\bimport|\bexport)\s[^;'"]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]|\bimport\s*['"](\.{1,2}\/[^'"]+)['"]|\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g))
      todo.push(resolve(dirname(f), m[1] || m[2] || m[3]));
  }
  for (const f of walk(resolve(root, 'lake/scripts'))) if (/\.(mjs|js|cjs|json)$/.test(f)) seen.add(f);
  return [...seen].map(f => [relTo(root, f), f]).filter(([r]) => !NOT_SCANNED.has(r)).sort((a, b) => a[0] < b[0] ? -1 : 1);
}

/** Each character of a script as code (0), comment (1), string (2) or regular expression (3), and the string literals'
 *  spans [start, end) of their contents. A template literal's ${...} is code. */
export function classify(src) {
  const cls = new Uint8Array(src.length), lits = [];
  const stack = []; // open template literals: the brace depth of the code inside each ${ }
  let i = 0, lastSig = '';
  const lastWord = () => (src.slice(Math.max(0, i - 12), i).match(/[A-Za-z_$][\w$]*\s*$/) || [''])[0].trim();
  const str = (q, start) => { // from just after the opening quote; returns the index after the closing quote
    let j = start;
    while (j < src.length && src[j] !== q && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
    cls.fill(2, start - 1, Math.min(j + 1, src.length)); lits.push([start, j]);
    return j + 1;
  };
  const tpl = start => { // template text from `start`; returns [index after it, true if it ended at ${]
    let j = start;
    while (j < src.length && src[j] !== '`' && !(src[j] === '$' && src[j + 1] === '{')) j += src[j] === '\\' ? 2 : 1;
    cls.fill(2, start - 1, j + 1); lits.push([start, j]);
    return src[j] === '`' ? [j + 1, false] : [j + 2, true];
  };
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { const j = src.indexOf('\n', i); const e = j < 0 ? src.length : j; cls.fill(1, i, e); i = e; continue; }
    if (c === '/' && d === '*') { const j = src.indexOf('*/', i + 2); const e = j < 0 ? src.length : j + 2; cls.fill(1, i, e); i = e; continue; }
    if (c === '"' || c === "'") { i = str(c, i + 1); lastSig = 'x'; continue; }
    if (c === '`') { const [j, open] = tpl(i + 1); i = j; if (open) stack.push(0); else lastSig = 'x'; continue; }
    if (stack.length && c === '{') { stack[stack.length - 1]++; i++; lastSig = c; continue; }
    if (stack.length && c === '}') {
      if (stack[stack.length - 1] === 0) { stack.pop(); const [j, open] = tpl(i + 1); i = j; if (open) stack.push(0); else lastSig = 'x'; continue; }
      stack[stack.length - 1]--; i++; lastSig = c; continue;
    }
    if (c === '/' && (lastSig === '' || '(,=:[!&|?{};+-*%<>~^'.includes(lastSig) || /^(return|typeof|case|in|of|void|delete|throw|yield|await)$/.test(lastWord()))) {
      let j = i + 1, inClass = false;
      while (j < src.length && src[j] !== '\n' && (inClass || src[j] !== '/')) { if (src[j] === '\\') j++; else if (src[j] === '[') inClass = true; else if (src[j] === ']') inClass = false; j++; }
      j++; while (/[a-z]/.test(src[j] || '')) j++;
      cls.fill(3, i, j); i = j; lastSig = 'x'; continue;
    }
    if (!/\s/.test(c)) lastSig = /[\w$)\].]/.test(c) ? 'x' : c;
    i++;
  }
  return { cls, lits };
}

const PROPERTY_AT = /\bP[1-9]\d*\b/g;
/** Every property ID a script names: { p, line, how, code } where `how` is 'token' (code, a regular expression, or a
 *  string that is the ID alone) or 'words' (a comment, or a sentence or query in a string), and `code` the line with its
 *  comments blanked. */
export function propertyIds(src) {
  const { cls, lits } = classify(src);
  const codeOnly = [...src].map((ch, k) => cls[k] === 1 && ch !== '\n' ? ' ' : ch).join('');
  const lineStarts = [0]; for (let k = 0; k < src.length; k++) if (src[k] === '\n') lineStarts.push(k + 1);
  const lineOf = k => { let lo = 0, hi = lineStarts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= k) lo = mid; else hi = mid - 1; } return lo; };
  const out = [];
  for (const m of src.matchAll(PROPERTY_AT)) {
    const k = m.index, c = cls[k];
    let how = 'token';
    if (c === 1) how = 'words';
    else if (c === 2) { const l = lits.find(([s, e]) => s <= k && k < e); if (l && src.slice(l[0], l[1]) !== m[0]) how = 'words'; }
    const n = lineOf(k), code = codeOnly.slice(lineStarts[n], (lineStarts[n + 1] ?? src.length + 1) - 1);
    out.push({ p: m[0], line: n + 1, how, code });
  }
  return { ids: out, code: codeOnly };
}

/** Reads the scan cannot follow, each { line, what }: a statement read by a property ID written in the code
 *  (claims.P1, claims?.P1, claims['P1'], 'P1' in claims), a property ID made at run time (`P${n}`, 'P' + n), and a
 *  read over a whole claims map (Object.keys, values, entries or assign of it, a spread of it, for ... in it,
 *  JSON.stringify of it, Reflect.ownKeys). */
export function claimReads(code) {
  const at = k => code.slice(0, k).split('\n').length;
  const out = { statements: [], computed: [], whole: [] };
  for (const m of code.matchAll(/\bclaims\s*(?:\?\.\s*\[|\?\.|\.|\[)\s*['"`]?(P[1-9]\d*)\b/g)) out.statements.push({ p: m[1], line: at(m.index), what: m[0] });
  for (const m of code.matchAll(/['"`](P[1-9]\d*)['"`]\s+in\s+[\w$?.]*\bclaims\b/g)) out.statements.push({ p: m[1], line: at(m.index), what: m[0] });
  for (const m of code.matchAll(/`P\$\{|['"`]P['"`]\s*\+|\+\s*['"`]P['"`]|['"`]P['"`]\s*\.\s*concat|\bString\.fromCharCode\b/g)) out.computed.push({ line: at(m.index), what: m[0] });
  for (const m of code.matchAll(/\bObject\.(?:keys|values|entries|assign|getOwnPropertyNames|fromEntries)\(\s*[^)]*?\bclaims\b|\.\.\.\s*[\w$?.]*\bclaims\b(?!\s*(?:\?\.|\.|\[))|\bfor\s*\(\s*(?:const|let|var)\s+[\w$]+\s+in\s+[\w$?.]*\bclaims\b|\bJSON\.stringify\(\s*[^)]*?\bclaims\b|\bReflect\.ownKeys\b|\bstructuredClone\(\s*[^)]*?\bclaims\b/g)) out.whole.push({ line: at(m.index), what: m[0] });
  return out;
}

/** Every property ID a JSON file holds as a key or as a whole string value. */
export function jsonIds(text) {
  const out = new Set(), seen = v => {
    if (typeof v === 'string') { if (/^P[1-9]\d*$/.test(v)) out.add(v); return; }
    if (Array.isArray(v)) return v.forEach(seen);
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (/^P[1-9]\d*$/.test(k)) out.add(k); seen(x); }
  };
  seen(JSON.parse(text));
  return [...out];
}
