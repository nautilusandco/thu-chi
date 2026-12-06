/**
 * M1. Nhật ký chi tiêu: đọc, tạo, sửa, đổi trạng thái hồ sơ, bình luận.
 * Mọi truy vấn đọc đi qua expenseScope(user): người không phải sáng lập không bao giờ thấy khoản ngoài sổ.
 */
import { and, desc, eq, gte, inArray, isNull, like, lte, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { calcExpense, type Issue } from "../../shared/calc.ts";
import { todayVn } from "../../shared/format.ts";
import type { AppDb } from "../db/client.ts";
import {
  account,
  auditLog,
  branch,
  category,
  comment,
  document,
  documentLink,
  expense,
  expenseItem,
  moneySource,
  supplier,
} from "../db/schema.ts";
import { newId, writeAudit } from "../lib/audit.ts";
import { checkInvoice, type ParsedInvoice } from "../lib/einvoice.ts";
import { AppError, badRequest, conflict, invalidInput, notFound } from "../lib/errors.ts";
import { can, ForbiddenError, moneySourceRefScope, requireCap, type CurrentUser } from "../lib/permissions.ts";
import { loadSettings } from "../lib/settings.ts";
import { documentsForOwner, linkDocument, recomputeDocumentState } from "./documents.ts";
import { syncExpenseEntry } from "./ledger.ts";

export type Expense = typeof expense.$inferSelect;

// ------------------------------------------------------------------ Đọc

export const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(["planned", "ordered", "paid"]).optional(),
  books: z.enum(["on", "off"]).optional(),
  invoiceStatus: z.enum(["has", "pending", "substitute", "none"]).optional(),
  submissionStatus: z.enum(["draft", "submitted", "needs_info", "approved", "booked"]).optional(),
  categoryId: z.string().optional(),
  branchId: z.string().optional(),
  moneySourceId: z.string().optional(),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

function scope(user: CurrentUser): SQL {
  const parts: SQL[] = [isNull(expense.deletedAt)];
  if (!can(user, "view_off_book")) parts.push(eq(expense.onCompanyBooks, true));
  if (user.role === "branch_manager") {
    parts.push(user.branchIds.length ? inArray(expense.branchId, user.branchIds) : eq(expense.id, "__none__"));
  }
  // Nháp chỉ người tạo thấy.
  parts.push(or(sql`${expense.submissionStatus} <> 'draft'`, eq(expense.createdBy, user.id))!);
  return and(...parts)!;
}

export function expenseFilters(user: CurrentUser, q: ListQuery): SQL {
  const parts: SQL[] = [scope(user)];
  if (q.q) {
    const pat = `%${q.q.replace(/[%_]/g, "")}%`;
    parts.push(or(like(expense.description, pat), like(expense.supplierName, pat), like(expense.invoiceNo, pat))!);
  }
  if (q.from) parts.push(gte(expense.date, q.from));
  if (q.to) parts.push(lte(expense.date, q.to));
  if (q.status) parts.push(eq(expense.status, q.status));
  if (q.books && can(user, "view_off_book")) parts.push(eq(expense.onCompanyBooks, q.books === "on"));
  if (q.invoiceStatus) parts.push(eq(expense.invoiceStatus, q.invoiceStatus));
  if (q.submissionStatus) parts.push(eq(expense.submissionStatus, q.submissionStatus));
  if (q.categoryId) parts.push(eq(expense.categoryId, q.categoryId));
  if (q.branchId) parts.push(eq(expense.branchId, q.branchId));
  if (q.moneySourceId) parts.push(eq(expense.moneySourceId, q.moneySourceId));
  return and(...parts)!;
}

export const docCount = sql<number>`(select count(*) from ${documentLink} dl join ${document} d on d.id = dl.document_id
  where dl.owner_type = 'expense' and dl.owner_id = "expense"."id" and dl.deleted_at is null and d.deleted_at is null)`;

export async function listExpenses(db: AppDb, user: CurrentUser, q: ListQuery = {}) {
  return db
    .select({ expense, docCount })
    .from(expense)
    .where(expenseFilters(user, q))
    .orderBy(desc(expense.date), desc(expense.createdAt))
    .limit(1000)
    .then((rows) => rows.map((r) => ({ ...r.expense, docCount: Number(r.docCount) })));
}

/** Tổng cùng phạm vi với danh sách: không bao giờ cộng khoản ngoài sổ cho người không được xem. */
export async function expenseTotals(db: AppDb, user: CurrentUser, q: ListQuery = {}) {
  const rows = await db
    .select({
      count: sql<number>`count(*)`,
      gross: sql<number>`coalesce(sum(${expense.amountGross}), 0)`,
      paid: sql<number>`coalesce(sum(case when ${expense.status} = 'paid' then ${expense.amountGross} end), 0)`,
      ordered: sql<number>`coalesce(sum(case when ${expense.status} = 'ordered' then ${expense.amountGross} end), 0)`,
      planned: sql<number>`coalesce(sum(case when ${expense.status} = 'planned' then ${expense.amountGross} end), 0)`,
      offBook: sql<number>`coalesce(sum(case when ${expense.onCompanyBooks} = 0 and ${expense.status} <> 'planned' then ${expense.amountGross} end), 0)`,
    })
    .from(expense)
    .where(expenseFilters(user, q));
  const r = rows[0]!;
  return {
    count: Number(r.count),
    gross: Number(r.gross),
    paid: Number(r.paid),
    ordered: Number(r.ordered),
    planned: Number(r.planned),
    offBook: Number(r.offBook),
  };
}

export async function getVisibleExpense(db: AppDb, user: CurrentUser, id: string): Promise<Expense> {
  const rows = await db.select().from(expense).where(and(eq(expense.id, id), scope(user))).limit(1);
  if (!rows[0]) throw notFound("Không tìm thấy khoản chi.");
  return rows[0];
}

export async function getExpenseDetail(db: AppDb, user: CurrentUser, id: string) {
  const e = await getVisibleExpense(db, user, id);
  const [items, docs, comments, history] = await Promise.all([
    db
      .select()
      .from(expenseItem)
      .where(and(eq(expenseItem.expenseId, id), isNull(expenseItem.deletedAt)))
      .orderBy(expenseItem.sortOrder),
    documentsForOwner(db, user, "expense", id),
    db
      .select()
      .from(comment)
      .where(and(eq(comment.ownerType, "expense"), eq(comment.ownerId, id), isNull(comment.deletedAt)))
      .orderBy(comment.createdAt),
    db
      .select({ action: auditLog.action, userId: auditLog.userId, at: auditLog.at })
      .from(auditLog)
      .where(and(eq(auditLog.entity, "expense"), eq(auditLog.entityId, id)))
      .orderBy(desc(auditLog.at))
      .limit(30),
  ]);
  const settings = await loadSettings(db);
  const calc = await runCalc(db, user, e, docs.length);
  const invoiceChecks = docs
    .filter((d) => d.parsed)
    .flatMap((d) =>
      checkInvoice(d.parsed as ParsedInvoice, {
        companyTaxCode: settings.companyTaxCode,
        amountGross: e.amountGross,
        vatRate: e.vatRate,
      }).map((c) => ({ ...c, documentId: d.id })),
    );
  return { expense: e, items, documents: docs, comments, history, issues: calc.issues, invoiceChecks };
}

// ------------------------------------------------------------------ Ghi

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ.");
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
const optId = z
  .string()
  .nullish()
  .transform((v) => (v ? v : null));

export const expenseInputSchema = z.object({
  date,
  description: z.string().trim().min(1, "Cần ghi nội dung.").max(500),
  categoryId: optId,
  amountGross: z.number().int("Số tiền phải là số nguyên đồng.").positive("Số tiền phải lớn hơn 0.").max(1e12),
  vatRate: z.union([z.literal(10), z.literal(8), z.literal(5), z.literal(0), z.null()]),
  status: z.enum(["planned", "ordered", "paid"]),
  supplierName: optText(200),
  supplierTaxCode: optText(20),
  buyerPersonId: optId,
  moneySourceId: optId,
  branchId: optId,
  onCompanyBooks: z.boolean(),
  invoiceStatus: z.enum(["has", "pending", "substitute", "none"]),
  invoiceSymbol: optText(20),
  invoiceNo: optText(20),
  invoiceDate: date.nullish().transform((v) => v ?? null),
  noInvoiceReason: optText(300),
  note: optText(1000),
  debitAccountOverride: optId,
  creditAccountOverride: optId,
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        unit: optText(20),
        quantity: z.number().nonnegative().nullish(),
        unitPrice: z.number().int().nullish(),
        amount: z.number().int().nullish(),
        vatRate: z.number().int().nullish(),
      }),
    )
    .max(200)
    .optional(),
  /** true: nộp cho kế toán; false: lưu nháp. */
  submit: z.boolean().default(true),
  /** Gắn ngay các chứng từ (từ hộp chứng từ) khi tạo. */
  documentIds: z.array(z.string()).max(50).optional(),
  version: z.number().int().optional(),
});
export type ExpenseInput = z.infer<typeof expenseInputSchema>;

