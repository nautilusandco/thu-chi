import "./lib/zod-locale.ts";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, type AppDb } from "./db/client.ts";
import { appUser } from "./db/schema.ts";
import type { Env } from "./env.ts";
import { DEV_COOKIE, isDev, loadUser, resolveEmail } from "./lib/auth.ts";
import { capabilitiesOf, ForbiddenError, type CurrentUser } from "./lib/permissions.ts";
import { AppError } from "./lib/errors.ts";
import { loadConfig } from "./repo/config.ts";
import {
  DOC_TYPES,
  deleteDocument,
  documentFile,
  findDuplicateInvoices,
  getVisibleDocument,
  linkDocument,
  listInbox,
  unlinkDocument,
  uploadDocument,
  type DocType,
} from "./repo/documents.ts";
import {
  addComment,
  deleteExpense,
  expenseAction,
  expenseTotals,
  getExpenseDetail,
  invoiceMatches,
  listExpenses,
  listQuerySchema,
  saveExpense,
} from "./repo/expenses.ts";
import {
  listUsers,
  saveAccount,
  saveBranch,
  saveCategory,
  saveMoneySource,
  savePerson,
  saveSettings,
  saveUser,
} from "./repo/admin.ts";
import { getOverview, getTodo, overviewQuerySchema } from "./repo/overview.ts";
import { createTransfer, getLedger, ledgerQuerySchema, listLedgers, removeEntry, saveManualEntry } from "./repo/ledger.ts";
import { searchSuppliers } from "./repo/suppliers.ts";
import type { ParsedInvoice } from "./lib/einvoice.ts";

type Vars = { db: AppDb; user: CurrentUser };
type AppEnv = { Bindings: Env; Variables: Vars };

