// Integration Hub build (Digital Science · Integration Hub). Surveys PRP's own data and writes:
//   integration/catalog.json              the public data catalogue (the contract with Data Analytics, the MCP server and the API)
//   integration/data/<id>.json            flat datasets derived from sources that are not simple record arrays, or too heavy to
//   integration/data/<id>/<n>.json        query at the edge (sharded, with each shard's date ranges or partition values)
//   integration/data/query-index.json     what the MCP server and the API may read: every part, its size, cost and ranges, a sample
//   integration/data/names/…              a compact name index for the Master Index (token prefixes → Wikidata ids)
//   integration/data/countries/…          one small profile per country, joining National Analysis, Volatility, Battlefield and the calendars
//   integration/data/volatility-movers.json  the Volatility page's "Biggest movers · 7 days" lists  } daily copies of what the
//   integration/data/briefing-activity.json  each briefing's 7-day story count and top topic        } stores' heads say
//   integration/catalog.head.json         the catalogue's time and size, in step with it (heads.mjs), for the freshness lines
//   integration/feeds/*.ics               the Realtime Calendar and the Historical Calendar (one file per decade) as iCalendar
//   integration/skill/prp-data.zip        the downloadable Claude skill (SKILL.md plus a generated dataset reference)
//
//   node integration/scripts/build-catalog.mjs [--quiet] [--calibrate] [--allow-drop]
//
// Deterministic: a file is rewritten only when its content changes (generated stamps and DTSTAMPs aside; the catalogue
// itself is always restamped, since its time says when it was last built), and generated files
// that are no longer produced are removed, so the daily run in calendar-refresh.yml does not churn git. Nothing is written if
// a dataset would lose more than half of its rows since the last catalogue (see "guard" below); --allow-drop writes anyway.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, rmSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { toICS, foldText, tokenize, jsonCost, BASE_URL } from '../mcp/prp-mcp.mjs';
import { openapi } from './openapi.mjs';
import { llmsTxt } from './llms.mjs';
import { lostCounts, refuseIfLost } from '../../calendar/scripts/guard.mjs';
import { volatilityMovers, briefingFacts, writeHeads } from './heads.mjs';
import { groupBattles, ownFigure, stateOf } from '../../battlefield/focus/figures.mjs';
import { TYPES as MASTER_INDEX_TYPES } from '../../lake/scripts/types.mjs';
import { LINKS_PATH as SOURCE_LINKS_PATH, BASES, FLAGS, WORDING, plain, isShown, cite, nameMap, workTitle } from '../../bibliotheca/lib/sources.js';
import { READER_NAME } from '../../bibliotheca/lib/marks.js'; // the reader's name, from the one table (order step 5)
import { readSourceLinks } from '../../lake/scripts/source-links.mjs';
// No download carries a value from a cite-only source (integration/scripts/cite-only.mjs, the Correlates of War): since
// MP-11 (Jude, 17 November 2026: free data only; built 20 November) none is read here, so none is imported.
// Each licence line says what the source's own terms say, as read on the date integration/sources.json gives.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const QUIET = args.includes('--quiet');
const log = (...a) => { if (!QUIET) console.log(...a); };
const NOW = new Date();
const TODAY = NOW.toISOString().slice(0, 10);
const STAMP = NOW.toISOString();

const abs = p => join(ROOT, p);
const has = p => existsSync(abs(p));
const text = p => readFileSync(abs(p), 'utf8');
const J = p => JSON.parse(text(p));
const day = s => (s == null || s === '' ? null : String(s).slice(0, 10));
const wiki = t => (t ? 'https://en.wikipedia.org/wiki/' + encodeURIComponent(String(t).replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%28/g, '(').replace(/%29/g, ')') : null);
const round = (v, d = 3) => (v == null || !Number.isFinite(+v) ? null : Math.round(+v * 10 ** d) / 10 ** d);

/* ------------------------------------------------------------------ outputs */
const out = new Map(); // relative path -> string | Buffer
const put = (p, data) => out.set(p, data);
const putJson = (p, obj, pretty = false) => put(p, JSON.stringify(obj, null, pretty ? 2 : 0) + '\n');
// The generated folders: everything in them is ours, and files we no longer produce are removed.
const OWNED_DIRS = ['integration/data', 'integration/feeds'];

/* ------------------------------------------------------------------ shared lookups */
const REG = J('registry.json');
const SUBMODULE_URL = {};
for (const s of REG.suites) for (const m of s.modules) SUBMODULE_URL[m.id] = m.url || m.pendingUrl || null;

const NAT = J('national/data/index.json');
// National Analysis's yearly layers (national/scripts/years.mjs, NA-05): the Omni-Map's wb:<code> fills.
const NAT_LAYERS = new Map((has('national/data/years/manifest.json') ? J('national/data/years/manifest.json').layers : []).map(l => [l.id, l]));
const VOL = J('volatility/data/index.json');
// The index's own method id, so the Hub's copies name the method that scored them (it was written in here as gvi-1.1).
const VOL_LICENCE = `Index © JDP-Iq (method ${VOL.method}); GDELT data free to use with attribution to the GDELT Project.`;
const BF = J('battlefield/data/realtime.json');
const DECADE_FILES = readdirSync(abs('calendar/data')).filter(f => /^\d{4}s\.json$/.test(f)).sort();
const CAL = DECADE_FILES.map(f => ({ file: `calendar/data/${f}`, decade: f.slice(0, 5), data: J(`calendar/data/${f}`) }));
const CAL_EVENTS = CAL.flatMap(c => c.data.events);
const CAL_GENERATED = CAL.map(c => c.data.generated).sort().pop();

// Country names → ISO3. National Analysis uses World Bank names, Volatility common names; the calendars and Battlefield use
// common names and a few historical ones, mapped to today's state.
const ISO3 = new Map();
const nameKey = s => foldText(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const addName = (name, iso3) => { const k = nameKey(name); if (k && !ISO3.has(k)) ISO3.set(k, iso3); };
const COMMON = {}; // iso3 -> common name
for (const [iso3, c] of Object.entries(VOL.countries)) COMMON[iso3] = c.name;
for (const c of NAT.countries) { addName(c.name, c.iso3); addName(c.iso3, c.iso3); if (c.iso2) addName(c.iso2, c.iso3); }
for (const [iso3, c] of Object.entries(VOL.countries)) addName(c.name, iso3);
const EXTRA_NAMES = {
  USA: ['United States of America', 'US', 'U.S.', 'America'], GBR: ['UK', 'U.K.', 'Britain', 'Great Britain'], RUS: ['Russia', 'Soviet Union / Russia', 'Soviet Union', 'USSR'],
  KOR: ['South Korea', 'Republic of Korea'], PRK: ['North Korea'], COD: ['DR Congo', 'Democratic Republic of the Congo', 'Congo-Kinshasa'],
  COG: ['Congo', 'Republic of the Congo', 'Congo-Brazzaville'], CIV: ['Ivory Coast', "Côte d'Ivoire"], IRN: ['Iran'], EGY: ['Egypt'], SYR: ['Syria'],
  VEN: ['Venezuela'], YEM: ['Yemen'], LAO: ['Laos'], KGZ: ['Kyrgyzstan'], SVK: ['Slovakia'], TUR: ['Turkey', 'Türkiye'], MMR: ['Burma'],
  CPV: ['Cape Verde'], SWZ: ['Swaziland'], MKD: ['Macedonia'], PSE: ['Palestine', 'State of Palestine'], VNM: ['Vietnam'], BHS: ['Bahamas', 'The Bahamas'],
  GMB: ['Gambia', 'The Gambia'], FSM: ['Micronesia'], KNA: ['Saint Kitts and Nevis'], LCA: ['Saint Lucia'], VCT: ['Saint Vincent and the Grenadines'],
  TLS: ['East Timor'], BRN: ['Brunei'], STP: ['São Tomé and Príncipe', 'Sao Tome and Principe'], SOM: ['Somalia'], NRU: ['Nauru'], CZE: ['Czech Republic'],
  DEU: ['West Germany / Germany', 'Federal Republic of Germany'], SRB: ['Yugoslavia / Serbia'], GRL: ['Greenland (Denmark)'], BFA: ['Republic of Upper Volta', 'Upper Volta'],
  HKG: ['Hong Kong'], MAC: ['Macau', 'Macao'], PRI: ['Puerto Rico'], VIR: ['US Virgin Islands', 'U.S. Virgin Islands'], CUW: ['Curaçao'], TWN: ['Taiwan', 'Republic of China']
};
for (const [iso3, names] of Object.entries(EXTRA_NAMES)) for (const n of names) addName(n, iso3);
const iso3Of = name => ISO3.get(nameKey(name)) || null;
const commonName = c => COMMON[c.iso3] || c.name;

/* ------------------------------------------------------------------ type inference */
const DATE_RE = /^-?\d{4}-\d{2}(-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?)?$/;
function typeOf(values) {
  const seen = new Set();
  let dates = true, strings = 0;
  for (const v of values) {
    if (v == null) continue;
    if (Array.isArray(v)) seen.add('array');
    else if (typeof v === 'object') seen.add('object');
    else if (typeof v === 'number') seen.add('number');
    else if (typeof v === 'boolean') seen.add('boolean');
    else { seen.add('string'); strings++; if (!DATE_RE.test(v)) dates = false; }
  }
  if (!seen.size) return 'string';
  if (seen.size === 1) { const t = [...seen][0]; return t === 'string' && dates && strings ? 'date' : t; }
  if (seen.has('string') && !seen.has('array') && !seen.has('object')) return 'string';
  return [...seen].sort().join('|').includes('array') ? 'array' : 'string';
}
const pick = (obj, path) => (!path ? obj : path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj));

/* ------------------------------------------------------------------ datasets */
// Each spec: id, title, module, submodule, description, licence, sources, refresh, fields [[name, description]], and either
//   source: { urls: [...], records: 'items' }          (served as is), or
//   derive: () => rows, partition?, parts?             (written to integration/data/), from: [source files]
// Optional: page (a PRP page that shows the data), sort ('-field'), rangeFields (date fields whose min/max per part let a
// query skip parts), partitionBy (one part per value), partBudget (cost per part), sampleFrom, resets ('yearly' or
// 'quarterly': the dataset covers only the latest period, so it shrinks when a new one starts; see the guard).
const SPECS = [];
// A field a source has added since its catalogue entry was written: listed honestly, and flagged in the build log.
const UNDESCRIBED = 'Not yet described in the catalogue (a field the source has added)';
const spec = s => SPECS.push(s);
const genOf = p => { try { const j = J(p); return day(j.generated || j.day || null); } catch { return null; } };

// ---- Realtime Geopolitics -------------------------------------------------------------------------------------
const BRIEF = has('briefing/data/latest.json') ? J('briefing/data/latest.json') : null;
const POSITION = { far_left: 'Far left', left: 'Left', centre: 'Centre', right: 'Right', far_right: 'Far right' };
if (BRIEF) {
  spec({
    id: 'intelligence-briefing-stories', title: 'Political Briefing: stories', module: 'hb', submodule: 'briefing',
    description: 'Every story from the Political Briefing\'s publishers over the last seven days, ten active publishers for each of five political positions (far left to far right). Join `s` to intelligence-briefing-sources for the outlet\'s name and position.',
    source: { urls: ['briefing/data/latest.json'], records: 'items' }, refresh: 'twice daily',
    licence: 'Headlines, standfirsts and links © their publishers, quoted for reference; selection and metadata © JDP-Iq.',
    sources: ['RSS and Atom feeds of the publishers listed in intelligence-briefing-sources', 'Political positions: AllSides Media Bias Ratings, otherwise Media Bias/Fact Check, adjusted to five steps'],
    fields: [['s', 'Source id; join to `id` in intelligence-briefing-sources'], ['t', 'Headline'], ['u', 'Link to the article at its publisher'], ['p', 'Publication time (ISO 8601, UTC)'],
      ['d', 'Standfirst or opening lines from the feed'], ['c', 'Soft-news class when the story is not hard news: s sport, e entertainment, l lifestyle; absent for news']]
  });
  spec({
    id: 'intelligence-briefing-sources', title: 'Political Briefing: publishers', module: 'hb', submodule: 'briefing',
    description: 'The Political Briefing\'s publishers with their political position (far left, left, centre, right, far right), country, reliability caution and feed status at the last refresh.',
    source: { urls: ['briefing/data/latest.json'], records: 'sources' }, refresh: 'twice daily',
    licence: 'Metadata © JDP-Iq; position ratings after AllSides and Media Bias/Fact Check.', sources: ['AllSides Media Bias Ratings', 'Media Bias/Fact Check', 'The publishers\' own feeds'],
    fields: [['id', 'Source id, as used in `s` of intelligence-briefing-stories'], ['name', 'Publisher'], ['position', 'Political position: far_left, left, centre, right or far_right'],
      ['country', 'Country of the publisher (ISO 3166-1 alpha-2)'], ['caution', 'True when the outlet is rated mixed or low for factual reliability'], ['active', 'True when the outlet is one of the ten shown for its position'],
      ['reserve', 'True for a reserve outlet that stands in when an active one fails'], ['status', 'Feed status at the last refresh (ok or an error)'], ['count', 'Items in the publisher\'s feed at the last refresh']]
  });
}
// Omni News · Daily Synopsis: one row per story per day kept (daily-synopsis/data/days/*.json, never rewritten after
// their day). The written text is not copied here: each row says whether the day's digest was written by the model and
// published, and the page and the day's file hold it, under their label.
const DS_DAYS = has('daily-synopsis/data/index.json') ? J('daily-synopsis/data/index.json').days.map(d => `daily-synopsis/data/days/${d.day}.json`).filter(has) : [];
if (DS_DAYS.length) {
  spec({
    id: 'daily-synopsis-stories', title: 'Daily Synopsis: the day\'s major stories', module: 'hb', submodule: 'daily-synopsis',
    description: 'Each day\'s major political stories, picked by stated rules with no AI model: those that at least three of the Political Briefing\'s publishers, from at least two of its five positions, ran in the 24 hours to its morning refresh, at most ten a day, with the number of outlets on each side and the first headline. `authorship` says whether that day\'s short digest was written by an AI model (Claude) and passed VM\'s checks (model) or the day holds the outlets\' headlines alone (rules); no person checked either.',
    derive: () => DS_DAYS.flatMap(p => { const d = J(p); return d.stories.map(s => { const lead = s.headlines.find(h => h.id === s.lead) || s.headlines[0]; return { day: d.day, rank: s.rank, story: s.id, outlets: s.outlets, ...Object.fromEntries(s.five.sides.map(x => [x.key, x.outlets])), lead_headline: lead.headline, lead_outlet: lead.outlet, lead_url: lead.url, authorship: d.authorship, written: d.written.status, five: s.five.status }; }); }),
    from: ['daily-synopsis/data/index.json', ...DS_DAYS], refresh: 'daily', updatedFrom: 'daily-synopsis/data/index.json', page: 'daily-synopsis/index.html', rangeFields: ['day'],
    licence: 'Headlines and links © their publishers, quoted for reference; selection and counts © JDP-Iq.',
    sources: ['The Political Briefing\'s publishers\' RSS and Atom feeds (intelligence-briefing-stories)', 'Political positions: AllSides Media Bias Ratings, otherwise Media Bias/Fact Check, adjusted to five steps'],
    fields: [['day', 'Day (UTC)'], ['rank', 'Rank that day, 1 to 10'], ['story', 'Story id in the day\'s file (s1, s2, …)'], ['outlets', 'Political Briefing publishers that ran a headline in it'],
      ['far_left', 'Far-left publishers'], ['left', 'Left publishers'], ['centre', 'Centre publishers'], ['right', 'Right publishers'], ['far_right', 'Far-right publishers'],
      ['lead_headline', 'The first headline: the most typical one anyone can read'], ['lead_outlet', 'Its publisher'], ['lead_url', 'Its link'],
      ['authorship', 'model: the day\'s digest was written by an AI model (Claude) and passed the checks; rules: the outlets\' headlines alone'], ['written', 'The written digest: published, refused or missing'],
      ['five', 'The story\'s written 5 Sided Analysis: published, refused, missing or not-eligible']]
  });
}