async function runCalc(db: AppDb, user: CurrentUser, e: Pick<Expense, "date" | "amountGross" | "vatRate" | "status" | "onCompanyBooks" | "categoryId" | "moneySourceId" | "branchId" | "buyerPersonId" | "invoiceStatus" | "noInvoiceReason">, documentCount: number) {
  const settings = await loadSettings(db);
  const [cat] = e.categoryId ? await db.select().from(category).where(eq(category.id, e.categoryId)) : [];
  const [src] = e.moneySourceId
    ? await db.select().from(moneySource).where(and(eq(moneySource.id, e.moneySourceId), moneySourceRefScope(user)))
    : [];
  return calcExpense({
    date: e.date,
    amountGross: e.amountGross,
    vatRate: e.vatRate,
    status: e.status,
    onCompanyBooks: e.onCompanyBooks,
    category: cat ? { defaultDebitAccount: cat.defaultDebitAccount, fixedAssetEligible: cat.fixedAssetEligible } : null,
    source: src ? { owner: src.owner, kind: src.kind, accountCode: src.accountCode } : null,
    branchId: e.branchId,
    buyerPersonId: e.buyerPersonId,
    invoiceStatus: e.invoiceStatus,
    noInvoiceReason: e.noInvoiceReason,
    documentCount,
    today: todayVn(),
    fixedAssetThreshold: settings.fixedAssetThreshold,
    cashPaymentThreshold: settings.cashPaymentThreshold,
  });
}

