import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { artifactProof, fileProof } from "./files";
import { git } from "./git";
import { canonicalJson } from "./hash";
import {
  type FinalReceipt,
  finalReceiptSchema,
  type PreReceipt,
  preReceiptSchema,
} from "./receipt-types";

const task74Argv = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
] as const;

export type EvidenceFixture = {
  readonly sandbox: string;
  readonly root: string;
  readonly attemptDir: string;
  readonly prePath: string;
  readonly finalPath: string;
  readonly pre: PreReceipt;
  readonly final: FinalReceipt;
};

const at = (origin: number, offset: number): string =>
  new Date(origin + offset).toISOString();

const initializeRepository = (root: string, programRoot: string): void => {
  mkdirSync(resolve(root, ".omo/plans"), { recursive: true });
  mkdirSync(resolve(root, "planning/plan-revisions"), { recursive: true });
  writeFileSync(resolve(root, ".gitignore"), ".omo/evidence/\n");
  writeFileSync(
    resolve(root, ".omo/plans/ai-infinite-canvas-platform.md"),
    readFileSync(
      resolve(programRoot, ".omo/plans/ai-infinite-canvas-platform.md"),
      "utf8",
    ),
  );
  for (const historicalPlan of [
    "24c98884d13532a3fb504c6c61a7e3ec7f7eb0813ea907abf45c9daa35720a30.md",
    "74186833ca52e296cc7bbb39f40682e0f635282b3cca12f5ccb29a2c44b64551.md",
  ]) {
    writeFileSync(
      resolve(root, "planning/plan-revisions", historicalPlan),
      readFileSync(
        resolve(programRoot, "planning/plan-revisions", historicalPlan),
      ),
    );
  }
  writeFileSync(resolve(root, "frozen.input"), "frozen fixture input\n");
  writeFileSync(resolve(root, "owned.txt"), "owned baseline\n");
  git(root, ["init", "-q"]);
  git(root, ["config", "user.email", "fixture@example.invalid"]);
  git(root, ["config", "user.name", "Evidence Fixture"]);
  git(root, [
    "add",
    ".gitignore",
    ".omo/plans",
    "planning/plan-revisions",
    "frozen.input",
    "owned.txt",
  ]);
  git(root, ["commit", "-q", "-m", "baseline"]);
  writeFileSync(resolve(root, "owned.txt"), "owned tested tree\n");
  git(root, ["add", "owned.txt"]);
};

const commandEvidence = (
  attemptDir: string,
  sandbox: string,
  origin: number,
): PreReceipt["commands"] =>
  task74Argv.map((argv, index) => {
    const artifactName = `command-${index}.log`;
    const artifactPath = resolve(attemptDir, artifactName);
    writeFileSync(artifactPath, `fixture command ${index}\n`);
    const artifactAt = origin + 2_000 + index * 500;
    utimesSync(artifactPath, new Date(artifactAt), new Date(artifactAt));
    return {
      argv: [...argv],
      exitCode: 0,
      timedOut: false,
      signal: null,
      startedAtUtc: at(origin, 1_900 + index * 500),
      endedAtUtc: at(origin, 2_100 + index * 500),
      artifact: artifactProof(attemptDir, artifactName),
      cache: {
        bun: resolve(sandbox, `cache-${index}-bun`),
        turbo: resolve(sandbox, `cache-${index}-turbo`),
        browser: resolve(sandbox, `cache-${index}-browser`),
        test: resolve(sandbox, `cache-${index}-test`),
        remoteDisabled: true,
        forceExecution: true,
        localHits: [],
        remoteHits: [],
      },
    };
  });

export const createEvidenceFixture = (programRoot: string): EvidenceFixture => {
  const fixtureRoot = resolve(programRoot, ".omo/evidence/fixtures");
  mkdirSync(fixtureRoot, { recursive: true });
  const sandbox = mkdtempSync(join(fixtureRoot, "case-"));
  const root = resolve(sandbox, "repo");
  const attemptDir = resolve(sandbox, "attempt");
  mkdirSync(root);
  mkdirSync(attemptDir);
  initializeRepository(root, programRoot);
  const origin = Date.now() - 10_000;
  const failingName = "failing-first.log";
  const failingPath = resolve(attemptDir, failingName);
  writeFileSync(failingPath, "unique failing-first fixture\n");
  utimesSync(failingPath, new Date(origin + 1_000), new Date(origin + 1_000));
  const sourceTree = git(root, ["write-tree"]);
  const pre = preReceiptSchema.parse({
    schemaVersion: 1,
    phase: "pre",
    plan: "ai-infinite-canvas-platform",
    planSha256: fileProof(root, ".omo/plans/ai-infinite-canvas-platform.md")
      .sha256,
    task: 74,
    attemptId: "fixture",
    taskStartedAtUtc: at(origin, 0),
    sourceTree,
    ownedFiles: ["owned.txt"],
    dirtyExclusions: [],
    commands: commandEvidence(attemptDir, sandbox, origin),
    tools: {
      bun: "1.2.21",
      node: "fixture",
      turbo: "fixture",
      typescript: "fixture",
      git: "fixture",
      containerRuntime: "unavailable",
    },
    compose: { project: "canvas-task-74-fixture", ports: [], volumes: [] },
    frozenInputs: [fileProof(root, "frozen.input")],
    artifacts: [],
    failingFirst: artifactProof(attemptDir, failingName),
    createdAtUtc: at(origin, 5_000),
  });
  const prePath = resolve(
    attemptDir,
    "task-74-ai-infinite-canvas-platform.pre.json",
  );
  writeFileSync(prePath, canonicalJson(pre));
  git(root, ["commit", "-q", "-m", "fixture tested tree"]);
  const final = finalReceiptSchema.parse({
    schemaVersion: 1,
    phase: "final",
    plan: pre.plan,
    task: pre.task,
    preReceipt: fileProof(attemptDir, prePath.split("/").at(-1) ?? ""),
    sourceTree,
    commitId: git(root, ["rev-parse", "HEAD"]),
    finalizedAtUtc: new Date().toISOString(),
  });
  const finalPath = resolve(
    attemptDir,
    "task-74-ai-infinite-canvas-platform.json",
  );
  writeFileSync(finalPath, canonicalJson(final));
  return { sandbox, root, attemptDir, prePath, finalPath, pre, final };
};

export const writeFixtureReceipts = (
  fixture: EvidenceFixture,
  pre: PreReceipt,
  final: FinalReceipt = fixture.final,
): void => {
  writeFileSync(fixture.prePath, canonicalJson(pre));
  const withProof = {
    ...final,
    preReceipt: fileProof(
      fixture.attemptDir,
      fixture.prePath.split("/").at(-1) ?? "",
    ),
  };
  writeFileSync(fixture.finalPath, canonicalJson(withProof));
};

export const writeRawFixtureReceipts = (
  fixture: EvidenceFixture,
  pre: unknown,
  final: FinalReceipt = fixture.final,
): void => {
  writeFileSync(fixture.prePath, canonicalJson(pre));
  writeFileSync(
    fixture.finalPath,
    canonicalJson({
      ...final,
      preReceipt: fileProof(
        fixture.attemptDir,
        fixture.prePath.split("/").at(-1) ?? "",
      ),
    }),
  );
};

export const removeEvidenceFixture = (fixture: EvidenceFixture): void => {
  rmSync(fixture.sandbox, { force: true, recursive: true });
};
