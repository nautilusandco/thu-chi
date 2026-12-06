# App Thu Chi F&B: phần mềm này sẽ làm gì

Cập nhật 05/12/2026. Tài liệu gốc: *Brief yêu cầu web app quản lý chi tiêu FnB* và 3 file Excel đang dùng. Tài liệu này bổ sung các yêu cầu mới và chốt cách làm.

## 1. Tóm tắt

Một web app tiếng Việt (dùng tốt trên điện thoại) thay cho 3 file Excel. App ghi **mọi đồng tiền vào và ra**, cho biết:

- **Tiền đang ở đâu:** két từng quán, quỹ công ty, tài khoản ngân hàng công ty, tiền cá nhân của từng người sáng lập, tiền nhân viên đang tạm ứng.
- **Đã chi vào việc gì:** theo danh mục, theo quán, so với ngân sách.
- **Khoản nào đã đủ chứng từ:** có hóa đơn, đang chờ hóa đơn, hoặc không có hóa đơn.
- **Hai góc nhìn tách biệt:**
  - **Sổ quản trị (sổ thực tế):** mọi khoản, kể cả tiền cá nhân. Chỉ người sáng lập xem.
  - **Sổ công ty:** chỉ tiền của công ty, khớp với sổ kế toán. Kế toán làm việc trên sổ này.

App tự tính VAT, tự gán tài khoản kế toán (TT 133), tự sinh dòng sổ quỹ và sổ ngân hàng (không nhập hai lần), tự đối chiếu và nhắc việc còn thiếu.

## 2. Ba giai đoạn tiền của công ty

App phải đi qua cả ba giai đoạn mà không phải đổi cách nhập.

| Giai đoạn | Tiền đi từ đâu | Ghi vào sổ nào |
|---|---|---|
| **A. Chưa có pháp nhân** (hiện tại) | Tài khoản cá nhân, tiền mặt cá nhân của người sáng lập | Sổ quản trị (sổ ngoài). Đánh dấu "trước thành lập" |
| **B. Có pháp nhân và tài khoản công ty** | Tài khoản công ty (khoản lớn), tiền mặt hoặc nhân viên tạm ứng (khoản nhỏ) | Sổ công ty, kèm sổ quản trị |
| **C. Quán vận hành** | Như B, cộng thêm doanh thu tiền mặt vào két quán và doanh thu chuyển khoản vào tài khoản công ty | Sổ công ty, kèm sổ quản trị |

- **Ngày thành lập** và **ngày mở tài khoản công ty** là hai mốc cấu hình. Trước các mốc này, form nhập mặc định "Tiền cá nhân" và "Ngoài sổ".
- **Khoản chi giai đoạn A** (R&D, thi công mặt bằng, đặt cọc...) luôn được tính vào **tổng tiền mỗi người sáng lập đã bỏ ra**. Sau khi thành lập, người sáng lập chọn với từng khoản một trong hai cách:
  1. **Giữ ngoài sổ:** coi là tiền cá nhân bỏ ra, không đòi lại.
  2. **Đưa vào sổ công ty:** công ty nợ lại người trả, TK Có 3388. Khoản này cần hóa đơn đứng tên hoặc giấy ủy quyền và biên bản bàn giao. Chi phí thành lập ghi 242. App có danh sách "chờ chuyển vào sổ" và nhắc thiếu chứng từ.

## 3. Khái niệm lõi: Nguồn tiền

Thay cho "phương thức thanh toán" cố định, mỗi giao dịch ghi **tiền đi từ nguồn nào** (hoặc vào nguồn nào). Mỗi nguồn tiền có số dư chạy riêng.

