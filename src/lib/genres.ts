// Mapping Project Gutenberg subjects/bookshelves/LCC to ~12 reader-facing
// genres in Bahasa Indonesia. Order of GENRES is the display order on the site.

export interface GenreDef {
  slug: string;
  name: string;
  description: string;
}

export const GENRES: GenreDef[] = [
  { slug: "fiksi", name: "Fiksi & Sastra", description: "Novel, cerpen, dan karya sastra klasik dunia." },
  { slug: "misteri", name: "Misteri & Horor", description: "Detektif, teka-teki, hantu, dan cerita menegangkan." },
  { slug: "petualangan", name: "Petualangan & Perjalanan", description: "Pelaut, penjelajah, dan kisah perjalanan jauh." },
  { slug: "anak", name: "Anak & Dongeng", description: "Cerita anak, dongeng, dan fabel." },
  { slug: "puisi", name: "Puisi", description: "Kumpulan sajak dan puisi klasik." },
  { slug: "drama", name: "Drama & Teater", description: "Naskah lakon, tragedi, dan komedi panggung." },
  { slug: "filsafat", name: "Filsafat", description: "Etika, logika, metafisika, dan pemikiran besar." },
  { slug: "sejarah", name: "Sejarah", description: "Sejarah dunia, perang, revolusi, dan peradaban." },
  { slug: "biografi", name: "Biografi & Memoar", description: "Kisah hidup, otobiografi, surat, dan catatan harian." },
  { slug: "sains", name: "Sains & Teknologi", description: "Alam, astronomi, fisika, biologi, dan penemuan." },
  { slug: "agama", name: "Agama & Spiritualitas", description: "Kitab suci, teologi, mitologi, dan renungan." },
  { slug: "sosial", name: "Politik, Hukum & Sosial", description: "Politik, hukum, ekonomi, esai, dan masyarakat." },
];

export const GENRE_SLUGS = GENRES.map((g) => g.slug);

