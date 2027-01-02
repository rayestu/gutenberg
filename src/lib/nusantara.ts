/**
 * Books about Indonesia, by Project Gutenberg id, in shelf order.
 *
 * The catalogue takes its sources in English or Indonesian. DUTCH_SOURCES is the
 * one exception: books on Indonesian history and life under colonial rule whose
 * original is Dutch. Other Dutch books are not imported. Left out on purpose:
 * translations into Dutch, whose translator is often not recorded.
 */
export const DUTCH_SOURCES: number[] = [
  35220, // Door duisternis tot licht — Kartini
  11024, // Max Havelaar — Multatuli
  67219, // De stille kracht — Couperus
  66167, // Van Slaaf tot Vorst — Melati van Java
  65832, // Baboe Dalima — Perelaer
  45017, // Het boek van Siman den Javaan — E. F. E. Douwes Dekker
  18016, // In het rijk van Vulcaan — Van Sandick
  65660, // De millioenen uit Deli — Van den Brand
  65681, // Nog eens: de millioenen uit Deli — Van den Brand
  52477, // Licht- en schaduwbeelden uit de binnenlanden van Java — Junghuhn
  54810, // Nederland en de Islâm — Snouck Hurgronje
  41060, // Minnebrieven; Over vrijen arbeid — Multatuli
  64987, // Vrouwenleven in de dessa — Ovink-Soer
  28259, // Natuur en menschen in Indië — De Wit
  50638, // Orpheus in de dessa — De Wit
  74781, // De drie vrouwen in het Heilige Woud — De Wit
  66666, // Goena-Goena — Daum
  67307, // Aboe Bakar — Daum
  69040, // "Ups" en "downs" in het Indische leven — Daum
  43704, // Janmaat in de Oost — Louwerse
  67054, // Borneo van Zuid naar Noord — Perelaer
  73896, // Waar mensch en tijger buren zijn — Westenenk
  48449, // Wijsheid en schoonheid uit Indië — Borel
  23862, // Merauke, en wat daaraan voorafging — Snelleman
  67013, // Ge-eft acht! — Prell
];

export const NUSANTARA: number[] = [
  ...DUTCH_SOURCES.slice(0, 3),
  49843, // The History of Java — Raffles
  2530, // The Malay Archipelago, vol. 1 — Wallace
  2539, // The Malay Archipelago, vol. 2 — Wallace
  ...DUTCH_SOURCES.slice(3),
  16768, // The History of Sumatra — Marsden
  42405, // Monumental Java — Scheltema
  43665, // Java, Facts and Fancies — De Wit
  27152, // A Visit to Java — Worsfold
  72699, // Java — Scidmore
  43451, // The Discovery and Conquest of the Molucco and Philippine Islands — Argensola
  73305, // Voyages of the Dutch Brig of War Dourga — Kolff
  73398, // Travels in the East Indian Archipelago — Bickmore
  7489, // Through Central Borneo — Lumholtz
  53384, // Pygmies & Papuans — Wollaston
  27749, // From Jungle to Java — Keyser
];

export const NUSANTARA_NAME = "Nusantara";
