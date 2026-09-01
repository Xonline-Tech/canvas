import Dexie, { type Table } from "dexie";

export const CACHE_SCHEMA_VERSION = 2;

export type CacheKind = "blob" | "thumbnail";

export type CacheMetadata = {
  readonly id: string;
  readonly digest: string;
  readonly kind: CacheKind;
  readonly sizeBytes: number;
  readonly createdAt: number;
  readonly lastAccessedAt: number;
  readonly referenceCount: number;
  readonly unsynced: boolean;
  readonly schemaVersion: number;
};

export type CanvasSummary = {
  readonly canvasId: string;
  readonly title: string;
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly updatedAt: number;
};

export type OutboxRecord = {
  readonly id: string;
  readonly canvasId: string;
  readonly commandId: string;
  readonly status: "pending" | "acknowledged" | "rejected";
  readonly createdAt: number;
  readonly payload: string;
};

export type TaskRecord = {
  readonly id: string;
  readonly canvasId: string;
  readonly state: "queued" | "running" | "complete" | "failed";
  readonly updatedAt: number;
  readonly payload: string;
};

type LegacyMetadataRecord = {
  sizeBytes?: unknown;
  byteSize?: unknown;
  schemaVersion?: unknown;
};

const isLegacyMetadata = (value: unknown): value is LegacyMetadataRecord =>
  typeof value === "object" && value !== null;

const schema = {
  metadata: "id,digest,kind,lastAccessedAt,sizeBytes,schemaVersion",
  blobs: "",
  thumbnails: "",
  summaries: "canvasId,updatedAt",
  outbox: "id,canvasId,commandId,status,createdAt",
  tasks: "id,canvasId,state,updatedAt",
} as const;

export class CacheDatabase extends Dexie {
  readonly metadata: Table<CacheMetadata, string>;
  readonly blobs: Table<Blob, string>;
  readonly thumbnails: Table<Blob, string>;
  readonly summaries: Table<CanvasSummary, string>;
  readonly outbox: Table<OutboxRecord, string>;
  readonly tasks: Table<TaskRecord, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      metadata: "id,digest,kind,lastAccessedAt",
      blobs: "",
      thumbnails: "",
      summaries: "canvasId",
      outbox: "id,canvasId,status",
      tasks: "id,canvasId,state",
    });
    this.version(CACHE_SCHEMA_VERSION)
      .stores(schema)
      .upgrade((transaction) =>
        transaction
          .table("metadata")
          .toCollection()
          .modify((value) => {
            if (!isLegacyMetadata(value)) return;
            const size = value.sizeBytes;
            const legacySize = value.byteSize;
            value.sizeBytes =
              typeof size === "number"
                ? size
                : typeof legacySize === "number"
                  ? legacySize
                  : 0;
            value.schemaVersion = CACHE_SCHEMA_VERSION;
          }),
      );
    this.metadata = this.table("metadata");
    this.blobs = this.table("blobs");
    this.thumbnails = this.table("thumbnails");
    this.summaries = this.table("summaries");
    this.outbox = this.table("outbox");
    this.tasks = this.table("tasks");
  }
}

export class CacheDatabaseOpenError extends Error {
  readonly name = "CacheDatabaseOpenError";

  constructor(
    readonly reason: "unavailable" | "failed",
    cause: unknown,
  ) {
    super(
      `content cache database ${reason}: ${cause instanceof Error ? cause.message : "unknown failure"}`,
      { cause },
    );
  }
}

export const createCacheDatabase = async (
  name = "canvas-web-cache",
): Promise<CacheDatabase> => {
  const database = new CacheDatabase(name);
  try {
    await database.open();
  } catch (error) {
    const reason =
      error instanceof DOMException &&
      (error.name === "InvalidStateError" || error.name === "NotFoundError")
        ? "unavailable"
        : "failed";
    throw new CacheDatabaseOpenError(reason, error);
  }
  return database;
};

export const deleteCacheDatabase = async (
  name = "canvas-web-cache",
): Promise<void> => {
  await Dexie.delete(name);
};

export const openContentCache = async (options: {
  readonly databaseName?: string;
  readonly maxBytes: number;
}): Promise<ContentCache> => {
  const database = await createCacheDatabase(options.databaseName);
  return new ContentCache(database, options.maxBytes);
};

export type CachePut = {
  readonly kind: CacheKind;
  readonly value: Blob | Uint8Array;
  readonly createdAt?: number;
  readonly lastAccessedAt?: number;
  readonly referenceCount?: number;
  readonly unsynced?: boolean;
};

