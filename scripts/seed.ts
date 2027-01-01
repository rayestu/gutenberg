/**
 * Idempotent seed: ensures the shared admin user row exists and prints a short
 * status summary. Contributors are created on demand when they claim a book,
 * so there is nothing else to seed.
 *
 *   bun run seed
 */
import "./load-env";
import { closePool, one, q } from "../src/lib/db";
import { ADMIN_USERNAME } from "../src/lib/config";

const ADMIN_EMAIL = "admin@contoh.id";

async function main() {
  const admin = await one<{ id: number; display_name: string }>(
    `insert into users(email, display_name, is_admin) values ($1, 'Admin', true)
     on conflict (email) do update set is_admin = true, display_name = 'Admin'
     returning id, display_name`,
    [ADMIN_EMAIL],
  );
  const works = await one<{ total: number; eligible: number; curated: number; published: number }>(
    `select count(*)::int as total,
            count(*) filter (where rights_status = 'eligible')::int as eligible,
            count(*) filter (where curated)::int as curated,
            count(*) filter (where status = 'published')::int as published
       from works`,
  );
  console.log(`Seed selesai.`);
  console.log(`  Admin    : ${ADMIN_USERNAME} (baris users #${admin?.id}, ${ADMIN_EMAIL})`);
  console.log(`  Katalog  : ${works?.total} karya, ${works?.eligible} eligible, ${works?.curated} kurasi, ${works?.published} terbit`);
  const claims = await q<{ n: number }>(`select count(*)::int as n from claims where status = 'active'`);
  console.log(`  Klaim    : ${claims[0]?.n ?? 0} aktif`);
}

main()
  .catch((err) => {
    console.error("Seed gagal:", err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
