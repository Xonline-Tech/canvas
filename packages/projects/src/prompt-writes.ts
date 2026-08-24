import type { ProjectId, PromptId } from "@canvas/contracts";
import {
  PromptCreateSchema as createSchema,
  PromptIdSchema,
  PromptVersionIdSchema,
  PromptReferenceCreateSchema as referenceSchema,
  PromptUpdateSchema as updateSchema,
  PromptVersionCreateSchema as versionSchema,
} from "@canvas/contracts";
import postgres, { type Sql } from "postgres";
import type { z } from "zod";
import { requireAccess } from "./access";
import { promptIdentity, readPrompt, readVersion } from "./prompt-reads";
import {
  type PromptRecord,
  type PromptReferenceRecord,
  type PromptVersionRecord,
  referenceColumns,
  versionReturningColumns,
} from "./prompt-types";
import { type ProjectActor, ProjectDomainError } from "./types";

type PromptCreate = Readonly<z.infer<typeof createSchema>>;
type PromptVersionCreate = Readonly<z.infer<typeof versionSchema>>;
type PromptUpdate = Readonly<z.infer<typeof updateSchema>>;
type PromptReferenceCreate = Readonly<z.infer<typeof referenceSchema>>;

const conflictFromPostgres = (error: unknown): never => {
  if (error instanceof postgres.PostgresError && error.code === "23505") {
    throw new ProjectDomainError("conflict", 409);
  }
  throw error;
};

