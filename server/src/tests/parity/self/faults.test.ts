import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import { z } from "zod";
import { isJsonObject } from "../build/isJsonObject.ts";
import { raceFunction } from "../run/raceFunction.ts";
import type { TParityCase, TParityTarget, TRace } from "../types.ts";
import { buildToyCases } from "./support/buildToyCases.ts";
import { openToy, type TToy } from "./support/openToy.ts";
import { runToy } from "./support/runToy.ts";
import { CUSTOMER_ID, OTHER_SUPPLIER_ID, SUPPLIER_ID, toyCases } from "./support/toyCases.ts";
import {
  CHARGE_FAULTS,
  createToyTarget,
  EXTRA_TAG_FIELD,
  MISSING_SUPPLIER_LOCK,
  NEWEST_TAG_FIRST,
  toStrayWrite,
  WRONG_TAG_NAME,
  type TChargeSteps,
} from "./toyHandlers.ts";

type TToyFunction = keyof typeof toyCases;
type TNamedCases = { fn: TToyFunction; names: readonly string[]; target: TParityTarget };

const CUSTOMER_ROW = `rows public.customers ${CUSTOMER_ID}`;
const NEW_EXPENSE_ROW = /^rows public\.expenses <new [0-9a-f]{16}>$/;

// A wrong order fails only after the old SQL has run 500 times, which takes over a minute on a busy computer.
const ALL_REPLAYS_TIMEOUT_MS = 300_000;

let toy: TToy;

beforeAll(async () => {
  toy = await openToy();
});

afterAll(() => toy.close());

const toExpensePath = (column: string) => expect.stringMatching(new RegExp(`^rows public\\.expenses <new [0-9a-f]{16}> ${column}$`));

const pickCases = (fn: TToyFunction, names: readonly string[]) => buildToyCases(fn).filter(({ name }) => names.includes(name));

const runNamed = async ({ fn, names, target }: TNamedCases) => {
  const cases = pickCases(fn, names);
  const runs = await runToy({ toy, cases, target });
  expect(runs.map(({ parityCase }) => parityCase.name)).toEqual(names);

  return runs.map(({ parityCase, result, orderNotes }) => ({ name: parityCase.name, orderNotes, ...result }));
};

const runCharge = async (charge: Partial<TChargeSteps>, name = "written: charge") => {
  const [result] = await runNamed({ fn: "toy_charge", names: [name], target: createToyTarget({ ...toy, charge }) });

  return { verdict: result?.verdict, differences: result?.differences ?? [], notes: result?.notes ?? [] };
};

const raceAll = async (options: { fn: TToyFunction; candidates?: readonly TParityCase[]; named?: readonly TRace[]; target: TParityTarget }) => {
  const results = await raceFunction({
    candidates: [],
    named: [],
    ...options,
    serverUrl: inject("oracleUrl"),
    templates: toy.templates,
    states: new Map(),
    startedAt: "2026-06-01T02:00:00.000Z",
  });

  return results;
};

const race = async ({ fn, name, target }: { fn: TToyFunction; name: string; target: TParityTarget }) => {
  const [result] = await raceAll({ fn, candidates: pickCases(fn, [name]), target });

  return result;
};

