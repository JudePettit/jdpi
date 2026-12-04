// Political Calendar (Realtime and Historical): the pipeline's news classifier and Wikipedia parsers, the elections
// outlook and the build's guard, the built data (read from this checkout), and the page (event types, month jump, year
// view, country highlighting) running against JDPI_URL.
//   node --test tests/calendar.test.mjs                                   (page tests against https://jdpi.pages.dev)
//   JDPI_URL=http://localhost:8787 node --test tests/calendar.test.mjs    (page tests against a local server)
//   PRP_PAGES=0 node --test tests/calendar.test.mjs                       (no page tests: the daily workflow's check)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { pageTest, launch } from './tools/pages.mjs';
import { classify, headline, parseDay, eventsFromItems, courtLevel, politicalCase, privateCharges } from '../calendar/scripts/current-events.mjs';
import { countryOf, countryInText, normaliseCountry } from '../calendar/scripts/countries.mjs';
import { parseDate, eventsFromList, referendumsFromCalendar, ballotsFromCalendar, infoboxDates, preferOwnDates, ownArticle } from '../calendar/scripts/wiki-lists.mjs';
import { atlasElections, mergeBallots, resolveExpected } from '../calendar/scripts/outlook.mjs';
import { lostTypes, lostCounts, lostEvents } from '../calendar/scripts/guard.mjs';
import { applyCorrections, CORRECTIONS } from '../calendar/scripts/corrections.mjs';
import { staleTitles, roundLead, pickSummary, keepLead, shorten, sentenceEnds, cutAtAbbreviation, samePath, REFRESH_DAYS } from '../calendar/scripts/enrich-summaries.mjs';

const BASE = (process.env.JDPI_URL || 'https://jdpi.pages.dev').replace(/\/$/, '');
const TYPES = ['election', 'referendum', 'party', 'leader', 'inauguration', 'resignation', 'coup', 'conflict', 'ceasefire', 'assassination', 'crisis', 'protest', 'treaty', 'summit', 'sanctions', 'vote', 'court'];
const NEW_TYPES = ['referendum', 'summit', 'vote', 'court', 'resignation', 'protest', 'ceasefire', 'sanctions', 'party', 'inauguration'];
const DATA = ['1980s', '1990s', '2000s', '2010s', '2020s'].map(d => JSON.parse(readFileSync(new URL(`../calendar/data/${d}.json`, import.meta.url), 'utf8')));
const ALL = DATA.flatMap(d => d.events);
const GENERATED = DATA.map(d => d.generated).sort().at(-1).slice(0, 10);
const shiftMonths = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };

// A Current events item as parseDay() returns it.
const item = (text, category = 'Politics and elections', topics = [], links = []) =>
  ({ date: '2026-05-14', category, topics: topics.map(t => ({ text: t, links: [t] })), text, links: links.map(t => ({ target: t, label: t })), refs: [] });
const typeOf = (...a) => classify(item(...a))?.type ?? null;

test('news classifier: each new type, and the near-misses it must not take', () => {
  assert.equal(typeOf('Latvian prime minister Evika Siliņa resigns one day after losing her majority in the Saeima.'), 'resignation');
  assert.equal(typeOf('Thousands of people march through Madrid, Spain, demanding the resignation of prime minister Pedro Sánchez.'), 'protest');
  assert.equal(typeOf('The Parliament of Romania votes 281–4 to pass a motion of no confidence against prime minister Ilie Bolojan.'), 'vote');
  assert.equal(typeOf('Philippine vice president Sara Duterte is impeached by the House of Representatives for the second time.'), 'vote');
  assert.equal(typeOf('The parliament of South Korea approves a supplementary budget worth ₩26.2 trillion.', 'Business and economy'), 'vote');
  assert.equal(typeOf('The Supreme Court of the United States rules 6–3 that the executive order violates the 14th Amendment.', 'Law and crime'), 'court');
  assert.equal(typeOf('The International Criminal Court unseals arrest warrants for two Taliban ministers.', 'Law and crime'), 'court');
  assert.notEqual(typeOf('The South Carolina Supreme Court overturns the sentence of Alex Murdaugh.', 'Law and crime'), 'court');
  assert.equal(typeOf('Former Supreme Court justice Louise Arbour is sworn in as the 31st Governor General of Canada.'), 'inauguration');
  assert.equal(typeOf('Laura Fernández Delgado is sworn in as president of Costa Rica, succeeding Rodrigo Chaves Robles.'), 'inauguration');
  assert.equal(typeOf('The president-elect will take office on 19 August.'), null);
  assert.equal(typeOf('Lebanon inaugurates its second international airport.', 'Business and economy'), null);
  assert.equal(typeOf('Bolivian police clash with protesting miners in La Paz.', 'Politics and elections', ['2026 Bolivian protests']), 'protest');
  assert.equal(typeOf('Iranian missiles strike Doha.', 'Politics and elections', ['2026 Iranian strikes on Qatar']), null);
  assert.equal(typeOf('U.S. president Donald Trump announces that Israel and Lebanon have agreed to a 10-day ceasefire.', 'Armed conflicts and attacks'), 'ceasefire');
  assert.equal(typeOf('Several universities in Islamabad will shift to online classes amidst a potential second round of talks between Iran and the U.S.', 'Armed conflicts and attacks'), null);
  assert.equal(typeOf('The Council of the European Union approves the 22nd package of sanctions against Russia.', 'International relations'), 'sanctions');
  assert.equal(typeOf('Hotel operator Archipelago International ends management agreements for six hotels in Cuba, citing compliance with United States sanctions.', 'Business and economy'), null);
  assert.notEqual(typeOf('Mexican president Claudia Sheinbaum sanctions a constitutional amendment on dual citizenship.', 'Law and crime'), 'sanctions');
  // A sentence whose offence is sanctions is not a sanctions event (ChatGPT's review, ledger RV-05).
  assert.notEqual(typeOf('The Hong Kong High Court sentences pro-democracy activist Joshua Wong to an additional 10 years in prison under the national security law for conspiring with foreign entities to impose sanctions against China and Hong Kong.', 'Law and crime'), 'sanctions');
  assert.equal(typeOf('The United States imposes sanctions on three Hong Kong officials.', 'International relations'), 'sanctions');
  assert.equal(typeOf('Former South Korean prime minister Kim Min-seok is elected as the new leader of the Democratic Party.'), 'party');
  assert.notEqual(typeOf('The Brazilian National Congress overrides a veto by president Luiz Inácio Lula da Silva.'), 'party');
  assert.equal(typeOf('The 8th European Political Community Summit is held in Yerevan, Armenia.', 'International relations'), 'summit');
  assert.equal(typeOf('Nepalese Sherpa Kami Rita reaches the summit of Mount Everest for a 32nd time.', 'Sports'), null);
  assert.equal(typeOf('Two giant pandas arrive at Zoo Atlanta as part of an agreement signed during Xi Jinping\'s state visit to the United States.', 'International relations', ['Panda diplomacy']), null);
  assert.equal(typeOf('Swiss voters reject an initiative that proposed a stricter form of Swiss neutrality.', 'Politics and elections', ['2026 Swiss referendums']), 'referendum');
  assert.notEqual(typeOf('A Canadian judge rules that Elections Alberta improperly approved a petition seeking a referendum on independence.'), 'referendum');
});

test('news headlines keep the main clause; countries come from links, demonyms and places', () => {
  const t = 'In Australia, Victorian premier Jacinta Allan resigns, triggering a leadership spill.';
  assert.equal(headline(t, t.indexOf('resigns'), t.indexOf('resigns') + 7), 'Victorian premier Jacinta Allan resigns');
  const c = 'The entire cabinet of Equatorial Guinea, led by prime minister Manuel Osa Nsue Nsua, resigns after reaching under 10% of its targets.';
  assert.equal(headline(c, c.indexOf('resigns'), c.indexOf('resigns') + 7), 'The entire cabinet of Equatorial Guinea, led by prime minister Manuel Osa Nsue Nsua, resigns');
  assert.equal(countryOf({ text: 'Latvian prime minister Evika Siliņa resigns.' }), 'Latvia');
  assert.equal(countryOf({ links: ['Supreme Court of Japan', 'Unification Church'], text: 'The Supreme Court of Japan upholds the order.' }), 'Japan');
  assert.equal(countryInText('two Uzbekistan-based cotton plants'), 'Uzbekistan');
  assert.equal(countryInText('Latin American leaders meet'), null);
  assert.equal(normaliseCountry("People's Republic of China"), 'China');
  assert.equal(normaliseCountry('Lithuanian Soviet Socialist Republic'), 'Lithuania');
  assert.equal(normaliseCountry('Republika Srpska'), 'Bosnia and Herzegovina');
  assert.equal(normaliseCountry('Soviet Union / Russia'), 'Soviet Union / Russia');
});

test('Current events pages parse into items under their story; one story is thinned to its main moments', () => {
  const wikitext = `{{Current events|year=2026|month=5|day=14}}
'''Politics and elections'''
*[[2026 Bolivian protests]]
**Bolivian police clash with protesting miners in [[La Paz]]. [https://example.com/a (''Reuters'')]
*[[Evika Siliņa|Latvian prime minister Evika Siliņa]] resigns. [https://example.com/b (BBC)]`;
  const items = parseDay('2026-05-14', wikitext);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0].topics.map(t => t.text), ['2026 Bolivian protests']);
  assert.equal(items[0].refs[0].outlet, 'Reuters');
  const at = (date, text) => ({ ...items[0], date, text });
  const events = eventsFromItems([at('2026-05-14', items[0].text), at('2026-05-17', 'Protesters march again in La Paz.'), at('2026-05-30', 'Protesters march again in La Paz.'), { ...items[1] }]);
  assert.deepEqual(events.filter(e => e.type === 'protest').map(e => e.date), ['2026-05-14', '2026-05-30']);
  const protest = events.find(e => e.type === 'protest');
  assert.equal(protest.title, '2026 Bolivian protests');
  assert.equal(protest.ref, 'https://example.com/a');
  assert.equal(events.find(e => e.type === 'resignation')?.country, 'Latvia');
});

// Court rulings below the apex courts (Jude's decision of 17 November 2026, VM-DECISIONS-17NOV.md section G): kept in a
// political case with its own Wikipedia article and labelled with the court's level. The items are Wikipedia's Current
// events portal as it read on 21 January, 23 September and 5 November 2026 (links kept, reports cut).
test('news classifier: a lower court counts in a political case with its own article, labelled with its level', () => {
  const day = (date, heading, body) => parseDay(date, `'''Law and crime'''\n${heading ? `*[[${heading}]]\n**` : '*'}${body} [https://example.com/report (AP)]`);
  // A lower court, a political case, the case's own article as the story: kept, labelled, linked to that article.
  const yamagami = eventsFromItems(day('2026-01-21', 'Trial of Tetsuya Yamagami', 'A [[Judicial system of Japan|district court]] in [[Nara (city)|Nara]], [[Japan]], sentences [[Tetsuya Yamagami]] to [[Life imprisonment in Japan|life in prison]] for [[Assassination of Shinzo Abe|assassinating]] former [[Prime Minister of Japan|prime minister]] [[Shinzo Abe]] in 2022.'));
  assert.deepEqual(yamagami.map(e => [e.type, e.level, e.country, e.source]), [['court', 'trial court', 'Japan', 'https://en.wikipedia.org/wiki/Trial_of_Tetsuya_Yamagami']]);
  // The same court and a political case, but no article of its own (Joshua Wong, 5 November): left out, and not
  // "Sanctions" either.
  const wong = day('2026-11-05', null, 'The [[Hong Kong High Court]] sentences [[Pro-democracy camp (Hong Kong)|pro-democracy activist]] [[Joshua Wong]] to an additional 10 years in [[Prisons in Hong Kong|prison]] under the [[2020 Hong Kong national security law|national security law]] for conspiring with foreign entities to impose [[International sanctions|sanctions]] against [[China]] and [[Hong Kong]].');
  assert.equal(classify(wong[0]), null);
  assert.deepEqual(eventsFromItems(wong), []);
  // Its own article but not a political case (Harvey Weinstein, 23 September): left out.
  assert.equal(classify(day('2026-09-23', 'Harvey Weinstein sexual abuse cases', 'A [[Judiciary of New York|court]] in [[New York (state)|New York]], [[United States]], sentences former [[Cinema of the United States|film]] producer [[Harvey Weinstein]] to 15 years in [[Incarceration in the United States|prison]] for committing a [[Rape laws in the United States|criminal sexual act]].')[0]), null);
  // Its own article and a word a company or a civil suit also uses ("president", "parties"): not a political case.
  // A company president's fraud trial, and a civil suit whose item says "both parties", stay out (written for the
  // second reading of 17 November 2026; the words of a real report are not needed for the rule).
  assert.deepEqual(eventsFromItems(day('2026-03-02', 'Olympus scandal', 'The [[Tokyo District Court]] sentences the former president of [[Olympus Corporation]] to three years in prison for hiding investment losses.')), []);
  assert.deepEqual(eventsFromItems(day('2026-03-02', 'Depp v. Heard', 'A [[Fairfax County, Virginia|court]] in [[Virginia]], [[United States]], orders both parties to pay costs in the defamation case between actors [[Johnny Depp]] and [[Amber Heard]].')), []);
  // The office is read from what the item links ("Ministry of …", "Senator of …", a party): a former minister's
  // corruption trial is kept although its words say only "minister".
  assert.deepEqual(eventsFromItems(day('2026-09-24', 'Chromebook procurement scandal', 'A [[Judiciary of Indonesia|court]] in [[Jakarta]], [[Indonesia]], reduces former [[Ministry of Education and Culture (Indonesia)|education minister]] [[Nadiem Makarim]]\'s prison sentence from 10 to nine years for [[Corruption in Indonesia|corruption]].')).map(e => [e.type, e.level]), [['court', 'lower court']]);
  assert.equal(politicalCase({ text: 'The former president of a company is sentenced.', links: [{ target: 'Olympus Corporation' }], topics: [] }), false);
  assert.equal(politicalCase({ text: 'A court sentences a man.', links: [{ target: 'President of South Korea' }], topics: [] }), true);
  assert.equal(politicalCase({ text: 'A court convicts two activists of sedition.', links: [], topics: [] }), true);
  // A parliament sitting as an impeachment court is not a lower court.
  assert.equal(classify(day('2026-09-23', 'Second impeachment of Sara Duterte', 'The [[Philippine Senate]], sitting as an [[Impeachment in the Philippines|impeachment court]], rules that only senator-judges able to participate count toward the conviction threshold in [[Vice President of the Philippines|vice president]] [[Sara Duterte]]\'s trial.')[0])?.type ?? null, null);
  // A supreme court's ruling is unchanged: no level, the court's article as its source.
  const japan = eventsFromItems(day('2026-06-22', null, 'The [[Supreme Court of Japan]] upholds the [[Tokyo High Court]]\'s order to dissolve the [[Unification Church]].'));
  assert.deepEqual(japan.map(e => [e.type, e.level, e.source]), [['court', undefined, 'https://en.wikipedia.org/wiki/Supreme_Court_of_Japan']]);
  // The level comes from the court's own name.
  assert.equal(courtLevel('The Court of Appeal of Paris'), 'appeal court');
  assert.equal(courtLevel('A United States appeals court'), 'appeal court');
  assert.equal(courtLevel('The Seoul Central District Court'), 'trial court');
  assert.equal(courtLevel('An Azerbaijani military court'), 'trial court');
  assert.equal(courtLevel('The Seoul High Court'), 'lower court');
  assert.equal(courtLevel('A Spanish court'), 'lower court');
});

