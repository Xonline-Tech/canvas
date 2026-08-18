import { utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  artifactProof,
  fileProof,
} from "../../packages/testkit/src/evidence/files";
import {
  createEvidenceFixture,
  type EvidenceFixture,
} from "../../packages/testkit/src/evidence/fixture-model";
import { canonicalJson } from "../../packages/testkit/src/evidence/hash";
import {
  failingFirstCommandSchema,
  type PreReceipt,
  preReceiptSchema,
} from "../../packages/testkit/src/evidence/receipt-types";
import { task4Argv } from "../../packages/testkit/src/evidence/task-receipt";

const bunBinarySha256 =
  "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0";

export type Task4ReceiptFixture = {
  readonly evidence: EvidenceFixture;
  readonly pre: PreReceipt;
};

export const createTask4ReceiptFixture = (
  root: string,
): Task4ReceiptFixture => {
  const evidence = createEvidenceFixture(root);
  const origin = Date.parse(evidence.pre.taskStartedAtUtc);
  const logName = "task4-red.log";
  writeFileSync(resolve(evidence.attemptDir, logName), "verified Task4 red\n");
  utimesSync(
    resolve(evidence.attemptDir, logName),
    new Date(origin + 100),
    new Date(origin + 100),
  );
  const failingCommand = failingFirstCommandSchema.parse({
    schemaVersion: 1,
    argv: ["bun", "scripts/task4-browser-failing-first.ts"],
    exitCode: 1,
    signal: null,
    timedOut: false,
    bunVersion: "1.2.21",
    bunBinarySha256,
    startedAtUtc: new Date(origin + 50).toISOString(),
    endedAtUtc: new Date(origin + 100).toISOString(),
    log: fileProof(evidence.attemptDir, logName),
  });
  const commandName = "task4-failing-command.json";
  writeFileSync(
    resolve(evidence.attemptDir, commandName),
    canonicalJson(failingCommand),
  );
  utimesSync(
    resolve(evidence.attemptDir, commandName),
    new Date(origin + 150),
    new Date(origin + 150),
  );
  const base = evidence.pre.commands[0];
  if (base === undefined) throw new TypeError("fixture command missing");
  const pre = preReceiptSchema.parse({
    ...evidence.pre,
    task: 4,
    tools: { ...evidence.pre.tools, bunBinarySha256 },
    commands: task4Argv.map((argv, index) => ({
      ...base,
      argv: [...argv],
      cache: {
        ...base.cache,
        bun: resolve(evidence.sandbox, `task4-${index}-bun`),
        turbo: resolve(evidence.sandbox, `task4-${index}-turbo`),
        browser: resolve(evidence.sandbox, `task4-${index}-browser`),
        test: resolve(evidence.sandbox, `task4-${index}-test`),
      },
    })),
    failingFirst: artifactProof(evidence.attemptDir, commandName),
    failingFirstCommand: failingCommand,
    browserEvidence: {
      image:
        "mcr.microsoft.com/playwright:v1.55.0-noble@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29",
      childDigest:
        "sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9",
      containerId: "a".repeat(64),
      user: "pwuser",
      chromiumRevision: "1187",
      browserVersion: "140.0.7339.16",
      screenshot: {
        path: ".omo/evidence/task4-setup-success.png",
        sha256: "b".repeat(64),
        size: 1024,
        createdAtUtc: new Date(origin + 1_975).toISOString(),
        format: "png",
        width: 375,
        height: 812,
      },
      viewportScreenshots: [
        {
          name: "desktop",
          path: ".omo/evidence/task4-setup-desktop.png",
          sha256: "d".repeat(64),
          size: 3072,
          createdAtUtc: new Date(origin + 1_960).toISOString(),
          format: "png",
          width: 1280,
          height: 900,
        },
        {
          name: "reflow200",
          path: ".omo/evidence/task4-setup-reflow200.png",
          sha256: "e".repeat(64),
          size: 2560,
          createdAtUtc: new Date(origin + 1_970).toISOString(),
          format: "png",
          width: 640,
          height: 900,
        },
      ],
      dom: {
        path: ".omo/evidence/task4-setup-dom.json",
        sha256: "c".repeat(64),
        size: 2048,
        createdAtUtc: new Date(origin + 1_980).toISOString(),
      },
      startedAtUtc: new Date(origin + 1_950).toISOString(),
      endedAtUtc: new Date(origin + 2_000).toISOString(),
    },
  });
  return { evidence, pre };
};
