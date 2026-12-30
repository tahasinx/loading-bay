import type { ReactNode } from "react";
import type { OrderStatus } from "@/db";
import { getI18n } from "@/lib/i18n/server";
import { k } from "@/lib/i18n";

/** A place the way it is written on the rack. The arrow says on which side of the aisle to look. */
export function BinLabel({ code, big }: { code: string; big?: boolean }) {
  const [aisle, bay, level] = code.split("-");
  if (!level) return <span className={big ? "bin big" : "bin"}><b>{code}</b></span>;
  const left = Number(bay) % 2 === 1;
  return <span className={`bin${big ? " big" : ""} ${left ? "left" : "right"}`} aria-label={code}><b aria-hidden>{aisle}-{bay}-{level}</b></span>;
}
export const STATUS: Record<OrderStatus, [string, string]> = {
  new: [k("New"), "plain"], picking: [k("Being picked"), "blue"], picked: [k("Waiting to be packed"), "blue"], packed: [k("Packed"), "blue"], out: [k("On the road"), "orange"], delivered: [k("Delivered"), "good"], failed: [k("Came back"), "bad"], cancelled: [k("Cancelled"), "plain"],
};
export async function Status({ value }: { value: OrderStatus }) { const { t } = await getI18n(); return <span className={`status ${STATUS[value][1]}`}>{t(STATUS[value][0])}</span>; }
export function Head({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) {
  return <header className="head"><div><h1>{title}</h1>{lead && <p>{lead}</p>}</div>{children && <div className="actions">{children}</div>}</header>;
}
export function Bar({ value, of, label }: { value: number; of: number; label: string }) {
  return <div className="bar"><span>{label}</span><div role="img" aria-label={label}><i style={{ width: `${of ? (value / of) * 100 : 0}%` }} /></div></div>;
}
