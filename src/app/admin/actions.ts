"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminLogin, adminLogout, requireAdmin } from "@/lib/auth";
import { q, tx } from "@/lib/db";
import { clientIp, sharedRateLimit } from "@/lib/ratelimit";
import { runQaForWork } from "@/lib/qa";
import { heavyWorkElsewhere, queueJob } from "@/lib/jobs";
import { publishWork, rebuildPublication, unpublishWork } from "@/lib/build";
import { revokeClaim } from "@/lib/claims";

function s(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}
function n(fd: FormData, key: string): number {
  return Number(s(fd, key));
}

function back(msg: string, extra = ""): never {
  revalidatePath("/admin");
  const qs = new URLSearchParams({ msg: msg.slice(0, 400) });
  if (extra) qs.set("tab", extra);
  redirect(`/admin?${qs.toString()}`);
}

export async function loginAction(fd: FormData) {
  // Per address, plus a global ceiling because forwarded addresses can be faked.
  const ip = clientIp(await headers());
  const window = 15 * 60_000;
  if (!(await sharedRateLimit(`admin-login:${ip}`, 8, window)) || !(await sharedRateLimit("admin-login:all", 60, window))) {
    redirect(`/admin/login?error=${encodeURIComponent("Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.")}`);
  }
  const res = await adminLogin(s(fd, "username"), s(fd, "password"));
  if (!res.ok) redirect(`/admin/login?error=${encodeURIComponent(res.error)}`);
  redirect("/admin");
}

export async function logoutAction() {
  await adminLogout();
  redirect("/admin/login");
}

export async function runQaAction(fd: FormData) {
  const admin = await requireAdmin();
  const workId = n(fd, "workId");
  let msg: string;
  try {
    if (heavyWorkElsewhere()) {
      await queueJob("qa", workId);
      msg = "QA diantrekan. Hasilnya muncul di sini dalam beberapa menit.";
    } else {
      const res = await runQaForWork(workId);
      msg = `QA selesai: status ${res.status} (model ${res.model}).`;
    }
    await q(`insert into work_events(work_id, type, data) values ($1,'qa_rerun',$2)`, [workId, JSON.stringify({ by: admin.display_name })]);
  } catch (err) {
    msg = `QA gagal: ${err instanceof Error ? err.message : String(err)}`;
  }
  // redirect() works by throwing, so it must stay outside the try.
  back(msg);
}

export async function publishAction(fd: FormData) {
  const admin = await requireAdmin();
  const workId = n(fd, "workId");
  const override = s(fd, "override") === "1";
  const notes = s(fd, "notes");
  const res = await publishWork(workId, { override, by: `admin:${admin.display_name}`, notes: notes || null });
  if (res.ok) {
    back(`Buku diterbitkan (versi ${res.version}, hash ${res.buildHash.slice(0, 12)}${res.override ? ", override" : ""}).`);
  }
  back(`Penerbitan ditolak: ${res.reasons.join(" ") || res.error}`);
}

export async function rebuildAction(fd: FormData) {
  const admin = await requireAdmin();
  const workId = n(fd, "workId");
  if (heavyWorkElsewhere()) {
    await queueJob("rebuild", workId);
    back("Pembangunan ulang diantrekan. Edisi baru menggantikan yang lama dalam beberapa menit.");
  }
  const res = await rebuildPublication(workId, `admin:${admin.display_name}`);
  if (res.ok) back(`Edisi dibangun ulang (versi ${res.version}, hash ${res.buildHash.slice(0, 12)}).`);
  back(`Gagal membangun ulang: ${res.reasons.join(" ") || res.error}`);
}

export async function unpublishAction(fd: FormData) {
  const admin = await requireAdmin();
  const workId = n(fd, "workId");
  const reason = s(fd, "reason");
  const { ok, filesLeft } = await unpublishWork(workId, `admin:${admin.display_name}`, reason || "diturunkan admin");
  if (filesLeft.length) back(`Edisi diturunkan dan tidak bisa diunduh lagi, tetapi berkas ini belum terhapus dari R2. Hapus lewat dashboard Cloudflare: ${filesLeft.join(", ")}`);
  back(ok ? "Edisi diturunkan dari publikasi; buku kembali ke antrean QA." : "Buku belum diterbitkan.");
}

export async function auditAction(fd: FormData) {
  const admin = await requireAdmin();
  const sampleId = n(fd, "sampleId");
  const decision = s(fd, "decision");
  const note = s(fd, "note");
  if (!["passed", "flagged", "skipped", "pending"].includes(decision)) back("Keputusan audit tidak dikenal.");
  const row = await q<{ work_id: number }>(
    `update audit_samples set status = $2, model = coalesce(nullif($3, ''), model, 'tinjauan-admin'), notes = coalesce(nullif($4, ''), notes, 'Tinjauan admin')
      where id = $1 returning work_id`,
    [sampleId, decision, s(fd, "model"), note],
  );
  if (row[0]) {
    await q(`insert into work_events(work_id, type, data) values ($1,'audit_sample_reviewed',$2)`, [
      row[0].work_id,
      JSON.stringify({ sample_id: sampleId, decision, note, by: admin.display_name }),
    ]);
  }
  back(`Sampel audit #${sampleId} ditandai "${decision}".`);
}

export async function revokeClaimAction(fd: FormData) {
  const admin = await requireAdmin();
  const claimId = n(fd, "claimId");
  const ok = await revokeClaim(claimId);
  if (ok) {
    await q(`insert into work_events(work_id, claim_id, type, data) values (null,$1,'claim_revoked_by_admin',$2)`, [
      claimId,
      JSON.stringify({ by: admin.display_name }),
    ]);
  }
  back(ok ? `Klaim #${claimId} dicabut; buku kembali tersedia.` : `Klaim #${claimId} tidak ditemukan.`);
}

