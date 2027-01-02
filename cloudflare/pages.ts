// Saved copies of public pages. Rendering a page costs about as much CPU as the
// Workers free plan allows per request (10 ms); handing out a saved copy costs
// next to nothing. Nothing on these pages depends on who is looking.

const FRESH_MS = 5 * 60_000;
/** Older than this, a copy is not shown even once: after a quiet night the first visitor gets a new page. */
const TOO_OLD_MS = 30 * 60_000;
/** Written after every admin action. Copies made before it no longer count. */
const STAMP_KEY = "halaman/cap";
/** How long one Worker instance trusts the stamp it last read. */
const STAMP_MS = 10_000;
let stamp = { value: "0", readAt: 0 };

/** Busiest pages: kept in R2, shared by every location, also on workers.dev. */
const KEPT = new Map([
  ["/", "beranda"],
  ["/katalog", "katalog"],
  ["/patungan", "patungan"],
  ["/faq", "faq"],
]);
/** The rest: kept in Cloudflare's cache near the reader (custom domains only). */
const CACHED = /^\/(katalog|buku\/[^/]+|api\/cover\/[^/]+)$/;

/** First path segments the app answers. Everything else is "not found". */
const ROUTES = new Set(["", "admin", "api", "buku", "faq", "katalog", "patungan", "_next", "robots.txt"]);

interface SavedObject {
  body: ReadableStream;
  uploaded: Date;
  customMetadata?: Record<string, string>;
}
export interface PagesEnv {
  BOOKS?: {
    get(key: string): Promise<SavedObject | null>;
    head(key: string): Promise<{ uploaded: Date } | null>;
    put(key: string, value: ArrayBuffer | string, opts?: { customMetadata: Record<string, string> }): Promise<unknown>;
  };
  CF_VERSION?: { id: string };
  APP_URL?: string;
}
export interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}
/** Pages on the old workers.dev address live on our own domain now. The API keeps answering on both,
 *  so assistants and claim scripts that were set up before the move go on working.
 *  Plain http on our domain goes to https. */
export function movedPage(req: Request, appUrl: string | undefined): Response | null {
  const url = new URL(req.url);
  if (!appUrl) return null;
  const app = new URL(appUrl);
  const old = url.hostname.endsWith(".workers.dev") && url.hostname !== app.hostname;
  const insecure = url.hostname === app.hostname && app.protocol === "https:" && url.protocol === "http:";
  if (!old && !insecure) return null;
  if ((req.method !== "GET" && req.method !== "HEAD") || /^\/(api|_next)\//.test(url.pathname)) return null;
  return Response.redirect(app.origin + url.pathname + url.search, 301);
}

type Render = (req: Request) => Promise<Response>;

function reply(body: BodyInit | null, type: string, state: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": type, "cache-control": "public, max-age=0, must-revalidate", "x-salinan": state } });
}

/** Make every saved copy outdated, so a published or withdrawn book shows right away. */
export async function dropSavedPages(env: PagesEnv): Promise<void> {
  await env.BOOKS?.put(STAMP_KEY, "1");
  stamp = { value: "0", readAt: 0 };
}

async function currentStamp(env: PagesEnv): Promise<string> {
  if (env.BOOKS && Date.now() - stamp.readAt > STAMP_MS) {
    const o = await env.BOOKS.head(STAMP_KEY).catch(() => undefined);
    // If R2 does not answer, keep using the last known stamp.
    stamp = { value: o === undefined ? stamp.value : String(o?.uploaded.getTime() ?? 0), readAt: Date.now() };
  }
  return stamp.value;
}

export async function servePage(req: Request, env: PagesEnv, ctx: Ctx, render: Render): Promise<Response | null> {
  const url = new URL(req.url);
  if (req.method !== "GET" || req.headers.has("rsc") || req.headers.has("next-action")) return null;
  // Pages link to files of one exact deploy, so a copy from another is useless.
  const version = async () => `${env.CF_VERSION?.id || "lokal"}-${await currentStamp(env)}`;
  // Render without the visitor's cookies: the copy goes to everybody.
  const plain = () => render(new Request(url, { headers: { accept: "text/html", host: url.host } }));

  // Bots ask for missing pages all day, so those share one saved answer.
  const missing = !ROUTES.has(url.pathname.split("/")[1]);
  const status = missing ? 404 : 200;
  const name = missing ? "tidak-ada" : url.search ? undefined : KEPT.get(url.pathname);
  if (name && env.BOOKS) {
    const books = env.BOOKS;
    const key = `halaman/${name}`;
    const now = await version();
    const save = async (res: Response) => {
      if (res.status !== status) return;
      const type = res.headers.get("content-type") || "text/html; charset=utf-8";
      await books.put(key, await res.arrayBuffer(), { customMetadata: { version: now, type } });
    };
    const saved = await books.get(key).catch(() => null);
    const age = saved ? Date.now() - saved.uploaded.getTime() : 0;
    if (saved && saved.customMetadata?.version === now && age < TOO_OLD_MS) {
      const old = age > FRESH_MS;
      // Refresh after answering. If that fails, the old copy simply stays.
      if (old) ctx.waitUntil(plain().then(save).catch((err) => console.error("[halaman]", name, String(err))));
      return reply(saved.body, saved.customMetadata.type, old ? "lama" : "baru", status);
    }
    const res = await plain();
    if (res.status === status) ctx.waitUntil(save(res.clone()).catch((err) => console.error("[halaman]", name, String(err))));
    return res;
  }

  if (CACHED.test(url.pathname)) {
    const cache = (caches as unknown as { default: Cache }).default;
    const key = new Request(`${url.origin}${url.pathname}${url.search}${url.search ? "&" : "?"}__v=${await version()}`);
    const hit = await cache.match(key);
    if (hit) return reply(hit.body, hit.headers.get("content-type") || "text/html; charset=utf-8", "baru");
    const res = await plain();
    if (res.status === 200 && !res.headers.has("set-cookie")) {
      const copy = new Response(res.clone().body, { headers: { "content-type": res.headers.get("content-type") || "text/html; charset=utf-8", "cache-control": `public, max-age=${FRESH_MS / 1000}` } });
      ctx.waitUntil(cache.put(key, copy));
    }
    return res;
  }
  return null;
}
