import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { SESSION_COOKIE } from "../../../constants/auth.ts";
import type { TDatabase } from "../../../db/createDb.ts";
import { holdTransaction } from "../support/holdTransaction.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openSeededApp } from "../support/openSeededApp.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let db: Kysely<TDatabase>;

const post = ({ url, payload = {}, cookies }: { url: string; payload?: object; cookies?: Record<string, string> }) =>
  seeded.app.inject({ method: "POST", url, payload, cookies });

beforeAll(async () => {
  seeded = await openSeededApp();
  db = seeded.db;
});

afterAll(async () => {
  await seeded.close();
});

describe("POST /api/auth/logout", () => {
  test("keeps the cookie and the session when the request is invalid", async () => {
    const cookies = await logInCookies({ app: seeded.app, username: "cashier" });

    const logout = await post({ url: "/api/auth/logout", payload: { extra: 1 }, cookies });

    const me = await post({ url: "/api/rpc/get_me", cookies });
    expect(logout.statusCode).toBe(400);
    expect(logout.cookies).toEqual([]);
    expect(me.statusCode).toBe(200);
  });

  test("keeps the cookie when the database is busy, so a second try logs out", async () => {
    const cookies = await logInCookies({ app: seeded.app, username: "owner" });
    const held = await holdTransaction(db);
    await held.selectFrom("sessions").select("employee_id").forUpdate().execute();

    const busy = await post({ url: "/api/auth/logout", cookies });
    await held.rollback().execute();
    const again = await post({ url: "/api/auth/logout", cookies });

    expect(busy.statusCode).toBe(503);
    expect(busy.cookies).toEqual([]);
    expect(again.statusCode).toBe(204);
    expect(again.cookies).toMatchObject([{ name: SESSION_COOKIE, value: "" }]);
  });

  test("clears the cookie of a session that has ended", async () => {
    const cookies = await logInCookies({ app: seeded.app, username: "rider1" });
    await post({ url: "/api/auth/logout", cookies });

    const logout = await post({ url: "/api/auth/logout", cookies });

    expect(logout.statusCode).toBe(401);
    expect(logout.cookies).toMatchObject([{ name: SESSION_COOKIE, value: "" }]);
  });
});
