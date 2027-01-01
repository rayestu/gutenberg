"use client";

import { useEffect, useState } from "react";
import Link from "@/components/Link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Beranda", exact: true },
  { href: "/katalog", label: "Katalog", exact: false },
  { href: "/patungan", label: "Patungan terjemahkan", exact: false },
  { href: "/faq", label: "FAQ", exact: false },
];

export function SiteHeader() {
  const pathname = usePathname() || "/";
  const [menuOpen, setMenuOpen] = useState(false);

  // Close mobile menu when route changes.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Close mobile menu on Escape.
  useEffect(() => {
    if (!menuOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <header className="site-header">
      <div className="container">
        <div className="header-top">
          <Link href="/" className="brand" aria-label="Buku Klasik Gratis — beranda">
            {/* A plain file: next/image would start the Worker for it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="brand-mark" src="/logo-kecil.png" width={32} height={48} alt="" />
            <span className="brand-text">
              <span className="brand-name">Buku Klasik Gratis</span>
              <span className="brand-sub">Buka akses buku gratis untuk Indonesia</span>
            </span>
          </Link>

          <form className="header-search header-desktop-only" action="/katalog" method="get" role="search">
            <label htmlFor="header-q" className="skip">
              Cari buku
            </label>
            <input id="header-q" name="q" type="search" placeholder="Cari judul atau penulis…" autoComplete="off" />
            <button type="submit">Cari</button>
          </form>

          <Link href="/patungan" className="btn header-cta header-desktop-only">
            Patungan terjemahkan
          </Link>

          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-panel"
            aria-label={menuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span className="menu-icon" aria-hidden="true">
              {menuOpen ? "✕" : "☰"}
            </span>
            <span className="menu-label">{menuOpen ? "Tutup" : "Menu"}</span>
          </button>
        </div>
      </div>

      {/* Desktop navigation bar */}
      <nav className="site-nav header-desktop-only" aria-label="Navigasi utama">
        <div className="container">
          <ul>
            {NAV.map((item) => {
              const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <li key={item.href}>
                  <Link href={item.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>

      {/* Mobile collapsible menu */}
      {menuOpen ? (
        <div className="mobile-nav-panel" id="mobile-nav-panel">
          <div className="container">
            <form className="header-search mobile-search" action="/katalog" method="get" role="search" onSubmit={() => setMenuOpen(false)}>
              <label htmlFor="mobile-q" className="skip">
                Cari buku
              </label>
              <input id="mobile-q" name="q" type="search" placeholder="Cari judul atau penulis…" autoComplete="off" />
              <button type="submit">Cari</button>
            </form>
            <nav aria-label="Navigasi seluler">
              <ul className="mobile-nav-list">
                {NAV.map((item) => {
                  const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={active ? "active" : undefined}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setMenuOpen(false)}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <Link href="/patungan" className="btn mobile-cta" onClick={() => setMenuOpen(false)}>
              Patungan terjemahkan
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}
