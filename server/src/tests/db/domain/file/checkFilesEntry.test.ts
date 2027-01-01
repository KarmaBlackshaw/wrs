import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, utimes, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Kysely } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { ENV_PROBLEM_HEADING } from "../../../../constants/env.ts";
import type { TDatabase } from "../../../../db/createDb.ts";
import { toFilePath } from "../../../../domain/file/toFilePath.ts";
import { makeFilesDir } from "../../../unit/support/makeFilesDir.ts";
import { deleteFileRows } from "../../support/deleteFileRows.ts";
import { insertFileObject } from "../../support/insertFileObject.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";

const SERVER_DIR = fileURLToPath(new URL("../../../../../", import.meta.url));

const OLD_DATE = new Date("2020-01-01T00:00:00.000Z");

const ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000c01";

const KEPT_ID = "ee1e0c52-0b0d-4c1e-9d3a-5f0000000c02";

const execFileAsync = promisify(execFile);

const readFileObjects = (db: Kysely<TDatabase>) => db.selectFrom("file_objects").selectAll().execute();

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let seededObjects: Awaited<ReturnType<typeof readFileObjects>>;
let filesDir: string;

type TRunEntryOptions = { args?: string[]; env?: Record<string, string> };

const runEntry = async ({ args = [], env = {} }: TRunEntryOptions = {}) => {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, ["--env-file-if-exists=.env", "src/checkFiles.ts", ...args], {
      cwd: SERVER_DIR,
      env: { ...process.env, DATABASE_URL: seeded.url, FILES_DIR: filesDir, ...env },
    });

    return { code: 0, stdout, stderr };
  } catch (error) {
    if (error instanceof Error && "code" in error && typeof error.code === "number" && "stdout" in error && "stderr" in error) {
      return { code: error.code, stdout: String(error.stdout), stderr: String(error.stderr) };
    }

    throw error;
  }
};

const putOldFile = async (id: string) => {
  const path = toFilePath(filesDir, id);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "x");
  await utimes(path, OLD_DATE, OLD_DATE);

  return path;
};

beforeAll(async () => {
  seeded = await openSeededDb();
  seededObjects = await readFileObjects(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

beforeEach(async () => {
  filesDir = await makeFilesDir();
  await deleteFileRows(seeded.db);
  await seeded.db.deleteFrom("file_objects").execute();
  await seeded.db.insertInto("file_objects").values(seededObjects).execute();
});

describe("files:check entry", () => {
  test("exits 1 and lists the 4 seeded rows for an empty folder", async () => {
    const { code, stdout } = await runEntry();

    expect(code).toBe(1);
    expect(stdout).toContain("Database rows without a file:");
    expect(stdout.match(/^ {2}[0-9a-f-]{36}$/gm)).toHaveLength(4);
  });

  test('exits 0 and prints "Nothing found." after the rows are deleted', async () => {
    await seeded.db.deleteFrom("file_objects").execute();

    const { code, stdout } = await runEntry();

    expect(code).toBe(0);
    expect(stdout).toBe("Files check\nNothing found.\n");
  });

  test("refuses a missing FILES_DIR with the heading and the line and exits 1", async () => {
    const missing = join(filesDir, "missing");

    const { code, stdout, stderr } = await runEntry({ env: { FILES_DIR: missing } });

    expect(code).toBe(1);
    expect(stdout).toBe("");

    expect(stderr).toContain(`${ENV_PROBLEM_HEADING}\n  FILES_DIR: the folder ${missing} does not exist. Create it, or connect the drive it is on.`);
  });

  test.each([
    { name: "DATABASE_URL", line: "  DATABASE_URL: must be a postgres:// address" },
    { name: "FILES_DIR", line: "  FILES_DIR: must be the full path of an existing folder" },
  ])("refuses a blank $name with the heading and its line and exits 1", async ({ name, line }) => {
    const { code, stderr } = await runEntry({ env: { [name]: "" } });

    expect(code).toBe(1);
    expect(stderr).toContain(ENV_PROBLEM_HEADING);
    expect(stderr).toContain(line);
  });

  test("--remove removes an old file without a row", async () => {
    await seeded.db.deleteFrom("file_objects").execute();
    await insertFileObject({ db: seeded.db, id: KEPT_ID });
    await putOldFile(KEPT_ID);
    const path = await putOldFile(ID);

    const { code, stdout } = await runEntry({ args: ["--remove"] });

    expect(code).toBe(0);
    expect(stdout).toContain("Removed:");
    expect(stdout).toContain(`  ${ID}`);
    expect(existsSync(path)).toBe(false);
  });

  test("--remove refuses, exits 1 and keeps the file when the database lists no uploads", async () => {
    await seeded.db.deleteFrom("file_objects").execute();
    const path = await putOldFile(ID);

    const { code, stdout } = await runEntry({ args: ["--remove"] });

    expect(code).toBe(1);
    expect(stdout).toContain("Nothing was removed: the database knows none of the files");
    expect(stdout).not.toContain("Removed:");
    expect(existsSync(path)).toBe(true);
  });

  test("without --remove the same file stays", async () => {
    await seeded.db.deleteFrom("file_objects").execute();
    const path = await putOldFile(ID);

    const { code, stdout } = await runEntry();

    expect(code).toBe(1);
    expect(stdout).toContain("Files without a database row, older than 24 hours:");
    expect(stdout).not.toContain("Removed:");
    expect(existsSync(path)).toBe(true);
  });
});
