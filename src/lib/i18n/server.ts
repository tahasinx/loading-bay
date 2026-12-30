import { cookies, headers } from "next/headers";
import { cache } from "react";
import { isLocale, makeI18n, type Locale } from ".";

export const LANGUAGE_COOKIE = "lang";

/** A saved choice wins. Otherwise the browser's first supported language decides. */
export const getLocale = cache(async (): Promise<Locale> => {
  const saved = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  const wanted = ((await headers()).get("accept-language") ?? "").split(",").map((l) => l.trim().slice(0, 2).toLowerCase());
  return wanted.find(isLocale) ?? "en";
});
export const getI18n = cache(async () => makeI18n(await getLocale()));

/** For a page's `generateMetadata`. */
export const pageTitle = (title: string) => async () => ({ title: (await getI18n()).t(title) });
