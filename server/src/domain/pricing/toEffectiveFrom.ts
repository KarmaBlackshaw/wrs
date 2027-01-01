import { sql } from "kysely";

export const toEffectiveFrom = (effectiveFrom: string | undefined, now: Date) =>
  effectiveFrom === undefined ? now : sql<Date>`date_trunc('milliseconds', ${effectiveFrom}::timestamptz)`;
