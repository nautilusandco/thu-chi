/** Định dạng hiển thị theo chuẩn Việt Nam. */

const vnd = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

/** 1234567 → "1.234.567 đ". */
export function formatVnd(amount: number | null | undefined, opts: { unit?: boolean } = {}): string {
  if (amount === null || amount === undefined) return "";
  const s = vnd.format(Math.round(amount));
  return opts.unit === false ? s : `${s} đ`;
}

/** "2026-12-05" → "05/12/2026". */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Ngày hôm nay theo giờ Việt Nam, dạng "YYYY-MM-DD". */
export function todayVn(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(now);
}
