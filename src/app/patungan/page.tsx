import type { Metadata } from "next";
import { getWorkCard, searchCatalogue } from "@/lib/catalogue";
import { ClaimWizard, type PickItem } from "@/components/ClaimWizard";
import { appUrl, CTA_LABEL, GITHUB_REPO_URL } from "@/lib/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Patungan terjemahkan",
  description: "Klaim buku klasik domain publik, salin prompt ke asisten AI-mu, dan terbitkan terjemahan Bahasa Indonesia dengan namamu di kredit.",
};

function toPick(card: NonNullable<Awaited<ReturnType<typeof getWorkCard>>>): PickItem {
  return {
    id: card.id,
    slug: card.slug,
    title: card.title,
    officialTitle: card.officialTitle,
    author: card.author,
    status: card.status,
    statusLabel: card.statusLabel,
    selectable: card.selectable,
    reason: card.selectable ? null : card.statusLabel,
    worker: card.worker,
    progressPct: card.progressPct,
    creditLine: card.creditLine,
    chunkCount: card.chunkCount,
    tokenEstimate: card.tokenEstimate,
    wordCount: card.wordCount,
    genre: card.primaryGenreName,
  };
}

export default async function PatunganPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const bukuRaw = Array.isArray(sp.buku) ? sp.buku[0] : sp.buku;
  const modeRaw = Array.isArray(sp.mode) ? sp.mode[0] : sp.mode;
  const initialMode: "single" | "multi" | "pack100" = modeRaw === "pack100" ? "pack100" : modeRaw === "multi" ? "multi" : "single";

  // Preload the most popular eligible books on the server so the picker is
  // usable immediately, even before client JS hydrates on a cold dev compile.
  const popular = await searchCatalogue({ q: "", status: "semua", sort: "populer", perPage: 14, page: 1 });
  const initialResults = popular.items.map(toPick);
  const initialTotal = popular.total;

  const initialSelected: PickItem[] = [];
  const preselectIds = [
    ...new Set(
      (bukuRaw || "")
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ].slice(0, 20);
  const skippedTitles: string[] = [];
  for (const id of preselectIds) {
    const card = await getWorkCard(id);
    if (card?.selectable) initialSelected.push(toPick(card));
    else if (card) skippedTitles.push(`"${card.officialTitle || card.title}" (${card.statusLabel.toLowerCase()})`);
  }
  const effectiveMode: "single" | "multi" | "pack100" =
    initialMode === "pack100" ? "pack100" : initialSelected.length >= 2 ? "multi" : initialMode;
  const preselectNote = skippedTitles.length
    ? `Tidak bisa diklaim saat ini: ${skippedTitles.join(", ")}. Silakan pilih buku lain.`
    : null;

  return (
    <div className="container">
      <div className="page-head">
        <h1>{CTA_LABEL}</h1>
        <p className="lead">
          Pilih buku klasik yang belum diterjemahkan, ambil (klaim), lalu biarkan asisten AI-mu menerjemahkannya bagian demi
          bagian dari akunmu sendiri. Server memeriksa tiap bagian dan menerbitkan EPUB serta PDF dengan namamu di halaman
          kredit.
        </p>
        <p className="small muted">
          Tidak perlu akun · gratis · tanpa memilih model · tidak perlu unggah berkas buku. Karena buku terlalu panjang untuk
          sekali jalan, tiap buku dibagi menjadi beberapa bagian kecil yang disebut <em>chunk</em>.
        </p>
      </div>
      {preselectNote ? (
        <div className="callout" role="status">
          {preselectNote}
        </div>
      ) : null}
      <div style={{ paddingBottom: 10 }}>
        <ClaimWizard
          initialSelected={initialSelected}
          initialMode={effectiveMode}
          initialResults={initialResults}
          initialTotal={initialTotal}
          mcpUrl={`${appUrl()}/api/mcp`}
          githubRepoUrl={GITHUB_REPO_URL}
        />
      </div>
    </div>
  );
}