describe("response and rows", () => {
  test("a wrong value is caught in the response", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.wrongValue);

    expect(verdict).toBe("failed");
    expect(differences).toEqual([{ path: "response.balance", oracle: "1543", node: "1544" }]);
  });

  test("a wrong order is caught in the response", { timeout: ALL_REPLAYS_TIMEOUT_MS }, async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.wrongOrder);

    expect(verdict).toBe("failed");
    expect(differences.map(({ path }) => path)).toEqual(["response.entries.0 (list order)"]);
  });

  test("a missing row is caught in the rows", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.missingRow);

    expect(verdict).toBe("failed");
    expect(differences).toEqual([{ path: expect.stringMatching(NEW_EXPENSE_ROW), oracle: expect.stringMatching(/^inserted .*"43"/), node: "<missing>" }]);
  });

  test("an extra row is caught in the rows", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.extraRow);

    expect(verdict).toBe("failed");
    expect(differences).toEqual([{ path: expect.stringMatching(NEW_EXPENSE_ROW), oracle: "<missing>", node: expect.stringMatching(/^inserted /) }]);
  });

  test.for([
    { rule: "half to even", charge: CHARGE_FAULTS.halfToEven },
    { rule: "cut", charge: CHARGE_FAULTS.cutFee },
  ])("a fee rounded $rule is caught in the response and the rows", async ({ charge }, { expect }) => {
    const { verdict, differences } = await runCharge(charge);

    expect(verdict).toBe("failed");

    expect(differences).toEqual([
      { path: "response.balance", oracle: "1543", node: "1542" },
      { path: "response.entries.1.amount", oracle: "43", node: "42" },
      { path: `${CUSTOMER_ROW} credit_limit`, oracle: "1543", node: "1542" },
      { path: toExpensePath("amount"), oracle: "43", node: "42" },
    ]);
  });

  test.for([
    { day: "UTC day", charge: CHARGE_FAULTS.utcDay },
    { day: "local day of the process", charge: CHARGE_FAULTS.localDay },
  ])("the $day in place of the Manila day is caught at Manila midnight, and only there", async ({ charge }, { expect }) => {
    const names = ["written: charge", "clock: before midnight", "clock: midnight"];
    const results = await runNamed({ fn: "toy_charge", names, target: createToyTarget({ ...toy, charge }) });

    expect(results.map(({ verdict }) => verdict)).toEqual(["passed", "passed", "failed"]);

    expect(results[2]?.differences).toEqual([
      { path: "response.day", oracle: '"2026-06-02"', node: '"2026-06-01"' },
      { path: toExpensePath("date"), oracle: "2026-06-02", node: "2026-06-01" },
      { path: toExpensePath("date"), oracle: "2026-06-02", node: "2026-06-01" },
    ]);
  });

  test("two new ids given to each other's row are caught", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.swappedIds);

    expect(verdict).toBe("failed");

    expect(differences.map(({ path }) => path)).toEqual(
      expect.arrayContaining(["response.entries.0.id", "response.entries.1.id", expect.stringMatching(NEW_EXPENSE_ROW)])
    );
  });

  test("the transaction time in place of the business clock is caught in the rows", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.transactionTime);
    const createdAt = { path: toExpensePath("created_at"), oracle: "2026-06-01 02:00:00+00", node: "<transaction time as date time+00>" };

    expect(verdict).toBe("failed");
    expect(differences).toEqual([createdAt, createdAt]);
  });

  test("a hash of the wrong password text is caught in the rows", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.wrongPassword);

    expect(verdict).toBe("failed");

    expect(differences).toEqual([
      {
        path: expect.stringMatching(/^rows public\.employee_credentials \S+ password_hash$/),
        oracle: "<password args.body.password>",
        node: "<unknown hash>",
      },
    ]);
  });
});

describe("arguments", () => {
  test("a handler that changes its arguments changes them for no other call", async () => {
    const [charge] = pickCases("toy_charge", ["written: charge"]);

    if (!charge || !isJsonObject(charge.args.body)) {
      throw new Error("The toy case has no body.");
    }

    const args = { body: { ...charge.args.body, amount: 10.4 } };
    const fraction = { ...charge, args: structuredClone(args) };
    const target = createToyTarget({ ...toy, charge: CHARGE_FAULTS.changedArguments });
    const runs = await runToy({ toy, cases: [fraction, fraction], target });
    const [raced] = await raceAll({ fn: "toy_charge", candidates: [fraction], target });
    const accepted = { path: "outcome", oracle: expect.stringMatching(/^error .*"statusCode":400/), node: expect.stringMatching(/^ok /) };

    expect(runs.map(({ result }) => result?.verdict)).toEqual(["failed", "failed"]);
    expect(runs.map(({ result }) => result?.differences[0])).toEqual([accepted, accepted]);
    expect(raced?.differences.map(({ path }) => path)).toEqual(expect.arrayContaining(["response.0.kind", "response.1.kind"]));
    expect(fraction.args).toEqual(args);
  });
});

