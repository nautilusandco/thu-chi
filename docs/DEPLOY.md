# Đưa app lên accountant.nautilusco.net

Bốn bước, theo thứ tự. Mỗi bước ghi rõ **ai làm** và **cần gửi lại gì** cho Claude.

| Bước | Ai làm | Gửi lại cho Claude |
|---|---|---|
| 1. GitHub | Anh tạo repo, Claude push code | Link repo |
| 2. Cloudflare (D1, R2, Access) | Anh | `database_id`, team domain, AUD tag, 3 email |
| 3. Cấu hình + deploy | Claude (anh chỉ đăng nhập wrangler) | — |
| 4. Tự deploy khi push | Anh bấm nối trên dashboard | — |

Chi phí dự kiến: 0 đ. Gói miễn phí của Workers, D1, R2 (10 GB) và Zero Trust (tới 50 người) là đủ.
Riêng R2 và Zero Trust **có thể** yêu cầu thêm thẻ thanh toán khi bật, dù không bị trừ tiền nếu dùng trong hạn mức.

---

## Bước 1. GitHub

**Anh làm:**

1. Đăng nhập GitHub, vào https://github.com/new
2. Điền:
   - Repository name: `thu-chi-fnb`
   - Chọn **Private**
   - **Không** tick "Add a README", không chọn .gitignore hay license (repo phải trống)
3. Bấm **Create repository**, copy link dạng `https://github.com/<tên-anh>/thu-chi-fnb.git` gửi Claude.

**Claude làm:** commit phần 1b, gắn remote, push nhánh `master`.

Lần push đầu, Windows sẽ bật cửa sổ **Git Credential Manager** để đăng nhập GitHub trong trình duyệt. Anh tự đăng nhập, Claude không cần mật khẩu.

> File `.dev.vars` và thư mục `.wrangler/` (dữ liệu thử trên máy) đã nằm trong `.gitignore`, không bị đưa lên GitHub.

---

## Bước 2. Cloudflare

Đăng nhập https://dash.cloudflare.com bằng tài khoản đang quản lý DNS của nautilusco.net.

### 2a. Cho phép wrangler thao tác trên tài khoản

Chạy trong thư mục dự án (trình duyệt sẽ mở trang xin quyền, bấm **Allow**):

```powershell
npm run wrangler -- login
```

Kiểm tra đã đăng nhập đúng tài khoản:

```powershell
npm run wrangler -- whoami
```

### 2b. Tạo cơ sở dữ liệu D1

```powershell
npm run wrangler -- d1 create thu-chi-fnb --location apac
```

Kết quả có dòng `"database_id": "xxxxxxxx-xxxx-..."`. **Gửi dòng đó cho Claude.**

### 2c. Bật R2 và tạo bucket lưu chứng từ

1. Dashboard → **R2 Object Storage** → bật R2 (đây là chỗ có thể phải thêm thẻ; gói miễn phí 10 GB).
2. Tạo bucket, cách nào cũng được:
   - Trên dashboard: **Create bucket** → tên `thu-chi-fnb-files` → Location: **Asia-Pacific (APAC)**
   - Hoặc lệnh:

     ```powershell
     npm run wrangler -- r2 bucket create thu-chi-fnb-files --location apac
     ```

Bucket để **riêng tư** (không bật Public access, không gắn domain cho bucket). File chỉ tải qua app, có kiểm quyền.

### 2d. Zero Trust: chọn team và gói Free

1. Dashboard → **Zero Trust**.
2. Lần đầu sẽ hỏi **team name**, ví dụ `nautilus`. Team domain sẽ là `nautilus.cloudflareaccess.com`. **Gửi team domain cho Claude.**
3. Chọn gói **Free** (tới 50 người dùng).

### 2e. Cách đăng nhập

Vào **Zero Trust → Settings → Authentication → Login methods**.

- **One-time PIN** (mã gửi qua email) thường đã bật sẵn. Cách này đủ dùng ngay, kể cả cho kế toán dùng Gmail. **Khuyên bắt đầu bằng cách này.**
- **Microsoft 365 / Entra ID** (tùy chọn, làm sau cũng được) để 2 anh bấm "Đăng nhập bằng Microsoft":
  1. Vào https://entra.microsoft.com → **App registrations → New registration**
     - Name: `Cloudflare Access`
     - Supported account types: *Accounts in this organizational directory only*
     - Redirect URI: **Web** → `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`
  2. Trang **Overview** của app: copy **Application (client) ID** và **Directory (tenant) ID**.
  3. **Certificates & secrets → New client secret** → copy **Value** (chỉ hiện một lần).
  4. **API permissions → Add → Microsoft Graph → Delegated**: `openid`, `email`, `profile`, `offline_access`, `User.Read` → bấm **Grant admin consent**.
  5. Quay lại Cloudflare: Login methods → **Add new → Azure AD**, dán 3 giá trị trên → Save → **Test**.

  Client secret có hạn (mặc định 6–24 tháng). Ghi lịch gia hạn, hết hạn thì đăng nhập Microsoft sẽ lỗi (vẫn còn One-time PIN dự phòng).

