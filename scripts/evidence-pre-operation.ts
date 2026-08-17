import { resolve } from "node:path";
import { EvidenceError } from "../packages/testkit/src/evidence/errors";
import {
  readContainedText,
  safeOutputPath,
} from "../packages/testkit/src/evidence/paths";
import { taskIdSchema } from "../packages/testkit/src/evidence/plan-types";
import {
  type PublicationArtifact,
  publishPreEvidence,
  readCommandArtifacts,
} from "../packages/testkit/src/evidence/publication";
import {
  buildPreReceipt,
  parseCommandJson,
} from "../packages/testkit/src/evidence/receipt";
import {
  composeEvidenceSchema,
  databaseEvidenceSchema,
} from "../packages/testkit/src/evidence/receipt-types";
import {
  cleanupRuntimeLease,
  createRuntimeLease,
  type RuntimeLease,
} from "../packages/testkit/src/evidence/runtime";
import {
  assertPreparedSource,
  prepareSource,
} from "../packages/testkit/src/evidence/source";
import {
  cliOption,
  cliRequired,
  cliRoot,
  runFreshSequence,
  runtimeRoot,
  values,
} from "./evidence-operations";

type PreparedPublication = {
  readonly receipt: ReturnType<typeof buildPreReceipt>;
  readonly artifacts: readonly PublicationArtifact[];
};

export const runPreOperation = (
  arguments_: readonly string[],
  programRoot: string,
): void => {
  const root = cliRoot(arguments_, programRoot);
  const attemptDir = safeOutputPath(
    cliRequired(arguments_, "--attempt-dir"),
    "attempt path",
  );
  const attemptId = cliRequired(arguments_, "--attempt-id");
  const taskStartedAtUtc = cliRequired(arguments_, "--task-started-at");
  const taskRuntimeRoot = runtimeRoot(root, attemptId);
  let lease: RuntimeLease | undefined;
  let publication: PreparedPublication | undefined;
  let operationError: unknown;
  let cleanupError: unknown;
  try {
    const ownedFile = cliOption(arguments_, "--owned-file");
    const owned =
      ownedFile === undefined
        ? values(arguments_, "--owned")
        : readContainedText(root, ownedFile, "owned file list")
            .split(/\r?\n/)
            .filter((path) => path.length > 0);
    const commandFile = cliOption(arguments_, "--command-json-file");
    const commandJson =
      commandFile === undefined
        ? values(arguments_, "--command-json").map(parseCommandJson)
        : readContainedText(root, commandFile, "command list")
            .split(/\r?\n/)
            .filter((value) => value.length > 0)
            .map(parseCommandJson);
    const source = prepareSource(
      root,
      owned,
      cliOption(arguments_, "--source-base"),
    );
    lease = createRuntimeLease(root, taskRuntimeRoot);
    const stagingDir = resolve(taskRuntimeRoot, "publication");
    const commands = runFreshSequence({
      root,
      programRoot,
      sourceTree: source.sourceTree,
      attemptDir: stagingDir,
      attemptId,
      commands: commandJson,
      taskStartedAtUtc,
      ...(cliOption(arguments_, "--timeout-ms") === undefined
        ? {}
        : { timeoutMs: Number(cliOption(arguments_, "--timeout-ms")) }),
    });
    assertPreparedSource(root, source);
    const receipt = buildPreReceipt({
      root,
      toolRoot: programRoot,
      attemptDir,
      attemptId,
      task: taskIdSchema.parse(Number(cliRequired(arguments_, "--task"))),
      taskStartedAtUtc,
      source,
      commands,
      failingFirstPath: cliRequired(arguments_, "--failing-first"),
      artifactPaths: values(arguments_, "--artifact"),
      ...(cliOption(arguments_, "--database-evidence") === undefined
        ? {}
        : {
            databaseEvidence: databaseEvidenceSchema.parse(
              JSON.parse(cliOption(arguments_, "--database-evidence") ?? ""),
            ),
          }),
      ...(cliOption(arguments_, "--compose-evidence") === undefined
        ? {}
        : {
            composeEvidence: composeEvidenceSchema.parse(
              JSON.parse(cliOption(arguments_, "--compose-evidence") ?? ""),
            ),
          }),
    });
    publication = {
      receipt,
      artifacts: readCommandArtifacts(stagingDir, commands),
    };
  } catch (error) {
    operationError = error;
  } finally {
    if (lease !== undefined) {
      try {
        cleanupRuntimeLease(lease);
      } catch (error) {
        cleanupError = error;
      }
    }
  }
  if (cleanupError !== undefined) throw cleanupError;
  if (operationError !== undefined) throw operationError;
  if (publication === undefined) {
    throw new EvidenceError("receipt", "pre publication was not prepared");
  }
  const path = publishPreEvidence({
    attemptDir,
    task: publication.receipt.task,
    receipt: publication.receipt,
    artifacts: publication.artifacts,
  });
  process.stdout.write(`${path}\n`);
};
