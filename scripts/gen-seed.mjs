// Ghi file SQL khởi tạo từ seed-data.
//   node scripts/gen-seed.mjs          → .wrangler/seed.sql, người dùng giả (chạy trên máy)
//   node scripts/gen-seed.mjs --prod   → .wrangler/seed-prod.sql, người dùng thật (D1 trên Cloudflare)
import { mkdirSync, writeFileSync } from "node:fs";
import { buildSeedStatements } from "../worker/db/seed-sql.ts";

const prod = process.argv.includes("--prod");
const out = prod ? ".wrangler/seed-prod.sql" : ".wrangler/seed.sql";
mkdirSync(".wrangler", { recursive: true });
const statements = buildSeedStatements({ users: prod ? "prod" : "dev" });
writeFileSync(out, statements.join("\n") + "\n", "utf8");
console.log(`Đã ghi ${out} (${statements.length} câu lệnh, người dùng ${prod ? "thật" : "giả"}).`);
