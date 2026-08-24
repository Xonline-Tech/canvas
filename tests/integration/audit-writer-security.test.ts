import { expect, test } from "bun:test";
import { SecretValue } from "@canvas/contracts";
import {
  AuditInputError,
  AuditIntegrityError,
  canonicalJson,
  createAuditEvent,
  verifyStoredAuditIntegrity,
  writeAuditStandalone,
} from "../../packages/audit/src/index";
import {
  auditEventInput,
  auditId,
  startAuditWriterFixture,
} from "./audit-writer-fixture";

test("Given secret and URL metadata, when writing, then dangerous values never reach PostgreSQL", async () => {
  const context = await startAuditWriterFixture();
  try {
    const safe = createAuditEvent({
      ...auditEventInput("signed_url", 400, {
        objectId: "0198bb0b-d192-7000-8000-000000000099",
        expiresInSeconds: 60,
        secret: SecretValue.from("must-not-persist"),
      }),
      action: "signed_url.issued",
    });
    await writeAuditStandalone(context.writer, safe);
    for (const metadata of [
      { signedUrl: "https://example.test/x?X-Amz-Signature=secret" },
      { prompt: "full prompt" },
      { nested: { passwordHash: "secret" } },
      { header: "Bearer abc.def.ghi" },
      { destination: "https://example.test/private" },
    ]) {
      expect(() =>
        createAuditEvent({
          ...auditEventInput("signed_url", 401, metadata),
          action: "signed_url.issued",
        }),
      ).toThrow(AuditInputError);
    }
    const raw = await context.owner<{ readonly body: string }[]>`
      select row_to_json(audit_records)::text as body from audit_records
    `;
    expect(raw[0]?.body).toContain("[REDACTED]");
    expect(raw[0]?.body).not.toContain("must-not-persist");
    expect(raw[0]?.body).not.toContain("https://");
    expect(raw[0]?.body).not.toContain("full prompt");
  } finally {
    await context.stop();
  }
});

