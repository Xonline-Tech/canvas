import {
  AuditIdSchema,
  EventIdSchema,
  JsonValueSchema,
  OrgIdSchema,
  ProjectIdSchema,
  UUID_V7_LOWERCASE_PATTERN,
} from "@canvas/contracts";
import { z } from "zod";
import { AuditActorSchema } from "./envelope";
import { AUDIT_EVENT_ACTIONS } from "./event-actions";
import { AuditInputError, redactMetadata } from "./redaction";

export const DEFAULT_AUDIT_RETENTION_DAYS = 365 as const;
export const MIN_AUDIT_RETENTION_DAYS = 30 as const;
export const MAX_AUDIT_RETENTION_DAYS = 3650 as const;

const uuidV7Schema = z
  .uuidv7()
  .regex(UUID_V7_LOWERCASE_PATTERN)
  .brand("AuditAggregateId");
const occurredAtSchema = z.iso.datetime({ offset: true });
const outcomeSchema = z.union([
  z.literal("succeeded"),
  z.literal("denied"),
  z.literal("failed"),
]);
const baseEventSchema = z.object({
  auditId: AuditIdSchema,
  eventId: EventIdSchema,
  occurredAt: occurredAtSchema,
  actor: AuditActorSchema,
  scope: z
    .object({
      organizationId: OrgIdSchema,
      projectId: ProjectIdSchema.optional(),
    })
    .strict(),
  outcome: outcomeSchema,
  reason: z.string().trim().min(1).max(512),
  metadata: z.unknown(),
  aclVersion: z.number().int().nonnegative(),
  aggregate: z
    .object({ id: uuidV7Schema, version: z.number().int().positive() })
    .strict(),
  idempotencyKey: uuidV7Schema,
  retentionDays: z
    .number()
    .int()
    .min(MIN_AUDIT_RETENTION_DAYS)
    .max(MAX_AUDIT_RETENTION_DAYS)
    .default(DEFAULT_AUDIT_RETENTION_DAYS),
});

const variant = <const Class extends keyof typeof AUDIT_EVENT_ACTIONS>(
  eventClass: Class,
) =>
  baseEventSchema.extend({
    eventClass: z.literal(eventClass),
    action: z.enum(AUDIT_EVENT_ACTIONS[eventClass]),
  });

export const AuditEventSchema = z.discriminatedUnion("eventClass", [
  variant("auth"),
  variant("role"),
  variant("session"),
  variant("oidc"),
  variant("project"),
  variant("library"),
  variant("publication"),
  variant("provider"),
  variant("template"),
  variant("domain"),
  variant("plugin"),
  variant("signed_url"),
  variant("job"),
  variant("quota"),
  variant("deletion"),
  variant("restore"),
  variant("gc"),
  variant("backup"),
  variant("admin_override"),
]);

const persistedBaseEventSchema = baseEventSchema
  .omit({ metadata: true, retentionDays: true })
  .extend({
    metadata: JsonValueSchema.refine(
      (value) =>
        value !== null && !Array.isArray(value) && typeof value === "object",
    ),
    retentionUntil: occurredAtSchema,
  });
const persistedVariant = <const Class extends keyof typeof AUDIT_EVENT_ACTIONS>(
  eventClass: Class,
) =>
  persistedBaseEventSchema.extend({
    eventClass: z.literal(eventClass),
    action: z.enum(AUDIT_EVENT_ACTIONS[eventClass]),
  });
export const PersistedAuditEventSchema = z.discriminatedUnion("eventClass", [
  persistedVariant("auth"),
  persistedVariant("role"),
  persistedVariant("session"),
  persistedVariant("oidc"),
  persistedVariant("project"),
  persistedVariant("library"),
  persistedVariant("publication"),
  persistedVariant("provider"),
  persistedVariant("template"),
  persistedVariant("domain"),
  persistedVariant("plugin"),
  persistedVariant("signed_url"),
  persistedVariant("job"),
  persistedVariant("quota"),
  persistedVariant("deletion"),
  persistedVariant("restore"),
  persistedVariant("gc"),
  persistedVariant("backup"),
  persistedVariant("admin_override"),
]);

export type AuditEventInput = z.input<typeof AuditEventSchema>;
export type AuditEvent = Readonly<z.output<typeof PersistedAuditEventSchema>>;

const retentionUntil = (occurredAt: string, retentionDays: number): string => {
  const date = new Date(occurredAt);
  date.setUTCDate(date.getUTCDate() + retentionDays);
  return date.toISOString();
};

export const createAuditEvent = (input: unknown): AuditEvent => {
  const parsed = AuditEventSchema.safeParse(input);
  if (!parsed.success) throw new AuditInputError("invalid typed audit event");
  const { retentionDays, metadata, ...event } = parsed.data;
  const redacted = redactMetadata(metadata);
  if (
    redacted === null ||
    Array.isArray(redacted) ||
    typeof redacted !== "object"
  ) {
    throw new AuditInputError("audit metadata must be an object");
  }
  return Object.freeze(
    PersistedAuditEventSchema.parse({
      ...event,
      actor: Object.freeze(event.actor),
      scope: Object.freeze(event.scope),
      aggregate: Object.freeze(event.aggregate),
      metadata: redacted,
      retentionUntil: retentionUntil(event.occurredAt, retentionDays),
    }),
  );
};