spec({
  id: 'headline-outlets', title: 'Global Headline Tracker: outlets', module: 'rt', submodule: 'headlines',
  description: 'The most-read news outlets of each covered country whose front pages the Global Headline Tracker follows, with the feed it reads. (The daily top-story archive itself, with lowbrow stories left out by the tracker\'s Highbrowse filter, lives in a database, not in a static file, so it is not in this catalogue.)',
  derive: () => Object.entries(J('headlines/outlets.json')).flatMap(([cc, list]) => (Array.isArray(list) ? list : []).map(o => ({ country: cc, iso3: iso3Of(cc), outlet: o.name, home: o.home || null, rss: o.rss || null, via: o.via || null }))),
  from: ['headlines/outlets.json'], refresh: 'static', updatedFrom: 'headlines/outlets.json',
  licence: 'List © JDP-Iq; feeds and articles belong to the outlets.', sources: ['The outlets\' own RSS feeds, or Google News restricted to the outlet\'s site'],
  fields: [['country', 'Country (ISO 3166-1 alpha-2)'], ['iso3', 'Country (ISO 3166-1 alpha-3), when known'], ['outlet', 'Outlet name'], ['home', 'Outlet home page'], ['rss', 'Feed the tracker reads'], ['via', 'site (the outlet\'s own feed) or google-news (Google News restricted to the site)']]
});

const VCOMP = VOL.components.map(c => c.key);
spec({
  id: 'volatility-latest', title: 'Geopolitical Volatility: latest scores', module: 'rt', submodule: 'volatility',
  description: `The Geopolitical Volatility Index (0–100) for every country on the latest day (${VOL.latest}), with its five components: conflict & security (35%), political/diplomatic escalation (20%), civil unrest (20%), economic disruption (10%) and cross-border spread (15%). It measures news coverage of events, not events on the ground.`,
  derive: () => Object.entries(VOL.countries).map(([iso3, c]) => { const l = c.latest || {}; return { iso3, name: c.name, date: VOL.latest, score: l.score ?? null, ...Object.fromEntries(VCOMP.map(k => [k, l.components?.[k] ?? null])), events: l.events ?? null, articles: l.articles ?? null, sources: l.sources ?? null, tone: l.tone ?? null, coverage: l.coverage ?? null, reason: l.reason ?? null }; }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1)),
  from: ['volatility/data/index.json'], refresh: 'daily', updatedFrom: 'volatility/data/index.json', page: 'q/volatility.html',
  licence: VOL_LICENCE, sources: ['GDELT 2.0 event exports, all 96 quarter-hour files a day (the GDELT Project)'],
  fields: [['iso3', 'Country (ISO 3166-1 alpha-3)'], ['name', 'Country'], ['date', 'Day scored'], ['score', 'Geopolitical Volatility Index, 0–100 (null when too few events or sources)'],
    ['conflict', 'Component: conflict & security, 0–100'], ['political', 'Component: political/diplomatic escalation, 0–100'], ['unrest', 'Component: civil unrest, 0–100'], ['economic', 'Component: economic disruption, 0–100'], ['spread', 'Component: cross-border spread, 0–100'],
    ['events', 'GDELT events located in the country that day'], ['articles', 'News articles behind those events'], ['sources', 'Distinct news sources'], ['tone', 'Mean GDELT tone of the coverage (negative is hostile)'], ['coverage', 'Coverage level: high, medium or low'], ['reason', 'Why no score was given, if none']]
});
const COV = { h: 'high', m: 'medium', l: 'low' };
spec({
  id: 'volatility-daily', title: 'Geopolitical Volatility: daily scores', module: 'rt', submodule: 'volatility',
  description: `Daily Geopolitical Volatility Index scores and components for every country over the last ${VOL.days} days, for trends and comparisons.`,
  derive: () => Object.entries(VOL.countries).flatMap(([iso3, c]) => (c.days || []).map(([date, score, comps, events, tone, cov]) => ({ date, iso3, name: c.name, score: score ?? null, ...Object.fromEntries(VCOMP.map((k, i) => [k, comps?.[i] ?? null])), events: events ?? null, tone: tone ?? null, coverage: COV[cov] || cov || null }))).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.iso3 < b.iso3 ? -1 : 1)),
  from: ['volatility/data/index.json'], refresh: 'daily', updatedFrom: 'volatility/data/index.json', page: 'q/volatility.html', rangeFields: ['date'],
  licence: VOL_LICENCE, sources: ['GDELT 2.0 event exports (the GDELT Project)'],
  fields: [['date', 'Day'], ['iso3', 'Country (ISO 3166-1 alpha-3)'], ['name', 'Country'], ['score', 'Geopolitical Volatility Index, 0–100'], ['conflict', 'Component: conflict & security'], ['political', 'Component: political/diplomatic escalation'],
    ['unrest', 'Component: civil unrest'], ['economic', 'Component: economic disruption'], ['spread', 'Component: cross-border spread'], ['events', 'GDELT events that day'], ['tone', 'Mean tone of the coverage'], ['coverage', 'Coverage level: high, medium or low']]
});
spec({
  id: 'volatility-global', title: 'Geopolitical Volatility: global mean', module: 'rt', submodule: 'volatility',
  description: 'The world mean of the Geopolitical Volatility Index each day, with the number of GDELT events and quarter-hour files processed.',
  derive: () => VOL.global.map(([date, events, slots, mean]) => ({ date, mean_score: mean ?? null, events: events ?? null, files: slots ?? null })),
  from: ['volatility/data/index.json'], refresh: 'daily', updatedFrom: 'volatility/data/index.json', page: 'q/volatility.html',
  licence: 'Index © JDP-Iq; GDELT data free to use with attribution to the GDELT Project.', sources: ['GDELT 2.0 event exports (the GDELT Project)'],
  fields: [['date', 'Day'], ['mean_score', 'Mean index across scored countries'], ['events', 'GDELT events processed'], ['files', 'Quarter-hour GDELT files processed (96 is a full day)']]
});

const BF_SRC = [`${BF.source} v${BF.version} (${BF.citation})`.replace(/\s+/g, ' ')];
const bfCite = (/^([^,]+),.*?\((\d{4})\)/.exec(BF.citation || '') || []).slice(1).join(' et al. ') || 'UCDP';
const bfLicence = `UCDP data ${BF.licence || 'CC BY 4.0'} (cite ${bfCite}); war groupings, background and monthly text © JDP-Iq.`;
spec({
  id: 'realtime-wars', title: 'Realtime Battlefield: wars this year', module: 'rt', submodule: 'battlefield',
  description: `Every armed conflict recorded so far in ${BF.year}, grouped into wars, with deaths, events, status and a plain-English background. UCDP candidate events through ${BF.latest}.`,
  derive: () => BF.wars.map(w => ({ id: w.id, name: w.name, zone: w.zone, status: w.status, countries: w.countries || [], deaths: w.deaths, events: w.events,
    deaths_last_3_months: (w.monthly || []).slice(-3).reduce((a, m) => a + (m.deaths || 0), 0), last_active: w.lastActive || null, summary: w.summary || null, background: w.background || null,
    conflicts: (w.conflicts || []).map(c => c.name), wikipedia: wiki(w.wiki) })).sort((a, b) => b.deaths - a.deaths),
  from: ['battlefield/data/realtime.json'], refresh: 'weekly', resets: 'yearly', updatedFrom: 'battlefield/data/realtime.json', page: 'q/battlefield.html',
  licence: bfLicence, sources: BF_SRC,
  fields: [['id', 'War id'], ['name', 'War'], ['zone', 'Region'], ['status', 'active, or quiet when no event in the last three months'], ['countries', 'Countries where fighting was recorded'], ['deaths', 'Best-estimate deaths this year'],
    ['events', 'Recorded events this year'], ['deaths_last_3_months', 'Deaths in the last three recorded months'], ['last_active', 'Date of the last recorded event'], ['summary', 'One-line summary'], ['background', 'Plain-English background (Vitruvian Manager)'],
    ['conflicts', 'UCDP conflicts grouped into this war'], ['wikipedia', 'Wikipedia article, if any']]
});
spec({
  id: 'realtime-war-months', title: 'Realtime Battlefield: war by month', module: 'rt', submodule: 'battlefield',
  description: `Each war's deaths, events and civilian deaths month by month in ${BF.year}, with Vitruvian Manager's monthly note (change on the previous month, deadliest areas).`,
  derive: () => BF.wars.flatMap(w => (w.monthly || []).map(m => ({ war_id: w.id, war: w.name, zone: w.zone, month: m.month, deaths: m.deaths ?? 0, events: m.events ?? 0, civilians: m.civilians ?? 0, deadliest_place: m.places?.[0]?.place || null, note: m.text || null }))),
  from: ['battlefield/data/realtime.json'], refresh: 'weekly', resets: 'yearly', updatedFrom: 'battlefield/data/realtime.json', page: 'q/battlefield.html?view=archive',
  licence: bfLicence, sources: BF_SRC,
  fields: [['war_id', 'War id (realtime-wars)'], ['war', 'War'], ['zone', 'Region'], ['month', 'Month (YYYY-MM)'], ['deaths', 'Best-estimate deaths'], ['events', 'Recorded events'], ['civilians', 'Civilian deaths'], ['deadliest_place', 'Place with the most deaths that month'], ['note', 'Monthly note (Vitruvian Manager, from the events)']]
});
spec({
  id: 'realtime-conflict-cells', title: 'Realtime Battlefield: events on a 0.1° grid', module: 'rt', submodule: 'battlefield',
  description: 'Conflict events this year summed by war, month and 0.1° grid cell (about 11 km): the points on the Realtime Battlefield map.',
  derive: () => BF.wars.flatMap(w => (w.points || []).map(([lat, lon, mi, deaths, events]) => ({ war_id: w.id, war: w.name, month: BF.months[mi] || null, lat, lon, deaths, events }))).sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0)),
  from: ['battlefield/data/realtime.json'], refresh: 'weekly', resets: 'yearly', updatedFrom: 'battlefield/data/realtime.json', page: 'q/battlefield.html', partitionBy: 'month', indexFields: ['war_id'],
  licence: bfLicence, sources: BF_SRC,
  fields: [['war_id', 'War id (realtime-wars)'], ['war', 'War'], ['month', 'Month (YYYY-MM)'], ['lat', 'Latitude of the cell (0.1°)'], ['lon', 'Longitude of the cell (0.1°)'], ['deaths', 'Best-estimate deaths in the cell that month'], ['events', 'Recorded events in the cell that month']]
});

