"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/Link";
import { CopyButton } from "./CopyButton";
import { MAX_BOOKS_PER_CLAIM, RANDOM_POOL } from "@/lib/limits";

export interface PickItem {
  id: number;
  slug: string;
  title: string;
  officialTitle: string | null;
  author: string;
  status: string;
  statusLabel: string;
  selectable: boolean;
  reason: string | null;
  worker: string | null;
  progressPct: number | null;
  creditLine: string | null;
  chunkCount: number | null;
  tokenEstimate: number | null;
  wordCount: number | null;
  genre: string | null;
  language: string;
}

type Mode = "single" | "multi";
type Route = "mcp" | "github";

interface ClaimOk {
  ok: true;
  claimId: number;
  code: string;
  mode: Mode;
  books: Array<{ workId: number; title: string }>;
  supporterName: string;
  prompt: string;
}

interface Conflict {
  workId: number;
  title: string;
  claimedBy: string | null;
  progressPct: number;
  leaseRemainingMs: number;
}

const MODE_LABEL: Record<Mode, string> = { single: "Satu buku", multi: "Beberapa buku" };

function formatNum(n: number | null | undefined): string {
  if (n == null) return "-";
  return new Intl.NumberFormat("id-ID").format(n);
}

function leaseLabel(ms: number): string {
  if (ms <= 0) return "habis";
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${Math.max(1, m)} menit`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} jam`;
  return `${Math.floor(h / 24)} hari`;
}

function displayTitle(it: { officialTitle?: string | null; title: string }): string {
  return it.officialTitle || it.title;
}

