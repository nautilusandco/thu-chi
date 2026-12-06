/**
 * Thành phần giao diện theo design Chronicle (docs/DESIGN.md):
 * đơn sắc, nút đen bo 4px, thẻ bo 8px viền #e2e2e2, tab gạch chân, chữ trái.
 */
import type { ButtonHTMLAttributes, ReactNode } from "react";

const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");

type ButtonVariant = "primary" | "ghost" | "outline";

export function Button({
  variant = "primary",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      {...rest}
      className={cx(
        "inline-flex items-center justify-center gap-2 text-body-sm font-medium transition-colors duration-200 ease-out disabled:cursor-not-allowed",
        variant === "primary" &&
          "rounded-md bg-midnight px-6 py-2.5 text-cloud hover:bg-obsidian disabled:bg-silver",
        variant === "outline" &&
          "rounded-md border border-graphite px-4 py-2.5 text-pitch-black hover:border-pitch-black disabled:border-ash disabled:text-ash",
        variant === "ghost" &&
          "border-b border-midnight/55 py-2.5 font-normal text-midnight/55 hover:border-pitch-black hover:text-pitch-black",
        className,
      )}
    />
  );
}

export function Card({
  children,
  className,
  elevated,
}: {
  children: ReactNode;
  className?: string;
  /** Thẻ trắng nằm trên nền xám: dùng bóng duy nhất của hệ thống. */
  elevated?: boolean;
}) {
  return (
    <div
      className={cx(
        "rounded-lg bg-cloud",
        elevated ? "shadow-lg" : "border border-fog",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 pb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <h1 className="text-heading-sm font-medium">{title}</h1>
        {description && <p className="mt-3 text-body text-graphite">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-4">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4">
      <h2 className="text-subheading font-medium">{children}</h2>
      {hint && <span className="text-caption text-graphite">{hint}</span>}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="tablist" className="no-scrollbar -mx-1 mb-6 flex gap-6 overflow-x-auto overflow-y-hidden border-b border-fog px-1">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={cx(
            "-mb-px shrink-0 border-b py-2.5 text-body-sm transition-colors duration-200",
            t.value === value
              ? "border-pitch-black text-pitch-black"
              : "border-transparent text-midnight/55 hover:border-silver hover:text-pitch-black",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Tag({ children, tone = "outline" }: { children: ReactNode; tone?: "outline" | "solid" | "muted" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-caption",
        tone === "outline" && "border border-fog text-charcoal",
        tone === "solid" && "bg-pitch-black text-cloud",
        tone === "muted" && "bg-limestone text-graphite",
      )}
    >
      {children}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-caption text-graphite">{label}</span>
      <span className="num text-subheading font-medium">{value}</span>
      {hint && <span className="text-caption text-graphite">{hint}</span>}
    </div>
  );
}

export type Column<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  align?: "left" | "right";
  className?: string;
};

export function Table<T>({
  columns,
  rows,
  rowKey,
  empty = "Chưa có dữ liệu.",
  rowClassName,
  onRowClick,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: string;
  rowClassName?: (row: T) => string | undefined;
  onRowClick?: (row: T) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-body-sm">
        <thead>
          <tr className="border-b border-fog">
            {columns.map((c) => (
              <th
                key={c.key}
                className={cx(
                  "whitespace-nowrap px-3 py-2.5 text-caption font-normal text-graphite first:pl-0 last:pr-0",
                  c.align === "right" ? "text-right" : "text-left",
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="py-8 text-graphite">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={cx("border-b border-fog align-top", onRowClick && "cursor-pointer", rowClassName?.(r))}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cx(
                      "px-3 py-3 first:pl-0 last:pr-0",
                      c.align === "right" && "num whitespace-nowrap text-right",
                      c.className,
                    )}
                  >
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-fog bg-limestone px-5 py-4 text-body-sm text-charcoal">{children}</div>;
}

export function Loading() {
  return <p className="py-8 text-graphite">Đang tải…</p>;
}

export function ErrorText({ message }: { message: string }) {
  return (
    <p role="alert" className="py-8 text-pitch-black">
      <span className="font-medium">Không tải được dữ liệu.</span> {message}
    </p>
  );
}

export { cx };
