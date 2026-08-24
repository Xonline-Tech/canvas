import { expect, test } from "bun:test";
import {
  AUDIT_EVENT_ACTIONS,
  AUDIT_EVENT_CLASSES,
  AuditWriteConflictError,
  appendAuditEvent,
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

test("Given every typed class, when written, then raw rows form one verified chain", async () => {
  const context = await startAuditWriterFixture();
  try {
    for (const [index, eventClass] of AUDIT_EVENT_CLASSES.entries()) {
      const raw = auditEventInput(eventClass, index + 10);
      const event = createAuditEvent({
        ...raw,
        action: AUDIT_EVENT_ACTIONS[eventClass][0],
      });
      await writeAuditStandalone(context.writer, event);
    }
    const verification = await verifyStoredAuditIntegrity(context.writer);
    expect(verification.auditCount).toBe(AUDIT_EVENT_CLASSES.length);
    expect(verification.checkpointCount).toBe(0);
  } finally {
    await context.stop();
  }
});

test("Given business, audit and outbox writes, when any stage fails, then no partial state commits", async () => {
  const context = await startAuditWriterFixture();
  try {
    for (const [index, stage] of [
      "business",
      "audit",
      "outbox",
      "checkpoint",
    ].entries()) {
      const value = index + 100;
      const event = createAuditEvent({
        ...auditEventInput("project", value),
        action: "project.updated",
      });
      await expect(
        context.writer.begin(async (transaction) => {
          await transaction`
            insert into audit_business_probe (id, value)
            values (${auditId(value)}, 'changed')
          `;
          if (stage === "business") throw new Error("business failure");
          if (stage === "audit") {
            await appendAuditEvent(transaction, {
              ...event,
              aggregate: { ...event.aggregate, version: 0 },
            });
          } else {
            await appendAuditEvent(transaction, event);
          }
          if (stage === "outbox") throw new Error("outbox failure");
          await transaction`
            insert into audit_outbox_probe (id, event_id)
            values (${auditId(value + 300)}, ${event.eventId})
          `;
          if (stage === "checkpoint") {
            await createAuditCheckpoint(transaction, {
              checkpointId: "invalid",
              createdAt: event.occurredAt,
            });
          }
        }),
      ).rejects.toThrow();
    }
    const counts = await context.owner<
      {
        readonly business: string;
        readonly audits: string;
        readonly outbox: string;
      }[]
    >`
      select
        (select count(*)::text from audit_business_probe) as business,
        (select count(*)::text from audit_records) as audits,
        (select count(*)::text from audit_outbox_probe) as outbox
    `;
    expect(counts).toEqual([{ business: "0", audits: "0", outbox: "0" }]);
  } finally {
    await context.stop();
  }
});

test("Given a committed event, when a retry changes semantic fields, then typed writes conflict and preserve the row", async () => {
  const context = await startAuditWriterFixture();
  try {
    const event = createAuditEvent({
      ...auditEventInput("project", 150),
      action: "project.updated",
    });
    await writeAuditStandalone(context.writer, event);
    const before = await context.owner<
      { readonly count: string; readonly canonical_bytes: string }[]
    >`
      select count(*)::text as count, canonical_bytes
      from audit_records
      where audit_id = ${event.auditId}
      group by canonical_bytes
    `;
    const exactRetry = await writeAuditStandalone(context.writer, event);
    expect(exactRetry.duplicate).toBe(true);
    for (const retry of [
      createAuditEvent({
        ...event,
        reason: "changed reason",
      }),
      createAuditEvent({
        ...event,
        metadata: { changed: true },
      }),
    ]) {
      await expect(
        writeAuditStandalone(context.writer, retry),
      ).rejects.toBeInstanceOf(AuditWriteConflictError);
    }
    const after = await context.owner<
      { readonly count: string; readonly canonical_bytes: string }[]
    >`
      select count(*)::text as count, canonical_bytes
      from audit_records
      where audit_id = ${event.auditId}
      group by canonical_bytes
    `;
    expect(after).toEqual(before);
  } finally {
    await context.stop();
  }
});

test("Given concurrent writers and duplicate retries, when committed, then the chain has no fork or duplicate", async () => {
  const context = await startAuditWriterFixture();
  try {
    const events = Array.from({ length: 128 }, (_, index) =>
      createAuditEvent({
        ...auditEventInput("job", index + 200),
        action: "job.submitted",
      }),
    );
    await Promise.all(
      events.map((event) => writeAuditStandalone(context.writer, event)),
    );
    const first = await writeAuditStandalone(context.writer, events[0]);
    const second = await writeAuditStandalone(context.writer, events[0]);
    expect(first).toEqual(second);
    expect((await verifyStoredAuditIntegrity(context.writer)).auditCount).toBe(
      128,
    );
    await expect(
      writeAuditStandalone(
        context.writer,
        createAuditEvent({
          ...auditEventInput("job", 999),
          action: "job.submitted",
          aggregate: events[0].aggregate,
        }),
      ),
    ).rejects.toBeInstanceOf(AuditWriteConflictError);
  } finally {
    await context.stop();
  }
});
