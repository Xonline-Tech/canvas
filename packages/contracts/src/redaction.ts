import { inspect } from "node:util";

export const REDACTION_MARKER = "[REDACTED]" as const;

export class SecretValue {
  readonly #value: string;

  private constructor(value: string) {
    this.#value = value;
    Object.freeze(this);
  }

  static from(value: string): SecretValue {
    return new SecretValue(value);
  }

  reveal(): string {
    return this.#value;
  }

  toString(): typeof REDACTION_MARKER {
    return REDACTION_MARKER;
  }

  toJSON(): typeof REDACTION_MARKER {
    return REDACTION_MARKER;
  }

  [Symbol.toPrimitive](): typeof REDACTION_MARKER {
    return REDACTION_MARKER;
  }

  [inspect.custom](): typeof REDACTION_MARKER {
    return REDACTION_MARKER;
  }
}
