import type {
  CanvasId,
  ProjectId,
  PromptId,
  PromptMetadata,
  PromptReferenceId,
  PromptVariables,
  PromptVersionId,
} from "@canvas/contracts";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { timestamptzColumn, uuidV7Check, uuidV7Column } from "./conventions";
import { canvas, project } from "./projects";

export const prompt = pgTable(
  "prompts",
  {
    id: uuidV7Column<PromptId>("id").primaryKey(),
    projectId: uuidV7Column<ProjectId>("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: varchar("slug", { length: 63 }).notNull(),
    nextVersion: integer("next_version").notNull().default(1),
    hiddenAt: timestamptzColumn("hidden_at"),
    createdAt: timestamptzColumn("created_at").notNull().defaultNow(),
    updatedAt: timestamptzColumn("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("prompts_project_slug_unique").on(table.projectId, table.slug),
    unique("prompts_project_id_id_unique").on(table.projectId, table.id),
    index("prompts_project_visible_idx").on(table.projectId, table.hiddenAt),
    check("prompts_id_uuid_v7_check", uuidV7Check(table.id)),
    check("prompts_project_uuid_v7_check", uuidV7Check(table.projectId)),
    check("prompts_next_version_check", sql`${table.nextVersion} > 0`),
  ],
);

export const promptVersion = pgTable(
  "prompt_versions",
  {
    id: uuidV7Column<PromptVersionId>("id").primaryKey(),
    promptId: uuidV7Column<PromptId>("prompt_id")
      .notNull()
      .references(() => prompt.id, { onDelete: "restrict" }),
    version: integer("version").notNull(),
    body: text("body").notNull(),
    variables: jsonb("variables").$type<PromptVariables>().notNull(),
    metadata: jsonb("metadata").$type<PromptMetadata>().notNull(),
    createdAt: timestamptzColumn("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("prompt_versions_prompt_version_unique").on(
      table.promptId,
      table.version,
    ),
    unique("prompt_versions_prompt_id_id_unique").on(table.promptId, table.id),
    index("prompt_versions_prompt_created_idx").on(
      table.promptId,
      table.createdAt,
    ),
    check("prompt_versions_id_uuid_v7_check", uuidV7Check(table.id)),
    check("prompt_versions_prompt_uuid_v7_check", uuidV7Check(table.promptId)),
    check("prompt_versions_number_check", sql`${table.version} > 0`),
    check(
      "prompt_versions_body_bytes_check",
      sql`octet_length(${table.body}) between 1 and 65536`,
    ),
    check(
      "prompt_versions_variables_check",
      sql`jsonb_typeof(${table.variables}) = 'array' and pg_column_size(${table.variables}) <= 32768`,
    ),
    check(
      "prompt_versions_metadata_check",
      sql`jsonb_typeof(${table.metadata}) = 'object' and pg_column_size(${table.metadata}) <= 16384`,
    ),
  ],
);

export const promptReference = pgTable(
  "prompt_references",
  {
    id: uuidV7Column<PromptReferenceId>("id").primaryKey(),
    projectId: uuidV7Column<ProjectId>("project_id").notNull(),
    promptId: uuidV7Column<PromptId>("prompt_id").notNull(),
    promptVersionId:
      uuidV7Column<PromptVersionId>("prompt_version_id").notNull(),
    canvasId: uuidV7Column<CanvasId>("canvas_id")
      .notNull()
      .references(() => canvas.id, { onDelete: "restrict" }),
    referenceKey: varchar("reference_key", { length: 120 }).notNull(),
    createdAt: timestamptzColumn("created_at").notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.projectId, table.promptId],
      foreignColumns: [prompt.projectId, prompt.id],
      name: "prompt_references_project_prompt_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.promptId, table.promptVersionId],
      foreignColumns: [promptVersion.promptId, promptVersion.id],
      name: "prompt_references_prompt_version_fk",
    }).onDelete("restrict"),
    unique("prompt_references_canvas_key_unique").on(
      table.canvasId,
      table.referenceKey,
    ),
    index("prompt_references_version_idx").on(table.promptVersionId),
    index("prompt_references_project_idx").on(table.projectId, table.id),
    check("prompt_references_id_uuid_v7_check", uuidV7Check(table.id)),
    check(
      "prompt_references_project_uuid_v7_check",
      uuidV7Check(table.projectId),
    ),
    check(
      "prompt_references_prompt_uuid_v7_check",
      uuidV7Check(table.promptId),
    ),
    check(
      "prompt_references_version_uuid_v7_check",
      uuidV7Check(table.promptVersionId),
    ),
    check(
      "prompt_references_canvas_uuid_v7_check",
      uuidV7Check(table.canvasId),
    ),
  ],
);
