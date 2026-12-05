import { desc, sql } from "drizzle-orm";
import type { AppDb } from "../db/client.ts";
import { expense } from "../db/schema.ts";
import { expenseScope, type CurrentUser } from "../lib/permissions.ts";

/** Danh sách khoản chi người dùng được xem (đầy đủ ở bước 1b). */
export async function listExpenses(db: AppDb, user: CurrentUser) {
  return db.select().from(expense).where(expenseScope(user)).orderBy(desc(expense.date), desc(expense.createdAt));
}

/** Tổng số khoản và tổng tiền: cùng phạm vi với danh sách, không bao giờ cộng khoản ngoài sổ cho người không được xem. */
export async function expenseTotals(db: AppDb, user: CurrentUser) {
  const rows = await db
    .select({
      count: sql<number>`count(*)`,
      gross: sql<number>`coalesce(sum(${expense.amountGross}), 0)`,
    })
    .from(expense)
    .where(expenseScope(user));
  return rows[0] ?? { count: 0, gross: 0 };
}
