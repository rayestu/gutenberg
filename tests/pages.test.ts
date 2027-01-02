import { describe, expect, it, vi } from "vitest";
import { dropSavedPages, movedPage, servePage } from "../cloudflare/pages";

// Two saves in one test can land in the same millisecond; real saves are seconds apart.
let tick = 0;

function setup() {
  const store = new Map<string, { bytes: ArrayBuffer; uploaded: Date; customMetadata: Record<string, string> }>();
  const env = {
    CF_VERSION: { id: "a" },
    BOOKS: {
      get: async (k: string) => {
        const o = store.get(k);
        return o ? { body: new Response(o.bytes).body!, uploaded: o.uploaded, customMetadata: o.customMetadata } : null;
      },
      head: async (k: string) => store.get(k) ?? null,
      put: async (k: string, v: ArrayBuffer | string, o?: { customMetadata: Record<string, string> }) =>
        void store.set(k, { bytes: typeof v === "string" ? new TextEncoder().encode(v).buffer as ArrayBuffer : v, uploaded: new Date(Date.now() + ++tick), customMetadata: {}, ...o }),
    },
  };
  const pending: Promise<unknown>[] = [];
  const seen: Request[] = [];
  const app = { status: 200, text: "satu" };
  const get = async (path: string, headers: Record<string, string> = {}) => {
    const res = await servePage(new Request(`https://situs.test${path}`, { headers }), env, { waitUntil: (p) => void pending.push(p) }, async (r) => {
      seen.push(r);
      return new Response(app.text, { status: app.status, headers: { "content-type": "text/html" } });
    });
    const text = res && (await res.text());
    await Promise.all(pending.splice(0));
    return text;
  };
  return { store, env, seen, app, get };
}

describe("saved pages", () => {
  it("renders once without the visitor's cookies, then hands out the copy", async () => {
    const t = setup();
    expect(await t.get("/", { cookie: "gb_admin=rahasia" })).toBe("satu");
    expect(t.seen[0].headers.get("cookie")).toBeNull();
    t.app.text = "dua";
    expect(await t.get("/")).toBe("satu");
    expect(t.seen).toHaveLength(1);
  });

  it("serves an old copy while refreshing, and keeps it when the refresh fails", async () => {
    const t = setup();
    await t.get("/katalog");
    t.store.get("halaman/katalog")!.uploaded = new Date(Date.now() - 6 * 60_000);
    t.app.status = 500;
    expect(await t.get("/katalog")).toBe("satu");
    expect(await t.get("/katalog")).toBe("satu");
    Object.assign(t.app, { status: 200, text: "dua" });
    expect(await t.get("/katalog")).toBe("satu");
    expect(await t.get("/katalog")).toBe("dua");
  });

  it("ignores copies from another deploy and never saves an error", async () => {
    const t = setup();
    await t.get("/faq");
    t.env.CF_VERSION.id = "b";
    Object.assign(t.app, { status: 500, text: "galat" });
    expect(await t.get("/faq")).toBe("galat");
    Object.assign(t.app, { status: 200, text: "baru" });
    expect(await t.get("/faq")).toBe("baru");
  });

  it("shows a book right after an admin publishes it, and never a copy from hours ago", async () => {
    const t = setup();
    await t.get("/");
    t.app.text = "terbit";
    expect(await t.get("/")).toBe("satu");
    await dropSavedPages(t.env);
    expect(await t.get("/")).toBe("terbit");

    t.store.get("halaman/beranda")!.uploaded = new Date(Date.now() - 31 * 60_000);
    t.app.text = "besok";
    expect(await t.get("/")).toBe("besok");
  });

  it("also renews book pages, which live in the cache near the reader", async () => {
    const kept = new Map<string, Response>();
    vi.stubGlobal("caches", { default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, v: Response) => void kept.set(r.url, v) } });
    const t = setup();
    expect(await t.get("/buku/emma")).toBe("satu");
    t.app.text = "terbit";
    expect(await t.get("/buku/emma")).toBe("satu");
    await dropSavedPages(t.env);
    expect(await t.get("/buku/emma")).toBe("terbit");
    vi.unstubAllGlobals();
  });

  it("answers every missing page from one saved copy, still as 404", async () => {
    const t = setup();
    Object.assign(t.app, { status: 404, text: "tidak ada" });
    expect(await t.get("/wp-login.php")).toBe("tidak ada");
    expect(await t.get("/lain?x=1")).toBe("tidak ada");
    expect(t.seen).toHaveLength(1);
    const again = await servePage(new Request("https://situs.test/x"), t.env, { waitUntil: () => {} }, async () => new Response("?"));
    expect(again!.status).toBe(404);
  });

  it("leaves admin, API calls and personal links to the app", async () => {
    const t = setup();
    for (const p of ["/admin", "/api/search?q=a", "/patungan?buku=1", "/api/download/x/epub"]) expect(await t.get(p)).toBeNull();
  });
});

describe("old workers.dev address", () => {
  const app = "https://buku.contoh.id";
  const at = (url: string, init?: RequestInit) => movedPage(new Request(url, init), app);

  it("sends readers to the same page on the new domain", () => {
    const res = at("https://buku.orang.workers.dev/katalog?q=austen");
    expect(res?.status).toBe(301);
    expect(res?.headers.get("location")).toBe("https://buku.contoh.id/katalog?q=austen");
    expect(at("https://buku.orang.workers.dev//jahat.id/x")?.headers.get("location")).toMatch(/^https:\/\/buku\.contoh\.id\//);
  });

  it("moves plain http to https", () => {
    expect(at("http://buku.contoh.id/faq")?.headers.get("location")).toBe("https://buku.contoh.id/faq");
  });

  it("leaves the API, form posts and the new domain alone", () => {
    expect(at("https://buku.orang.workers.dev/api/mcp")).toBeNull();
    expect(at("https://buku.orang.workers.dev/admin", { method: "POST" })).toBeNull();
    expect(at("https://buku.contoh.id/katalog")).toBeNull();
    expect(movedPage(new Request("https://buku.orang.workers.dev/"), undefined)).toBeNull();
  });
});