// The correction of 4 December 2026 (C13, from the ledger's WR-16 and the while-away file's third choice): a
// politician's trial counts only on political or office-related charges, and England's High Court is not an apex court.
// The item texts are the calendar's own (calendar/data/2020s.json, built from the Current events portal before this
// correction); their links are reconstructed: the court's and the people's, and the party or office the old rule needed
// to list them, as the data's level shows.
test('news classifier: a politician\'s trial counts only on political or office-related charges (C13)', () => {
  const day = (date, heading, body) => parseDay(date, `'''Law and crime'''\n${heading ? `*[[${heading}]]\n**` : '*'}${body} [https://example.com/report (AP)]`);
  // A former party leader tried for sexual offences against children (22 June 2026): listed as a "lower court" ruling
  // by the old rule (its own article, a party linked); a private matter, so left out now.
  const donaldson = 'A British court finds former [[Democratic Unionist Party|DUP]] leader [[Jeffrey Donaldson]] guilty of all 18 charges, including one count of rape, in relation to two victims who were children at the time of the offense. In a related trial of the facts, the jury found that his wife, Eleanor, had aided and abetted five offenses.';
  assert.deepEqual(eventsFromItems(day('2026-06-22', 'Trial of Jeffrey Donaldson', donaldson)), []);
  assert.equal(politicalCase(day('2026-06-22', 'Trial of Jeffrey Donaldson', donaldson)[0]), false);
  // What must still be listed: a former president's (South Korea's head of government) trial for abuse of power, a
  // minister's for bribes, a former president's for crimes against humanity although the charge sheet also says murder.
  const yoon = eventsFromItems(day('2026-04-29', 'Arrest of Yoon Suk Yeol', 'The [[Seoul High Court]] increases former South Korean [[President of South Korea|president]] [[Yoon Suk Yeol]]\'s sentence to seven years in prison for obstruction of justice and abuse of power, citing his use of presidential security personnel to interfere with his arrest and other actions.'));
  assert.deepEqual(yoon.map(e => [e.type, e.level, e.country]), [['court', 'lower court', 'South Korea']]);
  const abalos = eventsFromItems(day('2026-06-22', 'Koldo affair', 'A [[Judiciary of Spain|Spanish court]] sentences former [[Ministry of Transport (Spain)|transport minister]] [[José Luis Ábalos]] to 24 years in prison for taking bribes in connection with public contracts for face masks during the [[COVID-19 pandemic in Spain|COVID-19 pandemic]] in the country.'));
  assert.deepEqual(abalos.map(e => [e.type, e.level]), [['court', 'lower court']]);
  const assad = eventsFromItems(day('2026-08-11', 'Prosecution of Syrian civil war criminals', 'The Criminal Court in [[Damascus]], [[Syria]], sentences deposed [[President of Syria|president]] [[Bashar al-Assad]] and his brother [[Maher al-Assad|Maher]] to death in absentia, and former Daraa political security director Atef Najib in person, and issue international arrest warrants for all for premeditated murder and crimes against humanity.'));
  assert.deepEqual(assad.map(e => [e.type, e.level]), [['court', 'trial court']]);
  // A head of government's corruption trial (Euronews's headline of 26 November 2026, as the Briefing holds it) is a
  // political case; and a head of government's corruption ruling is listed (the shape of the Jakarta item below, with a
  // placeholder country and name: no such ruling is in the data).
  assert.equal(politicalCase({ text: 'Judges in Netanyahu corruption trial urges dropping key charges', links: [{ target: 'Prime Minister of Israel' }], topics: [] }), true);
  const headOfGovernment = eventsFromItems(day('2026-06-22', 'Trial of X Y', 'A court in Ruritania City sentences former [[Prime Minister of Ruritania|prime minister]] [[X Y]] to nine years in prison for corruption involving public procurement.'));
  assert.deepEqual(headOfGovernment.map(e => [e.type, e.level]), [['court', 'lower court']]);
  // The other ten lower-court rulings of 2026 in the data before this correction keep qualifying: none is private.
  for (const text of [
    'A high court in Seoul, South Korea, sentences former president Yoon Suk Yeol to five years in prison for obstructing justice and excluding cabinet members during his 2024 martial law declaration, while acquitting him of document forgery.',
    'A district court in Nara, Japan, sentences Tetsuya Yamagami to life in prison for assassinating former prime minister Shinzo Abe in 2022.',
    'A Greek court sentences four individuals, including Intellexa\'s Israel-based founder Tal Dilian, to eight years in prison for breaching data and violating privacy laws after they deployed the Predator spyware, targeting the mobile phones of more than 90 politicians, journalists, businesspeople, and military officials in 2022.',
    'Philippine senator Jinggoy Estrada and former public works secretary Manuel Bonoan surrender to police after an anti-graft court orders their arrest on plunder charges related to an alleged ₱573-million (US$9.3-million) corruption scheme involving flood control projects.',
    'A Spanish court orders Begoña Gómez, the wife of prime minister Pedro Sánchez, to stand trial on corruption-related charges, confiscates her passport, and restricts her international travel pending proceedings.',
    'A district court in Kathmandu, Nepal, sentences former deputy prime minister Top Bahadur Rayamajhi to four years in prison and former home minister Bal Krishna Khand to two years for roles in forging documents for a fraudulent Bhutanese refugee resettlement scheme.',
    'A court in Jakarta, Indonesia, reduces former education minister and Gojek co-founder Nadiem Makarim\'s prison sentence from 10 to nine years for corruption involving Chromebook procurement, while lowering restitution from Rp809 billion (US$45 million) to Rp548 billion ($30 million).',
  ]) {
    assert.equal(privateCharges(text), false, text);
  }
  assert.equal(privateCharges(donaldson), true);
  // A private charge beside a political one keeps the case in; a private one alone, with no politician, was never in.
  assert.equal(privateCharges('A court convicts a former minister of corruption and of drink-driving.'), false);
  assert.equal(politicalCase({ text: 'A court convicts two activists of sedition.', links: [], topics: [] }), true);
  const noPolitician = { text: 'A court convicts a businessman of rape.', links: [], topics: [] };
  assert.equal(politicalCase(noPolitician), false);
  assert.deepEqual(eventsFromItems(day('2026-06-22', 'Trial of X Y', 'A court convicts businessman [[X Y]] of rape.')), []);
});

// The rule as settled on 4 December 2026 (C13, the main session's decision): the private class is short and read
// narrowly, and a political or office-related charge anywhere in the item keeps the case listed. Murder, manslaughter
// and kidnapping are not private in themselves; neither are tax evasion, assault, stalking or dangerous driving. Each
// private form is paired with its near neighbour, which stays listed. Placeholder names only ("Ruritania", "X Y", "A B"):
// no such ruling is in the data.
test('news classifier: the private class is narrow; a political word anywhere keeps the case (C13)', () => {
  const day = (date, heading, body) => parseDay(date, `'''Law and crime'''\n${heading ? `*[[${heading}]]\n**` : '*'}${body} [https://example.com/report (AP)]`);
  const listed = body => eventsFromItems(day('2026-06-22', 'Trial of X Y', body)).map(e => [e.type, e.level]);
  const kept = body => assert.deepEqual(listed(body), [['court', 'lower court']], body);
  const dropped = body => assert.deepEqual(listed(body), [], body);
  const P = '[[President of Ruritania|president]] [[X Y]]', PM = '[[Prime Minister of Ruritania|prime minister]] [[X Y]]';
  const MP = '[[Member of Parliament (Ruritania)|MP]] [[X Y]]', MAYOR = '[[Mayor of Ruritania City|mayor]] [[X Y]]';
  const MIN = '[[Minister of the Interior (Ruritania)|interior minister]] [[X Y]]';
  // (a) A sexual offence alone is private; beside a charge of fraud on public funds, embezzlement or bribery it is not,
  // and a political word anywhere (what he says of the trial included) keeps the case.
  dropped(`A court convicts former ${PM} of rape.`);
  kept(`A court convicts former ${PM} of rape and of making false claims for public funds.`);
  kept(`A court convicts former ${PM} of rape and of the reported embezzlement of public funds.`);
  kept(`A court convicts ${MP} of sexual assault and of bribing a witness.`);
  kept(`A court convicts former ${PM} of rape; he calls the verdict a coup against him.`);
  kept(`A court convicts former ${PM} of rape; he says the trial is a coup.`);
  dropped(`A court convicts ${MP} of sexually assaulting a woman at a party rally.`);
  // (b) Offences against children; posts about grooming gangs are not grooming, and inciting hatred is political.
  dropped(`A court convicts former ${MP} of possessing indecent images of children.`);
  dropped(`A court convicts former ${MP} of grooming a 15-year-old girl.`);
  kept(`A court convicts former ${MP} of inciting racial hatred in posts about grooming gangs.`);
  kept(`A court convicts former ${MP} of child abuse and abuse of power.`);
  // (c) Domestic abuse, and (d) drink-driving; dangerous driving is not in the class.
  dropped(`A court convicts ${MAYOR} of domestic violence.`);
  kept(`A court convicts ${MAYOR} of domestic abuse and bribery.`);
  dropped(`A court convicts ${MAYOR} of drink-driving.`);
  dropped(`A court convicts former ${MP} of drink-driving and the killing of two pedestrians.`);
  kept(`A court convicts ${MAYOR} of causing death by dangerous driving.`);
  // (e) The possession or use of drugs, by a mayor or a head of state; never trafficking, smuggling, dealing or
  // possession with intent to supply. A head of state's drug trafficking trial stays listed.
  dropped(`A court convicts ${MAYOR} of possession of cocaine.`);
  dropped(`A court convicts ${MAYOR} of taking cocaine at a party.`);
  dropped(`A court convicts former ${P} of cocaine possession.`);
  kept(`A federal court convicts former ${P} of drug trafficking and narco-terrorism.`);
  kept(`A court convicts former ${P} of drug trafficking and sexual assault.`);
  kept(`A court convicts ${MAYOR} of possession of cocaine with intent to distribute.`);
  kept(`A court convicts ${MAYOR} of possession of narcotics for the purpose of trafficking.`);
  kept(`A court convicts ${MAYOR} of drug dealing.`);
  kept(`A court convicts ${MAYOR} of smuggling cocaine.`);
  kept(`A court convicts former ${P} of taking cocaine shipments through the presidential hangar.`);
  // (f) The killing, assault or torture of the accused's own family member or partner, named as such. Anyone else's
  // killing is not private in itself: murder and kidnapping, the murder of a dissident or of a child, a senator's wife,
  // the torture of detainees.
  dropped(`A court convicts former ${MIN} of the murder of his wife.`);
  dropped(`A court convicts former ${MIN} of beating his wife.`);
  dropped(`A court convicts former ${MIN} of the torture of his stepdaughter.`);
  dropped(`A court convicts former ${MIN} of the murder of a member of his family.`);
  kept(`A court sentences former ${P} to 25 years in prison for murder and kidnapping.`);
  kept(`A court convicts former ${MIN} of the murder of dissident [[A B]].`);
  kept(`A court convicts former ${MIN} of the murder of a protester.`);
  kept(`A court convicts former ${MIN} of the murder of a senator's wife.`);
  kept(`A court convicts former ${MIN} of the murder of the wife of a senator.`);
  kept(`A court convicts former ${MP} of murdering 12-year-old [[A B]].`);
  kept(`A court convicts former ${MP} of the murders of 2 people.`);
  kept(`A court convicts former ${MIN} of the torture of detainees.`);
  // Outside the class altogether: tax evasion, assault, stalking.
  kept(`A court convicts former ${PM} of tax evasion on income from his private business.`);
  kept(`A court convicts ${MP} of assault after a fight in a nightclub.`);
  kept(`A court convicts ${MP} of stalking his former partner.`);
  assert.equal(privateCharges('A court convicts former minister X Y of the murder of his wife.'), true);
  assert.equal(privateCharges('A court convicts former minister X Y of the murder of a senator\'s wife.'), false);
  assert.equal(privateCharges('A court convicts a former MP of seditious conspiracy and assault.'), false);
});

