import { existsSync, readFileSync } from "node:fs";
import { Pool, type PoolClient, type PoolConfig, type QueryResultRow } from "pg";
import { workerContext } from "./cloudflare";

export const DEFAULT_DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:5432/postgres";

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

/**
 * Connection settings for local Postgres/PGlite and for hosted Postgres such as
 * Supabase. Remote connections are always encrypted and the certificate is
 * checked. Supabase signs with its own CA: point DATABASE_SSL_CA at the file
 * from its dashboard (or paste the PEM text). `sslmode` in the URL is ignored
 * except `disable`, because pg would let it override the CA.
 *
 * Queries are unnamed and transactions stay on one client, so both the session
 * pooler (5432) and the transaction pooler (6543) work.
 */
export function connectionConfig(env: Record<string, string | undefined> = process.env): PoolConfig {
  const url = new URL(env.DATABASE_URL || DEFAULT_DATABASE_URL);
  const mode = url.searchParams.get("sslmode");
  for (const p of ["sslmode", "sslrootcert", "ssl", "uselibpqcompat"]) url.searchParams.delete(p);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]" || !url.hostname.includes(".");
  const base = { connectionString: url.toString() };
  if (mode === "disable" || (local && !env.DATABASE_SSL_CA)) return base;
  if (!env.DATABASE_SSL_CA) return { ...base, ssl: { rejectUnauthorized: true } };
  // .env files hold one line per value, so accept a literal \n inside a pasted PEM.
  const pem = env.DATABASE_SSL_CA.includes("BEGIN CERTIFICATE");
  if (!pem && !existsSync(env.DATABASE_SSL_CA)) throw new Error(`DATABASE_SSL_CA: berkas ${env.DATABASE_SSL_CA} tidak ditemukan.`);
  const ca = pem ? env.DATABASE_SSL_CA.replace(/\\n/g, "\n") : readFileSync(env.DATABASE_SSL_CA, "utf8");
  return { ...base, ssl: { ca, rejectUnauthorized: true } };
}

// Workers may not share a socket between requests, so each request gets its own
// small pool. Hyperdrive keeps the real connections to the database open.
const workerPools = new WeakMap<object, Pool>();

export function getPool(): Pool {
  const worker = workerContext();
  if (worker) {
    let pool = workerPools.get(worker.ctx);
    if (!pool) {
      if (!worker.env.HYPERDRIVE) throw new Error("Binding HYPERDRIVE belum diatur di wrangler.jsonc.");
      pool = new Pool({ connectionString: worker.env.HYPERDRIVE.connectionString, max: 4, connectionTimeoutMillis: 20_000 });
      pool.on("error", (err) => console.error("[db] koneksi terputus:", err.message));
      workerPools.set(worker.ctx, pool);
    }
    return pool;
  }
  if (!globalThis.__pgPool) {
    globalThis.__pgPool = new Pool({
      ...connectionConfig(),
      max: Number(process.env.PG_POOL_MAX || 5),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 20_000,
    });
    // A pooler may drop idle connections; without a listener that would crash the server.
    globalThis.__pgPool.on("error", (err) => console.error("[db] koneksi menganggur terputus:", err.message));
  }
  return globalThis.__pgPool;
}

export async function q<T extends QueryResultRow = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const res = await getPool().query<T>(sql, params as any[]);
  return res.rows;
}

export async function one<T extends QueryResultRow = any>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(sql, params);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    try {
      await client.query("rollback");
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (globalThis.__pgPool) {
    await globalThis.__pgPool.end();
    globalThis.__pgPool = undefined;
  }
}
