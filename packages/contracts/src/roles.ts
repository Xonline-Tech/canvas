import { z } from "zod";

export const GLOBAL_ROLES = ["Admin", "Member"] as const;
export const GlobalRoleSchema = z.enum(GLOBAL_ROLES);
export type GlobalRole = z.infer<typeof GlobalRoleSchema>;

export const PROJECT_ROLES = ["Owner", "Editor", "Viewer"] as const;
export const ProjectRoleSchema = z.enum(PROJECT_ROLES);
export type ProjectRole = z.infer<typeof ProjectRoleSchema>;

export const PROJECT_CAPABILITIES = [
  "organization:manage",
  "organization:read",
  "project:manage",
  "project:manage_members",
  "project:read",
  "canvas:read",
  "canvas:write",
  "asset:read",
  "asset:write",
  "prompt:read",
  "prompt:write",
  "generation:submit",
  "provider:manage",
  "plugin:manage",
  "audit:read",
] as const;
export const CapabilitySchema = z.enum(PROJECT_CAPABILITIES);
export type Capability = z.infer<typeof CapabilitySchema>;

export const ProjectCapabilitySchema = CapabilitySchema;
export type ProjectCapability = Capability;
