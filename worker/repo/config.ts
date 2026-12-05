import { asc, isNull } from "drizzle-orm";
import type { AppDb } from "../db/client.ts";
import { account, branch, category, flowType, moneySource, person, setting } from "../db/schema.ts";
import { moneySourceScope, type CurrentUser } from "../lib/permissions.ts";

/** Dữ liệu cấu hình cho danh sách chọn và màn hình Cấu hình, đã lọc theo quyền. */
export async function loadConfig(db: AppDb, user: CurrentUser) {
  const [accounts, categories, branches, flowTypes, moneySources, persons, settingRows] = await Promise.all([
    db.select().from(account).where(isNull(account.deletedAt)).orderBy(asc(account.sortOrder)),
    db.select().from(category).where(isNull(category.deletedAt)).orderBy(asc(category.sortOrder)),
    db.select().from(branch).where(isNull(branch.deletedAt)).orderBy(asc(branch.sortOrder)),
    db.select().from(flowType).where(isNull(flowType.deletedAt)).orderBy(asc(flowType.sortOrder)),
    db.select().from(moneySource).where(moneySourceScope(user)).orderBy(asc(moneySource.sortOrder)),
    db.select().from(person).where(isNull(person.deletedAt)).orderBy(asc(person.name)),
    db.select().from(setting),
  ]);
  const settings = Object.fromEntries(settingRows.map((s) => [s.key, s.value]));
  return { accounts, categories, branches, flowTypes, moneySources, persons, settings };
}