// The private class counts only where the item names it as a charge (the round-4 reader's points of 4 December 2026,
// R1 to R7): a private word elsewhere (a policy's subject, what was said, an office-related act about a private
// offence, someone else's family, drug money) leaves a political case listed, as it was before C13. And the edges of
// the class, each with the form it must not take in: corruption of minors and corruption, abuse of a position of trust
// and abuse of position, a son and a son's teacher, a private charge beside torture. Placeholder names only.
test('news classifier: a private offence counts only as the charge itself (C13)', () => {
  const day = (date, heading, body) => parseDay(date, `'''Law and crime'''\n${heading ? `*[[${heading}]]\n**` : '*'}${body} [https://example.com/report (AP)]`);
  const listed = (heading, body) => eventsFromItems(day('2026-06-22', heading, body)).map(e => [e.type, e.level]);
  const kept = (body, heading = 'Trial of X Y') => assert.deepEqual(listed(heading, body), [['court', 'lower court']], body);
  const dropped = body => assert.deepEqual(listed('Trial of X Y', body), [], body);
  const P = '[[President of Ruritania|President]] [[X Y]]', MP = '[[Member of Parliament (Ruritania)|MP]] [[X Y]]';
  const MIN = '[[Minister of the Interior (Ruritania)|interior minister]] [[X Y]]', LEADER = '[[Ruritanian People\'s Party|opposition leader]] [[X Y]]';
  // R1: rulings on a policy, a pardon or a disclosure, where no one is tried for the private offence.
  kept(`A federal judge blocks ${P}'s administration's cuts to domestic violence shelters.`, 'A B v. Ruritania');
  kept(`A court annuls a pardon by ${P} of a man convicted of child sexual abuse.`, 'A B v. Ruritania');
  kept(`A judge blocks a rule of ${P}'s administration barring asylum for victims of domestic violence.`, 'A B v. Ruritania');
  kept(`A federal judge orders the release of grand jury transcripts in the case of convicted child sex offender [[A B]], at the request of ${MP}.`, 'United States v. A B');
  kept(`A court strikes down a decree of ${P} criminalising possession of cannabis for personal use.`, 'A B v. Ruritania');
  // R2: defamation, where the private word is what was said; R3: an office-related act about a private offence.
  kept(`A court convicts ${LEADER} of defaming the president by accusing him of rape.`);
  kept(`A court convicts ${MP} of slander for saying the prime minister's son took cocaine.`);
  kept(`A court convicts former ${MIN} of covering up child sexual abuse in state care homes.`);
  kept(`A court convicts former ${MIN} of obstructing a rape investigation.`);
  kept(`A court convicts former ${MIN} of misleading parliament over the grooming gangs inquiry.`);
  dropped(`A court convicts former ${MIN} of rape.`);
  dropped(`A court sentences former ${MIN} to six years in prison for rape.`);
  dropped(`A court convicts former ${MIN} and jails him for six years for the rape of a woman.`);
  dropped('A court convicts former [[Minister of the Interior (Ruritania)|Minister of the Interior]] [[X Y]] of rape.');
  dropped(`A court finds former ${MIN} guilty of two counts of sexual assault.`);
  // R4 and R5: someone else's family, or a partner who is not family.
  kept(`A court convicts former ${MIN} of the murder of Mayor [[A B]], his wife and their driver.`);
  kept(`A court convicts former ${MIN} of the murder of [[A B]], his wife.`);
  kept(`A court convicts former ${MIN} of the murder of his business partner.`);
  kept(`A court convicts former ${MIN} of attacking [[A B]], her husband and two opposition activists.`);
  kept(`A court convicts former ${MIN} of the murder of his son's teacher.`);
  dropped(`A court convicts former ${MIN} of the murder of his son.`);
  dropped(`A court convicts former ${MIN} of murdering his 14-year-old stepdaughter.`);
  // R6: drug money, and drugs as a means; R7: a name that spells a private token.
  kept(`A court convicts former ${P} of taking drug money to fund his campaign.`);
  kept(`A court convicts former ${P} of possession of drug money.`);
  kept(`A court sentences ${MP} for using drugs seized by police to frame opposition activists.`);
  kept('A court in [[Politics of Ruritania|Ruritania]] sentences activist [[X Y]] to four years for picking quarrels, the Dui Hua Foundation reports.');
  // The edges of the class: corruption of minors is private, corruption is political; abuse of position of trust is
  // private, abuse of position is political; a private charge beside torture stays listed.
  dropped(`A court convicts former ${MP} of corruption of minors.`);
  kept(`A court convicts former ${MP} of corruption.`);
  dropped(`A court convicts former ${MP} of abuse of position of trust.`);
  kept(`A court convicts former ${MP} of abuse of position.`);
  kept(`A court convicts former ${MIN} of rape and torture of detainees.`);
  dropped(`A court convicts former ${MIN} of rape and torture of his wife.`);
  // The last reader's REG1 to REG3 (4 December 2026): someone else's earlier case, named with a noun, a past form or a
  // "who" clause, is not this item's charge. A pardon, a commutation, a disclosure, a policy and a politician's own
  // contempt about another's trial are acts of office and stay listed, as the last commit listed them.
  kept(`A federal judge rules that ${P}'s pardon of A B, who was convicted of sexual abuse of a minor, is valid.`, 'United States v. A B');
  kept(`A court annuls the pardon granted by ${P} to A B, who was serving a sentence for rape.`, 'A B v. Ruritania');
  kept(`A court annuls the pardon granted by ${P} to A B, who is charged with rape.`, 'A B v. Ruritania');
  kept(`A court annuls the pardon granted by ${P} to A B, who was found guilty of rape.`, 'A B v. Ruritania');
  kept(`A court rules that ${P} acted unlawfully in commuting the sentences of 12 men jailed for rape.`, 'A B v. Ruritania');
  kept(`A court annuls ${P}'s pardon of soldier A B, whose conviction for rape was upheld in 2020.`, 'A B v. Ruritania');
  kept(`A court orders the release of files from the 2008 prosecution of A B for rape, at the request of ${MP}.`, 'A B v. Ruritania');
  kept(`A court orders ${P} to release his correspondence with A B, who was charged with rape in 2019.`, 'A B v. Ruritania');
  kept(`A court rules that ${MIN}'s order suspending trials for sexual offences during the strike is unlawful.`, 'A B v. Ruritania');
  kept(`A court convicts ${MP} of contempt of court for naming the complainant in the trial of a footballer for rape.`);
  kept(`A court convicts former ${MIN} of intimidating witnesses in the prosecution of his son for drink-driving.`);
  kept(`A court sentences ${LEADER} to a fine for publishing the name of a witness in a trial on rape charges.`);
  // The item's own verdict, in the present, is still read: with a verb, with "is … ", with "guilty", after a "who" clause
  // that has closed.
  // (The final review of 4 December 2026: these are asked of the rule itself, since an item with no court's ruling in
  // it is listed by neither commit; the two after them are whole items, where "rules that" opens no relative clause.)
  for (const own of ['Former interior minister X Y is convicted of rape.', 'Former interior minister X Y is sentenced to six years in prison for sexual assault.',
    'Former interior minister X Y is charged with possession of cocaine.', 'A court tries former interior minister X Y for drink-driving.',
    'Former interior minister X Y, who served from 2010 to 2014, is found guilty of rape.']) assert.equal(privateCharges(own), true, own);
  dropped(`A court rules that former ${MIN} is guilty of rape.`);
  dropped(`A court rules that former ${MIN}, who served from 2010 to 2014, is guilty of rape.`);
  // A past form is someone else's earlier case outside a "who" clause too.
  assert.equal(privateCharges('A court annuls the pardon of soldier A B, granted after he was convicted of rape.'), false);
  kept(`A court annuls ${P}'s pardon of soldier A B, granted after he was convicted of rape.`, 'A B v. Ruritania');
  // The final review's two classes. (1) A policy, decree or order described in a "that" or "which" clause is an act of
  // office, not the item's charge.
  kept(`A court rules that the policy of ${P} that jails migrants for drug possession is unlawful.`, 'A B v. Ruritania');
  kept(`A court strikes down ${P}'s decree that imprisons drug users for possession of cannabis.`, 'A B v. Ruritania');
  kept(`A judge blocks a law signed by ${P} under which the state prosecutes doctors for drug use.`, 'A B v. Ruritania');
  // (2) A private charge in a political setting: the victim (an opponent, a journalist, a protester, a detainee), the
  // use of an office, or what the verdict does to an election.
  kept(`A court convicts ${LEADER} of drug possession, disqualifying him from the presidential election.`);
  kept(`A court acquits former ${MIN} of rape, clearing the way for his candidacy.`);
  kept(`A court convicts former ${MIN} of the rape of detainees held after the 2019 protests.`);
  kept(`A court sentences former ${MIN} to 20 years for the sexual abuse of protesters in police custody.`);
  kept(`A court convicts ${MP} of rape and of using his office to silence the victim.`);
  kept(`A court convicts former ${MIN} of the rape and kidnapping of a journalist who investigated his government.`);
  for (const [text, want] of [['A court convicts former minister X Y of rape.', true], ['A court convicts former minister X Y of the rape of a journalist.', false],
    ['A court convicts former minister X Y of rape, ending his candidacy.', false], ['A court convicts former minister X Y of rape at his office party.', false]]) assert.equal(privateCharges(text), want, text);
  // The small fault taken with it: a private trial said only with a noun is read as the last commit read it.
  kept(`A court upholds the conviction of former ${MIN} for domestic violence.`);
  kept(`A court orders a retrial of former ${MIN} on rape charges.`);
});

// England's High Court is not an apex court when the item identifies it as England's (it links England's court's
// article, or names England, Wales, the United Kingdom, Britain or London, or a British minister; in an item that names
// Israel, only the link, England, Wales, the Home Office or a British minister). A bare, unlinked "High Court of
// Justice" with no British sign is read as before: Israel's court is called so. The High Court of
// Australia and Romania's High Court of Cassation and Justice are apex courts by name and by link. Placeholder wording
// and names only: no such ruling is in the data.
test('news classifier: England\'s High Court only when identified as England\'s; Australia\'s and Romania\'s by name and by link (C13)', () => {
  const day = (date, heading, body) => parseDay(date, `'''Law and crime'''\n${heading ? `*[[${heading}]]\n**` : '*'}${body} [https://example.com/report (AP)]`);
  const result = text => (c => [c?.type, c?.level])(classify(day('2026-05-14', null, text)[0]));
  const apex = text => assert.deepEqual(result(text), ['court', undefined], text);
  const none = text => assert.equal(classify(day('2026-05-14', null, text)[0]), null, text);
  // A bare "High Court of Justice" with no British sign: an apex court's ruling, as before.
  apex('The High Court of Justice orders the army to allow aid into the [[Gaza Strip]].');
  apex('The High Court of Justice in Jerusalem orders the government to explain the dismissal of the attorney general.');
  // Identified as England's: by its link, by a place or a country, by a British minister.
  none('The [[High Court of Justice]] rules that arms export licences for [[Israel]] are lawful.');
  none('The High Court of Justice in London rules that the government acted unlawfully.');
  none('The High Court of Justice of England and Wales rules that the government acted unlawfully.');
  none('The High Court of Justice of England and Wales rules that British arms sales to [[Israel]] are lawful.');
  // In an item that names Israel, Gaza, the West Bank or Jerusalem, Britain, British, London and the United Kingdom are
  // as often what an Israeli ruling is about: the court is read as before (the round-4 reader's R8).
  apex('The High Court of Justice orders the army to allow British journalists into the [[Gaza Strip]].');
  apex('The High Court of Justice rules that the [[Israel Defense Forces]] must explain the killing of a British aid worker.');
  apex('The High Court of Justice rejects a petition by a London-based rights group on the [[West Bank]] barrier.');
  apex('The High Court of Justice orders the government to allow aid from the [[United Kingdom]] into the [[Gaza Strip]].');
  // Australia's and Israel's high courts by their unlinked names.
  apex('Australia\'s High Court rules that a federal law is invalid.');
  apex('The Australian High Court rules that a federal law is invalid.');
  apex('Israel\'s High Court orders the army to allow aid into the [[Gaza Strip]].');
  apex('The Israeli High Court rejects a petition by a London-based rights group.');
  none('The High Court of Justice rules that a decision of the Home Secretary is unlawful.');
  none('The High Court of Justice rules that the [[Government of the United Kingdom|government]] acted unlawfully.');
  // "Court of Justice" does not match inside England's "High Court of Justice"; the CJEU still counts.
  none('The High Court of Justice in London rules that a European Union directive applies.');
  apex('The [[Court of Justice of the European Union]] rules that a member state has breached EU law.');
  // The High Court of Australia by name and by link.
  apex('The High Court of Australia rules that a federal law is invalid.');
  apex('The [[High Court of Australia|High Court]] rules that a federal law is invalid.');
  // Romania's High Court of Cassation and Justice by name and by link, its anchor included.
  apex('The High Court of Cassation and Justice upholds the conviction of former [[Prime Minister of Ruritania|prime minister]] [[X Y]] for abuse of office.');
  apex('Romania\'s [[High Court of Cassation and Justice|top court]] upholds the conviction of former [[Prime Minister of Ruritania|prime minister]] [[X Y]] for abuse of office.');
  apex('The [[High Court of Cassation and Justice]] of [[Romania]] upholds the conviction of former [[Prime Minister of Romania|prime minister]] [[X Y]] for abuse of office.');
});

