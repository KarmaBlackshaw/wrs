import { parseArgs } from "node:util";
import { openDb } from "../db/support/openDb.ts";
import { startSeededPostgres } from "../db/support/startSeededPostgres.ts";
import { planFunction } from "./build/planFunction.ts";
import { casesByFunction } from "./cases/index.ts";
import { exclusions } from "./exclusions.ts";
import { exemptions } from "./exemptions.ts";
import { parityTarget } from "./handlers.ts";
import { ignoredKeys } from "./ignoredKeys.ts";
import { checkDrift } from "./oldSql/checkDrift.ts";
import { hashOldObjects } from "./oldSql/hashOldObjects.ts";
import { readHashes } from "./oldSql/readHashes.ts";
import { readOldObjects } from "./oldSql/readOldObjects.ts";
import { writeHashes } from "./oldSql/writeHashes.ts";
import { recordCalls } from "./record/recordCalls.ts";
import { buildReport } from "./report/buildReport.ts";
import { formatReport } from "./report/formatReport.ts";
import { hasProofLine } from "./report/hasProofLine.ts";
import { readEvidence } from "./report/readEvidence.ts";
import { toExitCode } from "./report/toExitCode.ts";
import { createTemplates } from "./rig/createTemplates.ts";
import { formatCaseRun } from "./run/formatCaseRun.ts";
import { formatOrderNotes } from "./run/formatOrderNotes.ts";
import { readSignatures } from "./run/readSignatures.ts";
import { runCases } from "./run/runCases.ts";
import { toRecordedCases } from "./run/toRecordedCases.ts";

type TDatabases = Awaited<ReturnType<typeof startSeededPostgres>>;

const REPO_ROOT = new URL("../../../../", import.meta.url);
const STARTED_AT = new Date().toISOString();

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { case: { type: "string" }, "write-hashes": { type: "boolean", default: false } },
});

const print = (text: string) => process.stdout.write(`${text}\n`);

const readOldSide = async (oracleUrl: string) => {
  const db = openDb(oracleUrl);

  try {
    const objects = await readOldObjects(db);
    const signatures = await readSignatures(db);

    return { objects, signatures };
  } finally {
    await db.destroy();
  }
};

const runParity = async ({ serverUrl, oracleUrl, nodeUrl }: TDatabases): Promise<0 | 1> => {
  const templates = await createTemplates({ oracleUrl, nodeUrl });
  const { objects, signatures } = await readOldSide(oracleUrl);

  if (flags["write-hashes"]) {
    await writeHashes(hashOldObjects(objects));

    return 0;
  }

  const isFullRun = positionals.length === 0;
  const unknown = positionals.filter((fn) => !signatures.has(fn));

  if (unknown.length > 0) {
    console.error(`No such function: ${unknown.join(", ")}`);

    return 1;
  }

  const functions = isFullRun ? [...signatures.keys()] : [...new Set(positionals)];
  const hashes = await readHashes();
  const drift = checkDrift({ objects, hashes });
  const { states, calls } = await recordCalls({ serverUrl, oracleTemplate: templates.oracle, functions: isFullRun ? undefined : functions });
  const recorded = Map.groupBy(toRecordedCases(calls), ({ fn }) => fn);

  const plans = functions.map((fn) =>
    planFunction({
      fn,
      objects,
      signature: signatures.get(fn),
      recorded: recorded.get(fn) ?? [],
      functionCases: casesByFunction[fn],
      exclusions,
      startedAt: STARTED_AT,
    })
  );

  const shared = { serverUrl, templates, states, target: parityTarget, casesByFunction };

  if (flags.case != null) {
    const cases = plans.flatMap((plan) => plan.cases);
    const [run] = await runCases({ ...shared, cases: cases.filter(({ name }) => name === flags.case) });

    if (!run) {
      console.error(`No such case of ${functions.join(", ")}: ${flags.case}`);

      return 1;
    }

    print(formatCaseRun(run));

    return run.recordingDifference || (run.result && run.result.verdict !== "passed") ? 1 : 0;
  }

  const { runs, functions: evidence } = await readEvidence({ ...shared, plans, startedAt: STARTED_AT });

  const report = buildReport({
    functions: evidence,
    drift,
    exemptions,
    exclusions,
    ignoredKeys,
    hasProofFile: (proof) => hasProofLine({ proof, root: REPO_ROOT }),
    isFullRun,
    seconds: performance.now() / 1000,
  });

  print(formatReport(report));
  print(formatOrderNotes({ runs, races: evidence.flatMap(({ races }) => races) }));

  const handled = [...parityTarget.keys()].filter((fn) => isFullRun || functions.includes(fn));

  return toExitCode({ report, handledFunctions: new Set(handled) });
};

if (flags.case != null && positionals.length !== 1) {
  console.error('--case needs the name of its function: npm run parity -- create_payment --case "<name>"');
  process.exitCode = 1;
} else {
  const databases = await startSeededPostgres();

  try {
    const exitCode = await runParity(databases);
    process.exitCode = exitCode;
  } finally {
    await databases.stop();
  }
}
