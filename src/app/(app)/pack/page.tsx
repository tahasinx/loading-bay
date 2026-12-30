import Link from "next/link";
import { PackTable, ToteScan } from "@/components/pack-table";
import { Head } from "@/components/ui";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { allow } from "@/lib/session";
import { packing, toPack } from "@/services/queries";

export const generateMetadata = pageTitle("Pack");
export default async function Pack({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  await allow("work");
  const { t, n, time } = await getI18n(), code = ((await searchParams).code ?? "").slice(0, 30), demoMode = process.env.DEMO_MODE === "true";
  const [order, list] = await Promise.all([code ? packing(code) : null, toPack()]);
  if (order) return <PackTable key={order.id + ":" + order.parcels.length} order={order} demoMode={demoMode} />;
  return <><Head title={t("Pack")} lead={t("Scan any tote of an order to open it.")} /><section className="card"><ToteScan demoMode={demoMode} demo={list[0]?.totes[0] || undefined} missed={code} /></section>
    <h2>{t("Waiting for the table")}</h2>{list.length === 0 ? <p className="soft">{t("Nothing is waiting to be packed.")}</p> : <ul className="rows card">{list.map((r) => <li key={r.o.id}><div><Link href={`/pack?code=${r.o.no}`}><b>{r.customer}</b></Link><small>{r.o.no}, {t("{n} pieces", { n: r.pieces })}{r.run && `, ${r.run} ${time(r.leavesAt!)}`}</small></div><span className="codes">{r.totes.map((c) => <b key={c}>{c}</b>)}</span></li>)}</ul>}
    <p className="soft">{t("Orders waiting: {n}", { n: n(list.length) })}</p></>;
}
