import { expect, test } from "bun:test";
import {
  appendAuditEvent,
  appendAuditRetentionHold,
  checkAuditDeletionEligibility,
  createAuditCheckpoint,
  createAuditEvent,
  verifyStoredAuditIntegrity,
  writeAuditStandalone,
} from "../../packages/audit/src/index";
import {
  auditEventInput,
  auditId,
  startAuditWriterFixture,
} from "./audit-writer-fixture";

test("Given default and configured retention, when written, then retention_until is immutable and bounded", async () => {
  const context = await startAuditWriterFixture();
  try {
    const defaultEvent = createAuditEvent({
      ...auditEventInput("backup", 500),
      action: "backup.completed",
      retentionDays: undefined,
    });
    const configuredEvent = createAuditEvent({
      ...auditEventInput("backup", 501),
      action: "backup.verified",
      retentionDays: 730,
    });
    await writeAuditStandalone(context.writer, defaultEvent);
    await writeAuditStandalone(context.writer, configuredEvent);
    expect(
      Date.parse(defaultEvent.retentionUntil) -
        Date.parse(defaultEvent.occurredAt),
    ).toBe(365 * 86_400_000);
    expect(
      Date.parse(configuredEvent.retentionUntil) -
        Date.parse(configuredEvent.occurredAt),
    ).toBe(730 * 86_400_000);
    await expect(
      context.owner`update audit_records set retention_until = now()`.execute(),
    ).rejects.toThrow();
  } finally {
    await context.stop();
  }
});

test("Given legal, backup and admin holds, when eligibility is checked, then latest append-only hold state controls deletion", async () => {
  const context = await startAuditWriterFixture();
  try {
    const event = createAuditEvent({
      ...auditEventInput("deletion", 520),
      action: "deletion.eligible",
      retentionDays: 30,
    });
    await writeAuditStandalone(context.writer, event);
    const afterRetention = new Date(
      Date.parse(event.retentionUntil) + 1,
    ).toISOString();
    expect(
      (
        await checkAuditDeletionEligibility(
          context.writer,
          event.auditId,
          afterRetention,
        )
      ).eligible,
    ).toBe(true);
    for (const [index, kind] of ["legal", "backup", "admin"].entries()) {
      await context.writer.begin((transaction) =>
        appendAuditRetentionHold(transaction, {
          holdId: auditId(600 + index),
          holdKey: auditId(610 + index),
          auditId: event.auditId,
          version: 1,
          state: "active",
          kind,
          reason: `${kind} preservation requirement`,
          createdAt: event.occurredAt,
        }),
      );
    }
    const held = await checkAuditDeletionEligibility(
      context.writer,
      event.auditId,
      afterRetention,
    );
    expect(held.eligible).toBe(false);
    expect(held.activeHolds).toHaveLength(3);
    await context.writer.begin((transaction) =>
      appendAuditRetentionHold(transaction, {
        holdId: auditId(620),
        holdKey: auditId(610),
        auditId: event.auditId,
        version: 2,
        state: "released",
        kind: "legal",
        reason: "legal preservation released",
        createdAt: new Date(Date.parse(event.occurredAt) + 1).toISOString(),
      }),
    );
    expect(
      (
        await checkAuditDeletionEligibility(
          context.writer,
          event.auditId,
          afterRetention,
        )
      ).activeHolds,
    ).toHaveLength(2);
  } finally {
    await context.stop();
  }
});

test("Given checkpoints, when generated and tampered, then verification binds sequence and hash", async () => {
  const context = await startAuditWriterFixture();
  try {
    const event = createAuditEvent({
      ...auditEventInput("gc", 550),
      action: "gc.previewed",
    });
    await context.writer.begin(async (transaction) => {
      await appendAuditEvent(transaction, event);
      await createAuditCheckpoint(transaction, {
        checkpointId: auditId(700),
        createdAt: event.occurredAt,
      });
    });
    expect(
      (await verifyStoredAuditIntegrity(context.writer)).checkpointCount,
    ).toBe(1);
    await expect(
      context.owner.begin(async (transaction) => {
        await transaction`set local session_replication_role = replica`;
        await transaction`update audit_checkpoints set audit_hash = ${"f".repeat(64)}`;
        await verifyStoredAuditIntegrity(transaction);
      }),
    ).rejects.toThrow();
  } finally {
    await context.stop();
  }
});
