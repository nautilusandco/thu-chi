import { formatDate, formatVnd } from "../../shared/format.ts";
import { useCan, useMe } from "../lib/session.tsx";
import type { AppConfig, Expense } from "../lib/types.ts";
import { useApi } from "../lib/useApi.ts";
import { Card, ErrorText, Loading, Notice, PageHeader, SectionTitle, Stat } from "../ui/index.tsx";

export function Overview() {
  const me = useMe();
  const seesAll = useCan("view_off_book");
  const cfg = useApi<AppConfig>("/config");
  const exp = useApi<{ items: Expense[]; totals: { count: number; gross: number } }>("/expenses");

  if (cfg.loading || exp.loading) return <Loading />;
  if (cfg.error || exp.error) return <ErrorText message={cfg.error ?? exp.error ?? ""} />;
  const settings = cfg.data!.settings;
  const incorporated = Boolean(settings.incorporation_date);
  const activeSources = cfg.data!.moneySources.filter((m) => m.active);

  return (
    <>
      <PageHeader
        title={seesAll ? "Tổng quan quản trị" : "Tổng quan công ty"}
        description={
          seesAll
            ? "Mọi khoản đã chi, gồm cả tiền cá nhân và chi ngoài sổ. Chỉ người sáng lập xem được trang này."
            : "Chỉ các khoản ghi sổ công ty, khớp với sổ kế toán."
        }
      />

      {!incorporated && (
        <div className="mb-12">
          <Notice>
            <span className="font-medium">Giai đoạn A: chưa có pháp nhân.</span> Khoản chi mặc định trả bằng tiền cá nhân
            và ghi vào sổ quản trị. Khi công ty thành lập và mở tài khoản, cập nhật ngày ở Cấu hình → Cài đặt và bật các
            nguồn tiền của công ty.
          </Notice>
        </div>
      )}

      <Card className="grid grid-cols-2 gap-8 p-6 md:grid-cols-4">
        <Stat label="Số khoản chi" value={exp.data!.totals.count} />
        <Stat label="Tổng đã ghi" value={formatVnd(exp.data!.totals.gross)} />
        <Stat label="Nguồn tiền đang dùng" value={activeSources.length} />
        <Stat
          label="Ngày thành lập"
          value={incorporated ? formatDate(String(settings.incorporation_date)) : "Chưa có"}
        />
      </Card>

      <section className="mt-16">
        <SectionTitle hint={`Xin chào, ${me.user.name}`}>Sắp có</SectionTitle>
        <ul className="grid gap-px overflow-hidden rounded-lg border border-fog bg-fog md:grid-cols-3">
          {[
            ["Bước 1b", "Nhập khoản chi trên điện thoại, chụp và nộp chứng từ, tự tính VAT và tài khoản."],
            ["Bước 1c", "Sổ cho từng nguồn tiền, số dư chạy, tự sinh phiếu chi, chuyển tiền giữa các nguồn."],
            ["Bước 1d", "Tổng quan theo danh mục và quán, tiền mỗi người sáng lập đã bỏ ra, chứng từ còn thiếu."],
          ].map(([step, text]) => (
            <li key={step} className="bg-cloud p-6">
              <span className="text-caption text-graphite">{step}</span>
              <p className="mt-2 text-body-sm">{text}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
