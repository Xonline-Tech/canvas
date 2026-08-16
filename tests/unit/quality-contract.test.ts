import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { statusEntries } from "../../packages/testkit/src/evidence/git";
import {
  executionStateSchema,
  taskIdSchema,
} from "../../packages/testkit/src/evidence/plan-types";
import {
  buildDag,
  parsePlan,
  validateDispatch,
  validateExecutionState,
} from "../../packages/testkit/src/index";

const root = resolve(import.meta.dir, "../..");
const verifiedBun = resolve(
  root,
  ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
);

test("plan:lint enforces the canonical execution DAG", () => {
  // Given
  const dagPath = resolve(root, "planning/execution-dag.json");

  // When
  const result = spawnSync(verifiedBun, ["run", "plan:lint"], {
    cwd: root,
    encoding: "utf8",
  });

  // Then
  expect(result.status).toBe(0);
  expect(existsSync(dagPath)).toBe(true);
  const dag: unknown = JSON.parse(readFileSync(dagPath, "utf8"));
  expect(dag).toMatchObject({ plan: "ai-infinite-canvas-platform" });
  expect(dag).toHaveProperty("nodes.length", 83);
});

test("evidence:verify validates adversarial provenance fixtures", () => {
  // Given
  const arguments_ = ["run", "evidence:verify", "--", "--fixtures"];

  // When
  const result = spawnSync(verifiedBun, arguments_, {
    cwd: root,
    encoding: "utf8",
  });

  // Then
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("evidence fixtures: passed");
});

test("canonical DAG rejects unsatisfied and reachable parallel dispatch", () => {
  // Given
  const dag = buildDag(
    parsePlan(resolve(root, ".omo/plans/ai-infinite-canvas-platform.md")),
  );
  const passed = new Set([taskIdSchema.parse(1), taskIdSchema.parse(74)]);

  // When / Then
  expect(() => validateDispatch(dag, passed, [taskIdSchema.parse(3)])).toThrow(
    "unsatisfied dependencies",
  );
  const reachableDispatch = [taskIdSchema.parse(3), taskIdSchema.parse(4)];
  const readyPassed = new Set(
    dag.nodes
      .filter((node) => reachableDispatch.includes(node.id))
      .flatMap((node) => node.dependsOn),
  );
  expect(() => validateDispatch(dag, readyPassed, reachableDispatch)).toThrow(
    "parallel dispatch is not an antichain",
  );
});

test("canonical DAG rejects illegal readiness and execution status", () => {
  // Given
  const dag = buildDag(
    parsePlan(resolve(root, ".omo/plans/ai-infinite-canvas-platform.md")),
  );
  const state = executionStateSchema.parse({
    plan: "ai-infinite-canvas-platform",
    tasks: dag.nodes.map((node) => ({
      id: node.id,
      status: node.id === taskIdSchema.parse(3) ? "running" : "pending",
    })),
    dispatch: [taskIdSchema.parse(3)],
  });

  // When / Then
  expect(() => validateExecutionState(dag, state)).toThrow(
    "unsatisfied dependencies",
  );
});

test("dirty provenance preserves a leading dot in the first porcelain path", () => {
  // Given
  const repository = mkdtempSync(resolve(tmpdir(), "canvas-status-fixture-"));
  spawnSync("git", ["init", "-q"], { cwd: repository });
  writeFileSync(resolve(repository, ".hidden"), "baseline\n");
  spawnSync("git", ["add", ".hidden"], { cwd: repository });
  spawnSync(
    "git",
    [
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=f@example.invalid",
      "commit",
      "-q",
      "-m",
      "baseline",
    ],
    { cwd: repository },
  );
  writeFileSync(resolve(repository, ".hidden"), "changed\n");

  // When
  const entries = statusEntries(repository);

  // Then
  expect(entries).toEqual([{ status: " M", path: ".hidden" }]);
  rmSync(repository, { force: true, recursive: true });
});
