import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAdminUser } from "@/lib/auth";
import { loginAction } from "../actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Masuk admin", robots: { index: false } };

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const admin = await getAdminUser();
  if (admin) redirect("/admin");

  return (
    <div className="container narrow" style={{ paddingTop: 36, paddingBottom: 30 }}>
      <div className="page-head" style={{ paddingTop: 0 }}>
        <h1>Masuk admin</h1>
        <p className="lead">Khusus pengelola proyek. Kontributor tidak perlu akun.</p>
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
            <input type="text" name="username" autoComplete="username" required autoFocus />
          </label>
          <label className="field">
            <span className="flabel">Kata sandi</span>
            <input type="password" name="password" autoComplete="current-password" required />
          </label>
          <button type="submit" className="btn">
            Masuk
          </button>
        </form>
      </div>
    </div>
  );
}
