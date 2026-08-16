import { z } from "zod";
import { type ConfigResult, parseConfig } from "./error";

const environmentSchema = z.enum(["development", "test", "production"]);
const httpOriginSchema = z.url().refine((value) => {
  const url = new URL(value);
  return ["http:", "https:"].includes(url.protocol) && url.origin === value;
});
const collabOriginSchema = z.url().refine((value) => {
  const url = new URL(value);
  return ["ws:", "wss:"].includes(url.protocol) && url.origin === value;
});

const localHosts: readonly string[] = ["localhost", "127.0.0.1", "::1"];
const isSafePublicOrigin = (
  value: string,
  environment: z.infer<typeof environmentSchema>,
  secureProtocol: "https:" | "wss:",
): boolean => {
  const url = new URL(value);
  return (
    url.protocol === secureProtocol ||
    (environment === "development" && localHosts.includes(url.hostname))
  );
};

export const WebConfigInputSchema = z
  .object({
    APP_ENV: environmentSchema,
    APP_ORIGIN: httpOriginSchema,
    API_ORIGIN: httpOriginSchema,
    COLLAB_ORIGIN: collabOriginSchema,
  })
  .superRefine((input, context) => {
    const checks = [
      ["APP_ORIGIN", input.APP_ORIGIN, "https:"],
      ["API_ORIGIN", input.API_ORIGIN, "https:"],
      ["COLLAB_ORIGIN", input.COLLAB_ORIGIN, "wss:"],
    ] as const;
    for (const [path, value, protocol] of checks) {
      if (!isSafePublicOrigin(value, input.APP_ENV, protocol)) {
        context.addIssue({
          code: "custom",
          path: [path],
          message: "unsafe public origin",
        });
      }
    }
  })
  .transform((input) =>
    Object.freeze({
      kind: "web" as const,
      environment: input.APP_ENV,
      appOrigin: input.APP_ORIGIN,
      apiOrigin: input.API_ORIGIN,
      collabOrigin: input.COLLAB_ORIGIN,
    }),
  );

export type WebConfig = Readonly<z.infer<typeof WebConfigInputSchema>>;

export const parseWebConfig = (
  input: Readonly<Record<string, string | undefined>>,
): ConfigResult<WebConfig> => parseConfig(WebConfigInputSchema, input);
