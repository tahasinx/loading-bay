import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { LanguageButton } from "@/components/i18n";
import { Mark } from "@/components/shell";
import { ThemeButton } from "@/components/theme";
import { WalkToy } from "@/components/walk-toy";
import { getI18n } from "@/lib/i18n/server";
import { HOME } from "@/lib/permissions";
import { findUser } from "@/lib/session";

const SOURCE = "https://github.com/tahasinx/loading-bay";
export const dynamic = "force-dynamic";
export default async function Landing() {
  const [{ t, locale }, user] = await Promise.all([getI18n(), findUser()]), to = user ? HOME[user.role] : "/login";
  const Shot = ({ name, alt, tall }: { name: string; alt: string; tall?: boolean }) => <>{(["light", "dark"] as const).map((mode) => <img key={mode} className={`shot in-${mode}${tall ? " tall" : ""}`} src={`/shots/${name}-${locale}-${mode}.webp`} alt={alt} width={tall ? 390 : 1360} height={tall ? 844 : 850} loading="lazy" />)}</>;
  return <div className="land"><header className="top wrap"><Link className="brand" href="/"><Mark /><span>{t("Loading Bay")}</span></Link><LanguageButton /><ThemeButton /><Link className="btn main" href={to}>{user ? t("Open the app") : t("Sign in")}</Link></header>
    <main><section className="wrap hero"><div><h1>{t("Every order on its truck, by the shortest way.")}</h1><p>{t("Loading Bay runs a warehouse from the order to the signature: stock by place and batch, picking by phone, packing by scale, loading by scan.")}</p><div className="actions"><Link className="btn main huge" href={to}>{user ? t("Open the app") : t("Open the demo")}<ArrowRight /></Link><a className="btn huge" href={SOURCE}>{t("Source code")}</a></div></div><WalkToy /></section>
      <section className="wrap"><Shot name="board" alt={t("The board with trucks, their progress and when they will be ready")} /></section>
      <section className="wrap phones"><div><h2>{t("One hand, one step at a time")}</h2><p>{t("The phone says where to go, what to take and which tote it belongs in. It listens to the scanner, and it beeps low when the rack or the item is wrong.")}</p><p>{t("Is the rack emptier than the books? The app looks for the rest elsewhere, has the place counted by two people, and owes the customer what is nowhere.")}</p></div><Shot tall name="pick" alt={t("The picking screen with a rack label")} /><Shot tall name="drive" alt={t("The driver's list of stops")} /></section>
      <section className="wrap points"><h2>{t("Mistakes stop here")}</h2><dl>{([[t("Promised twice"), t("Two trucks can never be promised the same piece, even when they are released in the same second.")], [t("Sold too old"), t("What expires first leaves first. Expired goods are never promised.")], [t("Packed wrong"), t("Every piece is scanned into the box, and the scale has to agree.")], [t("Loaded wrong"), t("A parcel for another truck is refused, and the last stop goes in first.")], [t("Forgotten"), t("What is missing becomes an order of its own and waits for the next truck.")], [t("Recalled"), t("One look shows every customer who received a batch.")]] as const).map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></section>
      <section className="wrap"><Shot name="map" alt={t("All racks from the front, coloured by how full they are")} /></section></main>
    <footer className="wrap">{t("The warehouse, its people and its goods are invented.")} <a href={SOURCE}>{t("Source code")}</a></footer></div>;
}
