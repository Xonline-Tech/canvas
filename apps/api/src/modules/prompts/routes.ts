import {
  PromptCreateSchema,
  PromptListQuerySchema,
  PromptPathSchema,
  PromptProjectPathSchema,
  PromptUpdateSchema,
  serializePrompt,
  serializePromptList,
} from "@canvas/contracts";
import type { FastifyInstance } from "fastify";
import {
  actorFor,
  execute,
  type ProjectRouteOptions,
  parsed,
} from "../projects/route-support";
import { registerPromptVersionRoutes } from "./version-routes";

export const registerPromptRoutes = async (
  app: FastifyInstance,
  options: ProjectRouteOptions,
): Promise<void> => {
  app.get("/api/projects/:projectId/prompts", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const path = parsed(PromptProjectPathSchema, request.params, reply);
    const query = parsed(PromptListQuerySchema, request.query, reply);
    return actor === undefined || path === undefined || query === undefined
      ? reply
      : execute(
          reply,
          () => options.service.prompts.list(actor, path.projectId, query),
          200,
          serializePromptList,
        );
  });
  app.post("/api/projects/:projectId/prompts", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const path = parsed(PromptProjectPathSchema, request.params, reply);
    const body = parsed(PromptCreateSchema, request.body, reply);
    return actor === undefined || path === undefined || body === undefined
      ? reply
      : execute(
          reply,
          () => options.service.prompts.create(actor, path.projectId, body),
          201,
          serializePrompt,
        );
  });
  app.get(
    "/api/projects/:projectId/prompts/:promptId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(PromptPathSchema, request.params, reply);
      return actor === undefined || path === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.prompts.get(actor, path.projectId, path.promptId),
            200,
            serializePrompt,
          );
    },
  );
  app.patch(
    "/api/projects/:projectId/prompts/:promptId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(PromptPathSchema, request.params, reply);
      const body = parsed(PromptUpdateSchema, request.body, reply);
      return actor === undefined || path === undefined || body === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.prompts.update(
                actor,
                path.projectId,
                path.promptId,
                body,
              ),
            200,
            serializePrompt,
          );
    },
  );
  app.delete(
    "/api/projects/:projectId/prompts/:promptId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(PromptPathSchema, request.params, reply);
      return actor === undefined || path === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.prompts.hide(
                actor,
                path.projectId,
                path.promptId,
              ),
            204,
          );
    },
  );
  app.post(
    "/api/projects/:projectId/prompts/:promptId/restore",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(PromptPathSchema, request.params, reply);
      return actor === undefined || path === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.prompts.restore(
                actor,
                path.projectId,
                path.promptId,
              ),
            200,
            serializePrompt,
          );
    },
  );
  await registerPromptVersionRoutes(app, options);
};
