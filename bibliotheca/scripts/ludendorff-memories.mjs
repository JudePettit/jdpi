// What the two volumes of Ludendorff's My War Memories, 1914-1918 (shelf.mjs, my-war-memories-1 and -2) share: how the scans are
// read, the chapters, the rights finding, the context marks and the entry itself (1 January 2027). The text is the English Hutchinson
// & Co. printed in London in 1919, read by the single-scan reader (scan-text.mjs) from the University of Toronto's copy; every mend
// below was read on the page image, and its comment gives the printed page. Nothing is taken from the German, from another edition or
// from Harper's American setting, and the print's own spellings stay.

// The books whose vocabulary the reading may use, all on the shelf when it was made, so that it does not drift as the shelf grows.
const WORDS = ['bismarck-the-man-and-the-statesman-1', 'bismarck-the-man-and-the-statesman-2', 'on-war', 'treaty-of-versailles',
  'economic-consequences-of-the-peace', 'my-life-trotsky', 'personal-memoirs-of-u-s-grant-1', 'personal-memoirs-of-u-s-grant-2',
  'influence-of-sea-power-upon-history', 'democratic-ideals-and-reality', 'some-principles-of-maritime-strategy', 'junius-pamphlet',
  'eighteenth-brumaire', 'eastern-question', 'autobiography-of-benjamin-franklin', 'english-constitution', 'representative-government',
  'leviathan'];

// The running heads, as the OCR has them, and the sheets' signatures ("VOL. II. 405 1*").
const FURNITURE = [/^.{0,4}M\S{0,4} ?\S{0,3}W?\S?ar\S? .?\S{0,3}emories.{0,16}$/, /^.{0,3}My.{0,3}War.{0,3}emories/,
  /^(?:My Thoughts and Actions|Li[eé]ge|Tannenberg|The Campaign in Poland[.,] Autumn, 1914|The Winter Battle in.? Masuria|The Summer Campaign against Russia, 1915|Headquarters of Commander-in-Chief at Kovno|The Extended Command on the East Front|The Entente Offensive, Autumn, 1916|The Situation at the End of 1916|The Basis of Future Operations|The Entente Offensive in the First ?\S?alf of 191.|Fighting in Flanders and Collapse of Russia|Preparations for 1918 Offensive in the West|The Offen ?.?sive in [Tt]he West, 1918|The Last Phase\. Summer and Autumn, 1918|Epilogue)$/,
  /^vol\. ?\S{1,3} \d\S{2,3} ?\S{0,3}$/i, /^(?:vol\. n\. 6n 14|4°9|5OO|5IO|573"|628 "|69S|721 •|i4<|7«|14a|3M|39°)$/i];

