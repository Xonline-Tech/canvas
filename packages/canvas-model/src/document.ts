import type { CanvasId } from "@canvas/contracts";
import * as Y from "yjs";
import { edgeFromMap, edgeToMap } from "./edge";
import type { NodeScalarPatch } from "./node";
import { nodeFromMap, nodeToMap, patchNodeMap } from "./node";
import type { CanvasEdge, CanvasExport, CanvasNode } from "./schema";
import {
  CANVAS_MIN_READER_VERSION,
  CANVAS_SCHEMA_VERSION,
  CanvasDocumentError,
  CanvasExportSchema,
} from "./schema";

export type CanvasDocument = Readonly<{
  readonly doc: Y.Doc;
  readonly meta: Y.Map<unknown>;
  readonly nodes: Y.Map<Y.Map<unknown>>;
  readonly edges: Y.Map<Y.Map<unknown>>;
  readonly nodeOrder: Y.Array<string>;
  readonly edgeOrder: Y.Array<string>;
}>;

const createRoot = (doc: Y.Doc): CanvasDocument => ({
  doc,
  meta: doc.getMap("meta"),
  nodes: doc.getMap("nodes"),
  edges: doc.getMap("edges"),
  nodeOrder: doc.getArray("nodeOrder"),
  edgeOrder: doc.getArray("edgeOrder"),
});

export const createCanvasDocument = (canvasId?: CanvasId): CanvasDocument => {
  const document = createRoot(new Y.Doc());
  document.meta.set("schemaVersion", CANVAS_SCHEMA_VERSION);
  document.meta.set("minReaderVersion", CANVAS_MIN_READER_VERSION);
  if (canvasId !== undefined) document.meta.set("canvasId", canvasId);
  return document;
};

const assertRoot = (document: CanvasDocument): void => {
  if (
    document.meta.get("schemaVersion") !== CANVAS_SCHEMA_VERSION ||
    document.meta.get("minReaderVersion") !== CANVAS_MIN_READER_VERSION
  ) {
    throw new CanvasDocumentError("invalid_export", [
      "unsupported canvas schema reader",
    ]);
  }
};

const uniqueOrder = (ids: readonly string[]): string[] => {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  return ordered;
};

export const addNode = (document: CanvasDocument, node: CanvasNode): void => {
  assertRoot(document);
  const parsed = CanvasExportSchema.shape.nodes.element.parse(node);
  if (document.nodes.has(parsed.id))
    throw new CanvasDocumentError("invalid_patch", ["duplicate node id"]);
  document.doc.transact(() => {
    document.nodes.set(parsed.id, nodeToMap(parsed));
    document.nodeOrder.push([parsed.id]);
  });
};

export const addEdge = (document: CanvasDocument, edge: CanvasEdge): void => {
  assertRoot(document);
  const parsed = CanvasExportSchema.shape.edges.element.parse(edge);
  if (document.edges.has(parsed.id))
    throw new CanvasDocumentError("invalid_patch", ["duplicate edge id"]);
  if (
    !document.nodes.has(parsed.sourceNodeId) ||
    !document.nodes.has(parsed.targetNodeId)
  ) {
    throw new CanvasDocumentError("invalid_patch", ["edge endpoint missing"]);
  }
  document.doc.transact(() => {
    document.edges.set(parsed.id, edgeToMap(parsed));
    document.edgeOrder.push([parsed.id]);
  });
};

export const applyNodePatch = (
  document: CanvasDocument,
  patch: NodeScalarPatch,
): void => {
  assertRoot(document);
  const map = document.nodes.get(patch.id);
  if (map === undefined)
    throw new CanvasDocumentError("missing_node", [patch.id]);
  document.doc.transact(() => patchNodeMap(map, patch));
};

export const documentToExport = (document: CanvasDocument): CanvasExport => {
  assertRoot(document);
  const nodes = uniqueOrder(document.nodeOrder.toArray()).map((id) => {
    const node = document.nodes.get(id);
    if (node === undefined)
      throw new CanvasDocumentError("invalid_export", [
        `node order references ${id}`,
      ]);
    return nodeFromMap(node);
  });
  const edges = uniqueOrder(document.edgeOrder.toArray()).map((id) => {
    const edge = document.edges.get(id);
    if (edge === undefined)
      throw new CanvasDocumentError("invalid_export", [
        `edge order references ${id}`,
      ]);
    return edgeFromMap(edge);
  });
  return CanvasExportSchema.parse({
    schemaVersion: CANVAS_SCHEMA_VERSION,
    minReaderVersion: CANVAS_MIN_READER_VERSION,
    nodes,
    edges,
  });
};

export const importCanvasDocument = (input: unknown): CanvasDocument => {
  const parsed = typeof input === "string" ? JSON.parse(input) : input;
  const exportValue = CanvasExportSchema.safeParse(parsed);
  if (!exportValue.success) {
    throw new CanvasDocumentError(
      "invalid_export",
      exportValue.error.issues.map((issue) => issue.message),
    );
  }
  const document = createCanvasDocument();
  document.doc.transact(() => {
    for (const node of exportValue.data.nodes) {
      document.nodes.set(node.id, nodeToMap(node));
      document.nodeOrder.push([node.id]);
    }
    for (const edge of exportValue.data.edges) {
      document.edges.set(edge.id, edgeToMap(edge));
      document.edgeOrder.push([edge.id]);
    }
  });
  return document;
};