export function ClaimWizard({
  initialSelected = [],
  initialMode = "single",
  initialNusantara = false,
  initialResults = [],
  initialTotal = 0,
  mcpUrl,
  githubRepoUrl,
}: {
  initialSelected?: PickItem[];
  initialMode?: Mode;
  initialNusantara?: boolean;
  initialResults?: PickItem[];
  initialTotal?: number;
  mcpUrl: string;
  githubRepoUrl: string;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [selected, setSelected] = useState<PickItem[]>(Array.isArray(initialSelected) ? initialSelected.slice(0, MAX_BOOKS_PER_CLAIM) : []);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickItem[]>(Array.isArray(initialResults) ? initialResults : []);
  const [total, setTotal] = useState(Number.isFinite(initialTotal) ? initialTotal : 0);
  const [nusantara, setNusantara] = useState(initialNusantara);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>("mcp");
  const [supporterName, setSupporterName] = useState("");
  const [licence, setLicence] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [result, setResult] = useState<ClaimOk | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const reqSeq = useRef(0);
  const [autoCount, setAutoCount] = useState(3);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoNote, setAutoNote] = useState<string | null>(null);
  const autoSeq = useRef(0);

  const runSearch = useCallback(async (q: string) => {
    const seq = ++reqSeq.current;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&status=tersedia&limit=14${nusantara ? "&koleksi=nusantara" : ""}`, { cache: "no-store" });
      const data = await res.json();
      if (seq !== reqSeq.current) return;
      if (!res.ok || !data.ok) {
        setSearchError(data.message || "Pencarian gagal. Coba lagi.");
        setResults([]);
        setTotal(0);
      } else {
        setResults(data.items);
        setTotal(data.total);
      }
    } catch {
      if (seq !== reqSeq.current) return;
      setSearchError("Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.");
    } finally {
      if (seq === reqSeq.current) setSearching(false);
    }
  }, [nusantara]);

  useEffect(() => {
    const t = setTimeout(() => runSearch(query.trim()), query ? 220 : 0);
    return () => clearTimeout(t);
  }, [query, runSearch]);

  const selectedIds = useMemo(() => new Set(selected.map((s) => s.id)), [selected]);

  function togglePick(item: PickItem) {
    if (!item.selectable) return;
    setAutoNote(null);
    setSubmitError(null);
    setConflicts([]);
    if (mode === "single") {
      setSelected((prev) => (prev.length === 1 && prev[0].id === item.id ? [] : [item]));
      return;
    }
    setSelected((prev) => {
      if (prev.some((p) => p.id === item.id)) return prev.filter((p) => p.id !== item.id);
      if (prev.length >= MAX_BOOKS_PER_CLAIM) return prev;
      return [...prev, item];
    });
  }

  /** Fill the selection with the next books in the queue, or with random ones. */
  async function autoPick(from: "antrean" | "acak") {
    const seq = ++autoSeq.current;
    setAutoBusy(true);
    setAutoNote(null);
    setSubmitError(null);
    setConflicts([]);
    try {
      const res = await fetch(`/api/search?status=tersedia&limit=${autoCount}${from === "acak" ? "&acak=1" : ""}`, { cache: "no-store" });
      const data = await res.json();
      if (seq !== autoSeq.current) return;
      if (!res.ok || !data.ok) {
        setAutoNote(data.message || "Gagal memilihkan buku. Coba lagi.");
        return;
      }
      const items = (data.items as PickItem[]).filter((it) => it.selectable);
      setSelected(items);
      setAutoNote(
        items.length < autoCount
          ? `Hanya ${items.length} buku yang tersedia saat ini.`
          : `${items.length} buku dipilih${from === "acak" ? ". Tekan lagi untuk mengacak ulang." : " dari urutan antrean."}`,
      );
    } catch {
      if (seq === autoSeq.current) setAutoNote("Tidak dapat terhubung ke server. Coba lagi.");
    } finally {
      if (seq === autoSeq.current) setAutoBusy(false);
    }
  }

  function removePick(id: number) {
    setAutoNote(null);
    setSelected((prev) => prev.filter((p) => p.id !== id));
  }

  function switchMode(next: Mode) {
    autoSeq.current++; // a pick still loading must not land in the other mode
    setAutoBusy(false);
    setAutoNote(null);
    setMode(next);
    setSubmitError(null);
    setConflicts([]);
    if (next === "single") setSelected((prev) => prev.slice(0, 1));
  }

  const selectionValid = mode === "single" ? selected.length === 1 : selected.length >= 2 && selected.length <= MAX_BOOKS_PER_CLAIM;
  const step1Done = selectionValid;
  const step2Done = true;
  const step3Done = Boolean(result);
  const nameOk = supporterName.trim().length >= 2;
  const canClaim = step1Done && step2Done && nameOk && licence && !submitting;

  const estChunks = useMemo(() => {
    // Unknown until a book is prepared at claim time: say nothing rather than guess.
    if (selected.some((s) => !s.chunkCount)) return null;
    return selected.reduce((n, s) => n + (s.chunkCount ?? 0), 0);
  }, [selected]);
  const estTokens = useMemo(() => {
    if (selected.some((s) => !s.chunkCount)) return null;
    return selected.reduce((n, s) => n + (s.tokenEstimate || (s.chunkCount ?? 0) * 4500), 0);
  }, [selected]);

  async function claim() {
    if (!canClaim) return;
    setSubmitting(true);
    setSubmitError(null);
    setConflicts([]);
    try {
      const res = await fetch("/api/claims", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode,
          workIds: selected.map((s) => s.id),
          route,
          acceptLicence: licence,
          supporterName: supporterName.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setResult(data as ClaimOk);
        runSearch(query.trim());
        setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
      } else {
        setSubmitError(data?.message || "Klaim gagal. Coba lagi.");
        if (Array.isArray(data?.conflicts)) {
          setConflicts(data.conflicts);
          // Drop books that were taken by someone else from the selection.
          const taken = new Set<number>(data.conflicts.map((c: Conflict) => c.workId));
          setSelected((prev) => prev.filter((p) => !taken.has(p.id)));
          runSearch(query.trim());
        }
      }
    } catch {
      setSubmitError("Tidak dapat terhubung ke server. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="wizard">
      <div>
        <div className="wizard-steps" aria-label="Langkah klaim">
          <div className={`ws ${step1Done && step2Done && step3Done ? "done" : !result ? "current" : "done"}`}>1. Pilih buku</div>
          <div className={`ws ${!step1Done || result ? "" : step3Done ? "done" : "current"}`}>2. Pakai asisten apa?</div>
          <div className={`ws ${result ? "done" : step1Done ? "current" : ""}`}>3. Klaim &amp; salin instruksi</div>
        </div>

        {result ? (
          <div className="claim-result" ref={resultRef}>
            <h2 style={{ marginTop: 0 }}>Klaim berhasil dibuat</h2>
            <p className="small" style={{ marginBottom: 4 }}>
              Kode klaim untuk <strong>{result.supporterName}</strong> — tampil <strong>sekali ini saja</strong>, simpan baik-baik:
            </p>
            <div>
              <code className="claim-code">{result.code}</code>{" "}
              <CopyButton text={result.code} label="Salin kode" />
            </div>
            <p className="small" style={{ marginTop: 6 }}>
              Buku dalam klaim ({result.books.length}): {result.books.map((b) => b.title).slice(0, 4).join("; ")}
              {result.books.length > 4 ? `; dan ${result.books.length - 4} buku lain` : ""}.
            </p>
            <h3 style={{ marginBottom: 4 }}>Tempel instruksi ini ke {route === "mcp" ? "Claude" : "asisten terminalmu"}</h3>
            <div className="code-block" id="claim-prompt-text">
              {result.prompt}
            </div>
            <CopyButton text={result.prompt} label="Salin instruksi" className="btn" />
            <h3 style={{ marginTop: 14, marginBottom: 4 }}>Langkah {route === "mcp" ? "menyiapkan konektor MCP" : "menyiapkan paket GitHub"}</h3>
            {route === "mcp" ? (
              <>
                <ol className="rule-list">
                  <li>
                    Di Claude, buka <strong>Settings → Connectors → Add custom connector</strong>.
                  </li>
                  <li>
                    Tempel alamat sambungan berikut:
                    <div className="inline-copy-box">
                      <code>{mcpUrl}</code>
                      <CopyButton text={mcpUrl} label="Salin URL" className="btn btn-small" />
                    </div>
                    {mcpUrl.startsWith("http://localhost") || mcpUrl.startsWith("http://127.0.0.1") ? (
                      <span className="small muted">Saat diuji lokal, Claude memerlukan alamat HTTPS publik/tunnel.</span>
                    ) : null}
                  </li>
                  <li>
                    Buka percakapan baru di Claude, tempel instruksi di atas, lalu biarkan Claude mengerjakan setiap bagian sampai
                    selesai.
                  </li>
                  <li>
                    Situs ini tidak pernah meminta kata sandi Claude atau API key. Kalau ada yang memintanya, jangan berikan.
                  </li>
                </ol>
                <div className="flow-strip" aria-label="Alur pengerjaan">
                  <span className="flow-pill">Klaim di web</span>
                  <span className="flow-arrow">→</span>
                  <span className="flow-pill">Tempel instruksi</span>
                  <span className="flow-arrow">→</span>
                  <span className="flow-pill">Ambil bagian</span>
                  <span className="flow-arrow">→</span>
                  <span className="flow-pill">Claude menerjemahkan</span>
                  <span className="flow-arrow">→</span>
                  <span className="flow-pill">Kirim &amp; ulangi</span>
                </div>
              </>
            ) : (
              <>
                <ol className="rule-list">
                  <li>
                    Salin repositori (<em>clone</em>) lalu ikuti <code>AGENTS.md</code> dan <code>pack/README.md</code>:
                    <div className="inline-copy-box">
                      <code>git clone {githubRepoUrl}</code>
                      <CopyButton text={`git clone ${githubRepoUrl}`} label="Salin perintah" className="btn btn-small" />
                    </div>
                  </li>
                  <li>
                    Jalankan asisten AI terminal pilihanmu (Claude Code, Codex, atau Gemini CLI) dengan instruksi di atas;
                    asisten memakai <code>pack/klaim.ts</code> untuk mengambil bagian buku dan menulis file terjemahan.
                  </li>
                  <li>
                    Tiap bagian dikirim langsung ke server dengan perintah <code>submit</code>. Kalau lebih suka <em>pull
                    request</em>, kode klaimmu tidak ikut terpublikasi.
                  </li>
                </ol>
                <div className="flow-strip" aria-label="Alur pengerjaan">
                  <span className="flow-pill">Klaim di web</span>
                  <span className="flow-arrow">→</span>
                  <span className="flow-pill">Salin repo</span>
                  <span className="flow-arrow">→</span>
                  <span className="flow-pill">Tempel instruksi</span>
                  <span className="flow-arrow">→</span>
                  <span className="flow-pill">Asisten menerjemahkan</span>
                  <span className="flow-arrow">→</span>
                  <span className="flow-pill">Kirim &amp; ulangi</span>
                </div>
              </>
            )}
            <p className="small" style={{ marginBottom: 0 }}>
              Waktu mulai berjalan sekarang: bagian pertama harus masuk dalam <strong>2 jam</strong>, lalu tiap bagian memberi
              waktu <strong>12 jam</strong> lagi, paling lama <strong>7 hari</strong> sejak klaim.{" "}
              <Link href="/faq#klaim">Baca aturan lengkap</Link>.
            </p>
            <div className="copy-row" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setResult(null);
                  setSelected([]);
                  setAutoNote(null);
                  setLicence(false);
                  setQuery("");
                  runSearch("");
                }}
              >
                Klaim buku lain
              </button>
            </div>
          </div>
        ) : null}

        {!result ? (
          <>
            {/* STEP 1 */}
            <section className="wizard-step">
              <h2>Langkah 1: Pilih buku</h2>
              <p className="hint">
                Cari judul atau penulis, lalu pilih. Yang tampil hanya buku yang masih tersedia.
              </p>
              <div className="choice-grid" style={{ marginBottom: 12 }}>
                {(["single", "multi"] as Mode[]).map((m) => (
                  <label key={m} className={`choice${mode === m ? " selected" : ""}`}>
                    <input type="radio" name="claim-mode" checked={mode === m} onChange={() => switchMode(m)} />
                    <span className="cname">{MODE_LABEL[m]}</span>
                    <span className="cdesc">
                      {m === "single" ? "Satu buku pilihanmu." : `2–${MAX_BOOKS_PER_CLAIM} buku sekaligus.`}
                    </span>
                  </label>
                ))}
              </div>

              {mode === "multi" ? (
                <div className="auto-pick" role="group" aria-labelledby="auto-pick-title">
                  <h3 id="auto-pick-title">Pilihkan untukku</h3>
                  <div className="auto-pick-row">
                    <label htmlFor="auto-count">Jumlah buku</label>
                    <select id="auto-count" value={autoCount} onChange={(e) => setAutoCount(Number(e.target.value))}>
                      {Array.from({ length: MAX_BOOKS_PER_CLAIM - 1 }, (_, i) => i + 2).map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="auto-pick-row">
                    <button type="button" className="btn btn-secondary" disabled={autoBusy} onClick={() => autoPick("antrean")}>
                      {autoCount} berikutnya di antrean
                    </button>
                    <button type="button" className="btn btn-secondary" disabled={autoBusy} onClick={() => autoPick("acak")}>
                      {autoCount} buku acak
                    </button>
                  </div>
                  <p className="small muted" role="status">
                    {autoNote ??
                      (selected.length
                        ? "Ini akan mengganti buku yang sudah kamu pilih."
                        : `Buku acak diambil dari ${RANDOM_POOL} buku terpopuler yang masih tersedia.`)}
                  </p>
                </div>
              ) : null}
              {selected.length > 0 ? (
                <div className="selected-chips" aria-label="Buku terpilih">
                  {selected.map((s) => (
                    <span className="chip" key={s.id}>
                      {displayTitle(s)}
                      <button type="button" aria-label={`Batalkan pilihan ${displayTitle(s)}`} onClick={() => removePick(s.id)}>
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}

              <label className="field" htmlFor="pick-search">
                <span className="flabel">{mode === "multi" ? "Atau cari sendiri" : "Cari buku"}</span>
                <input
                  id="pick-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="mis. Moby-Dick atau Mark Twain"
                  autoComplete="off"
                />
              </label>
              <label className="check">
                <input type="checkbox" checked={nusantara} onChange={(e) => setNusantara(e.target.checked)} />
                <span>Hanya buku tentang Indonesia</span>
              </label>
              <div className="pick-list" aria-busy={searching}>
                {searchError ? (
                  <div className="error-box" style={{ margin: 8 }}>
                    {searchError}
                  </div>
                ) : null}
                {!searchError && results.length === 0 && !searching ? (
                  <p className="small muted" style={{ padding: 10, margin: 0 }}>
                    {query.trim() ? (
                      <>
                        Tidak ada buku tersedia yang cocok. Mungkin sudah terbit atau sedang diterjemahkan:{" "}
                        <Link href={`/katalog?q=${encodeURIComponent(query.trim())}`}>cari di katalog</Link>.
                      </>
                    ) : (
                      "Belum ada buku yang tersedia saat ini."
                    )}
                  </p>
                ) : null}
                {results.map((it) => {
                  const isSel = selectedIds.has(it.id);
                  return (
                    <div key={it.id} className="pick-row">
                      <div className="p-main">
                        <div className="p-title">
                          <Link href={`/buku/${it.slug}`} target="_blank" rel="noopener">
                            {displayTitle(it)}
                          </Link>
                        </div>
                        <div className="p-sub">
                          {it.author}
                          {it.genre ? ` · ${it.genre}` : ""}
                          {it.language === "nl" ? " · dari bahasa Belanda" : ""}
                          {it.chunkCount
                            ? ` · ${it.chunkCount} bagian, ± ${formatNum(it.tokenEstimate ?? it.chunkCount * 4500)} token`
                            : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-small${isSel ? "" : " btn-secondary"}`}
                        disabled={!it.selectable || (mode === "multi" && !isSel && selected.length >= MAX_BOOKS_PER_CLAIM)}
                        onClick={() => togglePick(it)}
                        aria-pressed={isSel}
                      >
                        {isSel ? "Dipilih ✓" : "Pilih"}
                      </button>
                    </div>
                  );
                })}
                {searching ? (
                  <p className="small muted" style={{ padding: "6px 10px", margin: 0 }}>
                    Mencari…
                  </p>
                ) : null}
              </div>
              <p className="small muted" style={{ margin: "4px 0 0" }}>
                {query.trim()
                  ? `${formatNum(total)} buku tersedia yang cocok.`
                  : nusantara
                    ? `${formatNum(total)} buku tentang Indonesia yang masih tersedia.`
                    : `Ini buku terpopuler yang masih tersedia. Ketik untuk mencari di ${formatNum(total)} buku.`}
              </p>
            </section>

            {/* STEP 2 */}
            <section className={`wizard-step${step1Done ? "" : " locked"}`} aria-disabled={!step1Done}>
              <h2>Langkah 2: Pakai asisten apa?</h2>
              <p className="hint">
                Panduannya menyesuaikan pilihanmu. Nama model AI dilaporkan oleh asistenmu dan ditampilkan di halaman buku.
              </p>
              {!step1Done ? (
                <p className="small muted">Pilih buku dulu di langkah 1{mode === "multi" ? ` (2 sampai ${MAX_BOOKS_PER_CLAIM} buku)` : ""}.</p>
              ) : (
                <div className="choice-grid">
                  <label className={`choice${route === "mcp" ? " selected" : ""}`}>
                    <input type="radio" name="route" checked={route === "mcp"} onChange={() => setRoute("mcp")} />
                    <span className="cname">Claude (paling mudah)</span>
                    <span className="cdesc">
                      Tambahkan konektor sekali di pengaturan Claude, lalu tempel instruksi. Berjalan di akun Claude-mu sendiri.
                    </span>
                  </label>
                  <label className={`choice${route === "github" ? " selected" : ""}`}>
                    <input type="radio" name="route" checked={route === "github"} onChange={() => setRoute("github")} />
                    <span className="cname">Claude Code / Codex / Gemini CLI</span>
                    <span className="cdesc">
                      Untuk yang terbiasa dengan terminal. Asistenmu mengambil, menerjemahkan, memeriksa, dan mengirim tiap
                      bagian dari repositori GitHub kami.
                    </span>
                  </label>
                </div>
              )}
            </section>

            {/* STEP 3 */}
            <section className={`wizard-step${step1Done ? "" : " locked"}`} aria-disabled={!step1Done}>
              <h2>Langkah 3: Klaim &amp; salin instruksi</h2>
              <p className="hint">
                Tidak perlu akun. Nama yang kamu tulis di sini akan tampil di kredit buku.
              </p>
              {!step1Done ? (
                <p className="small muted">Selesaikan langkah 1 dulu.</p>
              ) : (
                <>
                  {conflicts.length > 0 ? (
                    <div className="error-box" role="alert">
                      <strong>Buku berikut baru saja diambil kontributor lain:</strong>
                      <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                        {conflicts.map((c) => (
                          <li key={c.workId}>
                            {c.title} — sedang diterjemahkan oleh {c.claimedBy ?? "kontributor lain"}
                            {c.progressPct ? `, ${c.progressPct}% selesai` : ""}
                            {c.leaseRemainingMs > 0 ? `, sisa waktu ${leaseLabel(c.leaseRemainingMs)}` : ""}.
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {submitError ? (
                    <div className="error-box" role="alert">
                      {submitError}
                    </div>
                  ) : null}
                  <label className="field" htmlFor="supporter-name">
                    <span className="flabel">Namamu di kredit</span>
                    <input
                      id="supporter-name"
                      type="text"
                      value={supporterName}
                      onChange={(e) => setSupporterName(e.target.value)}
                      maxLength={60}
                      placeholder="mis. Rani atau Tim Redaksi"
                      autoComplete="name"
                    />
                  </label>
                  <div className="credit-preview" style={{ margin: "10px 0" }}>
                    <div className="cp-kicker">Begini namamu tampil di dalam buku</div>
                    <div className="cp-line">
                      &ldquo;Terjemahan disupport oleh {supporterName.trim() || "[namamu]"}&rdquo;
                    </div>
                  </div>
                  <label className="check">
                    <input type="checkbox" checked={licence} onChange={(e) => setLicence(e.target.checked)} />
                    <span>
                      Saya menyetujui terjemahan buku yang saya klaim dirilis di bawah{" "}
                      <a href="https://creativecommons.org/licenses/by/4.0/deed.id" target="_blank" rel="noopener noreferrer">
                        lisensi CC BY 4.0
                      </a>{" "}
                      dengan nama saya tercantum, dan model AI yang dipakai dicatat apa adanya.
                    </span>
                  </label>
                  <div className="small muted" style={{ margin: "8px 0" }}>
                    {`${selected.length} buku dipilih${estChunks ? ` · ± ${formatNum(estChunks)} bagian` : ""}${estTokens ? ` · ± ${formatNum(estTokens)} token` : ""}${estChunks ? "" : " · panjangnya dihitung saat diklaim"}.`}
                    {selected.length > 0 ? ` (${selected.map(displayTitle).slice(0, 3).join(", ")}${selected.length > 3 ? ", …" : ""})` : ""}
                  </div>
                  <button type="button" className="btn btn-big" disabled={!canClaim} onClick={claim}>
                    {submitting ? "Mengklaim…" : "Klaim buku"}
                  </button>
                  {!nameOk || !licence ? <span className="small muted" style={{ marginLeft: 10 }}>{!nameOk ? "Tulis namamu dulu." : "Setujui lisensi dulu."}</span> : null}
                </>
              )}
            </section>
          </>
        ) : null}

        <section className="callout" style={{ marginTop: 16 }}>
          <h2 style={{ fontFamily: "var(--serif)", fontSize: "1.15rem", marginBottom: 4 }}>Aturan klaim buku</h2>
          <p className="small muted" style={{ marginBottom: 6 }}>
            Batas waktu menjaga agar buku tidak tertahan kalau seseorang berhenti di tengah jalan.
          </p>
          <div className="rule-cards">
            <div className="rule-card">
              <div className="rc-num">2 jam</div>
              <div className="rc-title">Bagian pertama masuk</div>
              <p>Jika dalam 2 jam belum ada bagian terkirim, klaim otomatis dibatalkan dan buku bebas kembali.</p>
            </div>
            <div className="rule-card">
              <div className="rc-num">12 jam</div>
              <div className="rc-title">Sejak bagian terakhir</div>
              <p>Waktu dihitung ulang 12 jam sejak bagian terakhir diterima. Cukup untuk menunggu kuota Claude pulih atau tidur semalam.</p>
            </div>
            <div className="rule-card">
              <div className="rc-num">7 hari</div>
              <div className="rc-title">Batas maksimal per buku</div>
              <p>Lewat 7 hari, buku kembali tersedia dan kontributor berikutnya melanjutkan dari bagian terakhir.</p>
            </div>
          </div>
          <h3 style={{ marginTop: 12, marginBottom: 4 }}>Kalau terjadi sesuatu</h3>
          <table className="scenario-table">
            <tbody>
              <tr>
                <th>Dua orang klik buku yang sama bersamaan</th>
                <td>Yang tercatat lebih dulu di server yang dapat. Yang lain melihat siapa yang mengerjakan dan bisa memilih buku lain.</td>
              </tr>
              <tr>
                <th>Batas kuota Claude habis di tengah novel</th>
                <td>Kamu punya 12 jam sejak bagian terakhir. Lanjutkan setelah kuota pulih, tanpa mengulang.</td>
              </tr>
              <tr>
                <th>Berhenti di tengah (mis. 60%) &amp; waktu habis</th>
                <td>Bagianmu tetap tersimpan, kontributor berikutnya melanjutkan dari 60%, dan namamu tetap tercantum di buku.</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      <aside>
        <div className="side-box" style={{ borderColor: "#c9b98a", background: "#fbf7e9" }}>
          <h2 style={{ borderColor: "#d9cba4" }}>Ringkasan aturan</h2>
          <ul className="rule-list" style={{ marginTop: 8 }}>
            <li>
              <strong>2 jam</strong> untuk bagian pertama.
            </li>
            <li>
              <strong>12 jam</strong> lagi setiap bagian diterima.
            </li>
            <li>
              <strong>7 hari</strong> batas maksimal per buku.
            </li>
          </ul>
          <p className="small" style={{ marginBottom: 6 }}>
            <strong>Kalau waktu habis, bagian yang sudah diterima tidak hilang.</strong>
          </p>
          <p className="small mb0">
            Semua orang yang bagiannya dipakai dicantumkan namanya saat buku terbit.
          </p>
        </div>
        <div className="side-box">
          <h2>Yang tidak kami minta</h2>
          <ul className="rule-list" style={{ marginTop: 8 }}>
            <li>Akun atau kata sandi.</li>
            <li>Kata sandi Claude atau API key.</li>
            <li>Biaya apa pun.</li>
            <li>Unggahan EPUB atau PDF. Server yang menyusun berkasnya.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