// Volume I's pages in the scan: the dedication, the Preface, the text. Not taken: the leaves of the maps and the pages a map fills
// (33, 193, 223, 277). In `maskOut` the maps set in a page of text, with their lettering, keys and captions.
const PAGES = {
  1: '10-10,17-17,19-50,52-66,69-76,79-118,121-128,131-138,141-188,191-198,201-224,226-254,256-308,310-336,339-435',
  2: '19-38,40-48,50-92,94-113,116-180,182-220,222-284,286-296,298-380,383-389',
};
const MAPS = {
  1: { 61: [[720, 3250]], 74: [[625, 3550]], 113: [[800, 3120]], 205: [[720, 3430]], 243: [[740, 3345]], 316: [[900, 3150]], 317: [[725, 3350]],
    323: [[1190, 2880]], 324: [[1385, 2680]],
    // (two page numbers, 110 and 111, read as words)
    136: [[3860, 4101]], 137: [[3860, 4101]] },
  2: { 22: [[760, 3385]], 36: [[665, 3580]], 41: [[1460, 2740]], 45: [[1040, 3080]], 96: [[1320, 2745]], 97: [[800, 330, 2611, 3890]], 99: [[1190, 2860]],
    109: [[1240, 2695]], 111: [[560, 3685]], 120: [[760, 3370]], 123: [[830, 3395]], 213: [[790, 3490], [3900, 4168]], 237: [[960, 3220]],
    243: [[1300, 2830]], 247: [[700, 3560]], 249: [[1400, 2720]], 251: [[1300, 2925]], 280: [[1530, 2510]], 289: [[1250, 2925]],
    307: [[564, 3680]], 309: [[960, 3225], [3900, 4168]], 313: [[570, 3585]], 325: [[945, 3130]], 329: [[760, 3415]] },
};
// The ordinals in the print's old-style figures, whose 1 and 0 are the letters' shapes ("1st", "10th"), as the OCR has them in both volumes.
const ORDINALS = [['ist', '1st'], ['nth', '11th'], ['loth', '10th'], ['ioth', '10th'], ['gth', '9th']];
const RESPELL = {
  1: [['ILL', 'III'], ...ORDINALS, ['LIEGE', 'LIÉGE'], ['Liege', 'Liége'],
    ['Lotzen', 'Lötzen'], ['LStzen', 'Lötzen'], ['Konigsberg', 'Königsberg'], ['Audowohnen', 'Audowöhnen'], ['Stalluponen', 'Stallupönen'],
    ['Muhlmann', 'Mühlmann'], ['Miihlmann', 'Mühlmann'], ['Lobau', 'Löbau'], ['Herve', 'Hervé'], ['Diisseldorf', 'Düsseldorf'], ['Dusseldorf', 'Düsseldorf'],
    ['Fleron', 'Fléron'], ['Jager', 'Jäger'], ['Muhlen', 'Mühlen'], ['Miihlen', 'Mühlen'], ['Muhlbach', 'Mühlbach'], ['Miihlbach', 'Mühlbach'],
    ['Stulpnagel', 'Stülpnagel'], ['Billow', 'Bülow'], ['Merite', 'Mérite'], ['Grunert', 'Grünert'], ['Rossel', 'Rössel'], ['Bossau', 'Bössau'],
    ['Frogenau', 'Frögenau'], ['Luneville', 'Lunéville'], ['Koniggratz', 'Königgrätz'], ['Konigs', 'Königs'], ['Ktiberle', 'Köberle'], ['Liittwitz', 'Lüttwitz'],
    ['Lobell', 'Löbell'], ['Oberforster', 'Oberförster'], ['Riimker', 'Rümker'], ['Schiitte', 'Schütte'], ['Schaifer', 'Schäffer'], ['Kiihne', 'Kühne'],
    ['Kuhne', 'Kühne'], ['Kiilme', 'Kühne'], ['Hoppner', 'Höppner'], ['Gorlitz', 'Görlitz'], ['Gorgeny', 'Görgeny'], ['Rostel', 'Röstel'], ['Sprobel', 'Spröbel'],
    ['Tulff', 'Tülff'], ['Wiirtemberg', 'Würtemberg'], ['Vorwdrts', 'Vorwärts'], ['Fraulein', 'Fräulein'], ['Deni£court', 'Deniécourt'], ['chaussee', 'chaussée'],
    ['chaussSe', 'chaussée'], ['dementis', 'démentis'], ['attaches', 'attachés'], ['Attache', 'Attaché'], ['materiel', 'matériel'], ['Bassee', 'Bassée'],
    ['righting', 'fighting'], ['BeSeler', 'Beseler'], ['Cahnatuiu', 'Calmatuiu'], ['Etnden', 'Emden'], ['Geyei', 'Geyer'], ['Osowiee', 'Osowiec'], ['hii', 'his'],
    ['iEolus', 'Æolus'], ['igth', '19th'], ['Jiave', 'have'], ['lannenberg', 'Tannenberg'], ['orRotenturm', 'or Rotenturm'], ['pCJur', 'Our'], ['Wre', 'We'],
    ['gaverme', 'gave me'], ['jranc-tireur', 'franc-tireur'], ['I7th-i8th', '17th-18th'], ['i8th-i9th', '18th-19th'], ['i6th-i7th', '16th-17th'], ['19 14', '1914'],
    ['19 16', '1916'], ['19 17', '1917'], ['19 18', '1918'], ['Rennenkampfs', 'Rennenkampf\'s'],
    ['1 9 14', '1914'], ['191 1', '1911'], ['191 5', '1915'], ['191 7', '1917'], ['1 9 17', '1917'],
    ['Baits', 'Balts'], ['lor', 'for'], ['Bockmann', 'Böckmann'], ['Uxkull', 'Uxküll'],
    ['G.H.O', 'G.H.Q'], ['coining', 'coming'], ['Fere', 'Fère'], ['Munster', 'Münster'], ['ox', 'or'], ['blight', 'might'], ['arid', 'and'], ['array', 'army'],
    ['1910-n', '1910-11'], ['Sturmer', 'Stürmer'], ['ns', 'us'], ['Wurtemberg', 'Würtemberg'],
    ['overestimated', 'over-estimated'],
    ['Fiorina', 'Florina'], ['Motorploughs', 'Motor-ploughs'],
    ['manoeuvre', 'manœuvre'], ['manoeuvres', 'manœuvres'], ['manoeuvring', 'manœuvring'],
    ['Schassburg', 'Schässburg'], ['Thiepval', 'Thiépval'],
    ['role', 'rôle'],
    ['Waldstatten', 'Waldstätten'],
    ['oui', 'our'], ['extravagancy', 'extravagances'],
    // respell 1: end
  ],
  2: [['ILL', 'III'], ...ORDINALS,
    ['19 17', '1917'], ['191 6', '1916'], ['1 916', '1916'], ['19 18', '1918'], ['191 7', '1917'], ['191 8', '1918'], ['19 14', '1914'], ['1 91 7', '1917'],
    ['19 19', '1919'], ['1 914', '1914'], ['19 16', '1916'], ['191 9', '1919'], ['1 2th', '12th'], ['2ist', '21st'], ['2oth', '20th'], ['2rst', '21st'],
    ['I7th-i8th', '17th-18th'], ['righting', 'fighting'], ['Kiihlmann', 'Kühlmann'], ['Bruchmiiller', 'Bruchmüller'], ['Bruchmuller', 'Bruchmüller'],
    ['Kliiber', 'Klüber'], ['Kovess', 'Kövess'], ['Miiller', 'Müller'], ['Delbnick', 'Delbrück'], ['Scheiich', 'Scheüch'], ['Siidekum', 'Südekum'],
    ['Saarbriicken', 'Saarbrücken'], ['Saarbrucken', 'Saarbrücken'], ['Grober', 'Gröber'], ['Bass£e', 'Bassée'], ['Bassee', 'Bassée'],
    ['Armentieres', 'Armentières'], ['Petain', 'Pétain'], ['Mery', 'Méry'], ['Masnieres', 'Masnières'], ['Savieres', 'Savières'],
    ['Grandpre', 'Grandpré'], ['Walmschaffe', 'Wahnschaffe'], ['Waldstatten', 'Waldstätten'], ['Chateau', 'Château'], ['demarche', 'démarche'],
    ['communiques', 'communiqués'], ['Vorwdris', 'Vorwärts'], ['Vorwdrts', 'Vorwärts'], ['Vorwarts', 'Vorwärts'], ['Lynder', 'Lyncker'], ['Biilow', 'Bülow'],
    ['Jager', 'Jäger'], ['Fraulein', 'Fräulein'], ['Diisseldorf', 'Düsseldorf'], ['Wiirtemberg', 'Württemberg'], ['Wtirtemberger', 'Württemberger'],
    ['Fere', 'Fère'], ['P^ronne', 'Péronne'], ['P6ronne', 'Péronne'], ['Li6ge', 'Liége'], ['Liege', 'Liége'], ['G.H.O', 'G.H.Q'], ['adfeck', 'attack'],
    ['Austiia-Hungary', 'Austria-Hungary'], ['authoiities', 'authorities'], ['Boebn\'s', 'Boehn\'s'], ['fron', 'from'], ['moie', 'more'], ['tlxe', 'the'],
    ['vvere', 'were'], ['spirUs', 'spirits'], ['J assy', 'Jassy'], ['i>urian\'s', 'Burian\'s'], ['Alexeieffs', 'Alexeieff\'s'],
    ['Sturmer', 'Stürmer'], ['Monastic', 'Monastir'], ['Hangd', 'Hangö'],
    ['Kuhlmann', 'Kühlmann'], ['Billow', 'Bülow'],
    ['Wurtemberg', 'Würtemberg'], ['Württemberg', 'Würtemberg'], ['Uxkull', 'Uxküll'], ['Dago', 'Dagö'],
    ['Jaffe', 'Jaffé'], ['plebiscite', 'plébiscite'],
    ['Württemberger', 'Würtemberger'],
    ['Rodern', 'Rödern'],
    ['Peronne', 'Péronne'],
    ['Bethune', 'Béthune'],
    ['Foret', 'Forêt'],
    ['Maine', 'Marne'], ['Compiegne', 'Compiègne'], ['manoeuvre', 'manœuvre'], ['Vise', 'Visé'], ['Montmedy', 'Montmédy'], ['communique', 'communiqué'],
    ['Gundell', 'Gündell'], ['regime', 'régime'], ['Levee', 'Levée'],
    // respell 2: end
  ],
};
// The pages whose notes' marks the reading does not find by itself.
const MARKS = { 1: { 218: ['Sieg."*'], 293: ['Belagerungsgesetz*'], 400: ['conflict."*'] }, 2: { 191: ['regiments* as'], 192: ['grenades.*'] } };
const FIX = {
  1: [
    ['TO THE HEROES\n\nWHO FELL BELIEVING\n\nIN\n\nGERMANY\'S GREATNESS THIS BOOK IS DEDICATED \\', 'TO THE HEROES WHO FELL BELIEVING IN GERMANY\'S GREATNESS THIS BOOK IS DEDICATED'], // the dedication, its five lines as one
    ['accepted (!)i the', 'accepted (!) the'], // the Preface
    // the heads: the book's title over page 1 (the title page's again), and each chapter's head in one line, the head of a part before it
    // standing under it, as do the lines that name its maps
    ['MY WAR MEMORIES,\n\n1914-1918.\n\n', ''],
    [' CHIEF OF THE GENERAL STAFF ON THE\n\nEASTERN FRONT\n\n22ND AUGUST, 1914, TO 28TH AUGUST, 1916.\nTANNENBERG\n\n(MAPS I. AND II.)\nI', '\n\nTANNENBERG\n\nChief of the General Staff on the Eastern Front, 22nd August, 1914, to 28th August, 1916.\n\n(Maps I. and II.)\n\nI'], // 41
    [' THE CAMPAIGN IN POLAND. AUTUMN, 1914\n\n(MAPS III. AND IV.)\n\nI', '\n\nTHE CAMPAIGN IN POLAND. AUTUMN, 1914\n\n(Maps III. and IV.)\n\nI'], // 73
    ['THE WINTER BATTLE IN MASURIA.\nFEBRUARY TO MARCH, 1915.\n\n(MAP V.)', 'THE WINTER BATTLE IN MASURIA. FEBRUARY TO MARCH, 1915.\n\n(Map V.)'], // 113
    ['THE SUMMER CAMPAIGN AGAINST RUSSIA,\n\n1915\n\n(MAP VI.)', 'THE SUMMER CAMPAIGN AGAINST RUSSIA, 1915\n\n(Map VI.)'], // 138
    ['THE HEADQUARTERS OF THE COMMANDER.\n\nIN-CHIEF IN THE EAST AT KOVNO,\nOCTOBER, 1915, TO JULY, 1916\n\nTHE PERIOD OF INACTIVITY', 'THE HEADQUARTERS OF THE COMMANDER-IN-CHIEF IN THE EAST AT KOVNO, OCTOBER, 1915, TO JULY, 1916\n\nThe Period of Inactivity'], // 172
    ['THE CAMPAIGN AND CRISIS IN THE EAST', 'The Campaign and Crisis in the East'], // 207
    ['THE EXTENDED COMMAND ON THE EAST\n\nFRONT, AUGUST, 1916\n\n(SEE FIG. 8, PAGE 223.)', 'THE EXTENDED COMMAND ON THE EAST FRONT, AUGUST, 1916\n\n(See Fig. 8, page 223.)'], // 230
    ['FIRST QUARTERMASTER-GENERAL, AUGUST\n\n29TH, 1916, TO OCTOBER 26TH, 1918.\n\nTHE ENTENTE OFFENSIVE, AUTUMN, 1916.\n\n(MAPS VII. AND VIII.)', 'THE ENTENTE OFFENSIVE, AUTUMN, 1916.\n\nFirst Quartermaster-General, August 29th, 1916, to October 26th, 1918.\n\n(Maps VII. and VIII.)'], // 239
    ['THE POSITION AT THE CLOSE OF 1916\nAND BEGINNING OF 1917', 'THE POSITION AT THE CLOSE OF 1916 AND BEGINNING OF 1917'], // 305
    ['THE BASIS OF FUTURE OPERATIONS AND\n\nOUR WAR MACHINE', 'THE BASIS OF FUTURE OPERATIONS AND OUR WAR MACHINE\n\nI'], // 328
    // a chapter's first lines, set beside or under its large letter
    ['the first of the series of\n\nGerman victories', 'the first of the series of German victories'], // 1
    ['The letters from General von Moltke and General von\n\nStein', 'The letters from General von Moltke and General von Stein'], // 41
    ['THE 1914 campaign', 'The 1914 campaign'], // 113
    ['GENERAL VON LYNCKER received us on our arrival in\n\nPless', 'General von Lyncker received us on our arrival in Pless'], // 239
    ['Phe war called', 'The war called'], // 328
    ['\n\nEND OF VOLUME I\n', '\n'],
    // the numbers of the chapters' parts that the OCR lost (most of the V's) or that stand at a page's head
    ['Mine has been a life of work', 'V\n\nMine has been a life of work'], // 13
    ['My leave-taking from General', 'V\n\nMy leave-taking from General'], // 38
    ['The advance against Rennenkampf\'s', 'V\n\nThe advance against Rennenkampf\'s'], // 62
    ['The 9th Army was ready for operations', 'II\n\nThe 9th Army was ready for operations'], // 79
    ['The army order found near Grojec', 'V\n\nThe army order found near Grojec'], // 86
    ['The order for the retreat, which', 'VII\n\nThe order for the retreat, which'], // 93
    ['In the meantime local fighting had', 'III\n\nIn the meantime local fighting had'], // 121
    ['After the Augustowo Forest had been', 'V\n\nAfter the Augustowo Forest had been'], // 129
    ['As I had expected, the operations of', 'V\n\nAs I had expected, the operations of'], // 152
    ['Up to that time the engagements', 'IX\n\nUp to that time the engagements'], // 163
    ['At the close of the great operations', 'II\n\nAt the close of the great operations'], // 178
    ['I can only give a brief description', 'V\n\nI can only give a brief description'], // 189
    ['The territory administered by the', 'VI\n\nThe territory administered by the'], // 192
    ['Vitality had to be infused into', 'VII\n\nVitality had to be infused into'], // 196
    ['The legal system was in accordance', 'VIII\n\nThe legal system was in accordance'], // 203
    ['While the Commander-in-Chief in the East was quietly', 'X\n\nWhile the Commander-in-Chief in the East was quietly'], // 207
    ['I had followed the doings of our Navy', 'XII\n\nI had followed the doings of our Navy'], // 214
    ['On the 3rd or 4th of August we were', 'I\n\nOn the 3rd or 4th of August we were'], // 230
    ['Wherever personal discussion was', 'V\n\nWherever personal discussion was'], // 257
    ['On the 5th September the Field-Marshal', 'VII\n\nOn the 5th September the Field-Marshal'], // 265
    ['The Field-Marshal and I were fully at', 'II\n\nThe Field-Marshal and I were fully at'], // 308
    ['On the 21st November, 1916, the Emperor', 'V\n\nOn the 21st November, 1916, the Emperor'], // 323
    ['The production and distribution of raw', 'III\n\nThe production and distribution of raw'], // 343
    ['Good propaganda must keep well ahead', 'VIII\n\nGood propaganda must keep well ahead'], // 379
    // misreadings of one place, each with its printed page
    ['Austro-Hun-garian', 'Austro-Hungarian', 3], // 59, 60, 71, 74, 75, 80, 82, 102
    ['com-mand', 'command', 3], // 1, 4, 19, 20, 21, 22, 29, 34
    ['co-opera-tion', 'co-operation'], // 12, 15, 16, 27, 39, 52, 64, 65
    ['Communica-tion', 'Communication'], // 14, 55, 67, 68, 75, 78, 83, 111
    ['Wir-ballen', 'Wirballen'], // 65, 67, 125
    ['R.C, ', 'R.C., ', 9], // 48, 49, 50, 53, 54, 56, 61, 62
    ['A.C, ', 'A.C., ', 14], // 46, 48, 49, 50, 51, 52, 53, 54
    ['20th A.C entrenched', '20th A.C. entrenched'], // 62
    ['the 1st A., but', 'the 1st A.C., but'], // 55
    ['that way,they', 'that way, they'], // 10
    ['people,both', 'people, both'], // 360
    ['f allingoff', 'falling-off'], // 266
    ['Const anza', 'Constanza'], // 295
    ['Haef ten', 'Haeften'], // 382
    ['Richtho fen', 'Richthofen'], // 105
    ['Schlieff en', 'Schlieffen'], // 69
    ['hap pened', 'happened'], // 29
    ['Brest-Lit ovsk ,', 'Brest-Litovsk,'], // 179
    ['Or shit z,', 'Orshitz,'], // 123
    ['Opatow line. 11th A.C.: Jendrt Scheie v-Lagow', 'Opatow line.\n\n11th A.C.: Jendrtscheiev-Lagow'],
    ['A.C.:i Due', 'A.C.: Due'], // 65
    ['means~', 'means'], // 3, 4, 11, 28, 53, 55, 64, 67
    ['Soldiers*', 'Soldiers\''], // 6, 16, 24, 31, 34, 37, 38, 39
    ['prejudice.^', 'prejudice.'], // 28
    ['6th~7th', '6th-7th'], // 36
    ['Frederick*', 'Frederick,'], // 75
    ['Genera*', 'General'], // 75
    ['enemy* who', 'enemy, who'], // 110, 124, 133, 154, 296
    ['training- We', 'training. We'], // 70
    ['proved false- The', 'proved false. The'], // 88
    ['The \'* Winter Battle “was', 'The “Winter Battle” was'], // 123
    ['until the r\'^ ^ campaign', 'until the campaign'], // 309
    ['on {he 10th', 'on the 10th'], // 103
    ['who • afterwards', 'who afterwards'], // 126, 173
    ['propaganda b^an', 'propaganda began'], // 361
    ['big^decisive', 'big decisive'], // 134
    ['would^have', 'would have'], // 173
    ['Transylvania^ The', 'Transylvania. The'], // 249, 280
    ['conclusion^ Bucharest', 'conclusion. Bucharest'], // 309
    ['the^ submarine', 'the submarine'], // 215, 216, 217, 218, 312, 313, 314, 315
    ['counter-espionage*', 'counter-espionage.'], // 188
    ['the poor/* and', 'the poor, and'], // 350
    ['local population;j we', 'local population; we'], // 195
    ['possible!I The', 'possible! The'], // 278
    ['moved very)ate', 'moved very late'], // 120
    ['why}\' we', 'why we'], // 152, 337
    ['^Since', 'Since'], // 10, 44, 49, 91, 95, 109, 112, 123
    ['Regulations. [7>.]', 'Regulations. [Tr.]'], // 261
    ['likely to\n\n19s\n\nprovoke', 'likely to provoke'], // 291
    ['justified\n\n163 n* the', 'justified the'], // 163
    ['was to\n\n161 n report', 'was to report'], // 161
    ['the 1 2th Army', 'the 12th Army'], // 148
    ['August 1 8th', 'August 18th'], // 158
    ['On the 1 8th', 'On the 18th'], // 293
    ['a Military” Government', 'a Military-Government'], // 156
    ['the Niemen “Army.', 'the “Niemen” Army.'], // 49, 55, 61, 144, 148, 151, 160, 163
    ['3rd Res, Div.', '3rd Res. Div.'], // 61, 63, 74, 122, 125, 130, 131
    ['and \'nore had', 'and more had'], // 82
    ['sent m large', 'sent in large'], // 166
    ['Gall wit z', 'Gallwitz'], // 180
    ['addition to to this', 'addition to this'], // 215
    ['to it it was worth', 'to it; it was worth'], // 383
    ['25th- 26th', '25th-26th'], // 158
    ['Prist in a- Prizrend', 'Pristina-Prizrend'], // 251
    ['right flank echelon. 114\n\n', 'right flank echelon.\n\n'], // 114
    ['symbolizes. 134\n\n', 'symbolizes.\n\n'], // 134
    ['Division. 149\n\n', 'Division.\n\n'], // 149
    ['left wing in echelon,', 'left wing in échelon,'], // 50
    ['southerly echelon was', 'southerly échelon was'], // 50
    ['arrangement t for', 'arrangement, for'], // 122
    ['N.C.O/s', 'N.C.O.\'s'], // 27, 28, 113, 387, 388, 390, 391
    ['and, Wer on,', 'and, later on,'], // 104
    ['11th 01 November', '11th of November'], // 106
    ['the great Taurog-\n\nGEN ROAD.', 'the great Tauroggen road.'], // 142
    ['Army of 19141', 'Army of 1914!'], // 112
    ['perhaps, on the v threshold', 'perhaps, on the threshold'], // 41
    ['Mackensen\' s', 'Mackensen\'s', 2], // 87, 90
    ['Morgen\' s', 'Morgen\'s'], // 106
    ['stuck n the', 'stuck in the'], // 124
    ['Vistula t Quiet', 'Vistula. Quiet'], // 129
    ['bridges at Vise* intact', 'bridges at Visé intact'], // 30
    ['Vise', 'Visé', 2], // 30, 31
    ['Bialla-Raigrod- Augustowo', 'Bialla-Raigrod—Augustowo'], // 118
    ['The dispositions were: due north-east of Cracow.\n\nGuard R.C.,\n\n20th A C\n\nY between Kattowitz and Kreuzburg.\n\n17th A.C.,\n\n35th Res. Div.,\n\n8th Cav. Div., 1\n\nCount von Bredow\'s> between Kempen and Kalisz.\n\nLandw. Div.,;', 'The dispositions were:\n\n11th A.C., due north-east of Cracow.\n\nGuard R.C., 20th A.C., 17th A.C., 35th Res. Div., between Kattowitz and Kreuzburg.\n\n8th Cav. Div., Count von Bredow\'s Landw. Div., between Kempen and Kalisz.'], // 79
    ['\n\n*” ICH HAB\' MICH ERGEBEN\nMIT HERZ UND MIT HAND,\nDIR LAND VOLL LIEB\' UND LEBEN,\nMEIN DEUTSCHES VATERLAND.”', ''], // 180 (the note, where the page's foot fell, four paragraphs after its verse: it goes, and stands after the verse, two lines below)
    ['3rd Cav. Div. and\n\n36th', '3rd Cav. Div. and 36th'], // 142
    ['I HAVE GIVEN MYSELF\nWITH HEART AND WITH HAND,\nTO THEE, LAND OF LOVE AND LIFE,\nMY GERMAN FATHERLAND.*', 'I have given myself\nWith heart and with hand,\nTo thee, land of love and life,\nMy German Fatherland.[*]\n\n [*] “Ich hab\' mich ergeben\nmit Herz und mit Hand,\nDir Land voll Lieb\' und Leben,\nmein deutsches Vaterland.”'], // 180 (the verse, and after it its note, the German words, which the print sets at the page's foot)
    ['any pending questions. At twelve', 'any pending questions.\n\nAt twelve'], // 13
    ['at various times. At the', 'at various times.\n\nAt the'], // 18
    ['the whole country. Germany and', 'the whole country.\n\nGermany and'], // 57
    ['its available strength. In the', 'its available strength.\n\nIn the'], // 60
    ['north-east of Wehlau. Königsberg Main', 'north-east of Wehlau.\n\nKönigsberg Main'], // 67
    ['General Frommel\'s Corps. While these', 'General Frommel\'s Corps.\n\nWhile these'], // 85
    ['south-west of Przemysl. Of the', 'south-west of Przemysl.\n\nOf the'], // 93
    ['Czestochova and Wielun. The 11th', 'Czestochova and Wielun.\n\nThe 11th'], // 94
    ['Gnesen, march-direction Lentschytza. 11th A.C.', 'Gnesen, march-direction Lentschytza.\n\n11th A.C.'], // 105
    ['of the Vistula. Quiet reigned', 'of the Vistula.\n\nQuiet reigned'], // 129
    ['at his disposal: 1st A.C.,', 'at his disposal:\n\n1st A.C.,'], // 149
    ['was broken off. Quiet reigned', 'was broken off.\n\nQuiet reigned'], // 170
    ['made decided progress. The year', 'made decided progress.\n\nThe year'], // 177
    ['in special factories. Finally we', 'in special factories.\n\nFinally we'], // 200
    ['power in Constantinople. The people', 'power in Constantinople.\n\nThe people'], // 257
    ['a great deal. We had', 'a great deal.\n\nWe had'], // 306
    ['Kingdom of Poland. In my', 'Kingdom of Poland.\n\nIn my'], // 399
    ['Line-of- Communications-Inspectorate', 'Line-of-Communications-Inspectorate'], // 251
    ['Trebizond- Erzinjan-Mush', 'Trebizond-Erzinjan-Mush'], // 255
    ['Lines-of- Communication', 'Lines-of-Communication', 2], // 189, 190, 194
    ['Albert- Roye-south-west', 'Albert-Roye-south-west'], // 308
    ['Quartermaster- General', 'Quartermaster-General', 4], // 12, 42, 189, 239, 332
    ['Kalisz- Wreschen-Thorn', 'Kalisz-Wreschen-Thorn'], // 94
    ['Rasova-Cobadinu- Tuzla', 'Rasova-Cobadinu-Tuzla'], // 286
    ['Schleswig- Holstein', 'Schleswig-Holstein'], // 52
    ['Veterinary- Surgeon', 'Veterinary-Surgeon'], // 185
    ['Commander-in- Chief', 'Commander-in-Chief', 2], // 191, 220
    ['Lieutenant- Colonel', 'Lieutenant-Colonel'], // 374
    ['Soldau- Neidenburg', 'Soldau-Neidenburg'], // 104
    ['Governors- General', 'Governors-General'], // 357
    ['Austro- Hungarian', 'Austro-Hungarian', 12], // 1, 59, 75, 92, 219, 228, 235, 237
    ['Bethmann- Hollweg', 'Bethmann-Hollweg'], // 18
    ['Gross- Audowöhnen', 'Gross-Audowöhnen'], // 65
    ['Lublin- Ivangorod', 'Lublin-Ivangorod'], // 146
    ['March- Battalions', 'March-Battalions'], // 231
    ['Sistova- Simnitza', 'Sistova-Simnitza'], // 296
    ['Austria- Hungary', 'Austria-Hungary', 5], // 111, 278, 356, 360, 383
    ['Janow- Chorshele', 'Janow-Chorshele'], // 132
    ['Maros- Vasarhely', 'Maros-Vasarhely'], // 248, 280, 283
    ['Alsace- Lorraine', 'Alsace-Lorraine'], // 363
    ['counter- weight', 'counter-weight'], // 370
    ['Field- Marshal', 'Field-Marshal', 5], // 13, 249, 257, 289, 295, 321
    ['Major- General', 'Major-General'], // 15
    ['Vienna- Warsaw', 'Vienna-Warsaw'], // 83
    ['Boehm- Ermolli', 'Boehm-Ermolli'], // 108
    ['Brest- Litovsk', 'Brest-Litovsk', 2], // 155, 158
    ['Smorgon- Vilna', 'Smorgon-Vilna'], // 210
    ['Kovno- Grodno', 'Kovno-Grodno'], // 118
    ['Grodno- Kovno', 'Grodno-Kovno'], // 147, 156
    ['Novo- Miasto', 'Novo-Miasto'], // 90
    ['Lodz- Lowicz', 'Lodz-Lowicz'], // 94
    ['Olita- Kovno', 'Olita-Kovno'], // 128
    ['Anglo- Saxon', 'Anglo-Saxon'], // 367
    ['South- West', 'South-West'], // 263
    ['Etain- Gorz', 'Etain-Gorz'], // 308
    ['Lines- of', 'Lines-of'], // 75, 78, 93, 111, 153, 191, 192, 194
    ['mid- May', 'mid-May'], // 148
    ['Lieut. -', 'Lieut.-', 19], // 15, 16, 17, 35, 47, 92, 122, 192
    ['half -hour', 'half-hour'], // 37
    ['Quartermaster -General', 'Quartermaster-General'], // 12, 42, 189, 239, 332
    ['Lines-of -Communication', 'Lines-of-Communication'], // 189, 190, 194
    ['lines-of -communication', 'lines-of-communication'], // 189, 190, 194
    ['calm selfpossession even', 'calm self-possession even'], // 20
    ['the noncommissioned officers', 'the non-commissioned officers'], // 28
    ['the southwest part', 'the south-west part'], // 46
    ['more southwesterly direction', 'more south-westerly direction'], // 48
    ['remained southwest of', 'remained south-west of'], // 143
    ['hostile counterattack with', 'hostile counter-attack with'], // 55
    ['made counterattacks. Przemysl', 'made counter-attacks. Przemysl'], // 129
    ['a counterattack on', 'a counter-attack on'], // 133
    ['a counterattack. Near', 'a counter-attack. Near'], // 170
    ['often counterattacked, the', 'often counter-attacked, the'], // 296
    ['by counterattack. The', 'by counter-attack. The'], // 387
    ['in reestablishing several', 'in re-establishing several'], // 83
    ['but onesided policy.', 'but one-sided policy.'], // 117
    ['in manpower could', 'in man-power could'], // 136
    ['our manpower. We', 'our man-power. We'], // 329
    ['Entente. Manpower she', 'Entente. Man-power she'], // 400
    ['to frostbite were', 'to frost-bite were'], // 138
    ['the northeastern works', 'the north-eastern works'], // 156
    ['Group, northeast and', 'Group, north-east and'], // 226
    ['the northeastern front', 'the north-eastern front'], // 278
    ['tactical cooperation on', 'tactical co-operation on'], // 163
    ['and selfreliant officer,', 'and self-reliant officer,'], // 163
    ['strategical breakthrough to', 'strategical break-through to'], // 170
    ['strategical breakthrough only', 'strategical break-through only'], // 170
    ['the highhanded action', 'the high-handed action'], // 174
    ['of seltzerwater', 'of seltzer-water'], // 182
    ['a deeplyfelt need', 'a deeply-felt need'], // 186
    ['quiet, clearheaded way.', 'quiet, clear-headed way.'], // 203
    ['dangerous sallyport, which', 'dangerous sally-port, which'], // 207
    ['himself wholeheartedly to', 'himself whole-heartedly to'], // 326
    ['worked wholeheartedly. The', 'worked whole-heartedly. The'], // 395
    ['fastest, bestclimbing machines.', 'fastest, best-climbing machines.'], // 339
    ['of cooperative societies', 'of co-operative societies'], // 352
    ['the callingup of', 'the calling-up of'], // 373
    ['energetic counterpropaganda campaign,', 'energetic counter-propaganda campaign,'], // 380
    ['standard textbook for', 'standard text-book for'], // 387
    ['perform them. ,', 'perform them.'], // 28
    ['terrors for him\n\nJ\n\n', 'terrors for him.\n\n'], // 171
    ['to be overcome. 184', 'to be overcome.'], // 184
    ['Russians 1o cross', 'Russians to cross'], // 91
    ['said to* have', 'said to have'], // 68, 77, 165
    ['heavy iii comparison', 'heavy in comparison'], // 136
    ['of the Summer Campaign against Russia, 1915 main', 'of the main'], // 164
    ['communications cast of', 'communications east of'], // 161
    ['now the Königsberg Landwehr', 'now the Konigsberg Landwehr'], // 122
    ['of the main line (south-east', 'of the Tauroggen-Radsiwilischki main line (south-east'], // 46, 114
    ['G.H.Q. , who', 'G.H.Q., who'], // 139
    ['Schellendorf , and', 'Schellendorf, and'], // 258
    ['G.H.Q. , and give', 'G.H.Q., and give'], // 331
    ['G.H.Q. , through', 'G.H.Q., through'], // 344
    ['Hahndorff , whose', 'Hahndorff, whose'], // 359
    ['barracks . We', 'barracks. We'], // 179
    ['quarters . It', 'quarters. It'], // 314
    ['States) . This', 'States). This'], // 319
    ['great numbers. .', 'great numbers.'], // 186, 237
    ['Lieut .- Colonel', 'Lieut.-Colonel'], // 233, 247, 260
    ['occupied by as on', 'occupied by us on'], // 166
    ['Front cast of Lutsk', 'Front east of Lutsk'], // 221
    ['of the and Austro-Hungarian', 'of the 2nd Austro-Hungarian'], // 232
    ['of the and Army', 'of the 2nd Army'], // 236
    ['on the and December', 'on the 2nd December'], // 332
    ['personnel of, the higher', 'personnel of the higher'], // 22
    ['had not yet arrived These', 'had not yet arrived. These'], // 188
    ['our enemies, both, people', 'our enemies, both people'], // 5
    ['The chief, administrators', 'The chief administrators'], // 192, 194
    ['Russian Army, also came', 'Russian Army also came'], // 209
    ['than that, of the enemy', 'than that of the enemy'], // 215
    ['(” Don\'t kill, don\'t kill! “).', '(“Don\'t kill, don\'t kill!”).'], // 39
    ['February 4th, 1915- At', 'February 4th, 1915. At'], // 216
    ['legal and valid 1', 'legal and valid!'], // 219
    ['The “brain of the operations', 'The “brain” of the operations'], // 75
    ['“Understanding,\' \' instead', '“Understanding,” instead'], // 8
    ['Chiefs of Staff! to the', 'Chiefs of Staff to the'], // 266
    ['normal course The seas', 'normal course. The seas'], // 306
    ['tried; [only it', 'tried; only it'], // 309
    ['a War Zone “i would', 'a “War Zone” would'], // 312
    ['was not properly controlled, and output', 'was not properly controlled; and output'], // 346
    ['official ration which itself', 'official ration, which itself'], // 351
    ['Germans Move of self', 'Germans—love of self'], // 369
    ['Empire in 187 1, we', 'Empire in 1871, we'], // 364
    ['beginning of 19 15 administered', 'beginning of 1915 administered'], // 357
    ['October, 19 15, out', 'October, 1915, out'], // 375
    ['autumn of 191 6, of', 'autumn of 1916, of'], // 378
    ['early as the year 19 15.', 'early as the year 1915.'], // 397
    ['became more important. It was” obvious', 'became more important. It was obvious'], // 307
    ['against the poor, and taking', 'against the poor,” and taking'], // 350
    ['postpone (the unrestricted warfare).” Wilson', 'postpone” (the unrestricted warfare). “Wilson'], // 320
    ['by Field-Marshal von Mackensen, This would', 'by Field-Marshal von Mackensen. This would'], // 249
    ['delivered on the 31st January,\n\nThe Chief', 'delivered on the 31st January.\n\nThe Chief'], // 318
    ["Rennenkampf 's", "Rennenkampf's", 2], // chapter 3
    // fix 1: end
    // last: the long dash closed up, as the print sets it
    [' — ', '—', 107], ['— ', '—', 3],
  ],
  2: [
    // (a mark the OCR ran into the next word, and its note)
    // (2 January 2027, at the landing: the reading sets this page's mark after the second word, "regiments* as[1]", and
    // the mend moves it to the first. Until then a second mark was added at the first word and the reading's own stayed
    // behind it, a mark "[2]" that no note answered to, and the next note of the chapter was numbered 3.)
    ['regiments* as[1]', 'regiments[1] as'], // 575
    ['MY WAR MEMORIES,\n\n19144918.\n\nTHE ENTENTE ATTACK, JANUARY-\nJUNE, 1917', 'THE ENTENTE ATTACK, JANUARY–JUNE, 1917'], // 403
    ['THE BATTLE OF FLANDERS AND THE COL- LAPSE OF RUSSIA IN THE SUMMER AND\n\nAUTUMN OF 1917\n\nFOLLOWING on the prelude in the Wytschaete salient\n\non', 'THE BATTLE OF FLANDERS AND THE COLLAPSE OF RUSSIA IN THE SUMMER AND AUTUMN OF 1917\n\nI\n\nFollowing on the prelude in the Wytschaete salient on'], // 476
    ['THE PREPARATIONS FOR THE ATTACK IN\n\nTHE WEST IN 1918', 'THE PREPARATIONS FOR THE ATTACK IN THE WEST IN 1918'], // 537
    ['THE OFFENSIVE IN THE WEST, 1918\n(MAP IX.)', 'THE OFFENSIVE IN THE WEST, 1918\n\n(Map IX.)'], // 589
    ['THE LAST PHASE. SUMMER AND AUTUMN,\n\n1918.\n(MAPS X. AND VII)', 'THE LAST PHASE. SUMMER AND AUTUMN, 1918.\n\n(Maps X. and VII)'], // 679
    ['AUGUST 8th was', 'August 8th was'], // 679
    // the numbers of the chapters' parts that the OCR lost or that stand at a page's head
    ['Events turned out as we had expected', 'V\n\nEvents turned out as we had expected'], // 431
    ['Apart from the lack of vigour shown', 'II\n\nApart from the lack of vigour shown'], // 485
    ['After the outburst of activity in September', 'V\n\nAfter the outburst of activity in September'], // 502
    ['Besides the problems of peace, the most', 'IX\n\nBesides the problems of peace, the most'], // 531
    ['Owing to the break-down of Russia the', 'I\n\nOwing to the break-down of Russia the'], // 537
    ['In the meantime the peace delegations', 'III\n\nIn the meantime the peace delegations'], // 551
    ['Accordingly, hostilities recommenced', 'V\n\nAccordingly, hostilities recommenced'], // 561
    ['During January and February the divisions', 'VIII\n\nDuring January and February the divisions'], // 583
    ['During the great events in the West,', 'V\n\nDuring the great events in the West,'], // 617
    ['The preparations for the third great', 'IX\n\nThe preparations for the third great'], // 663
    ['Meanwhile the position in Berlin had', 'V\n\nMeanwhile the position in Berlin had'], // 718
    ['In his first important Reichstag speech', 'VII\n\nIn his first important Reichstag speech'], // 731
    // misreadings of one place, each with its printed page
    ['Austro-Hun-garian', 'Austro-Hungarian', 3], // 403, 404, 435, 441, 442, 452, 482, 485
    ['Alsace-Lonaine', 'Alsace-Lorraine'], // 469
    ['Alsace-Lor-rainers', 'Alsace-Lorrainers'], // 642
    ['post-Bis-marckian', 'post-Bismarckian'], // 607, 654
    ['Army* wished', 'Army wished'], // 430
    ['that German}/ would', 'that Germany would'], // 445
    ['and •more', 'and more'], // 408, 415, 439, 444, 449, 450, 467, 472
    ['\n\n** These four', '\n\n“These four'], // 459, 573
    ['Navy}\', but', 'Navy, but'], // 506
    ['state **i affairs', 'state of affairs'], // 528
    ['the * atter', 'the latter'], // 540
    ['by the *way', 'by the way'], // 522, 553
    ['route — ■ Cernavoda-Constanza —', 'route — Cernavoda-Constanza —'], // 568
    ['in February}/ and', 'in February, and'], // 412, 572, 665
    ['infantry ^ let', 'infantry, let'], // 574
    ['up the^ must', 'up they must'], // 580
    ['becoming <denser> and *n places', 'becoming denser and in places'], // 599
    ['the^French', 'the French'], // 600
    ['pressure* and', 'pressure, and'], // 603
    ['displayed b}^ our', 'displayed by our'], // 604
    ['again^ which', 'again, which'], // 618
    ['was* not', 'was not'], // 403, 405, 406, 407, 408, 409, 415, 421
    ['I said: \'* If I', 'I said: “If I'], // 751
    ['measure^ on', 'measure on'], // 758
    ['why ,the', 'why the'], // 538
    ['these pcis! years', 'these past years'], // 644
    ['Micha\'ehV', 'Michaelis\''], // 525
    ['only reco,\n\nft\n\nnized by', 'only recognized by'], // 547
    ['neces sary', 'necessary'], // 615
    ['sub” stantial', 'substantial'], // 716
    ['sub” marine', 'submarine'], // 741
    ['Dis tricts', 'Districts'], // 461
    ['pop ulation', 'population'], // 473
    ['Gove rnment', 'Government'], // 662
    ['the ar tillery', 'the artillery'], // 582
    ['streng th', 'strength'], // 612
    ['Wot an', 'Wotan'], // 422
    ['e ff ect', 'effect'], // 671
    ['f alling-off', 'falling-off'], // 451
    ['Armenia, t hough', 'Armenia, though'], // 620
    ['of S oissons', 'of Soissons'], // 615
    ['Haef ten', 'Haeften'], // 702
    ['count ei -attack', 'counter-attack'], // 436
    ['where .t would', 'where it would'], // 410
    ['out M Alberich “according to plan.', 'out “Alberich” according to plan.'], // 407
    ['of;the', 'of the'], // 531
    ['before g a.m.', 'before 9 a.m.'], // 598
    ['“auxiliary “I arms', '“auxiliary” arms'], // 575
    ['be done- The', 'be done. The'], // 409, 655
    ['inhabitants- Alsace', 'inhabitants. Alsace'], // 407, 409, 467, 474, 521, 551, 552, 562
    ['Thierry- General', 'Thierry. General'], // 630
    ['for- me', 'for me'], // 515, 684, 762, 763, 764
    ['arm\'slength', 'arm\'s length'], // 708
    ['Arnim — -Army', 'Arnim — Army'], // 411
    ['been!T”', 'been!”'], // 418
    ['chapter!I I', 'chapter! I'], // 612
    ['as follows: u If', 'as follows: “If'], // 416
    ['dissuaded us, H in', 'dissuaded us, “in'], // 473
    ['von Waldo w', 'von Waldow'], // 556
    ['Czernin\' s', 'Czernin\'s'], // 568
    ['at n a.m.', 'at 11 a.m.'], // 597
    ['the L. of C, officers', 'the L. of C., officers'], // 649
    ['W e were', 'We were'], // 750
    ['ex_ plained', 'explained'], // 575
    ['the 17th and and Armies', 'the 17th and 2nd Armies'], // 599
    ['the and Army', 'the 2nd Army', 3], // 599, 679
    ['G.H.Q. , was', 'G.H.Q., was'], // 403, 408, 434, 438, 539, 601, 623, 667
    ['Nicolaieff , and', 'Nicolaieff, and'], // 622
    ['could effect nothing. Rumania was', 'could effect nothing.\n\nRumania was'], // 570
    ['very hilly country. These two', 'very hilly country.\n\nThese two'], // 590
    ['held the Danube. We stood', 'held the Danube.\n\nWe stood'], // 767
    ['beyond our power. The guilt', 'beyond our power.\n\nThe guilt'], // 770
    ['Quartermaster- General', 'Quartermaster-General', 2], // 567, 593
    ['Settlement- Companies', 'Settlement-Companies'], // 467
    ['Commander-in- Chief', 'Commander-in-Chief', 2], // 448, 531
    ['Lieutenant- General', 'Lieutenant-General'], // 466
    ['Villers- Bretonneux', 'Villers-Bretonneux'], // 600
    ['Soissons- Hartennes', 'Soissons-Hartennes'], // 671
    ['Vouziers- Grandpré', 'Vouziers-Grandpré'], // 744
    ['Austro- Hungarian', 'Austro-Hungarian', 6], // 500, 556, 566, 610, 629, 730
    ['Bethmann- Hollweg', 'Bethmann-Hollweg'], // 549
    ['Villers- Guislain', 'Villers-Guislain'], // 591
    ['Hunding- Brunhild', 'Hunding-Brunhild', 2], // 698, 743
    ['Alsace- Lorraine', 'Alsace-Lorraine', 2], // 475, 522
    ['Austria- Hungary', 'Austria-Hungary', 10], // 483, 502, 545, 546, 556, 557, 623, 625
    ['Under- Secretary', 'Under-Secretary'], // 535
    ['Château- Thierry', 'Château-Thierry', 2], // 630, 663, 671
    ['Vice- Chancellor', 'Vice-Chancellor', 3], // 724, 737
    ['Pflanzer- Baltin', 'Pflanzer-Baltin'], // 746
    ['Guard- Infantry', 'Guard-Infantry'], // 696
    ['well- organized', 'well-organized'], // 767
    ['Field- Marshal', 'Field-Marshal', 17], // 440, 456, 458, 468, 528, 531, 569, 623
    ['Austro- Polish', 'Austro-Polish'], // 442
    ['Arras- Cambrai', 'Arras-Cambrai'], // 695
    ['Guard- Cavalry', 'Guard-Cavalry'], // 696
    ['Antwerp- Meuse', 'Antwerp-Meuse', 2], // 746, 767
    ['time- wasting', 'time-wasting'], // 719
    ['Pan- Islamic', 'Pan-Islamic'], // 620
    ['patch- work', 'patch-work'], // 460
    ['world- war', 'world-war'], // 530, 557, 722
    ['out- voted', 'out-voted'], // 531
    ['Arras- La', 'Arras-La'], // 596
    ['Lieut. -', 'Lieut.-', 6], // 407, 460, 497, 693, 736, 743
    ['a battlefield rendered', 'a battle-field rendered'], // 408
    ['old battlefields of', 'old battle-fields of'], // 592
    ['Somme battlefield. They', 'Somme battle-field. They'], // 602
    ['bloody battlefield. Many', 'bloody battle-field. Many'], // 740
    ['The counterattacking divisions', 'The counter-attacking divisions'], // 421
    ['a counterattack division.', 'a counter-attack division.'], // 425
    ['enemy counterattacks was', 'enemy counter-attacks was'], // 430
    ['the counterattack he', 'the counter-attack he'], // 434, 435
    ['our counterattacks and', 'our counter-attacks and'], // 480, 489
    ['the northwest of', 'the north-west of'], // 424, 694
    ['mere windowdressing, intended', 'mere window-dressing, intended'], // 449
    ['not cooperate with', 'not co-operate with'], // 456
    ['heavy gasbombardment and', 'heavy gas-bombardment and'], // 492
    ['enemy supplydepot.', 'enemy supply-depot.'], // 497
    ['unimportant counterproposals. I', 'unimportant counter-proposals. I'], // 514
    ['though wellmeant, was', 'though well-meant, was'], // 530
    ['these battleflights were', 'these battle-flights were'], // 577
    ['only bombcarriers for', 'only bomb-carriers for'], // 577
    ['by soundranging, flash-spotting', 'by sound-ranging, flash-spotting'], // 578
    ['a trenchmortar company.', 'a trench-mortar company.'], // 596
    ['the playedout divisions', 'the played-out divisions'], // 601
    ['that lowlying, intersected', 'that low-lying, intersected'], // 611
    ['in clearlyworded telegrams.', 'in clearly-worded telegrams.'], // 620
    ['a peacetime policy', 'a peace-time policy'], // 625
    ['loyal noncommissioned officers', 'loyal non-commissioned officers'], // 650
    ['the noncommissioned officers.', 'the non-commissioned officers.'], // 647, 650
    ['the cooperation of', 'the co-operation of'], // 452, 455, 593, 660
    ['the manpower of', 'the man-power of'], // 660
    ['of manpower at', 'of man-power at'], // 726
    ['and southwest of', 'and south-west of'], // 670, 672
    ['the southwest of', 'the south-west of'], // 695, 757
    ['attacked. Welltimed counter-attacks', 'attacked. Well-timed counter-attacks'], // 692
    ['heights northeast of', 'heights north-east of'], // 695, 743
    ['and selfinterested for', 'and self-interested for'], // 733
    ['two lastmentioned armies', 'two last-mentioned armies'], // 744
    ['20th and 2 1st August', '20th and 21st August'], // 479, 666, 672
    ['on the 2 1st March. Th', 'on the 21st March. Th'], // 403, 404, 405, 406, 407, 408, 409, 410
    ['early on the 2 1st found', 'early on the 21st found'], // 665, 672
    ['the 1 8th Army had', 'the 18th Army had'], // 403, 404, 405, 406, 407, 408, 409, 410
    ['that of the 1 8th Army to', 'that of the 18th Army to'], // 412, 446, 462, 514, 527, 529, 566, 579
    ['and our role in Berlin', 'and our rôle in Berlin'], // 445
    ['the G.O.C/s of', 'the G.O.C.\'s of'], // 461
    ['peace-lovers. At. that time', 'peace-lovers. At that time'], // 442
    ['military leaders in seeming victory', 'military leaders in securing victory'], // 446
    ['uninhabited and unfilled areas', 'uninhabited and untilled areas'], // 467
    ['and lines 01 communication', 'and lines of communication'], // 487
    ['U.S.A. Charge d', 'U.S.A. Chargé d'], // 469
    ['said: \' In my opinion', 'said: ‘In my opinion'], // 417
    ['Local Councils “were to be', '“Local Councils” were to be'], // 473
    ['called it, the work of enlightenment', 'called it, the “work of enlightenment'], // 460
    ['we might starve,\'', 'we might starve,'], // 517
    ['and join in the light, who', 'and join in the fight, who'], // 530
    ['a satisfactory solution\' possible', 'a satisfactory solution possible'], // 530
    ['the German and Austria representatives', 'the German and Austrian representatives'], // 552
    ['a valuable help to me. and I', 'a valuable help to me, and I'], // 564
    ['former military attache in Rumania', 'former military attaché in Rumania'], // 568
    ['we sent a specialty experienced', 'we sent a specially experienced'], // 581
    ['statement, and Heir Max', 'statement, and Herr Max'], // 595
    ['not only 03/ love', 'not only by love'], // 587
    ['St. Quentin;o north of', 'St. Quentin; north of'], // 590
    ['The and Army was fresher', 'The 2nd Army was fresher'], // 599
    ['be determined, a? we were', 'be determined, as we were'], // 601
    ['indeed, lt seemed', 'indeed, it seemed'], // 598
    ['now becoming denser and in places', 'now becoming denser, and in places'], // 599
    ['proper military role', 'proper military rôle'], // 620
    ['Finnish officers .', 'Finnish officers.'], // 627
    ['of Laon)-south', 'of Laon)–south'], // 615
    ['Rupprecht \'s Group reached', 'Rupprecht\'s Group reached'], // 638
    ['hard all the way . the', 'hard all the way; the'], // 599
    ['sacrifice and devotion 1 There', 'sacrifice and devotion! There'], // 648
    ['the Caucasus, General \'Alexeieff,', 'the Caucasus, General Alexeieff,'], // 656
    ['to be brought about/\'', 'to be brought about.”'], // 652, 686
    ['wrote as follows: 1 We would', 'wrote as follows: “We would'], // 519
    ['thus liberated. 1 In the meantime', 'thus liberated.\n\nIn the meantime'], // 627
    ['be number one I”', 'be number one!”'], // 417
    ['told me: \' So soon', 'told me: ‘So soon'], // 653
    ['if i he enemy', 'if the enemy'], // 720
    ['re-examine and “perfect our', 're-examine and perfect our'], // 664
    ['(Maps X. and VII)', '(Maps X. and VII.)'], // 679
    ['South-west of Marie, the Hermann', 'South-west of Marle, the Hermann'], // 698
    ['attack against\n\nThe\n\nthe northern', 'attack against the northern'], // 709
    ['Combres heights. enemy penetrated', 'Combres heights. The enemy penetrated'], // 709
    ['steadily worse., but', 'steadily worse, but'], // 711
    ['been noticed rs early', 'been noticed as early'], // 708
    ['to Laon-Marle-Sissonethe Aisne', 'to Laon-Marle-Sissone-the Aisne'], // 743
    ['upstream to Grand Pre.', 'upstream to Grand Pré.'], // 743
    ['the poor\' communications', 'the poor communications'], // 503
    ['was to\' sign', 'was to sign'], // 561
    ['dispatched by the\' Army', 'dispatched by the Army'], // 670
    ['position in\' the Balkans', 'position in the Balkans'], // 724
    ['not less than\' two', 'not less than two'], // 754
    ['acted on this view. Li general', 'acted on this view. In general'], // 727
    ['even “L. of C,”', 'even “L. of C.,”'], // 720
    ['of our descendants/\' And again:\n\n1 Whatever', 'of our descendants.” And again:\n\n“Whatever'], // 731
    ['Vouziers and Grand Pre,', 'Vouziers and Grand Pré,'], // 758
    ['shortage of men. drafts', 'shortage of men, drafts'], // 749
    ['breaking off. negotiations', 'breaking off negotiations'], // 754
    ['would have fought on/\' What', 'would have fought on.” What'], // 755
    ['to the nation: \' There is', 'to the nation: ‘There is'], // 752
    ['of indemnities \' —', 'of indemnities’ —'], // 521, 752
    ['nation feels: \' We are', 'nation feels: ‘We are'], // 752
    ['the sponge \' —', 'the sponge’ —'], // 706, 752, 756
    ['must say: \' Tell us', 'must say: ‘Tell us'], // 754
    ['must be” No! “\'', 'must be “No!”’'], // 754
    ['the phrase \' Peace of Justice \' merely', 'the phrase ‘Peace of Justice’ merely'], // 761
    ['“Blackleg,\' \' and” You\'re prolonging the war,” expressions', '“Blackleg,” and “You\'re prolonging the war,” expressions'], // 683
    ['as far as the Aronde-\n', 'as far as the Aronde.\n'], // 634
    ['not a foot was in enemy occupation\n', 'not a foot was in enemy occupation.\n'], // 716
    ['the horse \' Belgium? \' It', 'the horse ‘Belgium?’ It'], // 515
    ['to definite “decisions.', 'to definite decisions.'], // 678
    // fix 2: end
    // last: the long dash closed up, as the print sets it
    [' — ', '—', 86], ['— ', '—'],
  ],
};

