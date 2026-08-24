import { ProjectIdSchema, UploadIdSchema } from "@canvas/contracts";
import { type createStorageRegistry, StorageDomainError } from "@canvas/media";
import { ProjectDomainError } from "@canvas/projects";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { actorFor, type ProjectRouteOptions } from "../projects/route-support";

type StorageRegistry = ReturnType<typeof createStorageRegistry>;
type StorageRouteOptions = ProjectRouteOptions & {
  readonly registry: StorageRegistry;
};
const paramsSchema = z.object({
  projectId: ProjectIdSchema,
  objectId: UploadIdSchema.optional(),
});
const initiateSchema = z.object({
  expectedSha256: z.string().regex(/^[a-f0-9]{64}$/),
  expectedLength: z
    .number()
    .int()
    .nonnegative()
    .max(2 * 1024 ** 3),
  contentType: z.string(),
});
const partSchema = z.object({
  partNumber: z.number().int().min(1).max(10_000),
  checksumSha256: z.string().length(44),
});
const finalizeSchema = z.object({
  parts: z.array(
    z.object({
      partNumber: z.number().int(),
      etag: z.string(),
      checksumSha256: z.string(),
    }),
  ),
});

const storageError = async (
  reply: FastifyReply,
  operation: () => Promise<unknown>,
  success: 200 | 201 | 204,
): Promise<FastifyReply> => {
  try {
    const result = await operation();
    return success === 204
      ? reply.code(204).send()
      : reply.code(success).send(result);
  } catch (error) {
    if (error instanceof StorageDomainError)
      return reply
        .code(error.status)
        .send({ ok: false, error: { code: error.code } });
    if (error instanceof ProjectDomainError)
      return reply
        .code(error.code === "not_found" ? 404 : 403)
        .send({ ok: false, error: { code: "not_found" } });
    if (error instanceof z.ZodError)
      return reply.code(400).send({ ok: false, error: { code: "validation" } });
    throw error;
  }
};

export const registerStorageRoutes = async (
  app: FastifyInstance,
  options: StorageRouteOptions,
): Promise<void> => {
  app.post(
    "/api/projects/:projectId/storage/uploads",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      if (actor === undefined) return reply;
      const parsedParams = paramsSchema.safeParse(request.params);
      if (!parsedParams.success) return reply.code(400).send();
      const params = parsedParams.data;
      return storageError(
        reply,
        () =>
          options.registry.initiate(actor, {
            ...initiateSchema.parse(request.body),
            projectId: params.projectId,
          }),
        201,
      );
    },
  );
  app.post(
    "/api/projects/:projectId/storage/uploads/:objectId/parts",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      if (actor === undefined) return reply;
      const parsedParams = paramsSchema.safeParse(request.params);
      if (!parsedParams.success) return reply.code(400).send();
      const params = parsedParams.data;
      if (params.objectId === undefined) return reply.code(400).send();
      const objectId = params.objectId;
      return storageError(
        reply,
        () => {
          const body = partSchema.parse(request.body);
          return options.registry.presignPart(
            actor,
            params.projectId,
            objectId,
            body.partNumber,
            body.checksumSha256,
          );
        },
        200,
      );
    },
  );
  app.post(
    "/api/projects/:projectId/storage/uploads/:objectId/finalize",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      if (actor === undefined) return reply;
      const parsedParams = paramsSchema.safeParse(request.params);
      if (!parsedParams.success) return reply.code(400).send();
      const params = parsedParams.data;
      if (params.objectId === undefined) return reply.code(400).send();
      const objectId = params.objectId;
      return storageError(
        reply,
        () =>
          options.registry.finalize(
            actor,
            params.projectId,
            objectId,
            finalizeSchema.parse(request.body).parts,
          ),
        200,
      );
    },
  );
  app.delete(
    "/api/projects/:projectId/storage/uploads/:objectId",
    async (request, reply) => {
      const actor = await actorFor(request, reply, options);
      if (actor === undefined) return reply;
      const parsedParams = paramsSchema.safeParse(request.params);
      if (!parsedParams.success) return reply.code(400).send();
      const params = parsedParams.data;
      if (params.objectId === undefined) return reply.code(400).send();
      const objectId = params.objectId;
      return storageError(
        reply,
        () => options.registry.abort(actor, params.projectId, objectId),
        204,
      );
    },
  );
};
