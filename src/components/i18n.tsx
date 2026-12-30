"use client";
import { Languages } from "lucide-react";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { setLanguage } from "@/app/actions";
import { LANGUAGE_NAME, makeI18n, type I18n, type Locale } from "@/lib/i18n";

const Context = createContext<I18n | null>(null);

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => makeI18n(locale), [locale]);
  return <Context value={value}>{children}</Context>;
}
export function useI18n() {
  const value = useContext(Context);
  if (!value) throw new Error("useI18n needs an I18nProvider above it");
  return value;
}

/** Named in the language it switches to, so people can find it whatever is on screen. */
export function LanguageButton() {
  const { locale } = useI18n();
  const next: Locale = locale === "en" ? "bn" : "en";
  return (
    <form action={setLanguage}>
      <input type="hidden" name="lang" value={next} />
      <button className="quiet" lang={next}><Languages aria-hidden />{LANGUAGE_NAME[next]}</button>
    </form>
  );
}
