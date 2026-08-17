import { type SQLWrapper, sql } from "drizzle-orm";
import { timestamp, varchar } from "drizzle-orm/pg-core";

export const uuidV7Column = <Identity extends string>(name: string) =>
  varchar(name, { length: 36 }).$type<Identity>();

export const uuidV7Check = (column: SQLWrapper) =>
  sql`${column}::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring(${column}::text from 15 for 1) = '7'
    and substring(${column}::text from 20 for 1) ~ '^[89ab]$'`;

export const timestamptzColumn = (name: string) =>
  timestamp(name, { mode: "date", withTimezone: true });
