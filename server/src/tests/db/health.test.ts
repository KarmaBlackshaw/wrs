import { setTimeout as sleep } from "node:timers/promises";
import { sql } from "kysely";
import { describe, expect, inject, test } from "vitest";
import { buildApp } from "../../app.ts";
import { createPool } from "../../db/createPool.ts";
import { UNUSED_FILES_DIR } from "../unit/support/unusedFilesDir.ts";
import { openOwnDb } from "./support/openOwnDb.ts";

const CLOSE_WAIT_MS = 500;

describe("health on a real database", () => {
  test("answers 200 and adds no log line, and close waits for a busy connection before it ends the pool", async () => {
    const lines: string[] = [];
    const pool = createPool(inject("nodeUrl"));
    const app = buildApp({ pool, filesDir: UNUSED_FILES_DIR, logger: { stream: { write: (line) => void lines.push(line) } } });

    const response = await app.inject({ url: "/api/health" });
    const busy = await pool.connect();

    const closing = (async () => {
      await app.close();

      return "closed";
    })();

    const whileBusy = await Promise.race([closing, sleep(CLOSE_WAIT_MS, "still closing")]);
    busy.release();
    await closing;

    expect(whileBusy).toBe("still closing");
    expect(pool.ended).toBe(true);
    expect(pool.totalCount).toBe(0);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(lines).toEqual([]);
  });
});

describe("type parsers on a real pool", () => {
  test("reads int8 and numeric as numbers and date as a string, also in arrays", async () => {
    const db = openOwnDb(inject("nodeUrl"));

    const { rows } = await sql`
      select
        41::int8 as big,
        1.50::numeric as amount,
        '2026-01-02'::date as day,
        array[1, 2]::int8[] as bigs,
        array[1.50, 2]::numeric[] as amounts,
        array['2026-01-02']::date[] as days
    `.execute(db);

    expect(rows).toEqual([{ big: 41, amount: 1.5, day: "2026-01-02", bigs: [1, 2], amounts: [1.5, 2], days: ["2026-01-02"] }]);
  });

  test("rejects an unsafe int8 and the pool still answers", async () => {
    const db = openOwnDb(inject("nodeUrl"));

    const unsafe = sql`select 9007199254740993::int8 as big`.execute(db);

    await expect(unsafe).rejects.toThrow(RangeError);
    const { rows } = await sql`select 1 as one`.execute(db);
    expect(rows).toEqual([{ one: 1 }]);
  });
});
