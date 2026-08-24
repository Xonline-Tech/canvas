import type { JsonValue } from "@canvas/contracts";
import type { Sql, TransactionSql } from "postgres";
import {
  AUDIT_GENESIS_HASH,
  type AuditChainRow,
  AuditIntegrityError,
  type CanonicalAuditEvent,
  CanonicalAuditEventSchema,
  canonicalAuditBytes,
  computeCheckpointHash,
  verifyAuditChain,
} from "./integrity";

type AuditSql = Sql | TransactionSql;
type StoredAuditRow = {
  readonly sequence: string;
  readonly canonical_bytes: string;
  readonly previous_hash: string;
  readonly current_hash: string;
  readonly audit_id: string;
  readonly event_id: string;
  readonly occurred_at: string;
  readonly actor_kind: string;
  readonly actor_id: string;
  readonly organization_id: string;
  readonly project_id: string | null;
  readonly event_class: string;
  readonly action: string;
  readonly outcome: string;
  readonly reason: string;
  readonly metadata: JsonValue;
  readonly acl_version: number;
  readonly aggregate_id: string;
  readonly aggregate_version: number;
  readonly idempotency_key: string;
  readonly retention_until: string;
};

type StoredCheckpointRow = {
  readonly sequence: string;
  readonly checkpoint_id: string;
  readonly audit_sequence: string;
  readonly audit_hash: string;
  readonly previous_hash: string;
  readonly current_hash: string;
  readonly created_at: string;
};

const fromStoredRow = (row: StoredAuditRow): CanonicalAuditEvent => {
  const event = {
    auditId: row.audit_id,
    eventId: row.event_id,
    occurredAt: row.occurred_at,
    actorKind: row.actor_kind,
    actorId: row.actor_id,
    organizationId: row.organization_id,
    eventClass: row.event_class,
    action: row.action,
    outcome: row.outcome,
    reason: row.reason,
    metadata: row.metadata,
    aclVersion: row.acl_version,
    aggregateId: row.aggregate_id,
    aggregateVersion: row.aggregate_version,
    idempotencyKey: row.idempotency_key,
    retentionUntil: row.retention_until,
  };
  return row.project_id === null
    ? event
    : { ...event, projectId: row.project_id };
};

const parseCanonical = (row: StoredAuditRow): CanonicalAuditEvent => {
  let value: unknown;
  try {
    value = JSON.parse(row.canonical_bytes);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new AuditIntegrityError(
        BigInt(row.sequence),
        "invalid canonical bytes",
      );
    }
    throw error;
  }
  const parsed = CanonicalAuditEventSchema.safeParse(value);
  if (!parsed.success) {
    throw new AuditIntegrityError(
      BigInt(row.sequence),
      "invalid canonical event",
    );
  }
  const stored = fromStoredRow(row);
  const expectedBytes = new TextDecoder().decode(canonicalAuditBytes(stored));
  if (expectedBytes !== row.canonical_bytes) {
    throw new AuditIntegrityError(
      BigInt(row.sequence),
      "row and canonical bytes differ",
    );
  }
  return stored;
};

const verifyCheckpoints = (
  checkpoints: readonly StoredCheckpointRow[],
  auditRows: ReadonlyMap<bigint, AuditChainRow>,
): void => {
  let previousHash = AUDIT_GENESIS_HASH;
  let sequence = 0n;
  for (const checkpoint of checkpoints) {
    sequence += 1n;
    const actualSequence = BigInt(checkpoint.sequence);
    const auditSequence = BigInt(checkpoint.audit_sequence);
    const audit = auditRows.get(auditSequence);
    if (
      actualSequence !== sequence ||
      checkpoint.previous_hash !== previousHash
    ) {
      throw new AuditIntegrityError(auditSequence, "checkpoint order mismatch");
    }
    if (audit === undefined || audit.currentHash !== checkpoint.audit_hash) {
      throw new AuditIntegrityError(
        auditSequence,
        "checkpoint audit binding mismatch",
      );
    }
    const expected = computeCheckpointHash({
      previousHash,
      sequence,
      checkpointId: checkpoint.checkpoint_id,
      auditSequence,
      auditHash: checkpoint.audit_hash,
      createdAt: checkpoint.created_at,
    });
    if (checkpoint.current_hash !== expected) {
      throw new AuditIntegrityError(auditSequence, "checkpoint hash mismatch");
    }
    previousHash = checkpoint.current_hash;
  }
};

export const verifyStoredAuditIntegrity = async (
  sql: AuditSql,
): Promise<
  Readonly<{ readonly auditCount: number; readonly checkpointCount: number }>
> => {
  const rows = await sql<StoredAuditRow[]>`
    select sequence::text, canonical_bytes, previous_hash, current_hash,
      audit_id, event_id,
      to_char(occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as occurred_at,
      actor_kind, actor_id, organization_id, project_id, event_class, action,
      outcome, reason, metadata, acl_version, aggregate_id, aggregate_version,
      idempotency_key,
      to_char(retention_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as retention_until
    from audit_records order by audit_records.sequence
  `;
  const chain = rows.map(
    (row): AuditChainRow => ({
      sequence: BigInt(row.sequence),
      canonical: parseCanonical(row),
      previousHash: row.previous_hash,
      currentHash: row.current_hash,
    }),
  );
  verifyAuditChain(chain);
  const checkpoints = await sql<StoredCheckpointRow[]>`
    select sequence::text, checkpoint_id, audit_sequence::text, audit_hash,
      previous_hash, current_hash,
      to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as created_at
    from audit_checkpoints order by audit_checkpoints.sequence
  `;
  verifyCheckpoints(
    checkpoints,
    new Map(chain.map((row) => [row.sequence, row])),
  );
  return Object.freeze({
    auditCount: chain.length,
    checkpointCount: checkpoints.length,
  });
};
