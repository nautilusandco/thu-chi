/**
 * M9. Sửa cấu hình: cài đặt chung, nguồn tiền, danh mục, hệ thống tài khoản, quán, người, người dùng.
 * Quyền:
 *   - edit_config (sáng lập): cài đặt, nguồn tiền, quán
 *   - edit_accounts (sáng lập, kế toán): danh mục, hệ thống tài khoản
 *   - edit_config hoặc book_entries: danh bạ người (kế toán thêm nhân viên để chọn làm người mua)
 *   - manage_users (sáng lập): người dùng đăng nhập
 * Không xóa cứng gì: tắt (active = false) để dữ liệu cũ vẫn hiển thị đúng tên.
 */
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDb } from "../db/client.ts";
import { account, appUser, branch, category, moneySource, person, setting } from "../db/schema.ts";
import { newId, writeAudit } from "../lib/audit.ts";
import { badRequest, conflict, invalidInput, notFound } from "../lib/errors.ts";
import { can, ForbiddenError, requireCap, type CurrentUser } from "../lib/permissions.ts";

const text = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const name = z.string().trim().min(1, "Cần nhập tên.").max(200);
const dateOrNull = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ.")
  .nullish()
  .or(z.literal(""))
  .transform((v) => v || null);
const money = z.number().int("Số tiền phải là số nguyên đồng.").min(0).max(1e13);

function parse<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const r = schema.safeParse(raw);
  if (!r.success) throw invalidInput(r.error);
  return r.data;
}

async function checkAccount(db: AppDb, code: string | null | undefined) {
  if (!code) return;
  const [a] = await db.select({ code: account.code }).from(account).where(and(eq(account.code, code), isNull(account.deletedAt)));
  if (!a) throw badRequest(`TK ${code} không có trong hệ thống tài khoản.`);
}

const nowBy = (user: CurrentUser) => ({ updatedAt: Date.now(), updatedBy: user.id });

// ------------------------------------------------------------------ Cài đặt chung

export const settingsSchema = z.object({
  company_name: text(200),
  company_tax_code: z
    .string()
    .trim()
    .regex(/^(\d{10}(-\d{3})?)?$/, "MST gồm 10 số (hoặc 10 số - 3 số cho chi nhánh).")
    .nullish()
    .transform((v) => v || ""),
  incorporation_date: dateOrNull,
  company_bank_open_date: dateOrNull,
  fixed_asset_threshold: money.positive("Ngưỡng phải lớn hơn 0."),
  cash_payment_threshold: money.positive("Ngưỡng phải lớn hơn 0."),
  pending_invoice_reminder_days: z.number().int().min(1).max(365),
});

export async function saveSettings(db: AppDb, user: CurrentUser, raw: unknown) {
  requireCap(user, "edit_config");
  const input = parse(settingsSchema.partial(), raw);
  const before = await db.select().from(setting);
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    // Cột NOT NULL kiểu JSON: "chưa có" lưu là JSON null (chuỗi 'null'), giống dữ liệu khởi tạo.
    const v = value === null ? sql`'null'` : value;
    await db
      .insert(setting)
      .values({ key, value: v, ...nowBy(user) })
      .onConflictDoUpdate({ target: setting.key, set: { value: v, ...nowBy(user) } });
  }
  await writeAudit(db, user, "setting", "settings", "update", Object.fromEntries(before.map((b) => [b.key, b.value])), input);
}

// ------------------------------------------------------------------ Nguồn tiền

const KINDS = ["bank", "cash_fund", "cash_drawer", "advance", "ewallet", "personal_bank", "personal_cash", "off_book_cash"] as const;
const PERSONAL_KINDS = new Set(["personal_bank", "personal_cash"]);

const sourceBase = z.object({
  name,
  accountCode: text(10),
  voucherPrefixIn: text(5),
  voucherPrefixOut: text(5),
  branchId: text(50),
  personId: text(50),
  bankName: text(100),
  bankAccountNo: text(50),
  openingBalance: z.number().int("Số tiền phải là số nguyên đồng.").min(-1e13).max(1e13),
  openingDate: dateOrNull,
  balanceLimit: money.nullish().transform((v) => v ?? null),
  note: text(500),
  active: z.boolean(),
  version: z.number().int().optional(),
});
export const sourceCreateSchema = sourceBase.extend({ kind: z.enum(KINDS) });

