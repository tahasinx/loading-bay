import { sql } from "drizzle-orm";
import { counters, getDb, log, type Tx } from "@/db";
import { RuleError } from "@/lib/errors";
import { asMessage, type Text } from "@/lib/i18n/message";
import { can, type Permission, type User } from "@/lib/permissions";

/** Everything a piece of work needs: one transaction, who is doing it, and when. */
export type Ctx = { tx: Tx; user: User; at: Date };
export const transact = <T,>(user: User, work: (ctx: Ctx) => Promise<T>, at = new Date()) => getDb().transaction((tx) => work({ tx, user, at }));

export function need(ctx: Ctx, permission: Permission) {
  if (!can(ctx.user, permission)) throw new RuleError("Your role does not allow this. Ask a manager.");
}
/** The counter row stays locked until commit, so numbers have no gaps and no duplicates. */
export async function nextNo({ tx }: Ctx, prefix: string) {
  const [row] = await tx.insert(counters).values({ prefix, last: 1001 }).onConflictDoUpdate({ target: counters.prefix, set: { last: sql`${counters.last} + 1` } }).returning();
  return `${prefix}-${row!.last}`;
}
export async function note(ctx: Ctx, doc: string, action: Text) {
  await ctx.tx.insert(log).values({ at: ctx.at, userId: ctx.user.id, doc, action: asMessage(action).key, params: asMessage(action).params });
}
export const must = <T,>(row: T | undefined): T => { if (row === undefined) throw new RuleError("This no longer exists. Reload the page."); return row; };
