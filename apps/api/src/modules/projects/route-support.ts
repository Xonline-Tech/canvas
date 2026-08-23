import { PUBLIC_AUTHORIZATION_DENIAL } from "@canvas/authorization";
import {
  type ProjectActor,
  ProjectActorSchema,
  ProjectDomainError,
  type ProjectService,
} from "@canvas/projects";
import type { FastifyReply, FastifyRequest } from "fastify";
import postgres from "postgres";
import type { z } from "zod";
import { type RequestPolicy, requestIsTrusted } from "../auth/request";

export type ProjectRouteOptions = {
  readonly service: ProjectService;
  readonly authenticate: (
    request: FastifyRequest,
  ) => Promise<ProjectActor | undefined>;
  readonly baseUrl: string;
  readonly trustedOrigins: readonly string[];
};

const authenticationError = Object.freeze({
  ok: false,
  error: Object.freeze({
    code: "authentication",
    message: "Authentication required",
  }),
});
const validationError = Object.freeze({
  ok: false,
  error: Object.freeze({ code: "validation", message: "Request rejected" }),
});
const notFoundError = Object.freeze({
  ok: false,
  error: Object.freeze({ code: "not_found", message: "Not found" }),
});
const conflictError = Object.freeze({
  ok: false,
  error: Object.freeze({
    code: "conflict",
    message: "Request conflicts with current state",
  }),
});
const internalError = Object.freeze({
  ok: false,
  error: Object.freeze({ code: "internal", message: "Internal server error" }),
});

export const actorFor = async (
  request: FastifyRequest,
  reply: FastifyReply,
  options: ProjectRouteOptions,
): Promise<ProjectActor | undefined> => {
  const policy: RequestPolicy = {
    baseUrl: options.baseUrl,
    trustedOrigins: new Set(options.trustedOrigins),
  };
  if (!requestIsTrusted(request, policy)) {
    await reply.code(403).send(PUBLIC_AUTHORIZATION_DENIAL);
    return undefined;
  }
  const actor = ProjectActorSchema.safeParse(
    await options.authenticate(request),
  );
  if (!actor.success) {
    await reply.code(401).send(authenticationError);
    return undefined;
  }
  return actor.data;
};

export const parsed = <Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  reply: FastifyReply,
): z.output<Schema> | undefined => {
  const result = schema.safeParse(input);
  if (!result.success) {
    void reply.code(400).send(validationError);
    return undefined;
  }
  return result.data;
};

export const execute = async (
  reply: FastifyReply,
  operation: () => Promise<unknown>,
  success = 200,
  responseSerializer?: (input: unknown) => unknown,
): Promise<FastifyReply> => {
  try {
    const result = await operation();
    return success === 204
      ? reply.code(204).send()
      : reply
          .code(success)
          .send(
            responseSerializer === undefined
              ? result
              : responseSerializer(result),
          );
  } catch (error) {
    if (error instanceof ProjectDomainError) {
      switch (error.code) {
        case "denied":
          return reply.code(error.status).send(PUBLIC_AUTHORIZATION_DENIAL);
        case "not_found":
          return reply.code(error.status).send(notFoundError);
        case "conflict":
          return reply.code(error.status).send(conflictError);
        case "invalid":
          return reply.code(error.status).send(validationError);
      }
    }
    if (error instanceof postgres.PostgresError)
      return reply.code(500).send(internalError);
    throw error;
  }
};