| Loại nguồn tiền | Ví dụ | Thuộc | TK kế toán |
|---|---|---|---|
| Ngân hàng công ty | VCB công ty | Công ty | 1121 (chi tiết theo tài khoản) |
| Quỹ tiền mặt công ty | Quỹ văn phòng | Công ty | 1111 |
| Két quán | Két Quán 1 | Công ty | 1111 (chi tiết theo quán) |
| Tạm ứng nhân viên | Tạm ứng – Nguyễn Văn A | Công ty | 141 |
| Ví điện tử công ty | MoMo công ty | Công ty | 1121 / 1131 (kế toán chọn) |
| Tiền cá nhân | TK cá nhân Toàn, Tiền mặt Thanh | Cá nhân | Ghi sổ thì Có 3388; ngoài sổ thì không có TK |
| Sổ ngoài | Sổ ngoài | Ngoài sổ (một sổ chung, thay cho các nguồn cá nhân riêng từng người) | Không có TK. Chỉ sáng lập xem sổ. Chi ngoài sổ thì không chia theo người; ghi sổ công ty thì Có 3388, công ty nợ người mua / người chi. Được chi âm (báo đỏ). Không chuyển thẳng với sổ công ty: dùng phiếu Góp vốn / Hoàn ứng có tên người |

- **TK Có của khoản chi được suy ra từ nguồn tiền.** Đây là sửa đổi so với brief, giải quyết luôn việc "Thẻ công ty, Ví điện tử không sinh dòng sổ".
- Nguồn tiền **của công ty** chính là các sổ: sổ quỹ (M2), sổ ngân hàng (M3), sổ két, sổ tạm ứng. Khoản chi trả từ nguồn nào thì tự sinh dòng ở sổ đó.
- Nguồn tiền **cá nhân** chỉ người sáng lập thấy.
- **Chuyển tiền** giữa hai nguồn (nộp két về ngân hàng, rút ngân hàng về quỹ, cấp tạm ứng) là một thao tác, tự sinh hai dòng.

## 4. Luồng chi và chính sách chứng từ

### 4.1. Quy tắc ngưỡng (cấu hình được, mặc định 5.000.000 đ)

| Khoản chi | Cách trả mặc định | App làm gì |
|---|---|---|
| **Từ 5 triệu trở lên** | Chuyển khoản từ tài khoản công ty | Cảnh báo nếu chọn tiền mặt. Ghi chú: thuế GTGT đầu vào của hóa đơn từ 5 triệu trả bằng tiền mặt có thể **không được khấu trừ** (Luật Thuế GTGT 2024; kế toán xác nhận) |
| **Dưới 5 triệu** | Tiền mặt từ quỹ hoặc két, hoặc nhân viên tạm ứng | Bắt buộc chọn tình trạng hóa đơn |

### 4.2. Tình trạng hóa đơn (mỗi khoản chi đều có)

| Tình trạng | Nghĩa | Theo dõi |
|---|---|---|
| **Có hóa đơn** | Đã có hóa đơn GTGT hoặc hóa đơn bán hàng hợp lệ | Lưu ký hiệu, số hóa đơn, file PDF/XML |
| **Chờ hóa đơn** | Đã trả, người bán hẹn xuất sau | Vào danh sách "Chờ hóa đơn", nhắc sau N ngày |
| **Không hóa đơn – có chứng từ thay thế** | Mua của cá nhân hoặc người bán ở chợ | Lập *Bảng kê mua hàng không có hóa đơn* (mẫu 01/TNDN) hằng tháng; cần tên, địa chỉ người bán và chữ ký |
| **Không hóa đơn** | Không có chứng từ hợp lệ | Bắt buộc ghi lý do và ảnh biên nhận nếu có. Kế toán quyết định chi phí không được trừ hoặc đưa ra ngoài sổ |

**Báo cáo "Chi không hóa đơn"**, lọc theo tháng, quán và người chi, gồm:
- tổng tiền không hóa đơn;
- tỷ lệ trên tổng chi;
- danh sách để kế toán xử lý.

Dùng để kiểm soát nhân viên và ước tính phần chi phí bị loại khi quyết toán thuế.

### 4.3. Tạm ứng nhân viên (TK 141)

1. **Cấp tạm ứng:** chuyển từ quỹ hoặc ngân hàng sang nguồn "Tạm ứng – tên NV".
2. **Nhân viên chi:** nhập khoản chi, nguồn = tạm ứng của mình, chụp hóa đơn.
3. **Quyết toán:** app tính số dư tạm ứng; nhân viên nộp lại tiền thừa hoặc công ty chi bù.
4. **Cảnh báo:** tạm ứng tồn quá lâu hoặc quá hạn mức.

