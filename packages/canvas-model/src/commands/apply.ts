import * as Y from "yjs";
import { exportCanvasDocument } from "../canonical";
import type { CanvasDocument } from "../document";
import { edgeToMap } from "../edge";
import { nodeFromMap, nodeToMap, patchNodeMap } from "../node";
import type { CanvasExport } from "../schema";
import {
  type CanvasCommand,
  CanvasCommandError,
  type CommandJsonValue,
} from "./schema";
import {
  appliedCommands,
  orderedEdgeIds,
  validateCanvasCommand,
} from "./validation";

const resetEdgeOrder = (document: CanvasDocument): void => {
  document.edgeOrder.delete(0, document.edgeOrder.length);
  document.edgeOrder.push(orderedEdgeIds(document));
};

const setMetadataValue = (
  document: CanvasDocument,
  nodeId: string,
  key: "result" | "reference",
  value: CommandJsonValue,
): void => {
  const map = document.nodes.get(nodeId);
  if (map === undefined) throw new CanvasCommandError("missing_node", [nodeId]);
  const node = nodeFromMap(map);
  const metadata =
    node.metadata !== null &&
    typeof node.metadata === "object" &&
    !Array.isArray(node.metadata)
      ? node.metadata
      : {};
  map.set("metadata", { ...metadata, [key]: value });
};

const updateNode = (
  document: CanvasDocument,
  nodeId: string,
  patch: Readonly<{
    readonly title?: string | undefined;
    readonly position?: { readonly x: number; readonly y: number } | undefined;
    readonly size?:
      | {
          readonly width: number;
          readonly height: number;
        }
      | undefined;
  }>,
): void => {
  const map = document.nodes.get(nodeId);
  if (map === undefined) throw new CanvasCommandError("missing_node", [nodeId]);
  patchNodeMap(map, {
    id: nodeId,
    ...(patch.title === undefined ? {} : { title: patch.title }),
    ...(patch.position === undefined ? {} : { position: patch.position }),
    ...(patch.size === undefined ? {} : { size: patch.size }),
  });
};

const applyMutation = (
  document: CanvasDocument,
  command: CanvasCommand,
): void => {
  switch (command.kind) {
    case "createNode":
      document.nodes.set(command.node.id, nodeToMap(command.node));
      document.nodeOrder.push([command.node.id]);
      return;
    case "updateNode":
      updateNode(document, command.nodeId, command.patch);
      return;
    case "moveNode":
      updateNode(document, command.nodeId, { position: command.position });
      return;
    case "resizeNode":
      updateNode(document, command.nodeId, { size: command.size });
      return;
    case "deleteNode": {
      document.nodes.delete(command.nodeId);
      const edgeIds = [...document.edges.entries()]
        .filter(
          ([, map]) =>
            map.get("sourceNodeId") === command.nodeId ||
            map.get("targetNodeId") === command.nodeId,
        )
        .map(([id]) => id);
      for (const edgeId of edgeIds) document.edges.delete(edgeId);
      document.nodeOrder.delete(0, document.nodeOrder.length);
      document.nodeOrder.push([...document.nodes.keys()]);
      resetEdgeOrder(document);
      return;
    }
    case "addEdge":
      document.edges.set(command.edge.id, edgeToMap(command.edge));
      resetEdgeOrder(document);
      return;
    case "removeEdge":
      document.edges.delete(command.edgeId);
      resetEdgeOrder(document);
      return;
    case "reorderEdge": {
      const map = document.edges.get(command.edgeId);
      if (map === undefined)
        throw new CanvasCommandError("missing_edge", [command.edgeId]);
      map.set("order", command.order);
      resetEdgeOrder(document);
      return;
    }
    case "setResult":
      setMetadataValue(document, command.nodeId, "result", command.result);
      return;
    case "setReference":
      setMetadataValue(
        document,
        command.nodeId,
        "reference",
        command.reference,
      );
      return;
    default:
      assertNever(command);
  }
};

const restore = (document: CanvasDocument, value: CanvasExport): void => {
  for (const id of document.nodes.keys()) document.nodes.delete(id);
  for (const id of document.edges.keys()) document.edges.delete(id);
  document.nodeOrder.delete(0, document.nodeOrder.length);
  document.edgeOrder.delete(0, document.edgeOrder.length);
  for (const node of value.nodes) {
    document.nodes.set(node.id, nodeToMap(node));
    document.nodeOrder.push([node.id]);
  }
  for (const edge of value.edges) {
    document.edges.set(edge.id, edgeToMap(edge));
    document.edgeOrder.push([edge.id]);
  }
};

const rejectionCode = (
  issues: readonly string[],
): ConstructorParameters<typeof CanvasCommandError>[0] => {
  const issue = issues[0] ?? "invalid command";
  if (issue.includes("viewer")) return "forbidden";
  if (issue.includes("stale")) return "stale_version";
  if (issue.includes("missing node")) return "missing_node";
  if (issue.includes("missing edge")) return "missing_edge";
  if (issue.includes("duplicate node")) return "duplicate_id";
  if (issue.includes("duplicate edge id")) return "duplicate_id";
  if (issue.includes("duplicate edge")) return "duplicate_edge";
  if (issue.includes("self edge")) return "self_edge";
  if (issue.includes("cycle")) return "cycle";
  return "invalid_command";
};

export const applyCanvasCommand = (
  document: CanvasDocument,
  command: CanvasCommand,
): { readonly kind: "applied" | "duplicate" } => {
  if (appliedCommands(document)?.has(command.commandId))
    return { kind: "duplicate" };
  const checked = validateCanvasCommand(document, command);
  if (!checked.ok)
    throw new CanvasCommandError(rejectionCode(checked.issues), checked.issues);
  const before = exportCanvasDocument(document);
  try {
    document.doc.transact(() => {
      applyMutation(document, command);
      let log = appliedCommands(document);
      if (log === undefined) {
        log = new Y.Map<boolean>();
        document.meta.set("appliedCommands", log);
      }
      log.set(command.commandId, true);
    });
  } catch (error) {
    document.doc.transact(() => restore(document, before));
    if (error instanceof CanvasCommandError) throw error;
    if (error instanceof Error)
      throw new CanvasCommandError("apply_failed", [error.message]);
    throw error;
  }
  return { kind: "applied" };
};

const assertNever = (value: never): never => {
  throw new CanvasCommandError("invalid_command", [
    `unknown command ${String(value)}`,
  ]);
};
