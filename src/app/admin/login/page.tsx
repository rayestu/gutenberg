import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAdminUser } from "@/lib/auth";
import { ADMIN_USERNAME } from "@/lib/config";
import { loginAction } from "../actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Masuk admin" };

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const admin = await getAdminUser();
  if (admin) redirect("/admin");

  return (
    <div className="container narrow" style={{ paddingTop: 36, paddingBottom: 30 }}>
      <div className="page-head" style={{ paddingTop: 0 }}>
        <h1>Masuk admin</h1>
        <p className="lead">Halaman ini hanya untuk pengelola proyek: kurasi, tinjauan hak cipta, QA, penerbitan, dan pencabutan klaim.</p>
      </div>
      <div className="panel" style={{ maxWidth: 440 }}>
        {error ? (
          <div className="error-box" role="alert">
            {error}
          </div>
        ) : null}
        <form action={loginAction}>
          <label className="field">
            <span className="flabel">Nama pengguna</span>
            <input type="text" name="username" defaultValue={ADMIN_USERNAME} autoComplete="username" required />
          </label>
          <label className="field">
            <span className="flabel">Kata sandi</span>
            <input type="password" name="password" autoComplete="current-password" required autoFocus />
          </label>
          <button type="submit" className="btn">
            Masuk
          </button>
        </form>
        <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>
          Login sementara: satu akun admin bersama lewat <code>ADMIN_USERNAME</code> dan <code>ADMIN_PASSWORD</code> di lingkungan
          server. Ganti kata sandi sebelum dipakai publik. Kontributor tidak perlu akun.
        </p>
      </div>
    </div>
  );
}
