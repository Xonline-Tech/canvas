import { describe, expect, test } from "bun:test";
import {
  AuditIntegrityError,
  canonicalAuditBytes,
  computeAuditHash,
  verifyAuditChain,
} from "./index";

const canonical = {
  auditId: "018f3b5a-0000-7000-8000-000000000003",
  eventId: "018f3b5a-0000-7000-8000-000000000004",
  occurredAt: "2026-08-24T12:00:00.000Z",
  actorKind: "user",
  actorId: "018f3b5a-0000-7000-8000-000000000001",
  organizationId: "018f3b5a-0000-7000-8000-000000000006",
  projectId: "018f3b5a-0000-7000-8000-000000000007",
  eventClass: "project",
  action: "project.created",
  outcome: "succeeded",
  reason: "project requested",
  metadata: { name: "safe", nested: { count: 1 } },
  aclVersion: 7,
  aggregateId: "018f3b5a-0000-7000-8000-000000000002",
  aggregateVersion: 11,
  idempotencyKey: "018f3b5a-0000-7000-8000-000000000005",
  retentionUntil: "2027-08-24T12:00:00.000Z",
} as const;

describe("audit integrity", () => {
  test("Given equivalent objects with different key order, when canonicalized and hashed, then bytes and digest match", () => {
    const reordered = {
      ...canonical,
      metadata: { nested: { count: 1 }, name: "safe" },
    };
    expect(canonicalAuditBytes(canonical)).toEqual(
      canonicalAuditBytes(reordered),
    );
    expect(computeAuditHash("0".repeat(64), canonical)).toBe(
      computeAuditHash("0".repeat(64), reordered),
    );
  });

  test("Given a valid chain, when verified, then its terminal hash is returned", () => {
    const firstHash = computeAuditHash("0".repeat(64), canonical);
    const second = {
      ...canonical,
      auditId: "018f3b5a-0000-7000-8000-000000000013",
      eventId: "018f3b5a-0000-7000-8000-000000000014",
      idempotencyKey: "018f3b5a-0000-7000-8000-000000000015",
      aggregateVersion: 12,
    };
    const secondHash = computeAuditHash(firstHash, second);
    expect(
      verifyAuditChain([
        {
          sequence: 1n,
          canonical,
          previousHash: "0".repeat(64),
          currentHash: firstHash,
        },
        {
          sequence: 2n,
          canonical: second,
          previousHash: firstHash,
          currentHash: secondHash,
        },
      ]),
    ).toEqual({ sequence: 2n, hash: secondHash });
  });

  test("Given row, order, metadata or hash tampering, when verified, then integrity fails", () => {
    const currentHash = computeAuditHash("0".repeat(64), canonical);
    const valid = {
      sequence: 1n,
      canonical,
      previousHash: "0".repeat(64),
      currentHash,
    };
    for (const tampered of [
      { ...valid, sequence: 2n },
      { ...valid, canonical: { ...canonical, metadata: { name: "changed" } } },
      { ...valid, previousHash: "1".repeat(64) },
      { ...valid, currentHash: "2".repeat(64) },
    ]) {
      expect(() => verifyAuditChain([tampered])).toThrow(AuditIntegrityError);
    }
  });
});
