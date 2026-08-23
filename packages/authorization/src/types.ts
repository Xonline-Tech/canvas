import {
  type ApiErrorEnvelope,
  CapabilitySchema,
  GlobalRoleSchema,
  OrgIdSchema,
  ProjectIdSchema,
  ProjectRoleSchema,
  UserIdSchema,
  UUID_V7_LOWERCASE_PATTERN,
} from "@canvas/contracts";
import { z } from "zod";

export const AclVersionSchema = z.number().int().positive().brand("AclVersion");
export type AclVersion = z.infer<typeof AclVersionSchema>;

export const SessionVersionSchema = z
  .number()
  .int()
  .positive()
  .brand("SessionVersion");
export type SessionVersion = z.infer<typeof SessionVersionSchema>;

export const ServiceVersionSchema = z
  .number()
  .int()
  .positive()
  .brand("ServiceVersion");
export type ServiceVersion = z.infer<typeof ServiceVersionSchema>;

export const ServiceActorIdSchema = z
  .uuidv7()
  .regex(UUID_V7_LOWERCASE_PATTERN)
  .brand("ServiceActorId");
export type ServiceActorId = z.infer<typeof ServiceActorIdSchema>;

export const UserActorContextSchema = z
  .object({
    kind: z.literal("user"),
    userId: UserIdSchema,
    orgId: OrgIdSchema,
    globalRole: GlobalRoleSchema,
    aclVersion: AclVersionSchema,
    sessionVersion: SessionVersionSchema,
  })
  .strict();

export const ServiceActorContextSchema = z
  .object({
    kind: z.literal("service"),
    serviceId: ServiceActorIdSchema,
    orgId: OrgIdSchema,
    projectId: ProjectIdSchema,
    globalRole: GlobalRoleSchema,
    projectRole: ProjectRoleSchema,
    aclVersion: AclVersionSchema,
    serviceVersion: ServiceVersionSchema,
  })
  .strict();

export const ActorContextSchema = z.discriminatedUnion("kind", [
  UserActorContextSchema,
  ServiceActorContextSchema,
]);
export type ActorContext = Readonly<z.infer<typeof ActorContextSchema>>;

export const AuthorizationResourceSchema = z
  .object({
    orgId: OrgIdSchema,
    projectId: ProjectIdSchema,
    aclVersion: AclVersionSchema,
  })
  .strict();
export type AuthorizationResource = Readonly<
  z.infer<typeof AuthorizationResourceSchema>
>;

const organizationMembershipFields = {
  userId: UserIdSchema,
  orgId: OrgIdSchema,
  currentSessionVersion: SessionVersionSchema,
} as const;

export const OrganizationMembershipSchema = z.discriminatedUnion("status", [
  z
    .object({ status: z.literal("active"), ...organizationMembershipFields })
    .strict(),
  z
    .object({ status: z.literal("inactive"), ...organizationMembershipFields })
    .strict(),
  z
    .object({ status: z.literal("removed"), ...organizationMembershipFields })
    .strict(),
]);
export type OrganizationMembership = Readonly<
  z.infer<typeof OrganizationMembershipSchema>
>;

const projectMembershipFields = {
  userId: UserIdSchema,
  orgId: OrgIdSchema,
  projectId: ProjectIdSchema,
} as const;

export const ProjectMembershipSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("active"),
      ...projectMembershipFields,
      role: ProjectRoleSchema,
    })
    .strict(),
  z
    .object({ status: z.literal("inactive"), ...projectMembershipFields })
    .strict(),
  z
    .object({ status: z.literal("removed"), ...projectMembershipFields })
    .strict(),
]);
export type ProjectMembership = Readonly<
  z.infer<typeof ProjectMembershipSchema>
>;

export const UserAuthorizationRequestSchema = z
  .object({
    actor: UserActorContextSchema,
    resource: AuthorizationResourceSchema,
    organizationMembership: OrganizationMembershipSchema,
    projectMembership: ProjectMembershipSchema.optional(),
    capability: CapabilitySchema,
  })
  .strict();

export const ServiceAuthorizationRequestSchema = z
  .object({
    actor: ServiceActorContextSchema,
    resource: AuthorizationResourceSchema,
    currentServiceVersion: ServiceVersionSchema,
    capability: CapabilitySchema,
  })
  .strict();

export const AuthorizationRequestSchema = z.union([
  UserAuthorizationRequestSchema,
  ServiceAuthorizationRequestSchema,
]);
export type AuthorizationRequest = Readonly<
  z.infer<typeof AuthorizationRequestSchema>
>;

export const AUTHORIZATION_DENIAL_REASONS = [
  "invalid_input",
  "scope_mismatch",
  "membership_inactive",
  "stale_acl",
  "stale_session",
  "stale_service",
  "capability_denied",
] as const;
export type AuthorizationDenialReason =
  (typeof AUTHORIZATION_DENIAL_REASONS)[number];

export const PUBLIC_AUTHORIZATION_DENIAL = Object.freeze({
  ok: false,
  error: Object.freeze({ code: "authorization", message: "Access denied" }),
}) satisfies ApiErrorEnvelope;

export type AuthorizationDecision =
  | { readonly kind: "allow" }
  | {
      readonly kind: "deny";
      readonly reason: AuthorizationDenialReason;
      readonly publicError: typeof PUBLIC_AUTHORIZATION_DENIAL;
    };
