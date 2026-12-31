import { setTimeout } from "node:timers/promises";
import { Client } from "pg";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { copyDatabase } from "../rig/copyDatabase.ts";
import { formatCaseRun } from "../run/formatCaseRun.ts";
import type { TParityCase, TParityTarget } from "../types.ts";
import { buildToyCases } from "./support/buildToyCases.ts";
import { openToy, type TToy } from "./support/openToy.ts";
import { runToy } from "./support/runToy.ts";
import { CHARGE_FAULTS, createToyTarget } from "./toyHandlers.ts";

const CLOSING_MS = 300;

let toy: TToy;

beforeAll(async () => {
  toy = await openToy();
});

afterAll(() => toy.close());

const cases = [...buildToyCases("toy_charge"), ...buildToyCases("toy_remove"), ...buildToyCases("toy_list_tied")];

const middle = Math.floor(cases.length / 2);
const orders: TParityCase[][] = [cases, cases.toReversed(), [...cases.slice(middle), ...cases.slice(0, middle)]];

const readFailedRuns = async ({ target, ordered }: { target: TParityTarget; ordered: readonly TParityCase[] }) => {
  const runs = await runToy({ toy, cases: ordered, target });
  expect(runs.map(({ parityCase }) => parityCase)).toEqual(ordered);

  return runs.filter(({ result }) => result?.verdict !== "passed");
};

test("correct handlers pass every case, three times in a different order", async () => {
  const target = createToyTarget(toy);

  for (const ordered of orders) {
    const failed = await readFailedRuns({ target, ordered });

    expect(failed.map(formatCaseRun)).toEqual([]);
  }
});

test("a wrong handler fails the same case, three times in a different order", async () => {
  const target = createToyTarget({ ...toy, charge: CHARGE_FAULTS.utcDay });

  for (const ordered of orders) {
    const failed = await readFailedRuns({ target, ordered });

    expect(failed.map(({ parityCase, result }) => ({ name: `${parityCase.fn}, ${parityCase.name}`, verdict: result?.verdict }))).toEqual([
      { name: "toy_charge, clock: midnight", verdict: "failed" },
    ]);
  }
});

test("dropping a copy waits for a connection that is still closing", async () => {
  const { url, drop } = await copyDatabase({ serverUrl: inject("oracleUrl"), template: toy.templates.oracle });
  const client = new Client(url);
  const errors: string[] = [];
  client.on("error", ({ message }) => errors.push(message));
  await client.connect();

  const closeLate = async () => {
    await setTimeout(CLOSING_MS);
    await client.end();
  };

  await Promise.all([drop(), closeLate()]);

  expect(errors).toEqual([]);
});
