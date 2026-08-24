import {
  PromptPathSchema,
  PromptVersionCreateSchema,
  PromptVersionListQuerySchema,
  PromptVersionPathSchema,
  serializePromptVersion,
  serializePromptVersionList,
} from "@canvas/contracts";
import type { FastifyInstance } from "fastify";
import {
  actorFor,
  execute,
  type ProjectRouteOptions,
  parsed,
} from "../projects/route-support";
import { registerPromptReferenceRoutes } from "./reference-routes";

export const registerPromptVersionRoutes = async (
  app: FastifyInstance,
  options: ProjectRouteOptions,
): Promise<void> => {
  app.get(
    "/api/projects/:projectId/prompts/:promptId/versions",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(PromptPathSchema, request.params, reply);
      const query = parsed(PromptVersionListQuerySchema, request.query, reply);
      return actor === undefined || path === undefined || query === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.prompts.listVersions(
                actor,
                path.projectId,
                path.promptId,
                query,
              ),
            200,
            serializePromptVersionList,
          );
    },
  );
  app.post(
    "/api/projects/:projectId/prompts/:promptId/versions",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(PromptPathSchema, request.params, reply);
      const body = parsed(PromptVersionCreateSchema, request.body, reply);
      return actor === undefined || path === undefined || body === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.prompts.createVersion(
                actor,
                path.projectId,
                path.promptId,
                body,
              ),
            201,
            serializePromptVersion,
          );
    },
  );
  app.get(
    "/api/projects/:projectId/prompts/:promptId/versions/:versionId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(PromptVersionPathSchema, request.params, reply);
      return actor === undefined || path === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.prompts.getVersion(
                actor,
                path.projectId,
                path.promptId,
                path.versionId,
              ),
            200,
            serializePromptVersion,
          );
    },
  );
  await registerPromptReferenceRoutes(app, options);
};
