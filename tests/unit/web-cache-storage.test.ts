import { beforeEach, describe, expect, test } from "bun:test";
import Dexie from "dexie";
import fakeIndexedDB from "fake-indexeddb";
import FDBKeyRange from "fake-indexeddb/lib/FDBKeyRange";
import {
  clearCanvasPersistence,
  openCanvasPersistence,
} from "../../apps/web/src/cache/canvas-persistence";
import {
  createCacheDatabase,
  deleteCacheDatabase,
  digestForBytes,
  openContentCache,
} from "../../apps/web/src/cache/database";
import {
  getStorageEstimate,
  requestPersistentStorage,
} from "../../apps/web/src/cache/storage";
import { CanvasIdSchema } from "../../packages/contracts/src/ids";

const canvasA = CanvasIdSchema.parse("0198bb0b-d192-7600-8000-000000000101");
const canvasB = CanvasIdSchema.parse("0198bb0b-d192-7600-8000-000000000102");

Dexie.dependencies.indexedDB = fakeIndexedDB;
Dexie.dependencies.IDBKeyRange = FDBKeyRange;
globalThis.indexedDB = fakeIndexedDB;
globalThis.IDBKeyRange = FDBKeyRange;

describe("web cache storage", () => {
  beforeEach(async () => {
    await clearCanvasPersistence(canvasA);
    await clearCanvasPersistence(canvasB);
    await deleteCacheDatabase("web-cache-test");
  });

  test("Given two canvas IDs, when each document is persisted, then IndexedDB data stays isolated per canvas", async () => {
    const first = await openCanvasPersistence(canvasA);
    first.document.getMap("meta").set("title", "Canvas A");
    await first.synced;
    await first.close();

    const second = await openCanvasPersistence(canvasB);
    await second.synced;
    expect(second.document.getMap("meta").get("title")).toBeUndefined();
    await second.close();

    const reloaded = await openCanvasPersistence(canvasA);
    await reloaded.synced;
    expect(reloaded.document.getMap("meta").get("title")).toBe("Canvas A");
    await reloaded.close();
  });

  test("Given a legacy metadata row, when the cache database opens, then schema migration preserves its digest and adds size accounting", async () => {
    const legacy = new Dexie("web-cache-test");
    legacy.version(1).stores({
      metadata: "id,digest,kind,lastAccessedAt",
      blobs: "",
      thumbnails: "",
      summaries: "canvasId",
      outbox: "id,canvasId,status",
      tasks: "id,canvasId,state",
    });
    await legacy.open();
    await legacy.table("metadata").put({
      id: "blob:sha256:legacy",
      digest: "sha256:legacy",
      kind: "blob",
      lastAccessedAt: 4,
      byteSize: 32,
    });
    await legacy.close();

    const database = await createCacheDatabase("web-cache-test");
    const migrated = await database.metadata.get("blob:sha256:legacy");
    expect(migrated?.digest).toBe("sha256:legacy");
    expect(migrated?.sizeBytes).toBe(32);
    expect(migrated?.schemaVersion).toBe(2);
    await database.delete();
  });

  test("Given identical bytes, when digested, then the content address is stable and distinct content differs", async () => {
    const bytes = new TextEncoder().encode("same content");
    const first = await digestForBytes(bytes);
    const second = await digestForBytes(bytes);
    const other = await digestForBytes(
      new TextEncoder().encode("other content"),
    );

    expect(first).toBe(second);
    expect(first).not.toBe(other);
    expect(first).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  test("Given a bounded cache, when referenced and unsynced entries compete with stale entries, then only eligible LRU content is evicted deterministically", async () => {
    const cache = await openContentCache({
      databaseName: "web-cache-test",
      maxBytes: 7,
    });
    const stale = await cache.put({
      kind: "blob",
      value: new TextEncoder().encode("old"),
      lastAccessedAt: 1,
    });
    const referenced = await cache.put({
      kind: "thumbnail",
      value: new TextEncoder().encode("keep"),
      lastAccessedAt: 2,
      referenceCount: 1,
    });
    const unsynced = await cache.put({
      kind: "blob",
      value: new TextEncoder().encode("sync"),
      lastAccessedAt: 3,
      unsynced: true,
    });

    const result = await cache.evictToBudget();
    expect(result.evicted).toEqual([stale.key]);
    expect(await cache.has(stale.key)).toBe(false);
    expect(await cache.has(referenced.key)).toBe(true);
    expect(await cache.has(unsynced.key)).toBe(true);
    await cache.close();
  });

  test("Given an unavailable or private storage manager, when persistence is requested and estimated, then failures are typed and observable", async () => {
    const unavailable = await requestPersistentStorage(undefined);
    expect(unavailable.kind).toBe("unavailable");

    const denied = await requestPersistentStorage({
      persist: async () => false,
    });
    expect(denied.kind).toBe("denied");

    const privateMode = await requestPersistentStorage({
      persist: async () => {
        throw new Error("private mode");
      },
    });
    expect(privateMode).toEqual({ kind: "failed", message: "private mode" });

    const estimate = await getStorageEstimate({
      estimate: async () => ({ quota: 100, usage: 40 }),
    });
    expect(estimate).toEqual({
      kind: "available",
      quotaBytes: 100,
      usageBytes: 40,
      availableBytes: 60,
    });
  });
});
