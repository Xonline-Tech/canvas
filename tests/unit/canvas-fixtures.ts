export const nodeIdA = "0198bb0b-d192-7600-8000-000000000101";
export const nodeIdB = "0198bb0b-d192-7600-8000-000000000102";

const edgeId = "0198bb0b-d192-7600-8000-000000000201";
const assetId = "0198bb0b-d192-7600-8000-000000000301";
const assetVersionId = "0198bb0b-d192-7600-8000-000000000302";
const promptId = "0198bb0b-d192-7600-8000-000000000401";
const promptVersionId = "0198bb0b-d192-7600-8000-000000000402";
const pluginId = "0198bb0b-d192-7600-8000-000000000501";
const pluginVersionId = "0198bb0b-d192-7600-8000-000000000502";

export const baseCanvasExport = {
  schemaVersion: 1,
  minReaderVersion: 1,
  nodes: [
    {
      id: nodeIdB,
      kind: "plugin",
      title: "Unknown plugin",
      position: { x: 20, y: 10 },
      size: { width: 320, height: 200 },
      metadata: { keep: true },
      plugin: {
        pluginId,
        pluginVersionId,
        nodeType: "vendor.block/future",
        data: { opaque: ["preserved"] },
      },
    },
    {
      id: nodeIdA,
      kind: "image",
      title: "Image prompt",
      position: { x: 0, y: 5 },
      size: { width: 300, height: 180 },
      metadata: { label: "hero" },
      assetRef: { assetId, assetVersionId, role: "primary" },
      promptRef: { promptId, promptVersionId },
    },
  ],
  edges: [
    {
      id: edgeId,
      sourceNodeId: nodeIdA,
      targetNodeId: nodeIdB,
      order: 1,
      metadata: { reason: "direct-parent" },
    },
  ],
} as const;
