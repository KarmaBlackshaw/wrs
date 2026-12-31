import { createHash } from "node:crypto";
import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { TDatabase } from "../../../../db/createDb.ts";
import { createSession } from "../../../../domain/auth/createSession.ts";
import { endSessions } from "../../../../domain/auth/endSessions.ts";
import { findSession } from "../../../../domain/auth/findSession.ts";
import { logOut } from "../../../../domain/auth/logOut.ts";
import { ageSessions } from "../../support/ageSessions.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readLastUsed } from "../../support/readLastUsed.ts";
import { setActive } from "../../support/setActive.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const PARALLEL_CALLS = 5;

let db: Kysely<TDatabase>;

const startSession = async (username: string) => {
  const employeeId = await readEmployeeId({ db, username });
  const token = await db.transaction().execute((trx) => createSession(trx, employeeId));

  return { employeeId, token };
};

const recordSessionWrites = async () => {
  await sql`create table public.session_writes (at timestamptz not null default now())`.execute(db);

  await sql`
    create function public.record_session_write() returns trigger language plpgsql
    as $$ begin insert into public.session_writes default values; return new; end $$
  `.execute(db);

  await sql`
    create trigger record_session_write after update on public.sessions for each row execute function public.record_session_write()
  `.execute(db);
};

beforeAll(async () => {
  const seeded = await openSeededDb();
  db = seeded.db;
});

beforeEach(async () => {
  await db.deleteFrom("sessions").execute();
});

afterAll(async () => {
  await db.destroy();
});

describe("findSession", () => {
  test("finds a session by its token and stores only the SHA-256 of it", async () => {
    const { employeeId, token } = await startSession("owner");

    const session = await findSession(db, token);

    const tokenHash = createHash("sha256").update(token).digest();
    const { rows } = await sql<{ row: string }>`select to_jsonb(s)::text as row from public.sessions s`.execute(db);
    expect(session).toEqual({ employeeId, tokenHash });
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.row).toContain(tokenHash.toString("hex"));
    expect(rows[0]?.row).not.toContain(token);
    expect(rows[0]?.row).not.toContain(Buffer.from(token).toString("hex"));
    expect(rows[0]?.row).not.toContain(Buffer.from(token, "base64url").toString("hex"));
  });

  test("refuses a token that has no session", async () => {
    await startSession("owner");

    const session = await findSession(db, "unknown-token");

    expect(session).toBeUndefined();
  });

  test("accepts a session unused for 30 days minus a minute", async () => {
    const { employeeId, token } = await startSession("owner");
    await ageSessions({ db, interval: "30 days -1 minute" });

    const session = await findSession(db, token);

    expect(session?.employeeId).toBe(employeeId);
  });

  test("refuses a session unused for 30 days plus a minute and leaves it untouched", async () => {
    const { token } = await startSession("owner");
    await ageSessions({ db, interval: "30 days 1 minute" });
    const before = await readLastUsed(db);

    const session = await findSession(db, token);

    const after = await readLastUsed(db);
    expect(session).toBeUndefined();
    expect(after).toEqual(before);
  });

  test("leaves last_used_at alone 59 minutes after the last use", async () => {
    const { token } = await startSession("owner");
    await ageSessions({ db, interval: "59 minutes" });
    const before = await readLastUsed(db);

    await findSession(db, token);

    const after = await readLastUsed(db);
    expect(after).toEqual(before);
  });

  test("writes last_used_at 61 minutes after the last use", async () => {
    const { token } = await startSession("owner");
    await ageSessions({ db, interval: "61 minutes" });
    const before = await readLastUsed(db);

    await findSession(db, token);

    const after = await readLastUsed(db);
    expect(after.getTime() - before.getTime()).toBeGreaterThan(60 * 60 * 1000);
  });

  test("writes last_used_at once when parallel calls find it due", async () => {
    const { employeeId, token } = await startSession("owner");
    await ageSessions({ db, interval: "61 minutes" });
    await recordSessionWrites();
    const held = await holdTransaction(db);
    await held.selectFrom("sessions").select("employee_id").forUpdate().execute();
    const calls = startTracked(() => Promise.all(Array.from({ length: PARALLEL_CALLS }, () => findSession(db, token))));

    const isBlocked = await waitForLockWait({ db, isSettled: calls.isSettled, waiters: PARALLEL_CALLS });
    await held.commit().execute();
    const sessions = await calls.result;

    const { rows } = await sql`select 1 from public.session_writes`.execute(db);
    expect(isBlocked).toBe(true);
    expect(sessions.map((session) => session?.employeeId)).toEqual(Array.from({ length: PARALLEL_CALLS }, () => employeeId));
    expect(rows).toHaveLength(1);
  });

  test("renews one session and leaves another person's session unchanged", async () => {
    const { token } = await startSession("owner");
    const other = await startSession("cashier");
    await ageSessions({ db, interval: "61 minutes" });
    const readOther = () => db.selectFrom("sessions").select("last_used_at").where("employee_id", "=", other.employeeId).executeTakeFirstOrThrow();
    const before = await readOther();

    await findSession(db, token);

    const after = await readOther();
    expect(after).toEqual(before);
  });

  test("finds the session of an employee who is inactive", async () => {
    const { employeeId, token } = await startSession("helper");
    await setActive({ db, employeeId, isActive: false });

    const session = await findSession(db, token);

    expect(session?.employeeId).toBe(employeeId);
  });

  test("refuses the token after logOut and keeps the other session", async () => {
    const first = await startSession("owner");
    const second = await startSession("owner");
    const session = await findSession(db, first.token);

    await logOut(db, session?.tokenHash ?? Buffer.alloc(0));

    const loggedOut = await findSession(db, first.token);
    const kept = await findSession(db, second.token);
    expect(loggedOut).toBeUndefined();
    expect(kept?.employeeId).toBe(second.employeeId);
  });

  test("refuses every token of an employee after endSessions and no other", async () => {
    const first = await startSession("owner");
    const second = await startSession("owner");
    const other = await startSession("cashier");

    await db.transaction().execute((trx) => endSessions(trx, first.employeeId));

    const firstSession = await findSession(db, first.token);
    const secondSession = await findSession(db, second.token);
    const otherSession = await findSession(db, other.token);
    expect(firstSession).toBeUndefined();
    expect(secondSession).toBeUndefined();
    expect(otherSession?.employeeId).toBe(other.employeeId);
  });
});
