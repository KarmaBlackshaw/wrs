import { inject } from "vitest";
import { toDatabaseUrl } from "../../../../db/local/toDatabaseUrl.ts";
import { openDb } from "../../../db/support/openDb.ts";
import { planFunction } from "../../build/planFunction.ts";
import { readOldObjects } from "../../oldSql/readOldObjects.ts";
import { buildReport } from "../../report/buildReport.ts";
import { readEvidence } from "../../report/readEvidence.ts";
import { readSignatures } from "../../run/readSignatures.ts";
import type { TFunctionCases, TParityHandler } from "../../types.ts";
import type { TToy } from "./openToy.ts";

type TCheckToyOptions = { toy: TToy; fn: string; functionCases: TFunctionCases; handler: TParityHandler | undefined };

const STARTED_AT = "2026-06-01T02:00:00.000Z";

const readToy = async (toy: TToy) => {
  const db = openDb(toDatabaseUrl({ url: inject("oracleUrl"), database: toy.templates.oracle }));

  try {
    const objects = await readOldObjects(db);
    const signatures = await readSignatures(db);

    return { objects, signatures };
  } finally {
    await db.destroy();
  }
};

export const checkToy = async ({ toy, fn, functionCases, handler }: TCheckToyOptions) => {
  const { objects, signatures } = await readToy(toy);
  const plan = planFunction({ fn, objects, signature: signatures.get(fn), recorded: [], functionCases, exclusions: [], startedAt: STARTED_AT });

  const { functions } = await readEvidence({
    serverUrl: inject("oracleUrl"),
    templates: toy.templates,
    plans: [plan],
    states: new Map(),
    target: new Map(handler ? [[fn, handler]] : []),
    casesByFunction: { [fn]: functionCases },
    startedAt: STARTED_AT,
  });

  const report = buildReport({ functions, drift: [], exemptions: [], exclusions: [], ignoredKeys: [], hasProofFile: () => false, isFullRun: true, seconds: 1 });

  return { evidence: functions[0], checked: report.functions[0] };
};
