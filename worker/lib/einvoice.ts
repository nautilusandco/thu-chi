/**
 * Đọc file XML hóa đơn điện tử (Nghị định 123/2020, Thông tư 78/2021).
 * Cấu trúc chính: HDon > DLHDon > TTChung (ký hiệu, số, ngày) + NDHDon (NBan, NMua, DSHHDVu, TToan).
 * File có thể nằm trong phong bì TDiep; hàm tự tìm nút DLHDon.
 */
import { XMLParser } from "fast-xml-parser";

export interface ParsedInvoiceItem {
  name: string;
  unit: string | null;
  quantity: number | null;
  unitPrice: number | null;
  amount: number | null;
  vatRate: number | null;
}

export interface ParsedInvoice {
  kind: "einvoice";
  templateNo: string | null;
  /** Ký hiệu đầy đủ, ví dụ "1C24TAA" (ký hiệu mẫu số + ký hiệu hóa đơn). */
  symbol: string | null;
  number: string | null;
  date: string | null;
  currency: string | null;
  seller: { name: string | null; taxCode: string | null; address: string | null };
  buyer: { name: string | null; taxCode: string | null; address: string | null };
  items: ParsedInvoiceItem[];
  totalBeforeTax: number | null;
  totalVat: number | null;
  totalPayment: number | null;
  /** Các thuế suất xuất hiện trên hóa đơn (%, không gồm KCT/KKKNT). */
  vatRates: number[];
  taxAuthorityCode: string | null;
}

type Node = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  trimValues: true,
  removeNSPrefix: true,
  isArray: (name) => name === "HHDVu" || name === "LTSuat",
});

function findKey(node: unknown, key: string, depth = 0): Node | null {
  if (!node || typeof node !== "object" || depth > 8) return null;
  const obj = node as Node;
  if (key in obj && obj[key] && typeof obj[key] === "object") return obj[key] as Node;
  for (const v of Object.values(obj)) {
    const found = findKey(v, key, depth + 1);
    if (found) return found;
  }
  return null;
}

const str = (v: unknown): string | null => {
  if (v === undefined || v === null || typeof v === "object") return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};

const num = (v: unknown): number | null => {
  const s = str(v);
  if (!s) return null;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

const money = (v: unknown): number | null => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};

/** "8%" → 8; "KCT", "KKKNT" → null. */
export function parseVatRate(v: unknown): number | null {
  const s = str(v);
  if (!s) return null;
  const m = /^(\d+(?:[.,]\d+)?)\s*%?$/.exec(s);
  return m ? Number(m[1]!.replace(",", ".")) : null;
}

export class InvoiceParseError extends Error {}

