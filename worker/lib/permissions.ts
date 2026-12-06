/**
 * Phân quyền. Mọi kiểm tra đều ở phía server.
 *
 * Quy tắc cứng: dữ liệu ngoài sổ (expense.on_company_books = false), nguồn tiền cá nhân
 * và chứng từ founder_only chỉ người sáng lập thấy, kể cả trong tổng số và file xuất.
 * Mọi truy vấn đọc các bảng này PHẢI đi qua các hàm *Scope bên dưới.
 */
import { and, eq, inArray, isNull, ne, type SQL } from "drizzle-orm";
import { document, expense, moneySource } from "../db/schema.ts";

export type Role = "founder" | "accountant" | "branch_manager";

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  personId: string | null;
  branchIds: string[];
}

export const CAPABILITIES = [
  "view_off_book", // xem sổ quản trị, chi ngoài sổ, tiền cá nhân
  "set_off_book", // chọn Ghi sổ công ty = Không
  "view_management_overview", // M7
  "view_company_overview", // M8
  "submit_expense", // nhập hồ sơ chi
  "view_cash_books", // xem sổ quỹ, két, ngân hàng
  "edit_cash_books",
  "book_entries", // sửa TK, đánh dấu đã hạch toán
  "unlock_booked", // mở khóa khoản đã hạch toán
  "edit_config", // cấu hình chung, ngân sách, nguồn tiền
  "edit_accounts", // bảng tài khoản
  "manage_users",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

const MATRIX: Record<Role, ReadonlySet<Capability>> = {
  founder: new Set(CAPABILITIES),
  accountant: new Set<Capability>([
    "view_company_overview",
    "submit_expense",
    "view_cash_books",
    "edit_cash_books",
    "book_entries",
    "unlock_booked",
    "edit_accounts",
  ]),
  branch_manager: new Set<Capability>(["view_company_overview", "submit_expense"]),
};

export function can(user: CurrentUser, cap: Capability): boolean {
  return MATRIX[user.role].has(cap);
}

export function capabilitiesOf(user: CurrentUser): Capability[] {
  return CAPABILITIES.filter((c) => can(user, c));
}

export class ForbiddenError extends Error {
  constructor(message = "Bạn không có quyền thực hiện thao tác này.") {
    super(message);
  }
}

export function requireCap(user: CurrentUser, cap: Capability): void {
  if (!can(user, cap)) throw new ForbiddenError();
}

function all(...parts: (SQL | undefined)[]): SQL | undefined {
  const xs = parts.filter((p): p is SQL => p !== undefined);
  return xs.length ? and(...xs) : undefined;
}

/** Điều kiện WHERE cho bảng expense theo người dùng. Luôn loại bản ghi đã xóa mềm. */
export function expenseScope(user: CurrentUser): SQL | undefined {
  return all(
    isNull(expense.deletedAt),
    can(user, "view_off_book") ? undefined : eq(expense.onCompanyBooks, true),
    user.role === "branch_manager" ? branchFilter(user.branchIds) : undefined,
  );
}

function branchFilter(ids: string[]): SQL {
  // Không có quán nào được gán thì không thấy gì.
  return ids.length ? inArray(expense.branchId, ids) : eq(expense.id, "__none__");
}

/**
 * Nguồn tiền dùng để chọn và tham chiếu trong khoản chi: mọi nguồn chưa xóa.
 * Kế toán cần chọn được "TK cá nhân – X" khi nhập khoản người sáng lập trả hộ (ghi sổ, TK Có 3388).
 * Số dư, số tài khoản và sổ chi tiết của nguồn cá nhân vẫn ẩn (xem moneySourceLedgerScope, redactMoneySource).
 */
export function moneySourceRefScope(user: CurrentUser): SQL | undefined {
  return all(
    isNull(moneySource.deletedAt),
    // Quỹ ngoài sổ không bao giờ dùng cho khoản ghi sổ: ẩn hẳn, kể cả tên.
    can(user, "view_off_book") ? undefined : ne(moneySource.owner, "off_book"),
  );
}

/** Sổ và số dư của nguồn tiền: người không xem được ngoài sổ chỉ thấy nguồn của công ty. */
export function moneySourceLedgerScope(user: CurrentUser): SQL | undefined {
  return all(
    isNull(moneySource.deletedAt),
    can(user, "view_off_book") ? undefined : eq(moneySource.owner, "company"),
  );
}

export function documentScope(user: CurrentUser): SQL | undefined {
  return all(
    isNull(document.deletedAt),
    can(user, "view_off_book") ? undefined : eq(document.visibility, "company"),
  );
}

/** Ẩn thông tin nhạy cảm của nguồn tiền cá nhân / ngoài sổ với người không được xem sổ quản trị. */
export function redactMoneySource<T extends { owner: string; openingBalance: number; balanceLimit: number | null; bankAccountNo: string | null; note: string | null }>(
  user: CurrentUser,
  m: T,
): T {
  if (can(user, "view_off_book") || m.owner === "company") return m;
  return { ...m, openingBalance: 0, balanceLimit: null, bankAccountNo: null, note: null };
}
