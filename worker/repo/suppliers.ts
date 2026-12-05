import { and, asc, isNull, like, or } from "drizzle-orm";
import type { AppDb } from "../db/client.ts";
import { supplier } from "../db/schema.ts";

/** Gợi ý nhà cung cấp khi nhập (tên hoặc MST). */
export async function searchSuppliers(db: AppDb, q: string) {
  const term = q.trim().replace(/[%_]/g, "").slice(0, 60);
  const where = term
    ? and(isNull(supplier.deletedAt), or(like(supplier.name, `%${term}%`), like(supplier.taxCode, `${term}%`)))
    : isNull(supplier.deletedAt);
  return db
    .select({ id: supplier.id, name: supplier.name, taxCode: supplier.taxCode })
    .from(supplier)
    .where(where)
    .orderBy(asc(supplier.name))
    .limit(20);
}