const IND = new Map(NAT.indicators.map(i => [i.code, i]));
const DIMS = ['political', 'economic', 'social', 'technological', 'legal', 'environmental'];
const natLicence = 'World Bank WDI and WGI CC BY 4.0; Wikidata CC0; UCDP CC BY 4.0; PESTLE scores © JDP-Iq.';
const natSources = ['World Bank World Development Indicators and Worldwide Governance Indicators (CC BY 4.0)', 'Wikidata (CC0): government, heads of state, capitals', 'Political Retrospective (Archigos and Wikidata): leaders and elections since 1926', 'UCDP/PRIO Armed Conflict Dataset (CC BY 4.0): conflict history since 1946', 'Kardashev Tracker: energy share'];
// (No field of national-countries carries a Correlates of War value. The country profiles' count of wars 1926–1945 is
// from the Retrospective Battlefield's Wikidata list, since 20 November 2026; national/scripts/overview.mjs.)
// Seven World Bank series rest on originators whose own terms are not free (MP-11: an originator's terms decide over
// the World Bank's label; each read on 20 November 2026, recorded in integration/sources.json: sipri, iea, ihme, itu).
// They stay until VM's owner decides, and each licence line that carries them says so.
const ORIGINATORS = [
  ['MS.MIL.XPND.GD.ZS', 'SIPRI, whose terms ask its permission, and normally a royalty, for commercial use'],
  ['EG.FEC.RNEW.ZS, EG.USE.PCAP.KG.OE and EN.GHG.CO2.PC.CE.AR5', 'the IEA, whose terms keep its datasets outside CC BY 4.0'],
  ['EN.ATM.PM25.MC.M3', 'IHME, whose terms are for non-commercial users only'],
  ['IT.CEL.SETS.P2 and IT.NET.USER.ZS', 'the ITU, whose terms allow personal, educational or non-commercial use only'],
];
const originatorNote = (codes) => {
  const hit = ORIGINATORS.filter(([list]) => codes.some(c => list.includes(c)));
  if (!hit.length) return '';
  const named = list => { const c = list.split(/, | and /).filter(x => codes.includes(x)); return `${c.length > 1 ? `${c.slice(0, -1).join(', ')} and ${c[c.length - 1]}` : c[0]} ${c.length > 1 ? 'rest' : 'rests'} on`; };
  return ` Not free at their source, whatever the World Bank’s label: ${hit.map(([list, who]) => `${named(list)} ${who}`).join('; ')}. Kept until VM’s owner decides.`;
};
// Leaders to 2015 come from the Political Retrospective, after Archigos 4.1, whose page asks only for a citation and
// states no licence (https://www.rochester.edu/college/faculty/hgoemans/data.htm, read 20 November 2026).
const ARCHIGOS_NOTE = ' Leaders to 2015 after Archigos 4.1 (Goemans, Gleditsch and Chiozza), whose page states no licence: kept with its citation until VM’s owner decides.';
const latestVal = (c, code) => c.latest?.[code]?.[1] ?? null;
spec({
  id: 'national-countries', title: 'National Analysis: countries', module: 'rt', submodule: 'pestle',
  description: 'One row per country: region, income group, government, heads of state and government, PESTLE pressure (the share of each dimension\'s indicators that are worsening), leadership turnover, conflict history and a few headline indicators.',
  derive: () => NAT.countries.map(c => ({ iso3: c.iso3, iso2: c.iso2, name: commonName(c), official_name: c.name, region: (c.region || '').trim() || null, income: c.income || null, capital: c.capital || null,
    government: c.government || [], head_of_state: c.headOfState || null, head_of_government: c.headOfGovernment || null, qid: c.qid || null,
    pestle_overall: c.overall ?? null, ...Object.fromEntries(DIMS.map(d => ['pestle_' + d, c.pressure?.[d] ?? null])), pestle_coverage: c.coverage ?? null,
    population: latestVal(c, 'SP.POP.TOTL'), gdp_usd: latestVal(c, 'NY.GDP.MKTP.CD'), gdp_growth: round(latestVal(c, 'NY.GDP.MKTP.KD.ZG')), gdp_per_capita: round(latestVal(c, 'NY.GDP.PCAP.KD'), 0),
    inflation: round(latestVal(c, 'FP.CPI.TOTL.ZG')), life_expectancy: round(latestVal(c, 'SP.DYN.LE00.IN'), 1),
    current_leader: c.leadership?.current?.name || null, leader_since: c.leadership?.current?.since || null, leader_party: c.leadership?.current?.party || null,
    leaders_since_1926: c.leadership?.leaders100 ?? null, average_tenure_years: c.leadership?.avgTenure ?? null, irregular_exits: c.leadership?.irregular ?? null, elections_since_1926: c.leadership?.elections ?? null,
    conflict_years: c.conflict?.conflictYears ?? null, years_at_war: c.conflict?.yearsAtWar ?? null, wars_active_this_year: (c.conflict?.active2026 || []).length, energy_share: c.energyShare ?? null })),
  from: ['national/data/index.json', 'volatility/data/index.json'], refresh: 'monthly', updatedFrom: 'national/data/index.json', page: 'q/national.html',
  licence: natLicence + ARCHIGOS_NOTE, sources: natSources,
  fields: [['iso3', 'Country (ISO 3166-1 alpha-3)'], ['iso2', 'Country (ISO 3166-1 alpha-2)'], ['name', 'Common name'], ['official_name', 'World Bank name'], ['region', 'World Bank region'], ['income', 'World Bank income group'], ['capital', 'Capital'],
    ['government', 'System(s) of government (Wikidata)'], ['head_of_state', 'Head of state (Wikidata)'], ['head_of_government', 'Head of government (Wikidata)'], ['qid', 'Wikidata id (also the Master Index entry)'],
    ['pestle_overall', 'Overall PESTLE pressure, 0–1: mean of the six dimensions'], ['pestle_political', 'Political pressure: share of scored indicators worsening, 0–1'], ['pestle_economic', 'Economic pressure, 0–1'], ['pestle_social', 'Social pressure, 0–1'],
    ['pestle_technological', 'Technological pressure, 0–1'], ['pestle_legal', 'Legal pressure, 0–1'], ['pestle_environmental', 'Environmental pressure, 0–1'], ['pestle_coverage', 'Share of indicators with data, 0–1'],
    ['population', 'Population (latest year)'], ['gdp_usd', 'GDP, current US$ (latest year)'], ['gdp_growth', 'GDP growth, % (latest year)'], ['gdp_per_capita', 'GDP per capita, constant 2015 US$'], ['inflation', 'Consumer price inflation, %'], ['life_expectancy', 'Life expectancy at birth, years'],
    ['current_leader', 'Current leader (Political Retrospective)'], ['leader_since', 'In office since'], ['leader_party', 'Leader\'s party'], ['leaders_since_1926', 'Leaders since 1926'], ['average_tenure_years', 'Average leader tenure, years'],
    ['irregular_exits', 'Leaders removed irregularly (coups, assassinations)'], ['elections_since_1926', 'National elections since 1926'], ['conflict_years', 'Years with armed conflict since 1946'], ['years_at_war', 'Years at war (1,000+ battle deaths)'],
    ['wars_active_this_year', 'Wars the country is involved in this year (Realtime Battlefield)'], ['energy_share', 'Share of world energy capture (Kardashev Tracker)']]
});
spec({
  id: 'national-indicators', title: 'National Analysis: indicator definitions', module: 'rt', submodule: 'pestle',
  description: 'The 41 indicators behind National Analysis: PESTLE dimension, unit, which direction is better and the change that counts as improving or worsening, and each one\'s yearly map layer (every country, every year, in national/data/years/, described by its manifest.json: the layers the time slider and the Omni-Map read).',
  derive: () => NAT.indicators.map(i => { const l = NAT_LAYERS.get('wb:' + i.code); return { code: i.code, label: i.label, dimension: i.dimension, unit: i.unit, better: i.better, threshold: i.threshold ?? null, scored: !!i.core,
    layer: l ? l.id : null, layer_file: l?.data || null, first_year: l?.time?.from ?? null, last_year: l?.time?.to ?? null }; }),
  from: ['national/data/index.json', 'national/data/years/manifest.json'], refresh: 'monthly', updatedFrom: 'national/data/index.json', page: 'q/national.html',
  licence: 'World Bank CC BY 4.0; definitions © JDP-Iq.', sources: ['World Bank World Development Indicators and Worldwide Governance Indicators'],
  fields: [['code', 'World Bank indicator code'], ['label', 'Indicator'], ['dimension', 'PESTLE dimension'], ['unit', 'Unit'], ['better', 'up or down: which direction is an improvement'], ['threshold', 'Change between the last two values that counts as improving or worsening'], ['scored', 'True when the indicator counts towards the PESTLE pressure scores'],
    ['layer', 'Its yearly map layer\'s id (wb:<code>) in national/data/years/manifest.json, or null when the World Bank serves no values'], ['layer_file', 'The layer\'s file: every country (ISO3, in the manifest\'s order) by year, null where there is no value'], ['first_year', 'First year with a value in the layer'], ['last_year', 'Last year with a value in the layer']]
});
spec({
  id: 'national-indicator-latest', title: 'National Analysis: latest indicator values', module: 'rt', submodule: 'pestle',
  description: 'For each country and indicator, the latest value, its year, the change on the previous value and whether that counts as improving, stable or worsening.',
  derive: () => NAT.countries.flatMap(c => NAT.indicators.filter(i => c.latest?.[i.code]).map(i => { const [year, value, prevYear, change, trend] = c.latest[i.code]; return { iso3: c.iso3, country: commonName(c), dimension: i.dimension, code: i.code, indicator: i.label, unit: i.unit, year, value: round(value, 4), previous_year: prevYear ?? null, change: round(change, 4), trend: trend || null }; })),
  from: ['national/data/index.json'], refresh: 'monthly', updatedFrom: 'national/data/index.json', page: 'q/national.html', partitionBy: 'dimension', rangeFields: ['iso3'], indexFields: ['code'],
  licence: natLicence + originatorNote(NAT.indicators.map(i => i.code)), sources: natSources.slice(0, 1),
  fields: [['iso3', 'Country (ISO 3166-1 alpha-3)'], ['country', 'Country'], ['dimension', 'PESTLE dimension'], ['code', 'Indicator code'], ['indicator', 'Indicator'], ['unit', 'Unit'], ['year', 'Year of the latest value'], ['value', 'Latest value'],
    ['previous_year', 'Year of the previous value'], ['change', 'Change on the previous value'], ['trend', 'improving, stable or worsening (by the indicator\'s threshold)']]
});
const KEY_SERIES = ['NY.GDP.MKTP.KD.ZG', 'FP.CPI.TOTL.ZG', 'NY.GDP.PCAP.KD', 'SP.POP.TOTL', 'SP.DYN.LE00.IN', 'SL.UEM.TOTL.ZS', 'MS.MIL.XPND.GD.ZS', 'EN.GHG.CO2.PC.CE.AR5'].filter(c => IND.has(c));
spec({
  id: 'national-key-series', title: 'National Analysis: key indicator time series', module: 'rt', submodule: 'pestle',
  description: `Yearly values since 1980 for every country of eight headline indicators (${KEY_SERIES.map(c => `${c}: ${IND.get(c).label}, ${IND.get(c).unit}`).join('; ')}). Sharded by indicator, then by country; filter on indicator (and iso3) to read one shard. Labels and units are in national-indicators; all 41 indicators for one country are at national/data/series/<ISO3>.json.`,
  derive: () => KEY_SERIES.flatMap(code => NAT.countries.flatMap(c => { if (!has(`national/data/series/${c.iso3}.json`)) return []; const s = J(`national/data/series/${c.iso3}.json`)[code] || []; return s.map(([year, value]) => ({ indicator: code, iso3: c.iso3, country: commonName(c), year, value: round(value, 4) })); })),
  from: ['national/data/series/*.json', 'national/data/index.json'], refresh: 'monthly', updatedFrom: 'national/data/index.json', page: 'q/national.html#compare=USA,CHN,RUS,IND', partitionBy: 'indicator', rangeFields: ['iso3', 'year'],
  licence: 'World Bank WDI, CC BY 4.0.' + originatorNote(KEY_SERIES), sources: ['World Bank World Development Indicators (CC BY 4.0)'],
  fields: [['indicator', 'Indicator code (see national-indicators)'], ['iso3', 'Country (ISO 3166-1 alpha-3)'], ['country', 'Country'], ['year', 'Year'], ['value', 'Value, in the indicator\'s unit']]
});

const calLicence = 'Summaries from Wikipedia, CC BY-SA 4.0 (credit Wikipedia); facts from Wikidata (CC0) and UCDP/PRIO (CC BY 4.0); compilation © JDP-Iq.' + ARCHIGOS_NOTE;
const calSources = ['Wikipedia national electoral calendars and lists of summits', 'Political Atlas (Europe, North America and the major powers)', 'Political Retrospective (Archigos and Wikidata)', 'UCDP/PRIO Armed Conflict Dataset (CC BY 4.0)', 'Wikidata (CC0)', 'Wikipedia Current events portal (CC BY-SA), from January 2026'];
const calFields = [['date', 'Date (YYYY-MM-DD)'], ['country', 'Country, or International'], ['title', 'Event'], ['type', 'election, referendum, party, leader, inauguration, resignation, coup, conflict, ceasefire, assassination, crisis, protest, treaty, summit, sanctions, vote or court'],
  ['status', 'declared, or tentative when the date is not yet fixed'], ['source', 'Wikipedia (or other) page for the event'], ['summary', 'Plain-English account (Wikipedia, CC BY-SA)'], ['ref', 'News report cited for events since 2026, if any'], ['refName', 'Name of that news outlet'], ['level', 'For a court ruling below a supreme, constitutional or international court: appeal court, trial court or lower court'],
  // Written by calendar/scripts/build-events.mjs for the Omni-Map's calendar layer since 20 November 2026.
  ['iso3', 'The country’s ISO 3166-1 alpha-3 code, where it is one of today’s countries'], ['class', 'Where the record comes from: ucdp, wikidata, vm, wikipedia-list, atlas, wikipedia-news, archigos or retrospective'],
  ['precision', 'month, when the date is known only to the month; absent when the day is known']];
const addMonths = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
const RT_FROM = addMonths(TODAY, -6), RT_TO = addMonths(TODAY, 18);
spec({
  id: 'upcoming-political-events', title: 'Realtime Calendar: recent and upcoming events', module: 'rt', submodule: 'calendar',
  description: `The Realtime Calendar's window: political events from six months ago to eighteen months ahead (${RT_FROM} to ${RT_TO} at the last build): elections, referendums, summits, new leaders, coups, ceasefires, protests, court rulings and more.`,
  derive: () => CAL_EVENTS.filter(e => e.date >= RT_FROM && e.date <= RT_TO).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
  from: DECADE_FILES.map(f => `calendar/data/${f}`), refresh: 'daily', updated: day(CAL_GENERATED), page: 'q/calendar.html?period=contemporary', rangeFields: ['date'],
  licence: calLicence, sources: calSources, fields: calFields
});

// ---- Retrospective Geopolitics --------------------------------------------------------------------------------
spec({
  id: 'political-calendar', title: 'Historical Calendar: political events since 1980', module: 'rs', submodule: 'historical-calendar',
  description: 'Political history from 1980 to today and scheduled events ahead, one file per decade: elections and referendums, new leaders, inaugurations and resignations, coups, wars and ceasefires, assassinations, summits, treaties, sanctions, protests, parliamentary votes and court rulings, each with a plain-English account. The Realtime Calendar shows the same records for the current window.',
  source: { urls: DECADE_FILES.map(f => `calendar/data/${f}`), records: 'events', ranges: Object.fromEntries(DECADE_FILES.map(f => [`calendar/data/${f}`, { date: [`${f.slice(0, 4)}-01-01`, `${f.slice(0, 3)}9-12-31`] }])) },
  refresh: 'daily', page: 'q/calendar.html?period=history', licence: calLicence, sources: calSources, fields: calFields
});

// Master Index: every entity (the lake), flattened with its main dates and country.
// The nine types before 21 November 2026 keep their places (the name index's codes hold a type's place in one digit), and
// the four of that day follow: a polity (a state that no longer exists), a period, a site and a series.
const LAKE_TYPES = ['person', 'place', 'party', 'election', 'event', 'topic', 'idea', 'conflict', 'organisation', 'polity', 'period', 'site', 'series'];
{
  const missing = MASTER_INDEX_TYPES.filter(t => !LAKE_TYPES.includes(t)), extra = LAKE_TYPES.filter(t => !MASTER_INDEX_TYPES.includes(t));
  if (missing.length || extra.length) throw new Error(`build-catalog: LAKE_TYPES differs from lake/scripts/types.mjs (missing ${missing.join(', ') || 'none'}; not a type ${extra.join(', ') || 'none'})`);
}
let LAKE_ENTITIES = null;
const lakeEntities = () => {
  if (LAKE_ENTITIES) return LAKE_ENTITIES;
  const idx = J('lake/data/index.json');
  const links = new Map(idx.rows.map(r => [r[0], (r[7] || []).map(l => l[0])]));
  const all = [];
  for (let i = 0; i < 512; i++) {
    const p = `lake/data/e/${i}.json`; if (!has(p)) continue;
    for (const e of Object.values(J(p))) all.push({ e, appears: links.get(e.q) || [...new Set((e.mentions || []).map(m => m.m))] });
  }
  return (LAKE_ENTITIES = all);
};
const ENC_TYPE_ORDER = ['person', 'conflict', 'election', 'event', 'period', 'series', 'topic', 'party', 'place', 'polity', 'site', 'idea', 'organisation'];
spec({
  id: 'encyclopaedia-entities', title: 'Master Index: entities', module: 'rs', submodule: 'encyclopedia',
  description: 'Every person, place, polity (a state that no longer exists), party, election, war, event, period, site, series, idea and organisation in the Vitruvian Manager Master Index, keyed by Wikidata id, with its main dates, country, how often Vitruvian Manager mentions it and which submodules it appears in. One shard per type. Full records (facts, relations, tags, every mention, Wikipedia summary) are one get_entity call away, or at lake/data/e/<qid number % 512>.json.',
  derive: () => lakeEntities().map(({ e, appears }) => {
    const f = e.facts || {}, rel = e.rel || {};
    const country = (rel.Country || rel.Citizenship || rel.Jurisdiction || [])[0];
    return { qid: e.q, label: e.label, type: e.type, description: e.desc || null, start: f.born || f.start || f.date || f.founded || null, end: f.died || f.end || f.dissolved || null,
      country: country ? country[1] : null, mentions: e.total || 0, appears_in: appears, wikipedia: wiki(e.wiki) };
  }).sort((a, b) => ENC_TYPE_ORDER.indexOf(a.type) - ENC_TYPE_ORDER.indexOf(b.type) || b.mentions - a.mentions || (a.qid < b.qid ? -1 : 1)),
  from: ['lake/data/index.json', 'lake/data/e/*.json'], refresh: 'monthly', updatedFrom: 'lake/data/manifest.json', page: 'encyclopedia/index.html', partitionBy: 'type',
  licence: 'Wikidata facts, labels and descriptions CC0; tags and links © JDP-Iq. (Wikipedia summaries, CC BY-SA 4.0, are only in the full entity records.)', sources: ['Wikidata (CC0)', 'Every Vitruvian Manager submodule that mentions the entity'],
  fields: [['qid', 'Wikidata id; the Master Index page is encyclopedia/index.html#<qid>'], ['label', 'Name'], ['type', LAKE_TYPES.join(', ')], ['description', 'Short description (Wikidata)'],
    ['start', 'Born, founded, held or started (as precise as Wikidata records it)'], ['end', 'Died, dissolved or ended'], ['country', 'Country, citizenship or jurisdiction (the first Wikidata gives)'],
    ['mentions', 'How many times Vitruvian Manager mentions it'], ['appears_in', 'Vitruvian Manager submodule ids that mention it'], ['wikipedia', 'English Wikipedia article']]
});