### 4.4. Trạng thái khoản chi

Dự kiến → Đã đặt hàng (Có 331) → Đã thanh toán. Giữ quy tắc của brief, kèm cách xử lý chuyển trạng thái:

- **Chưa hạch toán:** đổi TK Có sang TK của nguồn tiền.
- **Đã hạch toán theo 331:** sinh dòng "Trả nhà cung cấp" (Nợ 331).

### 4.5. Nộp chứng từ

Mỗi khoản chi là một **hồ sơ chi**: mua gì, bao nhiêu tiền, ai mua, trả bằng nguồn tiền nào, kèm các chứng từ. Kế toán hạch toán dựa trên hồ sơ đó.

**Ai nộp:**

| Người mua | Cách nộp |
|---|---|
| **Người sáng lập** | Tự nộp trong app (trên điện thoại) |
| **Nhân viên** (mua cho công ty) | Nhân viên **không dùng app**. Nhân viên báo kế toán và đưa chứng từ (biên lai giấy, ảnh qua Zalo/Teams); **kế toán nhập hồ sơ** thay, ghi tên nhân viên ở trường **Người mua** |
| **Hóa đơn điện tử** | Gửi về `invoice@nautilusco.net`, app tự lấy về (xem bên dưới) |

**Ví dụ:** nhân viên mua hàng ở siêu thị bằng tiền mặt của quỹ. Lúc mua có biên lai giấy; hóa đơn VAT được gửi vào `invoice@nautilusco.net` sau đó.

1. **Nhân viên báo kế toán** và đưa biên lai.
2. **Kế toán nhập hồ sơ:** chụp biên lai, nhập số tiền, danh mục, người mua, nguồn tiền = Quỹ tiền mặt, tình trạng hóa đơn = **Chờ hóa đơn**. App tự sinh **phiếu chi** ở sổ quỹ.
3. **Hóa đơn về email:** app lấy file PDF và XML từ hộp thư, đọc XML, rồi **gợi ý khoản chi khớp** (cùng người bán, số tiền, ngày gần nhau). Kế toán bấm xác nhận; tình trạng chuyển thành **Có hóa đơn**.
4. **Kế toán duyệt và hạch toán.**

**Loại chứng từ** (một khoản chi có nhiều chứng từ, mỗi file gắn một loại):

| Loại | Ví dụ |
|---|---|
| Biên lai / phiếu tính tiền | Biên lai siêu thị, bill quán |
| Hóa đơn điện tử – PDF | Bản thể hiện hóa đơn gửi qua email |
| Hóa đơn điện tử – XML | File gốc, có giá trị pháp lý; app đọc được |
| Hóa đơn giấy | Ảnh chụp |
| Chứng từ thanh toán | Ảnh chuyển khoản, ủy nhiệm chi, phiếu chi |
| Hợp đồng, báo giá, đơn đặt hàng | Thi công, thuê mặt bằng, mua thiết bị |
| Biên bản giao nhận, nghiệm thu | Thiết bị, thi công |
| Bảng kê 01/TNDN | Mua hàng không hóa đơn |
| Ảnh hàng hóa, khác | |

**Chi tiết mua gì:**
- Có ô nội dung tự do.
- Có thể nhập **từng dòng hàng** (tên hàng, số lượng, đơn vị, đơn giá); không bắt buộc với khoản nhỏ.
- Khi tải XML hóa đơn, các dòng hàng tự điền từ hóa đơn. Sau này dùng được để theo dõi giá nguyên liệu.

**App tự kiểm tra khi có file XML hóa đơn:**
- **Tổng tiền:** tổng trên hóa đơn so với số tiền đã nhập. Lệch thì cảnh báo.
- **Bên mua:** hóa đơn phải ghi **tên và MST công ty**. Nếu ghi tên cá nhân hoặc để trống, app cảnh báo: chi phí không được trừ, thuế GTGT đầu vào không được khấu trừ.
- **Thuế suất:** thuế suất trên hóa đơn so với thuế suất đã chọn.
- **Trùng hóa đơn:** cùng MST người bán, ký hiệu và số hóa đơn đã được nộp ở khoản khác thì chặn hoặc cảnh báo.
- **Người bán:** lưu MST và tên người bán vào danh bạ nhà cung cấp, để lần sau chọn nhanh.

