import { z } from "zod";

export const UUID_V7_LOWERCASE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function identitySchema<const Brand extends string>(
  brand: Brand,
): z.ZodType<string & z.$brand<Brand>>;
function identitySchema(brand: string): z.ZodType<string> {
  return z
    .uuidv7()
    .regex(UUID_V7_LOWERCASE_PATTERN)
    .brand(brand)
    .meta({ title: brand, "x-canvas-id-brand": brand });
}

export const OrgIdSchema = identitySchema("OrgId");
export type OrgId = z.infer<typeof OrgIdSchema>;

export const UserIdSchema = identitySchema("UserId");
export type UserId = z.infer<typeof UserIdSchema>;

export const SessionIdSchema = identitySchema("SessionId");
export type SessionId = z.infer<typeof SessionIdSchema>;

export const ProjectIdSchema = identitySchema("ProjectId");
export type ProjectId = z.infer<typeof ProjectIdSchema>;

export const CanvasIdSchema = identitySchema("CanvasId");
export type CanvasId = z.infer<typeof CanvasIdSchema>;

export const NodeIdSchema = identitySchema("NodeId");
export type NodeId = z.infer<typeof NodeIdSchema>;

export const AssetIdSchema = identitySchema("AssetId");
export type AssetId = z.infer<typeof AssetIdSchema>;

export const AssetVersionIdSchema = identitySchema("AssetVersionId");
export type AssetVersionId = z.infer<typeof AssetVersionIdSchema>;

export const PromptIdSchema = identitySchema("PromptId");
export type PromptId = z.infer<typeof PromptIdSchema>;

export const PromptVersionIdSchema = identitySchema("PromptVersionId");
export type PromptVersionId = z.infer<typeof PromptVersionIdSchema>;

export const JobIdSchema = identitySchema("JobId");
export type JobId = z.infer<typeof JobIdSchema>;

export const ProviderChannelIdSchema = identitySchema("ProviderChannelId");
export type ProviderChannelId = z.infer<typeof ProviderChannelIdSchema>;

export const TemplateIdSchema = identitySchema("TemplateId");
export type TemplateId = z.infer<typeof TemplateIdSchema>;

export const TemplateVersionIdSchema = identitySchema("TemplateVersionId");
export type TemplateVersionId = z.infer<typeof TemplateVersionIdSchema>;

export const PluginIdSchema = identitySchema("PluginId");
export type PluginId = z.infer<typeof PluginIdSchema>;

export const PluginVersionIdSchema = identitySchema("PluginVersionId");
export type PluginVersionId = z.infer<typeof PluginVersionIdSchema>;

export const PublicationIdSchema = identitySchema("PublicationId");
export type PublicationId = z.infer<typeof PublicationIdSchema>;

export const EventIdSchema = identitySchema("EventId");
export type EventId = z.infer<typeof EventIdSchema>;

export const AuditIdSchema = identitySchema("AuditId");
export type AuditId = z.infer<typeof AuditIdSchema>;

export const InvitationIdSchema = identitySchema("InvitationId");
export type InvitationId = z.infer<typeof InvitationIdSchema>;

export const UploadIdSchema = identitySchema("UploadId");
export type UploadId = z.infer<typeof UploadIdSchema>;
