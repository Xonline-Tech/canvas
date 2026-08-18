import { z } from "zod";
import { browserEvidenceSchema } from "./browser-evidence";
import { taskIdSchema } from "./plan-types";

export { browserEvidenceSchema } from "./browser-evidence";

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const gitObjectSchema = z.string().regex(/^[a-f0-9]{40}$/);
const utcSchema = z.string().datetime({ offset: true });
export const fileProofSchema = z
  .object({
    path: z.string().min(1),
    sha256: sha256Schema,
    size: z.number().int().positive(),
  })
  .strict();
export const artifactProofSchema = fileProofSchema
  .extend({ createdAtUtc: utcSchema })
  .strict();

export const failingFirstCommandSchema = z
  .object({
    schemaVersion: z.literal(1),
    argv: z.array(z.string()).min(1),
    exitCode: z.number().int(),
    signal: z.string().min(1).nullable(),
    timedOut: z.boolean(),
    bunVersion: z.literal("1.2.21"),
    bunBinarySha256: sha256Schema,
    startedAtUtc: utcSchema,
    endedAtUtc: utcSchema,
    log: fileProofSchema,
  })
  .strict();
export type FailingFirstCommand = z.infer<typeof failingFirstCommandSchema>;

export const databaseEvidenceSchema = z
  .object({
    image: z.literal(
      "postgres:17-bookworm@sha256:84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad",
    ),
    containerIds: z.array(z.string().regex(/^[a-f0-9]{12,64}$/)).min(1),
    networkIds: z.array(z.string().min(1)),
    volumeNames: z.array(z.string().min(1)),
    lifecycleMode: z.literal("explicit-label-reaper-v1").optional(),
    ryukDisabled: z.literal(true).optional(),
    dockerCli: z.literal("/usr/bin/docker").optional(),
  })
  .strict();

const dockerSnapshotSchema = z
  .object({
    containers: z.array(z.string()),
    images: z.array(z.string()),
    networks: z.array(z.string()),
    volumes: z.array(z.string()),
  })
  .strict();

export const composeEvidenceSchema = z
  .object({
    dockerCli: z.literal("/usr/bin/docker"),
    lifecycleMode: z.literal("explicit-label-reaper-v1"),
    baseline: dockerSnapshotSchema,
    final: dockerSnapshotSchema,
    bundledProfile: z.literal("passed"),
    externalS3Profile: z.literal("passed"),
    cleanupArtifact: fileProofSchema,
    repoDigests: z.array(z.string().includes("@sha256:")).min(5),
    platforms: z.array(z.string().regex(/^linux\/(amd64|arm64)$/)).min(5),
  })
  .strict();

export const commandEvidenceSchema = z
  .object({
    argv: z.array(z.string()).min(1),
    exitCode: z.number().int(),
    timedOut: z.boolean(),
    signal: z.string().min(1).nullable(),
    startedAtUtc: utcSchema,
    endedAtUtc: utcSchema,
    artifact: artifactProofSchema,
    cache: z
      .object({
        bun: z.string().min(1),
        turbo: z.string().min(1),
        browser: z.string().min(1),
        test: z.string().min(1),
        remoteDisabled: z.literal(true),
        forceExecution: z.literal(true),
        localHits: z.array(z.string()).length(0),
        remoteHits: z.array(z.string()).length(0),
      })
      .strict(),
  })
  .strict();

export const preReceiptSchema = z
  .object({
    schemaVersion: z.literal(1),
    phase: z.literal("pre"),
    plan: z.literal("ai-infinite-canvas-platform"),
    planSha256: sha256Schema,
    task: taskIdSchema,
    attemptId: z.string().min(1),
    taskStartedAtUtc: utcSchema,
    sourceTree: gitObjectSchema,
    sourceBase: gitObjectSchema.optional(),
    ownedFiles: z.array(z.string().min(1)).min(1),
    dirtyExclusions: z.array(
      z.object({ path: z.string().min(1), status: z.string().min(1) }),
    ),
    commands: z.array(commandEvidenceSchema).min(1),
    tools: z.object({
      bun: z.literal("1.2.21"),
      bunBinarySha256: sha256Schema.optional(),
      node: z.string().min(1),
      turbo: z.string().min(1),
      typescript: z.string().min(1),
      git: z.string().min(1),
      containerRuntime: z.string().min(1),
    }),
    compose: z.object({
      project: z.string().min(1),
      ports: z.array(z.number().int().min(1).max(65535)),
      volumes: z.array(z.string().min(1)),
    }),
    frozenInputs: z.array(fileProofSchema).min(1),
    artifacts: z.array(artifactProofSchema),
    failingFirst: artifactProofSchema,
    failingFirstCommand: failingFirstCommandSchema.optional(),
    databaseEvidence: databaseEvidenceSchema.optional(),
    browserEvidence: browserEvidenceSchema.optional(),
    composeEvidence: composeEvidenceSchema.optional(),
    createdAtUtc: utcSchema,
  })
  .strict();
export type PreReceipt = z.infer<typeof preReceiptSchema>;

export const finalReceiptSchema = z
  .object({
    schemaVersion: z.literal(1),
    phase: z.literal("final"),
    plan: z.literal("ai-infinite-canvas-platform"),
    task: taskIdSchema,
    preReceipt: fileProofSchema,
    sourceTree: gitObjectSchema,
    commitId: gitObjectSchema,
    finalizedAtUtc: utcSchema,
  })
  .strict();
export type FinalReceipt = z.infer<typeof finalReceiptSchema>;

export const legacyTaskOneSchema = z
  .object({
    schemaVersion: z.literal(1),
    phase: z.literal("bootstrap-legacy"),
    exceptionTask: z.literal(1),
    reusable: z.literal(false),
    plan: z.literal("ai-infinite-canvas-platform"),
    planSha256: sha256Schema,
    historicalStatus: z.tuple([
      z.literal("BLOCKED"),
      z.literal("PASSED_PENDING_COMMIT"),
    ]),
    log: z
      .object({
        path: z.literal(".omo/evidence/task-1-ai-infinite-canvas-platform.log"),
        sha256: z.literal(
          "26d9032049527c15eaebb426d740dc48537da9da980834100784b0d494cd69b9",
        ),
        size: z.literal(6491),
      })
      .strict(),
    manifest: z
      .object({
        path: z.literal(
          ".omo/evidence/task-1-ai-infinite-canvas-platform.manifest.json",
        ),
        sha256: z.literal(
          "04d0ffa916097a9ce8dc50b9d74da2a9d45d10c7da76304a5dbffbe2156b358e",
        ),
        size: z.literal(1001),
      })
      .strict(),
    finalCommitId: z.literal("ccdd8d80711e09d7853fcd9805171317c56fe7e8"),
    finalTree: z.literal("d30360add47c828c9567829427eba6755b11fbd8"),
    bun: z.object({
      archiveSha256: z.literal(
        "b7bf4b53a57c8dc3d1589222ce0a2af90210f720d2a8a79512a3e601b793590a",
      ),
      binarySha256: z.literal(
        "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0",
      ),
    }),
    frozenInputs: z.array(fileProofSchema).length(54),
  })
  .strict();
export type LegacyTaskOne = z.infer<typeof legacyTaskOneSchema>;
