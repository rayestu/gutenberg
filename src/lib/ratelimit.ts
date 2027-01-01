// Tiny in-memory sliding-window rate limiter. Good enough for a single Node
// process / local development; swap for Redis or the database when running
// multiple instances in production.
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

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local";
}
