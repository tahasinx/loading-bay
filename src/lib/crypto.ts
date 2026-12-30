import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

function secret() {
  const value = process.env.APP_SECRET;
  if (!value || value.length < 32) throw new Error("APP_SECRET must be set to at least 32 characters");
  return value;
}
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

export function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function checkPassword(password: string, stored: string) {
  const [salt = "", hash = ""] = stored.split(":");
  return same(scryptSync(password, salt, 64), Buffer.from(hash, "hex"));
}

const sign = (text: string) => createHmac("sha256", secret()).update(text).digest();
export function seal(userId: number, expiresAt: number) {
  const body = `${userId}.${expiresAt}`;
  return `${body}.${sign(body).toString("base64url")}`;
}
/** Returns who the session belongs to, or null when the token is forged, malformed or expired. */
export function unseal(token: string, now = Date.now()) {
  const [id, expires, mac] = token.split(".");
  if (!id || !expires || !mac) return null;
  if (!same(sign(`${id}.${expires}`), Buffer.from(mac, "base64url"))) return null;
  return Number(expires) > now ? { userId: Number(id), expiresAt: Number(expires) } : null;
}
