import { asc } from "drizzle-orm";
import { Do } from "@/components/act";
import { CustomerForm, KeyForm, PasswordForm, SiteForm, UserDialog } from "@/components/setting-forms";
import { Head } from "@/components/ui";
import { apiKeys, customers, getDb, users } from "@/db";
import { k } from "@/lib/i18n";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { can } from "@/lib/permissions";
import { currentUser } from "@/lib/session";
import { theSite } from "@/services/queries";

export const generateMetadata = pageTitle("Settings");
const ROLE = { manager: k("Manager"), floor: k("Warehouse"), driver: k("Driver") };
export default async function Settings() {
  const me = await currentUser(), { t, moment } = await getI18n(), db = getDb();
  if (!can(me, "plan")) return <><Head title={t("Settings")} /><PasswordForm /></>;
  const [people, keys, house, shops] = await Promise.all([db.select().from(users).orderBy(asc(users.name)), db.select().from(apiKeys).orderBy(asc(apiKeys.id)), theSite(), db.select().from(customers).orderBy(asc(customers.name))]);
  return <><Head title={t("Settings")} /><div className="two"><section className="card"><div className="card-top"><h2>{t("People")}</h2><UserDialog /></div><ul className="rows">{people.map((u) => <li key={u.id} className={u.active ? "" : "faded"}><div><b>{u.name}</b><small>{u.email}, {t(ROLE[u.role])}{!u.active && `, ${t("no access")}`}</small></div><UserDialog user={{ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active }} /></li>)}</ul></section>
    <div className="stack"><SiteForm site={house} /><section className="card"><h2>{t("Labels to print")}</h2><p className="soft">{t("One page of rack labels for each aisle, and labels for the totes.")}</p><div className="actions">{Array.from({ length: house.aisles }, (_, a) => <a key={a} className="btn" target="_blank" href={`/print/labels?aisle=${a + 1}`}>{t("Aisle {name}", { name: String.fromCharCode(65 + a) })}</a>)}<a className="btn" target="_blank" href="/print/labels?totes=1">{t("Totes")}</a></div></section>
      <section className="card"><h2>{t("Keys for other systems")}</h2><p className="soft">{t("A shop or an ERP sends orders to {address} with a key. The README has an example.", { address: "/api/v1/orders" })}</p><ul className="rows">{keys.map((x) => <li key={x.id}><div><b>{x.name}</b><small>{x.usedAt ? t("last used {time}", { time: moment(x.usedAt) }) : t("never used")}</small></div><Do job="removeKey" input={x.id} className="btn quiet" ask={t("Remove this key?")}>{t("Remove")}</Do></li>)}</ul><KeyForm /></section>
      <section className="card"><h2>{t("Customers")}</h2><ul className="rows">{shops.map((c) => <li key={c.id}><div><b>{c.name}</b><small>{c.address}{c.phone && `, ${c.phone}`}</small></div><CustomerForm customer={c} /></li>)}</ul></section><PasswordForm /></div></div></>;
}
