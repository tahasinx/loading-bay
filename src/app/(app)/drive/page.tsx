import { MapPin, Phone } from "lucide-react";
import { Live } from "@/components/act";
import { HandOver } from "@/components/hand-over";
import { Head, Status } from "@/components/ui";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { allow } from "@/lib/session";
import { driving } from "@/services/queries";

export const generateMetadata = pageTitle("Drive");
export default async function Drive() {
  const user = await allow("drive"), { t, n, moment } = await getI18n(), list = await driving(user);
  return <><Live seconds={30} /><Head title={t("Drive")} lead={t("Your stops, in order. The customer signs on the screen.")} />
    {list.length === 0 && <p className="empty">{t("There is no truck for you at the moment.")}</p>}
    {list.map((r) => { const next = r.status === "out" ? r.stops.find((s) => s.o.status === "out") : undefined, stops = [...new Set(r.stops.map((s) => s.o.stop))]; return <section className="card" key={r.id}><h2>{r.name}, {r.plate}</h2><p className="soft">{r.status === "out" ? t("Left at {time}.", { time: moment(r.leftAt!) }) : t("Leaves at {time}. It is still being loaded.", { time: moment(r.leavesAt) })}</p>
      <ol className="stops drive">{r.stops.map(({ o, c, parcels }) => <li key={o.id} className={o === next?.o ? "now" : ""}><b className="no">{n(stops.indexOf(o.stop) + 1)}</b><div><b>{c.name}</b><small>{c.address}</small><small>{o.no}, {t("{n} parcels", { n: parcels })}</small>{o === next?.o && <><div className="actions"><a className="btn" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(c.address)}`}><MapPin />{t("Map")}</a>{c.phone && <a className="btn" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}><Phone />{t("Call")}</a>}</div><HandOver orderId={o.id} /></>}</div>{o !== next?.o && <Status value={o.status} />}</li>)}</ol></section>; })}</>;
}
