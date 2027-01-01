import { sql } from "kysely";
import { beforeAll, describe, expect, inject, onTestFinished, test, vi } from "vitest";
import packageJson from "../../../../package.json" with { type: "json" };
import { openDb } from "../../db/support/openDb.ts";
import { toDatabaseName } from "../../db/support/toDatabaseName.ts";
import { WORKER_COUNT } from "../constants/parity.ts";
import { installPgtap } from "../record/installPgtap.ts";
import { recordCalls } from "../record/recordCalls.ts";
import { recordFile } from "../record/recordFile.ts";
import { copyDatabase } from "../rig/copyDatabase.ts";
import type { TRecordingResult } from "../types.ts";

vi.mock(import("../rig/copyDatabase.ts"), { spy: true });

const record = async (fn: string) => {
  const result = await recordCalls({ serverUrl: inject("oracleUrl"), oracleTemplate: inject("parityTemplates").oracle, functions: [fn] });

  return result;
};

const makeCopy = async () => {
  const { url, drop } = await copyDatabase({ serverUrl: inject("oracleUrl"), template: inject("parityTemplates").oracle });
  onTestFinished(drop);

  return url;
};

const toPairs = ({ calls }: TRecordingResult) => calls.map(({ file, fn }) => `${file} ${fn}`);

describe("recordCalls", () => {
  let recording: TRecordingResult;
  let createdDatabases: string[];

  beforeAll(async () => {
    recording = await record("push_ops");
    createdDatabases = vi.mocked(copyDatabase).mock.settledResults.flatMap(({ type, value }) => (type === "fulfilled" ? [toDatabaseName(value.url)] : []));
  });

  test("records the calls push_ops makes itself, right after it, and the state of every call", () => {
    const { states, calls } = recording;
    const nested = calls.filter(({ isNested }) => isNested);

    const outerOfFirst = calls
      .slice(
        0,
        calls.findIndex(({ isNested }) => isNested)
      )
      .at(-1);

    expect(nested).toHaveLength(8);
    expect(outerOfFirst).toMatchObject({ fn: "push_ops", isNested: false });
    expect(calls.filter(({ stateHash }) => !states.has(stateHash))).toEqual([]);
  });

  test("keeps the order of the files and of the calls in them", async () => {
    const second = await record("push_ops");
    const files = recording.calls.map(({ file }) => file);

    expect(toPairs(second)).toEqual(toPairs(recording));
    expect(files).toEqual([...files].sort());
  });

  test("marks the two push_ops calls made under the test's own trigger", () => {
    const marked = recording.calls.filter(({ hasOwnTriggers }) => hasOwnTriggers);

    expect(marked.map(({ file, fn }) => `${file} ${fn}`)).toEqual(["sync.test.sql push_ops", "sync.test.sql push_ops"]);
  });

  test("leaves no database behind", async () => {
    const db = openDb(inject("oracleUrl"));
    onTestFinished(() => db.destroy());

    const { rows } = await sql<{ name: string }>`select datname as name from pg_database where datname = any(${createdDatabases})`.execute(db);

    expect(createdDatabases).toHaveLength(WORKER_COUNT + 1);
    expect(rows).toEqual([]);
  });

  test("sees a login without an employee at the create_employee call that fails on it, and not at an earlier call", async () => {
    const { calls } = await record("create_employee");

    const seen = calls
      .filter(({ file, fn }) => file === "employees_write.test.sql" && fn === "create_employee")
      .map(({ outcome, hasOrphanLogin }) => ({
        sqlstate: outcome.kind === "error" ? outcome.error.sqlstate : undefined,
        constraint: outcome.kind === "error" ? outcome.error.constraint : undefined,
        hasOrphanLogin,
      }));

    const failed = seen.findIndex(({ constraint }) => constraint === "employees_id_fkey");

    expect(seen[failed]).toEqual({ sqlstate: "23503", constraint: "employees_id_fkey", hasOrphanLogin: true });
    expect(seen.slice(0, failed).map(({ hasOrphanLogin }) => hasOrphanLogin)).toContain(false);
  });

  test("records null for a function that returns nothing, and an error without the fields it lacks", async () => {
    const { calls } = await record("delete_role");
    const outcomes = calls.filter(({ fn }) => fn === "delete_role").map(({ outcome, changes }) => ({ outcome, hasChanges: changes.length > 0 }));

    expect(outcomes).toContainEqual({ outcome: { kind: "ok", result: null }, hasChanges: true });

    expect(outcomes).toContainEqual({
      outcome: { kind: "error", error: { sqlstate: "PGRST", message: expect.stringContaining("role.in_use"), detail: expect.any(String) } },
      hasChanges: false,
    });
  });
});

describe("recordFile", () => {
  test("throws when a file stops, except for the file of the legacy tables", async () => {
    const url = await makeCopy();
    const stopped = { url, script: "select 1 / 0", triggerCount: 0 };

    await expect(recordFile({ ...stopped, file: "other.test.sql" })).rejects.toThrow("other.test.sql stopped: division by zero");
    await expect(recordFile({ ...stopped, file: "legacy_v0.test.sql" })).resolves.toEqual({ states: new Map(), calls: [] });
  });
});

describe("installPgtap", () => {
  test("installs pgTAP in schema extensions", async () => {
    const url = await makeCopy();
    const db = openDb(url);
    onTestFinished(() => db.destroy());
    await installPgtap(db);

    const { rows } = await db.transaction().execute(async (trx) => {
      await sql`set local search_path = extensions`.execute(trx);
      const planned = await sql`select extensions.plan(1)`.execute(trx);

      return planned;
    });

    expect(rows).toEqual([{ plan: "1..1" }]);
  });

  test("reads it from a package of one exact version", () => {
    expect(packageJson.devDependencies["@electric-sql/pglite-pgtap"]).toBe("0.1.4");
  });
});
