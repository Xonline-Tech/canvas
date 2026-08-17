export type StartupFailureKind = "ryuk" | "postgres_wait" | "unclassified";

export class PostgresFixtureStartupError extends Error {
  readonly name = "PostgresFixtureStartupError";

  constructor(
    readonly kind: StartupFailureKind,
    options: ErrorOptions,
  ) {
    super(`PostgreSQL fixture startup failed (${kind})`, options);
  }
}

const errorMessages = (error: unknown): string => {
  const messages: string[] = [];
  let current = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    messages.push(current.message);
    current = current.cause;
  }
  return messages.join("\n");
};

export const classifyStartupFailure = (error: unknown): StartupFailureKind => {
  const message = errorMessages(error);
  if (
    /Failed to connect to Reaper|Expected Reaper to map exposed port 8080|testcontainers-ryuk|message .*Started.* not received/i.test(
      message,
    )
  ) {
    return "ryuk";
  }
  if (
    /message .*database system is ready to accept connections.* not received/i.test(
      message,
    )
  ) {
    return "postgres_wait";
  }
  return "unclassified";
};
