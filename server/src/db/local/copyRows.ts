import { CompiledQuery, sql, type Kysely } from "kysely";
import type { TDatabase } from "../createDb.ts";
import { DISPOSABLE_MARKER } from "./disposableMarker.ts";
import { dumpRows } from "./dumpRows.ts";
import { isDisposable, MARK_QUERY, type TMarkRow } from "./isDisposable.ts";
import { toSourceQuery } from "./toSourceQuery.ts";

const MAX_KEY_DEPTH = 61;

const listTables = async (db: Kysely<TDatabase>) => {
  const { rows } = await sql<{ name: string }>`
    with recursive levels(oid, level) as (
      select oid, 0 from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace
      union
      select c.conrelid, l.level + 1
      from pg_constraint c
      join levels l on c.confrelid = l.oid
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace and c.conrelid <> c.confrelid and l.level < ${sql.lit(MAX_KEY_DEPTH)}
    )
    select c.relname as name
    from levels
    join pg_class c using (oid)
    group by c.relname
    order by max(level), c.relname
  `.execute(db);

  return rows.map(({ name }) => name);
};

// A sequence's position, not the highest stored number, so the next number matches on both sides.
const copySequences = async ({ from, to }: { from: Kysely<TDatabase>; to: Kysely<TDatabase> }) => {
  const { rows } = await sql<{ name: string; position: string }>`
    select sequencename as name, last_value::text as position
    from pg_sequences
    where schemaname = 'public' and last_value is not null
  `.execute(from);

  for (const { name, position } of rows) {
    await sql`select setval(format('public.%I', ${name}::text)::regclass, ${position}::bigint)`.execute(to);
  }
};

export const copyRows = async ({ from, to }: { from: Kysely<TDatabase>; to: Kysely<TDatabase> }) => {
  await to.transaction().execute(async (trx) => {
    const { rows: marks } = await trx.executeQuery<TMarkRow>(CompiledQuery.raw(MARK_QUERY, [null]));
    const isTargetDisposable = marks.some(isDisposable);

    if (!isTargetDisposable) {
      throw new Error(`Refused: the target database is not marked "${DISPOSABLE_MARKER}".`);
    }

    const tables = await listTables(trx);
    const targets = tables.map((table) => ({ table, target: sql.table(`public.${table}`) }));
    await sql`truncate ${sql.join(targets.map(({ target }) => target))} restart identity`.execute(trx);

    for (const { table, target } of targets) {
      const rows = await dumpRows({ db: from, query: toSourceQuery(table) });
      await sql`insert into ${target} overriding system value select * from json_populate_recordset(null::${target}, ${rows})`.execute(trx);
    }

    await copySequences({ from, to: trx });
  });
};
