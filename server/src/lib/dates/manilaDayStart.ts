import { sql, type Expression } from "kysely";

export const manilaDayStart = (date: string | Expression<string>) => sql<Date>`(${date}::date::timestamp at time zone 'Asia/Manila')`;