export type CachePutResult = {
  readonly key: string;
  readonly digest: string;
  readonly sizeBytes: number;
};

export type EvictionResult =
  | {
      readonly kind: "evicted";
      readonly evicted: readonly string[];
      readonly remainingBytes: number;
    }
  | {
      readonly kind: "blocked";
      readonly evicted: readonly string[];
      readonly remainingBytes: number;
    };

export class CacheWriteError extends Error {
  readonly name = "CacheWriteError";

  constructor(
    readonly reason: "quota" | "failed",
    cause: unknown,
  ) {
    super(
      `content cache write ${reason}: ${cause instanceof Error ? cause.message : "unknown failure"}`,
      { cause },
    );
  }
}

export class ContentCache {
  constructor(
    private readonly database: CacheDatabase,
    private readonly maxBytes: number,
  ) {}

  async put(input: CachePut): Promise<CachePutResult> {
    const blob =
      input.value instanceof Blob
        ? input.value
        : new Blob([copyBytes(input.value).buffer]);
    const digest = await digestForBlob(blob);
    const key = `${input.kind}:${digest}`;
    const now = Date.now();
    const metadata: CacheMetadata = {
      id: key,
      digest,
      kind: input.kind,
      sizeBytes: blob.size,
      createdAt: input.createdAt ?? now,
      lastAccessedAt: input.lastAccessedAt ?? now,
      referenceCount: input.referenceCount ?? 0,
      unsynced: input.unsynced ?? false,
      schemaVersion: CACHE_SCHEMA_VERSION,
    };
    try {
      await this.database.transaction(
        "rw",
        this.database.metadata,
        this.table(input.kind),
        async () => {
          await this.table(input.kind).put(blob, digest);
          await this.database.metadata.put(metadata);
        },
      );
    } catch (error) {
      const reason =
        error instanceof DOMException && error.name === "QuotaExceededError"
          ? "quota"
          : "failed";
      throw new CacheWriteError(reason, error);
    }
    return { key, digest, sizeBytes: blob.size };
  }

  async get(key: string): Promise<Blob | undefined> {
    const [kind, digest] = splitKey(key);
    const value = await this.table(kind).get(digest);
    if (value !== undefined) {
      const metadata = await this.database.metadata.get(key);
      if (metadata !== undefined) {
        await this.database.metadata.put({
          ...metadata,
          lastAccessedAt: Date.now(),
        });
      }
    }
    return value;
  }

  async has(key: string): Promise<boolean> {
    const [kind, digest] = splitKey(key);
    return (await this.table(kind).get(digest)) !== undefined;
  }

  async updatePinning(
    key: string,
    pinning: { readonly referenceCount: number; readonly unsynced: boolean },
  ): Promise<void> {
    const metadata = await this.database.metadata.get(key);
    if (metadata === undefined) return;
    await this.database.metadata.put({ ...metadata, ...pinning });
  }

  async evictToBudget(): Promise<EvictionResult> {
    const metadata = await this.database.metadata.toArray();
    let remainingBytes = metadata.reduce(
      (total, value) => total + value.sizeBytes,
      0,
    );
    const candidates = metadata
      .filter((value) => value.referenceCount === 0 && !value.unsynced)
      .sort(
        (left, right) =>
          left.lastAccessedAt - right.lastAccessedAt ||
          left.id.localeCompare(right.id),
      );
    const evicted: string[] = [];
    for (const candidate of candidates) {
      if (remainingBytes <= this.maxBytes) break;
      await this.table(candidate.kind).delete(candidate.digest);
      await this.database.metadata.delete(candidate.id);
      remainingBytes -= candidate.sizeBytes;
      evicted.push(candidate.id);
    }
    return {
      kind: remainingBytes <= this.maxBytes ? "evicted" : "blocked",
      evicted,
      remainingBytes,
    };
  }

  async close(): Promise<void> {
    this.database.close();
  }

  private table(kind: CacheKind): Table<Blob, string> {
    return kind === "blob" ? this.database.blobs : this.database.thumbnails;
  }
}

const splitKey = (key: string): readonly [CacheKind, string] => {
  const separator = key.indexOf(":");
  const kind = key.slice(0, separator);
  if (kind !== "blob" && kind !== "thumbnail")
    throw new Error(`invalid cache key: ${key}`);
  return [kind, key.slice(separator + 1)];
};

const digestForBlob = async (blob: Blob): Promise<string> => {
  const bytes = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return `sha256:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
};

export const digestForBytes = async (bytes: Uint8Array): Promise<string> =>
  digestForBlob(new Blob([copyBytes(bytes).buffer]));

const copyBytes = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
};
