import {
  ApiErrorEnvelopeSchema,
  CanvasIdSchema,
  generateOpenApiSchema,
  ProjectIdSchema,
  UserIdSchema,
} from "@canvas/contracts";
import {
  CanvasListResponseSchema,
  CanvasResponseSchema,
  MemberAddSchema,
  MemberChangeSchema,
  MemberListResponseSchema,
  MemberMutationResponseSchema,
  MemberResponseSchema,
  NameUpdateSchema,
  ProjectCreateResponseSchema,
  ProjectCreateSchema,
  ProjectListResponseSchema,
  ProjectResponseSchema,
  TransitionVersionSchema,
} from "@canvas/projects";
import type { z } from "zod";

const security = [{ session: [] }] as const;
const jsonContent = (schema: object) => ({
  content: { "application/json": { schema } },
});
const response = (description: string, schema?: object) => ({
  description,
  ...(schema === undefined ? {} : jsonContent(schema)),
});
const errorResponses = {
  "400": response("Invalid request", {
    $ref: "#/components/schemas/ProjectError",
  }),
  "401": response("Authentication required", {
    $ref: "#/components/schemas/ProjectError",
  }),
  "403": response("Access denied", {
    $ref: "#/components/schemas/ProjectError",
  }),
  "404": response("Not found", { $ref: "#/components/schemas/ProjectError" }),
  "409": response("Conflict", { $ref: "#/components/schemas/ProjectError" }),
} as const;
const requestBody = (schema: z.ZodType) => ({
  required: true,
  ...jsonContent(generateOpenApiSchema(schema)),
});
const pathParameter = (name: "projectId" | "canvasId" | "userId") => ({
  name,
  in: "path",
  required: true,
  schema: generateOpenApiSchema(
    name === "projectId"
      ? ProjectIdSchema
      : name === "canvasId"
        ? CanvasIdSchema
        : UserIdSchema,
  ),
});
const limitParameter = {
  name: "limit",
  in: "query",
  required: false,
  schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
} as const;
const cursorParameter = (schema: z.ZodType) => ({
  name: "cursor",
  in: "query",
  required: false,
  schema: generateOpenApiSchema(schema),
});
const operation = (success: object, body?: z.ZodType) => ({
  security,
  ...(body === undefined ? {} : { requestBody: requestBody(body) }),
  responses: { ...errorResponses, ...success },
});

const projectParameter = pathParameter("projectId");
const canvasParameters = [projectParameter, pathParameter("canvasId")];
const memberParameters = [projectParameter, pathParameter("userId")];
const projectResponse = generateOpenApiSchema(ProjectResponseSchema);
const canvasResponse = generateOpenApiSchema(CanvasResponseSchema);
const memberMutationResponse = generateOpenApiSchema(
  MemberMutationResponseSchema,
);

export const PROJECTS_OPENAPI_DOCUMENT = Object.freeze({
  openapi: "3.1.0",
  info: { title: "Canvas project API", version: "1" },
  paths: {
    "/api/projects": {
      get: {
        ...operation({
          "200": response(
            "Projects",
            generateOpenApiSchema(ProjectListResponseSchema),
          ),
        }),
        parameters: [limitParameter, cursorParameter(ProjectIdSchema)],
      },
      post: operation(
        {
          "201": response(
            "Project created",
            generateOpenApiSchema(ProjectCreateResponseSchema),
          ),
        },
        ProjectCreateSchema,
      ),
    },
    "/api/projects/{projectId}": {
      parameters: [projectParameter],
      delete: operation({ "204": response("Project deleted") }),
      get: operation({ "200": response("Project", projectResponse) }),
      patch: operation(
        { "200": response("Project renamed", projectResponse) },
        NameUpdateSchema,
      ),
    },
    "/api/projects/{projectId}/archive": {
      parameters: [projectParameter],
      post: operation({ "200": response("Project archived", projectResponse) }),
    },
    "/api/projects/{projectId}/restore": {
      parameters: [projectParameter],
      post: operation({ "200": response("Project restored", projectResponse) }),
    },
    "/api/projects/{projectId}/canvases": {
      parameters: [projectParameter],
      get: {
        ...operation({
          "200": response(
            "Canvases",
            generateOpenApiSchema(CanvasListResponseSchema),
          ),
        }),
        parameters: [limitParameter, cursorParameter(CanvasIdSchema)],
      },
      post: operation(
        { "201": response("Canvas created", canvasResponse) },
        NameUpdateSchema,
      ),
    },
    "/api/projects/{projectId}/canvases/{canvasId}": {
      parameters: canvasParameters,
      delete: operation({ "204": response("Canvas deleted") }),
      get: operation({ "200": response("Canvas", canvasResponse) }),
      patch: operation(
        { "200": response("Canvas renamed", canvasResponse) },
        NameUpdateSchema,
      ),
    },
    "/api/projects/{projectId}/canvases/{canvasId}/archive": {
      parameters: canvasParameters,
      post: operation({ "200": response("Canvas archived", canvasResponse) }),
    },
    "/api/projects/{projectId}/canvases/{canvasId}/restore": {
      parameters: canvasParameters,
      post: operation({ "200": response("Canvas restored", canvasResponse) }),
    },
    "/api/projects/{projectId}/members": {
      parameters: [projectParameter],
      get: {
        ...operation({
          "200": response(
            "Members",
            generateOpenApiSchema(MemberListResponseSchema),
          ),
        }),
        parameters: [limitParameter, cursorParameter(UserIdSchema)],
      },
      post: operation(
        { "201": response("Member added", memberMutationResponse) },
        MemberAddSchema,
      ),
    },
    "/api/projects/{projectId}/members/{userId}": {
      parameters: memberParameters,
      delete: operation(
        { "200": response("Member removed", memberMutationResponse) },
        TransitionVersionSchema,
      ),
      patch: operation(
        { "200": response("Member changed", memberMutationResponse) },
        MemberChangeSchema,
      ),
    },
  },
  components: {
    schemas: {
      ProjectRecord: projectResponse,
      CanvasRecord: canvasResponse,
      MemberRecord: generateOpenApiSchema(MemberResponseSchema),
      ProjectError: generateOpenApiSchema(ApiErrorEnvelopeSchema),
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

export const projectsOpenApiJson = (): string =>
  `${JSON.stringify(PROJECTS_OPENAPI_DOCUMENT)}\n`;