export async function saveMoneySource(db: AppDb, user: CurrentUser, raw: unknown, id?: string) {
  requireCap(user, "edit_config");
  let existing: typeof moneySource.$inferSelect | undefined;
  if (id) {
    [existing] = await db.select().from(moneySource).where(and(eq(moneySource.id, id), isNull(moneySource.deletedAt)));
    if (!existing) throw notFound("Không tìm thấy nguồn tiền.");
  }
  const input = existing ? { ...parse(sourceBase, raw), kind: existing.kind } : parse(sourceCreateSchema, raw);
  if (existing && input.version !== undefined && input.version !== existing.version) {
    throw conflict("Có người vừa sửa nguồn tiền này. Tải lại để xem bản mới nhất.");
  }
  const offBook = input.kind === "off_book_cash";
  if (offBook) requireCap(user, "view_off_book");
  const personal = PERSONAL_KINDS.has(input.kind);
  /** Không thuộc sổ công ty: không có TK, không có số phiếu. */
  const outside = personal || offBook;
  if (offBook) input.personId = null;
  if (personal && !input.personId) throw badRequest("Tiền cá nhân phải chọn chủ của nguồn.");
  if (input.kind === "advance" && !input.personId) throw badRequest("Tạm ứng phải chọn nhân viên.");
  if (!outside && !input.accountCode) throw badRequest("Nguồn của công ty cần TK kế toán (1111, 1121, 141…).");
  await checkAccount(db, outside ? null : input.accountCode);
  if (input.personId) {
    const [p] = await db.select({ id: person.id }).from(person).where(and(eq(person.id, input.personId), isNull(person.deletedAt)));
    if (!p) throw badRequest("Người không hợp lệ.");
  }
  if (input.branchId) {
    const [b] = await db.select({ id: branch.id }).from(branch).where(and(eq(branch.id, input.branchId), isNull(branch.deletedAt)));
    if (!b) throw badRequest("Quán không hợp lệ.");
  }

  const values = {
    name: input.name,
    kind: input.kind,
    owner: offBook ? ("off_book" as const) : personal ? ("personal" as const) : ("company" as const),
    accountCode: outside ? null : input.accountCode,
    voucherPrefixIn: outside ? null : input.voucherPrefixIn?.toUpperCase() ?? null,
    voucherPrefixOut: outside ? null : input.voucherPrefixOut?.toUpperCase() ?? null,
    branchId: input.branchId,
    personId: input.personId,
    bankName: input.bankName,
    bankAccountNo: input.bankAccountNo,
    openingBalance: input.openingBalance,
    openingDate: input.openingDate,
    balanceLimit: input.balanceLimit,
    note: input.note,
    active: input.active,
    ...nowBy(user),
  };
  if (existing) {
    await db.update(moneySource).set({ ...values, version: existing.version + 1 }).where(eq(moneySource.id, existing.id));
    await writeAudit(db, user, "money_source", existing.id, "update", existing, values);
    return { id: existing.id };
  }
  const newSourceId = newId();
  const [last] = await db.select({ m: sql<number | null>`max(${moneySource.sortOrder})` }).from(moneySource);
  await db.insert(moneySource).values({ id: newSourceId, ...values, sortOrder: (last?.m ?? 0) + 1, createdBy: user.id });
  await writeAudit(db, user, "money_source", newSourceId, "create", null, values);
  return { id: newSourceId };
}

// ------------------------------------------------------------------ Danh mục chi tiêu

export const categorySchema = z.object({
  name,
  groupName: z.string().trim().min(1, "Cần nhập nhóm.").max(100),
  defaultDebitAccount: z.string().trim().min(1, "Chọn TK Nợ mặc định."),
  accountingNote: text(500),
  fixedAssetEligible: z.boolean(),
  active: z.boolean(),
});

export async function saveCategory(db: AppDb, user: CurrentUser, raw: unknown, id?: string) {
  requireCap(user, "edit_accounts");
  const input = parse(categorySchema, raw);
  await checkAccount(db, input.defaultDebitAccount);
  if (id) {
    const [c] = await db.select().from(category).where(and(eq(category.id, id), isNull(category.deletedAt)));
    if (!c) throw notFound("Không tìm thấy danh mục.");
    await db.update(category).set({ ...input, ...nowBy(user), version: c.version + 1 }).where(eq(category.id, id));
    await writeAudit(db, user, "category", id, "update", c, input);
    return { id };
  }
  const newCatId = newId();
  const [last] = await db.select({ m: sql<number | null>`max(${category.sortOrder})` }).from(category);
  await db.insert(category).values({ id: newCatId, ...input, sortOrder: (last?.m ?? 0) + 1, createdBy: user.id, ...nowBy(user) });
  await writeAudit(db, user, "category", newCatId, "create", null, input);
  return { id: newCatId };
}

// ------------------------------------------------------------------ Hệ thống tài khoản

export const accountSchema = z.object({
  code: z.string().trim().regex(/^\d{3,8}$/, "Mã TK gồm 3–8 chữ số."),
  name,
  side: z.enum(["debit", "credit", "both", "other"]),
  active: z.boolean(),
});

export async function saveAccount(db: AppDb, user: CurrentUser, raw: unknown, code?: string) {
  requireCap(user, "edit_accounts");
  const input = parse(accountSchema, raw);
  if (code) {
    const [a] = await db.select().from(account).where(eq(account.code, code));
    if (!a) throw notFound("Không tìm thấy tài khoản.");
    if (input.code !== code) throw badRequest("Không đổi được mã TK. Tắt TK cũ và tạo TK mới.");
    await db.update(account).set({ name: input.name, side: input.side, active: input.active, ...nowBy(user), version: a.version + 1 }).where(eq(account.code, code));
    await writeAudit(db, user, "account", code, "update", a, input);
    return { code };
  }
  const [dup] = await db.select({ code: account.code }).from(account).where(eq(account.code, input.code));
  if (dup) throw badRequest(`TK ${input.code} đã có.`);
  const [last] = await db.select({ m: sql<number | null>`max(${account.sortOrder})` }).from(account);
  await db.insert(account).values({ ...input, sortOrder: (last?.m ?? 0) + 1, createdBy: user.id, ...nowBy(user) });
  await writeAudit(db, user, "account", input.code, "create", null, input);
  return { code: input.code };
}

