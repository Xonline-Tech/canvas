import type { Clock } from "@canvas/contracts";
import { systemClock } from "@canvas/contracts";
import type { AuditDraft, OutboxCommand } from "./envelope";

export type AuditTransactionFailure =
  | "business"
  | "audit"
  | "outbox"
  | "commit";
export class AuditTransactionError extends Error {
  constructor(readonly stage: AuditTransactionFailure) {
    super(`audit transaction failed at ${stage}`);
    this.name = "AuditTransactionError";
  }
}

type Snapshot<State> = Readonly<{
  readonly business: State;
  readonly audits: readonly AuditDraft[];
  readonly outbox: readonly OutboxCommand[];
}>;

const clone = <Value>(value: Value): Value => {
  if (typeof structuredClone === "function") return structuredClone(value);
  return value;
};

export class InMemoryAuditTransaction<State extends object> {
  #business: State;
  #audits: AuditDraft[] = [];
  #outbox: OutboxCommand[] = [];
  #failure: AuditTransactionFailure | undefined;
  #versions = new Map<string, number>();

  constructor(initial: State, clock: Clock = systemClock) {
    this.#business = clone(initial);
    void clock;
  }

  injectFailure(stage: AuditTransactionFailure): void {
    this.#failure = stage;
  }

  run(
    command: OutboxCommand,
    event: AuditDraft,
    mutation: (state: State) => State,
  ): void {
    if (
      this.#outbox.some((item) => item.commandId === command.commandId) ||
      this.#audits.some((item) => item.eventId === command.eventId)
    )
      return;
    const currentVersion = this.#versions.get(command.aggregateId) ?? 0;
    if (command.aggregateVersion !== currentVersion + 1)
      throw new AuditTransactionError("business");
    const business = clone(this.#business);
    const audits = [...this.#audits];
    const outbox = [...this.#outbox];
    if (this.#failure === "business") this.fail("business");
    const nextBusiness = mutation(business);
    if (this.#failure === "audit") this.fail("audit");
    audits.push(event);
    if (this.#failure === "outbox") this.fail("outbox");
    outbox.push(command);
    if (this.#failure === "commit") this.fail("commit");
    this.#business = nextBusiness;
    this.#audits = audits;
    this.#outbox = outbox;
    this.#versions.set(command.aggregateId, command.aggregateVersion);
    this.#failure = undefined;
  }

  snapshot(): Snapshot<State> {
    return clone({
      business: this.#business,
      audits: this.#audits,
      outbox: this.#outbox,
    });
  }

  private fail(stage: AuditTransactionFailure): never {
    this.#failure = undefined;
    throw new AuditTransactionError(stage);
  }
}
