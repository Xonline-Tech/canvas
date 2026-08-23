import { expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  AclVersionSchema,
  type MembershipRoster,
  planMembershipTransition,
} from "../../packages/authorization/src/index";
import {
  OrgIdSchema,
  ProjectIdSchema,
  UserIdSchema,
} from "../../packages/contracts/src/index";

const orgId = OrgIdSchema.parse("018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4");
const projectId = ProjectIdSchema.parse("018f22e2-7c4f-7ccf-b8f2-f31d5c8498f5");
const firstUserId = UserIdSchema.parse("018f22e2-7c4f-7ccf-b8f2-f31d5c8498f6");
const secondUserId = UserIdSchema.parse("018f22e2-7c4f-7ccf-b8f2-f31d5c8498f7");
const thirdUserId = UserIdSchema.parse("018f22e2-7c4f-7ccf-b8f2-f31d5c8498f8");

const roster = (aclVersion: number): MembershipRoster => ({
  orgId,
  projectId,
  aclVersion: AclVersionSchema.parse(aclVersion),
  members: [
    { userId: firstUserId, role: "Owner" },
    { userId: secondUserId, role: "Owner" },
    { userId: thirdUserId, role: "Viewer" },
  ],
});

test("@canvas/authorization plans add remove and role changes with one ACL increment", () => {
  // Given
  const base = roster(7);
  const transitions = [
    {
      state: base,
      expectedAclVersion: 7,
      transition: { kind: "change_role", userId: firstUserId, role: "Editor" },
    },
    {
      state: base,
      expectedAclVersion: 7,
      transition: { kind: "remove", userId: thirdUserId },
    },
  ] as const;

  // When / Then
  for (const input of transitions) {
    const decision = planMembershipTransition(input);
    expect(decision.kind).toBe("accepted");
    if (decision.kind === "accepted") {
      expect(decision.nextState.aclVersion).toBe(8);
    }
  }
  const added = planMembershipTransition({
    state: { ...base, members: base.members.slice(0, 2) },
    expectedAclVersion: 7,
    transition: { kind: "add", userId: thirdUserId, role: "Viewer" },
  });
  expect(added).toMatchObject({
    kind: "accepted",
    nextState: { aclVersion: 8 },
  });
});

test("@canvas/authorization rejects removing or demoting the last Owner", () => {
  // Given
  const oneOwner = {
    ...roster(7),
    members: [
      { userId: firstUserId, role: "Owner" },
      { userId: thirdUserId, role: "Viewer" },
    ],
  } as const;
  const before = structuredClone(oneOwner);

  // When / Then
  for (const transition of [
    { kind: "remove", userId: firstUserId },
    { kind: "change_role", userId: firstUserId, role: "Editor" },
  ] as const) {
    expect(
      planMembershipTransition({
        state: oneOwner,
        expectedAclVersion: 7,
        transition,
      }),
    ).toEqual({ kind: "rejected", reason: "last_owner" });
  }
  expect(oneOwner).toEqual(before);
});

test("@canvas/authorization rejects stale transition versions and malformed input", () => {
  // Given
  const state = roster(7);

  // When / Then
  expect(
    planMembershipTransition({
      state,
      expectedAclVersion: 6,
      transition: { kind: "remove", userId: thirdUserId },
    }),
  ).toEqual({ kind: "rejected", reason: "stale_acl" });
  expect(planMembershipTransition({ aclVersion: 0, role: "Root" })).toEqual({
    kind: "rejected",
    reason: "invalid_input",
  });
});

test("@canvas/authorization transition planning is pure for safe inputs", () => {
  // Given / When / Then
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 10_000 }), (version) => {
      const state = roster(version);
      const before = structuredClone(state);
      const decision = planMembershipTransition({
        state,
        expectedAclVersion: version,
        transition: {
          kind: "change_role",
          userId: firstUserId,
          role: "Editor",
        },
      });

      expect(state).toEqual(before);
      expect(decision.kind).toBe("accepted");
      if (decision.kind === "accepted") {
        expect(decision.nextState.aclVersion).toBe(version + 1);
      }
    }),
    { numRuns: 100 },
  );
});
