import { expect, test } from "bun:test";
import {
  ActorContextSchema,
  authorize,
  PUBLIC_AUTHORIZATION_DENIAL,
  ServiceActorIdSchema,
} from "../../packages/authorization/src/index";
import {
  OrgIdSchema,
  ProjectIdSchema,
  UserIdSchema,
} from "../../packages/contracts/src/index";

const orgId = OrgIdSchema.parse("018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4");
const otherOrgId = OrgIdSchema.parse("018f22e2-7c4f-7ccf-b8f2-f31d5c8498f5");
const projectId = ProjectIdSchema.parse("018f22e2-7c4f-7ccf-b8f2-f31d5c8498f6");
const otherProjectId = ProjectIdSchema.parse(
  "018f22e2-7c4f-7ccf-b8f2-f31d5c8498f7",
);
const userId = UserIdSchema.parse("018f22e2-7c4f-7ccf-b8f2-f31d5c8498f8");
const serviceId = ServiceActorIdSchema.parse(
  "018f22e2-7c4f-7ccf-b8f2-f31d5c8498f9",
);

const activeOwnerRequest = {
  actor: {
    kind: "user",
    userId,
    orgId,
    globalRole: "Member",
    aclVersion: 4,
    sessionVersion: 3,
  },
  resource: { orgId, projectId, aclVersion: 4 },
  organizationMembership: {
    status: "active",
    userId,
    orgId,
    currentSessionVersion: 3,
  },
  projectMembership: {
    status: "active",
    userId,
    orgId,
    projectId,
    role: "Owner",
  },
  capability: "canvas:write",
} as const;

test("@canvas/authorization parses typed user and service actor contexts", () => {
  // Given
  const userActor = activeOwnerRequest.actor;
  const serviceActor = {
    kind: "service",
    serviceId,
    orgId,
    projectId,
    globalRole: "Member",
    projectRole: "Editor",
    aclVersion: 4,
    serviceVersion: 2,
  } as const;

  // When / Then
  expect(ActorContextSchema.safeParse(userActor).success).toBe(true);
  expect(ActorContextSchema.safeParse(serviceActor).success).toBe(true);
  expect(
    ActorContextSchema.safeParse({ ...userActor, globalRole: "Root" }).success,
  ).toBe(false);
  expect(
    ActorContextSchema.safeParse({ ...serviceActor, serviceVersion: 0 })
      .success,
  ).toBe(false);
});

test("@canvas/authorization allows Owner writes and denies Viewer writes", () => {
  // Given / When
  const ownerDecision = authorize(activeOwnerRequest);
  const viewerDecision = authorize({
    ...activeOwnerRequest,
    projectMembership: {
      ...activeOwnerRequest.projectMembership,
      role: "Viewer",
    },
  });

  // Then
  expect(ownerDecision).toEqual({ kind: "allow" });
  expect(viewerDecision).toEqual({
    kind: "deny",
    reason: "capability_denied",
    publicError: PUBLIC_AUTHORIZATION_DENIAL,
  });
});

test("@canvas/authorization Admin bypasses project membership but Member does not", () => {
  // Given
  const withoutProjectMembership = {
    ...activeOwnerRequest,
    projectMembership: undefined,
    capability: "provider:manage",
  } as const;

  // When / Then
  expect(
    authorize({
      ...withoutProjectMembership,
      actor: { ...withoutProjectMembership.actor, globalRole: "Admin" },
    }),
  ).toEqual({ kind: "allow" });
  expect(authorize(withoutProjectMembership)).toEqual({
    kind: "deny",
    reason: "membership_inactive",
    publicError: PUBLIC_AUTHORIZATION_DENIAL,
  });
});

test("@canvas/authorization denies inactive organization members", () => {
  // Given / When
  const decision = authorize({
    ...activeOwnerRequest,
    organizationMembership: {
      ...activeOwnerRequest.organizationMembership,
      status: "inactive",
    },
  });

  // Then
  expect(decision).toEqual({
    kind: "deny",
    reason: "membership_inactive",
    publicError: PUBLIC_AUTHORIZATION_DENIAL,
  });
});

test("@canvas/authorization denies removed members without disclosure", () => {
  // Given / When
  const decision = authorize({
    ...activeOwnerRequest,
    projectMembership: {
      status: "removed",
      userId,
      orgId,
      projectId,
    },
  });

  // Then
  expect(decision).toEqual({
    kind: "deny",
    reason: "membership_inactive",
    publicError: PUBLIC_AUTHORIZATION_DENIAL,
  });
});

test("@canvas/authorization denies stale ACL and session versions", () => {
  // Given
  const staleAcl = {
    ...activeOwnerRequest,
    actor: { ...activeOwnerRequest.actor, aclVersion: 3 },
  };
  const staleSession = {
    ...activeOwnerRequest,
    actor: { ...activeOwnerRequest.actor, sessionVersion: 2 },
  };

  // When / Then
  expect(authorize(staleAcl)).toMatchObject({
    kind: "deny",
    reason: "stale_acl",
    publicError: PUBLIC_AUTHORIZATION_DENIAL,
  });
  expect(authorize(staleSession)).toMatchObject({
    kind: "deny",
    reason: "stale_session",
    publicError: PUBLIC_AUTHORIZATION_DENIAL,
  });
});

test("@canvas/authorization denies ID substitution with the same public envelope", () => {
  // Given
  const substitutedRequests = [
    {
      ...activeOwnerRequest,
      resource: { ...activeOwnerRequest.resource, orgId: otherOrgId },
    },
    {
      ...activeOwnerRequest,
      projectMembership: {
        ...activeOwnerRequest.projectMembership,
        projectId: otherProjectId,
      },
    },
  ];

  // When / Then
  for (const request of substitutedRequests) {
    expect(authorize(request)).toEqual({
      kind: "deny",
      reason: "scope_mismatch",
      publicError: PUBLIC_AUTHORIZATION_DENIAL,
    });
  }
});

test("@canvas/authorization denies stale service actors and malformed input", () => {
  // Given
  const staleServiceRequest = {
    actor: {
      kind: "service",
      serviceId,
      orgId,
      projectId,
      globalRole: "Member",
      projectRole: "Editor",
      aclVersion: 4,
      serviceVersion: 2,
    },
    resource: { orgId, projectId, aclVersion: 4 },
    currentServiceVersion: 3,
    capability: "generation:submit",
  } as const;

  // When / Then
  expect(authorize(staleServiceRequest)).toEqual({
    kind: "deny",
    reason: "stale_service",
    publicError: PUBLIC_AUTHORIZATION_DENIAL,
  });
  expect(authorize({ role: "Unknown", aclVersion: 0 })).toEqual({
    kind: "deny",
    reason: "invalid_input",
    publicError: PUBLIC_AUTHORIZATION_DENIAL,
  });
});
