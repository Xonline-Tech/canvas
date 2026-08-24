import { describe, expect, test } from "bun:test";
import {
  createFixedClock,
  JsonValueSchema,
  REDACTION_MARKER,
  SecretValue,
} from "@canvas/contracts";
import {
  AuditActorSchema,
  AuditInputError,
  canonicalJson,
  createAuditDraft,
  createOutboxCommand,
} from "./index";

const ids = {
  event: "018f3b5a-0000-7000-8000-000000000001",
  command: "018f3b5a-0000-7000-8000-000000000002",
  actor: "018f3b5a-0000-7000-8000-000000000003",
  organization: "018f3b5a-0000-7000-8000-000000000004",
  project: "018f3b5a-0000-7000-8000-000000000005",
  aggregate: "018f3b5a-0000-7000-8000-000000000006",
} as const;

const input = {
  eventId: ids.event,
  actor: { kind: "user" as const, id: ids.actor },
  organizationId: ids.organization,
  projectId: ids.project,
  action: "membership.grant",
  outcome: "allowed" as const,
  reason: "policy matched",
  metadata: { role: "editor", secret: SecretValue.from("hidden") },
  aclVersion: 4,
};

describe("JsonValue baseline", () => {
  test("preserves current structural contract", () => {
    expect(
      JsonValueSchema.safeParse({ safe: [null, true, 3, "text"] }).success,
    ).toBe(true);
    expect(JsonValueSchema.safeParse({ __proto__: "blocked" }).success).toBe(
      true,
    );
  });
});

describe("audit redaction", () => {
  test("redacts SecretValue and rejects dangerous field names", () => {
    const draft = createAuditDraft(
      input,
      createFixedClock(new Date("2026-01-02T03:04:05.000Z")),
    );
    expect(draft.metadata).toEqual({
      role: "editor",
      secret: REDACTION_MARKER,
    });
    expect(() =>
      createAuditDraft({ ...input, metadata: { passWORD: "x" } }),
    ).toThrow(AuditInputError);
  });

  test("rejects credentialed URLs, oversized and deep metadata", () => {
    expect(() =>
      createAuditDraft({
        ...input,
        metadata: { link: "https://user:pass@example.com" },
      }),
    ).toThrow(AuditInputError);
    expect(() =>
      createAuditDraft({
        ...input,
        metadata: { link: "https://example.com/file?X-Amz-Signature=abc" },
      }),
    ).toThrow(AuditInputError);
    expect(() =>
      createAuditDraft({
        ...input,
        metadata: { api_key: "x" },
      }),
    ).toThrow(AuditInputError);
    expect(() =>
      createAuditDraft({ ...input, metadata: { text: "x".repeat(9000) } }),
    ).toThrow(AuditInputError);
    let deep: Record<string, unknown> = { value: "x" };
    for (let index = 0; index < 20; index += 1) deep = { child: deep };
    expect(() => createAuditDraft({ ...input, metadata: deep })).toThrow(
      AuditInputError,
    );
  });

  test("rejects recursive secret, auth, prompt, hash, cookie and URL corpus", () => {
    for (const metadata of [
      { nested: { password: "secret" } },
      { headers: [{ authorization: "Bearer abc" }] },
      { promptBody: "full private prompt" },
      { sha256Hash: "a".repeat(64) },
      { sessionCookie: "sid=secret" },
      { destination: "https://example.com/private" },
      { note: "Bearer abc.def.ghi" },
    ]) {
      expect(() => createAuditDraft({ ...input, metadata })).toThrow(
        AuditInputError,
      );
    }
  });

  test("accepts typed user, service, and system actors", () => {
    expect(AuditActorSchema.safeParse(input.actor).success).toBe(true);
    expect(
      createAuditDraft({
        ...input,
        actor: {
          kind: "service",
          id: "018f3b5a-0000-7000-8000-000000000009",
        },
      }).actor.kind,
    ).toBe("service");
    expect(
      createAuditDraft({
        ...input,
        actor: { kind: "system", id: "system" },
      }).actor,
    ).toEqual({ kind: "system", id: "system" });
  });

  test("canonicalizes metadata keys deterministically", () => {
    expect(canonicalJson({ z: 1, a: 2, "\u00e9": 3, e: 4 })).toBe(
      '{"a":2,"e":4,"z":1,"é":3}',
    );
  });

  test("returns immutable metadata", () => {
    const original = { role: "editor" };
    const draft = createAuditDraft({ ...input, metadata: original });
    original.role = "owner";
    expect(draft.metadata).toEqual({ role: "editor" });
    expect(Object.isFrozen(draft)).toBe(true);
    expect(Object.isFrozen(draft.metadata)).toBe(true);
  });

  test("rejects invalid injected timestamps", () => {
    expect(() =>
      createAuditDraft(input, { now: () => new Date(Number.NaN) }),
    ).toThrow(AuditInputError);
  });
});

describe("audit envelope and outbox", () => {
  test("creates a strict ID-only command", () => {
    const draft = createAuditDraft(input);
    const event = draft;
    const command = createOutboxCommand({
      commandId: ids.command,
      eventId: ids.event,
      topic: "audit.membership",
      aggregateId: ids.aggregate,
      aggregateVersion: 5,
      event,
    });
    expect(command).toEqual({
      commandId: ids.command,
      eventId: ids.event,
      topic: "audit.membership",
      aggregateId: ids.aggregate,
      aggregateVersion: 5,
    });
    expect(JSON.stringify(command)).not.toContain("editor");
  });
});
