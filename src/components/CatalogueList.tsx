"use client";

import { useEffect, useState } from "react";
import Link from "@/components/Link";
import type { WorkCard } from "@/lib/catalogue";
import { BookCover } from "@/components/BookCover";
import { formatNumber, estimateWork } from "@/lib/format";
import { MAX_BOOKS_PER_CLAIM } from "@/lib/limits";

interface PickedSummary {
  id: number;
  title: string;
  wordCount: number;
  chunkCount: number;
  tokenEstimate: number;
}

const STORAGE_KEY = "gb_catalogue_picks_v1";

function loadStored(): PickedSummary[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_BOOKS_PER_CLAIM) : [];
  } catch {
    return [];
  }
}

function saveStored(items: PickedSummary[]) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_BOOKS_PER_CLAIM)));
  } catch {
    /* ignore quota errors */
  }
}

export function CatalogueList({ items }: { items: WorkCard[] }) {
  const [picked, setPicked] = useState<PickedSummary[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setPicked(loadStored());
    setHydrated(true);
  }, []);

  function toggle(card: WorkCard) {
    if (!card.selectable) return;
    setPicked((prev) => {
      const exists = prev.some((p) => p.id === card.id);
      let next: PickedSummary[];
      if (exists) {
        next = prev.filter((p) => p.id !== card.id);
      } else {
        if (prev.length >= MAX_BOOKS_PER_CLAIM) return prev;
        next = [
          ...prev,
          {
            id: card.id,
            title: card.officialTitle || card.title,
            wordCount: card.wordCount ?? 0,
            chunkCount: card.chunkCount ?? 1,
            tokenEstimate: card.tokenEstimate ?? (card.chunkCount ?? 1) * 4500,
          },
        ];
      }
      saveStored(next);
      return next;
    });
  }

  function clear() {
    setPicked([]);
    saveStored([]);
  }

  const pickedIds = new Set(picked.map((p) => p.id));
  const totalWords = picked.reduce((sum, p) => sum + p.wordCount, 0);
  const totalTokens = picked.reduce((sum, p) => sum + p.tokenEstimate, 0);
  const claimHref =
    picked.length === 1
      ? `/patungan?buku=${picked[0].id}`
      : `/patungan?mode=multi&buku=${picked.map((p) => p.id).join(",")}`;

  return (
    <>
      <ul className="book-list">
        {items.map((card) => {
          const displayTitle = card.officialTitle || card.title;
          const meta: string[] = [card.author];
          if (card.yearLabel) meta.push(card.yearLabel);
          if (card.primaryGenreName) meta.push(card.primaryGenreName);
          if (card.wordCount) meta.push(`${formatNumber(card.wordCount)} kata`);
          if (!card.wordCount && card.chunkCount) meta.push(`± ${estimateWork(card.chunkCount).timeLabel}`);
          const isChecked = pickedIds.has(card.id);
          const pct = card.progressPct ?? 0;
          const badgeCls = ["available", "claimed", "in_progress", "qa", "published", "needs_review", "unavailable_rights"].includes(card.status)
            ? `badge-${card.status}`
            : "";

          return (
            <li key={card.id} className="book-row">
              <Link href={`/buku/${card.slug}`} tabIndex={-1} aria-hidden="true" style={{ flex: "none" }}>
                <BookCover id={card.id} title={displayTitle} author={card.author} primaryGenre={card.primaryGenre} size="sm" />
              </Link>
              <div className="book-main">
                <p className="book-title">
                  <Link href={`/buku/${card.slug}`}>{displayTitle}</Link>
                </p>
                {card.officialTitle ? <p className="book-sub">Judul asli: {card.title}</p> : null}
                <p className="book-sub">{meta.join(" · ")}</p>
                {card.status === "published" && card.creditLine ? (
                  <span className="credit earned">
                    <strong>{card.creditLine}</strong>
                  </span>
                ) : card.status === "qa" ? (
                  <span className="credit pending">
                    {card.worker
                      ? `Sudah diterjemahkan oleh ${card.worker}, menunggu pemeriksaan kualitas.`
                      : "Menunggu pemeriksaan kualitas."}
                  </span>
                ) : card.status === "available" ? (
                  <span className="credit pending">Belum diterjemahkan. Namamu bisa tercantum di sini.</span>
                ) : null}
                {(card.status === "claimed" || card.status === "in_progress" || card.status === "qa") ? (
                  <div className="book-meta-line">
                    {card.status === "qa" ? (
                      card.chunkCount ? `Progres: ${card.acceptedChunks}/${card.chunkCount} bagian (${pct}%)` : "Semua bagian selesai"
                    ) : (
                      <>
                        {card.worker ? (
                          <>
                            oleh <strong>{card.worker}</strong>
                          </>
                        ) : (
                          "Sedang diterjemahkan"
                        )}
                        {card.chunkCount ? ` · ${card.acceptedChunks}/${card.chunkCount} bagian (${pct}%)` : ""}
                      </>
                    )}
                    <div className="mini-progress" aria-hidden="true" style={{ marginTop: 4 }}>
                      <span style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                ) : null}
                {card.status === "published" && card.modelLine ? (
                  <p className="book-sub" style={{ marginTop: 2 }}>
                    {card.modelLine}
                  </p>
                ) : null}
              </div>
              <div className="book-side">
                <span className={`badge ${badgeCls}`}>{card.statusLabel}</span>
                <div className="book-actions">
                  {card.status === "published" ? (
                    <>
                      <a className="btn btn-small" href={`/api/download/${card.slug}/epub`} title="Unduh EPUB">
                        EPUB
                      </a>
                      <a className="btn btn-secondary btn-small" href={`/api/download/${card.slug}/pdf`} title="Unduh PDF">
                        PDF
                      </a>
                    </>
                  ) : null}
                  {card.selectable ? (
                    <label className={`cat-check${isChecked ? " checked" : ""}`}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!isChecked && picked.length >= MAX_BOOKS_PER_CLAIM}
                        onChange={() => toggle(card)}
                        aria-label={`Pilih ${displayTitle}`}
                      />
                      <span>{isChecked ? "Dipilih" : "Pilih"}</span>
                    </label>
                  ) : null}
                  <Link className="btn btn-secondary btn-small" href={`/buku/${card.slug}`}>
                    {card.selectable ? "Lihat & klaim" : "Lihat"}
                  </Link>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {hydrated && picked.length > 0 ? (
        <div className="sticky-pick-bar" role="region" aria-label="Ringkasan buku terpilih">
          <div className="container sticky-pick-inner">
            <div>
              <strong>{picked.length} buku dipilih</strong>
              {totalWords > 0 ? ` · ± ${formatNumber(totalWords)} kata` : ""}
              {totalTokens > 0 ? ` · estimasi ± ${formatNumber(totalTokens)} token` : ""}
              {picked.length >= MAX_BOOKS_PER_CLAIM ? ` (maksimal ${MAX_BOOKS_PER_CLAIM} buku per klaim)` : ""}
            </div>
            <div className="sticky-pick-actions">
              <button type="button" className="btn btn-secondary btn-small" onClick={clear}>
                Kosongkan
              </button>
              <Link className="btn" href={claimHref} onClick={() => saveStored([])}>
                Patungan terjemahkan {picked.length > 1 ? `(${picked.length} buku)` : ""} →
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
