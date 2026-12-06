/** M9. Cấu hình: xem và sửa danh mục, tài khoản, nguồn tiền, quán, người, người dùng, cài đặt chung. */
import { useState, type FormEvent, type ReactNode } from "react";
import { formatDate, formatVnd } from "../../shared/format.ts";
import { ACCOUNT_SIDE_LABEL, MONEY_SOURCE_KIND_LABEL, ROLE_LABEL, SETTING_LABEL } from "../../shared/labels.ts";
import { api } from "../lib/api.ts";
import { useReloadConfig } from "../lib/config.tsx";
import { useCan } from "../lib/session.tsx";
import type { Account, AppConfig, Branch, Category, MoneySource, Person, Role } from "../lib/types.ts";
import { useApi } from "../lib/useApi.ts";
import { Button, Card, cx, ErrorText, Loading, PageHeader, Table, Tabs, Tag } from "../ui/index.tsx";
import { AmountInput, Field, Select, Switch, TextArea, TextInput } from "../ui/form.tsx";

type TabKey = "categories" | "accounts" | "sources" | "flows" | "branches" | "users" | "settings";

const ActiveTag = ({ active }: { active: boolean }) => (active ? null : <Tag tone="muted">Tắt</Tag>);
const PERSON_KIND = { founder: "Sáng lập", employee: "Nhân viên", other: "Khác" } as const;

function settingValue(key: string, v: unknown): string {
  if (v === null || v === "" || v === undefined) return "Chưa có";
  if (key.endsWith("_threshold")) return formatVnd(Number(v));
  if (key.endsWith("_date")) return formatDate(String(v));
  if (key === "vat_rates" && Array.isArray(v)) return v.map((x) => `${x}%`).join(", ") + ", không hóa đơn";
  return String(v);
}

/** Khung sửa dùng chung: tiêu đề, nội dung, Lưu / Hủy, báo lỗi. */
function Editor({ title, onSave, onClose, children }: { title: string; onSave: () => Promise<unknown>; onClose: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await onSave();
      onClose();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card elevated className="mb-8 p-6">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        <p className="text-subheading font-medium">{title}</p>
        <div className="grid gap-4 sm:grid-cols-2">{children}</div>
        {err && <ErrorText message={err} />}
        <div className="flex flex-wrap gap-3">
          <Button disabled={busy}>Lưu</Button>
          <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
        </div>
      </form>
    </Card>
  );
}

const save = (path: string, id: string | undefined, body: unknown) =>
  api(id ? `${path}/${encodeURIComponent(id)}` : path, { method: id ? "PUT" : "POST", body: JSON.stringify(body) });

function useForm<T>(init: T) {
  const [f, setF] = useState(init);
  const set = <K extends keyof T>(k: K, v: T[K]) => setF((x) => ({ ...x, [k]: v }));
  return [f, set] as const;
}

// ------------------------------------------------------------------ Các form sửa

function CategoryEditor({ row, accounts, onClose }: { row: Category | null; accounts: Account[]; onClose: () => void }) {
  const [f, set] = useForm({
    name: row?.name ?? "",
    groupName: row?.groupName ?? "",
    defaultDebitAccount: row?.defaultDebitAccount ?? "",
    accountingNote: row?.accountingNote ?? "",
    fixedAssetEligible: row?.fixedAssetEligible ?? false,
    active: row?.active ?? true,
  });
  return (
    <Editor title={row ? `Sửa danh mục: ${row.name}` : "Thêm danh mục"} onClose={onClose} onSave={() => save("/config/categories", row?.id, f)}>
      <Field label="Tên danh mục"><TextInput value={f.name} onChange={(e) => set("name", e.target.value)} required /></Field>
      <Field label="Nhóm"><TextInput value={f.groupName} onChange={(e) => set("groupName", e.target.value)} placeholder="Ví dụ: Vận hành, Đầu tư ban đầu" required /></Field>
      <Field label="TK Nợ mặc định">
        <Select value={f.defaultDebitAccount} onChange={(e) => set("defaultDebitAccount", e.target.value)} required>
          <option value="">Chọn TK</option>
          {accounts.filter((a) => a.active || a.code === f.defaultDebitAccount).map((a) => (
            <option key={a.code} value={a.code}>{a.code} – {a.name}</option>
          ))}
        </Select>
      </Field>
      <Field label="Ghi chú hạch toán"><TextInput value={f.accountingNote} onChange={(e) => set("accountingNote", e.target.value)} /></Field>
      <Switch checked={f.fixedAssetEligible} onChange={(v) => set("fixedAssetEligible", v)} label="Có thể là tài sản cố định" description="Tiền hàng từ ngưỡng TSCĐ trở lên thì gợi ý TK 2111." />
      <Switch checked={f.active} onChange={(v) => set("active", v)} label="Đang dùng" description="Tắt thì không chọn được khi nhập mới; khoản cũ giữ nguyên." />
    </Editor>
  );
}

