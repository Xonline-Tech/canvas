import { expect, test } from "bun:test";
import { rmSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  artifactProof,
  fileProof,
} from "../../packages/testkit/src/evidence/files";
import { createEvidenceFixture } from "../../packages/testkit/src/evidence/fixture-model";
import { canonicalJson } from "../../packages/testkit/src/evidence/hash";
import {
  failingFirstCommandSchema,
  type PreReceipt,
  preReceiptSchema,
} from "../../packages/testkit/src/evidence/receipt-types";
import {
  task6Argv,
  verifyTaskReceipt,
} from "../../packages/testkit/src/evidence/task-receipt";

const root = resolve(import.meta.dir, "../..");
const bunSha =
  "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0";

type Task6Fixture = {
  readonly fixture: ReturnType<typeof createEvidenceFixture>;
  readonly pre: PreReceipt;
  readonly commandName: string;
  readonly origin: number;
};

const createTask6Fixture = (): Task6Fixture => {
  const fixture = createEvidenceFixture(root);
  const origin = Date.parse(fixture.pre.taskStartedAtUtc);
  const logName = "task6-red.log";
  writeFileSync(resolve(fixture.attemptDir, logName), "Task6 red\n");
  utimesSync(
    resolve(fixture.attemptDir, logName),
    new Date(origin + 200),
    new Date(origin + 200),
  );
  const command = failingFirstCommandSchema.parse({
    schemaVersion: 1,
    argv: [
      "bun",
      "test",
      "--timeout",
      "120000",
      "tests/unit/deploy-compose-contract.test.ts",
      "tests/unit/deploy-runtime-contract.test.ts",
      "tests/unit/deploy-legal-contract.test.ts",
      "tests/unit/evidence-task6.test.ts",
    ],
    exitCode: 1,
    signal: null,
    timedOut: false,
    bunVersion: "1.2.21",
    bunBinarySha256: bunSha,
    startedAtUtc: new Date(origin + 100).toISOString(),
    endedAtUtc: new Date(origin + 200).toISOString(),
    log: fileProof(fixture.attemptDir, logName),
  });
  const commandName = "task6-failing-command.json";
  writeFileSync(
    resolve(fixture.attemptDir, commandName),
    canonicalJson(command),
  );
  utimesSync(
    resolve(fixture.attemptDir, commandName),
    new Date(origin + 300),
    new Date(origin + 300),
  );
  const cleanupName = "task6-cleanup.log";
  writeFileSync(resolve(fixture.attemptDir, cleanupName), "cleanup passed\n");
  const base = fixture.pre.commands[0];
  if (base === undefined) throw new Error("fixture command missing");
  const pre = preReceiptSchema.parse({
    ...fixture.pre,
    task: 6,
    tools: { ...fixture.pre.tools, bunBinarySha256: bunSha },
    commands: task6Argv.map((argv, index) => ({
      ...base,
      argv: [...argv],
      cache: {
        ...base.cache,
        bun: resolve(fixture.sandbox, `task6-valid-${index}-bun`),
        turbo: resolve(fixture.sandbox, `task6-valid-${index}-turbo`),
        browser: resolve(fixture.sandbox, `task6-valid-${index}-browser`),
        test: resolve(fixture.sandbox, `task6-valid-${index}-test`),
      },
    })),
    failingFirst: artifactProof(fixture.attemptDir, commandName),
    failingFirstCommand: command,
    composeEvidence: {
      dockerCli: "/usr/bin/docker",
      lifecycleMode: "explicit-label-reaper-v1",
      baseline: { containers: [], images: [], networks: [], volumes: [] },
      final: { containers: [], images: [], networks: [], volumes: [] },
      bundledProfile: "passed",
      externalS3Profile: "passed",
      cleanupArtifact: fileProof(fixture.attemptDir, cleanupName),
      repoDigests: Array.from(
        { length: 5 },
        (_, index) => `fixture-${index}@sha256:${String(index).repeat(64)}`,
      ),
      platforms: Array.from({ length: 5 }, () => "linux/amd64"),
    },
  });
  return { fixture, pre, commandName, origin };
};