### 2f. Tạo ứng dụng Access bảo vệ tên miền

**Zero Trust → Access → Applications → Add an application → Self-hosted**

- Application name: `Thu Chi`
- Session duration: `7 days` (đăng nhập lại mỗi tuần; dài hơn thì tiện hơn trên điện thoại nhưng kém an toàn hơn)
- Public hostname: subdomain `accountant`, domain `nautilusco.net`, path để trống
- Policy:
  - Name: `Nhóm sáng lập và kế toán`
  - Action: **Allow**
  - Include → **Emails** → nhập 3 email (2 anh + kế toán)
- Login methods: tick One-time PIN (và Azure AD nếu đã làm 2e)
- Save

Mở lại ứng dụng vừa tạo, tìm **Application Audience (AUD) Tag** (chuỗi dài 64 ký tự). **Gửi AUD cho Claude.**

Chưa có bản deploy thì mở tên miền sẽ báo lỗi; như vậy là bình thường.

### 2g. Gửi cho Claude

- `database_id` của D1
- Team domain, ví dụ `nautilus.cloudflareaccess.com`
- AUD tag
- 3 email và vai trò: ai là sáng lập (Toàn, Thanh), ai là kế toán.
  Email phải **trùng** email dùng để đăng nhập ở bước 2e, vì app nhận người theo email.

---

## Bước 3. Cấu hình và deploy (Claude làm)

1. Sửa `wrangler.jsonc`:
   - điền `database_id`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`
   - gắn custom domain `accountant.nautilusco.net` (Cloudflare tự tạo DNS và chứng chỉ HTTPS)
   - tắt địa chỉ `*.workers.dev` và preview URL, để chỉ còn một cửa vào qua Access
2. Tạo dữ liệu khởi tạo bản thật: hệ thống tài khoản, danh mục, nguồn tiền và 3 người dùng thật (không có người dùng giả).
3. Chạy migrate và nạp dữ liệu lên D1 thật (`--remote`).
4. `npm run build` rồi `wrangler deploy`.
5. Thêm script `deploy` và `db:migrate:remote` vào `package.json` để lần sau chạy một lệnh.

**Anh kiểm tra:** mở https://accountant.nautilusco.net trên máy tính và điện thoại, đăng nhập, thử nhập một khoản chi và tải một chứng từ. Kế toán đăng nhập thử bằng email của mình.

Nếu email đăng nhập được qua Access nhưng không có trong app, app sẽ báo không có quyền. Đó là lớp chặn thứ hai, đúng ý đồ.

---

## Bước 4. Tự deploy khi push lên GitHub

Dùng **Workers Builds** có sẵn của Cloudflare (không cần GitHub Actions).

1. Dashboard → **Workers & Pages** → chọn worker `thu-chi-fnb` → **Settings → Build** → **Connect**.
2. Cài **Cloudflare GitHub App**, chỉ cho phép repo `thu-chi-fnb`.
3. Cấu hình:
   - Branch: `master`
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
   - Biến môi trường build: `NODE_VERSION` = `24`
4. Save. Từ đó mỗi lần push lên `master`, Cloudflare tự build và deploy (xem log ở tab **Deployments**).

**Migrate cơ sở dữ liệu vẫn chạy tay**, không đưa vào deploy tự động. Khi một bước có đổi cấu trúc dữ liệu, Claude sẽ nhắc và chạy `db:migrate:remote` trước khi push. Như vậy không có chuyện code mới chạy trên bảng cũ, hay migrate lỗi giữa chừng mà không ai biết.

---

## Sau khi lên mạng

- **Sao lưu:** D1 có Time Travel, khôi phục về một thời điểm trong quá khứ (gói miễn phí giữ 7 ngày). Xuất bản sao định kỳ ra file sẽ làm ở bước 1e.
- **Thêm/bớt người:** thêm email vào policy ở bước 2f **và** thêm người dùng trong app (hiện Claude thêm giúp; màn hình quản lý người dùng sẽ có sau). Nghỉ việc thì xóa ở cả hai chỗ.
- **Dữ liệu thử trên máy** không bị đưa lên; bản thật bắt đầu trống.
