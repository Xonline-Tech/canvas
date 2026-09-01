import type { CanvasId } from "@canvas/contracts";
import { clearDocument, IndexeddbPersistence } from "y-indexeddb";
import * as Y from "yjs";

const persistenceName = (canvasId: CanvasId): string =>
  `canvas-yjs:${canvasId}`;

export type CanvasPersistenceHandle = {
  readonly document: Y.Doc;
  readonly persistence: IndexeddbPersistence;
  readonly synced: Promise<void>;
  readonly close: () => Promise<void>;
};

export const openCanvasPersistence = async (
  canvasId: CanvasId,
): Promise<CanvasPersistenceHandle> => {
  const document = new Y.Doc();
  const persistence = new IndexeddbPersistence(
    persistenceName(canvasId),
    document,
  );
  await persistence.whenSynced;
  return {
    document,
    persistence,
    synced: Promise.resolve(),
    close: async () => {
      await persistence.destroy();
      document.destroy();
    },
  };
};

export const clearCanvasPersistence = async (
  canvasId: CanvasId,
): Promise<void> => {
  await clearDocument(persistenceName(canvasId));
};
