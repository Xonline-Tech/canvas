import { z } from "zod";
import {
  CanvasIdSchema,
  ProjectIdSchema,
  PromptIdSchema,
  PromptVersionIdSchema,
} from "./ids";
import {
  PromptMetadataSchema,
  PromptReferenceIdSchema,
  PromptVariablesSchema,
} from "./prompt";

const timestamp = z.string().datetime({ offset: true });
export const PromptVersionResponseSchema = z
  .object({
    id: PromptVersionIdSchema,
    promptId: PromptIdSchema,
    version: z.number().int().positive(),
    body: z.string(),
    variables: PromptVariablesSchema,
    metadata: PromptMetadataSchema,
    createdAt: timestamp,
  })
  .strict();
export const PromptResponseSchema = z
  .object({
    id: PromptIdSchema,
    projectId: ProjectIdSchema,
    name: z.string(),
    slug: z.string(),
    hiddenAt: timestamp.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
    currentVersion: PromptVersionResponseSchema,
  })
  .strict();
export const PromptReferenceResponseSchema = z
  .object({
    id: PromptReferenceIdSchema,
    projectId: ProjectIdSchema,
    promptId: PromptIdSchema,
    canvasId: CanvasIdSchema,
    referenceKey: z.string(),
    createdAt: timestamp,
    promptVersion: PromptVersionResponseSchema,
  })
  .strict();

const serializedTimestamp = z
  .union([z.date(), z.string()])
  .transform((value) => new Date(value).toISOString());
const PromptVersionSerializerSchema = PromptVersionResponseSchema.extend({
  createdAt: serializedTimestamp,
}).strict();
const PromptSerializerSchema = PromptResponseSchema.extend({
  hiddenAt: serializedTimestamp.nullable(),
  createdAt: serializedTimestamp,
  updatedAt: serializedTimestamp,
  currentVersion: PromptVersionSerializerSchema,
}).strict();
const PromptReferenceSerializerSchema = PromptReferenceResponseSchema.extend({
  createdAt: serializedTimestamp,
  promptVersion: PromptVersionSerializerSchema,
}).strict();

export const serializePrompt = (input: unknown): unknown =>
  PromptSerializerSchema.parse(input);
export const serializePromptList = (input: unknown): unknown =>
  z.array(PromptSerializerSchema).max(100).parse(input);
export const serializePromptVersion = (input: unknown): unknown =>
  PromptVersionSerializerSchema.parse(input);
export const serializePromptVersionList = (input: unknown): unknown =>
  z.array(PromptVersionSerializerSchema).max(100).parse(input);
export const serializePromptReference = (input: unknown): unknown =>
  PromptReferenceSerializerSchema.parse(input);
