import { createHash } from "node:crypto";
import { canonicalCanvasJson, exportCanvasDocument } from "../canonical";
import { type CanvasDocument, importCanvasDocument } from "../document";
import { edgeToMap } from "../edge";
import { nodeToMap } from "../node";
import {
  CANVAS_MIN_READER_VERSION,
  CANVAS_SCHEMA_VERSION,
  CanvasDocumentError,
  type CanvasExport,
  CanvasExportSchema,
} from "../schema";
import {
  currentVersionKey,
  type MigrationContext,
  migrationRegistry,
  parseLegacyCanvasExport,
} from "./registry";

export class CanvasMigrationError extends Error {
  public constructor(
    public readonly code:
      | "unsupported_version"
      | "invalid_candidate"
      | "commit_failed",
    public readonly issues: readonly string[],
  ) {
    super(`canvas migration ${code}`);
  }
}

export type CanvasMigrationPlan = Readonly<{
  readonly source: CanvasExport;
  readonly snapshot: string;
  readonly candidate: CanvasDocument;
  readonly candidateExport: CanvasExport;
  readonly marker: string;
  readonly markerSha256: string;
}>;

const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
};

const snapshotLegacy = (
  input: ReturnType<typeof parseLegacyCanvasExport>,
): string =>
  stableJson({
    ...input,
    nodes: [...input.nodes].sort((left, right) =>
      left.id.localeCompare(right.id),
    ),
    edges: [...input.edges].sort((left, right) =>
      left.id.localeCompare(right.id),
    ),
  });

const context: MigrationContext = { stableJson };

const versionError = (input: unknown): CanvasMigrationError =>
  new CanvasMigrationError("unsupported_version", [
    `unsupported schema/minReader version: ${stableJson(input)}`,
  ]);

const makePlan = (
  source: CanvasExport,
  snapshot: string,
  candidateExport: CanvasExport,
  marker: string,
): CanvasMigrationPlan => {
  const candidate = importCanvasDocument(candidateExport);
  candidate.meta.set("migrationMarker", marker);
  CanvasExportSchema.parse(exportCanvasDocument(candidate));
  return {
    source,
    snapshot,
    candidate,
    candidateExport,
    marker,
    markerSha256: createHash("sha256").update(marker).digest("hex"),
  };
};

export const migrateCanvasExport = (input: unknown): CanvasMigrationPlan => {
  const current = CanvasExportSchema.safeParse(input);
  if (current.success) {
    return makePlan(
      current.data,
      canonicalCanvasJson(current.data),
      current.data,
      currentVersionKey,
    );
  }
  let legacy: ReturnType<typeof parseLegacyCanvasExport>;
  try {
    legacy = parseLegacyCanvasExport(input);
  } catch (error) {
    if (error instanceof Error) {
      throw versionError({ input, reason: error.message });
    }
    throw error;
  }
  const migration = migrationRegistry.find(
    (entry) =>
      entry.sourceSchemaVersion === legacy.schemaVersion &&
      entry.sourceMinReaderVersion === legacy.minReaderVersion,
  );
  if (migration === undefined) throw versionError(input);
  try {
    const candidateExport = migration.migrate(legacy, context);
    CanvasExportSchema.parse(candidateExport);
    return makePlan(
      candidateExport,
      snapshotLegacy(legacy),
      candidateExport,
      migration.key,
    );
  } catch (error) {
    if (error instanceof CanvasMigrationError) throw error;
    if (error instanceof CanvasDocumentError || error instanceof Error) {
      throw new CanvasMigrationError("invalid_candidate", [error.message]);
    }
    throw error;
  }
};

export const migrateCanvasDocument = (
  source: CanvasDocument,
): CanvasMigrationPlan => migrateCanvasExport(exportCanvasDocument(source));

const clearRoot = (document: CanvasDocument): void => {
  for (const key of document.meta.keys()) document.meta.delete(key);
  for (const key of document.nodes.keys()) document.nodes.delete(key);
  for (const key of document.edges.keys()) document.edges.delete(key);
  document.nodeOrder.delete(0, document.nodeOrder.length);
  document.edgeOrder.delete(0, document.edgeOrder.length);
};

const writeExport = (
  document: CanvasDocument,
  value: CanvasExport,
  marker: string,
): void => {
  clearRoot(document);
  document.meta.set("schemaVersion", CANVAS_SCHEMA_VERSION);
  document.meta.set("minReaderVersion", CANVAS_MIN_READER_VERSION);
  document.meta.set("migrationMarker", marker);
  for (const node of value.nodes) {
    document.nodes.set(node.id, nodeToMap(node));
    document.nodeOrder.push([node.id]);
  }
  for (const edge of value.edges) {
    document.edges.set(edge.id, edgeToMap(edge));
    document.edgeOrder.push([edge.id]);
  }
};

export const commitCanvasMigration = (
  source: CanvasDocument,
  plan: CanvasMigrationPlan,
  onCommit?: (candidate: CanvasDocument) => void,
): void => {
  const before = exportCanvasDocument(source);
  const candidate = importCanvasDocument(plan.candidateExport);
  try {
    source.doc.transact(() =>
      writeExport(source, plan.candidateExport, plan.marker),
    );
    onCommit?.(candidate);
  } catch (error) {
    source.doc.transact(() => writeExport(source, before, "recovery"));
    if (error instanceof Error) {
      throw new CanvasMigrationError("commit_failed", [error.message]);
    }
    throw error;
  }
};

export const recoverCanvasDocument = (snapshot: string): CanvasDocument => {
  try {
    const value: unknown = JSON.parse(snapshot);
    const current = CanvasExportSchema.safeParse(value);
    if (current.success) return importCanvasDocument(current.data);
    return migrateCanvasExport(value).candidate;
  } catch (error) {
    if (error instanceof Error) {
      throw new CanvasMigrationError("invalid_candidate", [error.message]);
    }
    throw error;
  }
};
