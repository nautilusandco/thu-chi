/** Sổ của một nguồn tiền (M2, M3): thu, chi, tồn theo dòng; phiếu thu/chi ghi tay; chuyển tiền (M14). */
import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { formatDate, formatVnd, todayVn } from "../../shared/format.ts";
import { INVOICE_STATUS_LABEL, MONEY_SOURCE_KIND_LABEL } from "../../shared/labels.ts";
import { api } from "../lib/api.ts";
import { useConfig, useLookup } from "../lib/config.tsx";
import { isPersonal, type LedgerDetail, type LedgerRow, type LedgerSummary } from "../lib/ledger-types.ts";
import { useCan } from "../lib/session.tsx";
import type { MoneySource } from "../lib/types.ts";
import { useApi } from "../lib/useApi.ts";
import { Button, Card, cx, ErrorText, Loading, Notice, PageHeader, Stat, Table, Tag } from "../ui/index.tsx";
import { AmountInput, Field, Select, TextArea, TextInput } from "../ui/form.tsx";

/** Số tiền; số âm (tồn quỹ âm) là chỗ duy nhất dùng màu đỏ. */
export function Balance({ value, className }: { value: number; className?: string }) {
  return <span className={cx("num", value < 0 && "text-negative", className)}>{formatVnd(value)}</span>;
}

function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

// ------------------------------------------------------------------ Phiếu thu / chi ghi tay

type EntryDraft = {
  id?: string;
  version?: number;
  direction: "in" | "out";
  date: string;
  flowTypeId: string;
  description: string;
  amount: number | null;
  counterpartyPersonId: string;
  counterpartyName: string;
  counterAccount: string;
  note: string;
};

