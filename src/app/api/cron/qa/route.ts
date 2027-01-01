import { auditEndpoint, editorEndpoint } from "@/lib/ai-review";
import { takeBookForQa } from "@/lib/qa-queue";
import { runQaForWork } from "@/lib/qa";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Called only by the scheduled handler in cloudflare/worker.ts, inside the same
// Worker. It leaves a one-time token in memory; nobody outside can know it.
export async function POST(req: Request) {
  const g = globalThis as { __cronToken?: string };
  if (!g.__cronToken || req.headers.get("x-cron-token") !== g.__cronToken) return new Response("Tidak ditemukan.", { status: 404 });
  g.__cronToken = undefined;
  if (!editorEndpoint() && !auditEndpoint()) return Response.json({ ok: true, work: null });
  const work = await takeBookForQa();
  if (work === null) return Response.json({ ok: true, work: null });
  const res = await runQaForWork(work);
  return Response.json({ ok: true, work, status: res.status, model: res.model });
}
