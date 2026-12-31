import { sql, type Expression } from "kysely";

export const matchesSearch = (search: string | undefined, columns: readonly Expression<string | null>[]) => {
  if (!search) {
    return sql<boolean>`true`;
  }

  const matches = columns.map((column) => sql`strpos(unaccent(lower(${column})), unaccent(lower(${search}::text))) > 0`);

  return sql<boolean>`(${sql.join(matches, sql` or `)})`;
};
