import type { LocalAuthService } from "@canvas/auth";
import { GlobalRoleSchema, OrgIdSchema, UserIdSchema } from "@canvas/contracts";
import type { createStorageRegistry } from "@canvas/media";
import type { ProjectService } from "@canvas/projects";
import Fastify, { type FastifyInstance } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import { registerAuthRoutes } from "./modules/auth/routes";
import { registerProjectRoutes } from "./modules/projects/routes";
import { registerPromptRoutes } from "./modules/prompts/routes";
import { registerStorageRoutes } from "./modules/storage/routes";

export type ProjectsApiOptions = {
  readonly auth: LocalAuthService;
  readonly service: ProjectService;
  readonly sql: Sql;
  readonly orgId: string;
  readonly baseUrl: string;
  readonly trustedOrigins: readonly string[];
  readonly storageRegistry?: ReturnType<typeof createStorageRegistry>;
};

const sessionSchema = z
  .object({
    session: z.object({ id: z.string(), expiresAt: z.string() }).strict(),
    user: z
      .object({
        id: UserIdSchema,
        name: z.string(),
        email: z.string(),
        role: GlobalRoleSchema,
      })
      .strict(),
  })
  .strict();

export const createProjectsApi = async (
  options: ProjectsApiOptions,
): Promise<FastifyInstance> => {
  const app = Fastify({ logger: false, trustProxy: false });
  await registerAuthRoutes(app, options);
  await registerProjectRoutes(app, {
    service: options.service,
    baseUrl: options.baseUrl,
    trustedOrigins: options.trustedOrigins,
    authenticate: async (request) => {
      const headers = new Headers();
      const cookie = request.headers.cookie;
      if (cookie !== undefined) headers.set("cookie", cookie);
      const response = await options.auth.handler(
        new Request(new URL("/api/auth/get-session", options.baseUrl), {
          headers,
        }),
      );
      if (!response.ok) return undefined;
      const session = sessionSchema.safeParse(await response.json());
      if (!session.success) return undefined;
      const rows = await options.sql<
        readonly {
          readonly disabled: boolean;
          readonly sessionVersion: number;
        }[]
      >`select disabled, session_version as "sessionVersion" from "user" where id = ${session.data.user.id}`;
      const user = rows[0];
      if (user === undefined || user.disabled) return undefined;
      return {
        userId: session.data.user.id,
        orgId: OrgIdSchema.parse(options.orgId),
        globalRole: session.data.user.role,
        sessionVersion: user.sessionVersion,
      };
    },
  });
  await registerPromptRoutes(app, {
    service: options.service,
    baseUrl: options.baseUrl,
    trustedOrigins: options.trustedOrigins,
    authenticate: async (request) => {
      const headers = new Headers();
      const cookie = request.headers.cookie;
      if (cookie !== undefined) headers.set("cookie", cookie);
      const response = await options.auth.handler(
        new Request(new URL("/api/auth/get-session", options.baseUrl), {
          headers,
        }),
      );
      if (!response.ok) return undefined;
      const session = sessionSchema.safeParse(await response.json());
      if (!session.success) return undefined;
      const rows = await options.sql<
        readonly {
          readonly disabled: boolean;
          readonly sessionVersion: number;
        }[]
      >`select disabled, session_version as "sessionVersion" from "user" where id = ${session.data.user.id}`;
      const user = rows[0];
      if (user === undefined || user.disabled) return undefined;
      return {
        userId: session.data.user.id,
        orgId: OrgIdSchema.parse(options.orgId),
        globalRole: session.data.user.role,
        sessionVersion: user.sessionVersion,
      };
    },
  });
  if (options.storageRegistry !== undefined)
    await registerStorageRoutes(app, {
      registry: options.storageRegistry,
      service: options.service,
      baseUrl: options.baseUrl,
      trustedOrigins: options.trustedOrigins,
      authenticate: async (request) => {
        const cookie = request.headers.cookie;
        if (cookie === undefined) return undefined;
        const headers = new Headers({ cookie });
        const response = await options.auth.handler(
          new Request(new URL("/api/auth/get-session", options.baseUrl), {
            headers,
          }),
        );
        if (!response.ok) return undefined;
        const session = sessionSchema.safeParse(await response.json());
        if (!session.success) return undefined;
        const rows = await options.sql<
          readonly {
            readonly disabled: boolean;
            readonly sessionVersion: number;
          }[]
        >`select disabled, session_version as "sessionVersion" from "user" where id = ${session.data.user.id}`;
        const user = rows[0];
        if (user === undefined || user.disabled) return undefined;
        return {
          userId: session.data.user.id,
          orgId: OrgIdSchema.parse(options.orgId),
          globalRole: session.data.user.role,
          sessionVersion: user.sessionVersion,
        };
      },
    });
  return app;
};
