import type { Sql, TransactionSql } from "postgres";
import type { AuditEvent } from "./events";
import { PersistedAuditEventSchema } from "./events";
import { type CanonicalAuditEvent, canonicalAuditBytes } from "./integrity";
import { AuditInputError } from "./redaction";

export const AUDIT_CHAIN_LOCK_ID = 78007801 as const;

export type AuditWriteResult = Readonly<{
  readonly auditId: string;
  readonly eventId: string;
  readonly sequence: bigint;
  readonly currentHash: string;
  readonly duplicate: boolean;
}>;

export class AuditWriteConflictError extends Error {
  readonly name = "AuditWriteConflictError";
  constructor(readonly kind: "duplicate" | "acl" | "aggregate") {
    super(`audit write rejected: ${kind}`);
  }
}

const canonicalEvent = (event: AuditEvent): CanonicalAuditEvent => ({
  auditId: event.auditId,
  eventId: event.eventId,
  occurredAt: event.occurredAt,
  actorKind: event.actor.kind,
  actorId: event.actor.id,
  organizationId: event.scope.organizationId,
  ...(event.scope.projectId === undefined
    ? {}
    : { projectId: event.scope.projectId }),
  eventClass: event.eventClass,
  action: event.action,
  outcome: event.outcome,
  reason: event.reason,
  metadata: event.metadata,
  aclVersion: event.aclVersion,
  aggregateId: event.aggregate.id,
  aggregateVersion: event.aggregate.version,
  idempotencyKey: event.idempotencyKey,
  retentionUntil: event.retentionUntil,
});

type ExistingRow = {
  readonly audit_id: string;
  readonly event_id: string;
  readonly sequence: string;
  readonly current_hash: string;
  readonly canonical_bytes: string;
};

const duplicateResult = (
  rows: readonly ExistingRow[],
  event: AuditEvent,
  canonicalBytes: string,
): AuditWriteResult | undefined => {
  const row = rows[0];
  if (row === undefined) return undefined;
  if (
    row.audit_id !== event.auditId ||
    row.event_id !== event.eventId ||
    row.canonical_bytes !== canonicalBytes
  ) {
    throw new AuditWriteConflictError("duplicate");
  }
  return Object.freeze({
    auditId: row.audit_id,
    eventId: row.event_id,
    sequence: BigInt(row.sequence),
    currentHash: row.current_hash,
    duplicate: true,
  });
};

export const appendAuditEvent = async (
  transaction: TransactionSql,
  input: AuditEvent,
): Promise<AuditWriteResult> => {
  const parsed = PersistedAuditEventSchema.safeParse(input);
  if (!parsed.success)
    throw new AuditInputError("invalid persisted audit event");
  const event = parsed.data;
  const canonical = canonicalEvent(event);
  const canonicalBytes = new TextDecoder().decode(
    canonicalAuditBytes(canonical),
  );
  const existing = await transaction<ExistingRow[]>`
    select audit_id, event_id, sequence::text, current_hash, canonical_bytes
    from audit_records
    where event_id = ${event.eventId} or audit_id = ${event.auditId}
       or idempotency_key = ${event.idempotencyKey}
    order by audit_records.sequence limit 2
  `;
  const duplicate = duplicateResult(existing, event, canonicalBytes);
  if (duplicate !== undefined) return duplicate;
  const versions = await transaction<
    {
      readonly aggregate_version: number | null;
      readonly acl_version: number | null;
    }[]
  >`
    select
      (select max(aggregate_version) from audit_records where aggregate_id = ${event.aggregate.id}) as aggregate_version,
      (select max(acl_version) from audit_records where project_id = ${event.scope.projectId ?? null}) as acl_version
  `;
  const latest = versions[0];
  if (
    latest?.aggregate_version !== null &&
    latest?.aggregate_version !== undefined
  ) {
    if (event.aggregate.version <= latest.aggregate_version) {
      throw new AuditWriteConflictError("aggregate");
    }
  }
  if (latest?.acl_version !== null && latest?.acl_version !== undefined) {
    if (event.aclVersion < latest.acl_version)
      throw new AuditWriteConflictError("acl");
  }
  const inserted = await transaction<
    (ExistingRow & { readonly duplicate: boolean })[]
  >`
    select audit_id, event_id, sequence::text, current_hash, canonical_bytes, duplicate
    from public.canvas_audit_append_event(${transaction.json(canonical)})
  `;
  const row = inserted[0];
  if (row === undefined) throw new AuditWriteConflictError("duplicate");
  return Object.freeze({
    auditId: row.audit_id,
    eventId: row.event_id,
    sequence: BigInt(row.sequence),
    currentHash: row.current_hash,
    duplicate: row.duplicate,
  });
};

export const writeAuditStandalone = (
  sql: Sql,
  event: AuditEvent,
): Promise<AuditWriteResult> =>
  sql.begin(async (transaction) => {
    await transaction`set local statement_timeout = '5s'`;
    return appendAuditEvent(transaction, event);
  });
