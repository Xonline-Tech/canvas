import { z } from "zod";
import { JsonValueSchema } from "./json";

export const API_ERROR_CODES = [
  "validation",
  "authentication",
  "authorization",
  "not_found",
  "conflict",
  "rate_limit",
  "payload_too_large",
  "unavailable",
  "internal",
] as const;

const apiErrorFields = {
  message: z.string().min(1).max(512),
  details: JsonValueSchema.optional(),
  requestId: z.string().min(1).max(128).optional(),
} as const;

export const ApiErrorSchema = z
  .discriminatedUnion("code", [
    z.object({ code: z.literal("validation"), ...apiErrorFields }).strict(),
    z.object({ code: z.literal("authentication"), ...apiErrorFields }).strict(),
    z.object({ code: z.literal("authorization"), ...apiErrorFields }).strict(),
    z.object({ code: z.literal("not_found"), ...apiErrorFields }).strict(),
    z.object({ code: z.literal("conflict"), ...apiErrorFields }).strict(),
    z.object({ code: z.literal("rate_limit"), ...apiErrorFields }).strict(),
    z
      .object({ code: z.literal("payload_too_large"), ...apiErrorFields })
      .strict(),
    z.object({ code: z.literal("unavailable"), ...apiErrorFields }).strict(),
    z.object({ code: z.literal("internal"), ...apiErrorFields }).strict(),
  ])
  .meta({ discriminator: { propertyName: "code" } });
export type ApiError = z.infer<typeof ApiErrorSchema>;

export class UnreachableApiError extends Error {
  readonly name = "UnreachableApiError";
}

const assertNever = (value: never): never => {
  throw new UnreachableApiError(
    `unhandled API error variant: ${String(value)}`,
  );
};

export const apiErrorStatus = (error: ApiError): number => {
  switch (error.code) {
    case "validation":
      return 400;
    case "authentication":
      return 401;
    case "authorization":
      return 403;
    case "not_found":
      return 404;
    case "conflict":
      return 409;
    case "rate_limit":
      return 429;
    case "payload_too_large":
      return 413;
    case "unavailable":
      return 503;
    case "internal":
      return 500;
    default:
      return assertNever(error);
  }
};

export const ApiErrorEnvelopeSchema = z
  .object({ ok: z.literal(false), error: ApiErrorSchema })
  .strict();
export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

export const createApiSuccessEnvelopeSchema = <DataSchema extends z.ZodType>(
  dataSchema: DataSchema,
) => z.object({ ok: z.literal(true), data: dataSchema }).strict();
