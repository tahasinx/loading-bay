"use client";
import { Printer } from "lucide-react";
import { useI18n } from "./i18n";
export function PrintButton() { const { t } = useI18n(); return <button className="btn main no-print" onClick={() => window.print()}><Printer />{t("Print")}</button>; }
