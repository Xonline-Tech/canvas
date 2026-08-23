import {
  AclVersionSchema,
  authorize,
  SessionVersionSchema,
} from "@canvas/authorization";
import {
  CanvasIdSchema,
  type ProjectId,
  ProjectIdSchema,
} from "@canvas/contracts";
import postgres, { type Sql } from "postgres";
import { requireAccess } from "./access";
import {
  type CanvasRecord,
  type ProjectActor,
  ProjectCreateSchema,
  ProjectDomainError,
  type ProjectListQuery,
  type ProjectRecord,
} from "./types";

export type ProjectOperations = {
  readonly create: (
    actor: ProjectActor,
    input: unknown,
  ) => Promise<ProjectRecord & { readonly canvases: readonly CanvasRecord[] }>;
  readonly list: (
    actor: ProjectActor,
    query: ProjectListQuery,
  ) => Promise<readonly ProjectRecord[]>;
  readonly get: (
    actor: ProjectActor,
    projectId: ProjectId,
  ) => Promise<ProjectRecord>;
  readonly rename: (
    actor: ProjectActor,
    projectId: ProjectId,
    name: string,
  ) => Promise<ProjectRecord>;
  readonly archive: (
    actor: ProjectActor,
    projectId: ProjectId,
  ) => Promise<ProjectRecord>;
  readonly restore: (
    actor: ProjectActor,
    projectId: ProjectId,
  ) => Promise<ProjectRecord>;
  readonly remove: (actor: ProjectActor, projectId: ProjectId) => Promise<void>;
};

const projectColumns = `id, organization_id as "organizationId", name, slug, acl_version as "aclVersion", archived_at as "archivedAt", deleted_at as "deletedAt", created_at as "createdAt", updated_at as "updatedAt"`;

