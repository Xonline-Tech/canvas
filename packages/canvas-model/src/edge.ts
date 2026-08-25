import * as Y from "yjs";
import type { CanvasEdge } from "./schema";
import { CanvasDocumentError, CanvasEdgeSchema } from "./schema";

export type CanvasEdgeMap = Y.Map<unknown>;

export const edgeToMap = (edge: CanvasEdge): CanvasEdgeMap =>
  new Y.Map<unknown>([
    ["id", edge.id],
    ["sourceNodeId", edge.sourceNodeId],
    ["targetNodeId", edge.targetNodeId],
    ["order", edge.order],
    ["metadata", edge.metadata],
  ]);

export const edgeFromMap = (map: CanvasEdgeMap): CanvasEdge => {
  const value: Record<string, unknown> = {};
  for (const [key, entry] of map.entries()) value[key] = entry;
  const parsed = CanvasEdgeSchema.safeParse(value);
  if (!parsed.success) {
    throw new CanvasDocumentError(
      "invalid_export",
      parsed.error.issues.map((issue) => issue.message),
    );
  }
  return parsed.data;
};
