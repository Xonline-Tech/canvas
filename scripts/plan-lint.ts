import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fileProof } from "../packages/testkit/src/evidence/files";
import { git } from "../packages/testkit/src/evidence/git";
import { canonicalJson } from "../packages/testkit/src/evidence/hash";
import {
  containedPath,
  readContainedText,
  readNoFollowText,
  safeOutputPath,
} from "../packages/testkit/src/evidence/paths";
import {
  executionDagSchema,
  executionStateSchema,
} from "../packages/testkit/src/evidence/plan-types";
import { legacyTaskOneSchema } from "../packages/testkit/src/evidence/receipt-types";
import {
  buildDag,
  parsePlan,
  resolvePlanRevision,
  validateExecutionState,
} from "../packages/testkit/src/index";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const planPath = resolve(root, ".omo/plans/ai-infinite-canvas-platform.md");
const planningDir = resolve(root, "planning");
const dagPath = resolve(planningDir, "execution-dag.json");
const legacyPath = resolve(planningDir, "task-1-legacy-evidence.json");

const main = (): void => {
  safeOutputPath(planPath, "plan descriptor");
  const plan = parsePlan(planPath);
  const dag = executionDagSchema.parse(buildDag(plan));
  const dagBytes = canonicalJson(dag);
  safeOutputPath(planningDir, "planning directory");
  mkdirSync(planningDir, { recursive: true });
  const safeDagPath = safeOutputPath(dagPath, "execution DAG");
  if (!existsSync(safeDagPath)) {
    writeFileSync(safeDagPath, dagBytes, { flag: "wx" });
  } else if (readNoFollowText(safeDagPath, "execution DAG") !== dagBytes) {
    throw new Error("canonical execution DAG bytes drifted from the plan");
  }
  const safeLegacyPath = safeOutputPath(legacyPath, "legacy evidence");
  if (!existsSync(safeLegacyPath)) {
    throw new Error("Task 1 legacy evidence import is missing");
  }
  const legacyBytes = readNoFollowText(safeLegacyPath, "legacy evidence");
  const legacy = legacyTaskOneSchema.parse(JSON.parse(legacyBytes));
  if (
    canonicalJson(legacy) !== legacyBytes ||
    resolvePlanRevision(root, legacy.plan, legacy.planSha256).sha256 !==
      legacy.planSha256 ||
    git(root, ["show", "-s", "--format=%T", legacy.finalCommitId]) !==
      legacy.finalTree ||
    legacy.frozenInputs.some(
      (proof) =>
        canonicalJson(fileProof(root, proof.path)) !== canonicalJson(proof),
    )
  ) {
    throw new Error("Task 1 standalone legacy import drifted");
  }
  const stateOption = process.argv.indexOf("--state");
  if (stateOption >= 0) {
    const statePath = process.argv[stateOption + 1];
    if (statePath === undefined) throw new Error("missing --state path");
    containedPath(root, statePath, "execution state path");
    validateExecutionState(
      dag,
      executionStateSchema.parse(
        JSON.parse(readContainedText(root, statePath, "execution state")),
      ),
    );
  }
  process.stdout.write(`plan:lint passed: ${dag.nodes.length} nodes\n`);
};

try {
  main();
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
