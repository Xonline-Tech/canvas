import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { EvidenceError } from "../packages/testkit/src/evidence/errors";
import { runEvidenceFixtures } from "../packages/testkit/src/evidence/fixtures";
import { finalizeReceipt } from "../packages/testkit/src/evidence/receipt";
import {
  verifyLegacyTaskOne,
  verifyReceipts,
} from "../packages/testkit/src/evidence/verify";
import {
  cliRequired,
  cliRoot,
  runFreshOperation,
  runStateOperation,
} from "./evidence-operations";
import { runPreOperation } from "./evidence-pre-operation";

const programRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const cliPath = fileURLToPath(import.meta.url);

const main = (arguments_: readonly string[]): void => {
  const [operation] = arguments_;
  if (operation === "fresh") {
    runFreshOperation(arguments_, programRoot);
    return;
  }
  if (operation === "pre") {
    runPreOperation(arguments_, programRoot);
    return;
  }
  const root = cliRoot(arguments_, programRoot);
  if (operation === "verify" && arguments_.includes("--fixtures")) {
    const count = runEvidenceFixtures({ cliPath, programRoot });
    process.stdout.write(
      `evidence fixtures: passed (${count} mutations rejected)\n`,
    );
    return;
  }
  if (operation === "verify") {
    if (arguments_.includes("--legacy")) {
      throw new EvidenceError(
        "receipt",
        "Task 1 legacy import cannot attach to a task receipt",
      );
    }
    verifyReceipts({
      root,
      prePath: cliRequired(arguments_, "--pre"),
      finalPath: cliRequired(arguments_, "--final"),
    });
    process.stdout.write("evidence receipts: passed\n");
    return;
  }
  if (operation === "legacy") {
    verifyLegacyTaskOne(root, cliRequired(arguments_, "--legacy"));
    process.stdout.write("Task 1 legacy import: passed\n");
    return;
  }
  if (operation === "state") {
    runStateOperation(arguments_, programRoot);
    return;
  }
  if (operation === "finalize") {
    const path = finalizeReceipt(
      root,
      cliRequired(arguments_, "--pre"),
      cliRequired(arguments_, "--commit"),
    );
    process.stdout.write(`${path}\n`);
    return;
  }
  throw new EvidenceError(
    "boundary",
    "usage: evidence.ts <fresh|pre|finalize|verify|legacy|state>",
  );
};

try {
  main(process.argv.slice(2));
} catch (error) {
  if (error instanceof EvidenceError) {
    process.stderr.write(
      `[EVIDENCE_${error.code.toUpperCase()}] ${error.message}\n`,
    );
  } else if (error instanceof z.ZodError) {
    process.stderr.write("[EVIDENCE_BOUNDARY] input schema rejected\n");
  } else {
    process.stderr.write(
      `[EVIDENCE_BOUNDARY] ${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
  process.exitCode = 1;
}
