// The tagging decisions of MacNutt's Letters of Cortes (shelf.mjs, cortesEntry; 2 January 2027): what the name pass settled, every record of
// the two casts read against the sentences. A name is a string of the text and its item's QID, or null where it is left plain; at() gives a
// string one item, or none, at the places it lists ("c05-p04#2" is the second time the string stands in that paragraph).
const at = (string, qid, places) => Object.fromEntries(places.split(' ').map(p => {
  const [id, n] = p.split('#');
  return [`${id}: ${string}${n ? ` #${n}` : ''}`, qid];
}));
const untag = (...names) => Object.fromEntries(names.map(n => [n, null]));

export const CORTES_NAMES = {
  1: {
    // Plain wherever they stand unless a place below says otherwise: namesakes, halves of longer names, titles of books, later states and, in the text, men later than it.
    ...untag(
      'Mexico', 'Greece', 'Egypt', 'China', 'Brazil', 'Honduras', 'Guatemala', 'Nicaragua', 'Haiti', 'Philippines', 'Peru', 'Venezuela', 'Bahamas',
      'Switzerland', 'Jamaica', 'England', 'New England', 'Martian', 'Diaz de Solis', 'Juan Diaz de Solis', 'Gonzalo Diaz', 'Juan Diaz', 'Porfirio Diaz',
      'Martin Cortes', 'Don Martin Cortes', 'Martin Cortes y Monroy', 'Pedro Cortes', 'Maria Cortes', 'Doña Maria Cortes', 'Luis Cortes', 'Hernando Grijalba',
      'Jorge Alvarado', 'Jorge de Alvarado', 'Marcos de Aguilar', 'Count de Aguilar', 'Counts of Aguilar', 'Gonzalo de Guzman', 'Alonso de Guzman',
      'Juan Alonso de Guzman', 'Leonor Pizarro', 'Catalina Pizarro', 'Doña Catalina Pizarro', 'Diego Hurtado de Mendoza', 'Diego de Bezerra de Mendoza',
      'Bezerra de Mendoza', 'Nueva España', 'Cartas de Cortes', 'Residencia de Cortes', 'San Juan de Ulua', 'San Juan', 'Santa Cruz', 'San Sebastian',
      'La Trinidad', 'Trinidad', 'Santa Maria', 'paper', 'liberty', 'monarchy', 'Valencia', 'Almeria', 'Francisco Fernandez Puertocarrero', 'Tezozomoc MS',
      'Indies', 'Indias', 'Fernando Tezozomoc', 'Jesus', 'Jesus of Nazareth', 'MS', 'MSS', 'St. John', 'Medina Sidonia', 'Gonzalo Fernandez',
      'Hurtado de Mendoza', 'Vasquez de Tapia', 'Bernaldino Vasquez de Tapia', 'Juan de Ovando', 'Gaspar de Avila', 'Hernando de Saavedra', 'Saavedra',
      'British Museum', 'Conquest of Mexico', 'Prescott', 'Juan de Torquemada', 'Torquemada', 'Clavigero', 'Manuel Orozco y Berra', 'Orozco y Berra',
      'Lucas Alaman', 'Alaman', 'Joaquin Garcia Icazbalceta', 'Garcia Icazbalceta', 'Icazbalceta', 'Archbishop Lorenzana', 'Lorenzana', 'Ixtlilxochitl',
      'Humboldt', 'Arthur Helps', 'Helps', 'William Robertson', 'Robertson', 'Washington Irving', 'Acosta', 'Diego Duran', 'Duran', 'Cogolludo',
      'Hubert Howe Bancroft', 'Bancroft', 'Antonio de Herrera', 'Herrera', 'Solis', 'Desiré Charnay', 'Charnay', 'Brasseur de Bourbourg', 'Stephens',
      'Gayangos', 'Ternaux-Compans', 'Vincente Riva Palacio', 'Gemelli Careri', 'Diego Muñoz Camargo', 'George Folsom', 'Folsom', 'Voltaire',
    ),
    // The crowns, lands and islands as they were in the years told.
    Spain: 'Q766543', Cuba: 'Q586657', Fernandina: 'Q586657', Portugal: 'Q45670', Italy: 'Q145694', Germany: 'Q12548', Rome: 'Q220', Jerusalem: 'Q1218',
    'South Sea': 'Q98', Cholula: 'Q7380613', Churultecal: 'Q7380613', 'Most Holy Trinity': 'Q37090',
    // The conquerors, the officers of the Crown and the chiefs of Mexico under the short names of this print.
    Cortes: 'Q7326', 'Fernand Cortes': 'Q7326', 'Hernando Cortes': 'Q7326', 'Hernan Cortes': 'Q7326', 'Hernan Cortés': 'Q7326', 'Fernan Cortes': 'Q7326',
    Velasquez: 'Q310566', 'Juan Velasquez de Leon': 'Q323254', 'Juan Velasquez': 'Q323254', 'Velasquez de Leon': 'Q323254', Grijalba: 'Q26722',
    Alvarado: 'Q210900', Aguilar: 'Q551554', Olid: 'Q550491', Ordaz: 'Q911242', Sandoval: 'Q1374269', Garay: 'Q925893', 'Nicolas de Ovando': 'Q720589',
    Ovando: 'Q720589', 'Francesco Hernandez de Cordoba': 'Q356785', 'Cristobal de Tapia': 'Q5186539', 'Andres Tapia': 'Q2889246',
    'Nuñez de Guzman': 'Q1333486', Portocarrero: 'Q2839260', 'Alonso Hernandez Portocarrero': 'Q2839260', 'Juan Zumarraga': 'Q442901',
    'Bernardino de Sahagun': 'Q379972', 'Bartolomé de Las Casas': 'Q207416', 'Fray Bartolomé de Las Casas': 'Q207416', 'Bartolomé Las Casas': 'Q207416',
    'Gonzalo Fernandez de Oviedo': 'Q919967', Xicotencatl: 'Q379970', Coanacochtzin: 'Q1622240', 'Charles the Fifth': 'Q32500', Malinalli: 'Q230314',
    // Mary, the mother of Jesus, by the names this print has for her (kept for the book in its cast, so that no other book’s terms move).
    'Blessed Virgin': 'Q345', 'Our Lady': 'Q345',
    // Names that other books of the shelf keep to themselves, kept so here too.
    'New World': 'Q828', Tlascala: 'Q614072', Popocatapetl: 'Q181157',
    // This volume’s own.
    Castile: 'Q217196', 'conquest of Mexico': 'Q828435', 'fall of Mexico': 'Q593267', 'battle of Ceutla': 'Q3636381', Santiago: 'Q117040', Diaz: 'Q315795',
    Pizarro: 'Q44741', Cordoba: 'Q356785', 'Santa Sophia': 'Q12506',
    // Place by place, where the name is not what it mostly is.
    ...at('Trinity', 'Q37090', 'c16-p07'),
    ...at('Vera Cruz', null, 'c12-n13 c12-n180'), // the state and the intendancy
    ...at('Tezozomoc', null, 'c07-n75'), // the chronicler
    ...at('sovereignty', null, 'c12-p268 c12-p272 c15-p03'), // the throne
    ...at('Ixtlilxochitl', 'Q2568485', 'c12-n144#1 c12-n147#1 c12-n147#2'), // the prince of Texcoco, not the historian his descendant
    ...at('Xicotencatl', 'Q732535', 'c12-n31#1 c12-n31#2'), // the elder, lord of Titzatlan
    ...at('Mexico', 'Q1489', 'c05-p11 c05-p14 c05-p17 c05-p19#2 c05-p19#3 c05-p29#1 c05-p30 c05-p35'), // the city rebuilt from 1521
    ...at('Mexico', 'Q13695', 'c12-n58#1 c14-p04#1 c14-p03#2 c15-p03'), // the city before August 1521
    ...at('Spain', null, 'c00-p10 c00-p11 c04-p49'), // the Spain of later centuries
    ...at('Italy', null, 'c00-p11 c04-p57 c04-p59 c04-p52'), // the same
    ...at('Spain', 'Q3399982', 'c07-n27'), // the kingdom of 1825
    ...at('Mexico', 'Q96', 'c07-n27#2'), // the republic of 1825
    ...at('Diaz', null, 'c02-p09 c05-p54 c06-p77 c07-n06 c07-n27#1 c07-n105#1'), // other men of the name
    ...at('Pizarro', null, 'c01-p01 c03-p37 c05-p10 c05-p29#1 c05-p29#2 c05-p29#3 c05-p33 c05-p35#1 c05-p35#2 c06-p88'), // the women of that name; a title
    ...at('Santiago', null, 'c02-p11 c04-p05#1 c04-p05#2 c04-p49 c06-p39 c07-n27 c07-n59 c07-n82 c10-p02 c13-p07'), // a ship, the Order, the saint, Jamaica, Guatemala, Compostella
    ...at('Marques del Valle', null, 'c04-p46 c04-p47 c06-p34#2'), // his descendants
    ...at('Aguilar', null, 'c03-p49 c04-p04 c05-p66 c05-p68'), // other men of the name
    ...at('Alvarado', null, 'c05-p16 c05-p19'), // Jorge, his brother
    ...at('Grijalba', null, 'c04-p13#1 c04-p13#2 c07-p38 c07-p70#1 c07-n27#1 c12-p138 c12-p140 c12-p179'), // another man; the river
    ...at('Leon', 'Q323254', 'c12-p196#2 c12-p196#3'), // Juan Velasquez de Leon
    ...at('Cordoba', 'Q5818', 'c12-p162'), // the city
    ...at('Our Lady', null, 'c05-p11 c05-p16'), // a hospital
    ...at('Columbus', null, 'c06-p98#1 c06-p98#2'), // titles
    ...at('New Spain', null, 'c12-p01 c12-p02 c12-p273 c12-p275 c12-p277'), // the name as the letter of 1520 first gives it, before there was such a realm
    // Writers later than the letters: linked in the translator's notes (1908), plain in the text and in his own chapters.
    ...at('Prescott', 'Q505844', 'c07-n46 c12-n05 c12-n10 c12-n240'),
    ...at('Torquemada', 'Q266443', 'c07-n20 c12-n31'),
    ...at('Clavigero', 'Q1442029', 'c07-n68 c07-n103 c12-n10 c12-n31 c12-n33 c12-n39 c12-n101'),
    ...at('Orozco y Berra', 'Q11259243', 'c07-n06 c07-n16 c07-n27#1 c07-n27#2 c07-n75 c07-n82 c07-n86 c07-n103 c07-n105 c12-n05 c12-n10 c12-n76'),
    ...at('Joaquin Garcia Icazbalceta', 'Q3808593', 'c07-n27'),
    ...at('Icazbalceta', 'Q3808593', 'c07-n103'),
    ...at('Ixtlilxochitl', 'Q1396999', 'c07-n75 c12-n144#2'),
    ...at('Humboldt', 'Q6694', 'c07-n95 c12-n85 c12-n145 c12-n180'),
    ...at('Cogolludo', 'Q2116002', 'c07-n06 c07-n07 c07-n20 c07-n27'),
    ...at('Bancroft', 'Q2748811', 'c07-n07 c07-n46'),
    ...at('Brasseur de Bourbourg', 'Q1066666', 'c07-n07#1 c07-n07#2'),
    ...at('Gayangos', 'Q2063108', 'c07-n23 c12-n81'),
    ...at('Voltaire', 'Q9068', 'c12-n240#1 c12-n240#2'),
  },
  2: {
    // Plain wherever they stand unless a place below says otherwise: namesakes, halves of longer names, titles of books, later states and, in the text, men later than it.
    ...untag(
      'Mexico', 'China', 'Honduras', 'Guatemala', 'Nicaragua', 'Peru', 'Jamaica', 'England', 'New England', 'Gonzalo de Guzman', 'San Juan de Ulua',
      'San Juan', 'Trinidad', 'Santa Maria', 'paper', 'liberty', 'Valencia', 'Indies', 'Jesus', 'MS', 'St. John', 'Hernando de Saavedra', 'Saavedra',
      'Charles III', 'Rome', 'Francisco Hernandez', 'Espiritu Santo', 'Juan Ruano', 'Juan de Ribera', 'Calco', 'Mazatlan', 'Pedro Sanchez', 'Trent', 'India',
      'Republic', 'Medellin', 'Aguilar', 'Prescott', 'Torquemada', 'Clavigero', 'Orozco y Berra', 'Archbishop Lorenzana', 'Lorenzana', 'Ixtlilxochitl',
      'Humboldt', 'Robertson', 'Bancroft', 'Herrera', 'Brasseur de Bourbourg', 'Gayangos', 'Ternaux-Compans',
    ),
    // The crowns, lands and islands as they were in the years told.
    Spain: 'Q766543', Cuba: 'Q586657', Portugal: 'Q45670', Italy: 'Q145694', Germany: 'Q12548', Jerusalem: 'Q1218', 'South Sea': 'Q98', Cholula: 'Q7380613',
    Churultecal: 'Q7380613',
    // The conquerors, the officers of the Crown and the chiefs of Mexico under the short names of this print.
    Cortes: 'Q7326', 'Hernando Cortes': 'Q7326', Velasquez: 'Q310566', Grijalba: 'Q26722', Alvarado: 'Q210900', Olid: 'Q550491', Ordaz: 'Q911242',
    Sandoval: 'Q1374269', Garay: 'Q925893', 'Cristobal de Tapia': 'Q5186539', 'Nuño de Guzman': 'Q1333486', 'Nuñez de Guzman': 'Q1333486',
    Xicotencatl: 'Q379970', Guanacacin: 'Q1622240', Coanacochtzin: 'Q1622240', Guatimucin: 'Q297050', Guatemucin: 'Q297050',
    // Mary, the mother of Jesus, by the names this print has for her (kept for the book in its cast, so that no other book’s terms move).
    'Blessed Virgin': 'Q345', 'Our Lady': 'Q345',
    // Names that other books of the shelf keep to themselves, kept so here too.
    'New World': 'Q828', Tlascala: 'Q614072',
    // This volume’s own.
    Castile: 'Q217196', France: 'Q70972', 'conquest of Mexico': 'Q828435', 'Sorrowful Night': 'Q1308854', 'Council of Trent': 'Q172991',
    'siege of Jerusalem': 'Q844886', 'Juan de Fonseca': 'Q590682', Española: 'Q25277', 'Casa de la Contratacion': 'Q1046537', Salazar: 'Q2836421',
    Tapia: 'Q5186539', Ojeda: 'Q313369', Florin: 'Q3172034', Santiago: 'Q43999', 'Apostle Santiago': 'Q43999', Tututepeque: 'Q1189077',
    'King Ferdinand': 'Q12860', 'Marcos de Aguilar': 'Q6757955', 'Order of St. Dominic': 'Q131479', 'order of St. Dominic': 'Q131479', 'small-pox': 'Q12214',
    'Puerto Caballos': 'Q673089',
    // Place by place, where the name is not what it mostly is.
    ...at('Ixtlilxochitl', 'Q2568485', 'c20-n21#1 c20-n21#2 c20-n34#2 c20-n155 c20-n226'), // the prince of Texcoco, not the historian his descendant
    ...at('Santiago', null, 'c22-n04 c24-n141 c24-n180'), // the Order; the city in Guatemala; a captain
    ...at('Tututepeque', null, 'c22-p13#1 c22-p13#2 c22-p30#1 c22-p30#2 c22-p72'), // the province of that name near Panuco
    ...at('Medellin', 'Q23984122', 'c20-p02 c20-n36'), // the town in Spain; elsewhere the one Cortes founded in New Spain
    ...at('Grijalba', null, 'c22-p05 c24-p182'), // the river
    ...at('Ponce de Leon', 'Q6701006', 'c24-n161'), // Luis Ponce, the judge of residencia
    ...at('Sandoval', null, 'c24-p148 c24-p150 c24-p154'), // Hernando de Sandoval, the lieutenant left at Trujillo
    ...at('Peten-Itza', null, 'c24-n69'), // the town
    ...at('Tapia', null, 'c20-p158'), // Andres de Tapia
    ...at('fall of the city', 'Q593267', 'c20-n196'), // of Mexico, on 13 August 1521
    ...at('Cortes', null, 'c22-n18#1 c22-n18#2 c22-n18#3'), // the Cortes, the parliament of Castile, not the man
    ...at('Estrada', null, 'c20-n155'), // Maria de Estrada
    ...at('Mexico', 'Q13695', 'c20-n21 c20-n48 c20-n141'), // the city before August 1521
    ...at('Mexico', 'Q1489', 'c20-n107#1'), // the city of today
    // Writers later than the letters: linked in the translator's notes (1908), plain in the text and in his own chapters.
    ...at('Prescott', 'Q505844', 'c20-n51 c20-n110 c22-n19 c24-n52'),
    ...at('Torquemada', 'Q266443', 'c20-n07 c20-n141 c20-n144 c24-n52#1 c24-n52#2'),
    ...at('Orozco y Berra', 'Q11259243', 'c20-n132 c20-n134'),
    ...at('Archbishop Lorenzana', 'Q2631035', 'c22-n34 c22-n67 c22-n74 c22-n84'),
    ...at('Lorenzana', 'Q2631035', 'c22-n85'),
    ...at('Ixtlilxochitl', 'Q1396999', 'c20-n34#1 c20-n128 c20-n132'),
    ...at('Humboldt', 'Q6694', 'c20-n196 c20-n228 c22-n69 c22-n71 c24-n52 c24-n102'),
    ...at('Robertson', 'Q1113461', 'c22-n31'),
    ...at('Herrera', 'Q2030849', 'c20-n110#1 c20-n110#2 c20-n155 c22-n49 c22-n92'),
  },
};
