# Tiến độ và kế hoạch phát triển

File này theo dõi app đã làm tới đâu và việc gì làm tiếp. **Mỗi module phát triển trong một phiên (session) Claude Code riêng.** Phiên nào xong việc thì cập nhật file này trong cùng commit.

- Chức năng đầy đủ: [note.md](../note.md) (mã module M1–M18 dùng ở dưới lấy từ mục 6 của note).
- Design: [DESIGN.md](DESIGN.md). Deploy: [DEPLOY.md](DEPLOY.md).
- Bản thật: https://accountant.nautilusco.net · Code: https://github.com/nautilusandco/thu-chi (nhánh `master`).

Cập nhật lần cuối: 06/12/2026, thêm S15 (đăng xuất, đổi Quán → Cửa hàng), Q7.

---

## 1. Đã xong

| Bước | Nội dung | Module | Ngày |
|---|---|---|---|
| 1a | Khung app, cơ sở dữ liệu (21 bảng), dữ liệu khởi tạo TT133, phân quyền, đăng nhập giả khi phát triển | — | 05/12/2026 |
| 1b | Nhập khoản chi (VAT, TK gợi ý, ngưỡng 5 triệu, cảnh báo), nộp chứng từ nhiều file, đọc XML hóa đơn, hộp chứng từ, duyệt / yêu cầu bổ sung, trao đổi, lịch sử | M1, M10 | 05/12/2026 |
| Deploy | Cloudflare Workers + D1 + R2, Cloudflare Access (mã email), tên miền accountant.nautilusco.net | — | 05/12/2026 |
| 1c | Sổ theo từng nguồn tiền, số dư chạy, dòng tự sinh từ khoản chi, phiếu thu/chi ghi tay, số phiếu PT/PC, chuyển tiền | M2, M3, M14 | 05/12/2026 |
| 1d | Tổng quan quản trị / công ty, tiền của từng người sáng lập, việc cần làm (chờ duyệt, thiếu chứng từ, chờ hóa đơn…), sửa cấu hình (cài đặt, nguồn tiền, danh mục, TK, quán, người, người dùng) | M7, M8, M15, M16, M9 | 05/12/2026 |
| S9 | Quỹ ngoài sổ chung: một nguồn tiền mặt ngoài sổ (owner `off_book`), không chia theo người sáng lập, kế toán không thấy; khoản chi từ quỹ luôn ngoài sổ; cho chi âm và báo đỏ; chặn chuyển tiền công ty vào quỹ | M16 | 06/12/2026 |
| S9b | Gộp 4 nguồn tiền cá nhân (TK, tiền mặt từng người) vào một "Sổ ngoài"; Sổ ngoài ghi sổ công ty được (Có 3388, công ty nợ người mua / người chi); hoàn tiền sáng lập bằng phiếu chi Hoàn ứng có tên người | M16 | 06/12/2026 |

**Đã có sẵn, ghi lại cho rõ:**
- **Tải chứng từ trên điện thoại** (Hộp chứng từ, form nhập khoản chi, chi tiết khoản chi): nút **Chụp ảnh** mở thẳng camera sau của điện thoại (`<input capture="environment">`, dùng app camera của máy nên không hỏi quyền camera); nút **Chọn file / Thêm file** mở thư viện ảnh hoặc file (PDF, XML). Ảnh được nén về cạnh dài 2000px, JPEG 80% trước khi gửi (`src/lib/compress.ts`). Trên máy tính, nút Chụp ảnh chỉ mở hộp chọn file. Giới hạn: mỗi lần bấm chụp được một ảnh; ảnh HEIC trên Chrome không nén được, gửi nguyên file.
- **Nhiều tài khoản ngân hàng công ty:** mỗi tài khoản là một nguồn tiền loại "Ngân hàng" (Cấu hình → Nguồn tiền → thêm), có tên ngân hàng, số tài khoản và sổ riêng (M3). Không giới hạn số tài khoản.

