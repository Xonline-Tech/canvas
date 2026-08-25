import { z } from "zod";
import type { CanvasExport, CanvasNode } from "../schema";
import {
  CANVAS_MIN_READER_VERSION,
  CANVAS_SCHEMA_VERSION,
  CanvasEdgeSchema,
  CanvasNodeSchema,
} from "../schema";

const legacyReference = z.object({}).passthrough();
const legacyNodeSchema = z
  .object({
    id: CanvasNodeSchema.shape.id,
    kind: CanvasNodeSchema.shape.kind,
    title: CanvasNodeSchema.shape.title,
    position: CanvasNodeSchema.shape.position,
    size: CanvasNodeSchema.shape.size,
    metadata: CanvasNodeSchema.shape.metadata,
    plugin: CanvasNodeSchema.shape.plugin,
    assetRefs: z.array(legacyReference).max(256).default([]),
    promptRefs: z.array(legacyReference).max(256).default([]),
  })
  .strict();

const legacyExportSchema = z
  .object({
    schemaVersion: z.literal(0),
    minReaderVersion: z.literal(0),
    nodes: z.array(legacyNodeSchema).min(1),
    edges: z.array(CanvasEdgeSchema),
  })
  .strict();

export type LegacyCanvasExport = z.infer<typeof legacyExportSchema>;
export type MigrationKey =
  `canvas-schema:${number}/${number}->${number}/${number}`;

export type MigrationContext = Readonly<{
  readonly stableJson: (value: unknown) => string;
}>;

export type CanvasMigration = Readonly<{
  readonly key: MigrationKey;
  readonly sourceSchemaVersion: number;
  readonly sourceMinReaderVersion: number;
  readonly targetSchemaVersion: number;
  readonly targetMinReaderVersion: number;
  readonly migrate: (
    input: LegacyCanvasExport,
    context: MigrationContext,
  ) => CanvasExport;
}>;

const compareReference = (
  left: unknown,
  right: unknown,
  context: MigrationContext,
): number => context.stableJson(left).localeCompare(context.stableJson(right));

const firstReference = (
  references: readonly unknown[],
  context: MigrationContext,
): unknown | undefined =>
  [...references].sort((left, right) =>
    compareReference(left, right, context),
  )[0];

const migrateLegacyNode = (
  node: LegacyCanvasExport["nodes"][number],
  context: MigrationContext,
): CanvasNode => {
  const asset = firstReference(node.assetRefs, context);
  const prompt = firstReference(node.promptRefs, context);
  const candidate = {
    id: node.id,
    kind: node.kind,
    title: node.title,
    position: node.position,
    size: node.size,
    metadata: node.metadata,
    ...(asset === undefined ? {} : { assetRef: asset }),
    ...(prompt === undefined ? {} : { promptRef: prompt }),
    ...(node.plugin === undefined ? {} : { plugin: node.plugin }),
  };
  return CanvasNodeSchema.parse(candidate);
};

export const migrationRegistry: readonly CanvasMigration[] = [
  {
    key: "canvas-schema:0/0->1/1",
    sourceSchemaVersion: 0,
    sourceMinReaderVersion: 0,
    targetSchemaVersion: CANVAS_SCHEMA_VERSION,
    targetMinReaderVersion: CANVAS_MIN_READER_VERSION,
    migrate: (input, context) => ({
      schemaVersion: CANVAS_SCHEMA_VERSION,
      minReaderVersion: CANVAS_MIN_READER_VERSION,
      nodes: input.nodes.map((node) => migrateLegacyNode(node, context)),
      edges: input.edges,
    }),
  },
];

export const parseLegacyCanvasExport = (input: unknown): LegacyCanvasExport =>
  legacyExportSchema.parse(input);

export const currentVersionKey =
  `canvas-schema:${CANVAS_SCHEMA_VERSION}/${CANVAS_MIN_READER_VERSION}->${CANVAS_SCHEMA_VERSION}/${CANVAS_MIN_READER_VERSION}` as const;
