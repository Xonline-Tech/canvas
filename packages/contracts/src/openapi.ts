import { z } from "zod";
import { ApiErrorEnvelopeSchema, ApiErrorSchema } from "./error";
import {
  EventCursorSchema,
  EventPageSchema,
  EventSchema,
  PageRequestSchema,
} from "./event";
import {
  AssetIdSchema,
  AssetVersionIdSchema,
  AuditIdSchema,
  CanvasIdSchema,
  EventIdSchema,
  InvitationIdSchema,
  JobIdSchema,
  NodeIdSchema,
  OrgIdSchema,
  PluginIdSchema,
  PluginVersionIdSchema,
  ProjectIdSchema,
  PromptIdSchema,
  PromptVersionIdSchema,
  ProviderChannelIdSchema,
  PublicationIdSchema,
  SessionIdSchema,
  TemplateIdSchema,
  TemplateVersionIdSchema,
  UploadIdSchema,
  UserIdSchema,
  UUID_V7_LOWERCASE_PATTERN,
} from "./ids";
import { JsonValueOpenApiSchema } from "./json";
import { CapabilitySchema, GlobalRoleSchema, ProjectRoleSchema } from "./roles";

export class OpenApiSchemaGenerationError extends Error {
  readonly name = "OpenApiSchemaGenerationError";
}

export const generateOpenApiSchema = (schema: z.ZodType) => {
  try {
    const output = z.toJSONSchema(schema, {
      target: "draft-2020-12",
      cycles: "throw",
      reused: "ref",
      override: ({ zodSchema, jsonSchema }) => {
        const metadata = z.globalRegistry.get(zodSchema);
        if (typeof metadata?.["x-canvas-id-brand"] === "string") {
          jsonSchema.type = "string";
          jsonSchema.format = "uuid";
          jsonSchema.pattern = UUID_V7_LOWERCASE_PATTERN.source;
          delete jsonSchema.allOf;
        }
      },
    });
    JSON.stringify(output);
    return structuredClone(output);
  } catch (error) {
    if (error instanceof Error) {
      throw new OpenApiSchemaGenerationError(
        "schema is unrepresentable or cyclic",
        {
          cause: error,
        },
      );
    }
    throw error;
  }
};

export const createOpenApiComponents = () =>
  Object.freeze({
    ApiError: generateOpenApiSchema(ApiErrorSchema),
    ApiErrorEnvelope: generateOpenApiSchema(ApiErrorEnvelopeSchema),
    AssetId: generateOpenApiSchema(AssetIdSchema),
    AssetVersionId: generateOpenApiSchema(AssetVersionIdSchema),
    AuditId: generateOpenApiSchema(AuditIdSchema),
    CanvasId: generateOpenApiSchema(CanvasIdSchema),
    Capability: generateOpenApiSchema(CapabilitySchema),
    Event: generateOpenApiSchema(EventSchema),
    EventCursor: generateOpenApiSchema(EventCursorSchema),
    EventId: generateOpenApiSchema(EventIdSchema),
    EventPage: generateOpenApiSchema(EventPageSchema),
    GlobalRole: generateOpenApiSchema(GlobalRoleSchema),
    InvitationId: generateOpenApiSchema(InvitationIdSchema),
    JobId: generateOpenApiSchema(JobIdSchema),
    JsonValue: generateOpenApiSchema(JsonValueOpenApiSchema),
    NodeId: generateOpenApiSchema(NodeIdSchema),
    OrgId: generateOpenApiSchema(OrgIdSchema),
    PageRequest: generateOpenApiSchema(PageRequestSchema),
    PluginId: generateOpenApiSchema(PluginIdSchema),
    PluginVersionId: generateOpenApiSchema(PluginVersionIdSchema),
    ProjectId: generateOpenApiSchema(ProjectIdSchema),
    ProjectRole: generateOpenApiSchema(ProjectRoleSchema),
    PromptId: generateOpenApiSchema(PromptIdSchema),
    PromptVersionId: generateOpenApiSchema(PromptVersionIdSchema),
    ProviderChannelId: generateOpenApiSchema(ProviderChannelIdSchema),
    PublicationId: generateOpenApiSchema(PublicationIdSchema),
    SessionId: generateOpenApiSchema(SessionIdSchema),
    TemplateId: generateOpenApiSchema(TemplateIdSchema),
    TemplateVersionId: generateOpenApiSchema(TemplateVersionIdSchema),
    UploadId: generateOpenApiSchema(UploadIdSchema),
    UserId: generateOpenApiSchema(UserIdSchema),
  });

export const OPENAPI_COMPONENT_SCHEMAS = createOpenApiComponents();
