import { createHash } from "node:crypto";
import type { JsonValue } from "@canvas/contracts";
import { JsonValueSchema } from "@canvas/contracts";
import { z } from "zod";
import { canonicalJson } from "./redaction";

export const AUDIT_GENESIS_HASH = "0".repeat(64);
const HASH_PATTERN = /^[a-f0-9]{64}$/;

export type CanonicalAuditEvent = Readonly<{
  readonly auditId: string;
  readonly eventId: string;
  readonly occurredAt: string;
  readonly actorKind: string;
  readonly actorId: string;
  readonly organizationId: string;
  readonly projectId?: string;
  readonly eventClass: string;
  readonly action: string;
  readonly outcome: string;
  readonly reason: string;
  readonly metadata: Readonly<JsonValue>;
  readonly aclVersion: number;
  readonly aggregateId: string;
  readonly aggregateVersion: number;
  readonly idempotencyKey: string;
  readonly retentionUntil: string;
}>;

export const CanonicalAuditEventSchema = z
  .object({
    auditId: z.string(),
    eventId: z.string(),
    occurredAt: z.iso.datetime({ offset: true }),
    actorKind: z.string(),
    actorId: z.string(),
    organizationId: z.string(),
    projectId: z.string().optional(),
    eventClass: z.string(),
    action: z.string(),
    outcome: z.string(),
    reason: z.string(),
    metadata: JsonValueSchema,
    aclVersion: z.number().int().nonnegative(),
    aggregateId: z.string(),
    aggregateVersion: z.number().int().positive(),
    idempotencyKey: z.string(),
    retentionUntil: z.iso.datetime({ offset: true }),
  })
  .strict();

export type AuditChainRow = Readonly<{
  readonly sequence: bigint;
  readonly canonical: CanonicalAuditEvent;
  readonly previousHash: string;
  readonly currentHash: string;
}>;

export class AuditIntegrityError extends Error {
  readonly name = "AuditIntegrityError";
  constructor(
    readonly sequence: bigint,
    message: string,
  ) {
    super(`audit integrity failure at sequence ${sequence}: ${message}`);
  }
}

const canonicalValue = (event: CanonicalAuditEvent): JsonValue => ({
  aclVersion: event.aclVersion,
  action: event.action,
  actorId: event.actorId,
  actorKind: event.actorKind,
  aggregateId: event.aggregateId,
  aggregateVersion: event.aggregateVersion,
  auditId: event.auditId,
  eventClass: event.eventClass,
  eventId: event.eventId,
  idempotencyKey: event.idempotencyKey,
  metadata: event.metadata,
  occurredAt: event.occurredAt,
  organizationId: event.organizationId,
  outcome: event.outcome,
  ...(event.projectId === undefined ? {} : { projectId: event.projectId }),
  reason: event.reason,
  retentionUntil: event.retentionUntil,
});

export const canonicalAuditBytes = (event: CanonicalAuditEvent): Uint8Array =>
  new TextEncoder().encode(canonicalJson(canonicalValue(event)));

export const computeAuditHash = (
  previousHash: string,
  event: CanonicalAuditEvent,
): string => {
  if (!HASH_PATTERN.test(previousHash)) {
    throw new AuditIntegrityError(0n, "invalid previous hash");
  }
  return createHash("sha256")
    .update(Buffer.from(previousHash, "hex"))
    .update(canonicalAuditBytes(event))
    .digest("hex");
};

export const computeCheckpointHash = (input: {
  readonly previousHash: string;
  readonly sequence: bigint;
  readonly checkpointId: string;
  readonly auditSequence: bigint;
  readonly auditHash: string;
  readonly createdAt: string;
}): string => {
  if (
    !HASH_PATTERN.test(input.previousHash) ||
    !HASH_PATTERN.test(input.auditHash)
  ) {
    throw new AuditIntegrityError(
      input.auditSequence,
      "invalid checkpoint hash input",
    );
  }
  const payload = `${input.sequence}:${input.checkpointId}:${input.auditSequence}:${input.auditHash}:${input.createdAt}`;
  return createHash("sha256")
    .update(Buffer.from(input.previousHash, "hex"))
    .update(payload, "utf8")
    .digest("hex");
};

export const verifyAuditChain = (
  rows: readonly AuditChainRow[],
): Readonly<{ readonly sequence: bigint; readonly hash: string }> => {
  let previousHash = AUDIT_GENESIS_HASH;
  let sequence = 0n;
  for (const row of rows) {
    sequence += 1n;
    if (row.sequence !== sequence) {
      throw new AuditIntegrityError(row.sequence, "non-contiguous order");
    }
    if (row.previousHash !== previousHash) {
      throw new AuditIntegrityError(row.sequence, "previous hash mismatch");
    }
    const expected = computeAuditHash(previousHash, row.canonical);
    if (row.currentHash !== expected) {
      throw new AuditIntegrityError(row.sequence, "current hash mismatch");
    }
    previousHash = row.currentHash;
  }
  return Object.freeze({ sequence, hash: previousHash });
};