async function validateRefs(db: AppDb, user: CurrentUser, input: ExpenseInput, existing: Expense | null) {
  if (input.categoryId) {
    const [c] = await db.select().from(category).where(and(eq(category.id, input.categoryId), isNull(category.deletedAt)));
    if (!c || (!c.active && existing?.categoryId !== c.id)) throw badRequest("Danh mục không hợp lệ.");
  }
  if (input.moneySourceId) {
    const [m] = await db
      .select()
      .from(moneySource)
      .where(and(eq(moneySource.id, input.moneySourceId), moneySourceRefScope(user)));
    if (!m || (!m.active && existing?.moneySourceId !== m.id)) throw badRequest("Nguồn tiền không hợp lệ.");
  }
  if (input.branchId) {
    const [b] = await db.select().from(branch).where(and(eq(branch.id, input.branchId), isNull(branch.deletedAt)));
    if (!b) throw badRequest("Quán không hợp lệ.");
    if (user.role === "branch_manager" && !user.branchIds.includes(b.id)) throw new ForbiddenError("Bạn chỉ nhập chi cho quán của mình.");
  } else if (user.role === "branch_manager") {
    throw badRequest("Cần chọn quán.");
  }
  for (const code of [input.debitAccountOverride, input.creditAccountOverride]) {
    if (!code) continue;
    const [a] = await db.select().from(account).where(and(eq(account.code, code), eq(account.active, true)));
    if (!a) throw badRequest(`Tài khoản ${code} không có trong hệ thống tài khoản.`);
  }
}

