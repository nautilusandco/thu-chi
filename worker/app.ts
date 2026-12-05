import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, type AppDb } from "./db/client.ts";
import { appUser } from "./db/schema.ts";
import type { Env } from "./env.ts";
import { DEV_COOKIE, isDev, loadUser, resolveEmail } from "./lib/auth.ts";
import { capabilitiesOf, ForbiddenError, type CurrentUser } from "./lib/permissions.ts";
import { loadConfig } from "./repo/config.ts";
import { expenseTotals, listExpenses } from "./repo/expenses.ts";

type Vars = { db: AppDb; user: CurrentUser };
type AppEnv = { Bindings: Env; Variables: Vars };

/** Tạo app; tham số getDbFn cho phép test thay D1 bằng SQLite trên máy. */
export function createApp(getDbFn: (env: Env) => AppDb = (env) => getDb(env.DB)) {
  const app = new Hono<AppEnv>().basePath("/api");

  app.onError((err, c) => {
    if (err instanceof ForbiddenError) return c.json({ error: err.message }, 403);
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

  authed.get("/expenses", async (c) => {
    const db = c.get("db");
    const user = c.get("user");
    const [items, totals] = await Promise.all([listExpenses(db, user), expenseTotals(db, user)]);
    return c.json({ items, totals });
  });

  app.route("/", authed);
  return app;
}