function AccountEditor({ row, onClose }: { row: Account | null; onClose: () => void }) {
  const [f, set] = useForm({ code: row?.code ?? "", name: row?.name ?? "", side: row?.side ?? "debit", active: row?.active ?? true });
  return (
    <Editor title={row ? `Sửa TK ${row.code}` : "Thêm tài khoản"} onClose={onClose} onSave={() => save("/config/accounts", row?.code, f)}>
      <Field label="Mã TK" hint={row ? "Không đổi được mã. Tắt TK cũ và tạo TK mới nếu cần." : undefined}>
        <TextInput value={f.code} onChange={(e) => set("code", e.target.value)} disabled={!!row} inputMode="numeric" required />
      </Field>
      <Field label="Tên tài khoản"><TextInput value={f.name} onChange={(e) => set("name", e.target.value)} required /></Field>
      <Field label="Dùng cho">
        <Select value={f.side} onChange={(e) => set("side", e.target.value as Account["side"])}>
          {Object.entries(ACCOUNT_SIDE_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
      </Field>
      <Switch checked={f.active} onChange={(v) => set("active", v)} label="Đang dùng" />
    </Editor>
  );
}

const PERSONAL_KINDS = ["personal_bank", "personal_cash"];

function SourceEditor({ row, cfg, onClose }: { row: MoneySource | null; cfg: AppConfig; onClose: () => void }) {
  const [f, set] = useForm({
    kind: row?.kind ?? "cash_drawer",
    name: row?.name ?? "",
    accountCode: row?.accountCode ?? "",
    voucherPrefixIn: row?.voucherPrefixIn ?? "",
    voucherPrefixOut: row?.voucherPrefixOut ?? "",
    branchId: row?.branchId ?? "",
    personId: row?.personId ?? "",
    bankName: row?.bankName ?? "",
    bankAccountNo: row?.bankAccountNo ?? "",
    openingBalance: row?.openingBalance ?? 0,
    openingDate: row?.openingDate ?? "",
    balanceLimit: row?.balanceLimit ?? null,
    note: row?.note ?? "",
    active: row?.active ?? true,
    version: row?.version,
  });
  const canOffBook = useCan("view_off_book");
  const personal = PERSONAL_KINDS.includes(f.kind);
  const offBook = f.kind === "off_book_cash";
  /** Không thuộc sổ công ty: không có TK, không có số phiếu. */
  const outside = personal || offBook;
  const cashLike = ["cash_fund", "cash_drawer"].includes(f.kind);
  const bankLike = ["bank", "ewallet", "personal_bank"].includes(f.kind);
  return (
    <Editor
      title={row ? `Sửa nguồn tiền: ${row.name}` : "Thêm nguồn tiền"}
      onClose={onClose}
      onSave={() => save("/config/money-sources", row?.id, { ...f, openingBalance: f.openingBalance ?? 0 })}
    >
      <Field label="Loại" hint={row ? "Không đổi được loại của nguồn đã tạo." : undefined}>
        <Select value={f.kind} onChange={(e) => set("kind", e.target.value as MoneySource["kind"])} disabled={!!row}>
          {Object.entries(MONEY_SOURCE_KIND_LABEL)
            .filter(([v]) => canOffBook || v !== "off_book_cash")
            .map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
        </Select>
      </Field>
      {offBook && (
        <p className="text-caption text-graphite sm:col-span-2">
          Tiền chung của người sáng lập, không thuộc sổ công ty. Kế toán không xem được sổ này. Khoản chi trả từ Sổ ngoài để ngoài sổ, hoặc ghi sổ công ty thì công ty nợ lại người chi (3388).
        </p>
      )}
      <Field label="Tên"><TextInput value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Ví dụ: Két Quán 1, VCB công ty" required /></Field>
      {!outside && (
        <Field label="TK kế toán" hint="Quỹ, két: 1111 · Ngân hàng, ví: 1121 · Tạm ứng: 141">
          <Select value={f.accountCode} onChange={(e) => set("accountCode", e.target.value)} required>
            <option value="">Chọn TK</option>
            {cfg.accounts.filter((a) => a.active).map((a) => (
              <option key={a.code} value={a.code}>{a.code} – {a.name}</option>
            ))}
          </Select>
        </Field>
      )}
      {(personal || f.kind === "advance") && (
        <Field label={personal ? "Chủ của nguồn" : "Nhân viên tạm ứng"}>
          <Select value={f.personId} onChange={(e) => set("personId", e.target.value)} required>
            <option value="">Chọn người</option>
            {cfg.persons.filter((p) => (personal ? p.kind === "founder" : true)).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        </Field>
      )}
      {f.kind === "cash_drawer" && (
        <Field label="Quán">
          <Select value={f.branchId} onChange={(e) => set("branchId", e.target.value)}>
            <option value="">Chọn quán</option>
            {cfg.branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
      )}
      {cashLike && (
        <>
          <Field label="Tiền tố phiếu thu"><TextInput value={f.voucherPrefixIn} onChange={(e) => set("voucherPrefixIn", e.target.value)} placeholder="PT" maxLength={5} /></Field>
          <Field label="Tiền tố phiếu chi"><TextInput value={f.voucherPrefixOut} onChange={(e) => set("voucherPrefixOut", e.target.value)} placeholder="PC" maxLength={5} /></Field>
        </>
      )}
      {bankLike && (
        <>
          <Field label="Ngân hàng"><TextInput value={f.bankName} onChange={(e) => set("bankName", e.target.value)} /></Field>
          <Field label="Số tài khoản"><TextInput value={f.bankAccountNo} onChange={(e) => set("bankAccountNo", e.target.value)} inputMode="numeric" /></Field>
        </>
      )}
      {!personal && (
        <>
          <Field label="Số dư đầu kỳ" hint="Số tiền đang có khi bắt đầu ghi sổ trên app.">
            <AmountInput value={f.openingBalance} onChange={(v) => set("openingBalance", v ?? 0)} />
          </Field>
          <Field label="Ngày số dư đầu kỳ"><TextInput type="date" value={f.openingDate} onChange={(e) => set("openingDate", e.target.value)} /></Field>
        </>
      )}
      {(cashLike || f.kind === "advance") && (
        <Field label="Hạn mức" hint="Để trống: không giới hạn. Dùng để nhắc khi két, tạm ứng giữ quá nhiều.">
          <AmountInput value={f.balanceLimit} onChange={(v) => set("balanceLimit", v)} />
        </Field>
      )}
      <Field label="Ghi chú" className="sm:col-span-2"><TextArea value={f.note} onChange={(e) => set("note", e.target.value)} rows={2} /></Field>
      <Switch checked={f.active} onChange={(v) => set("active", v)} label="Đang dùng" description="Bật thì chọn được khi nhập khoản chi và ghi sổ." />
    </Editor>
  );
}

function BranchEditor({ row, persons, onClose }: { row: Branch | null; persons: Person[]; onClose: () => void }) {
  const [f, set] = useForm({ name: row?.name ?? "", address: row?.address ?? "", managerPersonId: row?.managerPersonId ?? "", active: row?.active ?? true });
  return (
    <Editor title={row ? `Sửa: ${row.name}` : "Thêm quán"} onClose={onClose} onSave={() => save("/config/branches", row?.id, f)}>
      <Field label="Tên"><TextInput value={f.name} onChange={(e) => set("name", e.target.value)} required /></Field>
      <Field label="Địa chỉ"><TextInput value={f.address} onChange={(e) => set("address", e.target.value)} /></Field>
      <Field label="Quản lý quán">
        <Select value={f.managerPersonId} onChange={(e) => set("managerPersonId", e.target.value)}>
          <option value="">Chưa có</option>
          {persons.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
      </Field>
      {!row?.isGeneral && <Switch checked={f.active} onChange={(v) => set("active", v)} label="Đang hoạt động" />}
    </Editor>
  );
}

function PersonEditor({ row, canFounder, onClose }: { row: Person | null; canFounder: boolean; onClose: () => void }) {
  const [f, set] = useForm({ name: row?.name ?? "", kind: row?.kind ?? "employee", phone: row?.phone ?? "", note: row?.note ?? "", active: row?.active ?? true });
  return (
    <Editor title={row ? `Sửa: ${row.name}` : "Thêm người"} onClose={onClose} onSave={() => save("/config/persons", row?.id, f)}>
      <Field label="Họ tên"><TextInput value={f.name} onChange={(e) => set("name", e.target.value)} required /></Field>
      <Field label="Vai trò">
        <Select value={f.kind} onChange={(e) => set("kind", e.target.value as Person["kind"])}>
          {Object.entries(PERSON_KIND)
            .filter(([v]) => canFounder || v !== "founder" || row?.kind === "founder")
            .map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
        </Select>
      </Field>
      <Field label="Điện thoại"><TextInput value={f.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" /></Field>
      <Field label="Ghi chú"><TextInput value={f.note} onChange={(e) => set("note", e.target.value)} /></Field>
      <Switch checked={f.active} onChange={(v) => set("active", v)} label="Đang làm việc" description="Tắt thì không còn trong danh sách chọn người mua." />
    </Editor>
  );
}

type AppUserRow = { id: string; email: string; name: string; role: Role; personId: string | null; branchIds: string[]; active: boolean };

function UserEditor({ row, cfg, onClose }: { row: AppUserRow | null; cfg: AppConfig; onClose: () => void }) {
  const [f, set] = useForm({
    email: row?.email ?? "",
    name: row?.name ?? "",
    role: row?.role ?? ("accountant" as Role),
    personId: row?.personId ?? "",
    branchIds: row?.branchIds ?? [],
    active: row?.active ?? true,
  });
  return (
    <Editor title={row ? `Sửa: ${row.name}` : "Thêm người dùng"} onClose={onClose} onSave={() => save("/config/users", row?.id, f)}>
      <Field label="Email đăng nhập" hint="Phải trùng email trong danh sách cho phép của Cloudflare Access.">
        <TextInput type="email" value={f.email} onChange={(e) => set("email", e.target.value)} required />
      </Field>
      <Field label="Tên hiển thị"><TextInput value={f.name} onChange={(e) => set("name", e.target.value)} required /></Field>
      <Field label="Vai trò">
        <Select value={f.role} onChange={(e) => set("role", e.target.value as Role)}>
          {Object.entries(ROLE_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
      </Field>
      <Field label="Là người nào trong danh bạ" hint="Để biết “tiền cá nhân của tôi” khi nhập khoản chi.">
        <Select value={f.personId} onChange={(e) => set("personId", e.target.value)}>
          <option value="">Không</option>
          {cfg.persons.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
      </Field>
      {f.role === "branch_manager" && (
        <Field label="Quán được xem" className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            {cfg.branches.map((b) => {
              const on = f.branchIds.includes(b.id);
              return (
                <button
                  type="button"
                  key={b.id}
                  aria-pressed={on}
                  onClick={() => set("branchIds", on ? f.branchIds.filter((x) => x !== b.id) : [...f.branchIds, b.id])}
                  className={cx("rounded-md border px-3 py-2 text-body-sm", on ? "border-pitch-black bg-pitch-black text-cloud" : "border-fog hover:border-graphite")}
                >
                  {b.name}
                </button>
              );
            })}
          </div>
        </Field>
      )}
      <Switch checked={f.active} onChange={(v) => set("active", v)} label="Được đăng nhập" />
    </Editor>
  );
}

function SettingsForm({ settings, onClose }: { settings: Record<string, unknown>; onClose: () => void }) {
  const str = (k: string) => (typeof settings[k] === "string" ? (settings[k] as string) : "");
  const [f, set] = useForm({
    company_name: str("company_name"),
    company_tax_code: str("company_tax_code"),
    incorporation_date: str("incorporation_date"),
    company_bank_open_date: str("company_bank_open_date"),
    fixed_asset_threshold: Number(settings.fixed_asset_threshold) || 30_000_000,
    cash_payment_threshold: Number(settings.cash_payment_threshold) || 5_000_000,
    pending_invoice_reminder_days: Number(settings.pending_invoice_reminder_days) || 7,
  });
  return (
    <Editor title="Sửa cài đặt" onClose={onClose} onSave={() => api("/config/settings", { method: "PUT", body: JSON.stringify(f) })}>
      <Field label={SETTING_LABEL.company_name!}><TextInput value={f.company_name} onChange={(e) => set("company_name", e.target.value)} /></Field>
      <Field label={SETTING_LABEL.company_tax_code!} hint="Dùng để kiểm tra MST bên mua trên hóa đơn."><TextInput value={f.company_tax_code} onChange={(e) => set("company_tax_code", e.target.value)} inputMode="numeric" /></Field>
      <Field label={SETTING_LABEL.incorporation_date!} hint="Để trống khi chưa thành lập (giai đoạn A)."><TextInput type="date" value={f.incorporation_date} onChange={(e) => set("incorporation_date", e.target.value)} /></Field>
      <Field label={SETTING_LABEL.company_bank_open_date!}><TextInput type="date" value={f.company_bank_open_date} onChange={(e) => set("company_bank_open_date", e.target.value)} /></Field>
      <Field label={SETTING_LABEL.fixed_asset_threshold!}><AmountInput value={f.fixed_asset_threshold} onChange={(v) => set("fixed_asset_threshold", v ?? 0)} /></Field>
      <Field label={SETTING_LABEL.cash_payment_threshold!} hint="Từ mức này phải chuyển khoản mới được khấu trừ VAT."><AmountInput value={f.cash_payment_threshold} onChange={(v) => set("cash_payment_threshold", v ?? 0)} /></Field>
      <Field label={SETTING_LABEL.pending_invoice_reminder_days!}>
        <TextInput type="number" min={1} max={365} value={f.pending_invoice_reminder_days} onChange={(e) => set("pending_invoice_reminder_days", Number(e.target.value))} />
      </Field>
    </Editor>
  );
}

// ------------------------------------------------------------------ Trang

type Editing =
  | { tab: "categories"; row: Category | null }
  | { tab: "accounts"; row: Account | null }
  | { tab: "sources"; row: MoneySource | null }
  | { tab: "branch"; row: Branch | null }
  | { tab: "person"; row: Person | null }
  | { tab: "users"; row: AppUserRow | null }
  | { tab: "settings" }
  | null;

export function Settings() {
  const canConfig = useCan("edit_config");
  const canAccounts = useCan("edit_accounts");
  const canBook = useCan("book_entries");
  const canPersons = canConfig || canBook;
  const canUsers = useCan("manage_users");
  const [tab, setTab] = useState<TabKey>("categories");
  const [editing, setEditing] = useState<Editing>(null);
  const { data, loading, error, reload } = useApi<AppConfig>("/config");
  const users = useApi<AppUserRow[]>(canUsers ? "/config/users" : "/me");
  const reloadShared = useReloadConfig();
  if (loading && !data) return <Loading />;
  if (error) return <ErrorText message={error} />;
  const c = data!;
  const accountName = (code: string | null) => c.accounts.find((a) => a.code === code)?.name ?? "";
  const close = () => {
    setEditing(null);
    reload();
    reloadShared();
    if (canUsers) users.reload();
  };
  const editable = (ok: boolean) => (ok ? "cursor-pointer hover:bg-limestone" : undefined);

  const tabs: { value: TabKey; label: string }[] = [
    { value: "categories", label: "Danh mục chi tiêu" },
    { value: "accounts", label: "Hệ thống tài khoản" },
    { value: "sources", label: "Nguồn tiền" },
    { value: "flows", label: "Phân loại thu chi" },
    { value: "branches", label: "Quán và người" },
    ...(canUsers ? [{ value: "users" as const, label: "Người dùng" }] : []),
    { value: "settings", label: "Cài đặt" },
  ];
  const addButton = (label: string, ok: boolean, next: Editing) =>
    ok && (
      <div className="mb-6">
        <Button variant="outline" onClick={() => setEditing(next)}>{label}</Button>
      </div>
    );

  return (
    <>
      <PageHeader
        title="Cấu hình"
        description="Dữ liệu khởi tạo theo Thông tư 133. Bấm vào một dòng để sửa. Không xóa được, chỉ tắt, để các khoản cũ vẫn hiển thị đúng."
      />
      <Tabs
        tabs={tabs}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setEditing(null);
        }}
      />

      {editing?.tab === "categories" && <CategoryEditor key={editing.row?.id ?? "new"} row={editing.row} accounts={c.accounts} onClose={close} />}
      {editing?.tab === "accounts" && <AccountEditor key={editing.row?.code ?? "new"} row={editing.row} onClose={close} />}
      {editing?.tab === "sources" && <SourceEditor key={editing.row?.id ?? "new"} row={editing.row} cfg={c} onClose={close} />}
      {editing?.tab === "branch" && <BranchEditor key={editing.row?.id ?? "new"} row={editing.row} persons={c.persons} onClose={close} />}
      {editing?.tab === "person" && <PersonEditor key={editing.row?.id ?? "new"} row={editing.row} canFounder={canConfig} onClose={close} />}
      {editing?.tab === "users" && <UserEditor key={editing.row?.id ?? "new"} row={editing.row} cfg={c} onClose={close} />}
      {editing?.tab === "settings" && <SettingsForm settings={c.settings} onClose={close} />}

      {tab === "categories" && (
        <>
          {addButton("Thêm danh mục", canAccounts, { tab: "categories", row: null })}
          <Table
            rows={c.categories}
            rowKey={(r) => r.id}
            onRowClick={canAccounts ? (r) => setEditing({ tab: "categories", row: r }) : undefined}
            rowClassName={() => editable(canAccounts)}
            columns={[
              { key: "group", header: "Nhóm", render: (r) => <span className="text-graphite">{r.groupName}</span> },
              { key: "name", header: "Danh mục", render: (r) => <span className="font-medium">{r.name}</span> },
              { key: "debit", header: "TK Nợ", render: (r) => <span className="num" title={accountName(r.defaultDebitAccount)}>{r.defaultDebitAccount}</span> },
              { key: "note", header: "Ghi chú hạch toán", render: (r) => <span className="text-graphite">{r.accountingNote}</span> },
              { key: "active", header: "", render: (r) => <ActiveTag active={r.active} /> },
            ]}
          />
        </>
      )}

      {tab === "accounts" && (
        <>
          {addButton("Thêm tài khoản", canAccounts, { tab: "accounts", row: null })}
          <Table
            rows={c.accounts}
            rowKey={(r) => r.code}
            onRowClick={canAccounts ? (r) => setEditing({ tab: "accounts", row: r }) : undefined}
            rowClassName={() => editable(canAccounts)}
            columns={[
              { key: "code", header: "Mã", render: (r) => <span className="num font-medium">{r.code}</span> },
              { key: "name", header: "Tên tài khoản", render: (r) => r.name },
              { key: "side", header: "Dùng cho", render: (r) => <span className="text-graphite">{ACCOUNT_SIDE_LABEL[r.side]}</span> },
              { key: "active", header: "", render: (r) => <ActiveTag active={r.active} /> },
            ]}
          />
        </>
      )}

      {tab === "sources" && (
        <>
          {addButton("Thêm nguồn tiền", canConfig, { tab: "sources", row: null })}
          <Table
            rows={c.moneySources}
            rowKey={(r) => r.id}
            onRowClick={canConfig ? (r) => setEditing({ tab: "sources", row: r }) : undefined}
            rowClassName={() => editable(canConfig)}
            columns={[
              { key: "name", header: "Nguồn tiền", render: (r) => <span className="font-medium">{r.name}</span> },
              { key: "kind", header: "Loại", render: (r) => MONEY_SOURCE_KIND_LABEL[r.kind] },
              { key: "owner", header: "Thuộc", render: (r) => (r.owner === "company" ? "Công ty" : <Tag tone="outline">Cá nhân</Tag>) },
              { key: "acc", header: "TK", render: (r) => <span className="num">{r.accountCode ?? "—"}</span> },
              { key: "opening", header: "Số dư đầu kỳ", align: "right", render: (r) => (r.owner === "company" ? formatVnd(r.openingBalance) : "") },
              { key: "active", header: "", render: (r) => <ActiveTag active={r.active} /> },
            ]}
          />
        </>
      )}

      {tab === "flows" && (
        <Table
          rows={c.flowTypes}
          rowKey={(r) => r.id}
          columns={[
            { key: "name", header: "Phân loại", render: (r) => <span className="font-medium">{r.name}</span> },
            { key: "cash", header: "TK đối ứng sổ quỹ", render: (r) => <span className="num">{r.isExpenseLink ? "Theo TK Nợ khoản chi" : (r.counterAccountCash ?? "—")}</span> },
            { key: "bank", header: "TK đối ứng sổ ngân hàng", render: (r) => <span className="num">{r.isExpenseLink ? "Theo TK Nợ khoản chi" : (r.counterAccountBank ?? "—")}</span> },
            { key: "note", header: "Ghi chú", render: (r) => <span className="text-graphite">{r.note}</span> },
          ]}
        />
      )}

      {tab === "branches" && (
        <div className="grid gap-16 md:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center justify-between gap-4">
              <h3 className="text-body font-medium">Quán</h3>
              {canConfig && <Button variant="ghost" onClick={() => setEditing({ tab: "branch", row: null })}>Thêm quán</Button>}
            </div>
            <Table
              rows={c.branches}
              rowKey={(r) => r.id}
              onRowClick={canConfig ? (r) => setEditing({ tab: "branch", row: r }) : undefined}
              rowClassName={() => editable(canConfig)}
              columns={[
                { key: "name", header: "Tên", render: (r) => r.name },
                { key: "active", header: "", render: (r) => <ActiveTag active={r.active} /> },
              ]}
            />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between gap-4">
              <h3 className="text-body font-medium">Người mua / người nhận tiền</h3>
              {canPersons && <Button variant="ghost" onClick={() => setEditing({ tab: "person", row: null })}>Thêm người</Button>}
            </div>
            <Table
              rows={c.persons}
              rowKey={(r) => r.id}
              onRowClick={canPersons ? (r) => (r.kind !== "founder" || canConfig) && setEditing({ tab: "person", row: r }) : undefined}
              rowClassName={(r) => editable(canPersons && (r.kind !== "founder" || canConfig))}
              columns={[
                { key: "name", header: "Tên", render: (r) => r.name },
                { key: "kind", header: "Vai trò", render: (r) => <span className="text-graphite">{PERSON_KIND[r.kind]}</span> },
                { key: "active", header: "", render: (r) => <ActiveTag active={r.active} /> },
              ]}
            />
          </div>
        </div>
      )}

      {tab === "users" && canUsers && (
        <>
          {addButton("Thêm người dùng", true, { tab: "users", row: null })}
          {users.loading && !users.data ? (
            <Loading />
          ) : users.error ? (
            <ErrorText message={users.error} />
          ) : (
            <Table
              rows={Array.isArray(users.data) ? users.data : []}
              rowKey={(r) => r.id}
              onRowClick={(r) => setEditing({ tab: "users", row: r })}
              rowClassName={() => editable(true)}
              columns={[
                { key: "name", header: "Tên", render: (r) => <span className="font-medium">{r.name}</span> },
                { key: "email", header: "Email", render: (r) => r.email },
                { key: "role", header: "Vai trò", render: (r) => <span className="text-graphite">{ROLE_LABEL[r.role]}</span> },
                { key: "active", header: "", render: (r) => (r.active ? null : <Tag tone="muted">Không đăng nhập</Tag>) },
              ]}
            />
          )}
          <p className="mt-4 text-caption text-graphite">
            Người mới cần được thêm ở cả hai nơi: tại đây và trong danh sách email của ứng dụng Cloudflare Access.
          </p>
        </>
      )}

      {tab === "settings" && (
        <>
          {addButton("Sửa cài đặt", canConfig, { tab: "settings" })}
          <Table
            rows={Object.entries(c.settings).filter(([k]) => SETTING_LABEL[k])}
            rowKey={([k]) => k}
            columns={[
              { key: "k", header: "Cài đặt", render: ([k]) => SETTING_LABEL[k] ?? k },
              { key: "v", header: "Giá trị", render: ([k, v]) => <span className="num">{settingValue(k, v)}</span> },
            ]}
          />
        </>
      )}
    </>
  );
}
