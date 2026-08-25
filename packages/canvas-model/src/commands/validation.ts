import * as Y from "yjs";
import { exportCanvasDocument } from "../canonical";
import type { CanvasDocument } from "../document";
import { compareEdgeOrder, detectCanvasCycle } from "../graph";
import { CANVAS_MIN_READER_VERSION, CANVAS_SCHEMA_VERSION } from "../schema";
import { type CanvasCommand, CanvasCommandError } from "./schema";

export type CommandDecision =
  | { readonly ok: true }
  | { readonly ok: false; readonly issues: readonly string[] };

export const appliedCommands = (
  document: CanvasDocument,
): Y.Map<boolean> | undefined => {
  const value = document.meta.get("appliedCommands");
  return value instanceof Y.Map ? value : undefined;
};

const currentExport = (document: CanvasDocument) => {
  try {
    return exportCanvasDocument(document);
  } catch (error) {
    if (error instanceof Error)
      throw new CanvasCommandError("invalid_document", [error.message]);
    throw error;
  }
};

export const validateCanvasCommand = (
  document: CanvasDocument,
  command: CanvasCommand,
): CommandDecision => {
  if (appliedCommands(document)?.has(command.commandId)) return { ok: true };
  if (command.actor.role === "Viewer")
    return { ok: false, issues: ["viewer cannot mutate canvas"] };
  if (
    command.expected.schemaVersion !== CANVAS_SCHEMA_VERSION ||
    command.expected.minReaderVersion !== CANVAS_MIN_READER_VERSION ||
    command.expected.aclVersion !== command.actor.aclVersion ||
    (document.meta.get("aclVersion") ?? 0) !== command.expected.aclVersion
  )
    return { ok: false, issues: ["stale canvas version"] };
  const value = currentExport(document);
  switch (command.kind) {
    case "createNode":
      return document.nodes.has(command.node.id)
        ? { ok: false, issues: ["duplicate node id"] }
        : { ok: true };
    case "updateNode":
    case "moveNode":
    case "resizeNode":
    case "setResult":
    case "setReference":
    case "deleteNode":
      return document.nodes.has(command.nodeId)
        ? { ok: true }
        : { ok: false, issues: ["missing node"] };
    case "addEdge": {
      const { edge } = command;
      if (document.edges.has(edge.id))
        return { ok: false, issues: ["duplicate edge id"] };
      if (edge.sourceNodeId === edge.targetNodeId)
        return { ok: false, issues: ["self edge"] };
      if (
        !document.nodes.has(edge.sourceNodeId) ||
        !document.nodes.has(edge.targetNodeId)
      )
        return { ok: false, issues: ["edge endpoint missing"] };
      if (
        value.edges.some(
          (entry) =>
            entry.sourceNodeId === edge.sourceNodeId &&
            entry.targetNodeId === edge.targetNodeId,
        )
      )
        return { ok: false, issues: ["duplicate edge"] };
      return detectCanvasCycle({ ...value, edges: [...value.edges, edge] })
        ? { ok: false, issues: ["canvas graph contains cycle"] }
        : { ok: true };
    }
    case "removeEdge":
    case "reorderEdge":
      return document.edges.has(command.edgeId)
        ? { ok: true }
        : { ok: false, issues: ["missing edge"] };
    default:
      return assertNever(command);
  }
};

const assertNever = (value: never): never => {
  throw new CanvasCommandError("invalid_command", [
    `unknown command ${String(value)}`,
  ]);
};

export const orderedEdgeIds = (document: CanvasDocument): string[] =>
  [...document.edges.entries()]
    .map(([id, map]) => ({ id, order: Number(map.get("order")) }))
    .sort(compareEdgeOrder)
    .map(({ id }) => id);
