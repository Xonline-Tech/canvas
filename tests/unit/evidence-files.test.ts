import { expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileProof } from "../../packages/testkit/src/evidence/files";

const withRoot = (run: (root: string) => void): void => {
  const root = mkdtempSync(join(tmpdir(), "canvas-proof-"));
  try {
    run(root);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
};

test("file proof rejects non-relative and empty descriptor paths", () => {
  // Given
  withRoot((root) => {
    writeFileSync(join(root, "valid.txt"), "valid\n");
    writeFileSync(join(root, "empty.txt"), "");

    // When / Then
    for (const path of ["", "/etc/passwd", "../outside", "valid\0.txt"]) {
      expect(() => fileProof(root, path)).toThrow(
        "invalid relative proof path",
      );
    }
    expect(() => fileProof(root, "empty.txt")).toThrow(
      "artifact is missing or empty",
    );
  });
});

test("file proof rejects final and intermediate symbolic links", () => {
  // Given
  withRoot((root) => {
    mkdirSync(join(root, "real"));
    writeFileSync(join(root, "real", "proof.txt"), "proof\n");
    symlinkSync(join(root, "real", "proof.txt"), join(root, "final-link"));
    symlinkSync(join(root, "real"), join(root, "directory-link"));

    // When / Then
    expect(() => fileProof(root, "final-link")).toThrow(
      "symbolic link in proof path",
    );
    expect(() => fileProof(root, "directory-link/proof.txt")).toThrow(
      "symbolic link in proof path",
    );
  });
});