// British ministers' styles count as any minister does, so England's High Court ruling on a minister's decision is a
// political case; under the lower-court rule of 17 November 2026 (decision G, unchanged) it is listed only under an
// article of its own ("X v Y", "Trial of …"). The Palestine Action item is the calendar's own text of 13 February 2026
// (calendar/data/2020s.json) with a minister's link put in to show the rule; the portal's own line links the government
// ("Starmer ministry") under the story "United Kingdom and the Gaza war", so the classifier does not take it and a
// correction keeps it listed (calendar/scripts/corrections.mjs; the last test of this group).
test('news classifier: British ministers count as ministers; a lower-court ruling still needs its case article (C13)', () => {
  const day = (date, heading, body) => parseDay(date, `'''Law and crime'''\n${heading ? `*[[${heading}]]\n**` : '*'}${body} [https://example.com/report (AP)]`);
  const listed = (heading, body) => eventsFromItems(day('2026-06-22', heading, body)).map(e => [e.type, e.level]);
  for (const link of ['Home Secretary', 'Foreign Secretary', 'Lord Chancellor', 'Attorney General for England and Wales|Attorney General', 'Secretary of State for Defence|Defence Secretary', 'Chancellor of the Exchequer']) {
    assert.deepEqual(listed('X v Y', `The [[High Court of Justice]] rules that a decision of the [[${link}]] is unlawful.`), [['court', 'lower court']], link);
  }
  assert.deepEqual(listed('X v Y', 'The [[High Court of Justice]] rules that a decision of the [[White House Press Secretary|press secretary]] is unlawful.'), []);
  assert.deepEqual(listed('X v Y', 'The [[High Court of Justice]] rules that a [[Home Secretary (film)|film]] may be shown.'), []);
  const pa = 'The [[High Court of Justice]] rules that the [[Home Secretary|British government]]\'s decision to designate the pro-Palestinian activist group [[Palestine Action]] as a terrorist organization is unlawful and disproportionate, while allowing the ban to remain in force pending appeal.';
  const paListed = heading => eventsFromItems(day('2026-02-13', heading, pa)).map(e => [e.type, e.level, e.country]);
  assert.deepEqual(paListed('X v Secretary of State for the Home Department'), [['court', 'lower court', 'United Kingdom']]);
  // "Proscription of …" is not a case article's title under decision G, and the record's own story is not either.
  assert.deepEqual(paListed('Proscription of Palestine Action'), []);
  assert.deepEqual(paListed('United Kingdom and the Gaza war'), []);
  // The portal's line as it stands (read 4 December 2026): not taken by the classifier, kept by the correction, once,
  // as a court ruling with no level, with the item's own words and report.
  const real = day('2026-02-13', 'United Kingdom and the Gaza war', 'The [[High Court of Justice]] rules that the [[Starmer ministry|British government]]\'s decision to designate the [[Palestinian nationalism|pro-Palestinian]] activist group [[Palestine Action]] as a [[Terrorism in the United Kingdom|terrorist organization]] is unlawful and disproportionate, while allowing the ban to remain in force pending appeal.');
  assert.deepEqual(eventsFromItems(real), []);
  const kept = applyCorrections(eventsFromItems(real), real).events;
  assert.deepEqual(kept.map(e => [e.date, e.type, e.level, e.country, e.source, e.ref]), [['2026-02-13', 'court', undefined, 'United Kingdom', 'https://en.wikipedia.org/wiki/United_Kingdom_and_the_Gaza_war', 'https://example.com/report']]);
  assert.match(kept[0].summary, /Palestine Action/);
  assert.equal(applyCorrections(kept, real).events.length, 1);
  // Another High Court ruling of that day is not the one the correction names.
  const other = day('2026-02-13', 'United Kingdom and the Gaza war', 'The [[High Court of Justice]] rules that a march in support of [[Palestine Action]] may go ahead.');
  assert.deepEqual(applyCorrections(eventsFromItems(other), other).events, []);
});

test('news classifier: England\'s High Court is not an apex court; Australia\'s and Israel\'s are (C13)', () => {
  const day = (date, heading, body) => parseDay(date, `'''Law and crime'''\n${heading ? `*[[${heading}]]\n**` : '*'}${body} [https://example.com/report (AP)]`);
  // England and Wales's High Court of Justice (13 February and 10 November 2026): read as a supreme court by the old
  // rule; now a lower court, and neither item is a political case with its own article, so neither is listed.
  const palestineAction = day('2026-02-13', 'United Kingdom and the Gaza war', 'The [[High Court of Justice]] rules that the British government\'s decision to designate the pro-Palestinian activist group [[Palestine Action]] as a terrorist organization is unlawful and disproportionate, while allowing the ban to remain in force pending appeal.');
  assert.equal(classify(palestineAction[0]), null);
  const injunction = day('2026-11-10', null, 'British news outlets [[The Guardian]] and [[ITV News]] identify comedian and author [[David Walliams]] as the subject of sexual misconduct allegations after the [[High Court of Justice]] rejects his attempt to prevent their publication.');
  assert.deepEqual(eventsFromItems(injunction), []);
  // Israel's Supreme Court sitting as the High Court of Justice (4 April 2026): still an apex court's ruling, no level;
  // a bare "High Court of Justice" is Israel's when the item links Israel's court.
  const israel = eventsFromItems(day('2026-04-04', 'Protests against the 2026 Iran war', 'The [[Supreme Court of Israel|Israeli High Court of Justice]] orders police to allow anti-war protests in [[Israel]].'));
  assert.deepEqual(israel.map(e => [e.type, e.level, e.country]), [['court', undefined, 'Israel']]);
  const bareIsrael = day('2026-04-04', null, 'The [[Supreme Court of Israel|High Court of Justice]] orders police to allow anti-war protests in [[Israel]].');
  assert.equal(classify(bareIsrael[0])?.type, 'court');
  assert.equal(classify(bareIsrael[0])?.level, undefined);
  // The High Court of Australia is Australia's highest court, by either name (no Australian ruling is in the data; the
  // wording is the shape of the items above, without a case).
  for (const text of ['The [[High Court of Australia]] rules that a federal law is invalid.', '[[High Court of Australia|Australia\'s High Court]] rules that a federal law is invalid.', 'The [[High Court of Australia|Australian High Court]] rules that a federal law is invalid.']) {
    const c = classify(day('2026-05-14', null, text)[0]);
    assert.deepEqual([c?.type, c?.level], ['court', undefined], text);
  }
  // By its link, too: a bare "High Court" linked to the High Court of Australia, and a bare "High Court of Justice"
  // linked through a title that names Israel's court. Ireland's and England's high courts stay lower courts.
  assert.deepEqual((c => [c?.type, c?.level])(classify(day('2026-05-14', null, 'The [[High Court of Australia|High Court]] rules that a federal law is invalid.')[0])), ['court', undefined]);
  assert.deepEqual((c => [c?.type, c?.level])(classify(day('2026-04-04', null, 'The [[High Court of Justice (Israel)|High Court of Justice]] orders police to allow anti-war protests in [[Israel]].')[0])), ['court', undefined]);
  assert.equal(classify(day('2026-05-14', null, 'The [[High Court (Ireland)|High Court]] rules that the government acted unlawfully.')[0]), null);
  assert.equal(classify(day('2026-05-14', null, 'The [[High Court of Justice|High Court]] rules that the government acted unlawfully.')[0]), null);
  // The UK Supreme Court, the CJEU and Germany's Federal Court of Justice stay apex courts ("High" is all that is
  // excluded before "Court of Justice"). The UK case is For Women Scotland Ltd v The Scottish Ministers (16 April 2025,
  // as the calendar holds it); the German item is the calendar's of 23 March 2026.
  assert.equal(classify(day('2025-04-16', null, 'The [[Supreme Court of the United Kingdom]] rules in [[For Women Scotland Ltd v The Scottish Ministers]] on the terms man and woman in the [[Equality Act 2010]].')[0])?.type, 'court');
  assert.equal(classify(day('2025-04-16', null, 'The [[Supreme Court of the United Kingdom|UK Supreme Court]] rules in [[For Women Scotland Ltd v The Scottish Ministers]] on the terms man and woman in the [[Equality Act 2010]].')[0])?.type, 'court');
  assert.equal(classify(day('2026-03-23', null, 'The [[Federal Court of Justice of Germany]] dismisses a lawsuit by [[Environmental Action Germany]] to ban [[BMW]] and [[Mercedes-Benz|Mercedes Benz]] from selling new combustion engine vehicles after 2030.')[0])?.type, 'court');
  assert.equal(classify(day('2026-05-14', null, 'The [[Court of Justice of the European Union]] rules that a member state has breached EU law.')[0])?.type, 'court');
  // The High Court of Justice's own level, when it rules in a political case with its own article, is "lower court".
  assert.equal(courtLevel('The High Court of Justice'), 'lower court');
});

test('Wikipedia lists: dates, summit tables and electoral calendars', () => {
  assert.deepEqual(parseDate('14–15 December 2026'), { date: '2026-12-14', precision: 'day' });
  assert.deepEqual(parseDate('November 18 – 19, 2026'), { date: '2026-11-18', precision: 'day' });
  assert.deepEqual(parseDate('7–8 July', 2026), { date: '2026-07-07', precision: 'day' });
  assert.deepEqual(parseDate('{{start and end dates|2026|11|9|2026|11|20|df=y}}'), { date: '2026-11-09', precision: 'day' });
  assert.deepEqual(parseDate('April 2027'), { date: '2027-04-01', precision: 'month' });
  assert.equal(parseDate('{{TBA|{{Abbr|TBD|To be determined}}}}', 2027), null);
  const nato = `{| class="wikitable"
|-
! scope="row" | [[2026 Ankara NATO summit|2026]]
| 7–8 July || {{flag|Turkey}} || [[Ankara]]
|-
! scope="row" | [[2027 Albania NATO summit|2027]]
| {{TBA|{{Abbr|TBD|To be determined}}}} || {{flag|Albania}} || [[Tirana]]
|}`;
  const summits = eventsFromList(nato, { article: 'NATO summit', link: /NATO summit/, today: '2026-10-28' });
  assert.deepEqual(summits.map(e => [e.date, e.country, e.title, e.type]), [['2026-07-07', 'Turkey', '2026 Ankara NATO summit', 'summit']]);
  const euco = `{| class="wikitable"
|-
! 262
! rowspan="2" |2026
!26-27 November
|Extraordinary (MFF)
| rowspan="2" |{{flagu|Ireland}}
|[https://www.consilium.europa.eu/en/meetings/european-council/2026/11/26-27/ Website]
|-
! 263
!17 December
|Scheduled
|[https://www.consilium.europa.eu/en/meetings/european-council/2026/12/17/ Website]
|}`;
  const meetings = eventsFromList(euco, { article: 'List of European Council meetings', title: 'European Council meeting', country: 'European Union', today: '2026-10-28' });
  assert.deepEqual(meetings.map(e => [e.date, e.title, e.status]), [['2026-11-26', 'European Council meeting (extraordinary)', 'declared'], ['2026-12-17', 'European Council meeting', 'declared']]);
  assert.match(meetings[0].summary, /Council presidency: Ireland/);
  const calendar = `==December==
* 9 December: [[Elections in Fiji|Fiji]], [[2026 Fijian constitutional referendum|Constitutional referendum]]
* 13 December: [[Elections in Chile|Chile]], [[2026 Chilean election|President]]`;
  assert.deepEqual(referendumsFromCalendar(calendar, 2026).map(e => [e.date, e.country, e.title]), [['2026-12-09', 'Fiji', '2026 Fijian constitutional referendum']]);
});

test('Wikipedia lists: a range is dated from its first day whatever dash it is written with', () => {
  // Rows as Wikipedia's "ASEAN Summit" and "List of European Council meetings" wrote them (17 Nov 2026): the figure dash
  // and the non-breaking hyphen were read as no range at all, so the date was the range's last day.
  assert.equal(parseDate('27‒28 November 1999').date, '1999-11-27', 'figure dash');
  assert.equal(parseDate('14‒16 December 1997').date, '1997-12-14');
  assert.equal(parseDate('22‑23 November', 2000).date, '2000-11-22', 'non-breaking hyphen, the year from the row');
  assert.equal(parseDate('14{{ndash}}16 December 1997').date, '1997-12-14', '{{ndash}}');
  assert.equal(parseDate('14&ndash;16 December 1997').date, '1997-12-14', '&ndash;');
  assert.equal(parseDate('November 15—17, 2026').date, '2026-11-15', 'em dash, month first');
  assert.equal(parseDate('31 October–4 November 2019').date, '2019-10-31', 'across two months');
  assert.equal(parseDate('22 April–2 May 2027').date, '2027-04-22');
  const asean = `{| class="wikitable"
|-
| 3rd || style="text-align:right;"| 27‒28 November 1999 || {{flagu|Philippines}} || [[Pasay]] || President [[Joseph Estrada]]
|}`;
  assert.deepEqual(eventsFromList(asean, { article: 'ASEAN Summit', title: 'Informal ASEAN Summit', today: '2026-11-17' }).map(e => e.date), ['1999-11-27']);
  const { events } = ballotsFromCalendar('==December==\n* 1‒2 December: [[Elections in Fiji|Fiji]], [[2026 Fijian constitutional referendum|Referendum]]', 2026);
  assert.deepEqual(events.map(e => e.date), ['2026-12-01'], 'an electoral calendar\'s day range');
});

