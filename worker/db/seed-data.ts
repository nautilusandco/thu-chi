/**
 * Dữ liệu khởi tạo, theo brief và Thông tư 133/2016/TT-BTC.
 * Người dùng sửa được trong màn hình Cấu hình; kế toán nên xác nhận trước khi dùng thật.
 * ID cố định (không ngẫu nhiên) để chạy lại seed không tạo trùng.
 */

export type SeedAccount = { code: string; name: string; side: "debit" | "credit" | "both" | "other" };

export const accounts: SeedAccount[] = [
  // TK Nợ (danh sách chọn)
  { code: "152", name: "Nguyên liệu, vật liệu", side: "debit" },
  { code: "153", name: "Công cụ, dụng cụ", side: "debit" },
  { code: "1532", name: "Bao bì luân chuyển", side: "debit" },
  { code: "154", name: "Chi phí sản xuất, kinh doanh dở dang", side: "debit" },
  { code: "156", name: "Hàng hóa", side: "debit" },
  { code: "1386", name: "Cầm cố, thế chấp, ký quỹ, ký cược", side: "debit" },
  { code: "2111", name: "TSCĐ hữu hình", side: "debit" },
  { code: "2113", name: "TSCĐ vô hình", side: "debit" },
  { code: "241", name: "Xây dựng cơ bản dở dang", side: "debit" },
  { code: "242", name: "Chi phí trả trước", side: "debit" },
  { code: "121", name: "Chứng khoán kinh doanh", side: "debit" },
  { code: "1281", name: "Tiền gửi có kỳ hạn", side: "debit" },
  { code: "228", name: "Đầu tư khác", side: "debit" },
  { code: "6421", name: "Chi phí bán hàng", side: "debit" },
  { code: "6422", name: "Chi phí quản lý doanh nghiệp", side: "debit" },
  { code: "635", name: "Chi phí tài chính", side: "debit" },
  { code: "811", name: "Chi phí khác", side: "debit" },
  // TK Có (danh sách chọn)
  { code: "1111", name: "Tiền mặt (VND)", side: "credit" },
  { code: "1121", name: "Tiền gửi ngân hàng (VND)", side: "credit" },
  { code: "331", name: "Phải trả cho người bán", side: "credit" },
  { code: "3388", name: "Phải trả, phải nộp khác", side: "credit" },
  { code: "141", name: "Tạm ứng", side: "credit" },
  { code: "334", name: "Phải trả người lao động", side: "both" },
  // Khác (dùng cho sổ, thuế, doanh thu)
  { code: "1331", name: "Thuế GTGT được khấu trừ của hàng hóa, dịch vụ", side: "other" },
  { code: "131", name: "Phải thu của khách hàng", side: "other" },
  { code: "333", name: "Thuế và các khoản phải nộp Nhà nước", side: "other" },
  { code: "33311", name: "Thuế GTGT đầu ra", side: "other" },
  { code: "341", name: "Vay và nợ thuê tài chính", side: "other" },
  { code: "4111", name: "Vốn góp của chủ sở hữu", side: "other" },
  { code: "511", name: "Doanh thu bán hàng và cung cấp dịch vụ", side: "other" },
  { code: "515", name: "Doanh thu hoạt động tài chính", side: "other" },
  { code: "632", name: "Giá vốn hàng bán", side: "other" },
  { code: "711", name: "Thu nhập khác", side: "other" },
];

export type SeedCategory = {
  id: string;
  group: string;
  name: string;
  debit: string;
  note: string;
  fixedAssetEligible?: boolean;
};

