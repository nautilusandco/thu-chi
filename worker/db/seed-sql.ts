/**
 * Sinh câu lệnh SQL khởi tạo từ seed-data. Dùng INSERT OR IGNORE nên chạy lại
 * không ghi đè dữ liệu người dùng đã sửa.
 */
import {
  accounts,
  branches,
  categories,
  devUsers,
  prodUsers,
  flowTypes,
  moneySources,
  persons,
  settings,
} from "./seed-data.ts";

type Value = string | number | boolean | null | undefined;

export function sqlValue(v: Value): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error(`Số không hợp lệ: ${v}`);
    return String(v);
  }
  return `'${v.replace(/'/g, "''")}'`;
}

function insert(table: string, row: Record<string, Value>): string {
  const cols = Object.keys(row);
  return `INSERT OR IGNORE INTO ${table} (${cols.join(", ")}) VALUES (${cols
    .map((c) => sqlValue(row[c]))
    .join(", ")});`;
}

/** users: "dev" = người dùng giả (máy, test); "prod" = người dùng thật; "none" = không thêm. */
export function buildSeedStatements(opts: { users: "dev" | "prod" | "none" }): string[] {
  const out: string[] = [];
  accounts.forEach((a, i) =>
    out.push(insert("account", { code: a.code, name: a.name, side: a.side, sort_order: i, created_by: "seed" })),
  );
  categories.forEach((c, i) =>
    out.push(
      insert("category", {
        id: c.id,
        name: c.name,
        group_name: c.group,
        default_debit_account: c.debit,
        accounting_note: c.note,
        fixed_asset_eligible: c.fixedAssetEligible ?? false,
        sort_order: i,
        created_by: "seed",
      }),
    ),
  );
  flowTypes.forEach((f, i) =>
    out.push(
      insert("flow_type", {
        id: f.id,
        system_key: f.key,
        name: f.name,
        direction: f.direction,
        counter_account_cash: f.cash,
        counter_account_bank: f.bank,
        is_expense_link: f.isExpenseLink ?? false,
        note: f.note ?? null,
        sort_order: i,
        created_by: "seed",
      }),
    ),
  );
  persons.forEach((p) => out.push(insert("person", { id: p.id, name: p.name, kind: p.kind, created_by: "seed" })));
  branches.forEach((b) =>
    out.push(
      insert("branch", { id: b.id, name: b.name, is_general: b.isGeneral, sort_order: b.sortOrder, created_by: "seed" }),
    ),
  );
  moneySources.forEach((m) =>
    out.push(
      insert("money_source", {
        id: m.id,
        name: m.name,
        kind: m.kind,
        owner: m.owner,
        account_code: m.accountCode,
        voucher_prefix_in: m.prefixIn ?? null,
        voucher_prefix_out: m.prefixOut ?? null,
        person_id: m.personId ?? null,
        active: m.active,
        note: m.note ?? null,
        sort_order: m.sortOrder,
        created_by: "seed",
      }),
    ),
  );
  for (const [key, value] of Object.entries(settings)) {
    out.push(insert("setting", { key, value: JSON.stringify(value), updated_by: "seed" }));
  }
  const users = opts.users === "dev" ? devUsers : opts.users === "prod" ? prodUsers : [];
  users.forEach((u) =>
    out.push(
      insert("app_user", {
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        person_id: u.personId,
        created_by: "seed",
      }),
    ),
  );
  return out;
}
