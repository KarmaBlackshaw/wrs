import { sql, type Transaction } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { TDatabase } from "../../../../db/createDb.ts";
import { lockContainerTypes } from "../../../../domain/containerType/lockContainerTypes.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

const readFree = async (mode: "update" | "no key update" | "key share") => {
  const { rows } = await sql<{ code: string }>`select code from container_types for ${sql.raw(mode)} skip locked`.execute(seeded.db);

  return rows.map(({ code }) => code).toSorted();
};

const hold = async (run: (trx: Transaction<TDatabase>) => Promise<unknown>) => {
  const held = await holdTransaction(seeded.db);
  await run(held);
  const free = { update: await readFree("update"), keyShare: await readFree("key share") };
  await held.rollback().execute();

  return free;
};

beforeAll(async () => {
  seeded = await openSeededDb();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("a drawn type is taken for itself, a touched one is shared", async () => {
  const drawn = await hold((trx) => lockContainerTypes(trx, { drawn: ["round"], touched: [] }));
  const touched = await hold((trx) => lockContainerTypes(trx, { drawn: [], touched: ["round"] }));
  const both = await hold((trx) => lockContainerTypes(trx, { drawn: ["slim"], touched: ["slim", "round"] }));
  const none = await hold((trx) => lockContainerTypes(trx, { drawn: [], touched: [] }));

  expect(drawn).toEqual({ update: ["slim"], keyShare: ["slim"] });
  expect(touched).toEqual({ update: ["slim"], keyShare: ["round", "slim"] });
  expect(both).toEqual({ update: [], keyShare: ["round"] });
  expect(none).toEqual({ update: ["round", "slim"], keyShare: ["round", "slim"] });
});

test("a touched type can still be changed by a call that keeps its code", async () => {
  const held = await holdTransaction(seeded.db);
  await lockContainerTypes(held, { drawn: [], touched: ["round"] });

  const free = await readFree("no key update");

  expect(free).toEqual(["round", "slim"]);
});

test("only a drawn type has to exist", async () => {
  const held = await holdTransaction(seeded.db);

  await expect(lockContainerTypes(held, { drawn: [], touched: ["jug"] })).resolves.toBeUndefined();
  await expect(lockContainerTypes(held, { drawn: ["jug"], touched: [] })).rejects.toMatchObject({ statusCode: 422, body: { code: "reference.not_found" } });
});
