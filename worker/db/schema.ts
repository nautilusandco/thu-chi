/**
 * Lược đồ cơ sở dữ liệu (Cloudflare D1 / SQLite).
 *
 * Quy ước:
 * - Số tiền: số nguyên đồng (VND), không số lẻ.
 * - Ngày nghiệp vụ: chuỗi "YYYY-MM-DD" (giờ Việt Nam), không dùng timestamp để tránh lệch múi giờ.
 * - Thời điểm hệ thống (created_at...): số mili giây kể từ epoch (UTC).
 * - Mọi bảng nghiệp vụ có cột kiểm soát: created/updated by/at, deleted_at (xóa mềm), version (chống ghi đè).
 * - Tham chiếu bằng ID, không bằng tên.
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey();
const bool = (name: string) => integer(name, { mode: "boolean" });

const audit = {
  createdAt: integer("created_at").notNull().default(sql`(unixepoch() * 1000)`),
  createdBy: text("created_by"),
  updatedAt: integer("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
  updatedBy: text("updated_by"),
  deletedAt: integer("deleted_at"),
  version: integer("version").notNull().default(1),
};

// ---------------------------------------------------------------- Người dùng, danh bạ

/** Người đăng nhập app. Vai trò: founder (sáng lập), accountant (kế toán), branch_manager (dự phòng). */
export const appUser = sqliteTable("app_user", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role", { enum: ["founder", "accountant", "branch_manager"] }).notNull(),
  /** Danh sách ID quán được phép (JSON), chỉ dùng cho branch_manager. */
  branchIds: text("branch_ids", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  /** Người trong danh bạ tương ứng (để biết "tiền cá nhân của tôi"). */
  personId: text("person_id"),
  active: bool("active").notNull().default(true),
  ...audit,
});

/** Danh bạ người mua / người nhận tiền: sáng lập, nhân viên, người khác. Không cần tài khoản đăng nhập. */
export const person = sqliteTable("person", {
  id: id(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["founder", "employee", "other"] }).notNull(),
  phone: text("phone"),
  note: text("note"),
  active: bool("active").notNull().default(true),
  ...audit,
});

