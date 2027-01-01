import { after, NextRequest } from "next/server";
import { editorEndpoint, auditEndpoint } from "@/lib/ai-review";
import { getClaimInfo, getNextChunk, parseChunkPublicId, submitChunk, getProgress } from "@/lib/pipeline";
import { runQaForWork } from "@/lib/qa";
import { translationInstructions } from "@/lib/prompt";
import { normalizeClaimCode } from "@/lib/hash";
import { heavyWorkElsewhere } from "@/lib/jobs";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SERVER_INFO = { name: "buku-klasik-gratis", version: "0.1.0" };
const DEFAULT_PROTOCOL = "2025-06-18";

const CLAIM_CODE_SCHEMA = {
  type: "object",
  properties: {
    claim_code: {
      type: "string",
      description: "Kode klaim dari situs, format GB-XXXX-XXXX-XXXX. Huruf besar/kecil sama saja.",
    },
  },
  required: ["claim_code"],
  additionalProperties: false,
};

const TOOLS = [
  {
    name: "get_claim",
    description:
      "Ambil metadata klaim dan daftar buku di dalamnya: judul, status, progres chunk, sisa waktu lease, dan langkah berikutnya. Panggil ini dulu bila ragu kondisi klaim. Argumen: {\"claim_code\":\"GB-XXXX-XXXX-XXXX\"}.",
    inputSchema: CLAIM_CODE_SCHEMA,
  },
  {
    name: "get_next_chunk",
    description:
      "Ambil SATU potongan teks sumber berikutnya yang belum diterjemahkan untuk klaim ini. Hasil berisi chunk_id, daftar paragraf {\"id\":\"p0001\",\"text\":\"...\"}, glosarium nama/istilah dengan padanan tetap, konteks paragraf sebelumnya, dan instructions (aturan terjemahan wajib). Terjemahkan SEMUA paragraf lalu panggil submit_chunk dengan chunk_id yang sama. Kalau hasil berstatus \"preparing\", teks buku masih disiapkan: tunggu 15 detik lalu panggil lagi sendiri, tanpa bertanya kepada pengguna. Ulangi sampai hasil berstatus \"done\" (atau error claim_expired). Bila submit_chunk mengembalikan ok:false, perbaiki error lalu kirim ulang chunk yang sama. Argumen: {\"claim_code\":\"GB-XXXX-XXXX-XXXX\"}.",
    inputSchema: CLAIM_CODE_SCHEMA,
  },
  {
    name: "submit_chunk",
    description:
      "Kirim terjemahan Bahasa Indonesia untuk satu chunk dari get_next_chunk. Argumen: claim_code, chunk_id (persis seperti hasil get_next_chunk), paragraphs (array objek {\"id\":\"p0001\",\"text\":\"terjemahan\"} — satu objek per paragraf sumber, id sama, urutan sama, tanpa merge/split/skip), dan client_info {\"model\":\"nama model yang kamu jalankan\",\"provider\":\"Anthropic|OpenAI|Google|...\",\"client\":\"nama klien\"} — model WAJIB diisi apa adanya karena dicatat di edisi. Server memvalidasi struktur, glosarium, angka, panjang, dan bahasa; hasil ok:false berisi errors yang harus diperbaiki lalu kirim ulang chunk yang sama. Kirim ulang teks identik bersifat idempoten (no-op sukses). Chunk yang sudah diterima tidak bisa ditimpa dengan teks berbeda. Setiap chunk diterima memperpanjang lease 12 jam (maksimum 7 hari sejak klaim).",
    inputSchema: {
      type: "object",
      properties: {
        claim_code: { type: "string", description: "Kode klaim GB-XXXX-XXXX-XXXX." },
        chunk_id: { type: "string", description: "chunk_id dari get_next_chunk, contoh w1788-c000." },
        paragraphs: {
          type: "array",
          description: "Terjemahan per paragraf: id dan urutan sama dengan sumber.",
          items: {
            type: "object",
            properties: {
              id: { type: "string", description: "ID paragraf sumber, contoh p0001." },
              text: { type: "string", description: "Teks terjemahan Bahasa Indonesia." },
            },
            required: ["id", "text"],
            additionalProperties: false,
          },
        },
        client_info: {
          type: "object",
          description: "Identitas model/klien yang dipakai. model wajib diisi jujur.",
          properties: {
            model: { type: "string", description: "Nama model yang menerjemahkan, contoh \"Claude Sonnet 4.5\"." },
            provider: { type: "string", description: "Penyedia model, contoh Anthropic, OpenAI, Google." },
            client: { type: "string", description: "Nama klien/aplikasi, contoh Claude, Claude Code, Codex CLI." },
            version: { type: "string", description: "Versi klien bila ada." },
          },
          additionalProperties: true,
        },
      },
      required: ["claim_code", "chunk_id", "paragraphs", "client_info"],
      additionalProperties: false,
    },
  },
  {
    name: "get_progress",
    description:
      "Lihat progres klaim: jumlah chunk selesai/total per buku, sisa waktu lease, status klaim, dan langkah berikutnya. Tidak mengubah apa pun. Argumen: {\"claim_code\":\"GB-XXXX-XXXX-XXXX\"}.",
    inputSchema: CLAIM_CODE_SCHEMA,
  },
];

