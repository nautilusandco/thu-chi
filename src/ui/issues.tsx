import type { Issue } from "../../shared/calc.ts";
import { cx } from "./index.tsx";

const ORDER = { error: 0, warn: 1, info: 2 } as const;
const MARK = { error: "Lỗi", warn: "Cần xem", info: "Ghi chú" } as const;

/** Danh sách cảnh báo. Đơn sắc: mức độ thể hiện bằng nhãn và độ đậm, không bằng màu. */
export function IssueList({ issues, className }: { issues: Pick<Issue, "level" | "message">[]; className?: string }) {
  if (!issues.length) return null;
  const sorted = [...issues].sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  return (
    <ul className={cx("flex flex-col gap-2", className)}>
      {sorted.map((i, k) => (
        <li key={k} className="flex items-start gap-3 text-body-sm">
          <span
            className={cx(
              "mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-caption",
              i.level === "error" && "bg-pitch-black text-cloud",
              i.level === "warn" && "border border-pitch-black text-pitch-black",
              i.level === "info" && "bg-limestone text-graphite",
            )}
          >
            {MARK[i.level]}
          </span>
          <span className={i.level === "info" ? "text-graphite" : "text-pitch-black"}>{i.message}</span>
        </li>
      ))}
    </ul>
  );
}
