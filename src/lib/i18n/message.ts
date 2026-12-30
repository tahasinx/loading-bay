/**
 * A sentence to be shown later in the reader's language. The English text is the key, and
 * the values stay raw so that numbers, money and dates are formatted for whoever reads them.
 */
export type Value = string | number | { date: string };
export type Params = Record<string, Value>;
export type Message = { key: string; params: Params };
export type Text = string | Message;

export const m = (key: string, params: Params = {}): Message => ({ key, params });
export const asMessage = (text: Text): Message => (typeof text === "string" ? m(text) : text);
