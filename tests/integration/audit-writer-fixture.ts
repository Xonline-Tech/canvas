import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import postgres, { type Sql } from "postgres";
import { runMigrations } from "../../packages/db/src/index";
import { startPostgresFixture } from "../../packages/testkit/src/postgres";

const root = resolve(import.meta.dir, "../..");
const migrationsFolder = resolve(root, "packages/db/drizzle");

export const auditId = (value: number): string =>
  `0198bb0b-d192-${(0x7000 + value).toString(16)}-8000-${value.toString(16).padStart(12, "0")}`;

export const auditEventInput = (
  eventClass: string,
  value: number,
  metadata: unknown = { targetId: auditId(value + 1000) },
) => ({
  auditId: auditId(value),
  eventId: auditId(value + 100),
  occurredAt: new Date(Date.UTC(2026, 7, 24, 12, value)).toISOString(),
  actor: { kind: "user" as const, id: auditId(1) },
  scope: { organizationId: auditId(2), projectId: auditId(3) },
  eventClass,
  outcome: "succeeded" as const,
  reason: "integration lifecycle transition",
  metadata,
  aclVersion: 7,
  aggregate: { id: auditId(value + 1000), version: 1 },
  idempotencyKey: auditId(value + 200),
  retentionDays: 365,
});

export type AuditWriterFixture = Readonly<{
  readonly owner: Sql;
  readonly writer: Sql;
  readonly stop: () => Promise<void>;
}>;

export const startAuditWriterFixture =
  async (): Promise<AuditWriterFixture> => {
    const fixture = await startPostgresFixture();
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    const owner = postgres(fixture.databaseUrl.reveal(), { max: 10 });
    const password = randomUUID().replaceAll("-", "");
    const escapedPassword = password.replaceAll("'", "''");
    await owner.unsafe(
      `create role canvas_audit_test_login login password '${escapedPassword}' in role canvas_audit_writer`,
    );
    await owner`
    create table audit_business_probe (
      id varchar(36) primary key,
      value text not null
    )
  `;
    await owner`
    create table audit_outbox_probe (
      id varchar(36) primary key,
      event_id varchar(36) not null
    )
  `;
    await owner`grant select, insert on audit_business_probe, audit_outbox_probe to canvas_audit_writer`;
    const writerUrl = new URL(fixture.databaseUrl.reveal());
    writerUrl.username = "canvas_audit_test_login";
    writerUrl.password = password;
    const writer = postgres(writerUrl.toString(), { max: 10 });
    return Object.freeze({
      owner,
      writer,
      stop: async () => {
        await writer.end({ timeout: 5 });
        await owner.end({ timeout: 5 });
        await fixture.stop();
      },
    });
  };