const RULES: Array<{ slug: string; re: RegExp }> = [
  { slug: "puisi", re: /\bpoetry\b|\bpoems?\b|\bpoetical\b|\bverse\b|\bsonnets?\b|\bballads?\b/i },
  { slug: "drama", re: /\bdrama\b|\bplays?\b|\btheat(?:re|er)\b|\btraged(?:y|ies)\b|\bcomed(?:y|ies)\b|\bshakespeare\b/i },
  { slug: "misteri", re: /\bmyster(?:y|ies)\b|\bdetectives?\b|\bsherlock\b|\bhorror\b|\bvampires?\b|\bghosts?\b|\bgothic\b|\bcrime\b|\bmurder\b|\bholmes\b|\bpoe\b|\bsuspense\b|\bthriller\b/i },
  { slug: "anak", re: /\bchildren['’]s (?:stories|literature|books?|poetry|fiction|songs|plays|periodicals)\b|\bchildren & young\b|\bjuvenile\b|\bfairy[- ]?tales?\b|\bfables?\b|\bnursery\b|\bpicture books?\b|\balice\b|\bwizard of oz\b|\bpeter pan\b|\bgrimm\b|\bandersen\b|\byouth\b/i },
  { slug: "petualangan", re: /\badventure\b|\btravel\b|\bvoyages?\b|\bexploration\b|\bexplorers?\b|\bsea stories\b|\bpirates?\b|\brobinson\b|\bcrusoe\b|\baround the world\b|\bcastaways?\b/i },
  { slug: "sains", re: /\bscience\b|\bastronomy\b|\bphysics\b|\bchemistry\b|\bbiology\b|\bevolution\b|\bnatural history\b|\bmathematics\b|\btechnology\b|\bengineering\b|\bmedicine\b|\bgeology\b|\bbotany\b|\bzoology\b|\binventions?\b|\bphilosophy of nature\b/i },
  { slug: "agama", re: /\breligion\b|\btheology\b|\bbible\b|\bchristian\b|\bislam\b|\bquran\b|\bkoran\b|\bbuddh\b|\bhindu\b|\bmythology\b|\bspiritual\b|\bdevotional?\b|\bsaints?\b|\bchurch\b|\bjewish\b|\bjudaism\b|\bchristmas\b|\bhymns?\b/i },
  { slug: "filsafat", re: /\bphilosophy\b|\bethics\b|\bmetaphysics?\b|\blogic\b|\bstoic\b|\bplato\b|\baristotle\b|\bkant\b|\bnietzsche\b|\bepistemology\b|\bpolitical philosophy\b|\butilitarianism\b/i },
  { slug: "biografi", re: /\bbiograph(?:y|ies)\b|\bautobiograph(?:y|ies)\b|\bmemoirs?\b|\bletters\b|\bcorrespondence\b|\bdiar(?:y|ies)\b|\bjournal\b|\blife of\b|\bnarrative of the life\b|\breminiscences\b/i },
  { slug: "sejarah", re: /\bhistory\b|\bhistorical\b|\bwars?\b|\brevolution\b|\bancient\b|\bmedieval\b|\brome\b|\bgreece\b|\bcivilization\b|\bcivil war\b|\bcampaigns?\b|\bempire\b|\bcentury\b/i },
  { slug: "sosial", re: /\bpolitic(?:s|al)\b|\blaw\b|\blegal\b|\beconomics\b|\bsociology\b|\bgovernment\b|\bconstitution\b|\bsocialism\b|\bcommunism\b|\bfeminism\b|\bessays?\b|\beducation\b|\banthropology\b|\bcommerce\b|\bfinance\b|\bgovernment\b|\bcitizenship\b/i },
  { slug: "fiksi", re: /\bfiction\b|\bnovels?\b|\bliterature\b|\bshort stories\b|\bromance\b|\bclassics\b|\btales\b|\bcomic\b|\bsatire\b|\bhumor\b|\bwestern stories\b|\bscience fiction\b/i },
];

export function mapGenres(input: { subjects?: string[]; bookshelves?: string[]; locc?: string[]; title?: string }): string[] {
  const bookshelves = (input.bookshelves ?? []).join(" ; ");
  const subjects = (input.subjects ?? []).join(" ; ");
  const locc = (input.locc ?? []).join(" ; ");
  const title = input.title ?? "";

  const scores = new Map<string, number>();
  for (const { slug, re } of RULES) {
    let score = 0;
    if (bookshelves && re.test(bookshelves)) score += 3;
    if (subjects && re.test(subjects)) score += 2;
    if (locc && re.test(locc)) score += 1;
    if (title && re.test(title)) score += 1;
    if (score > 0) scores.set(slug, score);
  }
  // Subjects like "Christmas stories" or "France -- History -- Fiction" describe
  // what a novel is about; they do not make it a religious or history book.
  const isFiction = /\bfiction\b|\b(?:love|sea|christmas|adventure|short|ghost|humorous|horror|war|mystery|detective|nature) (?:stories|tales)\b/i.test(subjects);
  if (isFiction) {
    for (const slug of ["agama", "sejarah", "filsafat", "sosial", "sains", "biografi"]) scores.delete(slug);
  }
  if (scores.size === 0) return ["fiksi"];
  // Children's and mystery/horror books are easier to find under their own
  // genre than under general fiction, when the subjects themselves say so.
  const special = ["anak", "misteri"].find((slug) => scores.has(slug) && RULES.find((r) => r.slug === slug)!.re.test(subjects));
  if (special && scores.has("fiksi")) scores.set(special, scores.get("fiksi")! + 1);
  const sorted = [...scores.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return GENRE_SLUGS.indexOf(a[0]) - GENRE_SLUGS.indexOf(b[0]);
  });
  return sorted.slice(0, 3).map(([slug]) => slug);
}

export function genreName(slug: string | null | undefined): string {
  return GENRES.find((g) => g.slug === slug)?.name ?? "Lainnya";
}
