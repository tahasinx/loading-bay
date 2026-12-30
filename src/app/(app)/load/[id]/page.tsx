import Link from "next/link";
import { notFound } from "next/navigation";
import { LoadTruck } from "@/components/load-truck";
import { Live } from "@/components/act";
import { Head } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { toId } from "@/lib/params";
import { allow } from "@/lib/session";
import { runPage } from "@/services/queries";

export default async function Load({ params }: { params: Promise<{ id: string }> }) {
  await allow("work");
  const { t, time } = await getI18n(), run = await runPage(toId((await params).id));
  if (!run) notFound();
  const stops = [...new Set(run.list.map((o) => o.o.stop))];
  // The back of the truck comes first: the last stop is loaded before all others.
  const list = [...run.list].reverse().map(({ o, c }) => ({ id: o.id, no: o.no, stop: stops.indexOf(o.stop) + 1, customer: c.name, status: o.status, parcels: run.parcels.filter((p) => p.orderId === o.id).map((p) => ({ id: p.id, code: p.code, box: p.box, loaded: !!p.loadedAt })) }));
  return <><Live /><Link className="back" href={`/runs/${run.id}`}>{run.no}</Link><Head title={t("Load {name}", { name: run.name })} lead={t("{plate} leaves at {time}. The last stop goes in first.", { plate: run.plate, time: time(run.leavesAt) })} />
    <LoadTruck runId={run.id} status={run.status} list={list} demoMode={process.env.DEMO_MODE === "true"} /></>;
}