**Trạng thái hồ sơ** (song song với trạng thái thanh toán và tình trạng hóa đơn):

| Trạng thái | Ai làm | Ý nghĩa |
|---|---|---|
| Nháp | Người nộp | Đã chụp nhưng chưa đủ thông tin; chỉ người nộp thấy |
| Đã nộp | Người nộp | Chờ kế toán xem |
| Cần bổ sung | Kế toán | Kế toán ghi lý do (thiếu hóa đơn, sai số tiền...). Người nộp nhận thông báo |
| Đã duyệt | Kế toán | Đủ chứng từ, sẵn sàng hạch toán |
| Đã hạch toán | Kế toán | Bị khóa. Mở khóa phải ghi log |

- **Bình luận:** mỗi hồ sơ có khung bình luận giữa người nộp và kế toán, thay cho trao đổi qua Zalo hay Teams.

**Nộp nhanh, điền sau:**
- Nút **"Chụp chứng từ"** trên điện thoại: chụp hoặc tải lên trước, chưa cần nhập gì.
- File vào **Hộp chứng từ chưa xử lý**; người nộp hoặc kế toán điền thông tin sau.
- Một chứng từ có thể gắn vào nhiều khoản chi (ví dụ một hóa đơn cho nhiều lần giao hàng), và ngược lại.

**Lưu trữ:**
- **Nơi lưu:** file nằm trên Cloudflare R2.
- **Ảnh:** nén trên điện thoại trước khi tải lên.
- **PDF và XML:** giữ nguyên bản gốc.
- **Tên file tự đặt:** `YYYY-MM-DD_<số HĐ>_<nhà cung cấp>_<loại>`.
- **Thời hạn:** không xóa cứng. Luật Kế toán yêu cầu lưu chứng từ dùng để ghi sổ tối thiểu 10 năm.
- **Xuất cho kế toán ngoài:** gói file ZIP chứng từ theo tháng.
- **Chứng từ của khoản ngoài sổ:** chỉ người sáng lập xem được.

**Tự lấy hóa đơn từ `invoice@nautilusco.net` (giai đoạn 2):**
- **Cách lấy:** app đọc hộp thư này qua Microsoft Graph, khoảng 15 phút một lần. Hộp thư vẫn ở Microsoft 365 như cũ, không đổi gì với nhà cung cấp, không tốn thêm tiền.
- **Mỗi email hóa đơn:** file PDF và XML vào **Hộp chứng từ chưa xử lý**, kèm thông tin đọc từ XML (người bán, số hóa đơn, ngày, tiền, thuế). Nếu email chỉ có link tra cứu, app lưu link để kế toán tải về.
- **Ghép hóa đơn:** app gợi ý khoản chi "Chờ hóa đơn" khớp nhất. Nếu không có khoản nào khớp, kế toán tạo khoản chi mới ngay từ hóa đơn, thông tin đã điền sẵn.
- **Quyền truy cập:** quản trị viên Microsoft 365 cấp cho app quyền **chỉ đọc đúng hộp thư `invoice@`**, không đọc được hộp thư khác.

### 4.6. Mua bằng tiền mặt và sổ tiền mặt

Khoản mua bằng tiền mặt, **có hay không có hóa đơn**, đều phải nằm trong sổ tiền mặt. Biên lai hoặc giấy tờ mua hàng là chứng từ của khoản đó.

**Khi nộp một khoản chi tiền mặt không hóa đơn:**
- Tình trạng hóa đơn chọn **Không hóa đơn**. Bắt buộc có ít nhất một chứng từ (ảnh biên lai, giấy viết tay của người bán, ảnh hàng hóa) và ghi lý do.
- Nếu mua của cá nhân hoặc người bán ở chợ có tên và địa chỉ, chọn **Có chứng từ thay thế** để app đưa khoản này vào bảng kê 01/TNDN cuối tháng.
- App tự sinh **phiếu chi** (PC, đánh số tự động) ở sổ quỹ hoặc sổ két tương ứng. Phiếu chi in được theo mẫu để người nhận tiền ký.