export function parseEInvoiceXml(xml: string): ParsedInvoice {
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch {
    throw new InvoiceParseError("File XML không đọc được.");
  }
  const dl = findKey(doc, "DLHDon");
  if (!dl) throw new InvoiceParseError("Không phải file XML hóa đơn điện tử (thiếu DLHDon).");
  const tt = (dl.TTChung ?? {}) as Node;
  const nd = (dl.NDHDon ?? {}) as Node;
  const nban = (nd.NBan ?? {}) as Node;
  const nmua = (nd.NMua ?? {}) as Node;
  const ttoan = (nd.TToan ?? {}) as Node;
  const list = ((nd.DSHHDVu as Node | undefined)?.HHDVu ?? []) as Node[];

  const items: ParsedInvoiceItem[] = list
    .filter((it) => str(it.THHDVu))
    .map((it) => ({
      name: str(it.THHDVu)!,
      unit: str(it.DVTinh),
      quantity: num(it.SLuong),
      unitPrice: num(it.DGia),
      amount: money(it.ThTien),
      vatRate: parseVatRate(it.TSuat),
    }));

  const rateRows = ((ttoan.THTTLTSuat as Node | undefined)?.LTSuat ?? []) as Node[];
  const rates = new Set<number>();
  for (const r of rateRows) {
    const v = parseVatRate(r.TSuat);
    if (v !== null) rates.add(v);
  }
  for (const it of items) if (it.vatRate !== null) rates.add(it.vatRate);
  const headerRate = parseVatRate(tt.TSuat ?? ttoan.TSuat);
  if (headerRate !== null) rates.add(headerRate);

  const templateNo = str(tt.KHMSHDon);
  const series = str(tt.KHHDon);

  return {
    kind: "einvoice",
    templateNo,
    symbol: series ? `${templateNo ?? ""}${series}` : null,
    number: str(tt.SHDon),
    date: str(tt.NLap)?.slice(0, 10) ?? null,
    currency: str(tt.DVTTe),
    seller: { name: str(nban.Ten), taxCode: str(nban.MST), address: str(nban.DChi) },
    buyer: { name: str(nmua.Ten), taxCode: str(nmua.MST), address: str(nmua.DChi) },
    items,
    totalBeforeTax: money(ttoan.TgTCThue),
    totalVat: money(ttoan.TgTThue),
    totalPayment: money(ttoan.TgTTTBSo),
    vatRates: [...rates].sort((a, b) => b - a),
    taxAuthorityCode: str(findKeyValue(doc, "MCCQT")),
  };
}

function findKeyValue(node: unknown, key: string, depth = 0): unknown {
  if (!node || typeof node !== "object" || depth > 4) return undefined;
  const obj = node as Node;
  if (key in obj) return obj[key];
  for (const v of Object.values(obj)) {
    const found = findKeyValue(v, key, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

export interface InvoiceCheck {
  code: "TOTAL_MISMATCH" | "BUYER_NOT_COMPANY" | "BUYER_TAX_MISSING" | "VAT_RATE_MISMATCH" | "DUPLICATE";
  level: "warn" | "error";
  message: string;
}

const normTax = (s: string | null | undefined) => (s ?? "").replace(/[\s-]/g, "");

/** So hóa đơn với khoản chi và thông tin công ty. Trùng hóa đơn kiểm tra riêng (cần DB). */
export function checkInvoice(
  inv: ParsedInvoice,
  ctx: { companyTaxCode: string | null; amountGross: number | null; vatRate: number | null },
): InvoiceCheck[] {
  const out: InvoiceCheck[] = [];
  if (ctx.amountGross !== null && inv.totalPayment !== null && inv.totalPayment !== ctx.amountGross) {
    out.push({
      code: "TOTAL_MISMATCH",
      level: "warn",
      message: `Tổng tiền trên hóa đơn (${fmt(inv.totalPayment)}) khác số tiền đã nhập (${fmt(ctx.amountGross)}).`,
    });
  }
  if (!inv.buyer.taxCode) {
    out.push({
      code: "BUYER_TAX_MISSING",
      level: "warn",
      message: "Hóa đơn không ghi mã số thuế bên mua: chi phí có thể không được trừ, thuế GTGT không được khấu trừ.",
    });
  } else if (ctx.companyTaxCode && normTax(inv.buyer.taxCode) !== normTax(ctx.companyTaxCode)) {
    out.push({
      code: "BUYER_NOT_COMPANY",
      level: "warn",
      message: `Bên mua trên hóa đơn (MST ${inv.buyer.taxCode}) không phải công ty.`,
    });
  }
  if (ctx.vatRate !== null && inv.vatRates.length > 0 && !inv.vatRates.includes(ctx.vatRate)) {
    out.push({
      code: "VAT_RATE_MISMATCH",
      level: "warn",
      message: `Thuế suất trên hóa đơn (${inv.vatRates.map((r) => `${r}%`).join(", ")}) khác thuế suất đã chọn (${ctx.vatRate}%).`,
    });
  }
  return out;
}

const fmt = (n: number) => `${new Intl.NumberFormat("vi-VN").format(n)} đ`;
