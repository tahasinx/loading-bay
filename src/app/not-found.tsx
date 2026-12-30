import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";
export default async function NotFound() { const { t } = await getI18n(); return <main className="lost"><h1>{t("There is nothing here.")}</h1><Link className="btn main" href="/">{t("To the start")}</Link></main>; }
