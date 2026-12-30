import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getDb, getPool, users } from "../src/db";
import { transact } from "../src/services/context";
import { saveSite, saveUser } from "../src/services/people";

await migrate(getDb(), { migrationsFolder: "drizzle" });
const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
// A new warehouse starts with one manager and racks that can be changed in the settings.
if (email && password && (await getDb().select().from(users).limit(1)).length === 0) {
  await transact({ id: 0, name: "Setup", role: "manager" }, (c) => saveUser(c, { name: "Manager", email, password, role: "manager", active: true }));
  const [me] = await getDb().select().from(users);
  await transact({ id: me!.id, name: me!.name, role: "manager" }, (c) => saveSite(c, { name: "Warehouse", aisles: 4, bays: 20, levels: 4, bayMetres: 1.4, aisleMetres: 3.6, totesPerCart: 6, toteLitres: 45 }));
  console.log(`Signed up ${email}.`);
}
await getPool().end();
console.log("Database is up to date.");
