/**
 * M7 / M8 tổng quan, M16 tiền của người sáng lập, M15 việc cần làm (chứng từ còn thiếu, hàng đợi duyệt).
 * Mọi số liệu khoản chi đi qua expenseFilters(user): người không phải sáng lập không bao giờ thấy khoản ngoài sổ.
 */
import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { AppDb } from "../db/client.ts";
import { cashEntry, document, expense, moneySource, person } from "../db/schema.ts";
import { can, documentScope, type CurrentUser } from "../lib/permissions.ts";
import { docCount, expenseFilters } from "./expenses.ts";
import { listLedgers } from "./ledger.ts";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const overviewQuerySchema = z.object({
  from: dateStr.optional(),
  to: dateStr.optional(),
  /** Sáng lập xem riêng phần sổ công ty (giống kế toán thấy). */
  books: z.enum(["on", "off"]).optional(),
});
type OverviewQuery = z.infer<typeof overviewQuerySchema>;

const n = (v: unknown) => Number(v ?? 0);
const PAID = eq(expense.status, "paid");
const notDraft = sql`${expense.submissionStatus} <> 'draft'`;

export async function getOverview(db: AppDb, user: CurrentUser, q: OverviewQuery) {
  const where = and(expenseFilters(user, q), notDraft)!;
  const paidWhere = and(where, PAID)!;
  const sum = (expr: SQL) => sql<number>`coalesce(sum(${expr}), 0)`;

  const [totalsRow] = await db
    .select({
      count: sql<number>`count(*)`,
      paid: sum(sql`case when ${expense.status} = 'paid' then ${expense.amountGross} end`),
      ordered: sum(sql`case when ${expense.status} = 'ordered' then ${expense.amountGross} end`),
      planned: sum(sql`case when ${expense.status} = 'planned' then ${expense.amountGross} end`),
      offBook: sum(sql`case when ${expense.status} = 'paid' and ${expense.onCompanyBooks} = 0 then ${expense.amountGross} end`),
      preIncorporation: sum(sql`case when ${expense.status} = 'paid' and ${expense.preIncorporation} = 1 then ${expense.amountGross} end`),
      // VAT đầu vào: chỉ khoản ghi sổ, đã có hóa đơn.
      vatInput: sum(sql`case when ${expense.status} = 'paid' and ${expense.onCompanyBooks} = 1 and ${expense.invoiceStatus} = 'has' then ${expense.vatAmount} end`),
      noInvoice: sum(sql`case when ${expense.status} = 'paid' and ${expense.onCompanyBooks} = 1 and ${expense.invoiceStatus} in ('none', 'substitute') then ${expense.amountGross} end`),
      pendingInvoice: sum(sql`case when ${expense.status} = 'paid' and ${expense.onCompanyBooks} = 1 and ${expense.invoiceStatus} = 'pending' then ${expense.amountGross} end`),
    })
    .from(expense)
    .where(where);

  const group = (col: SQL | typeof expense.categoryId | typeof expense.branchId) =>
    db
      .select({ key: sql<string | null>`${col}`, gross: sum(sql`${expense.amountGross}`), count: sql<number>`count(*)` })
      .from(expense)
      .where(paidWhere)
      .groupBy(sql`${col}`)
      .orderBy(desc(sum(sql`${expense.amountGross}`)));

  const month = sql`substr(${expense.date}, 1, 7)`;
  const [byCategory, byBranch, byMonthRows] = await Promise.all([
    group(expense.categoryId),
    group(expense.branchId),
    db
      .select({
        month: sql<string>`${month}`,
        gross: sum(sql`${expense.amountGross}`),
        onBooks: sum(sql`case when ${expense.onCompanyBooks} = 1 then ${expense.amountGross} end`),
        offBook: sum(sql`case when ${expense.onCompanyBooks} = 0 then ${expense.amountGross} end`),
      })
      .from(expense)
      .where(paidWhere)
      .groupBy(month)
      .orderBy(desc(month))
      .limit(24),
  ]);

  const t = totalsRow!;
  return {
    totals: {
      count: n(t.count),
      paid: n(t.paid),
      ordered: n(t.ordered),
      planned: n(t.planned),
      offBook: n(t.offBook),
      preIncorporation: n(t.preIncorporation),
      vatInput: n(t.vatInput),
      noInvoice: n(t.noInvoice),
      pendingInvoice: n(t.pendingInvoice),
    },
    byCategory: byCategory.map((r) => ({ categoryId: r.key, gross: n(r.gross), count: n(r.count) })),
    byBranch: byBranch.map((r) => ({ branchId: r.key, gross: n(r.gross), count: n(r.count) })),
    byMonth: byMonthRows.map((r) => ({ month: r.month, gross: n(r.gross), onBooks: n(r.onBooks), offBook: n(r.offBook) })),
    ledgers: can(user, "view_cash_books") ? await listLedgers(db, user) : [],
    founders: can(user, "view_off_book") ? await founderMoney(db) : [],
  };
}

