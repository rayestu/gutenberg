import { NextRequest, NextResponse } from "next/server";
import { createClaim, type ClaimMode } from "@/lib/claims";
import { getOrCreateContributor, validateSupporterName } from "@/lib/auth";
import { clientIp, sharedRateLimit } from "@/lib/ratelimit";
import { heavyWorkElsewhere, queuePrepare } from "@/lib/jobs";
import { claimPrompt } from "@/lib/prompt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODES: ClaimMode[] = ["single", "multi"];

export async function POST(req: NextRequest) {
  const ip = clientIp(req.headers);
  // Anonymous claiming: cap claims per IP per day to keep abuse cheap.
  const allowed = await sharedRateLimit(`claims:ip:${ip}:24h`, Number(process.env.CLAIM_IP_DAILY_LIMIT || 30), 24 * 60 * 60 * 1000);
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: "rate_limited", message: "Batas klaim dari jaringan ini dalam 24 jam tercapai. Coba lagi besok." },
      { status: 429 },
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_body", message: "Body harus JSON." }, { status: 400 });
  }

  const mode = body?.mode as ClaimMode;
  if (!MODES.includes(mode)) {
    return NextResponse.json({ ok: false, error: "invalid_mode", message: "Mode klaim tidak dikenal." }, { status: 400 });
  }
  if (body?.acceptLicence !== true) {
    return NextResponse.json(
      { ok: false, error: "licence_not_accepted", message: "Centang persetujuan lisensi CC BY 4.0 sebelum mengklaim buku." },
      { status: 400 },
    );
  }
  const nameCheck = validateSupporterName(String(body?.supporterName ?? ""));
  if (!nameCheck.ok) {
    return NextResponse.json({ ok: false, error: "invalid_name", message: nameCheck.error }, { status: 400 });
  }
  const route = body?.route === "github" ? "github" : "mcp";
  const workIds = Array.isArray(body?.workIds) ? body.workIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0) : [];

  try {
    const contributor = await getOrCreateContributor(nameCheck.name);
    const res = await createClaim({
      userId: contributor.id,
      mode,
      workIds,
      route,
      acceptLicence: true,
    });
    if (res.ok) {
      // Start on the texts now, so they are usually ready when the assistant asks.
      if (heavyWorkElsewhere()) await queuePrepare(workIds);
      const prompt = claimPrompt({
        claimCode: res.code,
        bookTitles: res.books.map((b) => b.title),
        supporterName: contributor.display_name,
        route,
      });
      return NextResponse.json({ ...res, supporterName: contributor.display_name, prompt }, { status: 201 });
    }
    const status = res.error === "claimed" ? 409 : res.error === "rate_limited" || res.error === "too_many_active_claims" ? 429 : 400;
    return NextResponse.json(res, { status });
  } catch (err) {
    console.error("[claims] create failed:", err);
    return NextResponse.json(
      { ok: false, error: "server_error", message: "Terjadi kesalahan server saat membuat klaim. Coba lagi sebentar." },
      { status: 500 },
    );
  }
}