export const createPromptWriteOperations = (
  sql: Sql,
  now: () => string,
  generateId: () => string,
) => ({
  create: async (
    actor: ProjectActor,
    projectId: ProjectId,
    input: unknown,
  ): Promise<PromptRecord> => {
    const data: PromptCreate = createSchema.parse(input);
    try {
      return await sql.begin(async (transaction) => {
        const project = await requireAccess(
          transaction,
          actor,
          projectId,
          "prompt:write",
          true,
        );
        const promptId = PromptIdSchema.parse(generateId());
        const versionId = PromptVersionIdSchema.parse(generateId());
        const timestamp = now();
        await transaction`
          insert into prompts (id, project_id, name, slug, next_version, created_at, updated_at)
          values (${promptId}, ${project.id}, ${data.name}, ${data.slug}, 2, ${timestamp}, ${timestamp})
        `;
        await transaction`
          insert into prompt_versions (id, prompt_id, version, body, variables, metadata, created_at)
          values (${versionId}, ${promptId}, 1, ${data.body}, ${JSON.stringify(data.variables)}::jsonb, ${JSON.stringify(data.metadata)}::jsonb, ${timestamp})
        `;
        return readPrompt(transaction, project.id, promptId);
      });
    } catch (error) {
      return conflictFromPostgres(error);
    }
  },
  update: async (
    actor: ProjectActor,
    projectId: ProjectId,
    promptId: PromptId,
    input: unknown,
  ): Promise<PromptRecord> => {
    const data: PromptUpdate = updateSchema.parse(input);
    try {
      return await sql.begin(async (transaction) => {
        await requireAccess(transaction, actor, projectId, "prompt:write");
        await promptIdentity(transaction, projectId, promptId);
        await transaction`
          update prompts set
            name = coalesce(${data.name ?? null}, name),
            slug = coalesce(${data.slug ?? null}, slug),
            updated_at = ${now()}
          where id = ${promptId} and project_id = ${projectId}
        `;
        return readPrompt(transaction, projectId, promptId);
      });
    } catch (error) {
      return conflictFromPostgres(error);
    }
  },
  hide: (actor: ProjectActor, projectId: ProjectId, promptId: PromptId) =>
    setVisibility(sql, now, actor, projectId, promptId, "hide"),
  restore: (actor: ProjectActor, projectId: ProjectId, promptId: PromptId) =>
    setVisibility(sql, now, actor, projectId, promptId, "restore"),
  createVersion: async (
    actor: ProjectActor,
    projectId: ProjectId,
    promptId: PromptId,
    input: unknown,
  ): Promise<PromptVersionRecord> => {
    const data: PromptVersionCreate = versionSchema.parse(input);
    return sql.begin(async (transaction) => {
      await requireAccess(transaction, actor, projectId, "prompt:write");
      const identity = await promptIdentity(transaction, projectId, promptId);
      if (identity.hiddenAt !== null)
        throw new ProjectDomainError("conflict", 409);
      const allocated = await transaction<
        readonly { readonly version: number }[]
      >`
        update prompts set next_version = next_version + 1, updated_at = ${now()}
        where id = ${promptId} and project_id = ${projectId} and hidden_at is null
        returning next_version - 1 as version
      `;
      const version = allocated[0]?.version;
      if (version === undefined) throw new ProjectDomainError("conflict", 409);
      const versionId = PromptVersionIdSchema.parse(generateId());
      const rows = await transaction<readonly PromptVersionRecord[]>`
        insert into prompt_versions (id, prompt_id, version, body, variables, metadata, created_at)
        values (${versionId}, ${promptId}, ${version}, ${data.body}, ${JSON.stringify(data.variables)}::jsonb, ${JSON.stringify(data.metadata)}::jsonb, ${now()})
        returning ${transaction.unsafe(versionReturningColumns)}
      `;
      const row = rows[0];
      if (row === undefined) throw new ProjectDomainError("conflict", 409);
      return row;
    });
  },
  createReference: async (
    actor: ProjectActor,
    projectId: ProjectId,
    promptId: PromptId,
    input: unknown,
  ): Promise<PromptReferenceRecord> => {
    const data: PromptReferenceCreate = referenceSchema.parse(input);
    try {
      return await sql.begin(async (transaction) => {
        await requireAccess(transaction, actor, projectId, "prompt:write");
        const identity = await promptIdentity(transaction, projectId, promptId);
        if (identity.hiddenAt !== null)
          throw new ProjectDomainError("conflict", 409);
        await readVersion(transaction, promptId, data.promptVersionId);
        const canvases = await transaction<readonly { readonly id: string }[]>`
          select id from canvases
          where id = ${data.canvasId} and project_id = ${projectId} and deleted_at is null
        `;
        if (canvases[0] === undefined)
          throw new ProjectDomainError("not_found", 404);
        const rows = await transaction<readonly PromptReferenceRecord[]>`
          with inserted as (
            insert into prompt_references (id, project_id, prompt_id, prompt_version_id, canvas_id, reference_key, created_at)
            values (${data.id}, ${projectId}, ${promptId}, ${data.promptVersionId}, ${data.canvasId}, ${data.referenceKey}, ${now()})
            returning *
          )
          select ${transaction.unsafe(referenceColumns)}
          from inserted pr join prompt_versions pv on pv.id = pr.prompt_version_id
        `;
        const row = rows[0];
        if (row === undefined) throw new ProjectDomainError("conflict", 409);
        return row;
      });
    } catch (error) {
      return conflictFromPostgres(error);
    }
  },
});

const setVisibility = async (
  sql: Sql,
  now: () => string,
  actor: ProjectActor,
  projectId: ProjectId,
  promptId: PromptId,
  action: "hide" | "restore",
): Promise<PromptRecord | undefined> =>
  sql.begin(async (transaction) => {
    await requireAccess(transaction, actor, projectId, "prompt:write");
    const current = await promptIdentity(transaction, projectId, promptId);
    const hiding = action === "hide";
    if ((current.hiddenAt === null) !== hiding)
      throw new ProjectDomainError("conflict", 409);
    const timestamp = now();
    const rows = await transaction<readonly { readonly id: PromptId }[]>`
      update prompts set hidden_at = ${hiding ? timestamp : null}, updated_at = ${timestamp}
      where id = ${promptId} and project_id = ${projectId}
        and ${hiding ? sql`hidden_at is null` : sql`hidden_at is not null`}
      returning id
    `;
    if (rows[0] === undefined) throw new ProjectDomainError("conflict", 409);
    return hiding ? undefined : readPrompt(transaction, projectId, promptId);
  });