export async function banAction(fd: FormData) {
  const admin = await requireAdmin();
  const userId = n(fd, "userId");
  const action = s(fd, "action");
  if (userId === admin.id) back("Tidak bisa memblokir akun admin sendiri.");
  if (action === "ban") {
    await q(`update users set banned_at = now() where id = $1 and is_admin = false`, [userId]);
    back(`Akun #${userId} diblokir dari fitur kontribusi.`);
  } else {
    await q(`update users set banned_at = null where id = $1`, [userId]);
    back(`Blokir akun #${userId} dibuka.`);
  }
}

async function renumberCurated() {
  await tx(async (client) => {
    const rows = await client.query(`select id from works where curated order by curated_order asc nulls last, id asc`);
    let order = 0;
    for (const r of rows.rows) {
      order++;
      await client.query(`update works set curated_order = $2 where id = $1`, [r.id, order]);
    }
  });
}

export async function curateAction(fd: FormData) {
  const admin = await requireAdmin();
  const action = s(fd, "action");
  const workId = n(fd, "workId");
  if (action === "add") {
    const w = await q<{ id: number; title: string; rights_status: string; curated: boolean }>(
      `select id, title, rights_status, curated from works where id = $1`,
      [workId],
    );
    if (!w[0]) back(`Buku #${workId} tidak ditemukan.`, "kurasi");
    if (w[0].rights_status !== "eligible") back(`"${w[0].title}" belum eligible (${w[0].rights_status}); selesaikan tinjauan hak cipta dulu.`, "kurasi");
    if (w[0].curated) back(`"${w[0].title}" sudah ada di daftar kurasi.`, "kurasi");
    const max = await q<{ m: number }>(`select coalesce(max(curated_order), 0)::int as m from works where curated`);
    await q(`update works set curated = true, curated_order = $2, updated_at = now() where id = $1`, [workId, (max[0]?.m ?? 0) + 1]);
    await q(`insert into work_events(work_id, type, data) values ($1,'curated_added',$2)`, [workId, JSON.stringify({ by: admin.display_name })]);
    back(`"${w[0].title}" ditambahkan ke kurasi di urutan ${(max[0]?.m ?? 0) + 1}.`, "kurasi");
  }
  if (action === "remove") {
    const w = await q<{ title: string }>(`update works set curated = false, curated_order = null, updated_at = now() where id = $1 returning title`, [workId]);
    await renumberCurated();
    back(w[0] ? `"${w[0].title}" dikeluarkan dari kurasi.` : "Buku tidak ditemukan.", "kurasi");
  }
  if (action === "up" || action === "down") {
    const list = await q<{ id: number; curated_order: number | null }>(`select id, curated_order from works where curated order by curated_order asc nulls last, id asc`);
    const idx = list.findIndex((x) => x.id === workId);
    if (idx === -1) back("Buku tidak ada di daftar kurasi.", "kurasi");
    const swapIdx = action === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= list.length) back("Sudah di ujung daftar.", "kurasi");
    await tx(async (client) => {
      // Renumber sequentially after swapping to keep the index unique-ish and tidy.
      const arr = [...list];
      [arr[idx], arr[swapIdx]] = [arr[swapIdx], arr[idx]];
      let order = 0;
      for (const r of arr) {
        order++;
        await client.query(`update works set curated_order = $2 where id = $1`, [r.id, order]);
      }
    });
    back("Urutan kurasi diperbarui.", "kurasi");
  }
  back("Aksi kurasi tidak dikenal.", "kurasi");
}

export async function rightsAction(fd: FormData) {
  const admin = await requireAdmin();
  const workId = n(fd, "workId");
  const decision = s(fd, "decision");
  const reason = s(fd, "reason") || (decision === "eligible" ? "cek manual admin: memenuhi aturan hidup + 70 tahun" : "cek manual admin: hak cipta belum aman");
  if (decision !== "eligible" && decision !== "ineligible") back("Keputusan tidak dikenal.", "hak-cipta");
  await tx(async (client) => {
    await client.query(
      `update works set
          rights_status = $2,
          rights_reason = $3,
          rights_checked_at = now(),
          status = case
            when $2 = 'eligible' and status in ('needs_review', 'unavailable_rights') then 'available'
            when $2 = 'ineligible' and status = 'available' then 'unavailable_rights'
            else status end,
          updated_at = now()
        where id = $1`,
      [workId, decision, `Keputusan admin: ${reason}`],
    );
    await client.query(`insert into work_events(work_id, type, data) values ($1,'rights_admin_override',$2)`, [
      workId,
      JSON.stringify({ decision, reason, by: admin.display_name }),
    ]);
  });
  back(`Keputusan hak cipta disimpan: ${decision}.`, "hak-cipta");
}

export async function glossaryAction(fd: FormData) {
  const admin = await requireAdmin();
  const workId = n(fd, "workId");
  const term = s(fd, "term");
  const rendering = s(fd, "rendering");
  if (!workId || !term || !rendering) back("Work, istilah, dan padanan wajib diisi.", "glosarium");
  await q(
    `insert into glossaries(work_id, term, rendering, kind, notes) values ($1,$2,$3,'term','Diedit admin')
     on conflict (work_id, term) do update set rendering = excluded.rendering, notes = 'Diedit admin'`,
    [workId, term, rendering],
  );
  await q(`update works set updated_at = now() where id = $1`, [workId]);
  await q(`insert into work_events(work_id, type, data) values ($1,'glossary_edited',$2)`, [workId, JSON.stringify({ term, rendering, by: admin.display_name })]);
  back(`Glosarium "${term}" → "${rendering}" disimpan.`, "glosarium");
}
