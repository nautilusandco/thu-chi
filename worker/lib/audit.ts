import type { AppDb } from "../db/client.ts";
import { auditLog } from "../db/schema.ts";
import type { CurrentUser } from "./permissions.ts";

export const newId = () => crypto.randomUUID();

export async function writeAudit(
  db: AppDb,
  user: CurrentUser,
  entity: string,
  entityId: string,
  action: (typeof auditLog.$inferInsert)["action"],
  before: unknown,
  after: unknown,
) {
  await db.insert(auditLog).values({
    id: newId(),
    entity,
    entityId,
    action,
    before: before ?? null,
    after: after ?? null,
    userId: user.id,
  });
}
