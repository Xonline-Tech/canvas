import type { JsonValue } from "@canvas/contracts";
import {
  AssetIdSchema,
  AssetVersionIdSchema,
  NodeIdSchema,
  PluginIdSchema,
  PluginVersionIdSchema,
  PromptIdSchema,
  PromptVersionIdSchema,
} from "@canvas/contracts";
import { z } from "zod";

export const CANVAS_SCHEMA_VERSION = 1;
export const CANVAS_MIN_READER_VERSION = 1;

export const CANVAS_DOCUMENT_LIMITS = Object.freeze({
  updateBytes: 4 * 1024 * 1024,
  encodedStateBytes: 128 * 1024 * 1024,
  nodes: 25_000,
  edges: 100_000,
  encodedStructs: 2_000_000,
  tombstoneBytes: 32 * 1024 * 1024,
  stringBytes: 64 * 1024,
  pluginDataBytes: 256 * 1024,
  metadataBytes: 64 * 1024,
} as const);

const textEncoder = new TextEncoder();
const forbiddenStringPattern = /(?:^data:|;base64,|\bsecret\b|\btoken=)/iu;

export class CanvasDocumentError extends Error {
  public constructor(
    public readonly code: "invalid_export" | "missing_node" | "invalid_patch",
    public readonly issues: readonly string[],
  ) {
    super(`canvas document ${code}`);
  }
}

export const utf8Bytes = (value: string): number =>
  textEncoder.encode(value).byteLength;

const boundedString = (maxBytes: number): z.ZodType<string> =>
  z
    .string()
    .refine((value) => utf8Bytes(value) <= maxBytes)
    .refine((value) => !forbiddenStringPattern.test(value));

type JsonScanState = Readonly<{
  readonly maxBytes: number;
  readonly active: WeakSet<object>;
}>;

const isPlainJsonGraph = (
  value: unknown,
  depth: number,
  state: JsonScanState,
): value is JsonValue => {
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return !forbiddenStringPattern.test(value);
  if (typeof value !== "object" || depth >= 16 || state.active.has(value))
    return false;
  if (Array.isArray(value)) return isPlainJsonArray(value, depth, state);
  return isPlainJsonObject(value, depth, state);
};

const isPlainJsonArray = (
  value: readonly unknown[],
  depth: number,
  state: JsonScanState,
): value is readonly JsonValue[] => {
  if (Object.getPrototypeOf(value) !== Array.prototype || value.length > 256)
    return false;
  state.active.add(value);
  const safe = value.every((entry) =>
    isPlainJsonGraph(entry, depth + 1, state),
  );
  state.active.delete(value);
  return safe;
};

const isPlainJsonObject = (
  value: object,
  depth: number,
  state: JsonScanState,
): value is { readonly [key: string]: JsonValue } => {
  if (Object.getPrototypeOf(value) !== Object.prototype) return false;
  const entries = Object.entries(value);
  if (entries.length > 256) return false;
  state.active.add(value);
  const safe = entries.every(
    ([key, entry]) =>
      utf8Bytes(key) <= 256 && isPlainJsonGraph(entry, depth + 1, state),
  );
  state.active.delete(value);
  return safe;
};

const scanJsonStrings = (value: JsonValue): boolean => {
  if (typeof value === "string") return !forbiddenStringPattern.test(value);
  if (Array.isArray(value)) return value.every(scanJsonStrings);
  if (value !== null && typeof value === "object") {
    return Object.values(value).every(scanJsonStrings);
  }
  return true;
};

const boundedJson = (maxBytes: number): z.ZodType<JsonValue> =>
  z
    .custom<JsonValue>((value) =>
      isPlainJsonGraph(value, 0, { maxBytes, active: new WeakSet() }),
    )
    .refine((value) => utf8Bytes(JSON.stringify(value)) <= maxBytes)
    .refine(scanJsonStrings);

const coordinateSchema = z.number().finite().min(-1_000_000).max(1_000_000);
const dimensionSchema = z.number().finite().positive().max(100_000);

export const CanvasNodeKindSchema = z.union([
  z.literal("text"),
  z.literal("image"),
  z.literal("video"),
  z.literal("plugin"),
]);
export type CanvasNodeKind = z.infer<typeof CanvasNodeKindSchema>;

