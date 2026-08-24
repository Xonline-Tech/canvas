import { expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { sha256Bytes } from "../../packages/testkit/src/evidence/hash";
import { resolvePlanRevision } from "../../packages/testkit/src/evidence/plan-revision";

const withRevisionFixture = (
  run: (root: string, digest: string, source: string) => void,
): void => {
  const root = mkdtempSync(join(tmpdir(), "canvas-plan-revision-"));
  const source = "historical plan bytes\n";
  const digest = sha256Bytes(source);
  mkdirSync(resolve(root, ".omo/plans"), { recursive: true });
  mkdirSync(resolve(root, "planning/plan-revisions"), { recursive: true });
  writeFileSync(resolve(root, ".omo/plans/canvas.md"), "current plan bytes\n");
  try {
    run(root, digest, source);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
};

test("historical plan SHA resolves through its exact regular archive", () => {
  withRevisionFixture((root, digest, source) => {
    // Given
    writeFileSync(
      resolve(root, `planning/plan-revisions/${digest}.md`),
      source,
    );

    // When
    const revision = resolvePlanRevision(root, "canvas", digest);

    // Then
    expect(revision.path).toBe(`planning/plan-revisions/${digest}.md`);
    expect(revision.sha256).toBe(digest);
  });
});

test("current plan SHA resolves without an archive", () => {
  withRevisionFixture((root) => {
    // Given
    const current = "current plan bytes\n";
    const digest = sha256Bytes(current);

    // When
    const revision = resolvePlanRevision(root, "canvas", digest);

    // Then
    expect(revision.path).toBe(".omo/plans/canvas.md");
  });
});

test("changed current plan resolves its exact previous archive", () => {
  withRevisionFixture((root, digest, source) => {
    writeFileSync(
      resolve(root, `planning/plan-revisions/${digest}.md`),
      source,
    );

    const revision = resolvePlanRevision(root, "canvas", digest);

    expect(revision.sha256).toBe(digest);
    expect(revision.path).toBe(`planning/plan-revisions/${digest}.md`);
  });
});

test("plan revision resolver rejects missing, mismatched, and symlink archives", () => {
  withRevisionFixture((root, digest, source) => {
    // Given / When / Then
    expect(() => resolvePlanRevision(root, "canvas", digest)).toThrow(
      "plan revision is missing",
    );
    writeFileSync(
      resolve(root, `planning/plan-revisions/${digest}.md`),
      `${source}tampered\n`,
    );
    expect(() => resolvePlanRevision(root, "canvas", digest)).toThrow(
      "plan revision SHA does not match its name",
    );
    rmSync(resolve(root, `planning/plan-revisions/${digest}.md`));
    symlinkSync(
      resolve(root, ".omo/plans/canvas.md"),
      resolve(root, `planning/plan-revisions/${digest}.md`),
    );
    expect(() => resolvePlanRevision(root, "canvas", digest)).toThrow(
      "symbolic link",
    );
  });
});

test("plan revision resolver rejects invalid plan IDs and SHA names", () => {
  withRevisionFixture((root, digest) => {
    // Given / When / Then
    expect(() => resolvePlanRevision(root, "../canvas", digest)).toThrow(
      "invalid plan id",
    );
    expect(() => resolvePlanRevision(root, "canvas", "../revision")).toThrow(
      "invalid plan SHA-256",
    );
  });
});
