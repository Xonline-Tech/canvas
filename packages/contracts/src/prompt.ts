import { z } from "zod";
import {
  CanvasIdSchema,
  ProjectIdSchema,
  PromptIdSchema,
  PromptVersionIdSchema,
  UUID_V7_LOWERCASE_PATTERN,
} from "./ids";
import { createJsonValueSchema } from "./json";

export const PROMPT_BODY_MAX_UTF8_BYTES = 64 * 1024;
export const PROMPT_METADATA_MAX_UTF8_BYTES = 16 * 1024;
export const PROMPT_VARIABLES_MAX = 64;

const utf8Bytes = (value: string): number =>
  new TextEncoder().encode(value).byteLength;
const variableName = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/);
const variableDescription = z.string().trim().min(1).max(240).optional();
const variableBase = {
  name: variableName,
  required: z.boolean(),
  description: variableDescription,
} as const;

const StringVariableSchema = z
  .object({
    ...variableBase,
    type: z.literal("string"),
    default: z.string().optional(),
    minLength: z
      .number()
      .int()
      .min(0)
      .max(PROMPT_BODY_MAX_UTF8_BYTES)
      .optional(),
    maxLength: z
      .number()
      .int()
      .min(1)
      .max(PROMPT_BODY_MAX_UTF8_BYTES)
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.minLength !== undefined &&
      value.maxLength !== undefined &&
      value.minLength > value.maxLength
    ) {
      context.addIssue({ code: "custom", message: "invalid string bounds" });
    }
    if (
      value.default !== undefined &&
      ((value.minLength !== undefined &&
        value.default.length < value.minLength) ||
        (value.maxLength !== undefined &&
          value.default.length > value.maxLength))
    ) {
      context.addIssue({
        code: "custom",
        message: "default outside string bounds",
      });
    }
  });

const NumberVariableSchema = z
  .object({
    ...variableBase,
    type: z.literal("number"),
    default: z.number().finite().optional(),
    minimum: z.number().finite().optional(),
    maximum: z.number().finite().optional(),
    integer: z.boolean().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.minimum !== undefined &&
      value.maximum !== undefined &&
      value.minimum > value.maximum
    ) {
      context.addIssue({ code: "custom", message: "invalid numeric bounds" });
    }
    if (
      value.default !== undefined &&
      ((value.minimum !== undefined && value.default < value.minimum) ||
        (value.maximum !== undefined && value.default > value.maximum) ||
        (value.integer === true && !Number.isInteger(value.default)))
    ) {
      context.addIssue({
        code: "custom",
        message: "default outside numeric bounds",
      });
    }
  });

const BooleanVariableSchema = z
  .object({
    ...variableBase,
    type: z.literal("boolean"),
    default: z.boolean().optional(),
  })
  .strict();

export const PromptVariableSchema = z.discriminatedUnion("type", [
  StringVariableSchema,
  NumberVariableSchema,
  BooleanVariableSchema,
]);
export type PromptVariable = Readonly<z.infer<typeof PromptVariableSchema>>;
export const PromptVariablesSchema = z
  .array(PromptVariableSchema)
  .max(PROMPT_VARIABLES_MAX)
  .superRefine((variables, context) => {
    const names = new Set<string>();
    for (const [index, variable] of variables.entries()) {
      if (names.has(variable.name)) {
        context.addIssue({
          code: "custom",
          message: "duplicate variable name",
          path: [index, "name"],
        });
      }
      names.add(variable.name);
    }
  });
export type PromptVariables = Readonly<z.infer<typeof PromptVariablesSchema>>;

const metadataValue = createJsonValueSchema({
  maxDepth: 4,
  maxSerializedBytes: PROMPT_METADATA_MAX_UTF8_BYTES,
  maxContainerEntries: 64,
  maxKeyBytes: 64,
});
export const PromptMetadataSchema = z
  .record(
    z
      .string()
      .min(1)
      .max(64)
      .refine((value) => utf8Bytes(value) <= 64),
    metadataValue,
  )
  .refine((value) => Object.keys(value).length <= 64)
  .refine(
    (value) =>
      utf8Bytes(JSON.stringify(value)) <= PROMPT_METADATA_MAX_UTF8_BYTES,
  );
export type PromptMetadata = Readonly<z.infer<typeof PromptMetadataSchema>>;

export const PromptVersionCreateSchema = z
  .object({
    body: z
      .string()
      .min(1)
      .refine((value) => utf8Bytes(value) <= PROMPT_BODY_MAX_UTF8_BYTES),
    variables: PromptVariablesSchema,
    metadata: PromptMetadataSchema,
  })
  .strict();
export type PromptVersionCreate = Readonly<
  z.infer<typeof PromptVersionCreateSchema>
>;

const promptName = z.string().trim().min(1).max(120);
const promptSlug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(63);
export const PromptCreateSchema = PromptVersionCreateSchema.extend({
  name: promptName,
  slug: promptSlug,
}).strict();
export const PromptUpdateSchema = z
  .object({ name: promptName.optional(), slug: promptSlug.optional() })
  .strict()
  .refine((value) => value.name !== undefined || value.slug !== undefined);

const queryLimit = z.preprocess(
  (value) => (typeof value === "string" ? Number(value) : value),
  z.number().int().min(1).max(100).default(50),
);
export const PromptListQuerySchema = z
  .object({ limit: queryLimit, cursor: PromptIdSchema.optional() })
  .strict();
export const PromptVersionListQuerySchema = z
  .object({ limit: queryLimit, cursor: PromptVersionIdSchema.optional() })
  .strict();
export const PromptProjectPathSchema = z
  .object({ projectId: ProjectIdSchema })
  .strict();
export const PromptPathSchema = z
  .object({ projectId: ProjectIdSchema, promptId: PromptIdSchema })
  .strict();
export const PromptVersionPathSchema = PromptPathSchema.extend({
  versionId: PromptVersionIdSchema,
}).strict();

export const PromptReferenceIdSchema = z
  .uuidv7()
  .regex(UUID_V7_LOWERCASE_PATTERN)
  .brand("PromptReferenceId")
  .meta({
    title: "PromptReferenceId",
    "x-canvas-id-brand": "PromptReferenceId",
  });
export type PromptReferenceId = z.infer<typeof PromptReferenceIdSchema>;
export const PromptReferenceCreateSchema = z
  .object({
    id: PromptReferenceIdSchema,
    canvasId: CanvasIdSchema,
    promptVersionId: PromptVersionIdSchema,
    referenceKey: z.string().trim().min(1).max(120),
  })
  .strict();
export const PromptReferencePathSchema = PromptPathSchema.extend({
  referenceId: PromptReferenceIdSchema,
}).strict();