/**
 * M16. Tiền mỗi người sáng lập đã bỏ ra (không lọc theo kỳ: đây là số lũy kế).
 * - Chi ngoài sổ: khoản chi từ tiền cá nhân, giữ ngoài sổ (không đòi lại).
 * - Trả hộ công ty: khoản ghi sổ trả bằng tiền cá nhân → công ty nợ lại (3388).
 *   Trả từ Sổ ngoài (chung): tính cho người mua / người chi của khoản đó. Chi ngoài sổ từ Sổ ngoài không chia theo người.
 * - Công ty hoàn lại: phiếu chi Hoàn ứng ở sổ công ty, người nhận là người này.
 * - Chuyển cho công ty / công ty hoàn lại: chuyển tiền giữa nguồn cá nhân và nguồn công ty.
 * - Góp vốn: phiếu thu loại Góp vốn ở sổ công ty, người nộp là người này.
 */
async function founderMoney(db: AppDb) {
  const founders = await db
    .select({ id: person.id, name: person.name })
    .from(person)
    .where(and(eq(person.kind, "founder"), isNull(person.deletedAt)));
  if (!founders.length) return [];
  const sources = await db
    .select({ id: moneySource.id, owner: moneySource.owner, personId: moneySource.personId })
    .from(moneySource)
    .where(isNull(moneySource.deletedAt));
  const ownerOf = new Map(sources.map((s) => [s.id, s]));

  const spent = await db
    .select({
      sourceId: expense.moneySourceId,
      buyerId: expense.buyerPersonId,
      onBooks: sql<number>`coalesce(sum(case when ${expense.onCompanyBooks} = 1 then ${expense.amountGross} end), 0)`,
      offBook: sql<number>`coalesce(sum(case when ${expense.onCompanyBooks} = 0 then ${expense.amountGross} end), 0)`,
    })
    .from(expense)
    .where(and(isNull(expense.deletedAt), PAID, notDraft, isNotNull(expense.moneySourceId)))
    .groupBy(expense.moneySourceId, expense.buyerPersonId);

  const live = and(isNull(cashEntry.deletedAt), eq(cashEntry.cancelled, false));
  const transfers = await db
    .select({ groupId: cashEntry.transferGroupId, sourceId: cashEntry.moneySourceId, amountIn: cashEntry.amountIn, amountOut: cashEntry.amountOut })
    .from(cashEntry)
    .where(and(live, isNotNull(cashEntry.transferGroupId)));
  const capital = await db
    .select({ personId: cashEntry.counterpartyPersonId, amount: sql<number>`coalesce(sum(${cashEntry.amountIn}), 0)` })
    .from(cashEntry)
    .where(and(live, eq(cashEntry.flowTypeId, "ft_capital"), inArray(cashEntry.counterpartyPersonId, founders.map((f) => f.id))))
    .groupBy(cashEntry.counterpartyPersonId);
  const companyIds = sources.filter((s) => s.owner === "company").map((s) => s.id);
  const reimbursed = companyIds.length
    ? await db
        .select({ personId: cashEntry.counterpartyPersonId, amount: sql<number>`coalesce(sum(${cashEntry.amountOut}), 0)` })
        .from(cashEntry)
        .where(and(live, eq(cashEntry.flowTypeId, "ft_reimburse"), inArray(cashEntry.moneySourceId, companyIds), inArray(cashEntry.counterpartyPersonId, founders.map((f) => f.id))))
        .groupBy(cashEntry.counterpartyPersonId)
    : [];

  const byGroup = new Map<string, typeof transfers>();
  for (const tr of transfers) byGroup.set(tr.groupId!, [...(byGroup.get(tr.groupId!) ?? []), tr]);

  return founders.map((f) => {
    const mine = (sourceId: string | null) => {
      const s = sourceId ? ownerOf.get(sourceId) : undefined;
      return s?.owner === "personal" && s.personId === f.id;
    };
    let offBook = 0;
    let paidForCompany = 0;
    for (const r of spent) {
      if (mine(r.sourceId)) {
        offBook += n(r.offBook);
        paidForCompany += n(r.onBooks);
      } else if (r.sourceId && ownerOf.get(r.sourceId)?.owner === "off_book" && r.buyerId === f.id) {
        paidForCompany += n(r.onBooks);
      }
    }
    let toCompany = 0;
    let fromCompany = n(reimbursed.find((x) => x.personId === f.id)?.amount);
    for (const legs of byGroup.values()) {
      const personal = legs.find((l) => mine(l.sourceId));
      const company = legs.find((l) => ownerOf.get(l.sourceId)?.owner === "company");
      if (!personal || !company) continue;
      toCompany += personal.amountOut;
      fromCompany += personal.amountIn;
    }
    const capitalIn = n(capital.find((c) => c.personId === f.id)?.amount);
    return {
      personId: f.id,
      name: f.name,
      offBook,
      paidForCompany,
      toCompany,
      fromCompany,
      capital: capitalIn,
      /** Công ty còn nợ người này (3388). */
      companyOwes: paidForCompany + toCompany - fromCompany,
      /** Tổng đã bỏ ra, trừ phần đã được hoàn. */
      total: offBook + paidForCompany + toCompany + capitalIn - fromCompany,
    };
  });
}

