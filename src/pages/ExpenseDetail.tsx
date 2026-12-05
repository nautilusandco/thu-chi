import { useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { effectiveAccount } from "../../shared/calc.ts";
import { formatDate, formatVnd } from "../../shared/format.ts";
import { DOC_TYPE_LABEL, EXPENSE_STATUS_LABEL, guessDocType, HISTORY_ACTION, INVOICE_STATUS_LABEL } from "../../shared/labels.ts";
import { api, uploadFile } from "../lib/api.ts";
import { compressImage } from "../lib/compress.ts";
import { useLookup } from "../lib/config.tsx";
import type { DocumentRow, ExpenseDetail as Detail } from "../lib/expense-types.ts";
import { useCan, useMe } from "../lib/session.tsx";
import { useApi } from "../lib/useApi.ts";
import { Button, Card, ErrorText, Loading, Notice, SectionTitle, Tag } from "../ui/index.tsx";
import { TextArea } from "../ui/form.tsx";
import { IssueList } from "../ui/issues.tsx";
import { SubmissionTag } from "./ExpenseList.tsx";

const fileUrl = (id: string, download = false) => `/api/documents/${id}/file${download ? "?download=1" : ""}`;

export function DocumentTile({ doc, onUnlink }: { doc: DocumentRow; onUnlink?: () => void }) {
  const isImage = doc.mime.startsWith("image/") && doc.mime !== "image/heic";
  return (
    <Card className="flex flex-col overflow-hidden">
      <a href={fileUrl(doc.id)} target="_blank" rel="noreferrer" className="block aspect-[4/3] bg-limestone">
        {isImage ? (
          <img src={fileUrl(doc.id)} alt={doc.fileName} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full flex-col items-center justify-center gap-1 text-graphite">
            <span className="text-subheading font-medium text-pitch-black">{doc.mime.includes("pdf") ? "PDF" : doc.mime.includes("xml") ? "XML" : "FILE"}</span>
            {doc.parsed?.number && <span className="text-caption">HĐ số {doc.parsed.number}</span>}
          </span>
        )}
      </a>
      <div className="flex flex-col gap-1 p-3">
        <span className="truncate text-body-sm" title={doc.fileName}>{doc.fileName}</span>
        <span className="text-caption text-graphite">{DOC_TYPE_LABEL[doc.docType]}</span>
        <span className="mt-1 flex gap-3 text-caption">
          <a href={fileUrl(doc.id, true)} className="underline">Tải về</a>
          {onUnlink && (
            <button type="button" onClick={onUnlink} className="text-graphite underline hover:text-pitch-black">
              Gỡ ra
            </button>
          )}
        </span>
      </div>
    </Card>
  );
}

export function ExpenseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const uploadErrors = (location.state as { uploadErrors?: string[] } | null)?.uploadErrors;
  const me = useMe();
  const look = useLookup();
  const canBook = useCan("book_entries");
  const { data, loading, error, reload } = useApi<Detail>(`/expenses/${id}`);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorText message={error} />;
  const { expense: e, documents, comments, issues, invoiceChecks, items, history } = data!;
  const locked = e.submissionStatus === "booked";

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const action = (a: string, r?: string) =>
    run(() => api(`/expenses/${e.id}/actions`, { method: "POST", body: JSON.stringify({ action: a, reason: r }) }));

  const addFiles = (list: FileList | null) =>
    list &&
    run(async () => {
      for (const f of Array.from(list)) {
        const fd = new FormData();
        fd.set("file", await compressImage(f));
        fd.set("docType", guessDocType(f));
        fd.set("expenseId", e.id);
        await uploadFile("/documents", fd);
      }
    });

  const issuesShown = [...issues.filter((i) => i.code !== "OFF_BOOK_REMINDER"), ...invoiceChecks];

  return (
    <>
      <div className="mb-6">
        <Link to="/chi-tieu" className="text-body-sm text-graphite hover:text-pitch-black">← Chi tiêu</Link>
      </div>

      <div className="flex flex-col gap-6 pb-10 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {!e.onCompanyBooks && <Tag tone="muted">Ngoài sổ</Tag>}
            {e.preIncorporation && <Tag tone="muted">Trước thành lập</Tag>}
            <Tag>{EXPENSE_STATUS_LABEL[e.status]}</Tag>
            <Tag>{INVOICE_STATUS_LABEL[e.invoiceStatus]}</Tag>
            {e.onCompanyBooks && <SubmissionTag status={e.submissionStatus} />}
          </div>
          <h1 className="text-heading-sm font-medium">{e.description}</h1>
          <p className="mt-3 text-body text-graphite">
            {formatDate(e.date)}
            {e.supplierName && ` · ${e.supplierName}`}
            {look.category(e.categoryId) && ` · ${look.category(e.categoryId)}`}
          </p>
        </div>
        <p className="num shrink-0 text-heading-sm font-medium">{formatVnd(e.amountGross)}</p>
      </div>

      {uploadErrors?.length ? (
        <div className="mb-8">
          <Notice>
            <span className="font-medium">Một số file chưa tải lên được.</span> {uploadErrors.join("; ")}
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-12">
          {/* Chứng từ */}
          <section>
            <SectionTitle hint={`${documents.length} file`}>Chứng từ</SectionTitle>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {documents.map((d) => (
                <DocumentTile
                  key={d.id}
                  doc={d}
                  onUnlink={locked ? undefined : () => run(() => api(`/documents/${d.id}/links/${e.id}`, { method: "DELETE" }))}
                />
              ))}
            </div>
            {!locked && (
              <div className="mt-4 flex flex-wrap gap-3">
                <Button variant="outline" disabled={busy} onClick={() => cameraRef.current?.click()}>Chụp ảnh</Button>
                <Button variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>Thêm file</Button>
                <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(ev) => { void addFiles(ev.target.files); ev.target.value = ""; }} />
                <input ref={fileRef} type="file" multiple accept="image/*,application/pdf,.pdf,.xml,text/xml,application/xml" hidden onChange={(ev) => { void addFiles(ev.target.files); ev.target.value = ""; }} />
              </div>
            )}
          </section>

          {items.length > 0 && (
            <section>
              <SectionTitle>Dòng hàng</SectionTitle>
              <ul className="divide-y divide-fog border-y border-fog text-body-sm">
                {items.map((it) => (
                  <li key={it.id} className="flex justify-between gap-4 py-2.5">
                    <span>
                      {it.name}
                      {it.quantity != null && <span className="text-graphite"> · {it.quantity / 1000} {it.unit}</span>}
                    </span>
                    <span className="num">{formatVnd(it.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Thông tin */}
          <section>
            <SectionTitle>Thông tin</SectionTitle>
            <dl className="grid grid-cols-[140px_1fr] gap-x-6 gap-y-3 text-body-sm sm:grid-cols-[180px_1fr]">
              <dt className="text-graphite">Nguồn tiền</dt>
              <dd>{look.source(e.moneySourceId) || "—"}</dd>
              <dt className="text-graphite">Người mua</dt>
              <dd>{look.person(e.buyerPersonId) || "—"}</dd>
              <dt className="text-graphite">Quán</dt>
              <dd>{look.branch(e.branchId) || "—"}</dd>
              <dt className="text-graphite">Hóa đơn</dt>
              <dd>
                {e.invoiceNo ? `${e.invoiceSymbol ?? ""} số ${e.invoiceNo}${e.invoiceDate ? `, ngày ${formatDate(e.invoiceDate)}` : ""}` : INVOICE_STATUS_LABEL[e.invoiceStatus]}
                {e.noInvoiceReason && <span className="block text-graphite">{e.noInvoiceReason}</span>}
              </dd>
              {e.note && (
                <>
                  <dt className="text-graphite">Ghi chú</dt>
                  <dd className="whitespace-pre-wrap">{e.note}</dd>
                </>
              )}
              <dt className="text-graphite">Người nhập</dt>
              <dd>{look.user(e.createdBy) || "—"}</dd>
            </dl>
          </section>

          {/* Bình luận */}
          <section>
            <SectionTitle>Trao đổi</SectionTitle>
            <ul className="mb-4 flex flex-col gap-4">
              {comments.length === 0 && <li className="text-body-sm text-graphite">Chưa có trao đổi.</li>}
              {comments.map((c) => (
                <li key={c.id} className="text-body-sm">
                  <span className="font-medium">{look.user(c.createdBy) || "?"}</span>
                  <span className="ml-2 text-caption text-graphite">{new Date(c.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</span>
                  <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
                </li>
              ))}
            </ul>
            <form
              className="flex flex-col gap-3"
              onSubmit={(ev) => {
                ev.preventDefault();
                if (!comment.trim()) return;
                void run(async () => {
                  await api(`/expenses/${e.id}/comments`, { method: "POST", body: JSON.stringify({ body: comment }) });
                  setComment("");
                });
              }}
            >
              <TextArea value={comment} onChange={(ev) => setComment(ev.target.value)} placeholder="Viết cho kế toán hoặc người nộp…" rows={2} maxLength={2000} />
              <div>
                <Button variant="outline" disabled={busy || !comment.trim()}>Gửi</Button>
              </div>
            </form>
          </section>

          <section>
            <SectionTitle>Lịch sử</SectionTitle>
            <ul className="flex flex-col gap-1.5 text-caption text-graphite">
              {history.map((h, i) => (
                <li key={i}>
                  {new Date(h.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · {look.user(h.userId) || "?"} ·{" "}
                  {HISTORY_ACTION[h.action] ?? h.action}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card elevated className="flex flex-col gap-6 p-6">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-body-sm">
              <dt className="text-graphite">Tiền hàng</dt>
              <dd className="num text-right">{formatVnd(e.amountNet)}</dd>
              <dt className="text-graphite">Thuế GTGT{e.vatRate != null ? ` (${e.vatRate}%)` : ""}</dt>
              <dd className="num text-right">{formatVnd(e.vatAmount)}</dd>
              <dt className="border-t border-fog pt-3 font-medium">Tổng</dt>
              <dd className="num border-t border-fog pt-3 text-right font-medium">{formatVnd(e.amountGross)}</dd>
              {e.onCompanyBooks && (
                <>
                  <dt className="text-graphite">TK Nợ</dt>
                  <dd className="num text-right">
                    {effectiveAccount(e.debitAccountSuggested, e.debitAccountOverride) ?? "—"}
                    {e.debitAccountOverride && <span className="block text-caption text-graphite">gợi ý {e.debitAccountSuggested ?? "—"}</span>}
                  </dd>
                  <dt className="text-graphite">TK Có</dt>
                  <dd className="num text-right">
                    {effectiveAccount(e.creditAccountSuggested, e.creditAccountOverride) ?? "—"}
                    {e.creditAccountOverride && <span className="block text-caption text-graphite">gợi ý {e.creditAccountSuggested ?? "—"}</span>}
                  </dd>
                </>
              )}
            </dl>

            <IssueList issues={issuesShown} />

            {actionError && (
              <p role="alert" className="rounded-md bg-pitch-black px-3 py-2 text-body-sm text-cloud">{actionError}</p>
            )}

            {askReason ? (
              <div className="flex flex-col gap-3">
                <TextArea autoFocus value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="Cần bổ sung gì?" rows={3} />
                <Button disabled={busy || !reason.trim()} onClick={() => void action("request_info", reason).then(() => { setAskReason(false); setReason(""); })}>
                  Gửi yêu cầu bổ sung
                </Button>
                <button className="text-body-sm text-graphite" onClick={() => setAskReason(false)}>Hủy</button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {(e.submissionStatus === "draft" || e.submissionStatus === "needs_info") && (
                  <Button disabled={busy} onClick={() => void action("submit")}>
                    {e.submissionStatus === "draft" ? "Nộp cho kế toán" : "Nộp lại"}
                  </Button>
                )}
                {canBook && e.onCompanyBooks && (e.submissionStatus === "submitted" || e.submissionStatus === "needs_info") && (
                  <Button disabled={busy} onClick={() => void action("approve")}>Duyệt</Button>
                )}
                {canBook && e.onCompanyBooks && (e.submissionStatus === "submitted" || e.submissionStatus === "approved") && (
                  <Button variant="outline" disabled={busy} onClick={() => setAskReason(true)}>Yêu cầu bổ sung</Button>
                )}
                {canBook && e.submissionStatus === "approved" && e.onCompanyBooks && (
                  <Button variant="outline" disabled={busy} onClick={() => void action("reopen")}>Mở lại</Button>
                )}
                {!locked && (
                  <Button variant="outline" disabled={busy} onClick={() => navigate(`/chi-tieu/${e.id}/sua`)}>Sửa</Button>
                )}
                {!locked && (canBook || e.createdBy === me.user.id || me.capabilities.includes("view_off_book")) && (
                  <button
                    disabled={busy}
                    className="py-1 text-body-sm text-graphite underline hover:text-pitch-black"
                    onClick={() => {
                      if (!confirm("Xóa khoản chi này? Khoản chi được ẩn đi nhưng vẫn lưu trong lịch sử.")) return;
                      void run(async () => {
                        await api(`/expenses/${e.id}`, { method: "DELETE" });
                        navigate("/chi-tieu", { replace: true });
                      });
                    }}
                  >
                    Xóa khoản chi
                  </button>
                )}
              </div>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}
