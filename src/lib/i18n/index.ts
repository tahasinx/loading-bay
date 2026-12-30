import { ZONE } from "../format";
import { bn } from "./bn";
import { asMessage, type Params, type Text, type Value } from "./message";

export const LOCALES = ["en", "bn"] as const;
export type Locale = (typeof LOCALES)[number];
export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);
export const LANGUAGE_NAME: Record<Locale, string> = { en: "English", bn: "বাংলা" };

/** Marks English text for translation where it is only stored for later, such as in a table of labels. */
export const k = (text: string) => text;

const BANGLA = "০১২৩৪৫৬৭৮৯";
const toBangla = (text: string) => text.replace(/\d/g, (d) => BANGLA[Number(d)]!);
/** Lets people type numbers with either set of digits. */
export const toLatin = (text: string) => text.replace(/[০-৯]/g, (d) => String(BANGLA.indexOf(d)));

/** "1 orders are" becomes "1 order is". Bangla does not need this. */
const one = (text: string) => text.replace(/(?<![\d.,])1 (order|parcel|piece|place|line|minute|metre|day|item|litre)s( are| wait)?\b/g, (_, word: string, verb?: string) => `1 ${word}${verb === " are" ? " is" : verb ? `${verb}s` : ""}`);

/** Everything a screen needs to speak one language. Works the same on the server and in the browser. */
export function makeI18n(locale: Locale) {
  const digits = locale === "bn" ? toBangla : (s: string) => s;
  const dates = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { timeZone: ZONE, ...options });
  const [day, short, clock, weekday] = [dates({ day: "numeric", month: "short", year: "numeric" }), dates({ day: "numeric", month: "short" }), dates({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), dates({ weekday: "short" })];
  const when = (d: Date | string) => (typeof d === "string" ? new Date(d.length === 10 ? `${d}T12:00:00+06:00` : d) : d);
  const grouped = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
  const n = (value: number) => digits(grouped.format(value));
  const show = (v: Value): string => (typeof v === "string" ? v : typeof v === "number" ? n(v) : "date" in v ? day.format(when(v.date)) : "");
  function t(text: Text, params: Params = {}): string {
    const message = asMessage(text), values = { ...message.params, ...params };
    const said = ((locale === "bn" && bn[message.key]) || message.key).replace(/\{(\w+)\}/g, (whole, name: string) => (values[name] === undefined ? whole : show(values[name])));
    return locale === "en" ? one(said) : said;
  }
  return {
    locale, t, n,
    date: (d: Date | string) => day.format(when(d)), shortDate: (d: Date | string) => short.format(when(d)), weekday: (d: Date | string) => weekday.format(when(d)),
    time: (d: Date | string) => clock.format(when(d)), moment: (d: Date | string) => `${short.format(when(d))}, ${clock.format(when(d))}`,
    percent: (share: number) => `${n(Math.round(share * 1000) / 10)}%`,
    weight: (grams: number) => (grams >= 1000 ? t("{n} kg", { n: grams / 1000 }) : t("{n} g", { n: grams })),
  };
}
export type I18n = ReturnType<typeof makeI18n>;
