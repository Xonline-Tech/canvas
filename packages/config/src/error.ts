import type { z } from "zod";

export const CONFIG_ISSUE_CODES = ["missing", "invalid"] as const;
export type ConfigIssueCode = (typeof CONFIG_ISSUE_CODES)[number];

export type ConfigIssue = {
  readonly path: readonly (string | number)[];
  readonly code: ConfigIssueCode;
};

export type ConfigError = {
  readonly kind: "invalid_config";
  readonly issues: readonly ConfigIssue[];
};

export type ConfigResult<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly error: ConfigError };

const issuePath = (
  path: readonly PropertyKey[],
): readonly (string | number)[] =>
  path.flatMap((segment) =>
    typeof segment === "string" || typeof segment === "number" ? [segment] : [],
  );

export const parseConfig = <Value>(
  schema: z.ZodType<Value>,
  input: Readonly<Record<string, string | undefined>>,
): ConfigResult<Value> => {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    error: {
      kind: "invalid_config",
      issues: result.error.issues.map((issue) => ({
        path: issuePath(issue.path),
        code: issue.code === "invalid_type" ? "missing" : "invalid",
      })),
    },
  };
};
