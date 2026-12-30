import type { ReactNode } from "react";
import { Shell, type Place } from "@/components/shell";
import { getI18n } from "@/lib/i18n/server";
import { can } from "@/lib/permissions";
import { currentUser } from "@/lib/session";
import { waiting } from "@/services/queries";

export const dynamic = "force-dynamic";
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  const { t } = await getI18n();
  const w = await waiting();
  const plan = can(user, "plan"), see = can(user, "see");
  const places: Place[] = [
    ...(plan ? [{ to: "board", label: t("Trucks") }, { to: "orders", label: t("Orders"), n: w.loose }] as Place[] : []),
    ...(see ? [{ to: "pick", label: t("Pick"), n: w.walks }, { to: "pack", label: t("Pack"), n: w.pack }, ...(plan ? [] : [{ to: "board", label: t("Trucks") }]), { to: "tasks", label: t("Racks"), n: w.carry + w.count }, { to: "receiving", label: t("Incoming"), n: w.due }, { to: "stock", label: t("Stock") }, { to: "map", label: t("Map") }] as Place[] : []),
    ...(can(user, "drive") ? [{ to: "drive", label: t("Drive") }] as Place[] : []),
    ...(plan ? [{ to: "report", label: t("Report") }] as Place[] : []), { to: "settings", label: t("Settings") },
  ];
  return <Shell places={places} user={user.name}>{children}</Shell>;
}
