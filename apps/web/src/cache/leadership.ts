export interface LeaderChannel {
  postMessage(message: unknown): void;
  addEventListener(
    type: "message",
    listener: (event: MessageEvent<unknown>) => void,
  ): void;
  removeEventListener(
    type: "message",
    listener: (event: MessageEvent<unknown>) => void,
  ): void;
  close(): void;
}

export type LeaderChannelFactory = (name: string) => LeaderChannel;

type LeaderMessage =
  | {
      readonly kind: "claim";
      readonly canvasId: string;
      readonly tabId: string;
      readonly token: string;
    }
  | {
      readonly kind: "heartbeat";
      readonly canvasId: string;
      readonly tabId: string;
      readonly token: string;
      readonly expiresAt: number;
    }
  | {
      readonly kind: "release";
      readonly canvasId: string;
      readonly tabId: string;
      readonly token: string;
    };

type LeaderClock = {
  readonly now: () => number;
  readonly setTimeout: typeof setTimeout;
  readonly clearTimeout: typeof clearTimeout;
  readonly setInterval: typeof setInterval;
  readonly clearInterval: typeof clearInterval;
};

type CanvasLeaderOptions = {
  readonly canvasId: string;
  readonly tabId?: string;
  readonly leaseMs?: number;
  readonly heartbeatMs?: number;
  readonly claimWindowMs?: number;
  readonly channelFactory?: LeaderChannelFactory;
  readonly clock?: LeaderClock;
};

type LeaderState = {
  readonly tabId: string;
  readonly token: string;
  readonly expiresAt: number;
};

const defaultChannelFactory: LeaderChannelFactory = (name) =>
  new BroadcastChannel(name);
const defaultClock: LeaderClock = {
  now: () => Date.now(),
  setTimeout: (handler, timeout) => globalThis.setTimeout(handler, timeout),
  clearTimeout: (timer) => globalThis.clearTimeout(timer),
  setInterval: (handler, timeout) => globalThis.setInterval(handler, timeout),
  clearInterval: (timer) => globalThis.clearInterval(timer),
};

type MessageCandidate = {
  readonly kind?: unknown;
  readonly canvasId?: unknown;
  readonly tabId?: unknown;
  readonly token?: unknown;
  readonly expiresAt?: unknown;
};

const isMessageCandidate = (value: unknown): value is MessageCandidate =>
  typeof value === "object" && value !== null;

const isMessage = (value: unknown): value is LeaderMessage => {
  if (!isMessageCandidate(value)) return false;
  if (
    typeof value.canvasId !== "string" ||
    typeof value.tabId !== "string" ||
    typeof value.token !== "string"
  )
    return false;
  if (value.kind === "claim" || value.kind === "release") return true;
  return value.kind === "heartbeat" && typeof value.expiresAt === "number";
};

export const createCanvasLeader = (
  options: CanvasLeaderOptions,
): CanvasLeader => new CanvasLeader(options);

export class CanvasLeader {
  private readonly tabId: string;
  private readonly channel: LeaderChannel;
  private readonly clock: LeaderClock;
  private readonly leaseMs: number;
  private readonly heartbeatMs: number;
  private readonly claimWindowMs: number;
  private readonly claims = new Map<string, string>();
  private current: LeaderState | undefined;
  private candidateToken: string | undefined;
  private closed = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  private monitorTimer: ReturnType<typeof setInterval> | undefined;
  private readonly handleMessage = (event: MessageEvent<unknown>): void => {
    if (!isMessage(event.data) || event.data.canvasId !== this.canvasId) return;
    const message = event.data;
    if (message.kind === "claim") {
      this.claims.set(message.tabId, message.token);
      if (this.isLeader()) this.broadcastHeartbeat();
      return;
    }
    if (message.kind === "release") {
      if (this.current?.token === message.token) this.current = undefined;
      return;
    }
    if (
      this.current === undefined ||
      message.expiresAt >= this.current.expiresAt ||
      message.tabId < this.current.tabId
    ) {
      this.current = {
        tabId: message.tabId,
        token: message.token,
        expiresAt: message.expiresAt,
      };
    }
  };

  constructor(options: CanvasLeaderOptions) {
    this.canvasId = options.canvasId;
    this.tabId = options.tabId ?? crypto.randomUUID();
    this.leaseMs = options.leaseMs ?? 4_000;
    this.heartbeatMs = options.heartbeatMs ?? 1_000;
    this.claimWindowMs =
      options.claimWindowMs ?? Math.min(50, this.heartbeatMs);
    this.clock = options.clock ?? defaultClock;
    this.channel = (options.channelFactory ?? defaultChannelFactory)(
      `canvas-leader:${this.canvasId}`,
    );
    this.channel.addEventListener("message", this.handleMessage);
    this.monitorTimer = this.clock.setInterval(
      () => this.checkLease(),
      this.heartbeatMs,
    );
  }

  private readonly canvasId: string;

  async acquire(): Promise<void> {
    if (this.closed) return;
    if (this.isLeader()) {
      this.broadcastHeartbeat();
      return;
    }
    const token = crypto.randomUUID();
    this.candidateToken = token;
    this.claims.clear();
    this.claims.set(this.tabId, token);
    this.channel.postMessage({
      kind: "claim",
      canvasId: this.canvasId,
      tabId: this.tabId,
      token,
    } satisfies LeaderMessage);
    await new Promise<void>((resolve) =>
      this.clock.setTimeout(resolve, this.claimWindowMs),
    );
    if (this.closed || this.candidateToken !== token) return;
    const winner = [...this.claims.keys()].sort()[0];
    if (
      winner === this.tabId &&
      (this.current === undefined || this.current.expiresAt <= this.clock.now())
    ) {
      this.current = {
        tabId: this.tabId,
        token,
        expiresAt: this.clock.now() + this.leaseMs,
      };
      this.startHeartbeat();
      this.broadcastHeartbeat();
    }
    this.candidateToken = undefined;
  }

  checkLease(): void {
    if (this.closed || this.isLeader()) return;
    if (
      this.current === undefined ||
      this.current.expiresAt <= this.clock.now()
    )
      void this.acquire();
  }

  isLeader(): boolean {
    return (
      this.current?.tabId === this.tabId &&
      this.current.expiresAt > this.clock.now()
    );
  }

  connectionAllowed(): boolean {
    return this.isLeader();
  }

  leaseToken(): string | undefined {
    return this.isLeader() ? this.current?.token : undefined;
  }

  close(): void {
    if (this.closed) return;
    if (this.isLeader() && this.current !== undefined) {
      this.channel.postMessage({
        kind: "release",
        canvasId: this.canvasId,
        tabId: this.tabId,
        token: this.current.token,
      } satisfies LeaderMessage);
    }
    this.closed = true;
    if (this.heartbeatTimer !== undefined)
      this.clock.clearInterval(this.heartbeatTimer);
    if (this.monitorTimer !== undefined)
      this.clock.clearInterval(this.monitorTimer);
    this.channel.removeEventListener("message", this.handleMessage);
    this.channel.close();
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer !== undefined) return;
    this.heartbeatTimer = this.clock.setInterval(
      () => this.broadcastHeartbeat(),
      this.heartbeatMs,
    );
  }

  private broadcastHeartbeat(): void {
    if (!this.isLeader() || this.current === undefined) return;
    this.current = {
      ...this.current,
      expiresAt: this.clock.now() + this.leaseMs,
    };
    this.channel.postMessage({
      kind: "heartbeat",
      canvasId: this.canvasId,
      tabId: this.tabId,
      token: this.current.token,
      expiresAt: this.current.expiresAt,
    } satisfies LeaderMessage);
  }
}
