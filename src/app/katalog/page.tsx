import Link from "@/components/Link";
import type { Metadata } from "next";
import { getGenreCounts, searchCatalogue } from "@/lib/catalogue";
import { CatalogueList } from "@/components/CatalogueList";
import { formatNumber } from "@/lib/format";
import { genreName } from "@/lib/genres";
import { NUSANTARA_NAME } from "@/lib/nusantara";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Katalog",
  description: "Cari buku klasik yang sudah terbit dalam Bahasa Indonesia, atau pilih buku yang ingin kamu bantu terjemahkan.",
};

type SP = Record<string, string | string[] | undefined>;

function one(sp: SP, key: string): string {
  const v = sp[key];
  return (Array.isArray(v) ? v[0] : v) || "";
}

const STATUS_OPTIONS = [
  { value: "semua", label: "Semua status" },
  { value: "tersedia", label: "Siap diterjemahkan" },
  { value: "diklaim", label: "Sedang diterjemahkan" },
  { value: "terbit", label: "Sudah terbit" },
];

const SORT_OPTIONS = [
  { value: "populer", label: "Paling populer" },
  { value: "terbaru", label: "Baru terbit" },
  { value: "judul", label: "Judul A–Z" },
  { value: "pendek", label: "Paling pendek" },
];

export default async function KatalogPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = one(sp, "q").slice(0, 80);
  const genre = one(sp, "genre");
  const koleksi = one(sp, "koleksi") === "nusantara" ? "nusantara" : "";
  const status = one(sp, "status") || "semua";
  const sort = one(sp, "sort") || "populer";
  const page = Math.max(1, Number(one(sp, "page") || 1) || 1);

  const [res, genres] = await Promise.all([
    searchCatalogue({ q, genre: genre || undefined, collection: koleksi || undefined, status, sort, page, perPage: 20 }),
    getGenreCounts(),
  ]);

  const buildUrl = (patch: Record<string, string | number | null>) => {
    const params = new URLSearchParams();
    const base: Record<string, string> = { q, genre, koleksi, status, sort, page: page > 1 ? String(page) : "" };
    for (const [k, v] of Object.entries({ ...base, ...patch })) {
      if (v === null || v === undefined) continue;
      const s = String(v);
      if (!s) continue;
      if (k === "status" && s === "semua") continue;
      if (k === "sort" && s === "populer") continue;
      if (k === "page" && s === "1") continue;
      params.set(k, s);
    }
    const qs = params.toString();
    return `/katalog${qs ? `?${qs}` : ""}`;
  };

  const activeGenreName = genre ? genreName(genre) : null;

  return (
    <div className="container">
      <div className="page-head">
        <h1>Katalog</h1>
        <p className="lead">
          {q ? (
            <>
              Hasil pencarian untuk <strong>&ldquo;{q}&rdquo;</strong>
              {activeGenreName ? (
                <>
                  {" "}di genre <strong>{activeGenreName}</strong>
                </>
              ) : null}
              .
            </>
          ) : koleksi ? (
            <>
              <strong>{NUSANTARA_NAME}</strong>: {formatNumber(res.total)} buku tentang Indonesia, sebagian langsung dari teks asli
              Belanda. Banyak yang ditulis dari sudut pandang penjajah; bacalah sebagai sumber sejarah.
            </>
          ) : activeGenreName ? (
            <>
              Genre <strong>{activeGenreName}</strong>: {formatNumber(res.total)} buku.
            </>
          ) : (
            <>
              {formatNumber(res.total)} buku yang sudah bebas hak cipta di Indonesia. Unduh yang sudah terbit, atau bantu
              menerjemahkan yang belum.
            </>
          )}
        </p>

        <div className="genre-strip" aria-label="Genre">
          <Link href={buildUrl({ genre: null, koleksi: null, page: null })} className={`genre-chip${!genre && !koleksi ? " active" : ""}`}>
            Semua genre
          </Link>
          <Link
            href={buildUrl({ koleksi: koleksi ? null : "nusantara", genre: null, page: null })}
            className={`genre-chip${koleksi ? " active" : ""}`}
            title="Buku tentang Indonesia"
          >
            {NUSANTARA_NAME}
          </Link>
          {genres.map((g) => (
            <Link
              key={g.slug}
              href={buildUrl({ genre: g.slug, koleksi: null, page: null })}
              className={`genre-chip${genre === g.slug ? " active" : ""}`}
              title={g.description}
            >
              {g.name}
              <span className="n">{formatNumber(g.count)}</span>
            </Link>
          ))}
        </div>

        <form className="filter-bar" action="/katalog" method="get" role="search">
          {koleksi ? <input type="hidden" name="koleksi" value={koleksi} /> : null}
          <label className="grow">
            Cari judul atau penulis
            <input type="search" name="q" defaultValue={q} placeholder="mis. Sherlock atau Austen" />
          </label>
          <label>
            Genre
            <select name="genre" defaultValue={genre}>
              <option value="">Semua genre</option>
              {genres.map((g) => (
                <option key={g.slug} value={g.slug}>
                  {g.name} ({formatNumber(g.count)})
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select name="status" defaultValue={status}>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Urutkan
            <select name="sort" defaultValue={sort}>
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button className="btn" type="submit">
            Terapkan
          </button>
        </form>

        <div className="result-line">
          <span>
            {res.total === 0
              ? "0 buku"
              : `Menampilkan ${(res.page - 1) * res.perPage + 1}–${Math.min(res.page * res.perPage, res.total)} dari ${formatNumber(res.total)} buku`}
            {res.pages > 1 ? ` · halaman ${res.page} dari ${res.pages}` : ""}
          </span>
          {(q || genre || koleksi || status !== "semua" || sort !== "populer") && (
            <Link href="/katalog">Hapus semua filter</Link>
          )}
        </div>
      </div>

      {res.items.length === 0 ? (
        <div className="panel soft">
          <p className="mb0">
            Tidak ada buku yang cocok. Coba kata kunci lain, atau <Link href="/katalog">kembali ke seluruh katalog</Link>.
            Buku dengan hak cipta yang belum jelas tidak ditampilkan di sini.
          </p>
        </div>
      ) : (
        <CatalogueList items={res.items} />
      )}

      {res.pages > 1 && (
        <nav className="pagination" aria-label="Halaman katalog">
          {res.page > 1 ? (
            <Link className="pg" href={buildUrl({ page: res.page - 1 })}>
              ← Sebelumnya
            </Link>
          ) : null}
          {Array.from({ length: res.pages }, (_, i) => i + 1)
            .filter((p) => p === 1 || p === res.pages || Math.abs(p - res.page) <= 2)
            .map((p, idx, arr) => (
              <span key={p} style={{ display: "inline-flex", gap: 8 }}>
                {idx > 0 && p - arr[idx - 1] > 1 ? <span className="muted">…</span> : null}
                {p === res.page ? (
                  <span className="pg current" aria-current="page">
                    {p}
                  </span>
                ) : (
                  <Link className="pg" href={buildUrl({ page: p })}>
                    {p}
                  </Link>
                )}
              </span>
            ))}
          {res.page < res.pages ? (
            <Link className="pg" href={buildUrl({ page: res.page + 1 })}>
              Berikutnya →
            </Link>
          ) : null}
        </nav>
      )}
    </div>
  );
}
