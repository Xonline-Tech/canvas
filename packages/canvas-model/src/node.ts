import * as Y from "yjs";
import type { CanvasNode, NodePosition, NodeSize } from "./schema";
import { CanvasDocumentError, CanvasNodeSchema } from "./schema";

export type CanvasNodeMap = Y.Map<unknown>;
export type NodeScalarPatch = Readonly<{
  readonly id: string;
  readonly title?: string;
  readonly position?: NodePosition;
  readonly size?: NodeSize;
}>;

const putJsonMap = (
  target: Y.Map<unknown>,
  key: string,
  value: unknown,
): void => {
  if (value !== undefined) target.set(key, value);
};

const pairMap = (
  entries: readonly (readonly [string, number])[],
): Y.Map<unknown> => {
  const map = new Y.Map<unknown>();
  for (const [key, value] of entries) map.set(key, value);
  return map;
};

export const nodeToMap = (node: CanvasNode): CanvasNodeMap => {
  const map = new Y.Map<unknown>();
  map.set("id", node.id);
  map.set("kind", node.kind);
  map.set("title", node.title);
  map.set(
    "position",
    pairMap([
      ["x", node.position.x],
      ["y", node.position.y],
    ]),
  );
  map.set(
    "size",
    pairMap([
      ["width", node.size.width],
      ["height", node.size.height],
    ]),
  );
  map.set("metadata", node.metadata);
  putJsonMap(map, "assetRef", node.assetRef);
  putJsonMap(map, "promptRef", node.promptRef);
  putJsonMap(map, "plugin", node.plugin);
  return map;
};

const yValueToPlain = (value: unknown): unknown => {
  if (value instanceof Y.Map) {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of value.entries())
      result[key] = yValueToPlain(entry);
    return result;
  }
  return value;
};

const mapToObject = (map: CanvasNodeMap): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  for (const [key, value] of map.entries()) result[key] = yValueToPlain(value);
  return result;
};

export const nodeFromMap = (map: CanvasNodeMap): CanvasNode => {
  const parsed = CanvasNodeSchema.safeParse(mapToObject(map));
  if (!parsed.success) {
    throw new CanvasDocumentError(
      "invalid_export",
      parsed.error.issues.map((issue) => issue.message),
    );
  }
  return parsed.data;
};

export const patchNodeMap = (
  map: CanvasNodeMap,
  patch: NodeScalarPatch,
): void => {
  if (patch.title !== undefined) map.set("title", patch.title);
  if (patch.position !== undefined) {
    const position = map.get("position");
    if (!(position instanceof Y.Map))
      throw new CanvasDocumentError("invalid_patch", ["position map missing"]);
    position.set("x", patch.position.x);
    position.set("y", patch.position.y);
  }
  if (patch.size !== undefined) {
    const size = map.get("size");
    if (!(size instanceof Y.Map))
      throw new CanvasDocumentError("invalid_patch", ["size map missing"]);
    size.set("width", patch.size.width);
    size.set("height", patch.size.height);
  }
};