test("Given the restricted writer, when direct row bytes and escalation are attempted, then only constrained append functions remain available", async () => {
  const context = await startAuditWriterFixture();
  try {
    const event = createAuditEvent({
      ...auditEventInput("auth", 450),
      action: "auth.login",
    });
    await writeAuditStandalone(context.writer, event);
    const directEvent = createAuditEvent({
      ...auditEventInput("auth", 451),
      action: "auth.login",
    });
    const directCanonical = canonicalJson({
      aclVersion: directEvent.aclVersion,
      action: directEvent.action,
      actorId: directEvent.actor.id,
      actorKind: directEvent.actor.kind,
      aggregateId: directEvent.aggregate.id,
      aggregateVersion: directEvent.aggregate.version,
      auditId: directEvent.auditId,
      eventClass: directEvent.eventClass,
      eventId: directEvent.eventId,
      idempotencyKey: directEvent.idempotencyKey,
      metadata: directEvent.metadata,
      occurredAt: directEvent.occurredAt,
      organizationId: directEvent.scope.organizationId,
      outcome: directEvent.outcome,
      projectId: directEvent.scope.projectId ?? null,
      reason: directEvent.reason,
      retentionUntil: directEvent.retentionUntil,
    });
    await expect(
      context.writer`
        insert into audit_records (
          sequence, audit_id, event_id, occurred_at, actor_kind, actor_id,
          organization_id, project_id, event_class, action, outcome, reason,
          metadata, acl_version, aggregate_id, aggregate_version, idempotency_key,
          canonical_bytes, previous_hash, current_hash, retention_until
        ) values (
          999, ${directEvent.auditId}, ${directEvent.eventId}, ${directEvent.occurredAt},
          ${directEvent.actor.kind}, ${directEvent.actor.id},
          ${directEvent.scope.organizationId}, ${directEvent.scope.projectId ?? null},
          ${directEvent.eventClass}, ${directEvent.action}, ${directEvent.outcome},
          ${directEvent.reason}, ${context.writer.json(directEvent.metadata)},
          ${directEvent.aclVersion}, ${directEvent.aggregate.id},
          ${directEvent.aggregate.version}, ${directEvent.idempotencyKey},
          ${` \n${directCanonical}\n `}, ${"f".repeat(64)}, ${"e".repeat(64)},
          ${directEvent.retentionUntil}
        )
      `.execute(),
    ).rejects.toThrow();
    await expect(
      context.owner`
        insert into audit_records (
          sequence, audit_id, event_id, occurred_at, actor_kind, actor_id,
          organization_id, project_id, event_class, action, outcome, reason,
          metadata, acl_version, aggregate_id, aggregate_version, idempotency_key,
          canonical_bytes, previous_hash, current_hash, retention_until
        ) values (
          999, ${directEvent.auditId}, ${directEvent.eventId}, ${directEvent.occurredAt},
          ${directEvent.actor.kind}, ${directEvent.actor.id},
          ${directEvent.scope.organizationId}, ${directEvent.scope.projectId ?? null},
          ${directEvent.eventClass}, ${directEvent.action}, ${directEvent.outcome},
          ${directEvent.reason}, ${context.owner.json(directEvent.metadata)},
          ${directEvent.aclVersion}, ${directEvent.aggregate.id},
          ${directEvent.aggregate.version}, ${directEvent.idempotencyKey},
          ${directCanonical}, ${"f".repeat(64)}, ${"e".repeat(64)},
          ${directEvent.retentionUntil}
        )
      `.execute(),
    ).rejects.toThrow();
    for (const sql of [
      context.writer`update audit_records set reason = 'changed'`,
      context.writer`delete from audit_records`,
      context.writer`truncate audit_records`,
      context.owner`update audit_records set reason = 'changed'`,
      context.owner`delete from audit_records`,
      context.owner`truncate audit_records`,
      context.writer`grant canvas_audit_writer to canvas_audit_test_login`,
      context.writer`alter function public.canvas_audit_append_event(jsonb) owner to canvas_audit_test_login`,
    ]) {
      await expect(sql.execute()).rejects.toThrow();
    }
    const grants = await context.owner<
      { readonly table_name: string; readonly privilege_type: string }[]
    >`
      select table_name, privilege_type
      from information_schema.role_table_grants
      where grantee = 'canvas_audit_writer'
        and table_name in ('audit_records', 'audit_checkpoints', 'audit_retention_holds')
      order by table_name, privilege_type
    `;
    expect(grants).toEqual([
      { table_name: "audit_checkpoints", privilege_type: "SELECT" },
      { table_name: "audit_records", privilege_type: "SELECT" },
      { table_name: "audit_retention_holds", privilege_type: "SELECT" },
    ]);
    const routines = await context.owner<
      {
        readonly event: boolean;
        readonly checkpoint: boolean;
        readonly hold: boolean;
      }[]
    >`
      select
        has_function_privilege('canvas_audit_writer', 'public.canvas_audit_append_event(jsonb)', 'EXECUTE') as event,
        has_function_privilege('canvas_audit_writer', 'public.canvas_audit_append_checkpoint(text,text)', 'EXECUTE') as checkpoint,
        has_function_privilege('canvas_audit_writer', 'public.canvas_audit_append_hold(jsonb)', 'EXECUTE') as hold
    `;
    expect(routines).toEqual([{ event: true, checkpoint: true, hold: true }]);
    expect(auditId(451)).toBe(directEvent.auditId);
  } finally {
    await context.stop();
  }
});

test("Given superuser row tampering, when integrity is verified, then metadata and hash drift are detected", async () => {
  const context = await startAuditWriterFixture();
  try {
    const event = createAuditEvent({
      ...auditEventInput("project", 480),
      action: "project.created",
    });
    await writeAuditStandalone(context.writer, event);
    await expect(
      context.owner.begin(async (transaction) => {
        await transaction`set local session_replication_role = replica`;
        await transaction`
          update audit_records set metadata = '{"changed":true}'::jsonb
          where event_id = ${event.eventId}
        `;
        await verifyStoredAuditIntegrity(transaction);
      }),
    ).rejects.toBeInstanceOf(AuditIntegrityError);
  } finally {
    await context.stop();
  }
});
