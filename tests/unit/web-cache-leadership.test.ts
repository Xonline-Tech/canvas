import { describe, expect, test } from "bun:test";
import {
  createCanvasLeader,
  type LeaderChannel,
  type LeaderChannelFactory,
} from "../../apps/web/src/cache/leadership";

type MessageHandler = (event: MessageEvent<unknown>) => void;

class FakeChannel implements LeaderChannel {
  static readonly channels = new Map<string, Set<FakeChannel>>();
  readonly listeners = new Set<MessageHandler>();

  constructor(readonly name: string) {
    const peers = FakeChannel.channels.get(name) ?? new Set<FakeChannel>();
    peers.add(this);
    FakeChannel.channels.set(name, peers);
  }

  postMessage(message: unknown): void {
    for (const peer of FakeChannel.channels.get(this.name) ?? []) {
      for (const listener of peer.listeners) {
        listener(new MessageEvent("message", { data: message }));
      }
    }
  }

  addEventListener(_type: "message", listener: MessageHandler): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: "message", listener: MessageHandler): void {
    this.listeners.delete(listener);
  }

  close(): void {
    FakeChannel.channels.get(this.name)?.delete(this);
  }
}

const channelFactory: LeaderChannelFactory = (name) => new FakeChannel(name);

const flush = async (): Promise<void> => {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

describe("canvas leader lease", () => {
  test("Given two tabs for one canvas, when both acquire, then exactly one owns the active connection", async () => {
    const first = createCanvasLeader({
      canvasId: "canvas-a",
      tabId: "tab-a",
      channelFactory,
      claimWindowMs: 5,
      heartbeatMs: 10,
    });
    const second = createCanvasLeader({
      canvasId: "canvas-a",
      tabId: "tab-b",
      channelFactory,
      claimWindowMs: 5,
      heartbeatMs: 10,
    });

    await Promise.all([first.acquire(), second.acquire()]);
    await flush();
    expect([first.isLeader(), second.isLeader()].filter(Boolean)).toHaveLength(
      1,
    );
    expect(first.connectionAllowed() || second.connectionAllowed()).toBe(true);
    expect(first.connectionAllowed() && second.connectionAllowed()).toBe(false);
    first.close();
    second.close();
  });

  test("Given a leader heartbeat that expires, when the follower takes over, then the old token is not reused", async () => {
    let now = 1_000;
    const clock = {
      now: () => now,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
    };
    const first = createCanvasLeader({
      canvasId: "canvas-b",
      tabId: "tab-a",
      channelFactory,
      clock,
      claimWindowMs: 0,
      heartbeatMs: 10,
      leaseMs: 20,
    });
    const second = createCanvasLeader({
      canvasId: "canvas-b",
      tabId: "tab-b",
      channelFactory,
      clock,
      claimWindowMs: 0,
      heartbeatMs: 10,
      leaseMs: 20,
    });

    await first.acquire();
    await second.acquire();
    const oldToken = first.leaseToken();
    first.close();
    now += 21;
    second.checkLease();
    await flush();

    expect(second.isLeader()).toBe(true);
    expect(second.leaseToken()).not.toBe(oldToken);
    expect(second.connectionAllowed()).toBe(true);
    second.close();
  });
});