test('Wikipedia lists: a summit\'s own article dates it when the list row gives another day of the same month', () => {
  // The "ASEAN Summit" list (17 Nov 2026) still gave the 49th summit's first schedule; its own article, two infoboxes
  // on one line each, gave the days it was held (as did the summit's own news: it opened on 15 November).
  const list = `{| class="wikitable"
|-
| [[2026 ASEAN Summits|48th]] || 6–8 May 2026 || rowspan="2" |{{flagu|Philippines}} || [[Cebu City]] || rowspan="2" |President [[Bongbong Marcos]]
|-
| [[2026 ASEAN Summits|49th]] || 16–18 November 2026 || [[Manila]]
|}`;
  const article = `{{Use mdy dates|date=November 2026}}
{{Infobox summit|summit_name=2026 ASEAN Summits|other_titles=48th ASEAN Summit|image=[[File:Plenary.webm|thumbtime=00:11|300px]]|date=May 6–8, 2026|country=[[Philippines]]}}
== 49th ASEAN Summit ==
{{Infobox summit|summit_name=2026 ASEAN Summits|other_titles=49th ASEAN Summit|date=November 15–17, 2026|venues=[[PICC]]<ref>{{cite news |title=x |date=November 16, 2026}}</ref>|country=[[Philippines]]}}`;
  assert.deepEqual(infoboxDates(article).map(d => d.date), ['2026-05-06', '2026-11-15']);
  const rows = eventsFromList(list, { article: 'ASEAN Summit', link: /ASEAN Summits?$/, today: '2026-11-17' });
  assert.deepEqual(rows.map(e => e.date), ['2026-05-06', '2026-11-16'], 'the list alone');
  const log = [];
  const fixed = preferOwnDates(rows, () => '2026 ASEAN Summits', new Map([['2026 ASEAN Summits', article]]), log);
  assert.deepEqual(fixed.map(e => [e.date, e.title, e.country]), [['2026-05-06', '2026 ASEAN Summits', 'Philippines'], ['2026-11-15', '2026 ASEAN Summits', 'Philippines']]);
  assert.deepEqual(log, ['2026 ASEAN Summits: 2026-11-15 from its own article, not the list\'s 2026-11-16']);
  // No article, a month only, or an infobox in another month: the list's date stands.
  assert.deepEqual(preferOwnDates(rows, () => null, new Map()).map(e => e.date), ['2026-05-06', '2026-11-16']);
  const other = '{{Infobox summit\n| date = 2–4 December 2026\n}}';
  assert.deepEqual(preferOwnDates(rows, () => 'x', new Map([['x', other]])).map(e => e.date), ['2026-05-06', '2026-11-16']);
  const month = { ...rows[1], date: '2026-11-01', precision: 'month' };
  assert.equal(preferOwnDates([month], () => 'x', new Map([['x', article]]))[0].date, '2026-11-01');
  // An article whose days hold the row's: the row names the meeting itself (the 2024 G20 summit's article counts the
  // social summit before the leaders met on 18–19 November), and its date stands.
  const g20 = eventsFromList(`{| class="wikitable"
|-
| 19th || 18–19 November 2024 || {{flagu|Brazil}} || [[Rio de Janeiro]] || [[2024 G20 Rio de Janeiro summit]]
|}`, { article: 'List of G20 summits', link: /G20/, today: '2026-11-17' });
  assert.deepEqual(g20.map(e => [e.date, e.end]), [['2024-11-18', '2024-11-19']]);
  const g20Article = '{{Infobox summit meeting\n| name = 2024 G20 Rio de Janeiro summit\n| date = 16–19 November 2024<ref>{{Cite web |title=x}}</ref>\n}}';
  assert.equal(preferOwnDates(g20, () => 'g', new Map([['g', g20Article]]))[0].date, '2024-11-18');
  // F3 (the review of 17 November 2026): only a summit's own article is a second word on its date. A row whose only
  // matching link is the list itself ("ASEAN Summit" matches /ASEAN Summits?$/), or a list with no links at all, takes
  // the list as its source, and the list's own infobox (if it had a date) must not move it.
  assert.equal(ownArticle(g20[0], 'List of G20 summits'), '2024 G20 Rio de Janeiro summit');
  const back = eventsFromList(`{| class="wikitable"
|-
| 99th (a fixture) || 1–2 December 2026 || [[Manila]] || [[ASEAN Summit]]
|}`, { article: 'ASEAN Summit', link: /ASEAN Summits?$/, today: '2026-11-17' });
  assert.equal(back.length, 1);
  assert.equal(ownArticle(back[0], 'ASEAN Summit'), null, `the list itself (${back[0].source}) is not the row's own article`);
  const euco = eventsFromList(`{| class="wikitable"
|-
| 2026 || 1–2 December 2026 || Brussels
|}`, { article: 'List of European Council meetings', title: 'European Council meeting', country: 'European Union', today: '2026-11-17' });
  assert.equal(euco.length, 1);
  assert.equal(ownArticle(euco[0], 'List of European Council meetings'), null, 'a row with no link of its own');
  assert.equal(ownArticle({ source: 'https://www.g20.org/' }, 'List of G20 summits'), null, 'an official page is not an article');
  assert.equal(ownArticle({ source: 'https://en.wikipedia.org/wiki/2026_ASEAN_Summits' }, 'ASEAN Summit'), '2026 ASEAN Summits');
});

test('electoral calendars: elections by day and round, month-only votes expected, dependencies left out, undated votes listed', () => {
  const page = `==October==
* 25 October:
** [[Elections in Bulgaria|Bulgaria]], [[2026 Bulgarian presidential election|President (1st round)]]<ref>[https://example.com BNT]</ref>
** [[Elections in Brazil|Brazil]], [[2026 Brazilian general election|President (2nd round)]]
==November==
* 1 November: [[Elections in Bulgaria|Bulgaria,]] [[2026 Bulgarian presidential election|President (2nd round)]]
* 3 November:
** [[Elections in Guam|''Guam'']], [[2026 Guam gubernatorial election|''Governor'']]
** [[Elections in the United States|United States]], [[2026 United States Senate elections|Senate]] and [[2026 United States House of Representatives elections|House of Representatives]]
* 6 December ''[[Elections in Northern Cyprus|Northern Cyprus]], [[2026 Northern Cypriot parliamentary election|Assembly]]''
==December==
* December: [[Elections in the Gambia|Gambia]], [[2026 Gambian presidential election|President]]
==Unknown date==
* [[Elections in Italy|Italy]], [[Next Italian general election|Chamber of Deputies and Senate]]
==Indirect elections==
* 9 December: [[Elections in Switzerland|Switzerland]], [[2026 Swiss Federal Council election|Federal Council]]`;
  const { events, unknown } = ballotsFromCalendar(page, 2026);
  assert.deepEqual(events.map(e => [e.date, e.country, e.title, e.status]), [
    ['2026-10-25', 'Bulgaria', '2026 Bulgarian presidential election (first round)', 'declared'],
    ['2026-10-25', 'Brazil', '2026 Brazilian general election (second round)', 'declared'],
    ['2026-11-01', 'Bulgaria', '2026 Bulgarian presidential election (second round)', 'declared'],
    ['2026-11-03', 'United States', '2026 United States Senate elections', 'declared'],
    ['2026-11-03', 'United States', '2026 United States House of Representatives elections', 'declared'],
    ['2026-12-01', 'The Gambia', '2026 Gambian presidential election (date to be confirmed)', 'tentative'],
  ]);
  assert.equal(events.at(-1).precision, 'month');
  assert.deepEqual([...unknown], ['Next Italian general election']);
});

