import type { ProjectId, UploadId } from "@canvas/contracts";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  pgTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { timestamptzColumn, uuidV7Check, uuidV7Column } from "./conventions";
import { project } from "./projects";

export const storageObject = pgTable(
  "storage_objects",
  {
    id: uuidV7Column<UploadId>("id").primaryKey(),
    projectId: uuidV7Column<ProjectId>("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    objectKey: text("object_key").notNull(),
    objectSha256: varchar("object_sha256", { length: 64 }).notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    contentType: varchar("content_type", { length: 128 }).notNull(),
    encryption: varchar("encryption", { length: 32 }).notNull(),
    probeReceiptSha256: varchar("probe_receipt_sha256", { length: 64 }),
    multipartUploadId: text("multipart_upload_id"),
    state: varchar("state", { length: 16 }).notNull().default("initiated"),
    createdAt: timestamptzColumn("created_at").notNull().defaultNow(),
    finalizedAt: timestamptzColumn("finalized_at"),
    orphanedAt: timestamptzColumn("orphaned_at"),
  },
  (table) => [
    uniqueIndex("storage_objects_project_key_unique").on(
      table.projectId,
      table.objectKey,
    ),
    uniqueIndex("storage_objects_project_digest_unique").on(
      table.projectId,
      table.objectSha256,
    ),
    index("storage_objects_state_idx").on(table.state, table.orphanedAt),
    check("storage_objects_id_uuid_v7_check", uuidV7Check(table.id)),
    check(
      "storage_objects_sha256_check",
      sql`${table.objectSha256} ~ '^[a-f0-9]{64}$'`,
    ),
    check("storage_objects_size_check", sql`${table.sizeBytes} >= 0`),
    check(
      "storage_objects_state_check",
      sql`${table.state} in ('initiated', 'finalized', 'orphaned', 'deleted')`,
    ),
    check(
      "storage_objects_lifecycle_check",
      sql`${table.state} <> 'finalized' or ${table.finalizedAt} is not null`,
    ),
  ],
);
