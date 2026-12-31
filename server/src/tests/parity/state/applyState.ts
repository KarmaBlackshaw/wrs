import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { TAppliedState, TRowChange, TState } from "../types.ts";
import { isMappedSource } from "./isMappedSource.ts";
import { refreshMappedTables } from "./refreshMappedTables.ts";

type TSides = { oracle: Kysely<TDatabase>; node: Kysely<TDatabase> };
type TSideChanges = { oracle: TRowChange[]; node: TRowChange[] };

const CLOCK_GAP_SECONDS = 0.002;

const isPublic = ({ table }: TRowChange) => table.startsWith("public.");

const swap = (changes: TRowChange[]) => changes.map(({ table, before, after }) => ({ table, before: after, after: before }));

const readNetChanges = async (db: Kysely<TDatabase>, since = 0) => {
  const { changes } = await db.selectNoFrom(sql<TRowChange[]>`parity.net_changes(${since})`.as("changes")).executeTakeFirstOrThrow();

  return changes;
};

const assertCount = ({ action, table, rows, count = 0n }: { action: string; table: string; rows: string[]; count?: bigint }) => {
  if (Number(count) !== rows.length) {
    throw new Error(`Cannot apply the state to ${table}: ${action} ${count} of ${rows.length} rows.`);
  }
};

const applyChanges = async ({ db, changes }: { db: Kysely<TDatabase>; changes: TRowChange[] }) => {
  const tables = [...Map.groupBy(changes, ({ table }) => table)].map(([table, rows]) => ({
    table,
    target: sql.table(table),
    removed: rows.flatMap(({ before }) => before ?? []),
    added: rows.flatMap(({ after }) => after ?? []),
  }));

  await sql`set local session_replication_role = replica`.execute(db);

  for (const { table, target, removed } of tables) {
    const { numAffectedRows } = await sql`delete from ${target} t where t::text = any(${removed}::text[])`.execute(db);
    assertCount({ action: "deleted", table, rows: removed, count: numAffectedRows });
  }

  for (const { table, target, added } of tables) {
    const { numAffectedRows } = await sql`
      insert into ${target} overriding system value select (o::${target}).* from unnest(${added}::text[]) o
    `.execute(db);

    assertCount({ action: "inserted", table, rows: added, count: numAffectedRows });
  }
};

const runSetup = async ({ db, setup }: { db: Kysely<TDatabase>; setup: readonly string[] }) => {
  const { mark } = await db.selectNoFrom(sql<number>`parity.mark()`.as("mark")).executeTakeFirstOrThrow();

  for (const statement of setup) {
    await sql.raw(statement).execute(db);
  }

  const changes = await readNetChanges(db, mark);

  return changes;
};

const assertSameSetup = ({ oracle, node }: TSideChanges) => {
  const oracleTexts = oracle.filter(isPublic).map((change) => JSON.stringify(change));
  const nodeTexts = node.filter(isPublic).map((change) => JSON.stringify(change));
  const index = Array.from({ length: Math.max(oracleTexts.length, nodeTexts.length) }).findIndex((_, i) => oracleTexts[i] !== nodeTexts[i]);

  if (index !== -1) {
    throw new Error(`The setup changed the two sides differently: oracle ${oracleTexts[index]}, node ${nodeTexts[index]}.`);
  }
};

const runOnBothSides = async <T>({ oracle, node, hasClockGap, run }: TSides & { hasClockGap: boolean; run: (sides: TSides) => Promise<T> }) => {
  const result = await oracle.transaction().execute(async (oracleTrx) => {
    if (hasClockGap) {
      // Keeps now() apart on the two sides, so a setup that uses it cannot give the same milliseconds by chance.
      await sql`select pg_sleep(${CLOCK_GAP_SECONDS})`.execute(oracleTrx);
    }

    const nodeResult = await node.transaction().execute((nodeTrx) => run({ oracle: oracleTrx, node: nodeTrx }));

    return nodeResult;
  });

  return result;
};

const finish = async ({ sides, changes }: { sides: TSides; changes: TRowChange[] }) => {
  const isMappedTouched = changes.some(({ table }) => isMappedSource(table));
  const notes = isMappedTouched ? await refreshMappedTables(sides) : [];
  await sql`select parity.clear()`.execute(sides.oracle);
  await sql`select parity.clear()`.execute(sides.node);

  return notes;
};

export const applyState = async ({ oracle, node, state, setup = [] }: TSides & { state: TState; setup?: readonly string[] }): Promise<TAppliedState> => {
  const { changes, notes, undoChanges } = await runOnBothSides({
    oracle,
    node,
    hasClockGap: true,
    run: async (sides) => {
      await applyChanges({ db: sides.oracle, changes: state.changes });
      await applyChanges({ db: sides.node, changes: state.changes.filter(isPublic) });
      const oracleSetup = await runSetup({ db: sides.oracle, setup });
      const nodeSetup = await runSetup({ db: sides.node, setup });
      assertSameSetup({ oracle: oracleSetup, node: nodeSetup });

      const oracleUndo = await readNetChanges(sides.oracle);
      const nodeUndo = await readNetChanges(sides.node);
      const applied = [...state.changes, ...oracleSetup];
      const leftOut = await finish({ sides, changes: applied });

      return { changes: applied, notes: leftOut, undoChanges: { oracle: swap(oracleUndo), node: swap(nodeUndo) } };
    },
  });

  const undo = () =>
    runOnBothSides({
      oracle,
      node,
      hasClockGap: false,
      run: async (sides) => {
        await applyChanges({ db: sides.oracle, changes: undoChanges.oracle });
        await applyChanges({ db: sides.node, changes: undoChanges.node });
        await finish({ sides, changes });
      },
    });

  return { changes, notes, undo };
};