**Chưa làm trong các module đã có:** xuất ZIP chứng từ (M10), in phiếu thu/chi và xuất sổ quỹ Excel/PDF theo TT133 (M2), kiểm kê quỹ (bảng `cash_count` có sẵn, chưa có giao diện), sửa "Phân loại thu chi" (chỉ xem), biểu đồ ở Tổng quan (hiện là bảng số).

---

## 2. Kế hoạch: mỗi dòng là một phiên

Thứ tự gợi ý. Cột "Cần trước" là việc phải xong (hoặc câu hỏi phải chốt) trước khi mở phiên.

| # | Phiên | Module | Nội dung chính | Cần trước | Trạng thái |
|---|---|---|---|---|---|
| S15 | Đăng xuất, Quán → Cửa hàng | 1e · M9 | Nút **Đăng xuất** cho bản thật (về `/cdn-cgi/access/logout` của Cloudflare Access; bản dev giữ "Đổi người"); đổi chữ "Quán" thành "Cửa hàng" ở giao diện, thông báo lỗi, dữ liệu khởi tạo **và dữ liệu đang có trên D1 thật** (ví dụ nhóm danh mục "Setup quán", "Quán 1") bằng migration; thêm thuộc tính cửa hàng (xem Q7). Sửa tên, địa chỉ đã có ở Cấu hình → tab "Quán và người" | Q7 | Chưa làm |
| S1 | Chuyển dữ liệu Excel | 1e | Script đọc 3 file Excel cũ, bỏ dòng "Ví dụ", nhập vào D1 thật; đối chiếu tổng với file 3 (note §11) | Q1 | Chưa làm |
| S2 | Sao lưu | 1e | Xuất D1 định kỳ ra R2 (Cron Trigger), hướng dẫn khôi phục; ghi rõ Time Travel 7 ngày của gói miễn phí | — | Chưa làm |
| S3 | Đăng nhập Microsoft 365 | 1e | Entra ID trong Cloudflare Access (DEPLOY.md mục 2e); giữ mã email làm dự phòng | Quản trị viên M365 | Chưa làm |
| S4 | Hóa đơn từ email | 2 · M10 | Đọc invoice@nautilusco.net qua Microsoft Graph, tải XML/PDF vào hộp chứng từ, chống trùng | Q6 | Chưa làm |
| S5 | In phiếu, xuất sổ | 2 · M2, M3 | In phiếu thu/chi theo mẫu (người nhận ký), xuất sổ quỹ / sổ ngân hàng Excel, PDF theo TT133 | — | Chưa làm |
| S6 | Doanh thu ngày, két quán | 2 · M12 | Phiếu doanh thu theo quán (tiền mặt → két, chuyển khoản → ngân hàng), tách VAT đầu ra, kiểm đếm két cuối ngày, nhắc két quá hạn mức | Q4, Q5 | Chưa làm |
| S7 | Tạm ứng nhân viên | 2 · M13 | Cấp tạm ứng, nhân viên chi, quyết toán, cảnh báo tồn lâu / quá hạn mức | Q4 | Chưa làm |
| S8 | Hạch toán, đối chiếu | 2 · M4, M5 | Đánh dấu đã hạch toán + khóa dòng, mở khóa; đối chiếu nhật ký chi với sổ, ngân hàng với sao kê; xuất Excel cho phần mềm kế toán | — | Chưa làm |
| S10 | Tài sản, CCDC, trả trước | 3 · M6 | Khấu hao TSCĐ, phân bổ 242 / CCDC theo tháng | — | Chưa làm |
| S11 | Công nợ | 3 · M11 | Nhà cung cấp (331), người trả hộ (3388), tạm ứng (141) | S7 | Chưa làm |
| S12 | Lãi lỗ, dòng tiền | 3 · M17 | Doanh thu − chi phí theo quán và tháng; dòng tiền vào/ra | S6 | Chưa làm |
| S13 | Thuế | 3 · M18 | VAT đầu ra, đầu vào được khấu trừ, đầu vào bị loại (tiền mặt ≥ 5 triệu, không HĐ), bảng kê 01/TNDN | S6 | Chưa làm |
| S14 | Ngân sách, thông báo | 3 | Ngân sách theo kỳ (bảng `budget` có sẵn), thông báo Teams, tải sao kê ngân hàng | — | Chưa làm |

