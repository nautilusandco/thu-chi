/**
 * M2, M3, M14. Sổ tiền theo từng nguồn: số dư chạy, phiếu thu/chi đánh số, chuyển tiền, dòng tự sinh từ khoản chi.
 *
 * - Mỗi dòng (cash_entry) thuộc một nguồn tiền. Số dư = số dư đầu kỳ của nguồn + Σ(thu − chi), theo ngày rồi seq.
 * - Ai xem được sổ nào: moneySourceLedgerScope (kế toán chỉ thấy nguồn công ty; sáng lập thấy cả tiền cá nhân).
 * - Dòng từ khoản chi: khoản "Đã thanh toán", có nguồn tiền, không còn là nháp → một dòng chi. Sửa khoản chi thì dòng
 *   cập nhật theo; khoản chi bị xóa / đổi nguồn / chưa thanh toán thì dòng cũ bị hủy (giữ số phiếu) hoặc xóa.
 * - Dòng đã có số phiếu không bao giờ xóa hẳn: chỉ đánh dấu hủy, để dãy số phiếu không bị thủng.
 */
import { and, asc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { effectiveAccount } from "../../shared/calc.ts";
import type { AppDb } from "../db/client.ts";
import { account, cashEntry, documentLink, expense, flowType, moneySource, person, voucherCounter } from "../db/schema.ts";
import { newId, writeAudit } from "../lib/audit.ts";
import { badRequest, conflict, invalidInput, notFound } from "../lib/errors.ts";
import { moneySourceLedgerScope, redactMoneySource, requireCap, type CurrentUser } from "../lib/permissions.ts";

type Source = typeof moneySource.$inferSelect;
type Entry = typeof cashEntry.$inferSelect;

const CASH_KINDS = new Set(["cash_fund", "cash_drawer", "advance", "personal_cash", "off_book_cash"]);
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ.");

// ------------------------------------------------------------------ Tiện ích

async function getLedgerSource(db: AppDb, user: CurrentUser, id: string): Promise<Source> {
  const [s] = await db
    .select()
    .from(moneySource)
    .where(and(eq(moneySource.id, id), moneySourceLedgerScope(user)));
  if (!s) throw notFound("Không tìm thấy sổ này.");
  return s;
}

async function nextSeq(db: AppDb, sourceId: string, date: string): Promise<number> {
  const [r] = await db
    .select({ m: sql<number | null>`max(${cashEntry.seq})` })
    .from(cashEntry)
    .where(and(eq(cashEntry.moneySourceId, sourceId), eq(cashEntry.date, date)));
  return (r?.m ?? 0) + 1;
}

/** Số phiếu PT/PC theo năm, ví dụ PC26-0001. Nguồn không có tiền tố (ngân hàng, tiền cá nhân) → null. */
async function nextVoucherNo(db: AppDb, s: Source, direction: "in" | "out", date: string): Promise<string | null> {
  const prefix = direction === "in" ? s.voucherPrefixIn : s.voucherPrefixOut;
  if (!prefix || s.owner !== "company") return null;
  const year = Number(date.slice(0, 4));
  // Một câu lệnh UPSERT … RETURNING: hai người tạo phiếu cùng lúc vẫn nhận hai số khác nhau.
  const [r] = await db
    .insert(voucherCounter)
    .values({ moneySourceId: s.id, prefix, year, lastNo: 1 })
    .onConflictDoUpdate({
      target: [voucherCounter.moneySourceId, voucherCounter.prefix, voucherCounter.year],
      set: { lastNo: sql`${voucherCounter.lastNo} + 1` },
    })
    .returning({ lastNo: voucherCounter.lastNo });
  return `${prefix}${String(year).slice(2)}-${String(r!.lastNo).padStart(4, "0")}`;
}

/** TK đối ứng mặc định của một loại thu/chi trên nguồn này (nguồn cá nhân không có TK). */
function defaultCounterAccount(ft: typeof flowType.$inferSelect, s: Source): string | null {
  if (s.owner !== "company") return null;
  return CASH_KINDS.has(s.kind) ? ft.counterAccountCash : ft.counterAccountBank;
}

/** Bỏ một dòng khỏi sổ: có số phiếu thì hủy (giữ số), không thì xóa mềm. */
async function retireEntry(db: AppDb, user: CurrentUser, e: Entry, reason: string) {
  const now = Date.now();
  if (e.voucherNo) {
    await db
      .update(cashEntry)
      .set({ cancelled: true, note: e.note ? `${e.note} · ${reason}` : reason, updatedAt: now, updatedBy: user.id, version: e.version + 1 })
      .where(eq(cashEntry.id, e.id));
  } else {
    await db.update(cashEntry).set({ deletedAt: now, updatedAt: now, updatedBy: user.id, version: e.version + 1 }).where(eq(cashEntry.id, e.id));
  }
  await writeAudit(db, user, "cash_entry", e.id, "delete", e, { reason });
}

// ------------------------------------------------------------------ Dòng tự sinh từ khoản chi

/**
 * Đồng bộ dòng sổ của một khoản chi. Gọi sau mỗi lần tạo / sửa / xóa / nộp khoản chi.
 * Không kiểm quyền xem sổ: người nhập khoản chi không cần quyền sổ, dòng sổ là hệ quả của khoản chi.
 */
export async function syncExpenseEntry(db: AppDb, user: CurrentUser, expenseId: string) {
  const [e] = await db.select().from(expense).where(eq(expense.id, expenseId));
  const current = await db
    .select()
    .from(cashEntry)
    .where(and(eq(cashEntry.expenseId, expenseId), isNull(cashEntry.deletedAt), eq(cashEntry.cancelled, false)));

  const wanted = e && !e.deletedAt && e.status === "paid" && e.moneySourceId && e.submissionStatus !== "draft";
  if (!wanted) {
    for (const c of current) {
      await retireEntry(db, user, c, !e || e.deletedAt ? "Khoản chi đã xóa" : "Khoản chi chưa thanh toán");
    }
    return;
  }

  const [src] = await db.select().from(moneySource).where(eq(moneySource.id, e.moneySourceId!));
  if (!src) return;
  const fields = {
    description: e.description,
    amountIn: 0,
    amountOut: e.amountGross,
    counterpartyPersonId: null,
    counterpartyName: e.supplierName,
    counterAccount: src.owner === "company" ? effectiveAccount(e.debitAccountSuggested, e.debitAccountOverride) : null,
    flowTypeId: "ft_expense",
  };

  const keep = current.find((c) => c.moneySourceId === e.moneySourceId);
  for (const c of current) if (c !== keep) await retireEntry(db, user, c, "Khoản chi đổi nguồn tiền");

  if (keep) {
    const dateChanged = keep.date !== e.date;
    const changed =
      dateChanged ||
      keep.description !== fields.description ||
      keep.amountOut !== fields.amountOut ||
      keep.counterpartyName !== fields.counterpartyName ||
      keep.counterAccount !== fields.counterAccount;
    if (!changed) return;
    await db
      .update(cashEntry)
      .set({
        ...fields,
        date: e.date,
        seq: dateChanged ? await nextSeq(db, src.id, e.date) : keep.seq,
        updatedAt: Date.now(),
        updatedBy: user.id,
        version: keep.version + 1,
      })
      .where(eq(cashEntry.id, keep.id));
    return;
  }

  const id = newId();
  const row = {
    id,
    moneySourceId: src.id,
    date: e.date,
    seq: await nextSeq(db, src.id, e.date),
    voucherNo: await nextVoucherNo(db, src, "out", e.date),
    expenseId: e.id,
    ...fields,
    createdBy: user.id,
    updatedBy: user.id,
  };
  await db.insert(cashEntry).values(row);
  await writeAudit(db, user, "cash_entry", id, "create", null, row);
}

// ------------------------------------------------------------------ Đọc

export type LedgerRow = {
  id: string;
  date: string;
  seq: number;
  voucherNo: string | null;
  description: string;
  flowTypeId: string | null;
  amountIn: number;
  amountOut: number;
  /** Số dư sau dòng này (dòng đã hủy không làm đổi số dư). */
  balance: number;
  counterpartyName: string | null;
  counterAccount: string | null;
  kind: "expense" | "transfer" | "manual";
  expenseId: string | null;
  transferGroupId: string | null;
  /** Nguồn bên kia của một lần chuyển tiền. */
  transferSourceId: string | null;
  invoiceStatus: "has" | "pending" | "substitute" | "none" | null;
  docCount: number;
  cancelled: boolean;
  booked: boolean;
  note: string | null;
  version: number;
};

function balanceOf(s: Source, rows: { amountIn: number; amountOut: number; cancelled: boolean }[]) {
  return rows.reduce((b, r) => (r.cancelled ? b : b + r.amountIn - r.amountOut), s.openingBalance);
}

/** Danh sách sổ người dùng được xem, kèm số dư hiện tại. */
export async function listLedgers(db: AppDb, user: CurrentUser) {
  requireCap(user, "view_cash_books");
  const sources = await db.select().from(moneySource).where(moneySourceLedgerScope(user)).orderBy(asc(moneySource.sortOrder));
  const sums = await db
    .select({
      sourceId: cashEntry.moneySourceId,
      totalIn: sql<number>`coalesce(sum(${cashEntry.amountIn}), 0)`,
      totalOut: sql<number>`coalesce(sum(${cashEntry.amountOut}), 0)`,
      count: sql<number>`count(*)`,
      lastDate: sql<string | null>`max(${cashEntry.date})`,
    })
    .from(cashEntry)
    .where(and(isNull(cashEntry.deletedAt), eq(cashEntry.cancelled, false)))
    .groupBy(cashEntry.moneySourceId);
  const bySource = new Map(sums.map((s) => [s.sourceId, s]));
  return sources.map((s) => {
    const t = bySource.get(s.id);
    const totalIn = Number(t?.totalIn ?? 0);
    const totalOut = Number(t?.totalOut ?? 0);
    return {
      source: redactMoneySource(user, s),
      totalIn,
      totalOut,
      balance: s.openingBalance + totalIn - totalOut,
      count: Number(t?.count ?? 0),
      lastDate: t?.lastDate ?? null,
    };
  });
}

export const ledgerQuerySchema = z.object({ from: dateStr.optional(), to: dateStr.optional() });

/** Một sổ: số dư đầu kỳ (tại ngày `from`), các dòng trong kỳ với số dư chạy, tổng thu/chi, cuối kỳ. */
export async function getLedger(db: AppDb, user: CurrentUser, sourceId: string, q: z.infer<typeof ledgerQuerySchema>) {
  requireCap(user, "view_cash_books");
  const s = await getLedgerSource(db, user, sourceId);

  const rows = await db
    .select()
    .from(cashEntry)
    .where(and(eq(cashEntry.moneySourceId, s.id), isNull(cashEntry.deletedAt), q.to ? lte(cashEntry.date, q.to) : undefined))
    .orderBy(asc(cashEntry.date), asc(cashEntry.seq), asc(cashEntry.createdAt));

  const before = q.from ? rows.filter((r) => r.date < q.from!) : [];
  const inPeriod = q.from ? rows.filter((r) => r.date >= q.from!) : rows;
  const opening = balanceOf(s, before);

  // Thông tin kèm theo: tình trạng hóa đơn, số chứng từ của khoản chi, nguồn bên kia của chuyển tiền.
  const expenseIds = [...new Set(inPeriod.map((r) => r.expenseId).filter((x): x is string => !!x))];
  const groupIds = [...new Set(inPeriod.map((r) => r.transferGroupId).filter((x): x is string => !!x))];
  const [expRows, docRows, partnerRows] = await Promise.all([
    expenseIds.length
      ? db.select({ id: expense.id, invoiceStatus: expense.invoiceStatus }).from(expense).where(inArray(expense.id, expenseIds))
      : [],
    expenseIds.length
      ? db
          .select({ ownerId: documentLink.ownerId, n: sql<number>`count(*)` })
          .from(documentLink)
          .where(and(eq(documentLink.ownerType, "expense"), inArray(documentLink.ownerId, expenseIds), isNull(documentLink.deletedAt)))
          .groupBy(documentLink.ownerId)
      : [],
    groupIds.length
      ? db
          .select({ groupId: cashEntry.transferGroupId, sourceId: cashEntry.moneySourceId })
          .from(cashEntry)
          .where(and(inArray(cashEntry.transferGroupId, groupIds), sql`${cashEntry.moneySourceId} <> ${s.id}`))
      : [],
  ]);
  const invoiceOf = new Map(expRows.map((r) => [r.id, r.invoiceStatus]));
  const docsOf = new Map(docRows.map((r) => [r.ownerId, Number(r.n)]));
  const partnerOf = new Map(partnerRows.map((r) => [r.groupId, r.sourceId]));

  let balance = opening;
  const out: LedgerRow[] = inPeriod.map((r) => {
    if (!r.cancelled) balance += r.amountIn - r.amountOut;
    return {
      id: r.id,
      date: r.date,
      seq: r.seq,
      voucherNo: r.voucherNo,
      description: r.description,
      flowTypeId: r.flowTypeId,
      amountIn: r.amountIn,
      amountOut: r.amountOut,
      balance,
      counterpartyName: r.counterpartyName,
      counterAccount: r.counterAccount,
      kind: r.expenseId ? "expense" : r.transferGroupId ? "transfer" : "manual",
      expenseId: r.expenseId,
      transferGroupId: r.transferGroupId,
      transferSourceId: r.transferGroupId ? (partnerOf.get(r.transferGroupId) ?? null) : null,
      invoiceStatus: r.expenseId ? (invoiceOf.get(r.expenseId) ?? null) : null,
      docCount: r.expenseId ? (docsOf.get(r.expenseId) ?? 0) : 0,
      cancelled: r.cancelled,
      booked: r.booked,
      note: r.note,
      version: r.version,
    };
  });

  const live = out.filter((r) => !r.cancelled);
  const sumOut = (pred: (r: LedgerRow) => boolean) => live.filter(pred).reduce((t, r) => t + r.amountOut, 0);
  return {
    source: redactMoneySource(user, s),
    from: q.from ?? null,
    to: q.to ?? null,
    opening,
    totalIn: live.reduce((t, r) => t + r.amountIn, 0),
    totalOut: sumOut(() => true),
    closing: balance,
    outNoInvoice: sumOut((r) => r.invoiceStatus === "none" || r.invoiceStatus === "substitute"),
    outPendingInvoice: sumOut((r) => r.invoiceStatus === "pending"),
    rows: out,
  };
}

// ------------------------------------------------------------------ Ghi tay: thu / chi

export const entryInputSchema = z.object({
  date: dateStr,
  direction: z.enum(["in", "out"]),
  flowTypeId: z.string().min(1, "Chọn loại thu/chi."),
  description: z.string().trim().min(1, "Cần ghi nội dung.").max(500),
  amount: z.number().int("Số tiền phải là số nguyên đồng.").positive("Số tiền phải lớn hơn 0.").max(1e12),
  counterpartyName: z.string().trim().max(200).nullish().transform((v) => v || null),
  counterpartyPersonId: z.string().nullish().transform((v) => v || null),
  /** Để trống = theo loại thu/chi. */
  counterAccount: z.string().nullish().transform((v) => v || null),
  note: z.string().trim().max(1000).nullish().transform((v) => v || null),
  version: z.number().int().optional(),
});

async function loadFlowType(db: AppDb, id: string, direction: "in" | "out") {
  const [ft] = await db.select().from(flowType).where(and(eq(flowType.id, id), eq(flowType.active, true)));
  if (!ft) throw badRequest("Loại thu/chi không hợp lệ.");
  if (ft.direction !== direction) throw badRequest("Loại thu/chi không khớp chiều thu hay chi.");
  if (ft.isExpenseLink) throw badRequest("Khoản chi phí nhập ở mục Chi tiêu (để có hóa đơn, chứng từ), sổ sẽ tự có dòng.");
  if (ft.systemKey === "transfer_in" || ft.systemKey === "transfer_out") {
    throw badRequest("Chuyển tiền giữa hai nguồn dùng nút Chuyển tiền để sổ bên kia tự có dòng.");
  }
  return ft;
}

async function checkAccount(db: AppDb, code: string | null) {
  if (!code) return;
  const [a] = await db.select({ code: account.code }).from(account).where(and(eq(account.code, code), eq(account.active, true)));
  if (!a) throw badRequest(`TK ${code} không có trong hệ thống tài khoản.`);
}

async function checkPerson(db: AppDb, id: string | null) {
  if (!id) return null;
  const [p] = await db.select({ id: person.id, name: person.name }).from(person).where(and(eq(person.id, id), isNull(person.deletedAt)));
  if (!p) throw badRequest("Người nộp / nhận không hợp lệ.");
  return p;
}

export async function saveManualEntry(db: AppDb, user: CurrentUser, sourceId: string, raw: unknown, id?: string) {
  requireCap(user, "edit_cash_books");
  const parsed = entryInputSchema.safeParse(raw);
  if (!parsed.success) throw invalidInput(parsed.error);
  const input = parsed.data;
  const s = await getLedgerSource(db, user, sourceId);

  let existing: Entry | undefined;
  if (id) {
    [existing] = await db
      .select()
      .from(cashEntry)
      .where(and(eq(cashEntry.id, id), eq(cashEntry.moneySourceId, s.id), isNull(cashEntry.deletedAt)));
    if (!existing) throw notFound("Không tìm thấy dòng sổ.");
    if (existing.expenseId) throw badRequest("Dòng này sinh từ khoản chi. Sửa ở khoản chi, sổ tự cập nhật.");
    if (existing.transferGroupId) throw badRequest("Dòng chuyển tiền không sửa được. Hủy rồi tạo lại.");
    if (existing.cancelled) throw badRequest("Phiếu đã hủy.");
    if (existing.booked) throw badRequest("Dòng đã hạch toán bị khóa.");
    if (input.version !== undefined && input.version !== existing.version) {
      throw conflict("Có người vừa sửa dòng này. Tải lại để xem bản mới nhất.");
    }
    if ((existing.amountIn > 0 ? "in" : "out") !== input.direction) throw badRequest("Không đổi được phiếu thu thành phiếu chi. Hủy rồi tạo lại.");
  } else if (!s.active) {
    throw badRequest("Nguồn tiền này đang tắt. Bật trong Cấu hình trước khi ghi sổ.");
  }

  const ft = await loadFlowType(db, input.flowTypeId, input.direction);
  const counterAccount = s.owner === "company" ? (input.counterAccount ?? defaultCounterAccount(ft, s)) : null;
  await checkAccount(db, counterAccount);
  const p = await checkPerson(db, input.counterpartyPersonId);

  const fields = {
    description: input.description,
    flowTypeId: ft.id,
    amountIn: input.direction === "in" ? input.amount : 0,
    amountOut: input.direction === "out" ? input.amount : 0,
    counterpartyPersonId: p?.id ?? null,
    counterpartyName: input.counterpartyName ?? p?.name ?? null,
    counterAccount,
    note: input.note,
    updatedBy: user.id,
    updatedAt: Date.now(),
  };

  if (existing) {
    await db
      .update(cashEntry)
      .set({
        ...fields,
        date: input.date,
        seq: existing.date === input.date ? existing.seq : await nextSeq(db, s.id, input.date),
        version: existing.version + 1,
      })
      .where(eq(cashEntry.id, existing.id));
    await writeAudit(db, user, "cash_entry", existing.id, "update", existing, fields);
    return { id: existing.id };
  }

  const newRow = {
    id: newId(),
    moneySourceId: s.id,
    date: input.date,
    seq: await nextSeq(db, s.id, input.date),
    voucherNo: await nextVoucherNo(db, s, input.direction, input.date),
    ...fields,
    createdBy: user.id,
  };
  await db.insert(cashEntry).values(newRow);
  await writeAudit(db, user, "cash_entry", newRow.id, "create", null, newRow);
  return { id: newRow.id, voucherNo: newRow.voucherNo };
}

/** Hủy / xóa một dòng ghi tay hoặc cả hai dòng của một lần chuyển tiền. */
export async function removeEntry(db: AppDb, user: CurrentUser, sourceId: string, id: string) {
  requireCap(user, "edit_cash_books");
  const s = await getLedgerSource(db, user, sourceId);
  const [e] = await db
    .select()
    .from(cashEntry)
    .where(and(eq(cashEntry.id, id), eq(cashEntry.moneySourceId, s.id), isNull(cashEntry.deletedAt)));
  if (!e) throw notFound("Không tìm thấy dòng sổ.");
  if (e.expenseId) throw badRequest("Dòng này sinh từ khoản chi. Xóa hoặc sửa khoản chi, sổ tự cập nhật.");
  if (e.cancelled) throw badRequest("Phiếu đã hủy.");
  const group = e.transferGroupId
    ? await db
        .select()
        .from(cashEntry)
        .where(and(eq(cashEntry.transferGroupId, e.transferGroupId), isNull(cashEntry.deletedAt), eq(cashEntry.cancelled, false)))
    : [e];
  if (group.some((g) => g.booked)) throw badRequest("Dòng đã hạch toán bị khóa.");
  // Hủy chuyển tiền phải thấy được cả hai sổ (kế toán không hủy được chuyển tiền có dính tiền cá nhân).
  for (const g of group) if (g.moneySourceId !== s.id) await getLedgerSource(db, user, g.moneySourceId);
  for (const g of group) await retireEntry(db, user, g, e.transferGroupId ? "Hủy chuyển tiền" : "Hủy phiếu");
}

// ------------------------------------------------------------------ Chuyển tiền giữa hai nguồn

export const transferInputSchema = z.object({
  date: dateStr,
  fromSourceId: z.string().min(1, "Chọn nguồn chuyển đi."),
  toSourceId: z.string().min(1, "Chọn nguồn nhận."),
  amount: z.number().int("Số tiền phải là số nguyên đồng.").positive("Số tiền phải lớn hơn 0.").max(1e12),
  description: z.string().trim().max(500).nullish().transform((v) => v || null),
  note: z.string().trim().max(1000).nullish().transform((v) => v || null),
});

/** TK đối ứng phía công ty: TK của nguồn bên kia; tiền cá nhân của sáng lập → 3388 (công ty nợ / được hoàn). */
const sideAccount = (other: Source) => (other.owner === "company" ? other.accountCode : "3388");

export async function createTransfer(db: AppDb, user: CurrentUser, raw: unknown) {
  requireCap(user, "edit_cash_books");
  const parsed = transferInputSchema.safeParse(raw);
  if (!parsed.success) throw invalidInput(parsed.error);
  const t = parsed.data;
  if (t.fromSourceId === t.toSourceId) throw badRequest("Nguồn chuyển đi và nguồn nhận phải khác nhau.");
  const from = await getLedgerSource(db, user, t.fromSourceId);
  const to = await getLedgerSource(db, user, t.toSourceId);
  if (!from.active || !to.active) throw badRequest("Có nguồn tiền đang tắt. Bật trong Cấu hình trước khi ghi sổ.");
  // Sổ ngoài không gắn với một người nên chuyển tiền với sổ công ty không biết công ty nợ / hoàn cho ai.
  // Dùng phiếu ở sổ công ty có ghi người nộp / nhận: Góp vốn, Hoàn ứng (3388)…
  if ((from.owner === "company" && to.owner === "off_book") || (from.owner === "off_book" && to.owner === "company")) {
    throw badRequest(
      "Không chuyển thẳng giữa Sổ ngoài và sổ công ty. Ghi phiếu ở sổ công ty có tên người sáng lập (Góp vốn, Hoàn ứng 3388), rồi ghi phiếu tương ứng ở Sổ ngoài.",
    );
  }

  const groupId = newId();
  const description = t.description ?? "Chuyển tiền nội bộ";
  const rows = [
    {
      id: newId(),
      moneySourceId: from.id,
      date: t.date,
      seq: await nextSeq(db, from.id, t.date),
      voucherNo: await nextVoucherNo(db, from, "out", t.date),
      description,
      flowTypeId: "ft_transfer_out",
      amountIn: 0,
      amountOut: t.amount,
      counterpartyName: to.name,
      counterAccount: from.owner === "company" ? sideAccount(to) : null,
      transferGroupId: groupId,
      note: t.note,
      createdBy: user.id,
      updatedBy: user.id,
    },
    {
      id: newId(),
      moneySourceId: to.id,
      date: t.date,
      seq: await nextSeq(db, to.id, t.date),
      voucherNo: await nextVoucherNo(db, to, "in", t.date),
      description,
      flowTypeId: "ft_transfer_in",
      amountIn: t.amount,
      amountOut: 0,
      counterpartyName: from.name,
      counterAccount: to.owner === "company" ? sideAccount(from) : null,
      transferGroupId: groupId,
      note: t.note,
      createdBy: user.id,
      updatedBy: user.id,
    },
  ];
  for (const r of rows) {
    await db.insert(cashEntry).values(r);
    await writeAudit(db, user, "cash_entry", r.id, "create", null, r);
  }
  return { transferGroupId: groupId, entryIds: rows.map((r) => r.id) };
}

