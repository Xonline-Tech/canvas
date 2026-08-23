import {
  type AclVersion,
  planMembershipTransition,
} from "@canvas/authorization";
import {
  type ProjectId,
  type ProjectRole,
  ProjectRoleSchema,
  type UserId,
  UserIdSchema,
} from "@canvas/contracts";
import postgres, { type Sql, type TransactionSql } from "postgres";
import { requireAccess } from "./access";
import {
  type MemberListQuery,
  type MemberRecord,
  type ProjectActor,
  ProjectDomainError,
} from "./types";
export type MemberOperations = {
  readonly list: (
    actor: ProjectActor,
    projectId: ProjectId,
    query: MemberListQuery,
  ) => Promise<readonly MemberRecord[]>;
  readonly add: (
    actor: ProjectActor,
    projectId: ProjectId,
    userId: UserId,
    role: ProjectRole,
    expectedAclVersion: number,
  ) => Promise<readonly MemberRecord[]>;
  readonly change: (
    actor: ProjectActor,
    projectId: ProjectId,
    userId: UserId,
    role: ProjectRole,
    expectedAclVersion: number,
  ) => Promise<readonly MemberRecord[]>;
  readonly remove: (
    actor: ProjectActor,
    projectId: ProjectId,
    userId: UserId,
    expectedAclVersion: number,
  ) => Promise<readonly MemberRecord[]>;
};

function roster(
  sql: Sql,
  projectId: ProjectId,
): Promise<readonly MemberRecord[]>;
function roster(
  sql: TransactionSql,
  projectId: ProjectId,
): Promise<readonly MemberRecord[]>;
function roster(
  sql: Sql | TransactionSql,
  projectId: ProjectId,
): Promise<readonly MemberRecord[]> {
  return sql<
    readonly MemberRecord[]
  >`select user_id as "userId", role from project_members where project_id = ${projectId} order by user_id for update`;
}

export const createMemberOperations = (
  sql: Sql,
  now: () => string,
): MemberOperations => {
  const transition = async (
    actor: ProjectActor,
    projectId: ProjectId,
    expectedAclVersion: number,
    change:
      | {
          readonly kind: "add";
          readonly userId: UserId;
          readonly role: ProjectRole;
        }
      | {
          readonly kind: "change_role";
          readonly userId: UserId;
          readonly role: ProjectRole;
        }
      | { readonly kind: "remove"; readonly userId: UserId },
  ): Promise<readonly MemberRecord[]> => {
    try {
      return await sql.begin(async (transaction) => {
        const project = await requireAccess(
          transaction,
          actor,
          projectId,
          "project:manage_members",
          true,
        );
        const members = await roster(transaction, projectId);
        const decision = planMembershipTransition({
          state: {
            orgId: actor.orgId,
            projectId,
            aclVersion: project.aclVersion as AclVersion,
            members,
          },
          expectedAclVersion,
          transition: change,
        });
        if (decision.kind === "rejected")
          throw new ProjectDomainError("conflict", 409);
        switch (change.kind) {
          case "add":
            await transaction`insert into project_members (project_id, user_id, role, created_at, updated_at) values (${projectId}, ${UserIdSchema.parse(change.userId)}, ${ProjectRoleSchema.parse(change.role)}, ${now()}, ${now()})`;
            break;
          case "change_role":
            await transaction`update project_members set role = ${ProjectRoleSchema.parse(change.role)}, updated_at = ${now()} where project_id = ${projectId} and user_id = ${UserIdSchema.parse(change.userId)}`;
            break;
          case "remove":
            await transaction`delete from project_members where project_id = ${projectId} and user_id = ${UserIdSchema.parse(change.userId)}`;
            break;
        }
        await transaction`update projects set acl_version = ${decision.nextState.aclVersion}, updated_at = ${now()} where id = ${projectId}`;
        return decision.nextState.members;
      });
    } catch (error) {
      if (error instanceof postgres.PostgresError && error.code === "23503")
        throw new ProjectDomainError("invalid", 400);
      if (error instanceof postgres.PostgresError && error.code === "23505")
        throw new ProjectDomainError("conflict", 409);
      throw error;
    }
  };
  return {
    list: async (actor, projectId, query) => {
      const project = await requireAccess(
        sql,
        actor,
        projectId,
        "project:manage_members",
      );
      return sql<
        readonly MemberRecord[]
      >`select user_id as "userId", role from project_members where project_id = ${project.id} ${query.cursor === undefined ? sql`` : sql`and user_id > ${query.cursor}`} order by user_id limit ${query.limit}`;
    },
    add: (actor, projectId, userId, role, expectedAclVersion) =>
      transition(actor, projectId, expectedAclVersion, {
        kind: "add",
        userId,
        role,
      }),
    change: (actor, projectId, userId, role, expectedAclVersion) =>
      transition(actor, projectId, expectedAclVersion, {
        kind: "change_role",
        userId,
        role,
      }),
    remove: (actor, projectId, userId, expectedAclVersion) =>
      transition(actor, projectId, expectedAclVersion, {
        kind: "remove",
        userId,
      }),
  };
};
