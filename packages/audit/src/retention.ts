import { AuditIdSchema } from "@canvas/contracts";
import type { Sql, TransactionSql } from "postgres";
import { z } from "zod";
import { AuditInputError } from "./redaction";

type AuditSql = Sql | TransactionSql;
const holdInputSchema = z
  .object({
    holdId: AuditIdSchema,
    holdKey: AuditIdSchema,
    auditId: AuditIdSchema,
    version: z.number().int().positive(),
    state: z.union([z.literal("active"), z.literal("released")]),
    kind: z.union([
      z.literal("legal"),
      z.literal("backup"),
      z.literal("admin"),
    ]),
    reason: z.string().trim().min(1).max(512),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export type ActiveAuditHold = Readonly<{
  readonly holdKey: string;
  readonly kind: "legal" | "backup" | "admin";
  readonly reason: string;
  readonly version: number;
}>;

export type AuditDeletionEligibility = Readonly<{
  readonly auditId: string;
  readonly retentionUntil: string;
  readonly activeHolds: readonly ActiveAuditHold[];
  readonly eligible: boolean;
}>;

export const appendAuditRetentionHold = async (
  transaction: TransactionSql,
  input: unknown,
): Promise<void> => {
  const parsed = holdInputSchema.safeParse(input);
  if (!parsed.success)
    throw new AuditInputError("invalid audit retention hold");
  const hold = parsed.data;
  await transaction`select public.canvas_audit_append_hold(${transaction.json(hold)})`;
};

export const checkAuditDeletionEligibility = async (
  sql: AuditSql,
  auditIdInput: string,
  atInput: string,
): Promise<AuditDeletionEligibility> => {
  const auditId = AuditIdSchema.safeParse(auditIdInput);
  const at = z.iso.datetime({ offset: true }).safeParse(atInput);
  if (!auditId.success || !at.success) {
    throw new AuditInputError("invalid audit eligibility input");
  }
  const auditRows = await sql<{ readonly retention_until: string }[]>`
    select to_char(retention_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as retention_until
    from audit_records where audit_id = ${auditId.data}
  `;
  const audit = auditRows[0];
  if (audit === undefined) throw new AuditInputError("unknown audit record");
  const holds = await sql<
    {
      readonly hold_key: string;
      readonly kind: ActiveAuditHold["kind"];
      readonly reason: string;
      readonly version: number;
    }[]
  >`
    select hold_key, kind, reason, version from (
      select distinct on (hold_key) hold_key, kind, reason, version, state
      from audit_retention_holds where audit_id = ${auditId.data}
      order by hold_key, version desc
    ) latest where state = 'active' order by hold_key
  `;
  const activeHolds = holds.map((hold) =>
    Object.freeze({
      holdKey: hold.hold_key,
      kind: hold.kind,
      reason: hold.reason,
      version: hold.version,
    }),
  );
  return Object.freeze({
    auditId: auditId.data,
    retentionUntil: audit.retention_until,
    activeHolds: Object.freeze(activeHolds),
    eligible:
      Date.parse(at.data) >= Date.parse(audit.retention_until) &&
      activeHolds.length === 0,
  });
};