export const categories: SeedCategory[] = [
  { id: "cat_nguyen_lieu", group: "Nguyên liệu, hàng bán", name: "Nguyên liệu thực phẩm", debit: "152", note: "Thịt, cá, rau, gạo, gia vị. Xuất dùng: Nợ 154 / Có 152; bán: giá vốn 632" },
  { id: "cat_do_uong", group: "Nguyên liệu, hàng bán", name: "Đồ uống, hàng bán lại", debit: "156", note: "Bán nguyên chai. Khi bán: Nợ 632 / Có 156" },
  { id: "cat_bao_bi", group: "Nguyên liệu, hàng bán", name: "Bao bì, đồ dùng một lần", debit: "152", note: "Hộp, ly, túi, tem nhãn. Chỉ cho giao hàng: 6421. Bao bì luân chuyển: 1532" },
  { id: "cat_nhien_lieu", group: "Nguyên liệu, hàng bán", name: "Nhiên liệu nấu", debit: "152", note: "Gas, than; xuất dùng vào 154" },
  { id: "cat_vat_tu", group: "Nguyên liệu, hàng bán", name: "Vật tư tiêu hao, vệ sinh", debit: "6421", note: "Khăn giấy, nước rửa chén, găng tay" },
  { id: "cat_thiet_bi", group: "Setup quán", name: "Thiết bị", debit: "153", note: "Từ 30 triệu đồng: 2111 (tự động). Dưới: 153, phân bổ qua 242", fixedAssetEligible: true },
  { id: "cat_dung_cu", group: "Setup quán", name: "Dụng cụ bếp, phục vụ", debit: "153", note: "Nồi, chảo, dao, chén đĩa; phân bổ qua 242" },
  { id: "cat_noi_that", group: "Setup quán", name: "Nội thất, trang trí", debit: "153", note: "Bàn ghế, biển hiệu. Từ 30 triệu đồng: 2111 (tự động)", fixedAssetEligible: true },
  { id: "cat_thi_cong", group: "Setup quán", name: "Thi công, cải tạo mặt bằng", debit: "242", note: "Phân bổ theo thời hạn thuê" },
  { id: "cat_dat_coc", group: "Setup quán", name: "Đặt cọc", debit: "1386", note: "Được trả lại, không phải chi phí" },
  { id: "cat_nhuong_quyen", group: "Setup quán", name: "Phí nhượng quyền", debit: "242", note: "Phân bổ theo hợp đồng; quyền lâu dài: 2113" },
  { id: "cat_thue_mat_bang", group: "Vận hành", name: "Thuê mặt bằng", debit: "6421", note: "Trả trước nhiều tháng: 242" },
  { id: "cat_dien_nuoc", group: "Vận hành", name: "Điện, nước, internet", debit: "6421", note: "Văn phòng: 6422; bếp: 154" },
  { id: "cat_nhan_su", group: "Vận hành", name: "Nhân sự", debit: "334", note: "Trả lương. Ghi nhận chi phí cuối tháng: Nợ 154/6421/6422 / Có 334" },
  { id: "cat_sua_chua", group: "Vận hành", name: "Sửa chữa, bảo trì", debit: "6421", note: "Sửa lớn nhiều kỳ: 242" },
  { id: "cat_phi_app", group: "Vận hành", name: "Phí app giao hàng, thanh toán", debit: "6421", note: "Hoa hồng Grab, ShopeeFood, phí cà thẻ" },
  { id: "cat_phan_mem", group: "Vận hành", name: "Phần mềm & thuê bao", debit: "6422", note: "POS, tên miền. Trả trước 1 năm: 242" },
  { id: "cat_phi_ngan_hang", group: "Vận hành", name: "Phí ngân hàng", debit: "6422", note: "Lãi vay: 635" },
  { id: "cat_marketing", group: "Quản lý", name: "Marketing", debit: "6421", note: "Quảng cáo, in menu, KOL" },
  { id: "cat_giay_phep", group: "Quản lý", name: "Giấy phép, ATTP, PCCC", debit: "6422", note: "Chứng nhận ATTP, PCCC, khám sức khỏe" },
  { id: "cat_dich_vu", group: "Quản lý", name: "Dịch vụ chuyên môn", debit: "6422", note: "Kế toán, luật sư, thiết kế" },
  { id: "cat_rnd", group: "Quản lý", name: "R&D", debit: "6422", note: "Thử món mới; giai đoạn triển khai đủ điều kiện: 241 → 2113" },
  { id: "cat_thanh_lap", group: "Quản lý", name: "Chi phí thành lập", debit: "242", note: "Phân bổ tối đa 3 năm" },
  { id: "cat_bao_hiem", group: "Quản lý", name: "Bảo hiểm", debit: "242", note: "Phân bổ theo thời hạn bảo hiểm" },
  { id: "cat_dau_tu", group: "Khác", name: "Đầu tư", debit: "228", note: "Chứng khoán: 121; tiền gửi có kỳ hạn: 1281" },
  { id: "cat_khac", group: "Khác", name: "Khác", debit: "811", note: "Chỉ khoản ngoài kinh doanh thông thường" },
];

