// Wikipedia's "Portal:Current events" day pages → dated calendar events of the kinds that structured data misses:
// resignations, parliamentary votes, court rulings, protests and strikes, ceasefires and peace talks, sanctions,
// party contests, inaugurations, summits and state visits, and referendums.
//   import { currentEvents } from './current-events.mjs'; await currentEvents('2025-01-01', '2026-10-28')
// Each day page lists news items under a category ("Politics and elections", "Law and crime", …), nested under the
// story they belong to ("2026 Bolivian protests"). An item becomes an event when its category and wording say it is
// one of the types below; ongoing stories are thinned so one protest wave or one round of talks doesn't fill a month.
// Text: Wikipedia contributors, CC BY-SA. Every event keeps the news report the item cites (`ref`).
import { countryOf, countryOfLink, isCountryName } from './countries.mjs';
import { applyCorrections } from './corrections.mjs';

const UA = { 'User-Agent': 'JDP-Iq Political Calendar (https://jdpi.pages.dev)' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const pageTitle = date => `Portal:Current events/${date.slice(0, 4)} ${MONTHS[+date.slice(5, 7) - 1]} ${+date.slice(8, 10)}`;

// ---- wikitext → items ------------------------------------------------------------------------------------------
export function clean(s) {
  return String(s)
    .replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '')
    .replace(/\{\{(?:convert|cvt)\|([\d.,]+)\|([^|}]+)[^}]*\}\}/gi, '$1 $2')
    .replace(/\{\{(?:lang|langx)\|[^|}]+\|([^|}]+)[^}]*\}\}/gi, '$1')
    .replace(/\{\{(?:nowrap|nobr|small)\|([^}]+)\}\}/gi, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[https?:\/\/[^\s\]]+(?:\s[^\]]*)?\]/g, '')
    .replace(/'{2,}/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[​-‍﻿]/g, '')
    .replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/\(\s*\)/g, '').trim();
}
const linksOf = s => [...String(s).matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g)].map(m => ({ target: m[1].trim().replace(/_/g, ' '), label: clean(m[2] || m[1]) }));
const refsOf = s => [...String(s).matchAll(/\[(https?:\/\/[^\s\]]+)(?:\s+([^\]]*))?\]/g)].map(m => ({ url: m[1], outlet: clean(m[2] || '').replace(/^\(|\)$/g, '') }));

