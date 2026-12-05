// Ghi file .wrangler/seed.sql từ dữ liệu khởi tạo. Thêm --no-dev-users để bỏ người dùng giả.
import { mkdirSync, writeFileSync } from "node:fs";
import { buildSeedStatements } from "../worker/db/seed-sql.ts";

const dev = !process.argv.includes("--no-dev-users");
mkdirSync(".wrangler", { recursive: true });
const statements = buildSeedStatements({ devUsers: dev });
writeFileSync(".wrangler/seed.sql", statements.join("\n") + "\n", "utf8");
console.log(`Đã ghi .wrangler/seed.sql (${statements.length} câu lệnh${dev ? ", có người dùng giả" : ""}).`);
