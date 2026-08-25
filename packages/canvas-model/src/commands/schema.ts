import { type JsonValue, NodeIdSchema } from "@canvas/contracts";
import { z } from "zod";
import {
  CanvasEdgeSchema,
  CanvasNodeSchema,
  NodePositionSchema,
  NodeSizeSchema,
} from "../schema";

const version = z.number().int().nonnegative();
const actorSchema = z
  .object({
    origin: z.enum(["client", "server"]),
    actorId: NodeIdSchema,
    role: z.enum(["Owner", "Editor", "Viewer"]),
    aclVersion: version,
  })
  .strict();
const expectedSchema = z
  .object({
    schemaVersion: version,
    minReaderVersion: version,
    aclVersion: version,
  })
  .strict();
const patchSchema = z
  .object({
    title: CanvasNodeSchema.shape.title.optional(),
    position: NodePositionSchema.optional(),
    size: NodeSizeSchema.optional(),
  })
  .strict()
  .refine((patch) => Object.keys(patch).length > 0);
const jsonOrNull = z.union([z.null(), CanvasNodeSchema.shape.metadata]);
const fields = {
  commandId: NodeIdSchema,
  actor: actorSchema,
  expected: expectedSchema,
} as const;

export const canvasCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      ...fields,
      kind: z.literal("createNode"),
      node: CanvasNodeSchema,
    })
    .strict(),
  z
    .object({
      ...fields,
      kind: z.literal("updateNode"),
      nodeId: NodeIdSchema,
      patch: patchSchema,
    })
    .strict(),
  z
    .object({ ...fields, kind: z.literal("deleteNode"), nodeId: NodeIdSchema })
    .strict(),
  z
    .object({
      ...fields,
      kind: z.literal("moveNode"),
      nodeId: NodeIdSchema,
      position: NodePositionSchema,
    })
    .strict(),
  z
    .object({
      ...fields,
      kind: z.literal("resizeNode"),
      nodeId: NodeIdSchema,
      size: NodeSizeSchema,
    })
    .strict(),
  z
    .object({ ...fields, kind: z.literal("addEdge"), edge: CanvasEdgeSchema })
    .strict(),
  z
    .object({ ...fields, kind: z.literal("removeEdge"), edgeId: NodeIdSchema })
    .strict(),
  z
    .object({
      ...fields,
      kind: z.literal("reorderEdge"),
      edgeId: NodeIdSchema,
      order: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      ...fields,
      kind: z.literal("setResult"),
      nodeId: NodeIdSchema,
      result: jsonOrNull,
    })
    .strict(),
  z
    .object({
      ...fields,
      kind: z.literal("setReference"),
      nodeId: NodeIdSchema,
      reference: jsonOrNull,
    })
    .strict(),
]);

export type CanvasCommand = Readonly<z.infer<typeof canvasCommandSchema>>;
export type CommandJsonValue = JsonValue;

export class CanvasCommandError extends Error {
  public constructor(
    public readonly code:
      | "invalid_command"
      | "forbidden"
      | "stale_version"
      | "missing_node"
      | "missing_edge"
      | "duplicate_id"
      | "duplicate_edge"
      | "self_edge"
      | "cycle"
      | "invalid_document"
      | "apply_failed",
    public readonly issues: readonly string[],
  ) {
    super(`canvas command ${code}`);
    this.name = "CanvasCommandError";
  }
}

export const parseCanvasCommand = (input: unknown): CanvasCommand => {
  const parsed = canvasCommandSchema.safeParse(input);
  if (!parsed.success)
    throw new CanvasCommandError(
      "invalid_command",
      parsed.error.issues.map((issue) => issue.message),
    );
  return parsed.data;
};
