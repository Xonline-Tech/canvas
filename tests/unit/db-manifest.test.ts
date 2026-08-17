import { expect, test } from "bun:test";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  loadMigrationPlan,
  MigrationPlanError,
} from "../../packages/db/src/migration-manifest";

const source = resolve(import.meta.dir, "../../packages/db/drizzle");

const rejectDrift = (mutate: (folder: string) => void): void => {
  const sandbox = mkdtempSync(join(tmpdir(), "canvas-manifest-drift-"));
  const folder = resolve(sandbox, "drizzle");
  cpSync(source, folder, { recursive: true });
  try {
    mutate(folder);
    expect(() => loadMigrationPlan(folder)).toThrow(MigrationPlanError);
  } finally {
    rmSync(sandbox, { force: true, recursive: true });
  }
};

test("migration manifest byte drift is rejected", () => {
  rejectDrift((folder) => {
    const path = resolve(folder, "manifest.json");
    writeFileSync(path, `${readFileSync(path, "utf8")}\n`);
  });
});

test("migration journal missing entry is rejected", () => {
  rejectDrift((folder) => {
    const path = resolve(folder, "meta/_journal.json");
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace(
        /"entries": \[[\s\S]*\]/,
        '"entries": []',
      ),
    );
  });
});

test("migration journal order drift is rejected", () => {
  rejectDrift((folder) => {
    const path = resolve(folder, "meta/_journal.json");
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace('"idx": 0', '"idx": 1'),
    );
  });
});

test("migration SQL hash drift is rejected", () => {
  rejectDrift((folder) => {
    const path = resolve(folder, "0000_schema_version.sql");
    writeFileSync(path, `${readFileSync(path, "utf8")}\nselect 1;\n`);
  });
});

test("extra migration SQL file is rejected", () => {
  rejectDrift((folder) => {
    writeFileSync(resolve(folder, "0001_extra.sql"), "select 1;\n");
  });
});

test("migration snapshot hash drift is rejected", () => {
  rejectDrift((folder) => {
    const path = resolve(folder, "meta/0000_snapshot.json");
    writeFileSync(path, `${readFileSync(path, "utf8")}\n`);
  });
});
