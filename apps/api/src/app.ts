import type { LocalAuthService } from "@canvas/auth";
import Fastify, { type FastifyInstance } from "fastify";
import { registerAuthRoutes } from "./modules/auth/routes";

export type AuthApiOptions = {
  readonly auth: LocalAuthService;
  readonly baseUrl: string;
  readonly trustedOrigins: readonly string[];
};

export const createAuthApi = async (
  options: AuthApiOptions,
): Promise<FastifyInstance> => {
  const app = Fastify({ logger: false, trustProxy: false });
  await registerAuthRoutes(app, options);
  app.setErrorHandler((error, _request, reply) => {
    const status =
      error instanceof Error &&
      "statusCode" in error &&
      error.statusCode === 403
        ? 403
        : 500;
    reply.code(status).send({ code: "REQUEST_REJECTED" });
  });
  return app;
};
