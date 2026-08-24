import { z } from "zod";

export const taskIdSchema = z.number().int().min(1).max(83).brand("TaskId");
export type TaskId = z.infer<typeof taskIdSchema>;

export const dagNodeSchema = z.object({
  id: taskIdSchema,
  phase: z.number().int().min(1).max(14),
  status: z.enum(["pending", "passed", "blocked"]),
  dependsOn: z.array(taskIdSchema),
  blocks: z.array(taskIdSchema),
});

export const executionDagSchema = z.object({
  schemaVersion: z.literal(1),
  plan: z.literal("ai-infinite-canvas-platform"),
  planSha256: z.string().regex(/^[a-f0-9]{64}$/),
  rules: z.tuple([
    z.literal("all-except-1-74-depend-on-74"),
    z.literal("vendor-reference-except-55-depend-on-55"),
  ]),
  nodes: z.array(dagNodeSchema).length(83),
});
export type ExecutionDag = z.infer<typeof executionDagSchema>;

export const taskStatusSchema = z.enum([
  "pending",
  "ready",
  "running",
  "passed",
  "blocked",
]);
export const executionStateSchema = z.object({
  plan: z.literal("ai-infinite-canvas-platform"),
  tasks: z
    .array(z.object({ id: taskIdSchema, status: taskStatusSchema }))
    .length(83),
  dispatch: z.array(taskIdSchema),
});
export type ExecutionState = z.infer<typeof executionStateSchema>;

export type ParsedTask = {
  readonly id: TaskId;
  readonly phase: number;
  readonly status: "pending" | "passed" | "blocked";
  readonly tableDependencies: readonly TaskId[];
  readonly bodyDependencies: readonly TaskId[];
  readonly referencesVendor: boolean;
};

export type ParsedPlan = {
  readonly slug: "ai-infinite-canvas-platform";
  readonly sha256: string;
  readonly tasks: readonly ParsedTask[];
};
