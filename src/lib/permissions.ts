export type Role = "manager" | "floor" | "driver";
export type User = { id: number; name: string; role: Role };
const RULES = { plan: ["manager"], work: ["manager", "floor"], drive: ["manager", "driver"], see: ["manager", "floor"] } satisfies Record<string, Role[]>;
export type Permission = keyof typeof RULES;
export const can = (user: { role: Role }, p: Permission) => (RULES[p] as Role[]).includes(user.role);
/** Where a person starts after signing in. */
export const HOME: Record<Role, string> = { manager: "/board", floor: "/pick", driver: "/drive" };
