import type { Clock } from "@canvas/contracts";
import type { Sql } from "postgres";
import { createCanvasOperations } from "./canvases";
import { createMemberOperations } from "./members";
import { createProjectOperations } from "./projects";
import { createPromptReadOperations } from "./prompt-reads";
import { createPromptWriteOperations } from "./prompt-writes";

export { requireAccess } from "./access";
export * from "./prompt-types";
export * from "./types";

export type ProjectServiceOptions = {
  readonly sql: Sql;
  readonly clock: Clock;
  readonly generateId: () => string;
};
export const createProjectService = (options: ProjectServiceOptions) =>
  Object.freeze({
    projects: createProjectOperations(
      options.sql,
      () => options.clock.now().toISOString(),
      options.generateId,
    ),
    members: createMemberOperations(options.sql, () =>
      options.clock.now().toISOString(),
    ),
    canvases: createCanvasOperations(
      options.sql,
      () => options.clock.now().toISOString(),
      options.generateId,
    ),
    prompts: Object.freeze({
      ...createPromptReadOperations(options.sql),
      ...createPromptWriteOperations(
        options.sql,
        () => options.clock.now().toISOString(),
        options.generateId,
      ),
    }),
  });
export type ProjectService = ReturnType<typeof createProjectService>;
