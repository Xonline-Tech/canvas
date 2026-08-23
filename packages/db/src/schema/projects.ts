import type { CanvasId, OrgId, ProjectId, UserId } from "@canvas/contracts";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { authUser } from "./auth";
import { timestamptzColumn, uuidV7Check, uuidV7Column } from "./conventions";

export const organization = pgTable(
  "organizations",
  {
    id: uuidV7Column<OrgId>("id").primaryKey(),
    name: text("name").notNull(),
    singleton: boolean("singleton").notNull().default(true).unique(),
    createdAt: timestamptzColumn("created_at").notNull().defaultNow(),
  },
  (table) => [
    check("organizations_id_uuid_v7_check", uuidV7Check(table.id)),
    check("organizations_singleton_check", sql`${table.singleton} = true`),
  ],
);

export const project = pgTable(
  "projects",
  {
    id: uuidV7Column<ProjectId>("id").primaryKey(),
    organizationId: uuidV7Column<OrgId>("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: varchar("slug", { length: 63 }).notNull(),
    aclVersion: integer("acl_version").notNull().default(1),
    archivedAt: timestamptzColumn("archived_at"),
    deletedAt: timestamptzColumn("deleted_at"),
    createdAt: timestamptzColumn("created_at").notNull().defaultNow(),
    updatedAt: timestamptzColumn("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("projects_organization_slug_unique").on(
      table.organizationId,
      table.slug,
    ),
    index("projects_organization_active_idx").on(
      table.organizationId,
      table.deletedAt,
    ),
    check("projects_id_uuid_v7_check", uuidV7Check(table.id)),
    check("projects_acl_version_check", sql`${table.aclVersion} > 0`),
    check(
      "projects_lifecycle_check",
      sql`${table.deletedAt} is null or ${table.archivedAt} is null`,
    ),
  ],
);

export const projectMember = pgTable(
  "project_members",
  {
    projectId: uuidV7Column<ProjectId>("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: uuidV7Column<UserId>("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "restrict" }),
    role: varchar("role", { length: 16 }).notNull(),
    createdAt: timestamptzColumn("created_at").notNull().defaultNow(),
    updatedAt: timestamptzColumn("updated_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.userId] }),
    index("project_members_user_idx").on(table.userId, table.projectId),
    check(
      "project_members_project_uuid_v7_check",
      uuidV7Check(table.projectId),
    ),
    check("project_members_user_uuid_v7_check", uuidV7Check(table.userId)),
    check(
      "project_members_role_check",
      sql`${table.role} in ('Owner', 'Editor', 'Viewer')`,
    ),
  ],
);

export const canvas = pgTable(
  "canvases",
  {
    id: uuidV7Column<CanvasId>("id").primaryKey(),
    projectId: uuidV7Column<ProjectId>("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    archivedAt: timestamptzColumn("archived_at"),
    deletedAt: timestamptzColumn("deleted_at"),
    createdAt: timestamptzColumn("created_at").notNull().defaultNow(),
    updatedAt: timestamptzColumn("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("canvases_project_active_idx").on(table.projectId, table.deletedAt),
    check("canvases_id_uuid_v7_check", uuidV7Check(table.id)),
    check("canvases_project_uuid_v7_check", uuidV7Check(table.projectId)),
    check(
      "canvases_lifecycle_check",
      sql`${table.deletedAt} is null or ${table.archivedAt} is null`,
    ),
  ],
);
