import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../worker/app.ts";
import type { AppDb } from "../worker/db/client.ts";
import { appUser, expense } from "../worker/db/schema.ts";
import type { Env } from "../worker/env.ts";
import { loadUser } from "../worker/lib/auth.ts";
import { can, type CurrentUser } from "../worker/lib/permissions.ts";
import { loadConfig } from "../worker/repo/config.ts";
import { expenseTotals, listExpenses } from "../worker/repo/expenses.ts";
import { createTestDb } from "./helpers/db.ts";

let db: AppDb;
let founder: CurrentUser;
let accountant: CurrentUser;

function exp(id: string, amount: number, onBooks: boolean, extra: Partial<typeof expense.$inferInsert> = {}) {
  return {
    id,
    date: "2026-12-01",
    description: `Khoản ${id}`,
    amountGross: amount,
    amountNet: amount,
    vatAmount: 0,
    status: "paid" as const,
    onCompanyBooks: onBooks,
    invoiceStatus: "none" as const,
    submissionStatus: "submitted" as const,
    branchId: "br_quan1",
    ...extra,
  };
}

beforeEach(async () => {
  db = createTestDb().db;
  await db.insert(expense).values([
    exp("e_on", 1_000_000, true),
    exp("e_off", 2_500_000, false),
    exp("e_general", 300_000, true, { branchId: "br_general" }),
    exp("e_deleted", 9_000_000, true, { deletedAt: Date.now() }),
  ]);
  founder = (await loadUser(db, "toan@dev.local"))!;
  accountant = (await loadUser(db, "ketoan@dev.local"))!;
});

describe("quyền theo vai trò", () => {
  it("chỉ sáng lập xem và chọn được ngoài sổ, xem tổng quan quản trị", () => {
    for (const cap of ["view_off_book", "set_off_book", "view_management_overview"] as const) {
      expect(can(founder, cap)).toBe(true);
      expect(can(accountant, cap)).toBe(false);
    }
    expect(can(accountant, "book_entries")).toBe(true);
    expect(can(accountant, "edit_config")).toBe(false);
  });
});

describe("chi ngoài sổ không lộ ra", () => {
  it("sáng lập thấy cả khoản ngoài sổ, không thấy khoản đã xóa", async () => {
    const ids = (await listExpenses(db, founder)).map((e) => e.id).sort();
    expect(ids).toEqual(["e_general", "e_off", "e_on"]);
    expect(await expenseTotals(db, founder)).toMatchObject({ count: 3, gross: 3_800_000, offBook: 2_500_000 });
  });

  it("kế toán không thấy khoản ngoài sổ, kể cả trong tổng số", async () => {
    const ids = (await listExpenses(db, accountant)).map((e) => e.id).sort();
    expect(ids).toEqual(["e_general", "e_on"]);
    expect(await expenseTotals(db, accountant)).toMatchObject({ count: 2, gross: 1_300_000, offBook: 0 });
  });

  it("quản lý quán chỉ thấy khoản ghi sổ của quán mình; chưa gán quán thì không thấy gì", async () => {
    const mgr: CurrentUser = { ...accountant, id: "u_mgr", role: "branch_manager", branchIds: ["br_quan1"] };
    expect((await listExpenses(db, mgr)).map((e) => e.id)).toEqual(["e_on"]);
    expect(await listExpenses(db, { ...mgr, branchIds: [] })).toEqual([]);
  });

  it("kế toán thấy tên nguồn tiền cá nhân để chọn, nhưng không thấy số dư, số tài khoản", async () => {
    const { moneySource } = await import("../worker/db/schema.ts");
    const { eq } = await import("drizzle-orm");
    await db.update(moneySource).set({ openingBalance: 7_000_000, bankAccountNo: "0123" }).where(eq(moneySource.id, "ms_toan_bank"));
    const f = (await loadConfig(db, founder)).moneySources.find((m) => m.id === "ms_toan_bank")!;
    const a = (await loadConfig(db, accountant)).moneySources.find((m) => m.id === "ms_toan_bank")!;
    expect([f.openingBalance, f.bankAccountNo]).toEqual([7_000_000, "0123"]);
    expect([a.name, a.openingBalance, a.bankAccountNo]).toEqual(["TK cá nhân – Nguyễn Hữu Toàn", 0, null]);
  });
});

describe("API", () => {
  const envDev = { APP_ENV: "development" } as Env;
  const envProd = { APP_ENV: "production", ACCESS_TEAM_DOMAIN: "x.cloudflareaccess.com", ACCESS_AUD: "aud" } as Env;
  const call = (env: Env, path: string, init: RequestInit = {}) =>
    createApp(() => db).fetch(new Request(`http://app${path}`, init), env);

  it("chưa đăng nhập thì bị từ chối", async () => {
    expect((await call(envDev, "/api/expenses")).status).toBe(401);
    expect((await call(envProd, "/api/expenses")).status).toBe(401);
  });

  it("đăng nhập giả bị tắt ở production, cookie giả không có tác dụng", async () => {
    expect((await call(envProd, "/api/dev/users")).status).toBe(404);
    const res = await call(envProd, "/api/expenses", { headers: { Cookie: "dev_user=toan%40dev.local" } });
    expect(res.status).toBe(401);
  });

  it("JWT giả mạo bị từ chối ở production", async () => {
    const res = await call(envProd, "/api/me", { headers: { "Cf-Access-Jwt-Assertion": "a.b.c" } });
    expect(res.status).toBe(401);
  });

  it("API kế toán không trả khoản ngoài sổ", async () => {
    const res = await call(envDev, "/api/expenses", { headers: { Cookie: "dev_user=ketoan%40dev.local" } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: { id: string }[]; totals: { gross: number } };
    expect(body.items.map((i) => i.id)).not.toContain("e_off");
    expect(body.totals.gross).toBe(1_300_000);
    expect(JSON.stringify(body)).not.toContain("2500000");
  });

  it("tài khoản bị tắt không đăng nhập được", async () => {
    const { eq } = await import("drizzle-orm");
    await db.update(appUser).set({ active: false }).where(eq(appUser.id, "u_ketoan"));
    const res = await call(envDev, "/api/me", { headers: { Cookie: "dev_user=ketoan%40dev.local" } });
    expect(res.status).toBe(403);
  });
});
