/* PRP shell (the product is Vitruvian Manager, short VM, by JDP-Iq; "prp" stays the internal name of files, tokens, ids
   and storage keys): renders the modules (Home, Realtime Geopolitics, Highbrowse, Retrospective Geopolitics,
   Intelligence Collection, Wealth Automation, Natural Science, Digital Science, Kino, Bibliotheca) and their submodules from
   registry.json, and hosts each submodule page in a persistent workspace frame. A module has a short name (registry
   "name", for the sidebar, the breadcrumb and search) and a full title (registry "title", for its overview page, its
   box on the Home page, the Dashboard's headings, page eyebrows and the tab title); they differ only where the full
   title is too long for the sidebar. Each module names its picture of Vitruvius, VM's mascot, in the registry: "mark",
   shown in its box on the Home page and, larger, at the head of its overview page. Each submodule's own picture is its
   "art" ("Vitruvius, VM's mascot" below).
   The Home module (registry id "home", first in the sidebar) is where VM starts. Its overview is the Home page (#/):
   every other module as a box that turns over to what you can do with it (registry "summary"), and a small button to
   its one submodule, the Dashboard (#/home/dashboard), which was the home page until November 2026: the Today panel
   over every module and submodule. The Dashboard is the one submodule the shell draws itself (registry "shell":
   "dashboard", in place of a url), so it has no frame.
   Routes: #/ · #/<module> · #/<module>/<submodule>[/<view>][?at=<url>]
   (In registry.json the modules are "suites" and their submodules "modules", as before.)
   Old links keep working: suite and submodule aliases (q → rt, hp → rs, fe → mm, trade-desk → markets, …), submodules
   that moved between modules (the four briefings into Highbrowse: #/rt/briefing, #/ns/science-briefing,
   #/mm/econ-briefing, #/ds/digital-briefing; Kino's Bibliotheca, now Augmented Books (Neo Book until December 2026) in the Bibliotheca module, by its old id
   as an alias: #/kino/bibliotheca and #/kino/bibliotheca/neo-classic land on #/bibliotheca/neo-classic), and old sub-entries that became views or their own submodule are
   redirected. A lone submodule id or alias opens its submodule, so the old Workspace's #/workspace (and
   #/home/workspace) lands on the Dashboard; #/home lands on the Home page.
   Submodules merged into one as its views keep their addresses (15 November 2026: Tally Stick, the old Auto Trader page
   and Algo Trader became Wealth Automation's Auto Trader, with the views Omni Trade, Investor Impersonator and Algo
   Trader). A view is found by its id or one of its own "aliases"; an old submodule id is an alias of both the merged
   submodule and its view, and lands on that view: #/mm/tally-stick and #/fe/tally-stick → #/mm/traders/omni-trade,
   #/mm/algo-trader and #/mm/double-signal → #/mm/traders/algo-trader, #/mm/investor-impersonator →
   #/mm/traders/investor-impersonator. A view alias that was a tab of the old page (Auto Trader's old views congress and
   investors) names its address in the view's "aliasUrls", and opens the view there as a deep link:
   #/mm/traders/congress → #/mm/traders/investor-impersonator?at=fe%2Ftraders.html%3Ftab%3Dcongress. A view marked
   "opensInNewTab" gets the launch page, and a view with its own "data" (the private parts) its own freshness line.
   One frame per submodule (and view): a deep link moves that frame, a plain visit shows it as it was left.
   While Kino follows along with its frame hidden, the now-playing bar shows its captions and controls. */

const state = { registry: null, frames: new Map(), route: null, theme: 'system', np: null, kinoMove: null };
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// A submodule's status says only whether it is published: "live" means published and open to readers, and is never
// shown (it once read as a claim about fresh data). Only "In build" and "Planned" are flagged. How fresh a submodule's
// data is, is its freshness line (design/prp-freshness.js, "Freshness lines" below).
const STATUS = { 'in-build': 'In build', 'planned': 'Planned' };
const statusFlag = m => (STATUS[m.status] ? `<span class="prp-status" data-status="${esc(m.status)}">${esc(STATUS[m.status])}</span>` : '');
// The kind (Realtime, Retrospective, …) stays in the registry for search, the catalogue and the MCP server; it is no
// longer shown as a badge, where it read as a claim about freshness.
const kindLabel = k => state.registry.kinds?.[k] || '';

function allModules() { return state.registry.suites.flatMap(s => s.modules.map(m => ({ suite: s, module: m }))); }
const findSuite = id => state.registry.suites.find(s => s.id === id || s.aliases?.includes(id)) || null;
const findModule = id => allModules().find(x => x.module.id === id || x.module.aliases?.includes(id)) || null;
// A submodule's view by its id or one of its own aliases (an old id it answers to).
const findView = (m, id) => m?.views?.find(v => v.id === id || v.aliases?.includes(id)) || null;
// The Home module: its overview is the Home page (#/), and its submodule the Dashboard, which the shell draws itself.
const HOME = 'home';

/* --- Routing --------------------------------------------------------------- */
// The Home module's overview is the Home page, so its address is #/ (and #/home is redirected there).
function href(suite, module, view) {
  if (suite?.id === HOME && !module) return '#/';
  return '#/' + [suite?.id, module?.id, view?.id].filter(Boolean).map(encodeURIComponent).join('/');
}