**Sổ tiền mặt** (mỗi quỹ, mỗi két có một sổ) hiển thị đầy đủ thu và chi:

| Ngày | Số phiếu | Nội dung | Người nộp / nhận | Thu | Chi | Tồn | Hóa đơn | Chứng từ | Hạch toán |
|---|---|---|---|---|---|---|---|---|---|
| 01/12 | PT001 | Rút ngân hàng về quỹ | Toàn | 10.000.000 | | 10.000.000 | | 1 | ✓ |
| 02/12 | PC001 | Rau, thịt – chợ Bà Chiểu | NV Lan | | 850.000 | 9.150.000 | Không HĐ | 2 | |
| 03/12 | PC002 | Nước rửa chén – Bách Hóa Xanh | NV Lan | | 320.000 | 8.830.000 | Chờ HĐ | 1 | |

- **Phía trên sổ:** tồn đầu kỳ, tổng thu, tổng chi, tồn cuối kỳ, và **trong đó: chi không hóa đơn**, **chi chờ hóa đơn**.
- **Bấm vào một dòng:** xem ngay ảnh biên lai, hóa đơn, phiếu chi.
- **Lọc:** theo kỳ, người nộp/nhận, tình trạng hóa đơn, đã / chưa hạch toán.
- **Xuất:** Excel và PDF theo mẫu sổ quỹ tiền mặt của TT 133.
- **Kiểm kê:** nhập số tiền đếm được, app so với tồn trên sổ và ghi chênh lệch.

## 5. Luồng thu: doanh thu quán

Mỗi ngày, mỗi quán có **một phiếu doanh thu ngày**:

| Dòng | Đi vào | Hạch toán |
|---|---|---|
| Doanh thu tiền mặt | Két quán | Nợ 1111 (két) / Có 511, 33311 |
| Doanh thu chuyển khoản / QR | Tài khoản ngân hàng công ty | Nợ 1121 / Có 511, 33311 |
| (Sau này) App giao hàng, thẻ | Phải thu 131, rồi về ngân hàng | Trừ hoa hồng vào 6421 |

**Tiền mặt theo dõi riêng** nghĩa là:

- **Sổ két riêng cho từng quán:** đầu ngày, thu, chi lặt vặt, cuối ngày.
- **Kiểm đếm két cuối ngày:** nhập số tiền đếm được; app ghi chênh lệch thừa/thiếu và người kiểm.
- **Nộp tiền:** két → quỹ công ty hoặc → ngân hàng là một thao tác chuyển tiền. App nhắc khi két giữ quá hạn mức.
- **Đối chiếu doanh thu chuyển khoản:** khớp với sao kê ngân hàng.

> Doanh thu tiền mặt là tiền của công ty nên **luôn ghi vào sổ công ty**. Luật Kế toán cấm lập hai hệ thống sổ. "Sổ ngoài" trong app chỉ dành cho tiền cá nhân của người sáng lập, không dùng cho doanh thu.

Thuế suất doanh thu (8% / 10%) cấu hình theo kỳ. App tách tiền trước thuế và thuế GTGT đầu ra.

## 6. Các module

**Nhập liệu**

| # | Module | Ghi chú |
|---|---|---|
| M1 | Nhật ký chi tiêu | Như brief. Thêm: nguồn tiền, tình trạng hóa đơn, cảnh báo ngưỡng 5 triệu, "trước thành lập" |
| M2 | Sổ quỹ, sổ két | Một sổ cho mỗi nguồn tiền mặt của công ty. Số phiếu PT/PC tự đánh |
| M3 | Sổ ngân hàng | Một sổ cho mỗi tài khoản ngân hàng công ty |
| M12 | Doanh thu ngày | **Mới.** Phiếu doanh thu theo quán: tiền mặt và chuyển khoản |
| M13 | Tạm ứng nhân viên | **Mới.** Cấp, chi, quyết toán, số dư từng người |
| M14 | Chuyển tiền | **Mới.** Giữa hai nguồn tiền, sinh hai dòng |

**Kiểm soát và kế toán**

