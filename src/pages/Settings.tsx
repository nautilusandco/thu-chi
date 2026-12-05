import { useState } from "react";
import { formatDate, formatVnd } from "../../shared/format.ts";
import { ACCOUNT_SIDE_LABEL, MONEY_SOURCE_KIND_LABEL, SETTING_LABEL } from "../../shared/labels.ts";
import type { AppConfig } from "../lib/types.ts";
import { useApi } from "../lib/useApi.ts";
import { ErrorText, Loading, PageHeader, Table, Tabs, Tag } from "../ui/index.tsx";

type TabKey = "categories" | "accounts" | "sources" | "flows" | "branches" | "settings";

const TABS: { value: TabKey; label: string }[] = [
  { value: "categories", label: "Danh mục chi tiêu" },
  { value: "accounts", label: "Hệ thống tài khoản" },
  { value: "sources", label: "Nguồn tiền" },
  { value: "flows", label: "Phân loại thu chi" },
  { value: "branches", label: "Quán và người" },
  { value: "settings", label: "Cài đặt" },
];

const ActiveTag = ({ active }: { active: boolean }) => (active ? null : <Tag tone="muted">Tắt</Tag>);

function settingValue(key: string, v: unknown): string {
  if (v === null || v === "" || v === undefined) return "Chưa có";
  if (key.endsWith("_threshold")) return formatVnd(Number(v));
  if (key.endsWith("_date")) return formatDate(String(v));
  if (key === "vat_rates" && Array.isArray(v)) return v.map((x) => `${x}%`).join(", ") + ", không hóa đơn";
  return String(v);
}

export function Settings() {
  const [tab, setTab] = useState<TabKey>("categories");
  const { data, loading, error } = useApi<AppConfig>("/config");
  if (loading) return <Loading />;
  if (error) return <ErrorText message={error} />;
  const c = data!;
  const accountName = (code: string | null) => c.accounts.find((a) => a.code === code)?.name ?? "";

  return (
    <>
      <PageHeader
        title="Cấu hình"
        description="Dữ liệu khởi tạo theo Thông tư 133. Kế toán nên xác nhận lại trước khi dùng thật. Chức năng sửa có ở bước 1d."
      />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === "categories" && (
        <Table
          rows={c.categories}
          rowKey={(r) => r.id}
          columns={[
            { key: "group", header: "Nhóm", render: (r) => <span className="text-graphite">{r.groupName}</span> },
            { key: "name", header: "Danh mục", render: (r) => <span className="font-medium">{r.name}</span> },
            {
              key: "debit",
              header: "TK Nợ",
              render: (r) => (
                <span className="num" title={accountName(r.defaultDebitAccount)}>
                  {r.defaultDebitAccount}
                </span>
              ),
            },
            { key: "note", header: "Ghi chú hạch toán", render: (r) => <span className="text-graphite">{r.accountingNote}</span> },
            { key: "active", header: "", render: (r) => <ActiveTag active={r.active} /> },
          ]}
        />
      )}

      {tab === "accounts" && (
        <Table
          rows={c.accounts}
          rowKey={(r) => r.code}
          columns={[
            { key: "code", header: "Mã", render: (r) => <span className="num font-medium">{r.code}</span> },
            { key: "name", header: "Tên tài khoản", render: (r) => r.name },
            { key: "side", header: "Dùng cho", render: (r) => <span className="text-graphite">{ACCOUNT_SIDE_LABEL[r.side]}</span> },
            { key: "active", header: "", render: (r) => <ActiveTag active={r.active} /> },
          ]}
        />
      )}

      {tab === "sources" && (
        <Table
          rows={c.moneySources}
          rowKey={(r) => r.id}
          columns={[
            { key: "name", header: "Nguồn tiền", render: (r) => <span className="font-medium">{r.name}</span> },
            { key: "kind", header: "Loại", render: (r) => MONEY_SOURCE_KIND_LABEL[r.kind] },
            {
              key: "owner",
              header: "Thuộc",
              render: (r) => (r.owner === "company" ? "Công ty" : <Tag tone="outline">Cá nhân · ngoài sổ</Tag>),
            },
            { key: "acc", header: "TK", render: (r) => <span className="num">{r.accountCode ?? "—"}</span> },
            { key: "opening", header: "Số dư đầu kỳ", align: "right", render: (r) => formatVnd(r.openingBalance) },
            { key: "active", header: "", render: (r) => <ActiveTag active={r.active} /> },
          ]}
        />
      )}

      {tab === "flows" && (
        <Table
          rows={c.flowTypes}
          rowKey={(r) => r.id}
          columns={[
            { key: "name", header: "Phân loại", render: (r) => <span className="font-medium">{r.name}</span> },
            {
              key: "cash",
              header: "TK đối ứng sổ quỹ",
              render: (r) => <span className="num">{r.isExpenseLink ? "Theo TK Nợ khoản chi" : (r.counterAccountCash ?? "—")}</span>,
            },
            {
              key: "bank",
              header: "TK đối ứng sổ ngân hàng",
              render: (r) => <span className="num">{r.isExpenseLink ? "Theo TK Nợ khoản chi" : (r.counterAccountBank ?? "—")}</span>,
            },
            { key: "note", header: "Ghi chú", render: (r) => <span className="text-graphite">{r.note}</span> },
          ]}
        />
      )}

      {tab === "branches" && (
        <div className="grid gap-16 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-body font-medium">Quán</h3>
            <Table
              rows={c.branches}
              rowKey={(r) => r.id}
              columns={[
                { key: "name", header: "Tên", render: (r) => r.name },
                { key: "active", header: "", render: (r) => <ActiveTag active={r.active} /> },
              ]}
            />
          </div>
          <div>
            <h3 className="mb-2 text-body font-medium">Người mua / người nhận tiền</h3>
            <Table
              rows={c.persons}
              rowKey={(r) => r.id}
              columns={[
                { key: "name", header: "Tên", render: (r) => r.name },
                {
                  key: "kind",
                  header: "Vai trò",
                  render: (r) => (
                    <span className="text-graphite">
                      {{ founder: "Sáng lập", employee: "Nhân viên", other: "Khác" }[r.kind]}
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </div>
      )}

      {tab === "settings" && (
        <Table
          rows={Object.entries(c.settings)}
          rowKey={([k]) => k}
          columns={[
            { key: "k", header: "Cài đặt", render: ([k]) => SETTING_LABEL[k] ?? k },
            { key: "v", header: "Giá trị", render: ([k, v]) => <span className="num">{settingValue(k, v)}</span> },
          ]}
        />
      )}
    </>
  );
}
