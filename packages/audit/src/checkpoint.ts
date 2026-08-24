import { AuditIdSchema } from "@canvas/contracts";
import type { TransactionSql } from "postgres";
import { z } from "zod";
import { AuditIntegrityError } from "./integrity";
import { AuditInputError } from "./redaction";

export const AUDIT_CHECKPOINT_LOCK_ID = 78007802 as const;

const checkpointInputSchema = z
  .object({
    checkpointId: AuditIdSchema,
    createdAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export type AuditCheckpointResult = Readonly<{
  readonly checkpointId: string;
  readonly sequence: bigint;
  readonly auditSequence: bigint;
  readonly auditHash: string;
  readonly currentHash: string;
  readonly duplicate: boolean;
}>;

type CheckpointRow = {
  readonly checkpoint_id: string;
  readonly sequence: string;
  readonly audit_sequence: string;
  readonly audit_hash: string;
  readonly current_hash: string;
};

const checkpointResult = (
  row: CheckpointRow,
  duplicate: boolean,
): AuditCheckpointResult =>
  Object.freeze({
    checkpointId: row.checkpoint_id,
    sequence: BigInt(row.sequence),
    auditSequence: BigInt(row.audit_sequence),
    auditHash: row.audit_hash,
    currentHash: row.current_hash,
    duplicate,
  });

export const createAuditCheckpoint = async (
  transaction: TransactionSql,
  input: unknown,
): Promise<AuditCheckpointResult> => {
  const parsed = checkpointInputSchema.safeParse(input);
  if (!parsed.success) throw new AuditInputError("invalid audit checkpoint");
  const rows = await transaction<
    (CheckpointRow & { readonly duplicate: boolean })[]
  >`
    select checkpoint_id, sequence::text, audit_sequence::text, audit_hash,
      current_hash, duplicate
    from public.canvas_audit_append_checkpoint(
      ${parsed.data.checkpointId}, ${parsed.data.createdAt}
    )
  `;
  const row = rows[0];
  if (row === undefined)
    throw new AuditIntegrityError(0n, "checkpoint insert failed");
  return checkpointResult(row, row.duplicate);
};