/** How volume 1 or 2 is read. */
const scan = volume => ({
  id: `mywarmemories1910${volume}lude`, witness: `in.ernet.dli.2015.4537${volume === 1 ? 7 : 8}`, witnessFile: `2015.4537${volume === 1 ? 7 : 8}.My-War-Memories--Vol${volume}`,
  pages: PAGES[volume], maskOut: MAPS[volume], marks: MARKS[volume], words: WORDS, restart: /^(?!)/, trustScan: true, dropCaps: true, furniture: FURNITURE,
  respell: RESPELL[volume], fix: FIX[volume],
});

const CHAPTERS = {
  1: [
    ['MY THOUGHTS AND ACTIONS', 'My Thoughts and Actions'],
    ['LIÉGE', 'Liége'],
    ['TANNENBERG', 'Tannenberg'],
    ['THE CAMPAIGN IN POLAND. AUTUMN, 1914', 'The Campaign in Poland. Autumn, 1914'],
    ['THE WINTER BATTLE IN MASURIA. FEBRUARY TO MARCH, 1915.', 'The Winter Battle in Masuria. February to March, 1915'],
    ['THE SUMMER CAMPAIGN AGAINST RUSSIA, 1915', 'The Summer Campaign against Russia, 1915'],
    ['THE HEADQUARTERS OF THE COMMANDER-IN-CHIEF IN THE EAST AT KOVNO, OCTOBER, 1915, TO JULY, 1916', 'The Headquarters of the Commander-in-Chief in the East at Kovno, October, 1915, to July, 1916'],
    ['THE EXTENDED COMMAND ON THE EAST FRONT, AUGUST, 1916', 'The Extended Command on the East Front, August, 1916'],
    ['THE ENTENTE OFFENSIVE, AUTUMN, 1916.', 'The Entente Offensive, Autumn, 1916'],
    ['THE POSITION AT THE CLOSE OF 1916 AND BEGINNING OF 1917', 'The Position at the Close of 1916 and Beginning of 1917'],
    ['THE BASIS OF FUTURE OPERATIONS AND OUR WAR MACHINE', 'The Basis of Future Operations and Our War Machine'],
  ],
  2: [
    ['THE ENTENTE ATTACK, JANUARY–JUNE, 1917', 'The Entente Attack, January–June, 1917'],
    ['THE BATTLE OF FLANDERS AND THE COLLAPSE OF RUSSIA IN THE SUMMER AND AUTUMN OF 1917', 'The Battle of Flanders and the Collapse of Russia in the Summer and Autumn of 1917'],
    ['THE PREPARATIONS FOR THE ATTACK IN THE WEST IN 1918', 'The Preparations for the Attack in the West in 1918'],
    ['THE OFFENSIVE IN THE WEST, 1918', 'The Offensive in the West, 1918'],
    ['THE LAST PHASE. SUMMER AND AUTUMN, 1918.', 'The Last Phase. Summer and Autumn, 1918'],
    ['EPILOGUE', 'Epilogue'],
  ],
};
const layout = volume => ({
  ...(volume === 1 ? { front: { title: 'Dedication and preface', pieces: [{ heading: /^PREFACE$/, title: 'Preface' }] } } : {}),
  sections: CHAPTERS[volume].map(([head, title], i) => ({ heading: new RegExp(`^${head.replace(/[.()]/g, '\\$&')}$`), n: i + (volume === 1 ? 1 : 12), title })),
  chapter: { heading: /^(?!)/, count: 0 },
  notes: 'bracket',
  ...(volume === 1 ? { keep: [/^I have given myself$/] } : {}), // the hymn of printed page 180, four lines set flush in the scan's text
});

