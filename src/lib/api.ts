import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, users } from "@/db";
import { RuleError } from "@/lib/errors";
import { keyOwner } from "@/services/people";
import type { User } from "./permissions";

const fail = (status: number, error: string) => Response.json({ error }, { status });
/** Other systems work in the name of the first manager. The answer to a broken rule is always 422 with a sentence. */
export async function withKey(request: Request, work: (user: User) => Promise<Response>) {
  const key = /^Bearer (lb_[\w-]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key || !(await keyOwner(key))) return fail(401, "Send a valid key as Authorization: Bearer lb_...");
  const [user] = await getDb().select().from(users).where(eq(users.role, "manager")).orderBy(asc(users.id)).limit(1);
  try { return await work(user!); } catch (e) {
    if (e instanceof RuleError) return fail(422, e.message);
    if (e instanceof z.ZodError) return fail(400, `${e.issues[0]!.path.join(".") || "body"}: ${e.issues[0]!.message}`);
    if (e instanceof SyntaxError) return fail(400, "The body is not valid JSON.");
    console.error(e);
    return fail(500, "Something went wrong here. Nothing was saved.");
  }
}
export { fail };
