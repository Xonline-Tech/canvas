import {
  PromptPathSchema,
  PromptReferenceCreateSchema,
  PromptReferencePathSchema,
  serializePromptReference,
} from "@canvas/contracts";
import type { FastifyInstance } from "fastify";
import {
  actorFor,
  execute,
  type ProjectRouteOptions,
  parsed,
} from "../projects/route-support";

export const registerPromptReferenceRoutes = async (
  app: FastifyInstance,
  options: ProjectRouteOptions,
): Promise<void> => {
  app.post(
    "/api/projects/:projectId/prompts/:promptId/references",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(PromptPathSchema, request.params, reply);
      const body = parsed(PromptReferenceCreateSchema, request.body, reply);
      return actor === undefined || path === undefined || body === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.prompts.createReference(
                actor,
                path.projectId,
                path.promptId,
                body,
              ),
            201,
            serializePromptReference,
          );
    },
  );
  app.get(
    "/api/projects/:projectId/prompts/:promptId/references/:referenceId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(PromptReferencePathSchema, request.params, reply);
      return actor === undefined || path === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.prompts.getReference(
                actor,
                path.projectId,
                path.promptId,
                path.referenceId,
              ),
            200,
            serializePromptReference,
          );
    },
  );
};