export const NodePositionSchema = z
  .object({ x: coordinateSchema, y: coordinateSchema })
  .strict();
export type NodePosition = z.infer<typeof NodePositionSchema>;

export const NodeSizeSchema = z
  .object({ width: dimensionSchema, height: dimensionSchema })
  .strict();
export type NodeSize = z.infer<typeof NodeSizeSchema>;

export const CanvasAssetRefSchema = z
  .object({
    assetId: AssetIdSchema,
    assetVersionId: AssetVersionIdSchema,
    role: boundedString(64),
  })
  .strict();
export type CanvasAssetRef = z.infer<typeof CanvasAssetRefSchema>;

export const CanvasPromptRefSchema = z
  .object({
    promptId: PromptIdSchema,
    promptVersionId: PromptVersionIdSchema,
  })
  .strict();
export type CanvasPromptRef = z.infer<typeof CanvasPromptRefSchema>;

export const CanvasPluginRefSchema = z
  .object({
    pluginId: PluginIdSchema,
    pluginVersionId: PluginVersionIdSchema,
    nodeType: boundedString(256),
    data: boundedJson(CANVAS_DOCUMENT_LIMITS.pluginDataBytes).default({}),
  })
  .strict();
export type CanvasPluginRef = z.infer<typeof CanvasPluginRefSchema>;

export const CanvasNodeSchema = z
  .object({
    id: NodeIdSchema,
    kind: CanvasNodeKindSchema,
    title: boundedString(CANVAS_DOCUMENT_LIMITS.stringBytes),
    position: NodePositionSchema,
    size: NodeSizeSchema,
    metadata: boundedJson(CANVAS_DOCUMENT_LIMITS.metadataBytes).default({}),
    assetRef: CanvasAssetRefSchema.optional(),
    promptRef: CanvasPromptRefSchema.optional(),
    plugin: CanvasPluginRefSchema.optional(),
  })
  .strict()
  .refine((node) => node.kind === "plugin" || node.plugin === undefined)
  .refine((node) => node.kind !== "plugin" || node.plugin !== undefined);
export type CanvasNode = z.infer<typeof CanvasNodeSchema>;

export const CanvasEdgeSchema = z
  .object({
    id: NodeIdSchema,
    sourceNodeId: NodeIdSchema,
    targetNodeId: NodeIdSchema,
    order: z.number().int().nonnegative().max(CANVAS_DOCUMENT_LIMITS.edges),
    metadata: boundedJson(CANVAS_DOCUMENT_LIMITS.metadataBytes).default({}),
  })
  .strict();
export type CanvasEdge = z.infer<typeof CanvasEdgeSchema>;

export const CanvasExportSchema = z
  .object({
    schemaVersion: z.literal(CANVAS_SCHEMA_VERSION),
    minReaderVersion: z.literal(CANVAS_MIN_READER_VERSION),
    nodes: z.array(CanvasNodeSchema).min(1).max(CANVAS_DOCUMENT_LIMITS.nodes),
    edges: z.array(CanvasEdgeSchema).max(CANVAS_DOCUMENT_LIMITS.edges),
  })
  .strict()
  .superRefine((value, context) => {
    const nodeIds = new Set(value.nodes.map((node) => node.id));
    if (nodeIds.size !== value.nodes.length) {
      context.addIssue({ code: "custom", message: "duplicate node id" });
    }
    for (const edge of value.edges) {
      if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) {
        context.addIssue({ code: "custom", message: "edge endpoint missing" });
      }
    }
    if (
      new Set(value.edges.map((edge) => edge.id)).size !== value.edges.length
    ) {
      context.addIssue({ code: "custom", message: "duplicate edge id" });
    }
  });
export type CanvasExport = z.infer<typeof CanvasExportSchema>;

export type CanvasValidationResult =
  | { readonly ok: true; readonly value: CanvasExport }
  | { readonly ok: false; readonly issues: readonly string[] };

export const validateCanvasExport = (
  input: unknown,
): CanvasValidationResult => {
  const parsed = CanvasExportSchema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data };
  return {
    ok: false,
    issues: parsed.error.issues.map((issue) => issue.message),
  };
};