/** The rights finding, in words. */
const RIGHTS = 'Erich Ludendorff died on 20 December 1937 (English Wikipedia, Erich Ludendorff, revision 1393693479, read 1 January 2027; Wikidata Q58579), so his term in Ireland and the UK '
  + '(life plus 70 years) ended on 31 December 2007. The English translation was published without a translator’s name: the title pages, their backs and the front matter of both volumes of 1919, read on '
  + 'the page images on 1 January 2027, name nobody but the author, and the translator’s notes are signed “Tr.” and no more. None was found in the library catalogues, trade lists, reviews and bibliographies read on '
  + '31 December 2026, among them the records of the Library of Congress, the British Library and the National Library of Scotland; the standard bibliography, B. Q. Morgan’s A Critical Bibliography of German Literature in '
  + 'English Translation (second edition, 1938), gives “Tr. anon.” (entry 5898). A work of unknown authorship is protected for 70 years from its publication (Directive 2006/116/EC, article 1(3); Copyright, Designs and '
  + 'Patents Act 1988, s.12(3), read 25 December 2026; Copyright and Related Rights Act 2000, s.24(2), read 1 January 2027), so the translation’s term, from 1919, ended on 31 December 1989. The book was published in London in 1919 '
  + '(its catalogue date; the title page bears none), and every work published before 1931 is in the public domain in the United States.';

