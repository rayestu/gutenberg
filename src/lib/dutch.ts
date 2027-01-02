// Dutch is accepted as a source language only for the books in DUTCH_SOURCES
// (nusantara.ts): works about Indonesia whose original is Dutch. The heading and
// name rules elsewhere are written for English, so Dutch text is adapted here.

const ORDINALS: Record<string, string> = {
  eerste: "first", tweede: "second", derde: "third", vierde: "fourth", vijfde: "fifth", zesde: "sixth", zevende: "seventh",
  achtste: "eighth", negende: "ninth", tiende: "tenth", elfde: "11", twaalfde: "12", dertiende: "13", veertiende: "14",
  vijftiende: "15", zestiende: "16", zeventiende: "17", achttiende: "18", negentiende: "19", twintigste: "20",
  "een en twintigste": "21", "eenentwintigste": "21", "twee en twintigste": "22", "drie en twintigste": "23", "vier en twintigste": "24", "vijf en twintigste": "25",
};
const UNITS: Record<string, string> = { hoofdstuk: "chapter", deel: "part", boek: "book", bedrijf: "act", tooneel: "scene", toneel: "scene", brief: "letter", afdeeling: "part", afdeling: "part" };
const NAMED: Array<[RegExp, string]> = [
  [/^(?:inhoud(?:sopgave)?|inhoud van (?:het|dit) .{0,30})\s*[.:]?$/i, "CONTENTS"],
  [/^(?:inleiding|ter inleiding)\b/i, "INTRODUCTION"],
  [/^(?:voorwoord|voorrede|voorbericht|een woord vooraf|woord vooraf)\b/i, "PREFACE"],
  [/^(?:naschrift|nawoord|slotwoord)\b/i, "AFTERWORD"],
  [/^(?:bijlagen?|aanhangsel|aante?ekeningen|ophelderingen|noten)\b/i, "APPENDIX"],
  [/^(?:het\s+)?einde\s*[.!]?$/i, "THE END"],
];
const UNIT = Object.keys(UNITS).join("|");
const ORDINAL_UNIT = new RegExp(`^(${Object.keys(ORDINALS).sort((a, b) => b.length - a.length).join("|")})\\s+(${UNIT})(?![\\p{L}])(.*)$`, "iu");
const UNIT_NUMBER = new RegExp(`^(${UNIT})\\s+([IVXLC]+|\\d{1,3})(?![\\p{L}\\d])(.*)$`, "iu");

const LETTER_DATE = /^(?:\p{Lu}[\p{L} ]{2,20},\s*)?(?:\d{1,2}(?:-+\d{1,2})?\s+)?(?:begin|midden|einde?|januari|februari|maart|april|mei|juni|juli|augustus|september|october|oktober|november|december)\s+1[89]\d\d\.?\s*\([IVX]+\.?\)\.?$/iu;

/** A Dutch heading in the English form the layout rules know; any other text unchanged. */
export function englishHeading(text: string): string {
  // "VYFDE HOOFDSTUK[3]": older spelling, footnote mark.
  const t = text.trim().replace(/\s*\[\d+\]$/, "").replace(/^(v)y(f(?:de|tiende)\b)/i, "$1ij$2");
  if (t.length > 120) return text;
  // Dated letters: "JAPARA, 25 Mei 1899. (I.)", "November 1899 (II.)".
  if (t.length < 60 && LETTER_DATE.test(t)) return `BRIEF ${t.toUpperCase()}`;
  let m = ORDINAL_UNIT.exec(t);
  if (m) return `${UNITS[m[2].toLowerCase()].toUpperCase()} ${ORDINALS[m[1].toLowerCase()].toUpperCase()}${m[3]}`;
  m = UNIT_NUMBER.exec(t);
  if (m) return `${UNITS[m[1].toLowerCase()].toUpperCase()} ${m[2]}${m[3]}`;
  if (t.length <= 70) for (const [re, word] of NAMED) if (re.test(t)) return t.replace(re, word);
  return text;
}

