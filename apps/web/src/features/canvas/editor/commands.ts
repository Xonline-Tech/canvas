import type { NodeContent, NodeSelection } from "../nodes/contract";

type Task14CommandEnvelope = Readonly<{
  commandId: string;
  actor: Readonly<{
    origin: "client" | "server";
    actorId: string;
    role: "Owner" | "Editor" | "Viewer";
    aclVersion: number;
  }>;
  expected: Readonly<{
    schemaVersion: number;
    minReaderVersion: number;
    aclVersion: number;
  }>;
}>;

export type CanvasCommand = Task14CommandEnvelope &
  (
    | Readonly<{ kind: "updateNode"; nodeId: string; patch: { title: string } }>
    | Readonly<{ kind: "setResult"; nodeId: string; result: NodeContent }>
    | Readonly<{
        kind: "setReference";
        nodeId: string;
        reference: { prompt: string; selection: NodeSelection };
      }>
  );

export type NodeEditorMutation =
  | Readonly<{ kind: "title"; title: string }>
  | Readonly<{ kind: "prompt"; prompt: string; selection: NodeSelection }>
  | Readonly<{ kind: "content"; content: NodeContent }>;

export type NodeCommandContext = Readonly<{
  commandId: string;
  actor: CanvasCommand["actor"];
  expected: CanvasCommand["expected"];
  nodeId: string;
}>;

export const commandForNodeMutation = (
  mutation: NodeEditorMutation,
  context: NodeCommandContext,
): CanvasCommand => {
  const base = {
    commandId: context.commandId,
    actor: context.actor,
    expected: context.expected,
  } as const;
  if (mutation.kind === "title") {
    return {
      ...base,
      kind: "updateNode",
      nodeId: context.nodeId,
      patch: { title: mutation.title },
    };
  }
  if (mutation.kind === "content") {
    return {
      ...base,
      kind: "setResult",
      nodeId: context.nodeId,
      result: mutation.content,
    };
  }
  return {
    ...base,
    kind: "setReference",
    nodeId: context.nodeId,
    reference: { prompt: mutation.prompt, selection: mutation.selection },
  };
};