function EntryForm({ source, draft, onDone, onCancel }: { source: MoneySource; draft: EntryDraft; onDone: () => void; onCancel: () => void }) {
  const cfg = useConfig();
  const [f, setF] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof EntryDraft>(k: K, v: EntryDraft[K]) => setF((x) => ({ ...x, [k]: v }));
  const types = cfg.flowTypes.filter(
    (t) => t.active && t.direction === f.direction && !t.isExpenseLink && t.systemKey !== "transfer_in" && t.systemKey !== "transfer_out",
  );
  const company = !isPersonal(source);
  const ft = cfg.flowTypes.find((t) => t.id === f.flowTypeId);
  const cashLike = ["cash_fund", "cash_drawer", "advance"].includes(source.kind);
  const defaultAcc = ft ? (cashLike ? ft.counterAccountCash : ft.counterAccountBank) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!f.amount) return setErr("Cần nhập số tiền.");
    setBusy(true);
    try {
      const body = JSON.stringify({ ...f, amount: f.amount, counterAccount: f.counterAccount || null });
      await api(`/ledgers/${source.id}/entries${f.id ? `/${f.id}` : ""}`, { method: f.id ? "PUT" : "POST", body });
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card elevated className="mb-8 p-6">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        <p className="text-subheading font-medium">
          {f.id ? "Sửa " : ""}
          {f.direction === "in" ? "Phiếu thu" : "Phiếu chi"}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Số tiền">
            <AmountInput value={f.amount} onChange={(v) => set("amount", v)} large autoFocus />
          </Field>
          <Field label="Ngày">
            <TextInput type="date" value={f.date} onChange={(e) => set("date", e.target.value)} required />
          </Field>
          <Field label="Loại">
            <Select value={f.flowTypeId} onChange={(e) => set("flowTypeId", e.target.value)} required>
              <option value="">Chọn loại</option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>{t.name.replace(/^(Thu|Chi) – /, "")}</option>
              ))}
            </Select>
          </Field>
          <Field label="Nội dung">
            <TextInput value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="Ví dụ: Góp vốn đợt 1" required />
          </Field>
          <Field label={f.direction === "in" ? "Người nộp" : "Người nhận"}>
            <Select value={f.counterpartyPersonId} onChange={(e) => set("counterpartyPersonId", e.target.value)}>
              <option value="">Người khác (ghi tên bên cạnh)</option>
              {cfg.persons.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Tên người nộp / nhận">
            <TextInput value={f.counterpartyName} onChange={(e) => set("counterpartyName", e.target.value)} placeholder={f.counterpartyPersonId ? "Theo người đã chọn" : "Tên, đơn vị"} />
          </Field>
          {company && (
            <Field label={`TK đối ứng${defaultAcc ? ` (theo loại: ${defaultAcc})` : ""}`}>
              <Select value={f.counterAccount} onChange={(e) => set("counterAccount", e.target.value)}>
                <option value="">Theo loại thu/chi</option>
                {cfg.accounts.filter((a) => a.active).map((a) => (
                  <option key={a.code} value={a.code}>{a.code} – {a.name}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Ghi chú" className="sm:col-span-2">
            <TextArea value={f.note} onChange={(e) => set("note", e.target.value)} rows={2} />
          </Field>
        </div>
        {err && <ErrorText message={err} />}
        <div className="flex flex-wrap gap-3">
          <Button disabled={busy}>{f.id ? "Lưu" : "Ghi sổ"}</Button>
          <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>
        </div>
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------ Chuyển tiền

export function TransferForm({ ledgers, fromId, onDone, onCancel }: { ledgers: LedgerSummary[]; fromId?: string; onDone: () => void; onCancel: () => void }) {
  const active = ledgers.filter((l) => l.source.active);
  const [from, setFrom] = useState(fromId ?? "");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(todayVn());
  const [amount, setAmount] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!amount) return setErr("Cần nhập số tiền.");
    setBusy(true);
    try {
      await api("/transfers", { method: "POST", body: JSON.stringify({ date, fromSourceId: from, toSourceId: to, amount, description: description || null }) });
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card elevated className="mb-8 p-6">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        <div>
          <p className="text-subheading font-medium">Chuyển tiền</p>
          <p className="mt-1 text-body-sm text-graphite">Một lần chuyển ghi hai dòng: chi ở nguồn đi, thu ở nguồn nhận. Ví dụ rút ngân hàng về quỹ, nộp két về ngân hàng.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Từ nguồn">
            <Select value={from} onChange={(e) => setFrom(e.target.value)} required>
              <option value="">Chọn nguồn</option>
              {active.map((l) => (
                <option key={l.source.id} value={l.source.id}>{l.source.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Sang nguồn">
            <Select value={to} onChange={(e) => setTo(e.target.value)} required>
              <option value="">Chọn nguồn</option>
              {active.filter((l) => l.source.id !== from).map((l) => (
                <option key={l.source.id} value={l.source.id}>{l.source.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Số tiền">
            <AmountInput value={amount} onChange={setAmount} large />
          </Field>
          <Field label="Ngày">
            <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Nội dung" className="sm:col-span-2" hint="Để trống: ghi “Chuyển tiền nội bộ”.">
            <TextInput value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
        {err && <ErrorText message={err} />}
        <div className="flex flex-wrap gap-3">
          <Button disabled={busy}>Chuyển</Button>
          <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>
        </div>
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------ Trang sổ

type Panel = { kind: "entry"; draft: EntryDraft } | { kind: "transfer" } | { kind: "row"; row: LedgerRow } | null;

export function Ledger() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const look = useLookup();
  const canEdit = useCan("edit_cash_books");
  const [month, setMonth] = useState("");
  const range = month ? monthRange(month) : null;
  const query = range ? `?from=${range.from}&to=${range.to}` : "";
  const { data, loading, error, reload } = useApi<LedgerDetail>(`/ledgers/${id}${query}`);
  const ledgers = useApi<LedgerSummary[]>("/ledgers");
  const [panel, setPanel] = useState<Panel>(null);
  const [err, setErr] = useState<string | null>(null);

  const rows = useMemo(() => (data ? [...data.rows].reverse() : []), [data]); // mới nhất lên đầu
  if (loading && !data) return <Loading />;
  if (error) return <ErrorText message={error} />;
  const d = data!;
  const s = d.source;
  const personal = isPersonal(s);
  const spent = (balance: number) => s.openingBalance - balance; // tiền cá nhân: đã bỏ ra
  const writable = canEdit && s.active;

  const done = () => {
    setPanel(null);
    reload();
    ledgers.reload();
  };
  const newEntry = (direction: "in" | "out") =>
    setPanel({
      kind: "entry",
      draft: { direction, date: todayVn(), flowTypeId: "", description: "", amount: null, counterpartyPersonId: "", counterpartyName: "", counterAccount: "", note: "" },
    });
  const openRow = (r: LedgerRow) => {
    if (r.kind === "expense" && r.expenseId) return navigate(`/chi-tieu/${r.expenseId}`);
    setErr(null);
    if (r.kind === "manual" && writable && !r.cancelled && !r.booked) {
      return setPanel({
        kind: "entry",
        draft: {
          id: r.id,
          version: r.version,
          direction: r.amountIn > 0 ? "in" : "out",
          date: r.date,
          flowTypeId: r.flowTypeId ?? "",
          description: r.description,
          amount: r.amountIn || r.amountOut,
          counterpartyPersonId: "",
          counterpartyName: r.counterpartyName ?? "",
          counterAccount: r.counterAccount ?? "",
          note: r.note ?? "",
        },
      });
    }
    setPanel({ kind: "row", row: r });
  };
  const cancelRow = async (r: LedgerRow) => {
    const what = r.kind === "transfer" ? "Hủy lần chuyển tiền này (cả hai sổ)?" : r.voucherNo ? `Hủy phiếu ${r.voucherNo}? Số phiếu được giữ lại.` : "Xóa dòng này?";
    if (!confirm(what)) return;
    try {
      await api(`/ledgers/${s.id}/entries/${r.id}`, { method: "DELETE" });
      done();
    } catch (x) {
      setErr((x as Error).message);
    }
  };

  const describe = (r: LedgerRow) => (
    <>
      <span className={cx("block font-medium", r.cancelled && "line-through")}>{r.description}</span>
      <span className="block text-caption text-graphite">
        {[
          r.kind === "transfer" ? (r.amountIn ? `Từ ${look.source(r.transferSourceId)}` : `Sang ${look.source(r.transferSourceId)}`) : r.counterpartyName,
          r.counterAccount && `TK ${r.counterAccount}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </>
  );
  const tags = (r: LedgerRow) => (
    <span className="flex flex-wrap gap-1.5">
      {r.cancelled && <Tag tone="muted">Đã hủy</Tag>}
      {r.kind === "transfer" && <Tag tone="muted">Chuyển tiền</Tag>}
      {r.invoiceStatus && r.invoiceStatus !== "has" && <Tag>{INVOICE_STATUS_LABEL[r.invoiceStatus]}</Tag>}
      {r.kind === "expense" && r.docCount === 0 && <Tag>Chưa có chứng từ</Tag>}
    </span>
  );
  const runningCell = (r: LedgerRow) => (personal ? <span className="num">{formatVnd(spent(r.balance))}</span> : <Balance value={r.balance} />);

  return (
    <>
      <Link to="/so-tien" className="mb-6 inline-block text-body-sm text-graphite hover:text-pitch-black">← Sổ tiền</Link>
      <PageHeader
        title={s.name}
        description={
          <>
            {MONEY_SOURCE_KIND_LABEL[s.kind]}
            {s.accountCode && ` · TK ${s.accountCode}`}
            {(personal || s.owner === "off_book") && " · Sổ quản trị, chỉ người sáng lập xem."}
            {!s.active && " · Nguồn đang tắt, chỉ xem."}
          </>
        }
        actions={
          writable && (
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => newEntry("in")}>Phiếu thu</Button>
              <Button onClick={() => newEntry("out")}>Phiếu chi</Button>
              <Button variant="outline" onClick={() => setPanel({ kind: "transfer" })}>Chuyển tiền</Button>
            </div>
          )
        }
      />

      {panel?.kind === "entry" && <EntryForm key={panel.draft.id ?? panel.draft.direction} source={s} draft={panel.draft} onDone={done} onCancel={() => setPanel(null)} />}
      {panel?.kind === "transfer" && ledgers.data && <TransferForm ledgers={ledgers.data} fromId={s.id} onDone={done} onCancel={() => setPanel(null)} />}
      {panel?.kind === "row" && (
        <Card elevated className="mb-8 flex flex-col gap-4 p-6">
          <div>
            <p className="text-caption text-graphite">
              {formatDate(panel.row.date)}
              {panel.row.voucherNo && ` · ${panel.row.voucherNo}`}
            </p>
            <p className="mt-1 text-subheading font-medium">{panel.row.description}</p>
            <p className="mt-1 text-body-sm text-graphite">
              {panel.row.amountIn ? `Thu ${formatVnd(panel.row.amountIn)}` : `Chi ${formatVnd(panel.row.amountOut)}`}
              {panel.row.kind === "transfer" && ` · ${panel.row.amountIn ? "từ" : "sang"} ${look.source(panel.row.transferSourceId)}`}
            </p>
            {panel.row.note && <p className="mt-2 text-body-sm">{panel.row.note}</p>}
          </div>
          {err && <ErrorText message={err} />}
          <div className="flex flex-wrap gap-3">
            {canEdit && !panel.row.cancelled && !panel.row.booked && (
              <Button variant="outline" onClick={() => void cancelRow(panel.row)}>
                {panel.row.kind === "transfer" ? "Hủy chuyển tiền" : "Hủy phiếu"}
              </Button>
            )}
            <Button variant="ghost" onClick={() => setPanel(null)}>Đóng</Button>
          </div>
        </Card>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="w-48">
          <TextInput type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Tháng" />
        </div>
        {month && (
          <button onClick={() => setMonth("")} className="text-body-sm text-graphite underline hover:text-pitch-black">Xem từ trước tới nay</button>
        )}
      </div>

      <Card className="mb-8 grid grid-cols-2 gap-6 p-6 md:grid-cols-4">
        {personal ? (
          <>
            <Stat label="Đã chi" value={formatVnd(d.totalOut)} />
            <Stat label="Nhận lại" value={formatVnd(d.totalIn)} />
            <Stat label="Đã bỏ ra (lũy kế)" value={formatVnd(spent(d.closing))} hint={month ? "Tính đến cuối tháng" : undefined} />
            <Stat label="Trong đó không hóa đơn" value={formatVnd(d.outNoInvoice)} />
          </>
        ) : (
          <>
            <Stat label={month ? "Tồn đầu kỳ" : "Số dư đầu"} value={<Balance value={d.opening} />} />
            <Stat label="Tổng thu" value={formatVnd(d.totalIn)} />
            <Stat
              label="Tổng chi"
              value={formatVnd(d.totalOut)}
              hint={d.outNoInvoice || d.outPendingInvoice ? `Không HĐ ${formatVnd(d.outNoInvoice)} · Chờ HĐ ${formatVnd(d.outPendingInvoice)}` : undefined}
            />
            <Stat label={month ? "Tồn cuối kỳ" : "Số dư hiện tại"} value={<Balance value={d.closing} />} />
          </>
        )}
      </Card>

      {!personal && d.closing < 0 && (
        <p role="alert" className="mb-8 rounded-lg border border-negative px-5 py-4 text-body-sm font-medium text-negative">
          Sổ đang âm {formatVnd(-d.closing)}{month ? " vào cuối tháng" : ""}: đã chi nhiều hơn số tiền có. Ghi phiếu thu để nạp thêm.
        </p>
      )}

      {!s.active && d.rows.length === 0 && (
        <div className="mb-8">
          <Notice>Nguồn này đang tắt. Khi công ty mở tài khoản / bắt đầu giữ tiền mặt, bật trong Cấu hình để ghi sổ.</Notice>
        </div>
      )}

      {/* Điện thoại */}
      <ul className="flex flex-col divide-y divide-fog border-y border-fog md:hidden">
        {rows.length === 0 && <li className="py-8 text-graphite">Chưa có dòng nào.</li>}
        {rows.map((r) => (
          <li key={r.id}>
            <button onClick={() => openRow(r)} className={cx("flex w-full items-start justify-between gap-4 py-4 text-left", r.cancelled && "text-graphite")}>
              <span className="min-w-0">
                <span className="block text-caption text-graphite">
                  {formatDate(r.date)}
                  {r.voucherNo && ` · ${r.voucherNo}`}
                </span>
                <span className="mt-1 block truncate">{describe(r)}</span>
                <span className="mt-2 block">{tags(r)}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="num block font-medium">{r.amountIn ? `+${formatVnd(r.amountIn)}` : `−${formatVnd(r.amountOut)}`}</span>
                <span className="mt-1 block text-caption text-graphite">{runningCell(r)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="hidden md:block">
        <Table
          rows={rows}
          rowKey={(r) => r.id}
          empty="Chưa có dòng nào."
          onRowClick={openRow}
          rowClassName={(r) => cx("hover:bg-limestone", r.cancelled && "text-graphite")}
          columns={[
            { key: "date", header: "Ngày", render: (r) => <span className="num whitespace-nowrap">{formatDate(r.date)}</span> },
            { key: "no", header: "Số phiếu", render: (r) => <span className="num whitespace-nowrap">{r.voucherNo ?? <span className="text-graphite">—</span>}</span> },
            { key: "desc", header: "Nội dung", render: describe },
            { key: "tags", header: "", render: tags },
            { key: "in", header: "Thu", align: "right", render: (r) => (r.amountIn ? formatVnd(r.amountIn) : "") },
            { key: "out", header: "Chi", align: "right", render: (r) => (r.amountOut ? formatVnd(r.amountOut) : "") },
            { key: "bal", header: personal ? "Đã bỏ ra" : "Tồn", align: "right", render: runningCell },
            { key: "docs", header: "Chứng từ", align: "right", render: (r) => (r.kind === "expense" ? r.docCount : "") },
          ]}
        />
      </div>
      <p className="mt-4 text-caption text-graphite">
        Dòng từ khoản chi tự sinh khi khoản chi đã thanh toán và đã nộp; bấm vào để mở khoản chi. Phiếu đã hủy giữ số, không tính vào tồn.
      </p>
    </>
  );
}
