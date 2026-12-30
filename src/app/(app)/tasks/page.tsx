import { ListChecks } from "lucide-react";
import { Do } from "@/components/act";
import { TaskRow } from "@/components/task-row";
import { Head } from "@/components/ui";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { can } from "@/lib/permissions";
import { allow } from "@/lib/session";
import { taskList } from "@/services/queries";

export const generateMetadata = pageTitle("Racks");
export default async function Tasks() {
  const user = await allow("work"), { t } = await getI18n(), list = await taskList(), demoMode = process.env.DEMO_MODE === "true";
  const part = (kind: string, title: string, none: string) => { const rows = list.filter((x) => x.t.kind === kind); return <section className="card"><h2>{title}</h2>{rows.length === 0 ? <p className="soft">{none}</p> : <ul className="rows tasks">{rows.map((x) => <TaskRow key={x.t.id} demoMode={demoMode} task={{ id: x.t.id, kind: x.t.kind, status: x.t.status, urgent: x.t.urgent, qty: x.t.qty, lot: x.t.lot, from: x.from, to: x.to, item: x.item.name, sku: x.item.sku, ref: x.t.ref, again: x.t.found !== null, foundBy: x.foundBy }} />)}</ul>}</section>; };
  return <><Head title={t("Racks")} lead={t("Goods to carry and places to count, sorted by aisle.")}>{can(user, "plan") && <Do job="countList" input={10}><ListChecks />{t("Count ten more places")}</Do>}</Head>
    <div className="three">{part("refill", t("Refill the faces"), t("Every face is full enough."))}{part("putaway", t("Put away"), t("The dock is empty."))}{part("count", t("Count"), t("Nothing has to be counted."))}</div></>;
}
