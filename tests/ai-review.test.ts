import { afterEach, describe, expect, it, vi } from "vitest";
import { divergence, reviewBatches } from "../src/lib/ai-review";
import { mapGenres } from "../src/lib/genres";
import { yearLabel } from "../src/lib/format";

describe("whole-book review", () => {
  it("covers every paragraph exactly once, even one longer than a batch", () => {
    const chunks = [0, 1].map((index) => ({
      chunkId: index,
      index,
      heading: null,
      paragraphs: [10, 500, 90].map((n, i) => ({ id: `p${index}${i}`, source: "a".repeat(n), translated: "b".repeat(n) })),
    }));
    const batches = reviewBatches(chunks, 300);
    expect(batches.flat().map((p) => p.id)).toEqual(["p00", "p01", "p02", "p10", "p11", "p12"]);
    expect(batches.flat().every((p) => p.source.length === p.translated.length)).toBe(true);
  });

  it("measures divergence from 0 (same) to 1 (nothing shared)", () => {
    expect(divergence("Satu dolar.", "satu  dolar")).toBe(0);
    expect(divergence("aaaa", "zzzz")).toBe(1);
    const close = divergence("Ia berjalan pulang.", "Dia berjalan pulang.");
    expect(close).toBeGreaterThan(0);
    expect(close).toBeLessThan(0.3);
  });
});

describe("yearLabel", () => {
  it("prefers the label and writes BCE years as SM", () => {
    expect(yearLabel(1813)).toBe("1813");
    expect(yearLabel(-411)).toBe("411 SM");
    expect(yearLabel(400, "sekitar 397–400 M")).toBe("sekitar 397–400 M");
    expect(yearLabel(null)).toBeNull();
  });
});

describe("admin credentials", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  const safe = async (env: Record<string, string>) => {
    vi.resetModules();
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    return (await import("../src/lib/config")).adminCredentialsAreSafe();
  };
  it("allows admin/admin only on localhost in development, or when the owner opts in", async () => {
    expect(await safe({ NODE_ENV: "development", APP_URL: "http://localhost:3000", ADMIN_PASSWORD: "admin" })).toBe(true);
    expect(await safe({ NODE_ENV: "production", APP_URL: "http://localhost:3000", ADMIN_PASSWORD: "admin" })).toBe(false);
    expect(await safe({ NODE_ENV: "development", APP_URL: "https://localhost.contoh.id", ADMIN_PASSWORD: "admin" })).toBe(false);
    expect(await safe({ NODE_ENV: "production", APP_URL: "https://contoh.id", ADMIN_PASSWORD: "kata-sandi-panjang" })).toBe(true);
    expect(await safe({ NODE_ENV: "production", APP_URL: "https://contoh.id", ADMIN_PASSWORD: "", ADMIN_ALLOW_WEAK_PASSWORD: "1" })).toBe(true);
  });
});

describe("genres", () => {
  const first = (subjects: string[], bookshelves: string[] = []) => mapGenres({ subjects, bookshelves, title: "" })[0];
  it("does not file novels under the topic they mention", () => {
    expect(first(["Christmas stories", "London (England) -- Fiction"])).toBe("fiksi");
    expect(first(["Illegitimate children -- Fiction", "Revenge -- Fiction"])).toBe("fiksi");
    expect(first(["France -- History -- Revolution, 1789-1799 -- Fiction"], ["Historical Fiction"])).toBe("fiksi");
    expect(first(["Vampires -- Fiction"], ["Gothic Fiction", "Novels"])).toBe("misteri");
    expect(first(["Fairy tales -- Germany"])).toBe("anak");
    expect(first(["Greece -- History -- Peloponnesian War, 431-404 B.C."])).toBe("sejarah");
  });
});
