import { createHash, timingSafeEqual } from "node:crypto";
import type { Clock, SecretValue } from "@canvas/contracts";
import { hashPassword } from "better-auth/crypto";
import type { Sql } from "postgres";
import type { UuidV7Generator } from "./id";

const SETUP_LOCK_ID = 74106834;

export type SetupInput = {
  readonly name: string;
  readonly email: string;
  readonly password: string;
  readonly token: SecretValue;
};

export type SetupResult =
  | { readonly kind: "created" }
  | { readonly kind: "unavailable" };

export type SetupStatus = { readonly available: boolean };

export type PasswordHasher = (password: string) => Promise<string>;

export type SetupServiceOptions = {
  readonly sql: Sql;
  readonly token: SecretValue;
  readonly expiresAt: Date;
  readonly clock: Clock;
  readonly generateId: UuidV7Generator;
  readonly passwordHasher?: PasswordHasher;
};

type SetupRow = {
  readonly tokenDigest: string;
  readonly expiresAt: string;
  readonly consumedAt: string | null;
  readonly state: string;
};

const digest = (token: SecretValue): string =>
  createHash("sha256").update(token.reveal()).digest("hex");

const equalDigest = (left: string, right: string): boolean => {
  const leftBytes = Buffer.from(left, "hex");
  const rightBytes = Buffer.from(right, "hex");
  return (
    leftBytes.byteLength === rightBytes.byteLength &&
    timingSafeEqual(leftBytes, rightBytes)
  );
};

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export const createSetupService = async (
  options: SetupServiceOptions,
): Promise<{
  readonly setup: (input: SetupInput) => Promise<SetupResult>;
  readonly status: () => Promise<SetupStatus>;
}> => {
  const configuredDigest = digest(options.token);
  const passwordHasher = options.passwordHasher ?? hashPassword;
  await options.sql.begin(async (transaction) => {
    await transaction`select pg_advisory_xact_lock(${SETUP_LOCK_ID})`;
    const users = await transaction<{ readonly count: string }[]>`
      select count(*)::text as count from "user"
    `;
    const hasUsers = users[0]?.count !== "0";
    await transaction`
      insert into auth_setup_state
        (id, token_digest, expires_at, consumed_at, state, created_at)
      values
        (1, ${configuredDigest}, ${options.expiresAt.toISOString()},
         ${hasUsers ? options.clock.now().toISOString() : null},
         ${hasUsers ? "disabled" : "pending"},
         ${options.clock.now().toISOString()})
      on conflict (id) do nothing
    `;
  });

  return Object.freeze({
    status: async (): Promise<SetupStatus> => {
      const rows = await options.sql<SetupRow[]>`
        select token_digest as "tokenDigest", expires_at as "expiresAt",
               consumed_at as "consumedAt", state
        from auth_setup_state where id = 1
      `;
      const state = rows[0];
      return Object.freeze({
        available:
          state?.state === "pending" &&
          state.consumedAt === null &&
          Date.parse(state.expiresAt) > options.clock.now().getTime(),
      });
    },
    setup: async (input: SetupInput): Promise<SetupResult> => {
      if (input.password.length < 12 || input.password.length > 128) {
        return { kind: "unavailable" };
      }
      const suppliedDigest = digest(input.token);
      return options.sql.begin(async (transaction): Promise<SetupResult> => {
        await transaction`select pg_advisory_xact_lock(${SETUP_LOCK_ID})`;
        const states = await transaction<SetupRow[]>`
          select token_digest as "tokenDigest", expires_at as "expiresAt",
                 consumed_at as "consumedAt", state
          from auth_setup_state where id = 1 for update
        `;
        const users = await transaction<{ readonly count: string }[]>`
          select count(*)::text as count from "user"
        `;
        const state = states[0];
        const available =
          state?.state === "pending" &&
          state.consumedAt === null &&
          Date.parse(state.expiresAt) > options.clock.now().getTime() &&
          users[0]?.count === "0" &&
          equalDigest(state.tokenDigest, suppliedDigest);
        if (!available) return { kind: "unavailable" };
        const passwordHash = await passwordHasher(input.password);
        const userId = options.generateId();
        const accountId = options.generateId();
        const email = normalizeEmail(input.email);
        await transaction`
          insert into "user"
            (id, name, email, email_verified, role, disabled, session_version,
             created_at, updated_at)
          values
            (${userId}, ${input.name.trim()}, ${email}, true, 'Admin', false, 1,
             ${options.clock.now().toISOString()},
             ${options.clock.now().toISOString()})
        `;
        await transaction`
          insert into account
            (id, account_id, provider_id, user_id, password, created_at, updated_at)
          values
            (${accountId}, ${userId}, 'credential', ${userId}, ${passwordHash},
             ${options.clock.now().toISOString()},
             ${options.clock.now().toISOString()})
        `;
        await transaction`
          update auth_setup_state
          set state = 'consumed',
              consumed_at = ${options.clock.now().toISOString()}
          where id = 1
        `;
        return { kind: "created" };
      });
    },
  });
};
