import { expect, test } from "bun:test";
import {
  createAuditDraft,
  createOutboxCommand,
  InMemoryAuditTransaction,
} from "./index";

const input = {
  eventId: "018f3b5a-0000-7000-8000-000000000001",
  actor: { kind: "user" as const, id: "018f3b5a-0000-7000-8000-000000000003" },
  organizationId: "018f3b5a-0000-7000-8000-000000000004",
  projectId: "018f3b5a-0000-7000-8000-000000000005",
  action: "membership.grant",
  outcome: "allowed" as const,
  reason: "policy matched",
  metadata: { role: "editor" },
  aclVersion: 4,
};

const commandFor = (version: number) => {
  const event = createAuditDraft(input);
  return {
    event,
    command: createOutboxCommand({
      commandId: "018f3b5a-0000-7000-8000-000000000002",
      eventId: event.eventId,
      topic: "audit.membership",
      aggregateId: "018f3b5a-0000-7000-8000-000000000006",
      aggregateVersion: version,
      event,
    }),
  };
};

test("commits business, audit, and outbox as one unit", () => {
  const transaction = new InMemoryAuditTransaction({ members: 0 });
  const { event, command } = commandFor(1);
  transaction.run(command, event, (state) => ({ members: state.members + 1 }));
  expect(transaction.snapshot()).toEqual({
    business: { members: 1 },
    audits: [event],
    outbox: [command],
  });
});

test("rolls back and retries duplicate idempotently", () => {
  const transaction = new InMemoryAuditTransaction({ members: 0 });
  const { event, command } = commandFor(1);
  transaction.injectFailure("outbox");
  expect(() =>
    transaction.run(command, event, (state) => ({
      members: state.members + 1,
    })),
  ).toThrow();
  expect(transaction.snapshot().business.members).toBe(0);
  transaction.run(command, event, (state) => ({ members: state.members + 1 }));
  transaction.run(command, event, (state) => ({ members: state.members + 99 }));
  expect(transaction.snapshot().business.members).toBe(1);
});

test("rolls back every injected stage and rejects stale aggregate versions", () => {
  for (const stage of ["business", "audit", "outbox", "commit"] as const) {
    const transaction = new InMemoryAuditTransaction({ members: 0 });
    const { event, command } = commandFor(1);
    transaction.injectFailure(stage);
    expect(() =>
      transaction.run(command, event, (state) => ({
        members: state.members + 1,
      })),
    ).toThrow();
    expect(transaction.snapshot()).toEqual({
      business: { members: 0 },
      audits: [],
      outbox: [],
    });
    transaction.run(command, event, (state) => ({
      members: state.members + 1,
    }));
    const staleEvent = createAuditDraft({
      ...input,
      eventId: "018f3b5a-0000-7000-8000-000000000011",
    });
    const stale = {
      event: staleEvent,
      command: createOutboxCommand({
        commandId: "018f3b5a-0000-7000-8000-000000000010",
        eventId: staleEvent.eventId,
        topic: "audit.membership",
        aggregateId: "018f3b5a-0000-7000-8000-000000000006",
        aggregateVersion: 1,
        event: staleEvent,
      }),
    };
    expect(() =>
      transaction.run(stale.command, stale.event, (state) => ({
        members: state.members + 1,
      })),
    ).toThrow();
  }
});