const rewriteCommandTime = (
  context: Task6Fixture,
  startedAtUtc: string,
  endedAtUtc: string,
  artifactAt: number,
): PreReceipt => {
  const command = failingFirstCommandSchema.parse({
    ...context.pre.failingFirstCommand,
    startedAtUtc,
    endedAtUtc,
  });
  writeFileSync(
    resolve(context.fixture.attemptDir, context.commandName),
    canonicalJson(command),
  );
  utimesSync(
    resolve(context.fixture.attemptDir, context.commandName),
    new Date(artifactAt),
    new Date(artifactAt),
  );
  return preReceiptSchema.parse({
    ...context.pre,
    failingFirst: artifactProof(
      context.fixture.attemptDir,
      context.commandName,
    ),
    failingFirstCommand: command,
  });
};

test("Task6 receipt rejects an omitted Compose validation sequence", () => {
  // Given
  const fixture = createEvidenceFixture(root);
  const pre = { ...fixture.pre, task: 6 };

  // When / Then
  expect(() => verifyTaskReceipt(fixture.attemptDir, pre)).toThrow(
    "Task 6 mandatory argv sequence is not exact",
  );
  rmSync(fixture.sandbox, { force: true, recursive: true });
});

test("Task6 receipt requires structured verified-Bun failing-first proof", () => {
  // Given
  const fixture = createEvidenceFixture(root);
  const base = fixture.pre.commands[0];
  if (base === undefined) throw new Error("fixture command missing");
  const commands = [
    ["bun", "run", "plan:lint"],
    ["bun", "run", "evidence:verify", "--", "--fixtures"],
    ["bun", "run", "compose:validate"],
    ["bun", "run", "test:integration", "--filter", "compose-smoke"],
    ["bun", "run", "check"],
    ["bun", "run", "test:unit"],
    ["bun", "run", "build"],
    ["bun", "run", "check"],
  ];
  const pre = {
    ...fixture.pre,
    task: 6,
    commands: commands.map((argv, index) => ({
      ...base,
      argv,
      cache: {
        ...base.cache,
        bun: resolve(fixture.sandbox, `task6-${index}-bun`),
        turbo: resolve(fixture.sandbox, `task6-${index}-turbo`),
        browser: resolve(fixture.sandbox, `task6-${index}-browser`),
        test: resolve(fixture.sandbox, `task6-${index}-test`),
      },
    })),
  };

  // When / Then
  expect(() => verifyTaskReceipt(fixture.attemptDir, pre)).toThrow(
    "Task 6 failing-first command is missing",
  );
  rmSync(fixture.sandbox, { force: true, recursive: true });
});

test("Task6 receipt accepts ordered failing-first timestamps", () => {
  // Given
  const context = createTask6Fixture();

  // When / Then
  expect(() =>
    verifyTaskReceipt(context.fixture.attemptDir, context.pre),
  ).not.toThrow();
  rmSync(context.fixture.sandbox, { force: true, recursive: true });
});

for (const mutation of [
  {
    name: "pre-task start",
    start: -100,
    end: 200,
    artifact: 300,
  },
  {
    name: "nonmonotonic end",
    start: 200,
    end: 100,
    artifact: 300,
  },
  {
    name: "future end",
    start: 100,
    end: 5_100,
    artifact: 5_200,
  },
  {
    name: "artifact before end",
    start: 100,
    end: 300,
    artifact: 200,
  },
] as const) {
  test(`Task6 receipt rejects ${mutation.name} timestamp`, () => {
    // Given
    const context = createTask6Fixture();
    const pre = rewriteCommandTime(
      context,
      new Date(context.origin + mutation.start).toISOString(),
      new Date(context.origin + mutation.end).toISOString(),
      context.origin + mutation.artifact,
    );

    // When / Then
    expect(() => verifyTaskReceipt(context.fixture.attemptDir, pre)).toThrow(
      "Task 6 failing-first timestamp order is invalid",
    );
    rmSync(context.fixture.sandbox, { force: true, recursive: true });
  });
}