export type SeedFlowType = {
  id: string;
  key: string;
  name: string;
  direction: "in" | "out";
  cash: string | null;
  bank: string | null;
  isExpenseLink?: boolean;
  note?: string;
};

export const flowTypes: SeedFlowType[] = [
  { id: "ft_revenue", key: "revenue", name: "Thu – Doanh thu bán hàng", direction: "in", cash: "511", bank: "511", note: "Tách thuế: 511 và 33311" },
  { id: "ft_collect", key: "customer_collection", name: "Thu – Thu nợ khách hàng", direction: "in", cash: "131", bank: "131" },
  { id: "ft_capital", key: "capital", name: "Thu – Góp vốn", direction: "in", cash: "4111", bank: "4111" },
  { id: "ft_loan_in", key: "loan_in", name: "Thu – Vay", direction: "in", cash: "341", bank: "341" },
  { id: "ft_transfer_in", key: "transfer_in", name: "Thu – Chuyển nội bộ", direction: "in", cash: "1121", bank: "1111" },
  { id: "ft_other_in", key: "other_in", name: "Thu – Khác", direction: "in", cash: "711", bank: "711", note: "Lãi tiền gửi: 515" },
  { id: "ft_expense", key: "expense", name: "Chi – Chi phí (Nhật ký chi tiêu)", direction: "out", cash: null, bank: null, isExpenseLink: true, note: "Theo TK Nợ của khoản chi" },
  { id: "ft_supplier", key: "supplier_payment", name: "Chi – Trả nhà cung cấp", direction: "out", cash: "331", bank: "331" },
  { id: "ft_transfer_out", key: "transfer_out", name: "Chi – Chuyển nội bộ", direction: "out", cash: "1121", bank: "1111" },
  { id: "ft_reimburse", key: "reimbursement", name: "Chi – Hoàn ứng / tạm ứng", direction: "out", cash: "3388", bank: "3388", note: "Tạm ứng: 141" },
  { id: "ft_payroll", key: "payroll", name: "Chi – Trả lương", direction: "out", cash: "334", bank: "334" },
  { id: "ft_tax", key: "tax", name: "Chi – Nộp thuế, bảo hiểm", direction: "out", cash: "333", bank: "333" },
  { id: "ft_loan_repay", key: "loan_repay", name: "Chi – Trả nợ vay", direction: "out", cash: "341", bank: "341", note: "Lãi: 635" },
  { id: "ft_other_out", key: "other_out", name: "Chi – Khác", direction: "out", cash: null, bank: null },
];

export const persons = [
  { id: "p_toan", name: "Nguyễn Hữu Toàn", kind: "founder" as const },
  { id: "p_thanh", name: "Nguyễn Tuấn Thanh", kind: "founder" as const },
];

export const branches = [
  { id: "br_general", name: "Chung (văn phòng, công ty)", isGeneral: true, sortOrder: 0 },
  { id: "br_quan1", name: "Quán 1", isGeneral: false, sortOrder: 1 },
];