export const branch = sqliteTable("branch", {
  id: id(),
  name: text("name").notNull(),
  address: text("address"),
  managerPersonId: text("manager_person_id"),
  /** Quán "Chung (văn phòng, công ty)" dùng cho chi phí không thuộc quán nào. */
  isGeneral: bool("is_general").notNull().default(false),
  active: bool("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...audit,
});

export const supplier = sqliteTable(
  "supplier",
  {
    id: id(),
    name: text("name").notNull(),
    taxCode: text("tax_code"),
    address: text("address"),
    note: text("note"),
    ...audit,
  },
  (t) => [index("supplier_tax_code_idx").on(t.taxCode)],
);

// ---------------------------------------------------------------- Cấu hình kế toán

/** Hệ thống tài khoản (TT 133). Sửa được, không cố định trong code. */
export const account = sqliteTable("account", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  /** Dùng cho danh sách chọn nào: debit (TK Nợ), credit (TK Có), both, other (chỉ để hiển thị). */
  side: text("side", { enum: ["debit", "credit", "both", "other"] }).notNull(),
  active: bool("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...audit,
});

export const category = sqliteTable("category", {
  id: id(),
  name: text("name").notNull(),
  groupName: text("group_name").notNull(),
  defaultDebitAccount: text("default_debit_account").notNull(),
  accountingNote: text("accounting_note"),
  /** Danh mục có thể thành TSCĐ (2111) khi tiền hàng ≥ ngưỡng. */
  fixedAssetEligible: bool("fixed_asset_eligible").notNull().default(false),
  active: bool("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...audit,
});

/**
 * Nguồn tiền: nơi tiền đi ra / đi vào. Thay cho "phương thức thanh toán".
 * Nguồn của công ty (owner = company) chính là các sổ: sổ quỹ, sổ két, sổ ngân hàng, sổ tạm ứng.
 * Nguồn cá nhân (owner = personal) chỉ người sáng lập thấy.
 * Quỹ ngoài sổ (owner = off_book): tiền mặt chung của người sáng lập, không thuộc sổ công ty, chỉ người sáng lập thấy.
 */
export const moneySource = sqliteTable("money_source", {
  id: id(),
  name: text("name").notNull(),
  kind: text("kind", {
    enum: ["bank", "cash_fund", "cash_drawer", "advance", "ewallet", "personal_bank", "personal_cash", "off_book_cash"],
  }).notNull(),
  owner: text("owner", { enum: ["company", "personal", "off_book"] }).notNull(),
  /** TK kế toán của nguồn (1121, 1111, 141...). Nguồn cá nhân để trống: ghi sổ thì TK Có = 3388. */
  accountCode: text("account_code"),
  /** Tiền tố số phiếu: PT/PC cho quỹ, két; để trống cho ngân hàng (dùng số UNC / mã giao dịch). */
  voucherPrefixIn: text("voucher_prefix_in"),
  voucherPrefixOut: text("voucher_prefix_out"),
  branchId: text("branch_id"),
  /** Chủ của nguồn cá nhân, hoặc nhân viên của nguồn tạm ứng. */
  personId: text("person_id"),
  bankName: text("bank_name"),
  bankAccountNo: text("bank_account_no"),
  openingBalance: integer("opening_balance").notNull().default(0),
  openingDate: text("opening_date"),
  /** Hạn mức (két, tạm ứng). Null = không giới hạn. */
  balanceLimit: integer("balance_limit"),
  note: text("note"),
  active: bool("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...audit,
});

/** Phân loại thu / chi của các sổ. */
export const flowType = sqliteTable("flow_type", {
  id: id(),
  name: text("name").notNull(),
  direction: text("direction", { enum: ["in", "out"] }).notNull(),
  counterAccountCash: text("counter_account_cash"),
  counterAccountBank: text("counter_account_bank"),
  /** Dòng "Chi – Chi phí (Nhật ký chi tiêu)": TK đối ứng lấy từ TK Nợ của khoản chi liên kết. */
  isExpenseLink: bool("is_expense_link").notNull().default(false),
  /** Mã hệ thống để code tìm đúng phân loại (expense, supplier_payment, transfer_in...). */
  systemKey: text("system_key").unique(),
  note: text("note"),
  active: bool("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...audit,
});

/** Cài đặt dạng khóa / giá trị (ngưỡng, mốc thành lập, MST công ty...). */
export const setting = sqliteTable("setting", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
  updatedAt: integer("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
  updatedBy: text("updated_by"),
});

// ---------------------------------------------------------------- Nghiệp vụ

/** M1. Nhật ký chi tiêu: mỗi dòng là một hồ sơ chi. */
export const expense = sqliteTable(
  "expense",
  {
    id: id(),
    date: text("date").notNull(),
    description: text("description").notNull(),
    categoryId: text("category_id"),
    amountGross: integer("amount_gross").notNull(),
    /** Thuế suất GTGT theo %: 10, 8, 5, 0. Null = không có hóa đơn GTGT. */
    vatRate: integer("vat_rate"),
    amountNet: integer("amount_net").notNull(),
    vatAmount: integer("vat_amount").notNull(),
    status: text("status", { enum: ["planned", "ordered", "paid"] }).notNull(),
    supplierId: text("supplier_id"),
    supplierName: text("supplier_name"),
    /** Người mua / người chi (danh bạ). */
    buyerPersonId: text("buyer_person_id"),
    moneySourceId: text("money_source_id"),
    branchId: text("branch_id"),
    onCompanyBooks: bool("on_company_books").notNull().default(true),
    preIncorporation: bool("pre_incorporation").notNull().default(false),
    invoiceStatus: text("invoice_status", { enum: ["has", "pending", "substitute", "none"] }).notNull(),
    invoiceSymbol: text("invoice_symbol"),
    invoiceNo: text("invoice_no"),
    invoiceDate: text("invoice_date"),
    noInvoiceReason: text("no_invoice_reason"),
    debitAccountSuggested: text("debit_account_suggested"),
    debitAccountOverride: text("debit_account_override"),
    creditAccountSuggested: text("credit_account_suggested"),
    creditAccountOverride: text("credit_account_override"),
    submissionStatus: text("submission_status", {
      enum: ["draft", "submitted", "needs_info", "approved", "booked"],
    }).notNull(),
    bookingRef: text("booking_ref"),
    bookedAt: integer("booked_at"),
    bookedBy: text("booked_by"),
    note: text("note"),
    ...audit,
  },
  (t) => [
    index("expense_date_idx").on(t.date),
    index("expense_books_idx").on(t.onCompanyBooks),
    index("expense_category_idx").on(t.categoryId),
    index("expense_branch_idx").on(t.branchId),
  ],
);

/** Dòng hàng của khoản chi (tùy chọn; tự điền khi đọc XML hóa đơn). */
export const expenseItem = sqliteTable("expense_item", {
  id: id(),
  expenseId: text("expense_id").notNull(),
  name: text("name").notNull(),
  unit: text("unit"),
  quantity: integer("quantity_milli"), // số lượng × 1000 để giữ 3 chữ số thập phân
  unitPrice: integer("unit_price"),
  amount: integer("amount"),
  vatRate: integer("vat_rate"),
  sortOrder: integer("sort_order").notNull().default(0),
  ...audit,
});

/** M2, M3: một dòng trong sổ của một nguồn tiền công ty (quỹ, két, ngân hàng, tạm ứng). */
export const cashEntry = sqliteTable(
  "cash_entry",
  {
    id: id(),
    moneySourceId: text("money_source_id").notNull(),
    date: text("date").notNull(),
    /** Thứ tự nhập trong cùng ngày, để tính số dư chạy ổn định. */
    seq: integer("seq").notNull(),
    voucherNo: text("voucher_no"),
    description: text("description").notNull(),
    flowTypeId: text("flow_type_id"),
    amountIn: integer("amount_in").notNull().default(0),
    amountOut: integer("amount_out").notNull().default(0),
    counterpartyPersonId: text("counterparty_person_id"),
    counterpartyName: text("counterparty_name"),
    counterAccount: text("counter_account"),
    /** Dòng sinh tự động từ khoản chi M1. */
    expenseId: text("expense_id"),
    /** Hai dòng của cùng một lần chuyển tiền giữa hai nguồn. */
    transferGroupId: text("transfer_group_id"),
    revenueDayId: text("revenue_day_id"),
    booked: bool("booked").notNull().default(false),
    bookingRef: text("booking_ref"),
    bookedAt: integer("booked_at"),
    bookedBy: text("booked_by"),
    /** Phiếu đã hủy: giữ số phiếu, không tính vào số dư. */
    cancelled: bool("cancelled").notNull().default(false),
    note: text("note"),
    ...audit,
  },
  (t) => [
    index("cash_entry_source_date_idx").on(t.moneySourceId, t.date, t.seq),
    index("cash_entry_expense_idx").on(t.expenseId),
  ],
);

/** Bộ đếm số phiếu, theo nguồn tiền + tiền tố + năm. Số đã cấp không dùng lại. */
export const voucherCounter = sqliteTable(
  "voucher_counter",
  {
    moneySourceId: text("money_source_id").notNull(),
    prefix: text("prefix").notNull(),
    year: integer("year").notNull(),
    lastNo: integer("last_no").notNull().default(0),
  },
  (t) => [uniqueIndex("voucher_counter_uq").on(t.moneySourceId, t.prefix, t.year)],
);

/** Kiểm kê quỹ / đếm két. */
export const cashCount = sqliteTable("cash_count", {
  id: id(),
  moneySourceId: text("money_source_id").notNull(),
  date: text("date").notNull(),
  countedAmount: integer("counted_amount").notNull(),
  bookBalance: integer("book_balance").notNull(),
  difference: integer("difference").notNull(),
  countedByPersonId: text("counted_by_person_id"),
  note: text("note"),
  ...audit,
});

/** M12. Doanh thu ngày theo quán (giai đoạn 2). */
export const revenueDay = sqliteTable("revenue_day", {
  id: id(),
  branchId: text("branch_id").notNull(),
  date: text("date").notNull(),
  cashAmount: integer("cash_amount").notNull().default(0),
  transferAmount: integer("transfer_amount").notNull().default(0),
  vatRate: integer("vat_rate"),
  cashSourceId: text("cash_source_id"),
  bankSourceId: text("bank_source_id"),
  note: text("note"),
  ...audit,
});

/** M10. Chứng từ (file). Gắn với khoản chi / dòng sổ / tài sản qua bảng document_link. */
export const document = sqliteTable("document", {
  id: id(),
  fileKey: text("file_key").notNull(),
  fileName: text("file_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  docType: text("doc_type", {
    enum: [
      "receipt",
      "einvoice_pdf",
      "einvoice_xml",
      "paper_invoice",
      "payment_proof",
      "contract",
      "handover",
      "purchase_list",
      "goods_photo",
      "other",
    ],
  }).notNull(),
  source: text("source", { enum: ["upload", "email"] }).notNull(),
  /** company: kế toán thấy được; founder_only: chứng từ của khoản ngoài sổ / tiền cá nhân. */
  visibility: text("visibility", { enum: ["company", "founder_only"] }).notNull(),
  /** Hộp chứng từ chưa xử lý (chưa gắn với khoản nào). */
  processed: bool("processed").notNull().default(false),
  /** Thông tin đọc từ XML hóa đơn (người bán, số HĐ, tiền...). */
  parsed: text("parsed", { mode: "json" }),
  emailFrom: text("email_from"),
  emailSubject: text("email_subject"),
  ...audit,
});

export const documentLink = sqliteTable(
  "document_link",
  {
    id: id(),
    documentId: text("document_id").notNull(),
    ownerType: text("owner_type", { enum: ["expense", "cash_entry", "asset", "revenue_day"] }).notNull(),
    ownerId: text("owner_id").notNull(),
    ...audit,
  },
  (t) => [index("document_link_owner_idx").on(t.ownerType, t.ownerId)],
);

/** Bình luận trên hồ sơ (người nộp ↔ kế toán). */
export const comment = sqliteTable(
  "comment",
  {
    id: id(),
    ownerType: text("owner_type", { enum: ["expense", "cash_entry", "document"] }).notNull(),
    ownerId: text("owner_id").notNull(),
    body: text("body").notNull(),
    ...audit,
  },
  (t) => [index("comment_owner_idx").on(t.ownerType, t.ownerId)],
);

/** M6. Tài sản (giai đoạn 3). */
export const asset = sqliteTable("asset", {
  id: id(),
  name: text("name").notNull(),
  type: text("type", { enum: ["fixed_asset", "tool", "prepaid"] }).notNull(),
  purchaseDate: text("purchase_date").notNull(),
  cost: integer("cost").notNull(),
  usefulLifeMonths: integer("useful_life_months").notNull(),
  branchId: text("branch_id"),
  expenseId: text("expense_id"),
  note: text("note"),
  ...audit,
});

/** Ngân sách theo danh mục (và theo quán, theo kỳ). */
export const budget = sqliteTable("budget", {
  id: id(),
  categoryId: text("category_id").notNull(),
  branchId: text("branch_id"),
  periodStart: text("period_start").notNull(),
  periodEnd: text("period_end").notNull(),
  amount: integer("amount").notNull(),
  ...audit,
});

/** Nhật ký thay đổi cho mọi bản ghi. */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: id(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action", { enum: ["create", "update", "delete", "restore", "unlock", "submit", "approve", "request_info", "reopen"] }).notNull(),
    before: text("before", { mode: "json" }),
    after: text("after", { mode: "json" }),
    userId: text("user_id"),
    at: integer("at").notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId)],
);