async function upsertSupplier(db: AppDb, user: CurrentUser, name: string | null, taxCode: string | null) {
  if (!name) return null;
  const [found] = taxCode
    ? await db.select().from(supplier).where(and(eq(supplier.taxCode, taxCode), isNull(supplier.deletedAt))).limit(1)
    : await db
        .select()
        .from(supplier)
        .where(and(sql`lower(${supplier.name}) = lower(${name})`, isNull(supplier.deletedAt)))
        .limit(1);
  if (found) return found.id;
  const id = newId();
  await db.insert(supplier).values({ id, name, taxCode, createdBy: user.id, updatedBy: user.id });
  return id;
}

export async function saveExpense(db: AppDb, user: CurrentUser, raw: unknown, id?: string) {
  requireCap(user, "submit_expense");
  const parsed = expenseInputSchema.safeParse(raw);
  if (!parsed.success) throw invalidInput(parsed.error);
  const input = parsed.data;

  const existing = id ? await getVisibleExpense(db, user, id) : null;
  if (existing?.submissionStatus === "booked") throw badRequest("Khoản đã hạch toán bị khóa. Cần mở khóa trước khi sửa.");
  if (existing && input.version !== undefined && input.version !== existing.version) {
    throw conflict("Có người vừa sửa khoản chi này. Tải lại để xem bản mới nhất.");
  }

  // Chỉ sáng lập được để ngoài sổ (và được sửa khoản đang ngoài sổ, vì người khác không thấy).
  if (!input.onCompanyBooks && !can(user, "set_off_book")) {
    throw new ForbiddenError("Chỉ người sáng lập được chọn Ghi sổ công ty = Không.");
  }
  // Chỉ người hạch toán được sửa TK; người khác gửi lên thì giữ nguyên giá trị cũ.
  const canBook = can(user, "book_entries");
  const debitOverride = canBook ? input.debitAccountOverride : (existing?.debitAccountOverride ?? null);
  const creditOverride = canBook ? input.creditAccountOverride : (existing?.creditAccountOverride ?? null);

  await validateRefs(db, user, { ...input, debitAccountOverride: debitOverride, creditAccountOverride: creditOverride }, existing);

  // Chứng từ gắn kèm khi tạo phải là chứng từ người dùng thấy được.
  const attachIds = input.documentIds ?? [];
  const existingDocs = existing ? (await documentsForOwner(db, user, "expense", existing.id)).length : 0;

  const settings = await loadSettings(db);
  const calc = await runCalc(db, user, input, existingDocs + attachIds.length);
  const blocking = calc.issues.filter((i: Issue) => i.level === "error");
  if (blocking.length) throw new AppError(400, blocking[0]!.message, { issues: calc.issues });

  const supplierId = await upsertSupplier(db, user, input.supplierName, input.supplierTaxCode);
  const preIncorporation = !settings.incorporationDate || input.date < settings.incorporationDate;

  let submissionStatus = existing?.submissionStatus ?? "draft";
  if (input.submit && (submissionStatus === "draft" || submissionStatus === "needs_info")) submissionStatus = "submitted";
  // Khoản ngoài sổ không cần kế toán duyệt.
  if (!input.onCompanyBooks && submissionStatus !== "draft") submissionStatus = "approved";
  // Khoản đã duyệt mà sửa số tiền / tài khoản thì quay lại chờ duyệt (trừ khi chính kế toán sửa).
  if (existing && submissionStatus === "approved" && input.onCompanyBooks && !canBook) submissionStatus = "submitted";

  const values = {
    date: input.date,
    description: input.description,
    categoryId: input.categoryId,
    amountGross: input.amountGross,
    vatRate: input.vatRate,
    amountNet: calc.amountNet,
    vatAmount: calc.vatAmount,
    status: input.status,
    supplierId,
    supplierName: input.supplierName,
    buyerPersonId: input.buyerPersonId,
    moneySourceId: input.moneySourceId,
    branchId: input.branchId,
    onCompanyBooks: input.onCompanyBooks,
    preIncorporation,
    invoiceStatus: input.invoiceStatus,
    invoiceSymbol: input.invoiceSymbol,
    invoiceNo: input.invoiceNo,
    invoiceDate: input.invoiceDate,
    noInvoiceReason: input.noInvoiceReason,
    debitAccountSuggested: calc.debitAccountSuggested,
    debitAccountOverride: debitOverride,
    creditAccountSuggested: calc.creditAccountSuggested,
    creditAccountOverride: creditOverride,
    submissionStatus,
    note: input.note,
    updatedAt: Date.now(),
    updatedBy: user.id,
  };

  let expenseId: string;
  if (existing) {
    expenseId = existing.id;
    const updated = await db
      .update(expense)
      .set({ ...values, version: existing.version + 1 })
      .where(and(eq(expense.id, existing.id), eq(expense.version, existing.version)))
      .returning({ id: expense.id });
    if (!updated.length) throw conflict("Có người vừa sửa khoản chi này. Tải lại để xem bản mới nhất.");
  } else {
    expenseId = newId();
    await db.insert(expense).values({ id: expenseId, ...values, createdBy: user.id });
  }

  if (input.items) {
    await db
      .update(expenseItem)
      .set({ deletedAt: Date.now(), updatedBy: user.id })
      .where(and(eq(expenseItem.expenseId, expenseId), isNull(expenseItem.deletedAt)));
    if (input.items.length) {
      await db.insert(expenseItem).values(
        input.items.map((it, i) => ({
          id: newId(),
          expenseId,
          name: it.name,
          unit: it.unit,
          quantity: it.quantity == null ? null : Math.round(it.quantity * 1000),
          unitPrice: it.unitPrice ?? null,
          amount: it.amount ?? null,
          vatRate: it.vatRate ?? null,
          sortOrder: i,
          createdBy: user.id,
          updatedBy: user.id,
        })),
      );
    }
  }

  for (const docId of attachIds) await linkDocument(db, user, docId, expenseId);

  // Đổi ghi sổ / ngoài sổ thì cập nhật quyền xem chứng từ đã gắn.
  if (existing && existing.onCompanyBooks !== input.onCompanyBooks) {
    const docs = await db
      .select({ id: documentLink.documentId })
      .from(documentLink)
      .where(and(eq(documentLink.ownerType, "expense"), eq(documentLink.ownerId, expenseId), isNull(documentLink.deletedAt)));
    for (const d of docs) await recomputeDocumentState(db, d.id);
  }

  const [after] = await db.select().from(expense).where(eq(expense.id, expenseId));
  await writeAudit(db, user, "expense", expenseId, existing ? "update" : "create", existing, after);
  await syncExpenseEntry(db, user, expenseId);
  return { id: expenseId, issues: calc.issues };
}

