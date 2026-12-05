/**
 * M10. Chứng từ: tải lên R2, xem, gắn vào khoản chi, hộp chứng từ chưa xử lý.
 * Quyền xem: documentScope (chứng từ founder_only chỉ sáng lập thấy). Chứng từ gắn với khoản
 * ngoài sổ tự chuyển thành founder_only.
 */
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { AppDb } from "../db/client.ts";
import { document, documentLink, expense } from "../db/schema.ts";
import { newId, writeAudit } from "../lib/audit.ts";
import { InvoiceParseError, parseEInvoiceXml, type ParsedInvoice } from "../lib/einvoice.ts";
import { AppError, badRequest, notFound } from "../lib/errors.ts";
import { can, documentScope, ForbiddenError, requireCap, type CurrentUser } from "../lib/permissions.ts";
import { getVisibleExpense } from "./expenses.ts";

export type Document = typeof document.$inferSelect;
export type DocType = Document["docType"];

export const DOC_TYPES: DocType[] = [
  "receipt",
  "einvoice_pdf",
  "einvoice_xml",
  "paper_invoice",
  "payment_proof",
  "contract",
  "handover",
  "purchase_list",
  "goods_photo",
  "other",
];

export const MAX_FILE_BYTES = 15 * 1024 * 1024;

const ALLOWED_MIME = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf|application\/xml|text\/xml)$/;

function normalizeMime(file: File): string {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xml")) return "application/xml";
  if (name.endsWith(".pdf")) return "application/pdf";
  if (name.endsWith(".heic")) return "image/heic";
  return file.type || "application/octet-stream";
}

function safeName(name: string): string {
  const cleaned = name.normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").trim();
  return (cleaned || "file").slice(-120);
}

/** Tên file tải về: YYYY-MM-DD_<số HĐ>_<nhà cung cấp>_<loại>.<ext> */
export function downloadName(doc: Document, exp?: { date: string; invoiceNo: string | null; supplierName: string | null } | null): string {
  const parsed = doc.parsed as ParsedInvoice | null;
  const ext = doc.fileName.includes(".") ? doc.fileName.slice(doc.fileName.lastIndexOf(".")) : "";
  const date = parsed?.date ?? exp?.date;
  if (!date) return doc.fileName;
  const parts = [date, parsed?.number ?? exp?.invoiceNo, parsed?.seller.name ?? exp?.supplierName, doc.docType]
    .filter(Boolean)
    .map((p) => String(p).replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 60));
  return parts.join("_") + ext;
}

export async function getVisibleDocument(db: AppDb, user: CurrentUser, id: string): Promise<Document> {
  const [d] = await db.select().from(document).where(and(eq(document.id, id), documentScope(user))).limit(1);
  if (!d) throw notFound("Không tìm thấy chứng từ.");
  return d;
}

export async function documentsForOwner(db: AppDb, user: CurrentUser, ownerType: "expense" | "cash_entry", ownerId: string) {
  const rows = await db
    .select({ document })
    .from(documentLink)
    .innerJoin(document, eq(document.id, documentLink.documentId))
    .where(
      and(eq(documentLink.ownerType, ownerType), eq(documentLink.ownerId, ownerId), isNull(documentLink.deletedAt), documentScope(user)),
    )
    .orderBy(document.createdAt);
  return rows.map((r) => r.document);
}

export async function listInbox(db: AppDb, user: CurrentUser) {
  return db
    .select()
    .from(document)
    .where(and(documentScope(user), eq(document.processed, false)))
    .orderBy(desc(document.createdAt))
    .limit(500);
}

/** Hóa đơn khác đã có cùng MST người bán, ký hiệu và số hóa đơn. */
export async function findDuplicateInvoices(db: AppDb, user: CurrentUser, doc: { id: string; parsed: unknown }) {
  const inv = doc.parsed as ParsedInvoice | null;
  if (!inv?.number) return [];
  return db
    .select({ id: document.id, fileName: document.fileName, createdAt: document.createdAt })
    .from(document)
    .where(
      and(
        documentScope(user),
        ne(document.id, doc.id),
        sql`json_extract(${document.parsed}, '$.number') = ${inv.number}`,
        sql`coalesce(json_extract(${document.parsed}, '$.symbol'), '') = ${inv.symbol ?? ""}`,
        sql`coalesce(json_extract(${document.parsed}, '$.seller.taxCode'), '') = ${inv.seller.taxCode ?? ""}`,
      ),
    );
}