describe("errors and access", () => {
  test("a wrong error code is caught in the outcome", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.wrongErrorCode, "written: unknown customer");

    expect(verdict).toBe("failed");
    expect(differences).toEqual([{ path: "outcome.code", oracle: '"not_found"', node: '"reference.not_found"' }]);
  });

  test("a wrong error message is caught in the outcome", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.wrongErrorMessage, "written: unknown customer");

    expect(verdict).toBe("failed");
    expect(differences).toEqual([{ path: "outcome.message", oracle: '"Customer not found."', node: '"No such customer."' }]);
  });

  test("a thrown value that is not an error counts as a 500", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.thrownText);

    expect(verdict).toBe("failed");
    expect(differences).toContainEqual({ path: "outcome", oracle: expect.stringMatching(/^ok /), node: expect.stringMatching(/^error .*"statusCode":500/) });
  });

  test("a missing permission check is caught by the access cases", async () => {
    const names = ["access: washer in owner", "access: no workspace", "access: owner", "access: cashier", "access: rider", "access: washer", "access: helper"];
    const results = await runNamed({ fn: "toy_charge", names, target: createToyTarget({ ...toy, charge: CHARGE_FAULTS.missingPermissionCheck }) });

    const refused = { path: "outcome", oracle: expect.stringMatching(/^error .*"statusCode":403/), node: expect.stringMatching(/^ok /) };
    const allowed = results.find(({ name }) => name === "access: owner");
    const others = results.filter((result) => result !== allowed);

    expect(allowed?.verdict).toBe("passed");
    expect(others.map(({ verdict, differences }) => ({ verdict, first: differences?.[0] }))).toEqual(others.map(() => ({ verdict: "failed", first: refused })));
  });

  test("a check of the wrong permission is caught by a written case that takes the right one away", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.wrongPermission, "written: permission taken away");

    expect(verdict).toBe("failed");

    expect(differences).toContainEqual({
      path: "outcome",
      oracle: expect.stringContaining('"code":"auth.role_forbidden"'),
      node: expect.stringMatching(/^ok /),
    });
  });
});

