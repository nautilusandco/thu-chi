import { describe, expect, it } from "vitest";
import { calcExpense, splitVat, type CalcInput } from "../shared/calc.ts";

const base: CalcInput = {
  date: "2026-12-01",
  amountGross: 1_000_000,
  vatRate: null,
  status: "paid",
  onCompanyBooks: true,
  category: { defaultDebitAccount: "6422", fixedAssetEligible: false },
  source: { owner: "company", kind: "bank", accountCode: "1121" },
  branchId: "br_quan1",
  invoiceStatus: "has",
  noInvoiceReason: null,
  documentCount: 1,
  today: "2026-12-05",
  fixedAssetThreshold: 30_000_000,
  cashPaymentThreshold: 5_000_000,
};
const codes = (i: Partial<CalcInput>) => calcExpense({ ...base, ...i }).issues.map((x) => x.code);

describe("tách thuế GTGT: khớp kết quả file Excel đang dùng", () => {
  // [gross, rate, net Excel, vat Excel] lấy từ file "1 - Chi tieu.xlsx".
  const rows: [number, number | null, number, number][] = [
    [33_000_000, 10, 30_000_000, 3_000_000],
    [5_400_000, 8, 5_000_000, 400_000],
    [3_300_000, 10, 3_000_000, 300_000],
    [45_000_000, null, 45_000_000, 0],
    [372_600, 8, 345_000, 27_600],
    [500_000, 0, 500_000, 0],
    [173_960, 8, 161_074, 12_886],
    [267_680, 8, 247_852, 19_828],
    [668_640, 8, 619_111, 49_529],
    [191_075, 8, 176_921, 14_154],
    [121_200, 8, 112_222, 8_978],
    [1_127_420, 8, 1_043_907, 83_513],
  ];
  it.each(rows)("%i đ, thuế %s%%", (gross, rate, net, vat) => {
    expect(splitVat(gross, rate)).toEqual({ amountNet: net, vatAmount: vat });
  });
  it("làm tròn nửa lên", () => {
    expect(splitVat(105, 10).amountNet).toBe(95); // 95,45 → 95
    expect(splitVat(1_100_005, 10).amountNet).toBe(1_000_005); // 1.000.004,5 → 1.000.005
  });
});

describe("TK Nợ gợi ý", () => {
  const fa = { defaultDebitAccount: "153", fixedAssetEligible: true };
  it("thiết bị từ 30 triệu tiền hàng → 2111", () => {
    expect(calcExpense({ ...base, category: fa, amountGross: 33_000_000, vatRate: 10 }).debitAccountSuggested).toBe("2111");
    expect(codes({ category: fa, amountGross: 33_000_000, vatRate: 10 })).toContain("FIXED_ASSET");
  });
  it("thiết bị dưới ngưỡng (tiền hàng < 30 triệu dù tổng ≥ 30 triệu) → TK mặc định", () => {
    expect(calcExpense({ ...base, category: fa, amountGross: 32_000_000, vatRate: 10 }).debitAccountSuggested).toBe("153");
  });
  it("ngoài sổ hoặc chưa có danh mục → trống", () => {
    expect(calcExpense({ ...base, onCompanyBooks: false, source: null }).debitAccountSuggested).toBeNull();
    expect(calcExpense({ ...base, category: null }).debitAccountSuggested).toBeNull();
  });
});

describe("TK Có gợi ý", () => {
  it("theo nguồn tiền của công ty", () => {
    expect(calcExpense(base).creditAccountSuggested).toBe("1121");
    expect(calcExpense({ ...base, source: { owner: "company", kind: "cash_fund", accountCode: "1111" } }).creditAccountSuggested).toBe("1111");
  });
  it("tiền cá nhân nhưng ghi sổ → 3388", () => {
    const r = calcExpense({ ...base, source: { owner: "personal", kind: "personal_bank", accountCode: null } });
    expect(r.creditAccountSuggested).toBe("3388");
    expect(r.issues.map((i) => i.code)).toContain("COMPANY_OWES_PAYER");
  });
  it("đã đặt hàng → 331; dự kiến hoặc ngoài sổ → trống", () => {
    expect(calcExpense({ ...base, status: "ordered" }).creditAccountSuggested).toBe("331");
    expect(calcExpense({ ...base, status: "planned" }).creditAccountSuggested).toBeNull();
    expect(
      calcExpense({ ...base, onCompanyBooks: false, source: { owner: "personal", kind: "personal_cash", accountCode: null } })
        .creditAccountSuggested,
    ).toBeNull();
  });
});

describe("cảnh báo và lỗi", () => {
  const cash = { owner: "company" as const, kind: "cash_fund" as const, accountCode: "1111" };
  it("tiền công ty không được để ngoài sổ", () => {
    const r = calcExpense({ ...base, onCompanyBooks: false });
    expect(r.issues.find((i) => i.code === "OFF_BOOK_COMPANY_SOURCE")?.level).toBe("error");
  });
  it("từ 5 triệu trả tiền mặt thì cảnh báo; dưới 5 triệu hoặc chuyển khoản thì không", () => {
    expect(codes({ source: cash, amountGross: 5_000_000 })).toContain("CASH_OVER_THRESHOLD");
    expect(codes({ source: cash, amountGross: 4_999_999 })).not.toContain("CASH_OVER_THRESHOLD");
    expect(codes({ amountGross: 50_000_000 })).not.toContain("CASH_OVER_THRESHOLD");
  });
  it("thiếu danh mục, quán, nguồn tiền, chứng từ", () => {
    expect(codes({ category: null, branchId: null, source: null, documentCount: 0 })).toEqual(
      expect.arrayContaining(["MISSING_CATEGORY", "MISSING_BRANCH", "MISSING_SOURCE", "NO_DOCUMENTS"]),
    );
  });
  it("không hóa đơn phải có lý do; không hóa đơn thì không điền thuế suất", () => {
    expect(codes({ invoiceStatus: "none" })).toContain("NO_INVOICE_REASON");
    expect(codes({ invoiceStatus: "none", noInvoiceReason: "Mua ở chợ" })).not.toContain("NO_INVOICE_REASON");
    expect(codes({ invoiceStatus: "none", noInvoiceReason: "x", vatRate: 8 })).toContain("VAT_WITHOUT_INVOICE");
  });
  it("ngày bất thường", () => {
    expect(codes({ date: "2027-01-05" })).toContain("DATE_FUTURE");
    expect(codes({ date: "2027-01-04" })).not.toContain("DATE_FUTURE");
    expect(codes({ date: "2019-12-31" })).toContain("DATE_TOO_OLD");
  });
  it("số tiền không hợp lệ", () => {
    expect(codes({ amountGross: 0 })).toContain("AMOUNT_INVALID");
    expect(codes({ amountGross: 10.5 })).toContain("AMOUNT_INVALID");
  });
});
