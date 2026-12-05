import { formatVnd } from "../../shared/format.ts";
import { MONEY_SOURCE_KIND_LABEL } from "../../shared/labels.ts";
import { useCan } from "../lib/session.tsx";
import type { AppConfig, MoneySource } from "../lib/types.ts";
import { useApi } from "../lib/useApi.ts";
import { Card, ErrorText, Loading, PageHeader, SectionTitle, Tag } from "../ui/index.tsx";

function SourceCard({ m, elevated }: { m: MoneySource; elevated?: boolean }) {
  return (
    <Card elevated={elevated} className={m.active ? "p-6" : "p-6 opacity-60"}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-body font-medium">{m.name}</p>
          <p className="mt-1 text-caption text-graphite">
            {MONEY_SOURCE_KIND_LABEL[m.kind]}
            {m.accountCode && ` · TK ${m.accountCode}`}
          </p>
        </div>
        {!m.active && <Tag tone="muted">Đang tắt</Tag>}
      </div>
      <div className="mt-8 flex items-end justify-between">
        <span className="text-caption text-graphite">Số dư đầu kỳ</span>
        <span className="num text-subheading font-medium">{formatVnd(m.openingBalance)}</span>
      </div>
      {m.note && <p className="mt-4 text-caption text-graphite">{m.note}</p>}
    </Card>
  );
}

export function Books() {
  const { data, loading, error } = useApi<AppConfig>("/config");
  const seesPersonal = useCan("view_off_book");
  if (loading) return <Loading />;
  if (error) return <ErrorText message={error} />;
  const company = data!.moneySources.filter((m) => m.owner === "company");
  const personal = data!.moneySources.filter((m) => m.owner === "personal");

  return (
    <>
      <PageHeader
        title="Sổ tiền"
        description="Mỗi nguồn tiền có một sổ riêng với số dư chạy. Sổ chi tiết (thu, chi, tồn, chứng từ) có ở bước 1c."
      />
      <section>
        <SectionTitle hint="Sổ công ty">Nguồn tiền của công ty</SectionTitle>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {company.map((m) => (
            <SourceCard key={m.id} m={m} />
          ))}
        </div>
      </section>
      {seesPersonal && personal.length > 0 && (
        <section className="-mx-6 mt-16 bg-limestone px-6 py-12 sm:rounded-lg">
          <SectionTitle hint="Chỉ người sáng lập thấy">Tiền cá nhân (sổ quản trị)</SectionTitle>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {personal.map((m) => (
              <SourceCard key={m.id} m={m} elevated />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
