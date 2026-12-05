import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { formatDate, formatVnd } from "../../shared/format.ts";
import { EXPENSE_STATUS_LABEL, INVOICE_STATUS_LABEL, SUBMISSION_STATUS_LABEL } from "../../shared/labels.ts";
import { useConfig, useLookup } from "../lib/config.tsx";
import type { ExpenseRow, ExpenseTotals } from "../lib/expense-types.ts";
import { useCan } from "../lib/session.tsx";
import { useApi } from "../lib/useApi.ts";
import { Button, Card, cx, ErrorText, Loading, PageHeader, Stat, Table, Tag } from "../ui/index.tsx";
import { Select, TextInput } from "../ui/form.tsx";

type Filters = {
  q: string;
  month: string;
  status: string;
  books: string;
  invoiceStatus: string;
  submissionStatus: string;
  branchId: string;
  categoryId: string;
};

const EMPTY: Filters = { q: "", month: "", status: "", books: "", invoiceStatus: "", submissionStatus: "", branchId: "", categoryId: "" };

function toQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.month) {
    const [y, m] = f.month.split("-").map(Number) as [number, number];
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    p.set("from", `${f.month}-01`);
    p.set("to", `${f.month}-${String(last).padStart(2, "0")}`);
  }
  for (const k of ["status", "books", "invoiceStatus", "submissionStatus", "branchId", "categoryId"] as const) {
    if (f[k]) p.set(k, f[k]);
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function SubmissionTag({ status }: { status: keyof typeof SUBMISSION_STATUS_LABEL }) {
  const tone = status === "needs_info" ? "solid" : status === "approved" || status === "booked" ? "muted" : "outline";
  return <Tag tone={tone}>{SUBMISSION_STATUS_LABEL[status]}</Tag>;
}

export function ExpenseList() {
  const cfg = useConfig();
  const look = useLookup();
  const seesOffBook = useCan("view_off_book");
  const navigate = useNavigate();
  const [f, setF] = useState<Filters>(EMPTY);
  const query = useMemo(() => toQuery(f), [f]);
  const { data, loading, error } = useApi<{ items: ExpenseRow[]; totals: ExpenseTotals }>(`/expenses${query}`);
  const set = (k: keyof Filters) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  return (
    <>
      <PageHeader
        title="Chi tiêu"
        description={seesOffBook ? "Mọi khoản chi, gồm cả tiền cá nhân. Dòng xám là khoản ngoài sổ." : "Các khoản chi ghi sổ công ty."}
        actions={<Button onClick={() => navigate("/chi-tieu/moi")}>Thêm khoản chi</Button>}
      />

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
        <TextInput placeholder="Tìm nội dung, nhà cung cấp, số HĐ" value={f.q} onChange={set("q")} className="col-span-2" />
        <TextInput type="month" value={f.month} onChange={set("month")} aria-label="Tháng" />
        <Select value={f.status} onChange={set("status")} aria-label="Trạng thái">
          <option value="">Mọi trạng thái</option>
          {Object.entries(EXPENSE_STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
        <Select value={f.invoiceStatus} onChange={set("invoiceStatus")} aria-label="Hóa đơn">
          <option value="">Mọi tình trạng HĐ</option>
          {Object.entries(INVOICE_STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
        <Select value={f.submissionStatus} onChange={set("submissionStatus")} aria-label="Hồ sơ">
          <option value="">Mọi trạng thái hồ sơ</option>
          {Object.entries(SUBMISSION_STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
        <Select value={f.branchId} onChange={set("branchId")} aria-label="Quán">
          <option value="">Mọi quán</option>
          {cfg.branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </Select>
        {seesOffBook ? (
          <Select value={f.books} onChange={set("books")} aria-label="Sổ">
            <option value="">Ghi sổ và ngoài sổ</option>
            <option value="on">Chỉ ghi sổ công ty</option>
            <option value="off">Chỉ ngoài sổ</option>
          </Select>
        ) : (
          <Select value={f.categoryId} onChange={set("categoryId")} aria-label="Danh mục">
            <option value="">Mọi danh mục</option>
            {cfg.categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        )}
      </div>

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorText message={error} />
      ) : (
        <>
          <Card className="mb-8 grid grid-cols-2 gap-6 p-6 md:grid-cols-5">
            <Stat label="Số khoản" value={data!.totals.count} />
            <Stat label="Đã thanh toán" value={formatVnd(data!.totals.paid)} />
            <Stat label="Đã đặt hàng" value={formatVnd(data!.totals.ordered)} />
            <Stat label="Dự kiến" value={formatVnd(data!.totals.planned)} />
            {seesOffBook && <Stat label="Trong đó ngoài sổ" value={formatVnd(data!.totals.offBook)} />}
          </Card>

          {/* Điện thoại: danh sách thẻ */}
          <ul className="flex flex-col divide-y divide-fog border-y border-fog md:hidden">
            {data!.items.length === 0 && <li className="py-8 text-graphite">Chưa có khoản chi nào.</li>}
            {data!.items.map((e) => (
              <li key={e.id}>
                <Link to={`/chi-tieu/${e.id}`} className={cx("flex items-start justify-between gap-4 py-4", !e.onCompanyBooks && "text-graphite")}>
                  <span className="min-w-0">
                    <span className="block truncate text-body font-medium">{e.description}</span>
                    <span className="mt-1 block text-caption text-graphite">
                      {formatDate(e.date)} · {look.category(e.categoryId) || "Chưa có danh mục"}
                      {e.supplierName && ` · ${e.supplierName}`}
                    </span>
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {!e.onCompanyBooks && <Tag tone="muted">Ngoài sổ</Tag>}
                      {e.status !== "paid" && <Tag>{EXPENSE_STATUS_LABEL[e.status]}</Tag>}
                      {e.invoiceStatus !== "has" && <Tag>{INVOICE_STATUS_LABEL[e.invoiceStatus]}</Tag>}
                      {e.onCompanyBooks && <SubmissionTag status={e.submissionStatus} />}
                    </span>
                  </span>
                  <span className="num shrink-0 text-body font-medium">{formatVnd(e.amountGross)}</span>
                </Link>
              </li>
            ))}
          </ul>

          <div className="hidden md:block">
            <Table
              rows={data!.items}
              rowKey={(r) => r.id}
              empty="Chưa có khoản chi nào."
              rowClassName={(r) => cx("hover:bg-limestone", !r.onCompanyBooks && "text-graphite")}
              onRowClick={(r) => navigate(`/chi-tieu/${r.id}`)}
              columns={[
                { key: "date", header: "Ngày", render: (r) => <span className="num whitespace-nowrap">{formatDate(r.date)}</span> },
                {
                  key: "desc",
                  header: "Nội dung",
                  render: (r) => (
                    <Link to={`/chi-tieu/${r.id}`} className="block">
                      <span className="block font-medium">{r.description}</span>
                      <span className="block text-caption text-graphite">
                        {[r.supplierName, look.source(r.moneySourceId)].filter(Boolean).join(" · ")}
                      </span>
                    </Link>
                  ),
                },
                { key: "cat", header: "Danh mục", render: (r) => look.category(r.categoryId) || <span className="text-graphite">—</span> },
                { key: "branch", header: "Quán", render: (r) => look.branch(r.branchId) || <span className="text-graphite">—</span> },
                {
                  key: "tags",
                  header: "Tình trạng",
                  render: (r) => (
                    <span className="flex flex-wrap gap-1.5">
                      {!r.onCompanyBooks && <Tag tone="muted">Ngoài sổ</Tag>}
                      {r.status !== "paid" && <Tag>{EXPENSE_STATUS_LABEL[r.status]}</Tag>}
                      {r.invoiceStatus !== "has" && <Tag>{INVOICE_STATUS_LABEL[r.invoiceStatus]}</Tag>}
                      {r.onCompanyBooks && <SubmissionTag status={r.submissionStatus} />}
                    </span>
                  ),
                },
                { key: "docs", header: "Chứng từ", align: "right", render: (r) => (r.docCount ? r.docCount : <span className="text-graphite">0</span>) },
                { key: "amount", header: "Số tiền", align: "right", render: (r) => <span className="font-medium">{formatVnd(r.amountGross)}</span> },
              ]}
            />
          </div>
        </>
      )}
    </>
  );
}
