export type StorageManagerLike = {
  readonly persist?: () => Promise<boolean>;
  readonly estimate?: () => Promise<StorageEstimateLike>;
};

export type StorageEstimateLike = {
  readonly usage?: number;
  readonly quota?: number;
};

export type PersistentStorageResult =
  | { readonly kind: "unavailable" }
  | { readonly kind: "granted" }
  | { readonly kind: "denied" }
  | { readonly kind: "failed"; readonly message: string };

export type StorageEstimateResult =
  | { readonly kind: "unavailable" }
  | {
      readonly kind: "available";
      readonly quotaBytes: number;
      readonly usageBytes: number;
      readonly availableBytes: number;
    }
  | { readonly kind: "failed"; readonly message: string };

const browserStorage = (): StorageManagerLike | undefined => {
  if (typeof navigator === "undefined") return undefined;
  return navigator.storage;
};

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "storage operation failed";

export const requestPersistentStorage = async (
  storage: StorageManagerLike | undefined = browserStorage(),
): Promise<PersistentStorageResult> => {
  if (storage?.persist === undefined) return { kind: "unavailable" };
  try {
    return (await storage.persist()) ? { kind: "granted" } : { kind: "denied" };
  } catch (error) {
    return { kind: "failed", message: errorMessage(error) };
  }
};

export const getStorageEstimate = async (
  storage: StorageManagerLike | undefined = browserStorage(),
): Promise<StorageEstimateResult> => {
  if (storage?.estimate === undefined) return { kind: "unavailable" };
  try {
    const estimate = await storage.estimate();
    if (estimate.quota === undefined || estimate.usage === undefined)
      return { kind: "unavailable" };
    return {
      kind: "available",
      quotaBytes: estimate.quota,
      usageBytes: estimate.usage,
      availableBytes: Math.max(0, estimate.quota - estimate.usage),
    };
  } catch (error) {
    return { kind: "failed", message: errorMessage(error) };
  }
};
