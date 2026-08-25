import type { ReactElement } from "react";
import type { NodeContent, NodeModality } from "./contract";

export type ModalityRenderer = (content: NodeContent) => ReactElement;

const TextRenderer = ({
  content,
}: {
  readonly content: NodeContent;
}): ReactElement => (
  <p className="canvas-node-content" data-content-kind="text">
    {content?.kind === "text" ? content.value : "No text generated yet."}
  </p>
);

const AssetRenderer = ({
  modality,
  content,
}: {
  readonly modality: "image" | "video";
  readonly content: NodeContent;
}): ReactElement => (
  <div
    className="canvas-node-media"
    data-content-kind={modality}
    role="img"
    aria-label={
      content?.kind === "asset"
        ? `${modality} asset ${content.assetVersionId}`
        : `No ${modality} generated yet`
    }
  >
    <span>
      {content?.kind === "asset"
        ? `${modality} asset`
        : `No ${modality} generated yet`}
    </span>
    {content?.kind === "asset" && <small>{content.assetVersionId}</small>}
  </div>
);

export const rendererForModality = (
  modality: NodeModality,
): ModalityRenderer => {
  if (modality === "text")
    return (content) => <TextRenderer content={content} />;
  return (content) => <AssetRenderer modality={modality} content={content} />;
};
