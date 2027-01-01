import { sql, type Expression } from "kysely";

export const manilaDate = (at: Date | Expression<Date>) => sql<string>`(${at}::timestamptz at time zone 'Asia/Manila')::date`;
