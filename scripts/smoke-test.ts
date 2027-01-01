// Smoke test for the parts that exist so far: catalogue DB + MCP endpoint +
// claim -> get_next_chunk -> validation rejection -> revoke, all cleaned up.
// Usage: bun scripts/smoke-test.ts   (with `bun run db:up` and `bun run dev` running)
import "./load-env";
import { q, one, closePool } from "../src/lib/db";
import { createClaim, revokeClaim } from "../src/lib/claims";
import { CURATED } from "../src/lib/curation";

const BASE = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
let failures = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  if (!cond) failures++;
}

async function rpc(method: string, params?: unknown, id = 1) {
  const res = await fetch(`${BASE}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) }),
  });
  return { status: res.status, body: (await res.json()) as any };
}

// --- 1. Catalogue -----------------------------------------------------------
const stats = await one<{ works: number; eligible: number; needs_review: number; curated: number; chunked: number }>(`
  select (select count(*)::int from works) as works,
         (select count(*)::int from works where rights_status = 'eligible') as eligible,
         (select count(*)::int from works where rights_status = 'needs_review') as needs_review,
         (select count(*)::int from works where curated) as curated,
         (select count(*)::int from works where chunk_count > 0) as chunked
`);
console.log("[db]", stats);
check("katalog terisi (>50k karya)", (stats?.works ?? 0) > 50000, stats?.works);
check("ada karya eligible", (stats?.eligible ?? 0) > 30000, stats?.eligible);
check("daftar kurasi lengkap", stats?.curated === CURATED.length, stats?.curated);

// --- 2. MCP handshake -------------------------------------------------------
const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke-test", version: "0.1" } });
check("MCP initialize", init.status === 200 && init.body?.result?.serverInfo?.name === "buku-klasik-gratis");
check("MCP instructions terisi", typeof init.body?.result?.instructions === "string" && init.body.result.instructions.includes("WORKFLOW"));
const list = await rpc("tools/list", undefined, 2);
const names = (list.body?.result?.tools ?? []).map((t: any) => t.name);
check("MCP tools/list lengkap", ["get_claim", "get_next_chunk", "submit_chunk", "get_progress"].every((n) => names.includes(n)), names);
const bad = await rpc("tools/call", { name: "get_claim", arguments: { claim_code: "GB-AAAA-BBBB-CCCC" } }, 3);
check("kode klaim palsu ditolak dengan error terstruktur", bad.body?.result?.isError === true && bad.body?.result?.structuredContent?.error === "invalid_code");

// --- 3. Claim + get_next_chunk + validation ---------------------------------
const u = await one<{ id: number }>(
  `insert into users(email, display_name) values ('smoke@contoh.id', 'Penguji Asap') on conflict (email) do update set display_name = 'Penguji Asap' returning id`,
);
const w = await one<{ id: number; status: string; chunk_count: number }>(
  `select id, status, chunk_count from works where slug like 'the-yellow-wallpaper%' and rights_status = 'eligible' limit 1`,
);
if (!w) {
  console.log("SKIP  buku demo (The Yellow Wallpaper) tidak ditemukan");
} else if (w.status !== "available") {
  console.log(`SKIP  buku demo sedang berstatus "${w.status}" (jalankan ulang saat tersedia)`);
} else {
  const claim = await createClaim({ userId: u!.id, mode: "single", workIds: [w.id], acceptLicence: true, route: "mcp" });
  check("klaim dibuat", claim.ok === true, claim.ok ? claim.code : claim);
  if (claim.ok) {
    try {
      const dup = await createClaim({ userId: u!.id, mode: "single", workIds: [w.id], acceptLicence: true, route: "mcp" });
      check("klaim kedua untuk buku yang sama ditolak (race)", dup.ok === false && dup.error === "claimed");

      const next = await rpc("tools/call", { name: "get_next_chunk", arguments: { claim_code: claim.code } }, 4);
      const chunk = next.body?.result?.structuredContent;
      check("get_next_chunk mengembalikan chunk", chunk?.ok === true && /^w\d+-c\d{3}$/.test(chunk?.chunk_id ?? ""), chunk?.chunk_id);
      check("chunk berisi paragraf ber-ID", Array.isArray(chunk?.paragraphs) && chunk.paragraphs[0]?.id === "p0001", chunk?.paragraphs?.length);

      const submit = await rpc(
        "tools/call",
        {
          name: "submit_chunk",
          arguments: {
            claim_code: claim.code,
            chunk_id: chunk.chunk_id,
            paragraphs: [{ id: "p0001", text: "Ini hanya paragraf kosong dari smoke test." }],
            client_info: { model: "smoke-test-model", provider: "local", client: "smoke-test" },
          },
        },
        5,
      );
      const sv = submit.body?.result?.structuredContent;
      check("submit_chunk tidak valid ditolak dengan error terstruktur", submit.body?.result?.isError === true && sv?.error === "validation_failed" && sv?.errors?.length > 0, sv?.errors?.slice(0, 3));

      const prog = await rpc("tools/call", { name: "get_progress", arguments: { claim_code: claim.code } }, 6);
      check("get_progress melaporkan 0 selesai", prog.body?.result?.structuredContent?.books?.[0]?.progress?.done === 0);
    } finally {
      await revokeClaim(claim.claimId);
      check("klaim dicabut dan buku kembali tersedia", (await one<{ status: string }>(`select status from works where id = $1`, [w.id]))?.status === "available");
    }
  }
}
await q(`delete from users where email = 'smoke@contoh.id' and not exists (select 1 from claims where user_id = users.id)`);
await closePool();
console.log(failures === 0 ? "\nSemua pemeriksaan lulus." : `\n${failures} pemeriksaan gagal.`);
process.exit(failures === 0 ? 0 : 1);
