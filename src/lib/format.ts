export function formatNumber(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "-";
  return new Intl.NumberFormat("id-ID").format(n);
}

export function formatDateId(v: string | Date | null | undefined): string {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" }).format(d);
}

export function formatDateTimeId(v: string | Date | null | undefined): string {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
}

export function relativeDuration(ms: number): string {
  if (ms <= 0) return "habis";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} menit`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    const rem = minutes % 60;
    return rem ? `${hours} jam ${rem} menit` : `${hours} jam`;
  }
  return `${Math.floor(hours / 24)} hari`;
}

/** Rough human estimate for translating a work: chunk count plus review time. */
export function estimateWork(chunks: number | null | undefined): { chunks: number; tokensLabel: string; timeLabel: string } {
  const c = Math.max(1, chunks ?? 1);
  const minutes = c * 8 + 5;
  const hours = minutes / 60;
  const timeLabel = hours < 1 ? `± ${Math.round(minutes)} menit` : `± ${hours < 10 ? hours.toFixed(1).replace(".", ",") : Math.round(hours)} jam`;
  return { chunks: c, tokensLabel: `± ${formatNumber(c * 4500)} token`, timeLabel };
}

export function epubSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Year a book was first published; an explicit label wins, negative years are BCE ("SM"). */
export function yearLabel(year: number | null | undefined, label?: string | null): string | null {
  if (label) return label;
  if (year == null) return null;
  return year < 0 ? `${-year} SM` : String(year);
}
