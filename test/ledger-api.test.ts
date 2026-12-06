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

const expenseBase = {
  date: "2026-11-29",
  description: "Nguyên liệu thử món",
  categoryId: "cat_rnd",
  amountGross: 500_000,
  vatRate: null,
  status: "paid",
  supplierName: "Chợ Bà Chiểu",
  moneySourceId: "ms_toan_bank",
  branchId: "br_general",
  onCompanyBooks: true,
  invoiceStatus: "none",
  noInvoiceReason: "Mua ở chợ",
};

const ledger = (cookie: string, source: string, qs = "") => call(cookie, "GET", `/ledgers/${source}${qs}`);
const live = (rows: any[]) => rows.filter((r) => !r.cancelled);

beforeEach(() => {
  ({ db, raw } = createTestDb());
  env = { DB: undefined as never, FILES: createFakeR2() as never, APP_ENV: "development", ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" };
});

function openCompanyBooks() {
  raw.exec(`UPDATE money_source SET active = 1 WHERE owner = 'company'`);
  raw.exec(`UPDATE money_source SET opening_balance = 1000000 WHERE id = 'ms_cash'`);
}

describe("Dòng sổ tự sinh từ khoản chi", () => {
  it("khoản đã thanh toán sinh một dòng chi ở sổ nguồn tiền, sửa khoản thì dòng cập nhật", async () => {
    const r = await call(TOAN, "POST", "/expenses", expenseBase);
    expect(r.status).toBe(201);
    let l = await ledger(TOAN, "ms_toan_bank");
    expect(l.status).toBe(200);
    expect(l.json.rows).toHaveLength(1);
    expect(l.json.rows[0]).toMatchObject({
      kind: "expense",
      expenseId: r.json.id,
      amountOut: 500_000,
      balance: -500_000,
      counterpartyName: "Chợ Bà Chiểu",
      counterAccount: null, // nguồn cá nhân không có TK
      invoiceStatus: "none",
      voucherNo: null,
    });
    expect(l.json.outNoInvoice).toBe(500_000);

    const detail = await call(TOAN, "GET", `/expenses/${r.json.id}`);
    await call(TOAN, "PUT", `/expenses/${r.json.id}`, { ...expenseBase, amountGross: 650_000, version: detail.json.expense.version });
    l = await ledger(TOAN, "ms_toan_bank");
    expect(l.json.rows).toHaveLength(1);
    expect(l.json.rows[0].amountOut).toBe(650_000);
  });

  it("nháp chưa sinh dòng; nộp thì có; chưa thanh toán hoặc xóa thì dòng biến mất", async () => {
    const r = await call(TOAN, "POST", "/expenses", { ...expenseBase, submit: false });
    expect((await ledger(TOAN, "ms_toan_bank")).json.rows).toHaveLength(0);

    await call(TOAN, "POST", `/expenses/${r.json.id}/actions`, { action: "submit" });
    expect((await ledger(TOAN, "ms_toan_bank")).json.rows).toHaveLength(1);

    const v = (await call(TOAN, "GET", `/expenses/${r.json.id}`)).json.expense.version;
    await call(TOAN, "PUT", `/expenses/${r.json.id}`, { ...expenseBase, status: "planned", version: v });
    expect((await ledger(TOAN, "ms_toan_bank")).json.rows).toHaveLength(0);

    const v2 = (await call(TOAN, "GET", `/expenses/${r.json.id}`)).json.expense.version;
    await call(TOAN, "PUT", `/expenses/${r.json.id}`, { ...expenseBase, version: v2 });
    expect((await ledger(TOAN, "ms_toan_bank")).json.rows).toHaveLength(1);
    await call(TOAN, "DELETE", `/expenses/${r.json.id}`);
    expect((await ledger(TOAN, "ms_toan_bank")).json.rows).toHaveLength(0);
  });

  it("quỹ tiền mặt công ty: phiếu chi đánh số theo năm; đổi nguồn thì phiếu cũ bị hủy nhưng giữ số", async () => {
    openCompanyBooks();
    const a = await call(TOAN, "POST", "/expenses", { ...expenseBase, moneySourceId: "ms_cash" });
    const b = await call(TOAN, "POST", "/expenses", { ...expenseBase, moneySourceId: "ms_cash", amountGross: 200_000 });
    expect(a.status).toBe(201);
    let l = await ledger(KT, "ms_cash");
    expect(l.json.rows.map((r: any) => r.voucherNo)).toEqual(["PC26-0001", "PC26-0002"]);
    expect(l.json.rows[0].counterAccount).toBe("6422"); // TK Nợ của khoản chi
    expect(l.json.opening).toBe(1_000_000);
    expect(l.json.closing).toBe(300_000);

    const v = (await call(TOAN, "GET", `/expenses/${a.json.id}`)).json.expense.version;
    await call(TOAN, "PUT", `/expenses/${a.json.id}`, { ...expenseBase, moneySourceId: "ms_bank", version: v });
    l = await ledger(KT, "ms_cash");
    expect(l.json.rows[0]).toMatchObject({ voucherNo: "PC26-0001", cancelled: true });
    expect(l.json.closing).toBe(800_000);
    const bank = await ledger(KT, "ms_bank");
    expect(bank.json.rows).toHaveLength(1);
    expect(bank.json.rows[0].voucherNo).toBeNull();

    // Phiếu mới tiếp tục số, không dùng lại số đã hủy.
    await call(TOAN, "POST", "/expenses", { ...expenseBase, moneySourceId: "ms_cash", amountGross: 1 });
    l = await ledger(KT, "ms_cash");
    expect(l.json.rows.at(-1).voucherNo).toBe("PC26-0003");
    expect(b.status).toBe(201);
  });
});

describe("Phân quyền sổ", () => {
  it("kế toán chỉ thấy sổ của công ty, không thấy sổ tiền cá nhân", async () => {
    await call(TOAN, "POST", "/expenses", { ...expenseBase, onCompanyBooks: false });
    const list = await call(KT, "GET", "/ledgers");
    expect(list.status).toBe(200);
    expect(list.json.every((l: any) => l.source.owner === "company")).toBe(true);
    expect((await ledger(KT, "ms_toan_bank")).status).toBe(404);

    const founder = await call(TOAN, "GET", "/ledgers");
    const toanBank = founder.json.find((l: any) => l.source.id === "ms_toan_bank");
    expect(toanBank).toMatchObject({ totalOut: 500_000, balance: -500_000, count: 1 });
  });

  it("kế toán không ghi được vào sổ cá nhân và không chuyển tiền từ tiền cá nhân", async () => {
    openCompanyBooks();
    const e = await call(KT, "POST", "/ledgers/ms_toan_cash/entries", {
      date: "2026-12-01", direction: "in", flowTypeId: "ft_other_in", description: "x", amount: 1,
    });
    expect(e.status).toBe(404);
    const t = await call(KT, "POST", "/transfers", { date: "2026-12-01", fromSourceId: "ms_toan_bank", toSourceId: "ms_bank", amount: 1 });
    expect(t.status).toBe(404);
  });
});

describe("Ghi tay và chuyển tiền", () => {
  it("phiếu thu ghi tay: số PT, TK đối ứng theo loại, sửa, hủy giữ số", async () => {
    openCompanyBooks();
    const r = await call(KT, "POST", "/ledgers/ms_cash/entries", {
      date: "2026-12-01", direction: "in", flowTypeId: "ft_capital", description: "Góp vốn đợt 1", amount: 5_000_000, counterpartyPersonId: "p_toan",
    });
    expect(r.status).toBe(201);
    expect(r.json.voucherNo).toBe("PT26-0001");
    let l = await ledger(KT, "ms_cash");
    expect(l.json.rows[0]).toMatchObject({ counterAccount: "4111", counterpartyName: "Nguyễn Hữu Toàn", balance: 6_000_000, kind: "manual" });

    const put = await call(KT, "PUT", `/ledgers/ms_cash/entries/${r.json.id}`, {
      date: "2026-12-01", direction: "in", flowTypeId: "ft_capital", description: "Góp vốn đợt 1", amount: 4_000_000, version: l.json.rows[0].version,
    });
    expect(put.status).toBe(200);
    l = await ledger(KT, "ms_cash");
    expect(l.json.closing).toBe(5_000_000);

    const stale = await call(KT, "PUT", `/ledgers/ms_cash/entries/${r.json.id}`, {
      date: "2026-12-01", direction: "in", flowTypeId: "ft_capital", description: "x", amount: 1, version: 1,
    });
    expect(stale.status).toBe(409);

    expect((await call(KT, "DELETE", `/ledgers/ms_cash/entries/${r.json.id}`)).status).toBe(200);
    l = await ledger(KT, "ms_cash");
    expect(l.json.rows[0]).toMatchObject({ voucherNo: "PT26-0001", cancelled: true });
    expect(l.json.closing).toBe(1_000_000);
  });

  it("không ghi tay khoản chi phí hay chuyển nội bộ; không ghi vào nguồn đang tắt", async () => {
    const off = await call(TOAN, "POST", "/ledgers/ms_cash/entries", {
      date: "2026-12-01", direction: "in", flowTypeId: "ft_capital", description: "x", amount: 1,
    });
    expect(off.status).toBe(400);
    openCompanyBooks();
    for (const flowTypeId of ["ft_expense", "ft_transfer_out"]) {
      const r = await call(TOAN, "POST", "/ledgers/ms_cash/entries", { date: "2026-12-01", direction: "out", flowTypeId, description: "x", amount: 1 });
      expect(r.status).toBe(400);
    }
    const wrongDir = await call(TOAN, "POST", "/ledgers/ms_cash/entries", { date: "2026-12-01", direction: "out", flowTypeId: "ft_capital", description: "x", amount: 1 });
    expect(wrongDir.status).toBe(400);
  });

  it("chuyển tiền sinh hai dòng; hủy một bên thì hủy cả hai", async () => {
    openCompanyBooks();
    const t = await call(KT, "POST", "/transfers", { date: "2026-12-02", fromSourceId: "ms_bank", toSourceId: "ms_cash", amount: 3_000_000 });
    expect(t.status).toBe(201);
    const bank = await ledger(KT, "ms_bank");
    const cash = await ledger(KT, "ms_cash");
    expect(bank.json.rows[0]).toMatchObject({ amountOut: 3_000_000, counterAccount: "1111", kind: "transfer", transferSourceId: "ms_cash", voucherNo: null });
    expect(cash.json.rows[0]).toMatchObject({ amountIn: 3_000_000, counterAccount: "1121", transferSourceId: "ms_bank", voucherNo: "PT26-0001" });
    expect(cash.json.closing).toBe(4_000_000);

    const edit = await call(KT, "PUT", `/ledgers/ms_bank/entries/${bank.json.rows[0].id}`, {
      date: "2026-12-02", direction: "out", flowTypeId: "ft_other_out", description: "x", amount: 1,
    });
    expect(edit.status).toBe(400);

    await call(KT, "DELETE", `/ledgers/ms_bank/entries/${bank.json.rows[0].id}`);
    expect(live((await ledger(KT, "ms_bank")).json.rows)).toHaveLength(0);
    expect(live((await ledger(KT, "ms_cash")).json.rows)).toHaveLength(0);
    expect((await ledger(KT, "ms_cash")).json.closing).toBe(1_000_000);
  });

  it("chuyển tiền cá nhân sang công ty: phía công ty đối ứng 3388", async () => {
    openCompanyBooks();
    const t = await call(TOAN, "POST", "/transfers", { date: "2026-12-02", fromSourceId: "ms_toan_bank", toSourceId: "ms_bank", amount: 10_000_000 });
    expect(t.status).toBe(201);
    expect((await ledger(TOAN, "ms_bank")).json.rows[0].counterAccount).toBe("3388");
    expect((await ledger(TOAN, "ms_toan_bank")).json.rows[0].counterAccount).toBeNull();
  });

  it("xem theo kỳ: số dư đầu kỳ cộng dồn các dòng trước kỳ", async () => {
    openCompanyBooks();
    for (const [date, amount] of [["2026-11-10", 100_000], ["2026-11-20", 200_000], ["2026-12-05", 300_000]] as const) {
      await call(KT, "POST", "/ledgers/ms_cash/entries", { date, direction: "out", flowTypeId: "ft_other_out", description: "Chi khác", amount });
    }
    const l = await ledger(KT, "ms_cash", "?from=2026-11-15&to=2026-11-30");
    expect(l.json.opening).toBe(900_000);
    expect(l.json.rows).toHaveLength(1);
    expect(l.json.totalOut).toBe(200_000);
    expect(l.json.closing).toBe(700_000);
  });
});

describe("Sổ ngoài", () => {
  const fundExpense = { ...expenseBase, moneySourceId: "ms_off_book", onCompanyBooks: false, amountGross: 1_000_000, description: "Mặt hàng A" };

  it("10tr ban đầu + nạp 10tr − chi 1tr không hóa đơn = 19tr; sổ công ty không đổi", async () => {
    openCompanyBooks();
    raw.exec(`UPDATE money_source SET opening_balance = 10000000 WHERE id = 'ms_off_book'`);
    const nap = await call(TOAN, "POST", "/ledgers/ms_off_book/entries", {
      date: "2026-12-01", direction: "in", flowTypeId: "ft_capital", description: "Nạp quỹ", amount: 10_000_000,
    });
    expect(nap.status).toBe(201);
    expect(nap.json.voucherNo).toBeNull();
    const chi = await call(TOAN, "POST", "/expenses", fundExpense);
    expect(chi.status).toBe(201);

    const l = await ledger(TOAN, "ms_off_book");
    expect(l.json.closing).toBe(19_000_000);
    expect(l.json.outNoInvoice).toBe(1_000_000);
    expect(live(l.json.rows).every((r: any) => r.counterAccount === null)).toBe(true);
    const cash = await ledger(TOAN, "ms_cash");
    expect(cash.json.closing).toBe(1_000_000);
  });

  it("cho phép chi quá số dư: quỹ âm", async () => {
    const chi = await call(TOAN, "POST", "/expenses", fundExpense);
    expect(chi.status).toBe(201);
    const l = await ledger(TOAN, "ms_off_book");
    expect(l.json.closing).toBe(-1_000_000);
  });

  it("ghi sổ công ty từ Sổ ngoài: TK Có 3388, công ty nợ người chi", async () => {
    const r = await call(TOAN, "POST", "/expenses", { ...fundExpense, onCompanyBooks: true, buyerPersonId: "p_thanh" });
    expect(r.status).toBe(201);
    const d = await call(TOAN, "GET", `/expenses/${r.json.id}`);
    expect(d.json.expense.creditAccountSuggested).toBe("3388");
    const l = await ledger(TOAN, "ms_off_book");
    expect(l.json.closing).toBe(-1_000_000);
    expect(live(l.json.rows)[0].counterAccount).toBeNull();
    const o = await call(TOAN, "GET", "/overview");
    const thanh = o.json.founders.find((f: any) => f.personId === "p_thanh");
    const toan = o.json.founders.find((f: any) => f.personId === "p_toan");
    expect(thanh.companyOwes).toBe(1_000_000);
    expect(toan.companyOwes).toBe(0);
  });

  it("công ty hoàn lại bằng phiếu chi Hoàn ứng: giảm số công ty còn nợ", async () => {
    openCompanyBooks();
    await call(TOAN, "POST", "/expenses", { ...fundExpense, onCompanyBooks: true, buyerPersonId: "p_thanh" });
    const pc = await call(TOAN, "POST", "/ledgers/ms_cash/entries", {
      date: "2026-12-01", direction: "out", flowTypeId: "ft_reimburse", description: "Hoàn tiền Thanh", amount: 400_000, counterpartyPersonId: "p_thanh",
    });
    expect(pc.status).toBe(201);
    const o = await call(TOAN, "GET", "/overview");
    expect(o.json.founders.find((f: any) => f.personId === "p_thanh").companyOwes).toBe(600_000);
  });

  it("kế toán không xem được sổ, chỉ thấy tên để chọn khi ghi khoản sáng lập trả hộ", async () => {
    raw.exec("UPDATE money_source SET opening_balance = 10000000 WHERE id = 'ms_off_book'");
    const list = await call(KT, "GET", "/ledgers");
    expect(list.json.some((l: any) => l.source.id === "ms_off_book")).toBe(false);
    expect((await ledger(KT, "ms_off_book")).status).toBe(404);
    const cfg = await call(KT, "GET", "/config");
    const m = cfg.json.moneySources.find((x: any) => x.id === "ms_off_book");
    expect(m.name).toBe("Sổ ngoài");
    expect(m.openingBalance).toBe(0);
    const r = await call(KT, "POST", "/expenses", { ...expenseBase, moneySourceId: "ms_off_book", buyerPersonId: "p_toan" });
    expect(r.status).toBe(201);
  });

  it("không chuyển thẳng giữa Sổ ngoài và sổ công ty, hai chiều", async () => {
    openCompanyBooks();
    const a = await call(TOAN, "POST", "/transfers", { date: "2026-12-01", fromSourceId: "ms_cash", toSourceId: "ms_off_book", amount: 100_000 });
    const b = await call(TOAN, "POST", "/transfers", { date: "2026-12-01", fromSourceId: "ms_off_book", toSourceId: "ms_cash", amount: 100_000 });
    expect([a.status, b.status]).toEqual([400, 400]);
  });

  it("tạo quỹ ngoài sổ trong cấu hình: không TK, không chủ", async () => {
    const r = await call(TOAN, "POST", "/config/money-sources", {
      kind: "off_book_cash", name: "Quỹ ngoài sổ 2", openingBalance: 5_000_000, active: true, accountCode: "1111", personId: "p_toan",
    });
    expect(r.status).toBe(201);
    const [row] = raw.prepare(`SELECT owner, account_code, person_id FROM money_source WHERE id = ?`).all(r.json.id) as any[];
    expect(row).toEqual({ owner: "off_book", account_code: null, person_id: null });
  });
});
