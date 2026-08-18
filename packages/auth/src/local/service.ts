import type { Clock, SecretValue } from "@canvas/contracts";
import {
  authAccount,
  authSession,
  authUser,
  authVerification,
  type Database,
} from "@canvas/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import postgres, { type Sql } from "postgres";
import { z } from "zod";
import { createUuidV7Generator, type RandomBytes } from "./id";
import {
  createSetupService,
  type PasswordHasher,
  type SetupInput,
  type SetupResult,
  type SetupStatus,
} from "./setup";

const SESSION_EXPIRES_IN = 60 * 60 * 12;
const SESSION_UPDATE_AGE = 60 * 15;
const SESSION_FRESH_AGE = 60 * 10;

const userOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(["Admin", "Member"]),
  disabled: z.boolean(),
  sessionVersion: z.number().int().positive(),
});
const signInOutputSchema = z.object({ user: userOutputSchema });
const sessionOutputSchema = z.object({
  session: z.object({
    id: z.string(),
    expiresAt: z.coerce.date(),
    userSessionVersion: z.number().int().positive(),
  }),
  user: userOutputSchema,
});

const isSessionFenceError = (error: unknown): boolean =>
  error instanceof postgres.PostgresError &&
  error.code === "23514" &&
  error.constraint_name === "session_user_state_fence";

export type LocalAuthOptions = {
  readonly database: Database;
  readonly sql: Sql;
  readonly baseUrl: string;
  readonly trustedOrigins: readonly string[];
  readonly sessionSecret: SecretValue;
  readonly setupToken: SecretValue;
  readonly setupExpiresAt: Date;
  readonly clock: Clock;
  readonly random?: RandomBytes;
  readonly passwordHasher?: PasswordHasher;
};

export type LocalAuthService = {
  readonly handler: (request: Request) => Promise<Response>;
  readonly setup: (input: SetupInput) => Promise<SetupResult>;
  readonly setupStatus: () => Promise<SetupStatus>;
  readonly revokeSession: (sessionId: string) => Promise<void>;
  readonly disableUser: (userId: string) => Promise<void>;
};

const jsonResponse = (
  body: unknown,
  status: number,
  headers: Headers,
): Response => {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("content-type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), {
    status,
    headers: responseHeaders,
  });
};

export const createLocalAuthService = async (
  options: LocalAuthOptions,
): Promise<LocalAuthService> => {
  const generateId = createUuidV7Generator({
    clock: options.clock,
    ...(options.random === undefined ? {} : { random: options.random }),
  });
  const auth = betterAuth({
    appName: "Canvas",
    baseURL: options.baseUrl,
    secret: options.sessionSecret.reveal(),
    database: drizzleAdapter(options.database, {
      provider: "pg",
      schema: {
        user: authUser,
        session: authSession,
        account: authAccount,
        verification: authVerification,
      },
      transaction: true,
    }),
    trustedOrigins: [...options.trustedOrigins],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    user: {
      additionalFields: {
        role: { type: "string", required: true, input: false },
        disabled: { type: "boolean", required: true, input: false },
        sessionVersion: { type: "number", required: true, input: false },
      },
    },
    session: {
      expiresIn: SESSION_EXPIRES_IN,
      updateAge: SESSION_UPDATE_AGE,
      freshAge: SESSION_FRESH_AGE,
      cookieCache: { enabled: false },
      additionalFields: {
        userSessionVersion: { type: "number", required: true, input: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const users = await options.sql<
              { readonly disabled: boolean; readonly sessionVersion: number }[]
            >`
              select disabled, session_version as "sessionVersion"
              from "user" where id = ${session.userId}
            `;
            const user = users[0];
            if (user === undefined || user.disabled) return false;
            return {
              data: { ...session, userSessionVersion: user.sessionVersion },
            };
          },
        },
      },
    },
    advanced: {
      useSecureCookies: true,
      disableCSRFCheck: false,
      disableOriginCheck: false,
      database: { generateId: () => generateId() },
      cookies: {
        session_token: {
          name: "canvas.session",
          attributes: {
            path: "/",
            httpOnly: true,
            secure: true,
            sameSite: "lax",
          },
        },
      },
    },
    logger: { disabled: true },
  });
  const setup = await createSetupService({
    sql: options.sql,
    token: options.setupToken,
    expiresAt: options.setupExpiresAt,
    clock: options.clock,
    generateId,
    ...(options.passwordHasher === undefined
      ? {}
      : { passwordHasher: options.passwordHasher }),
  });

  const revokeSession = async (sessionId: string): Promise<void> => {
    await options.sql`delete from session where id = ${sessionId}`;
  };

  return Object.freeze({
    setup: setup.setup,
    setupStatus: setup.status,
    revokeSession,
    disableUser: async (userId: string): Promise<void> => {
      await options.sql.begin(async (transaction) => {
        await transaction`
          select id from "user" where id = ${userId} for update
        `;
        await transaction`
          update "user"
          set disabled = true, session_version = session_version + 1,
              updated_at = ${options.clock.now().toISOString()}
          where id = ${userId}
        `;
        await transaction`delete from session where user_id = ${userId}`;
      });
    },
    handler: async (request: Request): Promise<Response> => {
      const path = new URL(request.url).pathname;
      let response: Response;
      try {
        response = await auth.handler(request);
      } catch (error) {
        if (path.endsWith("/sign-in/email") && isSessionFenceError(error)) {
          return jsonResponse(
            { code: "AUTHENTICATION_FAILED" },
            401,
            new Headers(),
          );
        }
        throw error;
      }
      if (path.endsWith("/sign-in/email")) {
        const parsed = signInOutputSchema.safeParse(
          await response.clone().json(),
        );
        if (!response.ok || !parsed.success || parsed.data.user.disabled) {
          return jsonResponse(
            { code: "AUTHENTICATION_FAILED" },
            401,
            response.headers,
          );
        }
        return jsonResponse(
          {
            user: {
              id: parsed.data.user.id,
              name: parsed.data.user.name,
              email: parsed.data.user.email,
              role: parsed.data.user.role,
            },
          },
          200,
          response.headers,
        );
      }
      if (!response.ok) return response;
      if (path.endsWith("/get-session")) {
        const parsed = sessionOutputSchema.safeParse(
          await response.clone().json(),
        );
        if (
          !parsed.success ||
          parsed.data.user.disabled ||
          parsed.data.session.userSessionVersion !==
            parsed.data.user.sessionVersion
        ) {
          if (parsed.success) await revokeSession(parsed.data.session.id);
          return jsonResponse(
            { code: "AUTHENTICATION_FAILED" },
            401,
            response.headers,
          );
        }
        return jsonResponse(
          {
            session: {
              id: parsed.data.session.id,
              expiresAt: parsed.data.session.expiresAt.toISOString(),
            },
            user: {
              id: parsed.data.user.id,
              name: parsed.data.user.name,
              email: parsed.data.user.email,
              role: parsed.data.user.role,
            },
          },
          200,
          response.headers,
        );
      }
      return response;
    },
  });
};
