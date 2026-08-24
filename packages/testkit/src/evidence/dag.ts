import { EvidenceError } from "./errors";
import type {
  ExecutionDag,
  ExecutionState,
  ParsedPlan,
  TaskId,
} from "./plan-types";
import { taskIdSchema } from "./plan-types";

const sorted = (values: Iterable<TaskId>): readonly TaskId[] =>
  [...new Set(values)].sort((left, right) => left - right);

const sameIds = (left: readonly TaskId[], right: readonly TaskId[]): boolean =>
  left.length === right.length &&
  left.every((id, index) => id === right[index]);

const task74: TaskId = taskIdSchema.parse(74);
const task55: TaskId = taskIdSchema.parse(55);

export const buildDag = (plan: ParsedPlan): ExecutionDag => {
  const dependencies = new Map<TaskId, readonly TaskId[]>();
  for (const task of plan.tasks) {
    const bodyExpected = sorted(
      task.id === 1 || task.id === task74
        ? task.tableDependencies
        : [...task.tableDependencies, task74],
    );
    if (!sameIds(bodyExpected, task.bodyDependencies)) {
      throw new EvidenceError("dag", `task ${task.id} body/table/rule drift`);
    }
    const expanded = sorted([
      ...bodyExpected,
      ...(task.referencesVendor && task.id !== task55 ? [task55] : []),
    ]);
    if (expanded.includes(task.id)) {
      throw new EvidenceError("dag", `task ${task.id} depends on itself`);
    }
    dependencies.set(task.id, expanded);
  }

  const visiting = new Set<TaskId>();
  const visited = new Set<TaskId>();
  const visit = (id: TaskId): void => {
    if (visiting.has(id))
      throw new EvidenceError("dag", `cycle reaches task ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of dependencies.get(id) ?? []) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  };
  for (const task of plan.tasks) visit(task.id);

  const nodes = plan.tasks.map((task) => ({
    id: task.id,
    phase: task.phase,
    status: task.status,
    dependsOn: [...(dependencies.get(task.id) ?? [])],
    blocks: [
      ...sorted(
        plan.tasks
          .filter(
            (candidate) =>
              dependencies.get(candidate.id)?.includes(task.id) === true,
          )
          .map((candidate) => candidate.id),
      ),
    ],
  }));
  return {
    schemaVersion: 1,
    plan: plan.slug,
    planSha256: plan.sha256,
    rules: [
      "all-except-1-74-depend-on-74",
      "vendor-reference-except-55-depend-on-55",
    ],
    nodes,
  };
};

const reaches = (dag: ExecutionDag, from: TaskId, target: TaskId): boolean => {
  const byId = new Map(dag.nodes.map((node) => [node.id, node]));
  const pending: TaskId[] = [from];
  const seen = new Set<TaskId>();
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined || seen.has(current)) continue;
    if (current === target) return true;
    seen.add(current);
    pending.push(...(byId.get(current)?.dependsOn ?? []));
  }
  return false;
};

const hasBlockedDependency = (
  dag: ExecutionDag,
  id: TaskId,
  seen = new Set<TaskId>(),
): boolean => {
  if (seen.has(id)) return false;
  seen.add(id);
  const node = dag.nodes.find((candidate) => candidate.id === id);
  if (node === undefined) return false;
  return node.dependsOn.some(
    (dependency) =>
      dag.nodes.find((candidate) => candidate.id === dependency)?.status ===
        "blocked" || hasBlockedDependency(dag, dependency, seen),
  );
};

export const calculateReadySet = (
  dag: ExecutionDag,
  state: ExecutionState,
): readonly TaskId[] => {
  const statuses = new Map(state.tasks.map((task) => [task.id, task.status]));
  const passed = new Set(
    state.tasks
      .filter((task) => task.status === "passed")
      .map((task) => task.id),
  );
  return dag.nodes
    .filter(
      (node) =>
        statuses.get(node.id) === "pending" &&
        node.status !== "blocked" &&
        !hasBlockedDependency(dag, node.id) &&
        node.dependsOn.every((dependency) => passed.has(dependency)),
    )
    .map((node) => node.id);
};

export const validateDispatch = (
  dag: ExecutionDag,
  passed: ReadonlySet<TaskId>,
  dispatch: readonly TaskId[],
): void => {
  const byId = new Map(dag.nodes.map((node) => [node.id, node]));
  const dispatched = new Set<TaskId>();
  for (const id of dispatch) {
    if (dispatched.has(id)) {
      throw new EvidenceError("dag", `duplicate dispatched task ${id}`);
    }
    dispatched.add(id);
    const node = byId.get(id);
    if (node === undefined)
      throw new EvidenceError("dag", `unknown dispatched task ${id}`);
    if (node.status === "blocked" || hasBlockedDependency(dag, id)) {
      throw new EvidenceError("dag", `task ${id} has blocked dependency`);
    }
    const unsatisfied = node.dependsOn.filter(
      (dependency) => !passed.has(dependency),
    );
    if (unsatisfied.length > 0) {
      throw new EvidenceError(
        "dag",
        `task ${id} has unsatisfied dependencies: ${unsatisfied.join(",")}`,
      );
    }
  }
  for (const left of dispatch) {
    for (const right of dispatch) {
      if (left !== right && reaches(dag, left, right)) {
        throw new EvidenceError(
          "dag",
          `parallel dispatch is not an antichain: ${left},${right}`,
        );
      }
    }
  }
};

export const validateExecutionState = (
  dag: ExecutionDag,
  state: ExecutionState,
): void => {
  const statuses = new Map(state.tasks.map((task) => [task.id, task.status]));
  if (statuses.size !== 83)
    throw new EvidenceError("dag", "execution state has duplicate tasks");
  const passed = new Set(
    state.tasks
      .filter((task) => task.status === "passed")
      .map((task) => task.id),
  );
  const byId = new Map(dag.nodes.map((node) => [node.id, node]));
  for (const id of state.dispatch) {
    const status = statuses.get(id);
    if (status !== "ready" && status !== "running") {
      throw new EvidenceError(
        "dag",
        `dispatched task ${id} is not ready or running`,
      );
    }
  }
  for (const task of state.tasks) {
    const node = byId.get(task.id);
    if (node === undefined)
      throw new EvidenceError("dag", `unknown execution task ${task.id}`);
    if (
      node.status === "blocked" &&
      (task.status === "passed" ||
        task.status === "ready" ||
        task.status === "running")
    ) {
      throw new EvidenceError("dag", `task ${task.id} must remain blocked`);
    }
    if (
      (task.status === "passed" ||
        task.status === "ready" ||
        task.status === "running") &&
      hasBlockedDependency(dag, task.id)
    ) {
      throw new EvidenceError("dag", `task ${task.id} has blocked dependency`);
    }
    if (
      task.status !== "passed" &&
      task.status !== "ready" &&
      task.status !== "running"
    ) {
      continue;
    }
    if (
      dag.nodes.some(
        (candidate) =>
          candidate.phase < node.phase && !passed.has(candidate.id),
      )
    ) {
      throw new EvidenceError(
        "dag",
        `task ${task.id} earlier phase is incomplete`,
      );
    }
    const unsatisfied = node.dependsOn.filter(
      (dependency) => !passed.has(dependency),
    );
    if (unsatisfied.length > 0) {
      throw new EvidenceError(
        "dag",
        `task ${task.id} has unsatisfied dependencies: ${unsatisfied.join(",")}`,
      );
    }
  }
  validateDispatch(dag, passed, state.dispatch);
};
