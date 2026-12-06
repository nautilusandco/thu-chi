/** Tổng quan (M7 quản trị / M8 công ty), tiền sáng lập (M16), việc cần làm (M15). */
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { formatDate, formatVnd } from "../../shared/format.ts";
import { INVOICE_STATUS_LABEL } from "../../shared/labels.ts";
import { useConfig, useLookup } from "../lib/config.tsx";
import { isPersonal, type LedgerSummary } from "../lib/ledger-types.ts";
import { useCan, useMe } from "../lib/session.tsx";
import { useApi } from "../lib/useApi.ts";
import { Card, cx, ErrorText, Loading, Notice, PageHeader, SectionTitle, Stat, Table, Tabs } from "../ui/index.tsx";
import { TextInput } from "../ui/form.tsx";
import { Balance } from "./Ledger.tsx";

type Group = { gross: number; count: number };
type OverviewData = {
  totals: {
    count: number;
    paid: number;
    ordered: number;
    planned: number;
    offBook: number;
    preIncorporation: number;
    vatInput: number;
    noInvoice: number;
    pendingInvoice: number;
  };
  byCategory: (Group & { categoryId: string | null })[];
  byBranch: (Group & { branchId: string | null })[];
  byMonth: { month: string; gross: number; onBooks: number; offBook: number }[];
  ledgers: LedgerSummary[];
  founders: {
    personId: string;
    name: string;
    offBook: number;
    paidForCompany: number;
    toCompany: number;
    fromCompany: number;
    capital: number;
    companyOwes: number;
    total: number;
  }[];
};
type TodoItem = {
  id: string;
  date: string;
  description: string;
  supplierName: string | null;
  amountGross: number;
  invoiceStatus: keyof typeof INVOICE_STATUS_LABEL;
  docCount: number;
};
type TodoData = { buckets: { key: string; count: number; total: number; items: TodoItem[] }[]; inboxCount: number };

const BUCKET: Record<string, { label: string; hint: string }> = {
  review: { label: "Chờ duyệt", hint: "Khoản đã nộp, kế toán cần xem và duyệt." },
  needs_info: { label: "Cần bổ sung", hint: "Kế toán đã yêu cầu bổ sung thông tin hoặc chứng từ." },
  drafts: { label: "Nháp của bạn", hint: "Chưa nộp cho kế toán." },
  no_documents: { label: "Chưa có chứng từ", hint: "Đã thanh toán nhưng chưa có biên lai, hóa đơn hay ảnh chuyển khoản." },
  pending_invoice: { label: "Chờ hóa đơn", hint: "Đã trả tiền, hóa đơn chưa về. Nhắc người bán xuất hóa đơn." },
  no_invoice: { label: "Không hóa đơn", hint: "Chi phí không có hóa đơn GTGT. Khoản có chứng từ thay thế vào bảng kê 01/TNDN." },
};

function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return { from: `${month}-01`, to: `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}` };
}
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "—");
const monthLabel = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;

// ------------------------------------------------------------------ Việc cần làm

