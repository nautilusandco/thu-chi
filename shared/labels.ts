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
  off_book_cash: "Quỹ ngoài sổ",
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

export const EXPENSE_STATUS_LABEL = {
  planned: "Dự kiến",
  ordered: "Đã đặt hàng",
  paid: "Đã thanh toán",
} as const;

export const INVOICE_STATUS_LABEL = {
  has: "Có hóa đơn",
  pending: "Chờ hóa đơn",
  substitute: "Có chứng từ thay thế",
  none: "Không hóa đơn",
} as const;

export const INVOICE_STATUS_HINT = {
  has: "Đã có hóa đơn GTGT hoặc hóa đơn bán hàng",
  pending: "Đã trả, người bán sẽ gửi hóa đơn sau",
  substitute: "Mua của cá nhân, người bán ở chợ: đưa vào bảng kê 01/TNDN",
  none: "Không có chứng từ hợp lệ: ghi lý do",
} as const;

export const SUBMISSION_STATUS_LABEL = {
  draft: "Nháp",
  submitted: "Chờ duyệt",
  needs_info: "Cần bổ sung",
  approved: "Đã duyệt",
  booked: "Đã hạch toán",
} as const;

export const DOC_TYPE_LABEL = {
  receipt: "Biên lai / phiếu tính tiền",
  einvoice_pdf: "Hóa đơn điện tử – PDF",
  einvoice_xml: "Hóa đơn điện tử – XML",
  paper_invoice: "Hóa đơn giấy",
  payment_proof: "Chứng từ thanh toán",
  contract: "Hợp đồng, báo giá",
  handover: "Biên bản giao nhận",
  purchase_list: "Bảng kê 01/TNDN",
  goods_photo: "Ảnh hàng hóa",
  other: "Khác",
} as const;

export type DocTypeKey = keyof typeof DOC_TYPE_LABEL;

/** Đoán loại chứng từ từ file. */
export function guessDocType(file: { name: string; type: string }): DocTypeKey {
  const n = file.name.toLowerCase();
  if (n.endsWith(".xml")) return "einvoice_xml";
  if (n.endsWith(".pdf") || file.type === "application/pdf") return "einvoice_pdf";
  return "receipt";
}

/** Nhãn dòng lịch sử (audit_log.action). */
export const HISTORY_ACTION: Record<string, string> = {
  create: "tạo",
  update: "sửa",
  delete: "xóa",
  restore: "khôi phục",
  unlock: "mở khóa",
  submit: "nộp",
  approve: "duyệt",
  request_info: "yêu cầu bổ sung",
  reopen: "mở lại",
};
