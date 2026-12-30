import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

// count() and sum() come back as bigint/numeric strings. Our totals stay far below 2^53.
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1700, Number);

type Database = NodePgDatabase<typeof schema>;
const store = globalThis as unknown as { bayPool?: pg.Pool; bayDb?: Database };

export function getPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  return (store.bayPool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 }));
}
export function getDb(): Database {
  return (store.bayDb ??= drizzle(getPool(), { schema }));
}
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export * from "./schema";
