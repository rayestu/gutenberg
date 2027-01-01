// Published EPUB/PDF files. They live in a private Cloudflare R2 bucket: through
// the BOOKS binding on Workers, or the R2_* variables elsewhere. Without either
// they stay in the database (local default).
// Readers always download through /api/download, never from the bucket itself.
import { AwsClient } from "aws4fetch";
import { workerContext } from "./cloudflare";

const REQUIRED = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"] as const;

/** True when files go to R2. Half a configuration is an error, not a silent fallback. */
export function r2Enabled(): boolean {
  if (workerContext()?.env.BOOKS) return true;
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length === REQUIRED.length) return false;
  if (missing.length) throw new Error(`Konfigurasi R2 belum lengkap: ${missing.join(", ")} kosong.`);
  return true;
}

async function request(method: "GET" | "PUT" | "DELETE", key: string, body?: Buffer, contentType?: string): Promise<Response> {
  if (!r2Enabled()) throw new Error("Berkas ini tersimpan di R2, tetapi variabel R2_* kosong.");
  const client = new AwsClient({
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    service: "s3",
    region: "auto",
    retries: 2,
  });
  const base = (process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`).replace(/\/+$/, "");
  const url = `${base}/${process.env.R2_BUCKET}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const res = await client.fetch(url, {
    method,
    ...(body ? { body: new Uint8Array(body), headers: { "content-type": contentType ?? "application/octet-stream" } } : {}),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok && !(method === "DELETE" && res.status === 404)) {
    await res.body?.cancel();
    throw new Error(`R2 membalas HTTP ${res.status} untuk ${method} ${key}.`);
  }
  return res;
}

export async function putFile(key: string, body: Buffer, contentType: string): Promise<void> {
  const books = workerContext()?.env.BOOKS;
  if (books) {
    await books.put(key, new Uint8Array(body), { httpMetadata: { contentType } });
    return;
  }
  await (await request("PUT", key, body, contentType)).body?.cancel();
}

export async function getFile(key: string): Promise<ReadableStream<Uint8Array>> {
  const books = workerContext()?.env.BOOKS;
  if (books) {
    const obj = await books.get(key);
    if (!obj) throw new Error(`${key} tidak ada di R2.`);
    return obj.body;
  }
  const res = await request("GET", key);
  if (!res.body) throw new Error(`R2 membalas berkas kosong untuk ${key}.`);
  return res.body;
}

/** Delete files and return the keys that could not be deleted. Never throws. */
export async function deleteFiles(keys: Array<string | null | undefined>): Promise<string[]> {
  const left: string[] = [];
  for (const key of keys) {
    if (!key) continue;
    try {
      const books = workerContext()?.env.BOOKS;
      if (books) await books.delete(key);
      else await (await request("DELETE", key)).body?.cancel();
    } catch (err) {
      console.error("[r2] gagal menghapus:", err instanceof Error ? err.message : err);
      left.push(key);
    }
  }
  return left;
}
