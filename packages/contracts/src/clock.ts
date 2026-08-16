export interface Clock {
  now(): Date;
}

export const systemClock: Clock = Object.freeze({
  now: (): Date => new Date(),
});

class FixedClock implements Clock {
  readonly #timestamp: number;

  constructor(source: Date) {
    this.#timestamp = source.getTime();
  }

  now(): Date {
    return new Date(this.#timestamp);
  }
}

export const createFixedClock = (source: Date): Clock => new FixedClock(source);
