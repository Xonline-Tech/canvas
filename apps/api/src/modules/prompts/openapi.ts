import {
  ApiErrorEnvelopeSchema,
  generateOpenApiSchema,
  ProjectIdSchema,
  PromptCreateSchema,
  PromptIdSchema,
  PromptListQuerySchema,
  PromptReferenceCreateSchema,
  PromptReferenceIdSchema,
  PromptReferenceResponseSchema,
  PromptResponseSchema,
  PromptUpdateSchema,
  PromptVersionCreateSchema,
  PromptVersionIdSchema,
  PromptVersionResponseSchema,
} from "@canvas/contracts";
import type { z } from "zod";

const security = [{ session: [] }] as const;
const jsonContent = (schema: object) => ({
  content: { "application/json": { schema } },
});
const response = (description: string, schema?: object) => ({
  description,
  ...(schema === undefined ? {} : jsonContent(schema)),
});
const errors = Object.fromEntries(
  ["400", "401", "403", "404", "409"].map((status) => [
    status,
    response("Request rejected", { $ref: "#/components/schemas/PromptError" }),
  ]),
);
const operation = (success: object, body?: z.ZodType) => ({
  security,
  ...(body === undefined
    ? {}
    : {
        requestBody: {
          required: true,
          ...jsonContent(generateOpenApiSchema(body)),
        },
      }),
  responses: { ...errors, ...success },
});
const pathParameter = (name: string, schema: z.ZodType) => ({
  name,
  in: "path",
  required: true,
  schema: generateOpenApiSchema(schema),
});
const project = pathParameter("projectId", ProjectIdSchema);
const prompt = pathParameter("promptId", PromptIdSchema);
const version = pathParameter("versionId", PromptVersionIdSchema);
const reference = pathParameter("referenceId", PromptReferenceIdSchema);
const promptResponse = generateOpenApiSchema(PromptResponseSchema);
const versionResponse = generateOpenApiSchema(PromptVersionResponseSchema);
const referenceResponse = generateOpenApiSchema(PromptReferenceResponseSchema);
const pagination = [
  {
    name: "limit",
    in: "query",
    required: false,
    schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
  },
  {
    name: "cursor",
    in: "query",
    required: false,
    schema: generateOpenApiSchema(PromptIdSchema),
  },
] as const;

export const PROMPTS_OPENAPI_DOCUMENT = Object.freeze({
  openapi: "3.1.0",
  info: { title: "Canvas prompt API", version: "1" },
  paths: {
    "/api/projects/{projectId}/prompts": {
      parameters: [project],
      get: {
        ...operation({
          "200": response("Prompts", {
            type: "array",
            maxItems: 100,
            items: promptResponse,
          }),
        }),
        parameters: pagination,
      },
      post: operation(
        { "201": response("Prompt created", promptResponse) },
        PromptCreateSchema,
      ),
    },
    "/api/projects/{projectId}/prompts/{promptId}": {
      parameters: [project, prompt],
      get: operation({ "200": response("Prompt", promptResponse) }),
      patch: operation(
        { "200": response("Prompt updated", promptResponse) },
        PromptUpdateSchema,
      ),
      delete: operation({ "204": response("Prompt hidden") }),
    },
    "/api/projects/{projectId}/prompts/{promptId}/restore": {
      parameters: [project, prompt],
      post: operation({ "200": response("Prompt restored", promptResponse) }),
    },
    "/api/projects/{projectId}/prompts/{promptId}/versions": {
      parameters: [project, prompt],
      get: {
        ...operation({
          "200": response("Prompt versions", {
            type: "array",
            maxItems: 100,
            items: versionResponse,
          }),
        }),
        parameters: [
          pagination[0],
          {
            ...pagination[1],
            schema: generateOpenApiSchema(PromptVersionIdSchema),
          },
        ],
      },
      post: operation(
        { "201": response("Prompt version created", versionResponse) },
        PromptVersionCreateSchema,
      ),
    },
    "/api/projects/{projectId}/prompts/{promptId}/versions/{versionId}": {
      parameters: [project, prompt, version],
      get: operation({ "200": response("Prompt version", versionResponse) }),
    },
    "/api/projects/{projectId}/prompts/{promptId}/references": {
      parameters: [project, prompt],
      post: operation(
        { "201": response("Prompt reference pinned", referenceResponse) },
        PromptReferenceCreateSchema,
      ),
    },
    "/api/projects/{projectId}/prompts/{promptId}/references/{referenceId}": {
      parameters: [project, prompt, reference],
      get: operation({
        "200": response("Prompt reference", referenceResponse),
      }),
    },
  },
  components: {
    schemas: {
      Prompt: promptResponse,
      PromptVersion: versionResponse,
      PromptReference: referenceResponse,
      PromptError: generateOpenApiSchema(ApiErrorEnvelopeSchema),
      PromptListQuery: generateOpenApiSchema(PromptListQuerySchema),
    },
    securitySchemes: {
      session: {
        type: "apiKey",
        in: "cookie",
        name: "__Secure-canvas.session",
      },
    },
  },
} as const);

export const promptsOpenApiJson = (): string =>
  `${JSON.stringify(PROMPTS_OPENAPI_DOCUMENT)}\n`;
