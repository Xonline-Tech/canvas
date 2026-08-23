import {
  MemberAddSchema,
  MemberChangeSchema,
  MemberListQuerySchema,
  MemberPathSchema,
  NameUpdateSchema,
  ProjectCreateSchema,
  ProjectListQuerySchema,
  ProjectPathSchema,
  serializeMemberListResponse,
  serializeMemberResponse,
  serializeProjectCreateResponse,
  serializeProjectListResponse,
  serializeProjectResponse,
  TransitionVersionSchema,
} from "@canvas/projects";
import type { FastifyInstance } from "fastify";
import { registerCanvasRoutes } from "./canvas-routes";
import {
  actorFor,
  execute,
  type ProjectRouteOptions,
  parsed,
} from "./route-support";

export const registerProjectRoutes = async (
  app: FastifyInstance,
  options: ProjectRouteOptions,
): Promise<void> => {
  app.get("/api/projects", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const query = parsed(ProjectListQuerySchema, request.query, reply);
    return actor === undefined || query === undefined
      ? reply
      : execute(
          reply,
          () => options.service.projects.list(actor, query),
          200,
          serializeProjectListResponse,
        );
  });
  app.post("/api/projects", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const body = parsed(ProjectCreateSchema, request.body, reply);
    return actor === undefined || body === undefined
      ? reply
      : execute(
          reply,
          () => options.service.projects.create(actor, body),
          201,
          serializeProjectCreateResponse,
        );
  });
  app.get("/api/projects/:projectId", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const path = parsed(ProjectPathSchema, request.params, reply);
    return actor === undefined || path === undefined
      ? reply
      : execute(
          reply,
          () => options.service.projects.get(actor, path.projectId),
          200,
          serializeProjectResponse,
        );
  });
  app.patch("/api/projects/:projectId", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const path = parsed(ProjectPathSchema, request.params, reply);
    const body = parsed(NameUpdateSchema, request.body, reply);
    return actor === undefined || path === undefined || body === undefined
      ? reply
      : execute(
          reply,
          () =>
            options.service.projects.rename(actor, path.projectId, body.name),
          200,
          serializeProjectResponse,
        );
  });
  app.delete("/api/projects/:projectId", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const path = parsed(ProjectPathSchema, request.params, reply);
    return actor === undefined || path === undefined
      ? reply
      : execute(
          reply,
          () => options.service.projects.remove(actor, path.projectId),
          204,
        );
  });
  for (const action of ["archive", "restore"] as const) {
    app.post(`/api/projects/:projectId/${action}`, async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(ProjectPathSchema, request.params, reply);
      return actor === undefined || path === undefined
        ? reply
        : execute(
            reply,
            () => options.service.projects[action](actor, path.projectId),
            200,
            serializeProjectResponse,
          );
    });
  }
  app.get("/api/projects/:projectId/members", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const path = parsed(ProjectPathSchema, request.params, reply);
    const query = parsed(MemberListQuerySchema, request.query, reply);
    return actor === undefined || path === undefined || query === undefined
      ? reply
      : execute(
          reply,
          () => options.service.members.list(actor, path.projectId, query),
          200,
          serializeMemberListResponse,
        );
  });
  app.post("/api/projects/:projectId/members", async (request, reply) => {
    const actor = await actorFor(request, reply, options);
    const path = parsed(ProjectPathSchema, request.params, reply);
    const body = parsed(MemberAddSchema, request.body, reply);
    return actor === undefined || path === undefined || body === undefined
      ? reply
      : execute(
          reply,
          () =>
            options.service.members.add(
              actor,
              path.projectId,
              body.userId,
              body.role,
              body.expectedAclVersion,
            ),
          201,
          serializeMemberResponse,
        );
  });
  app.patch(
    "/api/projects/:projectId/members/:userId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(MemberPathSchema, request.params, reply);
      const body = parsed(MemberChangeSchema, request.body, reply);
      return actor === undefined || path === undefined || body === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.members.change(
                actor,
                path.projectId,
                path.userId,
                body.role,
                body.expectedAclVersion,
              ),
            200,
            serializeMemberResponse,
          );
    },
  );
  app.delete(
    "/api/projects/:projectId/members/:userId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      const path = parsed(MemberPathSchema, request.params, reply);
      const body = parsed(TransitionVersionSchema, request.body, reply);
      return actor === undefined || path === undefined || body === undefined
        ? reply
        : execute(
            reply,
            () =>
              options.service.members.remove(
                actor,
                path.projectId,
                path.userId,
                body.expectedAclVersion,
              ),
            200,
            serializeMemberResponse,
          );
    },
  );
  await registerCanvasRoutes(app, options);
};
