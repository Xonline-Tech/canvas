import type { ReactElement } from "react";
import type { NodeShell as NodeShellValue } from "./contract";
import { generationMode } from "./contract";
import { rendererForModality } from "./renderers";

export type NodeShellProps = Readonly<{
  node: NodeShellValue;
  selected?: boolean;
  readOnly?: boolean;
  onOpen: () => void;
}>;

export const NodeShell = ({
  node,
  selected = false,
  readOnly = false,
  onOpen,
}: NodeShellProps): ReactElement => {
  const renderContent = rendererForModality(node.kind);
  return (
    <article
      className={`canvas-node-shell${selected ? " is-selected" : ""}`}
      data-node-id={node.id}
      data-modality={node.kind}
    >
      <button
        className="canvas-node-trigger"
        type="button"
        aria-label={`Edit ${node.title}`}
        onClick={onOpen}
      >
        <span className="canvas-node-kicker">{node.kind} node</span>
        <strong>{node.title}</strong>
        {renderContent(node.currentContent)}
        <output className={`canvas-node-status status-${node.status}`}>
          {node.activeTask?.label ??
            (node.status === "idle" ? "Ready" : node.status)}
        </output>
        {!readOnly && (
          <span className="canvas-node-action">
            {generationMode(node) === "generate" ? "Generate" : "Regenerate"}
          </span>
        )}
      </button>
    </article>
  );
};
