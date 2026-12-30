import Link from "next/link";
import { redirect } from "next/navigation";
import { LanguageButton } from "@/components/i18n";
import { LoginForm } from "@/components/login-form";
import { Mark } from "@/components/shell";
import { ThemeButton } from "@/components/theme";
import { DEMO_PASSWORD, DEMO_USERS } from "@/db/demo-accounts";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { HOME } from "@/lib/permissions";
import { findUser } from "@/lib/session";

export const generateMetadata = pageTitle("Sign in");
export const dynamic = "force-dynamic";
export default async function Login() {
  const user = await findUser();
  if (user) redirect(HOME[user.role]);
  const { t } = await getI18n(), demo = process.env.DEMO_MODE === "true";
  return <main className="login"><header className="top"><Link className="brand" href="/"><Mark /><span>{t("Loading Bay")}</span></Link><LanguageButton /><ThemeButton /></header><div className="entry"><h1>{t("Sign in")}</h1><LoginForm demo={demo ? DEMO_USERS.map(({ email, role }) => ({ email, role })) : []} password={demo ? DEMO_PASSWORD : ""} /></div></main>;
}
