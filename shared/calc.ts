/**
 * Bộ tính cho khoản chi (M1): tiền hàng, thuế GTGT, TK Nợ / TK Có gợi ý, cảnh báo.
 * Dùng chung cho giao diện (tính ngay khi gõ) và server (kết quả chính thức).
 * Quy tắc lấy từ brief, mục "Quy tắc nghiệp vụ", và đã đối chiếu với file Excel đang dùng.
 */

export type ExpenseStatus = "planned" | "ordered" | "paid";
export type InvoiceStatus = "has" | "pending" | "substitute" | "none";
export type SourceKind =
  | "bank"
  | "cash_fund"
  | "cash_drawer"
  | "advance"
  | "ewallet"
  | "personal_bank"
  | "personal_cash"
  | "off_book_cash";

export interface CalcInput {
  date: string;
  amountGross: number;
  /** % thuế suất; null = không có hóa đơn GTGT. */
  vatRate: number | null;
  status: ExpenseStatus;
  onCompanyBooks: boolean;
  category: { defaultDebitAccount: string; fixedAssetEligible: boolean } | null;
  source: { owner: "company" | "personal" | "off_book"; kind: SourceKind; accountCode: string | null } | null;
  branchId: string | null;
  /** Người mua / người chi. Với Sổ ngoài ghi sổ công ty: công ty nợ lại người này (3388). */
  buyerPersonId?: string | null;
  invoiceStatus: InvoiceStatus;
  noInvoiceReason: string | null;
  documentCount: number;
  today: string;
  fixedAssetThreshold: number;
  cashPaymentThreshold: number;
}

export type IssueCode =
  | "AMOUNT_INVALID"
  | "OFF_BOOK_COMPANY_SOURCE"
  | "PAYER_MISSING"
  | "CASH_OVER_THRESHOLD"
  | "MISSING_CATEGORY"
  | "MISSING_BRANCH"
  | "MISSING_SOURCE"
  | "DATE_FUTURE"
  | "DATE_TOO_OLD"
  | "INVOICE_PENDING"
  | "NO_INVOICE_REASON"
  | "NO_DOCUMENTS"
  | "VAT_WITHOUT_INVOICE"
  | "FIXED_ASSET"
  | "OFF_BOOK_REMINDER"
  | "COMPANY_OWES_PAYER";

export interface Issue {
  code: IssueCode;
  /** error: không cho lưu. warn: lưu được nhưng cần xem lại. info: ghi chú. */
  level: "error" | "warn" | "info";
  message: string;
}

export interface CalcResult {
  amountNet: number;
  vatAmount: number;
  debitAccountSuggested: string | null;
  creditAccountSuggested: string | null;
  issues: Issue[];
}

/**
 * Tiền hàng trước thuế = ROUND(gross / (1 + rate)), làm tròn nửa lên như Excel.
 * Tính bằng số nguyên để tránh sai số dấu phẩy động (5.400.000 / 1,08).
 */
export function splitVat(amountGross: number, vatRate: number | null): { amountNet: number; vatAmount: number } {
  if (!vatRate) return { amountNet: amountGross, vatAmount: 0 };
  const denom = 100 + vatRate;
  const sign = amountGross < 0 ? -1 : 1;
  const abs = Math.abs(amountGross);
  const net = sign * Math.floor((abs * 200 + denom) / (2 * denom));
  return { amountNet: net, vatAmount: amountGross - net };
}

export function suggestDebit(input: Pick<CalcInput, "onCompanyBooks" | "category" | "fixedAssetThreshold">, amountNet: number): string | null {
  if (!input.onCompanyBooks || !input.category) return null;
  if (input.category.fixedAssetEligible && amountNet >= input.fixedAssetThreshold) return "2111";
  return input.category.defaultDebitAccount;
}

export function suggestCredit(input: Pick<CalcInput, "onCompanyBooks" | "status" | "source">): string | null {
  if (!input.onCompanyBooks || input.status === "planned") return null;
  if (input.status === "ordered") return "331";
  if (!input.source) return null;
  // Tiền cá nhân / Sổ ngoài nhưng ghi sổ công ty: công ty nợ người trả.
  if (input.source.owner !== "company") return "3388";
  return input.source.accountCode;
}

const CASH_KINDS: ReadonlySet<SourceKind> = new Set(["cash_fund", "cash_drawer", "advance", "personal_cash", "off_book_cash"]);

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const vnd = (n: number) => `${new Intl.NumberFormat("vi-VN").format(n)} đ`;