function parseRoute() {
  const [path, query0 = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [suiteId, moduleId, viewId0] = path.split('/').filter(Boolean).map(decodeURIComponent);
  let query = query0, viewId = viewId0, at = new URLSearchParams(query).get('at');
  let suite = suiteId ? findSuite(suiteId) : null, module = null, view = null;
  // A lone submodule id or alias, where a module's would be, opens that submodule: #/workspace, the old Workspace, is
  // the Dashboard's alias.
  let reached = null; // the id or alias the submodule was reached by
  if (suiteId && !suite && !moduleId) { const own = findModule(suiteId); if (own) { ({ suite, module } = own); reached = suiteId; } }
  if (moduleId) {
    const hit = (suite && suite.modules.find(m => m.id === moduleId || m.aliases?.includes(moduleId))) || findModule(moduleId)?.module || null;
    if (hit) { module = hit; suite = state.registry.suites.find(s => s.modules.includes(hit)); reached = moduleId; }
  }
  if (module && viewId) {
    view = findView(module, viewId);
    // An old sub-entry that is now its own submodule (e.g. War Focus under Retrospective Battlefield).
    if (!view) { const own = findModule(viewId); if (own) { module = own.module; suite = own.suite; } }
  } else if (module && reached && reached !== module.id) {
    // A submodule merged into another as one of its views keeps its address: its old id is an alias of both, and
    // lands on that view (#/mm/tally-stick → #/mm/traders/omni-trade).
    view = findView(module, reached);
    viewId = view ? reached : null;
  }
  // An old view that is now a tab of another view (Auto Trader's old Members of Congress and Famous investors, now tabs
  // of Investor Impersonator) opens that view at the tab's address, as a deep link, unless the address gave its own.
  const tab = view && viewId !== view.id ? view.aliasUrls?.[viewId] : null;
  if (tab && !at) { at = tab; query = `at=${encodeURIComponent(tab)}`; }
  // The Home module's overview is the Home page: #/home shows it, and route() moves the address to #/.
  const home = suite?.id === HOME && !module;
  if (home) suite = null;
  return { suite, module, view, at, query, home };
}

// The only addresses a page may move the shell to (Kino's 'prp:navigate', the now-playing bar's "Back to film").
const SHELL_ROUTE = /^#\/[a-z-]+(\/[\w-]+){0,2}(\?at=[^#\s]*)?$/;

// Cloudflare Pages serves /x/index.html at /x/ and /x.html at /x (with a 308), so page addresses compare without them.
const stripPage = p => p.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
const samePage = (a, b) => a.origin === b.origin && stripPage(a.pathname) === stripPage(b.pathname) && a.search === b.search;

// A deep link may only point at the submodule's own page (same origin and path), so the shell never frames other sites.
function deepLink(r) {
  if (!r.at || !r.module?.url) return null;
  try {
    const want = new URL(r.at, location.href), base = new URL(r.view?.url || r.module.url, location.href);
    return want.origin === base.origin && stripPage(want.pathname) === stripPage(base.pathname) ? want.href : null;
  } catch { return null; }
}

/* --- Theme ----------------------------------------------------------------- */
const media = window.matchMedia('(prefers-color-scheme: dark)');
const resolvedTheme = () => (state.theme === 'system' ? (media.matches ? 'dark' : 'light') : state.theme);
function applyTheme(choice) {
  state.theme = choice;
  try { if (choice === 'system') localStorage.removeItem('prp.theme'); else localStorage.setItem('prp.theme', choice); } catch { /* private mode */ }
  if (choice === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = choice;
  document.querySelectorAll('[data-theme-choice]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === choice)));
  state.frames.forEach(f => postTheme(f));
}
function postTheme(frame) { try { frame.contentWindow?.postMessage({ type: 'prp:theme', theme: resolvedTheme() }, '*'); } catch { /* cross-origin frames ignore it */ } }
function setupTheme() {
  let saved = 'system';
  try { saved = localStorage.getItem('prp.theme') || 'system'; } catch { /* ignore */ }
  document.querySelectorAll('[data-theme-choice]').forEach(b => { b.onclick = () => applyTheme(b.dataset.themeChoice); });
  media.addEventListener?.('change', () => { if (state.theme === 'system') state.frames.forEach(postTheme); });
  // A module announces itself when it loads; answer with the theme so it matches the shell.
  window.addEventListener('message', e => {
    if (e.data?.type === 'jdpi:module-ready' || e.data?.type === 'prp:hello') state.frames.forEach(f => { if (f.contentWindow === e.source) postTheme(f); });
    // Kino's 'Follow along' (and any same-origin page) may move the shell to another submodule; only shell routes are accepted.
    if (e.data?.type === 'prp:navigate' && e.origin === location.origin && SHELL_ROUTE.test(String(e.data.hash || ''))) {
      if (e.source === state.np?.frame?.contentWindow) state.kinoMove = e.data.hash; // the film moving the shell, not the viewer
      location.hash = e.data.hash;
    }
    if (e.data?.type === 'prp:nowplaying' && e.origin === location.origin) nowPlayingMessage(e);
  });
  applyTheme(saved);
}

/* --- Vitruvius, VM's mascot (25 November 2026) ------------------------------------------------------------------------
   Each submodule's picture (registry "art": Vitruvius holding old tools of its field, a 64 px WebP, with 128 and 256 px
   ones beside it) and each module's ("mark") is drawn only where it is ART_MIN px or more: the Dashboard's tiles and a
   module's overview (44 px), the Home page's boxes (the module's, 40 px) and the head of a module's overview (104 px).
   Smaller, every picture is the same figure in the same circle and only the tool he holds differs, by a few pixels, so
   a reader could not tell the items apart (the review of 25 November 2026): there the glyph (registry "icon") stays,
   as in the sidebar, the rows of the Home page's boxes and its Dashboard button. A picture has a fixed width and
   height, so nothing moves when it arrives; it loads lazily, decodes off the main thread, and has an empty alt, as the
   name is always beside it. The glyph stays in the markup behind it (hidden while there is a picture): it is what shows
   where a submodule has no usable picture, in the same round medallion, and it takes the picture's place if the picture
   fails to load (the error listener in init).
   The pictures were drawn by an AI image model, and every page that shows them says so (VITRUVIUS_CREDIT: the Home
   page's and the Dashboard's footers, a module overview's About panel, and the sidebar's foot, which links to
   design/vitruvius/index.html). */
const VITRUVIUS_CREDIT = "Vitruvius, VM's mascot, was drawn by an AI image model (ChatGPT) from VM's own description; no person drew or retouched the pictures. He is a new character, not a copy of Leonardo's drawing.";
const VITRUVIUS_PAGE = 'design/vitruvius/index.html';
const ART_MIN = 40;
// A picture's file at another of its sizes (64, 128 or 256 px).
const artAt = (src, px) => String(src).replace(/-64\.webp$/, `-${px}.webp`);
// The browser picks the smallest file that is sharp at the size drawn: 64 px on an ordinary screen and 128 on a sharp one
// for the 40 to 64 px places (never the 256 px one, twice the weight again), 128 and 256 px for the larger ones.
const artImg = (src, size, cls, lazy = true) => {
  const set = size <= 64 ? [64, 128] : [128, 256];
  return `<img class="${cls}" src="${esc(artAt(src, set[0]))}" srcset="${set.map(px => `${esc(artAt(src, px))} ${px}w`).join(', ')}" sizes="${size}px" alt="" width="${size}" height="${size}"${lazy ? ' loading="lazy"' : ''} decoding="async">`;
};
const artIcon = (m, size, cls = 'icon') => {
  const art = m.art && size >= ART_MIN;
  return `<span class="${cls}${art ? ' has-art' : ''}" aria-hidden="true">${art ? artImg(m.art, size, 'art') : ''}<span class="glyph">${esc(m.icon)}</span></span>`;
};
// A picture that fails to load gives way: a submodule's to its glyph, a module's mark to nothing (its code is beside it).
function artFallback(e) {
  const img = e.target;
  if (img?.tagName !== 'IMG' || !(img.classList.contains('art') || img.classList.contains('suite-mark'))) return;
  img.parentElement?.classList.remove('has-art');
  img.remove();
}
const creditLine = () => `<span class="credit">${esc(VITRUVIUS_CREDIT)} <a href="${VITRUVIUS_PAGE}">See every picture</a>.</span>`;

/* --- Navigation ------------------------------------------------------------ */
// Each item: its picture, its name, a flag while it is in build or planned, and a "Late" flag while its data is late;
// its freshness line is its title (paintFreshness keeps both up to date as the lines are read).
function navItem(suite, m) {
  const flag = STATUS[m.status] ? `<span class="flag">${esc(STATUS[m.status])}</span>` : '';
  const l = lineOf(m);
  // Its views' names too, so a merged submodule is found by its parts' (Omni Trade, Investor Impersonator: Auto Trader).
  const search = [m.name, suite.name, suite.title, suite.code, kindLabel(m.kind), ...(m.aliases || []), ...views(m).map(v => v.name)].join(' ').toLowerCase();
  return `<a class="nav-item" href="${href(suite, m)}" data-route="${suite.id}/${m.id}" data-search="${esc(search)}" data-suite="${suite.id}"${l ? ` title="${esc(l.text)}"` : ''}>
    ${artIcon(m, 18)}<span class="grow">${esc(m.name)}</span>${flag}${l?.late ? LATE_FLAG : ''}</a>`;
}
const LATE_FLAG = '<span class="flag late">Late</span>';
// A module's own picture beside its code in its box on the Home page (decorative: the module's name is beside it).
const suiteMark = (suite, size) => (suite.mark && size >= ART_MIN ? artImg(suite.mark, size, 'suite-mark', false) : '');
// Each module's link to its overview. The Home module's is the Home page, an item of its own with the ⌂ the sidebar
// always opened with; every other module's is a quiet "Module overview" under its name.
const overviewName = suite => (suite.id === HOME ? 'Home page' : 'Module overview');
const overviewLink = suite => (suite.id === HOME
  ? `<a class="nav-item home-link" href="${href(suite)}" data-route=""><span class="icon" aria-hidden="true">⌂</span><span class="grow">${overviewName(suite)}</span></a>`
  : `<a class="suite-link" href="${href(suite)}" data-route="${suite.id}">${overviewName(suite)}</a>`);
function renderNav() {
  const P = state.registry.platform;
  $('#nav').innerHTML = state.registry.suites.map(suite => `
      <details class="suite" data-suite="${suite.id}" open>
        <summary${suite.title && suite.title !== suite.name ? ` title="${esc(suite.title)}"` : ''}><span class="prp-code" data-suite="${suite.id}">${esc(suite.code)}</span>${esc(suite.name)}<span class="chev" aria-hidden="true">›</span></summary>
        ${overviewLink(suite)}
        ${suite.modules.map(m => navItem(suite, m)).join('')}
      </details>`).join('') +
    `<div class="search-results" id="search-results" hidden></div>`;
  $('#legal').innerHTML = `<b>${esc(P.name)} ${esc(P.version)}</b> · <span id="count">${esc(countText())}</span><br>© ${new Date().getFullYear()} ${esc(P.company)} · <a class="credit" href="${VITRUVIUS_PAGE}" title="${esc(VITRUVIUS_CREDIT)}">Vitruvius, drawn by AI</a>`;
}
// The one count of modules, worded the same wherever it shows (design/prp-freshness.js countWords): Home is a module
// and the count says so.
function countText() {
  if (fresh.mod) return fresh.mod.countWords(state.registry).text;
  const subs = allModules().length, home = state.registry.suites.some(s => s.id === HOME);
  return `${state.registry.suites.length} modules${home ? ', Home included' : ''} · ${subs} submodules`;
}
function highlightNav(r) {
  const key = [r.suite?.id, r.module?.id].filter(Boolean).join('/');
  document.querySelectorAll('#nav [data-route]').forEach(el => { if (el.dataset.route === key) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); });
}

/* --- Top bar --------------------------------------------------------------- */
function renderTop(r, frame) {
  const P = state.registry.platform, parts = [r.suite ? `<a href="#/">${esc(P.name)}</a>` : `<b>${esc(P.fullName)}</b>`];
  if (r.suite) parts.push(r.module ? `<a href="${href(r.suite)}">${esc(r.suite.name)}</a>` : `<b>${esc(r.suite.name)}</b>`);
  if (r.module) parts.push(r.view ? `<a href="${href(r.suite, r.module)}">${esc(r.module.name)}</a>` : `<b>${esc(r.module.name)}</b>`);
  if (r.view) parts.push(`<b>${esc(r.view.name)}</b>`);
  $('#crumbs').innerHTML = parts.join('<span class="sep" aria-hidden="true">/</span>');
  const m = r.module;
  // The submodule's freshness line (where its "Realtime" badge and "Live" once stood), and a flag while it is in build.
  $('#top-actions').innerHTML = m ? `
    ${statusFlag(m)}${freshHtml(m, 'chip', r.view)}
    ${frame ? `<button class="prp-btn sm" type="button" id="reload" title="Reload this page">⟳<span class="btn-label">Reload</span></button>
    <a class="prp-btn sm" id="newtab" href="${esc(frameAddress(frame))}" target="_blank" rel="noopener" title="Open this page, as it is now, in a new tab">↗<span class="btn-label">New tab</span></a>` : ''}` : '';
  if (!frame) return;
  // The frame by its key, so a Reload that replaced the element is still found.
  const current = () => state.frames.get(frame.dataset.key);
  $('#reload').onclick = () => { const f = current(); if (f) reloadFrame(f); };
  // "New tab" opens the page where it is now, not where the shell first put it: refresh the address just before use.
  const tab = $('#newtab'), fresh = () => { const f = current(); if (f) tab.href = frameAddress(f); };
  for (const ev of ['pointerenter', 'pointerdown', 'focus', 'contextmenu', 'click']) tab.addEventListener(ev, fresh);
}

/* --- Freshness lines ------------------------------------------------------------------------------------------------
   Every submodule says how fresh its data is, in one line worked out from data (design/prp-freshness.js): the time is
   its store's own (read from the small file its registry "data" names), the rhythm its refresh workflow's schedule, and
   "Late" the daily data check's rule (twice the rhythm plus three hours, or a failing store in status/health.json). The
   line stands in the top bar, the sidebar (each item's title, with a "Late" flag), each Dashboard tile, each module
   overview's "Last update" column and, a module at a time, on the back of its box on the Home page.
   The files are small (a store's head, written with it: integration/scripts/heads.mjs) and are read after the first
   paint, each at most once in FRESH_MS; the larger ones ("heavy": the Kardashev Tracker's and the Retrospective
   Battlefield's data, for their build dates, and Kino's Wikidata cache, for its time) and the one on another site (the Political Atlas's manifest) only where
   their own line is shown in full (its top bar, its module's overview, the Dashboard). Only the fields a line needs
   are kept, in this session's storage, so a return visit draws its lines at once. Until a file is read, or if it
   cannot be, a line gives its rhythm alone, which is always true. Every string from a file is escaped, and only short
   strings are kept (pick). */
const FRESH_KEY = 'prp.fresh.v1';     // { v: 1, at, reads, health } in sessionStorage
const FRESH_MS = 15 * 60e3;           // a file is read again after this, and the lines redrawn (lateness moves with time)
const fresh = { mod: null, reads: {}, at: {}, failed: new Set(), health: null, healthAt: 0, pending: new Set(), timer: 0 };
const lineOf = m => (fresh.mod && m ? fresh.mod.freshnessLine(m, fresh.reads, { health: fresh.health }) : null);
// A line as the top bar shows it (form "chip": the whole line, and on a narrow screen its short form, the whole line
// still read out) or as everywhere else does (form "line").
const freshInner = (l, form) => (!l ? '' : form === 'chip' ? `<span class="fresh-full">${esc(l.text)}</span><span class="fresh-short" aria-hidden="true">${esc(l.short)}</span>` : esc(l.text));
// A view with its own "data" (Auto Trader's private Omni Trade and Algo Trader) has its own line wherever that view is
// shown (the top bar, its launch page); every other view shows its submodule's.
const ownLine = (m, v) => (v?.data ? v : m);
const freshHtml = (m, form, v = null) => {
  const l = lineOf(ownLine(m, v)), part = v?.data ? ` data-fresh-view="${esc(v.id)}"` : '';
  return `<span class="prp-fresh${l?.late ? ' late' : ''}" data-fresh="${esc(m.id)}"${part} data-form="${form}"${l ? ` title="${esc(l.text)}"` : ' hidden'}>${freshInner(l, form)}</span>`;
};
// The Dashboard's two counts from the lines: submodules whose data was made in the last 24 hours (and is not late), and
// those that are late. A dash until anything has been read. A submodule whose file could not be read just now is in
// neither count, and the counts say how many those are (unread), so a failed read never passes for "not updated".
function freshCounts() {
  if (!fresh.mod || !Object.keys(fresh.reads).length) return { recent: '–', late: '–', unread: 0 };
  const mods = allModules().map(x => x.module);
  const unread = mods.filter(m => (m?.data?.parts || []).some(p => fresh.failed.has(p.read) && !fresh.reads[p.read])).length;
  const lines = mods.map(lineOf);
  return { recent: String(lines.filter(l => l.made != null && !l.late && Date.now() - l.made <= 24 * 3600e3).length), late: String(lines.filter(l => l.late).length), unread };
}
const kpiSmall = unread => (unread ? `submodules · ${unread} not read just now` : 'submodules');
function readFreshCache() {
  try {
    const e = JSON.parse(sessionStorage.getItem(FRESH_KEY) || 'null');
    if (!e || e.v !== 1 || !Number.isFinite(e.at) || Date.now() - e.at > FRESH_MS || typeof e.reads !== 'object' || !e.reads) return;
    for (const [p, j] of Object.entries(e.reads)) if (j && typeof j === 'object') { fresh.reads[p] = j; fresh.at[p] = e.at; }
    if (e.health && typeof e.health === 'object') { fresh.health = e.health; fresh.healthAt = e.at; }
  } catch { /* private mode or a bad entry: read afresh */ }
}
function writeFreshCache() {
  try { sessionStorage.setItem(FRESH_KEY, JSON.stringify({ v: 1, at: Date.now(), reads: fresh.reads, health: fresh.health })); } catch { /* skip the cache */ }
}
// The modules whose lines this view shows in full (so their heavy files are read too): the submodule shown, a module's
// overview, or every one on the Dashboard.
function shownModules(r) {
  if (r?.module?.shell === 'dashboard') return allModules().map(x => x.module);
  if (r?.module) return [r.module];
  if (r?.suite) return r.suite.modules;
  return [];
}
// Read what the lines need and is not fresh: every light file (the sidebar's lines and flags), the heavy ones this view
// shows, and the daily check's result. Never throws.
// On the Dashboard they are read after the Today panel has filled (loadToday calls this with afterToday), taking the
// panel's own answers for the files both read (todayAnswers), so no file is asked for twice.
const todayAnswers = new Map(); // absolute url → { at, json: Promise of the parsed body or null }
async function loadFreshness(r = state.route, { afterToday = false } = {}) {
  if (!fresh.mod || !state.registry) return;
  if (!afterToday && TODAY_PANEL && onDashboard()) return;
  const want = fresh.mod.wantedFields(state.registry), now = Date.now();
  const paths = [...new Set([...fresh.mod.readsOf(allModules().map(x => x.module)), ...fresh.mod.readsOf(shownModules(r), { heavy: true })])];
  const due = paths.filter(p => !(fresh.at[p] > now - FRESH_MS) && !fresh.pending.has(p));
  const health = !(fresh.healthAt > now - FRESH_MS) && !fresh.pending.has('status/health.json');
  if (!due.length && !health) return;
  const get = async (p, keep) => {
    fresh.pending.add(p);
    try {
      const shared = todayAnswers.get(new URL(p, document.baseURI).href);
      if (shared && Date.now() - shared.at < 60e3) { const j = await shared.json; if (j) { keep(j); fresh.failed.delete(p); return; } }
      const res = await fetch(p, { cache: 'no-cache', signal: abortAfter(TODAY_FETCH_MS) });
      if (!res.ok) throw new Error(String(res.status));
      keep(await res.json());
      fresh.failed.delete(p);
    } catch { fresh.failed.add(p); /* offline or unreadable: the line keeps what it had, or its rhythm */ }
    finally { fresh.pending.delete(p); }
  };
  await Promise.all([
    ...due.map(p => get(p, j => { fresh.reads[p] = fresh.mod.pick(j, want.get(p) || ['generated']); }).then(() => { fresh.at[p] = Date.now(); })),
    ...(health ? [readHealth().then(h => {
      if (h) fresh.health = { generated: typeof h?.generated === 'string' ? h.generated : null, ok: h?.ok === true ? true : h?.ok === false ? false : null,
        failing: (Array.isArray(h?.failing) ? h.failing : []).map(f => ({ what: typeof f?.what === 'string' ? f.what : '' })) };
      fresh.healthAt = Date.now();
    })] : []),
  ]);
  writeFreshCache();
  paintFreshness();
}
// Redraw every line on the page from what has been read: the sidebar, the top bar, the tiles, the tables, the boxes and
// the Dashboard's counts. Only text and titles change, never the layout around them.
function paintFreshness() {
  if (!fresh.mod || !state.registry) return;
  document.querySelectorAll('[data-fresh]').forEach(el => {
    const m = findModule(el.dataset.fresh)?.module, l = lineOf(ownLine(m, el.dataset.freshView ? findView(m, el.dataset.freshView) : null));
    el.hidden = !l;
    if (!l) return;
    el.classList.toggle('late', l.late);
    el.title = l.text;
    el.innerHTML = freshInner(l, el.dataset.form);
  });
  document.querySelectorAll('[data-fresh-suite]').forEach(el => { const s = findSuite(el.dataset.freshSuite); if (s) el.textContent = suiteFresh(s); });
  document.querySelectorAll('[data-fresh-late]').forEach(el => { const s = findSuite(el.dataset.freshLate), n = s ? lateIn(s) : 0; el.hidden = !n; el.innerHTML = `<b>${n}</b> late`; });
  document.querySelectorAll('#nav a.nav-item[data-route]').forEach(a => {
    const m = findModule(a.dataset.route.split('/')[1])?.module, l = lineOf(m);
    if (!l) return;
    a.title = l.text;
    const flag = a.querySelector('.flag.late');
    if (l.late && !flag) a.insertAdjacentHTML('beforeend', LATE_FLAG); else if (!l.late && flag) flag.remove();
  });
  const k = freshCounts();
  for (const id of ['recent', 'late']) {
    const b = $(`#view .prp-kpi[data-kpi="${id}"] b`), small = $(`#view .prp-kpi[data-kpi="${id}"] small`);
    if (b) b.textContent = k[id];
    if (small) small.textContent = kpiSmall(k.unread);
  }
}

/* --- Views ----------------------------------------------------------------- */
// A Dashboard tile: its foot says how fresh its data is (and whether it is in build, or opens in its own tab); where it
// is hosted is in its module's "About this module".
const tile = (suite, m) => `<a class="tile" href="${href(suite, m)}" data-suite="${suite.id}">
    <div class="row">${artIcon(m, 44)}</div>
    <h3>${esc(m.name)}</h3><p>${esc(m.description)}</p>
    <div class="foot">${statusFlag(m)}${freshHtml(m, 'line')}${m.opensInNewTab ? '<span>Opens in a new tab</span>' : ''}</div>
  </a>`;

/* --- Home page (#/) --------------------------------------------------------------------------------------------------
   The Home module's overview, where VM starts: its intro (the registry's tagline), a small button to the Dashboard, and
   every other module as a box, in registry order (Home has none: this page is its own). Each box is one link to the
   module's overview: on the front the module's code, its mark where it has one, its full title and its submodules'
   icons, and on the back its "summary", what you can do with it in a line or two. The box turns over (a 3D card flip,
   shell.css "Home page") while a mouse is over it, while it has keyboard focus, and on a touch screen at the first tap,
   the second tap opening it (setupHome); with reduced motion the back shows in place of the front, with no turn. The
   link is named by the title and described by the summary (aria-labelledby, aria-describedby), so a screen reader gets
   both whichever face is showing; the icons and "Module overview →" on the back only decorate or repeat what the link
   says and does, so they are hidden from it. */
const modBox = s => {
  const id = `mod-${esc(s.id)}`;
  return `<li class="mod" data-suite="${esc(s.id)}">
    <a class="mod-card" href="${href(s)}" aria-labelledby="${id}-name" aria-describedby="${id}-does ${id}-fresh">
      <span class="mod-turn">
        <span class="mod-face mod-front"><span class="mod-id"><span class="prp-code">${esc(s.code)}</span>${suiteMark(s, 40)}</span><span class="mod-name" id="${id}-name">${esc(s.title || s.name)}</span><span class="mod-subs" aria-hidden="true">${s.modules.map(m => artIcon(m, 20, 'sub')).join('')}</span></span>
        <span class="mod-face mod-back"><span class="mod-does" id="${id}-does">${esc(s.summary || s.description)}</span><span class="mod-fresh" id="${id}-fresh" data-fresh-suite="${esc(s.id)}">${esc(suiteFresh(s))}</span><span class="mod-go" aria-hidden="true">Module overview →</span></span>
      </span>
    </a>
  </li>`;
};
// The back of a box: the module's freshest line (a submodule's own), and how many of its submodules are late.
function suiteFresh(s) {
  if (!fresh.mod) return '';
  const x = fresh.mod.suiteLine(s, lineOf);
  return x.text + (x.late ? ` · ${x.late} late` : '');
}
function renderHome() {
  const P = state.registry.platform, home = findSuite(HOME), dash = home?.modules.find(m => m.shell === 'dashboard');
  $('#view').innerHTML = `<div class="page home" data-suite="${HOME}">
    <header class="head home-head"><div>
      <div class="prp-eyebrow">${esc(P.fullName)} <span class="sep">·</span> by ${esc(P.company)}</div>
      <h1 class="prp-title">${esc(home?.title || 'Home')}</h1>
      <p class="prp-dek">${esc(P.tagline)}</p></div>
      ${dash ? `<a class="prp-btn sm home-dash" href="${href(home, dash)}" title="${esc(dash.description)}">${artIcon(dash, 18, 'dash-icon')}${esc(dash.name)}</a>` : ''}
    </header>
    <ul class="mods" role="list" aria-label="Modules">${state.registry.suites.filter(s => s.id !== HOME).map(modBox).join('')}</ul>
    <footer class="footer"><span>${esc(P.fullName)} (${esc(P.name)}), by ${esc(P.company)}.</span><span>Registry v${esc(P.version)}</span>${creditLine()}</footer>
  </div>`;
}
// A tap turns a box over and a second tap on it opens its module; a tap anywhere else in the view turns it back (one on
// the sidebar or the top bar leaves it, and the next visit redraws it unturned). A mouse turns a box by hovering and the
// keyboard by focus (shell.css), so neither is held up here. A tap is told from a click by the pointer that made it: the
// click's own pointerType where the browser gives one, otherwise a touch pressed just before it (a click from the
// keyboard, or one a screen reader makes, is never a tap: it opens the module at once). Set up once: the boxes are
// redrawn on every visit.
function setupHome() {
  let down = { type: '', at: -Infinity };
  $('#view').addEventListener('pointerdown', e => { down = { type: e.pointerType, at: performance.now() }; }, { capture: true, passive: true });
  $('#view').addEventListener('click', e => {
    const card = e.target.closest?.('.mod-card');
    document.querySelectorAll('#view .mod-card.flipped').forEach(c => { if (c !== card) c.classList.remove('flipped'); });
    const tap = e.pointerType ? e.pointerType === 'touch' : !!e.detail && down.type === 'touch' && performance.now() - down.at < 1500;
    if (!card || !tap || card.classList.contains('flipped')) return;
    e.preventDefault();
    card.classList.add('flipped');
  });
}

/* --- Dashboard (#/home/dashboard) ---------------------------------------------------------------------------------
   The Home module's one submodule, drawn by the shell itself: the Today panel over every module and submodule. It was
   the home page, the Workspace, until November 2026; its catalogue still lists every module, Home's included. */
function renderDashboard(suite, module) {
  const P = state.registry.platform, mods = allModules();
  // The Today panel (PRP-ANALYSIS.md item 3): above the catalogue, the few lines that actually change. Its data loads
  // lazily after this paint (loadToday), so the cards are never held up; a cached session result, fresh or stale, is
  // dropped in here synchronously so a return visit shows it with no flash and no jump (a stale one is then refreshed
  // in place). The product counts move below it, as the analysis asks ("The counts can stay, below.").
  const today = TODAY_PANEL ? readTodayCache() : null;
  $('#view').innerHTML = `<div class="page" data-suite="${esc(suite.id)}">
    <header class="head">
      <div class="prp-eyebrow">${esc(suite.title || suite.name)} <span class="sep">·</span> ${esc(module.name)}</div>
      <h1 class="prp-title">${esc(module.name)}</h1>
      <p class="prp-dek">${esc(module.description)} Every tile says how fresh its data is, worked out from the data's own time and its refresh's schedule.</p>
      <p id="health" class="prp-status dash-health" hidden></p>
    </header>
    ${TODAY_PANEL ? `<section id="today" class="today" aria-label="Today on your Dashboard" aria-live="off"${today ? '' : ' aria-busy="true"'}>${todayInnerHtml(today?.groups)}</section>` : ''}
    <div class="prp-kpis today-kpis">
      <div class="prp-kpi" data-kpi="modules"><span>Modules</span><b>${state.registry.suites.length}</b><small>Home included</small></div>
      <div class="prp-kpi" data-kpi="submodules"><span>Submodules</span><b>${mods.length}</b><small>in all</small></div>
      <div class="prp-kpi" data-kpi="recent"><span>Updated in the last 24 hours</span><b>${esc(freshCounts().recent)}</b><small>${esc(kpiSmall(freshCounts().unread))}</small></div>
      <div class="prp-kpi" data-kpi="late"><span>Late</span><b>${esc(freshCounts().late)}</b><small>${esc(kpiSmall(freshCounts().unread))}</small></div>
    </div>
    ${state.registry.suites.map((s, i) => `<section class="group" data-suite="${s.id}">
      <div class="group-head"><span class="prp-code">${esc(s.code)}</span><h2 class="prp-h2"><span class="prp-section-no">${i + 1}.</span>${esc(s.title || s.name)}</h2><a class="more" href="${href(s)}">${overviewName(s)} →</a></div>
      <p>${esc(s.description)}</p>
      <div class="tiles">${s.modules.map(m => tile(s, m)).join('')}</div>
    </section>`).join('')}
    <footer class="footer"><span>${esc(P.fullName)} (${esc(P.name)}), by ${esc(P.company)}.</span><span>Registry v${esc(P.version)}</span>${creditLine()}</footer>
  </div>`;
  // The cards have painted. Fill the panel when the browser is idle (never on the first-paint path): a cache miss fetches
  // through the highlights module, a hit renders at once. It never throws into route().
  if (TODAY_PANEL) (window.requestIdleCallback ? requestIdleCallback(loadToday, { timeout: 1500 }) : setTimeout(loadToday, 0));
  (window.requestIdleCallback ? requestIdleCallback(loadHealth, { timeout: 1500 }) : setTimeout(loadHealth, 0));
}

/* --- The Dashboard's health mark ----------------------------------------------------------------------------------
   The daily data check (.github/workflows/freshness.yml, OPERATIONS.md "The alarm") writes status/health.json: when it
   ran, whether it passed and the plain names of what failed. The mark stays quiet while the last check passed; it names
   the failing stores and the check's date when it failed, and says so when the check has not run for three days. One
   small same-origin file, read at idle time (never the GitHub API from a visitor's browser); any problem reading it
   leaves the mark hidden, and it never throws into route(). */
const HEALTH_STALE_MS = 3 * 24 * 3600e3;
const HEALTH_NAMES = 4; // the most names the line lists before "and N more"
const shortDay = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const onDashboardHealth = () => (state.route?.suite?.id === HOME && state.route?.module?.shell === 'dashboard' ? $('#health') : null);
// status/health.json, read once in FRESH_MS for both the health mark and the freshness lines (null when it cannot be).
let healthRead = null;
function readHealth() {
  if (healthRead && Date.now() - healthRead.at < FRESH_MS) return healthRead.json;
  const json = fetch('status/health.json', { cache: 'no-cache', signal: abortAfter(TODAY_FETCH_MS) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  healthRead = { at: Date.now(), json };
  json.then(h => { if (h === null && healthRead?.json === json) healthRead = null; }); // a failed read is tried again next time
  return json;
}
async function loadHealth() {
  if (!onDashboardHealth()) return;
  try {
    const h = await readHealth();
    if (!h) return;
    const at = Date.parse(h?.generated), el = onDashboardHealth();
    if (!el || !Number.isFinite(at)) return;
    let tone, text;
    if (Date.now() - at > HEALTH_STALE_MS) [tone, text] = ['warn', `The data check has not run since ${shortDay(at)}.`];
    else if (h.ok === false) {
      const names = [...new Set((Array.isArray(h.failing) ? h.failing : []).map(f => String(f?.name || f?.what || '')).filter(Boolean))];
      const shown = names.slice(0, HEALTH_NAMES).join(', ') + (names.length > HEALTH_NAMES ? ` and ${names.length - HEALTH_NAMES} more` : '');
      [tone, text] = ['bad', `Data check failed on ${shortDay(at)}${shown ? `: ${shown}` : ''}.`];
    } else return; // passed, and recently: quiet
    const run = typeof h.run === 'string' && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/.test(h.run) ? h.run : '';
    el.className = `prp-status ${tone} dash-health`;
    // The link flows on in the same line of words, so on a phone the dot stays beside them.
    el.innerHTML = `<span>${esc(text)}${run ? ` <a href="${esc(run)}" target="_blank" rel="noopener">Details</a>` : ''}</span>`;
    el.hidden = false;
  } catch { /* offline, no file yet, or not JSON: no mark */ }
}
// The submodules the shell draws itself, by their registry "shell" value.
const SHELL_PAGES = new Map([['dashboard', renderDashboard]]);

// A module's overview: its submodules, each with its freshness line (where the Kind, Status and Host columns were), and
// "About this module" at its foot, which says where they are hosted. A module's own paragraphs for it (the registry's
// optional suite "notes": [{ head, text }], plain text; Bibliotheca's "Written by AI." line, order step 5, the marks
// design (a)) follow Pictures.
function renderSuite(suite) {
  // The module's picture of Vitruvius at the head of its overview, large enough to see what he holds; decorative (no
  // alt text), since the module's name is the heading beside it. Each submodule's picture beside its name and words.
  const figure = suiteMark(suite, 104).replace('class="suite-mark"', 'class="suite-figure"');
  $('#view').innerHTML = `<div class="page" data-suite="${suite.id}">
    <header class="head${figure ? ' has-figure' : ''}">${figure}<div>
      <div class="prp-eyebrow">${esc(state.registry.platform.name)} <span class="sep">/</span> Module ${esc(suite.code)}</div>
      <h1 class="prp-title">${esc(suite.title || suite.name)}</h1><p class="prp-dek">${esc(suite.description)}</p>
      <div class="prp-meta"><span><b>${suite.modules.length}</b> submodules</span><span data-fresh-late="${esc(suite.id)}"${lateIn(suite) ? '' : ' hidden'}><b>${lateIn(suite)}</b> late</span></div>
    </div></header>
    <div class="list prp-panel"><table class="prp-table">
      <thead><tr><th scope="col">Submodule</th><th scope="col">Last update</th><th scope="col"><span class="sr-only">Open</span></th></tr></thead>
      <tbody>${suite.modules.map(m => `<tr>
        <td><div class="sub-row">${artIcon(m, 44, 'row-icon')}<div><a class="name" href="${href(suite, m)}">${esc(m.name)}</a>${statusFlag(m) ? ` ${statusFlag(m)}` : ''}<p>${esc(m.description)}</p></div></div></td>
        <td class="fresh-cell">${freshHtml(m, 'line')}</td>
        <td><a class="prp-btn sm" href="${href(suite, m)}">Open</a></td></tr>`).join('')}</tbody></table></div>
    <section class="prp-panel about" aria-labelledby="about-${esc(suite.id)}">
      <div class="prp-panel-head"><h2 class="prp-h3" id="about-${esc(suite.id)}">About this module</h2></div>
      <div class="prp-panel-body">
        <p><b>Hosting.</b> ${esc(fresh.mod ? fresh.mod.hostingAbout(suite) : '')}</p>
        <p><b>Last update.</b> Each line is worked out from the data's own time and its refresh's schedule, never written by hand; times are UTC. A line says Late when its data is older than twice its schedule plus three hours, or when the daily data check found its store failing. A page with no timed data says what it is instead: on demand, a course, reference data, or private.</p>
        <p><b>Pictures.</b> ${creditLine()}</p>${(suite.notes || []).map(n => `
        <p><b>${esc(n.head)}</b> ${esc(n.text)}</p>`).join('')}
      </div>
    </section>
  </div>`;
}
const lateIn = suite => (fresh.mod ? suite.modules.filter(m => lineOf(m)?.late).length : 0);

// A view with a page of its own (one of Auto Trader's three parts) is named under its submodule, with its own words and
// its own freshness line where it has one.
function renderNotice(suite, m, body, v = null) {
  const own = v || m;
  $('#view').innerHTML = `<div class="page" data-suite="${suite.id}"><div class="prp-panel launch">
    <div class="prp-eyebrow">${esc(suite.title || suite.name)} <span class="sep">·</span> ${esc(m.name)}${v ? ` <span class="sep">·</span> ${esc(v.name)}` : ''}</div>
    <h1 class="prp-title">${esc(own.name)}</h1><p class="prp-dek">${esc(own.description || m.description)}</p><div class="prp-meta">${freshHtml(m, 'line', v)}</div>${body}</div></div>`;
}
// Submodules (and views) behind their own sign-in (Cloudflare Access) can't sign in inside another site's frame:
// browsers block the third-party cookie. Registry flag: "opensInNewTab": true.
function renderLaunch(suite, m, url, v = null) {
  const abs = new URL(url, location.href).href, name = (v || m).name;
  renderNotice(suite, m, `<div class="prp-note" style="margin-top:18px"><b>Opens in its own tab.</b> ${esc(name)} is private and asks you to sign in, which browsers don't allow inside another site's frame.</div>
    <div class="actions"><a class="prp-btn primary" href="${esc(abs)}" target="_blank" rel="noopener">Open ${esc(name)} ↗</a></div>`, v);
}

/* --- Dashboard "Today" panel (PRP-ANALYSIS.md item 3: "Make the Workspace a workspace, not a catalogue") ------------
   The Dashboard's cards never change, so above them we show the few things that do — the biggest 7-day volatility
   movers, the topics rising and falling in the briefings' headlines, the next votes and summits, and a market snapshot
   — each line opening the one thing it names (a country, a topic, an event, a ticker) in the submodule it came from,
   through the shell's deep link (?at=). (It was the Workspace home's, at #/, until the Home page took that address in
   November 2026; it is only ever on the Dashboard, #/home/dashboard, now.) The data is design/prp-highlights.js over
   the small summaries each store's own build writes beside it (integration/scripts/heads.mjs, in step with the store,
   read with no-cache so a refresh shows at once) and the trade-desk public API.
   To honour the analysis's performance mandate it is NEVER on the first-paint path: renderDashboard() paints the cards,
   then schedules loadToday() for idle time. The panel has five fixed slots (TODAY_SLOTS); each shows a loading card
   until its group settles, then the group, as soon as its own sources have answered (the slowest is never waited on:
   every request gives up after TODAY_FETCH_MS). Every card reserves the height of its fullest content (shell.css), so
   neither the fill nor a refresh moves anything below it. A group whose source failed shows a quiet "not available" in
   its slot; only when every source fails is the panel hidden.
   The result is kept in sessionStorage with when it was written and until when it is fresh (45 minutes, or the next UTC
   midnight if that is sooner: the module's cacheEntry). A fresh entry is shown and nothing is fetched; a stale one is
   shown at once and refreshed in place, slot by slot; and while the Dashboard stays open the panel refreshes itself
   when its entry goes stale. The panel is aria-live="off" inside the view's polite live region, so its fill and
   refreshes are not read out over whatever the reader is doing; it is a labelled region with headings, there to be
   visited.
   Every string is DATA from the module (or the session cache) and is escaped with esc() before it reaches the DOM,
   exactly as tile()/navItem() do, and a link is only ever a shell route. The honest time-window label the module
   computes for each group is shown verbatim, never sharpened. */
const TODAY_PANEL = true;
const TODAY_KEY = 'prp.today.v3';   // the session cache, { v: 3, at, until, groups }; bump the version if its shape changes
const TODAY_SLOTS = ['volatility', 'briefings', 'calendar', 'markets', 'monthly']; // the module's GROUP_IDS, in order (tests compare)
const TODAY_LINES = 5;              // the module's MAX_LINES: the most lines a card shows, and the room it reserves for
const TODAY_FETCH_MS = 8000;        // no source is waited on longer than this
let todayPending = false;           // one load at a time
let todayLoads = 0;                 // numbers each load, so a slot filled by this load is not filled again
let todayTimer = 0;                 // looks again when the entry goes stale while the Dashboard stays open
// The panel is drawn and filled only while the Dashboard is shown (and only there).
const onDashboard = () => !!$('#today') && state.route?.suite?.id === HOME && state.route?.module?.shell === 'dashboard';
const shellRoute = h => (SHELL_ROUTE.test(String(h || '')) ? h : '#/'); // a link is only ever a shell route
const abortAfter = ms => (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined);

// The session cache, read and written exactly like the theme's localStorage (setupTheme / applyTheme): every access is
// wrapped so private mode, blocked storage or a bad value can never throw. An empty or malformed entry reads as none.
function readTodayCache() {
  try {
    const e = JSON.parse(sessionStorage.getItem(TODAY_KEY) || 'null');
    return e && e.v === 3 && Number.isFinite(e.at) && Number.isFinite(e.until) && Array.isArray(e.groups) && e.groups.length ? e : null;
  } catch { return null; }
}
function writeTodayCache(entry) {
  try { sessionStorage.setItem(TODAY_KEY, JSON.stringify(entry)); sessionStorage.removeItem('prp.today.v1'); sessionStorage.removeItem('prp.today.v2'); } catch { /* private mode or quota: just skip the cache */ }
}
const todayFresh = e => !!e && Date.now() >= e.at && Date.now() < e.until;

// One line: a link into its submodule, the headline value toned (the module's only styling hint: up/down for a market's
// gain or loss, worse/better for a rise or fall in volatility), the quieter detail below. Every field is data, so each is
// escaped; the title gives the full line back when it is clipped.
const TONES = { up: 'up', down: 'down', worse: 'worse', better: 'better' };
function todayItem(it) {
  const tone = TONES[it.tone] ? ' ' + TONES[it.tone] : '';
  const value = it.value ? `<span class="today-val${tone}">${esc(it.value)}</span>` : '';
  const detail = it.detail ? `<span class="today-detail">${esc(it.detail)}</span>` : '';
  const full = [it.label, it.value, it.detail].filter(Boolean).join(' · ');
  return `<a class="today-row" href="${esc(shellRoute(it.href))}" title="${esc(full)}"><span class="today-label">${esc(it.label)}</span>${value}${detail}</a>`;
}
// One group: a titled card (title, a link into the module named for where it goes, the honest window and source line)
// over its lines and its note (what was left out, or why there is nothing to show).
function todayCard(g, load = 0) {
  const items = (Array.isArray(g.items) ? g.items : []).slice(0, TODAY_LINES);
  const src = g.source ? `<span class="today-src">${g.window ? ' · ' : ''}${esc(g.source)}</span>` : '';
  return `<section class="today-card" data-group="${esc(g.id)}" data-state="${g.unavailable ? 'unavailable' : 'ready'}"${load ? ` data-load="${load}"` : ''}>
    <div class="today-head"><h3 class="prp-h3 today-h" title="${esc(g.title)}">${esc(g.title)}</h3><a class="more" href="${esc(shellRoute(g.href))}" aria-label="View ${esc(g.link || g.title)}">View →</a>
      <p class="today-win">${esc(g.window)}${src}</p></div>
    <div class="today-list">${items.map(todayItem).join('')}${g.note ? `<p class="today-note">${esc(g.note)}</p>` : ''}</div>
  </section>`;
}
// A slot while its group loads: the same card, the same reserved height, bars for text; hidden from screen readers.
const todaySkeleton = id => `<section class="today-card today-skeleton" data-group="${id}" data-state="loading" aria-hidden="true">
    <div class="today-head"><span class="sk sk-title"></span><span class="sk sk-win"></span></div>
    <div class="today-list">${'<span class="sk-row"><span class="sk"></span><span class="sk sk-sub"></span></span>'.repeat(TODAY_LINES)}</div></section>`;
// The panel: a slot per group, from the session cache when there is one, otherwise loading.
const todayInnerHtml = groups => `<h2 class="today-title">Today</h2><div class="today-grid">${TODAY_SLOTS.map(id => {
  const g = Array.isArray(groups) ? groups.find(x => x?.id === id) : null;
  return g ? todayCard(g) : todaySkeleton(id);
}).join('')}</div>`;

// Put one group into its slot. A refresh can land while a reader is on one of the card's links, so focus goes back to
// the link in the same place (the replacement has the same links in the same order, or fewer).
function renderTodaySlot(g, load) {
  const old = TODAY_SLOTS.includes(g?.id) ? $(`#today .today-card[data-group="${g.id}"]`) : null;
  if (!old) return;
  const links = [...old.querySelectorAll('a')], at = links.indexOf(document.activeElement);
  old.insertAdjacentHTML('afterend', todayCard(g, load));
  const card = old.nextElementSibling;
  old.remove();
  if (at >= 0) (card.querySelectorAll('a')[at] || card.querySelector('a'))?.focus({ preventScroll: true });
}

// Load the panel after the Dashboard is interactive, and again whenever its entry has gone stale. A fresh entry needs
// nothing. Otherwise the highlights module fetches every source at once (it never rejects) and hands each group over as
// it settles; each goes straight into its slot, replacing the loading card or the stale group. The viewer may leave the
// Dashboard while this runs, so the DOM is checked before every touch; called at idle time and by a timer, so it never
// throws.
async function loadToday() {
  clearTimeout(todayTimer);
  if (!onDashboard()) return; // only on the Dashboard (#/home/dashboard), only while shown
  const again = e => { todayTimer = setTimeout(loadToday, Math.max(0, e.until - Date.now()) + 1000); };
  const cached = readTodayCache();
  if (todayFresh(cached)) { again(cached); loadFreshness(state.route, { afterToday: true }); return; }
  if (todayPending) return;
  todayPending = true;
  const load = ++todayLoads, settled = {};
  $('#today').setAttribute('aria-busy', 'true');
  try {
    const { buildTodayHighlights, cacheEntry } = await import(new URL('design/prp-highlights.js', document.baseURI).href);
    await buildTodayHighlights({
      // base '' (the default) → same-origin data paths resolve like the shell's own fetch('registry.json'). Every request
      // carries AbortSignal.timeout(TODAY_FETCH_MS), and the module stops waiting for it then too, so no slow source can
      // hold its slot (or any other) beyond that. This site's summaries are asked for afresh (no-cache), as Highbrowse
      // asks for the stores, so the panel never shows an older copy than the page it links to.
      // Each answer from this site is kept for a minute, so the freshness lines read after the panel take it rather
      // than asking again (the clone is made before the module reads the body).
      fetch: url => {
        const res = fetch(url, { signal: abortAfter(TODAY_FETCH_MS), ...(/^https?:/i.test(String(url)) ? {} : { cache: 'no-cache' }) });
        if (!/^https?:/i.test(String(url))) todayAnswers.set(new URL(url, document.baseURI).href, { at: Date.now(), json: res.then(r => (r.ok ? r.clone().json() : null)).catch(() => null) });
        return res;
      },
      timeoutMs: TODAY_FETCH_MS,
      onGroup: g => { if (!TODAY_SLOTS.includes(g?.id)) return; settled[g.id] = g; if (onDashboard()) renderTodaySlot(g, load); },
    });
    const groups = TODAY_SLOTS.map(id => settled[id]).filter(Boolean);
    const any = groups.some(g => !g.unavailable);
    if (any) { const entry = cacheEntry(groups); writeTodayCache(entry); if (onDashboard()) again(entry); }
    if (onDashboard()) {
      // A slot this load has not filled (the viewer left the Dashboard and came back meanwhile) gets its group now.
      for (const g of groups) if (!$(`#today .today-card[data-group="${g.id}"][data-load="${load}"]`)) renderTodaySlot(g, load);
      if (!any) $('#today').hidden = true; // nothing could be read at all (offline): no box of four apologies
    }
  } catch { if (onDashboard()) $('#today').hidden = true; } // the module itself could not be loaded: hide the panel, never break the shell
  finally { todayPending = false; $('#today')?.removeAttribute('aria-busy'); loadFreshness(state.route, { afterToday: true }); }
}

/* --- Frames: one persistent iframe per submodule and view, so each keeps its state ---------------------------------
   Frames are keyed by submodule and view, never by address. A deep link to a submodule whose frame exists moves that
   frame: when only the hash differs it is a same-document navigation (no reload; the page's hashchange handler
   re-renders), otherwise the new address loads in the same frame. Frames move with location.replace, so they add
   nothing to the browser's history and Back and Forward follow the shell's own address. A plain visit (no ?at=) shows
   the frame as it was left. Submodules sharing one page with different queries (the calendars, the courses, Kino's
   categories) are different submodules, so they keep separate frames. */
const views = m => m.views || [];
// A plain visit to a page whose address is one of its views is that view (Realtime Battlefield is its live map).
const frameKey = r => `${r.module.id}/${r.view?.id || views(r.module).find(v => v.url === r.module.url)?.id || ''}`;
const visibleFrame = () => ($('#frames').hidden ? null : $('#frames iframe.active'));
// The page in a frame, when it is on this origin (null otherwise).
const frameDocument = frame => { try { return frame.contentDocument; } catch { return null; } };
// Where a frame is now: its own address when it is on this origin, otherwise the address the shell last gave it.
function frameAddress(frame) {
  try { const u = frame.contentWindow.location.href; if (u && u !== 'about:blank') return u; } catch { /* another origin */ }
  return new URL(frame.dataset.url || frame.src, location.href).href;
}
/* Loading. While the frame in view loads a new page, a thin bar runs along the top of the workspace and Vitruvius, VM's
   mascot (design/vm-loading.svg: he runs on the spot in his circle), plays in its middle. Both
   start where a frame starts a new document (createFrame, moveFrame to another page, reloadFrame) and end at the frame's
   load event, or after a safety timeout in case none comes. A hash-only move never calls setLoading, so neither shows
   for one; nor do switches to a frame that has already loaded. The figure waits LOADER_DELAY_MS before it goes up, so a
   page that lands within that never shows it (no flash), and it comes down with the load event, never after it. The
   figure is laid over the frame with no pointer events and hidden from screen readers (the bar is the progress bar): it
   covers nothing you could click and holds up nothing. The SVG carries its own colours, so it reads in both themes.
   It is inlined rather than an <img>: as an image in Edge it ignored the page's (emulated) reduced-motion setting and
   kept rolling, where inline its own prefers-reduced-motion rule stops every animation and leaves one still frame; and
   an inline copy starts its loop afresh each time it is put up, so the figure is always seen setting off. Its class
   and keyframe names carry a vml- prefix, so its <style> cannot touch the shell's. The markup is fetched once, when a
   frame first loads, beside the frame's own load: until it has come, only the bar shows. */
const LOADER_DELAY_MS = 300;
let loaderCheck = 0; // the one pending re-check that puts the figure up once a load has run long enough
const loaderArt = { svg: '', asked: false };
function loaderSvg() {
  if (!loaderArt.asked) {
    loaderArt.asked = true;
    fetch('design/vm-loading.svg').then(r => (r.ok ? r.text() : '')).then(t => {
      if (!/^\s*<svg[\s>]/.test(t)) return; // a missing file (or a host's HTML fallback page) leaves just the bar
      loaderArt.svg = t; syncLoading();
    }).catch(() => { /* offline: the bar alone */ });
  }
  return loaderArt.svg;
}
function setLoading(frame, on) {
  const was = frame.hasAttribute('data-loading');
  frame.toggleAttribute('data-loading', on);
  clearTimeout(frame.loadingTimer);
  if (on) {
    if (!was) frame.loadingSince = performance.now(); // a move while loading keeps the first start
    frame.loadingTimer = setTimeout(() => setLoading(frame, false), 20000);
  }
  syncLoading();
}
function syncLoading() {
  const frame = visibleFrame(), busy = !!frame?.hasAttribute('data-loading');
  const bar = $('#frames .loading-bar'), figure = $('#frames .vm-loader');
  if (busy && !bar) $('#frames').insertAdjacentHTML('afterbegin', '<div class="loading-bar" role="progressbar" aria-label="Loading"></div>');
  else if (!busy && bar) bar.remove();
  // The figure goes up once the load has run LOADER_DELAY_MS, and comes down the moment the frame is no longer loading.
  const due = busy ? frame.loadingSince + LOADER_DELAY_MS - performance.now() : 0;
  if (busy && due <= 0 && !figure) { const svg = loaderSvg(); if (svg) $('#frames').insertAdjacentHTML('beforeend', `<div class="vm-loader" aria-hidden="true">${svg}</div>`); }
  else if (!busy && figure) figure.remove();
  // Not due yet: fetch the art meanwhile and look again when it is (switching frames meanwhile re-runs this anyway).
  clearTimeout(loaderCheck);
  if (busy && due > 0) { loaderSvg(); loaderCheck = setTimeout(syncLoading, due + 15); }
}
function createFrame(key, r, url) {
  const frame = document.createElement('iframe');
  frame.title = `${r.module.name}${r.view ? ' · ' + r.view.name : ''}`;
  frame.allow = 'clipboard-write; fullscreen'; frame.referrerPolicy = 'strict-origin-when-cross-origin';
  Object.assign(frame.dataset, { key, module: r.module.id, suite: r.suite.id, url: new URL(url, location.href).href });
  if (r.view) frame.dataset.view = r.view.id;
  frame.src = url;
  frame.addEventListener('load', () => {
    setLoading(frame, false); postTheme(frame);
    // A new page in Kino's frame: the film it was playing has gone. The first page's own load event can come after it has
    // already posted (Follow pressed while its fonts or the map's scripts were still loading), so a load only clears
    // the bar when the page in the frame is not the one that posted it.
    if (state.np?.frame === frame && frameDocument(frame) !== state.np.doc) setNowPlaying(null);
  });
  setLoading(frame, true);
  return frame;
}
function moveFrame(frame, url) {
  // While a page is loading, compare with where it is going rather than where it was; but once the page it was sent to
  // has arrived (only its images, fonts or scripts from other sites still coming, which can take seconds), its own
  // address is where it is: the address it was sent to can differ in form (kino/index.html is served at kino/, with a
  // 308), and a hash written on that form would load the page afresh and lose its state (a film following along).
  const to = new URL(url, location.href), sent = new URL(frame.dataset.url || frameAddress(frame)), at = new URL(frameAddress(frame));
  const from = frame.hasAttribute('data-loading') && !samePage(at, sent) ? sent : at;
  frame.dataset.url = to.href;
  if (from.href === to.href) return;
  // The same page with another hash: change only the hash, on the page's own address, so it stays in place (no reload).
  if (samePage(from, to)) {
    if (from.hash === to.hash) return;
    const here = new URL(from.href); here.hash = to.hash;
    try { frame.contentWindow.location.replace(here.href); } catch { frame.src = to.href; }
    return;
  }
  try { frame.contentWindow.location.replace(to.href); } catch { frame.src = to.href; }
  setLoading(frame, true);
}
function reloadFrame(frame) {
  try { frame.contentWindow.location.reload(); setLoading(frame, true); return; } catch { /* another origin: load it afresh */ }
  // Setting the same address with a hash would only scroll, so a page on another origin gets a new frame in its place.
  const r = { module: findModule(frame.dataset.module).module, suite: { id: frame.dataset.suite }, view: null };
  const fresh = createFrame(frame.dataset.key, r, frameAddress(frame));
  if (frame.dataset.view) fresh.dataset.view = frame.dataset.view;
  fresh.title = frame.title; fresh.className = frame.className;
  if (state.np?.frame === frame) setNowPlaying(null);
  frame.replaceWith(fresh);
  state.frames.set(frame.dataset.key, fresh);
  syncLoading();
}
function showFrame(r, url, deep) {
  const key = frameKey(r);
  let frame = state.frames.get(key);
  if (!frame) { frame = createFrame(key, r, url); $('#frames').appendChild(frame); state.frames.set(key, frame); }
  else if (deep) moveFrame(frame, url);
  state.frames.forEach(f => f.classList.toggle('active', f === frame));
  syncLoading();
  return frame;
}

/* --- Kino now playing ---------------------------------------------------------------------------------------------
   While Kino follows along, its frame is hidden and the film's captions and controls can't be seen. Kino posts
   { type: 'prp:nowplaying', doc, scene, caption, playing, route } (or { stopped: true }) to the shell, which shows a
   compact bar over the bottom of the workspace; its buttons post { type: 'prp:kino-control', action } back to Kino's
   frame (Play calls the frame's prpKinoUnlock() first, inside the tap, for iOS). Same origin only. Protocol:
   kino/README.md ("Now playing"). */
function nowPlayingMessage(e) {
  const frame = [...state.frames.values()].find(f => f.contentWindow === e.source);
  if (!frame) return;
  const d = e.data;
  if (d.stopped) { if (state.np?.frame === frame) setNowPlaying(null); return; }
  const num = v => (Number.isFinite(+v) ? Math.max(0, Math.round(+v)) : 0);
  const own = findModule(frame.dataset.module);
  setNowPlaying({
    frame, doc: frameDocument(frame), title: String(d.doc?.title || 'Kino'), index: num(d.scene?.index), count: num(d.scene?.count), scene: String(d.scene?.title || ''),
    caption: String(d.caption || '').replace(/\s+/g, ' ').trim(), playing: d.playing === true, ended: d.ended === true,
    route: SHELL_ROUTE.test(String(d.route || '')) ? d.route : href(own?.suite, own?.module),
  });
}
function setNowPlaying(np) { state.np = np; syncNowPlaying(); }
function syncNowPlaying() {
  const np = state.np, bar = $('#np'), show = !!np && np.frame.isConnected && np.frame !== visibleFrame();
  document.documentElement.classList.toggle('np-on', show); // lifts the Documentary button above the bar on phones
  if (!show) {
    if (!bar.hidden && bar.contains(document.activeElement)) visibleFrame()?.focus();
    bar.hidden = true;
    return;
  }
  $('#np-title').textContent = np.title;
  $('#np-n').textContent = `${Math.min(np.index + 1, np.count || 1)}/${np.count || 1}`;
  $('#np-n').title = np.scene ? `Scene ${np.index + 1}: ${np.scene}` : '';
  const cap = $('#np-cap');
  if (cap.textContent !== np.caption) { cap.textContent = np.caption; cap.title = np.caption; } // the live region speaks only on a new sentence
  const play = $('#np-play'), label = np.playing ? 'Pause' : 'Play';
  if (play.getAttribute('aria-label') !== label) { play.textContent = np.playing ? '❚❚' : '▶\uFE0E'; play.setAttribute('aria-label', label); play.title = `${label} the film`; }
  $('#np-back').setAttribute('href', np.route);
  for (const id of ['#np-prev', '#np-play', '#np-next']) $(id).hidden = np.ended; // a finished film offers only Stop and "Back to film"
  bar.hidden = false;
  document.documentElement.style.setProperty('--np-h', `${bar.offsetHeight}px`);
}
function kinoControl(action) {
  const np = state.np;
  if (!np) return;
  if (action === 'play' || action === 'pause') { np.playing = action === 'play'; syncNowPlaying(); } // at once; Kino's reply confirms it
  if (action === 'stop') setNowPlaying(null); // the bar goes at once, even if Kino's frame has gone
  try { np.frame.contentWindow.postMessage({ type: 'prp:kino-control', action }, location.origin); } catch { /* the frame has gone */ }
}
// A film that follows along moves the shell to each scene's place. When you move the shell yourself while it plays (the
// sidebar, a link, Back), you have left it behind, so it pauses; the bar's Play resumes it. Kino's own moves are told
// apart by the prp:navigate message that precedes each: the address it asked for is the one exempt move.
function pauseFilmOnManualMove() {
  const np = state.np;
  if (location.hash === state.kinoMove) { state.kinoMove = null; return; }
  if (np?.playing && np.frame !== visibleFrame()) kinoControl('pause');
}
function setupNowPlaying() {
  $('#np-play').onclick = () => {
    const action = state.np?.playing ? 'pause' : 'play';
    // iOS lets audio play only from inside a tap, and Kino hears this button by postMessage, after the tap is over: its
    // frame (same origin) is unlocked here first, synchronously (prpKinoUnlock, kino.js), or an online voice's first clip
    // would be refused once the proxy had already made and counted it, and the device voice would read instead.
    if (action === 'play') { try { state.np?.frame.contentWindow.prpKinoUnlock?.(); } catch { /* another origin, or the frame has gone */ } }
    kinoControl(action);
  };
  $('#np-prev').onclick = () => kinoControl('prev');
  $('#np-next').onclick = () => kinoControl('next');
  $('#np-stop').onclick = () => kinoControl('stop');
  // "Back to film" is a link to the film's route (so it can also open in a new tab); after the shell has switched to
  // Kino's frame, focus goes into it, where the film's own keys work.
  $('#np-back').addEventListener('click', e => {
    const frame = state.np?.frame;
    if (!frame || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (location.hash === e.currentTarget.getAttribute('href')) { e.preventDefault(); route(); frame.focus(); return; }
    const focus = () => frame.focus();
    window.addEventListener('hashchange', focus, { once: true });
    setTimeout(() => window.removeEventListener('hashchange', focus), 1500);
  });
}

/* --- Router ---------------------------------------------------------------- */
function route() {
  const r = parseRoute();
  // Rewrite old addresses (aliases, moved submodules, views that became submodules, #/home) to their canonical form.
  const canon = href(r.suite, r.module, r.view) + (r.query && !r.home ? '?' + r.query : '');
  if ((r.suite || r.module || r.home) && location.hash !== canon && location.hash.replace(/^#\/?/, '#/') !== canon) { history.replaceState(null, '', canon); }
  state.route = r;
  if (r.suite) document.documentElement.dataset.suite = r.suite.id; else delete document.documentElement.dataset.suite;

  const at = r.module?.url ? deepLink(r) : null, base = r.module?.url ? (r.view?.url || r.module.url) : null;
  const url = at || base;
  const newTab = r.view?.opensInNewTab ?? r.module?.opensInNewTab;
  const framed = !!url && !newTab;
  $('#view').hidden = framed;
  $('#frames').hidden = !framed;

  let frame = null;
  // A deep link to the page's own address (e.g. "open Volatility") is a plain visit: the frame shows as it was left.
  if (framed) frame = showFrame(r, url, !!at && new URL(at).href !== new URL(base, location.href).href);
  else if (url) renderLaunch(r.suite, r.module, url, r.view);
  else if (SHELL_PAGES.has(r.module?.shell)) SHELL_PAGES.get(r.module.shell)(r.suite, r.module); // the Dashboard
  else if (r.module) renderNotice(r.suite, r.module, `<div class="prp-note" style="margin-top:18px"><b>Not published yet.</b> It will open here once it has a live address.</div>`);
  else if (r.suite) renderSuite(r.suite);
  else renderHome();
  // A frame in full screen (Kino's film) is left when the shell shows anything else, however the shell moved.
  if (document.fullscreenElement && document.fullscreenElement !== frame) document.exitFullscreen().catch(() => {});

  if (!framed) { $('#view').scrollTop = 0; syncLoading(); }
  const P = state.registry.platform;
  // "<Submodule> · VM", "<Module title> · VM", and the product's full name on the Home page (index.html's own <title>).
  document.title = [r.view?.name, r.module?.name, r.suite && !r.module ? r.suite.title || r.suite.name : null, r.suite ? P.name : P.fullName].filter(Boolean).join(' · ');
  renderTop(r, frame);
  highlightNav(r);
  syncNowPlaying();
  closeMenu();
}

/* --- Search: submodules, plus a jump into the Master Index ------------------ */
function setupFind() {
  const input = $('#find'), results = () => $('#search-results');
  const enc = findModule('encyclopedia');
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    document.querySelectorAll('#nav [data-search]').forEach(el => { el.hidden = !!q && !el.dataset.search.includes(q); });
    document.querySelectorAll('#nav .suite').forEach(s => { const any = [...s.querySelectorAll('[data-search]')].some(el => !el.hidden); s.hidden = !!q && !any; if (q) s.open = true; });
    document.querySelectorAll('#nav .suite-link, #nav .home-link').forEach(el => { el.hidden = !!q; });
    const box = results();
    if (q && enc) {
      const at = new URL(`${enc.module.url}#explore?q=${encodeURIComponent(input.value.trim())}`, location.href).href;
      box.innerHTML = `<a class="nav-item" href="${href(enc.suite, enc.module)}?at=${encodeURIComponent(at)}" data-entity-search><span class="icon" aria-hidden="true">◈</span><span class="grow">Search the Master Index for “${esc(input.value.trim())}”</span></a>`;
      box.hidden = false;
    } else box.hidden = true;
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const first = [...document.querySelectorAll('#nav [data-search]')].find(el => !el.hidden) || $('#nav [data-entity-search]');
      if (first) { location.hash = first.getAttribute('href'); input.value = ''; input.dispatchEvent(new Event('input')); input.blur(); }
    } else if (e.key === 'Escape') { input.value = ''; input.dispatchEvent(new Event('input')); input.blur(); }
  });
  // On a phone the search box is in the drawer, so "/" opens the drawer at it when it is closed.
  document.addEventListener('keydown', e => { if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName)) { e.preventDefault(); if (phone.matches && !$('#side').classList.contains('open')) setDrawer(true, true); else { if (isCollapsed()) setCollapsed(false, false); input.focus(); } } });
}

/* --- Skip link: focus the workspace (the page in its frame, or the heading of a shell page) without touching the
   address, since the routes live in the hash. ----------------------------------------------------------------------- */
function setupSkip() {
  $('.skip').addEventListener('click', e => {
    e.preventDefault();
    const target = visibleFrame() || $('#view h1') || $('#view');
    if (target.tagName !== 'IFRAME') target.tabIndex = -1;
    target.focus();
  });
}

/* --- Phone drawer ---------------------------------------------------------------------------------------------------
   At 900 px and below the sidebar is a drawer. Closed, it is inert (off screen and out of the tab order). Open, it is
   modal: the rest of the page (the workspace, the Documentary button and reader) is inert under a scrim, and the scrim,
   Escape, its close button or any link in it (even to the page already shown) closes it. Opening moves focus into it
   (to the search box from the keyboard); closing while focus is in it puts focus back on ☰. */
const phone = window.matchMedia('(max-width: 900px)');
let behindDrawer = []; // what the open drawer made inert, given back when it closes
function setDrawer(open, toSearch = false) {
  const side = $('#side'), wasOpen = side.classList.contains('open'), active = document.activeElement;
  open = open && phone.matches;
  side.classList.toggle('open', open);
  side.inert = phone.matches && !open;
  $('#menu').setAttribute('aria-expanded', String(open));
  $('#scrim').hidden = !open;
  if (open && !wasOpen) {
    behindDrawer = [$('#main'), ...[...document.body.children].filter(el => !el.contains(side) && !el.inert && el.tagName !== 'SCRIPT')];
    behindDrawer.forEach(el => { el.inert = true; });
    if (toSearch) $('#find').focus(); else { side.tabIndex = -1; side.focus(); }
  } else if (!open && wasOpen) {
    behindDrawer.forEach(el => { el.inert = false; });
    behindDrawer = [];
    if (side.contains(active) || active === document.body || !active) $('#menu').focus();
  }
}
function closeMenu() { setDrawer(false); }

/* --- Sidebar collapse -----------------------------------------------------------------------------------------------
   Above 900 px the sidebar can be hidden so the page you are looking at gets the whole width; the choice is remembered
   in this browser (prp.sidebar) and applied before first paint by index.html. At 900 px and below the sidebar is the
   phone drawer instead, so the switch is hidden there and the class does nothing (shell.css). */
const SIDE_KEY = 'prp.sidebar';
const isCollapsed = () => document.documentElement.classList.contains('side-collapsed') && !phone.matches;
function setCollapsed(collapsed, remember = true) {
  document.documentElement.classList.toggle('side-collapsed', collapsed);
  const b = $('#collapse');
  b.setAttribute('aria-expanded', String(!collapsed));
  b.setAttribute('aria-label', collapsed ? 'Show navigation' : 'Hide navigation');
  b.title = collapsed ? 'Show navigation' : 'Hide navigation (give the page the whole width)';
  b.textContent = collapsed ? '☰' : '⇤';
  // Hiding the sidebar while focus is in it would drop focus onto the page body: keep it on the switch.
  if (collapsed && $('#side').contains(document.activeElement)) b.focus();
  if (remember) { try { if (collapsed) localStorage.setItem(SIDE_KEY, 'collapsed'); else localStorage.removeItem(SIDE_KEY); } catch { /* private mode */ } }
}
function setupCollapse() {
  setCollapsed(document.documentElement.classList.contains('side-collapsed'), false); // the label and icon match what index.html applied
  $('#collapse').addEventListener('click', () => setCollapsed(!document.documentElement.classList.contains('side-collapsed')));
}
function setupMenu() {
  // A click from the keyboard (Enter or Space) has detail 0: the drawer then opens at its search box.
  $('#menu').addEventListener('click', e => setDrawer(!$('#side').classList.contains('open'), e.detail === 0));
  $('#side-close').addEventListener('click', closeMenu);
  $('#scrim').addEventListener('click', closeMenu);
  // After the link has done its work: a link to the page already shown changes nothing, so route() would not close it.
  $('#side').addEventListener('click', e => { if (e.target.closest('a[href]')) setTimeout(closeMenu); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#side').classList.contains('open')) closeMenu(); });
  phone.addEventListener?.('change', closeMenu);
  closeMenu();
}

/* --- The installable app: the offline worker (sw.js), which keeps the shell and IoT Connect's own page for use
   without a connection and leaves every other request alone. A browser driven by a test (navigator.webdriver) does not
   register it, so the requests a test intercepts never pass through it; the offline test registers it itself. */
function setupApp() {
  if (!('serviceWorker' in navigator) || navigator.webdriver || !window.isSecureContext) return;
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(err => console.warn('The offline worker did not start:', err.message)); }, { once: true });
}

(async function init() {
  setupApp();
  // A picture of Vitruvius that fails to load gives way to the glyph (error events do not bubble: caught on the way down).
  document.addEventListener('error', artFallback, true);
  setupTheme();
  setupSkip();
  setupMenu();
  setupCollapse();
  setupHome();
  // The freshness lines' module is fetched beside the registry (never after it), so the first paint already has every
  // line the session has read before; without it (offline, an old browser) the shell simply shows no lines.
  const freshMod = import(new URL('design/prp-freshness.js', document.baseURI).href).catch(() => null);
  try { state.registry = await fetch('registry.json', { cache: 'no-cache' }).then(r => r.json()); }
  catch (err) { $('#view').innerHTML = '<div class="page"><div class="prp-note">Could not load the module registry. Serve this folder over HTTP.</div></div>'; console.error(err); return; }
  fresh.mod = await freshMod;
  if (fresh.mod) readFreshCache();
  renderNav();
  setupFind();
  setupNowPlaying();
  window.addEventListener('hashchange', () => { route(); pauseFilmOnManualMove(); });
  route();
  // The lines' files are read after the first paint, again whenever a view needs one that is not fresh, and the lines
  // redrawn every FRESH_MS while the shell stays open.
  const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 0));
  idle(() => loadFreshness());
  window.addEventListener('hashchange', () => idle(() => loadFreshness()));
  fresh.timer = setInterval(() => { paintFreshness(); loadFreshness(); }, FRESH_MS);
})();
