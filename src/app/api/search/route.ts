import { NextRequest, NextResponse } from "next/server";
import { listRandomAvailable, searchCatalogue, type WorkCard } from "@/lib/catalogue";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { CREDIT_PREFIX } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toItem(w: WorkCard) {
  return {
    id: w.id,
    slug: w.slug,
    title: w.title,
    officialTitle: w.officialTitle,
    author: w.author,
    status: w.status,
    statusLabel: w.statusLabel,
    selectable: w.selectable,
    reason: w.selectable
      ? null
      : w.status === "published"
        ? "Sudah terbit."
        : w.status === "claimed" || w.status === "in_progress" || w.status === "qa"
          ? `Sedang diterjemahkan oleh ${w.worker ?? "kontributor lain"}.`
          : "Belum bisa diklaim.",
    worker: w.worker,
    progressPct: w.progressPct,
    creditLine: w.creditLine,
    creditPlaceholder: `${CREDIT_PREFIX}: belum ada — support penerjemahan buku ini`,
    chunkCount: w.chunkCount,
    tokenEstimate: w.tokenEstimate,
    wordCount: w.wordCount,
    genre: w.primaryGenreName,
    coveredBy: w.creditName,
    language: w.language,
  };
}

export async function GET(req: NextRequest) {
  const ip = clientIp(req.headers);
  const limit = rateLimit(`search:ip:${ip}`, 240, 60_000);
  if (!limit.ok) {
    return NextResponse.json({ ok: false, error: "rate_limited", message: "Terlalu banyak pencarian. Tunggu sebentar." }, { status: 429 });
  }
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") || "").slice(0, 80);
  const genre = sp.get("genre") || undefined;
  const perPage = Math.max(1, Math.min(30, Math.floor(Number(sp.get("limit"))) || 12));
  if (sp.get("acak") === "1") {
    const items = await listRandomAvailable(perPage);
    return NextResponse.json({ ok: true, total: items.length, items: items.map(toItem) });
  }
  const res = await searchCatalogue({ q, genre, collection: sp.get("koleksi") || undefined, status: sp.get("status") || "semua", sort: "populer", perPage, page: 1 });
  return NextResponse.json({
    ok: true,
    total: res.total,
    items: res.items.map(toItem),
  });
}