export function calcExpense(input: CalcInput): CalcResult {
  const issues: Issue[] = [];
  const { amountNet, vatAmount } = splitVat(input.amountGross, input.vatRate);
  const debit = suggestDebit(input, amountNet);
  const credit = suggestCredit(input);

  if (!Number.isInteger(input.amountGross) || input.amountGross <= 0) {
    issues.push({ code: "AMOUNT_INVALID", level: "error", message: "Số tiền phải là số nguyên đồng lớn hơn 0." });
  }
  if (!input.onCompanyBooks && input.source?.owner === "company") {
    issues.push({
      code: "OFF_BOOK_COMPANY_SOURCE",
      level: "error",
      message: "Tiền của công ty phải ghi sổ. Chỉ khoản trả từ Sổ ngoài (tiền cá nhân) mới được để ngoài sổ.",
    });
  }
  if (input.onCompanyBooks && input.source?.owner === "off_book" && input.status === "paid" && !input.buyerPersonId) {
    issues.push({
      code: "PAYER_MISSING",
      level: "warn",
      message: "Trả từ Sổ ngoài và ghi sổ công ty: chọn người mua / người chi để biết công ty nợ ai (TK 3388).",
    });
  }
  if (!input.onCompanyBooks) {
    issues.push({
      code: "OFF_BOOK_REMINDER",
      level: "info",
      message:
        "Ngoài sổ chỉ dành cho tiền cá nhân không đòi lại (Sổ ngoài). Luật Kế toán cấm lập hai hệ thống sổ cho tiền của công ty.",
    });
  }
  if (
    input.onCompanyBooks &&
    input.status === "paid" &&
    input.source &&
    CASH_KINDS.has(input.source.kind) &&
    input.amountGross >= input.cashPaymentThreshold
  ) {
    issues.push({
      code: "CASH_OVER_THRESHOLD",
      level: "warn",
      message: `Khoản từ ${vnd(input.cashPaymentThreshold)} nên chuyển khoản từ tài khoản công ty. Trả tiền mặt thì thuế GTGT đầu vào có thể không được khấu trừ.`,
    });
  }
  if (input.onCompanyBooks && input.source && input.source.owner !== "company" && input.status === "paid") {
    issues.push({ code: "COMPANY_OWES_PAYER", level: "info", message: "Công ty nợ lại người trả (TK 3388)." });
  }
  if (!input.category) issues.push({ code: "MISSING_CATEGORY", level: "warn", message: "Chưa chọn danh mục." });
  if (!input.branchId) issues.push({ code: "MISSING_BRANCH", level: "warn", message: "Chưa chọn quán." });
  if (input.status === "paid" && !input.source) {
    issues.push({ code: "MISSING_SOURCE", level: "warn", message: "Chưa chọn nguồn tiền đã trả." });
  }
  if (input.date > addDays(input.today, 30)) {
    issues.push({ code: "DATE_FUTURE", level: "warn", message: "Ngày ở tương lai quá 30 ngày. Kiểm tra lại ngày." });
  }
  if (input.date < "2020-01-01") {
    issues.push({ code: "DATE_TOO_OLD", level: "warn", message: "Ngày trước năm 2020. Kiểm tra lại ngày." });
  }
  if (input.invoiceStatus === "pending") {
    issues.push({ code: "INVOICE_PENDING", level: "info", message: "Đang chờ hóa đơn. Nhớ tải hóa đơn lên khi nhận được." });
  }
  if (input.invoiceStatus === "none" && !input.noInvoiceReason?.trim()) {
    issues.push({ code: "NO_INVOICE_REASON", level: "warn", message: "Không có hóa đơn: cần ghi lý do." });
  }
  if (input.status === "paid" && input.documentCount === 0) {
    issues.push({ code: "NO_DOCUMENTS", level: "warn", message: "Chưa có chứng từ (biên lai, hóa đơn, ảnh chuyển khoản)." });
  }
  if (input.vatRate && (input.invoiceStatus === "none" || input.invoiceStatus === "substitute")) {
    issues.push({
      code: "VAT_WITHOUT_INVOICE",
      level: "warn",
      message: "Không có hóa đơn GTGT thì để trống thuế suất.",
    });
  }
  if (debit === "2111") {
    issues.push({
      code: "FIXED_ASSET",
      level: "info",
      message: `Tiền hàng từ ${vnd(input.fixedAssetThreshold)}: ghi tài sản cố định (2111). Nhớ tạo tài sản để tính khấu hao.`,
    });
  }

  return { amountNet, vatAmount, debitAccountSuggested: debit, creditAccountSuggested: credit, issues };
}

/** TK hiệu lực = TK kế toán đã sửa nếu có, ngược lại = TK gợi ý. */
export function effectiveAccount(suggested: string | null, override: string | null): string | null {
  return override || suggested;
}
