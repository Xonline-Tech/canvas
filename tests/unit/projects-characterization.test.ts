import { expect, test } from "bun:test";
import {
  authorize,
  planMembershipTransition,
} from "../../packages/authorization/src/index";

const orgId = "0198bb0b-d192-7000-8000-000000000101";
const projectId = "0198bb0b-d192-7000-8000-000000000102";
const userId = "0198bb0b-d192-7000-8000-000000000103";

test("Given Task5 policy, when an Editor manages members, then authorization denies it", () => {
  const decision = authorize({
    actor: {
      kind: "user",
      userId,
      orgId,
      globalRole: "Member",
      aclVersion: 1,
      sessionVersion: 1,
    },
    resource: { orgId, projectId, aclVersion: 1 },
    organizationMembership: {
      status: "active",
      userId,
      orgId,
      currentSessionVersion: 1,
    },
    projectMembership: {
      status: "active",
      userId,
      orgId,
      projectId,
      role: "Editor",
    },
    capability: "project:manage_members",
  });
  expect(decision).toMatchObject({ kind: "deny", reason: "capability_denied" });
  if (decision.kind === "deny") {
    expect(decision.publicError).toEqual({
      ok: false,
      error: { code: "authorization", message: "Access denied" },
    });
  }
});

test("Given one Owner, when removing that Owner, then Task5 planner preserves the invariant", () => {
  const decision = planMembershipTransition({
    state: {
      orgId,
      projectId,
      aclVersion: 1,
      members: [{ userId, role: "Owner" }],
    },
    expectedAclVersion: 1,
    transition: { kind: "remove", userId },
  });
  expect(decision).toEqual({ kind: "rejected", reason: "last_owner" });
});
