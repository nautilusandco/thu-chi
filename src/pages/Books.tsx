/** Sổ tiền: mỗi nguồn tiền một sổ, số dư hiện tại; bấm vào để xem sổ chi tiết. */
import { useState } from "react";
import { Link } from "react-router";
import { formatDate, formatVnd } from "../../shared/format.ts";
import { MONEY_SOURCE_KIND_LABEL } from "../../shared/labels.ts";
import { isOffBookFund, isPersonal, type LedgerSummary } from "../lib/ledger-types.ts";
import { useCan } from "../lib/session.tsx";
import { useApi } from "../lib/useApi.ts";
import { Button, Card, ErrorText, Loading, PageHeader, SectionTitle, Tag } from "../ui/index.tsx";
import { Balance, TransferForm } from "./Ledger.tsx";

function SourceCard({ l, elevated }: { l: LedgerSummary; elevated?: boolean }) {
  const s = l.source;
  const personal = isPersonal(s);
  return (
    <Link to={`/so-tien/${s.id}`} className="block">
      <Card elevated={elevated} className={s.active ? "h-full p-6 transition-colors hover:border-silver" : "h-full p-6 opacity-60"}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-body font-medium">{s.name}</p>
            <p className="mt-1 text-caption text-graphite">
              {[MONEY_SOURCE_KIND_LABEL[s.kind] !== s.name && MONEY_SOURCE_KIND_LABEL[s.kind], s.accountCode && `TK ${s.accountCode}`].filter(Boolean).join(" · ") || "Tiền chung của người sáng lập"}
            </p>
          </div>
          {!s.active && <Tag tone="muted">Đang tắt</Tag>}
        </div>
        <div className="mt-8 flex items-end justify-between gap-4">
          <span className="text-caption text-graphite">{personal ? "Đã bỏ ra" : "Số dư"}</span>
          {personal ? (
            <span className="num text-subheading font-medium">{formatVnd(l.totalOut - l.totalIn)}</span>
          ) : (
            <Balance value={l.balance} className="text-subheading font-medium" />
          )}
        </div>
        {!personal && l.balance < 0 && (
          <p className="mt-3 text-caption font-medium text-negative">Đang âm: cần nạp thêm {formatVnd(-l.balance)}</p>
        )}
        <p className="mt-3 text-caption text-graphite">
          {l.count ? `${l.count} dòng · gần nhất ${formatDate(l.lastDate)}` : "Chưa có dòng nào"}
        </p>
      </Card>
    </Link>
  );
}

export function Books() {
  const { data, loading, error, reload } = useApi<LedgerSummary[]>("/ledgers");
  const canEdit = useCan("edit_cash_books");
  const [transfer, setTransfer] = useState(false);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorText message={error} />;
  const company = data!.filter((l) => l.source.owner === "company");
  // Sổ quản trị: quỹ ngoài sổ trước, rồi tiền cá nhân.
  const shown = (l: LedgerSummary) => l.source.active || l.count > 0;
  const personal = [...data!.filter((l) => isOffBookFund(l.source)), ...data!.filter((l) => isPersonal(l.source))].filter(shown);
  const anyActive = data!.filter((l) => l.source.active).length >= 2;

  return (
    <>
      <PageHeader
        title="Sổ tiền"
        description="Mỗi nguồn tiền có một sổ riêng: thu, chi, tồn theo từng dòng. Khoản chi đã thanh toán tự vào sổ của nguồn tiền đã trả."
        actions={canEdit && anyActive && <Button variant="outline" onClick={() => setTransfer(true)}>Chuyển tiền</Button>}
      />
      {transfer && (
        <TransferForm
          ledgers={data!}
          onDone={() => {
            setTransfer(false);
            reload();
          }}
          onCancel={() => setTransfer(false)}
        />
      )}
      <section>
        <SectionTitle hint="Sổ công ty">Nguồn tiền của công ty</SectionTitle>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {company.map((l) => (
            <SourceCard key={l.source.id} l={l} />
          ))}
        </div>
      </section>
      {personal.length > 0 && (
        <section className="-mx-6 mt-16 bg-limestone px-6 py-12 sm:rounded-lg">
          <SectionTitle hint="Chỉ người sáng lập thấy">Ngoài sổ công ty (sổ quản trị)</SectionTitle>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {personal.map((l) => (
              <SourceCard key={l.source.id} l={l} elevated />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
