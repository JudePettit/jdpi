// The words of MacNutt's Letters of Cortes that the scans' text layer misreads, each set right as the page image has it (2 January 2027;
// cortes-letters.mjs lays them on the pages before the scan reader reads them). By volume and the scan's leaf, with the printed page:
// [as the layer has it, as the page has it, which of them on the page when it is not the first]; "<x|word" closes the word before with x,
// and '' drops a mark that is no print (a speck, a fold). The places were found by laying the layer against four others of the same
// printing and by looking for every figure, accent, note mark and note number; the page image decided each of them.
export const WORDS_READ = {
  1: {
    15: [['unscrupvdous', 'unscrupulous']], // p. v
    16: [['approwil', 'approval'], ['pr()mi)tcd', 'prompted'], ['A/tec', 'Aztec'], ['Relacioties,', 'Relaciones.'], ['modem', 'modern'], ['wTote', 'wrote'], ['ungamished', 'ungarnished'], ['w^hom', 'whom'], ['wTote,', 'wrote,'], ['Cortes \'s', 'Cortes\'s']], // p. vi
    17: [['Httle', 'little'], ['Sefior', 'Señor']], // p. vii
    18: [['Autares', 'Autores'], ['Espanolcs,', 'Españoles,'], ['oi', 'of'], ['Temaux-Compans,', 'Ternaux-Compans,'], ['Senor', 'Señor'], ['modem', 'modern'], ['Abb6', 'Abbé']], // p. viii
    25: [['Hght', 'light'], ['vitcB', 'vitæ'], ['clarus,\'"', 'clarus,”'], ['cetatis', 'ætatis'], ['femince', 'feminæ'], ['cessit^', 'cessit.”'], ['Cristtano vie jo,', 'Cristiano viejo,']], // p. 3
    26: [['Nufiez', 'Nuñez'], ['1', '1501'], ['50', ''], ['1', '', 2], ['iMedellin.', 'Medellin.']], // p. 4
    27: [['Nino,', 'Niño,'], ['Quintero \'s', 'Quintero\'s']], // p. 5
    28: [['white- winged', 'white-winged'], ['Spiritiim,', 'Spiritum,'], ['mcestos', 'mæstos'], ['soLarctiir,', 'solaretur,'], ['dignatusy', 'dignatus.”'], ['ad\\4sing', 'advising'], ['Ir\\4ng,', 'Irving,'], ['repariimiento', 'repartimiento'], ['Ill', 'III'], ['■,Dc', '; De'], ['Bemal', 'Bernal'], ['151 1', '1511']], // p. 6
    30: [['1NF0RJMATI0N', 'INFORMATION'], ['spat dies', 'spatches'], ['thisassertion,', 'this assertion,'], ['apocr>^phal.', 'apocryphal.'], ['w^hich', 'which']], // p. 8
    31: [['Bartolome', 'Bartolomé'], ['others ;', 'others;']], // p. 9
    32: [['Ovicdo', 'Oviedo'], ['ot', 'of']], // p. 10
    33: [['Dona', 'Doña'], ['to]', 'to'], ['Catalina\' s', 'Catalina\'s']], // p. 11
    34: [['sen-ices.', 'services.'], ['w\'here', 'where'], ['Rebtis', 'Rebus'], ['betw^een', 'between'], ['new^s', 'news']], // p. 12
    35: [['Hist,', 'Hist.'], ['jManuel', 'Manuel'], ['Gomara\' s account', 'Gomara\'s account']], // p. 13
    36: [['Reconciliation', 'reconciliation'], ['discipHne,', 'discipline,'], ['^Magnanimity', 'Magnanimity']], // p. 14
    37: [['serv-ice.', 'service.'], ['15 13,', '1513,'], ['1', '1515'], ['5', ''], ['1', '', 2], ['5', '', 2], ['1 5 1 7', '1517'], ['Hist,', 'Hist.']], // p. 15
    38: [['buiUlings,', 'buildings,'], ['Monteio', 'Montejo'], ['(Bemal', '(Bernal'], ['{Itinerario', '(Itinerario'], ['Icazhalceta,', 'Icazbalceta,'], ['vol,', 'vol.'], ['\\dsited', 'visited']], // p. 16
    39: [['1', '17th'], ['7th', ''], ['Hist,', 'Hist.']], // p. 17
    40: [['recei\\ed', 'received'], ['w^ere', 'were'], ['CLas', '(Las'], ['w^hich', 'which']], // p. 18
    41: [['15 18, and', '1518, and'], ['Archivode', 'Archivo de'], ['w^hich', 'which'], ['afterw^ards', 'afterwards'], ['ever3rthing', 'everything'], ['<io//ar5', 'dollars'], ['Coruna,', 'Coruña,']], // p. 19
    42: [['wasinspired', 'was inspired'], ['protege', 'protégé'], ['w^ould', 'would'], ['w^as', 'was'], ['w^ore.', 'wore.'], ['Bemal', 'Bernal'], ['ever3rthing', 'everything']], // p. 20
    43: [['17,1519,', '17, 1519,']], // p. 21
    44: [['aiTnament,', 'armament,'], ['w^ho', 'who'], ['j\\Iorla,', 'Morla,'], ['overall', 'over all']], // p. 22
    45: [['Santiago,', 'Santiago.'], ['munication ;', 'munication;'], ['Bartolom^', 'Bartolomé']], // p. 23
    46: [['in-egularity', 'irregularity']], // p. 24
    47: [['TPIE', 'THE'], ['lo, 15 19,', '10, 1519,'], ['comimander,', 'commander,']], // p. 25
    48: [['^the', 'the']], // p. 26
    49: [['Caesar', 'Cæsar'], ['Caesar,', 'Cæsar,'], ['Tenochtitlan, Texcoco, andTlaco-', 'Tenochtitlan, Texcoco, and'], ['pan,', 'Tlacopan,'], ['Caesar', 'Cæsar', 2]], // p. 27
    50: [['Cniz.', 'Cruz.'], ['all^there', 'all there']], // p. 28
    51: [['exectiting', 'executing'], [']\\Ielgarejo', 'Melgarejo']], // p. 29
    52: [['frere', 'frère'], ['ie', 'te'], ['iue,', 'tue,'], ['Caesar', 'Cæsar'], ['while.\'in', 'while, in'], ['w^as', 'was']], // p. 30
    54: [['arc', 'are'], ['carr}^', 'carry'], ['b}^', 'by']], // p. 32
    55: [['discipHne', 'discipline'], ['Bemal', 'Bernal']], // p. 33
    56: [['wnth', 'with'], ['w^as', 'was'], ['la\\4shed', 'lavished']], // p. 34
    57: [['{Los', '(Los']], // p. 35
    58: [['pubhc', 'public'], ['pohcy,"', 'policy.”'], ['unforgctable', 'unforgetable'], ['difificult', 'difficult'], ['histor}\'', 'history'], ['w4th', 'with']], // p. 36
    59: [['writes : \' \'', 'writes:'], ['When', '“When'], ['leligious', 'religious'], ['im- ^', 'im-']], // p. 37
    60: [['complexion,', 'complexion.'], ['Hgious', 'ligious'], ['"which', '<”|which']], // p. 38
    61: [['Caesar.', 'Cæsar.'], ['replies :', 'replies:']], // p. 39
    62: [['fraiid', 'fraud'], ['Perm,', 'Penn,'], ['ha\\ e found', 'have found'], ['Hon', 'lion']], // p. 40
    64: [['ist,', '1st,'], ['suflering', 'suffering'], ['{Storia', '(Storia'], ['XXV.)', 'xxv.)'], ['role', 'rôle'], ['Sorrowfid', 'Sorrowful'], ['Alvarado, — not', 'Alvarado,—not']], // p. 42
    65: [['role', 'rôle'], ['Hfe-long', 'life-long'], ['Dofia', 'Doña'], ['Dona', 'Doña'], ['Dofia', 'Doña', 2], ['Dofia', 'Doña', 3], ['Mexico, \\ih. ii.,cap.', 'Mexico, lib. ii., cap.']], // p. 43
    66: [['Dofia', 'Doña'], ['Zufiiga', 'Zuñiga'], ['Dofla', 'Doña'], ['w^here', 'where']], // p. 44
    67: [['Dona', 'Doña'], ['Cortes\' s', 'Cortes\'s'], ['Desire', 'Desiré'], ['conquete', 'conquête'], ['coMa', '..... coûta'], ['d\'etres', 'd\'êtres'], ['emportes', 'emportés'], ['tr ailments:', 'traitments:'], ['cef', 'cet\''], ['genie', 'génie']], // p. 45
    68: [['petit', 'peut'], ['cntrcr', 'entrer'], ['contcste', 'conteste'], ['fi^anx dc I\' humanity."', 'fléaux de l\'humanité.”'], ['\\ailgar', 'vulgar'], ['w^hich', 'which']], // p. 46
    69: [['vcb', 'væ']], // p. 47
    70: [['archaeologist,', 'archæologist,'], ['(Bihliografia', '(Bibliografia'], ['stem', 'stern'], ['Hberator', 'liberator'], ['ha\\\'ing', 'having']], // p. 48
    71: [['hiin.', 'him.'], ['\'risen', 'risen']], // p. 49
    72: [['usuall}^', 'usually'], ['anival', 'arrival']], // p. 50
    73: [['Nufiez', 'Nuñez']], // p. 51
    74: [['pan-ots,', 'parrots,'], ['w^hom', 'whom'], ['cortege', 'cortège']], // p. 52
    75: [['"Cortes', 'Cortes'], ['ever3rwhere', 'everywhere']], // p. 53
    76: [['Nunez', 'Nuñez'], ['realm ;', 'realm;'], ['Captain- General,', 'Captain-General,'], ['avast', 'a vast'], ['\\allages;', 'villages;'], ['tw^elfth', 'twelfth'], ['owti.', 'own.'], ['Hen-era', 'Herrera'], ['vras', 'was'], ['{Dissertazione', '(Dissertazione']], // p. 54
    77: [['Hke', 'like'], ['Dona', 'Doña'], ['Zufiiga,', 'Zuñiga,'], ['henedito', 'benedito'], ['crio;', 'crió;']], // p. 55
    78: [['Dona', 'Doña'], ['Zuniga', 'Zuñiga'], ['Nufiez', 'Nuñez'], ['aiidiencia,', 'audiencia,'], ['Nufiez', 'Nuñez', 2]], // p. 56
    79: [['estabHsh', 'establish'], ['22, 153 1,', '22, 1531,']], // p. 57
    80: [['(Munoz,', '(Muñoz,'], ['torn.', 'tom.'], ['Ixxix.,', 'lxxix.,'], ['ad\\nsed', 'advised'], ['uith', 'with']], // p. 58
    81: [['Tome,', 'Tomé,'], ['Nunez', 'Nuñez'], ['UUoa', 'Ulloa'], ['Agneda,', 'Agueda,']], // p. 59
    82: [['{Noticia', '(Noticia'], ['Hisiorica.', 'Historica.'], ['cedilla,', 'cedula,'], ['i,', '1,'], ['%\\ife\'s', 'wife\'s']], // p. 60
    83: [['{Essai', '(Essai'], ['McBurs,', 'Mœurs,'], ['f orget-', 'forget-']], // p. 61
    84: [['credibiUty.', 'credibility.'], ['suppHant,', 'suppliant,'], ['Ccesarian', 'Cæsarian'], ['ser\\-ice,', 'service,'], ['imder', 'under'], ['this.', 'this,'], ['coeteris', 'cæteris'], ['reign ;', 'reign;']], // p. 62
    86: [['known ;', 'known;']], // p. 64
    88: [['Y\'our', 'Your'], ['ser\\-ant', 'servant'], ['dowTy', 'dowry'], ['w^as', 'was']], // p. 66
    89: [['Hght', 'light'], ['cakn,', 'calm,'], ['w^as', 'was'], ['justice ;', 'justice;']], // p. 67
    90: [['{la', '(la'], ['Conccpcion)', 'Concepcion)'], ['estabHshed', 'established'], ['wAW', 'will'], ['poseia,', 'poseía,'], ['enriquecia', 'enriquecía'], ['dd', 'de'], ['w^as', 'was'], ['Zufiiga,', 'Zuñiga,']], // p. 68
    91: [['chan tings,', 'chantings,']], // p. 69
    92: [['unwilhng', 'unwilling'], ['Senor', 'Señor'], ['WTOte', 'wrote'], ['Senor', 'Señor', 2], ['Sefior', 'Señor'], ['mooted ;', 'mooted;'], [']\\Iu-', 'Mu-'], ['w^as', 'was'], ['new^spa-', 'newspa-'], ['Sefior', 'Señor', 2]], // p. 70
    93: [['Senor', 'Señor'], ['facts) ,', 'facts),'], ['{\'\'fueren', '(“fueren']], // p. 71
    94: [['Sefior', 'Señor'], ['Seiior', 'Señor'], ['Sefior', 'Señor', 2], ['Seiior', 'Señor', 2], ['^he', 'he'], ['beHeved,', 'believed,']], // p. 72
    95: [['Sefior', 'Señor']], // p. 73
    99: [['Caesarian', 'Cæsarian']], // p. 77
    100: [['e.Kecutors.', 'executors.'], ['pro\\\'ided', 'provided'], ['ser\\\'ing', 'serving']], // p. 78
    101: [['Dona', 'Doña'], ['Zuniga,', 'Zuñiga,'], ['Doha', 'Doña'], ['Dona', 'Doña', 2], ['(Cuernavaca) ,', '(Cuernavaca),'], ['Dona', 'Doña', 3], ['chaplains.', 'chaplains,']], // p. 79
    102: [['sen\'ants', 'servants'], ['Mcdcllin,', 'Medellin,'], ['\\\\\'ith', 'with']], // p. 80
    104: [['obhgation', 'obligation'], ['fatiegas', 'fanegas'], ['Seiior', 'Señor'], ['b}^', 'by'], ['ha\\e', 'have']], // p. 82
    105: [['nuns ;', 'nuns;'], ['n^ms', 'nuns']], // p. 83
    106: [['hosjiital', 'hospital'], ['di\\\'ided', 'divided'], ['tow^ns', 'towns']], // p. 84
    108: [['Doiia', 'Doña'], ['Zuniga,', 'Zuñiga,'], ['dowTy ;', 'dowry;'], ['Dona', 'Doña'], ['Dona', 'Doña', 2], ['Zuniga,', 'Zuñiga,', 2], ['Dona', 'Doña', 3], ['Maria»', 'Maria,'], ['ever\\i;hing', 'everything'], ['Dona', 'Doña', 4], ['Dona', 'Doña', 5], ['Dona', 'Doña', 6], ['Hfetime', 'lifetime']], // p. 86
    109: [['ladies.', 'ladies,'], ['Dona', 'Doña'], ['Doha', 'Doña'], ['fnaravedis.', 'maravedis.'], ['ser\\\'e', 'serve'], ['daughters.', 'daughters,'], ['Dona', 'Doña', 2], ['Dona', 'Doña', 3], ['Juana.', 'Juana,'], ['Dona', 'Doña', 4]], // p. 87
    110: [['kinp[dom', 'kingdom'], ['Dofta', 'Doña'], ['Dona', 'Doña'], ['Dona', 'Doña', 2], ['daughter.', 'daughter,'], ['Dona', 'Doña', 3], ['daughter.', 'daughter,', 2], ['Dona', 'Doña', 4], ['Ddvalos,', 'Dávalos,'], ['Doiia', 'Doña'], ['daughter.', 'daughter,', 3], ['Dona', 'Doña', 5]], // p. 88
    111: [['daughter.', 'daughter,'], ['Dona', 'Doña'], ['Dona', 'Doña', 2], ['Dona', 'Doña', 3], ['Dona', 'Doña', 4], ['Dona', 'Doña', 5], ['Dona', 'Doña', 6], ['Dona', 'Doña', 7], ['sister.', 'sister,'], ['Dona', 'Doña', 8]], // p. 89
    112: [['XXXV\\', 'XXXV.'], ['ser\\\'ice,', 'service,'], ['wiiatever', 'whatever'], ['cedilla,', 'cedula,']], // p. 90
    113: [['cotton-fieldsjand', 'cotton-fields and']], // p. 91
    114: [['sendee', 'service'], ['Dona', 'Doña'], ['ser\\\'ice', 'service'], ['-^ith', 'with']], // p. 92
    115: [['Dona', 'Doña'], ['Dona', 'Doña', 2], ['Dona', 'Doña', 3], ['Dona', 'Doña', 4], ['maj-avedis.', 'maravedis.']], // p. 93
    116: [['Nunez,', 'Nuñez,'], ['concermng', 'concerning'], ['Nunez', 'Nuñez']], // p. 94
    117: [['leav^e', 'leave'], ['alread}"-', 'already'], ['Dona', 'Doña'], ['Zufiiga,', 'Zuñiga,']], // p. 95
    118: [['twenty-fiv\'e', 'twenty-five'], ['Doiia', 'Doña'], ['Dona', 'Doña'], ['Dona', 'Doña', 2]], // p. 96
    119: [['Juana', 'Juaña'], ['Zuniga', 'Zuñiga'], ['Dona', 'Doña', 2], ['Dona', 'Doña', 3], ['Dona', 'Doña', 4], ['Dona', 'Doña', 5], ['Zuniga,', 'Zuñiga,'], ['Zimiarraga,', 'Zumarraga,']], // p. 97
    120: [['diicats,', 'ducats,'], ['btdldings', 'buildings'], ['dticats', 'ducats']], // p. 98
    123: [['pubHshed', 'published']], // p. 101
    124: [['winch', 'which'], ['1', '16th'], ['6th', '']], // p. 102
    125: [['Ineditos', 'Inéditos'], ['Espana', 'España'], ['Senor', 'Señor'], ['(Dauphine),', '(Dauphiné),']], // p. 103
    126: [['i6i6.', '1616.'], ['pubHshed', 'published'], ['Documenios,', 'Documentos,'], ['Andres', 'Andrés'], ['Espaiia,', 'España,'], ['INIanuel', 'Manuel'], ['Correspoiidance', 'Correspondance'], ['VEmpereur', 'l\'Empereur'], ['conquet', 'conquêt'], ['followdng:', 'following:'], ['Nu£va', 'Nueva'], ['Espana,', 'España,'], ['Seiiembre,', 'Setiembre,'], ['ano', 'año'], ['ntiestro', 'nuestro'], ['Senor', 'Señor']], // p. 104
    127: [['Bihlioteca', 'Biblioteca'], ['Espanoles,', 'Españoles,'], ['1877 ;', '1877;'], ['Her nan', 'Hernan'], ['Cortes', 'Cortés'], ['Desird', 'Desiré']], // p. 105
    128: [['inter\\\'ention', 'intervention'], ['f', ''], ['modem.', 'modern.']], // p. 106
    129: [['151', '1519'], ['9', '']], // p. 107
    130: [['(I)', '(1)'], ['Getieral', 'General'], ['Conqnista', 'Conquista'], ['Nueva-Espana,', 'Nueva-España,'], ['t^6', 'the']], // p. 108
    131: [['1 5 14,', '1514,']], // p. 109
    132: [['man ;', 'man;'], ['iierra', 'tierra']], // p. 110
    134: [['witli', 'with'], ['prcat', 'great'], ['0\\-iedo', 'Oviedo'], ['Espafia', 'España']], // p. 112
    135: [['Mufioz', 'Muñoz']], // p. 113
    136: [['BARTOLOM^', 'BARTOLOMÉ'], ['Bartolomd', 'Bartolomé'], ['bom', 'born'], ['Columbus onhissecond voyage in', 'Columbus on his second voyage in'], ['encomiendas ,', 'encomiendas,'], ['v.,', 'V.,']], // p. 114
    137: [['endtire', 'endure'], ['voliunes', 'volumes'], ['Espana', 'España'], ['voltmie', 'volume']], // p. 115
    138: [['Dc', 'De'], ['Orbc', 'Orbe'], ['Xovo,', 'Novo,'], ['i)rinted', 'printed'], ['Haklu)i;,', 'Hakluyt,'], ['1 492-1 554.', '1492-1554.'], ['1 6 1 5 , five volumes', '1615, five volumes'], ['6', ''], ['1', '', 3], ['5 ,', ''], ['hi3', 'his']], // p. 116
    139: [[';;ources', 'sources'], ['Spanish- American', 'Spanish-American'], ['(")', '(11)'], ['Antiqiia', 'Antiqua'], ['Senor', 'Señor']], // p. 117
    140: [['orip^inal', 'original'], ['^vrite^s', 'writers'], ['in Icazbalceta\'s', ''], ['Ititierario', 'Itinerario'], ['Documentos', ''], ['Andnitno', 'Anónimo'], ['Iniditos, volume i.', ''], ['Espaha.', 'España.'], ['Munoz', 'Muñoz'], ['i6o8.', '1608.'], ['Espana,', 'España,'], ['delMondo,', 'del Mondo,'], ['Trovers', 'Travers']], // p. 118
    141: [['Yiicatan.', 'Yucatan.'], ['Abbd', 'Abbé'], ['ilisees', 'ilisées'], ['Mextque,', 'Mexique,'], ['Memoires,', 'Mémoires,'], ['Occidentals.', 'Occidentales.'], ['Espana.', 'España.'], ['Bihlioteca', 'Biblioteca'], ['Espanoles.', 'Españoles.'], ['Desire', 'Desiré']], // p. 119
    145: [['Dona', 'Doña'], ['v.,', 'V.,'], ['loth', '10th'], ['July 15 19.', 'July 1519.'], ['Velasquez,^', 'Velasquez,1'], ['AdmiraP', 'Admiral2'], ['^', '<3|'], ['»', '1'], ['5', '3'], ['151 1', '1511'], ['eflfected', 'effected']], // p. 123
    146: [['Cozumcl, ^', 'Cozumel,1'], ['Yucatan, 2', 'Yucatan,2'], ['rephed', 'replied'], ['6^^n.,', 'Gen.,'], ['lib-', 'lib.'], ['Hist,', 'Hist.'], ['Indies,', 'Indias,'], ['\'', '1'], ['{Ah-Cnzamil', '(Ah-Cuzamil'], ['Ixvii.).', 'lxvii.).'], ['Hist,', 'Hist.', 2], ['Bemal', 'Bernal'], ['1 5 1 1 ,', '1511,']], // p. 124
    147: [['^', '<1|'], ['2', '<2|'], ['Ordonez,', 'Ordoñez,'], ['CogoUudo,', 'Cogolludo,'], ['Hist,', 'Hist.'], ['civilis^es', 'civilisées'], ['Bemal', 'Bernal']], // p. 125
    148: [['brini;', 'bring'], ['^', '<1|'], ['Bemal', 'Bernal'], ['Bemal', 'Bernal', 2], ['151 7,', '1517,'], ['Isia', 'Isla'], ['>', '1']], // p. 126
    149: [['Palos,^', 'Palos,1'], ['coun- of', 'coun-'], ['trv', 'try'], ['^', '<3|'], ['ofE', 'off'], ['«', '1'], ['Alvarez ;', 'Alvarez;'], ['Iniquez,', 'Iñiquez,']], // p. 127
    150: [['^', '<1|'], ['them 2', 'them2'], ['^', '<3|', 2], ['"come', '“come'], ['Compendia', 'Compendio'], ['Kimpech) ,', 'Kimpech),'], ['(torn,', '(tom.'], ['*', '2'], ['\'', '3'], ['Bemal', 'Bernal']], // p. 128
    151: [['pub- Expedition', 'pub-'], ['Hshed', 'lished'], ['obtained.^', 'obtained.1'], ['2', '<2|'], ['later.', 'later,'], ['i-vi. ;', 'i-vi.;'], ['Hist,', 'Hist.'], ['ii.^', 'ii.;'], ['»', '1'], ['2 Fray Bartolom6', '2 Fray Bartolomé'], ['deCisereros', 'de Cisereros'], ['Bartolom^', 'Bartolomé']], // p. 129
    152: [['v.\'ith', 'with'], ['eiicomiendas.', 'encomiendas,'], ['cflScials.', 'officials.'], ['11, 15 16,', '11, 1516,'], ['3 ,', '3,'], ['two.', 'two,'], ['Fig^eroa,', 'Figueroa,'], ['in 15 10', 'in 1510'], ['(Espanola),', '(Española),']], // p. 130
    153: [['Guzman,^', 'Guzman,1'], ['2', '<2|'], ['nameof', 'name of'], ['Grijalba,^', 'Grijalba,3'], ['»', '1'], ['Villasana,', 'Villasaña,'], ['Penalosa,', 'Peñalosa,'], ['ist.', '1st.'], ['Varmata', 'l\'armata']], // p. 131
    154: [['vo^^age,', 'voyage,'], ['vi. ;', 'vi.;'], ['CogoUudo,', 'Cogolludo,'], ['iv. ;', 'iv.;']], // p. 132
    155: [['^', '<1|'], ['2', '<2|'], ['^', '<3|', 2], ['Yanez', 'Yañez'], ['*', '<4|'], ['intelligible\']', 'intelligible]'], ['i ,', '1,'], ['*', '4', 2], ['Yanez', 'Yañez', 2], ['jhere', 'here']], // p. 133
    156: [['^^\'^YJ ^ut', 'away; but'], ['^iq', 'he'], ['-^^^s', 'was'], ['^', '<1|']], // p. 134
    157: [['ari\'ived', 'arrived']], // p. 135
    158: [['Femandina,', 'Fernandina,'], ['canied,', 'carried,'], ['aiTnada,', 'armada,'], ['^', '<1|'], ['>A', '1 A'], ['diicat', 'ducat']], // p. 136
    159: [['serve.', 'serve,'], ['feso', 'peso'], ['feso', 'peso', 2]], // p. 137
    160: [['^^^^', 'said'], ['sliould', 'should'], ['pHsh', 'plish'], ['j\\Iajesties.', 'Majesties.'], ['annada,', 'armada,'], ['armada.', 'armada,'], ['Femandina,', 'Fernandina,']], // p. 138
    161: [['^', '<1|'], ['>', '1']], // p. 139
    162: [['vnth', 'with']], // p. 140
    163: [['^', '<1|'], ['2', '<2|'], ['Indians,', 'Indians.'], ['Valdi via,', 'Valdivia,'], ['Hist,', 'Hist.']], // p. 141
    164: [['^', '<1|'], ['"When', 'When'], ['>', '1']], // p. 142
    165: [['Femandina,', 'Fernandina,'], ['in . . , ,', 'in'], ['° \'', '']], // p. 143
    166: [['*', '<1|'], ['Gk)d,', 'God,'], ['»', '1'], ['country .', 'country.'], ['Cortc">\'s', 'Cortes\'s'], ['hiS', 'his']], // p. 144
    167: [['^', '<1|'], ['obHged', 'obliged'], ['"Estabentun,"', '“Estabentun,”']], // p. 145
    168: [['^\'^^^', 'said'], ['it ;', 'it;'], ['f^j-g^', 'first'], ['Majesties ;', 'Majesties;']], // p. 146
    169: [['^', '<1|'], ['»', '1']], // p. 147
    170: [['thorn.', 'them.'], ['Wlion', 'When'], ['bcinp', 'being'], ['wtnindcd', 'wounded'], ['to\\\\Ti,', 'town,'], ['\'', '<1|'], ['>', ''], ['Iviii.,', 'lviii.,'], ['torn,', 'tom.'], ['envoi\'s,', 'envoys,']], // p. 148
    171: [['Ixxx.)', 'lxxx.)']], // p. 149
    172: [['neighbourhcxxl', 'neighbourhood'], ['oiir', 'our']], // p. 150
    173: [['liberated,\'and', 'liberated, and'], ['^', '<1|'], ['«', '1']], // p. 151
    174: [['huntlrcd', 'hundred'], ['ami', 'and'], ['whom,', 'whom'], ['pro\\4nces,', 'provinces,'], ['^', '<1|'], ['\'', '1'], ['inter\\-ention', 'intervention'], ['Bemal', 'Bernal'], ['glorias', 'glorios'], ['Senor', 'Señor'], ['Senor', 'Señor', 2]], // p. 152
    176: [['hail', 'had'], ['an', 'an-'], ['hoUand,', 'holland,'], ['w^hich', 'which'], ['imderstand', 'understand']], // p. 154
    177: [['^', '<1|'], ['\'The', '1 The'], ['loo', '100'], ['Diego', 'Diègo', 3]], // p. 155
    178: [['Ha\\nng', 'Having'], ['serv^ed;', 'served;'], ['\\\\\'ithout', 'without']], // p. 156
    179: [['^', '<1|'], ['.those', 'those'], ['\'', '1']], // p. 157
    180: [['rccci\\\'ing', 'receiving'], ['\\vith', 'with'], ['oflEered', 'offered'], ['oflEering', 'offering']], // p. 158
    181: [['ofhce', 'office']], // p. 159
    182: [['wc', 'we'], ['procurators\'', 'procurators1'], ['carrcro,', 'carrero,'], ['>', '1']], // p. 160
    183: [['tigers^', 'tigers1'], ['^', '<2|'], ['land ;', 'land;'], ['»', '2'], ['iS45toi566;he', '1545 to 1566; he']], // p. 161
    184: [['"^^ ^°"^ ^^^\' ^^^ ^ people', 'we now are, are a people'], ['^', '<1|', 2], ['>', '1']], // p. 162
    185: [['court- yard,', 'court-yard,'], ['-with', 'with'], ['de_', 'de-']], // p. 163
    186: [['bum', 'burn'], ['^', '<1|'], ['[it', 'it'], ['"^oll', 'will'], ['weU', 'well'], ['\'', '1']], // p. 164
    187: [['^', '<1|'], ['»', '1'], ['faciUty', 'facility']], // p. 165
    188: [['sers\'icc', 'service'], ['tt- i', ''], ['\\ our', 'Your'], ['-^^ j^^ ^.^^^', 'in no way'], ['adelaniamiento,', 'adelantamiento,'], ['pro\\nded', 'provided'], ['^^ath', 'with'], ['begim', 'begun'], ['modem', 'modern'], ['A^ionymous', 'Anonymous'], ['modem', 'modern', 2], ['II', 'Il']], // p. 166
    189: [['^', '<1|'], ['Femandina,', 'Fernandina,'], ['\'', '1'], ['Bemaldino', 'Bernaldino'], ['Cermeno,', 'Cermeño,'], ['Umbria\' s', 'Umbria\'s'], ['Bemal', 'Bernal']], // p. 167
    190: [['\\\\\'ithout', 'without'], ['w-ith', 'with'], ['wiU', 'will'], ['reqiiirements,', 'requirements,']], // p. 168
    191: [['^', '<1|'], ['residencta,', 'residencia,'], ['aU', 'all'], ['elsewhere ;', 'elsewhere;'], ['»', '1'], ['residencta', 'residencia']], // p. 169
    192: [['it.\'', 'it.1'], ['«', '1'], ['.■\\', 'A'], ['pendant ;', 'pendant;']], // p. 170
    193: [['.Several', 'Several'], ['hierogl3nphics,', 'hieroglyphics,'], ['forntas', 'formas'], ['cemu-', 'æmu-'], ['lantiir"', 'lantur”'], ['Insults', 'Insulis'], ['Mart)nr', 'Martyr']], // p. 171
    197: [['Bemal', 'Bernal'], [', foretelling', 'foretelling'], ['Bemal', 'Bernal', 2], ['Hist,', 'Hist.'], ['Hi.,', 'lii.,'], ['175', '']], // p. 175
    198: [['Bemal', 'Bernal'], ['Hist,', 'Hist.'], ['Tan', 'Tau']], // p. 176
    199: [['to\'serve', 'to serve'], ['Dona', 'Doña'], ['daughter.', 'daughter,'], ['etc. ,', 'etc.,'], ['natives :', 'natives:']], // p. 177
    200: [['world ;', 'world;'], ['peoples.', 'peoples,'], ['tempest ;', 'tempest;'], ['15 1 1', '1511'], ['Dona', 'Doña']], // p. 178
    201: [['Bemal', 'Bernal'], ['Bartolom6', 'Bartolomé'], ['i6,', '16,'], ['Bemal', 'Bernal', 2], ['i6th', '16th'], ['15 12,', '1512,'], ['Dona', 'Doña'], ['179', '']], // p. 179
    202: [['Hcmal', 'Bernal'], ['151 7.', '1517.'], ['oflicial', 'official'], ['Nunez', 'Nuñez'], ['Coruiia', 'Coruña'], ['Coniiia,', 'Coruña,']], // p. 180
    203: [['victims ;', 'victims;'], ['techcatlis', 'techcatl is'], ['Velad^s', 'Veladés'], ['{Rhetorica', '(Rhetorica'], ['trium.', 'trium'], ['absiniilis', 'absimilis'], ['qucB', 'quæ'], ['goldenjomaments,', 'golden ornaments,'], ['i8i', '']], // p. 181
    204: [['tlien', 'then']], // p. 182
    207: [['Captain- General', 'Captain-General'], ['Doit', 'Don'], ['gives\'ian^account', 'gives an account'], ['15 19', '1519'], ['i', ''], ['nnd', 'and'], ['15 19, I', '1519, I'], ['\'a', 'a']], // p. 185
    208: [['washed', 'wished'], ['told ;', 'told;'], ['like^^dse', 'likewise'], ['Highness\' s pardon', 'Highness\'s pardon'], ['coimtry,', 'country,'], ['account.', 'account,']], // p. 186
    209: [['Montezuma/', 'Montezuma,1'], ['>', '1'], ['bom', 'born'], ['i486', '1486'], ['himible', 'humble']], // p. 187
    210: [['Ilighness\'s', 'Highness\'s'], ['ofTered,', 'offered,'], ['*', '<1|'], ['\'-*^', 'of'], ['^(province', 'province'], ['N,', ''], ['^thousand', 'thousand'], ['Alontezuma,', 'Montezuma,'], ['Highness\' s', 'Highness\'s'], [']\\Iajesty,', 'Majesty,'], ['very,', 'very'], ['\'', '1'], ['Cruz ;', 'Cruz;'], ['A.', 'A']], // p. 188
    213: [['Cermefio,', 'Cermeño,'], ['Pefiate.', 'Peñate.'], ['Femandina,', 'Fernandina,'], ['otherswho,.,', 'others who']], // p. 189
    214: [['k\'ft', 'left'], ['sliips', 'ships'], ['\\vith', 'with'], ['unseaworlhy,', 'unseaworthy,'], ['^', '<1|'], ['whence', '-whence'], ['>', '1'], ['Bemal', 'Bernal'], ['Bemal', 'Bernal', 2], ['Coruna', 'Coruña'], ['Monte jo', 'Montejo'], ['1 6th,', '16th,'], ['loth,', '10th,']], // p. 190
    215: [['Garay/', 'Garay,1'], ['Senor', 'Señor'], ['»', '1'], ['15 18,', '1518,'], ['Pineda.', 'Piñeda.']], // p. 191
    216: [['\\\'ie\\v.', 'view.'], ['w4th', 'with'], ['\\\\ished', 'wished'], ['^', '<1|'], ['an}n,\\\'here', 'anywhere'], ['>', '1'], ['Cruz ;', 'Cruz;'], ['Pineda', 'Piñeda']], // p. 192
    217: [['^', '<1|'], ['[three', 'three'], ['castellanos^', 'castellanos2'], ['casiellano', 'castellano'], ['$1,167.', '$1.167.']], // p. 193
    218: [['^h^"^-', 'them,'], ['Other', 'other'], ['service,', 'service.'], ['^', '<1|'], ['>', '1']], // p. 194
    219: [['^', '<1|'], ['Ceycocnacan,^', 'Ceycocnacan,2'], ['^', '<3|', 2], ['Hke', 'like'], ['»', '1'], ['*', '2']], // p. 195
    220: [['Lena.', 'Leña.'], ['Caltanmi.^', 'Caltanmi.1'], ['unmlling', 'unwilling'], ['\'', '1']], // p. 196
    221: [['ever3rthing', 'everything'], ['\'', ''], ['Yztacmastitan.^', 'Yztacmastitan.1'], ['tow^n', 'town'], ['Tascalteca,^', 'Tascalteca,2'], ['\'', '1', 2], ['states.', 'states,']], // p. 197
    222: [['Bartolome', 'Bartolomé']], // p. 198
    223: [['^', '<1|'], ['ofif', 'off'], ['province ;', 'province;'], ['w^hence', 'whence'], ['I Bernal', '1'], ['{sic)', '(sic)']], // p. 199
    224: [['mth', 'with'], ['\\\\dthout', 'without']], // p. 200
    227: [['hour],', 'hour].'], ['bmall', 'small'], ['w^ould', 'would']], // p. 201
    228: [['^', '<1|'], ['\'', '1']], // p. 202
    229: [['^', '<1|'], ['»', '1']], // p. 203
    230: [['^', '<1|'], ['sav', 'say'], ['\'', '1']], // p. 204
    231: [['carr3dng', 'carrying'], ['houses.', 'houses,']], // p. 205
    232: [['^Vhen', 'When'], ['an}\'"vvhere.', 'anywhere.'], ['^', '<1|'], ['>', '1'], ['hien', 'bien'], ['Hait,', 'était,'], ['mats', 'mais'], ['sortir";', 'sortir”;']], // p. 206
    233: [['won ;', 'won;'], ['^', '<1|'], ['»', '1']], // p. 207
    234: [['^', '<1|'], ['ofT.', 'off.'], ['>', '1'], ['{Ixtabl', '(Ixtabl'], ['them ;', 'them;']], // p. 208
    235: [['Hcense', 'license'], ['Hkewise', 'likewise'], ['im-', 'un-'], ['did>', 'did,'], ['city.', 'city,']], // p. 209
    236: [['feather- work,', 'feather-work,'], ['foiTn', 'form']], // p. 210
    238: [['w^ho', 'who'], ['desolabiUtr."', 'desolabitur.”'], ['^^advice', 'advice'], ['^', '<1|'], ['>', '1']], // p. 212
    239: [['Cheops ;', 'Cheops;'], ['Bemal', 'Bernal']], // p. 213
    240: [['Hved', 'lived']], // p. 214
    241: [['^', '<1|'], ['safe ;', 'safe;'], ['notary ;', 'notary;']], // p. 215
    242: [['pubHc,', 'public,'], ['sho\\^^ng', 'showing'], ['Tascaltccas', 'Tascaltecas'], ['^', '<1|'], ['cit}^,', 'city,'], ['dr}\'\'', 'dry'], ['2', '<2|'], ['mosques.^', 'mosques.3'], ['»', '1'], ['Spaniards.', 'Spaniards,'], ['\'', '2'], ['tnimpets', 'trumpets'], ['*', '3']], // p. 216
    243: [['w^ere', 'were'], ['^', '<1|'], ['»', '1']], // p. 217
    244: [['infonnation', 'information'], ['obsen-ed,', 'observed,'], ['suiprised,', 'surprised,'], ['^', '<1|'], ['"', '1']], // p. 218
    245: [['Alontezuma,', 'Montezuma,'], ['gamson', 'garrison'], ['Hberated', 'liberated'], ['Dona', 'Doña'], ['accompHshing', 'accomplishing'], ['tha', 'the']], // p. 219
    246: [['^', '<1|'], ['ov^er', 'over'], ['Chunjltecal', 'Churultecal'], ['^', '<2|', 2], ['ha\\ing', 'having'], [']\\Iajesty,', 'Majesty,'], ['Ro3^al', 'Royal'], ['wdll', 'will'], ['\'', '1']], // p. 220
    247: [['■', ''], ['w^as', 'was']], // p. 221
    248: [['T', 'I'], ['^', '<1|'], ['2', '<2|'], ['»', '1']], // p. 222
    249: [['welcome ;', 'welcome;'], ['^', '<1|'], ['\'', '1'], ['1 5 19', '1519']], // p. 223
    251: [['^', '<1|'], ['Temixtitan,^', 'Temixtitan,2'], ['w^hich', 'which'], ['tw^o', 'two'], ['»', '1'], ['II. ,', 'II.,']], // p. 225
    252: [['Chuniltecal,', 'Churultecal,'], ['^', '<1|'], ['sla\\-es,', 'slaves,'], ['Chalco,^', 'Chalco,2'], ['Chuniltecal,', 'Churultecal,', 2], ['"', ''], ['>', '1']], // p. 226
    253: [['which.', 'which,'], ['should,', 'should']], // p. 227
    254: [['Amaqueruca,^', 'Amaqueruca,1'], ['well ;', 'well;'], ['the}^', 'they'], ['soe', 'see'], ['»', '1']], // p. 228
    255: [['Htter', 'litter'], ['advantages ;', 'advantages;'], ['maTny', 'many'], ['^', '<1|'], ['»', '1']], // p. 229
    256: [['hut', 'but'], ['^', '<1|'], ['Montezuma ;', 'Montezuma;'], ['w^hich', 'which'], ['2', '<2|'], ['q^^(^', 'and'], ['Were', 'were'], ['Montezurna', 'Montezuma'], ['inore', 'more'], ['»', '1'], ['zoological', 'zoölogical']], // p. 230
    257: [['w^th', 'with'], ['\\', '']], // p. 231
    258: [['Huchilohuchico,\'', 'Huchilohuchico,1'], ['causeway.', 'causeway,'], ['cj \'', ''], ['afterw^ards', 'afterwards'], ['>', '1']], // p. 232
    260: [['w4th', 'with'], ['w^ork,', 'work,'], ['^', '<1|'], ['^j^^ ^^^d,', 'also hold,'], ['living ;', 'living;'], ['2', '<2|'], ['\'[See', '1 See'], ['\'', '2']], // p. 234
    261: [['"vassals;', 'vassals;'], ['da3^s', 'days'], ['deception ;', 'deception;']], // p. 235
    262: [['sliall', 'shall'], ['Hve;', 'live;'], ['country."', 'country.1'], ['semce', 'service'], ['lords,', 'lords.'], ['y', ''], ['beginning.', 'beginning,'], ['Chuiultecal,', 'Churultecal,'], ['^', '<1|'], ['Y^^^ ggj^^', 'had sent'], ['3^et', 'yet'], ['\'', '']], // p. 236
    264: [['serv-e', 'serve'], ['ser\\4ce', 'service'], ['afterguards', 'afterwards'], ['g^^^^^pi^gj^ ^j^^g^', 'accomplish this,'], ['or', 'dal or'], ['occun-ence', 'occurrence']], // p. 238
    265: [['beHeve', 'believe'], ['Hkewise;', 'likewise;'], ['/', '']], // p. 239
    266: [['w^eeping,', 'weeping,'], ['ow^n', 'own'], ['marv^ellous,', 'marvellous,'], ['w^hom', 'whom'], ['w^hether', 'whether']], // p. 240
    267: [['hkewise', 'likewise'], ['afterguards,', 'afterwards,']], // p. 241
    268: [['\\\\\'ith', 'with'], ['m.any', 'many'], ['praved', 'prayed'], ['i', ''], ['^', ''], ['^', '', 2], ['better', 'a better'], ['j^g', 'he']], // p. 242
    269: [['^', '<1|'], ['\'', '1']], // p. 243
    270: [['wlicro', 'where'], ['CoateHcamat', 'Coatelicamat'], ['pequc, ^', 'peque,1'], ['pro\\4nce', 'province'], ['fanegas^', 'fanegas2'], ['^', '<3|', 2], ['\'', '1'], ['»', '2'], ['i', '3']], // p. 244
    271: [['^', '<1|'], ['2', '<2|'], ['Cuacalco,^', 'Cuacalco,3'], ['\'', '1'], ['da', 'de']], // p. 245
    272: [['moutli.', 'mouth.']], // p. 246
    273: [['him ;', 'him;'], ['Haculuacan,^', 'Haculuacan,1'], [',', ''], ['Tezcuco,^', 'Tezcuco,2'], ['»', '1']], // p. 247
    274: [['arc', 'are'], ['man,\'', 'man,1'], ['Tectitl,', 'Tecutl,'], ['abilit}\',', 'ability,'], ['oflfering', 'offering'], ['{Voyage', '(Voyage'], ['>', '1'], ['^letztli', 'Metztli']], // p. 248
    275: [['^', '<1|'], ['CordilUres.', 'Cordillères.'], ['Chamay,', 'Charnay,'], ['56.', '1 56.']], // p. 249
    276: [['cither', 'either'], ['rebelHon', 'rebellion'], ['w^hose', 'whose'], ['^', '<1|']], // p. 250
    277: [['3^our', 'your'], ['w^omen,', 'women,']], // p. 251
    278: [['ser\\^e', 'serve'], ['thev', 'they']], // p. 252
    280: [['cnicifixes,', 'crucifixes,'], ['manner.', 'manner,'], ['pomngers,', 'porringers,'], ['Alontezuma', 'Montezuma'], ['cerbatanas,^', 'cerbatanas,1'], ['»', '1']], // p. 254
    281: [['^', '<1|'], ['sovereign ;', 'sovereign;'], ['>', '1'], ['torn.', 'tom.']], // p. 255
    282: [['mc', 'me'], ['unclerstand', 'understand'], ['^', '<1|'], ['tains ;', 'tains;'], ['w^henev^er', 'whenever'], ['cav^alry', 'cavalry'], ['»', '1']], // p. 256
    283: [['held', 'held,']], // p. 257
    284: [['maguey,^', 'maguey,1'], ['>', '1']], // p. 258
    285: [['ev^erything', 'everything'], ['sect.', 'sect,'], ['first-bom,', 'first-born,'], ['women.', 'women,']], // p. 259
    286: [['\\illage', 'village'], ['^', '<1|'], ['mar\\\'ellous', 'marvellous'], ['Hght,', 'light,'], ['w^hich', 'which'], ['>', '1'], ['V. ,', 'V.,']], // p. 260
    287: [['aboHshed', 'abolished']], // p. 261
    288: [['wdth', 'with'], ['^', '<1|'], ['w^ish', 'wish'], ['>', '1']], // p. 262
    289: [['cerium', 'certum'], ['order ;', 'order;'], ['Montezimia', 'Montezuma']], // p. 263
    290: [['everyw^here', 'everywhere'], ['°^ ^^^^ ^^^ ^^^', 'on this and the'], ['Other', 'other'], ['^', '<1|'], ['neighboui-hood,', 'neighbourhood,'], ['*', '1']], // p. 264
    291: [['obHged', 'obliged'], ['Hmit', 'limit'], ['Spain,', 'Spain.'], ['w^ater,', 'water,'], ['w^ater,', 'water,', 2], ['it ;', 'it;']], // p. 265
    292: [['wath', 'with']], // p. 266
    293: [['fotmd', 'found']], // p. 267
    295: [['15 19,', '1519,'], ['accoimt', 'account'], ['arrived ;', 'arrived;']], // p. 269
    296: [['me,', 'me.'], ['allow^', 'allow']], // p. 270
    297: [['Majesty ;', 'Majesty;']], // p. 271
    298: [['dc', 'de'], ['Narvaoz, \'', 'Narvaez,1'], ['Nar\\^aez', 'Narvaez'], ['w^ould', 'would'], ['>', '1'], ['Bemal', 'Bernal']], // p. 272
    299: [['hanii', 'harm']], // p. 273
    300: [['^', '<1|'], ['aiTnada,', 'armada,'], ['sen-ed,', 'served,'], ['>', '1'], ['XJlua,', 'Ulua,'], ['trivmiph', 'triumph'], ['Bemal', 'Bernal']], // p. 274
    301: [['veiled', 'velled'], ['3^our', 'your']], // p. 275
    302: [['w^ould', 'would']], // p. 276
    303: [['b}^', 'by'], ['w^ho', 'who']], // p. 277
    304: [['Churultccal,', 'Churultecal,'], ['IMontezuma,', 'Montezuma,'], ['w^as', 'was']], // p. 278
    305: [['Nar\\^aez', 'Narvaez'], ['^', '<1|'], ['coimtry', 'country'], ['w4th', 'with'], ['>', '1']], // p. 279
    306: [['I\\Iajesty,', 'Majesty,'], ['m3^self,', 'myself,'], ['^^^^^', 'had'], ['suddenl}^,', 'suddenly,'], ['w^ho', 'who'], ['finished ;', 'finished;']], // p. 280
    307: [['Highness \'s', 'Highness\'s'], ['law,', 'law.'], ['senrice', 'service'], ['Narv^aez,', 'Narvaez,']], // p. 281
    308: [['w-ould', 'would'], ['Narv^aez', 'Narvaez'], ['w^hom', 'whom']], // p. 282
    309: [['akeady', 'already'], ['ofif,', 'off,'], ['w^re', 'were'], ['aU', 'all'], ['Nar\\^aez', 'Narvaez']], // p. 283
    310: [['Narv^aez\'s', 'Narvaez\'s'], ['tw^elve', 'twelve'], ['^', '<1|'], ['\'', '1']], // p. 284
    312: [['\'', '<1|'], ['aliv^e,', 'alive,'], ['wdth', 'with'], ['»', '1']], // p. 286
    313: [['^', '<1|'], ['frightftil', 'frightful'], ['arrow^s', 'arrows']], // p. 287
    314: [['coukl', 'could'], ['salHcd', 'sallied'], ['dow^n', 'down'], ['folloudng', 'following'], ['ser\\-ice', 'service']], // p. 288
    316: [['^', '<1|'], ['betw^een', 'between'], ['w^ar', 'war'], ['fort, \'\'so', 'fort, so'], ['w^ould', 'would'], ['w^ho', 'who'], ['»', '1']], // p. 290
    317: [['sharpened^', 'sharpened1'], ['teiTaces,', 'terraces,'], ['>', '1']], // p. 291
    318: [['them ;', 'them;'], ['^', '<1|'], ['>', '1'], ['temple"', 'temple']], // p. 292
    319: [['0\\vn', 'own']], // p. 293
    320: [['ha\\\'ing', 'having']], // p. 294
    321: [['reHgious', 'religious'], ['escape ;', 'escape;']], // p. 295
    322: [['cany ;', 'carry;']], // p. 296
    323: [['feU,', 'fell,']], // p. 297
    324: [['us7|', 'us.'], ['peojile', 'people'], ['w^hom', 'whom'], ['observ^ed,', 'observed,'], ['going.', 'going,']], // p. 298
    325: [['^', '<1|']], // p. 299
    326: [['hkewise', 'likewise'], ['W\'ere', 'were'], ['sufifering', 'suffering'], ['w^e', 'we'], ['city^', 'city1'], ['w^e', 'we', 2], ['\'', '1'], ['itranges', 'étranges'], ['fUt', 'fût'], ['coruiuite', 'conduite'], ['\'.\'', '”']], // p. 300
    327: [['us ;', 'us;'], ['woimded', 'wounded'], ['ihorses,', 'horses,']], // p. 301
    328: [['w4sh', 'wish'], ['^', '<1|'], ['>', '1']], // p. 302
    329: [['were\' traitors', 'were traitors'], ['recei\\ed,', 'received,'], ['exliausted,', 'exhausted,'], ['w^e', 'we'], ['w4th', 'with'], ['w4th', 'with', 2]], // p. 303
    330: [['w^ere', 'were'], ['weU,', 'well,']], // p. 304
    331: [['us ;', 'us;'], ['ofler,', 'offer,'], ['TOL. I.', 'VOL. I.—']], // p. 305
    332: [['P^ny', 'pany'], ['^j^g', 'the'], ['da^^s,', 'days,'], ['Yoiir', 'Your'], ['rmany', 'many']], // p. 306
    333: [['v^ery', 'very'], ['fact.', 'fact'], ['kilHng', 'killing'], ['Hkewise', 'likewise']], // p. 307
    334: [['infonned', 'informed'], ['ri\\ er', 'river'], ['^lajesty.', 'Majesty.'], ['J pacified.', 'pacified,'], ['^j^^', 'the'], ['tow^ards', 'towards']], // p. 308
    335: [['^', '<1|'], ['2', '<2|']], // p. 309
    336: [['toj', 'to'], ['*', '<1|'], ['shoiild', 'should'], ['sun^ound', 'surround'], ['*', '1', 2]], // p. 310
    337: [['T', 'I']], // p. 311
    338: [['w^ho', 'who'], ['silv^er,', 'silver,']], // p. 312
    340: [['hkcwise', 'likewise'], ['erty ;', 'erty;'], ['rebelHon', 'rebellion'], ['w^arned', 'warned'], ['v^assals', 'vassals'], ['name ;', 'name;'], ['Other', 'other'], ['g^^d', 'and'], ['I city', 'city'], ['w^all', 'wall'], ['tour', 'four'], ['ctu-ves', 'curves'], ['doubhng', 'doubling']], // p. 314
    341: [['coiintry', 'country']], // p. 315
    342: [['allies ;', 'allies;'], ['Hkewise', 'likewise'], ['^hief', 'chief'], ['^q death', 'to death'], ['mler,', 'ruler,']], // p. 316
    343: [['countr}-', 'country'], ['^', '<1|'], ['Zuzula^', 'Zuzula2'], ['zula^', 'zula3'], ['>', '1'], ['* ZozoUa. ^ TamazoUan.', '2 Zozolla. 3 Tamazollan.']], // p. 317
    344: [['G^astoaca', 'Coastoaca'], ['that.', 'that,'], ['othen\\\'ise', 'otherwise'], ['^bout', 'about'], ['g^', 'a'], ['^', '<1|'], ['\'', '1'], ['difiSculties —', 'difficulties—']], // p. 318
    345: [['Xicotencatl\' s', 'Xicotencatl\'s']], // p. 319
    347: [['shoiild', 'should'], ['aU', 'all']], // p. 321
    348: [['everyi\\\'here', 'everywhere']], // p. 322
    349: [['NoTE.^', 'Note.1'], ['>', '1']], // p. 323
    353: [['Senor', 'Señor'], ['Bemal', 'Bernal'], ['contemporaries.', 'contemporaries,'], ['Bemal', 'Bernal', 2], ['Bemal', 'Bernal', 3]], // p. 327
    354: [['antl', 'and'], ['Maliu-', 'Malin-'], ['Dona', 'Doña'], ['love."', 'love.”'], ['hien', 'bien'], ['Puertocarrero \'s', 'Puertocarrero\'s'], ['Bemal', 'Bernal']], // p. 328
    355: [['Dona', 'Doña'], ['ICnight', 'Knight'], ['Bemal', 'Bernal'], ['Dona', 'Doña', 2], ['Dona', 'Doña', 3], ['Bemal', 'Bernal', 2], ['respected ;', 'respected;'], ['Dona', 'Doña', 4], ['Hist,', 'Hist.'], ['cxxi. ;', 'cxxi.;'], ['[p.', 'p.']], // p. 329
    356: [['•j', ''], ['f', ''], ['Andhuac', 'Anáhuac'], ['chief ;', 'chief;']], // p. 330
    357: [['modem', 'modern'], ['Senor', 'Señor'], ['{Disertaciones,', '(Disertaciones,'], ['Senor', 'Señor', 2]], // p. 331
    358: [['fa9ades', 'façades'], ['Constantinople ;', 'Constantinople;'], ['naiveU', 'naïveté']], // p. 332
    360: [['uritiug,', 'writing,'], ['diflEerent', 'different']], // p. 334
    361: [['Andhuac', 'Anáhuac']], // p. 335
    362: [['An^huac', 'Anáhuac'], ['{De', '(De'], ['tindoubtedly', 'undoubtedly']], // p. 336
    363: [['Andhuac', 'Anáhuac'], ['ToUantzinco', 'Tollantzinco'], ['ToUan,', 'Tollan,'], ['hrst', 'first'], ['inAppendix', 'in Appendix']], // p. 337
    364: [['adopted^', 'adopted,'], ['chamel', 'charnel'], ['ver^\'', 'very'], ['%vhich', 'which']], // p. 338
    365: [['archeology,', 'archæology,'], ['modem', 'modern'], ['afiEord,', 'afford,'], ['one :', 'one:']], // p. 339
    366: [['Ktiktilcan,', 'Kukulcan,'], ['Anahuac', 'Anáhuac'], ['one ;', 'one;'], ['3^0', '340']], // p. 340
    367: [['Anahuac', 'Anáhuac']], // p. 341
    368: [['jood', 'food']], // p. 342
    369: [['new-', 'new'], ['froin', 'from'], ['frotn', 'from']], // p. 343
    370: [['tlu\'m', 'them'], ['in\'', 'in'], ['xiv. ;', 'xiv.;'], ['lo,', '10,'], ['Servanda', 'Servando'], ['Bustatnanie;', 'Bustamante;'], ['Chamay,', 'Charnay,']], // p. 344
    371: [['Bemal', 'Bernal'], ['Ixiii.),', 'lxiii.),'], ['Bemal', 'Bernal', 2], ['{Hist.', '(Hist.'], ['coiinted', 'counted'], ['andf', 'and'], ['ourteen ,', 'fourteen,'], ['Bemal', 'Bernal', 3]], // p. 345
    372: [['Bemal', 'Bernal'], ['w-as', 'was'], ['praj^ers.', 'prayers.'], ['tlapanhiiehnetl) ,', 'tlapanhuehuetl),'], ['{Hist.', '(Hist.'], ['Niieva', 'Nueva'], ['Espana,', 'España,'], ['torn,', 'tom.'], ['Bemal', 'Bernal', 2]], // p. 346
    373: [['Anahuac.', 'Anáhuac.'], ['Yanez', 'Yañez'], ['torn,', 'tom.']], // p. 347
    374: [['out.', 'out,']], // p. 348
    375: [['teocalU,', 'teocalli,']], // p. 349
    376: [['contradictinp', 'contradicting'], ['crying :', 'crying:'], ['"You', '“You'], ['efTorts', 'efforts'], ['(i)', '(1)']], // p. 350
    377: [['{Codex', '(Codex'], ['Monteztmia\'s', 'Montezuma\'s'], ['eflEorts', 'efforts'], ['act. . .dispersed,', 'act... dispersed,'], ['directions ...', 'directions...']], // p. 351
    378: [['manv', 'many'], ['(aptid,', '(apud,'], ['Chichitneca) .', 'Chichimeca).'], ['food ;', 'food;'], ['X.)', 'x.)']], // p. 352
    379: [['Ixx.)', 'lxx.)'], ['Munoz', 'Muñoz'], ['Ixx.).', 'lxx.).'], ['Jos^', 'José']], // p. 353
    380: [['laitl. •', 'laid.'], ['cpnceded', 'conceded'], ['Dona', 'Doña']], // p. 354
  },
  2: {
    20: [['15 21,', '1521,'], ['Mendoza\' s', 'Mendoza\'s']], // p. 3
    21: [['all ;', 'all;']], // p. 4
    25: [['follows :', 'follows:'], ['of,', 'of']], // p. 8
    26: [['barbarians ;', 'barbarians;'], ['1', '<1|'], ['i', '1']], // p. 9
    27: [['theCuluans', 'the Culuans'], ['1', '<1|'], ['to Mexico guard,', 'guard,'], ['1 Tezmulocan :', '1 Tezmulocan:'], ['earth- works', 'earth-works']], // p. 10
    28: [['"Brothers,', '“Brothers,']], // p. 11
    29: [['God ;', 'God;']], // p. 12
    32: [['pole,', 'pole,1'], ['! which', 'which']], // p. 13
    33: [['Guaxuta, f which extend', 'Guaxuta,1 which extend']], // p. 14
    34: [['Guan- Cortes', 'Guan-'], ['\'that', 'that']], // p. 15
    35: [['*', '<1|'], ['i', '1']], // p. 16
    37: [['fresh- water', 'fresh-water']], // p. 18
    40: [['information ;', 'information;']], // p. 21
    41: [['Sandoval, 1', 'Sandoval,1'], ['objects :', 'objects:'], ['Cruz ;', 'Cruz;']], // p. 22
    43: [['time;', 'time'], ['/ery', 'very']], // p. 24
    45: [['could ;', 'could;'], ['"Upon', 'Upon']], // p. 26
    47: [['Caesarean', 'Cæsarean']], // p. 28
    52: [['1 Xatlocan :', '1 Xatlocan:'], ['VOL. 11.— 3', '']], // p. 33
    53: [['Guaticlan ; *', 'Guaticlan;1'], ['0f the iake; ^nt', 'of the lake; but'], ['men,,', 'men,'], ['*', '1', 2], ['Mexico ;', 'Mexico;']], // p. 34
    54: [['saying :', 'saying:'], ['say : \' *', 'say: ”'], ['quiet ;', 'quiet;']], // p. 35
    55: [['"Senor', '“Señor']], // p. 36
    56: [['sol- victories in', 'sol-']], // p. 37
    57: [['pichtla,1', 'pichtla, *'], ['"Seflor', '“Señor'], ['Santiago!" 2', 'Santiago!”2'], ['Ayachapichtla ;', 'Ayachapichtla;']], // p. 38
    58: [['\\ery', 'very'], ['1', '<1|']], // p. 39
    59: [['^a(^', 'had'], ['°f', 'of'], ['an(^ pOW(jer which', 'and powder which']], // p. 40
    60: [['*', '<1|']], // p. 41
    61: [['152 1,', '1521,'], ['*', '<1|']], // p. 42
    62: [['the>', 'they'], ['musket -shot', 'musket-shot']], // p. 43
    63: [['attacked ;', 'attacked;']], // p. 44
    65: [['*', '<1|'], ['*', '1', 2], ['canon', 'cañon']], // p. 46
    66: [['aerial', 'aërial']], // p. 47
    67: [['us ;', 'us;'], ['righting', 'fighting'], ['it ;', 'it;']], // p. 48
    68: [['*', '<1|'], ['»', '1']], // p. 49
    69: [['1', '<1|'], ['*', '1'], ['1 5th', '15th']], // p. 50
    70: [['me j ilia', 'mejilla']], // p. 51
    71: [['Temixiitan!', 'Temixtitan!'], ['hill ;', 'hill;'], ['horsemen ;', 'horsemen;']], // p. 52
    72: [['side ;', 'side;']], // p. 53
    73: [['i', '<1|']], // p. 54
    74: [['baggage- train ;', 'baggage-train;'], ['wTell', 'well']], // p. 55
    75: [['*', '<1|'], ['1', '<2|'], ['i', '1'], ['3 Chinantla :', '3 Chinantla:']], // p. 56
    77: [['152 1.', '1521.']], // p. 58
    78: [['righting', 'fighting'], ['"Cas-', '“Cas-'], ['tillo./', 'tilla!'], ['Tlascala/"', 'Tlascala!”'], ['eighty- six', 'eighty-six']], // p. 59
    79: [['Division of c^ °^', 'city of'], ['for the iea(i', 'lead'], ['1', '<1|']], // p. 60
    80: [['Cortes ;', 'Cortes;'], ['Jose"', 'José']], // p. 61
    81: [['l', '<1|'], ['Vie jo,', 'Viejo,']], // p. 62
    82: [['*', '<1|'], ['peace ;', 'peace;'], ['vi. ,', 'vi.,'], ['unpunished ;', 'unpunished;']], // p. 63
    84: [['Temixtitan ;', 'Temixtitan;'], ['enemy „', 'enemy,']], // p. 65
    85: [['l', '<1|'], ['»', '1'], ['Pefion', 'Peñon']], // p. 66
    88: [['brig- of Xoloc', 'brig-'], ['an tines', 'antines'], ['i', '<1|'], ['»', '1']], // p. 69
    94: [['danger ;', 'danger;'], ['J', '<1|']], // p. 75
    95: [['flight ;', 'flight;'], ['*', '<1|'], ['i', '1']], // p. 76
    96: [['i', '<1|'], ['«', '1'], ['say,"', 'say,”']], // p. 77
    97: [['»He', 'He'], ['1', '<1|'], ['Caesarian', 'Cæsarian'], ['»', '1'], ['Otomies :', 'Otomies:'], ['nth', '11th']], // p. 78
    98: [['friends ;', 'friends;']], // p. 79
    99: [['jia(^ accomplished', 'had accomplished'], ['breast- works', 'breast-works']], // p. 80
    100: [['YOL. II. — 6', '']], // p. 81
    101: [['*n ^e', 'in the'], ['Assault on build', 'build']], // p. 82
    102: [['bad', 'had']], // p. 83
    103: [['manoeuvres', 'manœuvres'], ['*', 'I'], ['nave sa^', 'have said'], ['*', '<1|', 2]], // p. 84
    106: [['rilled', 'filled'], ['Alvarado\' s', 'Alvarado\'s']], // p. 87
    107: [['friends. !', 'friends.1']], // p. 88
    108: [['there :', 'there:'], ['Alvarado\' s', 'Alvarado\'s']], // p. 89
    109: [['deserve ;', 'deserve;'], ['m', 'in']], // p. 90
    110: [['righting,', 'fighting,'], ['Alvarado\' s', 'Alvarado\'s']], // p. 91
    111: [['l', '<1|']], // p. 92
    112: [['rilling', 'filling']], // p. 93
    113: [['it ;', 'it;']], // p. 94
    116: [['1', '<1|'], ['i This', '1 This'], ['Tlapankuekuetl', 'Tlapanhuehuetl'], ['Xochimilco ;', 'Xochimilco;'], ['VOL. II.— 7', '']], // p. 97
    117: [['Alvarado\' s', 'Alvarado\'s']], // p. 98
    118: [['days ;', 'days;'], ['fotxnd', 'found']], // p. 99
    119: [['camp ;', 'camp;'], ['*', '<1|']], // p. 100
    120: [['pie of', 'ple of'], ['Coadnoacad, !', 'Coadnoacad,1'], ['i Cuernavaca', '1 Cuernavaca']], // p. 101
    121: [['tnat', 'that'], ['war>', 'war,'], ['m', 'in'], ['Camp', 'camp'], ['right', 'fight']], // p. 102
    125: [['"To', '“To'], ['*', '<1|'], ['«', '1']], // p. 106
    126: [['city-', 'city']], // p. 107
    127: [['Destruction jectured.', 'jectured.'], ['Would', 'would']], // p. 108
    129: [['melee', 'mêlée']], // p. 110
    130: [['"Senor', '“Señor']], // p. 111
    132: [['Montezuma ;', 'Montezuma;'], ['VOL. II. — 8', '']], // p. 113
    133: [['time ;', 'time;'], ['x', '<1|'], ['»The', '1 The']], // p. 114
    136: [['t', '1']], // p. 117
    139: [['*', '<1|'], ['w^n', 'win'], ['0f', 'of'], ['"yes, "', '“yes,”']], // p. 120
    141: [['surprised ;', 'surprised;'], ['Al varado', 'Alvarado']], // p. 122
    142: [['fight ;', 'fight;']], // p. 123
    144: [['gathered ;', 'gathered;'], ['them ;', 'them;'], ['l', '<1|'], ['i Chihuacoatl.', '1 Chihuacoatl.']], // p. 125
    146: [['brigan tines', 'brigantines'], ['*', '<1|'], ['Grece', 'Grèce'], ['ames', 'âmes'], ['m§me', 'même'], ['Cortes\' s', 'Cortes\'s']], // p. 127
    147: [['1', '<1|'], ['city ;', 'city;'], ['themselves ;', 'themselves;']], // p. 128
    148: [['152', '1521.'], ['1.', ''], ['»', '1'], ['vol. 11. — 9', '']], // p. 129
    150: [['can,1', 'can, *']], // p. 131
    151: [['tnree', 'three'], ['to the teen days\'', 'teen days\'']], // p. 132
    153: [['152 1.', '1521.']], // p. 134
    154: [['l', '<1|'], ['*', '1']], // p. 135
    155: [['manoeuvred', 'manœuvred']], // p. 136
    156: [['manoeuvring;', 'manœuvring;']], // p. 137
    157: [['\'', '<1|'], ['Arrival of ceived', 'ceived'], ['Cristobal wards,', 'wards,'], ['fog', 'his'], ['Hispaniola,', 'Hispaniola.']], // p. 138
    162: [['aided\'', 'aided']], // p. 143
    163: [['*he', 'the'], ['Villafana ting,', 'ting,']], // p. 144
    164: [['tlret', 'that'], ['Villafana,', 'Villafaña,'], ['1', '<1|'], ['Villafana,', 'Villafaña,', 2], ['Villafana', 'Villafaña'], ['vol.', ''], ['n. — IO', '']], // p. 145
    165: [['tranquillity ;', 'tranquillity;'], ['Carlos, !', 'Carlos,1'], ['1', 'I'], ['arrow.2', 'arrow.1'], ['»', '1']], // p. 146
    167: [['Caesarean', 'Cæsarean'], ['Caesarean', 'Cæsarean', 2]], // p. 148
    170: [['V*', 'V.'], ['151', '']], // p. 151
    171: [['buried :', 'buried:'], ['Bartolome\'', 'Bartolomé']], // p. 152
    172: [['Cortes\' s', 'Cortes\'s'], ['Bartolome\\', 'Bartolomé,'], ['Espanoles,', 'Españoles,'], ['down- •', 'down-']], // p. 153
    173: [['barren ;', 'barren;']], // p. 154
    178: [['*', '<1|'], ['159', '']], // p. 159
    179: [['province ;', 'province;']], // p. 160
    180: [['0 f the', 'of the'], ['1', 'I'], ['Caesarian', 'Cæsarian'], ['Caesarian', 'Cæsarian', 2], ['Nufio', 'Nuño']], // p. 161
    181: [['westward ;', 'westward;'], ['Caesarian', 'Cæsarian'], ['»', '1']], // p. 162
    182: [['Tututepeque !', 'Tututepeque1']], // p. 163
    183: [['-examined', 'examined'], ['Caesarian', 'Cæsarian'], ['*', '<1|']], // p. 164
    185: [['Caesar,', 'Cæsar,'], ['[Archbishop', 'Archbishop']], // p. 166
    186: [['reception ,', 'reception,'], ['Cassarian', 'Cæsarian']], // p. 167
    187: [['2', '<2|']], // p. 168
    188: [['Caesarian', 'Cæsarian'], ['danos', 'daños']], // p. 169
    189: [['of/', 'of']], // p. 170
    190: [['l', '<1|']], // p. 171
    193: [['i San', '1']], // p. 174
    194: [['figs. !', 'figs.1'], ['Caesarian', 'Cæsarian']], // p. 175
    195: [['°^', 'of'], ['^e', 'the'], ['Province', 'province'], ['°f', 'of'], ['j', 'I'], ['receive(j', 'received'], ['Caesarian', 'Cæsarian'], ['captains ;', 'captains;'], ['Mechuacan ;', 'Mechuacan;']], // p. 176
    196: [['rinding,', 'finding,'], ['Caesarian', 'Cæsarian']], // p. 177
    198: [['Darien * :', 'Darien1 :'], ['Caesarian', 'Cæsarian'], ['Nunez', 'Nuñez']], // p. 179
    199: [['country ;', 'country;'], ['Yucatan ;', 'Yucatan;']], // p. 180
    200: [['Caesarian', 'Cæsarian'], ['Dona', 'Doña'], ['Xuarez ;', 'Xuarez;'], ['Dona', 'Doña', 2]], // p. 181
    201: [['twenty- two', 'twenty-two']], // p. 182
    202: [['Orduna,', 'Orduña,']], // p. 183
    205: [['h°rses m', 'horses in'], ['Por^', 'port'], ['°f', 'of'], ['adelantado ;', 'adelantado;']], // p. 186
    206: [['liberty ;', 'liberty;']], // p. 187
    207: [['0f', 'de Garay of']], // p. 188
    208: [['Gar ay;', 'Garay;'], ['country ;', 'country;']], // p. 189
    209: [['suffer !', 'suffer!'], ['*', '<1|'], ['night ;', 'night;'], ['^anjuco:', '1 Tanjuco:']], // p. 190
    210: [['*', '<1|'], ['»', '1']], // p. 191
    211: [['besieged ;', 'besieged;'], ['twenty-', 'twenty-two'], ['two', '', 3], ['adelant', 'adelantado\'s'], ['ado\'s', ''], ['brigan', 'brigantines'], ['tines', ''], ['Tamequil, !', 'Tamequil,1']], // p. 192
    212: [['encomienda1 ;', 'encomienda1'], ['Caesarian', 'Cæsarian'], ['VOL. II — 13', '']], // p. 193
    213: [['Honduras son ^^ m0Ved', 'son which moved'], ['nth', '11th'], ['zz,', '11,']], // p. 194
    215: [['1', '<1|'], ['inter', 'inter-'], ['j^pted', 'rupted'], ['musketeers ;', 'musketeers;'], ['Caesarian', 'Cæsarian']], // p. 196
    216: [['Caesarian', 'Cæsarian']], // p. 197
    217: [['i', '1']], // p. 198
    218: [['Highness \'s', 'Highness\'s'], ['Caesarian', 'Cæsarian']], // p. 199
    219: [['Caesarian', 'Cæsarian']], // p. 200
    220: [['Caesarian', 'Cæsarian']], // p. 201
    221: [['1', '<1|']], // p. 202
    222: [['l', '<1|'], ['Tlatelolco ;', 'Tlatelolco;']], // p. 203
    223: [['Caesarian', 'Cæsarian'], ['*', '<1|'], ['Vetain', 'l\'etain']], // p. 204
    224: [['Montafio', 'Montaño']], // p. 205
    225: [['town :', 'town:']], // p. 206
    226: [['*', '<1|'], ['Highness \'s', 'Highness\'s'], ['rinding', 'finding'], ['Dona', 'Doña']], // p. 207
    227: [['Caesarian', 'Cæsarian'], ['Caesarian', 'Cæsarian', 2]], // p. 208
    228: [['Caesarian', 'Cæsarian']], // p. 209
    229: [['Caesarian', 'Cæsarian'], ['Quinones', 'Quiñones'], ['the French l', 'the French 1'], ['* This', '1 This'], ['Quinones,', 'Quiñones,']], // p. 210
    230: [['apparent ;', 'apparent;'], ['Caesarian', 'Cæsarian'], ['culverin, l', 'culverin,1'], ['Quifiones', 'Quiñones']], // p. 211
    231: [['phcenix', 'phœnix'], ['inscription :', 'inscription:'], ['nacid', 'nació']], // p. 212
    232: [['Caesarian', 'Cæsarian']], // p. 213
    233: [['Quinones', 'Quiñones'], ['l', '1']], // p. 214
    235: [['*', '<1|']], // p. 216
    236: [['Spain ;', 'Spain;']], // p. 217
    237: [['Caesarian', 'Cæsarian'], [',find', 'find'], ['Cardenas) .', 'Cardeñas).'], ['Dec,', 'Dec.,'], ['5 ;', '5;'], ['Cardenas).', 'Cardeñas).']], // p. 218
    238: [['islands ;', 'islands;'], ['Caesar,', 'Cæsar,']], // p. 219
    242: [['Pro.', 'Pro-'], ['223', '']], // p. 223
    243: [['Nuno', 'Nuño']], // p. 224
    244: [['adopted ;', 'adopted;'], ['follows :', 'follows:'], ['encomienda ;', 'encomienda;'], ['labourerscould', 'labourers could'], ['plantations ;', 'plantations;'], ['year,,', 'year,'], ['the-', 'the']], // p. 225
    245: [['plague."', 'plague.”']], // p. 226
    248: [['Ccesarian', 'Cæsarian'], ['Espanola,', 'Española,'], ['2', '<2|'], ['229', '']], // p. 229
    249: [['Mexico an(j', 'and'], ['l', '<1|'], ['places ;', 'places;']], // p. 230
    250: [['Asumption, !', 'Asumption,1']], // p. 229
    254: [['harmony-', 'harmony']], // p. 233
    255: [['*', '<1|']], // p. 234
    256: [['advance ;', 'advance;']], // p. 235
    257: [['l', '<1|']], // p. 236
    258: [['Qagoatan', 'Çagoatan']], // p. 237
    260: [['which', 'which,'], ['t', ''], ['Qagoatan', 'Çagoatan'], ['Tabasco ;', 'Tabasco;'], ['1', '<1|']], // p. 239
    261: [['l', '<1|']], // p. 240
    262: [['Qagoatan', 'Çagoatan']], // p. 241
    264: [['1', '<1|'], ['Qagoatan', 'Çagoatan'], ['Qagoatan', 'Çagoatan', 2]], // p. 243
    265: [['Qagoatan', 'Çagoatan'], ['°f', 'of'], ['this ;', 'this;'], ['foe', 'the']], // p. 244
    266: [['much ;', 'much;']], // p. 245
    268: [['killed ;', 'killed;']], // p. 247
    269: [['Qagoatespan,', 'Çagoatespan,'], ['*', '<1|'], ['Qagoatespan', 'Çagoatespan'], ['Ozumazintlan ;', 'Ozumazintlan;'], ['trees ;', 'trees;']], // p. 248
    270: [['5ag°atespan', 'Çagoatespan']], // p. 249
    271: [['Qagoatespan,', 'Çagoatespan,'], ['x', '<1|'], ['geographical', 'geographical name.']], // p. 250
    272: [['Qagoatespan,', 'Çagoatespan,'], ['rinding', 'finding'], ['Qagoatespan', 'Çagoatespan']], // p. 251
    273: [['Qagoatespan', 'Çagoatespan'], ['5ag°atespan,', 'Çagoatespan,']], // p. 252
    275: [['rest ;', 'rest;']], // p. 254
    276: [['bridge ;', 'bridge;']], // p. 255
    279: [['\'but', 'but']], // p. 258
    282: [['Tetepangucal,', 'Tetepanguçal,'], ['sions ;', 'sions;'], ['Tetepanguecal', 'Tetepangueçal']], // p. 261
    283: [['1', '<1|'], ['* The Indian', '1 The Indian'], ['"execution,"', '“execution,”']], // p. 262
    284: [['Polity', 'Polit.,']], // p. 263
    289: [['rind', 'find'], ['provisions ;', 'provisions;']], // p. 268
    290: [['Highness \'s', 'Highness\'s']], // p. 269
    291: [['bu1,', 'bul,']], // p. 270
    295: [['l', '<1|'], ['i', '1'], ['Hist,', 'Hist.'], ['T ziminchak ,', 'Tziminchak,']], // p. 274
    296: [['half ;', 'half;'], ['I', '', 3]], // p. 275
    300: [['wTas', 'was'], ['swift ;', 'swift;'], ['Easter !', 'Easter1'], ['wards ;', 'wards;']], // p. 279
    302: [['services;', 'services']], // p. 281
    303: [['it ;', 'it;'], ['drowned ;', 'drowned;'], ['hostage ;', 'hostage;']], // p. 282
    305: [['Nito. x', 'Nito.1'], ['2', '<2|']], // p. 284
    307: [['days ;', 'days;'], ['watre?', 'watre,']], // p. 286
    310: [['starvation,', 'starvation.']], // p. 289
    311: [['Spaniards ;', 'Spaniards;'], ['1', '<1|'], ['ships ;', 'ships;']], // p. 290
    314: [['houses ;', 'houses;']], // p. 293
    315: [['\'\'Santiago!', '“Santiago!']], // p. 294
    317: [['way ;', 'way;']], // p. 296
    320: [['l', '<1|']], // p. 299
    321: [['man.', 'man'], ['1', 'I']], // p. 300
    322: [['ver\\', 'very']], // p. 301
    325: [['for that port', 'ment; for that port']], // p. 304
    326: [['Senora.', 'Señora.'], ['very-', 'very']], // p. 305
    327: [['lie ;', 'lie;'], ['Caesar,', 'Cæsar,']], // p. 306
    328: [['Sefiora,', 'Señora,'], ['sort ;', 'sort;'], ['owned ;', 'owned;'], ['Espanola,', 'Española,'], ['died) ,', 'died),']], // p. 307
    329: [['\'to', 'to'], ['se"ttle', 'settle']], // p. 308
    330: [['them\'', 'them']], // p. 309
    331: [['^m', 'him'], ['an0^', 'and'], ['n^s', 'his']], // p. 310
    333: [['rinding', 'finding'], ['Espanola,', 'Española,']], // p. 312
    334: [['account\'', 'account'], ['service ;', 'service;']], // p. 313
    335: [['Espanola', 'Española'], ['worship ;', 'worship;'], ['die ;', 'die;']], // p. 314
    336: [['want ;', 'want;']], // p. 315
    337: [['Espafiola,', 'Española,'], ['Espafiola', 'Española'], ['Audiencia jng about', 'ing about']], // p. 316
    339: [['Espanola', 'Española']], // p. 318
    340: [['parts ;', 'parts;']], // p. 319
    341: [['Espafiola,', 'Española,']], // p. 320
    342: [['Espanola', 'Española'], ['ab- News from', 'ab-'], ['Espanola', 'Española', 2], ['i The', '1 The'], ['Mufioz,', 'Muñoz,'], ['torn,', 'tom.'], ['VOL. 11 — 21', '']], // p. 321
    343: [['Xucutaco, l', 'Xucutaco,1'], ['»', '1']], // p. 322
    344: [[', 1 . . ~ ,', ''], ['foot-sold-', 'foot-soldiers'], ['iers', ''], ['settled *)', 'settled 1 )']], // p. 323
    347: [['refused ;', 'refused;']], // p. 326
    348: [['misfortunes*', 'misfortunes,']], // p. 327
    349: [['ragua ;', 'ragua;'], ['Espanola.', 'Española.'], ['las.Casas.', 'las Casas.'], ['Espanola', 'Española']], // p. 328
    352: [['*', '<1|'], ['Mex- Fray Diego', 'Mex-'], ['place ;', 'place;']], // p. 331
    353: [['The Slave jesty,', 'jesty,']], // p. 332
    354: [['Espanola.', 'Española.']], // p. 333
    356: [['place ;', 'place;']], // p. 335
    357: [[':the', '[the']], // p. 336
    358: [['vol. 11. — 2 2', '']], // p. 337
    359: [['rights', 'fights'], ['an<^» as', 'and, as'], ['0f', 'of']], // p. 338
    360: [['night ;', 'night;']], // p. 339
    362: [['h\'eoj\'e', 'his'], ['is\'joAvui', 'alcalde'], ['apj', 'mayor,'], ['entreati Suhim', 'entreating him']], // p. 341
    365: [['obtained ;', 'obtained;']], // p. 344
    366: [['*', '<1|'], ['2', '<2|']], // p. 345
    367: [['t^ie', 'the'], ['Province', 'province'], ['poses to ing', 'ing']], // p. 346
    369: [['here ;', 'here;']], // p. 348
    371: [['departure ;', 'departure;']], // p. 350
    375: [['Palmas, l', 'Palmas,1'], ['Nufio', 'Nuño'], ['whatever »', 'whatever,']], // p. 352
    376: [['1', '<1|']], // p. 353
    377: [['expeditions :', 'expeditions:']], // p. 354
    378: [['Caesar', 'Cæsar']], // p. 355
    382: [['Memoir', 'Mémoires'], ['es', '']], // p. 359
    383: [['offi-»', 'offi-']], // p. 360
    384: [['destroyed,', 'destroyed']], // p. 361
    386: [['Mexicot', 'Mexico,'], ['Chirino,and', 'Chirino, and']], // p. 363
    387: [['Nuno', 'Nuño']], // p. 364
    388: [['Nufio', 'Nuño'], ['warmly-', 'warmly'], ['Nunez', 'Nuñez']], // p. 365
  },
};

