export const evidenceErrorCodes = [
  "boundary",
  "plan",
  "dag",
  "git",
  "freshness",
  "receipt",
  "artifact",
] as const;

export type EvidenceErrorCode = (typeof evidenceErrorCodes)[number];

export class EvidenceError extends Error {
  readonly name = "EvidenceError";

  constructor(
    readonly code: EvidenceErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