test('elections outlook: one record per vote with the best date; expected events held or dropped once past', () => {
  const ev = (via, date, country, title, more = {}) => ({ via, date, country, title, type: 'election', status: 'declared', precision: 'day', source: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`, ...more });
  const atlas = (date, country, title, iso, more = {}) => ev('atlas', date, country, title, { source: `https://political-atlas.pages.dev/#${iso}`, ...more });
  const month = { status: 'tentative', precision: 'month' };
  const merged = mergeBallots([
    ev('retro', '2027-06-30', 'Grenada', '2026 Grenadian general election'),          // a deadline; the calendar has the day
    ev('list', '2026-11-05', 'Grenada', '2026 Grenadian general election'),
    ev('retro', '2027-09-30', 'Italy', 'Next Italian general election'),              // the calendar has no date yet
    ev('retro', '2027-11-01', 'Nicaragua', '2026 Nicaraguan general election'),       // the 1st of a month, unconfirmed
    ev('retro', '2027-12-31', 'Malta', 'Next Maltese general election'),              // a deadline, unconfirmed
    ev('retro', '2024-12-01', 'Croatia', '2024–25 Croatian presidential election'),   // before the calendars start
    ev('list', '2025-01-12', 'Croatia', '2024–25 Croatian presidential election (second round)', { source: ev('', '', '', '2024–25 Croatian presidential election').source }),
    ev('list', '2027-03-01', 'Estonia', 'Next Estonian parliamentary election (date to be confirmed)', { ...month, source: ev('', '', '', 'Next Estonian parliamentary election').source }),
    ev('retro', '2027-03-07', 'Estonia', 'Next Estonian parliamentary election'),
    ev('list', '2027-06-27', 'Guatemala', '2027 Guatemalan general election'),
    atlas('2027-06-01', 'Guatemala', 'General election (date to be confirmed)', 'GTM', month),
    atlas('2027-03-01', 'Netherlands', 'Provincial / Senate elections (date to be confirmed)', 'NLD', month),
    ev('retro', '2026-11-29', 'Spain', '2026 Spanish general election'),
    atlas('2026-11-29', 'Spain', 'Snap general election', 'ESP'),
    atlas('2026-09-20', 'Russia', 'State Duma election', 'RUS'),
    ev('retro', '2026-09-20', 'Soviet Union / Russia', '2026 Russian legislative election'),
  ], { today: '2026-10-28', undated: new Set([ev('', '', '', 'Next Italian general election').source]), calendarsFrom: 2025 });
  assert.deepEqual(merged.map(e => [e.date, e.country, e.title, e.status]), [
    ['2026-11-05', 'Grenada', '2026 Grenadian general election', 'declared'],
    ['2027-11-01', 'Nicaragua', '2026 Nicaraguan general election (date to be confirmed)', 'tentative'],
    ['2027-12-01', 'Malta', 'Next Maltese general election (date to be confirmed)', 'tentative'],
    ['2024-12-01', 'Croatia', '2024–25 Croatian presidential election', 'declared'],
    ['2025-01-12', 'Croatia', '2024–25 Croatian presidential election (second round)', 'declared'],
    ['2027-03-07', 'Estonia', 'Next Estonian parliamentary election', 'declared'],
    ['2027-06-27', 'Guatemala', '2027 Guatemalan general election', 'declared'],
    ['2027-03-01', 'Netherlands', 'Provincial / Senate elections (date to be confirmed)', 'tentative'],
    ['2026-11-29', 'Spain', '2026 Spanish general election', 'declared'],
    ['2026-09-20', 'Soviet Union / Russia', '2026 Russian legislative election', 'declared'],
  ]);
  const expected = (date, title, precision = 'day') => ({ date, title, status: 'tentative', precision });
  const resolved = resolveExpected([
    expected('2026-10-25', 'General election (second round if needed)'), // may not have happened: dropped
    expected('2026-10-27', 'Knesset election'),                          // its day has passed: held
    expected('2026-09-01', 'Senate election (date to be confirmed)', 'month'),
    expected('2026-10-01', 'Local elections (date to be confirmed)', 'month'), // this month: still expected
    expected('2026-12-01', 'General election (date to be confirmed)', 'month'),
  ], '2026-10-28');
  assert.deepEqual(resolved.map(e => [e.date, e.status]), [['2026-10-27', 'declared'], ['2026-10-01', 'tentative'], ['2026-12-01', 'tentative']]);
});

test('Political Atlas: national elections by day or month, hedged ones expected, the year-only and local ones left out', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-'));
  try {
    mkdirSync(join(dir, 'data/countries'), { recursive: true });
    writeFileSync(join(dir, 'data/manifest.json'), JSON.stringify({ files: ['countries/test.json'] }));
    writeFileSync(join(dir, 'data/countries/test.json'), JSON.stringify([
      { iso3: 'BGR', name: 'Bulgaria', lastVerified: '2026-10-26', elections: [
        { name: 'Presidential election (1st round)', date: '2026-10-25', status: 'held', note: 'Official results pending.' },
        { name: 'Presidential runoff (if needed)', date: '2026-11-01', status: 'upcoming' }] },
      { iso3: 'HTI', name: 'Haiti', lastVerified: '2026-10-20', elections: [
        { name: 'General election (second round, planned)', date: '2026-12', status: 'upcoming' },
        { name: 'Inauguration of elected president (target)', date: '2027-02-07', status: 'upcoming' }] },
      { iso3: 'ITA', name: 'Italy', elections: [{ name: 'General election (latest)', date: '2027', status: 'upcoming' }] },
      { iso3: 'GBR', name: 'United Kingdom', elections: [{ name: 'Scottish, Welsh & English local elections', date: '2026-05-07', status: 'held' }] },
      { iso3: 'JPN', name: 'Japan', elections: [{ name: 'LDP leadership election', date: '2027-09', status: 'upcoming' }] },
    ]));
    const list = atlasElections(dir);
    assert.deepEqual(list.map(e => [e.date, e.country, e.title, e.type, e.status]), [
      ['2026-10-25', 'Bulgaria', 'Presidential election (1st round)', 'election', 'declared'],
      ['2026-11-01', 'Bulgaria', 'Presidential runoff (if needed)', 'election', 'tentative'],
      ['2026-12-01', 'Haiti', 'General election (second round, planned; date to be confirmed)', 'election', 'tentative'],
      ['2027-02-07', 'Haiti', 'Inauguration of elected president (target)', 'inauguration', 'tentative'],
      ['2027-09-01', 'Japan', 'LDP leadership election (date to be confirmed)', 'party', 'tentative'],
    ]);
    assert.equal(list[0].source, 'https://political-atlas.pages.dev/#BGR');
    assert.equal(list[0].summary, 'Official results pending. Political Atlas, checked 26 October 2026.');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('build guard: a type of event that would lose more than half of its records stops the build', () => {
  const of = (type, n) => Array.from({ length: n }, () => ({ type }));
  assert.deepEqual(lostTypes([...of('summit', 649), ...of('vote', 30), ...of('treaty', 10)], [...of('summit', 12), ...of('vote', 15), ...of('treaty', 0)]), ['summit 649 → 12']);
  assert.deepEqual(lostTypes(of('court', 77), of('court', 39)), []);
  assert.deepEqual(lostTypes(of('court', 77), []), ['court 77 → 0']);
  // The same rule on plain counts, which the other modules' builds use with their own share to keep.
  assert.deepEqual(lostCounts({ rows: 100, few: 5 }, { rows: 89, few: 0 }, { keep: 0.9 }), ['rows 100 → 89']);
  assert.deepEqual(lostCounts({ rows: 100 }, { rows: 90 }, { keep: 0.9 }), []);
  assert.deepEqual(lostCounts({ rows: 30 }, {}), ['rows 30 → 0']);
});

test('build guard: a source that feeds only the news or the outlook stops the build too', () => {
  const of = (n, type, date, more = {}) => Array.from({ length: n }, () => ({ type, date, ...more }));
  const days = { from: '2026-01-01', today: '2026-10-28', to: '2028-04-28' };
  const archive = of(300, 'court', '1999-05-01'), news = of(30, 'court', '2026-05-01', { ref: 'https://example.com/report' }), outlook = of(15, 'summit', '2027-03-01');
  const before = [...archive, ...news, ...outlook];
  assert.deepEqual(lostEvents(before, before, days), []);
  // The Current events portal fails: 30 of 330 court rulings go, which the whole history does not notice.
  assert.deepEqual(lostTypes(before, [...archive, ...outlook]), []);
  assert.deepEqual(lostEvents(before, [...archive, ...outlook], days), ['court 30 → 0 since 2026-01-01', 'news items 30 → 0']);
  // Wikipedia's lists fail: the outlook loses its summits (15 are too few for the whole-history count to look at).
  assert.deepEqual(lostEvents(before, [...archive, ...news], days), ['summit 15 → 0 in the outlook to 2028-04-28']);
  // On the calendar as built: rebuilt unchanged, nothing is lost; rebuilt without its news items, the build stops.
  const built = { from: [shiftMonths(GENERATED, -6), '2026-01-01'].sort()[0], today: GENERATED, to: shiftMonths(GENERATED, 18) };
  assert.deepEqual(lostEvents(ALL, ALL, built), []);
  const lost = lostEvents(ALL, ALL.filter(e => !e.ref), built);
  assert.ok(lost.some(x => /^news items \d+ → 0$/.test(x)) && lost.some(x => / since \d{4}-\d{2}-\d{2}$/.test(x)), lost.join(', '));
});

test('build guard: refuseIfLost exits 1 before anything is written, unless --allow-drop', () => {
  const guard = JSON.stringify(new URL('../calendar/scripts/guard.mjs', import.meta.url).href);
  const run = (...args) => spawnSync(process.execPath, ['--input-type=module', '-e',
    `import { refuseIfLost } from ${guard}; refuseIfLost(process.argv.includes('nothing') ? [] : ['summit 649 → 12']); console.log('written');`, '--', ...args], { encoding: 'utf8' });
  const stopped = run(), allowed = run('--allow-drop'), clean = run('nothing');
  assert.equal(stopped.status, 1); assert.equal(stopped.stdout, ''); assert.match(stopped.stderr, /Not written: summit 649 → 12\. A source probably failed; --allow-drop writes anyway\./);
  assert.equal(allowed.status, 0); assert.equal(allowed.stdout.trim(), 'written'); assert.match(allowed.stderr, /Writing despite: summit 649 → 12 \(--allow-drop\)/);
  assert.equal(clean.status, 0); assert.equal(clean.stdout.trim(), 'written'); assert.doesNotMatch(clean.stderr, /Not written|Writing despite/);
});

test('calendar data: seventeen types, clean records, the new types in the last six months, the outlook and the archive', () => {
  for (const e of ALL) {
    assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/, JSON.stringify(e));
    assert.ok(TYPES.includes(e.type), `unknown type ${e.type}`);
    assert.ok(['declared', 'tentative'].includes(e.status), `status ${e.status}`);
    assert.ok(e.title && e.country, JSON.stringify(e));
    assert.ok(!/�/.test(e.title), `broken character in ${e.title}`);
    if (e.ref) assert.ok(/^https?:\/\//.test(e.ref) && e.summary, `news item without its report or text: ${e.title}`);
  }
  assert.equal(new Set(ALL.map(e => e.date + '|' + e.title)).size, ALL.length, 'one record per date and title');
  const count = (list, t) => list.filter(e => e.type === t).length;
  const past = ALL.filter(e => e.date >= shiftMonths(GENERATED, -6) && e.date <= GENERATED);
  const ahead = ALL.filter(e => e.date > GENERATED && e.date <= shiftMonths(GENERATED, 18));
  const archive = ALL.filter(e => e.date < '2026-01-01');
  for (const t of NEW_TYPES) assert.ok(count(past, t) >= 1, `${t} in the last six months: ${count(past, t)}`);
  for (const t of ['summit', 'referendum']) assert.ok(count(ahead, t) >= 1, `${t} in the 18-month outlook: ${count(ahead, t)}`);
  for (const t of NEW_TYPES) assert.ok(count(archive, t) >= 1, `${t} before 2026: ${count(archive, t)}`);
  // Existing types keep their history.
  for (const t of ['election', 'leader', 'coup', 'conflict', 'assassination', 'crisis', 'treaty']) assert.ok(count(archive, t) >= 50, `${t} before 2026: ${count(archive, t)}`);
  // The elections outlook is built, not kept by hand: dozens of elections, from Wikipedia's electoral calendars and the
  // Political Atlas, each linking to its source; one known only to the month is expected on the 1st and says so.
  const elections = ahead.filter(e => e.type === 'election');
  assert.ok(elections.length >= 25, `elections in the 18-month outlook: ${elections.length}`);
  assert.ok(elections.some(e => /en\.wikipedia\.org/.test(e.source)) && elections.some(e => /^https:\/\/political-atlas\.pages\.dev\/#[A-Z]{3}$/.test(e.source)), 'elections from both sources');
  for (const e of ALL.filter(e => /date to be confirmed/.test(e.title))) assert.ok(e.status === 'tentative' && e.date.endsWith('-01'), `${e.date} ${e.title}`);
  // Nothing stays "expected" once its day has passed (a month-only entry, once its month has).
  assert.deepEqual(ALL.filter(e => e.status === 'tentative' && e.date.slice(0, 7) < GENERATED.slice(0, 7)).map(e => `${e.date} ${e.title}`), []);
  assert.deepEqual(ALL.filter(e => e.status === 'tentative' && e.date < GENERATED && !/date to be confirmed/.test(e.title)).map(e => `${e.date} ${e.title}`), []);
  // UCDP's interstate conflicts are named without "Government of", and placed where they were fought.
  assert.deepEqual(ALL.filter(e => /Government of/.test(e.title) && e.type === 'conflict').map(e => e.title), []);
  assert.equal(ALL.find(e => e.date === '2003-03-23' && e.type === 'conflict' && /– Iraq/.test(e.title))?.country, 'Iraq');
});

// ---- the page (pageTest: left out with PRP_PAGES=0) --------------------------------------------------------------
async function withPage(fn, { width = 1300, dark = false } = {}) {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await fn(page);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

test('Historical Calendar: Feb 2022 shows the invasion of Ukraine; highlighting and the year view work', pageTest, async () => {
  await withPage(async page => {
    await page.goto(`${BASE}/q/calendar.html?period=2020s&month=2022-02`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.eventrow', { timeout: 20000 });
    const feb = await page.locator('#eventrows').innerText();
    const filters = await page.locator('#filters .filter').count();
    const title = await page.locator('#hero-title').innerText();
    const suite = await page.evaluate(() => document.documentElement.dataset.suite);
    // "See more" opens the event's full plain-text account in a pop-out.
    await page.locator('#eventrows .eventrow', { hasText: 'Russia launches full-scale invasion' }).locator('[data-more]').click();
    await page.waitForFunction(() => document.querySelectorAll('#modal-body p').length > 2, null, { timeout: 15000 });
    const modalText = await page.locator('#modal-body').innerText();
    await page.click('#modal-close');
    await page.fill('#countrypick', 'Ukraine');
    await page.click('#countryadd');
    const countries = new Set(await page.locator('.eventcountry').allInnerTexts().then(t => t.map(x => x.split(' · ')[0])));
    await page.click('.viewbtn[data-view=year]');
    const months = await page.locator('.ymonth').count();
    assert.match(feb, /Russia launches full-scale invasion of Ukraine/);
    assert.equal(title, 'Historical Calendar');
    assert.equal(suite, 'rs');
    assert.ok(modalText.length > 200, `pop-out text: ${modalText.length} chars`);
    assert.equal(filters, TYPES.length + 1);
    assert.deepEqual([...countries], ['Ukraine']);
    assert.equal(months, 12);
    assert.match(page.url(), /countries=Ukraine/);
  });
});

// A month in the realtime window with both resignations and court rulings, from the data the server should be serving.
const MONTH = (() => {
  const from = shiftMonths(GENERATED, -6), by = new Map();
  for (const e of ALL) if (e.date >= from && e.date <= GENERATED && (e.type === 'resignation' || e.type === 'court')) {
    const m = e.date.slice(0, 7), x = by.get(m) || by.set(m, { resignation: 0, court: 0 }).get(m);
    x[e.type]++;
  }
  return [...by].filter(([, x]) => x.resignation && x.court).sort((a, b) => (b[1].resignation + b[1].court) - (a[1].resignation + a[1].court))[0]?.[0];
})();

test('Realtime Calendar: type chips count, filter (one or several), link and legend the new event types', pageTest, async () => {
  assert.ok(MONTH, 'a month with resignations and court rulings in the last six months');
  await withPage(async page => {
    await page.goto(`${BASE}/q/calendar.html?period=contemporary&month=${MONTH}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.eventrow', { timeout: 20000 });
    const chips = await page.locator('#filters .filter').allInnerTexts();
    for (const label of ['Referendums', 'Summits & state visits', 'Parliamentary votes', 'Court rulings', 'Resignations', 'Protests & strikes', 'Ceasefires & peace talks', 'Sanctions', 'Party contests & congresses', 'Inaugurations & swearing-in'])
      assert.ok(chips.some(c => c.startsWith(label)), `chip ${label}`);
    // Every chip pairs a coloured, shaped mark with the type's name and a count.
    assert.ok(chips.every(c => /\d$/.test(c.trim())), chips.join(' | '));
    assert.equal(await page.locator('#filters .filter:not([data-filter=all]) .eventdot').count(), TYPES.length);
    // A lower court's ruling is tagged with its level ("Trial court ruling"): one type with the apex courts' rulings.
    const tags = async () => new Set((await page.locator('#eventrows .eventrow > .tag').allInnerTexts()).map(t => t.trim().toLowerCase().replace(/^(?:appeal|trial|lower) court ruling$/, 'court ruling')));
    await page.click('#filters .filter[data-filter=resignation]');
    assert.deepEqual([...await tags()], ['resignation']);
    assert.match(page.url(), /types=resignation/);
    assert.equal(await page.getAttribute('#filters .filter[data-filter=resignation]', 'aria-pressed'), 'true');
    await page.click('#filters .filter[data-filter=court]');
    assert.deepEqual([...await tags()].sort(), ['court ruling', 'resignation']);
    assert.match(page.url(), /types=resignation%2Ccourt|types=resignation,court/);
    const legend = await page.locator('#legend-types').innerText();
    assert.match(legend, /Resignations/);
    assert.match(legend, /Court rulings/);
    const tooltip = await page.locator('.day[role=button]').first().getAttribute('title');
    assert.match(tooltip, /\((?:Resignation|(?:Appeal court |Trial court |Lower court |Court )ruling)\)/i);
    await page.click('#filters .filter[data-filter=all]');
    assert.ok((await tags()).size > 2, 'All events shows every type again');
    assert.doesNotMatch(page.url(), /types=/);
    // A news item's pop-out names the report it comes from.
    const news = page.locator('#eventrows .eventrow', { hasText: /resigns/i }).first();
    await news.locator('[data-more]').click();
    await page.waitForSelector('#modal:not([hidden])');
    assert.match(await page.locator('#modal-meta').innerText(), /RESIGNATION|Resignation/);
    await page.click('#modal-close');
  });
});

test('Realtime Calendar: ?types= opens with those types; marks take the categorical colours in light and dark', pageTest, async () => {
  const colour = async page => page.locator('#filters .filter[data-filter=court] .eventdot').evaluate(el => getComputedStyle(el).backgroundColor);
  let light, dark;
  await withPage(async page => {
    await page.goto(`${BASE}/q/calendar.html?period=contemporary&month=${MONTH}&types=court`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.eventrow', { timeout: 20000 });
    assert.deepEqual([...new Set((await page.locator('#eventrows .eventrow > .tag').allInnerTexts()).map(t => t.trim().toLowerCase().replace(/^(?:appeal|trial|lower) court ruling$/, 'court ruling')))], ['court ruling']);
    light = await colour(page);
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    dark = await colour(page);
  });
  assert.ok(light && dark && light !== dark, `court mark: light ${light}, dark ${dark}`);
});

// The data carries a lower court's level from the next daily refresh; the page is checked on the served data with one
// court ruling given a level, as the build writes it.
test('Realtime Calendar: a lower court\'s ruling is labelled with the court\'s level; an apex court\'s is not', pageTest, async () => {
  const court = ALL.filter(e => e.type === 'court' && e.date.slice(0, 7) === MONTH);
  assert.ok(court.length >= 2, `two court rulings in ${MONTH}`);
  const lower = court.find(e => !e.level) || court[0];
  await withPage(async page => {
    await page.route(/\/calendar\/data\/2020s\.json/, async route => {
      const body = await (await route.fetch()).json();
      for (const e of body.events) if (e.type === 'court' && e.date === lower.date && e.title === lower.title) e.level = 'trial court';
      await route.fulfill({ json: body });
    });
    await page.goto(`${BASE}/q/calendar.html?period=contemporary&month=${MONTH}&types=court`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.eventrow', { timeout: 20000 });
    const row = page.locator('#eventrows .eventrow', { hasText: lower.title.slice(0, 40) }).first();
    assert.equal((await row.locator('.tag').innerText()).trim().toLowerCase(), 'trial court ruling');
    const others = (await page.locator('#eventrows .eventrow > .tag').allInnerTexts()).map(t => t.trim().toLowerCase());
    assert.ok(others.includes('court ruling'), others.join(' | '));
    await row.locator('[data-more]').click();
    await page.waitForSelector('#modal:not([hidden])');
    assert.match(await page.locator('#modal-meta').innerText(), /^Trial court ruling · /i);
  });
});

test('Realtime Calendar fits a phone: no horizontal scroll at 360px', pageTest, async () => {
  await withPage(async page => {
    await page.goto(`${BASE}/q/calendar.html?period=contemporary&month=${MONTH}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#filters .filter', { timeout: 20000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  }, { width: 360 });
});

test('Realtime Calendar: upcoming elections come from the daily build, with no hand-kept list or snapshot archive', pageTest, async () => {
  // The first expected election from the Political Atlas, known only to the month.
  const atlas = ALL.find(e => e.date > GENERATED && e.type === 'election' && /political-atlas\.pages\.dev/.test(e.source || '') && /date to be confirmed/.test(e.title));
  assert.ok(atlas, 'an expected Political Atlas election in the outlook');
  await withPage(async page => {
    await page.goto(`${BASE}/q/calendar.html?period=contemporary&month=${atlas.date.slice(0, 7)}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.eventrow', { timeout: 20000 });
    await page.waitForFunction(() => !/checking/.test(document.querySelector('#status-calendar').textContent));
    const row = page.locator('#eventrows .eventrow', { hasText: atlas.title });
    const meta = await page.locator('#hero-meta').innerText();
    assert.equal(await row.count(), 1);
    assert.match(await row.locator('.tag').innerText(), /expected/i);
    assert.equal(await row.locator('.eventname a').getAttribute('href'), atlas.source);
    assert.doesNotMatch(meta, /snapshot|Supabase|editorial/i);
    assert.match(meta, /Daily build · (up to date|overdue)/);
    assert.equal(await page.locator('#snapshot-date').count(), 0);
  });
});

/* ---- its summary (integration/scripts/heads.mjs), written by the build with the store and committed with it; checked
   here too, so a refresh never commits one out of step. */
import { checkHeads as checkSummaries } from '../integration/scripts/heads.mjs';
test('upcoming.json (the Dashboard\'s next events) is in step with its store (integration/scripts/heads.mjs)', () => {
  assert.deepEqual(checkSummaries('calendar/data/2020s.json'), [], 'run node integration/scripts/heads.mjs calendar/data/2020s.json');
});

/* ---- one event by its address (?event=<key>): the Dashboard's "Upcoming" lines open their event (13 November 2026) */
import { eventKey as headsEventKey } from '../integration/scripts/heads.mjs';
test('the page\'s eventKey is an exact copy of heads.mjs\'s, and gives every event a key of its own', () => {
  const src = readFileSync(new URL('../q/calendar.html', import.meta.url), 'utf8');
  const copy = /function eventKey\(e\) \{[\s\S]*?\n\}/.exec(src)?.[0];
  assert.ok(copy, 'q/calendar.html has eventKey');
  const pageKey = new Function(`${copy}; return eventKey;`)();
  const all = ['2020s', '2010s'].flatMap(d => JSON.parse(readFileSync(new URL(`../calendar/data/${d}.json`, import.meta.url), 'utf8')).events);
  for (const e of all) assert.equal(pageKey(e), headsEventKey(e), e.title);
  const upcoming = JSON.parse(readFileSync(new URL('../calendar/data/upcoming.json', import.meta.url), 'utf8'));
  assert.equal(new Set(upcoming.events.map(e => e.key)).size, upcoming.events.length, 'upcoming keys are unique');
  for (const e of upcoming.events) assert.deepEqual(Object.keys(e), ['key', 'date', 'country', 'title', 'type', 'status']);
});
test('Realtime Calendar: ?event= opens that event on its month; a gone one leaves a plain note; closing drops it from the address', pageTest, async () => {
  const upcoming = JSON.parse(readFileSync(new URL('../calendar/data/upcoming.json', import.meta.url), 'utf8'));
  const e = upcoming.events.find(x => x.date >= new Date().toISOString().slice(0, 10) && x.type === 'election') || upcoming.events.at(-1);
  await withPage(async page => {
    await page.goto(`${BASE}/q/calendar.html?period=contemporary&event=${e.key}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#modal:not([hidden])', { timeout: 20000 });
    assert.equal(await page.locator('#modal-title').innerText(), e.title);
    assert.equal(await page.locator('#monthpick').inputValue(), e.date.slice(0, 7), 'on the event\'s month');
    assert.equal(await page.evaluate(() => new URLSearchParams(location.search).get('event')), e.key, 'the address keeps it while it is open');
    await page.click('#modal-close');
    assert.equal(await page.evaluate(() => new URLSearchParams(location.search).get('event')), null, 'closed: the address lets it go');
    assert.equal(await page.locator('#event-gone').isHidden(), true);
    // A renamed event: the same date and country, another title, is still found when only one event has both.
    const same = upcoming.events.filter(x => x.date === e.date && x.country === e.country);
    if (same.length === 1) {
      await page.goto(`${BASE}/q/calendar.html?period=contemporary&event=${e.key.replace(/~[^~]*$/, '~an-old-title')}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#modal:not([hidden])', { timeout: 20000 });
      assert.equal(await page.locator('#modal-title').innerText(), e.title);
    }
    await page.goto(`${BASE}/q/calendar.html?period=contemporary&event=2027-03-09~narnia~a-vote-that-never-was`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#event-gone:not([hidden])', { timeout: 20000 });
    assert.equal(await page.locator('#event-gone').innerText(), 'That event is no longer in the calendar: it may have been renamed or moved.');
    assert.equal(await page.locator('#modal').isHidden(), true);
    assert.equal(await page.locator('#monthpick').inputValue(), '2027-03', 'the month it was on');
  });
});

// 14 November 2026: an address with an impossible date (?month=2026-99, or an event key dated 2026-99-01) left an empty
// calendar. It opens on the current month (the browser's own, as the page's is) with a plain note.
test('Calendars: an impossible month or event date opens the current month with a plain note', pageTest, async () => {
  await withPage(async page => {
    const current = () => page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
    for (const [query, note] of [
      ['period=history&month=2026-99', 'There is no month 2026-99, so the calendar opens on the current month.'],
      ['period=contemporary&month=2026-00', 'There is no month 2026-00, so the calendar opens on the current month.'],
      ['period=history&event=2026-99-01~x~y', 'That event is no longer in the calendar: it may have been renamed or moved.'],
      ['period=contemporary&event=2026-02-30~x~y', 'That event is no longer in the calendar: it may have been renamed or moved.'],
    ]) {
      await page.goto(`${BASE}/q/calendar.html?${query}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#event-gone:not([hidden])', { timeout: 20000 });
      assert.equal(await page.locator('#event-gone').innerText(), note, query);
      assert.equal(await page.locator('#monthpick').inputValue(), await current(), `${query}: the current month`);
      assert.doesNotMatch(await page.locator('#monthlabel').innerText(), /Invalid/, query);
      assert.equal(await page.locator('#days .day .num').count(), 42, `${query}: a calendar, not an empty grid`);
    }
    // A month that exists opens as before, with no note.
    await page.goto(`${BASE}/q/calendar.html?period=history&month=1999-07`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('#monthpick')?.value === '1999-07', null, { timeout: 20000 });
    assert.equal(await page.locator('#event-gone').isHidden(), true);
  });
});

// Review of 12 November 2026: an event's own date and the date of its record were not told apart. The pop-out names
// both: the event's date, and when its record was last rebuilt from its sources (its decade file's own build time).
test('Historical Calendar: an event names its own date and, apart, when its record was rebuilt', pageTest, async () => {
  const d = JSON.parse(readFileSync(new URL('../calendar/data/1990s.json', import.meta.url), 'utf8'));
  const e = d.events.find(x => x.status !== 'tentative' && x.summary), long = s => new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  await withPage(async page => {
    await page.route('**/calendar/data/1990s.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...d, generated: '2026-01-02T05:23:00.000Z' }) }));
    const key = (await import('../integration/scripts/heads.mjs')).eventKey(e);
    await page.goto(`${BASE}/q/calendar.html?period=history&event=${key}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#modal:not([hidden]) .record-dates', { timeout: 20000 });
    assert.match(await page.locator('#modal-meta').innerText(), /Event date/i);
    assert.equal(await page.locator('#modal .record-dates').innerText(), `Event date: ${long(e.date)}. Record last rebuilt from its sources: 2 January 2026, in the calendar's daily build.`);
    assert.match(await page.locator('#hero-meta').innerText(), /Records rebuilt/i);
  });
});

// MP-11 fixer (20 November 2026): Archigos's terms line stands where the calendars name it as a source of past events.
test('page file: the Sources give Archigos’s terms line beside the Political Retrospective', () => {
  const html = readFileSync(new URL('../q/calendar.html', import.meta.url), 'utf8');
  assert.ok(html.includes('Political Retrospective (Archigos and Wikidata) for new leaders, coups, elections and referendums (leaders to 2015 and how they took and left office: Archigos 4.1, which states no licence; kept until VM’s owner decides);'));
});

// Build 8 of ChatGPT's page reviews (25 November 2026), with the second readers' mendings: the Historical Calendar's
// five faults, and the Navajo Nation votes that left the Political Retrospective's data (hp-retrospective d32a2e1) and so
// leave the calendar. The tests are here, not in a file of their own, so that the daily refresh runs them before it
// commits: a portal line reworded on Wikipedia, which a correction then misses, stops that day's commit and no more.
// The portal lines below are Wikipedia's "Portal:Current events" as it read on 25 and 26 November 2026 (wikitext).
const portalDay = (date, category, heading, body) => parseDay(date, `'''${category}'''\n*${heading}\n**${body}`);
const corrected = items => applyCorrections(eventsFromItems(items), items).events;
const PROTEST = portalDay('2026-11-15', 'Law and crime', '[[2026 ASEAN Summits]], [[Protests against Donald Trump]]',
  "[[Philippines|Philippine]] [[Philippine National Police|police]] arrest at least 287 people during nationwide protests against the potential signing of a ''[[Pax Silica]]'' deal with the [[United States]] coinciding with the 49th [[ASEAN Summit]] in [[Metro Manila]]. Police also report that 15 officers sustained injuries during demonstrations. [https://www.gmanetwork.com/news/topstories/metro/1009656/pnp-defends-response-to-asean-summit-protests/story/ (GMA News Online)]");
const HUANG = portalDay('2026-11-12', 'Business and economy', '[[Jensen Huang spying scandal]]',
  "[[Jensen Huang]] resigns as [[chief executive officer]] (CEO) and president of [[Nvidia]] and leaves the company's [[Board of directors|board]] following reports of two [[extramarital affair]]s, including one involving a suspected [[China|Chinese]] [[Chinese intelligence activity abroad|intelligence agent]]. [[Chief financial officer]] [[Colette Kress]] becomes interim CEO. [https://www.afp.com/en/nvidia-ceo-jensen-huang-resigns (AFP)]");
const REINSTATED = portalDay('2026-11-23', 'Business and economy', '[[Jensen Huang scandal]], [[Chinese intelligence activity abroad]]',
  "[[Nvidia]] reinstates [[Jensen Huang]] as [[president (corporate title)|president]] and [[chief executive officer]] less than two weeks after he resigned following revelations of an [[affair]] with [[Alice Huang (executive)|Alice Huang]], who is suspected by [[United States Intelligence Community|U.S. intelligence]] of [[espionage|spying]] for [[China]]. [https://www.cbsnews.com/news/nvidia-reinstates-jensen-huang-ceo/ (CBS)]");
const INDEPAZ = portalDay('2026-11-15', 'Armed conflicts and attacks', '[[Colombian conflict]]',
  "A report released by the ''Human Rights and Conflict Dynamics Observatory of Indepaz'' confirms that 45 [[community leader]]s and [[human rights]] activists, eight former [[Revolutionary Armed Forces of Colombia|FARC]] commanders who signed the [[Colombian peace process|2016 peace deal]] and 87 more people were killed in [[Colombia]] since the beginning of [[Abelardo de la Espriella]]'s mandate in August 2026. [https://www.democrata.es/en/international/they-warn-of-45-social-leaders-murdered-in-the-first-100-days-of-de-la-espriella-s-government/amp/ (Democrata)]");
const ALLIANA = portalDay('2026-11-06', 'Politics and elections', '[[2026 Paraguay banking crisis]]',
  "[[Vice President of Paraguay|Vice President]] [[Pedro Alliana]] is sworn in as the interim president of Paraguay. [https://www.reuters.com/world/americas/paraguays-alliana-sworn-president-after-pea-impeachment-2026-11-06/ (Reuters)]");
// Wikipedia, "2026 Bulgarian presidential election", its lead as cached on 25 November 2026.
const BULGARIA_LEAD = "Presidential elections were held in Bulgaria on 25 October 2026, with a second round held on 1 November 2026 after no candidate received a majority of the vote in the first round. Incumbent president Iliana Iotova was eligible to run for a full 5 year term. In the end, she won the election with 57.6% of the votes against Andrey Gurov's 39.5%.";

test('front-pages-13: "Philippine police" files the Manila protests under the Philippines, not the United States they name', () => {
  const [e] = corrected(PROTEST);
  assert.equal(e.type, 'protest');
  assert.equal(e.country, 'Philippines');
  assert.equal(countryOf({ text: 'Philippine police arrest at least 287 people during protests against a deal with the United States in Metro Manila.' }), 'Philippines');
  // The Philippine Sea is a sea, not the country: named first, it must not take Japan's place.
  assert.equal(countryOf({ text: 'A typhoon crosses the Philippine Sea towards Japan.' }), 'Japan');
  // The title is the item's own words, not the portal's story heading ("Protests against Donald Trump").
  assert.equal(e.title, 'Philippine police arrest at least 287 people during nationwide protests against the potential signing of a Pax Silica deal with the United States');
  assert.equal(eventsFromItems(PROTEST)[0].title, 'Protests against Donald Trump');
});

test('front-pages-13 and 14: the Nvidia resignation is the United States\', dated 12 November, worded as the announcement of a resignation effective 11 November, and names the reinstatement', () => {
  const [e] = corrected(HUANG);
  assert.equal(e.date, '2026-11-12');
  assert.equal(e.type, 'resignation');
  assert.equal(e.country, 'United States');
  assert.equal(e.source, 'https://en.wikipedia.org/wiki/Jensen_Huang');
  assert.match(e.title, /^Nvidia announces the resignation of Jensen Huang\b.*\beffective 11 November$/);
  assert.match(e.summary, /\baccepted the resignation of Jensen Huang\b.*\bon 11 November, effective immediately\b/);
  assert.match(e.summary, /On 23 November Nvidia announced that its board had reinstated him as president, chief executive and a director\.$/);
  assert.equal(e.ref, 'https://www.afp.com/en/nvidia-ceo-jensen-huang-resigns');
  // Without the correction the classifier files it under China (the only country word in the item).
  assert.equal(eventsFromItems(HUANG)[0].country, 'China');
});

test('front-pages-14: the reinstatement is not an event of its own (neither an inauguration nor a swearing-in); an added item is never doubled', () => {
  assert.deepEqual(corrected(REINSTATED), []);
  assert.ok(!CORRECTIONS.some(c => c.add && c.date === '2026-11-23'));
  const { unused } = applyCorrections([], []);
  assert.equal(unused.length, CORRECTIONS.length, 'a correction that finds nothing changes nothing and is reported');
  // An `add` correction: added once, not added again, and not added when the classifier took the same portal item.
  const ADD = [{ date: '2026-11-23', source: 'https://en.wikipedia.org/wiki/Jensen_Huang', add: { text: /\bNvidia\b[^.;]*\breinstates\b/, country: 'United States', type: 'resignation', title: 'Nvidia reinstates Jensen Huang' } }];
  const once = applyCorrections([], REINSTATED, ADD).events;
  assert.deepEqual(once.map(e => [e.title, e.ref]), [['Nvidia reinstates Jensen Huang', 'https://www.cbsnews.com/news/nvidia-reinstates-jensen-huang-ceo/']]);
  assert.equal(applyCorrections(once, REINSTATED, ADD).events.length, 1);
  const classified = { date: '2026-11-23', title: 'Jensen Huang scandal', type: 'resignation', summary: REINSTATED[0].text };
  assert.deepEqual(applyCorrections([classified], REINSTATED, ADD).events.map(e => e.title), ['Jensen Huang scandal']);
});

test('front-pages-15: a report of killings that names the 2016 peace deal in passing is not a ceasefire; a deal of the news\'s own year is', () => {
  assert.equal(classify(INDEPAZ[0]), null);
  assert.deepEqual(corrected(INDEPAZ), []);
  const type = (text, category = 'Armed conflicts and attacks') => classify({ date: '2026-05-14', category, topics: [], text, links: [], refs: [] })?.type ?? null;
  assert.equal(type('Former rebels that signed the 2016 peace agreement protest in Bogotá.'), null);
  // New deals are still ceasefires, a deal named by the item's own year among them.
  assert.equal(type('The government and the ELN sign a peace agreement in Havana.'), 'ceasefire');
  assert.equal(type('Armenia and Azerbaijan sign the peace treaty in Washington.', 'International relations'), 'ceasefire');
  assert.equal(type('Armenia and Azerbaijan sign the 2026 peace treaty in Washington.', 'International relations'), 'ceasefire');
  assert.equal(type('The government and the ELN sign the 2026 peace agreement in Havana.'), 'ceasefire');
  assert.equal(type('U.S. president Donald Trump announces that Israel and Lebanon have agreed to a 10-day ceasefire.'), 'ceasefire');
});

test('front-pages-16: leads of event articles whose day passed in the last 30 days are fetched again; news items are not', () => {
  const cache = { A: 'Elections are scheduled to be held on 3 November 2026.', B: 'Old.', C: 'Old.', D: 'Old.', E: 'Old.', F: 'Old.' };
  const url = t => `https://en.wikipedia.org/wiki/${t}`;
  const events = [
    { date: '2026-11-03', class: 'retrospective', source: url('A'), summary: cache.A },          // past, lead: again
    { date: '2026-11-07', class: 'wikipedia-list', source: url('B') },                            // past, no summary yet: again
    { date: '2026-11-06', class: 'wikidata', source: url('C'), summary: 'Jane Doe resigned as Minister on 6 November 2026.' }, // the build's own account: no
    { date: '2026-11-15', class: 'wikipedia-news', source: url('D'), summary: 'Old.' },          // the day's news: no
    { date: '2026-10-01', class: 'wikidata', source: url('E'), summary: 'Old.' },                 // more than 30 days ago: no
    { date: '2026-12-01', class: 'wikidata', source: url('F'), summary: 'Old.' },                 // not yet: no
  ];
  assert.equal(REFRESH_DAYS, 30);
  assert.deepEqual(staleTitles(events, cache, '2026-11-25').sort(), ['A', 'B']);
});

test('front-pages-16: an old lead gives way to the one fetched again; the build\'s own account stays; an empty refetch keeps the old lead', () => {
  const url = t => `https://en.wikipedia.org/wiki/${t}`;
  const before = { A: 'Elections are scheduled to be held on 3 November 2026.' };
  const cache = { A: 'Elections were held on 3 November 2026.', C: 'Jane Doe is a politician.', Y: 'Events in the year 1990 in Ruritania.' };
  assert.equal(pickSummary({ source: url('A'), summary: before.A }, cache, before), cache.A);
  assert.equal(pickSummary({ source: url('A') }, cache, before), cache.A);
  assert.equal(pickSummary({ source: url('C'), summary: 'Jane Doe resigned as Minister on 6 November 2026.' }, cache, {}), 'Jane Doe resigned as Minister on 6 November 2026.');
  assert.equal(pickSummary({ source: url('Y') }, cache, {}), '');
  assert.equal(pickSummary({ source: 'https://ucdp.uu.se/conflict/1', summary: 'UCDP records an armed conflict.' }, cache, {}), 'UCDP records an armed conflict.');
  assert.equal(keepLead('A', '', before), false, 'an empty refetch keeps the cached lead');
  assert.equal(keepLead('A', null, before), false, 'a failed fetch changes nothing');
  assert.equal(keepLead('A', 'Elections were held.', before), true);
  assert.equal(keepLead('Z', '', before), true, 'a new article with no lead is cached as empty, so it is not fetched every day');
});

test('front-pages-16: a second round\'s summary starts at the lead\'s sentence about that round; a figure or an abbreviation never splits a sentence', () => {
  const round = { title: '2026 Bulgarian presidential election (second round)' };
  // The lead's first sentence names the second round, so the whole lead comes back, its result (57.6%) and all.
  assert.equal(roundLead(round, BULGARIA_LEAD), BULGARIA_LEAD);
  assert.equal(pickSummary({ ...round, source: 'https://en.wikipedia.org/wiki/2026_Bulgarian_presidential_election' }, { '2026_Bulgarian_presidential_election': BULGARIA_LEAD }, {}), BULGARIA_LEAD);
  assert.equal(roundLead(round, 'Presidential elections were held on 25 October. A runoff was held on 1 November between them.'), 'A runoff was held on 1 November between them.');
  assert.equal(roundLead(round, "Turnout was 33.4% on 25 October. A runoff in St. John's followed. It was won with 57.6%."), "A runoff in St. John's followed. It was won with 57.6%.");
  assert.equal(roundLead({ title: '2026 Bulgarian presidential election' }, 'Held on 25 October. A runoff followed.'), 'Held on 25 October. A runoff followed.');
});

test('front-pages-16: a lead is shortened at a sentence\'s end, not at "St." or "U.S."; the sentence running at 360 characters is finished if it ends by 480', () => {
  // Wikipedia, "2026 Commonwealth Heads of Government Meeting" and "APEC China 2026", read 25 and 26 November 2026.
  const chogm = "The 2026 Commonwealth Heads of Government Meeting, also known as CHOGM 2026, was the 28th Commonwealth Heads of Government Meeting, bringing together leaders and representatives of the 56 member states of the Commonwealth of Nations. It was held in St. John's, Antigua and Barbuda, from 3 to 4 November 2026, with associated events taking place from 1 November. Antigua and Barbuda became the smallest country to have hosted a Commonwealth Heads of Government Meeting.";
  const apec = "The APEC China 2026 was a year-long hosting of the Asia-Pacific Economic Cooperation (APEC) meetings, which concluded with the APEC Economic Leaders' Meeting in November 2026. It will be the third time China hosted the summit, having previously hosted in 2001 and 2014. The sidelines of the meeting featured an unprecedented China–Russia–U.S. Summit, which was issued by a joint statement. Following the conclusion of the APEC summit, the member countries issued the \"Shenzhen Outlook\" declaration.";
  for (const lead of [chogm, apec]) {
    const s = shorten(lead);
    assert.ok(lead.startsWith(s) && s.length <= 480, s);
    assert.match(s, /\.$/);
    assert.doesNotMatch(s, /\b(?:St|U\.S)\.$/, s);
  }
  assert.match(shorten(chogm), /It was held in St\. John's, Antigua and Barbuda, from 3 to 4 November 2026, with associated events taking place from 1 November\./);
  assert.match(shorten(apec), /an unprecedented China–Russia–U\.S\. Summit, which was issued by a joint statement\.$/);
  assert.deepEqual(sentenceEnds("Voters in the fifty U.S. states and St. John's voted. Turnout was 57.6%. Done!"), [53, 72, 78]);
  assert.equal(shorten('Short. Lead.'), 'Short. Lead.');
  assert.match(shorten('word '.repeat(120).trim()), /…$/);
  // A lead that ends at an abbreviation is told from one that ends a sentence, or with "…" (since 26 November 2026 such
  // leads are whole and are not fetched again).
  assert.equal(cutAtAbbreviation('The House elections were held across each of the fifty U.S.'), true);
  assert.equal(cutAtAbbreviation('The meeting was held in St.'), true);
  assert.equal(cutAtAbbreviation('The meeting was held in St. John\'s.'), false);
  assert.equal(cutAtAbbreviation('Turnout was 57.6%.'), false);
  assert.equal(cutAtAbbreviation('A long lead cut at a word…'), false);
});

test('enrich-summaries.mjs runs when called directly, whatever the case of the drive and folders on Windows', () => {
  assert.equal(samePath('C:\\Users\\x\\calendar\\scripts\\enrich-summaries.mjs', 'c:\\users\\x\\calendar\\scripts\\enrich-summaries.mjs', 'win32'), true);
  assert.equal(samePath('/home/x/calendar/scripts/enrich-summaries.mjs', '/home/x/calendar/scripts/enrich-summaries.mjs', 'linux'), true);
  assert.equal(samePath('/home/x/Calendar/enrich-summaries.mjs', '/home/x/calendar/enrich-summaries.mjs', 'linux'), false);
});

test('front-pages-17: Pedro Alliana is sworn in as president of Paraguay, to complete the term to 2028 (as the Political Atlas, named, gives it), not "interim president"', () => {
  const [e] = corrected(ALLIANA);
  assert.equal(e.type, 'inauguration');
  assert.equal(e.country, 'Paraguay');
  assert.equal(e.title, 'Vice-President Pedro Alliana is sworn in as president of Paraguay, to complete the term to 2028');
  assert.doesNotMatch(e.title + ' ' + e.summary, /\binterim\b/);
  assert.match(e.summary, /\bwhich ends in August 2028\. Political Atlas, checked 25 November 2026\.$/);
});

test('the built calendar: the five corrections, the summaries mended, and no Navajo Nation votes (the Retrospective dropped them)', () => {
  assert.deepEqual(ALL.filter(e => /Navajo/.test(e.title)).map(e => `${e.date} ${e.title}`), []);
  const on = (date, re) => ALL.filter(e => e.date === date && re.test(e.title + ' ' + (e.summary || '')));
  assert.deepEqual(on('2026-11-15', /Philippine police/).map(e => [e.country, e.iso3, e.title]), [['Philippines', 'PHL', 'Philippine police arrest at least 287 people during nationwide protests against the potential signing of a Pax Silica deal with the United States']]);
  const huang = on('2026-11-12', /Jensen Huang/);
  assert.deepEqual(huang.map(e => [e.country, e.iso3, e.title]), [['United States', 'USA', 'Nvidia announces the resignation of Jensen Huang as president and chief executive, effective 11 November']]);
  assert.match(huang[0].summary, /\bOn 23 November Nvidia announced that its board had reinstated him\b/);
  assert.deepEqual(on('2026-11-23', /Jensen Huang/).map(e => e.title), []);
  assert.deepEqual(on('2026-11-15', /Indepaz/).map(e => e.type), []);
  const alliana = on('2026-11-06', /Alliana/).filter(e => e.type === 'inauguration');
  assert.deepEqual(alliana.map(e => e.title), ['Vice-President Pedro Alliana is sworn in as president of Paraguay, to complete the term to 2028']);
  assert.match(alliana[0].summary, /\bPolitical Atlas, checked 25 November 2026\.$/);
  // Bulgaria's second round no longer reads as a vote still to come, and keeps its result.
  const round = ALL.find(e => e.date === '2026-11-01' && /Bulgarian presidential election \(second round\)/.test(e.title));
  assert.ok(round, 'Bulgaria\'s second round (1 November 2026) is in the calendar');
  assert.doesNotMatch(round.summary || '', /\bis eligible and has declared\b/);
  assert.match(round.summary || '', /\bwith 57\.6% of the votes against Andrey Gurov's 39\.5%\./);
  // The leads fetched again end at a sentence's end, not at an abbreviation.
  for (const [date, title] of [['2026-11-03', '2026 Commonwealth Heads of Government Meeting'], ['2026-11-18', 'APEC China 2026'], ['2026-11-03', '2026 United States House of Representatives elections']]) {
    const e = ALL.find(x => x.date === date && x.title === title);
    assert.ok(e && e.summary, `${date} ${title}`);
    assert.doesNotMatch(e.summary, /\b(?:St|U\.S)\.$/, `${date} ${title}`);
  }
  // Nor do the older leads that the earlier cut left at "U.S.": they have been fetched again. (Some leads do end so:
  // Hamdan v. Rumsfeld's whole lead ends "ratified by the U.S.")
  for (const [date, title] of [['2000-11-07', '2000 United States presidential election'], ['2008-06-26', 'District of Columbia v. Heller'], ['2025-01-20', 'Second inauguration of Donald Trump']]) {
    const e = ALL.find(x => x.date === date && x.title === title);
    assert.ok(e && e.summary, `${date} ${title}`);
    assert.doesNotMatch(e.summary, /\bU\.S\.$/, `${date} ${title}`);
  }
});
