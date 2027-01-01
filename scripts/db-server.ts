// Local development database: PGlite (Postgres compiled to WASM) exposed over
// the Postgres wire protocol on 127.0.0.1:5432 so the app, scripts and tests
// all talk to it with the regular `pg` driver. Production uses real Postgres.
import "./load-env";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const dataDir = process.env.PGLITE_DIR || path.resolve(import.meta.dir, "..", "data/pg");
mkdirSync(path.dirname(dataDir), { recursive: true });
const db = await PGlite.create({ dataDir });
const port = Number(process.env.PGLITE_PORT || 5432);
const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 20, idleTimeout: 0 });
await server.start();
console.log(`[db] PGlite listening on 127.0.0.1:${port} (data: ${dataDir})`);
const shutdown = async () => {
  try {
    await server.stop();
    await db.close();
  } finally {
    process.exit(0);
  }
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
