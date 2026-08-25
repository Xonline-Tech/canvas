import type { ReactElement } from "react";
import { useMemo, useState } from "react";
import type { DirectInput, NodeEditorMutation } from "./editor";
import { NodeEditor } from "./editor";
import type { NodeContent, NodeShellValue } from "./nodes";
import { NodeShell as NodeShellView } from "./nodes";

const initialNodes: readonly NodeShellValue[] = [
  {
    id: "text-node",
    kind: "text",
    title: "Launch note",
    prompt: "Write a concise launch note",
    selection: {
      modelId: "model.task16",
      templateId: "template.default",
      parameters: { temperature: 0.7 },
    },
    currentContent: null,
    status: "idle",
    activeTask: null,
    pluginData: { opaque: ["preserved"] },
  },
  {
    id: "image-node",
    kind: "image",
    title: "Cover image",
    prompt: "A calm editorial cover image",
    selection: {
      modelId: "model.fast",
      templateId: "template.editorial",
      parameters: { aspectRatio: "16:9" },
    },
    currentContent: {
      kind: "asset",
      assetId: "asset-cover",
      assetVersionId: "version-cover",
    },
    status: "success",
    activeTask: null,
    pluginData: {},
  },
  {
    id: "video-node",
    kind: "video",
    title: "Intro motion",
    prompt: "A restrained five second intro",
    selection: {
      modelId: "model.task16",
      templateId: "template.default",
      parameters: { durationSeconds: 5 },
    },
    currentContent: null,
    status: "idle",
    activeTask: null,
    pluginData: {},
  },
];

const generatedContent = (node: NodeShellValue): NodeContent => {
  if (node.kind === "text")
    return { kind: "text", value: `Generated from: ${node.prompt}` };
  return {
    kind: "asset",
    assetId: `${node.id}-asset`,
    assetVersionId: `${node.id}-version`,
  };
};

export const CanvasRoute = (): ReactElement => {
  const readOnly =
    new URLSearchParams(window.location.search).get("role") === "Viewer";
  const [nodes, setNodes] = useState<readonly NodeShellValue[]>(initialNodes);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [directInputs, setDirectInputs] = useState<readonly DirectInput[]>([
    { id: "image-node", title: "Cover image", modality: "image" },
    { id: "text-node", title: "Launch note", modality: "text" },
  ]);
  const selected = nodes.find((node) => node.id === selectedId) ?? null;
  const orderedNodes = useMemo(() => nodes, [nodes]);
  const updateNode = (nodeId: string, mutation: NodeEditorMutation): void => {
    setNodes((current) =>
      current.map((node) => {
        if (node.id !== nodeId) return node;
        if (mutation.kind === "title")
          return { ...node, title: mutation.title };
        if (mutation.kind === "content")
          return { ...node, currentContent: mutation.content };
        return {
          ...node,
          prompt: mutation.prompt,
          selection: mutation.selection,
        };
      }),
    );
  };
  const generate = (nodeId: string): void => {
    if (readOnly) return;
    setNodes((current) =>
      current.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              currentContent: generatedContent(node),
              status: "success",
              activeTask: null,
            }
          : node,
      ),
    );
  };

  return (
    <main
      className="canvas-workspace"
      data-role={readOnly ? "Viewer" : "Editor"}
    >
      <header className="canvas-workspace-header">
        <div>
          <p className="eyebrow">Canvas workspace</p>
          <h1>Node studio</h1>
        </div>
        <span className="canvas-role-badge">
          {readOnly ? "Viewer" : "Editor"}
        </span>
      </header>
      <div className="canvas-workspace-body">
        <section className="canvas-node-grid" aria-label="Canvas nodes">
          {orderedNodes.map((node) => (
            <NodeShellView
              key={node.id}
              node={node}
              selected={node.id === selectedId}
              readOnly={readOnly}
              onOpen={() => setSelectedId(node.id)}
            />
          ))}
        </section>
        {selected ? (
          <NodeEditor
            node={selected}
            directInputs={directInputs}
            readOnly={readOnly}
            onMutation={(mutation) => updateNode(selected.id, mutation)}
            onGenerate={() => generate(selected.id)}
            onReorderInputs={setDirectInputs}
            onClose={() => setSelectedId(null)}
          />
        ) : (
          <p className="canvas-empty-state">
            Select a node to open its editor.
          </p>
        )}
      </div>
    </main>
  );
};
