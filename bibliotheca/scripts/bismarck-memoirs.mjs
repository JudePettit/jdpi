// What the two volumes of Bismarck, the Man and the Statesman (shelf.mjs, bismarck-the-man-and-the-statesman-1 and -2) share: the
// chapters' titles, the layout, the rights finding and the entry itself, kept out of the shelf (step 8, 31 December 2026). Each
// volume's text is typed (scripts/typed): the OCR of three copies of Smith, Elder & Co.'s printing of 1898 put to the vote word by
// word, every word on which they differed read again, on the page image where the readings left a doubt. Nothing is supplied from
// another edition, and the book's own spellings stay.

// The chapters' titles, set in capitals on the page, in sentence case.
const TITLES = {
  1: 'To the First United Diet', 2: 'The year 1848', 3: 'Erfurt, Olmütz, Dresden', 4: 'Diplomatist', 5: 'The ‘Wochenblatt’ party—The Crimean War',
  6: 'Sans-Souci and Coblenz', 7: 'On the road between Frankfort and Berlin', 8: 'Visit to Paris', 9: 'Travels—The Regency', 10: 'St. Petersburg',
  11: 'The intermediate years', 12: 'Retrospect of Prussian policy', 13: 'Dynasties and stocks', 14: 'The Ministry of Conflict',
  15: 'The Alvensleben Convention', 16: 'The Dantzig episode', 17: 'The Frankfort Diet of Princes', 18: 'Lewis II, King of Bavaria',
  19: 'Schleswig-Holstein', 20: 'Nikolsburg', 21: 'The North German Bund', 22: 'The Ems telegram', 23: 'Versailles', 24: 'The Culturkampf',
  25: 'Rupture with the Conservatives', 26: 'Intrigues', 27: 'The government departments', 28: 'The Berlin congress', 29: 'The Triple Alliance',
  30: 'The future policy of Russia', 31: 'The Council of State', 32: 'The Emperor William I', 33: 'The Emperor Frederick III',
};
const bismarckLayout = volume => ({
  ...(volume === 1 ? { sections: [{ heading: /^EDITOR[’']S PREFACE$/, n: 0, title: 'Editor’s Preface' }] } : {}),
  chapter: { heading: /^CHAPTER ([XVI]+)$/, title: 'block', titles: TITLES, first: volume === 1 ? 1 : 19, count: volume === 1 ? 18 : 15 },
  notes: 'bracket',
});

/** The rights finding, in words. */
const basis = volume => 'Otto von Bismarck died on 30 July 1898 (English Wikipedia, Otto von Bismarck, revision 1394122189; Wikidata Q8442). The title page says '
  + '“Translated from the German under the supervision of A. J. Butler”: Arthur John Butler died on 26 February 1910 (English Wikipedia, Arthur John Butler, '
  + 'revision 1389634108; Wikidata Q15989879). Horst Kohl, who edited the German edition and wrote its preface and notes, died on 2 May 1917 (German Wikipedia, '
  + 'Horst Kohl (Historiker), revision 268727036), and James Wycliffe Headlam (later Headlam-Morley), whom the English editor’s note thanks for the revision, on '
  + '6 September 1929 (English Wikipedia, James Headlam-Morley, revision 1369078784). The last term in Ireland and the UK (life plus 70 years: Copyright and Related '
  + 'Rights Act 2000, s.24; CDPA s.12) ended on 31 December 1999. The others who translated under Butler are not named: Arthur Quiller-Couch’s Memoir of Arthur John '
  + 'Butler (London: John Murray, 1917, pages 202 to 204) says that “three ladies and six gentlemen” were engaged and gives no name, and none is given by the title pages, '
  + 'the English editor’s note, the Dictionary of National Biography (1912 supplement, Butler), HathiTrust’s records 007696875 and 004406927, Open Library’s record '
  + 'OL1099235W or the pages on Bismarck and Butler at Wikipedia and Wikisource; a work of unknown authorship is protected for 70 years from its publication (Directive '
  + '2006/116/EC, article 1(3); CDPA s.12(3); Copyright and Related Rights Act 2000, s.24(2)), so that term ended on 31 December 1968. The book was published in London in '
  + '1898 (its title page), and every work published before 1931 is in the public domain in the United States (all read on 31 December 2026). '
  + `Left out: the contents list, ${volume === 1 ? 'the portrait and the facsimile' : 'the portrait, the index and the publisher’s advertisements'}, and all that the libraries stamped or wrote in the copies.`;

/** The entry of one volume: `numeral` its number in Roman figures, `scan` how it is read, `decisions` its tagging decisions. */
export const bismarckEntry = (volume, numeral, { scan, decisions }) => ({
  slug: `bismarck-the-man-and-the-statesman-${volume}`,
  title: `Bismarck, the Man and the Statesman, Volume ${numeral}`,
  author: { name: 'Otto von Bismarck', qid: 'Q8442', born: 1815, died: 1898 },
  // The title page's "TRANSLATED FROM THE GERMAN UNDER THE SUPERVISION OF A. J. BUTLER"; the nine who worked under him are not named.
  translator: { name: 'A. J. Butler', died: 1910 },
  editors: [
    { name: 'Horst Kohl', died: 1917, role: 'editor of the German edition; its preface and the notes the print numbers (1898)' },
    { name: 'James Wycliffe Headlam', died: 1929, role: 'reviser of the translation (1898)' },
  ],
  set: { slug: 'bismarck-the-man-and-the-statesman', title: 'Bismarck, the Man and the Statesman', volume, volumes: 2 },
  // The work: Wikidata Q1497435, Gedanken und Erinnerungen (published 1898). Kohl's preface says that Bismarck began his notes soon after
  // his dismissal and went over the draft until the last two years of his life; he died in the year it was printed.
  work: { qid: 'Q1497435', written: 1898, published: 1898 },
  // The years his story runs through, from the Easter he left school (volume I, chapter I) to his dismissal in 1890.
  era: [1832, 1890],
  scan,
  published: 1898,
  edition: 'the English translation made under the supervision of A. J. Butler, two volumes (London: Smith, Elder, & Co., 1898)',
  rights: { us: 'pd', uk: 'pd', basis: basis(volume), checked: '2026-12-31' },
  // No position: the site's courses do not teach Bismarck or the book, and no source read for this entry places the memoirs on the line
  // from left to right. No context mark (the brief of 31 December 2026): these lines say whose account it is and when it was written.
  positionNone: 'applies-none',
  layout: bismarckLayout(volume),
  decisions,
});
