// Xóa cơ sở dữ liệu D1 giả lập trên máy (chỉ thư mục .wrangler/state/v3/d1).
import { rmSync } from "node:fs";

rmSync(".wrangler/state/v3/d1", { recursive: true, force: true });
console.log("Đã xóa D1 trên máy.");
