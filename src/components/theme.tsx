"use client";
import { Moon, Sun } from "lucide-react";
import { useI18n } from "./i18n";
export function ThemeButton() {
  const { t } = useI18n();
  return <button type="button" className="quiet" title={t("Light or dark")} aria-label={t("Light or dark")} onClick={() => {
    const root = document.documentElement, dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("theme", root.dataset.theme); } catch { /* private mode: lasts for this page */ }
  }}><Sun className="in-dark" aria-hidden /><Moon className="in-light" aria-hidden /></button>;
}
