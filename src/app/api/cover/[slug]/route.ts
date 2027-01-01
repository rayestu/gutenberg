import { NextRequest } from "next/server";
import { getWorkCardBySlug } from "@/lib/catalogue";
import { renderCoverSvg } from "@/lib/cover";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const card = await getWorkCardBySlug(slug);
  if (!card) return new Response("Buku tidak ditemukan.", { status: 404 });

  const displayTitle = card.officialTitle || card.title;
  const svg = renderCoverSvg({
    title: displayTitle,
    author: card.author,
    primaryGenre: card.primaryGenre,
    width: 600,
    height: 900,
  });

  return new Response(svg, {
    status: 200,
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
