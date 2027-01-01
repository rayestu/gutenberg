// The pieces of the Cloudflare Workers runtime this app uses. Everywhere else
// (next dev, next start, Bun scripts, tests) workerContext() is null.
import { getCloudflareContext } from "@opennextjs/cloudflare";

export interface WorkerEnv {
  /** Pooled Postgres connection. Query caching must be off: claims need fresh reads. */
  HYPERDRIVE?: { connectionString: string };
  /** Private bucket with the published EPUB/PDF files. */
  BOOKS?: {
    put(key: string, value: Uint8Array, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
    get(key: string): Promise<{ body: ReadableStream<Uint8Array> } | null>;
    delete(key: string): Promise<void>;
  };
}

export function workerContext(): { env: WorkerEnv; ctx: object } | null {
  if (globalThis.navigator?.userAgent !== "Cloudflare-Workers") return null;
  const { env, ctx } = getCloudflareContext();
  return { env: env as WorkerEnv, ctx };
}
