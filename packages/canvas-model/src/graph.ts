import type { CanvasExport } from "./schema";

type EdgeOrder = Readonly<{
  readonly order: number;
  readonly id: string;
}>;

const orderedEdges = (
  value: CanvasExport,
): readonly CanvasExport["edges"][number][] =>
  [...value.edges].sort((left, right) => {
    const order = left.order - right.order;
    return order === 0 ? left.id.localeCompare(right.id) : order;
  });

export const detectCanvasCycle = (value: CanvasExport): boolean => {
  const adjacency = new Map<string, string[]>();
  for (const edge of orderedEdges(value)) {
    const targets = adjacency.get(edge.sourceNodeId) ?? [];
    targets.push(edge.targetNodeId);
    adjacency.set(edge.sourceNodeId, targets);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (nodeId: string): boolean => {
    if (visiting.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visiting.add(nodeId);
    for (const target of adjacency.get(nodeId) ?? []) {
      if (visit(target)) return true;
    }
    visiting.delete(nodeId);
    visited.add(nodeId);
    return false;
  };
  return value.nodes.some((node) => visit(node.id));
};

export const extractDirectParents = (
  value: CanvasExport,
  targetNodeId: string,
): string[] => {
  const parents = new Set<string>();
  for (const edge of orderedEdges(value)) {
    if (edge.targetNodeId === targetNodeId) parents.add(edge.sourceNodeId);
  }
  return [...parents];
};

export const compareEdgeOrder = (left: EdgeOrder, right: EdgeOrder): number => {
  const order = left.order - right.order;
  return order === 0 ? left.id.localeCompare(right.id) : order;
};