Khi bắt đầu một phiên: đổi "Trạng thái" thành "Đang làm" và ghi tên nhánh. Khi xong: chuyển dòng lên mục 1.

---

## 3. Câu hỏi còn mở (note §12)

| # | Câu hỏi | Ảnh hưởng |
|---|---|---|
| Q1 | Khoản giai đoạn A mặc định giữ ngoài sổ hay chờ chuyển vào sổ công ty? Hiện tại app mặc định **ghi sổ, công ty nợ lại người trả (3388)** | S1, M16 |
| Q2 | Mỗi người sáng lập góp vốn bao nhiêu? | M16 |
| Q4 | Hạn mức két mỗi quán, hạn mức tạm ứng mỗi nhân viên? | S6, S7 |
| Q5 | Doanh thu lấy từ file máy POS hay nhập tay tổng mỗi ngày? | S6 |
| Q6 | invoice@ là hộp thư người dùng hay hộp thư dùng chung? Ai là quản trị viên M365? | S3, S4 |
| Q7 | Cửa hàng cần thêm thuộc tính gì ngoài tên, địa chỉ, người quản lý, đang dùng / ngừng? (Ví dụ: mã viết tắt, số điện thoại, ngày khai trương, trạng thái đang setup / đang mở / đã đóng, mã số địa điểm kinh doanh) | S15 |
| — | Email của kế toán (thêm ở Cấu hình → Người dùng **và** trong policy Cloudflare Access) | Kế toán bắt đầu dùng |

---

## 4. Hướng dẫn cho mỗi phiên

Đọc mục này trước khi viết code.

**Đọc trước:** `note.md` (mục của module), `docs/DESIGN.md`, file này. Code mẫu nên theo: `worker/repo/ledger.ts` (nghiệp vụ + quyền), `test/ledger-api.test.ts` (test qua API), `src/pages/Ledger.tsx` (giao diện).

**Quy ước:**
- Giao diện tiếng Việt. Màu chỉ thang xám (Chronicle); màu đỏ `text-negative` chỉ dùng cho số dư âm. Nút đen bo 4px, thẻ bo 8px viền `#e2e2e2`, tab gạch chân.
- Tiền là số nguyên đồng. VAT làm tròn nửa lên như Excel (`shared/calc.ts`).
- Mọi truy vấn khoản chi đi qua `expenseFilters` / `expenseScope`; sổ tiền đi qua `moneySourceLedgerScope`. Người không phải sáng lập **không bao giờ** thấy khoản ngoài sổ hay tiền cá nhân. Viết test cho điều này ở mỗi module mới.
- Không xóa cứng: xóa mềm (`deletedAt`) hoặc tắt (`active`). Phiếu có số thì hủy, giữ số.
- Ghi `writeAudit` cho mọi thay đổi. Sửa bản ghi dùng `version` để chống ghi đè (trả 409).
- Lỗi trả tiếng Việt (zod đã đặt locale `vi`).

**Lệnh** (thư mục có ký tự `&`, nên script gọi `node node_modules/...`, không dùng `npx`):

| Việc | Lệnh |
|---|---|
| Chạy trên máy | `npm run dev` (http://localhost:5173, chọn người dùng giả) |
| Test, kiểm kiểu | `npm test`, `npm run typecheck` |
| Đổi cấu trúc dữ liệu | sửa `worker/db/schema.ts` → `npm run db:generate` → `npm run db:migrate:local` |
| Deploy | `npm run db:migrate:remote` (nếu có migration) rồi `npm run deploy` |

**Khi xong một phiên:** test và typecheck đạt, chạy thử trong trình duyệt (máy tính và điện thoại), cập nhật file này, commit. Có migration thì chạy `db:migrate:remote` **trước** khi deploy. Hai phiên chạy song song không sửa cùng file; nếu cùng đụng `worker/app.ts` (thêm route) hay `src/App.tsx` (thêm trang) thì phiên sau rebase và giữ cả hai.
