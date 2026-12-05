/** Nhãn tiếng Việt cho các giá trị mã hóa. */

export const ROLE_LABEL = {
  founder: "Sáng lập",
  accountant: "Kế toán",
  branch_manager: "Quản lý quán",
} as const;

export const MONEY_SOURCE_KIND_LABEL = {
  bank: "Ngân hàng công ty",
  cash_fund: "Quỹ tiền mặt",
  cash_drawer: "Két quán",
  advance: "Tạm ứng nhân viên",
  ewallet: "Ví điện tử",
  personal_bank: "Tài khoản cá nhân",
  personal_cash: "Tiền mặt cá nhân",
} as const;

export const ACCOUNT_SIDE_LABEL = {
  debit: "TK Nợ",
  credit: "TK Có",
  both: "Nợ / Có",
  other: "Khác",
} as const;

export const SETTING_LABEL: Record<string, string> = {
  company_name: "Tên công ty",
  company_tax_code: "Mã số thuế",
  incorporation_date: "Ngày thành lập",
  company_bank_open_date: "Ngày mở tài khoản công ty",
  fixed_asset_threshold: "Ngưỡng tài sản cố định",
  cash_payment_threshold: "Ngưỡng bắt buộc chuyển khoản",
  pending_invoice_reminder_days: "Nhắc chờ hóa đơn sau (ngày)",
  vat_rates: "Thuế suất GTGT",
  invoice_mailbox: "Hộp thư nhận hóa đơn",
};
