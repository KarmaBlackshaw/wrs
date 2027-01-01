import { createHash } from "node:crypto";
import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";
import { SESSION_COOKIE } from "../../../constants/auth.ts";
import { createDb, type TDatabase } from "../../../db/createDb.ts";
import { defineRpc } from "../../../rpc/defineRpc.ts";
import type { TRpcRegistry } from "../../../rpc/index.ts";
import { rpcRoutes } from "../../../routes/rpc.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { postRpc, type TPostRpcCall } from "../support/postRpc.ts";
import { readEmployeeId } from "../support/readEmployeeId.ts";
import { readPasswordHash } from "../support/readPasswordHash.ts";
import { SEEDED_PASSWORD } from "../support/seededPassword.ts";
import { toEmployeeBody } from "../support/toEmployeeBody.ts";

const WRONG_PASSWORD = "not-the-password-7x";

const TOY_FAILURE = "The toy statement failed.";

const WRITE_FAILURE = "The credentials write failed.";

const BCRYPT_HASH = /\$2[aby]\$\d{2}\$/;

const STAFF_PASSWORDS = {
  created: "created-secret-1k",
  changed: "changed-secret-2k",
  duplicate: "duplicate-secret-3k",
  failedCreate: "failed-create-secret-4k",
  failedChange: "failed-change-secret-5k",
};

const TOY_REGISTRY: TRpcRegistry = {
  get_offline_functions: defineRpc(
    { args: z.strictObject({ secret: z.string() }), result: z.null() },
    {
      access: { kind: "signedIn", reason: "A test entry." },
      handle: async ({ trx }, { secret }) => {
        await sql`select public.raise_detail(${secret})`.execute(trx);

        return null;
      },
    }
  ),
};

const lines: string[] = [];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let db: Kysely<TDatabase>;

const post = ({ url, payload, cookies = {} }: { url: string; payload: object | string; cookies?: Record<string, string> }) =>
  seeded.app.inject({ method: "POST", url, payload, cookies, headers: { "content-type": "application/json" } });

const postLogin = (payload: object | string) => post({ url: "/api/auth/login", payload });

beforeAll(async () => {
  seeded = await openSeededApp({ logger: { level: "trace", stream: { write: (line) => void lines.push(line) } } });
  db = seeded.db;
  seeded.app.register(rpcRoutes, { prefix: "/toy", db: createDb(seeded.pool), registry: TOY_REGISTRY });

  await sql`
    create function public.raise_detail(secret text) returns void language plpgsql as
    $$ begin raise exception using message = ${sql.lit(TOY_FAILURE)}, detail = secret; end $$
  `.execute(db);
});

afterAll(async () => {
  await seeded.close();
});

describe("passwords and session tokens", () => {
  test("appear in no log line and no body, and sessions keeps only the SHA-256 of a token", async () => {
    const wrong = await postLogin({ username: "owner", password: WRONG_PASSWORD });
    const malformed = await postLogin(`{"username":"owner","password":"${SEEDED_PASSWORD}"`);
    const login = await postLogin({ username: "owner", password: SEEDED_PASSWORD });
    const token = login.cookies.find(({ name }) => name === SESSION_COOKIE)?.value ?? "";
    const cookies = { [SESSION_COOKIE]: token };
    const me = await post({ url: "/api/rpc/get_me", payload: {}, cookies });
    const session = await db.selectFrom("sessions").select("token_hash").executeTakeFirstOrThrow();

    const ownerId = await readEmployeeId({ db, username: "owner" });
    const passwordHash = await readPasswordHash({ db, employeeId: ownerId });
    const tokenHash = createHash("sha256").update(token).digest();
    const secrets = [SEEDED_PASSWORD, WRONG_PASSWORD, token, tokenHash.toString("hex"), tokenHash.toString("base64"), passwordHash];

    const failed = await post({ url: "/toy/get_offline_functions", payload: { secret: secrets.join(" ") }, cookies });
    const logout = await post({ url: "/api/auth/logout", payload: {}, cookies });
    const after = await post({ url: "/api/rpc/get_me", payload: {}, cookies });

    const responses = [wrong, malformed, login, me, failed, logout, after];
    const log = lines.join("");
    const bodies = responses.map((response) => response.body).join("");
    expect(responses.map((response) => response.statusCode)).toEqual([401, 400, 204, 200, 500, 204, 401]);
    expect(token).toHaveLength(43);
    expect(session.token_hash).toEqual(tokenHash);
    expect(log).toContain("request failed");
    expect(log).toContain(TOY_FAILURE);
    expect(secrets.filter((secret) => log.includes(secret))).toEqual([]);
    expect(secrets.filter((secret) => bodies.includes(secret))).toEqual([]);
    expect(log).not.toContain(JSON.stringify([...tokenHash]));
  });

  test("stay out of every log line and body when staff passwords are written, refused or fail to be written", async () => {
    const cookies = await logInCookies({ app: seeded.app, username: "owner" });
    const call = (rpc: TPostRpcCall) => postRpc({ app: seeded.app, cookies, ...rpc });
    const create = (username: string, password: string) => call({ fn: "create_employee", payload: { body: toEmployeeBody({ username, password }) } });
    const change = (id: string, password: string) => call({ fn: "set_employee_password", payload: { id, body: { password } } });

    const created = await create("secretive", STAFF_PASSWORDS.created);
    const employeeId = await readEmployeeId({ db, username: "secretive" });
    const createdHash = await readPasswordHash({ db, employeeId });
    const changed = await change(employeeId, STAFF_PASSWORDS.changed);
    const changedHash = await readPasswordHash({ db, employeeId });
    const duplicate = await create("secretive", STAFF_PASSWORDS.duplicate);

    await sql`
      create function public.refuse_credentials() returns trigger language plpgsql as
      $$ begin raise exception using message = ${sql.lit(WRITE_FAILURE)}, detail = new.password_hash; end $$
    `.execute(db);

    await sql`
      create trigger refuse_credentials before insert or update on public.employee_credentials
      for each row execute function public.refuse_credentials()
    `.execute(db);

    const failedCreate = await create("unwritten", STAFF_PASSWORDS.failedCreate);
    const failedChange = await change(employeeId, STAFF_PASSWORDS.failedChange);

    const responses = [created, changed, duplicate, failedCreate, failedChange];
    const log = lines.join("");
    const bodies = responses.map((response) => response.body).join("");
    const secrets = [...Object.values(STAFF_PASSWORDS), createdHash, changedHash];
    expect(responses.map((response) => response.statusCode)).toEqual([200, 200, 409, 500, 500]);
    expect(log.split(WRITE_FAILURE).length).toBeGreaterThan(2);
    expect(secrets.filter((secret) => log.includes(secret))).toEqual([]);
    expect(secrets.filter((secret) => bodies.includes(secret))).toEqual([]);
    expect(BCRYPT_HASH.test(log)).toBe(false);
    expect(BCRYPT_HASH.test(bodies)).toBe(false);
  });
});