/** One day page → news items: { date, category, topics: [{ text, links }], text, links: [{ target, label }], refs }. */
export function parseDay(date, wikitext) {
  const items = [];
  let category = '';
  const stack = []; // story headings by bullet depth
  for (const raw of String(wikitext || '').split('\n')) {
    const line = raw.trim();
    let m;
    if ((m = /^'''([^']+)'''\s*$/.exec(line)) || (m = /^;\s*(.+)$/.exec(line))) { category = clean(m[1]); stack.length = 0; continue; }
    if (!(m = /^(\*+)\s*(.*)$/.exec(line))) continue;
    const depth = m[1].length, body = m[2];
    stack.length = depth - 1;
    // A heading line is only links (and commas); a news item has words of its own, usually with a source link.
    const rest = clean(body.replace(/\[\[[^\]]*\]\]/g, ''));
    if (!/\[https?:/.test(body) && /\[\[/.test(body) && /^[\s,;:&–—-]*(?:and)?[\s,;:&–—-]*$/i.test(rest)) {
      stack[depth - 1] = { text: clean(body), links: linksOf(body).map(l => l.target) };
      continue;
    }
    const text = clean(body);
    if (text.length < 25) continue;
    items.push({ date, category, topics: stack.filter(Boolean), text, links: linksOf(body), refs: refsOf(body) });
  }
  return items;
}

// ---- sentences and headlines -----------------------------------------------------------------------------------
// Sentence ends: ". " or "; " before a capital, but not after "U.S." or "Gen." and the like.
const SENTENCE_END = /(?<!\b(?:[A-Z]|U\.S|U\.K|St|Mr|Mrs|Ms|Dr|Gen|Lt|Col|Sgt|No|vs|Jr|Sr|Inc|Ltd|Co))\.\s+(?=[A-Z"“‘])|;\s+/g;
function sentenceAt(text, at = 0) {
  let start = 0;
  for (const m of text.matchAll(SENTENCE_END)) {
    const end = m.index + 1;
    if (at < end) return { start, s: text.slice(start, end) };
    start = m.index + m[0].length;
  }
  return { start, s: text.slice(start) };
}
// Where a headline may stop: a comma, or a subordinate clause ("… after …", "… amid …", "… who …").
const CUT = /(?:,|;| –| —)\s| (?:(?:one|two|three|four|five|a|several|\d+) (?:days?|weeks?|months?|years?) )?(?:after|before|following)\b| (?:amid(?:st)?|citing|saying|despite|due to|because|over|which|who|whom|while|ahead of|in protest|as part of|in an attempt|to protest|in order to|in response to|in retaliation)\b/g;

/**
 * A short headline: the sentence that holds the key words (`at`…`end`), without a leading "In Spain, " and without
 * the subordinate clauses after the key words. "Latvian prime minister Evika Siliņa resigns one day after …" →
 * "Latvian prime minister Evika Siliņa resigns".
 */
export function headline(text, at = 0, end = at, max = 120) {
  const { start, s } = sentenceAt(String(text), at);
  let t = s.replace(/[.;]\s*$/, '').trim(), offset = start + (s.length - s.trimStart().length);
  // Drop an introductory "In Spain, " / "At the NATO summit in Ankara, Turkey, " when it ends before the key words.
  const intro = /^(?:In|On|At|During|Amid|After|Following|Meanwhile|Elsewhere in|Separately|Additionally|However|Earlier|Later) [^,]{2,70}, (?:(?:[A-Z][\w'’.-]+ ?){1,3}, )?/.exec(t);
  if (intro && offset + intro[0].length <= at && !/\b(?:resigns|rules|is|are)\b/.test(intro[0])) { t = t.slice(intro[0].length); offset += intro[0].length; }
  const min = Math.max(32, end - offset);
  let cut = t.length;
  for (const m of t.matchAll(CUT)) if (m.index >= min) { cut = m.index; break; }
  t = t.slice(0, cut).trim();
  if (t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, '') + '…';
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/** The first part of a sentence, up to its first subordinate clause: what the sentence is mainly about. */
const mainClause = text => headline(text, 0, 0, 400);

// ---- items → typed events --------------------------------------------------------------------------------------
const CAT = {
  politics: /^politics and elections$/i, law: /^law and crime$/i, relations: /^international relations$/i,
  conflict: /^armed conflicts and attacks$/i, business: /^business and economy$/i, health: /^health and environment$/i,
};
const inCats = (item, ...names) => names.some(n => CAT[n].test(item.category));
// Reported speech and intentions: "X says that …", "Y plans …" — talk about an event rather than the event.
const REPORTED = /\b(?:says|said|tells|told|warns|claims|denies|reports|reported|reportedly|according to|suggests|threatens|hints|expects|is expected|plans|planning|proposes|calls for|urges|demands|considers|discuss(?:es)?)\b/i;
const reportedBefore = (text, at) => { const m = REPORTED.exec(text.slice(0, at)); return !!m; };
const hit = (re, text) => { const m = re.exec(text); return m ? { at: m.index, end: m.index + m[0].length } : null; };

const OFFICE = /\b(?:president|prime minister|premier|chancellor|minister|secretary|government|cabinet|speaker|governor|first minister|leader|chief|head|mayor|representative|commissioner|vice[- ]president|deputy|spokes\w+|ambassador|chair\w*|director|commander|king|queen|monarch|pope|MP|senator|lawmaker|member of|attorney general|prosecutor general|high representative|taoiseach|captain regent)\b/i;
const US_STATE = /\b(?:Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b/;
// National apex courts and international courts (not lower courts, not US state supreme courts).
// A "High Court" is the highest court where it is so: Australia's (the High Court of Australia), Romania's (the High
// Court of Cassation and Justice) and Israel's (its Supreme Court sitting as the High Court of Justice). England and
// Wales's High Court of Justice sits below the Court of Appeal and the UK Supreme Court: it is a lower court (the rule
// below). Until 4 December 2026 every "High Court of Justice" was read as an apex court, so the High Court's refusal of
// an entertainer's injunction (10 November 2026) was listed as a supreme court's ruling (C13). A bare "High Court of
// Justice" is still an apex court's name (Israel's court is called so: "The High Court of Justice orders the army to
// allow aid into the Gaza Strip"), unless the item identifies it as England's: it links England's court's article
// ("High Court of Justice"), or names England, Wales, the United Kingdom, Britain or London, or a British minister.
// "Court of Justice" (the CJEU, Germany's Federal Court of Justice) never counts inside "High Court of Justice".
const APEX_COURTS = String.raw`Supreme(?: Federal| People's)? Court|Federal (?:Supreme|Constitutional) Court|Constitutional (?:Court|Council|Tribunal)|High Court of Australia|(?:Australia's|Australian) High Court|High Court of Cassation and Justice|(?:Israel's|Israeli) High Court(?: of Justice)?|International Court of Justice|\bICJ\b|International Criminal Court|\bICC\b|European Court of Human Rights|\bECHR\b|(?<!High )(?:European )?Court of Justice(?: of the European Union)?|\bCJEU\b|Inter-American Court of Human Rights`;
const COURT_TAIL = String.raw`(?: of (?:the )?[A-Z][\w-]+(?: [A-Z][\w-]+){0,3})?`;
const COURT = new RegExp(String.raw`(?:High Court of Justice|${APEX_COURTS})${COURT_TAIL}`);
// An apex court linked under a shorter name: "[[High Court of Australia|High Court]]", "[[High Court of Cassation and
// Justice|top court]]", "[[Supreme Court of Israel|High Court of Justice]]". The name the item shows is that court's.
const APEX_ARTICLE = /^(?:High Court of Australia|High Court of Cassation and Justice|Supreme Court of Israel|High Court of Justice \(Israel\)|Israeli (?:Supreme Court|High Court of Justice))$/;
// England, Wales, the Home Office and a British minister identify England's court wherever they stand. The United
// Kingdom, Britain, British and London do so too, except in an item whose text names Israel, Gaza, the West Bank or
// Jerusalem: there they are as often what an Israeli ruling is about ("orders the army to allow British journalists into
// the Gaza Strip"), and the court is read as before. (The text only: a link to a story's article, "United Kingdom and the
// Gaza war", does not make England's court Israel's.)
const ENGLISH = /\b(?:England|Wales|Home Office)\b/;
const BRITISH = /\b(?:United Kingdom|UK|Britain|British|London)\b|\bU\.K\./;
const ISRAELI = /\b(?:Israel|Israeli|Gaza|West Bank|Jerusalem)\b/;
const BRITISH_MINISTER = /\b(?:Home|Foreign|Defence|Northern Ireland|Scottish|Welsh|Work and Pensions) Secretary\b|\bSecretary of State for\b|\bChancellor of the Exchequer\b|\bLord Chancellor\b|\bAttorney General for England\b/;
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const courtFor = new Map();
const courtOf = item => {
  const links = item.links || [], targets = links.map(l => bare(l.target)), texts = [item.text || '', ...targets];
  const english = targets.includes('High Court of Justice') || texts.some(x => ENGLISH.test(x) || BRITISH_MINISTER.test(x)) || (!ISRAELI.test(item.text || '') && texts.some(x => BRITISH.test(x)));
  const names = [...new Set(links.filter(l => APEX_ARTICLE.test(bare(l.target)) && l.label).map(l => `(?<!\\w)${escapeRe(l.label)}(?!\\w)`))];
  if (!english && !names.length) return COURT;
  const key = (english ? 'en|' : '') + names.join('|');
  if (!courtFor.has(key)) courtFor.set(key, new RegExp(`(?:${[...names, ...(english ? [] : ['High Court of Justice']), APEX_COURTS].join('|')})${COURT_TAIL}`));
  return courtFor.get(key);
};
const RULING = /\b(?:rules?|ruled|upholds?|overturns?|strikes? down|annuls?|invalidates?|blocks?|orders?|dismisses?|rejects?|sentences?|convicts?|acquits?|suspends?|unseals?|issues? (?:an? )?(?:arrest )?warrants?|designates?|bans?|halts?|lifts?|quashes?|declares?|finds?|grants?|denies|confirms? (?:the )?charges|disqualifies|reinstates|hands down|delivers (?:its|a) (?:ruling|verdict|judgment|opinion)|drops? (?:the )?charges)\b/;

// Lower courts (Jude's decision of 17 November 2026, VM-DECISIONS-17NOV.md section G): a ruling by a court below the
// apex courts above counts only in a political case that has its own Wikipedia article, and is labelled with the
// court's level. Everything is read from the Current events item itself:
//   - a lower court: "court", "tribunal" or "judge" in the item, not inside an apex name above (so US state supreme
//     courts stay out, as before), not a parliament sitting as an impeachment court, followed within the sentence by a
//     ruling in the present tense ("sentences", "convicts", "orders" …);
//   - its own article: the item or its story heading links an article whose title names the case: "X v. Y", "Trial of
//     …", "Arrest of …", "Prosecution of …", or a title ending in case, trial, affair, scandal, lawsuit or litigation;
//   - political: the item or its story links an article on a political office, a ministry, a cabinet, a party or a
//     country's politics ("President of South Korea", "Prime Minister of Japan", "Senator of the Philippines",
//     "Ministry of Home Affairs (Nepal)", "Democratic Unionist Party", "Politics of Greece"), or its words name an
//     office no company or church holds (prime minister, senator, lawmaker, MP, first lady, politician), the
//     pro-democracy camp, a dissident or a political charge (subversion, sedition, treason, a national security law, a
//     coup, martial law, electoral fraud, lèse-majesté). Bare words a company, a church or a civil suit also use
//     ("president", "minister", "governor", "parties", "political", "election") do not count on their own: a
//     company president's fraud trial and a civil suit between two "parties" are not political cases;
//   - on political or office-related charges (the correction of 4 December 2026, C13 from the ledger's WR-16): a
//     politician tried on a private matter is not a political case. The rule is narrow, because a private trial
//     wrongly kept is a small fault and a political case wrongly dropped a serious one (the main session's decision of
//     4 December 2026): an item is left out only when it names a charge of a short private class (a sexual offence; an
//     offence against children; domestic abuse; drink-driving; the possession or use of drugs; the killing, assault or
//     torture of the accused's own family member or partner, named as such: "his wife", "her stepdaughter") and names
//     no political or office-related charge anywhere (corruption, bribery, embezzlement, abuse of power, fraud, money
//     laundering, electoral offences, treason, sedition, a coup, terrorism, war crimes, espionage …), nor drug
//     trafficking, smuggling or dealing. Murder, manslaughter and kidnapping are not private in themselves; neither is
//     any charge outside the class (tax evasion, assault, dangerous driving). An item that names no private charge
//     keeps the rule above: what a politician's trial is about is then the office. So a former DUP leader's conviction
//     for sexual offences against children (22 June 2026) stays out, while a former president's trial for abuse of
//     power or a minister's for bribes stays in.
// The level: "appeal court" (Court of Appeal, appeals court, appellate, cassation), "trial court" (district,
// magistrates', crown, county, regional, criminal, military, state security, first instance) or "lower court".
const LOWER_COURT = /\b(?:court|tribunal|judge)\b/gi;
const LOWER_RULING = /^[^.;]{0,70}?\b(?:rules|ruled|upholds|overturns|quashes|strikes down|annuls|sentences|convicts|acquits|finds [^.;]{0,60}?\b(?:guilty|not guilty|innocent)|disqualifies|reinstates|dismisses|orders|blocks|(?:reduces|increases|gives) [^.;]{0,90}?\bsentence|hands down|delivers (?:its|a) (?:ruling|verdict|judgment))\b/;
const CASE_ARTICLE = / v\.? [A-Z]|^(?:(?:First|Second|Third) )?(?:Trials?|Prosecution|Indictments?|Arrests?|Imprisonment|Detention|Convictions?|Sentencing|Extradition|Impeachment) of (?:the )?[A-Z]|\b(?:[Cc]ases?|[Tt]rials?|[Aa]ffair|[Ss]candal|[Ss]cam|[Ll]awsuits?|[Ll]itigation)(?: in (?:the )?[A-Z][\w ]*)?(?: \(\d{4}\))?$/;
const bare = s => String(s).replace(/[‎‏‪-‮]/g, '').trim(); // a heading link can carry a direction mark
// British ministers are styled otherwise and count as any minister does: "Home Secretary", "Foreign Secretary",
// "Secretary of State for …", "Chancellor of the Exchequer", "Lord Chancellor", "Attorney General for England and Wales".
// So a ruling on a decision of the Home Secretary is a political case (C13); it is listed under a case article.
const POLITICAL_LINK = /^(?:(?:Deputy |Vice |First )?(?:President|Prime Minister|Premier|Chancellor|Ministers?|Ministry|Secretary|Senators?|Governor|Mayor|Speaker) (?:of|for)\b|(?:Shadow )?(?:Home|Foreign|Defence|Justice|Health|Education|Transport|Environment|Culture|Business|Energy|Northern Ireland|Scottish|Welsh|Work and Pensions|Housing) Secretary$|Lord Chancellor$|Attorney General (?:for|of)\b|Members? of (?:the )?[\w ]*?(?:Parliament|Congress|House of|Assembly|Senate|Legislat)|Cabinet of|Politics of|Political )|\bParty\b/;
const POLITICAL_WORDS = /\b(?:prime minister|first lady|senators?|lawmakers?|legislators?|congress(?:man|woman)|members? of parliament|politicians?|pro-democracy|dissidents?|political prisoners?|opposition (?:leader|figure|politician|lawmaker|party)|subversion|sedition|treason|national security law|coup|martial law|electoral fraud|election fraud|vote[- ]rigging|lèse-majesté)\b/i;
const POLITICAL_MP = /\bMPs?\b/; // an MP, in capitals only
// The charges (above). The private class, read narrowly; everything else is not private.
// KIN: the accused's own family member or partner, named as such ("his wife", "her stepdaughter", "a member of his
// family", "his 14-year-old stepdaughter", "his two children"); not someone else's ("a senator's wife", "his son's
// teacher"), nor a name before it ("Mayor A B, his wife": the mayor's), nor any other word between ("his business
// partner", "his coalition partner").
const KIN =String.raw`(?:wife|husband|spouse|partner|girlfriend|boyfriend|fianc(?:é|e)e?|ex-(?:wife|husband|partner|girlfriend|boyfriend)|children|child|sons?|daughters?|step(?:son|daughter|child|children|mother|father|brother|sister)s?|mother|father|parents|brothers?|sisters?|grand(?:son|daughter|child|children|mother|father)s?|nephews?|nieces?|family|relatives?|in-laws)\b(?!['’]s\b)`;
const OWN_KIN = String.raw`(?:the )?(?:(?:a|an|one|two|three|several) (?:members?|relatives?) of )?(?:his|her|their) (?:(?:own|estranged|\d+-year-old|two|three|four|five|infant|baby|young|teenage) )?${KIN}`;
// (f) and (c): the killing, assault, torture or abuse of one's own family member or partner.
const FAMILY_HARM = new RegExp(String.raw`\b(?:murder\w*|kill\w*|manslaughter|assault\w*|attack\w*|beat\w*|stabb\w*|shoot\w*|strangl\w*|tortur\w*|abus\w*|violence|rap(?:e|ed|ing)|harm\w*|poison\w*|mistreat\w*|ill-treat\w*)(?: (?:of|on|against|towards?|to|up))? ${OWN_KIN}`, 'gi');
// (a) a sexual offence; (b) an offence against children (abuse, indecent images, grooming); (c) domestic abuse;
// (d) drink-driving. "Abuse of a position of trust" is a charge against children, not an abuse of office.
const PRIVATE_OFFENCE = /\b(?:rap(?:e|es|ed|ing|ists?)|sexual(?:ly)? (?:abus\w*|assault\w*|offen[cs]es?|exploit\w*|misconduct|harass\w*|touching|activity|acts?|penetration|coercion|violence|crimes?)|sex (?:offen[cs]es?|crimes?|abuse|with (?:a )?(?:minor|child|girl|boy)s?)|indecen(?:t|cy)|molest\w*|incest\w*|voyeurism|paedophil\w*|pedophil\w*|child (?:abuse|sexual|sex|pornography|porn|cruelty|neglect|exploitation)|(?:abus\w*|mistreat\w*|ill-treat\w*|neglect\w*|cruelty to) (?:of |towards? )?(?:a |an |two |three |four |several |\d+ )?(?:[\w-]+ ){0,2}(?:child|children|minors?)|(?:victims|girls|boys) who were (?:children|minors|under ?age)|groom(?:ing|ed)|abuse of (?:a )?position of trust|corruption of (?:a )?minors?|domestic (?:abuse|violence|assault)|coercive (?:and controlling )?(?:control|behaviou?r)|intimate[- ]partner violence|drink[- ]driv\w*|drunk(?:en)?[- ]driv\w*|driving (?:under the influence|(?:while|whilst) (?:drunk|intoxicated|impaired|under the influence)|with excess alcohol|over the (?:legal )?(?:alcohol )?limit))\b/i;
// (e) the possession or use of drugs: never trafficking, smuggling or dealing, possession "with intent to supply" or
// "for trafficking", nor drugs moved in shipments ("taking cocaine shipments"): an item that names any of these is not
// on private charges only (a head of state tried for trafficking is tried for what was done with the office). Drug
// money is not a drug ("taking drug money to fund his campaign").
const DRUG = String.raw`(?:(?:illegal|illicit|controlled|prohibited) )?(?:drugs?|cocaine|crack(?: cocaine)?|heroin|cannabis|marijuana|narcotics?|methamphetamine|meth|ecstasy|MDMA|ketamine|amphetamines?|LSD|opium|hashish|(?:a )?controlled substances?)(?![- ](?:money|proceeds|funds|cash|profits?|revenues?)\b)`;
const DRUG_USE = new RegExp(String.raw`\b(?:(?:possession of|possessing|possessed|use of|taking|took|consumption of|consuming|consumed) (?:(?:a |an |\d[\d.,]* )?(?:small |large )?(?:quantit(?:y|ies)|amounts?|grams?|kilos?|kilograms?|bags?|packets?|doses?) of )?${DRUG}|(?:drugs?|narcotics|cocaine|heroin|cannabis)[- ](?:possession|use))\b`, 'i');
const DRUG_TRADE = new RegExp(String.raw`\b(?:traffick\w*|smuggl\w*|drugs?[- ]deal\w*|deal(?:ing|s)? (?:in )?${DRUG}|(?:drug )?dealers?|(?:intent|intending|conspir\w*) to (?:supply|distribute|sell|import|export|traffic)|for (?:the purpose of )?(?:trafficking|supply|sale|distribution|resale)|(?:supply|supplying|distribut\w*|import\w*|export\w*|sell\w*|sale of|production of|producing|manufactur\w*|cultivat\w*) (?:of )?(?:[\w-]+ ){0,2}${DRUG}|narco-\w+|narco(?:terror\w*|traffick\w*)|cartels?|shipments?|consignments?)\b`, 'i');
// The political and office-related charges: one anywhere in the item keeps the case listed, whatever else it names
// (said by whom, or of whom, does not matter). Torture counts, except the torture of one's own family (taken out first).
const POLITICAL_CHARGE = /\b(?:corrupt\w*(?! of (?:a )?minors?)|anti-corruption|brib\w*|graft|anti-graft|plunder\w*|embezzl\w*|misappropriat\w*|peculat\w*|kickbacks?|influence[- ]peddling|trading in influence|abus\w* (?:of )?(?:(?:his|her|their|the) )?(?:power|office|authority|official position|position(?! of trust)|public office)|misus\w* (?:of )?(?:public|state|government|official|his office|her office|office)|misconduct in (?:public )?office|malfeasance|dereliction of duty|nepotism|cronyism|conflicts? of interest|public (?:funds|money|monies|contracts?|procurement|purse|tenders?)|state (?:funds|money|assets|budget|coffers)|government (?:funds|money|contracts?)|fraud\w*|forg(?:e|ed|ery|eries|ing)|falsif\w*|false (?:claims|accounting|declarations?|expense\w*)|expenses? (?:claims?|fraud)|perjury|money[- ]laundering|launder\w*|political (?:funds|funding|financing)|party (?:funds|funding|financ\w*)|campaign financ\w*|illegal (?:campaign |political |party )?(?:funds|funding|donations|financing|contributions)|electoral (?:fraud|offen[cs]es?|crimes?|violations?|law)|election (?:fraud|offen[cs]es?|crimes?|rigging|interference|law)|vote[- ](?:rigging|buying|tampering)|ballot[- ](?:stuffing|tampering)|voter (?:fraud|intimidation)|treason\w*|sedit\w*|subversi\w*|insurrection\w*|rebellion|mutiny|coups?|putsch|overthrow\w*|martial law|separatism|secession\w*|obstruct\w* (?:of )?(?:justice|parliament|congress)|pervert\w* the course of justice|contempt of (?:parliament|congress|the (?:senate|house|national assembly|legislature))|impeach\w*|national security (?:law|offen[cs]es?|charges?)|espionage|(?:spying|spied|spy) for|(?:official|state) secrets|foreign (?:agents?|interference)|lèse-majesté|lese[- ]majest\w*|(?:narco-?)?terroris[mt]s?|assassinat\w*|crimes? against humanity|war crimes?|genocid\w*|massacres?|extrajudicial|death squads?|enforced disappearances?|human rights (?:abuses|violations)|tortur\w*|incit\w*|hate speech|riot\w*|unlawful assembly|politically motivated|political (?:prisoners?|persecution))\b/i;
// A private offence counts only where the item names it as a charge: the first charge after a verdict, a sentence, a
// trial or a charge ("convicts X of …", "finds X guilty of …", "sentences X to five years for …", "is charged with …",
// "the trial of X on … charges"), cut at the clause's end into its parts ("rape and fraud"; "all 18 charges, including
// one count of rape"). A private word elsewhere is not a charge: a policy's subject ("blocks cuts to domestic violence
// shelters"), what was said ("of defaming the president by accusing him of rape"), an office-related act about a
// private offence ("of covering up child sexual abuse"), or someone else's earlier conviction ("annuls a pardon of a
// man convicted of child sexual abuse": a participle with no "is" or "was" is not this item's verdict). A place, a
// title or a term before the charge is passed over ("convicts the mayor of Ruritania City of …", "jails X for six years
// for …").
// Only the item's own verdict, sentence, trial or charge is a cue, said as these pages say it, in the present: a verb
// ("convicts", "is sentenced") or "guilty". A noun ("the conviction of", "trials for", "his sentence for") and a past
// form ("who was convicted of") are not cues, and no cue is read inside a "who" clause: they are how an item names
// someone else's earlier case, as in a ruling on a president's pardon of a man who was convicted of rape, on a
// commutation, on the files of an old prosecution or on a policy for such trials, which are acts of office and stay
// listed (the last reader of 4 December 2026). A private trial said with a noun ("upholds the conviction of X for …")
// is read as the last commit read it: a kept private trial is the small fault, a dropped act of office the serious one.
const AUX = String.raw`(?:is|are)`;
// "sentences" is the verb ("a court sentences X to …"), not the plural noun ("commuting the sentences of 12 men").
const NOT_A_NOUN = String.raw`(?<!\b(?:the|his|her|their|its|these|those|both|all|of|prison|jail|life|death|suspended|reduced)\s)(?<!['’]s\s)`;
const CHARGE_CUE = new RegExp(String.raw`\b(?:(convicts|acquits|clears|${AUX} (?:convicted|acquitted|cleared))|(guilty)|${NOT_A_NOUN}sentences|jails|imprisons|tries|prosecutes|indicts|${AUX} (?:sentenced|jailed|imprisoned|tried|prosecuted|charged|indicted))\b`, 'gi');
const CHARGE_PREP = / (of|for|with|on|over|to) (?!(?:the )?[A-Z]|\d|(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty) (?:years?|months?|weeks?|days?)\b|life\b)/g;
const CHARGE_LEAD = String.raw`(?:(?:the|a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|all|several|multiple|numerous|repeated|historical|historic|non-recent|serious|aggravated|attempted|alleged|count|counts|charges?|offen[cs]es|crimes|of|for|including|possessing|possession|making|distributing|downloading|sharing) )*`;
const PRIVATE_CHARGE = new RegExp(String.raw`^\s*${CHARGE_LEAD}(?:${PRIVATE_OFFENCE.source}|${DRUG_USE.source}|${FAMILY_HARM.source})`, 'i');
// A relative clause: "who", "whom", "whose", "which", and "that" after a noun ("the decree that jails drug users for
// possession"). "that" after a ruling's own verb is not one ("rules that X is guilty of rape" is the item's verdict).
const IN_WHO_CLAUSE = /\b(?:who|whom|whose|which|(?<!\b(?:rules?|ruled|finds?|found|holds?|held|decides?|declares?|determines?|concludes?|orders?) )that)\b[^,;.|]*$/i;
// What makes a case on a private charge political all the same: who was harmed (an opponent, a journalist, a protester,
// a detainee), what the office was used for, or what the verdict does to an election (the final review of 4 December
// 2026: "convicts opposition leader X Y of drug possession, disqualifying him from the presidential election").
const POLITICAL_SETTING = /\b(?:opposition|dissidents?|journalists?|activists?|protesters?|detainees?|prisoners?|in (?:police )?custody|(?:his|her|their|public) office|(?:city|municipal|state|public) (?:funds|payroll|money)|elections?|candidacy|disqualif\w+)\b/i;
function namesPrivateCharge(t) {
  for (const m of t.matchAll(CHARGE_CUE)) {
    if (IN_WHO_CLAUSE.test(t.slice(0, m.index))) continue;
    const allowed = m[1] ? /^(?:of|for|on|over)$/ : m[2] ? /^(?:of|to)$/ : /^(?:for|on|over|with)$/;
    const clause = t.slice(m.index + m[0].length).split(/;|\||(?<!\b[A-Z])\.(?=\s|$)/)[0];
    const prep = [...clause.matchAll(CHARGE_PREP)].find(p => allowed.test(p[1]));
    if (prep && clause.slice(prep.index + prep[0].length).split(/,? (?:and|or|as well as|plus) |, /).some(c => PRIVATE_CHARGE.test(c))) return true;
  }
  return false;
}
/** A politician's trial on private charges only (the short private class, and nothing political): the case is not political (C13, 4 December 2026). */
export function privateCharges(text) {
  const t = String(text || '');
  if (!namesPrivateCharge(t)) return false;
  return !POLITICAL_CHARGE.test(t.replace(FAMILY_HARM, ' ')) && !DRUG_TRADE.test(t) && !POLITICAL_SETTING.test(t);
}
export function politicalCase(item) {
  const topics = item.topics || [];
  const links = [...topics.flatMap(x => x.links || []), ...item.links.map(l => l.target)].map(bare);
  const words = [item.text, ...topics.map(x => x.text)].join(' | ');
  if (privateCharges(words)) return false;
  if (links.some(x => POLITICAL_LINK.test(x))) return true;
  return POLITICAL_WORDS.test(words) || POLITICAL_MP.test(words);
}
export function courtLevel(name) {
  if (/\b(?:appeals?|appellate|cassation)\b/i.test(name)) return 'appeal court';
  if (/\b(?:district|magistrates?'?|magistrate's|crown|county|regional|criminal|military|state security|anti-terrorism|first instance|trial)\b/i.test(name)) return 'trial court';
  return 'lower court';
}
function lowerCourtRuling(item) {
  const t = item.text, topics = item.topics || [];
  const apex = [...t.matchAll(new RegExp(courtOf(item).source, 'g'))].map(m => [m.index, m.index + m[0].length]);
  for (const m of t.matchAll(LOWER_COURT)) {
    if (apex.some(([a, b]) => m.index >= a && m.index < b)) continue;
    // The court's name: back to the clause's start ("A district court in Nara", "The Seoul High Court").
    const before = t.slice(Math.max(0, m.index - 60), m.index), start = Math.max(before.lastIndexOf(','), before.lastIndexOf('.'), before.lastIndexOf(';')) + 1;
    const pre = before.slice(start);
    if (/\bformer [\w ]*$|\bimpeachment $|\b(?:in|to|before|with|against|from|of) (?:the |a |an )?[\w ]{0,20}$/i.test(pre)) continue;
    const after = t.slice(m.index + m[0].length);
    const r = LOWER_RULING.exec(after);
    if (!r || REPORTED.test(after.slice(0, r[0].length))) continue;
    const own = [...topics.flatMap(x => x.links || []), ...item.links.map(l => l.target)].map(bare).find(x => CASE_ARTICLE.test(x));
    if (!own) return null;
    if (!politicalCase(item)) return null;
    const name = (pre + m[0] + (/^ (?:of|in|for) [A-Z][^,.;]{0,40}/.exec(after)?.[0] || '')).trim();
    return { type: 'court', score: 2, at: m.index, end: m.index + m[0].length + r[0].length, level: courtLevel(name), article: own };
  }
  return null;
}

const SANCTION_ACT = /\b(?:impos\w*|issu\w*|announc\w*|approv\w*|adopt\w*|lift\w*|remov\w*|extend\w*|expand\w*|levi\w*|introduc\w*|reimpos\w*|agree\w*|sign\w*|pass\w*|renew\w*|unveil\w*)\b[^.;]{0,70}\bsanctions?\b|\bpackage of sanctions\b|\bsanctions package\b|\bsanctions (?:on|against|targeting|upon)\b|\b(?:sanctions|sanctioned) (?:\d+|two|three|four|five|six|seven|eight|nine|ten|several|dozens|[A-Z])|\beconomic war against\b/;
const SANCTION_NOT = /\bsanctioned (?:tanker|vessel|ship|oligarch|cargo|entity|entities|firm|company|bank|individual|Russian|Iranian)\b|\bahead of (?:new )?(?:U\.S\. |US |EU )?sanctions\b|\bsanctions (?:a|an|the) (?:constitutional|law|bill|amendment|decree|reform)\b|\b(?:risk|threat|fear|evad\w*|evasion|circumvent\w*|violat\w*|breach\w*|citing|compliance with|compl(?:y|ies|ying) with)\b[^.;]{0,40}\bsanctions\b|\bsporting sanctions\b|\bdespite (?:the )?sanctions\b|\bwaiver\b|\b(?:demand|call|ask|seek|want|push|press|urg|condition)\w*\b[^.;]{0,30}\b(?:lift|remov|eas)\w*\b[^.;]{0,30}\bsanctions\b|\bcalling (?:on|for)\b[^.;]{0,60}\bsanction|\b(?:in retaliation (?:to|for)|in response to)\b[^.;]{0,40}\bsanctions\b|\bwould (?:have )?\w+\b[^.;]{0,60}\bsanctions\b/i;

const PROTEST_STORY = /\b(?:protests?|strikes?|demonstrations?|riots?|unrest|uprising|revolution|march(?:es)?|blockades?|walkouts?|movement|rall(?:y|ies))\b/i;
const NOT_PROTEST = /\b(?:air ?strikes?|drone strikes?|missile strikes?|military strikes?|naval strikes?|strike group|hunger strike|strikes? (?:on|against|in|at)|Iranian strikes|Israeli strikes|U\.S\. strikes|blockade of (?:the )?(?:Gaza|Iran)|naval blockade|quota reform movement)\b/i;
const PROTEST_ACT = /\b(?:protest(?:s|ers|ed|ing)?|demonstrat\w+|march(?:es|ed|ing)?|rall(?:y|ies|ied)|(?:general|national|nationwide|labour|labor|public[- ]sector|teachers'?|doctors'?|workers'?|warning|\d+-hour) strikes?|(?:go|goes|went) on strike|strike action|walkouts?|riot(?:s|ing)?|blockades?)\b/;
const BIG = /\b(?:tens of thousands|hundreds of thousands|thousands of|millions of|nationwide|across the country|national strike|general strike|mass (?:protests?|demonstrations?|rall(?:y|ies))|largest)\b/i;

const CEASEFIRE = /\b(?:agree(?:s|d)? (?:to|on|upon) (?:a |an |the )?(?:[\w-]+ ){0,2}(?:ceasefire|cease-fire|truce|armistice|peace (?:deal|agreement|plan|framework|accord))|announces? (?:a |an |the )?(?:[\w-]+ ){0,2}(?:ceasefire|truce)|declares? (?:a |an )?(?:[\w-]+ ){0,2}(?:ceasefire|truce)|(?:ceasefire|cease-fire|truce|armistice) (?:takes|took|goes|comes|came) into (?:force|effect)|(?:ceasefire|truce) (?:begins|starts)|sign(?:s|ed)? (?:a |an |the )?(?:[\w-]+ ){0,3}(?:peace|ceasefire|truce|armistice) (?:deal|agreement|accord|treaty|declaration|memorandum|framework)|extends? (?:the |their )?(?:[\w-]+ )?(?:ceasefire|truce)|(?:ceasefire|truce) (?:is|has been) extended|(?:ceasefire|truce) (?:collapses|ends|expires|breaks down)|(?:peace|ceasefire) (?:talks|negotiations) (?:begin|open|start|resume|conclude|end|collapse|break down)|(?:first|second|third|fourth|fifth|new|next|another) round of (?:peace |ceasefire |direct )?(?:talks|negotiations)|holds? (?:direct |indirect |the first )?(?:peace|ceasefire) (?:talks|negotiations)|peace (?:summit|conference) (?:is held|opens|begins)|accept(?:s|ed)? (?:a |an |the )?(?:[\w-]+ ){0,3}(?:ceasefire|truce))\b/i;
const NOT_YET = /\b(?:amid(?:st)?|ahead of|before|prior to|potential|possible|planned|proposed|expected|unconfirmed|prepare for|preparation for)\b[^.;]{0,25}$/i;
// An earlier deal named in passing, not a new one: a relative clause ("former FARC commanders who signed the 2016 peace
// deal") or an earlier year before the deal ("the 2016 peace deal" in 2026's news). Indepaz's report of killings in
// Colombia, 15 November 2026, was typed a ceasefire by that clause (ChatGPT's page reviews, front-pages-15). A deal named
// by the news item's own year ("sign the 2026 peace treaty") is a new one; with no date, any year is an earlier one.
const EARLIER_DEAL = (t, h, date) => /\b(?:who|that|which)\s+(?:had\s+)?$/i.test(t.slice(Math.max(0, h.at - 20), h.at))
  || (m => !!m && +m[1] < (+String(date || '').slice(0, 4) || Infinity))(/\b((?:1[89]|20)\d{2})\s+(?:peace|ceasefire|cease-fire|truce|armistice)\b/i.exec(t.slice(h.at, h.end)));

const PARTY = /\b(?:is|are) (?:re-?)?elected (?:as )?(?:the )?(?:new )?(?:leader|chair(?:man|woman|person)?|president|secretary[- ]general|head|presidential candidate|candidate) (?:of|for) (?:the )?[^.;]{0,80}\b(?:Party|Union|Alliance|Front|Movement|Rally|League|Democrats|Republicans|Labour|Conservatives|Greens|Socialists|primary)\b|\bleadership (?:election|contest|race|spill|vote|ballot)\b|\bparty (?:congress|conference|convention|primary|primaries)\b|\bnational (?:party )?(?:convention|conference)\b|\bNational Congress of the [^.;]{0,40}Party\b|\bholds? (?:the |its |a )?[^.;]{0,50}\b(?:party )?(?:congress|convention|party conference)\b|\bwins? (?:the |a )?[^.;]{0,40}\b(?:primary|primaries|leadership (?:election|contest|race|ballot|vote))\b|\b(?:confidence vote|vote of confidence) (?:on|in) (?:his|her|their) leadership\b/i;
const PARTY_STORY = /\b(?:leadership (?:election|contest|spill|race)|Congress of the [^,]*Party|party congress|National Convention|party conference|primary|primaries)\b/i;

const INAUGURATION = /\b(?:(?:is|are) (?:formally |officially )?sworn in|sworn in as|takes? the (?:presidential |constitutional )?oath|(?:is|are) (?:re-?)?inaugurated|inaugurated as|takes? office|assumes? office|swearing-in (?:ceremony|of))\b/i;
const INAUG_SUBJECT = /\b(?:president|prime minister|premier|chancellor|king|queen|monarch|emperor|governor|captains? regent|cabinet|ministers|government|members|parliament|assembly|congress|senate|knesset|speaker|first minister|head of state|pope|sultan|emir|taoiseach|vice president|term)\b/i;
const FUTURE = /\b(?:will|to|scheduled to|expected to|due to|set to|is to|are to)\s+(?:be\s+)?$/i;

const SUMMIT_ACT = /\bsummit (?:is|was) held|\bsummit (?:opens|begins|starts|concludes|ends|closes)\b|\b(?:hosts?|holds?|convenes?|attends?|gathers? for|meets? (?:at|for)) (?:the |a |an )?[^.;]{0,60}\bsummit\b|\bat the [^.;]{0,60}\bsummit\b|\bsummit (?:in|at|between|of) /i;
const VISIT = /\b(?:state visit|official visit|begins (?:a |an |his |her |the )?(?:[\w-]+ ){0,2}visit|arrives? in [A-Z][^,.;]{0,40} for (?:a |an )?(?:[\w-]+ ){0,2}(?:visit|summit)|(?:pays|makes) (?:a |an |his |her )?(?:[\w-]+ ){0,2}visit to)\b/i;
const SUMMIT_STORY = /\b(?:summit|state visit|official visit|visit by|visit to|visits? of|Conference of the Parties|Climate Change Conference|COP\d+|G7|G20|BRICS|APEC|ASEAN|European Council|General Assembly|Heads of Government Meeting)\b/;

const REFERENDUM = /\b(?:referend(?:um|ums|a)|plebiscite|ballot (?:initiative|measure)|popular initiative|recall vote)\b/i;
const REF_ACT = /\b(?:(?:voters?|residents|electorate|citizens)\b[^.;]{0,30}\b(?:approve|reject|vote|back|endorse|go to the polls|backed|rejected|approved)|(?:is|are) held|votes? (?:on|in favour|in favor|against|to)|(?:referendum|initiative|measure|proposal|amendment)s? (?:passes|fails|(?:is|are) (?:approved|rejected|passed|defeated))|results? (?:show|indicate)|turnout|voting (?:takes place|begins))\b/i;

const RESIGN = /\b(?:resigns|resign from|announces (?:his|her|their) (?:intention to resign|resignation)|steps down|tenders? (?:his|her|their) resignation|submits (?:his|her|their) resignation|hands in (?:his|her|their) resignation|quits as)\b/i;
const RESIGN_NOT = /\b(?:demand\w*|call\w*|urg\w*|pressur\w*|ultimatum|asks?|push\w*)\b[^.;]{0,70}\bresign|\bno intention of resigning\b|\bwill not resign\b|\brefus\w+ to resign\b|\brules? out resigning\b|\bdeni\w+ [^.;]{0,30}resign|\b(?:who|which) (?:had )?resigned\b|\b(?:after|following) the resignation of\b|\bresignation of [^.;]{0,60} (?:was|is) (?:demanded|sought)\b|\bthreatens? to resign\b/i;

const VOTE_CONF = /\b(?:no[- ]confidence|confidence (?:vote|motion)|vote of (?:no )?confidence|motion of (?:no )?confidence|censure motion|motion of censure)\b/i;
const VOTE_WIN = /\b(?:passes|pass|wins|survives|loses|fails|(?:is|are) ousted|ousts|approves|rejects|defeats|votes? (?:\d+[–-]\d+ )?(?:to|for|against|in favour)|(?:is|are) (?:defeated|approved|rejected|passed)|collapses|falls)\b/i;
const VOTE_STEP = /\b(?:holds|tables|files|debates|submits|introduces|schedules)\b/i;
const IMPEACH = /\b(?:(?:is|are) impeached|impeaches|votes? to impeach|impeachment (?:trial|vote|motion|proceedings|inquiry|process|hearings?) (?:begins|opens|starts|ends|concludes|resumes)|(?:approves|passes|rejects|files|introduces) (?:the |an |articles of )?impeachment|articles of impeachment|(?:acquits|convicts|removes) [^.;]{0,60}impeach|impeachment (?:trial|court)[^.;]{0,40}\b(?:acquits|convicts|removes|votes))\b/i;
const BUDGET = /\b(?:passes|approves|adopts|enacts|rejects|votes? (?:on|for|against|down)|fails to pass|(?:is|are) (?:passed|approved|adopted|rejected))\b[^.;]{0,60}\bbudget\b|\bbudget (?:is|was) (?:passed|approved|adopted|rejected|voted down)\b/i;
const LEGISLATURE = /\b(?:parliament|assembly|congress|senate|house|chamber|diet|councillors|lawmakers|legislat\w+|deputies|MPs|Bundestag|Knesset|Duma|Sejm|Rada|Riksdag|Storting|Folketing|Cortes|Dáil|Majlis|Lok Sabha|Saeima|Seimas|Riigikogu|Sabor|Skupština|Verkhovna)\b/i;

/**
 * Which calendar type a news item is, if any: { type, score, at, end, story }.
 * `at`/`end` mark the words that decided it (for the headline); `story` = the heading that names the event better
 * than the sentence does (a protest wave, a summit, a leadership election, a referendum); `score` ranks one story's items.
 */
export function classify(item) {
  const t = item.text, topics = item.topics || [];
  if (/^(?:sports|arts and culture|science and technology|disasters and accidents)$/i.test(item.category)) return null;
  const storyMatching = re => [...topics].reverse().find(x => re.test(x.text) && !NOT_PROTEST.test(x.text));
  let h;

  // Inaugurations & swearing-in
  if (inCats(item, 'politics') && (h = hit(INAUGURATION, t)) && !FUTURE.test(t.slice(Math.max(0, h.at - 30), h.at)) && INAUG_SUBJECT.test(t)
    && !/\binaugurates? (?:a|an|the|its) (?!new (?:government|president|parliament))/i.test(t))
    return { type: 'inauguration', score: 2, ...h };

  // Resignations ("resigns as party leader" is a resignation, not a party contest)
  if ((h = hit(RESIGN, t)) && !RESIGN_NOT.test(t) && OFFICE.test(t) && !/\b(?:coach|FIFA|UEFA|football|club|jury)\b/i.test(t)
    && (!reportedBefore(t, h.at) || /announces/i.test(t.slice(h.at, h.end))))
    return { type: 'resignation', score: /\b(?:prime minister|president|premier|chancellor|government|cabinet)\b/i.test(t) ? 3 : 2, ...h };

  // Referendums (before sanctions: "voters reject an initiative … that would have barred sanctions")
  const refStory = storyMatching(/referend|plebiscite/i);
  if (inCats(item, 'politics') && (REFERENDUM.test(t) || refStory) && (h = hit(REF_ACT, t))
    && !/\b(?:will hold|to hold|plans? to hold|calls? for|proposes?|announces? (?:a|plans))\b[^.;]{0,30}\breferend/i.test(t))
    return { type: 'referendum', score: 3, at: 0, end: 0, story: refStory }; // the first sentence says what was voted on

  // Party leadership contests & congresses
  const partyStory = storyMatching(PARTY_STORY);
  if (inCats(item, 'politics') && ((h = hit(PARTY, t)) || (partyStory && (h = hit(/\b(?:elected|wins|won|vote|ballot|congress|convention|conference|candidate)\b/i, t))))
    && !/\bprimary (?:school|airport|care|source)/i.test(t) && !/\bNational Congress\b(?! of the)/.test(t.slice(h.at, h.end)))
    return { type: 'party', score: 2, ...h, story: partyStory };

  // Parliamentary votes: confidence, impeachment, budget
  if (inCats(item, 'politics', 'business', 'law')) {
    if ((h = hit(VOTE_CONF, t)) && (VOTE_WIN.test(t) || VOTE_STEP.test(t)) && !/\b(?:was|were|had been) (?:ousted|defeated)\b|\blost (?:a|the) (?:no[- ])?confidence|\bbacked a no[- ]confidence\b/i.test(t)) {
      if (/\bwithin the [^.;]{0,40}(?:party|caucus)|\bon (?:his|her) leadership\b|\bparty room\b/i.test(t)) return { type: 'party', score: 2, ...h };
      return { type: 'vote', score: VOTE_WIN.test(t) ? 4 : 2, ...h };
    }
    if ((h = hit(IMPEACH, t))) return { type: 'vote', score: /\b(?:is|are) impeached|impeaches|convicts|removes|acquits/i.test(t) ? 4 : 2, ...h };
    if ((h = hit(BUDGET, t)) && LEGISLATURE.test(t)) return { type: 'vote', score: 3, ...h };
  }

  // Court rulings: constitutional and supreme courts, the ICJ, the ICC, the ECHR and the CJEU
  if (inCats(item, 'law', 'politics', 'relations', 'conflict', 'health', 'business')) {
    for (const m of t.matchAll(new RegExp(courtOf(item).source, 'g'))) {
      const pre = t.slice(Math.max(0, m.index - 30), m.index);
      if (/\bformer [\w ]*$|\b(?:urges?|asks?|calls? on|petitions?|appeals? to|requests?|before|to|with|against) (?:the )?$/i.test(pre)) continue;
      if (US_STATE.test(pre.slice(-22)) || US_STATE.test(m[0].replace(/^.*? of /, ''))) continue;
      const after = t.slice(m.index + m[0].length, m.index + m[0].length + 90);
      const r = RULING.exec(after);
      if (!r || /\b(?:justice|judge|nominee|nomination|president|building)s?\b/i.test(after.slice(0, Math.min(r.index, 14))) && !/^[^.;]{0,40}\b(?:suspends|orders|rules|blocks)\b/.test(after)) continue;
      if (REPORTED.test(after.slice(0, r.index)) || /\b(?:withdraw|leave|member states|files? a (?:complaint|lawsuit))\b/i.test(t.slice(0, m.index + m[0].length + 60))) continue;
      return { type: 'court', score: /International (?:Court|Criminal)|ICJ|ICC/.test(m[0]) ? 3 : 2, at: m.index, end: m.index + m[0].length + r.index + r[0].length };
    }
    // A lower court, in a political case with its own article (above).
    if ((h = lowerCourtRuling(item))) return h;
  }

  // The sentence's main clause: sanctions, summits and visits must be what the item is about, not a side remark.
  const main = mainClause(t);

  // Sanctions
  if (inCats(item, 'relations', 'business', 'conflict', 'politics', 'law') && /\bsanction|\beconomic war\b/i.test(main) && (h = hit(SANCTION_ACT, main)) && !SANCTION_NOT.test(t)
    && !/\b(?:says|said|warns|threatens|reports|reportedly|claims|considers|plans|proposes|calls for|urges)\b/i.test(main.slice(0, h.at))
    // A sentence or charge whose offence is sanctions is a court story, not sanctions ("sentences … for conspiring
    // with foreign entities to impose sanctions": Joshua Wong, 5 Nov 2026; ChatGPT's review, ledger RV-05).
    && !/\b(?:sentenc\w*|convict\w*|jail\w*|imprison\w*|charg\w*|indict\w*|prosecut\w*|arrest\w*|accus\w*|conspir\w*)\b/i.test(main.slice(0, h.at)))
    return { type: 'sanctions', score: /\bpackage\b|European Union|Council of the European Union/i.test(t) ? 3 : 2, ...h };

  // Ceasefires & peace talks
  if (inCats(item, 'conflict', 'relations', 'politics') && (h = hit(CEASEFIRE, t)) && !reportedBefore(t, h.at) && !NOT_YET.test(t.slice(Math.max(0, h.at - 40), h.at)) && !EARLIER_DEAL(t, h, item.date)
    && !/\b(?:will be held|will take place|will resume|is scheduled|are scheduled)\b/i.test(t.slice(h.at, h.end + 60))
    && !/\bviolat\w+\b[^.;]{0,30}\b(?:ceasefire|truce)\b|\b(?:ceasefire|truce) violations?\b/i.test(t.slice(0, h.at)))
    return { type: 'ceasefire', score: /\b(?:agree|sign|into (?:force|effect)|declares?|accept)/i.test(t.slice(h.at, h.end)) ? 3 : 2, ...h };

  // Summits & state visits
  if (inCats(item, 'relations', 'politics', 'health', 'business')) {
    // A summit or visit article as the story ("52nd G7 summit", "2026 state visit by …"), not a "… relations" heading.
    const story = [...topics].reverse().find(x => !/^List of/i.test(x.text) && /summit|state visit|official visit|visit by|visit to|visits of|Conference of the Parties|Climate Change Conference|COP\d|Heads of Government Meeting|general debate/i.test(x.text));
    h = (/\bsummit\b/i.test(main) && !/\bsummit of (?:Mount|Everest|K2|the mountain)/i.test(main) && hit(SUMMIT_ACT, main)) || hit(VISIT, main);
    if (!h && story && /\b(?:summit|visit|leaders|heads of state|heads of government|general debate)\b/i.test(t)) h = hit(/\b(?:summit|visit|leaders|heads of state|heads of government|general debate)\b/i, t);
    if (h && !reportedBefore(main, h.at) && !/\bon the sidelines\b|\b(?:foreign|defen[cs]e) ministers?\b[^.;]{0,40}\b(?:meet|hold talks)|\benvoys?\b/i.test(main))
      return { type: 'summit', score: /\bsummit (?:is|was) held|state visit/i.test(t) ? 3 : 2, ...h, story: story || null };
  }

  // Protests & strikes: major national ones, or a protest wave notable enough to have its own article
  if (inCats(item, 'politics', 'law', 'business', 'relations', 'health')) {
    const story = topics.find(x => PROTEST_STORY.test(x.text) && !NOT_PROTEST.test(x.text));
    const act = hit(PROTEST_ACT, main);
    const big = BIG.test(t) && act && !NOT_PROTEST.test(main);
    if (story && act && !NOT_PROTEST.test(main)) return { type: 'protest', score: big ? 3 : 1, ...act, story };
    if (big) return { type: 'protest', score: 3, ...act };
  }
  return null;
}

// The link that names the event itself or its subject ("Evika Siliņa", "Louisiana v. Callais"), not a country.
const INSTITUTION = /\b(?:minister|president|parliament|assembly|congress|senate|party|court|government|council|union|ministry|army|forces|police|office|department|agency|commission|committee|elections?|bank|organi[sz]ation|movement|front|league|alliance|corps|guard|service|navy|air force|house|chamber|cabinet|state|province|region|city|district|county|relations|war|crisis|conflict|treaty|nato|united nations|european|labour|labor|tories|conservatives?|liberals?|democrats?|republicans?|socialists?|greens?|nationalists?|communists?|execution|sentence|pardon|warrant|euro|dollar)\b/i;
const wiki = t => t ? `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}` : null;
function subjectLink(item, type, at) {
  const links = item.links.filter(l => (!isCountryName(l.target) && !/,/.test(l.target) && !/\((?:country|state|city|region|province)\)$/.test(l.target)) || / v\. /.test(l.target));
  const story = item.topics.at(-1)?.links?.[0];
  const before = l => { const i = item.text.indexOf(l.label); return i >= 0 && i <= at; };
  // A person: two to six capitalised words, not a place or an institution, named before the key words.
  const person = l => before(l) && !INSTITUTION.test(l.target) && !countryOfLink(l.target) && /^[A-ZÀ-Ž]/.test(l.target)
    && l.target.replace(/ \(.*\)$/, '').split(' ').length >= 2 && l.target.split(' ').length <= 6;
  if (type === 'court') return links.find(l => / v\. |\bcase\b/i.test(l.target))?.target || story || links.find(l => COURT.test(l.target))?.target || links[0]?.target;
  if (type === 'resignation' || type === 'inauguration') return links.find(person)?.target || story || links[0]?.target;
  if (type === 'party') return story || links.find(person)?.target || links[0]?.target;
  if (type === 'vote') return story || links.find(l => LEGISLATURE.test(l.target))?.target || links.find(l => /budget|motion|impeachment|confidence/i.test(l.target))?.target || links[0]?.target;
  return story || links.find(l => !INSTITUTION.test(l.target))?.target || links[0]?.target;
}

// How far apart two items of the same story must be to both count, per type (days).
const SPACING = { protest: 10, ceasefire: 5, summit: 4, party: 3, referendum: 3, vote: 1, inauguration: 1, court: 1, sanctions: 1, resignation: 1 };
const STORY_RE = { protest: PROTEST_STORY, summit: /summit|visit|Conference|COP\d|G7|G20|BRICS|APEC|ASEAN|European Council|Heads of Government/i, party: PARTY_STORY, referendum: /referend|plebiscite/i };

/** Typed events from parsed items, with ongoing stories thinned to their main moments. */
export function eventsFromItems(items) {
  const cands = [];
  for (const item of items) {
    const c = classify(item);
    if (!c) continue;
    const t = item.text;
    // The story's own article names the event best ("2026 Bolivian protests"); otherwise the sentence's headline.
    const storyTarget = c.story ? (c.story.links.find(l => STORY_RE[c.type]?.test(l)) || c.story.links[0]) : null;
    const title = storyTarget || headline(t, c.at, c.end);
    // Country: for sanctions the target; after "announces that …" the subject of the news, not the announcer.
    const after = /\b(?:announces?|confirms?|says|reports?|declares?) that (.+)$/i.exec(t)?.[1];
    const target = c.type === 'sanctions' ? (/\bsanction\w*\s+(?:on|against|targeting|upon)\s+(.+)$/i.exec(t)?.[1] || /\b(?:on|against|targeting|upon)\s+(.+)$/i.exec(t.slice(c.at))?.[1]) : null;
    // A summit's or referendum's own article names its host ("2026 Ankara NATO summit", "2026 Alberta … referendum").
    const named = (c.type === 'summit' || c.type === 'referendum') && storyTarget ? storyTarget : null;
    const country = countryOf({ links: item.links.map(l => l.target), text: t, topics: item.topics.map(x => x.text), prefer: target || named || after || null }) || 'International';
    const ref = item.refs.find(r => !/wikipedia\.org/.test(r.url));
    const storyKey = c.story ? c.story.text : (item.topics.at(-1)?.text || '');
    cands.push({
      date: item.date, country, title, type: c.type, status: 'declared',
      source: wiki(storyTarget || c.article || subjectLink(item, c.type, c.at)),
      // A lower court's ruling carries its level ("appeal court", "trial court", "lower court"); an apex court's none.
      level: c.level,
      summary: t, ref: ref?.url, refName: ref?.outlet || undefined,
      score: c.score, key: `${c.type}|${storyKey ? 'story:' + storyKey : 'item:' + country + ':' + title.slice(0, 60)}`,
    });
  }
  // Within one story, keep the best item in each spacing window (on the same day, the higher score wins).
  cands.sort((a, b) => a.date.localeCompare(b.date) || b.score - a.score);
  const lastKept = new Map(), out = [];
  for (const e of cands) {
    const k = lastKept.get(e.key);
    if (k && (Date.parse(e.date) - Date.parse(k.date)) / 864e5 < SPACING[e.type]) continue;
    out.push(e); lastKept.set(e.key, e);
  }
  return out.map(({ score, key, ...e }) => Object.fromEntries(Object.entries(e).filter(([, v]) => v != null && v !== '')));
}

/** Fetch the day pages from `from` to `to` (inclusive), 50 per request. Returns Map(date → wikitext). */
export async function fetchDays(from, to) {
  const days = [];
  for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const out = new Map();
  for (let i = 0; i < days.length; i += 50) {
    const batch = days.slice(i, i + 50);
    const url = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.map(pageTitle).join('|'), format: 'json', formatversion: '2' });
    let pages = null;
    for (let attempt = 0; attempt < 4 && !pages; attempt++) {
      try {
        const res = await fetch(url, { headers: UA });
        // A 200 carrying an API error (no pages) is retried like any failure, never read as fifty empty days.
        if (res.ok) { const body = await res.json(); if (Array.isArray(body?.query?.pages)) pages = body.query.pages; }
      } catch {}
      if (!pages) await new Promise(r => setTimeout(r, 3000 * (attempt + 1)));
    }
    if (!pages) throw new Error(`Current events: could not fetch ${batch[0]}…${batch.at(-1)}`);
    const byTitle = new Map(pages.map(p => [p.title, p.revisions?.[0]?.slots?.main?.content || '']));
    for (const d of batch) out.set(d, byTitle.get(pageTitle(d)) || '');
  }
  return out;
}

export async function currentEvents(from, to) {
  const days = await fetchDays(from, to);
  const items = [...days].flatMap(([d, text]) => parseDay(d, text));
  // The calendar's corrections (corrections.mjs), keyed by day and source; one whose item is gone is reported.
  const { events, unused } = applyCorrections(eventsFromItems(items), items);
  for (const c of unused) if (c.date >= from && c.date <= to) console.log(`::warning title=Calendar::the correction for ${c.date} ${c.source} found no Current events item`);
  return { events, days: [...days.values()].filter(Boolean).length, items: items.length };
}
