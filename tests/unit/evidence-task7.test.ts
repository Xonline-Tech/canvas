import { expect, test } from "bun:test";
import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  artifactProof,
  fileProof,
} from "../../packages/testkit/src/evidence/files";
import {
  createEvidenceFixture,
  type EvidenceFixture,
  writeFixtureReceipts,
} from "../../packages/testkit/src/evidence/fixture-model";
import { git } from "../../packages/testkit/src/evidence/git";
import { resolvePlanRevision } from "../../packages/testkit/src/evidence/plan-revision";
import {
  type PreReceipt,
  preReceiptSchema,
} from "../../packages/testkit/src/evidence/receipt-types";
import {
  task7Argv,
  task7FailingArgv,
  verifyTaskReceipt,
} from "../../packages/testkit/src/evidence/task-receipt";
import { verifyReceiptData } from "../../packages/testkit/src/evidence/verify";

const root = resolve(import.meta.dir, "../..");
const task45PlanSha =
  "bd139f834e91fcf428ccc5898bf3fe52b363762f965b1fbd76f780858a09416d";
const archivedPlanShas = [
  "24c98884d13532a3fb504c6c61a7e3ec7f7eb0813ea907abf45c9daa35720a30",
  "74186833ca52e296cc7bbb39f40682e0f635282b3cca12f5ccb29a2c44b64551",
  task45PlanSha,
] as const;
type Task7Fixture = {
  readonly fixture: EvidenceFixture;
  readonly pre: PreReceipt;
  readonly ownedFiles: readonly string[];
};

const createTask7Fixture = (): Task7Fixture => {
  const fixture = createEvidenceFixture(root);
  const ownedFiles = [
    "owned.txt",
    ...Array.from({ length: 42 }, (_, index) => `task7/file-${index}.ts`),
  ];
  const origin = Date.parse(fixture.pre.taskStartedAtUtc);
  mkdirSync(resolve(fixture.root, "task7"));
  for (const path of ownedFiles.slice(1)) {
    writeFileSync(
      resolve(fixture.root, path),
      `export const file${path.slice(-6, -3)} = 1;\n`,
    );
  }
  git(fixture.root, ["add", "--", ...ownedFiles.slice(1)]);
  const sourceTree = git(fixture.root, ["write-tree"]);
  const failingLogName = "task7-failing-first-command.log";
  writeFileSync(
    resolve(fixture.attemptDir, failingLogName),
    "host Bun selected by nested fresh command\n",
  );
  const failingFirstCommand = {
    schemaVersion: 1 as const,
    argv: [...task7FailingArgv],
    exitCode: 1,
    signal: null,
    timedOut: false,
    bunVersion: "1.2.21" as const,
    bunBinarySha256:
      "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0",
    startedAtUtc: new Date(origin + 500).toISOString(),
    endedAtUtc: new Date(origin + 900).toISOString(),
    log: fileProof(fixture.attemptDir, failingLogName),
  };
  writeFileSync(
    resolve(fixture.attemptDir, fixture.pre.failingFirst.path),
    `${JSON.stringify(failingFirstCommand, null, 2)}\n`,
  );
  const commands = task7Argv.map((argv, index) => {
    const artifactName = `task7-command-${index}.log`;
    const artifactPath = resolve(fixture.attemptDir, artifactName);
    writeFileSync(artifactPath, `Task7 command ${index}\n`);
    const artifactAt = origin + 2_000 + index * 500;
    utimesSync(artifactPath, new Date(artifactAt), new Date(artifactAt));
    return {
      ...fixture.pre.commands[0],
      argv: [...argv],
      startedAtUtc: new Date(origin + 1_900 + index * 500).toISOString(),
      endedAtUtc: new Date(origin + 2_100 + index * 500).toISOString(),
      artifact: artifactProof(fixture.attemptDir, artifactName),
      cache: {
        ...fixture.pre.commands[0].cache,
        bun: resolve(fixture.sandbox, `task7-${index}-bun`),
        turbo: resolve(fixture.sandbox, `task7-${index}-turbo`),
        browser: resolve(fixture.sandbox, `task7-${index}-browser`),
        test: resolve(fixture.sandbox, `task7-${index}-test`),
      },
    };
  });
  git(fixture.root, ["commit", "-q", "-m", "Task7 tested tree"]);
  const pre = preReceiptSchema.parse({
    ...fixture.pre,
    task: 7,
    sourceTree,
    sourceBase: git(fixture.root, ["rev-parse", "HEAD^"]),
    ownedFiles,
    commands,
    failingFirst: artifactProof(
      fixture.attemptDir,
      fixture.pre.failingFirst.path,
    ),
    failingFirstCommand,
  });
  const final = {
    ...fixture.final,
    task: 7 as const,
    sourceTree,
    commitId: git(fixture.root, ["rev-parse", "HEAD"]),
  };
  writeFixtureReceipts(fixture, pre, final);
  return { fixture, pre, ownedFiles };
};

