import {
  type AclVersion,
  authorize,
  type SessionVersion,
} from "@canvas/authorization";
import {
  type Capability,
  OrgIdSchema,
  type ProjectId,
  ProjectIdSchema,
  type ProjectRole,
} from "@canvas/contracts";
import type { Sql, TransactionSql } from "postgres";
import {
  type ProjectActor,
  ProjectDomainError,
  type ProjectRecord,
} from "./types";

type AccessRow = ProjectRecord & {
  readonly role: ProjectRole | null;
  readonly disabled: boolean;
  readonly currentSessionVersion: number;
};

export function requireAccess(
  sql: Sql,
  actor: ProjectActor,
  projectId: ProjectId,
  capability: Capability,
  lock?: boolean,
): Promise<ProjectRecord>;
export function requireAccess(
  sql: TransactionSql,
  actor: ProjectActor,
  projectId: ProjectId,
  capability: Capability,
  lock?: boolean,
): Promise<ProjectRecord>;
export async function requireAccess(
  sql: Sql | TransactionSql,
  actor: ProjectActor,
  projectId: ProjectId,
  capability: Capability,
  lock = false,
): Promise<ProjectRecord> {
  const rows = await sql<readonly AccessRow[]>`
    select p.id, p.organization_id as "organizationId", p.name, p.slug,
      p.acl_version as "aclVersion", p.archived_at as "archivedAt", p.deleted_at as "deletedAt",
      p.created_at as "createdAt", p.updated_at as "updatedAt", pm.role,
      u.disabled, u.session_version as "currentSessionVersion"
    from projects p
    join "user" u on u.id = ${actor.userId}
    left join project_members pm on pm.project_id = p.id and pm.user_id = ${actor.userId}
    where p.id = ${projectId} and p.organization_id = ${actor.orgId} and p.deleted_at is null
    ${lock ? sql`for update of p` : sql``}
  `;
  const row = rows[0];
  if (row === undefined) throw new ProjectDomainError("not_found", 404);
  if (row.role === null && actor.globalRole !== "Admin")
    throw new ProjectDomainError("not_found", 404);
  const decision = authorize({
    actor: { kind: "user", ...actor, aclVersion: row.aclVersion as AclVersion },
    resource: {
      orgId: actor.orgId,
      projectId: row.id,
      aclVersion: row.aclVersion as AclVersion,
    },
    organizationMembership: {
      status: row.disabled ? "inactive" : "active",
      userId: actor.userId,
      orgId: actor.orgId,
      currentSessionVersion: row.currentSessionVersion as SessionVersion,
    },
    ...(row.role === null
      ? {}
      : {
          projectMembership: {
            status: "active" as const,
            userId: actor.userId,
            orgId: actor.orgId,
            projectId: row.id,
            role: row.role,
          },
        }),
    capability,
  });
  if (decision.kind === "deny") throw new ProjectDomainError("denied", 403);
  return {
    id: ProjectIdSchema.parse(row.id),
    organizationId: OrgIdSchema.parse(row.organizationId),
    name: row.name,
    slug: row.slug,
    aclVersion: row.aclVersion,
    archivedAt: row.archivedAt,
    deletedAt: row.deletedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