| # | Module | Ghi chú |
|---|---|---|
| M4 | Đối chiếu | Nhật ký chi tiêu với các sổ; ngân hàng với sao kê; kiểm kê quỹ và két |
| M5 | Theo dõi hạch toán | Như brief: chưa / đã hạch toán, bút toán gợi ý, khóa dòng |
| M15 | Chứng từ còn thiếu, hàng đợi duyệt | **Mới.** Hàng đợi kế toán (Đã nộp, Cần bổ sung, Đã duyệt); chờ hóa đơn, không hóa đơn, bảng kê 01/TNDN, thiếu ảnh, khoản giai đoạn A chờ chuyển vào sổ |
| M6 | Tài sản, CCDC, chi phí trả trước | Khấu hao TSCĐ; phân bổ 242 / CCDC theo tháng |
| M11 | Công nợ | Nhà cung cấp (331), người trả hộ (3388), tạm ứng (141) |
| M16 | Vốn và tiền sáng lập | **Mới.** Mỗi người sáng lập: vốn góp, trả hộ, chi ngoài sổ, đã được hoàn, tổng đã bỏ ra |

**Báo cáo**

| # | Module | Ghi chú |
|---|---|---|
| M7 | Tổng quan quản trị | Như brief, cộng: tiền theo từng nguồn, lãi/lỗ quản trị theo quán theo tháng, tổng đầu tư ban đầu |
| M8 | Tổng quan công ty | Như brief, cộng: doanh thu, VAT đầu ra và đầu vào |
| M17 | Lãi lỗ và dòng tiền | **Mới.** Doanh thu − chi phí theo quán và tháng; dòng tiền vào/ra; tỷ lệ chi phí theo nhóm |
| M18 | Thuế | **Mới.** Tổng hợp VAT đầu ra, đầu vào được khấu trừ, đầu vào bị loại (tiền mặt từ 5 triệu, không hóa đơn) để kế toán kê khai |

**Cấu hình**

| # | Module | Ghi chú |
|---|---|---|
| M9 | Cấu hình | Danh mục, tài khoản, nguồn tiền, quán, thuế suất, ngưỡng (5 triệu, 30 triệu TSCĐ, hạn mức két, hạn mức tạm ứng), mốc thành lập, ngân sách |
| M10 | Nộp chứng từ | Xem mục 4.5: nhiều loại chứng từ cho mỗi khoản, đọc XML hóa đơn, kiểm tra trùng và MST bên mua, hộp chứng từ chưa xử lý, bình luận, xuất ZIP |

## 7. Cảnh báo và nhắc việc

- Khoản chi từ 5 triệu trả bằng tiền mặt.
- Khoản chi thiếu hóa đơn, thiếu ảnh, thiếu quán, thiếu danh mục.
- Chờ hóa đơn quá N ngày.
- Két hoặc quỹ âm, hoặc vượt hạn mức; chênh lệch khi kiểm đếm.
- Tạm ứng tồn quá hạn.
- Đối chiếu chưa khớp; khoản chưa hạch toán quá lâu.
- Vượt ngân sách danh mục.
- Ngày bất thường: tương lai hơn 30 ngày, hoặc trước năm 2020.

## 8. Người dùng và phân quyền

Hiện có 3 người: **2 người sáng lập** (Admin) và **1 kế toán**.

| | Sáng lập | Kế toán |
|---|---|---|
| Sổ quản trị, chi ngoài sổ, tiền cá nhân | Xem, sửa | **Không thấy**, kể cả trong tổng số và file xuất |
| Sổ công ty, các sổ quỹ, két, ngân hàng | Xem, sửa | Xem, sửa |
| Sửa TK, đánh dấu hạch toán, mở khóa | Có | Có |
| Cấu hình | Toàn bộ | Bảng tài khoản |

**Nhân viên không dùng app.** Nhân viên mua hàng cho công ty thì làm việc trực tiếp với kế toán; kế toán nhập hồ sơ và ghi tên nhân viên ở trường **Người mua**. App có danh bạ **người mua / người nhận tiền** (không cần tài khoản đăng nhập), dùng cho sổ quỹ, tạm ứng và báo cáo "chi theo người mua".

