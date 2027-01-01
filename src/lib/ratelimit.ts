// Two limiters. rateLimit() counts in memory: cheap, per server process (on
// Workers: per isolate), used to soften bursts of reads. sharedRateLimit()
// counts in the database and holds across all instances, used where the limit
// is a real safeguard: admin logins and new claims.
import { one, q } from "./db";
import { sha256Hex } from "./hash";

export async function sharedRateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  // Hashed, so no raw IP addresses are stored.
  const row = await one<{ hits: number }>(
    `insert into rate_limits as r (key, hits, reset_at) values ($1, 1, now() + $2 * interval '1 millisecond')
     on conflict (key) do update set
       hits = case when r.reset_at < now() then 1 else r.hits + 1 end,
       reset_at = case when r.reset_at < now() then excluded.reset_at else r.reset_at end
     returning hits`,
    [sha256Hex(key), windowMs],
  );
  if (row!.hits === 1) await q(`delete from rate_limits where reset_at < now()`);
  return row!.hits <= limit;
}

type Bucket = { hits: number[] };

declare global {
  // eslint-disable-next-line no-var
  var __rateBuckets: Map<string, Bucket> | undefined;
}

function buckets(): Map<string, Bucket> {
  if (!globalThis.__rateBuckets) globalThis.__rateBuckets = new Map();
  return globalThis.__rateBuckets;
}

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; remaining: number; retryAfterMs: number } {
  const now = Date.now();
  const map = buckets();
  const bucket = map.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);
  if (bucket.hits.length >= limit) {
    map.set(key, bucket);
    const retryAfterMs = Math.max(0, windowMs - (now - bucket.hits[0]));
    return { ok: false, remaining: 0, retryAfterMs };
  }
  bucket.hits.push(now);
  map.set(key, bucket);
  if (map.size > 5000) {
    // Opportunistic cleanup of stale buckets.
    for (const [k, b] of map) {
      if (!b.hits.length || now - b.hits[b.hits.length - 1] > windowMs) map.delete(k);
    }
  }
  return { ok: true, remaining: limit - bucket.hits.length, retryAfterMs: 0 };
}

export function clientIp(h: Headers): string {
  // On Workers, Cloudflare sets this one itself and callers cannot fake it.
  return h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "local";
}
