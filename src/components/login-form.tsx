"use client";
import { Gauge, ShoppingCart, Truck } from "lucide-react";
import { useActionState, useRef } from "react";
import { login } from "@/app/actions";
import type { Role } from "@/lib/permissions";
import { Said } from "./act";
import { useI18n } from "./i18n";
export function LoginForm({ demo, password }: { demo: { email: string; role: Role }[]; password: string }) {
  const { t } = useI18n(), [state, go, busy] = useActionState(login, {}), form = useRef<HTMLFormElement>(null);
  const word = { manager: [t("Manager"), t("Plans the trucks"), Gauge], floor: [t("Warehouse"), t("Picks, packs and loads"), ShoppingCart], driver: [t("Driver"), t("Delivers"), Truck] } as const;
  const enter = (email: string) => { const f = form.current!; (f.elements.namedItem("email") as HTMLInputElement).value = email; (f.elements.namedItem("password") as HTMLInputElement).value = password; f.requestSubmit(); };
  return <><form ref={form} action={go} className="stack"><label className="field"><span>{t("Email")}</span><input name="email" type="email" autoComplete="username" required /></label><label className="field"><span>{t("Password")}</span><input name="password" type="password" autoComplete="current-password" required /></label><button className="btn main" disabled={busy}>{t("Sign in")}</button><Said result={state} /></form>
    {demo.length > 0 && <div className="demo"><p>{t("Or walk through an invented warehouse as")}</p>{demo.map((d) => { const [name, what, Icon] = word[d.role]; return <button key={d.email} className="btn" disabled={busy} onClick={() => enter(d.email)}><Icon /><span><b>{name}</b><small>{what}</small></span></button>; })}</div>}</>;
}
