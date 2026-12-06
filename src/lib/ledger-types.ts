import type { MoneySource } from "./types.ts";

export type InvoiceStatus = "has" | "pending" | "substitute" | "none";

export interface LedgerSummary {
  source: MoneySource;
  totalIn: number;
  totalOut: number;
  balance: number;
  count: number;
  lastDate: string | null;
}

export interface LedgerRow {
  id: string;
  date: string;
  seq: number;
  voucherNo: string | null;
  description: string;
  flowTypeId: string | null;
  amountIn: number;
  amountOut: number;
  balance: number;
  counterpartyName: string | null;
  counterAccount: string | null;
  kind: "expense" | "transfer" | "manual";
  expenseId: string | null;
  transferGroupId: string | null;
  transferSourceId: string | null;
  invoiceStatus: InvoiceStatus | null;
  docCount: number;
  cancelled: boolean;
  booked: boolean;
  note: string | null;
  version: number;
}

export interface LedgerDetail {
  source: MoneySource;
  from: string | null;
  to: string | null;
  opening: number;
  totalIn: number;
  totalOut: number;
  closing: number;
  outNoInvoice: number;
  outPendingInvoice: number;
  rows: LedgerRow[];
}

/** Nguồn tiền cá nhân không theo dõi số dư thật; sổ hiển thị số tiền đã bỏ ra (chi − nhận lại). */
export const isPersonal = (s: Pick<MoneySource, "owner">) => s.owner === "personal";
/** Quỹ ngoài sổ: theo dõi số dư thật như quỹ tiền mặt, nhưng không thuộc sổ công ty. */
export const isOffBookFund = (s: Pick<MoneySource, "owner">) => s.owner === "off_book";
