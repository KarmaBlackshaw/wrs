import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import { toDatabaseUrl } from "../../../db/local/toDatabaseUrl.ts";
import { openDb } from "../../db/support/openDb.ts";
import { readFunctionFacts } from "../oldSql/readFunctionFacts.ts";
import { readOldObjects } from "../oldSql/readOldObjects.ts";
import { buildReport } from "../report/buildReport.ts";
import { toExitCode } from "../report/toExitCode.ts";
import { formatCaseRun } from "../run/formatCaseRun.ts";
import { raceFunctions } from "../run/raceFunctions.ts";
import type { TFunctionEvidence, TFunctionFacts, TParityTarget } from "../types.ts";
import { buildToyCases } from "./support/buildToyCases.ts";
import { openToy, type TToy } from "./support/openToy.ts";
import { runToy } from "./support/runToy.ts";
import { toyCases } from "./support/toyCases.ts";
import { CHARGE_FAULTS, createToyTarget } from "./toyHandlers.ts";

const FN = "toy_charge";

const cases = buildToyCases(FN);
const generated = cases.filter(({ source }) => source === "generated");

let toy: TToy;
let facts: TFunctionFacts;

const readToyFacts = async () => {
  const db = openDb(toDatabaseUrl({ url: inject("oracleUrl"), database: toy.templates.oracle }));

  try {
    const objects = await readOldObjects(db);

    return readFunctionFacts({ fn: FN, objects });
  } finally {
    await db.destroy();
  }
};

beforeAll(async () => {
  toy = await openToy();
  facts = await readToyFacts();
});

afterAll(() => toy.close());

describe("cases generated from a schema", () => {
  test("run on both sides and pass for the correct handler", async () => {
    const runs = await runToy({ toy, cases: generated, target: createToyTarget(toy) });
    const failed = runs.filter(({ result }) => result?.verdict !== "passed");
    const oldKinds = new Set(runs.map(({ oldOutcome }) => oldOutcome?.kind));

    expect(failed.map(formatCaseRun)).toEqual([]);
    expect(oldKinds).toEqual(new Set(["ok", "error"]));
  });

  test("catch a handler that forgets the upper limit of a number", async () => {
    const runs = await runToy({ toy, cases, target: createToyTarget({ ...toy, charge: CHARGE_FAULTS.missingLimit }) });
    const failed = runs.filter(({ result }) => result?.verdict !== "passed");

    expect(failed.length).toBeGreaterThan(0);
    expect(new Set(failed.map(({ parityCase }) => parityCase.source))).toEqual(new Set(["generated"]));
    expect(failed.map(({ parityCase }) => parityCase.args)).toContainEqual({ body: expect.objectContaining({ amount: 100_001 }) });
    expect(failed.flatMap(({ result }) => result?.differences.map(({ path }) => path) ?? [])).toContain("outcome.statusCode");
  });
});

describe("the report on a function", () => {
  const readEvidence = async (target: TParityTarget): Promise<TFunctionEvidence> => {
    const runs = await runToy({ toy, cases, target });

    const races = await raceFunctions({
      serverUrl: inject("oracleUrl"),
      templates: toy.templates,
      functions: [FN],
      runs,
      states: new Map(),
      target,
      casesByFunction: toyCases,
      startedAt: "2026-06-01T02:00:00.000Z",
    });

    return {
      ...facts,
      fn: FN,
      hasHandler: true,
      schema: toyCases[FN].args,
      hasArguments: true,
      hasBaseCase: true,
      runs,
      recorded: [],
      races: races.get(FN) ?? [],
    };
  };

  const report = (evidence: TFunctionEvidence) =>
    buildReport({ functions: [evidence], drift: [], exemptions: [], exclusions: [], ignoredKeys: [], hasProofFile: () => true, isFullRun: true, seconds: 1 });

  test("says ported when the handler passes everything, and not ported without a schema", async () => {
    const evidence = await readEvidence(createToyTarget(toy));
    const withSchema = report(evidence);
    const runs = evidence.runs.filter(({ parityCase }) => parityCase.source !== "generated");
    const withoutSchema = report({ ...evidence, schema: undefined, runs });
    const handledFunctions = new Set([FN]);

    expect(facts.requiredCodes).toEqual(expect.arrayContaining(["auth.role_forbidden", "credit.over_limit", "not_found", "validation"]));
    expect(withSchema.functions).toMatchObject([{ status: "ported", reasons: [] }]);
    expect(withoutSchema.functions).toMatchObject([{ status: "not ported", reasons: ["no schema", "no case produces validation"] }]);
    expect(toExitCode({ report: withSchema, handledFunctions })).toBe(0);
    expect(toExitCode({ report: withoutSchema, handledFunctions })).toBe(1);
  });

  test("says failed when one case fails", async () => {
    const evidence = await readEvidence(createToyTarget({ ...toy, charge: CHARGE_FAULTS.utcDay }));

    expect(report(evidence).functions).toMatchObject([{ status: "failed", reasons: ["1 case failed"] }]);
  });
});