const cleanup = (context: Task7Fixture): void => {
  rmSync(context.fixture.sandbox, { force: true, recursive: true });
};

const task7Final = (context: Task7Fixture): EvidenceFixture["final"] => ({
  ...context.fixture.final,
  task: 7,
  sourceTree: context.pre.sourceTree,
  commitId: git(context.fixture.root, ["rev-parse", "HEAD"]),
});

test("Task7 receipt rejects missing sourceBase", () => {
  const context = createTask7Fixture();
  try {
    const pre = { ...context.pre, sourceBase: undefined };
    expect(() =>
      verifyReceiptData(
        context.fixture.root,
        context.fixture.attemptDir,
        pre,
        task7Final(context),
      ),
    ).toThrow("Task 7 sourceBase is required");
  } finally {
    cleanup(context);
  }
});

test("Task7 receipt rejects a 16-file owned subset of the parent diff", () => {
  const context = createTask7Fixture();
  try {
    expect(() =>
      verifyReceiptData(
        context.fixture.root,
        context.fixture.attemptDir,
        {
          ...context.pre,
          ownedFiles: context.ownedFiles.slice(0, 16),
        },
        task7Final(context),
      ),
    ).toThrow("owned files differ from amended parent diff");
  } finally {
    cleanup(context);
  }
});

test("Task7 receipt rejects one omitted owned path", () => {
  const context = createTask7Fixture();
  try {
    expect(() =>
      verifyReceiptData(
        context.fixture.root,
        context.fixture.attemptDir,
        {
          ...context.pre,
          ownedFiles: context.ownedFiles.slice(0, -1),
        },
        task7Final(context),
      ),
    ).toThrow("owned files differ from amended parent diff");
  } finally {
    cleanup(context);
  }
});

test("Task7 receipt rejects one extra owned path", () => {
  const context = createTask7Fixture();
  try {
    expect(() =>
      verifyReceiptData(
        context.fixture.root,
        context.fixture.attemptDir,
        {
          ...context.pre,
          ownedFiles: [...context.ownedFiles, "extra.ts"],
        },
        task7Final(context),
      ),
    ).toThrow("owned files differ from amended parent diff");
  } finally {
    cleanup(context);
  }
});

test("Task7 receipt rejects a mutated mandatory argv", () => {
  const context = createTask7Fixture();
  try {
    expect(() =>
      verifyTaskReceipt(context.fixture.attemptDir, {
        ...context.pre,
        commands: [
          { ...context.pre.commands[0], argv: ["false"] },
          ...context.pre.commands.slice(1),
        ],
      }),
    ).toThrow("Task 7 mandatory argv sequence is not exact");
  } finally {
    cleanup(context);
  }
});

test("Task7 receipt rejects missing structured failing-first runtime proof", () => {
  const context = createTask7Fixture();
  try {
    expect(() =>
      verifyTaskReceipt(context.fixture.attemptDir, {
        ...context.pre,
        failingFirstCommand: undefined,
      }),
    ).toThrow("Task 7 failing-first command is missing");
  } finally {
    cleanup(context);
  }
});

test("Task4 and Task5 receipt plan hashes resolve through the exact parent archive", () => {
  // Given
  const receiptTasks = [4, 5] as const;

  // When / Then
  for (const _task of receiptTasks) {
    const revision = resolvePlanRevision(
      root,
      "ai-infinite-canvas-platform",
      task45PlanSha,
    );
    expect(revision.path).toBe(`planning/plan-revisions/${task45PlanSha}.md`);
  }
});

test("archived plan bytes hash to their revision filenames", () => {
  // Given / When / Then
  for (const digest of archivedPlanShas) {
    const revision = fileProof(root, `planning/plan-revisions/${digest}.md`);
    expect(revision.sha256).toBe(digest);
  }
});
