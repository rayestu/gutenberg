// Apply src/lib/curation.ts (first 100 books, blurbs, publication years) to an
// existing catalogue. Safe on a live database: one short transaction.
// Usage: bun run curation
import "./load-env";
import { tx, closePool } from "../src/lib/db";
import { applyCuration } from "../src/lib/apply-curation";

const res = await tx((client) => applyCuration(client, { resetList: true }));
console.log(`[curation] ${res.curated} buku kurasi ditandai${res.missing.length ? `, tidak ditemukan: ${res.missing.join(", ")}` : ""}`);
await closePool();
