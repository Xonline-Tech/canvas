import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { taskIdSchema } from "../../packages/testkit/src/evidence/plan-types";
import {
  buildDag,
  calculateReadySet,
  parsePlan,
  resolvePlanRevision,
} from "../../packages/testkit/src/index";

const planPath = resolve(
  import.meta.dir,
  "../../.omo/plans/ai-infinite-canvas-platform.md",
);

const mutatedPlan = (mutate: (source: string) => string): string => {
  const directory = mkdtempSync(join(tmpdir(), "canvas-plan-fixture-"));
  const path = join(directory, "ai-infinite-canvas-platform.md");
  writeFileSync(path, mutate(readFileSync(planPath, "utf8")));
  return path;
};

const rejectMutation = (
  mutate: (source: string) => string,
  message: string,
): void => {
  const path = mutatedPlan(mutate);
  expect(() => buildDag(parsePlan(path))).toThrow(message);
  rmSync(resolve(path, ".."), { force: true, recursive: true });
};

test("canonical plan expands exactly the two scheduling rules", () => {
  // Given
  const plan = parsePlan(planPath);

  // When
  const dag = buildDag(plan);

  // Then
  expect(dag.nodes).toHaveLength(83);
  const vendorTasks = plan.tasks.filter((task) => task.referencesVendor);
  expect(vendorTasks).toHaveLength(30);
  for (const task of plan.tasks) {
    const node = dag.nodes.find((candidate) => candidate.id === task.id);
    expect(node).toBeDefined();
    if (
      task.id !== taskIdSchema.parse(1) &&
      task.id !== taskIdSchema.parse(74)
    ) {
      expect(node?.dependsOn).toContain(taskIdSchema.parse(74));
    }
    if (task.referencesVendor && task.id !== taskIdSchema.parse(55)) {
      expect(node?.dependsOn).toContain(taskIdSchema.parse(55));
    }
  }
});

test("completed task headings remain canonical DAG nodes", () => {
  const plan = parsePlan(planPath);

  expect(plan.tasks.map((task) => task.id)).toContain(taskIdSchema.parse(5));
  expect(buildDag(plan).nodes).toHaveLength(83);
});

test("blocked task headings remain canonical nodes and reject unknown markers", () => {
  const blockedPlan = mutatedPlan((source) => source);
  const parsed = parsePlan(blockedPlan);
  expect(parsed.tasks).toHaveLength(83);
  expect(
    parsed.tasks.find((task) => task.id === taskIdSchema.parse(8))?.status,
  ).toBe("blocked");
  rmSync(resolve(blockedPlan, ".."), { force: true, recursive: true });

  rejectMutation(
    (source) => source.replace("- [~] 8.", "- [?] 8."),
    "unknown task checkbox marker",
  );
});

test("confirmed plan history and dependency-derived ready set remain synchronized", () => {
  const plan = parsePlan(planPath);
  const dag = buildDag(plan);
  const priorSha =
    "62597dcc429c9d53f2cabc2ec04f14f218b6e9113f2aa7102ff0403d006a2cc8";

  expect(
    resolvePlanRevision(resolve(import.meta.dir, "../.."), plan.slug, priorSha)
      .sha256,
  ).toBe(priorSha);
  expect(dag.nodes).toHaveLength(83);
  expect(
    dag.nodes.find((node) => node.id === taskIdSchema.parse(8))?.status,
  ).toBe("blocked");
  expect(
    dag.nodes.find((node) => node.id === taskIdSchema.parse(10))?.status,
  ).toBe("passed");
  expect(
    dag.nodes.find((node) => node.id === taskIdSchema.parse(11))?.dependsOn,
  ).toContain(taskIdSchema.parse(9));
  const ready = calculateReadySet(dag, {
    plan: plan.slug,
    tasks: dag.nodes.map((node) => ({
      id: node.id,
      status: node.status === "passed" ? "passed" : "pending",
    })),
    dispatch: [],
  });
  expect(
    dag.nodes.find((node) => node.id === taskIdSchema.parse(78))?.status,
  ).toBe("passed");
  expect(ready).not.toContain(taskIdSchema.parse(9));
  expect(ready).not.toContain(taskIdSchema.parse(57));
  expect(ready).not.toContain(taskIdSchema.parse(11));
});

test("plan parser rejects missing, duplicate, malformed, drifted, and cyclic nodes", () => {
  // Given / When / Then
  rejectMutation(
    (source) => source.replace("| 83 | 9, 10, 14, 16, 17, 21, 67, 71 |\n", ""),
    "missing task node",
  );
  rejectMutation(
    (source) => source.replace("- [ ] 83.", "- [ ] 82."),
    "duplicate task body",
  );
  rejectMutation(
    (source) => source.replace("| 3 | 1, 2 |", "| 3 | 2-1 |"),
    "descending dependency range",
  );
  rejectMutation(
    (source) => source.replace("| 3 | 1, 2 |", "| 3 | 1 |"),
    "body/table/rule drift",
  );
  rejectMutation(
    (source) =>
      source
        .replace("| 74 | 1 |", "| 74 | 2 |")
        .replace(
          "Parallelization: Wave 1 | Depends on: 1\n  References: Fixed execution contracts > Evidence",
          "Parallelization: Wave 1 | Depends on: 2\n  References: Fixed execution contracts > Evidence",
        ),
    "cycle reaches task",
  );
});
