import Link from "@/components/Link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Halaman tidak ditemukan" };

export default function NotFound() {
  return (
    <div className="container narrow">
      <div className="page-head">
        <h1>Halaman tidak ditemukan</h1>
        <p className="lead">Alamatnya mungkin salah ketik, atau bukunya sudah tidak ada di katalog.</p>
        <p>
          <Link className="btn" href="/katalog">
            Cari di katalog
          </Link>
        </p>
      </div>
    </div>
  );
}