const WP = (title, revision) => ({ name: `English Wikipedia, ${title}`, url: `https://en.wikipedia.org/wiki/${title.replace(/ /g, '_')}`, read: '2027-01-01', revision });
const wp = ({ revision, ...s }) => s;
const LIFE = WP('Erich Ludendorff', 1393693479), MYTH = WP('Stab-in-the-back myth', 1393626726);
const book = volume => ({ name: `the book itself (Internet Archive scan mywarmemories1910${volume}lude)`, url: `https://archive.org/details/mywarmemories1910${volume}lude`, read: '2027-01-01' });

/** The credit line: how the text was read, and where it parts from the print. */
const credit = volume => `Internet Archive scan mywarmemories1910${volume}lude, the University of Toronto’s copy of the London edition (Hutchinson & Co., 1919), volume ${volume === 1 ? 'I' : 'II'}. The words are those of its text layer, its `
  + `OCR checked word by word against the OCR of a second copy of the same printing (archive.org/details/in.ernet.dli.2015.${volume === 1 ? 45377 : 45378})${volume === 1 ? ', of two more,' : ''} and against a second machine reading of every page; where those readings agreed against it, the page image decided. No transcription is used. The print’s spellings and misprints are kept. The text parts from the print in its setting: `
  + 'a chapter’s heading is set on one line and the lines that name its period or its maps stand below it, the few footnotes, starred on the page, are numbered and follow the paragraph that cites them, and italics are not carried. Left out are the maps, in the text and on leaves of their own, with their '
  + `captions and lettering (a sentence that points to one stays as printed), the title page, the contents list, the running heads${volume === 1 ? '' : ', the dedication and the Preface, which this volume prints again after volume I, and the index'}. The text is in the public domain.`;

