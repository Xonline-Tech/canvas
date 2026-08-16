export class ThirdPartyError extends Error {
  readonly name: string = "ThirdPartyError";
}

export class ThirdPartySignalError extends ThirdPartyError {
  readonly name = "ThirdPartySignalError";

  constructor(
    readonly signal: "SIGINT" | "SIGTERM",
    readonly exitCode: 130 | 143,
  ) {
    super(`third-party verification interrupted by ${signal}`);
  }
}

export class GitProcessError extends ThirdPartyError {
  readonly name = "GitProcessError";

  constructor(
    message: string,
    readonly transient: boolean,
  ) {
    super(message);
  }
}