export async function deleteExpense(db: AppDb, user: CurrentUser, id: string) {
  const e = await getVisibleExpense(db, user, id);
  if (e.submissionStatus === "booked") throw badRequest("Khoản đã hạch toán không xóa được.");
  if (!can(user, "book_entries") && !can(user, "view_off_book") && e.createdBy !== user.id) {
    throw new ForbiddenError("Bạn chỉ xóa được khoản do mình tạo.");
  }
  await db
    .update(expense)
    .set({ deletedAt: Date.now(), updatedBy: user.id, updatedAt: Date.now(), version: e.version + 1 })
    .where(eq(expense.id, id));
  const links = await db
    .select({ id: documentLink.id, documentId: documentLink.documentId })
    .from(documentLink)
    .where(and(eq(documentLink.ownerType, "expense"), eq(documentLink.ownerId, id), isNull(documentLink.deletedAt)));
  for (const l of links) {
    await db.update(documentLink).set({ deletedAt: Date.now(), updatedBy: user.id }).where(eq(documentLink.id, l.id));
    await recomputeDocumentState(db, l.documentId);
  }
  await writeAudit(db, user, "expense", id, "delete", e, null);
  await syncExpenseEntry(db, user, id);
}

// ------------------------------------------------------------------ Trạng thái hồ sơ, bình luận

