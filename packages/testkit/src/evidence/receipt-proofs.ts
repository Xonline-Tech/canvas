import type { FileProof } from "./files";
import type { PreReceipt } from "./receipt-types";

export type TaskReceiptProof = {
  readonly root: "attempt" | "source";
  readonly proof: FileProof;
};

export const taskReceiptProofs = (
  pre: PreReceipt,
): readonly TaskReceiptProof[] => [
  ...((pre.task === 3 ||
    pre.task === 4 ||
    pre.task === 6 ||
    pre.task === 55 ||
    pre.task === 78) &&
  pre.failingFirstCommand !== undefined
    ? [{ root: "attempt", proof: pre.failingFirstCommand.log } as const]
    : []),
  ...(pre.task === 4 && pre.browserEvidence !== undefined
    ? [
        { root: "source", proof: pre.browserEvidence.screenshot } as const,
        ...pre.browserEvidence.viewportScreenshots.map((proof) => ({
          root: "source" as const,
          proof,
        })),
        { root: "source", proof: pre.browserEvidence.dom } as const,
      ]
    : []),
  ...(pre.task === 6 && pre.composeEvidence !== undefined
    ? [
        {
          root: "attempt",
          proof: pre.composeEvidence.cleanupArtifact,
        } as const,
      ]
    : []),
];