// The Retrospective Battlefield's places (vm-battlefield-places/1, battlefield/scripts/history-places.mjs): each
// Wikidata Q-id its wars name, with VM's English name for it (Wikidata's label, CC0). Since 20 November 2026 a war's
// places are Q-ids and their names come from here, not from the CShapes borders (CC BY-NC-SA 4.0, not free).
const HIST_PLACES = J('battlefield/history/data/places.json').places;
const placeName = q => HIST_PLACES[q]?.n || q;
const HIST = J('battlefield/history/data/wars.json');
// UCDP/PRIO's conflicts only, as before. The page's wars of 1926–1945 come from Wikidata (CC0) by VM's rule
// (battlefield/scripts/wars-1926.mjs) since 20 November 2026; the download keeps to UCDP/PRIO until VM's owner chooses
// whether to add them (its tests hold it so).
spec({
  id: 'retrospective-wars', title: `Retrospective Battlefield: armed conflicts ${HIST.ucdpFrom}–${HIST.lastYear}`, module: 'rs', submodule: 'battlefield-history',
  description: `Every armed conflict from ${HIST.ucdpFrom} to ${HIST.lastYear} in the UCDP/PRIO Armed Conflict Dataset (25+ battle deaths a year; intensity 2 means 1,000+), with type, aim, sides, where it was fought and its active years. The page's wars of ${HIST.firstYear}–${HIST.ucdpFrom - 1} come from Wikidata (CC0) by Vitruvian Manager's own rule and are on the page only, for now.`,
  derive: () => HIST.wars.filter(w => w.src === 'ucdp').map(w => { const ys = (w.years || []).map(y => y[0]); const first = ys.length ? Math.min(...ys) : null, last = ys.length ? Math.max(...ys) : null;
    return { id: w.id, dataset: 'UCDP/PRIO', name: w.name, type: w.type, aim: w.aim || null, start: w.start || null, first_year: first, last_year: last, active_years: ys.length,
      peak_intensity: (w.years || []).reduce((m, y) => Math.max(m, y[1] || 0), 0) || null, war_years: (w.years || []).filter(y => y[1] === 2).length, fought_in: [...new Set((w.loc || []).map(placeName))],
      states_involved: [...new Set((w.states || []).map(placeName))], side_a: w.sideA || [], side_b: w.sideB || [], wikipedia: wiki(w.wiki) }; }),
  from: ['battlefield/history/data/wars.json', 'battlefield/history/data/places.json'], refresh: 'static', updatedFrom: 'battlefield/history/data/wars.json', page: 'battlefield/history/index.html',
  licence: `UCDP/PRIO Armed Conflict Dataset CC BY 4.0 (${HIST.ucdpFrom}–${HIST.lastYear}); place names from Wikidata (CC0).`,
  sources: [HIST.sources.ucdp, 'Wikidata (CC0): the name of each place and state, by its Q-id (battlefield/history/data/places.json)'],
  fields: [['id', 'Conflict id (u…, from UCDP\'s conflict id)'], ['dataset', 'UCDP/PRIO'], ['name', 'Conflict'], ['type', 'Conflict type in its last active year (civil, internationalised civil, interstate, colonial…), from UCDP\'s type_of_conflict; a conflict\'s type can change from year to year (Cuba, u242: civil in 1953 and 1956–58, internationalised civil in 1961), and the page gives each year\'s'], ['aim', 'Incompatibility: government or territory (UCDP)'],
    ['start', 'Start date, where recorded'], ['first_year', 'First active year'], ['last_year', 'Last active year'], ['active_years', 'Number of active years'], ['peak_intensity', 'Highest yearly intensity: 1 = 25–999 battle deaths, 2 = 1,000 or more'],
    ['war_years', 'Years at intensity 2'], ['fought_in', 'States where it was fought'], ['states_involved', 'States taking part'], ['side_a', 'Side A'], ['side_b', 'Side B'], ['wikipedia', 'Wikipedia article, where known']]
});

const FOCUS = J('battlefield/focus/data/index.json');
// Each source on its own terms, as read (integration/sources.json): UCDP's CC BY 4.0; PRIO's Battle Deaths page states
// no licence, so its years 1946–1988 are kept with that said until VM's owner decides; Wikidata CC0; the borders are
// Cliopatria's (CC BY 4.0) since 21 November 2026, one a year (CShapes 2.0 before). No Correlates of War value is held
// since 20 November 2026 (MP-11), so no month needs a pointer in place of a number.
const focusLicence = 'UCDP GED and Battle-Related Deaths CC BY 4.0; PRIO Battle Deaths Dataset v3.1 (1946–1988), whose page states no licence, kept with its citation until VM’s owner decides; battles and states from Wikidata (CC0); borders from Cliopatria v0.2.1 (Bennett et al. 2025), CC BY 4.0, one border a year.';
const focusSources = Object.values(FOCUS.sources);
spec({
  id: 'war-focus-wars', title: 'War Focus: major wars', module: 'rs', submodule: 'war-focus',
  description: 'The major wars of the last hundred years that War Focus follows month by month: dates, sides, total deaths and where the figure comes from, and how many battles are recorded and mapped.',
  source: { urls: ['battlefield/focus/data/index.json'], records: 'wars' }, refresh: 'monthly', page: 'battlefield/focus/index.html',
  licence: focusLicence, sources: focusSources,
  fields: [['id', 'War id (also the file battlefield/focus/data/wars/<id>.json)'], ['name', 'War'], ['qid', 'Wikidata id'], ['wiki', 'Wikipedia title'], ['bf', 'Matching conflict id on the Retrospective Battlefield (a u… id is in retrospective-wars; a Q… id is one of its wars of 1926–1945 from Wikidata, shown on the page only)'], ['start', 'Start date'], ['end', 'End date (null if ongoing)'],
    ['ongoing', 'True if still being fought'], ['totalDeaths', 'Total deaths'], ['deathsSource', 'Where the death figure comes from'], ['battles', 'Battles, sieges and operations recorded (Wikidata)'], ['mappedBattles', 'Of those, how many have coordinates'],
    ['events', 'UCDP georeferenced events'], ['sides', 'The two sides'], ['bbox', 'Map extent [west, south, east, north]']]
});
const focusWars = () => FOCUS.wars.map(w => (has(`battlefield/focus/data/wars/${w.id}.json`) ? J(`battlefield/focus/data/wars/${w.id}.json`) : null)).filter(Boolean);
const PREC = { m: 'month', y: 'year' };
spec({
  id: 'war-focus-battles', title: 'War Focus: battles, sieges and operations', module: 'rs', submodule: 'war-focus',
  description: 'Every battle, siege and operation that Wikidata records as part of a War Focus war, with dates at the precision Wikidata gives, deaths or casualties where known, and coordinates where mapped. Where a whole and its parts are both listed (the atomic bombings of Hiroshima and Nagasaki, and each bombing), part_of and parts link them, and deaths_counted_once gives the figure War Focus shows for each, each death once: the figure recorded for the item itself where there is one, else the sum of its parts\' (figure_from says which). To total a war\'s battles without counting a death twice, add deaths_counted_once over the rows with no part_of; adding deaths over every row counts a whole and its parts both. That total is of mixed kinds (recorded counts, estimates and disputed figures: see figure_deaths_kind) and is not the war\'s toll, which is its deaths by month (war-focus-monthly-deaths): War Focus never adds battle figures into it. A part of two wholes is counted under part_of; also_part_of names the others. Where Wikidata gives no figure, the figure_ columns give the one War Focus reads from the battle\'s English Wikipedia infobox (BF-08), with its kind (recorded, estimate or disputed), its range and whether it is a lower bound; deaths and casualties stay Wikidata\'s own. The revision of each article read, each side\'s figures and every Wikidata statement are in battlefield/focus/data/figures/<war_id>.json.',
  derive: () => focusWars().flatMap(w => {
    const g = groupBattles(w.battles || []).byQ;
    const fig = (b, m) => { const f = ownFigure(b, m); return f ? { low: f.low, high: f.high, kind: f.status, source: f.src, at_least: !!f.atLeast } : { low: null, high: null, kind: null, source: null, at_least: null }; };
    return (w.battles || []).map(b => { const d = fig(b, 'd'), c = fig(b, 'c'); return { war_id: w.id, war: w.name, qid: b.q, name: b.n, description: b.desc || null, start: b.s || null, end: b.e || null, start_wikidata: b.sW || null, pts: b.pts ? b.pts.join(', ') : null, precision: PREC[b.p] || 'day', deaths: b.deaths ?? null, casualties: b.cas ?? null, lat: b.lat ?? null, lon: b.lon ?? null, wikipedia: wiki(b.w),
      part_of: b.up || null, also_part_of: b.upAlso || [], parts: b.parts || [], deaths_counted_once: g.get(b.q)?.fig || null, figure_from: g.get(b.q)?.from || null,
      figure_deaths_low: d.low, figure_deaths_high: d.high, figure_deaths_kind: d.kind, figure_deaths_source: d.source, figure_deaths_at_least: d.at_least,
      figure_casualties_low: c.low, figure_casualties_high: c.high, figure_casualties_kind: c.kind, figure_casualties_source: c.source, figure_state: stateOf(b, g.get(b.q)) }; });
  }),
  from: ['battlefield/focus/data/wars/*.json'], refresh: 'monthly', updatedFrom: 'battlefield/focus/data/index.json', page: 'battlefield/focus/index.html', indexFields: ['war_id', 'war'],
  licence: 'Wikidata CC0; the figure_ columns, and a start or end War Focus takes from the battle\'s English Wikipedia article, from English Wikipedia, CC BY-SA 4.0 (as facts; each infobox figure\'s article is named at its revision in the figures files).', sources: ['Wikidata (CC0): battles, sieges and operations that are part of each war', 'English Wikipedia (CC BY-SA 4.0): the casualty fields of each battle\'s infobox, at the revision named; and a battle\'s start or end where War Focus takes it from the article (start, end)'],
  fields: [['war_id', 'War id (war-focus-wars)'], ['war', 'War'], ['qid', 'Wikidata id of the battle'], ['name', 'Battle, siege or operation'], ['description', 'Wikidata description'], ['start', 'Start date: Wikidata\'s start. For a battle Wikidata gives one point in time and no start or end, that date: the battle is taken to have lasted that day, and end gives the same day (where Wikidata gives only a month or a year, start is its first day and end its last, at that precision), unless its name says it lasted (a campaign, an offensive, a siege), when the date is taken as the day it began and end is empty. Except where VM has found that Wikidata\'s start, given with no reference, differs from the battle\'s English Wikipedia article, or that Wikidata gives the battle only one point in time and the article a start and an end, when it is the article\'s (start_wikidata then gives Wikidata\'s); for a battle of several dates (pts), the first of them'], ['end', 'End date: Wikidata\'s, except where Wikidata ends the battle more than a month after its English Wikipedia article does, when it is the article\'s (the page marks it uncertain and gives both), or where Wikidata gives the battle no end and VM has found that its English Wikipedia article gives one, when it is the article\'s; for a battle of several dates (pts), the last of them, not the end of a span'],
    ['start_wikidata', 'Wikidata\'s start, or its only date where it gives the battle a single point in time, where War Focus shows the battle from its English Wikipedia article\'s dates instead (the Battle of Iwo Jima: 8 February 1945 in Wikidata, 19 February in the article; the UN May–June 1951 counteroffensive: Wikidata gives only 1 July 1951, the article 20 May to 1 July 1951); null otherwise'], ['pts', 'For a battle Wikidata gives several points in time and no start or end, each date, comma-separated (YYYY-MM-DD a day, YYYY-MM a month, YYYY a year): separate dates, not a span, so the battle was not under way between them (the atomic bombings of Hiroshima and Nagasaki: 1945-08-06, 1945-08-09); null otherwise'],
    ['precision', 'Precision of the dates: day, month or year'], ['deaths', 'Deaths recorded for this item itself (Wikidata), if any'], ['casualties', 'Casualties (Wikidata), if recorded'], ['lat', 'Latitude, if mapped'], ['lon', 'Longitude, if mapped'], ['wikipedia', 'Wikipedia article'],
    ['part_of', 'Wikidata id of the whole it is counted under in the same war, if any'], ['also_part_of', 'Wikidata ids of the other wholes in the same war it is part of'], ['parts', 'Wikidata ids of its parts counted under it in the same war'],
    ['deaths_counted_once', 'The figure War Focus shows for it: its own deaths figure (Wikidata\'s, else the lowest its Wikipedia infobox gives), else the sum of its parts\' figures; of mixed kinds (figure_deaths_kind says which), never a war\'s toll; add it over the rows with no part_of for the battles\' total, each death once'], ['figure_from', 'own (recorded for the item itself) or parts (the sum of its parts\' figures)'],
    ['figure_deaths_low', 'Its own deaths figure as War Focus shows it, the lowest given (Wikidata, else the Wikipedia infobox)'], ['figure_deaths_high', 'The highest of a range, or the same as figure_deaths_low'], ['figure_deaths_kind', 'fact (one source\'s count), estimate (approximate, a range, at least, or VM adding the sides) or disputed (a claim, a doubtful figure, or sources differing by half again)'],
    ['figure_deaths_source', 'wikidata or wikipedia'], ['figure_deaths_at_least', 'True where a side gives no figure, so the figure is a lower bound'], ['figure_casualties_low', 'Its own casualties figure (killed, wounded, missing and captured), the lowest given'], ['figure_casualties_high', 'The highest of a range'],
    ['figure_casualties_kind', 'As figure_deaths_kind'], ['figure_casualties_source', 'wikidata or wikipedia'], ['figure_state', 'figure, zero (a source records none), parts (counted through its parts), unread (figures VM could not read surely from the article) or none']]
});
spec({
  id: 'war-focus-monthly-deaths', title: 'War Focus: deaths by month', module: 'rs', submodule: 'war-focus',
  description: 'Deaths in each War Focus war month by month. Where no monthly record exists, annual or war totals are spread across months by recorded events or battles; those months are marked as estimates. For a war no free source gives deaths for (its totalDeaths is empty in war-focus-wars: the nine wars before 1946), deaths and estimated are empty in every month, never 0.',
  // Such a war's file holds 0 in each month, which the page reads as "none shown" (battlefield/focus/scripts/build.mjs);
  // a download would read it as no deaths, so its months say nothing.
  derive: () => focusWars().flatMap(w => { const none = w.totalDeaths == null; return (w.months || []).map((m, i) => ({ war_id: w.id, war: w.name, month: m, deaths: none ? null : w.deaths?.[i] ?? null, estimated: none ? null : !!w.estimated?.[i], source: w.deathsSource || null })); }),
  from: ['battlefield/focus/data/wars/*.json'], refresh: 'monthly', updatedFrom: 'battlefield/focus/data/index.json', page: 'battlefield/focus/index.html', indexFields: ['war_id', 'war'],
  licence: focusLicence, sources: focusSources.filter(s => !/CShapes/.test(s)),
  fields: [['war_id', 'War id (war-focus-wars)'], ['war', 'War'], ['month', 'Month (YYYY-MM)'], ['deaths', 'Deaths that month; empty for a war no free source gives deaths for'], ['estimated', 'True when spread from an annual or war total; empty where deaths is'], ['source', 'Where the war\'s death figures come from']]
});

