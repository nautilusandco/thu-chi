import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../worker/app.ts";
import type { AppDb } from "../worker/db/client.ts";
import type { Env } from "../worker/env.ts";
import { createTestDb } from "./helpers/db.ts";
import { createFakeR2 } from "./helpers/r2.ts";

let db: AppDb;
let raw: ReturnType<typeof createTestDb>["raw"];
let env: Env;

const TOAN = "dev_user=toan%40dev.local";
const KT = "dev_user=ketoan%40dev.local";

async function call(cookie: string, method: string, path: string, body?: unknown) {
  const init: RequestInit = { method, headers: { Cookie: cookie } };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
  }
  const res = await createApp(() => db).fetch(new Request(`http://app/api${path}`, init), env);
  return { status: res.status, json: (await res.json()) as any };
}

const exp = {
  date: "2026-11-29",
  description: "Thử món",
  categoryId: "cat_rnd",
  amountGross: 500_000,
  vatRate: null,
  status: "paid",
  moneySourceId: "ms_toan_bank",
  branchId: "br_general",
  onCompanyBooks: true,
  invoiceStatus: "pending",
};

beforeEach(() => {
  ({ db, raw } = createTestDb());
  env = { DB: undefined as never, FILES: createFakeR2() as never, APP_ENV: "development", ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" };
});

describe("Tổng quan và tiền sáng lập", () => {
  it("tổng hợp theo danh mục, tháng; kế toán không thấy khoản ngoài sổ và bảng tiền sáng lập", async () => {
    await call(TOAN, "POST", "/expenses", exp);
    await call(TOAN, "POST", "/expenses", { ...exp, amountGross: 200_000, onCompanyBooks: false, moneySourceId: "ms_toan_cash", date: "2026-10-05", categoryId: "cat_thi_cong" });
    await call(TOAN, "POST", "/expenses", { ...exp, amountGross: 9_999, status: "planned" });

    const f = await call(TOAN, "GET", "/overview");
    expect(f.status).toBe(200);
    expect(f.json.totals).toMatchObject({ count: 3, paid: 700_000, planned: 9_999, offBook: 200_000, pendingInvoice: 500_000 });
    expect(f.json.byCategory[0]).toMatchObject({ categoryId: "cat_rnd", gross: 500_000 });
    expect(f.json.byMonth.map((m: any) => m.month)).toEqual(["2026-11", "2026-10"]);
    expect(f.json.founders).toHaveLength(2);

    const onlyBooks = await call(TOAN, "GET", "/overview?books=on");
    expect(onlyBooks.json.totals.paid).toBe(500_000);

    const k = await call(KT, "GET", "/overview");
    expect(k.json.totals).toMatchObject({ paid: 500_000, offBook: 0 });
    expect(k.json.founders).toEqual([]);
    expect(k.json.ledgers.every((l: any) => l.source.owner === "company")).toBe(true);

    const period = await call(TOAN, "GET", "/overview?from=2026-11-01&to=2026-11-30");
    expect(period.json.totals.paid).toBe(500_000);
  });

  it("tiền mỗi sáng lập: ngoài sổ, trả hộ, chuyển qua lại với công ty, góp vốn", async () => {
    raw.exec(`UPDATE money_source SET active = 1 WHERE owner = 'company'`);
    await call(TOAN, "POST", "/expenses", exp); // trả hộ 500k
    await call(TOAN, "POST", "/expenses", { ...exp, amountGross: 200_000, onCompanyBooks: false, moneySourceId: "ms_toan_cash" }); // ngoài sổ
    await call(TOAN, "POST", "/transfers", { date: "2026-12-01", fromSourceId: "ms_toan_bank", toSourceId: "ms_bank", amount: 1_000_000 });
    await call(TOAN, "POST", "/transfers", { date: "2026-12-02", fromSourceId: "ms_bank", toSourceId: "ms_toan_bank", amount: 300_000 });
    await call(TOAN, "POST", "/ledgers/ms_cash/entries", {
      date: "2026-12-03", direction: "in", flowTypeId: "ft_capital", description: "Góp vốn", amount: 2_000_000, counterpartyPersonId: "p_toan",
    });
    const toan = (await call(TOAN, "GET", "/overview")).json.founders.find((x: any) => x.personId === "p_toan");
    expect(toan).toMatchObject({
      offBook: 200_000,
      paidForCompany: 500_000,
      toCompany: 1_000_000,
      fromCompany: 300_000,
      capital: 2_000_000,
      companyOwes: 1_200_000,
      total: 3_400_000,
    });
    const thanh = (await call(TOAN, "GET", "/overview")).json.founders.find((x: any) => x.personId === "p_thanh");
    expect(thanh.total).toBe(0);
  });
});

describe("Việc cần làm", () => {
  it("kế toán thấy hàng chờ duyệt và khoản thiếu chứng từ; người nhập thấy nháp của mình", async () => {
    await call(TOAN, "POST", "/expenses", exp);
    await call(TOAN, "POST", "/expenses", { ...exp, submit: false, description: "Nháp" });
    const k = await call(KT, "GET", "/todo");
    expect(k.status).toBe(200);
    const kb = Object.fromEntries(k.json.buckets.map((b: any) => [b.key, b]));
    expect(kb.review.count).toBe(1);
    expect(kb.no_documents.count).toBe(1);
    expect(kb.pending_invoice.total).toBe(500_000);
    expect(kb.drafts.count).toBe(0); // nháp của người khác

    const t = await call(TOAN, "GET", "/todo");
    const tb = Object.fromEntries(t.json.buckets.map((b: any) => [b.key, b]));
    expect(tb.drafts.items[0].description).toBe("Nháp");
  });
});

describe("Sửa cấu hình", () => {
  it("cài đặt: sáng lập sửa được, kế toán không; ngày thành lập để trống được", async () => {
    expect((await call(KT, "PUT", "/config/settings", { company_tax_code: "0312345678" })).status).toBe(403);
    const r = await call(TOAN, "PUT", "/config/settings", { company_tax_code: "0312345678", incorporation_date: "2027-01-15", cash_payment_threshold: 5_000_000 });
    expect(r.status).toBe(200);
    let cfg = (await call(TOAN, "GET", "/config")).json;
    expect(cfg.settings).toMatchObject({ company_tax_code: "0312345678", incorporation_date: "2027-01-15" });
    expect((await call(TOAN, "PUT", "/config/settings", { incorporation_date: "" })).status).toBe(200);
    cfg = (await call(TOAN, "GET", "/config")).json;
    expect(cfg.settings.incorporation_date).toBeNull();
    expect((await call(TOAN, "PUT", "/config/settings", { company_tax_code: "123" })).status).toBe(400);
  });

  it("nguồn tiền: bật quỹ công ty với số dư đầu kỳ; thêm két quán; tiền cá nhân phải có chủ", async () => {
    const cfg = (await call(TOAN, "GET", "/config")).json;
    const cash = cfg.moneySources.find((m: any) => m.id === "ms_cash");
    const body = { ...cash, active: true, openingBalance: 2_000_000, openingDate: "2027-01-15" };
    expect((await call(KT, "PUT", "/config/money-sources/ms_cash", body)).status).toBe(403);
    expect((await call(TOAN, "PUT", "/config/money-sources/ms_cash", body)).status).toBe(200);
    const l = await call(KT, "GET", "/ledgers/ms_cash");
    expect(l.json.closing).toBe(2_000_000);
    expect((await call(TOAN, "PUT", "/config/money-sources/ms_cash", body)).status).toBe(409); // version cũ

    const drawer = await call(TOAN, "POST", "/config/money-sources", {
      kind: "cash_drawer", name: "Két Quán 1", accountCode: "1111", voucherPrefixIn: "pt", voucherPrefixOut: "pc", branchId: "br_quan1", openingBalance: 0, active: true,
    });
    expect(drawer.status).toBe(201);
    const personal = await call(TOAN, "POST", "/config/money-sources", { kind: "personal_bank", name: "TK khác", openingBalance: 0, active: true });
    expect(personal.status).toBe(400);
  });

  it("danh mục và tài khoản: kế toán sửa được, TK phải tồn tại", async () => {
    const cat = { name: "Nguyên liệu", groupName: "Vận hành", defaultDebitAccount: "152", accountingNote: null, fixedAssetEligible: false, active: true };
    expect((await call(KT, "PUT", "/config/categories/cat_nguyen_lieu", cat)).status).toBe(200);
    expect((await call(KT, "PUT", "/config/categories/cat_nguyen_lieu", { ...cat, defaultDebitAccount: "999" })).status).toBe(400);
    expect((await call(KT, "POST", "/config/accounts", { code: "1388", name: "Phải thu khác", side: "debit", active: true })).status).toBe(201);
    expect((await call(KT, "POST", "/config/accounts", { code: "1388", name: "x", side: "debit", active: true })).status).toBe(400);
  });

  it("người: kế toán thêm nhân viên, không thêm sáng lập; người dùng chỉ sáng lập quản lý", async () => {
    const p = await call(KT, "POST", "/config/persons", { name: "Nguyễn Văn Lan", kind: "employee", active: true });
    expect(p.status).toBe(201);
    expect((await call(KT, "POST", "/config/persons", { name: "X", kind: "founder", active: true })).status).toBe(403);
    expect((await call(KT, "GET", "/config/users")).status).toBe(403);

    const u = await call(TOAN, "POST", "/config/users", { email: "KeToan@Nautilusco.net", name: "Kế toán", role: "accountant", active: true });
    expect(u.status).toBe(201);
    const users = (await call(TOAN, "GET", "/config/users")).json;
    expect(users.find((x: any) => x.id === u.json.id).email).toBe("ketoan@nautilusco.net");
    expect((await call(TOAN, "POST", "/config/users", { email: "ketoan@nautilusco.net", name: "Trùng", role: "accountant", active: true })).status).toBe(400);
    expect((await call(TOAN, "PUT", "/config/users/u_toan", { email: "toan@dev.local", name: "Toàn", role: "founder", active: false })).status).toBe(400);
  });
});
