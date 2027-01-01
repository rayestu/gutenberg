import { Fragment } from "react";
import Link from "@/components/Link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAdminUser } from "@/lib/auth";
import { q, one } from "@/lib/db";
import { getStats, listCuratedAll, listRightsReview, listAdminRightsDecisions, searchCatalogue } from "@/lib/catalogue";
import { evaluatePublishGate } from "@/lib/build";
import { formatDateTimeId, formatNumber, relativeDuration } from "@/lib/format";
import { genreName } from "@/lib/genres";
import { BOOK_STATUS_LABEL } from "@/lib/config";
import {
  auditAction,
  banAction,
  curateAction,
  glossaryAction,
  logoutAction,
  publishAction,
  rebuildAction,
  revokeClaimAction,
  rightsAction,
  runQaAction,
  unpublishAction,
} from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Admin" };

type SP = Record<string, string | string[] | undefined>;
function str(sp: SP, key: string): string {
  const v = sp[key];
  return (Array.isArray(v) ? v[0] : v) || "";
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const admin = await getAdminUser();
  if (!admin) redirect("/admin/login");
  const sp = await searchParams;
  const msg = str(sp, "msg");
  const cari = str(sp, "cari").slice(0, 80);
  const glossaryWorkId = Number(str(sp, "glosarium")) || 0;

  const [
    stats,
    dash,
    qaWorks,
    activeClaims,
    curated,
    rightsQueue,
    rightsDecisions,
    users,
    publishedList,
    errorCodes,
    byRoute,
    daily,
    glossaryWorks,
  ] = await Promise.all([
    getStats(),
    one<{
      active_claims: number;
      expiring_2h: number;
      chunks_today: number;
      chunks_7d: number;
      rejected_7d: number;
      published_week: number;
      pending_audits: number;
      total_users: number;
    }>(`
      select
        (select count(*)::int from claims where status = 'active') as active_claims,
        (select count(*)::int from claim_books where status = 'active' and lease_expires_at < now() + interval '2 hours') as expiring_2h,
        (select count(*)::int from chunk_submissions where status = 'accepted' and accepted_at > date_trunc('day', now())) as chunks_today,
        (select count(*)::int from chunk_submissions where status = 'accepted' and accepted_at > now() - interval '7 days') as chunks_7d,
        (select count(*)::int from chunk_submissions where status = 'rejected' and submitted_at > now() - interval '7 days') as rejected_7d,
        (select count(*)::int from publications where published_at > now() - interval '7 days') as published_week,
        (select count(*)::int from audit_samples where status = 'pending') as pending_audits,
        (select count(*)::int from users where is_admin = false) as total_users
    `),
    q<{ id: number; slug: string; title: string; author_text: string; updated_at: string; chunk_count: number | null }>(
      `select id, slug, title, author_text, updated_at, chunk_count from works where status = 'qa' order by updated_at desc limit 25`,
    ),
    q<{
      id: number;
      mode: string;
      code_last4: string | null;
      created_at: string;
      client_route: string;
      display_name: string;
      books: Array<{ title: string; status: string; accepted: number; total: number; lease: string; hard: string; cb_id: number }>;
    }>(`
      select c.id, c.mode, c.code_last4, c.created_at, c.client_route, u.display_name,
             json_agg(json_build_object(
               'title', w.title, 'status', cb.status, 'accepted', cb.accepted_count,
               'total', coalesce(w.chunk_count, cb.total_count), 'lease', cb.lease_expires_at, 'hard', cb.hard_cap_at, 'cb_id', cb.id
             ) order by cb.position) as books
        from claims c
        join users u on u.id = c.user_id
        join claim_books cb on cb.claim_id = c.id
        join works w on w.id = cb.work_id
       where c.status = 'active'
       group by c.id, u.display_name
       order by c.created_at desc limit 40
    `),
    listCuratedAll(),
    listRightsReview(20),
    listAdminRightsDecisions(12),
    q<{ id: number; display_name: string; banned_at: string | null; created_at: string; n_claims: number; n_active: number }>(`
      select u.id, u.display_name, u.banned_at, u.created_at,
             (select count(*)::int from claims where user_id = u.id) as n_claims,
             (select count(*)::int from claims where user_id = u.id and status = 'active') as n_active
        from users u where u.is_admin = false order by u.created_at desc limit 40
    `),
    q<{
      work_id: number;
      slug: string;
      title: string;
      version: number;
      build_hash: string;
      published_at: string;
      published_by: string;
      notes: string | null;
      credit_line: string | null;
      gate_override: boolean | null;
    }>(`
      select p.work_id, w.slug, w.title, p.version, p.build_hash, p.published_at, p.published_by, p.notes,
             p.credit_snapshot->>'credit_line' as credit_line,
             (p.credit_snapshot->>'gate_override')::boolean as gate_override
        from publications p join works w on w.id = p.work_id
       order by p.published_at desc limit 30
    `),
    q<{ code: string; n: number }>(`
      select v->>'code' as code, count(*)::int as n
        from chunk_submissions cs, jsonb_array_elements(coalesce(cs.validation->'errors', '[]'::jsonb)) v
       where cs.status = 'rejected' and cs.submitted_at > now() - interval '14 days'
       group by 1 order by 2 desc limit 10
    `),
    q<{ route: string; model: string | null; accepted: number; rejected: number }>(`
      select c.client_route as route, coalesce(cs.model, '(tidak dilaporkan)') as model,
             count(*) filter (where cs.status = 'accepted')::int as accepted,
             count(*) filter (where cs.status = 'rejected')::int as rejected
        from chunk_submissions cs join claims c on c.id = cs.claim_id
       where cs.submitted_at > now() - interval '14 days'
       group by 1, 2 order by 3 desc, 4 desc limit 10
    `),
    q<{ day: string; accepted: number; rejected: number }>(`
      select to_char(date_trunc('day', submitted_at), 'YYYY-MM-DD') as day,
             count(*) filter (where status = 'accepted')::int as accepted,
             count(*) filter (where status = 'rejected')::int as rejected
        from chunk_submissions where submitted_at > now() - interval '7 days'
       group by 1 order by 1 desc limit 7
    `),
    q<{ id: number; title: string }>(`
      select w.id, w.title from works w where w.chunk_count > 0
       order by w.curated desc, w.curated_order asc nulls last, w.id asc limit 150
    `),
  ]);

  const curationSearch = cari ? await searchCatalogue({ q: cari, perPage: 8, status: "semua" }) : null;
  const [glossaryRows, glossaryWork] = glossaryWorkId
    ? await Promise.all([
        q<{ id: number; term: string; rendering: string; kind: string; notes: string | null }>(
          `select id, term, rendering, kind, notes from glossaries where work_id = $1 order by id`,
          [glossaryWorkId],
        ),
        one<{ id: number; title: string }>(`select id, title from works where id = $1`, [glossaryWorkId]),
      ])
    : [[], null];

  const qaDetails = await Promise.all(
    qaWorks.map(async (w) => {
      const [files, gate, qaRun, samples] = await Promise.all([
        one<{ draft: boolean; job: string | null; failed: string | null }>(
          `select exists (select 1 from book_drafts where work_id = $1 and qa_run_id = (select max(id) from qa_runs where work_id = $1)) as draft,
                  (select kind from jobs where work_id = $1 and status in ('queued', 'running') order by id desc limit 1) as job,
                  (select kind || ': ' || coalesce(error, '') from (select * from jobs where work_id = $1 order by id desc limit 1) j where status = 'failed') as failed`,
          [w.id],
        ),
        evaluatePublishGate(w.id),
        one<{ id: number; status: string; model: string; created_at: string; report: any }>(
          `select id, status, model, created_at, report from qa_runs where work_id = $1 order by id desc limit 1`,
          [w.id],
        ),
        q<{ id: number; status: string; chunk_index: number | null; notes: string | null; model: string | null; source: Array<{ id: string; text: string }> | null; translated: Array<{ id: string; text: string }> | null }>(
          `select s.id, s.status, c.chunk_index, s.notes, s.model, c.paragraphs as source, cs.paragraphs as translated
             from audit_samples s left join chunks c on c.id = s.chunk_id
             left join chunk_submissions cs on cs.chunk_id = s.chunk_id and cs.status = 'accepted'
            where s.work_id = $1 order by (s.status = 'pending') desc, s.id`,
          [w.id],
        ),
      ]);
      return { w, gate, qaRun, samples, files };
    }),
  );

  return (
    <div className="container">
      <div className="page-head" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div>
          <h1>Admin</h1>
          <p className="lead" style={{ marginBottom: 4 }}>
            Masuk sebagai <strong>{admin.display_name}</strong>. Kurasi, tinjauan hak cipta, QA &amp; penerbitan, klaim, glosarium,
            dan kontributor.
          </p>
        </div>
        <form action={logoutAction}>
          <button className="btn btn-secondary btn-small" type="submit">
            Keluar
          </button>
        </form>
      </div>

      {msg ? (
        <div className="success-box" role="status">
          {msg}
        </div>
      ) : null}

      <div className="admin-tabs">
        <a href="#ringkasan">Ringkasan</a>
        <a href="#qa">QA &amp; terbit</a>
        <a href="#terbit">Edisi terbit</a>
        <a href="#klaim">Klaim aktif</a>
        <a href="#kurasi">Kurasi</a>
        <a href="#hak-cipta">Hak cipta</a>
        <a href="#glosarium">Glosarium</a>
        <a href="#pengguna">Kontributor</a>
      </div>

      {/* ---------------------------------------------------------------- */}
      <section className="admin-section" id="ringkasan">
        <h2 className="section-title">Ringkasan</h2>
        <div className="stat-row">
          <div className="stat">
            <span className="num">{formatNumber(stats.published)}</span>
            <span className="lbl">Buku terbit ({dash?.published_week ?? 0} minggu ini)</span>
          </div>
          <div className="stat">
            <span className="num">{formatNumber(stats.curatedPublished)}/{formatNumber(stats.curated)}</span>
            <span className="lbl">Kurasi terbit</span>
          </div>
          <div className="stat">
            <span className="num">{formatNumber(dash?.active_claims ?? 0)}</span>
            <span className="lbl">Klaim aktif ({dash?.expiring_2h ?? 0} &lt; 2 jam)</span>
          </div>
          <div className="stat">
            <span className="num">{formatNumber(dash?.chunks_today ?? 0)}</span>
            <span className="lbl">Bagian diterima hari ini ({dash?.chunks_7d ?? 0} / 7 hari)</span>
          </div>
          <div className="stat">
            <span className="num">{formatNumber(dash?.pending_audits ?? 0)}</span>
            <span className="lbl">Sampel audit menunggu</span>
          </div>
          <div className="stat">
            <span className="num">{stats.validationErrorRate == null ? "-" : `${stats.validationErrorRate}%`}</span>
            <span className="lbl">Validasi ditolak 7 hari ({dash?.rejected_7d ?? 0})</span>
          </div>
        </div>
        <div className="two-col">
          <div className="panel">
            <h2>Validasi gagal per rute / model (14 hari)</h2>
            {byRoute.length ? (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr><th>Rute</th><th>Model dilaporkan</th><th>Diterima</th><th>Ditolak</th></tr>
                  </thead>
                  <tbody>
                    {byRoute.map((r, i) => (
                      <tr key={i}>
                        <td>{r.route}</td>
                        <td>{r.model}</td>
                        <td>{formatNumber(r.accepted)}</td>
                        <td>{formatNumber(r.rejected)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="small muted mb0">Belum ada pengiriman dalam 14 hari terakhir.</p>
            )}
          </div>
          <div className="panel">
            <h2>Kode galat validasi terbanyak (14 hari)</h2>
            {errorCodes.length ? (
              <table className="data">
                <thead><tr><th>Kode</th><th>Jumlah</th></tr></thead>
                <tbody>
                  {errorCodes.map((e) => (
                    <tr key={e.code}><td><code>{e.code}</code></td><td>{formatNumber(e.n)}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="small muted mb0">Belum ada penolakan validasi.</p>
            )}
            <h2 style={{ marginTop: 14 }}>Bagian per hari (7 hari)</h2>
            {daily.length ? (
              <table className="data">
                <thead><tr><th>Tanggal</th><th>Diterima</th><th>Ditolak</th></tr></thead>
                <tbody>
                  {daily.map((d) => (
                    <tr key={d.day}><td>{d.day}</td><td>{d.accepted}</td><td>{d.rejected}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="small muted mb0">Belum ada pengiriman.</p>
            )}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="admin-section" id="qa">
        <h2 className="section-title">Antrean QA &amp; gerbang penerbitan</h2>
        <p className="small muted">
          Gerbang penerbitan: semua bagian diterjemahkan + QA pass berstatus <code>passed</code> + semua sampel audit acak sudah
          ditandai <code>passed</code> (tidak ada yang <code>pending</code> atau <code>flagged</code>). Override admin wajib
          disertai catatan dan tercatat di riwayat buku.
        </p>
        {qaDetails.length === 0 ? (
          <div className="panel soft"><p className="mb0">Tidak ada buku di antrean QA saat ini.</p></div>
        ) : (
          qaDetails.map(({ w, gate, qaRun, samples, files }) => (
            <div className="panel" key={w.id} style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <div>
                  <h3 style={{ marginBottom: 2 }}>
                    <Link href={`/buku/${w.slug}`}>{w.title}</Link>
                  </h3>
                  <div className="small muted">
                    Buku #{w.id} · {w.chunk_count ?? "?"} bagian · diperbarui {formatDateTimeId(w.updated_at)}
                  </div>
                </div>
                <div>
                  <span className={`badge ${gate.ok ? "badge-published" : "badge-claimed"}`}>{gate.ok ? "LOLOS GERBANG" : "BELUM LOLOS"}</span>
                </div>
              </div>

              <table className="data" style={{ marginTop: 10 }}>
                <tbody>
                  <tr>
                    <th style={{ width: 190 }}>Bagian</th>
                    <td>{gate.accepted}/{gate.total} diterima</td>
                  </tr>
                  {files?.draft || files?.job || files?.failed ? (
                    <tr>
                      <th>Berkas EPUB/PDF</th>
                      <td>
                        {files.job ? `Sedang dikerjakan (${files.job}).` : files.draft ? "Sudah jadi. Terbitkan kalau sudah kamu periksa." : `Gagal. ${files.failed}`}
                      </td>
                    </tr>
                  ) : null}
                  <tr>
                    <th>QA terakhir</th>
                    <td>
                      {qaRun ? (
                        <>
                          <span className={`badge badge-${qaRun.status === "passed" ? "published" : qaRun.status === "flagged" ? "claimed" : "qa"}`}>{qaRun.status}</span>{" "}
                          model <strong>{qaRun.model}</strong> · {formatDateTimeId(qaRun.created_at)} · {qaRun.report?.heuristic_issues?.length ?? 0} temuan heuristik,{" "}
                          {qaRun.report?.external?.used ? `QA AI: ${qaRun.report.external.verdict}` : "QA AI eksternal tidak dikonfigurasi"}
                          {qaRun.report?.heuristic_issues?.length ? (
                            <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
                              {qaRun.report.heuristic_issues.slice(0, 6).map((it: any, i: number) => (
                                <li key={i}>
                                  <code>{it.code}</code> {it.chunk_index != null ? `(bagian ${it.chunk_index})` : ""}: {it.message}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </>
                      ) : (
                        "Belum ada QA run."
                      )}
                    </td>
                  </tr>
                  <tr>
                    <th>Sampel audit acak</th>
                    <td>
                      {samples.length ? (
                        <div className="table-wrap">
                          <table className="data">
                            <thead><tr><th>#</th><th>Bagian</th><th>Status</th><th>Model</th><th>Catatan</th><th>Aksi</th></tr></thead>
                            <tbody>
                              {samples.map((s) => (
                                <Fragment key={s.id}>
                                <tr>
                                  <td>{s.id}</td>
                                  <td>{s.chunk_index ?? "-"}</td>
                                  <td><span className={`badge badge-${s.status === "passed" ? "published" : s.status === "flagged" ? "danger" : "claimed"}`}>{s.status}</span></td>
                                  <td>{s.model ?? "-"}</td>
                                  <td>{s.notes ?? "-"}</td>
                                  <td className="actions">
                                    <form action={auditAction} className="inline-form">
                                      <input type="hidden" name="sampleId" value={s.id} />
                                      <input type="hidden" name="decision" value="passed" />
                                      <input type="text" name="note" placeholder="catatan (opsional)" />
                                      <button className="btn btn-small" type="submit">Lulus</button>
                                    </form>{" "}
                                    <form action={auditAction} className="inline-form">
                                      <input type="hidden" name="sampleId" value={s.id} />
                                      <input type="hidden" name="decision" value="flagged" />
                                      <input type="hidden" name="note" value="Ditandai admin saat tinjauan" />
                                      <button className="btn btn-danger btn-small" type="submit">Tandai</button>
                                    </form>
                                  </td>
                                </tr>
                                {s.source && s.translated ? (
                                  <tr>
                                    <td colSpan={6}>
                                      <details>
                                        <summary>Bandingkan teks asli dan terjemahan ({s.source.length} paragraf)</summary>
                                        <table className="data" style={{ marginTop: 6 }}>
                                          <thead><tr><th style={{ width: "50%" }}>Asli</th><th>Terjemahan</th></tr></thead>
                                          <tbody>
                                            {s.source.map((p) => (
                                              <tr key={p.id}>
                                                <td lang="en">{p.text}</td>
                                                <td>{s.translated?.find((x) => x.id === p.id)?.text ?? "-"}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </details>
                                    </td>
                                  </tr>
                                ) : null}
                                </Fragment>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <span className="muted">Tidak ada sampel audit (jalankan QA).</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <th>Alasan belum lolos</th>
                    <td>{gate.reasons.length ? gate.reasons.join(" ") : <span className="muted">— semua syarat terpenuhi —</span>}</td>
                  </tr>
                </tbody>
              </table>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10, alignItems: "flex-start" }}>
                <form action={runQaAction}>
                  <input type="hidden" name="workId" value={w.id} />
                  <button className="btn btn-secondary btn-small" type="submit">Jalankan ulang QA</button>
                </form>
                <form action={publishAction}>
                  <input type="hidden" name="workId" value={w.id} />
                  <button className="btn btn-small" type="submit" disabled={!gate.ok}>
                    Terbitkan{gate.ok ? "" : " (gerbang belum lolos)"}
                  </button>
                </form>
                <form action={publishAction} style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <input type="hidden" name="workId" value={w.id} />
                  <input type="hidden" name="override" value="1" />
                  <input
                    type="text"
                    name="notes"
                    placeholder="Alasan override manual (wajib)"
                    style={{ padding: "4px 7px", border: "1px solid #a9a48c", font: "inherit", fontSize: "0.85rem", width: 240 }}
                    required
                  />
                  <button className="btn btn-danger btn-small" type="submit">Terbitkan dengan override admin</button>
                </form>
              </div>
            </div>
          ))
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="admin-section" id="terbit">
        <h2 className="section-title">Edisi terbit</h2>
        {publishedList.length === 0 ? (
          <div className="panel soft"><p className="mb0">Belum ada edisi terbit.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>Buku</th><th>Kredit</th><th>Versi</th><th>Build hash</th><th>Terbit</th><th>Oleh / catatan</th><th>Aksi</th></tr>
              </thead>
              <tbody>
                {publishedList.map((p) => (
                  <tr key={p.work_id}>
                    <td><Link href={`/buku/${p.slug}`}>{p.title}</Link></td>
                    <td>{p.credit_line ?? "-"}</td>
                    <td>
                      v{p.version} {p.gate_override ? <span className="badge badge-gold">override</span> : null}
                    </td>
                    <td><code>{p.build_hash.slice(0, 12)}</code></td>
                    <td>{formatDateTimeId(p.published_at)}</td>
                    <td>{p.published_by}{p.notes ? ` — ${p.notes}` : ""}</td>
                    <td className="actions">
                      <a className="btn btn-secondary btn-small" href={`/api/download/${p.slug}/epub`}>EPUB</a>{" "}
                      <a className="btn btn-secondary btn-small" href={`/api/download/${p.slug}/pdf`}>PDF</a>{" "}
                      <form action={rebuildAction} className="inline-form">
                        <input type="hidden" name="workId" value={p.work_id} />
                        <button className="btn btn-secondary btn-small" type="submit">Bangun ulang</button>
                      </form>{" "}
                      <form action={unpublishAction} className="inline-form">
                        <input type="hidden" name="workId" value={p.work_id} />
                        <input type="hidden" name="reason" value="Diturunkan admin dari halaman admin" />
                        <button className="btn btn-danger btn-small" type="submit">Turunkan</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="admin-section" id="klaim">
        <h2 className="section-title">Klaim aktif ({activeClaims.length})</h2>
        {activeClaims.length === 0 ? (
          <div className="panel soft"><p className="mb0">Tidak ada klaim aktif.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>#</th><th>Kontributor</th><th>Mode / rute</th><th>Buku &amp; progres</th><th>Mulai</th><th>Aksi</th></tr>
              </thead>
              <tbody>
                {activeClaims.map((c) => (
                  <tr key={c.id}>
                    <td>{c.id}</td>
                    <td>{c.display_name}<div className="small muted">kode …{c.code_last4 ?? "????"}</div></td>
                    <td>{c.mode}<div className="small muted">{c.client_route}</div></td>
                    <td>
                      {c.books.map((b) => {
                        const leaseMs = new Date(b.lease).getTime() - Date.now();
                        const hardMs = new Date(b.hard).getTime() - Date.now();
                        const pct = b.total > 0 ? Math.round((b.accepted / b.total) * 100) : 0;
                        return (
                          <div key={b.cb_id} style={{ marginBottom: 4 }}>
                            <strong>{b.title}</strong> — {b.accepted}/{b.total} bagian ({pct}%) · {b.status}
                            <div className="small muted">
                              sisa waktu {b.status === "active" ? `± ${relativeDuration(leaseMs)}` : "—"} · batas keras ± {relativeDuration(hardMs)}
                            </div>
                          </div>
                        );
                      })}
                    </td>
                    <td className="small">{formatDateTimeId(c.created_at)}<br />mulai</td>
                    <td className="actions">
                      <form action={revokeClaimAction} className="inline-form">
                        <input type="hidden" name="claimId" value={c.id} />
                        <button className="btn btn-danger btn-small" type="submit">Cabut klaim</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="admin-section" id="kurasi">
        <h2 className="section-title">Kurasi gelombang pertama ({curated.length} buku)</h2>
        <div className="panel">
          <h3>Cari buku untuk ditambahkan</h3>
          <form method="get" action="/admin#kurasi" className="filter-bar" style={{ margin: "6px 0 10px" }}>
            <label className="grow">
              Cari di seluruh katalog (judul / penulis)
              <input type="search" name="cari" defaultValue={cari} placeholder="mis. Meditations, Verne, puisi…" />
            </label>
            <input type="hidden" name="tab" value="kurasi" />
            <button className="btn btn-secondary" type="submit">Cari</button>
          </form>
          {curationSearch ? (
            curationSearch.items.length ? (
              <div className="table-wrap">
                <table className="data">
                  <thead><tr><th>ID</th><th>Judul</th><th>Penulis</th><th>Hak cipta</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {curationSearch.items.map((it) => (
                      <tr key={it.id}>
                        <td>{it.id}</td>
                        <td><Link href={`/buku/${it.slug}`}>{it.title}</Link></td>
                        <td>{it.author}</td>
                        <td>{it.rightsStatus}</td>
                        <td>{BOOK_STATUS_LABEL[it.status] ?? it.status}{it.curated ? " · kurasi" : ""}</td>
                        <td className="actions">
                          {!it.curated && it.rightsStatus === "eligible" ? (
                            <form action={curateAction} className="inline-form">
                              <input type="hidden" name="workId" value={it.id} />
                              <input type="hidden" name="action" value="add" />
                              <button className="btn btn-small" type="submit">Tambah ke kurasi</button>
                            </form>
                          ) : (
                            <span className="small muted">{it.curated ? "sudah dikurasi" : "belum eligible"}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="small muted mb0">Tidak ada hasil untuk &ldquo;{cari}&rdquo;.</p>
            )
          ) : null}
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th>Urutan</th><th>ID</th><th>Judul</th><th>Penulis</th><th>Genre</th><th>Status</th><th>Kredit</th><th>Aksi</th></tr>
            </thead>
            <tbody>
              {curated.map((w) => (
                <tr key={w.id}>
                  <td>{w.curatedOrder ?? "-"}</td>
                  <td>{w.id}</td>
                  <td><Link href={`/buku/${w.slug}`}>{w.title}</Link></td>
                  <td>{w.author}</td>
                  <td>{w.primaryGenre ? genreName(w.primaryGenre) : "-"}</td>
                  <td>{BOOK_STATUS_LABEL[w.status] ?? w.status}</td>
                  <td>{w.creditLine ?? "-"}</td>
                  <td className="actions">
                    <form action={curateAction} className="inline-form">
                      <input type="hidden" name="workId" value={w.id} />
                      <input type="hidden" name="action" value="up" />
                      <button className="btn btn-secondary btn-small" type="submit" title="Naikkan">↑</button>
                    </form>{" "}
                    <form action={curateAction} className="inline-form">
                      <input type="hidden" name="workId" value={w.id} />
                      <input type="hidden" name="action" value="down" />
                      <button className="btn btn-secondary btn-small" type="submit" title="Turunkan">↓</button>
                    </form>{" "}
                    <form action={curateAction} className="inline-form">
                      <input type="hidden" name="workId" value={w.id} />
                      <input type="hidden" name="action" value="remove" />
                      <button className="btn btn-danger btn-small" type="submit">Lepas</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="admin-section" id="hak-cipta">
        <h2 className="section-title">Tinjauan hak cipta (menunggu: {formatNumber(stats.needsReview)})</h2>
        <p className="small muted">
          Antrean berdasarkan popularitas Project Gutenberg. Menandai <strong>eligible</strong> membuka buku untuk diklaim;
          menandai <strong>ineligible</strong> menutupnya. Setiap keputusan tercatat di riwayat buku dengan nama admin.
        </p>
        {rightsQueue.length === 0 ? (
          <div className="panel soft"><p className="mb0">Tidak ada buku menunggu tinjauan.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>ID</th><th>Judul</th><th>Penulis (data Gutenberg)</th><th>Alasan otomatis</th><th>Keputusan</th></tr>
              </thead>
              <tbody>
                {rightsQueue.map((w) => (
                  <tr key={w.id}>
                    <td>{w.id}</td>
                    <td><Link href={`/buku/${w.slug}`}>{w.title}</Link></td>
                    <td className="small">{w.authorText}</td>
                    <td className="small">{w.rightsReason ?? "-"}</td>
                    <td className="actions">
                      <form action={rightsAction} className="inline-form">
                        <input type="hidden" name="workId" value={w.id} />
                        <input type="hidden" name="decision" value="eligible" />
                        <input type="text" name="reason" placeholder="alasan (opsional)" />
                        <button className="btn btn-small" type="submit">Eligible</button>
                      </form>{" "}
                      <form action={rightsAction} className="inline-form">
                        <input type="hidden" name="workId" value={w.id} />
                        <input type="hidden" name="decision" value="ineligible" />
                        <input type="text" name="reason" placeholder="alasan (opsional)" />
                        <button className="btn btn-danger btn-small" type="submit">Ineligible</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <h3 style={{ marginTop: 16 }}>Keputusan admin terbaru</h3>
        {rightsDecisions.length ? (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Buku</th><th>Status</th><th>Alasan</th><th>Waktu</th></tr></thead>
              <tbody>
                {rightsDecisions.map((d) => (
                  <tr key={d.id}>
                    <td>{d.gutenberg_id ? <a href={`https://www.gutenberg.org/ebooks/${d.gutenberg_id}`} target="_blank" rel="noopener noreferrer">{d.title}</a> : d.title}</td>
                    <td>{d.rights_status}</td>
                    <td className="small">{d.rights_reason ?? "-"}</td>
                    <td className="small">{formatDateTimeId(d.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="small muted">Belum ada keputusan manual.</p>
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="admin-section" id="glosarium">
        <h2 className="section-title">Glosarium</h2>
        <form method="get" action="/admin#glosarium" className="filter-bar">
          <label className="grow">
            Pilih buku
            <select name="glosarium" defaultValue={glossaryWorkId || ""}>
              <option value="">— pilih buku —</option>
              {glossaryWorks.map((w) => (
                <option key={w.id} value={w.id}>
                  #{w.id} — {w.title}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-secondary" type="submit">Tampilkan</button>
        </form>
        {glossaryWork ? (
          <div className="panel" style={{ marginTop: 10 }}>
            <h3>
              {glossaryWork.title} <span className="small muted">(#{glossaryWork.id})</span>
            </h3>
            <p className="small muted">
              Padanan di bawah dipakai validator: terjemahan wajib memakai <em>rendering</em> yang sama untuk istilah ini. Nama
              karakter tetap seperti aslinya kecuali diubah di sini.
            </p>
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Istilah</th><th>Jenis</th><th>Padanan (rendering)</th><th>Catatan</th></tr></thead>
                <tbody>
                  {glossaryRows.map((g) => (
                    <tr key={g.id}>
                      <td><strong>{g.term}</strong></td>
                      <td>{g.kind}</td>
                      <td>
                        <form action={glossaryAction} className="inline-form" style={{ display: "flex", gap: 6 }}>
                          <input type="hidden" name="workId" value={glossaryWork.id} />
                          <input type="hidden" name="term" value={g.term} />
                          <input type="text" name="rendering" defaultValue={g.rendering} style={{ width: 220 }} />
                          <button className="btn btn-secondary btn-small" type="submit">Simpan</button>
                        </form>
                      </td>
                      <td className="small">{g.notes ?? "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3 style={{ marginTop: 14 }}>Tambah istilah</h3>
            <form action={glossaryAction} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input type="hidden" name="workId" value={glossaryWork.id} />
              <input type="text" name="term" placeholder="istilah sumber (Inggris)" required style={{ padding: "5px 8px", border: "1px solid #a9a48c", font: "inherit" }} />
              <input type="text" name="rendering" placeholder="padanan Indonesia" required style={{ padding: "5px 8px", border: "1px solid #a9a48c", font: "inherit" }} />
              <button className="btn btn-secondary btn-small" type="submit">Tambah</button>
            </form>
          </div>
        ) : null}
      </section>

      {/* ---------------------------------------------------------------- */}
      <section className="admin-section" id="pengguna">
        <h2 className="section-title">Kontributor ({formatNumber(dash?.total_users ?? 0)})</h2>
        <p className="small muted">Kontributor tidak punya akun; baris di sini dibuat otomatis dari nama yang ditulis saat klaim.</p>
        {users.length === 0 ? (
          <div className="panel soft"><p className="mb0">Belum ada kontributor.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>#</th><th>Nama</th><th>Klaim (aktif)</th><th>Terdaftar</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.id}</td>
                    <td>{u.display_name}</td>
                    <td>{u.n_claims} ({u.n_active})</td>
                    <td className="small">{formatDateTimeId(u.created_at)}</td>
                    <td>{u.banned_at ? <span className="badge badge-danger">diblokir {formatDateTimeId(u.banned_at)}</span> : "aktif"}</td>
                    <td className="actions">
                      <form action={banAction} className="inline-form">
                        <input type="hidden" name="userId" value={u.id} />
                        <input type="hidden" name="action" value={u.banned_at ? "unban" : "ban"} />
                        <button className={`btn btn-small ${u.banned_at ? "btn-secondary" : "btn-danger"}`} type="submit">
                          {u.banned_at ? "Buka blokir" : "Blokir"}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
