import { expect, test } from "bun:test";
import { resolve } from "node:path";
import {
  executionStateSchema,
  type TaskId,
  taskIdSchema,
} from "../../packages/testkit/src/evidence/plan-types";
import {
  buildDag,
  parsePlan,
  validateExecutionState,
} from "../../packages/testkit/src/index";

const root = resolve(import.meta.dir, "../..");
const dag = buildDag(
  parsePlan(resolve(root, ".omo/plans/ai-infinite-canvas-platform.md")),
);
const id = (value: number): TaskId => taskIdSchema.parse(value);

test("execution state requires dependencies for passed tasks", () => {
  // Given
  const state = executionStateSchema.parse({
    plan: "ai-infinite-canvas-platform",
    tasks: dag.nodes.map((node) => ({
      id: node.id,
      status: node.id === id(2) ? "passed" : "pending",
    })),
    dispatch: [],
  });

  // When / Then
  expect(() => validateExecutionState(dag, state)).toThrow(
    "task 2 has unsatisfied dependencies",
  );
});

test("execution state requires every earlier phase to pass", () => {
  // Given
  const target = dag.nodes.find((node) => node.phase === 2);
  expect(target).toBeDefined();
  if (target === undefined) return;
  const state = executionStateSchema.parse({
    plan: "ai-infinite-canvas-platform",
    tasks: dag.nodes.map((node) => ({
      id: node.id,
      status:
        node.id === target.id || (node.phase === 1 && node.id !== id(5))
          ? "passed"
          : "pending",
    })),
    dispatch: [],
  });

  // When / Then
  expect(() => validateExecutionState(dag, state)).toThrow(
    "earlier phase is incomplete",
  );
});

test("execution state rejects duplicate dispatch entries", () => {
  // Given
  const target = dag.nodes.find((node) => node.id === id(74));
  expect(target).toBeDefined();
  if (target === undefined) return;
  const direct = new Set(target.dependsOn);
  const state = executionStateSchema.parse({
    plan: "ai-infinite-canvas-platform",
    tasks: dag.nodes.map((node) => ({
      id: node.id,
      status: direct.has(node.id)
        ? "passed"
        : node.id === target.id
          ? "ready"
          : "pending",
    })),
    dispatch: [target.id, target.id],
  });

  // When / Then
  expect(() => validateExecutionState(dag, state)).toThrow(
    "duplicate dispatched task 74",
  );
});