export const actionSchema = z.object({
  action: z.enum(["submit", "request_info", "approve", "reopen"]),
  reason: z.string().trim().max(1000).optional(),
});

export async function expenseAction(db: AppDb, user: CurrentUser, id: string, raw: unknown) {
  const parsed = actionSchema.safeParse(raw);
  if (!parsed.success) throw badRequest("Thao tác không hợp lệ.");
  const { action, reason } = parsed.data;
  const e = await getVisibleExpense(db, user, id);
  const from = e.submissionStatus;
  let to: Expense["submissionStatus"];

  if (action === "submit") {
    if (from !== "draft" && from !== "needs_info") throw badRequest("Khoản này đã được nộp.");
    to = e.onCompanyBooks ? "submitted" : "approved";
  } else {
    requireCap(user, "book_entries");
    if (!e.onCompanyBooks) throw badRequest("Khoản ngoài sổ không cần kế toán xử lý.");
    if (action === "request_info") {
      if (from !== "submitted" && from !== "approved") throw badRequest("Chỉ yêu cầu bổ sung khoản đang chờ duyệt hoặc đã duyệt.");
      if (!reason) throw badRequest("Cần ghi lý do yêu cầu bổ sung.");
      to = "needs_info";
    } else if (action === "approve") {
      if (from !== "submitted" && from !== "needs_info") throw badRequest("Khoản này không ở trạng thái chờ duyệt.");
      to = "approved";
    } else {
      if (from !== "approved") throw badRequest("Chỉ mở lại khoản đã duyệt.");
      to = "submitted";
    }
  }

  await db
    .update(expense)
    .set({ submissionStatus: to, updatedAt: Date.now(), updatedBy: user.id, version: e.version + 1 })
    .where(eq(expense.id, id));
  if (reason) await addComment(db, user, id, `${action === "request_info" ? "Cần bổ sung: " : ""}${reason}`);
  await writeAudit(db, user, "expense", id, action, { submissionStatus: from }, { submissionStatus: to });
  await syncExpenseEntry(db, user, id);
  return { submissionStatus: to };
}

export async function addComment(db: AppDb, user: CurrentUser, expenseId: string, body: string) {
  await getVisibleExpense(db, user, expenseId);
  const text = body.trim();
  if (!text) throw badRequest("Bình luận trống.");
  if (text.length > 2000) throw badRequest("Bình luận quá dài.");
  const id = newId();
  await db.insert(comment).values({ id, ownerType: "expense", ownerId: expenseId, body: text, createdBy: user.id, updatedBy: user.id });
  return { id };
}

/** Khoản chi "Chờ hóa đơn" khớp với hóa đơn (người bán, số tiền, ngày gần nhau). */
export async function invoiceMatches(db: AppDb, user: CurrentUser, inv: ParsedInvoice) {
  const rows = await db
    .select()
    .from(expense)
    .where(and(scope(user), eq(expense.onCompanyBooks, true), inArray(expense.invoiceStatus, ["pending", "none", "substitute"])))
    .orderBy(desc(expense.date))
    .limit(300);
  const sellerTax = inv.seller.taxCode;
  const sellerName = inv.seller.name?.toLowerCase() ?? "";
  const scored = rows.map((e) => {
    let score = 0;
    if (inv.totalPayment !== null && e.amountGross === inv.totalPayment) score += 50;
    if (e.invoiceStatus === "pending") score += 15;
    if (e.supplierName && sellerName && (sellerName.includes(e.supplierName.toLowerCase()) || e.supplierName.toLowerCase().includes(sellerName))) score += 20;
    if (inv.date) {
      const days = Math.abs((Date.parse(inv.date) - Date.parse(e.date)) / 86_400_000);
      score += days <= 3 ? 15 : days <= 14 ? 8 : 0;
    }
    return { expense: e, score, sellerTax };
  });
  return scored
    .filter((s) => s.score >= 20)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((s) => ({ ...s.expense, matchScore: s.score }));
}
