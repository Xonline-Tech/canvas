import type { LocalAuthService } from "@canvas/auth";
import { SecretValue } from "@canvas/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  type RequestPolicy,
  requestIsTrusted,
  sendAuthResponse,
  toAuthRequest,
} from "./request";

const setupInputSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    email: z.email().max(254),
    password: z.string().min(12).max(128),
    token: z.string().min(32).max(256),
  })
  .strict();

export type AuthRoutesOptions = {
  readonly auth: LocalAuthService;
  readonly baseUrl: string;
  readonly trustedOrigins: readonly string[];
};

const rejected = { code: "REQUEST_REJECTED" } as const;

export const registerAuthRoutes = async (
  app: FastifyInstance,
  options: AuthRoutesOptions,
): Promise<void> => {
  const policy: RequestPolicy = {
    baseUrl: options.baseUrl,
    trustedOrigins: new Set(options.trustedOrigins),
  };
  const guard = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply | undefined> => {
    if (!requestIsTrusted(request, policy)) {
      return reply.code(403).send(rejected);
    }
  };

  app.get("/api/setup/status", async (_request, reply) => {
    const status = await options.auth.setupStatus();
    return reply.send(status);
  });
  app.post("/api/setup", { preHandler: guard }, async (request, reply) => {
    const parsed = setupInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(rejected);
    const result = await options.auth.setup({
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
      token: SecretValue.from(parsed.data.token),
    });
    if (result.kind === "unavailable") {
      return reply.code(409).send(rejected);
    }
    return reply.code(201).send({ status: "created" });
  });

  const authRoute = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    await sendAuthResponse(
      await options.auth.handler(toAuthRequest(request, options.baseUrl)),
      reply,
    );
  };
  app.post("/api/auth/sign-in/email", { preHandler: guard }, authRoute);
  app.get("/api/auth/get-session", authRoute);
  app.post("/api/auth/sign-out", { preHandler: guard }, authRoute);
};
