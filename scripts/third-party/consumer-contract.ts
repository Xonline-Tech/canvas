export const CONSUMER_CONTRACT = [
  {
    taskId: 7,
    category: "canvas",
    sourcePaths: ["web/src/stores/canvas/use-canvas-store.ts"],
  },
  {
    taskId: 8,
    category: "media",
    sourcePaths: ["web/src/services/image-storage.ts"],
  },
  {
    taskId: 9,
    category: "media",
    sourcePaths: ["web/src/services/image-storage.ts"],
  },
  {
    taskId: 13,
    category: "model",
    sourcePaths: ["web/src/types/canvas.ts"],
  },
  {
    taskId: 14,
    category: "canvas",
    sourcePaths: ["web/src/types/canvas.ts"],
  },
  {
    taskId: 15,
    category: "UI",
    sourcePaths: [
      "web/src/components/canvas/canvas-connections.tsx",
      "web/src/components/canvas/infinite-canvas.tsx",
    ],
  },
  {
    taskId: 16,
    category: "UI",
    sourcePaths: ["web/src/components/canvas/infinite-canvas.tsx"],
  },
  {
    taskId: 17,
    category: "media",
    sourcePaths: ["web/src/types/canvas.ts"],
  },
  {
    taskId: 18,
    category: "UI",
    sourcePaths: ["web/src/stores/canvas/use-canvas-store.ts"],
  },
  {
    taskId: 19,
    category: "state",
    sourcePaths: ["web/src/stores/canvas/use-canvas-store.ts"],
  },
  {
    taskId: 25,
    category: "sync",
    sourcePaths: ["web/src/services/app-sync.ts"],
  },
  {
    taskId: 26,
    category: "config",
    sourcePaths: ["web/src/stores/use-config-store.ts"],
  },
  {
    taskId: 27,
    category: "provider",
    sourcePaths: ["web/src/services/api/image.ts"],
  },
  {
    taskId: 29,
    category: "provider",
    sourcePaths: ["web/src/services/api/image.ts"],
  },
  {
    taskId: 30,
    category: "provider",
    sourcePaths: ["web/src/services/api/image.ts"],
  },
  {
    taskId: 31,
    category: "media",
    sourcePaths: [
      "web/src/services/api/image.ts",
      "web/src/services/image-storage.ts",
    ],
  },
  {
    taskId: 32,
    category: "config",
    sourcePaths: ["web/src/stores/use-config-store.ts"],
  },
  {
    taskId: 37,
    category: "provider",
    sourcePaths: ["web/src/services/api/image.ts"],
  },
  {
    taskId: 38,
    category: "UI",
    sourcePaths: ["web/src/components/canvas/canvas-node-generation.ts"],
  },
  {
    taskId: 40,
    category: "plugin",
    sourcePaths: ["web/src/types/canvas-plugin.ts"],
  },
  {
    taskId: 41,
    category: "plugin",
    sourcePaths: ["web/src/types/canvas-plugin.ts"],
  },
  {
    taskId: 42,
    category: "plugin",
    sourcePaths: ["web/src/types/canvas-plugin.ts"],
  },
  {
    taskId: 43,
    category: "plugin",
    sourcePaths: ["web/src/types/canvas-plugin.ts"],
  },
  {
    taskId: 44,
    category: "plugin",
    sourcePaths: ["web/src/types/canvas-plugin.ts"],
  },
  {
    taskId: 48,
    category: "media",
    sourcePaths: ["web/src/services/image-storage.ts"],
  },
  {
    taskId: 52,
    category: "UI",
    sourcePaths: ["web/src/components/canvas/infinite-canvas.tsx"],
  },
  { taskId: 54, category: "license", sourcePaths: ["LICENSE"] },
  { taskId: 55, category: "license", sourcePaths: ["LICENSE"] },
  {
    taskId: 59,
    category: "UI",
    sourcePaths: [
      "web/src/components/canvas/canvas-connections.tsx",
      "web/src/components/canvas/infinite-canvas.tsx",
    ],
  },
  {
    taskId: 65,
    category: "plugin",
    sourcePaths: ["web/src/types/canvas-plugin.ts"],
  },
] as const;

export const CONSUMER_TASK_IDS = CONSUMER_CONTRACT.map(
  (consumer) => consumer.taskId,
);

export const consumersFor = (sourcePath: string): readonly number[] =>
  CONSUMER_CONTRACT.filter((consumer) =>
    consumer.sourcePaths.some((path) => path === sourcePath),
  ).map((consumer) => consumer.taskId);
