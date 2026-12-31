import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import { SESSION_COOKIE } from "../../../constants/auth.ts";
import type { TDatabase } from "../../../db/createDb.ts";
import { toOracleSession } from "../../parity/run/toOracleSession.ts";
import { openDb } from "../support/openDb.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { postLogin } from "../support/postLogin.ts";
import { readEmployeeId } from "../support/readEmployeeId.ts";
import { toCookies } from "../support/toCookies.ts";

const USERNAMES = ["owner", "cashier", "rider1", "rider2", "washer", "helper", "multi"];

const ORACLE_NOW = "2026-01-01T00:00:00Z";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let oracle: Kysely<TDatabase>;

const readOracleMe = async (username: string) => {
  const id = await readEmployeeId({ db: oracle, username });
  const { role, settings } = toOracleSession({ actorId: id, now: ORACLE_NOW, mode: "" });

  const me = await oracle.transaction().execute(async (trx) => {
    for (const [name, value] of Object.entries(settings)) {
      await sql`select set_config(${name}, ${value}, true)`.execute(trx);
    }

    await sql`set local role ${sql.id(role)}`.execute(trx);
    const { result } = await trx.selectNoFrom(sql<unknown>`to_jsonb(api.get_me())`.as("result")).executeTakeFirstOrThrow();

    return result;
  });

  return me;
};

beforeAll(async () => {
  seeded = await openSeededApp();
  oracle = openDb(inject("oracleUrl"));
});

afterAll(async () => {
  await seeded.close();
  await oracle.destroy();
});

describe("POST /api/auth/login", () => {
  test.each(USERNAMES)("logs %s in, and get_me then answers as the old SQL does", async (username) => {
    const login = await postLogin({ app: seeded.app, username });
    const cookies = toCookies(login);

    const me = await seeded.app.inject({ method: "POST", url: "/api/rpc/get_me", payload: {}, cookies });

    const oracleMe = await readOracleMe(username);
    expect(login.statusCode).toBe(204);
    expect(login.body).toBe("");
    expect(Object.keys(cookies)).toEqual([SESSION_COOKIE]);
    expect(me.statusCode).toBe(200);
    expect(me.headers["content-type"]).toBe("application/json; charset=utf-8");
    expect(me.json()).toEqual(oracleMe);
  });

  test.each([
    { name: "a body over 4 KiB", payload: { username: "owner", password: "x".repeat(4_096) }, statusCode: 413, message: "The request is too large." },
    { name: "a body without a password", payload: { username: "owner" }, statusCode: 400, message: "The request is invalid." },
  ])("refuses $name and sets no cookie", async ({ payload, statusCode, message }) => {
    const login = await seeded.app.inject({ method: "POST", url: "/api/auth/login", payload });

    expect(login.statusCode).toBe(statusCode);
    expect(login.json()).toEqual({ code: "validation", message });
    expect(login.cookies).toEqual([]);
  });
});