export type SeedMoneySource = {
  id: string;
  name: string;
  kind: "bank" | "cash_fund" | "cash_drawer" | "advance" | "ewallet" | "personal_bank" | "personal_cash" | "off_book_cash";
  owner: "company" | "personal" | "off_book";
  accountCode: string | null;
  prefixIn?: string;
  prefixOut?: string;
  personId?: string;
  active: boolean;
  note?: string;
  sortOrder: number;
};

/**
 * Hiện công ty chưa có pháp nhân: hai nguồn của công ty để ở trạng thái tắt,
 * bật lên (và điền số tài khoản) khi đã mở tài khoản công ty.
 */
export const moneySources: SeedMoneySource[] = [
  { id: "ms_bank", name: "Tài khoản ngân hàng công ty", kind: "bank", owner: "company", accountCode: "1121", active: false, note: "Bật khi đã mở tài khoản công ty", sortOrder: 0 },
  { id: "ms_cash", name: "Quỹ tiền mặt công ty", kind: "cash_fund", owner: "company", accountCode: "1111", prefixIn: "PT", prefixOut: "PC", active: false, note: "Bật khi công ty bắt đầu giữ tiền mặt", sortOrder: 1 },
  { id: "ms_toan_bank", name: "TK cá nhân – Nguyễn Hữu Toàn", kind: "personal_bank", owner: "personal", accountCode: null, personId: "p_toan", active: true, sortOrder: 10 },
  { id: "ms_toan_cash", name: "Tiền mặt – Nguyễn Hữu Toàn", kind: "personal_cash", owner: "personal", accountCode: null, personId: "p_toan", active: true, sortOrder: 11 },
  { id: "ms_thanh_bank", name: "TK cá nhân – Nguyễn Tuấn Thanh", kind: "personal_bank", owner: "personal", accountCode: null, personId: "p_thanh", active: true, sortOrder: 12 },
  { id: "ms_thanh_cash", name: "Tiền mặt – Nguyễn Tuấn Thanh", kind: "personal_cash", owner: "personal", accountCode: null, personId: "p_thanh", active: true, sortOrder: 13 },
  { id: "ms_off_book", name: "Quỹ ngoài sổ", kind: "off_book_cash", owner: "off_book", accountCode: null, active: true, sortOrder: 14 },
];

export const settings: Record<string, unknown> = {
  company_name: "",
  company_tax_code: "",
  /** Ngày thành lập và ngày mở TK công ty. Null = chưa có (giai đoạn A). */
  incorporation_date: null,
  company_bank_open_date: null,
  fixed_asset_threshold: 30_000_000,
  cash_payment_threshold: 5_000_000,
  pending_invoice_reminder_days: 7,
  vat_rates: [10, 8, 5, 0],
  invoice_mailbox: "invoice@nautilusco.net",
};

/** Người dùng chỉ dùng khi phát triển trên máy (đăng nhập giả). Người dùng thật tạo ở bước 1e. */
export const devUsers = [
  { id: "u_toan", email: "toan@dev.local", name: "Nguyễn Hữu Toàn", role: "founder" as const, personId: "p_toan" },
  { id: "u_thanh", email: "thanh@dev.local", name: "Nguyễn Tuấn Thanh", role: "founder" as const, personId: "p_thanh" },
  { id: "u_ketoan", email: "ketoan@dev.local", name: "Kế toán", role: "accountant" as const, personId: null },
];

/**
 * Người dùng thật (bản trên Cloudflare). Email phải trùng email đăng nhập qua Cloudflare Access.
 * Kế toán thêm sau. Seed dùng INSERT OR IGNORE: sửa tên/vai trò ở đây không ghi đè người đã có.
 */
export const prodUsers = [
  { id: "u_toan", email: "rei@nautilusco.net", name: "Nguyễn Hữu Toàn", role: "founder" as const, personId: "p_toan" },
  { id: "u_thanh", email: "lucas@nautilusco.net", name: "Nguyễn Tuấn Thanh", role: "founder" as const, personId: "p_thanh" },
];