const KAR = J('kardashev/data/energy.json');
// The Energy Institute's terms could not be read (https://www.energyinst.org/statistical-review answered HTTP 403 on 18
// and 20 November 2026), and Our World in Data's CC BY 4.0 covers its own work, not the data it passes on: so the line
// no longer calls these figures CC BY 4.0 (MP-11, 20 November 2026).
const karLicence = 'Vitruvian Manager’s own estimates (© JDP-Iq), shaped after books with no open licence (Ian Morris 2010 and 2013; McEvedy & Jones) and Maddison’s populations (CC BY 4.0); from 1900, primary energy from the Energy Institute’s Statistical Review through Our World in Data, under the Energy Institute’s own terms, which could not be read (its page refused VM’s reader on 20 November 2026). Kept until VM’s owner decides.';
const karSources = ['Ian Morris, Why the West Rules — For Now (2010) and The Measure of Civilization (2013)', 'McEvedy & Jones, Maddison: populations', 'Energy Institute Statistical Review, as Our World in Data presents it (from 1900)'];
spec({
  id: 'kardashev-polities', title: 'Kardashev Tracker: powers', module: 'rs', submodule: 'kardashev',
  description: 'The empires and countries the Kardashev Tracker follows from 2000 BC to today, with their capital\'s position and years.',
  source: { urls: ['kardashev/data/energy.json'], records: 'polities' }, refresh: 'static', page: 'kardashev/index.html', licence: karLicence, sources: karSources,
  fields: [['id', 'Power id'], ['name', 'Empire or country'], ['lat', 'Latitude of its centre'], ['lon', 'Longitude of its centre'], ['region', 'Region'], ['wiki', 'Wikipedia title'], ['from', 'First year (negative = BC)'], ['to', 'Last year']]
});
const POL = new Map(KAR.polities.map(p => [p.id, p]));
spec({
  id: 'kardashev-shares', title: 'Kardashev Tracker: shares of world energy', module: 'rs', submodule: 'kardashev',
  description: 'Each power\'s population, energy capture per person and share of humanity\'s energy capture, century by century from 2000 BC (then 1850, 1900, 1950, 2000 and 2025), with its own Kardashev rating. "Rest of world" rows complete each year.',
  derive: () => KAR.steps.flatMap(s => [...(s.polities || []).map(p => ({ year: s.year, polity_id: p.id, polity: POL.get(p.id)?.name || p.id, population: p.pop, kcal_per_person_day: p.kcal ?? null, watts: Math.round(p.watts), share: round(p.share, 4), kardashev: p.K ?? null })),
    ...(s.rest ? [{ year: s.year, polity_id: 'rest', polity: 'Rest of world', population: s.rest.pop, kcal_per_person_day: null, watts: Math.round(s.rest.watts), share: round(s.rest.share, 4), kardashev: null }] : [])]),
  from: ['kardashev/data/energy.json'], refresh: 'static', updatedFrom: 'kardashev/data/energy.json', page: 'kardashev/index.html', licence: karLicence, sources: karSources,
  fields: [['year', 'Year (negative = BC)'], ['polity_id', 'Power id (kardashev-polities), or rest'], ['polity', 'Power'], ['population', 'Population'], ['kcal_per_person_day', 'Energy capture per person, kcal a day'], ['watts', 'Total energy capture, watts'], ['share', 'Share of world energy capture, 0–1'], ['kardashev', 'Kardashev rating of the power alone']]
});
spec({
  id: 'kardashev-world', title: 'Kardashev Tracker: humanity', module: 'rs', submodule: 'kardashev',
  description: 'World population, total energy capture and humanity\'s Kardashev rating (Sagan: K = (log10 P − 6) / 10, P in watts) for each step from 2000 BC to 2025.',
  derive: () => KAR.steps.map(s => ({ year: s.year, world_population: s.worldPop, world_watts: Math.round(s.worldWatts), kardashev: s.K })),
  from: ['kardashev/data/energy.json'], refresh: 'static', updatedFrom: 'kardashev/data/energy.json', page: 'kardashev/index.html', licence: karLicence, sources: karSources,
  fields: [['year', 'Year (negative = BC)'], ['world_population', 'World population'], ['world_watts', 'Humanity\'s energy capture, watts'], ['kardashev', 'Kardashev rating']]
});

// ---- Wealth Automation ----------------------------------------------------------------------------------------
const briefSpecs = (id, file, module, submodule, title, facetKey, refresh, sourcesNote) => {
  if (!has(file)) return;
  const d = J(file);
  const facets = (d[facetKey] || []).map(f => f.id).join(', ');
  const itemKeys = new Set(d.items.flatMap(i => Object.keys(i)));
  const F = { id: 'Item id', title: 'Title', url: 'Link to the item at its publisher', source: `Source id; join to \`id\` in ${id}-sources`, kind: `Kind of source: ${Object.keys(d.kinds || {}).join(', ')}`, tier: `Source tier: ${Object.entries(d.tiers || {}).map(([k, v]) => `${k} ${v}`).join('; ')}`,
    [facetKey]: `${facetKey[0].toUpperCase() + facetKey.slice(1)} it is classed under (${facets})`, type: 'paper (research) or news', published: 'Publication time (ISO 8601, UTC)', summary: 'Short summary from the feed (the text remains the publisher\'s)', section: 'Publisher\'s section or journal heading',
    doi: 'DOI, if any', authors: 'Authors, if given', also: 'Other outlets that carried the same item', undated: 'True when the feed gave no date (the time is when Vitruvian Manager first saw it)',
    access: 'How the item can be read, where it is not free: signup (a free account), metered (a few free articles, then payment) or paid (design/prp-access.json)',
    accessMark: "The publisher's own mark on this item (free or paid: an open licence, LWN's \"[$]\"), which overrides its source's class",
    alt: 'The same item at the other outlets that carried it, each { source, url, title, access }' };
  spec({
    id: `${id}-stories`, title: `${title}: stories and papers`, module, submodule,
    description: `Every paper and story in the ${title} over the last ${d.keepDays || 7} days, classed by ${facetKey} (${facets}) and by type (papers or news). Join \`source\` to ${id}-sources.`,
    source: { urls: [file], records: 'items' }, refresh, licence: 'Titles, links and short summaries © their publishers, quoted for reference; classification and metadata © JDP-Iq.', sources: [sourcesNote],
    fields: [...Object.keys(F).filter(k => itemKeys.has(k)).map(k => [k, F[k]]), ...[...itemKeys].filter(k => !F[k]).map(k => [k, UNDESCRIBED])]
  });
  const srcKeys = new Set(d.sources.flatMap(s => Object.keys(s)));
  const S = { id: 'Source id', outlet: 'Outlet or publisher', outletId: 'Outlet id', name: 'Feed name', url: 'Home page', feed: 'Feed URL', kind: 'Kind of source', tier: 'Tier (1 is the most authoritative)', [facetKey]: `Default ${facetKey} for the feed`, qid: 'Wikidata id of the outlet',
    status: 'Feed status at the last refresh', count: 'Items in the feed at the last check', stored: 'Items kept from this feed', latest: 'Latest item time', checked: 'Last checked', lastOk: 'Last successful read', etag: 'HTTP ETag of the feed', lastModified: 'HTTP Last-Modified of the feed', error: 'Last error, if any',
    notModified: 'True when the feed answered "not modified" at the last check (its earlier items are kept)', strict: `True when items matching none of the briefing's ${facetKey} are dropped (feeds that also carry other subjects)`,
    badge: "Label shown on this source's items instead of its kind (e.g. Opinion)", byline: "True when the feed's author line is shown",
    perDay: 'Preprint servers: at most this many new submissions kept from each daily announcement', matched: 'Items in the feed that matched the briefing before the daily cap',
    access: 'How its articles can be read: free, signup, metered, paid or unknown (counts as free); design/prp-access.json holds the evidence' };
  spec({
    id: `${id}-sources`, title: `${title}: sources`, module, submodule,
    description: `The journals, preprint servers, institutions and news desks the ${title} reads, with their tier, default ${facetKey} and feed status.`,
    source: { urls: [file], records: 'sources' }, refresh, licence: 'Metadata © JDP-Iq.', sources: [sourcesNote],
    fields: [...Object.keys(S).filter(k => srcKeys.has(k)).map(k => [k, S[k]]), ...[...srcKeys].filter(k => !S[k]).map(k => [k, UNDESCRIBED])]
  });
};
briefSpecs('econ-briefing', 'econ/briefing/data/stories.json', 'hb', 'econ-briefing', 'Economics Briefing', 'fields', '6-hourly', 'RSS and Atom feeds of the journals, working-paper series, central banks, think tanks and economics desks listed in econ-briefing-sources');

const CONG = J('traders/data/congress.json');
const MEMBERS = new Map(CONG.members.map(m => [m.id, m]));
const AMT = s => { const m = String(s || '').match(/\$([\d,]+(?:\.\d+)?)(?:\s*-\s*\$([\d,]+(?:\.\d+)?))?/); if (!m) return [null, null]; const a = +m[1].replace(/,/g, ''), b = m[2] ? +m[2].replace(/,/g, '') : a; return [a, b]; };
const OWNER = { self: 'self', JT: 'joint', SP: 'spouse', DC: 'dependent child' };
const congLicence = 'Public records: Periodic Transaction Reports filed with the Clerk of the US House of Representatives (STOCK Act); compilation © JDP-Iq. Not investment advice.';
spec({
  id: 'congress-members', title: 'Investor Impersonator: members of Congress who trade', module: 'mm', submodule: 'traders',
  description: `Members of the US House of Representatives with Periodic Transaction Reports in ${CONG.years.join(' and ')}, with party, district and how many trades Vitruvian Manager read from their filings.`,
  derive: () => CONG.members.map(m => ({ id: m.id, name: m.name, party: m.party, district: m.district, state: (m.district || '').slice(0, 2) || null, bioguide: m.bioguide || null, filings: m.filings ?? 0, trades: m.trades ?? 0, unreadable_filings: m.unreadable ?? 0 })).sort((a, b) => b.trades - a.trades),
  from: ['traders/data/congress.json'], refresh: 'weekly', resets: 'yearly', updatedFrom: 'traders/data/congress.json', page: 'fe/traders.html?tab=congress', licence: congLicence, sources: [CONG.source],
  fields: [['id', 'Member id (join to member in congress-trades)'], ['name', 'Member'], ['party', 'Party'], ['district', 'State and district, e.g. CA31'], ['state', 'State (USPS code)'], ['bioguide', 'Congressional Bioguide id'], ['filings', 'Filings read'], ['trades', 'Trades read from them'], ['unreadable_filings', 'Scanned paper filings linked but not read']]
});
spec({
  id: 'congress-trades', title: 'Investor Impersonator: trades by members of Congress', module: 'mm', submodule: 'traders',
  description: `Every stock, bond and option trade reported by members of the House in ${CONG.years.join(' and ')} (STOCK Act), newest filing first, sharded by filing date. Amounts are the ranges filed, with their bounds as numbers.`,
  derive: () => CONG.trades.map(t => { const m = MEMBERS.get(t.member) || {}; const [lo, hi] = AMT(t.amount); return { filed: t.filed, date: t.date || null, member: t.member, name: m.name || null, party: m.party || null, district: m.district || null, owner: OWNER[t.owner] || t.owner || null,
    type: t.type, ticker: t.ticker || null, asset: t.asset || null, asset_type: t.assetType || null, amount: t.amount || null, amount_min: lo, amount_max: hi, account: t.account || null, filing: t.url || null }; }).sort((a, b) => (a.filed < b.filed ? 1 : a.filed > b.filed ? -1 : 0)),
  from: ['traders/data/congress.json'], refresh: 'weekly', resets: 'yearly', updatedFrom: 'traders/data/congress.json', page: 'fe/traders.html?tab=congress', rangeFields: ['filed', 'date'], indexFields: ['ticker', 'member', 'name'], licence: congLicence, sources: [CONG.source],
  fields: [['filed', 'Date the report was filed'], ['date', 'Date of the trade'], ['member', 'Member id (congress-members)'], ['name', 'Member'], ['party', 'Party'], ['district', 'State and district'], ['owner', 'Whose account: self, spouse, joint or dependent child'],
    ['type', 'buy, sell, partial sale or exchange'], ['ticker', 'Ticker, where the filing gives one'], ['asset', 'Asset as described in the filing'], ['asset_type', 'House asset-type code (ST stock, GS government security, OP option, CS corporate security…)'],
    ['amount', 'Amount range as filed'], ['amount_min', 'Lower bound of the range, US$'], ['amount_max', 'Upper bound of the range, US$'], ['account', 'Account or broker, if given'], ['filing', 'Link to the filing (PDF)']]
});
const INV = J('traders/data/investors.json');
const invLicence = 'Public records: SEC EDGAR Form 13F-HR filings; tickers mapped with OpenFIGI; compilation © JDP-Iq. Not investment advice.';
const invSources = ['SEC EDGAR Form 13F-HR (the latest two filings per manager)', `${INV.tickers?.source || 'OpenFIGI'}: CUSIP to US listing`];
spec({
  id: 'investors', title: 'Investor Impersonator: famous investors', module: 'mm', submodule: 'traders',
  description: 'The famous investors Investor Impersonator follows, with their fund, style, latest 13F period and filing, and the reported value of their US long positions.',
  derive: () => INV.investors.map(i => ({ cik: i.cik, person: i.person, fund: i.fund, style: i.style || null, registered_name: i.registeredName || null, period: i.period || null, filed: i.filed || null, previous_period: i.previousPeriod || null, total_value: i.total ?? null, positions: (i.positions || []).length, sold_out: (i.sold || []).length, filing: i.filingUrl || null })),
  from: ['traders/data/investors.json'], refresh: 'weekly', updatedFrom: 'traders/data/investors.json', page: 'fe/traders.html?tab=investors', licence: invLicence, sources: invSources,
  fields: [['cik', 'SEC CIK'], ['person', 'Investor'], ['fund', 'Fund'], ['style', 'Investment style (Vitruvian Manager)'], ['registered_name', 'Name on the filing'], ['period', 'Quarter end of the latest 13F'], ['filed', 'Filing date'], ['previous_period', 'Quarter end of the filing compared against'],
    ['total_value', 'Reported value of positions, US$'], ['positions', 'Positions held'], ['sold_out', 'Positions sold out since the previous filing'], ['filing', 'Filing index on EDGAR']]
});
spec({
  id: 'investor-holdings', title: 'Investor Impersonator: famous investors\' holdings', module: 'mm', submodule: 'traders',
  description: 'Every position in the latest 13F filing of each famous investor, with value, shares, weight in the portfolio and the change since the previous filing (new, added, reduced, unchanged).',
  derive: () => INV.investors.flatMap(i => (i.positions || []).map(p => ({ person: i.person, fund: i.fund, period: i.period, name: p.name, ticker: p.ticker || null, class: p.cls || null, cusip: p.cusip || null, put_call: p.putCall || null, value: p.value ?? null, shares: p.shares ?? null, weight: round(p.weight, 5), change: p.change || null, shares_change: p.sharesChange ?? null }))),
  from: ['traders/data/investors.json'], refresh: 'weekly', updatedFrom: 'traders/data/investors.json', page: 'fe/traders.html?tab=investors', indexFields: ['person', 'ticker'], licence: invLicence, sources: invSources,
  fields: [['person', 'Investor'], ['fund', 'Fund'], ['period', 'Quarter end'], ['name', 'Issuer'], ['ticker', 'Ticker (OpenFIGI)'], ['class', 'Class of security'], ['cusip', 'CUSIP'], ['put_call', 'Put or Call for options, else null'], ['value', 'Reported value, US$'], ['shares', 'Shares or principal'],
    ['weight', 'Share of the portfolio by value, 0–1'], ['change', 'Change since the previous filing: new, added, reduced or unchanged'], ['shares_change', 'Change in shares since the previous filing']]
});
spec({
  id: 'investor-sales', title: 'Investor Impersonator: famous investors\' exits', module: 'mm', submodule: 'traders',
  description: 'Positions each famous investor held at the previous quarter end and no longer reports in the latest 13F.',
  derive: () => INV.investors.flatMap(i => (i.sold || []).map(p => ({ person: i.person, fund: i.fund, period: i.period, previous_period: i.previousPeriod || null, name: p.name, ticker: p.ticker || null, class: p.cls || null, cusip: p.cusip || null, put_call: p.putCall || null, previous_value: p.value ?? null, previous_shares: p.shares ?? null }))),
  from: ['traders/data/investors.json'], refresh: 'weekly', resets: 'quarterly', updatedFrom: 'traders/data/investors.json', page: 'fe/traders.html?tab=investors', licence: invLicence, sources: invSources,
  fields: [['person', 'Investor'], ['fund', 'Fund'], ['period', 'Quarter end of the latest filing'], ['previous_period', 'Quarter end when it was last held'], ['name', 'Issuer'], ['ticker', 'Ticker'], ['class', 'Class of security'], ['cusip', 'CUSIP'], ['put_call', 'Put or Call for options'], ['previous_value', 'Value at the previous quarter end, US$'], ['previous_shares', 'Shares at the previous quarter end']]
});