export interface UploadOptions {
  docType: DocType;
  expenseId?: string | null;
  /** Sáng lập đánh dấu chỉ mình xem (chứng từ tiền cá nhân) khi chưa gắn với khoản nào. */
  founderOnly?: boolean;
}

export async function uploadDocument(db: AppDb, files: R2Bucket, user: CurrentUser, file: File, opts: UploadOptions) {
  requireCap(user, "submit_expense");
  if (!DOC_TYPES.includes(opts.docType)) throw badRequest("Loại chứng từ không hợp lệ.");
  if (file.size === 0) throw badRequest("File trống.");
  if (file.size > MAX_FILE_BYTES) throw new AppError(413, "File lớn hơn 15 MB.");
  const mime = normalizeMime(file);
  if (!ALLOWED_MIME.test(mime)) throw new AppError(415, "Chỉ nhận ảnh, PDF hoặc XML hóa đơn.");

  const exp = opts.expenseId ? await getVisibleExpense(db, user, opts.expenseId) : null;
  if (exp?.submissionStatus === "booked") throw badRequest("Khoản đã hạch toán bị khóa.");

  let parsed: ParsedInvoice | null = null;
  let docType = opts.docType;
  let parseError: string | null = null;
  if (mime === "application/xml") {
    try {
      parsed = parseEInvoiceXml(await file.text());
      docType = "einvoice_xml";
    } catch (e) {
      if (!(e instanceof InvoiceParseError)) throw e;
      parseError = e.message;
    }
  }

  const id = newId();
  const now = new Date();
  const key = `chung-tu/${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}/${id}`;
  await files.put(key, file.stream(), { httpMetadata: { contentType: mime } });

  const visibility =
    exp && !exp.onCompanyBooks ? "founder_only" : !exp && opts.founderOnly && can(user, "view_off_book") ? "founder_only" : "company";

  await db.insert(document).values({
    id,
    fileKey: key,
    fileName: safeName(file.name),
    mime,
    size: file.size,
    docType,
    source: "upload",
    visibility,
    processed: false,
    parsed,
    createdBy: user.id,
    updatedBy: user.id,
  });
  if (exp) await linkDocument(db, user, id, exp.id);
  const doc = await getVisibleDocument(db, user, id);
  await writeAudit(db, user, "document", id, "create", null, { fileName: doc.fileName, docType, expenseId: exp?.id ?? null });
  const duplicates = await findDuplicateInvoices(db, user, doc);
  return { document: doc, duplicates, parseError };
}

/** Cập nhật trạng thái "đã xử lý" và quyền xem theo các khoản chi đang gắn. */
export async function recomputeDocumentState(db: AppDb, documentId: string) {
  const links = await db
    .select({ ownerId: documentLink.ownerId, ownerType: documentLink.ownerType })
    .from(documentLink)
    .where(and(eq(documentLink.documentId, documentId), isNull(documentLink.deletedAt)));
  const expenseIds = links.filter((l) => l.ownerType === "expense").map((l) => l.ownerId);
  const linkedExpenses = expenseIds.length
    ? await db
        .select({ onCompanyBooks: expense.onCompanyBooks })
        .from(expense)
        .where(and(inArray(expense.id, expenseIds), isNull(expense.deletedAt)))
    : [];
  const patch: Partial<Document> = { processed: links.length > 0, updatedAt: Date.now() };
  if (linkedExpenses.some((e) => !e.onCompanyBooks)) patch.visibility = "founder_only";
  else if (linkedExpenses.length) patch.visibility = "company";
  await db.update(document).set(patch).where(eq(document.id, documentId));
}

