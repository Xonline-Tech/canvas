import { z } from "zod";

const secretFilePathPattern = /^\/run\/secrets\/[A-Za-z0-9._-]+$/;
const secretLikeKeyPattern =
  /(?:^|_)(?:PASSWORD|SECRET|TOKEN|CREDENTIALS?|API_KEY|ACCESS_KEY(?:_ID)?|PRIVATE_KEY|MASTER_KEY|ROOT_USER|DATABASE_URL|VALKEY_URL|REDIS_URL|S3_URL)(?:_|$)/i;
const credentialUrlKeyPattern = /(?:URL|URI|ENDPOINT|ORIGIN)$/i;

const serviceSchema = z
  .object({
    image: z.string(),
    build: z.unknown().optional(),
    environment: z.record(z.string(), z.string()).optional(),
    ports: z.array(z.unknown()).optional(),
    healthcheck: z.unknown(),
    read_only: z.literal(true),
    security_opt: z.array(z.string()),
    cap_drop: z.array(z.string()),
    init: z.literal(true),
    stop_grace_period: z.string(),
    cpus: z.number().positive(),
    mem_limit: z.string().min(1),
    pids_limit: z.number().int().positive(),
  })
  .passthrough();
const composeSchema = z
  .object({
    services: z.record(z.string(), serviceSchema),
    volumes: z.record(z.string(), z.unknown()),
    secrets: z.record(z.string(), z.unknown()),
  })
  .passthrough();

export type EnvironmentInjection = {
  readonly key: string;
  readonly value: string;
};

export class ComposePolicyError extends Error {
  readonly name = "ComposePolicyError";
}

export const injectRenderedEnvironment = (
  output: string,
  injection: EnvironmentInjection | undefined,
): string => {
  if (injection === undefined) return output;
  const config = composeSchema.parse(JSON.parse(output));
  for (const service of Object.values(config.services)) {
    service.environment = {
      ...service.environment,
      [injection.key]: injection.value,
    };
  }
  return JSON.stringify(config);
};

const validateEnvironment = (
  serviceName: string,
  environment: Readonly<Record<string, string>>,
): void => {
  for (const [key, value] of Object.entries(environment)) {
    if (key.endsWith("_FILE")) {
      if (!secretFilePathPattern.test(value)) {
        throw new ComposePolicyError(
          `secret file path rejected: ${serviceName}/${key}`,
        );
      }
      continue;
    }
    if (secretLikeKeyPattern.test(key)) {
      throw new ComposePolicyError(
        `secret-like environment key rejected: ${serviceName}/${key}`,
      );
    }
    if (credentialUrlKeyPattern.test(key)) {
      const url = new URL(value);
      if (url.username.length > 0 || url.password.length > 0) {
        throw new ComposePolicyError(
          `credential-bearing URL rejected: ${serviceName}/${key}`,
        );
      }
    }
  }
};

type RenderedValidation = {
  readonly output: string;
  readonly profile: "bundled-s3" | "external-s3";
  readonly secretValues: readonly string[];
  readonly sourceRevision: string;
  readonly remoteImages: ReadonlySet<string>;
};

export const validateRendered = (options: RenderedValidation): void => {
  const config = composeSchema.parse(JSON.parse(options.output));
  const expected = [
    "api",
    "caddy",
    "collab",
    "postgres",
    "valkey",
    "web",
    "worker",
  ];
  if (options.profile === "bundled-s3") expected.push("minio", "minio-init");
  const names = Object.keys(config.services).sort();
  if (JSON.stringify(names) !== JSON.stringify(expected.sort())) {
    throw new ComposePolicyError(
      `profile service set is invalid: ${options.profile}`,
    );
  }
  for (const [name, service] of Object.entries(config.services)) {
    const localImage = service.image === `canvas-app:${options.sourceRevision}`;
    if (localImage !== (service.build !== undefined)) {
      throw new ComposePolicyError(`local build policy failed: ${name}`);
    }
    if (!localImage && !options.remoteImages.has(service.image)) {
      throw new ComposePolicyError(
        `remote image is not digest locked: ${name}`,
      );
    }
    if (
      service.security_opt.join(",") !== "no-new-privileges:true" ||
      service.cap_drop.join(",") !== "ALL"
    ) {
      throw new ComposePolicyError(`container security policy failed: ${name}`);
    }
    if (name !== "caddy" && (service.ports?.length ?? 0) > 0) {
      throw new ComposePolicyError(`host port leakage: ${name}`);
    }
    validateEnvironment(name, service.environment ?? {});
  }
  const caddy = Object.entries(config.services).find(
    ([name]) => name === "caddy",
  )?.[1];
  if ((caddy?.ports?.length ?? 0) !== 1) {
    throw new ComposePolicyError("Caddy must publish exactly one host port");
  }
  const expectedVolumes =
    options.profile === "bundled-s3"
      ? ["postgres-data", "valkey-data", "minio-data"]
      : ["postgres-data", "valkey-data"];
  if (!expectedVolumes.every((name) => name in config.volumes)) {
    throw new ComposePolicyError("persistent volume set is incomplete");
  }
  if (options.secretValues.some((value) => options.output.includes(value))) {
    throw new ComposePolicyError("secret literal leaked into Compose config");
  }
};
