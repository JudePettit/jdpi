// The names VM keeps for battles where Wikidata's English label has lately been changed away from the name the
// battle's English Wikipedia article gives, or has not followed the article's move to a name that its own dates bear
// out: one table, read by War Focus's build (battlefield/focus/scripts/build.mjs,
// which passes it to scripts/rules.mjs battlesFromRows) and by the Omni-Map's battles layer
// (omni/scripts/build-battles.mjs, which exports it as before). A name added here holds on both pages from their next
// builds. Each entry gives its sources.

/** { Q: name }, before Wikidata's English label on both pages.
    The killing of Yahya Sinwar (Q130549291): Wikidata's English label was set to "Shahadat of Yahya Sinwar" on 24
    November 2026 by a temporary account; before that it read "killing of Yahya Sinwar", as its en-us label still does,
    and the item's English Wikipedia article is "Killing of Yahya Sinwar" (its enwiki sitelink; all read 26 November
    2026). The edit was reverted on 27 November 2026 (Wikidata revision 2575432683, read that day), so the label agrees
    again today; the entry stays, so that a label changed again does not reach either page unseen.
    The Siege of Kobanî (Q18071930): Wikidata's English label was set to "عين العرب", the town's Arabic name, on 1
    December 2026 by a registered account (the same edit gave it the aliases "Siege of Ken alarabi" and "Siege of en
    alarab"); its en-gb and en-ca labels still read "Siege of Kobanê", and its English Wikipedia article is "Siege of
    Kobanî" (its enwiki sitelink; all read 3 December 2026). The Master Index holds the same name (lake/scripts/build.mjs
    LABEL_OVERRIDES, read that day).
    The Rif Dimashq offensive of 2016 (Q26257653): here the label has not been vandalised but lags the article's move.
    Wikidata's English label is still "Rif Dimashq offensive (June–July 2016)", while its enwiki sitelink is "Rif
    Dimashq offensive (June–October 2016)" and the article's infobox at revision 1370728571 gives "21 June – 30 October
    2016" (all read 4 December 2026). War Focus shows the battle with those dates (build.mjs DATE_FIXES), which the
    label's "June–July" contradicts, so the article's name is kept (the second readers of 4 December 2026). The Omni-Map's
    battles layer does not hold this battle (omni/data/layers/battles.json, read that day). */
export const NAMES = {
  Q130549291: 'killing of Yahya Sinwar',
  Q18071930: 'Siege of Kobanî',
  Q26257653: 'Rif Dimashq offensive (June–October 2016)',
};

/** Descriptions VM keeps where Wikidata's English description is about something else, each with its source, its
    reason and the day it was read: [{ q, desc, wd, source, why, read }]. `desc` is shown in place of Wikidata's (an
    empty one shows none), and only while Wikidata's English description is still `wd`, the wrong one as read; once
    Wikidata changes it the build shows Wikidata's again and says the entry can go (build.mjs). Read by War Focus's build
    (through descriptionOf); the Master Index holds the same (lake/scripts/build.mjs DESC_OVERRIDES). */
export const DESCRIPTIONS = [
  { q: 'Q4677308', desc: 'Major air battle during the Vietnam War', wd: 'Minor naval engagement during the French Revolutionary Wars', source: 'English Wikipedia, "Action of 23 August 1967", its short description (revision 1370426311 of 21 August 2026)', why: 'the action of 23 August 1967: Wikidata\'s English description reads "Minor naval engagement during the French Revolutionary Wars" (so since 28 July 2021), while its English Wikipedia article is about an air battle over North Vietnam in 1967', read: '2026-12-03' },
];
const HELD_DESC = new Map(DESCRIPTIONS.map(d => [d.q, d]));
/** A battle's description: VM's where DESCRIPTIONS holds one and Wikidata's (`wd`) is still the one it was held
    against, else Wikidata's. */
export const descriptionOf = (q, wd) => { const h = HELD_DESC.get(q); return h && h.wd === wd ? h.desc : wd; };
/** Whether a description held for `q` no longer applies, Wikidata's (`wd`) having changed: the entry can go. */
export const descriptionCanGo = (q, wd) => HELD_DESC.has(q) && HELD_DESC.get(q).wd !== wd;