// The side headings the print sets into the edge of the letters' text, which are left out: the boxes they fill on the layer's page.
export const SIDE_HEADINGS = {
  1: {
    147: [[1577, 1153, 2065, 1389]], // p. 125
    149: [[1552, 1137, 2065, 1327]], // p. 127
    151: [[1539, 606, 2065, 796]], // p. 129
    153: [[1541, 1069, 2065, 1259]], // p. 131
    156: [[0, 2021, 513, 2261]], // p. 134
    160: [[0, 954, 499, 1193]], // p. 138
    161: [[1561, 1381, 2065, 1563]], // p. 139
    163: [[1511, 1331, 2065, 1513]], // p. 141
    165: [[1536, 2407, 2065, 2593]], // p. 143
    168: [[0, 1219, 535, 1401]], // p. 146
    169: [[1518, 2091, 2065, 2281]], // p. 147
    173: [[1576, 2507, 2065, 2751]], // p. 151
    177: [[1591, 926, 2065, 1109]], // p. 155
    179: [[1551, 560, 2065, 750]], // p. 157
    182: [[0, 1781, 511, 1969]], // p. 160
    184: [[0, 908, 558, 1097]], // p. 162
    186: [[0, 406, 507, 546]], // p. 164
    188: [[0, 722, 519, 970]], // p. 166
    210: [[0, 980, 461, 1231]], // p. 188
    213: [[1561, 2615, 2065, 2809]], // p. 189
    218: [[0, 646, 647, 900]], // p. 194
    223: [[1504, 480, 2065, 612]], // p. 199
    227: [[1572, 1049, 2065, 1193]], // p. 201
    229: [[1558, 2395, 2065, 2601]], // p. 203
    233: [[1551, 1909, 2065, 2111]], // p. 207
    235: [[1484, 1921, 2065, 2123]], // p. 209
    237: [[1479, 2133, 2065, 2389]], // p. 211
    241: [[1534, 634, 2065, 890]], // p. 215
    243: [[1587, 1623, 2065, 1825]], // p. 217
    246: [[0, 992, 523, 1135]], // p. 220
    247: [[1593, 1295, 2065, 1551]], // p. 221
    249: [[1578, 2075, 2065, 2281]], // p. 223
    251: [[1545, 2491, 2065, 2693]], // p. 225
    254: [[0, 514, 586, 828]], // p. 228
    256: [[0, 1531, 606, 1737]], // p. 230
    258: [[0, 1515, 540, 1771]], // p. 232
    260: [[0, 1871, 540, 2133]], // p. 234
    262: [[0, 2001, 504, 2203]], // p. 236
    264: [[0, 1667, 549, 1871]], // p. 238
    266: [[0, 2133, 523, 2339]], // p. 240
    268: [[0, 1555, 610, 1871]], // p. 242
    271: [[1578, 1821, 2065, 2083]], // p. 245
    275: [[1559, 958, 2065, 1159]], // p. 249
    277: [[1549, 808, 2065, 1069]], // p. 251
    279: [[1551, 502, 2065, 762]], // p. 253
    282: [[0, 502, 573, 758]], // p. 256
    283: [[1540, 1343, 2065, 1551]], // p. 257
    285: [[1556, 1983, 2065, 2137]], // p. 259
    286: [[0, 2661, 565, 2863]], // p. 260
    288: [[0, 2375, 556, 2523]], // p. 262
    290: [[0, 1451, 549, 1659]], // p. 264
    291: [[1567, 2021, 2065, 2223]], // p. 265
    293: [[1553, 730, 2065, 990]], // p. 267
    295: [[1523, 1145, 2065, 1347]], // p. 269
    297: [[1519, 2499, 2065, 2705]], // p. 271
    301: [[1513, 530, 2065, 738]], // p. 275
    303: [[1555, 1115, 2065, 1425]], // p. 277
    306: [[0, 1515, 560, 1721]], // p. 280
    308: [[0, 1559, 512, 1771]], // p. 282
    311: [[1533, 510, 2065, 766]], // p. 285
    313: [[1541, 938, 2065, 1139]], // p. 287
    314: [[0, 2557, 585, 2705]], // p. 288
    317: [[1563, 2299, 2065, 2559]], // p. 291
    321: [[1553, 1145, 2065, 1351]], // p. 295
    322: [[0, 2595, 542, 2797]], // p. 296
    327: [[1517, 1473, 2065, 1625]], // p. 301
    331: [[1482, 506, 2065, 654]], // p. 305
    332: [[0, 876, 623, 1081]], // p. 306
    334: [[0, 1523, 563, 1783]], // p. 308
    337: [[1496, 1427, 2065, 1575]], // p. 311
    340: [[0, 1859, 567, 2065]], // p. 314
    342: [[0, 2013, 567, 2219]], // p. 316
    344: [[0, 2013, 561, 2219]], // p. 318
    347: [[1508, 2457, 2065, 2663]], // p. 321
  },
  2: {
    23: [[0, 1800, 822, 2054]], // p. 6
    25: [[0, 1874, 836, 2120]], // p. 8
    27: [[0, 2923, 879, 3109]], // p. 10
    34: [[1928, 1017, 2814, 1278]], // p. 15
    37: [[0, 728, 884, 978]], // p. 18
    40: [[1964, 692, 2814, 1021]], // p. 21
    42: [[1981, 875, 2774, 1199]], // p. 23
    46: [[1932, 582, 2774, 910]], // p. 27
    48: [[1947, 1955, 2774, 2280]], // p. 29
    50: [[1891, 689, 2774, 942]], // p. 31
    53: [[0, 987, 886, 1235]], // p. 34
    56: [[1887, 716, 2774, 1038]], // p. 37
    59: [[0, 1785, 792, 2110]], // p. 40
    61: [[0, 1248, 810, 1501]], // p. 42
    65: [[2075, 2845, 2774, 3020]], // p. 46
    69: [[0, 720, 890, 969]], // p. 50
    74: [[1993, 694, 2774, 942]], // p. 55
    75: [[0, 2676, 794, 2855]], // p. 56
    77: [[0, 2942, 784, 3132]], // p. 58
    79: [[0, 3246, 801, 3564]], // p. 60
    85: [[0, 725, 903, 1112]], // p. 66
    88: [[1896, 1523, 2774, 1705]], // p. 69
    90: [[1943, 2521, 2774, 2843]], // p. 71
    92: [[1979, 3262, 2774, 3579]], // p. 73
    96: [[1969, 1870, 2774, 2125]], // p. 77
    99: [[0, 720, 857, 1038]], // p. 80
    101: [[0, 1488, 867, 1810]], // p. 82
    103: [[0, 2371, 792, 2689]], // p. 84
    106: [[1988, 1642, 2774, 1895]], // p. 87
    109: [[0, 3074, 837, 3333]], // p. 90
    111: [[0, 2761, 825, 3089]], // p. 92
    114: [[1938, 1083, 2774, 1331]], // p. 95
    117: [[0, 736, 839, 975]], // p. 98
    121: [[0, 698, 860, 942]], // p. 102
    124: [[2009, 2483, 2774, 2731]], // p. 105
    127: [[0, 689, 791, 942]], // p. 108
    129: [[0, 1423, 795, 1678]], // p. 110
    131: [[0, 2557, 835, 2743]], // p. 112
    136: [[2060, 1221, 2774, 1412]], // p. 117
    139: [[0, 2051, 771, 2306]], // p. 120
    144: [[1929, 1188, 2774, 1459]], // p. 125
    146: [[1966, 1723, 2774, 1917]], // p. 127
    151: [[0, 709, 861, 1022]], // p. 132
    154: [[1980, 2212, 2774, 2472]], // p. 135
    157: [[0, 698, 766, 942]], // p. 138
    163: [[0, 2915, 791, 3143]], // p. 144
    185: [[0, 2745, 879, 2935]], // p. 166
    190: [[2051, 940, 2774, 1130]], // p. 171
    193: [[0, 2591, 794, 2919]], // p. 174
    195: [[0, 886, 823, 1215]], // p. 176
    198: [[1997, 955, 2774, 1289]], // p. 179
    202: [[1965, 2074, 2774, 2264]], // p. 183
    204: [[1937, 1642, 2774, 1895]], // p. 185
    205: [[0, 1727, 840, 2045]], // p. 186
    207: [[0, 1206, 822, 1459]], // p. 188
    209: [[0, 2483, 850, 2669]], // p. 190
    213: [[0, 859, 896, 1107]], // p. 194
    215: [[0, 705, 922, 964]], // p. 196
    216: [[2000, 875, 2774, 1268]], // p. 197
    218: [[2020, 3197, 2774, 3382]], // p. 199
    221: [[0, 859, 827, 1045]], // p. 202
    224: [[1979, 678, 2774, 933], [1993, 2734, 2774, 2924]], // p. 205
    226: [[2011, 651, 2774, 830]], // p. 207
    229: [[0, 3143, 876, 3333]], // p. 210
    232: [[1969, 2819, 2774, 3074]], // p. 213
    236: [[2041, 886, 2774, 1065]], // p. 217
    249: [[0, 1018, 734, 1257]], // p. 230
    255: [[0, 709, 747, 888]], // p. 234
    260: [[1983, 1940, 2774, 2188]], // p. 239
    263: [[0, 3452, 801, 3626]], // p. 242
    265: [[0, 3112, 783, 3356]], // p. 244
    268: [[2026, 682, 2774, 926]], // p. 247
    270: [[1984, 3177, 2774, 3418]], // p. 249
    274: [[1856, 1839, 2774, 2076]], // p. 253
    278: [[1917, 2271, 2774, 2450]], // p. 257
    279: [[0, 1770, 896, 1955]], // p. 258
    281: [[0, 3297, 916, 3548]], // p. 260
    289: [[0, 875, 701, 1049]], // p. 268
    290: [[2022, 3165, 2774, 3414]], // p. 269
    296: [[2002, 698, 2774, 949]], // p. 275
    299: [[0, 828, 812, 1011]], // p. 278
    300: [[2004, 2201, 2774, 2380]], // p. 279
    304: [[1960, 3080, 2774, 3340]], // p. 283
    307: [[0, 1834, 814, 2025]], // p. 286
    310: [[1943, 1311, 2774, 1492]], // p. 289
    320: [[1983, 1615, 2774, 1810]], // p. 299
    325: [[0, 2633, 853, 2828]], // p. 304
    327: [[0, 2995, 910, 3255]], // p. 306
    329: [[0, 1971, 881, 2233]], // p. 308
    331: [[0, 3405, 896, 3676]], // p. 310
    334: [[1918, 3443, 2774, 3642]], // p. 313
    337: [[0, 2463, 884, 2716]], // p. 316
    340: [[1935, 2761, 2774, 2946]], // p. 319
    342: [[1900, 1051, 2774, 1362]], // p. 321
    344: [[1891, 1971, 2774, 2233]], // p. 323
    347: [[0, 2553, 909, 2738]], // p. 326
    349: [[0, 859, 859, 1119]], // p. 328
    352: [[1941, 1333, 2774, 1662]], // p. 331
    353: [[0, 3443, 853, 3633]], // p. 332
    355: [[0, 2275, 846, 2461]], // p. 334
    357: [[0, 2286, 861, 2546]], // p. 336
    359: [[0, 2532, 921, 2792]], // p. 338
    362: [[1924, 2696, 2774, 2951]], // p. 341
    364: [[1997, 2387, 2774, 2642]], // p. 343
    367: [[0, 1199, 872, 1517]], // p. 346
    370: [[1947, 1870, 2774, 2056]], // p. 349
    376: [[1891, 736, 2774, 1054]], // p. 353
  },
};

// Lines that open a paragraph (1) or do not (0), where the scan's slant or a side heading hides it: the line's first words.
export const PARAGRAPHS = {
  1: {

  },
  2: {
    211: [['Cruz to let me', 0]], // p. 192
    325: [['ment; for that', 0]], // p. 304
    382: [['V. INTRODUCTORY NOTE', 0]], // p. 359
  },
};