export const createProjectOperations = (
  sql: Sql,
  now: () => string,
  generateId: () => string,
): ProjectOperations => ({
  create: async (actor, input) => {
    const data = ProjectCreateSchema.parse(input);
    const projectId = ProjectIdSchema.parse(generateId());
    const canvasId = CanvasIdSchema.parse(generateId());
    try {
      return await sql.begin(async (transaction) => {
        const users = await transaction<
          readonly {
            readonly disabled: boolean;
            readonly sessionVersion: number;
          }[]
        >`select disabled, session_version as "sessionVersion" from "user" where id = ${actor.userId} for update`;
        const user = users[0];
        if (user === undefined || user.disabled)
          throw new ProjectDomainError("denied", 403);
        const decision = authorize({
          actor: {
            kind: "user",
            ...actor,
            aclVersion: AclVersionSchema.parse(1),
          },
          resource: {
            orgId: actor.orgId,
            projectId,
            aclVersion: AclVersionSchema.parse(1),
          },
          organizationMembership: {
            status: "active",
            userId: actor.userId,
            orgId: actor.orgId,
            currentSessionVersion: SessionVersionSchema.parse(
              user.sessionVersion,
            ),
          },
          projectMembership: {
            status: "active",
            userId: actor.userId,
            orgId: actor.orgId,
            projectId,
            role: "Owner",
          },
          capability: "project:manage",
        });
        if (decision.kind === "deny")
          throw new ProjectDomainError("denied", 403);
        const timestamp = now();
        const projects = await transaction<
          readonly ProjectRecord[]
        >`insert into projects (id, organization_id, name, slug, acl_version, created_at, updated_at) values (${projectId}, ${actor.orgId}, ${data.name}, ${data.slug}, 1, ${timestamp}, ${timestamp}) returning ${transaction.unsafe(projectColumns)}`;
        await transaction`insert into project_members (project_id, user_id, role, created_at, updated_at) values (${projectId}, ${actor.userId}, 'Owner', ${timestamp}, ${timestamp})`;
        const canvases = await transaction<
          readonly CanvasRecord[]
        >`insert into canvases (id, project_id, name, created_at, updated_at) values (${canvasId}, ${projectId}, 'Untitled canvas', ${timestamp}, ${timestamp}) returning id, project_id as "projectId", name, archived_at as "archivedAt", deleted_at as "deletedAt", created_at as "createdAt", updated_at as "updatedAt"`;
        const project = projects[0];
        if (project === undefined)
          throw new ProjectDomainError("conflict", 409);
        return { ...project, canvases };
      });
    } catch (error) {
      if (error instanceof postgres.PostgresError && error.code === "23505")
        throw new ProjectDomainError("conflict", 409);
      throw error;
    }
  },
  list: async (actor, query) => {
    const rows = await sql<
      readonly ProjectRecord[]
    >`select p.id, p.organization_id as "organizationId", p.name, p.slug, p.acl_version as "aclVersion", p.archived_at as "archivedAt", p.deleted_at as "deletedAt", p.created_at as "createdAt", p.updated_at as "updatedAt" from projects p left join project_members pm on pm.project_id = p.id and pm.user_id = ${actor.userId} where p.organization_id = ${actor.orgId} and p.deleted_at is null and (pm.user_id is not null or ${actor.globalRole} = 'Admin') ${query.cursor === undefined ? sql`` : sql`and p.id > ${query.cursor}`} order by p.id limit ${query.limit}`;
    await Promise.all(
      rows.map((row) => requireAccess(sql, actor, row.id, "project:read")),
    );
    return rows;
  },
  get: async (actor, projectId) =>
    requireAccess(sql, actor, ProjectIdSchema.parse(projectId), "project:read"),
  rename: async (actor, projectId, name) => {
    const row = await requireAccess(
      sql,
      actor,
      ProjectIdSchema.parse(projectId),
      "canvas:write",
    );
    const rows = await sql<
      readonly ProjectRecord[]
    >`update projects set name = ${name}, updated_at = ${now()} where id = ${row.id} and deleted_at is null returning ${sql.unsafe(projectColumns)}`;
    const result = rows[0];
    if (result === undefined) throw new ProjectDomainError("not_found", 404);
    return result;
  },
  archive: async (actor, projectId) =>
    sql.begin(async (transaction) => {
      const row = await requireAccess(
        transaction,
        actor,
        ProjectIdSchema.parse(projectId),
        "project:manage",
        true,
      );
      if (row.archivedAt !== null)
        throw new ProjectDomainError("conflict", 409);
      const timestamp = now();
      const rows = await transaction<
        readonly ProjectRecord[]
      >`update projects set archived_at = ${timestamp}, updated_at = ${timestamp} where id = ${row.id} and archived_at is null and deleted_at is null returning ${transaction.unsafe(projectColumns)}`;
      const result = rows[0];
      if (result === undefined) throw new ProjectDomainError("conflict", 409);
      return result;
    }),
  restore: async (actor, projectId) =>
    sql.begin(async (transaction) => {
      const row = await requireAccess(
        transaction,
        actor,
        ProjectIdSchema.parse(projectId),
        "project:manage",
        true,
      );
      if (row.archivedAt === null)
        throw new ProjectDomainError("conflict", 409);
      const timestamp = now();
      const rows = await transaction<
        readonly ProjectRecord[]
      >`update projects set archived_at = null, updated_at = ${timestamp} where id = ${row.id} and archived_at is not null and deleted_at is null returning ${transaction.unsafe(projectColumns)}`;
      const result = rows[0];
      if (result === undefined) throw new ProjectDomainError("conflict", 409);
      return result;
    }),
  remove: async (actor, projectId) =>
    sql.begin(async (transaction) => {
      const row = await requireAccess(
        transaction,
        actor,
        ProjectIdSchema.parse(projectId),
        "project:manage",
        true,
      );
      const timestamp = now();
      const rows = await transaction<{ readonly id: ProjectId }[]>`
        update projects
        set deleted_at = ${timestamp}, archived_at = null, updated_at = ${timestamp}
        where id = ${row.id} and deleted_at is null
        returning id
      `;
      if (rows[0] === undefined) throw new ProjectDomainError("conflict", 409);
    }),
});
