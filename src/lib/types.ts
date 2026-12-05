import type * as s from "../../worker/db/schema.ts";

export type Account = typeof s.account.$inferSelect;
export type Category = typeof s.category.$inferSelect;
export type Branch = typeof s.branch.$inferSelect;
export type FlowType = typeof s.flowType.$inferSelect;
export type MoneySource = typeof s.moneySource.$inferSelect;
export type Person = typeof s.person.$inferSelect;
export type Expense = typeof s.expense.$inferSelect;

export type Role = "founder" | "accountant" | "branch_manager";

export interface Me {
  user: { id: string; email: string; name: string; role: Role; personId: string | null };
  capabilities: string[];
  devMode: boolean;
}

export interface AppConfig {
  accounts: Account[];
  categories: Category[];
  branches: Branch[];
  flowTypes: FlowType[];
  moneySources: MoneySource[];
  persons: Person[];
  settings: Record<string, unknown>;
  users: { id: string; name: string; role: Role }[];
}