describe("locks", () => {
  const customerLock = `locks public.customers ${CUSTOMER_ID}`;

  test("a missing lock on a row updated later is caught in the locks, and the race loses a charge", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.missingLock);
    const target = createToyTarget({ ...toy, charge: CHARGE_FAULTS.missingLock });
    const raced = await race({ fn: "toy_charge", name: "written: charge", target });

    expect(verdict).toBe("failed");
    expect(differences).toEqual([{ path: customerLock, oracle: "update", node: "none" }]);
    expect(raced?.differences).toContainEqual({ path: `${CUSTOMER_ROW} credit_limit`, oracle: "2586", node: "1543" });
  });

  test("a missing lock on a row deleted later is caught in the locks and in the race", async () => {
    const target = createToyTarget({ ...toy, ...MISSING_SUPPLIER_LOCK });
    const [removed] = await runNamed({ fn: "toy_remove", names: ["written: remove"], target });
    const raced = await race({ fn: "toy_remove", name: "written: remove", target });

    expect(removed?.verdict).toBe("failed");
    expect(removed?.differences).toEqual([{ path: `locks public.suppliers ${SUPPLIER_ID}`, oracle: "update", node: "none" }]);
    expect(raced?.hasWaited).toBe(true);
    expect(raced?.differences).toContainEqual({ path: "response.1.kind", oracle: '"error"', node: '"ok"' });
  });

  test("a weaker lock is caught in the locks", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.weakerLock);

    expect(verdict).toBe("failed");
    expect(differences).toEqual([{ path: customerLock, oracle: "update", node: "share" }]);
  });

  test("an extra lock passes with a note", async () => {
    const { verdict, notes } = await runCharge(CHARGE_FAULTS.extraLock);

    expect(verdict).toBe("passed");
    expect(notes).toEqual([`locks public.suppliers ${OTHER_SUPPLIER_ID}: oracle none, node update (extra)`]);
  });

  test("a session lock still held after the call is caught, and does not help the next case", async () => {
    let calls = 0;

    const afterWrites: TChargeSteps["afterWrites"] = async (trx) => {
      calls += 1;

      if (calls === 1) {
        await CHARGE_FAULTS.sessionLock.afterWrites(trx);
      }
    };

    const names = ["written: charge", "written: no fee"];
    const [leaked, next] = await runNamed({ fn: "toy_charge", names, target: createToyTarget({ ...toy, charge: { afterWrites } }) });

    expect(leaked?.verdict).toBe("failed");
    expect(leaked?.differences).toEqual([{ path: "session lock 0:7:1", oracle: "released with the transaction", node: "still held by the connection" }]);
    expect(next).toMatchObject({ verdict: "passed", notes: [] });
  });

  test("a difference and a crash in an automatic race stay in the result when a later race waits and passes", async () => {
    const unknownCustomer = pickCases("toy_charge", ["written: unknown customer"]);
    const charge = pickCases("toy_charge", ["written: charge"]);
    const target = createToyTarget({ ...toy, charge: CHARGE_FAULTS.wrongErrorCode });
    const crashing = charge.map((parityCase) => ({ ...parityCase, name: "crashing", stateHash: "never recorded" }));
    const results = await raceAll({ fn: "toy_charge", candidates: [...unknownCustomer, ...crashing, ...charge], target });

    expect(results).toMatchObject([
      { name: "automatic, written: unknown customer", hasWaited: false },
      { name: "automatic, crashing", differences: [{ path: "race", node: "stopped: No recorded state never recorded." }] },
      { name: "automatic, written: charge", hasWaited: true, differences: [] },
    ]);

    expect(results[0]?.differences.map(({ path }) => path)).toEqual(["response.0.body.code", "response.1.body.code"]);
  });

  test("the correct handlers race like the old functions", async () => {
    const target = createToyTarget(toy);
    const charged = await race({ fn: "toy_charge", name: "written: charge", target });
    const removed = await race({ fn: "toy_remove", name: "written: remove", target });

    expect([charged, removed]).toMatchObject([
      { hasWaited: true, differences: [] },
      { hasWaited: true, differences: [] },
    ]);
  });
});

describe("writes that should have been undone", () => {
  test("an error swallowed after the first write is caught in the outcome and the rows", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.swallowedError, "written: over the limit");

    expect(verdict).toBe("failed");

    expect(differences).toEqual(
      expect.arrayContaining([
        { path: "outcome", oracle: expect.stringContaining('"code":"credit.over_limit"'), node: "ok null" },
        { path: CUSTOMER_ROW, oracle: "<missing>", node: expect.stringMatching(/^updated to /) },
      ])
    );
  });

  test("a write on a second connection is caught as a stray row, and the next case starts clean", async () => {
    const target = createToyTarget({ ...toy, charge: toStrayWrite(inject("oracleUrl")) });
    const [strayed, next] = await runNamed({ fn: "toy_charge", names: ["written: over the limit", "written: unknown customer"], target });

    expect(strayed?.verdict).toBe("failed");

    expect(strayed?.differences).toContainEqual({
      path: expect.stringMatching(/^stray rows public\.suppliers /),
      oracle: "<missing>",
      node: expect.stringContaining("Stray supplier"),
    });

    expect(next?.verdict).toBe("passed");
  });

  test("a swallowed database error is caught as an aborted transaction", async () => {
    const { verdict, differences } = await runCharge(CHARGE_FAULTS.swallowedDatabaseError);

    expect(verdict).toBe("failed");
    expect(differences).toContainEqual({ path: "transaction", oracle: "can commit", node: expect.stringMatching(/^aborted/) });
  });
});

