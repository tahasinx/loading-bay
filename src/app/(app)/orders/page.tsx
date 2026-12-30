import Link from "next/link";
import { AssignRun } from "@/components/assign";
import { NewOrder } from "@/components/order-form";
import { Head, Status } from "@/components/ui";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { allow } from "@/lib/session";
import { getDb, customers, items } from "@/db";
import { asc, eq } from "drizzle-orm";
import { openRuns, orderList } from "@/services/queries";

export const generateMetadata = pageTitle("Orders");
export default async function Orders({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await allow("plan");
  const s = await searchParams, { t, n, shortDate, moment } = await getI18n();
  const show = ["work", "loose", "done", "all"].includes(s.show ?? "") ? s.show! : "work", q = (s.q ?? "").slice(0, 100), page = Math.max(0, Math.min(10_000, Number(s.page) || 0));
  const [{ rows, more }, runs, shops, goods] = await Promise.all([orderList({ q, show, page }), openRuns(), getDb().select().from(customers).orderBy(asc(customers.name)), getDb().select({ id: items.id, name: items.name, sku: items.sku }).from(items).where(eq(items.active, true)).orderBy(asc(items.name))]);
  const choices = runs.map((r) => ({ id: r.id, label: `${moment(r.leavesAt)} ${r.name}` }));
  const link = (o: Record<string, string | number>) => `/orders?${new URLSearchParams({ show, q, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) })}`;
  return <><Head title={t("Orders")} lead={t("Put each order on a truck. The rest follows from there.")}><NewOrder customers={shops} items={goods} runs={choices} /></Head>
    <div className="filters"><nav className="tabs" aria-label={t("Which orders")}>{([["work", t("In work")], ["loose", t("On no truck")], ["done", t("Finished")], ["all", t("All")]] as const).map(([k, label]) => <Link key={k} href={link({ show: k, page: 0 })} aria-current={show === k ? "page" : undefined}>{label}</Link>)}</nav>
      <form role="search"><input type="hidden" name="show" value={show} /><input type="search" name="q" defaultValue={q} aria-label={t("Search by number, reference or customer")} placeholder={t("Number, reference, customer")} /></form></div>
    {rows.length === 0 ? <p className="empty">{t("No orders here.")}</p> : <div className="scroll"><table className="list"><thead><tr><th>{t("Order")}</th><th>{t("Customer")}</th><th className="num">{t("Pieces")}</th><th>{t("Truck")}</th><th>{t("State")}</th></tr></thead><tbody>{rows.map(({ o, c, run, pieces }) => <tr key={o.id}>
      <td><Link href={`/orders/${o.id}`}><b>{o.no}</b></Link><small>{o.ref || shortDate(o.createdAt)}</small></td><td>{c.name}<small>{c.address}</small></td><td className="num">{n(pieces)}</td>
      <td>{o.status === "new" || (!run?.id && ["picking", "picked", "packed"].includes(o.status)) ? <AssignRun orderId={o.id} runId={run?.id ?? null} started={o.status !== "new"} runs={choices} /> : run?.id ? <Link href={`/runs/${run.id}`}>{run.name}<small>{moment(run.leavesAt!)}</small></Link> : "–"}</td><td><Status value={o.status} /></td></tr>)}</tbody></table></div>}
    {(page > 0 || more) && <nav className="actions" aria-label={t("Pages")}>{page > 0 && <Link className="btn" href={link({ page: page - 1 })}>{t("Newer")}</Link>}{more && <Link className="btn" href={link({ page: page + 1 })}>{t("Older")}</Link>}</nav>}</>;
}
