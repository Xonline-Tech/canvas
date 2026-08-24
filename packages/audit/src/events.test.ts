import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import {
  AUDIT_EVENT_ACTIONS,
  AUDIT_EVENT_CLASSES,
  AuditEventSchema,
  AuditInputError,
  createAuditEvent,
} from "./index";

const ids = {
  actor: "018f3b5a-0000-7000-8000-000000000001",
  aggregate: "018f3b5a-0000-7000-8000-000000000002",
  audit: "018f3b5a-0000-7000-8000-000000000003",
  event: "018f3b5a-0000-7000-8000-000000000004",
  idempotency: "018f3b5a-0000-7000-8000-000000000005",
  organization: "018f3b5a-0000-7000-8000-000000000006",
  project: "018f3b5a-0000-7000-8000-000000000007",
} as const;

const inputFor = (eventClass: (typeof AUDIT_EVENT_CLASSES)[number]) => ({
  auditId: ids.audit,
  eventId: ids.event,
  occurredAt: "2026-08-24T12:00:00.000Z",
  actor: { kind: "user" as const, id: ids.actor },
  scope: { organizationId: ids.organization, projectId: ids.project },
  eventClass,
  action: AUDIT_EVENT_ACTIONS[eventClass][0],
  outcome: "succeeded" as const,
  reason: "operator requested lifecycle transition",
  metadata: { targetId: ids.aggregate },
  aclVersion: 7,
  aggregate: { id: ids.aggregate, version: 11 },
  idempotencyKey: ids.idempotency,
  retentionDays: 365,
});

describe("audit event classes", () => {
  test("Given every lifecycle class, when parsed, then each representative event is accepted", () => {
    for (const eventClass of AUDIT_EVENT_CLASSES) {
      expect(AuditEventSchema.safeParse(inputFor(eventClass)).success).toBe(
        true,
      );
      expect(createAuditEvent(inputFor(eventClass)).eventClass).toBe(
        eventClass,
      );
    }
  });

  test("Given missing required context, when parsed, then actor, reason, scope, outcome and idempotency fail closed", () => {
    const valid = inputFor("auth");
    for (const field of [
      "actor",
      "reason",
      "scope",
      "outcome",
      "idempotencyKey",
    ] as const) {
      const invalid = { ...valid, [field]: undefined };
      expect(() => createAuditEvent(invalid)).toThrow(AuditInputError);
    }
  });

  test("Given unknown classes/actions or stale versions, when parsed, then the event is rejected", () => {
    expect(() =>
      createAuditEvent({ ...inputFor("auth"), eventClass: "unknown" }),
    ).toThrow(AuditInputError);
    expect(() =>
      createAuditEvent({ ...inputFor("auth"), action: "project.created" }),
    ).toThrow(AuditInputError);
    expect(() =>
      createAuditEvent({ ...inputFor("auth"), aclVersion: -1 }),
    ).toThrow(AuditInputError);
    expect(() =>
      createAuditEvent({
        ...inputFor("auth"),
        aggregate: { id: ids.aggregate, version: 0 },
      }),
    ).toThrow(AuditInputError);
  });

  test("Given bounded retention policy, when arbitrary days are parsed, then only 30 through 3650 are accepted", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 5000 }), (retentionDays) => {
        const result = AuditEventSchema.safeParse({
          ...inputFor("backup"),
          retentionDays,
        });
        expect(result.success).toBe(
          retentionDays >= 30 && retentionDays <= 3650,
        );
      }),
    );
  });
});
