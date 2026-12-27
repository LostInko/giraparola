/* =====================================================================
   PHRASE & WORD BANKS
   Board rules: max 14 characters per word, max 4 rows total.
   - BANK / EXTRA: classic rounds, speed-up round, and grand finale.
   - MONDO: opening toss-up ("Il giro del mondo").
   - CRUCI: uppercase single words for the crossword mini-game.
   Keep this file protected in server.py so players cannot inspect answers.
   ===================================================================== */
const BANK = {
  "Proverbi": [
    "Chi dorme non piglia pesci",
    "Il mattino ha l'oro in bocca",
    "Meglio tardi che mai",
    "A caval donato non si guarda in bocca",
    "Chi va piano va sano e va lontano",
    "Tra il dire e il fare c'è di mezzo il mare",
    "Non è tutto oro quello che luccica",
    "L'unione fa la forza",
    "Chi la dura la vince",
    "Rosso di sera bel tempo si spera",
    "Il lupo perde il pelo ma non il vizio",
    "Paese che vai usanza che trovi",
    "Chi trova un amico trova un tesoro",
    "Una rondine non fa primavera",
    "Moglie e buoi dei paesi tuoi",
    "Ride bene chi ride ultimo"
  ],
  "Modi di dire": [
    "Avere le mani in pasta",
    "Toccare il cielo con un dito",
    "Essere al settimo cielo",
    "Prendere due piccioni con una fava",
    "Cadere dalle nuvole",
    "Avere un diavolo per capello",
    "Acqua in bocca",
    "Rompere il ghiaccio",
    "Costare un occhio della testa",
    "In bocca al lupo",
    "Fare orecchie da mercante",
    "Avere la testa tra le nuvole",
    "Piove sul bagnato",
    "Tirare la corda"
  ],
  "A tavola": [
    "Spaghetti alla carbonara",
    "Risotto allo zafferano",
    "Lasagne della domenica",
    "Una bella pizza margherita",
    "Gelato al pistacchio",
    "Tagliere di salumi e formaggi",
    "Panettone con i canditi",
    "Cannoli siciliani",
    "Melanzane alla parmigiana",
    "Un caffè ristretto",
    "Gnocchi al ragù",
    "Frittura di pesce",
    "Malloreddus alla campidanese",
    "Seadas con il miele"
  ],
  "In giro per l'Italia": [
    "La torre pendente di Pisa",
    "I canali di Venezia",
    "Il Colosseo di Roma",
    "La spiaggia del Poetto",
    "Il Duomo di Milano",
    "Le Cinque Terre",
    "La Valle dei Templi",
    "Il lago di Garda",
    "Le Dolomiti innevate",
    "I trulli di Alberobello",
    "Il golfo di Napoli",
    "La Costa Smeralda",
    "Il Ponte Vecchio a Firenze"
  ],
  "Vita di casa": [
    "Il telecomando sotto il cuscino",
    "La lavatrice piena di calzini",
    "Una coperta calda sul divano",
    "Le chiavi dimenticate nella porta",
    "La pentola sul fuoco",
    "Il frigorifero è vuoto",
    "La sveglia suona alle sette",
    "Una pila di piatti da lavare",
    "Il gatto dorme sul letto"
  ],
  "Feste e vacanze": [
    "Il cenone di Capodanno",
    "L'albero di Natale illuminato",
    "Tombola in famiglia",
    "I fuochi di mezzanotte",
    "La calza della Befana",
    "Coriandoli e stelle filanti",
    "Castelli di sabbia in riva al mare",
    "La grigliata di Ferragosto",
    "La valigia sul letto",
    "Scambio dei regali"
  ]
};

