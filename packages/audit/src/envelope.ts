import type { Clock, JsonValue } from "@canvas/contracts";
import {
  AuditIdSchema,
  EventIdSchema,
  OrgIdSchema,
  ProjectIdSchema,
  systemClock,
  UserIdSchema,
  UUID_V7_LOWERCASE_PATTERN,
} from "@canvas/contracts";
import { z } from "zod";
import { AuditInputError, redactMetadata } from "./redaction";

const actionSchema = z
  .string()
  .min(3)
  .max(128)
  .regex(/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/);
const outcomeSchema = z.union([
  z.literal("allowed"),
  z.literal("denied"),
  z.literal("failed"),
]);
const ServiceActorIdSchema = z
  .uuidv7()
  .regex(UUID_V7_LOWERCASE_PATTERN)
  .brand("AuditServiceActorId");

export const AuditActorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("user"), id: UserIdSchema }).strict(),
  z.object({ kind: z.literal("service"), id: ServiceActorIdSchema }).strict(),
  z.object({ kind: z.literal("system"), id: z.literal("system") }).strict(),
]);
export type AuditActor = Readonly<z.infer<typeof AuditActorSchema>>;

export type AuditDraft = Readonly<{
  readonly eventId: z.infer<typeof EventIdSchema>;
  readonly occurredAt: string;
  readonly actor: AuditActor;
  readonly organizationId: z.infer<typeof OrgIdSchema>;
  readonly projectId: z.infer<typeof ProjectIdSchema>;
  readonly action: string;
  readonly outcome: z.infer<typeof outcomeSchema>;
  readonly reason: string;
  readonly metadata: Readonly<JsonValue>;
  readonly aclVersion: number;
}>;

type AuditInput = Readonly<{
  readonly eventId: string;
  readonly actor: Readonly<{
    readonly kind: "user" | "service" | "system";
    readonly id: string;
  }>;
  readonly organizationId: string;
  readonly projectId: string;
  readonly action: string;
  readonly outcome: "allowed" | "denied" | "failed";
  readonly reason: string;
  readonly metadata: unknown;
  readonly aclVersion: number;
}>;

export const createAuditDraft = (
  input: AuditInput,
  clock: Clock = systemClock,
): AuditDraft => {
  const eventId = EventIdSchema.safeParse(input.eventId);
  const actor = AuditActorSchema.safeParse(input.actor);
  const organizationId = OrgIdSchema.safeParse(input.organizationId);
  const projectId = ProjectIdSchema.safeParse(input.projectId);
  const action = actionSchema.safeParse(input.action);
  const outcome = outcomeSchema.safeParse(input.outcome);
  if (
    !eventId.success ||
    !actor.success ||
    !organizationId.success ||
    !projectId.success ||
    !action.success ||
    !outcome.success ||
    !Number.isSafeInteger(input.aclVersion) ||
    input.aclVersion < 0 ||
    input.reason.length > 512
  ) {
    throw new AuditInputError("invalid audit envelope field");
  }
  const timestamp = clock.now();
  if (!Number.isFinite(timestamp.getTime()))
    throw new AuditInputError("invalid audit timestamp");
  const occurredAt = timestamp.toISOString();
  return Object.freeze({
    eventId: eventId.data,
    occurredAt,
    actor: Object.freeze(actor.data),
    organizationId: organizationId.data,
    projectId: projectId.data,
    action: action.data,
    outcome: outcome.data,
    reason: input.reason,
    metadata: redactMetadata(input.metadata),
    aclVersion: input.aclVersion,
  });
};

export type OutboxCommand = Readonly<{
  readonly commandId: z.infer<typeof AuditIdSchema>;
  readonly eventId: z.infer<typeof EventIdSchema>;
  readonly topic: string;
  readonly aggregateId: string;
  readonly aggregateVersion: number;
}>;

type OutboxInput = Readonly<OutboxCommand & { readonly event: AuditDraft }>;

export const createOutboxCommand = (input: OutboxInput): OutboxCommand => {
  const commandId = AuditIdSchema.safeParse(input.commandId);
  const eventId = EventIdSchema.safeParse(input.eventId);
  if (
    !commandId.success ||
    !eventId.success ||
    input.event.eventId !== eventId.data ||
    !/^audit\.[a-z][a-z0-9_.]+$/.test(input.topic) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      input.aggregateId,
    ) ||
    !Number.isSafeInteger(input.aggregateVersion) ||
    input.aggregateVersion < 1
  )
    throw new AuditInputError("invalid ID-only outbox command");
  return Object.freeze({
    commandId: commandId.data,
    eventId: eventId.data,
    topic: input.topic,
    aggregateId: input.aggregateId,
    aggregateVersion: input.aggregateVersion,
  });
};
