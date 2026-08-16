import { SecretValue } from "@canvas/contracts";
import { z } from "zod";
import { type ConfigResult, parseConfig } from "./error";
import {
  MasterKeyInputSchema,
  SessionSecretInputSchema,
  StorageAccessKeyIdInputSchema,
  StorageSecretInputSchema,
} from "./secret";

const environmentSchema = z.enum(["development", "test", "production"]);
const logLevelSchema = z.enum(["debug", "info", "warn", "error"]);
const httpOriginSchema = z.url().refine((value) => {
  const url = new URL(value);
  return ["http:", "https:"].includes(url.protocol) && url.origin === value;
});
const collabOriginSchema = z.url().refine((value) => {
  const url = new URL(value);
  return ["ws:", "wss:"].includes(url.protocol) && url.origin === value;
});
const databaseUrlSchema = z
  .url()
  .refine((value) =>
    ["postgres:", "postgresql:"].includes(new URL(value).protocol),
  )
  .transform(SecretValue.from);
const valkeyUrlSchema = z
  .url()
  .refine((value) => ["redis:", "rediss:"].includes(new URL(value).protocol))
  .transform(SecretValue.from);
const storageEndpointSchema = z.url().refine((value) => {
  const url = new URL(value);
  return ["http:", "https:"].includes(url.protocol) && url.origin === value;
});
const localHosts: readonly string[] = ["localhost", "127.0.0.1", "::1"];
const canonicalDecimalSchema = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number);

const serverFields = {
  NODE_ENV: environmentSchema,
  LOG_LEVEL: logLevelSchema,
  PORT: canonicalDecimalSchema.pipe(z.number().int().min(1).max(65_535)),
  DATABASE_URL: databaseUrlSchema,
  VALKEY_URL: valkeyUrlSchema,
  STORAGE_ENDPOINT: storageEndpointSchema,
  STORAGE_REGION: z.string().min(1).max(128),
  STORAGE_BUCKET: z.string().min(3).max(63),
  STORAGE_ACCESS_KEY_ID: StorageAccessKeyIdInputSchema,
  STORAGE_SECRET_ACCESS_KEY: StorageSecretInputSchema,
  MASTER_KEY: MasterKeyInputSchema,
  SESSION_SECRET: SessionSecretInputSchema,
  WORKER_CONCURRENCY: canonicalDecimalSchema.pipe(
    z.number().int().min(1).max(128),
  ),
} as const;

const isSafePublicUrl = (
  value: string,
  environment: z.infer<typeof environmentSchema>,
  secureProtocol: "https:" | "wss:",
): boolean => {
  const url = new URL(value);
  return (
    url.protocol === secureProtocol ||
    (environment === "development" && localHosts.includes(url.hostname))
  );
};

const assertSafeServerUrls = (
  input: {
    readonly NODE_ENV: z.infer<typeof environmentSchema>;
    readonly PUBLIC_ORIGIN: string;
    readonly STORAGE_ENDPOINT: string;
  },
  context: z.RefinementCtx,
  secureProtocol: "https:" | "wss:",
): void => {
  if (!isSafePublicUrl(input.PUBLIC_ORIGIN, input.NODE_ENV, secureProtocol)) {
    context.addIssue({
      code: "custom",
      path: ["PUBLIC_ORIGIN"],
      message: "unsafe public origin",
    });
  }
  if (!isSafePublicUrl(input.STORAGE_ENDPOINT, input.NODE_ENV, "https:")) {
    context.addIssue({
      code: "custom",
      path: ["STORAGE_ENDPOINT"],
      message: "unsafe storage endpoint",
    });
  }
};

const apiInputSchema = z
  .object({ ...serverFields, PUBLIC_ORIGIN: httpOriginSchema })
  .superRefine((input, context) =>
    assertSafeServerUrls(input, context, "https:"),
  );
const collabInputSchema = z
  .object({ ...serverFields, PUBLIC_ORIGIN: collabOriginSchema })
  .superRefine((input, context) =>
    assertSafeServerUrls(input, context, "wss:"),
  );
const workerInputSchema = z
  .object({ ...serverFields, PUBLIC_ORIGIN: httpOriginSchema })
  .superRefine((input, context) =>
    assertSafeServerUrls(input, context, "https:"),
  );

type ServerKind = "api" | "collab" | "worker";
type ServerInput = z.infer<typeof apiInputSchema>;

const serverValue = <Kind extends ServerKind>(kind: Kind, input: ServerInput) =>
  Object.freeze({
    kind,
    environment: input.NODE_ENV,
    logLevel: input.LOG_LEVEL,
    port: input.PORT,
    publicOrigin: input.PUBLIC_ORIGIN,
    databaseUrl: input.DATABASE_URL,
    valkeyUrl: input.VALKEY_URL,
    storageEndpoint: input.STORAGE_ENDPOINT,
    storageRegion: input.STORAGE_REGION,
    storageBucket: input.STORAGE_BUCKET,
    storageAccessKeyId: input.STORAGE_ACCESS_KEY_ID,
    storageSecretAccessKey: input.STORAGE_SECRET_ACCESS_KEY,
    masterKey: input.MASTER_KEY,
    sessionSecret: input.SESSION_SECRET,
    workerConcurrency: input.WORKER_CONCURRENCY,
  });

export const ApiConfigInputSchema = apiInputSchema.transform((input) =>
  serverValue("api", input),
);
export const CollabConfigInputSchema = collabInputSchema.transform((input) =>
  serverValue("collab", input),
);
export const WorkerConfigInputSchema = workerInputSchema.transform((input) =>
  serverValue("worker", input),
);

export type ApiConfig = Readonly<z.infer<typeof ApiConfigInputSchema>>;
export type CollabConfig = Readonly<z.infer<typeof CollabConfigInputSchema>>;
export type WorkerConfig = Readonly<z.infer<typeof WorkerConfigInputSchema>>;

type EnvironmentRecord = Readonly<Record<string, string | undefined>>;

export const parseApiConfig = (
  input: EnvironmentRecord,
): ConfigResult<ApiConfig> => parseConfig(ApiConfigInputSchema, input);
export const parseCollabConfig = (
  input: EnvironmentRecord,
): ConfigResult<CollabConfig> => parseConfig(CollabConfigInputSchema, input);
export const parseWorkerConfig = (
  input: EnvironmentRecord,
): ConfigResult<WorkerConfig> => parseConfig(WorkerConfigInputSchema, input);

export const loadApiConfig = (): ConfigResult<ApiConfig> =>
  parseApiConfig(process.env);
export const loadCollabConfig = (): ConfigResult<CollabConfig> =>
  parseCollabConfig(process.env);
export const loadWorkerConfig = (): ConfigResult<WorkerConfig> =>
  parseWorkerConfig(process.env);
