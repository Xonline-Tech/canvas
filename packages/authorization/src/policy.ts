import { isRoleCapabilityAllowed } from "./matrix";
import {
  type AuthorizationDecision,
  type AuthorizationDenialReason,
  PUBLIC_AUTHORIZATION_DENIAL,
  ServiceAuthorizationRequestSchema,
  UserAuthorizationRequestSchema,
} from "./types";

const deny = (reason: AuthorizationDenialReason): AuthorizationDecision => ({
  kind: "deny",
  reason,
  publicError: PUBLIC_AUTHORIZATION_DENIAL,
});

export const authorize = (input: unknown): AuthorizationDecision => {
  const userParsed = UserAuthorizationRequestSchema.safeParse(input);
  if (userParsed.success) {
    const {
      actor,
      resource,
      organizationMembership,
      projectMembership,
      capability,
    } = userParsed.data;
    if (
      actor.orgId !== resource.orgId ||
      organizationMembership.userId !== actor.userId ||
      organizationMembership.orgId !== resource.orgId ||
      (projectMembership !== undefined &&
        (projectMembership.userId !== actor.userId ||
          projectMembership.orgId !== resource.orgId ||
          projectMembership.projectId !== resource.projectId))
    ) {
      return deny("scope_mismatch");
    }
    if (
      organizationMembership.status !== "active" ||
      (projectMembership !== undefined && projectMembership.status !== "active")
    ) {
      return deny("membership_inactive");
    }
    if (actor.aclVersion !== resource.aclVersion) return deny("stale_acl");
    if (actor.sessionVersion !== organizationMembership.currentSessionVersion) {
      return deny("stale_session");
    }
    if (projectMembership === undefined) {
      return actor.globalRole === "Admin"
        ? { kind: "allow" }
        : deny("membership_inactive");
    }
    return isRoleCapabilityAllowed({
      globalRole: actor.globalRole,
      projectRole: projectMembership.role,
      capability,
    })
      ? { kind: "allow" }
      : deny("capability_denied");
  }

  const serviceParsed = ServiceAuthorizationRequestSchema.safeParse(input);
  if (!serviceParsed.success) return deny("invalid_input");

  const { actor, resource, currentServiceVersion, capability } =
    serviceParsed.data;
  if (
    actor.orgId !== resource.orgId ||
    actor.projectId !== resource.projectId
  ) {
    return deny("scope_mismatch");
  }
  if (actor.aclVersion !== resource.aclVersion) return deny("stale_acl");
  if (actor.serviceVersion !== currentServiceVersion) {
    return deny("stale_service");
  }
  return isRoleCapabilityAllowed({
    globalRole: actor.globalRole,
    projectRole: actor.projectRole,
    capability,
  })
    ? { kind: "allow" }
    : deny("capability_denied");
};
