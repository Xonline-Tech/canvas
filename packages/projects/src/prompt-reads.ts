import type {
  ProjectId,
  PromptId,
  PromptReferenceId,
  PromptVersionId,
} from "@canvas/contracts";
import type { Sql, TransactionSql } from "postgres";
import { requireAccess } from "./access";
import {
  type PromptIdentityRow,
  type PromptListQuery,
  type PromptRecord,
  type PromptReferenceRecord,
  type PromptVersionListQuery,
  type PromptVersionRecord,
  promptColumns,
  referenceColumns,
  versionColumns,
} from "./prompt-types";
import { type ProjectActor, ProjectDomainError } from "./types";

type QuerySql = Sql | TransactionSql;

export const promptIdentity = async (
  sql: QuerySql,
  projectId: ProjectId,
  promptId: PromptId,
): Promise<PromptIdentityRow> => {
  const rows = await sql<readonly PromptIdentityRow[]>`
    select id, project_id as "projectId", hidden_at as "hiddenAt"
    from prompts where id = ${promptId} and project_id = ${projectId}
  `;
  const row = rows[0];
  if (row === undefined) throw new ProjectDomainError("not_found", 404);
  return row;
};

export const readPrompt = async (
  sql: QuerySql,
  projectId: ProjectId,
  promptId: PromptId,
): Promise<PromptRecord> => {
  const rows = await sql<readonly PromptRecord[]>`
    select ${sql.unsafe(promptColumns)}
    from prompts p
    join prompt_versions pv on pv.prompt_id = p.id and pv.version = p.next_version - 1
    where p.id = ${promptId} and p.project_id = ${projectId} and p.hidden_at is null
  `;
  const row = rows[0];
  if (row === undefined) throw new ProjectDomainError("not_found", 404);
  return row;
};

export const readVersion = async (
  sql: QuerySql,
  promptId: PromptId,
  versionId: PromptVersionId,
): Promise<PromptVersionRecord> => {
  const rows = await sql<readonly PromptVersionRecord[]>`
    select ${sql.unsafe(versionColumns)} from prompt_versions pv
    where pv.prompt_id = ${promptId} and pv.id = ${versionId}
  `;
  const row = rows[0];
  if (row === undefined) throw new ProjectDomainError("not_found", 404);
  return row;
};

export const createPromptReadOperations = (sql: Sql) => ({
  list: async (
    actor: ProjectActor,
    projectId: ProjectId,
    query: PromptListQuery,
  ): Promise<readonly PromptRecord[]> => {
    const project = await requireAccess(sql, actor, projectId, "prompt:read");
    return sql<readonly PromptRecord[]>`
      select ${sql.unsafe(promptColumns)}
      from prompts p
      join prompt_versions pv on pv.prompt_id = p.id and pv.version = p.next_version - 1
      where p.project_id = ${project.id} and p.hidden_at is null
      ${query.cursor === undefined ? sql`` : sql`and p.id > ${query.cursor}`}
      order by p.id limit ${query.limit}
    `;
  },
  get: async (
    actor: ProjectActor,
    projectId: ProjectId,
    promptId: PromptId,
  ): Promise<PromptRecord> => {
    await requireAccess(sql, actor, projectId, "prompt:read");
    return readPrompt(sql, projectId, promptId);
  },
  listVersions: async (
    actor: ProjectActor,
    projectId: ProjectId,
    promptId: PromptId,
    query: PromptVersionListQuery,
  ): Promise<readonly PromptVersionRecord[]> => {
    await requireAccess(sql, actor, projectId, "prompt:read");
    await requireVisiblePrompt(sql, projectId, promptId);
    return sql<readonly PromptVersionRecord[]>`
      select ${sql.unsafe(versionColumns)} from prompt_versions pv
      where pv.prompt_id = ${promptId}
      ${query.cursor === undefined ? sql`` : sql`and pv.id > ${query.cursor}`}
      order by pv.id limit ${query.limit}
    `;
  },
  getVersion: async (
    actor: ProjectActor,
    projectId: ProjectId,
    promptId: PromptId,
    versionId: PromptVersionId,
  ): Promise<PromptVersionRecord> => {
    await requireAccess(sql, actor, projectId, "prompt:read");
    await requireVisiblePrompt(sql, projectId, promptId);
    return readVersion(sql, promptId, versionId);
  },
  getReference: async (
    actor: ProjectActor,
    projectId: ProjectId,
    promptId: PromptId,
    referenceId: PromptReferenceId,
  ): Promise<PromptReferenceRecord> => {
    await requireAccess(sql, actor, projectId, "prompt:read");
    const rows = await sql<readonly PromptReferenceRecord[]>`
      select ${sql.unsafe(referenceColumns)}
      from prompt_references pr join prompt_versions pv on pv.id = pr.prompt_version_id
      where pr.id = ${referenceId} and pr.project_id = ${projectId} and pr.prompt_id = ${promptId}
    `;
    const row = rows[0];
    if (row === undefined) throw new ProjectDomainError("not_found", 404);
    return row;
  },
});

const requireVisiblePrompt = async (
  sql: QuerySql,
  projectId: ProjectId,
  promptId: PromptId,
): Promise<void> => {
  const prompt = await promptIdentity(sql, projectId, promptId);
  if (prompt.hiddenAt !== null) throw new ProjectDomainError("not_found", 404);
};
