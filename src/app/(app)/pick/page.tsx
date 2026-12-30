import { Footprints } from "lucide-react";
import { Do } from "@/components/act";
import { PickSteps } from "@/components/pick-steps";
import { Head } from "@/components/ui";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { allow } from "@/lib/session";
import { hallOf } from "@/services/orders";
import { lastWalk, myWalk, theSite, waiting } from "@/services/queries";

export const generateMetadata = pageTitle("Pick");
export default async function Pick() {
  const user = await allow("work"), { t, n } = await getI18n();
  const [walk, house] = await Promise.all([myWalk(user.id), theSite()]);
  if (walk) return <PickSteps walk={walk} hall={hallOf(house)} demoMode={process.env.DEMO_MODE === "true"} />;
  const [w, mine] = await Promise.all([waiting(), lastWalk(user.id)]);
  return <><Head title={t("Pick")} lead={t("You get the walk for the truck that leaves first, in the shortest order.")} />
    <section className="card act"><div><h2>{w.walks ? t("Walks waiting: {n}", { n: w.walks }) : t("There is nothing to pick at the moment.")}</h2><p>{w.walks ? t("Take a cart with {n} totes.", { n: house.totesPerCart }) : t("New walks appear when a truck is released.")}</p></div>{w.walks > 0 && <Do job="claim" input={null} className="btn main huge"><Footprints />{t("Start the next walk")}</Do>}</section>
    {mine.walks > 0 && <dl className="figures"><div><dt>{t("Your walks today")}</dt><dd>{n(mine.walks)}</dd></div><div><dt>{t("Places")}</dt><dd>{n(mine.places)}</dd></div><div><dt>{t("Metres walked")}</dt><dd>{n(Math.round(mine.metres))}</dd></div><div><dt>{t("Metres saved")}</dt><dd>{n(Math.round(mine.saved))}</dd></div></dl>}</>;
}