const EXTRA = {
  "In Abruzzo": ["Arrosticini sulla brace", "Il Gran Sasso innevato", "I confetti di Sulmona", "La costa dei trabocchi", "L'orso marsicano nel parco", "Il lago di Scanno", "La rocca di Calascio", "Le virtù teramane"],
  "In Sardegna": ["Il nuraghe di Barumini", "Il mirto dopo cena", "I fenicotteri di Molentargius", "Il bastione di Saint Remy", "La sagra di Sant'Efisio", "Culurgiones fatti a mano"],
  "In Sicilia": ["L'Etna che fuma", "Granita con la brioche", "Il teatro di Taormina", "Arancine al burro", "Le saline di Trapani"],
  "In Toscana": ["Le colline del Chianti", "Il Palio di Siena", "Una fiorentina al sangue", "Le torri di San Gimignano", "I cipressi sul viale"],
  "Misteri nei film": ["Il maggiordomo ha un alibi", "Una porta segreta dietro la libreria", "La lettera scritta con il limone", "Impronte sul davanzale", "Il testimone scomparso nel nulla", "Un urlo nella notte", "La cassaforte è già aperta", "Il quadro con gli occhi che si muovono", "La chiave sotto il tappeto"],
  "Al mercato": ["Pomodori maturi a buon prezzo", "Il banco del pesce fresco", "Signora assaggi questo formaggio", "Una cassetta di carciofi"],
  "Allo stadio": ["Calcio di rigore all'ultimo minuto", "L'arbitro fischia la fine", "La curva canta a squarciagola", "Il portiere para tutto"],
  "A scuola": ["Il compito in classe a sorpresa", "La campanella della ricreazione", "Il gesso che stride sulla lavagna", "La firma sul diario di scuola"],
  "In ufficio": ["La riunione che poteva essere una mail", "La stampante è di nuovo inceppata", "Il lunedì mattina alla scrivania"],
  "Nel bosco": ["Funghi porcini sotto le foglie", "Uno scoiattolo sul ramo", "Il sentiero nella nebbia", "Il picchio batte sul tronco"],
  "Che figuraccia!": ["Ho salutato la persona sbagliata", "Il microfono era ancora acceso", "La camicia al rovescio", "Ho dimenticato il compleanno"],
  "Notte in albergo": ["La colazione inclusa nel prezzo", "Il cuscino troppo basso", "La tessera che non apre la porta"],
  "Proverbi": ["Can che abbaia non morde", "A buon intenditor poche parole", "Non dire gatto se non l'hai nel sacco", "Tanto va la gatta al lardo", "Fra i due litiganti il terzo gode", "Chi semina vento raccoglie tempesta", "La gatta frettolosa fece i gattini ciechi"]
};

// Merge EXTRA into BANK (appending to shared categories like "Proverbi")
for (const k in EXTRA) BANK[k] = (BANK[k] || []).concat(EXTRA[k]);

const MONDO = [
  "La Tour Eiffel di Parigi", "Le piramidi in Egitto", "I canguri in Australia",
  "Il Big Ben di Londra", "La grande muraglia cinese", "I fiordi della Norvegia",
  "Il carnevale di Rio", "Le cascate del Niagara", "Il monte Fuji innevato",
  "I mulini a vento in Olanda", "Un safari in Kenya", "Le gondole di Venezia"
];

const CRUCI = {
  "In cucina": ["PENTOLA", "FORCHETTA", "MESTOLO", "FORNO", "TEGLIA", "COLTELLO", "PADELLA", "GRATTUGIA"],
  "Al mare": ["OMBRELLONE", "SABBIA", "CONCHIGLIA", "SALVAGENTE", "SCOGLIO", "GABBIANO", "BAGNINO", "ONDA"],
  "In montagna": ["SCIATORE", "RIFUGIO", "SENTIERO", "FUNIVIA", "STAMBECCO", "VALANGA", "ABETE", "SLITTA"],
  "Natale": ["PRESEPE", "PANDORO", "RENNA", "CAMINO", "TORRONE", "STELLA", "REGALO", "CANDELA"],
  "Animali": ["ELEFANTE", "GIRAFFA", "DELFINO", "SCOIATTOLO", "TARTARUGA", "CAVALLO", "VOLPE", "PINGUINO"],
  "A scuola": ["LAVAGNA", "ZAINO", "MATITA", "QUADERNO", "MAESTRA", "GOMMA", "BANCO", "RIGHELLO"]
};