export async function linkDocument(db: AppDb, user: CurrentUser, documentId: string, expenseId: string) {
  const doc = await getVisibleDocument(db, user, documentId);
  const exp = await getVisibleExpense(db, user, expenseId);
  if (exp.submissionStatus === "booked") throw badRequest("Khoản đã hạch toán bị khóa.");
  const [already] = await db
    .select({ id: documentLink.id })
    .from(documentLink)
    .where(
      and(
        eq(documentLink.documentId, documentId),
        eq(documentLink.ownerType, "expense"),
        eq(documentLink.ownerId, expenseId),
        isNull(documentLink.deletedAt),
      ),
    );
  if (!already) {
    await db.insert(documentLink).values({
      id: newId(),
      documentId,
      ownerType: "expense",
      ownerId: expenseId,
      createdBy: user.id,
      updatedBy: user.id,
    });
  }
  await recomputeDocumentState(db, documentId);

  // Hóa đơn điện tử: điền số hóa đơn vào khoản chi và chuyển sang "Có hóa đơn".
  const inv = doc.parsed as ParsedInvoice | null;
  if (inv?.number && exp.onCompanyBooks && exp.invoiceStatus !== "has") {
    await db
      .update(expense)
      .set({
        invoiceStatus: "has",
        invoiceSymbol: inv.symbol,
        invoiceNo: inv.number,
        invoiceDate: inv.date,
        noInvoiceReason: null,
        supplierName: exp.supplierName ?? inv.seller.name,
        updatedAt: Date.now(),
        updatedBy: user.id,
        version: exp.version + 1,
      })
      .where(eq(expense.id, exp.id));
    await writeAudit(db, user, "expense", exp.id, "update", { invoiceStatus: exp.invoiceStatus }, { invoiceStatus: "has", invoiceNo: inv.number });
  }
}

export async function unlinkDocument(db: AppDb, user: CurrentUser, documentId: string, expenseId: string) {
  await getVisibleDocument(db, user, documentId);
  const exp = await getVisibleExpense(db, user, expenseId);
  if (exp.submissionStatus === "booked") throw badRequest("Khoản đã hạch toán bị khóa.");
  await db
    .update(documentLink)
    .set({ deletedAt: Date.now(), updatedBy: user.id })
    .where(
      and(
        eq(documentLink.documentId, documentId),
        eq(documentLink.ownerType, "expense"),
        eq(documentLink.ownerId, expenseId),
        isNull(documentLink.deletedAt),
      ),
    );
  await recomputeDocumentState(db, documentId);
}

export async function deleteDocument(db: AppDb, user: CurrentUser, id: string) {
  const doc = await getVisibleDocument(db, user, id);
  if (doc.createdBy !== user.id && !can(user, "book_entries")) throw new ForbiddenError("Bạn chỉ xóa được chứng từ do mình tải lên.");
  if (doc.processed) throw badRequest("Chứng từ đang gắn với khoản chi. Gỡ ra trước khi xóa.");
  // Xóa mềm: file vẫn giữ trong kho lưu trữ (Luật Kế toán: lưu tối thiểu 10 năm).
  await db.update(document).set({ deletedAt: Date.now(), updatedBy: user.id }).where(eq(document.id, id));
  await writeAudit(db, user, "document", id, "delete", { fileName: doc.fileName }, null);
}

export async function documentFile(db: AppDb, files: R2Bucket, user: CurrentUser, id: string, download: boolean) {
  const doc = await getVisibleDocument(db, user, id);
  const obj = await files.get(doc.fileKey);
  if (!obj) throw notFound("File không còn trong kho lưu trữ.");
  const name = downloadName(doc);
  const isPdf = doc.mime === "application/pdf";
  const isXml = doc.mime === "application/xml";
  const headers = new Headers({
    // XML xem trực tiếp dưới dạng văn bản thuần để trình duyệt không xử lý như trang web.
    "Content-Type": isXml && !download ? "text/plain; charset=utf-8" : doc.mime,
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(name)}`,
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
    // Không cho file chạy script. PDF cần bỏ sandbox thì trình duyệt mới hiển thị được.
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" + (isPdf ? "" : "; sandbox"),
  });
  return new Response(obj.body, { headers });
}
