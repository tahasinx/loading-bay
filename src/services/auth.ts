import { eq, sql } from "drizzle-orm";
import { getDb, users } from "@/db";
import { checkPassword, hashPassword } from "@/lib/crypto";
import { RuleError } from "@/lib/errors";

const MAX_ATTEMPTS = 5;
const WRONG = "That email and password do not match.";
const decoy = hashPassword("not a real password");

export async function signIn(email: string, password: string) {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.email, email.trim().toLowerCase()));
  // Hash even when there is no such user, so timing does not reveal which emails exist.
  const ok = checkPassword(password, user?.passwordHash ?? decoy);
  if (!user?.active) throw new RuleError(WRONG);
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new RuleError("Too many wrong passwords. Try again in 15 minutes.");
  if (!ok) {
    await db.update(users).set({
      failedLogins: sql`case when ${users.failedLogins} + 1 >= ${MAX_ATTEMPTS} then 0 else ${users.failedLogins} + 1 end`,
      lockedUntil: sql`case when ${users.failedLogins} + 1 >= ${MAX_ATTEMPTS} then now() + interval '15 minutes' else null end`,
    }).where(eq(users.id, user.id));
    throw new RuleError(WRONG);
  }
  await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, user.id));
  return user;
}