/** The facts of the context mark, each in its source's terms: the same of the author and the claim, and of each volume what it says itself. */
const CONTEXT = volume => [
  { text: 'Made First Quartermaster General of the Great General Staff in 1916, Ludendorff had virtually every decision on Germany’s strategy and war effort in his charge until the country’s defeat in 1918. The article dates his time in that post from 29 August 1916 to 26 October 1918.', source: wp(LIFE) },
  { text: `The Preface${volume === 1 ? '' : ', which the print gives in both volumes and the shelf in volume I,'} says that the book was written at Hessleholmsgard, in Sweden, between November 1918 and February 1919 and completed in Berlin by 23 June, “the day on which we accepted (!) the Peace”, and that it draws chiefly upon its author’s memory.`, source: book(volume) },
  { text: 'The claim known as the stab in the back, an antisemitic and anti-communist conspiracy theory that was widely believed in Germany after 1918, held that the Imperial German Army had not lost the war on the battlefield but had been betrayed on the home front, especially by Jews, by revolutionary socialists and by republican politicians. Historians reject it. They recognise that the collapse of the economy and of morale at home was a factor in the defeat, and point to the army’s lack of further reserves, the danger of invasion from the south and the greater numbers of the Allied forces on the western front as evidence that Germany had already lost the war militarily by late 1918.', source: wp(MYTH) },
  { text: 'Ludendorff is considered largely responsible for the claim, whose foundation he laid in his writings in exile: he insisted that a crisis at home had brought on the surrender while the military situation held firm, and ignored that he himself had pressed the politicians for an armistice on military grounds.', source: wp(LIFE) },
  ...(volume === 1 ? [
    { text: 'This volume prepares the claim. In its last chapter (pages 360 to 365) blockade and propaganda undermine “our moral resolution”, the idea of revolution gains ground in the army and navy “through the Independent Socialists”, and the German people, “at home and the front”, receives its “death-blow”; “our enemies gave us the revolution”, he writes, “and we accepted the poison”. Volume II carries it to its end, in the Epilogue.', source: book(1) },
  ] : [
    { text: 'This volume makes the claim. In the Epilogue (page 767) the “proud German Army, after victoriously resisting an enemy superior in numbers for four years”, “disappeared in a moment”, and “the destruction of Germany’s power to defend herself—the work of Germans—was the most tragic crime the world has witnessed”. Earlier chapters lay the army’s low spirit on the influences that came to it from home (pages 613, 684 and 700).', source: book(2) },
  ]),
  { text: 'After the war right-wing groups turned the claim against the early government of the Weimar Republic, led by the Social Democratic Party of Germany.', source: wp(MYTH) },
];