function jsonRpcResult(id: unknown, result: unknown) {
  return Response.json({ jsonrpc: "2.0", id, result }, { status: 200 });
}

function jsonRpcError(id: unknown, code: number, message: string, data?: unknown) {
  return Response.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } }, { status: 200 });
}

function claimFrom(args: any): string {
  return normalizeClaimCode(typeof args?.claim_code === "string" ? args.claim_code : "");
}

async function callTool(name: string, args: any): Promise<{ payload: Record<string, unknown>; isError: boolean }> {
  if (name === "get_claim") {
    const res = await getClaimInfo(claimFrom(args));
    return { payload: res, isError: !res.ok };
  }
  if (name === "get_next_chunk") {
    const res = await getNextChunk(claimFrom(args));
    return { payload: res, isError: !res.ok };
  }
  if (name === "submit_chunk") {
    if (typeof args?.chunk_id !== "string" || !Array.isArray(args?.paragraphs)) {
      const payload = {
        ok: false,
        error: "invalid_arguments",
        message: "submit_chunk membutuhkan claim_code, chunk_id (string), dan paragraphs (array {id,text}).",
        next_step: "Panggil get_next_chunk untuk mendapatkan chunk_id dan paragraf sumber, lalu kirim ulang.",
      };
      return { payload, isError: true };
    }
    const res = await submitChunk({
      code: claimFrom(args),
      chunkId: args.chunk_id,
      paragraphs: args.paragraphs,
      clientInfo: args.client_info,
    });
    // The last chunk finishes a book: answer the contributor now, then let the
    // AI reviewers read the whole book. `bun run qa` picks up anything missed.
    // With HEAVY_WORK=github the job runner does it.
    if (!heavyWorkElsewhere() && res.ok && !res.duplicate && res.book_status === "completed" && (editorEndpoint() || auditEndpoint())) {
      const workId = parseChunkPublicId(args.chunk_id)!.workId;
      after(() => runQaForWork(workId).catch((err) => console.error(`[qa] buku ${workId}:`, err instanceof Error ? err.message : err)));
    }
    return { payload: res, isError: !res.ok };
  }
  if (name === "get_progress") {
    const res = await getProgress(claimFrom(args));
    return { payload: res, isError: !res.ok };
  }
  return {
    payload: {
      ok: false,
      error: "unknown_tool",
      message: `Tool "${name}" tidak dikenal. Gunakan get_claim, get_next_chunk, submit_chunk, atau get_progress.`,
    },
    isError: true,
  };
}