// ------------------------------------------------------------------ Quán

export const branchSchema = z.object({ name, address: text(300), managerPersonId: text(50), active: z.boolean() });

export async function saveBranch(db: AppDb, user: CurrentUser, raw: unknown, id?: string) {
  requireCap(user, "edit_config");
  const input = parse(branchSchema, raw);
  if (id) {
    const [b] = await db.select().from(branch).where(and(eq(branch.id, id), isNull(branch.deletedAt)));
    if (!b) throw notFound("Không tìm thấy quán.");
    if (b.isGeneral && !input.active) throw badRequest("Không tắt được mục Chung (văn phòng, công ty).");
    await db.update(branch).set({ ...input, ...nowBy(user), version: b.version + 1 }).where(eq(branch.id, id));
    await writeAudit(db, user, "branch", id, "update", b, input);
    return { id };
  }
  const newBranchId = newId();
  const [last] = await db.select({ m: sql<number | null>`max(${branch.sortOrder})` }).from(branch);
  await db.insert(branch).values({ id: newBranchId, ...input, sortOrder: (last?.m ?? 0) + 1, createdBy: user.id, ...nowBy(user) });
  await writeAudit(db, user, "branch", newBranchId, "create", null, input);
  return { id: newBranchId };
}

// ------------------------------------------------------------------ Danh bạ người

export const personSchema = z.object({
  name,
  kind: z.enum(["founder", "employee", "other"]),
  phone: text(30),
  note: text(500),
  active: z.boolean(),
});

export async function savePerson(db: AppDb, user: CurrentUser, raw: unknown, id?: string) {
  if (!can(user, "edit_config") && !can(user, "book_entries")) throw new ForbiddenError("Bạn không có quyền sửa danh bạ.");
  const input = parse(personSchema, raw);
  if (input.kind === "founder" && !can(user, "edit_config")) throw new ForbiddenError("Chỉ người sáng lập thêm được người sáng lập.");
  if (id) {
    const [p] = await db.select().from(person).where(and(eq(person.id, id), isNull(person.deletedAt)));
    if (!p) throw notFound("Không tìm thấy người.");
    if (p.kind === "founder" && !can(user, "edit_config")) throw new ForbiddenError("Chỉ người sáng lập sửa được người sáng lập.");
    await db.update(person).set({ ...input, ...nowBy(user), version: p.version + 1 }).where(eq(person.id, id));
    await writeAudit(db, user, "person", id, "update", p, input);
    return { id };
  }
  const newPersonId = newId();
  await db.insert(person).values({ id: newPersonId, ...input, createdBy: user.id, ...nowBy(user) });
  await writeAudit(db, user, "person", newPersonId, "create", null, input);
  return { id: newPersonId };
}

// ------------------------------------------------------------------ Người dùng đăng nhập

export const userSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email không hợp lệ."),
  name,
  role: z.enum(["founder", "accountant", "branch_manager"]),
  personId: text(50),
  branchIds: z.array(z.string()).max(50).default([]),
  active: z.boolean(),
});

export async function listUsers(db: AppDb, user: CurrentUser) {
  requireCap(user, "manage_users");
  return db.select().from(appUser).where(isNull(appUser.deletedAt));
}

export async function saveUser(db: AppDb, user: CurrentUser, raw: unknown, id?: string) {
  requireCap(user, "manage_users");
  const input = parse(userSchema, raw);
  const [dup] = await db
    .select({ id: appUser.id })
    .from(appUser)
    .where(and(eq(appUser.email, input.email), id ? ne(appUser.id, id) : undefined));
  if (dup) throw badRequest("Email này đã có người dùng.");
  if (id) {
    const [u] = await db.select().from(appUser).where(and(eq(appUser.id, id), isNull(appUser.deletedAt)));
    if (!u) throw notFound("Không tìm thấy người dùng.");
    if (u.id === user.id && (!input.active || input.role !== u.role)) {
      throw badRequest("Không tự tắt hoặc tự đổi vai trò của chính mình.");
    }
    await db.update(appUser).set({ ...input, ...nowBy(user), version: u.version + 1 }).where(eq(appUser.id, id));
    await writeAudit(db, user, "app_user", id, "update", u, input);
    return { id };
  }
  const newUserId = newId();
  await db.insert(appUser).values({ id: newUserId, ...input, createdBy: user.id, ...nowBy(user) });
  await writeAudit(db, user, "app_user", newUserId, "create", null, input);
  return { id: newUserId };
}
