import { NextRequest } from "next/server";
import { getWorkCardBySlug } from "@/lib/catalogue";
import { getPublication, openPublicationFile } from "@/lib/build";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string; format: string }> }) {
  const { slug, format } = await ctx.params;
  if (format !== "epub" && format !== "pdf") {
    return new Response("Format tidak dikenal. Gunakan epub atau pdf.", { status: 404 });
  }
  const card = await getWorkCardBySlug(slug);
  if (!card || card.status !== "published" || card.rightsStatus !== "eligible") {
    return new Response("Buku belum terbit.", { status: 404 });
  }
  const pub = await getPublication(card.id);
  if (!pub) return new Response("Berkas belum tersedia.", { status: 404 });

  let data: Awaited<ReturnType<typeof openPublicationFile>>;
  try {
    data = await openPublicationFile(pub, format);
  } catch (err) {
    console.error("[unduh]", err instanceof Error ? err.message : err);
    return new Response("Berkas sedang tidak bisa diambil. Coba lagi beberapa menit lagi.", { status: 503, headers: { "retry-after": "60" } });
  }
  const filename = format === "epub" ? pub.epub_filename : pub.pdf_filename;
  const type = format === "epub" ? "application/epub+zip" : "application/pdf";
  const download = req.nextUrl.searchParams.get("unduh") === "1";
  return new Response(data, {
    status: 200,
    headers: {
      "content-type": type,
      "content-length": String(format === "epub" ? pub.epub_bytes : pub.pdf_bytes),
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${filename.replace(/"/g, "")}"`,
      "cache-control": "public, max-age=300",
      "x-build-hash": pub.build_hash,
    },
  });
}
