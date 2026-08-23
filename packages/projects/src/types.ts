import {
  type CanvasId,
  CanvasIdSchema,
  GlobalRoleSchema,
  type OrgId,
  OrgIdSchema,
  type ProjectId,
  ProjectIdSchema,
  type ProjectRole,
  ProjectRoleSchema,
  type UserId,
  UserIdSchema,
} from "@canvas/contracts";
import { z } from "zod";

export const ProjectActorSchema = z
  .object({
    userId: UserIdSchema,
    orgId: OrgIdSchema,
    globalRole: GlobalRoleSchema,
    sessionVersion: z.number().int().positive(),
  })
  .strict();
export type ProjectActor = Readonly<z.infer<typeof ProjectActorSchema>>;
export const ProjectCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(63),
  })
  .strict();
export const NameUpdateSchema = z
  .object({ name: z.string().trim().min(1).max(120) })
  .strict();
export const MemberAddSchema = z
  .object({
    userId: UserIdSchema,
    role: ProjectRoleSchema,
    expectedAclVersion: z.number().int().positive(),
  })
  .strict();
export const MemberChangeSchema = z
  .object({
    role: ProjectRoleSchema,
    expectedAclVersion: z.number().int().positive(),
  })
  .strict();
export const TransitionVersionSchema = z
  .object({ expectedAclVersion: z.number().int().positive() })
  .strict();
export const ProjectPathSchema = z
  .object({ projectId: ProjectIdSchema })
  .strict();
export const CanvasPathSchema = z
  .object({ projectId: ProjectIdSchema, canvasId: CanvasIdSchema })
  .strict();
export const MemberPathSchema = z
  .object({ projectId: ProjectIdSchema, userId: UserIdSchema })
  .strict();
const queryLimit = z.preprocess(
  (value) => (typeof value === "string" ? Number(value) : value),
  z.number().int().min(1).max(100).default(50),
);
export const ProjectListQuerySchema = z
  .object({ limit: queryLimit, cursor: ProjectIdSchema.optional() })
  .strict();
export const CanvasListQuerySchema = z
  .object({ limit: queryLimit, cursor: CanvasIdSchema.optional() })
  .strict();
export const MemberListQuerySchema = z
  .object({ limit: queryLimit, cursor: UserIdSchema.optional() })
  .strict();
export type ProjectListQuery = Readonly<z.infer<typeof ProjectListQuerySchema>>;
export type CanvasListQuery = Readonly<z.infer<typeof CanvasListQuerySchema>>;
export type MemberListQuery = Readonly<z.infer<typeof MemberListQuerySchema>>;

export class ProjectDomainError extends Error {
  readonly name = "ProjectDomainError";
  constructor(
    readonly code: "denied" | "not_found" | "conflict" | "invalid",
    readonly status: 400 | 403 | 404 | 409,
  ) {
    super(code);
  }
}

export type ProjectRecord = {
  readonly id: ProjectId;
  readonly organizationId: OrgId;
  readonly name: string;
  readonly slug: string;
  readonly aclVersion: number;
  readonly archivedAt: Date | null;
  readonly deletedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};
export type CanvasRecord = {
  readonly id: CanvasId;
  readonly projectId: ProjectId;
  readonly name: string;
  readonly archivedAt: Date | null;
  readonly deletedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};
export type MemberRecord = {
  readonly userId: UserId;
  readonly role: ProjectRole;
};

export const ProjectResponseSchema = z
  .object({
    id: ProjectIdSchema,
    organizationId: OrgIdSchema,
    name: z.string(),
    slug: z.string(),
    aclVersion: z.number().int().positive(),
    archivedAt: z.string().datetime({ offset: true }).nullable(),
    deletedAt: z.string().datetime({ offset: true }).nullable(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export const CanvasResponseSchema = z
  .object({
    id: CanvasIdSchema,
    projectId: ProjectIdSchema,
    name: z.string(),
    archivedAt: z.string().datetime({ offset: true }).nullable(),
    deletedAt: z.string().datetime({ offset: true }).nullable(),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export const MemberResponseSchema = z
  .object({
    userId: UserIdSchema,
    role: ProjectRoleSchema,
  })
  .strict();
export const ProjectListResponseSchema = z
  .array(ProjectResponseSchema)
  .max(100);
export const CanvasListResponseSchema = z.array(CanvasResponseSchema).max(100);
export const MemberListResponseSchema = z.array(MemberResponseSchema).max(100);
export const MemberMutationResponseSchema = z.array(MemberResponseSchema);
export const ProjectCreateResponseSchema = ProjectResponseSchema.extend({
  canvases: z.array(CanvasResponseSchema).length(1),
}).strict();

const responseTimestamp = z
  .union([z.date(), z.string()])
  .transform((value) => new Date(value).toISOString());
const ProjectRecordSerializerSchema = ProjectResponseSchema.extend({
  archivedAt: responseTimestamp.nullable(),
  deletedAt: responseTimestamp.nullable(),
  createdAt: responseTimestamp,
  updatedAt: responseTimestamp,
}).strict();
const CanvasRecordSerializerSchema = CanvasResponseSchema.extend({
  archivedAt: responseTimestamp.nullable(),
  deletedAt: responseTimestamp.nullable(),
  createdAt: responseTimestamp,
  updatedAt: responseTimestamp,
}).strict();
const ProjectCreateSerializerSchema = ProjectRecordSerializerSchema.extend({
  canvases: z.array(CanvasRecordSerializerSchema).length(1),
}).strict();

export const serializeProjectResponse = (input: unknown): unknown =>
  ProjectRecordSerializerSchema.parse(input);
export const serializeProjectListResponse = (input: unknown): unknown =>
  z.array(ProjectRecordSerializerSchema).max(100).parse(input);
export const serializeProjectCreateResponse = (input: unknown): unknown =>
  ProjectCreateSerializerSchema.parse(input);
export const serializeCanvasResponse = (input: unknown): unknown =>
  CanvasRecordSerializerSchema.parse(input);
export const serializeCanvasListResponse = (input: unknown): unknown =>
  z.array(CanvasRecordSerializerSchema).max(100).parse(input);
export const serializeMemberResponse = (input: unknown): unknown =>
  MemberMutationResponseSchema.parse(input);
export const serializeMemberListResponse = (input: unknown): unknown =>
  MemberListResponseSchema.parse(input);
