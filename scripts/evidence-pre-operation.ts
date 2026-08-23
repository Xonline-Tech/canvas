import { resolve } from "node:path";
import { bindBrowserEvidenceArtifacts } from "../packages/testkit/src/evidence/browser-artifacts";
import { parseBrowserEvidence } from "../packages/testkit/src/evidence/browser-evidence";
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
  deriveCommittedOwnedFiles,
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

const task4BrowserArtifacts = [
  ".omo/evidence/task4-setup-success.png",
  ".omo/evidence/task4-setup-desktop.png",
  ".omo/evidence/task4-setup-reflow200.png",
  ".omo/evidence/task4-setup-dom.json",
] as const;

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
    const sourceBase = cliOption(arguments_, "--source-base");
    const ownedFile = cliOption(arguments_, "--owned-file");
    const explicitOwned =
      ownedFile === undefined
        ? values(arguments_, "--owned")
        : readContainedText(root, ownedFile, "owned file list")
            .split(/\r?\n/)
            .filter((path) => path.length > 0);
    const owned =
      sourceBase === undefined
        ? explicitOwned
        : deriveCommittedOwnedFiles(root, sourceBase);
    if (
      sourceBase !== undefined &&
      explicitOwned.length > 0 &&
      JSON.stringify([...new Set(explicitOwned)].sort()) !==
        JSON.stringify(owned)
    ) {
      throw new EvidenceError(
        "boundary",
        "explicit owned files differ from mechanically derived Task diff",
      );
    }
    const commandFile = cliOption(arguments_, "--command-json-file");
    const commandJson =
      commandFile === undefined
        ? values(arguments_, "--command-json").map(parseCommandJson)
        : readContainedText(root, commandFile, "command list")
            .split(/\r?\n/)
            .filter((value) => value.length > 0)
            .map(parseCommandJson);
    const task = taskIdSchema.parse(Number(cliRequired(arguments_, "--task")));
    const source = prepareSource(root, owned, sourceBase);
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
      ...(task === 4 ? { publishedArtifacts: task4BrowserArtifacts } : {}),
      ...(cliOption(arguments_, "--timeout-ms") === undefined
        ? {}
        : { timeoutMs: Number(cliOption(arguments_, "--timeout-ms")) }),
    });
    assertPreparedSource(root, source);
    const e2eArtifact = commands[5];
    const browserMarkers =
      task === 4 && e2eArtifact !== undefined
        ? [
            ...readContainedText(
              stagingDir,
              e2eArtifact.artifact.path,
              "Task4 E2E command artifact",
            ).matchAll(/^TASK4_BROWSER_EVIDENCE=(.+)$/gm),
          ]
        : [];
    if (task === 4 && browserMarkers.length !== 1) {
      throw new EvidenceError(
        "receipt",
        "Task 4 E2E command must emit exactly one browser evidence record",
      );
    }
    const browserJson = browserMarkers[0]?.[1];
    const receipt = buildPreReceipt({
      root,
      toolRoot: programRoot,
      attemptDir,
      attemptId,
      task,
      taskStartedAtUtc,
      source,
      commands,
      failingFirstPath: cliRequired(arguments_, "--failing-first"),
      artifactPaths: values(arguments_, "--artifact"),
      ...(browserJson === undefined
        ? {}
        : {
            browserEvidence: bindBrowserEvidenceArtifacts(
              root,
              parseBrowserEvidence(JSON.parse(browserJson)),
            ),
          }),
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
