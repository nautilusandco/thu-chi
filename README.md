# Thu Chi F&B

Web app quản lý thu chi và hạch toán cho chuỗi F&B. Mô tả chức năng: [note.md](note.md). Design: [docs/DESIGN.md](docs/DESIGN.md). Tiến độ và kế hoạch: [docs/ROADMAP.md](docs/ROADMAP.md). Deploy: [docs/DEPLOY.md](docs/DEPLOY.md).

## Công nghệ

- **Giao diện:** React + Vite, Tailwind (design Chronicle)
- **API:** Hono trên Cloudflare Workers
- **Dữ liệu:** Cloudflare D1 (SQLite) + Drizzle ORM
- **File:** Cloudflare R2
- **Đăng nhập:** Cloudflare Access + Microsoft 365

Khi phát triển, D1 và R2 chạy giả lập trên máy (thư mục `.wrangler/`). Chưa cần tài khoản Cloudflare.

## Chạy trên máy

Cần Node 24 trở lên.

```powershell
npm install
copy .dev.vars.example .dev.vars
npm run db:migrate:local
npm run db:seed:local
npm run dev
```

Mở http://localhost:5173 rồi chọn một người dùng giả (2 sáng lập, 1 kế toán).

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy app (giao diện + API) |
| `npm test` | Chạy test |
| `npm run typecheck` | Kiểm tra kiểu |
| `npm run db:generate` | Sinh migration sau khi sửa `worker/db/schema.ts` |
| `npm run db:reset:local` | Xóa và tạo lại D1 trên máy |

Tên thư mục có ký tự `&` làm hỏng lệnh shim của npm trên Windows, nên các script gọi công cụ trực tiếp bằng `node node_modules/...`.

## Cấu trúc

- `worker/db/schema.ts`: lược đồ cơ sở dữ liệu
- `worker/db/seed-data.ts`: dữ liệu khởi tạo (danh mục, tài khoản TT 133, nguồn tiền)
- `worker/lib/permissions.ts`: phân quyền. Mọi truy vấn khoản chi, nguồn tiền, chứng từ đều phải đi qua các hàm `*Scope`.
- `worker/lib/auth.ts`: xác định người dùng (Cloudflare Access JWT, hoặc đăng nhập giả khi `APP_ENV=development`)
- `worker/app.ts`: các route API
- `src/`: giao diện
- `shared/`: code dùng chung (định dạng tiền và ngày, nhãn tiếng Việt)
- `test/`: test, chạy trên SQLite của Node với cùng migration

## Bảo mật

- **Mặc định production:** `APP_ENV` trong `wrangler.jsonc` là `production`, nên bản deploy bắt buộc qua Cloudflare Access. Đăng nhập giả chỉ bật khi file `.dev.vars` (không đưa lên git) đặt `APP_ENV=development`.
- **Dữ liệu ngoài sổ và tiền cá nhân:** chỉ vai trò Sáng lập thấy, kể cả trong tổng số. Có test kiểm tra (`test/permissions.test.ts`).
