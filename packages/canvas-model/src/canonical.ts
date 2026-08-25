import { createHash } from "node:crypto";
import type { CanvasDocument } from "./document";
import { documentToExport, importCanvasDocument } from "./document";
import type { CanvasEdge, CanvasExport, CanvasNode } from "./schema";
import {
  CanvasDocumentError,
  CanvasExportSchema,
  validateCanvasExport,
} from "./schema";

const sortById = <Value extends { readonly id: string }>(
  values: readonly Value[],
): Value[] =>
  [...values].sort((left, right) => left.id.localeCompare(right.id));

const canonicalValue = (value: CanvasExport): CanvasExport => ({
  schemaVersion: value.schemaVersion,
  minReaderVersion: value.minReaderVersion,
  nodes: sortById(value.nodes).map((node) => ({
    ...node,
    metadata: node.metadata,
    plugin:
      node.plugin === undefined
        ? undefined
        : { ...node.plugin, data: node.plugin.data },
  })),
  edges: sortById(value.edges).map((edge) => ({
    ...edge,
    metadata: edge.metadata,
  })),
});

const stableJsonValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stableJsonValue);
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, stableJsonValue(entry)]);
    return Object.fromEntries(entries);
  }
  return value;
};

export const canonicalCanvasJson = (input: unknown): string => {
  const parsed = validateCanvasExport(
    typeof input === "string" ? JSON.parse(input) : input,
  );
  if (!parsed.ok)
    throw new CanvasDocumentError("invalid_export", parsed.issues);
  return JSON.stringify(stableJsonValue(canonicalValue(parsed.value)));
};

export const exportCanvasDocument = (document: CanvasDocument): CanvasExport =>
  canonicalValue(documentToExport(document));

export const importCanonicalCanvas = (input: unknown): CanvasDocument =>
  importCanvasDocument(canonicalCanvasJson(input));

export const canvasExportSha256 = (input: unknown): string =>
  createHash("sha256").update(canonicalCanvasJson(input)).digest("hex");

export const parseCanonicalCanvas = (input: unknown): CanvasExport =>
  CanvasExportSchema.parse(JSON.parse(canonicalCanvasJson(input)));

export type { CanvasNode, CanvasEdge };
