/** Ô nhập theo design Chronicle: viền #e2e2e2 1px, bo 4px, nhãn nhỏ màu xám phía trên. */
import { useEffect, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cx } from "./index.tsx";

const control =
  "w-full rounded-md border border-fog bg-cloud px-3 py-2.5 text-body text-pitch-black placeholder:text-pewter transition-colors duration-200 hover:border-silver focus:border-pitch-black focus:outline-none disabled:bg-limestone disabled:text-graphite";

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx("flex flex-col gap-1.5", className)}>
      <span className="text-caption text-graphite">{label}</span>
      {children}
      {hint && <span className="text-caption text-graphite">{hint}</span>}
    </label>
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(control, props.className)} />;
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cx(control, "resize-y", props.className)} />;
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cx(
        control,
        "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%226%22><path d=%22M0 0l5 6 5-6z%22 fill=%22%236b6b6b%22/></svg>')] bg-[length:10px_6px] bg-[position:right_12px_center] bg-no-repeat pr-8",
        props.className,
      )}
    >
      {children}
    </select>
  );
}

const vnd = new Intl.NumberFormat("vi-VN");

/** Ô số tiền: hiển thị 1.234.567 khi gõ, trả về số nguyên đồng. */
export function AmountInput({
  value,
  onChange,
  large,
  ...rest
}: { value: number | null; onChange: (v: number | null) => void; large?: boolean } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>) {
  const [text, setText] = useState(value ? vnd.format(value) : "");
  useEffect(() => {
    const parsed = Number(text.replace(/\D/g, "")) || null;
    if (parsed !== value) setText(value ? vnd.format(value) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className="relative">
      <input
        {...rest}
        inputMode="numeric"
        autoComplete="off"
        value={text}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 13);
          const n = digits ? Number(digits) : null;
          setText(n ? vnd.format(n) : "");
          onChange(n);
        }}
        className={cx(control, "num pr-8", large && "py-3 text-heading-sm font-medium", rest.className)}
      />
      <span className={cx("pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-graphite", large ? "text-subheading" : "text-body")}>
        đ
      </span>
    </div>
  );
}

/** Nhóm lựa chọn dạng nút (thay cho select khi ít lựa chọn): chọn = nền đen. */
export function Choice<T extends string | number | null>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            type="button"
            key={String(o.value)}
            disabled={disabled}
            title={o.hint}
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cx(
              "rounded-md border px-3 py-2 text-body-sm transition-colors duration-200 disabled:opacity-50",
              active ? "border-pitch-black bg-pitch-black text-cloud" : "border-fog text-charcoal hover:border-graphite",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cx("flex cursor-pointer items-start gap-3", disabled && "cursor-not-allowed opacity-60")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          "mt-0.5 h-5 w-9 shrink-0 rounded-full border transition-colors duration-200",
          checked ? "border-pitch-black bg-pitch-black" : "border-silver bg-fog",
        )}
      >
        <span
          className={cx(
            "block h-4 w-4 rounded-full bg-cloud transition-transform duration-200",
            checked ? "translate-x-4" : "translate-x-0",
          )}
        />
      </button>
      <span>
        <span className="block text-body-sm font-medium">{label}</span>
        {description && <span className="mt-0.5 block text-caption text-graphite">{description}</span>}
      </span>
    </label>
  );
}
