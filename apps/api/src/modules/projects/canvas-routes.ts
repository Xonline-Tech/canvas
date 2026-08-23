import {
  CanvasListQuerySchema,
  CanvasPathSchema,
  NameUpdateSchema,
  ProjectPathSchema,
  serializeCanvasListResponse,
  serializeCanvasResponse,
} from "@canvas/projects";
import type { FastifyInstance } from "fastify";
import {
  actorFor,
  execute,
  type ProjectRouteOptions,
  parsed,
} from "./route-support";

export const registerCanvasRoutes = async (
  app: FastifyInstance,
  options: ProjectRouteOptions,
): Promise<void> => {
  app.get("/api/projects/:projectId/canvases", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const path = parsed(ProjectPathSchema, request.params, reply);
    const query = parsed(CanvasListQuerySchema, request.query, reply);
    return actor === undefined || path === undefined || query === undefined
      ? reply
      : execute(
          reply,
          () => options.service.canvases.list(actor, path.projectId, query),
          200,
          serializeCanvasListResponse,
        );
  });
  app.post("/api/projects/:projectId/canvases", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const path = parsed(ProjectPathSchema, request.params, reply);
    const body = parsed(NameUpdateSchema, request.body, reply);
    return actor === undefined || path === undefined || body === undefined
      ? reply
      : execute(
          reply,
          () =>
            options.service.canvases.create(actor, path.projectId, body.name),
          201,
          serializeCanvasResponse,
        );
  });
  app.get(
    "/api/projects/:projectId/canvases/:canvasId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(CanvasPathSchema, request.params, reply);
      return actor === undefined || path === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.canvases.get(
                actor,
                path.projectId,
                path.canvasId,
              ),
            200,
            serializeCanvasResponse,
          );
    },
  );
  app.patch(
    "/api/projects/:projectId/canvases/:canvasId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(CanvasPathSchema, request.params, reply);
      const body = parsed(NameUpdateSchema, request.body, reply);
      return actor === undefined || path === undefined || body === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.canvases.rename(
                actor,
                path.projectId,
                path.canvasId,
                body.name,
              ),
            200,
            serializeCanvasResponse,
          );
    },
  );
  app.delete(
    "/api/projects/:projectId/canvases/:canvasId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(CanvasPathSchema, request.params, reply);
      return actor === undefined || path === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.canvases.remove(
                actor,
                path.projectId,
                path.canvasId,
              ),
            204,
          );
    },
  );
  for (const action of ["archive", "restore"] as const) {
    app.post(
      `/api/projects/:projectId/canvases/:canvasId/${action}`,
      async (request, reply) => {
        const actor = await actorFor(request, reply, options);
        const path = parsed(CanvasPathSchema, request.params, reply);
        return actor === undefined || path === undefined
          ? reply
          : execute(
              reply,
              () =>
                options.service.canvases[action](
                  actor,
                  path.projectId,
                  path.canvasId,
                ),
              200,
              serializeCanvasResponse,
            );
      },
    );
  }
};
