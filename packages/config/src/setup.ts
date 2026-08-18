import { readFileSync, statSync } from "node:fs";
import { type Clock, SecretValue, systemClock } from "@canvas/contracts";
import { z } from "zod";

const setupTokenFileSchema = z
  .string()
  .min(1)
  .max(4096)
  .transform((value) => value.trim())
  .pipe(z.string().min(32).max(256));

export const SetupTokenConfigSchema = z.object({
  SETUP_TOKEN_FILE: z.string().min(1).max(4096),
  SETUP_TOKEN_EXPIRES_AT: z.iso.datetime({ offset: true }),
});

export type SetupTokenConfig = Readonly<{
  readonly token: SecretValue;
  readonly expiresAt: Date;
}>;

export const loadSetupTokenConfig = (
  input: Readonly<Record<string, string | undefined>>,
  clock: Clock = systemClock,
): SetupTokenConfig => {
  const parsed = SetupTokenConfigSchema.parse(input);
  const file = statSync(parsed.SETUP_TOKEN_FILE);
  if (!file.isFile()) throw new TypeError("setup token path is not a file");
  const token = setupTokenFileSchema.parse(
    readFileSync(parsed.SETUP_TOKEN_FILE, "utf8"),
  );
  const expiresAt = new Date(parsed.SETUP_TOKEN_EXPIRES_AT);
  if (expiresAt.getTime() <= clock.now().getTime()) {
    throw new RangeError("setup token has expired");
  }
  return Object.freeze({ token: SecretValue.from(token), expiresAt });
};
