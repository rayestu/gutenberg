import { NextRequest } from "next/server";
import { getWorkCardBySlug } from "@/lib/catalogue";
import { getPublication, toBuffer } from "@/lib/build";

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

  const data = format === "epub" ? toBuffer(pub.epub) : toBuffer(pub.pdf);
  const filename = format === "epub" ? pub.epub_filename : pub.pdf_filename;
  const type = format === "epub" ? "application/epub+zip" : "application/pdf";
  const download = req.nextUrl.searchParams.get("unduh") === "1";
  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "content-type": type,
      "content-length": String(data.length),
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${filename.replace(/"/g, "")}"`,
      "cache-control": "public, max-age=300",
      "x-build-hash": pub.build_hash,
    },
  });
}