export async function POST(req: NextRequest) {
  const ip = clientIp(req.headers);
  const ipLimit = rateLimit(`mcp:ip:${ip}`, 300, 60_000);
  if (!ipLimit.ok) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32029, message: "Terlalu banyak permintaan dari alamat ini. Coba lagi sebentar." } },
      { status: 429, headers: { "retry-after": String(Math.ceil(ipLimit.retryAfterMs / 1000)) } },
    );
  }

  let body: any;
  try {
    const raw = await req.text();
    body = JSON.parse(raw);
  } catch {
    return jsonRpcError(null, -32700, "Parse error: body bukan JSON yang valid.");
  }

  // Support JSON-RPC batches (array) as well as single messages.
  if (Array.isArray(body)) {
    if (body.length > 20) return jsonRpcError(null, -32600, "Invalid Request: maksimal 20 pesan per batch.");
    const responses: unknown[] = [];
    for (const item of body) {
      const r = await handleMessage(item, req);
      if (r !== null) responses.push(await r.json());
    }
    if (responses.length === 0) return new Response(null, { status: 202 });
    return Response.json(responses);
  }
  const res = await handleMessage(body, req);
  if (res === null) return new Response(null, { status: 202 });
  return res;
}

async function handleMessage(msg: any, req: NextRequest): Promise<Response | null> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return jsonRpcError(msg?.id, -32600, "Invalid Request: objek JSON-RPC 2.0 diharapkan.");
  }
  const method = msg.method;
  const isNotification = msg.id === undefined || msg.id === null;

  // Notifications never get a JSON-RPC response body.
  if (typeof method === "string" && method.startsWith("notifications/")) {
    return null;
  }

  if (method === "initialize") {
    const protocolVersion = typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : DEFAULT_PROTOCOL;
    return jsonRpcResult(msg.id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER_INFO,
      instructions: translationInstructions(),
    });
  }

  if (method === "ping") {
    return isNotification ? null : jsonRpcResult(msg.id, {});
  }

  if (method === "tools/list") {
    return jsonRpcResult(msg.id, { tools: TOOLS });
  }

  if (method === "resources/list") return jsonRpcResult(msg.id, { resources: [] });
  if (method === "prompts/list") return jsonRpcResult(msg.id, { prompts: [] });

  if (method === "tools/call") {
    const name = msg.params?.name;
    const args = msg.params?.arguments ?? {};
    if (typeof name !== "string") return jsonRpcError(msg.id, -32602, "Invalid params: nama tool wajib diisi.");

    // Per-claim rate limit (claim code is a capability token; never log it raw).
    const claimCode = claimFrom(args);
    if (claimCode) {
      const claimLimit = rateLimit(`mcp:claim:${claimCode}`, 180, 60_000);
      if (!claimLimit.ok) {
        const payload = {
          ok: false,
          error: "rate_limited",
          message: "Terlalu banyak panggilan untuk klaim ini dalam satu menit. Tunggu sebentar lalu coba lagi.",
          next_step: "Tunggu sekitar 30 detik lalu ulangi panggilan yang sama.",
        };
        return jsonRpcResult(msg.id, {
          content: [{ type: "text", text: JSON.stringify(payload) }],
          structuredContent: payload,
          isError: true,
        });
      }
    }

    try {
      const { payload, isError } = await callTool(name, args);
      return jsonRpcResult(msg.id, {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        structuredContent: payload,
        isError,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[mcp] tools/call ${name} failed:`, message);
      const payload = {
        ok: false,
        error: "server_error",
        message: `Terjadi kesalahan server saat menjalankan ${name}: ${message}`,
        next_step: "Coba lagi panggilan yang sama. Bila berulang, laporkan ke pengelola proyek.",
      };
      return jsonRpcResult(msg.id, {
        content: [{ type: "text", text: JSON.stringify(payload) }],
        structuredContent: payload,
        isError: true,
      });
    }
  }

  if (isNotification) return null;
  return jsonRpcError(msg.id, -32601, `Method not found: ${String(method)}`);
}

export async function GET(req: NextRequest) {
  // Streamable HTTP allows GET for a server-initiated SSE stream. This server
  // is stateless and sends no unsolicited messages, so describe itself instead.
  return Response.json({
    name: SERVER_INFO.name,
    version: SERVER_INFO.version,
    transport: "Streamable HTTP (stateless JSON-RPC 2.0). Send POST requests to this URL.",
    protocolVersion: DEFAULT_PROTOCOL,
    instructions: translationInstructions(),
    tools: TOOLS.map((t) => t.name),
  });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST, GET" } });
}
