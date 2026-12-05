import type { AppDb } from "../db/client.ts";
import { setting } from "../db/schema.ts";

export interface AppSettings {
  companyTaxCode: string | null;
  incorporationDate: string | null;
  fixedAssetThreshold: number;
  cashPaymentThreshold: number;
}

export async function loadSettings(db: AppDb): Promise<AppSettings> {
  const rows = await db.select().from(setting);
  const m = new Map(rows.map((r) => [r.key, r.value as unknown]));
  const s = (k: string) => {
    const v = m.get(k);
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  const n = (k: string, d: number) => {
    const v = Number(m.get(k));
    return Number.isFinite(v) && v > 0 ? v : d;
  };
  return {
    companyTaxCode: s("company_tax_code"),
    incorporationDate: s("incorporation_date"),
    fixedAssetThreshold: n("fixed_asset_threshold", 30_000_000),
    cashPaymentThreshold: n("cash_payment_threshold", 5_000_000),
  };
}
