import type {
  CanvasId,
  ProjectId,
  PromptId,
  PromptListQuerySchema,
  PromptMetadata,
  PromptReferenceId,
  PromptVariables,
  PromptVersionId,
  PromptVersionListQuerySchema,
} from "@canvas/contracts";
import type { z } from "zod";

export type PromptListQuery = Readonly<z.infer<typeof PromptListQuerySchema>>;
export type PromptVersionListQuery = Readonly<
  z.infer<typeof PromptVersionListQuerySchema>
>;

export type PromptVersionRecord = {
  readonly id: PromptVersionId;
  readonly promptId: PromptId;
  readonly version: number;
  readonly body: string;
  readonly variables: PromptVariables;
  readonly metadata: PromptMetadata;
  readonly createdAt: Date;
};

export type PromptRecord = {
  readonly id: PromptId;
  readonly projectId: ProjectId;
  readonly name: string;
  readonly slug: string;
  readonly hiddenAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly currentVersion: PromptVersionRecord;
};

export type PromptReferenceRecord = {
  readonly id: PromptReferenceId;
  readonly projectId: ProjectId;
  readonly promptId: PromptId;
  readonly canvasId: CanvasId;
  readonly referenceKey: string;
  readonly createdAt: Date;
  readonly promptVersion: PromptVersionRecord;
};

export type PromptIdentityRow = {
  readonly id: PromptId;
  readonly projectId: ProjectId;
  readonly hiddenAt: Date | null;
};

export const promptColumns = `p.id, p.project_id as "projectId", p.name, p.slug, p.hidden_at as "hiddenAt", p.created_at as "createdAt", p.updated_at as "updatedAt", json_build_object('id', pv.id, 'promptId', pv.prompt_id, 'version', pv.version, 'body', pv.body, 'variables', pv.variables, 'metadata', pv.metadata, 'createdAt', pv.created_at) as "currentVersion"`;
export const versionColumns = `pv.id, pv.prompt_id as "promptId", pv.version, pv.body, pv.variables, pv.metadata, pv.created_at as "createdAt"`;
export const versionReturningColumns = `id, prompt_id as "promptId", version, body, variables, metadata, created_at as "createdAt"`;
export const referenceColumns = `pr.id, pr.project_id as "projectId", pr.prompt_id as "promptId", pr.canvas_id as "canvasId", pr.reference_key as "referenceKey", pr.created_at as "createdAt", json_build_object('id', pv.id, 'promptId', pv.prompt_id, 'version', pv.version, 'body', pv.body, 'variables', pv.variables, 'metadata', pv.metadata, 'createdAt', pv.created_at) as "promptVersion"`;
