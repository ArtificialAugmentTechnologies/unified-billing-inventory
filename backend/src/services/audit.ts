import type { Prisma } from '../generated/company';
import type { CompanyDb } from '../db';

type Db = CompanyDb | Prisma.TransactionClient;

export interface AuditEntry {
  entity: string;
  entityId: string;
  action: string;
  staffName?: string | undefined;
  reason?: string | undefined;
  before?: unknown;
  after?: unknown;
}

/** Decimals serialise to strings, Dates to ISO strings. */
const toJson = (v: unknown): Prisma.InputJsonValue | undefined =>
  v === undefined || v === null ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);

/** BR-13 / FR-L4: who, when, what changed, why. Call inside the same transaction as the change. */
export async function writeAudit(db: Db, e: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      entity: e.entity,
      entityId: e.entityId,
      action: e.action,
      staffName: e.staffName ?? null,
      reason: e.reason ?? null,
      before: toJson(e.before),
      after: toJson(e.after),
    },
  });
}
