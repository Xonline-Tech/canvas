import type { DragEvent, ReactElement } from "react";
import { useId, useState } from "react";
import type {
  NodeContent,
  NodeParameter,
  NodeSelection,
  NodeShell,
} from "../nodes/contract";
import { generationMode, reorderDirectInputs } from "../nodes/contract";
import { NodeShell as NodeShellView } from "../nodes/node-shell";
import type { NodeEditorMutation } from "./commands";

export type DirectInput = Readonly<{
  id: string;
  title: string;
  modality: "text" | "image" | "video";
}>;

export type NodeEditorProps = Readonly<{
  node: NodeShell;
  directInputs: readonly DirectInput[];
  readOnly?: boolean;
  onMutation: (mutation: NodeEditorMutation) => void;
  onGenerate: (mode: "generate" | "regenerate") => void;
  onReorderInputs: (inputs: readonly DirectInput[]) => void;
  onClose: () => void;
}>;

const parameterOptions = [
  {
    key: "temperature",
    label: "Temperature",
    type: "number",
    min: 0,
    max: 2,
    step: 0.1,
  },
  { key: "steps", label: "Steps", type: "number", min: 1, max: 100, step: 1 },
  {
    key: "durationSeconds",
    label: "Duration (seconds)",
    type: "number",
    min: 1,
    max: 60,
    step: 1,
  },
  { key: "aspectRatio", label: "Aspect ratio", type: "text" },
] as const;

const inputContent = (node: NodeShell): NodeContent => node.currentContent;

export const NodeEditor = ({
  node,
  directInputs,
  readOnly = false,
  onMutation,
  onGenerate,
  onReorderInputs,
  onClose,
}: NodeEditorProps): ReactElement => {
  const titleId = useId();
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const mode = generationMode(node);
  const content = inputContent(node);
  const updateSelection = (patch: Partial<NodeSelection>): void => {
    onMutation({
      kind: "prompt",
      prompt: node.prompt,
      selection: { ...node.selection, ...patch },
    });
  };
  const updateParameter = (key: string, value: NodeParameter): void => {
    onMutation({
      kind: "prompt",
      prompt: node.prompt,
      selection: {
        ...node.selection,
        parameters: { ...node.selection.parameters, [key]: value },
      },
    });
  };
  const moveInput = (from: number, to: number): void =>
    onReorderInputs(reorderDirectInputs(directInputs, from, to));
  const handleDrop = (
    event: DragEvent<HTMLLIElement>,
    targetIndex: number,
  ): void => {
    event.preventDefault();
    if (draggedIndex !== null) moveInput(draggedIndex, targetIndex);
    setDraggedIndex(null);
  };

  return (
    <div className="canvas-editor-layout">
      <NodeShellView
        node={node}
        selected
        onOpen={() => undefined}
        readOnly={readOnly}
      />
      <aside
        className="canvas-node-editor"
        aria-labelledby={titleId}
        data-editor-node-id={node.id}
      >
        <header className="canvas-editor-header">
          <div>
            <span className="canvas-node-kicker">Node editor</span>
            <h2 id={titleId}>{node.title}</h2>
          </div>
          <button
            type="button"
            className="canvas-quiet-button"
            onClick={onClose}
          >
            Close
          </button>
        </header>
        <div className="canvas-editor-scroll">
          <label htmlFor={`${titleId}-title`}>Title</label>
          <input
            id={`${titleId}-title`}
            value={node.title}
            disabled={readOnly}
            onChange={(event) =>
              onMutation({ kind: "title", title: event.target.value })
            }
          />

          <label htmlFor={`${titleId}-prompt`}>Prompt</label>
          <textarea
            id={`${titleId}-prompt`}
            value={node.prompt}
            disabled={readOnly}
            rows={4}
            onChange={(event) =>
              onMutation({
                kind: "prompt",
                prompt: event.target.value,
                selection: node.selection,
              })
            }
          />

          {node.kind === "text" && (
            <>
              <label htmlFor={`${titleId}-content`}>Current content</label>
              <textarea
                id={`${titleId}-content`}
                value={content?.kind === "text" ? content.value : ""}
                disabled={readOnly}
                rows={5}
                onChange={(event) =>
                  onMutation({
                    kind: "content",
                    content: { kind: "text", value: event.target.value },
                  })
                }
              />
            </>
          )}

          <fieldset disabled={readOnly}>
            <legend>Generation controls</legend>
            <label htmlFor={`${titleId}-model`}>Model</label>
            <select
              id={`${titleId}-model`}
              value={node.selection.modelId}
              onChange={(event) =>
                updateSelection({ modelId: event.target.value })
              }
            >
              <option value="model.task16">Canvas standard</option>
              <option value="model.fast">Canvas fast</option>
            </select>
            <label htmlFor={`${titleId}-template`}>Template</label>
            <select
              id={`${titleId}-template`}
              value={node.selection.templateId}
              onChange={(event) =>
                updateSelection({ templateId: event.target.value })
              }
            >
              <option value="template.default">Default</option>
              <option value="template.editorial">Editorial</option>
            </select>
            {parameterOptions.map((option) => {
              const current = node.selection.parameters[option.key];
              return (
                <label key={option.key} htmlFor={`${titleId}-${option.key}`}>
                  {option.label}
                  <input
                    id={`${titleId}-${option.key}`}
                    type={option.type}
                    value={current === undefined ? "" : String(current)}
                    min={"min" in option ? option.min : undefined}
                    max={"max" in option ? option.max : undefined}
                    step={"step" in option ? option.step : undefined}
                    onChange={(event) =>
                      updateParameter(
                        option.key,
                        option.type === "number"
                          ? Number(event.target.value)
                          : event.target.value,
                      )
                    }
                  />
                </label>
              );
            })}
          </fieldset>

          <section
            aria-labelledby={`${titleId}-inputs`}
            className="canvas-input-section"
          >
            <div className="canvas-section-heading">
              <h3 id={`${titleId}-inputs`}>Direct inputs</h3>
              <span>{directInputs.length}</span>
            </div>
            {directInputs.length === 0 ? (
              <p className="canvas-muted">No connected inputs.</p>
            ) : (
              <ol className="canvas-direct-inputs">
                {directInputs.map((input, index) => (
                  <li
                    key={input.id}
                    draggable={!readOnly}
                    onDragStart={() => setDraggedIndex(index)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => handleDrop(event, index)}
                  >
                    <span className="canvas-input-index">{index + 1}</span>
                    <span>
                      <strong>{input.title}</strong>
                      <small>{input.modality}</small>
                    </span>
                    <button
                      type="button"
                      className="canvas-icon-button"
                      aria-label={`Move ${input.title} up`}
                      disabled={readOnly || index === 0}
                      onClick={() => moveInput(index, index - 1)}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      className="canvas-icon-button"
                      aria-label={`Move ${input.title} down`}
                      disabled={readOnly || index === directInputs.length - 1}
                      onClick={() => moveInput(index, index + 1)}
                    >
                      Down
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {node.pluginData !== null && (
            <p className="canvas-muted" data-plugin-data-state="bounded">
              Opaque plugin data attached
            </p>
          )}
          <div className="canvas-editor-actions">
            <button
              type="button"
              disabled={readOnly || node.status === "loading"}
              onClick={() => onGenerate(mode)}
            >
              {mode === "generate" ? "Generate" : "Regenerate"}
            </button>
            <output className={`canvas-node-status status-${node.status}`}>
              {node.activeTask?.label ?? node.status}
            </output>
          </div>
        </div>
      </aside>
    </div>
  );
};
