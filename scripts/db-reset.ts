import "./load-env";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getPool, closePool } from "../src/lib/db";

const pool = getPool();
await pool.query("drop schema public cascade; create schema public;");
const sql = readFileSync(path.join(import.meta.dir, "..", "src/lib/schema.sql"), "utf8");
await pool.query(sql);
console.log("[db] schema reset");
await closePool();