// ------------------------------------------------------------------ M15. Việc cần làm

type Bucket = "review" | "needs_info" | "drafts" | "pending_invoice" | "no_documents" | "no_invoice";

export async function getTodo(db: AppDb, user: CurrentUser) {
  const base = expenseFilters(user, {});
  const onBooks = eq(expense.onCompanyBooks, true);
  const cond: Record<Bucket, SQL | undefined> = {
    review: can(user, "book_entries") ? and(onBooks, eq(expense.submissionStatus, "submitted")) : undefined,
    needs_info: and(eq(expense.submissionStatus, "needs_info"), can(user, "book_entries") ? undefined : eq(expense.createdBy, user.id)),
    drafts: and(eq(expense.submissionStatus, "draft"), eq(expense.createdBy, user.id)),
    pending_invoice: and(onBooks, notDraft, PAID, eq(expense.invoiceStatus, "pending")),
    no_documents: and(onBooks, notDraft, PAID, sql`${docCount} = 0`),
    no_invoice: and(onBooks, notDraft, PAID, inArray(expense.invoiceStatus, ["none", "substitute"])),
  };

  const buckets = await Promise.all(
    (Object.entries(cond) as [Bucket, SQL | undefined][])
      .filter(([, c]) => c)
      .map(async ([key, c]) => {
        const rows = await db
          .select({
            id: expense.id,
            date: expense.date,
            description: expense.description,
            supplierName: expense.supplierName,
            amountGross: expense.amountGross,
            invoiceStatus: expense.invoiceStatus,
            submissionStatus: expense.submissionStatus,
            createdBy: expense.createdBy,
            docCount,
          })
          .from(expense)
          .where(and(base, c))
          .orderBy(desc(expense.date))
          .limit(200);
        return {
          key,
          count: rows.length,
          total: rows.reduce((s, r) => s + r.amountGross, 0),
          items: rows.map((r) => ({ ...r, docCount: n(r.docCount) })),
        };
      }),
  );

  const [inbox] = await db
    .select({ count: sql<number>`count(*)` })
    .from(document)
    .where(and(documentScope(user), eq(document.processed, false)));

  return { buckets, inboxCount: n(inbox?.count) };
}
