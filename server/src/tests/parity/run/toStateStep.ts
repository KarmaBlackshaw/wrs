import type { TRowChange, TState } from "../types.ts";

export const toStateStep = ({ from, to }: { from: TState; to: TState }): TState => {
  const rows = new Map<string, { table: string; text: string; balance: number }>();

  const count = ({ table, text, by }: { table: string; text: string | null; by: number }) => {
    if (text == null) {
      return;
    }

    const key = JSON.stringify([table, text]);
    const row = rows.get(key);
    rows.set(key, { table, text, balance: (row?.balance ?? 0) + by });
  };

  for (const { table, before, after } of from.changes) {
    count({ table, text: before, by: 1 });
    count({ table, text: after, by: -1 });
  }

  for (const { table, before, after } of to.changes) {
    count({ table, text: before, by: -1 });
    count({ table, text: after, by: 1 });
  }

  const changes = [...rows.values()]
    .filter(({ balance }) => balance !== 0)
    .map(({ table, text, balance }): TRowChange => (balance > 0 ? { table, before: null, after: text } : { table, before: text, after: null }));

  return { hash: to.hash, changes };
};
