import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkInvoice, InvoiceParseError, parseEInvoiceXml, parseVatRate } from "../worker/lib/einvoice.ts";

const xml = readFileSync("test/fixtures/einvoice-sample.xml", "utf8");

describe("đọc XML hóa đơn điện tử", () => {
  const inv = parseEInvoiceXml(xml);
  it("thông tin chung", () => {
    expect(inv.symbol).toBe("1C26TAA");
    expect(inv.number).toBe("1234");
    expect(inv.date).toBe("2026-12-03");
    expect(inv.seller).toMatchObject({ name: "CÔNG TY TNHH SIÊU THỊ MẪU", taxCode: "0312345678" });
    expect(inv.buyer.taxCode).toBe("0398765432");
    expect(inv.taxAuthorityCode).toBe("00ABCDEF1234567890");
  });
  it("dòng hàng và tổng tiền", () => {
    expect(inv.items).toHaveLength(2);
    expect(inv.items[0]).toEqual({ name: "Dầu ăn 5L", unit: "Can", quantity: 2, unitPrice: 150000, amount: 300000, vatRate: 8 });
    expect([inv.totalBeforeTax, inv.totalVat, inv.totalPayment]).toEqual([500000, 40000, 540000]);
    expect(inv.vatRates).toEqual([8]);
  });
  it("thuế suất", () => {
    expect(parseVatRate("10%")).toBe(10);
    expect(parseVatRate("KCT")).toBeNull();
    expect(parseVatRate("5")).toBe(5);
  });
  it("file không phải hóa đơn", () => {
    expect(() => parseEInvoiceXml("<a><b/></a>")).toThrow(InvoiceParseError);
    expect(() => parseEInvoiceXml("không phải xml <<<")).toThrow(InvoiceParseError);
  });
});

describe("kiểm tra hóa đơn với khoản chi", () => {
  const inv = parseEInvoiceXml(xml);
  const codes = (ctx: Parameters<typeof checkInvoice>[1]) => checkInvoice(inv, ctx).map((c) => c.code);
  it("khớp hoàn toàn thì không cảnh báo", () => {
    expect(codes({ companyTaxCode: "0398765432", amountGross: 540000, vatRate: 8 })).toEqual([]);
  });
  it("lệch tổng tiền, sai bên mua, sai thuế suất", () => {
    expect(codes({ companyTaxCode: "0300000001", amountGross: 500000, vatRate: 10 })).toEqual([
      "TOTAL_MISMATCH",
      "BUYER_NOT_COMPANY",
      "VAT_RATE_MISMATCH",
    ]);
  });
  it("hóa đơn không có MST bên mua", () => {
    const noBuyer = { ...inv, buyer: { name: "Khách lẻ", taxCode: null, address: null } };
    expect(checkInvoice(noBuyer, { companyTaxCode: null, amountGross: null, vatRate: null })[0]?.code).toBe("BUYER_TAX_MISSING");
  });
});
