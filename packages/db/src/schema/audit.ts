import type {
  AuditId,
  EventId,
  JsonValue,
  OrgId,
  ProjectId,
} from "@canvas/contracts";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import { timestamptzColumn, uuidV7Check, uuidV7Column } from "./conventions";

export const auditRecord = pgTable(
  "audit_records",
  {
    sequence: bigint("sequence", { mode: "bigint" }).notNull(),
    auditId: uuidV7Column<AuditId>("audit_id").notNull(),
    eventId: uuidV7Column<EventId>("event_id").notNull(),
    occurredAt: timestamptzColumn("occurred_at").notNull(),
    createdAt: timestamptzColumn("created_at").notNull().defaultNow(),
    actorKind: varchar("actor_kind", { length: 16 }).notNull(),
    actorId: varchar("actor_id", { length: 36 }).notNull(),
    organizationId: uuidV7Column<OrgId>("organization_id").notNull(),
    projectId: uuidV7Column<ProjectId>("project_id"),
    eventClass: varchar("event_class", { length: 32 }).notNull(),
    action: varchar("action", { length: 128 }).notNull(),
    outcome: varchar("outcome", { length: 16 }).notNull(),
    reason: varchar("reason", { length: 512 }).notNull(),
    metadata: jsonb("metadata").$type<JsonValue>().notNull(),
    aclVersion: integer("acl_version").notNull(),
    aggregateId: varchar("aggregate_id", { length: 36 }).notNull(),
    aggregateVersion: integer("aggregate_version").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 36 }).notNull(),
    canonicalBytes: text("canonical_bytes").notNull(),
    previousHash: varchar("previous_hash", { length: 64 }).notNull(),
    currentHash: varchar("current_hash", { length: 64 }).notNull(),
    retentionUntil: timestamptzColumn("retention_until").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sequence], name: "audit_records_pkey" }),
    unique("audit_records_audit_id_unique").on(table.auditId),
    unique("audit_records_event_id_unique").on(table.eventId),
    unique("audit_records_idempotency_unique").on(table.idempotencyKey),
    unique("audit_records_current_hash_unique").on(table.currentHash),
    index("audit_records_scope_time_idx").on(
      table.organizationId,
      table.projectId,
      table.occurredAt,
    ),
    index("audit_records_aggregate_version_idx").on(
      table.aggregateId,
      table.aggregateVersion,
    ),
    index("audit_records_retention_idx").on(
      table.retentionUntil,
      table.sequence,
    ),
    check("audit_records_audit_id_uuid_v7", uuidV7Check(table.auditId)),
    check("audit_records_event_id_uuid_v7", uuidV7Check(table.eventId)),
    check("audit_records_org_id_uuid_v7", uuidV7Check(table.organizationId)),
    check(
      "audit_records_project_id_uuid_v7",
      sql`${table.projectId} is null or ${uuidV7Check(table.projectId)}`,
    ),
    check("audit_records_sequence_positive", sql`${table.sequence} > 0`),
    check("audit_records_acl_nonnegative", sql`${table.aclVersion} >= 0`),
    check(
      "audit_records_aggregate_positive",
      sql`${table.aggregateVersion} > 0`,
    ),
    check(
      "audit_records_actor_kind",
      sql`${table.actorKind} in ('user', 'service', 'system')`,
    ),
    check(
      "audit_records_outcome",
      sql`${table.outcome} in ('succeeded', 'denied', 'failed')`,
    ),
    check(
      "audit_records_metadata_object",
      sql`jsonb_typeof(${table.metadata}) = 'object'`,
    ),
    check(
      "audit_records_metadata_size",
      sql`pg_column_size(${table.metadata}) <= 8192`,
    ),
    check(
      "audit_records_canonical_size",
      sql`octet_length(${table.canonicalBytes}) <= 16384`,
    ),
    check(
      "audit_records_previous_hash",
      sql`${table.previousHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "audit_records_current_hash",
      sql`${table.currentHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "audit_records_retention_order",
      sql`${table.retentionUntil} > ${table.occurredAt}`,
    ),
  ],
);

export const auditCheckpoint = pgTable(
  "audit_checkpoints",
  {
    sequence: bigint("sequence", { mode: "bigint" }).primaryKey(),
    checkpointId: uuidV7Column<AuditId>("checkpoint_id").notNull().unique(),
    auditSequence: bigint("audit_sequence", { mode: "bigint" })
      .notNull()
      .references(() => auditRecord.sequence, { onDelete: "restrict" }),
    auditHash: varchar("audit_hash", { length: 64 }).notNull(),
    previousHash: varchar("previous_hash", { length: 64 }).notNull(),
    currentHash: varchar("current_hash", { length: 64 }).notNull().unique(),
    createdAt: timestamptzColumn("created_at").notNull(),
  },
  (table) => [
    check("audit_checkpoints_id_uuid_v7", uuidV7Check(table.checkpointId)),
    check("audit_checkpoints_sequence_positive", sql`${table.sequence} > 0`),
    check(
      "audit_checkpoints_audit_hash",
      sql`${table.auditHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "audit_checkpoints_previous_hash",
      sql`${table.previousHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "audit_checkpoints_current_hash",
      sql`${table.currentHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
);

export const auditRetentionHold = pgTable(
  "audit_retention_holds",
  {
    holdId: uuidV7Column<AuditId>("hold_id").primaryKey(),
    holdKey: uuidV7Column<AuditId>("hold_key").notNull(),
    auditId: uuidV7Column<AuditId>("audit_id")
      .notNull()
      .references(() => auditRecord.auditId, { onDelete: "restrict" }),
    version: integer("version").notNull(),
    state: varchar("state", { length: 16 }).notNull(),
    kind: varchar("kind", { length: 16 }).notNull(),
    reason: varchar("reason", { length: 512 }).notNull(),
    createdAt: timestamptzColumn("created_at").notNull(),
  },
  (table) => [
    unique("audit_retention_holds_key_version_unique").on(
      table.holdKey,
      table.version,
    ),
    index("audit_retention_holds_audit_idx").on(
      table.auditId,
      table.holdKey,
      table.version,
    ),
    check("audit_retention_holds_id_uuid_v7", uuidV7Check(table.holdId)),
    check("audit_retention_holds_key_uuid_v7", uuidV7Check(table.holdKey)),
    check("audit_retention_holds_audit_uuid_v7", uuidV7Check(table.auditId)),
    check("audit_retention_holds_version_positive", sql`${table.version} > 0`),
    check(
      "audit_retention_holds_state",
      sql`${table.state} in ('active', 'released')`,
    ),
    check(
      "audit_retention_holds_kind",
      sql`${table.kind} in ('legal', 'backup', 'admin')`,
    ),
  ],
);