const NUMERAL = { 1: 'I', 2: 'II' };

/** The entry of one volume: `decisions` its tagging decisions (shelf.mjs). */
export const ludendorffEntry = (volume, { decisions }) => ({
  slug: `my-war-memories-${volume}`,
  title: `My War Memories, 1914–1918, Volume ${NUMERAL[volume]}`,
  author: { name: 'Erich Ludendorff', qid: 'Q58579', born: 1865, died: 1937 },
  // Published without a translator's name (RIGHTS above).
  translator: null,
  set: { slug: 'my-war-memories', title: 'My War Memories, 1914–1918', volume, volumes: 2 },
  // The work: Wikidata Q65185187, Meine Kriegserinnerungen 1914–1918 (Berlin: Mittler & Sohn, 1919: English Wikipedia, Erich Ludendorff,
  // Writings). The Preface: written between November 1918 and February 1919, completed by 23 June 1919.
  work: { qid: 'Q65185187', written: 1919, published: 1919 },
  // The years of the title and of the story; the Epilogue (volume II) looks on to the peace of June 1919.
  era: [1914, 1918],
  scan: { ...scan(volume), licence: credit(volume) },
  published: 1919,
  edition: 'the unsigned English translation, two volumes “with 12 large maps and 46 smaller maps in the text” (London: Hutchinson & Co., 1919)',
  rights: { us: 'pd', uk: 'pd', basis: RIGHTS, checked: '2027-01-01' },
  // No position: the site's courses do not teach Ludendorff or the book, and no source read for this entry places the memoirs on the line
  // from left to right.
  positionNone: 'applies-none',
  // The context mark (card 17.1; the brief of 1 January 2027): the sources' own sentences are in the builder's notes.
  context: {
    kind: 'sensitive', decided: 'BI-32', lawChecked: null,
    describedAs: { text: 'two volumes of detailed memoirs', source: { ...wp(LIFE), locator: `the section World War I, Downfall (revision ${LIFE.revision})` } },
    facts: CONTEXT(volume),
  },
  layout: layout(volume),
  decisions,
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// READINGS KEPT AS PRINTED, each read on the page image (the number is the printed page of the edition). The print is uneven in its
// names, and no form is made to follow another.
//
// Volume I: "enciente" for enceinte, "echelon" beside "échelon", "Dodrubja" once beside "Dobrudja", "now the Konigsberg Landwehr Division"
// without its dots beside "Königsberg", "Würtemberg" throughout, "Seeck" once beside "Seeckt"; "27th A.C." (the first battle of the
// Masurian Lakes), where the 17th Army Corps is the one named beside it elsewhere; "Saturczy-Pustomity" and, later, "Pustomity-Saturtzy";
// "compaign" (401); "great men., and ardently worshipped"; "had no illusions at to what was at stake"; "Operations-Department";
// "the Turkish G.H.Q. was a German—first, General Bronsart"; "the fact that that shortage"; "was carried on on the best lines"; "if the
// Germans did not reply to it; it was worth"; "even receive his official ration, which itself was fixed too low"; commas that stand
// before a capital where a stop is wanted: "the decisive factor here, We could only", "never become serious, It would always", "any
// further, He only let us". The quotation that opens with "The best we could hope for" and the items of the memorandum in chapter 10
// (c10-p55 to p61) are not closed in the print, and are not closed here.
//
// Volume II: "number cf fit men", "sytem", "indemity", "Goverment", "Sparticists" and "Lithaunians" are the print's; "G.H.Q had" without
// its last stop; "Goszler"; "Hauszmann" beside "Haussmann"; "Roedern" beside "Rödern"; "Ecloo" beside "Eecloo"; "Novorissisk" beside
// "Novorossisk"; "Taranrog"; "Skropadsky"; "Azerbaian"; "Buerckner"; "Tirolese"; "Woevre"; "Moeuvres"; "Delmensingen"; "Tarnapol" beside
// "Tarnopol"; "Izonzo" once beside "Isonzo"; "Osel" without its dots beside "Dagö"; "Mezieres" without its accent; "Czernovitz" beside
// "Czernowitz"; "Avres bridgehead"; "the Laon-Marle-Sissone-the Aisne". Three quotations are not closed in the print
// (c12-p131, c12-p152, c13-p223).
//
// READINGS NOT TAKEN. The text layers of the other copies and a second machine reading of every page were laid against this text word by
// word. Where two of them agreed against it (volume I), or where no two of them bore it out (volume II), the place was looked at on the
// page image; a reading the image bore out stands above as a mend, the rest are garbles and are not taken. A reading that stood alone
// against the others in volume I was not looked at, and the list of the rest is not kept here.
// The print's italics are not carried. Words the print breaks at a line's end take the hyphen where the print has it in mid-line
// elsewhere; left joined for want of such a place: bridgehead, artilleryman, postmaster, blackleg, munitionment, remounts, handiwork,
// overhauling, disclosure. Between names the print's short dash stands as a hyphen ("Kovno-Vilna").
