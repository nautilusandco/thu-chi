/**
 * Cơ sở dữ liệu SQLite trong bộ nhớ (node:sqlite) chạy đúng migration + seed như D1,
 * dùng Drizzle sqlite-proxy để code nghiệp vụ chạy y như trên Cloudflare.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import type { AppDb } from "../../worker/db/client.ts";
import * as schema from "../../worker/db/schema.ts";
import { buildSeedStatements } from "../../worker/db/seed-sql.ts";

export function createTestDb(): { db: AppDb; raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  const dir = join(process.cwd(), "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(join(dir, f), "utf8").split("--> statement-breakpoint")) {
      if (stmt.trim()) raw.exec(stmt);
    }
  }
  for (const stmt of buildSeedStatements({ users: "dev" })) raw.exec(stmt);
  // Nguồn cá nhân riêng từng người đã thay bằng Sổ ngoài (tắt trong seed); test cũ vẫn dùng chúng.
  raw.exec(`UPDATE money_source SET active = 1 WHERE owner = 'personal'`);

  const db = drizzle(
    async (sql, params, method) => {
      const st = raw.prepare(sql);
      if (method === "run") {
        st.run(...(params as never[]));
        return { rows: [] };
      }
      st.setReturnArrays(true);
      if (method === "get") return { rows: (st.get(...(params as never[])) ?? undefined) as never };
      return { rows: st.all(...(params as never[])) as never };
    },
    { schema },
  ) as unknown as AppDb;
  return { db, raw };
}
