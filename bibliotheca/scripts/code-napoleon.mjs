// The Code Napoleon in the English of 1824 (shelf.mjs, code-napoleon): its layout, and the record of how its text was made
// (card 11.5 of the ready list, 1 January 2027). The text itself is scripts/typed/code-napoleon.txt.
//
// THE TWO SCANS. codenapoleonorf00statgoog is the printing of 1824 (Charles Hunter), codenapoleonorf00spengoog the reissue of
// 1827 (William Benning) with a new title page: one setting of type, line for line. The word positions of the two machine
// readings were laid side by side line by line. Where both gave the same word it was taken. Where one gave a word and the other a garble
// of it (some 2,500 places, most of them "the", "shall" and the like), a rule took the word; where that did not settle a place, 2,311 times,
// the page's image was read. The rule's own choices were then tried against the word pairs of the shelf's other books, and the 222 that looked
// doubtful, with the 570 or so marks of punctuation a rule had settled, were read on the image as well: eight words and three marks were put right.
// All 403 headings and date lines, and every line of the text that holds a figure, were read on the image. Then the whole was
// searched for what two readings can get wrong together (words and pairs of words that no other book of the shelf has, capitals
// in mid-sentence, runs of numbered items out of order), and each place was read on the image. So was the end of every
// paragraph where one reading had a comma and the other a stop. Every line whose letters, as set here, part by two or more from both
// readings was compared with them once more. Page 468 is wanting in the first scan and pages 306 to 313 in the second, so
// those nine pages rest on one reading each and were read whole, as were pages 1, 2 and 627. About fifty more pages were read through as
// running text; the rest of the book was not read line by line by eye.
//
// THE PROOF. The article numbers run from 1 to 2281 with none missing, doubled or out of order.
//
// THE CHAPTERS are the Code's Titles, the level at which it names its subjects (marriage, sale, prescription): the Preliminary Title
// (0), then Book I's eleven Titles (101 to 111), Book II's four (201 to 204), and in Book III the General Dispositions that
// stand before its first Title (300) and its twenty Titles (301 to 320). The headings of Chapters, Sections and smaller parts
// stand in the text, as they do in the print. The typed file holds the lines "FRENCH CIVIL CODE." and "PRELIMINARY TITLE. …", which
// the chapter's own heading gives.
export const CODE_LAYOUT = {
  opens: /^FRENCH CIVIL CODE\.$/,
  front: { title: 'Preliminary Title: Of the publication, effect, and application of the laws in general', pieces: [] },
  drop: [/^PRELIMINARY TITLE\. OF THE PUBLICATION, EFFECT, AND APPLICATION OF THE LAWS IN GENERAL\.$/],
  sections: [{ heading: /^GENERAL DISPOSITIONS\.$/, n: 300, title: 'General Dispositions', part: true }],
  part: { heading: /^BOOK ([IVX]+)\.$/, label: 'Book', title: 'block', count: 3 },
  chapter: { heading: /^TITLE ([IVX]+)\.$/, label: 'Title', title: 'block', within: true, count: 35 },
  lower: ['privation', 'successions', 'minority'],
  verse: false,
  tables: false,
};

// KEPT AS THE PRINT OF 1824 HAS THEM (printed page, then the article or heading):
//   figures and headings: p. 45, the date line before article 152 has "1824" for 1804; p. 179 and p. 184, two headings in Book II,
//     Title IV, Chapter II are both "SECTION II." and none is Section I; p. 244, decreed and promulgated both on the 3d of May
//     (Book III, Title II); pp. 469 and 521, no comma between "March" and "1804"; p. 502, "SECTION I" without its stop;
//     p. 496, a "§ I. Of Cheptel given to the Farmer" with no § II after it; "2nd" beside "2d" and "3rd" beside "3d"; p. 214 "2nd, With"
//     (article 780); p. 247 "Excepted 1st. are" (article 909); "same month" and "same Month" in the date lines.
//   words: p. 77 "inmoveable" (279); p. 78 "grandaughter" (283); p. 196 "par ticulr laws" (717); p. 230 "precedure" (837);
//     pp. 242 and 306 "rescision" beside "rescission"; "idiotcy" (489 and after); "uncontroled" (1449); "accompt" and "accompts"
//     beside "account"; "attornies"; "recal" (2004); "seisure" and "seiser" (1298 and after) beside "seizure"; "usu-fruct" and "usu-fructuaries" with a
//     hyphen on pp. 106 and 107; "bonâ fide"; "vice versâ"; "depôt".
//   sense: p. 187 "the road must be continued though the action … be no longer admissible" (685); p. 306 "Inquiry does not vitiate
//     agreements" (1118); p. 404 "after having daily summoned him" (1463), where p. 283 has "duly summoned him"; p. 484 "during the
//     continuance of the lease; the whole or a moiety" (1769); p. 588 "the first emolument" (2151); p. 627 "Chief Judge" in one line and
//     "Grand Judge" in the next; p. 532 "Such are" without a stop (1964).
//   commas at the end of a list's head and of its items, where a colon or a semicolon might be looked for ("Obligations are
//     extinguished," 1234; "Civil advantages," 547): 33 such commas were read on the image, since one of the two readings gave a stop.
//
// NOT TAKEN FROM THE TWO MACHINE READINGS, where both had it wrong or neither had it: the article numbers 2, 340, 343 and 387, which
//   stand on the page and in no reading; every heading and date line (the italics were not read); "where-/ever" at the turn of a
//   line on p. 52, set as one word; the accent of "bonâ fide" on pp. 41, 505 and 510; "cf the debtor" on p. 587, taken as a
//   worn "of". The line "THE END." is left out, with the running heads, the
//   page numbers, the signatures at the foot of the sheets and the notice set before the scan.
