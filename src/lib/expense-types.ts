import type { Issue } from "../../shared/calc.ts";
import type { Expense } from "./types.ts";

export type ExpenseRow = Expense & { docCount: number };

export interface ExpenseTotals {
  count: number;
  gross: number;
  paid: number;
  ordered: number;
  planned: number;
  offBook: number;
}

export interface DocumentRow {
  id: string;
  fileName: string;
  mime: string;
  size: number;
  docType: keyof typeof import("../../shared/labels.ts").DOC_TYPE_LABEL;
  source: "upload" | "email";
  visibility: "company" | "founder_only";
  processed: boolean;
  parsed: ParsedInvoice | null;
  createdAt: number;
  createdBy: string | null;
}

export interface ParsedInvoice {
  symbol: string | null;
  number: string | null;
  date: string | null;
  seller: { name: string | null; taxCode: string | null };
  buyer: { name: string | null; taxCode: string | null };
  items: { name: string; unit: string | null; quantity: number | null; unitPrice: number | null; amount: number | null; vatRate: number | null }[];
  totalBeforeTax: number | null;
  totalVat: number | null;
  totalPayment: number | null;
  vatRates: number[];
}

export interface ExpenseDetail {
  expense: Expense;
  items: { id: string; name: string; unit: string | null; quantity: number | null; unitPrice: number | null; amount: number | null }[];
  documents: DocumentRow[];
  comments: { id: string; body: string; createdBy: string | null; createdAt: number }[];
  history: { action: string; userId: string | null; at: number }[];
  issues: Issue[];
  invoiceChecks: { code: string; level: "warn" | "error"; message: string; documentId: string }[];
}
