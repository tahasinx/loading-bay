import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, users } from "@/db";
import { seal, unseal } from "./crypto";
import { can, HOME, type Permission } from "./permissions";

const COOKIE = "loading_bay";
const LIFE = 10 * 3_600_000;

export async function startSession(userId: number) {
  const expires = Date.now() + LIFE;
  (await cookies()).set(COOKIE, seal(userId, expires), {
    httpOnly: true, sameSite: "lax", path: "/", expires: new Date(expires),
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
  });
}
export const endSession = async () => (await cookies()).delete(COOKIE);

/** The role is read from the database each time, so a role change takes effect at once. */
export const findUser = cache(async () => {
  const session = unseal((await cookies()).get(COOKIE)?.value ?? "");
  if (!session) return null;
  const [user] = await getDb().select().from(users).where(eq(users.id, session.userId));
  if (!user?.active) return null;
  // A new password signs out every session that began before it.
  if (user.passwordChangedAt && session.expiresAt - LIFE < user.passwordChangedAt.getTime()) return null;
  return { id: user.id, name: user.name, role: user.role };
});
export async function currentUser() {
  return (await findUser()) ?? redirect("/login");
}
export async function allow(permission: Permission) {
  const user = await currentUser();
  return can(user, permission) ? user : redirect(HOME[user.role]);
}
