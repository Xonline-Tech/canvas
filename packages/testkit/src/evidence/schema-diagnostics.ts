import type { z } from "zod";
import { EvidenceError } from "./errors";

const browserIdentityDiagnostic = (
  error: z.ZodError,
  receiptPath: boolean,
): string | undefined => {
  for (const issue of error.issues) {
    const offset = receiptPath ? 1 : 0;
    if (receiptPath && issue.path[0] !== "browserEvidence") continue;
    const field = issue.path[offset];
    if (field === "image") return "Task 4 browser image identity is invalid";
    if (field === "user") return "Task 4 browser user identity is invalid";
    if (field === "browserVersion") {
      return "Task 4 browser version identity is invalid";
    }
  }
  return undefined;
};

export const browserSchemaError = (
  error: z.ZodError,
  receiptPath: boolean,
): EvidenceError =>
  new EvidenceError(
    "boundary",
    browserIdentityDiagnostic(error, receiptPath) ??
      "Task 4 browser evidence schema is invalid",
    { cause: error },
  );

export const receiptSchemaError = (error: z.ZodError): EvidenceError =>
  new EvidenceError(
    "boundary",
    browserIdentityDiagnostic(error, true) ?? "receipt schema rejected input",
    { cause: error },
  );

export const domSchemaError = (error: z.ZodError): EvidenceError =>
  new EvidenceError("boundary", "Task 4 DOM evidence schema is invalid", {
    cause: error,
  });
