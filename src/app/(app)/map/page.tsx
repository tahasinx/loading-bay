import { RackMap } from "@/components/rack-map";
import { Head } from "@/components/ui";
import { isoDate, shiftDate } from "@/lib/format";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { allow } from "@/lib/session";
import { racks, theSite } from "@/services/queries";

export const generateMetadata = pageTitle("Map");
export default async function Map() {
  await allow("see");
  const { t, n } = await getI18n(), [all, house] = await Promise.all([racks(), theSite()]), today = isoDate(new Date());
  const real = all.filter((b) => b.kind === "face" || b.kind === "bulk"), full = real.filter((b) => b.qty > 0).length;
  return <><Head title={house.name} lead={t("{full} of {all} places are in use. Choose one to see what is in it.", { full, all: n(real.length) })} /><RackMap bins={real} aisles={house.aisles} levels={house.levels} today={today} soon={shiftDate(today, 30)} /></>;
}