// ---- Natural Science ------------------------------------------------------------------------------------------
briefSpecs('science-briefing', 'science/briefing/data/stories.json', 'hb', 'science-briefing', 'Scientific Briefing', 'disciplines', '6-hourly', 'RSS and Atom feeds of the journals and science desks listed in science-briefing-sources (Springer Nature, AAAS, Cell Press, PNAS, APS, Wiley, IOP, AAS, PLOS, NASA, ESA and others)');
const PROG = J('science/progress/data/events.json');
const DISC = new Map(PROG.disciplines.map(d => [d.id, d.name]));
const progLicence = 'Facts from Wikidata (CC0); titles and notes © JDP-Iq.';
const progSources = [PROG.source, 'Natural Earth (public domain) for the map'];
spec({
  id: 'science-progress-events', title: 'Invention Timeline: breakthroughs', module: 'ns', submodule: 'progress',
  description: `Key scientific and technical breakthroughs from ${-PROG.firstYear} BC to ${PROG.lastYear}, with year, discipline, where they happened (and on what basis that place was chosen), the people and the institutions involved.`,
  derive: () => PROG.events.map(e => ({ id: e.id, year: e.y, circa: !!e.ca, disciplines: (e.d || []).map(d => DISC.get(d) || d), title: e.t, note: e.n || null, qid: e.q || null, wikipedia: wiki(e.w), place: e.place?.n || null, place_qid: e.place?.q || null,
    lat: e.place?.lat ?? null, lon: e.place?.lon ?? null, position_basis: e.positionBasis || null, people: (e.people || []).map(q => PROG.people[q]?.name || q), people_qids: e.people || [], institutions: (e.inst || []).map(q => PROG.institutions[q]?.name || q) })),
  from: ['science/progress/data/events.json'], refresh: 'monthly', updatedFrom: 'science/progress/data/events.json', page: 'science/progress/index.html', licence: progLicence, sources: progSources,
  fields: [['id', 'Event id'], ['year', 'Year (negative = BC)'], ['circa', 'True when the year is approximate'], ['disciplines', 'Disciplines'], ['title', 'Breakthrough'], ['note', 'One-line explanation (Vitruvian Manager)'], ['qid', 'Wikidata id'], ['wikipedia', 'Wikipedia article'],
    ['place', 'Where it happened'], ['place_qid', 'Wikidata id of the place'], ['lat', 'Latitude'], ['lon', 'Longitude'], ['position_basis', `How the place was chosen: ${Object.keys(PROG.basis).join(', ')}`], ['people', 'People involved'], ['people_qids', 'Their Wikidata ids (science-progress-people)'], ['institutions', 'Institutions involved']]
});
spec({
  id: 'science-progress-people', title: 'Invention Timeline: people', module: 'ns', submodule: 'progress',
  description: 'The scientists, inventors and thinkers behind the Invention Timeline, with life dates, countries, occupations and fields (Wikidata).',
  derive: () => Object.entries(PROG.people).map(([qid, p]) => ({ qid, name: p.name, description: p.desc || null, born: p.born ?? null, died: p.died ?? null, countries: p.country || [], occupations: p.occupation || [], fields: p.field || [], institutions: (p.inst || []).map(q => PROG.institutions[q]?.name || q), wikipedia: wiki(p.wiki) })).sort((a, b) => (a.born ?? 0) - (b.born ?? 0)),
  from: ['science/progress/data/events.json'], refresh: 'monthly', updatedFrom: 'science/progress/data/events.json', page: 'science/progress/index.html', licence: 'Wikidata CC0.', sources: [PROG.source],
  fields: [['qid', 'Wikidata id'], ['name', 'Name'], ['description', 'Wikidata description'], ['born', 'Year of birth (negative = BC)'], ['died', 'Year of death'], ['countries', 'Countries of citizenship'], ['occupations', 'Occupations'], ['fields', 'Fields of work'], ['institutions', 'Institutions'], ['wikipedia', 'Wikipedia article']]
});
spec({
  id: 'science-progress-institutions', title: 'Invention Timeline: institutions', module: 'ns', submodule: 'progress',
  description: 'Universities, laboratories, companies and academies linked to the Invention Timeline, with coordinates (Wikidata).',
  derive: () => Object.entries(PROG.institutions).map(([qid, p]) => ({ qid, name: p.name, description: p.desc || null, lat: p.lat ?? null, lon: p.lon ?? null, wikipedia: wiki(p.wiki) })),
  from: ['science/progress/data/events.json'], refresh: 'monthly', updatedFrom: 'science/progress/data/events.json', page: 'science/progress/index.html', licence: 'Wikidata CC0.', sources: [PROG.source],
  fields: [['qid', 'Wikidata id'], ['name', 'Institution'], ['description', 'Wikidata description'], ['lat', 'Latitude'], ['lon', 'Longitude'], ['wikipedia', 'Wikipedia article']]
});

// ---- Digital Science ------------------------------------------------------------------------------------------
if (has('digital/briefing/data/stories.json')) {
  const d = J('digital/briefing/data/stories.json');
  const key = ['fields', 'topics', 'disciplines', 'areas'].find(k => Array.isArray(d[k])) || 'fields';
  briefSpecs('digital-briefing', 'digital/briefing/data/stories.json', 'hb', 'digital-briefing', 'Digital Briefing', key, '6-hourly', 'RSS and Atom feeds of the journals, preprint servers, labs and technology desks listed in digital-briefing-sources');
}
spec({
  id: 'prp-submodules', title: 'Vitruvian Manager: modules and submodules', module: 'ds', submodule: 'integration-hub',
  description: 'Every Vitruvian Manager submodule: its module, kind, status, address and what it does. Private submodules (behind their own sign-in) are listed but none of their data is published here.',
  derive: () => REG.suites.flatMap(s => s.modules.map(m => ({ module: s.id, module_code: s.code, module_name: s.title || s.name, id: m.id, name: m.name, kind: m.kind, status: m.status, private: !!m.opensInNewTab || /Private\.?$/.test(m.description || ''),
    url: m.url ? (/^https?:/.test(m.url) ? m.url : BASE_URL + m.url) : null, planned_url: m.pendingUrl ? BASE_URL + m.pendingUrl : null, host: m.host || null, description: m.description || null, views: (m.views || []).map(v => v.name) }))),
  from: ['registry.json'], refresh: 'on change', updated: TODAY, page: 'index.html', licence: '© JDP-Iq.', sources: ['registry.json'],
  fields: [['module', 'Module id (home, rt, hb, rs, oi, mm, ns, ds, kino, bibliotheca)'], ['module_code', 'Module code'], ['module_name', 'Module (its full title, as on its overview page)'], ['id', 'Submodule id'], ['name', 'Submodule'], ['kind', 'realtime, retrospective, reference, learning, operations or automation'], ['status', 'live, in-build or planned'],
    ['private', 'True for private submodules behind their own sign-in'], ['url', 'Address'], ['planned_url', 'Address once built (in-build submodules)'], ['host', 'Where it is hosted'], ['description', 'What it does'], ['views', 'Tabs inside the page']]
});

// ---- Bibliotheca ----------------------------------------------------------------------------------------------
// Primary and secondary sources (MI-14): every link of bibliotheca/data/source-links.json, the one file the judgements
// live in, one row each, in the rule's own words (bibliotheca/lib/sources.js) and with its sources named as the lake's
// build names them (lake/scripts/source-links.mjs). `entry` is read from the lake, so it says what is so today.
if (has(SOURCE_LINKS_PATH)) {
  const ctx = readSourceLinks(ROOT), file = ctx.file;
  const lakeNames = new Map(J('lake/data/index.json').rows.map(r => [r[0], r[1]]));
  const names = nameMap(file, ctx.shelf);
  const citeCtx = { name: q => lakeNames.get(q) || names.get(q) || null, title: slug => ctx.shelf.books.find(b => b.slug === slug)?.title || null, chapter: ctx.chapter };
  const absolute = h => (h ? (/^https?:/.test(h) ? h : BASE_URL + h) : null);
  spec({
    id: 'bibliotheca-source-links', title: 'Bibliotheca: primary and secondary sources', module: 'bibliotheca', submodule: 'neo-classic',
    description: 'Every judgement of a Bibliotheca book as a primary or a secondary source, one row per link between one work on the shelf and one subject (a happening, an idea or a person): its tag (primary, secondary or none), the basis of the tag, any note standing beside it or in its place (flags), the evidence in one sentence, the sources it rests on (statements on Wikidata read on the day judged, the book’s own chapters), its confidence and the day judged. A tag belongs to the link, never to the book as a whole. Rows with `shown` true (strong or fair evidence, with a tag or a note) are the ones the Master Index and ' + READER_NAME + ' show; the others are kept with the reason they are held. Each judgement was made for Vitruvian Manager by an AI model (Claude), reading the evidence named, and checked by Vitruvian Manager’s rules; no person checked it. `entry` says whether the subject has a Master Index entry today; get_entity gives an entry’s shown links as source_links, and a book’s own entry the subjects it is a source on as source_links_from.',
    derive: () => file.links.map(l => {
      const p = plain(l);
      return { work: l.work, work_qid: l.wq || null, work_title: workTitle(ctx.shelf, l.work), part: l.part?.heading || null, part_by: l.part?.by || null,
        subject_qid: l.subject.q, subject_label: l.subject.label, subject_kind: l.subject.kind, tag: l.tag, tag_words: p.tag, basis: l.basis, basis_words: p.basis,
        flags: l.flags || [], flag_words: p.flags, evidence: l.evidence, sources: l.source, source_words: l.source.map(s => { const c = cite(s, citeCtx); return { text: c.text, href: absolute(c.href) }; }),
        confidence: l.confidence, shown: isShown(l), held: l.held || null, why: l.why || null, note: l.note || null, judged: l.judged, entry: lakeNames.has(l.subject.q) };
    }),
    from: [SOURCE_LINKS_PATH, 'bibliotheca/data/index.json', 'lake/data/index.json'], refresh: 'on change', updated: file.judged || TODAY, page: 'bibliotheca/neo/index.html',
    // Said in the file itself and in every answer from it, not only in the catalogue's description (review X6).
    notes: [WORDING.made, 'The evidence sentences are Vitruvian Manager’s own text, written by the same AI model; they describe the sources and quote none. Rows with shown: false are held back from the pages as weak evidence.'],
    licence: 'Judgements, evidence sentences and wording © JDP-Iq; the Wikidata statements they cite are CC0.', sources: ['The books on Bibliotheca’s shelf, read by chapter', 'Wikidata (CC0), read on the day judged', 'Vitruvian Manager’s rule for primary and secondary sources (bibliotheca/lib/sources.js)'],
    fields: [['work', 'The work’s shelf slug: a book’s, or a set’s for every volume of it'], ['work_qid', 'The work’s Wikidata id, where the shelf gives one'], ['work_title', 'The work’s title'],
      ['part', 'For a part by another hand (a translator’s preface, an editor’s introduction): its heading; null for the main text'], ['part_by', 'The part’s writer'],
      ['subject_qid', 'The subject’s Wikidata id; its Master Index page, where it has one, is encyclopedia/index.html#<qid>'], ['subject_label', 'The subject'], ['subject_kind', 'happening, idea or person'],
      ['tag', 'primary, secondary or null (no tag)'], ['tag_words', 'The tag in words: Primary source, Secondary source'], ['basis', `Why the tag: ${Object.keys(BASES).join(', ')}`], ['basis_words', 'The basis in plain words, as the pages show it'],
      ['flags', `Notes beside a tag or in its place, each { id, years?, to?, with? }: ${Object.keys(FLAGS).join(', ')}. For RETROSPECTIVE, years is the gap from the start of the writing (where the book says when it began) or from its date, and to the gap to its last revision`], ['flag_words', 'The notes in plain words'], ['evidence', 'The evidence in one sentence: what was read, described, never quoted'],
      ['sources', 'What the judgement rests on, as stored: { wd, p, v? } a Wikidata statement, { book, ch } a chapter of a book on the shelf, { collection } a collection’s heading, { lake, tag } a Master Index tag'],
      ['source_words', 'Each source in words, with its address: { text, href }'], ['confidence', 'high, medium or low'], ['shown', 'True when the pages show the link: high or medium confidence, with a tag or a note'],
      ['held', 'Why a low one is not shown'], ['why', 'Why the book is plainly about the subject'], ['note', 'Anything else a reader should know (the parts)'], ['judged', 'The day judged'],
      ['entry', 'True when the subject has a Master Index entry today (read from the lake, not from the file)']]
  });
}

