import "./load-env";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getPool, closePool } from "../src/lib/db";

const sql = readFileSync(path.join(import.meta.dir, "..", "src/lib/schema.sql"), "utf8");
const pool = getPool();
await pool.query(sql);
console.log("[db] schema applied");
await closePool();
