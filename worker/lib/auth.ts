/**
 * Xác định người dùng của mỗi request.
 * - production: Cloudflare Access đứng trước app (đăng nhập Microsoft 365) và gửi JWT trong header
 *   Cf-Access-Jwt-Assertion. App kiểm tra chữ ký, issuer, audience rồi lấy email.
 * - development: đăng nhập giả bằng cookie dev_user (chỉ khi APP_ENV = "development").
 */
import { and, eq, isNull } from "drizzle-orm";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AppDb } from "../db/client.ts";
import { appUser } from "../db/schema.ts";
import type { Env } from "../env.ts";
import type { CurrentUser } from "./permissions.ts";

export const DEV_COOKIE = "dev_user";

export function isDev(env: Env): boolean {
  return env.APP_ENV === "development";
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

async function emailFromAccess(req: Request, env: Env): Promise<string | null> {
  const token = req.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    throw new Error("Chưa cấu hình ACCESS_TEAM_DOMAIN / ACCESS_AUD.");
  }
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
  let jwks = jwksCache.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwksCache.set(issuer, jwks);
  }
  const { payload } = await jwtVerify(token, jwks, { issuer, audience: env.ACCESS_AUD });
  return typeof payload.email === "string" ? payload.email : null;
}

function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("Cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export async function resolveEmail(req: Request, env: Env): Promise<string | null> {
  if (isDev(env)) return readCookie(req, DEV_COOKIE);
  return emailFromAccess(req, env);
}

export async function loadUser(db: AppDb, email: string): Promise<CurrentUser | null> {
  const rows = await db
    .select()
    .from(appUser)
    .where(and(eq(appUser.email, email.toLowerCase()), eq(appUser.active, true), isNull(appUser.deletedAt)))
    .limit(1);
  const u = rows[0];
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    personId: u.personId,
    branchIds: u.branchIds ?? [],
  };
}
