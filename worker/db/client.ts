import { drizzle } from "drizzle-orm/d1";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema.ts";

/** Kiểu chung cho mọi driver SQLite bất đồng bộ (D1 khi chạy, node:sqlite khi test). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AppDb = BaseSQLiteDatabase<"async", any, typeof schema>;

export function getDb(d1: D1Database): AppDb {
  return drizzle(d1, { schema });
}

export { schema };