describe("a list whose tied rows are sorted by a random new id", () => {
  const names = buildToyCases("toy_list_tied").flatMap(({ name, source }) => (source === "written" ? [name] : []));

  test("passes in the other order of the tied rows, with a note", async () => {
    const results = await runNamed({ fn: "toy_list_tied", names, target: createToyTarget(toy) });

    expect(results.map(({ verdict }) => verdict)).toEqual(names.map(() => "passed"));

    expect(results.flatMap(({ orderNotes }) => orderNotes ?? [])).toContainEqual(
      expect.stringMatching(/^the old SQL gives more than one order here \(\d+ replays?\)$/)
    );
  });

  test("passes in every race, with a note where the old side had to run again", async () => {
    const [first] = pickCases("toy_list_tied", names.slice(0, 1));
    const [second] = pickCases("toy_list_tied", ["access: anonymous"]);

    if (!first || !second) {
      throw new Error("The toy cases changed their names.");
    }

    const named = Array.from({ length: 20 }, (_, index) => ({ name: `tied ${index + 1}`, first, second }));
    const results = await raceAll({ fn: "toy_list_tied", named, target: createToyTarget(toy) });

    expect(results.map(({ name, differences }) => ({ name, differences }))).toEqual(named.map(({ name }) => ({ name, differences: [] })));

    expect(results.flatMap(({ notes }) => notes)).toContainEqual(expect.stringMatching(/^the old SQL gives more than one order here \(\d+ replays?\)$/));
  });

  test("fails in a truly wrong order", { timeout: ALL_REPLAYS_TIMEOUT_MS }, async () => {
    const [result] = await runNamed({ fn: "toy_list_tied", names: names.slice(0, 1), target: createToyTarget({ ...toy, ...NEWEST_TAG_FIRST }) });

    expect(result?.verdict).toBe("failed");

    expect(result?.differences).toEqual([
      { path: "response.0 (list order)", oracle: expect.stringContaining("Toy older"), node: expect.stringContaining("Toy tied") },
    ]);

    expect(result?.orderNotes).toEqual([]);
  });

  describe("and whose old result breaks the schema at one of them", () => {
    const REPEATS = 40;
    const result = z.array(z.strictObject({ id: z.uuid(), name: z.enum(["Toy older", "Toy tied one"]) }));
    const casesByFunction = { ...toyCases, toy_list_tied: { ...toyCases.toy_list_tied, result } };

    const runMidnight = async ({ count, target }: { count: number; target: TParityTarget }) => {
      const cases = Array.from({ length: count }, () => pickCases("toy_list_tied", ["clock: midnight"])).flat();
      const runs = await runToy({ toy, cases, target, casesByFunction });
      expect(runs).toHaveLength(count);

      return runs;
    };

    test("passes every time, with a note for the order and one for the schema", async () => {
      const runs = await runMidnight({ count: REPEATS, target: createToyTarget(toy) });

      expect(runs.flatMap((run) => run.result?.differences)).toEqual([]);
      expect(runs.flatMap(({ orderNotes }) => orderNotes)).toContainEqual(expect.stringMatching(/^the old SQL gives more than one order here/));

      for (const run of runs) {
        expect(run.result?.notes).toContainEqual(expect.stringMatching(/^result schema: the old result does not fit either: [12]\.name: /));
      }
    });

    const expectEveryFailure = async ({ target, count, path }: { target: TParityTarget; count: number; path: RegExp }) => {
      const runs = await runMidnight({ count, target });

      for (const { result } of runs) {
        expect(result?.verdict).toBe("failed");
        expect(result?.differences).toContainEqual(expect.objectContaining({ path: expect.stringMatching(path) }));
      }
    };

    test.for([
      { fault: "one wrong value", tags: WRONG_TAG_NAME, path: /^response\.[12]\.name$/ },
      { fault: "a schema problem of its own", tags: EXTRA_TAG_FIELD, path: /^result schema$/ },
    ])("fails every time with $fault", async ({ tags, path }) => {
      await expectEveryFailure({ target: createToyTarget({ ...toy, ...tags }), count: REPEATS, path });
    });

    test("fails every time with a truly wrong order", { timeout: ALL_REPLAYS_TIMEOUT_MS }, async () => {
      await expectEveryFailure({ target: createToyTarget({ ...toy, ...NEWEST_TAG_FIRST }), count: 3, path: /^response\.0 \(list order\)$/ });
    });
  });
});