Vai trò **Quản lý quán / nhân viên** vẫn có sẵn trong thiết kế để bật sau này nếu cần.

Mọi thay đổi được ghi nhật ký (ai, lúc nào, trước / sau). Không xóa cứng.

## 9. Công nghệ và chi phí

| Phần | Chọn | Chi phí |
|---|---|---|
| Web + API | React + Vite (PWA), Hono trên Cloudflare Workers | 0 đ |
| Dữ liệu | Cloudflare D1, Drizzle ORM | 0 đ (gói miễn phí: 500 MB mỗi database) |
| Ảnh hóa đơn | Cloudflare R2 | 0 đ (~10 GB miễn phí) |
| Sao lưu | D1 Time Travel 7 ngày, cộng bản xuất hằng ngày vào R2 | 0 đ |
| Đăng nhập | Cloudflare Access + Microsoft 365 (Entra ID), xác thực hai lớp | 0 đ (tới 50 người) |
| Tên miền | `*.workers.dev`, hoặc tên miền công ty nếu muốn | 0 đ |

## 10. Thứ tự làm

| Bước | Nội dung | Kết quả |
|---|---|---|
| 1a | Khung dự án, cơ sở dữ liệu, dữ liệu khởi tạo, phân quyền, đăng nhập giả khi phát triển | Chạy được trên máy |
| 1b | Nguồn tiền + M1 Nhật ký chi tiêu (form điện thoại, VAT, TK, ngưỡng 5 triệu) + M10 nộp chứng từ (nhiều file, loại chứng từ, đọc XML hóa đơn, trạng thái hồ sơ) | Nhập được khoản chi giai đoạn A ngay |
| 1c | Sổ cho từng nguồn tiền, số dư chạy, tự sinh dòng, chuyển tiền | Bỏ được file 2 |
| 1d | M7, M8, M16 tổng quan; M15 chứng từ còn thiếu | Bỏ được file 3 |
| 1e | Script chuyển dữ liệu Excel, deploy Cloudflare, đăng nhập M365 | Dùng thật |
| 2 | Tự lấy hóa đơn từ invoice@nautilusco.net; M12 doanh thu ngày, két, kiểm đếm; M13 tạm ứng; M4, M5 đối chiếu và hạch toán; in phiếu chi; xuất Excel cho phần mềm kế toán | Trước khi quán mở cửa |
| 3 | M6, M11, M17, M18, ngân sách theo kỳ, thông báo Teams, tải sao kê | Theo nhu cầu |

## 11. Ghi chú từ dữ liệu Excel hiện tại

- **File 1:** 20 dòng = 5 dòng "Ví dụ" (sẽ bỏ) + 15 dòng thật. Phần lớn là R&D trả hộ bởi người sáng lập, 15/20 dòng thiếu quán.
- **File 2:** chỉ có dòng ví dụ, chưa có dữ liệu thật.
- **Đối chiếu sau khi chuyển dữ liệu:** so với số trên file 3 **sau khi trừ các dòng ví dụ**.
- **Dòng tên miền PA Việt Nam** có phương thức "Khác". Cần xác nhận người trả và nguồn tiền.

## 12. Câu hỏi cần chốt

1. Các khoản giai đoạn A: mặc định **giữ ngoài sổ** hay **chờ chuyển vào sổ công ty** (hoàn lại cho người sáng lập)?
2. Người sáng lập dự kiến góp vốn bao nhiêu, ai góp bao nhiêu (cho M16)?
3. ~~Nhân viên có dùng app không?~~ **Đã chốt:** không; nhân viên làm việc với kế toán, kế toán nhập.
4. Hạn mức két mỗi quán và hạn mức tạm ứng mỗi nhân viên?
5. Doanh thu có lấy từ máy POS (xuất file) không, hay nhập tay tổng mỗi ngày?
6. ~~Email nhận hóa đơn?~~ **Đã chốt:** `invoice@nautilusco.net`. Cần xác nhận đây là hộp thư Microsoft 365 (hộp thư người dùng hay hộp thư dùng chung), và ai là quản trị viên M365 để cấp quyền đọc.
