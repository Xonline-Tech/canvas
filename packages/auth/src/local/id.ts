import { randomBytes } from "node:crypto";
import type { Clock } from "@canvas/contracts";

export type RandomBytes = (size: number) => Uint8Array;

export type UuidV7GeneratorOptions = {
  readonly clock: Clock;
  readonly random?: RandomBytes;
};

export type UuidV7Generator = () => string;

export const createUuidV7Generator = (
  options: UuidV7GeneratorOptions,
): UuidV7Generator => {
  const source = options.random ?? randomBytes;
  return (): string => {
    const timestamp = options.clock.now().getTime();
    if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
      throw new RangeError("UUIDv7 clock is outside the supported range");
    }
    const entropy = source(10);
    if (entropy.byteLength !== 10) {
      throw new RangeError("UUIDv7 entropy source returned the wrong length");
    }
    const bytes = new Uint8Array(16);
    const view = new DataView(bytes.buffer);
    const entropyView = new DataView(
      entropy.buffer,
      entropy.byteOffset,
      entropy.byteLength,
    );
    view.setUint16(0, Math.floor(timestamp / 0x1_0000_0000));
    view.setUint32(2, timestamp >>> 0);
    bytes.set(entropy, 6);
    bytes[6] = (entropyView.getUint8(0) & 0x0f) | 0x70;
    bytes[8] = (entropyView.getUint8(2) & 0x3f) | 0x80;
    const hex = Buffer.from(bytes).toString("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
};
