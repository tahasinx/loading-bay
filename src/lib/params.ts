/** Turns a route segment into a database id, or 0 when it cannot be one. */
export const toId = (text: string) => (/^\d{1,9}$/.test(text) ? Number(text) : 0);
