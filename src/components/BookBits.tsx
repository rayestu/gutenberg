import Link from "next/link";
import type { WorkCard } from "@/lib/catalogue";
import { BookCover } from "@/components/BookCover";
import { CREDIT_PREFIX } from "@/lib/config";
import { estimateWork, formatNumber, relativeDuration } from "@/lib/format";

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const text = label ?? status;
  const cls = ["available", "claimed", "in_progress", "qa", "published", "needs_review", "unavailable_rights"].includes(status) ? `badge-${status}` : "";
  return <span className={`badge ${cls}`}>{text}</span>;
}

/** Credit line for a card. Credit only appears after the publish gate passes. */
export function CreditLine({ card, showPlaceholder = true }: { card: WorkCard; showPlaceholder?: boolean }) {
  if (card.status === "published" && card.creditLine) {
    return (
      <span className="credit earned">
        <strong>{card.creditLine}</strong>
      </span>
    );
  }
  if (card.status === "qa") {
    return (
      <span className="credit pending">
        {card.worker
          ? `Sudah diterjemahkan oleh ${card.worker} — menunggu pemeriksaan kualitas (QA) & penerbitan.`
          : "Menunggu pemeriksaan kualitas (QA) & penerbitan; kredit diberikan setelah terbit."}
      </span>
    );
  }
  if (!showPlaceholder) return null;
  return <span className="credit pending">{CREDIT_PREFIX}: belum ada — support penerjemahan buku ini</span>;
}

export function ProgressMini({ card }: { card: WorkCard }) {
  if (!(card.status === "claimed" || card.status === "in_progress" || card.status === "qa")) return null;
  const pct = card.progressPct ?? 0;
  const leaseMs = card.leaseExpiresAt ? new Date(card.leaseExpiresAt).getTime() - Date.now() : 0;
  return (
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
          {card.chunkCount ? (
            <>
              {" "}· {card.acceptedChunks}/{card.chunkCount} bagian ({pct}%)
              {leaseMs > 0 ? ` · sisa waktu ± ${relativeDuration(leaseMs)}` : ""}
            </>
          ) : null}
        </>
      )}
      <div className="mini-progress" aria-hidden="true" style={{ marginTop: 4 }}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function BookDownloads({ card, small = true }: { card: WorkCard; small?: boolean }) {
  if (card.status !== "published") return null;
  const cls = `btn btn-small${small ? "" : " btn-big"}`;
  return (
    <>
      <a className={cls} href={`/api/download/${card.slug}/epub`} title="Unduh EPUB (baca di HP, tablet, e-reader)">
        EPUB
      </a>
      <a className={`${cls} btn-secondary`} href={`/api/download/${card.slug}/pdf`} title="Unduh PDF">
        PDF
      </a>
    </>
  );
}

/** Dense catalogue row, Gutenberg-style list entry. */
export function BookRow({ card, showDetailButton = true, extraAction }: { card: WorkCard; showDetailButton?: boolean; extraAction?: React.ReactNode }) {
  const displayTitle = card.officialTitle || card.title;
  const meta: string[] = [card.author];
  if (card.issuedYear) meta.push(String(card.issuedYear));
  if (card.primaryGenreName) meta.push(card.primaryGenreName);
  if (card.wordCount) meta.push(`${formatNumber(card.wordCount)} kata`);
  if (!card.wordCount && card.chunkCount) meta.push(`± ${estimateWork(card.chunkCount).timeLabel}`);
  return (
    <li className="book-row">
      <Link href={`/buku/${card.slug}`} tabIndex={-1} aria-hidden="true" style={{ flex: "none" }}>
        <BookCover id={card.id} title={displayTitle} author={card.author} primaryGenre={card.primaryGenre} size="sm" />
      </Link>
      <div className="book-main">
        <p className="book-title">
          <Link href={`/buku/${card.slug}`}>{displayTitle}</Link>
        </p>
        {card.officialTitle ? <p className="book-sub">Judul asli: {card.title}</p> : null}
        <p className="book-sub">{meta.join(" · ")}</p>
        <CreditLine card={card} />
        <ProgressMini card={card} />
        {card.status === "published" && card.modelLine ? (
          <p className="book-sub" style={{ marginTop: 2 }}>
            {card.modelLine}
          </p>
        ) : null}
      </div>
      <div className="book-side">
        <StatusBadge status={card.status} label={card.statusLabel} />
        <div className="book-actions">
          <BookDownloads card={card} />
          {extraAction}
          {showDetailButton ? (
            <Link className="btn btn-secondary btn-small" href={`/buku/${card.slug}`}>
              {card.selectable ? "Lihat & klaim" : "Lihat"}
            </Link>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function ProgressBar({ value, max, label }: { value: number; max: number; label?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  return (
    <div className="progress-block">
      <div className="progress-head">
        <strong>{label ?? `${value} dari ${max}`}</strong>
        <span>{pct}%</span>
      </div>
      <div className="progress-track" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
        <div className={`progress-fill${pct >= 100 ? " done" : ""}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
