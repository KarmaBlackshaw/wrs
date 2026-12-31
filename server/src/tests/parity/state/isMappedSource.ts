import { MAPPED_TABLES } from "./readMappedRows.ts";

export const isMappedSource = (table: string) => MAPPED_TABLES.some(({ query }) => query.includes(table));
