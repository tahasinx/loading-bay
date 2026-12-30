"use client";
import { ChartNoAxesColumn, ClipboardList, Gauge, LogOut, Map as MapIcon, Package, PackageOpen, ScanBarcode, Settings2, ShoppingCart, Truck, Warehouse, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { logout } from "@/app/actions";
import { LanguageButton, useI18n } from "./i18n";
import { ThemeButton } from "./theme";

const ICON = { board: Gauge, orders: ClipboardList, pick: ShoppingCart, pack: Package, drive: Truck, tasks: ScanBarcode, receiving: PackageOpen, stock: Warehouse, map: MapIcon, report: ChartNoAxesColumn, settings: Settings2 } satisfies Record<string, LucideIcon>;
export type Place = { to: keyof typeof ICON; label: string; n?: number };
export function Mark() { return <svg className="mark" viewBox="0 0 64 64" aria-hidden><rect width="64" height="64" fill="#17479e" /><path d="M14 8v48M50 8v48" stroke="#fff" strokeWidth="6" /><path d="M14 24h36M14 46h36" stroke="#f5820f" strokeWidth="8" /></svg>; }
export function Shell({ places, user, children }: { places: Place[]; user: string; children: ReactNode }) {
  const { t, n } = useI18n();
  const path = usePathname();
  // On a phone the menu scrolls sideways. Bring the current page into view.
  useEffect(() => { const nav = document.querySelector<HTMLElement>(".upright nav"), here = nav?.querySelector<HTMLElement>("[aria-current]"); if (nav && here) nav.scrollLeft = here.offsetLeft - nav.offsetLeft - 20; }, [path]);
  return <div className="shell"><a className="skip" href="#main">{t("Skip to the content")}</a>
    <aside className="upright"><Link className="brand" href={`/${places[0]!.to}`}><Mark /><span>{t("Loading Bay")}</span></Link>
      <nav aria-label={t("Menu")}>{places.map((p) => { const Icon = ICON[p.to]; return <Link key={p.to} href={`/${p.to}`} aria-current={path === `/${p.to}` || path.startsWith(`/${p.to}/`) ? "page" : undefined}><Icon /><span>{p.label}</span>{!!p.n && <b>{n(p.n)}</b>}</Link>; })}</nav>
      <div className="foot"><span>{user}</span><div><LanguageButton /><ThemeButton /><form action={logout}><button className="quiet" aria-label={t("Sign out")} title={t("Sign out")}><LogOut /></button></form></div></div></aside>
    <main id="main" className="page">{children}</main></div>;
}
