// Download and prepare source texts for curated works (or ids passed on the CLI).
// Usage: bun scripts/fetch-sources.ts [--curated] [--limit N] [--only 1952,1342] [--all-eligible]
import "./load-env";
import { q, closePool } from "../src/lib/db";
import { prepareWorkSource } from "../src/lib/source";

const args = process.argv.slice(2);
const limitArg = args.indexOf("--limit");
const limit = limitArg >= 0 ? Number(args[limitArg + 1]) : Infinity;
const onlyArg = args.indexOf("--only");
const onlyIds = onlyArg >= 0 ? args[onlyArg + 1].split(",").map((x) => Number(x.trim())) : null;

let works: Array<{ id: number; slug: string; title: string }>;
if (onlyIds) {
  works = await q(`select id, slug, title from works where id = any($1::int[]) order by id`, [onlyIds]);
} else if (args.includes("--all-eligible")) {
  works = await q(
    `select id, slug, title from works where rights_status = 'eligible' and language in ('en','id','nl') order by popularity_rank asc nulls last, id limit ${Number.isFinite(limit) ? limit : 100000}`,
  );
} else {
  works = await q(
    `select id, slug, title from works where curated and rights_status = 'eligible' order by curated_order limit ${Number.isFinite(limit) ? limit : 100000}`,
  );
}

console.log(`[sources] preparing ${works.length} works`);
const CONCURRENCY = 4;
let ok = 0;
let failed = 0;
let next = 0;
const failures: Array<{ id: number; title: string; error: string }> = [];

async function worker() {
  while (true) {
    const i = next++;
    if (i >= works.length) return;
    const w = works[i];
    try {
      const res = await prepareWorkSource(w.id);
      ok++;
      if (!res.alreadyPrepared) {
        console.log(
          `[sources] ${w.id} "${w.title.slice(0, 48)}" — ${res.paragraphs} par, ${res.chunks} chunks, ${res.words} words, glossary ${res.glossary}${res.hadStartMarker ? "" : " (NO START MARKER)"}${res.hadEndMarker ? "" : " (NO END MARKER)"}`,
        );
      } else {
        console.log(`[sources] ${w.id} "${w.title.slice(0, 48)}" — already prepared (${res.chunks} chunks)`);
      }
    } catch (err) {
      failed++;
      const msg = err instanceof Error ? err.message : String(err);
      failures.push({ id: w.id, title: w.title, error: msg });
      console.error(`[sources] FAILED ${w.id} "${w.title.slice(0, 48)}": ${msg}`);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
console.log(`[sources] done: ok=${ok} failed=${failed}`);
if (failures.length) console.log(JSON.stringify(failures, null, 2));
await closePool();