/** A line that reads as a heading by itself, even where the source file does not mark it: a dated letter or a line in capitals. */
export function isDutchHeadingLine(text: string): boolean {
  const t = text.trim();
  if (/^BRIEF /.test(englishHeading(t))) return true;
  return t.length >= 15 && t.length <= 120 && t === t.toUpperCase() && (t.match(/\p{Lu}{2,}/gu) ?? []).length >= 3 && !/["”]$/.test(t);
}

/** Title-page lines of a Dutch printed book. */
export const DUTCH_IMPRINT_RE =
  /(?:^(?:door|van|aan|der|den|van de|aan de|uit de|of de|van wijlen)\.?$|\b(?:uitgever\w*|uitgegeven|uitgave|drukkerij|(?:eerste|tweede|derde|vierde|vijfde|zesde|zevende)\s+druk|amsterdam|rotterdam|haarlem|leiden|utrecht|arnhem|den haag|zutphen|deventer|schiedam|vertaald door|geïllustreerd|boekhandel|maatschappij voor|n\.v\.)\b|['’]s-gravenhage)/i;

/** A back-of-book index only points at pages of the printed edition. */
export function dropPrintedIndex<T extends { text: string }>(paragraphs: T[]): T[] {
  for (let i = paragraphs.length - 1; i > paragraphs.length * 0.6; i--) {
    if (!/^(?:alphabetisch\s+|zaak)?register\s*[.:]?$/i.test(paragraphs[i].text)) continue;
    const rest = paragraphs.slice(i + 1);
    const pageRefs = rest.filter((p) => (p.text.match(/\b\d{1,3}\b/g) ?? []).length >= 2).length;
    return rest.length && pageRefs / rest.length > 0.6 ? paragraphs.slice(0, i) : paragraphs;
  }
  return paragraphs;
}

/** Common Dutch function words; names such as "van" and "de" are left out on purpose. */
export const DUTCH_FUNCTION_WORDS = new Set(
  `het een en dat die niet zijn was ik hij zij wij gij ge met voor op te er maar om ook als aan door naar bij uit nog wel zoo zo geen hem haar hun mijn uw ons deze dit wat wie waar toen dan want omdat heeft had hebben werd worden wordt zou zoude zouden zal zullen kan kon kunnen moet moest veel meer zeer altijd nooit reeds tot onder tusschen tussen zonder daar hier iets niets alles alle ander andere eene eenen mij zich zijne hare mijne onze`.split(/\s+/),
);

/** Capitalised Dutch words that are not names, so they must not be frozen in the glossary. */
const NOT_NAMES = new Set(
  `${[...DUTCH_FUNCTION_WORDS].join(" ")} de den der des van ja neen nee nu och ach zie zoodra zoolang toch juist eerst eens eindelijk daarna daarop daarom daarbij daarvoor daarin daarvan hierop hiermede evenwel echter intusschen inmiddels misschien zeker immers hoe hoewel ofschoon indien wanneer terwijl nadat voordat sedert sinds gedurende volgens tegen over achter boven beneden binnen buiten langs bijna ongeveer slechts alleen zelfs vooral trouwens natuurlijk overigens verder vervolgens allen allerlei elk elke ieder iedere iemand niemand men mevrouw meneer mijnheer heer heeren heere mevr juffrouw jonkvrouw dame dames freule vader moeder oom tante broer zuster zoon dochter kind kinderen vriend vriendin meisje jongen man vrouw god goden heere hemel allah here koning koningin prins prinses keizer keizerin graaf gravin baron barones resident residenten regent regenten controleur assistent adsistent gouverneur generaal kolonel kapitein luitenant majoor sergeant dokter doctor professor dominee pastoor gouvernement regeering staat staten kamer bijbel koran kerk islam islâm mohammedaan mohammedanen christen christenen christendom jood joden chinees chineezen chinezen arabier arabieren inlander inlanders inlandsch javaan javanen javaantje maleier maleiers sundanees soendanezen madoerees madoereezen balinees balineezen dajak dajaks dajakker dajakkers papoea papoea’s europeaan europeanen hollander hollanders nederlander nederlanders engelschman engelschen franschman franschen duitscher duitschers amerikaan amerikanen belg belgen zwitser zwitsers oosterling oosterlingen westerling westerlingen nederland holland indië indie indiën oost-indië europa engeland frankrijk duitschland amerika azië afrika china japan oosten westen noorden zuiden oost west noord zuid januari februari maart april mei juni juli augustus september october oktober november december zondag maandag dinsdag woensdag donderdag vrijdag zaterdag paschen pinksteren kerstmis sinterklaas excellentie majesteit hoogheid edelheid edele uedele uwe zoodat ziedaar zulk zulke welk welke beste lieve arme oude jonge kleine groote goede wat laat laten ga kom kijk hoor help dank goed mooi prachtig heel ruim vele enkele sommige verscheidene beide beiden een twee drie vier vijf zes zeven acht negen tien vervolg hoofdstuk deel boek brief noot bladzijde blz zij ziet denk weet geloof hebt ben bent is waren waarom waarop waarvan waarin vandaar vandaag gisteren morgen avond middag nacht dag jaar eeuw oorlog vrede archipel straat rivier zee eiland eilanden berg gunung kampong dessa kali sawah mama mamma papa moedertje vadertje liefde trouw gods jezus christus loerah loera toean njonja nonja sinjo koeli koelies baboe gamelan wajang bamboe alas ketjil besar orang hadji kjai kiai pangeran wedono wedana patih mantri dalang wees adieu dáár eén één doch schepper avondrood morgenrood hetgeen dewijl sarong pasanggrahan raden`.split(/\s+/),
);

export function isDutchNonName(word: string): boolean {
  const w = word.toLowerCase();
  // Adjectives and peoples: Javaansche, Hollandsch, Europeesche, Chineezen.
  return NOT_NAMES.has(w) || /(?:sch|sche|schen|scher|heid|heden|ing|ingen|lijk|lijke|lijks)$/.test(w);
}

/** Present-day names of places the old books spell the Dutch way. */
const PLACES: Record<string, string> = {
  Java: "Jawa", Borneo: "Kalimantan", Soenda: "Sunda", Japara: "Jepara", Soerabaja: "Surabaya", Djokjakarta: "Yogyakarta", Djokja: "Yogya", Soerakarta: "Surakarta", Bandoeng: "Bandung",
  Buitenzorg: "Bogor", Koedoes: "Kudus", Padjadjaran: "Pajajaran", Madjapahit: "Majapahit", Atjeh: "Aceh", Djapara: "Jepara", Pasoeroean: "Pasuruan",
  Makasser: "Makassar", Menado: "Manado", Cheribon: "Cirebon", Tjirebon: "Cirebon", Bantam: "Banten", Anjer: "Anyer", Preanger: "Priangan", Celebes: "Sulawesi",
  Madoera: "Madura", Kartasoera: "Kartasura", Kediri: "Kediri", Banjoewangi: "Banyuwangi", Probolingo: "Probolinggo", Bandjermasin: "Banjarmasin", Koetei: "Kutai",
};

/** Names keep their spelling, except places that have a present-day one. */
export function dutchRendering(word: string): string {
  return PLACES[word] ?? word;
}