/** Tạo app; tham số getDbFn cho phép test thay D1 bằng SQLite trên máy. */
export function createApp(getDbFn: (env: Env) => AppDb = (env) => getDb(env.DB)) {
  const app = new Hono<AppEnv>().basePath("/api");

  app.onError((err, c) => {
    if (err instanceof ForbiddenError) return c.json({ error: err.message }, 403);
    if (err instanceof AppError) {
      const extra = err.details && typeof err.details === "object" ? err.details : {};
      return c.json({ error: err.message, ...extra }, err.status);
    }
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "Lỗi hệ thống. Vui lòng thử lại." }, 500);
  });

  app.use("*", async (c, next) => {
    c.set("db", getDbFn(c.env));
    await next();
  });

  app.get("/health", (c) => c.json({ ok: true }));

  // ---- Đăng nhập giả (chỉ khi phát triển) -------------------------------------------
  const dev = new Hono<AppEnv>();
  dev.use("*", async (c, next) => {
    if (!isDev(c.env)) return c.json({ error: "Không tìm thấy." }, 404);
    await next();
  });
  dev.get("/users", async (c) => {
    const users = await c
      .get("db")
      .select({ id: appUser.id, email: appUser.email, name: appUser.name, role: appUser.role })
      .from(appUser)
      .where(and(eq(appUser.active, true), isNull(appUser.deletedAt)))
      .orderBy(asc(appUser.name));
    return c.json(users);
  });
  dev.post("/login", async (c) => {
    const body = await c.req.json<{ email?: string }>().catch(() => ({ email: undefined }));
    const user = body.email ? await loadUser(c.get("db"), body.email) : null;
    if (!user) return c.json({ error: "Không tìm thấy người dùng." }, 400);
    c.header("Set-Cookie", `${DEV_COOKIE}=${encodeURIComponent(user.email)}; Path=/; HttpOnly; SameSite=Lax`);
    return c.json({ ok: true });
  });
  dev.post("/logout", (c) => {
    c.header("Set-Cookie", `${DEV_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return c.json({ ok: true });
  });
  app.route("/dev", dev);

  // ---- Mọi route bên dưới cần đăng nhập ----------------------------------------------
  const authed = new Hono<AppEnv>();
  authed.use("*", async (c, next) => {
    let email: string | null;
    try {
      email = await resolveEmail(c.req.raw, c.env);
    } catch {
      return c.json({ error: "Phiên đăng nhập không hợp lệ." }, 401);
    }
    if (!email) return c.json({ error: "Chưa đăng nhập.", devLogin: isDev(c.env) }, 401);
    const user = await loadUser(c.get("db"), email);
    if (!user) return c.json({ error: `Tài khoản ${email} chưa được cấp quyền dùng app.` }, 403);
    c.set("user", user);
    await next();
  });

  authed.get("/me", (c) => {
    const user = c.get("user");
    return c.json({ user, capabilities: capabilitiesOf(user), devMode: isDev(c.env) });
  });

  authed.get("/config", async (c) => c.json(await loadConfig(c.get("db"), c.get("user"))));

  // ---- Khoản chi (M1) -----------------------------------------------------------------
  authed.get("/expenses", async (c) => {
    const db = c.get("db");
    const user = c.get("user");
    const parsed = listQuerySchema.safeParse(c.req.query());
    if (!parsed.success) return c.json({ error: "Bộ lọc không hợp lệ." }, 400);
    const [items, totals] = await Promise.all([listExpenses(db, user, parsed.data), expenseTotals(db, user, parsed.data)]);
    return c.json({ items, totals });
  });
  authed.post("/expenses", async (c) =>
    c.json(await saveExpense(c.get("db"), c.get("user"), await c.req.json().catch(() => null)), 201),
  );
  authed.get("/expenses/:id", async (c) => c.json(await getExpenseDetail(c.get("db"), c.get("user"), c.req.param("id"))));
  authed.put("/expenses/:id", async (c) =>
    c.json(await saveExpense(c.get("db"), c.get("user"), await c.req.json().catch(() => null), c.req.param("id"))),
  );
  authed.delete("/expenses/:id", async (c) => {
    await deleteExpense(c.get("db"), c.get("user"), c.req.param("id"));
    return c.json({ ok: true });
  });
  authed.post("/expenses/:id/actions", async (c) =>
    c.json(await expenseAction(c.get("db"), c.get("user"), c.req.param("id"), await c.req.json().catch(() => null))),
  );
  authed.post("/expenses/:id/comments", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { body?: unknown };
    return c.json(await addComment(c.get("db"), c.get("user"), c.req.param("id"), String(body.body ?? "")), 201);
  });
  authed.get("/suppliers", async (c) => c.json(await searchSuppliers(c.get("db"), c.req.query("q") ?? "")));

  // ---- Chứng từ (M10) ------------------------------------------------------------------
  authed.get("/documents/inbox", async (c) => c.json(await listInbox(c.get("db"), c.get("user"))));
  authed.post("/documents", async (c) => {
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) return c.json({ error: "Chưa chọn file." }, 400);
    const docType = String(form.docType ?? "other") as DocType;
    if (!DOC_TYPES.includes(docType)) return c.json({ error: "Loại chứng từ không hợp lệ." }, 400);
    const result = await uploadDocument(c.get("db"), c.env.FILES, c.get("user"), file, {
      docType,
      expenseId: form.expenseId ? String(form.expenseId) : null,
      founderOnly: form.founderOnly === "true",
    });
    return c.json(result, 201);
  });
  authed.get("/documents/:id", async (c) => {
    const db = c.get("db");
    const user = c.get("user");
    const doc = await getVisibleDocument(db, user, c.req.param("id"));
    const [duplicates, matches] = await Promise.all([
      findDuplicateInvoices(db, user, doc),
      doc.parsed ? invoiceMatches(db, user, doc.parsed as ParsedInvoice) : Promise.resolve([]),
    ]);
    return c.json({ document: doc, duplicates, matches });
  });
  authed.get("/documents/:id/file", async (c) =>
    documentFile(c.get("db"), c.env.FILES, c.get("user"), c.req.param("id"), c.req.query("download") === "1"),
  );
  authed.post("/documents/:id/links", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { expenseId?: unknown };
    if (typeof body.expenseId !== "string") return c.json({ error: "Thiếu khoản chi." }, 400);
    await linkDocument(c.get("db"), c.get("user"), c.req.param("id"), body.expenseId);
    return c.json({ ok: true });
  });
  authed.delete("/documents/:id/links/:expenseId", async (c) => {
    await unlinkDocument(c.get("db"), c.get("user"), c.req.param("id"), c.req.param("expenseId"));
    return c.json({ ok: true });
  });
  authed.delete("/documents/:id", async (c) => {
    await deleteDocument(c.get("db"), c.get("user"), c.req.param("id"));
    return c.json({ ok: true });
  });

  // ---- Sổ tiền (M2, M3), chuyển tiền (M14) ------------------------------------------------
  authed.get("/ledgers", async (c) => c.json(await listLedgers(c.get("db"), c.get("user"))));
  authed.get("/ledgers/:sourceId", async (c) => {
    const parsed = ledgerQuerySchema.safeParse(c.req.query());
    if (!parsed.success) return c.json({ error: "Kỳ xem không hợp lệ." }, 400);
    return c.json(await getLedger(c.get("db"), c.get("user"), c.req.param("sourceId"), parsed.data));
  });
  authed.post("/ledgers/:sourceId/entries", async (c) =>
    c.json(await saveManualEntry(c.get("db"), c.get("user"), c.req.param("sourceId"), await c.req.json()), 201),
  );
  authed.put("/ledgers/:sourceId/entries/:id", async (c) =>
    c.json(await saveManualEntry(c.get("db"), c.get("user"), c.req.param("sourceId"), await c.req.json(), c.req.param("id"))),
  );
  authed.delete("/ledgers/:sourceId/entries/:id", async (c) => {
    await removeEntry(c.get("db"), c.get("user"), c.req.param("sourceId"), c.req.param("id"));
    return c.json({ ok: true });
  });
  authed.post("/transfers", async (c) => c.json(await createTransfer(c.get("db"), c.get("user"), await c.req.json()), 201));

  // ---- Tổng quan (M7, M8, M16), việc cần làm (M15) --------------------------------------
  authed.get("/overview", async (c) => {
    const parsed = overviewQuerySchema.safeParse(c.req.query());
    if (!parsed.success) return c.json({ error: "Kỳ xem không hợp lệ." }, 400);
    return c.json(await getOverview(c.get("db"), c.get("user"), parsed.data));
  });
  authed.get("/todo", async (c) => c.json(await getTodo(c.get("db"), c.get("user"))));

  // ---- Sửa cấu hình (M9) ----------------------------------------------------------------
  const db = (c: { get: (k: "db") => AppDb }) => c.get("db");
  authed.put("/config/settings", async (c) => {
    await saveSettings(db(c), c.get("user"), await c.req.json());
    return c.json({ ok: true });
  });
  authed.post("/config/money-sources", async (c) => c.json(await saveMoneySource(db(c), c.get("user"), await c.req.json()), 201));
  authed.put("/config/money-sources/:id", async (c) => c.json(await saveMoneySource(db(c), c.get("user"), await c.req.json(), c.req.param("id"))));
  authed.post("/config/categories", async (c) => c.json(await saveCategory(db(c), c.get("user"), await c.req.json()), 201));
  authed.put("/config/categories/:id", async (c) => c.json(await saveCategory(db(c), c.get("user"), await c.req.json(), c.req.param("id"))));
  authed.post("/config/accounts", async (c) => c.json(await saveAccount(db(c), c.get("user"), await c.req.json()), 201));
  authed.put("/config/accounts/:code", async (c) => c.json(await saveAccount(db(c), c.get("user"), await c.req.json(), c.req.param("code"))));
  authed.post("/config/branches", async (c) => c.json(await saveBranch(db(c), c.get("user"), await c.req.json()), 201));
  authed.put("/config/branches/:id", async (c) => c.json(await saveBranch(db(c), c.get("user"), await c.req.json(), c.req.param("id"))));
  authed.post("/config/persons", async (c) => c.json(await savePerson(db(c), c.get("user"), await c.req.json()), 201));
  authed.put("/config/persons/:id", async (c) => c.json(await savePerson(db(c), c.get("user"), await c.req.json(), c.req.param("id"))));
  authed.get("/config/users", async (c) => c.json(await listUsers(db(c), c.get("user"))));
  authed.post("/config/users", async (c) => c.json(await saveUser(db(c), c.get("user"), await c.req.json()), 201));
  authed.put("/config/users/:id", async (c) => c.json(await saveUser(db(c), c.get("user"), await c.req.json(), c.req.param("id"))));

  app.route("/", authed);
  return app;
}