// ---- Kino -----------------------------------------------------------------------------------------------------
spec({
  id: 'kino-documentaries', title: 'Kino: documentaries and courses', module: 'kino', submodule: 'kino-political-events', submodules: REG.suites.find(s => s.id === 'kino')?.modules.map(m => m.id) || [],
  description: 'Every Kino documentary and Great Thinkers course: category, era, running time, subjects (Wikidata ids), scenes, parts, quiz questions, how many sources (and scholarly sources) it draws on, and the Vitruvian Manager submodules its scenes link to.',
  source: { urls: ['kino/data/index.json'], records: 'docs' }, refresh: 'monthly', page: 'kino/index.html', licence: 'Documentary texts and index © JDP-Iq; images from Wikimedia Commons, each under its own licence (kino/data/media.json).', sources: ['Scholarly books and articles listed in each documentary', 'Wikidata (CC0)', 'Wikimedia Commons'],
  fields: [['id', 'Documentary id'], ['title', 'Title'], ['category', 'Kino category (the submodule kino-<category>)'], ['era', '[first year, last year]'], ['cutoff', 'Where the story stops, for a subject that carries on after it (a party): a year, or a month and year'], ['minutes', 'Approximate running time, minutes'], ['books', 'Courses: the thinker’s own books on Bibliotheca’s shelf, each {slug, title}'], ['summary', 'Summary'], ['subjects', 'Subjects, each {qid, label}'], ['scenes', 'Scenes'], ['parts', 'Parts (courses)'],
    ['quiz', 'Quiz questions'], ['sources', 'Sources cited'], ['scholarly', 'Of those, scholarly'], ['links', 'Vitruvian Manager submodules the scenes link to (module/submodule)'], ['preview', 'Preview image: {kind, file, position}'], ['path', 'Script file under kino/data/']]
});

/* ------------------------------------------------------------------ build datasets */
const PART_BUDGET = 1_200_000; // parse cost per derived part (jsonCost ≈ ns of JSON.parse on a fast core: ~1.2 ms)
const catalogue = [];
const query = {};
const derivedFiles = new Set();

function ranges(rows, fields) {
  const r = {};
  for (const f of fields || []) { let lo = null, hi = null; for (const row of rows) { const v = row[f]; if (v == null || v === '') continue; if (lo === null || v < lo) lo = v; if (hi === null || v > hi) hi = v; } if (lo !== null) r[f] = [lo, hi]; }
  return r;
}
const trimSample = v => (typeof v === 'string' ? (v.length > 160 ? v.slice(0, 159) + '…' : v) : Array.isArray(v) ? v.slice(0, 4).map(trimSample) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).slice(0, 6).map(([k, x]) => [k, trimSample(x)])) : v);

for (const s of SPECS) {
  let parts = [], allRows = [];
  const rowsOf = new Map(); // part url -> rows (derived datasets), for the value index
  if (s.derive) {
    const rows = s.derive();
    allRows = rows;
    // One group per partition value (if any), each split into parts of at most partBudget parse cost.
    const partitions = [];
    if (s.partitionBy) { const m = new Map(); for (const r of rows) { const k = r[s.partitionBy] ?? '(none)'; (m.get(k) || m.set(k, []).get(k)).push(r); } for (const [k, rs] of m) partitions.push({ rows: rs, values: { [s.partitionBy]: [k] } }); }
    else partitions.push({ rows });
    const groups = [];
    const budget = s.partBudget || PART_BUDGET;
    for (const p of partitions) {
      let cur = [], cost = 0;
      for (const r of p.rows) { const c = jsonCost(JSON.stringify(r)) + 1; if (cur.length && cost + c > budget) { groups.push({ rows: cur, values: p.values }); cur = []; cost = 0; } cur.push(r); cost += c; }
      if (cur.length || !groups.length) groups.push({ rows: cur, values: p.values });
    }
    const multi = groups.length > 1;
    groups.forEach((g, i) => {
      const url = multi ? `integration/data/${s.id}/${i}.json` : `integration/data/${s.id}.json`;
      const body = { dataset: s.id, generated: STAMP, derivedFrom: s.from, licence: s.licence, ...(s.notes ? { notes: s.notes } : {}), ...(multi ? { part: i, parts: groups.length } : {}), records: g.rows };
      const str = JSON.stringify(body) + '\n';
      put(url, str); derivedFiles.add(url); rowsOf.set(url, g.rows);
      parts.push({ url, records: 'records', rows: g.rows.length, bytes: Buffer.byteLength(str), cost: jsonCost(str), ...(g.values ? { values: g.values } : {}), ...(Object.keys(ranges(g.rows, s.rangeFields)).length ? { ranges: ranges(g.rows, s.rangeFields) } : {}) });
    });
  } else {
    for (const url of s.source.urls) {
      const str = text(url); const recs = pick(JSON.parse(str), s.source.records) || [];
      allRows = allRows.concat(recs);
      parts.push({ url, records: s.source.records, rows: recs.length, bytes: Buffer.byteLength(str), cost: jsonCost(str), ...(s.source.ranges?.[url] ? { ranges: s.source.ranges[url] } : {}) });
    }
  }
  // Fields: the described ones, in order, with types inferred from every record.
  const described = new Map(s.fields);
  const present = new Set(allRows.flatMap(r => (r && typeof r === 'object' ? Object.keys(r) : [])));
  const fields = [...described.keys()].filter(k => present.has(k) || s.derive).map(name => ({ name, type: typeOf(allRows.map(r => r?.[name])), description: described.get(name) }));
  for (const k of present) if (!described.has(k)) fields.push({ name: k, type: typeOf(allRows.map(r => r?.[k])), description: UNDESCRIBED });
  for (const f of fields) if (f.description === UNDESCRIBED) console.warn(`  ! ${s.id}: field "${f.name}" is not described yet (add it to build-catalog.mjs)`);
  const urls = parts.map(p => p.url);
  const updated = s.updated || (s.updatedFrom ? genOf(s.updatedFrom) : null) || (s.source ? s.source.urls.map(genOf).filter(Boolean).sort().pop() : null) || TODAY;
  const entry = {
    id: s.id, title: s.title, module: s.module, submodule: s.submodule, description: s.description,
    ...(urls.length === 1 ? { url: urls[0] } : { urls }), format: 'json', records: parts[0]?.records ?? '',
    fields, rows: allRows.length, licence: s.licence, ...(s.notes ? { notes: s.notes } : {}), sources: s.sources, updated, refresh: s.refresh,
    ...(s.page ? { page: s.page } : SUBMODULE_URL[s.submodule] ? { page: SUBMODULE_URL[s.submodule] } : {}),
    ...(s.derive ? { derivedFrom: s.from } : {}), ...(s.submodules ? { submodules: s.submodules } : {}),
    bytes: parts.reduce((a, p) => a + p.bytes, 0)
  };
  catalogue.push(entry);
  // Scan order for queries: newest data first when the parts carry date ranges.
  const order = [...parts].sort((a, b) => { const ra = a.ranges && Object.values(a.ranges)[0], rb = b.ranges && Object.values(b.ranges)[0]; return ra && rb ? (ra[1] < rb[1] ? 1 : ra[1] > rb[1] ? -1 : 0) : 0; });
  // Value index: for selective fields of sharded datasets, which shards hold each value (folded), so an eq/in query reads only those.
  const index = {};
  if (s.indexFields && order.length > 1) for (const f of s.indexFields) {
    const m = new Map();
    order.forEach((p, i) => { for (const r of rowsOf.get(p.url) || []) { const v = r[f]; if (v == null || v === '') continue; const k = foldText(String(v)); (m.get(k) || m.set(k, new Set()).get(k)).add(i); } });
    const avg = [...m.values()].reduce((a, x) => a + x.size, 0) / Math.max(1, m.size);
    if (avg <= order.length / 2) index[f] = Object.fromEntries([...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, [...v].sort((a, b) => a - b)]));
  }
  query[s.id] = { parts: order, ...(Object.keys(index).length ? { index } : {}), sample: allRows.slice(0, 2).map(trimSample) };
  log(`${s.id.padEnd(34)} ${String(allRows.length).padStart(6)} rows  ${String(parts.length).padStart(2)} part(s)  ${(entry.bytes / 1024).toFixed(0).padStart(5)} KB  max part cost ${Math.max(...parts.map(p => p.cost))}`);
}

const MODULE_ORDER = ['rt', 'hb', 'rs', 'oi', 'mm', 'ns', 'ds', 'kino', 'bibliotheca'];
catalogue.sort((a, b) => MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module));
const CATALOGUE = {
  generated: STAMP, // a full time, as every shard has: the freshness check reads a bare date as the end of its day
  name: 'Vitruvian Manager data catalogue',
  publisher: 'JDP-Iq',
  description: 'Every public dataset in Vitruvian Manager (VM, by JDP-Iq), with its fields, size, licence and sources. Read-only; no keys. Files are static JSON on this site; the MCP server (/mcp) and the JSON API (/api/v1/) query them with row and size caps.',
  site: BASE_URL, mcp: BASE_URL + 'mcp', api: BASE_URL + 'api/v1/', openapi: BASE_URL + 'integration/openapi.json', docs: BASE_URL + 'integration/', llms: BASE_URL + 'llms.txt',
  datasets: catalogue
};
putJson('integration/catalog.json', CATALOGUE, true);
putJson('integration/openapi.json', openapi(CATALOGUE, { site: BASE_URL }), true);
put('llms.txt', llmsTxt(CATALOGUE, { site: BASE_URL, aiBooks: J('bibliotheca/data/index.json').books.filter(b => b.translatorKind === 'ai').length }));

/* ------------------------------------------------------------------ Master Index name index */
// Tokens of every label and alias → entity codes (qid number × 1000 + min(mentions, 99) × 10 + type), sorted by mentions.
// The type is its place in LAKE_TYPES when that is 0–8 (the nine types an old copy of the local MCP server reads); a
// later type (from 21 November 2026: polity, period, site, series) is digit 9, its place in `later` by qid number.
// Shards are keyed by token prefix (two characters, extended where a shard grows past ~24 KB) and packed into ~40 files.
{
  const ents = lakeEntities().map(({ e }) => ({ qn: +String(e.q).slice(1), label: e.label || '', aliases: e.aliases || [], type: e.type, total: e.total || 0 }))
    .filter(e => Number.isFinite(e.qn)).sort((a, b) => b.total - a.total || a.qn - b.qn);
  const tok = new Map();
  const ok = t => [...t].length >= 2;
  const later = {};
  for (const e of ents) {
    const ti = LAKE_TYPES.indexOf(e.type);
    if (ti < 0) throw new Error(`build-catalog: Q${e.qn} has a type the name index does not know: ${e.type}`);
    if (ti > 8) later[e.qn] = ti;
    const code = e.qn * 1000 + Math.min(e.total, 99) * 10 + Math.min(ti, 9);
    const lt = new Set(tokenize(e.label).filter(ok));
    const at = new Set(); for (const a of e.aliases) for (const t of tokenize(a)) if (ok(t) && !lt.has(t)) at.add(t);
    // x: the whole label or alias is this one word (acronyms such as UN, NATO, USSR; one-word names), for an exact-name boost
    const whole = new Set([e.label, ...e.aliases].map(n => tokenize(n)).filter(t => t.length === 1 && ok(t[0])).map(t => t[0]));
    const rec = t => tok.get(t) || tok.set(t, { l: [], a: [], x: [] }).get(t);
    for (const t of lt) rec(t).l.push(code);
    for (const t of at) rec(t).a.push(code);
    for (const t of whole) rec(t).x.push(code);
  }
  const LIMIT = 24000;
  const size = m => { let n = 20; for (const [t, r] of m) n += t.length + 12 + (r.l.length + r.a.length + r.x.length) * 11; return n; };
  const shards = new Map();
  for (const [t, r] of tok) { const k = [...t].slice(0, 2).join(''); (shards.get(k) || shards.set(k, new Map()).get(k)).set(t, r); }
  const split = new Set();
  for (let changed = true; changed;) {
    changed = false;
    for (const [k, m] of [...shards]) {
      const L = [...k].length;
      if (L >= 8 || size(m) <= LIMIT || ![...m.keys()].some(t => [...t].length > L)) continue;
      split.add(k); changed = true;
      const keep = new Map();
      for (const [t, r] of m) { if ([...t].length === L) { keep.set(t, r); continue; } const k2 = [...t].slice(0, L + 1).join(''); (shards.get(k2) || shards.set(k2, new Map()).get(k2)).set(t, r); }
      if (keep.size) shards.set(k, keep); else shards.delete(k);
    }
  }
  const keys = [...shards.keys()].sort();
  const files = []; let cur = {}, curSize = 0;
  const keyFile = {};
  for (const k of keys) {
    const m = shards.get(k); const s = size(m);
    if (curSize && curSize + s > LIMIT) { files.push(cur); cur = {}; curSize = 0; }
    const l = {}, a = {}, x = {}; for (const [t, r] of [...m].sort((p, q) => (p[0] < q[0] ? -1 : 1))) { if (r.l.length) l[t] = r.l; if (r.a.length) a[t] = r.a; if (r.x.length) x[t] = r.x; }
    cur[k] = { l, a, x }; curSize += s; keyFile[k] = files.length;
  }
  if (Object.keys(cur).length) files.push(cur);
  files.forEach((f, i) => { const p = `integration/data/names/${i}.json`; put(p, JSON.stringify(f) + '\n'); derivedFiles.add(p); });
  putJson('integration/data/names/index.json', { generated: STAMP, about: 'Master Index name index: token prefix → file. Codes are qid number × 1000 + min(mentions, 99) × 10 + type index (0–8, a place in types); digit 9 is a later type, whose place in types is later[qid number].', types: LAKE_TYPES, later, entities: ents.length, split: [...split].sort(), keys: keyFile });
  log(`names: ${tok.size} tokens, ${keys.length} keys, ${files.length} files, ${(files.reduce((a, f) => a + JSON.stringify(f).length, 0) / 1024).toFixed(0)} KB`);
}

