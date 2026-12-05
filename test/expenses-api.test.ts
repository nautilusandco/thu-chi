import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../worker/app.ts";
import type { AppDb } from "../worker/db/client.ts";
import { expense, moneySource, setting } from "../worker/db/schema.ts";
import type { Env } from "../worker/env.ts";
import { createTestDb } from "./helpers/db.ts";
import { createFakeR2 } from "./helpers/r2.ts";

let db: AppDb;
let env: Env;

const TOAN = "dev_user=toan%40dev.local";
const THANH = "dev_user=thanh%40dev.local";
const KT = "dev_user=ketoan%40dev.local";

async function call(cookie: string, method: string, path: string, body?: unknown) {
  const init: RequestInit = { method, headers: { Cookie: cookie } };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
  }
  const res = await createApp(() => db).fetch(new Request(`http://app/api${path}`, init), env);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers };
}

const base = {
  date: "2026-11-29",
  description: "Nguyên liệu thử món",
  categoryId: "cat_rnd",
  amountGross: 173_960,
  vatRate: 8,
  status: "paid",
  supplierName: "GO! Gò Vấp",
  moneySourceId: "ms_thanh_bank",
  branchId: "br_general",
  onCompanyBooks: true,
  invoiceStatus: "pending",
};

function upload(file: File, fields: Record<string, string> = {}) {
  const fd = new FormData();
  fd.set("file", file);
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const invoiceXml = readFileSync("test/fixtures/einvoice-sample.xml", "utf8");

beforeEach(async () => {
  db = createTestDb().db;
  env = { APP_ENV: "development", FILES: createFakeR2().bucket } as Env;
  // Giả lập đã thành lập công ty và mở tài khoản.
  await db.update(moneySource).set({ active: true }).where(eq(moneySource.owner, "company"));
  await db.update(setting).set({ value: "0398765432" }).where(eq(setting.key, "company_tax_code"));
});

describe("tạo khoản chi", () => {
  it("tiền cá nhân ghi sổ: tự tính thuế, TK Nợ theo danh mục, TK Có 3388, trước thành lập", async () => {
    const r = await call(THANH, "POST", "/expenses", base);
    expect(r.status).toBe(201);
    const d = await call(THANH, "GET", `/expenses/${r.json.id}`);
    expect(d.json.expense).toMatchObject({
      amountNet: 161_074,
      vatAmount: 12_886,
      debitAccountSuggested: "6422",
      creditAccountSuggested: "3388",
      preIncorporation: true,
      submissionStatus: "submitted",
      supplierName: "GO! Gò Vấp",
    });
    expect(d.json.issues.map((i: any) => i.code)).toEqual(expect.arrayContaining(["COMPANY_OWES_PAYER", "INVOICE_PENDING", "NO_DOCUMENTS"]));
  });

  it("ngoài sổ: chỉ sáng lập thấy, không cần kế toán duyệt", async () => {
    const r = await call(TOAN, "POST", "/expenses", { ...base, onCompanyBooks: false, moneySourceId: "ms_toan_cash", invoiceStatus: "none", noInvoiceReason: "Chợ", vatRate: null });
    expect(r.status).toBe(201);
    const d = await call(TOAN, "GET", `/expenses/${r.json.id}`);
    expect(d.json.expense).toMatchObject({ submissionStatus: "approved", debitAccountSuggested: null, creditAccountSuggested: null });
    expect((await call(THANH, "GET", `/expenses/${r.json.id}`)).status).toBe(200);
    expect((await call(KT, "GET", `/expenses/${r.json.id}`)).status).toBe(404);
    const list = await call(KT, "GET", "/expenses");
    expect(list.json.items).toHaveLength(0);
    expect(list.json.totals.gross).toBe(0);
  });

  it("kế toán không chọn được ngoài sổ; nhập khoản sáng lập trả hộ thì ghi sổ, TK Có 3388", async () => {
    expect((await call(KT, "POST", "/expenses", { ...base, onCompanyBooks: false })).status).toBe(403);
    const r = await call(KT, "POST", "/expenses", base);
    expect(r.status).toBe(201);
    const [row] = await db.select().from(expense).where(eq(expense.id, r.json.id));
    expect([row!.onCompanyBooks, row!.creditAccountSuggested]).toEqual([true, "3388"]);
  });

  it("tiền công ty không được để ngoài sổ", async () => {
    const r = await call(TOAN, "POST", "/expenses", { ...base, onCompanyBooks: false, moneySourceId: "ms_cash" });
    expect(r.status).toBe(400);
    expect(r.json.issues.some((i: any) => i.code === "OFF_BOOK_COMPANY_SOURCE")).toBe(true);
  });

  it("kế toán nhập thay nhân viên bằng quỹ tiền mặt: TK Có 1111, cảnh báo từ 5 triệu", async () => {
    const r = await call(KT, "POST", "/expenses", { ...base, moneySourceId: "ms_cash", amountGross: 6_000_000 });
    expect(r.status).toBe(201);
    expect(r.json.issues.map((i: any) => i.code)).toContain("CASH_OVER_THRESHOLD");
    const [row] = await db.select().from(expense).where(eq(expense.id, r.json.id));
    expect(row!.creditAccountSuggested).toBe("1111");
  });

  it("dữ liệu sai bị từ chối", async () => {
    expect((await call(TOAN, "POST", "/expenses", { ...base, amountGross: 10.5 })).status).toBe(400);
    expect((await call(TOAN, "POST", "/expenses", { ...base, vatRate: 7 })).status).toBe(400);
    expect((await call(TOAN, "POST", "/expenses", { ...base, date: "27/11/2026" })).status).toBe(400);
    expect((await call(TOAN, "POST", "/expenses", { ...base, categoryId: "khong_co" })).status).toBe(400);
  });

  it("nháp chỉ người tạo thấy", async () => {
    const r = await call(TOAN, "POST", "/expenses", { ...base, submit: false });
    expect((await call(TOAN, "GET", `/expenses/${r.json.id}`)).json.expense.submissionStatus).toBe("draft");
    expect((await call(THANH, "GET", `/expenses/${r.json.id}`)).status).toBe(404);
    expect((await call(KT, "GET", `/expenses/${r.json.id}`)).status).toBe(404);
  });
});

describe("sửa khoản chi", () => {
  it("chống ghi đè: sửa bằng phiên bản cũ thì báo xung đột", async () => {
    const { json } = await call(TOAN, "POST", "/expenses", base);
    expect((await call(TOAN, "PUT", `/expenses/${json.id}`, { ...base, amountGross: 200_000, version: 1 })).status).toBe(200);
    const stale = await call(KT, "PUT", `/expenses/${json.id}`, { ...base, amountGross: 300_000, version: 1 });
    expect(stale.status).toBe(409);
  });

  it("chỉ người hạch toán sửa được TK; TK phải có trong hệ thống", async () => {
    const { json } = await call(TOAN, "POST", "/expenses", base);
    expect((await call(KT, "PUT", `/expenses/${json.id}`, { ...base, debitAccountOverride: "9999" })).status).toBe(400);
    expect((await call(KT, "PUT", `/expenses/${json.id}`, { ...base, debitAccountOverride: "242" })).status).toBe(200);
    const [row] = await db.select().from(expense).where(eq(expense.id, json.id));
    expect(row!.debitAccountOverride).toBe("242");
  });

  it("khoản đã hạch toán bị khóa", async () => {
    const { json } = await call(TOAN, "POST", "/expenses", base);
    await db.update(expense).set({ submissionStatus: "booked" }).where(eq(expense.id, json.id));
    expect((await call(KT, "PUT", `/expenses/${json.id}`, base)).status).toBe(400);
    expect((await call(TOAN, "DELETE", `/expenses/${json.id}`)).status).toBe(400);
  });

  it("xóa mềm: biến mất khỏi danh sách", async () => {
    const { json } = await call(TOAN, "POST", "/expenses", base);
    expect((await call(TOAN, "DELETE", `/expenses/${json.id}`)).status).toBe(200);
    expect((await call(TOAN, "GET", `/expenses/${json.id}`)).status).toBe(404);
    const [row] = await db.select().from(expense).where(eq(expense.id, json.id));
    expect(row!.deletedAt).not.toBeNull();
  });
});

describe("trạng thái hồ sơ và bình luận", () => {
  it("kế toán yêu cầu bổ sung (bắt buộc lý do), người nộp nộp lại, kế toán duyệt", async () => {
    const { json } = await call(THANH, "POST", "/expenses", base);
    expect((await call(THANH, "POST", `/expenses/${json.id}/actions`, { action: "approve" })).status).toBe(200); // sáng lập cũng hạch toán được
    expect((await call(KT, "POST", `/expenses/${json.id}/actions`, { action: "request_info" })).status).toBe(400);
    expect((await call(KT, "POST", `/expenses/${json.id}/actions`, { action: "request_info", reason: "Thiếu biên lai" })).json.submissionStatus).toBe("needs_info");
    expect((await call(THANH, "POST", `/expenses/${json.id}/actions`, { action: "submit" })).json.submissionStatus).toBe("submitted");
    expect((await call(KT, "POST", `/expenses/${json.id}/actions`, { action: "approve" })).json.submissionStatus).toBe("approved");
    const d = await call(THANH, "GET", `/expenses/${json.id}`);
    expect(d.json.comments.map((c: any) => c.body)).toEqual(["Cần bổ sung: Thiếu biên lai"]);
  });
});

describe("chứng từ", () => {
  it("chứng từ của khoản ngoài sổ: kế toán không xem được, kể cả file", async () => {
    const { json: e } = await call(TOAN, "POST", "/expenses", { ...base, onCompanyBooks: false, moneySourceId: "ms_toan_cash", invoiceStatus: "none", noInvoiceReason: "Chợ", vatRate: null });
    const up = await call(TOAN, "POST", "/documents", upload(new File(["anh"], "bien-lai.jpg", { type: "image/jpeg" }), { docType: "receipt", expenseId: e.id }));
    expect(up.status).toBe(201);
    expect(up.json.document.visibility).toBe("founder_only");
    expect((await call(TOAN, "GET", `/documents/${up.json.document.id}/file`)).status).toBe(200);
    expect((await call(KT, "GET", `/documents/${up.json.document.id}`)).status).toBe(404);
    expect((await call(KT, "GET", `/documents/${up.json.document.id}/file`)).status).toBe(404);
    expect((await call(KT, "GET", "/documents/inbox")).json).toHaveLength(0);
  });

  it("chuyển khoản chi sang ngoài sổ thì chứng từ cũng ẩn với kế toán", async () => {
    const { json: e } = await call(TOAN, "POST", "/expenses", base);
    const up = await call(TOAN, "POST", "/documents", upload(new File(["anh"], "a.png", { type: "image/png" }), { docType: "receipt", expenseId: e.id }));
    expect((await call(KT, "GET", `/documents/${up.json.document.id}`)).status).toBe(200);
    await call(TOAN, "PUT", `/expenses/${e.id}`, { ...base, onCompanyBooks: false });
    expect((await call(KT, "GET", `/documents/${up.json.document.id}`)).status).toBe(404);
  });

  it("XML hóa đơn vào hộp chứng từ: đọc được, gợi ý khoản chờ hóa đơn, gắn thì điền số hóa đơn", async () => {
    const { json: e } = await call(KT, "POST", "/expenses", { ...base, moneySourceId: "ms_cash", amountGross: 540_000, supplierName: "Siêu thị mẫu" });
    const up = await call(KT, "POST", "/documents", upload(new File([invoiceXml], "hoadon.xml", { type: "text/xml" }), { docType: "other" }));
    expect(up.status).toBe(201);
    expect(up.json.document).toMatchObject({ docType: "einvoice_xml", processed: false, visibility: "company" });
    expect(up.json.document.parsed.number).toBe("1234");

    const detail = await call(KT, "GET", `/documents/${up.json.document.id}`);
    expect(detail.json.matches[0].id).toBe(e.id);

    expect((await call(KT, "POST", `/documents/${up.json.document.id}/links`, { expenseId: e.id })).status).toBe(200);
    const d = await call(KT, "GET", `/expenses/${e.id}`);
    expect(d.json.expense).toMatchObject({ invoiceStatus: "has", invoiceNo: "1234", invoiceSymbol: "1C26TAA" });
    expect(d.json.documents).toHaveLength(1);
    expect(d.json.invoiceChecks).toEqual([]);
    expect((await call(KT, "GET", "/documents/inbox")).json).toHaveLength(0);

    // Tải lại cùng hóa đơn thì báo trùng.
    const dup = await call(KT, "POST", "/documents", upload(new File([invoiceXml], "hoadon-2.xml", { type: "text/xml" }), { docType: "other" }));
    expect(dup.json.duplicates).toHaveLength(1);
  });

  it("chặn file lạ và file quá lớn", async () => {
    const exe = await call(TOAN, "POST", "/documents", upload(new File(["MZ"], "virus.exe", { type: "application/x-msdownload" }), { docType: "other" }));
    expect(exe.status).toBe(415);
    const big = await call(TOAN, "POST", "/documents", upload(new File([new Uint8Array(16 * 1024 * 1024)], "a.jpg", { type: "image/jpeg" }), { docType: "receipt" }));
    expect(big.status).toBe(413);
  });

  it("xem XML trực tiếp dưới dạng văn bản, có chặn script", async () => {
    const up = await call(KT, "POST", "/documents", upload(new File([invoiceXml], "hd.xml", { type: "text/xml" }), { docType: "other" }));
    const f = await call(KT, "GET", `/documents/${up.json.document.id}/file`);
    expect(f.headers.get("Content-Type")).toContain("text/plain");
    expect(f.headers.get("Content-Security-Policy")).toContain("sandbox");
  });
});
