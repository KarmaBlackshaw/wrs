import { ENV_PROBLEM_HEADING } from "./constants/env.ts";
import { createDb } from "./db/createDb.ts";
import { createPool } from "./db/createPool.ts";
import { checkFiles } from "./domain/file/checkFiles.ts";
import { readFilesDirProblem } from "./domain/file/readFilesDirProblem.ts";
import { toFilesExitCode } from "./domain/file/toFilesExitCode.ts";
import { toFilesReportText } from "./domain/file/toFilesReportText.ts";
import { readEnv } from "./env.ts";

const { env, problem } = readEnv(process.env);

if (problem != null) {
  console.error(problem);
  process.exit(1);
}

const filesProblem = await readFilesDirProblem(env.FILES_DIR);

if (filesProblem != null) {
  console.error(`${ENV_PROBLEM_HEADING}\n${filesProblem}`);
  process.exit(1);
}

const shouldRemove = process.argv.includes("--remove");
const db = createDb(createPool(env.DATABASE_URL));

try {
  const report = await checkFiles({ db, filesDir: env.FILES_DIR, shouldRemove, now: new Date() });
  process.stdout.write(toFilesReportText(report));
  process.exitCode = toFilesExitCode(report);
} finally {
  await db.destroy();
}