/* ------------------------------------------------------------------ country profiles */
{
  const bfByIso = new Map();
  // The quiet group ("other-recorded": under 25 deaths in a country this year, many countries in one group) is not a war
  // of any one country, and its deaths are the whole group's: no country's profile lists it (as in national/scripts).
  for (const w of BF.wars) if (w.id !== 'other-recorded') for (const c of w.countries || []) { const i = iso3Of(c); if (i) (bfByIso.get(i) || bfByIso.set(i, []).get(i)).push(w); }
  const calByIso = new Map();
  for (const e of CAL_EVENTS) { const i = iso3Of(e.country); if (i) (calByIso.get(i) || calByIso.set(i, []).get(i)).push(e); }
  const index = [];
  // Volatility changes every day, so it is kept out of the 217 profiles (which then change only when their country's data
  // do) and joined at call time from one small file: every country's scores over the last 30 days, and today's details.
  const dates = VOL.global.map(g => g[0]).slice(-30);
  const scored = Object.entries(VOL.countries).filter(([, c]) => c.latest?.score != null).sort((a, b) => b[1].latest.score - a[1].latest.score).map(([k]) => k);
  putJson('integration/data/countries/volatility.json', {
    generated: STAMP, date: VOL.latest, scored: scored.length, dates,
    countries: Object.fromEntries(Object.entries(VOL.countries).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([iso3, c]) => {
      const byDate = new Map((c.days || []).map(d => [d[0], d[1]]));
      const l = c.latest || {};
      return [iso3, { score: l.score ?? null, rank: scored.indexOf(iso3) + 1 || null, components: l.components || null, events: l.events ?? null, coverage: l.coverage ?? null, reason: l.reason ?? null, days: dates.map(d => byDate.get(d) ?? null) }];
    }))
  });
  for (const c of NAT.countries) {
    const cal = (calByIso.get(c.iso3) || []).sort((a, b) => (a.date < b.date ? -1 : 1));
    const upcoming = cal.filter(e => e.date >= TODAY).slice(0, 8).map(e => ({ date: e.date, type: e.type, title: e.title, status: e.status, source: e.source }));
    const recent = cal.filter(e => e.date < TODAY).slice(-8).reverse().map(e => ({ date: e.date, type: e.type, title: e.title, source: e.source }));
    const names = [...new Set([c.name, commonName(c), ...(EXTRA_NAMES[c.iso3] || [])])];
    index.push({ iso3: c.iso3, iso2: c.iso2, name: commonName(c), names });
    const profile = {
      generated: STAMP, iso3: c.iso3, iso2: c.iso2, name: commonName(c), official_name: c.name, region: (c.region || '').trim() || null, income: c.income || null, capital: c.capital || null,
      qid: c.qid || null, encyclopaedia: c.qid ? `${BASE_URL}encyclopedia/index.html#${c.qid}` : null,
      government: c.government || [], head_of_state: c.headOfState || null, head_of_government: c.headOfGovernment || null,
      leader: c.leadership?.current || null,
      leadership: c.leadership ? { leaders_since_1926: c.leadership.leaders100 ?? null, average_tenure_years: c.leadership.avgTenure ?? null, median_tenure_years: c.leadership.medianTenure ?? null, longest: c.leadership.longest || null, irregular_exits: c.leadership.irregular ?? null, elections_since_1926: c.leadership.elections ?? null } : null,
      pestle: { overall: c.overall ?? null, coverage: c.coverage ?? null, ...Object.fromEntries(DIMS.map(d => [d, c.pressure?.[d] ?? null])), note: 'Pressure is the share of a dimension\'s scored indicators that are worsening (0 none, 1 all).' },
      indicators: NAT.indicators.filter(i => c.latest?.[i.code]).map(i => { const [year, value, , change, trend] = c.latest[i.code]; return { code: i.code, label: i.label, dimension: i.dimension, unit: i.unit, year, value: round(value, 4), change: round(change, 4), trend }; }),
      wars_this_year: (bfByIso.get(c.iso3) || []).map(w => ({ id: w.id, name: w.name, status: w.status, deaths: w.deaths, events: w.events, last_active: w.lastActive })),
      conflict_history: c.conflict ? { conflict_years_since_1946: c.conflict.conflictYears ?? null, years_at_war: c.conflict.yearsAtWar ?? null, conflicts_abroad: c.conflict.conflictsAbroad ?? null, listed_wars_1926_1945: c.conflict.wars1926_45 ?? null, onsets_per_decade: c.conflict.onsetsPerDecade ?? null } : null,
      calendar: { since_1980: c.calendar || null, upcoming, recent },
      energy_share: c.energyShare ?? null,
      pages: { national: `${BASE_URL}q/national.html#compare=${c.iso3}`, volatility: `${BASE_URL}q/volatility.html`, calendar: `${BASE_URL}q/calendar.html?period=contemporary&countries=${encodeURIComponent(cal[0]?.country || commonName(c))}` },
      sources: ['National Analysis (World Bank WDI/WGI CC BY 4.0, Wikidata CC0)', 'Geopolitical Volatility (GDELT)', 'Realtime Battlefield (UCDP CC BY 4.0)', 'Retrospective Battlefield (UCDP/PRIO CC BY 4.0 since 1946; its wars of 1926–1945 from Wikidata, CC0)', 'Realtime and Historical Calendars (Wikipedia CC BY-SA, Wikidata CC0)']
    };
    const terms = originatorNote(profile.indicators.map(i => i.code)).trim();
    if (terms) profile.sources.push(terms);
    const p = `integration/data/countries/${c.iso3}.json`; putJson(p, profile); derivedFiles.add(p);
  }
  putJson('integration/data/countries/index.json', { generated: STAMP, countries: index });
}

/* ------------------------------------------------------------------ the Hub's daily copies of two summaries */
// Two small files the Dashboard's Today panel read until 13 November 2026. It now reads the summaries each store's own
// build writes beside it (integration/scripts/heads.mjs: volatility/data/index.head.json and each briefing's head and
// trends.json), which are in step with their stores; these stay at their addresses as the Hub's daily copy, worked out by
// the same functions, and no page reads them (tests/heads.test.mjs). They carry no summaryOf: a copy taken at 05:23 is
// not in step with a store refreshed at 07:45, and says so by its own `generated` and its `about`.
{
  // volatility-movers.json: the Geopolitical Volatility page's "Biggest movers · 7 days" lists (heads.mjs volatilityMovers).
  const { date: d, countries, records } = volatilityMovers(VOL);
  const vp = 'integration/data/volatility-movers.json';
  putJson(vp, {
    dataset: 'volatility-movers', generated: STAMP, derivedFrom: ['volatility/data/index.json'],
    licence: VOL_LICENCE,
    about: 'The "Biggest movers · 7 days" lists of q/volatility.html on its latest day (the six biggest rises and the six biggest falls of the 7-day average GVI, all coverage levels): the Integration Hub\'s daily copy. The Dashboard reads volatility/data/index.head.json, written with the index.',
    page: 'q/volatility.html', date: d, countries,
    records,
  });
  derivedFiles.add(vp);

  // briefing-activity.json: each briefing's last seven days in three facts: `items`, the stories its rolling store holds
  // (the store keeps keepDays of them and is pruned at every refresh, so this is the week's count), `topic`, the label of
  // its most-covered topic (the topic briefings' own tally; the Political Briefing has political positions rather than
  // topics, so its most-represented position, by the stories of each position's outlets), and `generated`, when the store
  // was built, so the panel can date the window and leave out a briefing that has stopped refreshing.
  const BRIEFINGS = [['science-briefing', 'Scientific Briefing', 'science/briefing/data/stories.json'], ['econ-briefing', 'Economics Briefing', 'econ/briefing/data/stories.json'],
    ['digital-briefing', 'Digital Briefing', 'digital/briefing/data/stories.json'], ['briefing', 'Political Briefing', 'briefing/data/latest.json']].filter(([, , f]) => has(f));
  const ap = 'integration/data/briefing-activity.json';
  putJson(ap, {
    dataset: 'briefing-activity', generated: STAMP, derivedFrom: BRIEFINGS.map(b => b[2]), licence: 'Counts and labels © JDP-Iq; the stories belong to their publishers.',
    about: 'Each briefing\'s rolling store in three facts (stories held, most-covered topic, when it was generated): the Integration Hub\'s daily copy. The Dashboard reads each briefing\'s own head and trends.json, written with its store.',
    records: BRIEFINGS.map(([id, name, file]) => {
      const { items, days, topic, facet, generated } = briefingFacts(file === 'briefing/data/latest.json' && BRIEF ? BRIEF : J(file));
      return { id, name, items, days, topic, facet, generated };
    })
  });
  derivedFiles.add(ap);
}

/* ------------------------------------------------------------------ query index */
putJson('integration/data/query-index.json', {
  generated: STAMP,
  about: 'Internal to the Integration Hub: the parts the MCP server and the JSON API may read for each dataset, newest first, with rows, bytes, parse cost and the date ranges or partition values that let a query skip parts.',
  datasets: query
});

/* ------------------------------------------------------------------ ICS calendars */
{
  const opts = { stamp: CAL_GENERATED };
  put('integration/feeds/realtime-calendar.ics', toICS(CAL_EVENTS.filter(e => e.date >= RT_FROM && e.date <= RT_TO), { ...opts, name: 'Vitruvian Manager Realtime Calendar', description: `Political events from six months ago to eighteen months ahead (${RT_FROM} to ${RT_TO}), from Vitruvian Manager's Realtime Calendar.` }));
  for (const c of CAL) put(`integration/feeds/historical-calendar-${c.decade}.ics`, toICS(c.data.events, { ...opts, name: `Vitruvian Manager Historical Calendar · ${c.decade}`, description: `Political events of the ${c.decade} from Vitruvian Manager's Historical Calendar.` }));
}

/* ------------------------------------------------------------------ Claude skill */
{
  const skillDir = 'integration/skill/prp-data';
  const lines = ['# Vitruvian Manager datasets', '', `Generated ${TODAY} from ${BASE_URL}integration/catalog.json. Read the live catalogue for current row counts.`, ''];
  for (const m of MODULE_ORDER) {
    const list = catalogue.filter(d => d.module === m); if (!list.length) continue;
    lines.push(`## ${{ rt: 'Realtime Geopolitics', rs: 'Retrospective Geopolitics', oi: 'Intelligence Collection', mm: 'Wealth Automation', ns: 'Natural Science', ds: 'Digital Science', kino: 'Kino', bibliotheca: 'Bibliotheca' }[m]}`, '');
    for (const d of list) {
      lines.push(`### ${d.id}`, '', `${d.title}. ${d.description}`, '', `- Rows: ${d.rows.toLocaleString('en-GB')} · refresh: ${d.refresh} · licence: ${d.licence}`, `- File${d.urls ? 's' : ''}: ${(d.urls || [d.url]).slice(0, 3).map(u => BASE_URL + u).join(', ')}${(d.urls || []).length > 3 ? ` (+${d.urls.length - 3} more)` : ''} (records at \`${d.records || '(root)'}\`)`,
        `- Fields: ${d.fields.map(f => `\`${f.name}\` (${f.type})`).join(', ')}`, '');
    }
  }
  put(`${skillDir}/reference/datasets.md`, lines.join('\n'));
  const skill = has(`${skillDir}/SKILL.md`) ? readFileSync(abs(`${skillDir}/SKILL.md`)) : null;
  if (skill) put('integration/skill/prp-data.zip', zip([['prp-data/SKILL.md', skill], ['prp-data/reference/datasets.md', Buffer.from(lines.join('\n'))]]));
}

// A minimal deterministic ZIP (deflate, fixed timestamps), so the skill downloads ready to upload.
function zip(entries) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const local = [], central = []; let offset = 0;
  const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1; // 2026-01-01 00:00
  for (const [name, data] of entries) {
    const nameBuf = Buffer.from(name, 'utf8'), comp = deflateRawSync(data, { level: 9 }), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(DOS_TIME, 10); h.writeUInt16LE(DOS_DATE, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, nameBuf, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(DOS_TIME, 12); c.writeUInt16LE(DOS_DATE, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += h.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}

/* ------------------------------------------------------------------ guard */
// Nothing is written yet. A dataset that would lose more than half of its rows since the last catalogue (it had more than
// 20), or empty or vanish whatever its size, stops the build here, by the calendar build's rule (calendar/scripts/guard.mjs;
// --allow-drop writes anyway, for a deliberate change). The catalogue republishes whatever the modules committed and removes
// the shards it no longer makes, so this is the last check on a source that was wiped or cut short, a dataset that vanished,
// or a derive that no longer fits its source. Two kinds shrink by design, so only emptying or vanishing counts for them:
// datasets that `resets` with each new year or quarter (UCDP's year to date starts again in January, the House filings drop
// their older year, a new 13F quarter brings a new list of exits), and the briefings, which refresh several times between
// catalogue builds and whose rows the MCP server and the API read from the briefings' own files.
{
  const LIVE = new Set(['6-hourly', 'twice daily']);
  const rows = list => Object.fromEntries(list.map(d => [d.id, d.rows]));
  // A dataset taken out of SPECS is a decision, not a loss: only the ones still specified are compared.
  const was = rows((has('integration/catalog.json') ? J('integration/catalog.json').datasets : []).filter(d => SPECS.some(s => s.id === d.id))), now = rows(catalogue);
  const shrinks = new Set(SPECS.filter(s => s.resets || LIVE.has(s.refresh)).map(s => s.id));
  const steady = Object.fromEntries(Object.entries(was).filter(([id]) => !shrinks.has(id)));
  const emptied = Object.keys(was).filter(id => was[id] > 0 && !now[id]).map(id => `${id} ${was[id]} → 0`);
  refuseIfLost([...new Set([...lostCounts(steady, now), ...emptied])]);
}

/* ------------------------------------------------------------------ write */
// Only a file's own stamp (the first "generated", at its top) is left out of the comparison: a stamp inside the data, such
// as briefing-activity's per-briefing "generated", is a change like any other.
const normalise = (p, s) => (Buffer.isBuffer(s) ? s.toString('base64') : p.endsWith('.ics') ? s.replace(/^DTSTAMP:.*\r?\n/gm, '') : s.replace(/"generated":\s*"[^"]*"/, '"generated":""'));
let written = 0, kept = 0, removed = 0;
for (const [p, data] of out) {
  const file = abs(p);
  if (existsSync(file)) {
    const old = readFileSync(file);
    const same = Buffer.isBuffer(data) ? old.equals(data) : normalise(p, old.toString('utf8')) === normalise(p, data);
    // The catalogue is restamped on every build even when nothing in it changed: its time is when it was last built, which
    // the freshness check reads, so a quiet day never looks like a stopped refresh.
    if (same && p !== 'integration/catalog.json') { kept++; continue; }
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data); written++;
}
const walk = d => (existsSync(abs(d)) ? readdirSync(abs(d)).flatMap(f => { const p = `${d}/${f}`; return statSync(abs(p)).isDirectory() ? walk(p) : [p]; }) : []);
for (const d of OWNED_DIRS) for (const p of walk(d)) if (!out.has(p)) { rmSync(abs(p)); removed++; }
for (const d of OWNED_DIRS) for (const sub of walk(d).map(p => dirname(p))) void sub;
log(`\n${catalogue.length} datasets · ${out.size} files: ${written} written, ${kept} unchanged, ${removed} removed`);
writeHeads('integration/catalog.json', { root: ROOT, quiet: QUIET }); // integration/catalog.head.json in step with it

if (args.includes('--calibrate')) {
  // Prints measured JSON.parse time against the cost model, to keep jsonCost honest.
  for (const p of [...new Set(Object.values(query).flatMap(q => q.parts.map(x => x.url)))]) {
    const s = readFileSync(abs(p), 'utf8'); let best = 1e9;
    for (let i = 0; i < 5; i++) { const t = process.hrtime.bigint(); JSON.parse(s); best = Math.min(best, Number(process.hrtime.bigint() - t) / 1e6); }
    console.log(`${p.padEnd(56)} ${(s.length / 1024).toFixed(0).padStart(6)} KB  cost ${String(jsonCost(s)).padStart(8)}  parse ${best.toFixed(2)} ms  µs/cost ${(best * 1000 / jsonCost(s) * 1000).toFixed(2)}`);
  }
}
