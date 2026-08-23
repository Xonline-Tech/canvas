import {
  type CanvasId,
  CanvasIdSchema,
  type ProjectId,
} from "@canvas/contracts";
import type { Sql, TransactionSql } from "postgres";
import { requireAccess } from "./access";
import {
  type CanvasListQuery,
  type CanvasRecord,
  type ProjectActor,
  ProjectDomainError,
} from "./types";

export type CanvasOperations = {
  readonly list: (
    actor: ProjectActor,
    projectId: ProjectId,
    query: CanvasListQuery,
  ) => Promise<readonly CanvasRecord[]>;
  readonly get: (
    actor: ProjectActor,
    projectId: ProjectId,
    canvasId: CanvasId,
  ) => Promise<CanvasRecord>;
  readonly create: (
    actor: ProjectActor,
    projectId: ProjectId,
    name: string,
  ) => Promise<CanvasRecord>;
  readonly rename: (
    actor: ProjectActor,
    projectId: ProjectId,
    canvasId: CanvasId,
    name: string,
  ) => Promise<CanvasRecord>;
  readonly archive: (
    actor: ProjectActor,
    projectId: ProjectId,
    canvasId: CanvasId,
  ) => Promise<CanvasRecord>;
  readonly restore: (
    actor: ProjectActor,
    projectId: ProjectId,
    canvasId: CanvasId,
  ) => Promise<CanvasRecord>;
  readonly remove: (
    actor: ProjectActor,
    projectId: ProjectId,
    canvasId: CanvasId,
  ) => Promise<void>;
};

const canvas = async (
  sql: Sql | TransactionSql,
  projectId: ProjectId,
  canvasId: CanvasId,
): Promise<CanvasRecord> => {
  const rows = await sql<
    readonly CanvasRecord[]
  >`select id, project_id as "projectId", name, archived_at as "archivedAt", deleted_at as "deletedAt", created_at as "createdAt", updated_at as "updatedAt" from canvases where id = ${canvasId} and project_id = ${projectId} and deleted_at is null`;
  const row = rows[0];
  if (row === undefined) throw new ProjectDomainError("not_found", 404);
  return row;
};

export const createCanvasOperations = (
  sql: Sql,
  now: () => string,
  generateId: () => string,
): CanvasOperations => ({
  list: async (actor, projectId, query) => {
    const project = await requireAccess(sql, actor, projectId, "canvas:read");
    return sql<
      readonly CanvasRecord[]
    >`select id, project_id as "projectId", name, archived_at as "archivedAt", deleted_at as "deletedAt", created_at as "createdAt", updated_at as "updatedAt" from canvases where project_id = ${project.id} and deleted_at is null ${query.cursor === undefined ? sql`` : sql`and id > ${query.cursor}`} order by id limit ${query.limit}`;
  },
  get: async (actor, projectId, canvasId) => {
    await requireAccess(sql, actor, projectId, "canvas:read");
    return canvas(sql, projectId, canvasId);
  },
  create: async (actor, projectId, name) => {
    const project = await requireAccess(sql, actor, projectId, "canvas:write");
    const rows = await sql<
      readonly CanvasRecord[]
    >`insert into canvases (id, project_id, name, created_at, updated_at) values (${CanvasIdSchema.parse(generateId())}, ${project.id}, ${name}, ${now()}, ${now()}) returning id, project_id as "projectId", name, archived_at as "archivedAt", deleted_at as "deletedAt", created_at as "createdAt", updated_at as "updatedAt"`;
    const result = rows[0];
    if (result === undefined) throw new ProjectDomainError("conflict", 409);
    return result;
  },
  rename: async (actor, projectId, canvasId, name) => {
    await requireAccess(sql, actor, projectId, "canvas:write");
    const current = await canvas(sql, projectId, canvasId);
    const rows = await sql<
      readonly CanvasRecord[]
    >`update canvases set name = ${name}, updated_at = ${now()} where id = ${current.id} and project_id = ${current.projectId} returning id, project_id as "projectId", name, archived_at as "archivedAt", deleted_at as "deletedAt", created_at as "createdAt", updated_at as "updatedAt"`;
    return rows[0] ?? current;
  },
  archive: async (actor, projectId, canvasId) =>
    sql.begin(async (transaction) => {
      await requireAccess(transaction, actor, projectId, "canvas:write");
      const current = await canvas(transaction, projectId, canvasId);
      if (current.archivedAt !== null)
        throw new ProjectDomainError("conflict", 409);
      const timestamp = now();
      const rows = await transaction<
        readonly CanvasRecord[]
      >`update canvases set archived_at = ${timestamp}, updated_at = ${timestamp} where id = ${current.id} and project_id = ${current.projectId} and archived_at is null and deleted_at is null returning id, project_id as "projectId", name, archived_at as "archivedAt", deleted_at as "deletedAt", created_at as "createdAt", updated_at as "updatedAt"`;
      const result = rows[0];
      if (result === undefined) throw new ProjectDomainError("conflict", 409);
      return result;
    }),
  restore: async (actor, projectId, canvasId) =>
    sql.begin(async (transaction) => {
      await requireAccess(transaction, actor, projectId, "canvas:write");
      const current = await canvas(transaction, projectId, canvasId);
      if (current.archivedAt === null)
        throw new ProjectDomainError("conflict", 409);
      const timestamp = now();
      const rows = await transaction<
        readonly CanvasRecord[]
      >`update canvases set archived_at = null, updated_at = ${timestamp} where id = ${current.id} and project_id = ${current.projectId} and archived_at is not null and deleted_at is null returning id, project_id as "projectId", name, archived_at as "archivedAt", deleted_at as "deletedAt", created_at as "createdAt", updated_at as "updatedAt"`;
      const result = rows[0];
      if (result === undefined) throw new ProjectDomainError("conflict", 409);
      return result;
    }),
  remove: async (actor, projectId, canvasId) =>
    sql.begin(async (transaction) => {
      await requireAccess(transaction, actor, projectId, "canvas:write");
      const current = await canvas(transaction, projectId, canvasId);
      const timestamp = now();
      const rows = await transaction<{ readonly id: CanvasId }[]>`
        update canvases
        set deleted_at = ${timestamp}, archived_at = null, updated_at = ${timestamp}
        where id = ${current.id} and project_id = ${current.projectId} and deleted_at is null
        returning id
      `;
      if (rows[0] === undefined) throw new ProjectDomainError("conflict", 409);
    }),
});
