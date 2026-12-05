export class AppError extends Error {
  constructor(
    public status: 400 | 404 | 409 | 413 | 415,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = "Không tìm thấy.") => new AppError(404, what);
export const badRequest = (msg: string, details?: unknown) => new AppError(400, msg, details);
export const conflict = (msg: string) => new AppError(409, msg);

/** Lỗi zod → 400 với thông báo đầu tiên (tiếng Việt); danh sách trường lỗi nằm trong `fields`. */
export function invalidInput(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  return badRequest(error.issues[0]?.message ?? "Dữ liệu không hợp lệ.", {
    fields: error.issues.map((i) => ({ field: i.path.map(String).join("."), message: i.message })),
  });
}
