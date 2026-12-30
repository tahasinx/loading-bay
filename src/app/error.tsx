"use client";
import { useI18n } from "@/components/i18n";
export default function Failed({ reset }: { reset: () => void }) { const { t } = useI18n(); return <main className="lost"><h1>{t("This page could not be shown.")}</h1><button className="btn main" onClick={reset}>{t("Try again")}</button></main>; }