function Todo() {
  const { data, loading, error } = useApi<TodoData>("/todo");
  const [open, setOpen] = useState<string | null>(null);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorText message={error} />;
  const buckets = data!.buckets.filter((b) => b.count > 0);
  const current = buckets.find((b) => b.key === open);

  if (!buckets.length && !data!.inboxCount) {
    return <p className="text-body-sm text-graphite">Không có việc gì tồn đọng.</p>;
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {data!.inboxCount > 0 && (
          <Link to="/chung-tu" className="rounded-lg border border-fog p-4 transition-colors hover:border-silver">
            <span className="block text-caption text-graphite">Chứng từ chưa xử lý</span>
            <span className="num mt-2 block text-subheading font-medium">{data!.inboxCount}</span>
            <span className="mt-1 block text-caption text-graphite">Trong hộp chứng từ</span>
          </Link>
        )}
        {buckets.map((b) => (
          <button
            key={b.key}
            onClick={() => setOpen(open === b.key ? null : b.key)}
            aria-expanded={open === b.key}
            className={cx(
              "rounded-lg border p-4 text-left transition-colors",
              open === b.key ? "border-pitch-black" : "border-fog hover:border-silver",
            )}
          >
            <span className="block text-caption text-graphite">{BUCKET[b.key]?.label ?? b.key}</span>
            <span className="num mt-2 block text-subheading font-medium">{b.count}</span>
            <span className="num mt-1 block text-caption text-graphite">{formatVnd(b.total)}</span>
          </button>
        ))}
      </div>
      {current && (
        <div className="mt-4">
          <p className="mb-3 text-body-sm text-graphite">{BUCKET[current.key]?.hint}</p>
          <ul className="divide-y divide-fog border-y border-fog">
            {current.items.map((i) => (
              <li key={i.id}>
                <Link to={`/chi-tieu/${i.id}`} className="flex items-start justify-between gap-4 py-3 hover:bg-limestone">
                  <span className="min-w-0">
                    <span className="block truncate text-body-sm font-medium">{i.description}</span>
                    <span className="block text-caption text-graphite">
                      {formatDate(i.date)}
                      {i.supplierName && ` · ${i.supplierName}`}
                      {` · ${INVOICE_STATUS_LABEL[i.invoiceStatus]}`}
                      {` · ${i.docCount} chứng từ`}
                    </span>
                  </span>
                  <span className="num shrink-0 text-body-sm font-medium">{formatVnd(i.amountGross)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Trang

function Section({ title, hint, children, className }: { title: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("mt-16", className)}>
      <SectionTitle hint={hint}>{title}</SectionTitle>
      {children}
    </section>
  );
}

export function Overview() {
  const me = useMe();
  const cfg = useConfig();
  const look = useLookup();
  const seesAll = useCan("view_off_book");
  const [month, setMonth] = useState("");
  const [books, setBooks] = useState<"all" | "on">("all");
  const params = new URLSearchParams();
  if (month) {
    const r = monthRange(month);
    params.set("from", r.from);
    params.set("to", r.to);
  }
  if (books === "on") params.set("books", "on");
  const qs = params.toString();
  const { data, loading, error } = useApi<OverviewData>(`/overview${qs ? `?${qs}` : ""}`);

  const incorporated = Boolean(cfg.settings.incorporation_date);
  const management = seesAll && books === "all";

  return (
    <>
      <PageHeader
        title={management ? "Tổng quan quản trị" : "Tổng quan công ty"}
        description={
          management
            ? "Mọi khoản đã chi, gồm cả tiền cá nhân và chi ngoài sổ. Chỉ người sáng lập xem được."
            : "Chỉ các khoản ghi sổ công ty, khớp với sổ kế toán."
        }
      />

      {!incorporated && (
        <div className="mb-10">
          <Notice>
            <span className="font-medium">Giai đoạn A: chưa có pháp nhân.</span> Khoản chi mặc định trả bằng tiền cá nhân. Khi
            công ty thành lập và mở tài khoản, nhập ngày ở Cấu hình → Cài đặt và bật các nguồn tiền của công ty.
          </Notice>
        </div>
      )}

      <SectionTitle hint={`Xin chào, ${me.user.name}`}>Việc cần làm</SectionTitle>
      <Todo />

      <div className="mt-16 flex flex-wrap items-end justify-between gap-4">
        {seesAll ? (
          <Tabs
            tabs={[
              { value: "all", label: "Tất cả (quản trị)" },
              { value: "on", label: "Chỉ sổ công ty" },
            ]}
            value={books}
            onChange={setBooks}
          />
        ) : (
          <span />
        )}
        <div className="mb-6 flex items-center gap-3">
          <div className="w-48">
            <TextInput type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Tháng" />
          </div>
          {month && (
            <button onClick={() => setMonth("")} className="text-body-sm text-graphite underline hover:text-pitch-black">Tất cả các tháng</button>
          )}
        </div>
      </div>

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorText message={error} />
      ) : (
        <OverviewBody data={data!} management={management} seesAll={seesAll} look={look} />
      )}
    </>
  );
}

function OverviewBody({
  data: d,
  management,
  seesAll,
  look,
}: {
  data: OverviewData;
  management: boolean;
  seesAll: boolean;
  look: ReturnType<typeof useLookup>;
}) {
  const t = d.totals;
  return (
    <>
      <Card className="grid grid-cols-2 gap-8 p-6 md:grid-cols-4">
        <Stat label="Đã thanh toán" value={formatVnd(t.paid)} hint={`${t.count} khoản`} />
        <Stat label="Đã đặt hàng, chưa trả" value={formatVnd(t.ordered)} />
        <Stat label="Dự kiến" value={formatVnd(t.planned)} />
        {management ? (
          <Stat label="Trong đó ngoài sổ" value={formatVnd(t.offBook)} />
        ) : (
          <Stat label="VAT đầu vào (đã có HĐ)" value={formatVnd(t.vatInput)} />
        )}
        <Stat label="Chi trước thành lập" value={formatVnd(t.preIncorporation)} hint="Đầu tư ban đầu" />
        <Stat label="Chờ hóa đơn" value={formatVnd(t.pendingInvoice)} />
        <Stat label="Không hóa đơn" value={formatVnd(t.noInvoice)} />
        {management && <Stat label="VAT đầu vào (đã có HĐ)" value={formatVnd(t.vatInput)} />}
      </Card>

      {seesAll && d.founders.length > 0 && (
        <Section title="Tiền của người sáng lập" hint="Lũy kế, không theo tháng">
          <Table
            rows={d.founders}
            rowKey={(r) => r.personId}
            columns={[
              { key: "name", header: "Người", render: (r) => <span className="font-medium">{r.name}</span> },
              { key: "off", header: "Chi ngoài sổ", align: "right", render: (r) => formatVnd(r.offBook) },
              { key: "paid", header: "Trả hộ công ty", align: "right", render: (r) => formatVnd(r.paidForCompany) },
              { key: "to", header: "Chuyển cho công ty", align: "right", render: (r) => formatVnd(r.toCompany) },
              { key: "from", header: "Công ty đã hoàn", align: "right", render: (r) => formatVnd(r.fromCompany) },
              { key: "cap", header: "Góp vốn", align: "right", render: (r) => formatVnd(r.capital) },
              { key: "owes", header: "Công ty còn nợ", align: "right", render: (r) => <span className="font-medium">{formatVnd(r.companyOwes)}</span> },
              { key: "total", header: "Tổng đã bỏ ra", align: "right", render: (r) => <span className="font-medium">{formatVnd(r.total)}</span> },
            ]}
          />
          <p className="mt-3 text-caption text-graphite">
            Công ty còn nợ = trả hộ + chuyển cho công ty − đã hoàn (TK 3388). Tổng đã bỏ ra gồm cả chi ngoài sổ và góp vốn.
          </p>
        </Section>
      )}

      {d.ledgers.length > 0 && (
        <Section title="Tiền theo nguồn" hint={<Link to="/so-tien" className="underline">Xem sổ</Link>}>
          <ul className="grid gap-px overflow-hidden rounded-lg border border-fog bg-fog sm:grid-cols-2 lg:grid-cols-3">
            {d.ledgers
              .filter((l) => l.source.active || l.count > 0)
              .map((l) => (
                <li key={l.source.id} className="bg-cloud">
                  <Link to={`/so-tien/${l.source.id}`} className="flex items-baseline justify-between gap-4 p-4 hover:bg-limestone">
                    <span className="min-w-0 truncate text-body-sm">{l.source.name}</span>
                    {isPersonal(l.source) ? (
                      <span className="num shrink-0 text-body-sm font-medium">{formatVnd(l.totalOut - l.totalIn)} đã chi</span>
                    ) : (
                      <Balance value={l.balance} className="shrink-0 text-body-sm font-medium" />
                    )}
                  </Link>
                </li>
              ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section title="Theo danh mục" hint="Đã thanh toán">
          <Table
            rows={d.byCategory}
            rowKey={(r) => r.categoryId ?? "none"}
            empty="Chưa có khoản chi."
            columns={[
              { key: "name", header: "Danh mục", render: (r) => look.category(r.categoryId) || <span className="text-graphite">Chưa có danh mục</span> },
              { key: "n", header: "Số khoản", align: "right", render: (r) => r.count },
              { key: "amt", header: "Số tiền", align: "right", render: (r) => formatVnd(r.gross) },
              { key: "pct", header: "Tỷ trọng", align: "right", render: (r) => <span className="text-graphite">{pct(r.gross, d.totals.paid)}</span> },
            ]}
          />
        </Section>
        <Section title="Theo quán" hint="Đã thanh toán">
          <Table
            rows={d.byBranch}
            rowKey={(r) => r.branchId ?? "none"}
            empty="Chưa có khoản chi."
            columns={[
              { key: "name", header: "Quán", render: (r) => look.branch(r.branchId) || <span className="text-graphite">Chưa chọn quán</span> },
              { key: "n", header: "Số khoản", align: "right", render: (r) => r.count },
              { key: "amt", header: "Số tiền", align: "right", render: (r) => formatVnd(r.gross) },
              { key: "pct", header: "Tỷ trọng", align: "right", render: (r) => <span className="text-graphite">{pct(r.gross, d.totals.paid)}</span> },
            ]}
          />
        </Section>
      </div>

      <Section title="Theo tháng" hint="Đã thanh toán, 24 tháng gần nhất">
        <Table
          rows={d.byMonth}
          rowKey={(r) => r.month}
          empty="Chưa có khoản chi."
          columns={[
            { key: "m", header: "Tháng", render: (r) => <span className="num">{monthLabel(r.month)}</span> },
            ...(management
              ? [
                  { key: "on", header: "Ghi sổ công ty", align: "right" as const, render: (r: OverviewData["byMonth"][number]) => formatVnd(r.onBooks) },
                  { key: "off", header: "Ngoài sổ", align: "right" as const, render: (r: OverviewData["byMonth"][number]) => formatVnd(r.offBook) },
                ]
              : []),
            { key: "g", header: "Tổng", align: "right", render: (r) => <span className="font-medium">{formatVnd(r.gross)}</span> },
          ]}
        />
      </Section>
    </>
  );
}
