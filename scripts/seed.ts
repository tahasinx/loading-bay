import { getPool } from "../src/db";
import { DEMO_PASSWORD } from "../src/db/demo-accounts";
import { seedDemo, wipe } from "../src/db/demo";

const { rows } = await getPool().query("select count(*) as n from users");
if (rows[0].n > 0 && !process.argv.includes("--reset")) {
  console.log("The database already has data. Run with --reset to erase it and start again.");
} else {
  await wipe();
  await seedDemo();
  console.log(`Demo warehouse ready. Sign in as manager@demo.test with password ${DEMO_PASSWORD}`);
}
await getPool().end();
