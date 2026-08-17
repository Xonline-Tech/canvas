import type { Sql, TransactionSql } from "postgres";

export type TransactionOperation<Result> = (
  transaction: TransactionSql,
) => Promise<Result>;

export const withTransaction = <Result>(
  sql: Sql,
  operation: TransactionOperation<Result>,
) => sql.begin(operation);
