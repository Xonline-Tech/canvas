import { expect, test } from "bun:test";
import postgres from "postgres";
import { createDatabase, withTransaction } from "../../packages/db/src/index";
import { startPostgresFixture } from "../../packages/testkit/src/postgres";

class TransactionProbeError extends Error {
  readonly name = "TransactionProbeError";
}

test("database close leaves zero client backends", async () => {
  // Given
  const fixture = await startPostgresFixture();
  try {
    const client = createDatabase({
      databaseUrl: fixture.databaseUrl,
      maxConnections: 2,
    });
    await client.sql`select pg_backend_pid()`;
    const observerUrl = new URL(fixture.databaseUrl.reveal());
    observerUrl.pathname = "/postgres";
    const observer = postgres(observerUrl.toString(), { max: 1 });
    try {
      const before = await observer<{ readonly count: string }[]>`
        select count(*)::text as count
        from pg_stat_activity
        where datname = ${fixture.database}
      `;
      expect(before).toEqual([{ count: "1" }]);

      // When
      await client.close();
      const after = await observer<{ readonly count: string }[]>`
        select count(*)::text as count
        from pg_stat_activity
        where datname = ${fixture.database}
      `;

      // Then
      expect(after).toEqual([{ count: "0" }]);
    } finally {
      await observer.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
  }
});

test("transaction helper rolls back insert after typed callback failure", async () => {
  // Given
  const fixture = await startPostgresFixture();
  try {
    const client = createDatabase({ databaseUrl: fixture.databaseUrl });
    try {
      await client.sql`
        create table transaction_probe (id integer primary key)
      `;

      // When
      await expect(
        withTransaction(client.sql, async (transaction) => {
          await transaction`insert into transaction_probe (id) values (1)`;
          throw new TransactionProbeError("rollback probe");
        }),
      ).rejects.toBeInstanceOf(TransactionProbeError);
      const rows = await client.sql<{ readonly count: string }[]>`
        select count(*)::text as count from transaction_probe
      `;

      // Then
      expect(rows).toEqual([{ count: "0" }]);
    } finally {
      await client.close();
    }
  } finally {
    await fixture.stop();
  }
});
