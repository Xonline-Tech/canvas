import { basename, resolve } from "node:path";
import { EvidenceError } from "./errors";
import { sha256Bytes } from "./hash";
import { readNoFollowText } from "./paths";
import {
  type ParsedPlan,
  type ParsedTask,
  type TaskId,
  taskIdSchema,
} from "./plan-types";

const planSlug = "ai-infinite-canvas-platform" as const;
const taskHeading = /^- \[([ x~])\] (\d+)\. .+$/gm;
const unknownTaskHeading = /^- \[([^\]])\] (\d+)\. .+$/gm;
const tableRow = /^\| (\d+) \| ([^|]+) \|$/gm;
const bodyFields =
  / {2}Parallelization: Wave (\d+) \| Depends on: ([^\n]+)\n {2}References: ([^\n]+)/;

const parseTaskId = (value: string): TaskId => {
  const parsed = taskIdSchema.safeParse(Number(value));
  if (!parsed.success) {
    throw new EvidenceError("plan", `invalid task id: ${value}`);
  }
  return parsed.data;
};

export const parseDependencies = (value: string): readonly TaskId[] => {
  if (value.trim() === "none") return [];
  const ids = new Set<TaskId>();
  for (const token of value.split(",").map((part) => part.trim())) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(token);
    if (match === null) {
      throw new EvidenceError("plan", `malformed dependency token: ${token}`);
    }
    const startText = match[1];
    if (startText === undefined) {
      throw new EvidenceError("plan", `missing dependency start: ${token}`);
    }
    const start = Number(startText);
    const end = Number(match[2] ?? startText);
    if (start > end) {
      throw new EvidenceError("plan", `descending dependency range: ${token}`);
    }
    for (let id = start; id <= end; id += 1) ids.add(parseTaskId(String(id)));
  }
  return [...ids].sort((left, right) => left - right);
};

const parseTable = (source: string): ReadonlyMap<TaskId, readonly TaskId[]> => {
  const section = source
    .split("### Canonical direct-dependency DAG\n")[1]
    ?.split("\n## Todos\n")[0];
  if (section === undefined) {
    throw new EvidenceError("plan", "canonical dependency table is missing");
  }
  const rows = new Map<TaskId, readonly TaskId[]>();
  for (const match of section.matchAll(tableRow)) {
    const idText = match[1];
    const dependencies = match[2];
    if (idText === undefined || dependencies === undefined) continue;
    const id = parseTaskId(idText);
    if (rows.has(id))
      throw new EvidenceError("plan", `duplicate table task: ${id}`);
    rows.set(id, parseDependencies(dependencies));
  }
  return rows;
};

const parseBodies = (
  source: string,
): ReadonlyMap<TaskId, Omit<ParsedTask, "tableDependencies">> => {
  for (const match of source.matchAll(unknownTaskHeading)) {
    const marker = match[1];
    if (marker !== " " && marker !== "x" && marker !== "~") {
      throw new EvidenceError(
        "plan",
        `unknown task checkbox marker: ${marker}`,
      );
    }
  }
  const headings = [...source.matchAll(taskHeading)];
  const tasks = new Map<TaskId, Omit<ParsedTask, "tableDependencies">>();
  for (const [index, heading] of headings.entries()) {
    const marker = heading[1];
    const idText = heading[2];
    const start = heading.index;
    if (idText === undefined || start === undefined) continue;
    const end = headings[index + 1]?.index ?? source.length;
    const fields = bodyFields.exec(source.slice(start, end));
    if (fields === null)
      throw new EvidenceError("plan", `task ${idText} fields are malformed`);
    const phaseText = fields[1];
    const dependencies = fields[2];
    const references = fields[3];
    if (
      phaseText === undefined ||
      dependencies === undefined ||
      references === undefined
    ) {
      throw new EvidenceError("plan", `task ${idText} fields are incomplete`);
    }
    const id = parseTaskId(idText);
    if (tasks.has(id))
      throw new EvidenceError("plan", `duplicate task body: ${id}`);
    tasks.set(id, {
      id,
      phase: Number(phaseText),
      status:
        marker === "x" ? "passed" : marker === "~" ? "blocked" : "pending",
      bodyDependencies: parseDependencies(dependencies),
      referencesVendor: references.includes(
        "vendor/reference/infinite-canvas/",
      ),
    });
  }
  return tasks;
};

export const parsePlan = (planPath: string): ParsedPlan => {
  if (basename(planPath) !== `${planSlug}.md`) {
    throw new EvidenceError(
      "plan",
      "plan descriptor filename does not match the plan slug",
    );
  }
  const source = readNoFollowText(resolve(planPath), "plan descriptor");
  const table = parseTable(source);
  const bodies = parseBodies(source);
  const expectedIds = Array.from({ length: 83 }, (_, index) =>
    parseTaskId(String(index + 1)),
  );
  const tasks = expectedIds.map((id): ParsedTask => {
    const body = bodies.get(id);
    const tableDependencies = table.get(id);
    if (body === undefined || tableDependencies === undefined) {
      throw new EvidenceError("plan", `missing task node: ${id}`);
    }
    return { ...body, tableDependencies };
  });
  if (table.size !== 83 || bodies.size !== 83) {
    throw new EvidenceError(
      "plan",
      "plan contains extra or duplicate task nodes",
    );
  }
  return { slug: planSlug, sha256: sha256Bytes(source), tasks };
};
