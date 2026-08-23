import {
  OrgIdSchema,
  ProjectIdSchema,
  ProjectRoleSchema,
  UserIdSchema,
} from "@canvas/contracts";
import { z } from "zod";
import { type AclVersion, AclVersionSchema } from "./types";

export type ProjectMember = {
  readonly userId: z.infer<typeof UserIdSchema>;
  readonly role: z.infer<typeof ProjectRoleSchema>;
};

export type MembershipRoster = {
  readonly orgId: z.infer<typeof OrgIdSchema>;
  readonly projectId: z.infer<typeof ProjectIdSchema>;
  readonly aclVersion: AclVersion;
  readonly members: readonly ProjectMember[];
};

export const MembershipRosterSchema: z.ZodType<MembershipRoster> = z
  .object({
    orgId: OrgIdSchema,
    projectId: ProjectIdSchema,
    aclVersion: AclVersionSchema,
    members: z.array(
      z.object({ userId: UserIdSchema, role: ProjectRoleSchema }).strict(),
    ),
  })
  .strict();

export const MembershipTransitionSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("add"),
      userId: UserIdSchema,
      role: ProjectRoleSchema,
    })
    .strict(),
  z.object({ kind: z.literal("remove"), userId: UserIdSchema }).strict(),
  z
    .object({
      kind: z.literal("change_role"),
      userId: UserIdSchema,
      role: ProjectRoleSchema,
    })
    .strict(),
]);
export type MembershipTransition = Readonly<
  z.infer<typeof MembershipTransitionSchema>
>;

const MembershipTransitionRequestSchema = z
  .object({
    state: MembershipRosterSchema,
    expectedAclVersion: AclVersionSchema,
    transition: MembershipTransitionSchema,
  })
  .strict();

export type MembershipTransitionRejection =
  | "invalid_input"
  | "stale_acl"
  | "member_exists"
  | "member_missing"
  | "no_change"
  | "last_owner";

export type MembershipTransitionDecision =
  | { readonly kind: "accepted"; readonly nextState: MembershipRoster }
  | {
      readonly kind: "rejected";
      readonly reason: MembershipTransitionRejection;
    };

const accepted = (
  state: MembershipRoster,
  members: readonly ProjectMember[],
): MembershipTransitionDecision => ({
  kind: "accepted",
  nextState: {
    orgId: state.orgId,
    projectId: state.projectId,
    aclVersion: AclVersionSchema.parse(state.aclVersion + 1),
    members,
  },
});

export const planMembershipTransition = (
  input: unknown,
): MembershipTransitionDecision => {
  const parsed = MembershipTransitionRequestSchema.safeParse(input);
  if (!parsed.success) return { kind: "rejected", reason: "invalid_input" };

  const { state, expectedAclVersion, transition } = parsed.data;
  if (state.aclVersion !== expectedAclVersion) {
    return { kind: "rejected", reason: "stale_acl" };
  }

  const existing = state.members.find(
    (member) => member.userId === transition.userId,
  );
  switch (transition.kind) {
    case "add":
      return existing === undefined
        ? accepted(state, [
            ...state.members,
            { userId: transition.userId, role: transition.role },
          ])
        : { kind: "rejected", reason: "member_exists" };
    case "remove":
      if (existing === undefined) {
        return { kind: "rejected", reason: "member_missing" };
      }
      if (
        existing.role === "Owner" &&
        state.members.filter((member) => member.role === "Owner").length === 1
      ) {
        return { kind: "rejected", reason: "last_owner" };
      }
      return accepted(
        state,
        state.members.filter((member) => member.userId !== transition.userId),
      );
    case "change_role":
      if (existing === undefined) {
        return { kind: "rejected", reason: "member_missing" };
      }
      if (existing.role === transition.role) {
        return { kind: "rejected", reason: "no_change" };
      }
      if (
        existing.role === "Owner" &&
        transition.role !== "Owner" &&
        state.members.filter((member) => member.role === "Owner").length === 1
      ) {
        return { kind: "rejected", reason: "last_owner" };
      }
      return accepted(
        state,
        state.members.map((member) =>
          member.userId === transition.userId
            ? { userId: member.userId, role: transition.role }
            : member,
        ),
      );
  }
};
