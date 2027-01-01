import { request } from "node:http";
import { describe, expect, onTestFinished, test } from "vitest";
import { buildApp } from "../../../app.ts";
import { DEVICE_LOGINS_AT_ONCE } from "../../../constants/auth.ts";
import { createPool } from "../../../db/createPool.ts";
import { UNUSED_FILES_DIR } from "../../unit/support/unusedFilesDir.ts";
import { attemptLogIn } from "../support/attemptLogIn.ts";
import { holdTransaction } from "../support/holdTransaction.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { openSeededDb } from "../support/openSeededDb.ts";
import { postLogin } from "../support/postLogin.ts";
import { SEEDED_PASSWORD } from "../support/seededPassword.ts";
import { startDbProxy } from "../support/startDbProxy.ts";
import { waitForLockWait } from "../support/waitForLockWait.ts";

const readStatusCode = async (app: ReturnType<typeof buildApp>) => {
  const { statusCode } = await postLogin({ app, username: "cashier" });

  return statusCode;
};

const fillPlaces = (app: ReturnType<typeof buildApp>) => Promise.all(Array.from({ length: DEVICE_LOGINS_AT_ONCE }, () => readStatusCode(app)));

const everyPlace = (statusCode: number) => Array.from({ length: DEVICE_LOGINS_AT_ONCE }, () => statusCode);

const FLOOD_SIZE = 30;

const countStatus = (statusCodes: number[], wanted: number) => statusCodes.filter((statusCode) => statusCode === wanted).length;

describe("one device that floods the login", () => {
  test("has three checked and the rest refused while another device logs in", async () => {
    const { app, close } = await openSeededApp();
    onTestFinished(close);

    const flood = Array.from({ length: FLOOD_SIZE }, (_, index) =>
      postLogin({ app, username: `flood-${index}`, password: "wrong", remoteAddress: "10.0.0.1" })
    );
    const other = postLogin({ app, username: "cashier", remoteAddress: "10.0.0.2" });
    const [responses, otherResponse] = await Promise.all([Promise.all(flood), other]);

    const statusCodes = responses.map(({ statusCode }) => statusCode);
    expect(otherResponse.statusCode).toBe(204);
    expect(countStatus(statusCodes, 401)).toBe(DEVICE_LOGINS_AT_ONCE);
    expect(countStatus(statusCodes, 429)).toBe(FLOOD_SIZE - DEVICE_LOGINS_AT_ONCE);
  });
});

describe("the login places of a device after a dropped connection", () => {
  test("are free again after the database connection is cut", async () => {
    const { url, db } = await openSeededDb();
    const proxy = await startDbProxy(url);
    const app = buildApp({ pool: createPool(proxy.url), filesDir: UNUSED_FILES_DIR });

    onTestFinished(async () => {
      proxy.close();
      await app.close();
      await db.destroy();
    });

    const cutOff: Promise<number>[] = [];

    for (let place = 0; place < DEVICE_LOGINS_AT_ONCE; place += 1) {
      const reachedDatabase = proxy.holdNextQuery();
      cutOff.push(readStatusCode(app));
      await reachedDatabase;
    }

    const whileHeld = await readStatusCode(app);
    proxy.cut();
    const failed = await Promise.all(cutOff);
    const after = await fillPlaces(app);

    expect(whileHeld).toBe(429);
    expect(failed).toEqual(everyPlace(500));
    expect(after).toEqual(everyPlace(204));
  });

  test("stay taken when the clients close their sockets and are free once the server has finished", async () => {
    const { app, db, close } = await openSeededApp();
    onTestFinished(close);
    await attemptLogIn({ db, username: "cashier" });

    const answered: number[] = [];
    const finished = Promise.withResolvers<void>();

    app.addHook("onSend", async (_request, reply) => {
      if (reply.statusCode === 429) {
        return;
      }

      answered.push(reply.statusCode);

      if (answered.length === DEVICE_LOGINS_AT_ONCE) {
        finished.resolve();
      }
    });

    const hungUp: Promise<unknown>[] = [];
    app.server.on("connection", (socket) => hungUp.push(new Promise((resolve) => socket.on("close", resolve))));
    const origin = await app.listen({ port: 0, host: "127.0.0.1" });
    const held = await holdTransaction(db);
    await held.selectFrom("employees").select("id").where("username", "=", "cashier").forUpdate().execute();

    const clients = Array.from({ length: DEVICE_LOGINS_AT_ONCE }, () => {
      const client = request(`${origin}/api/auth/login`, { method: "POST", agent: false, headers: { "content-type": "application/json" } });
      client.on("error", () => {});
      client.end(JSON.stringify({ username: "cashier", password: SEEDED_PASSWORD }));

      return client;
    });

    const isWaiting = await waitForLockWait({ db, isSettled: () => answered.length > 0, waiters: DEVICE_LOGINS_AT_ONCE });

    for (const client of clients) {
      client.destroy();
    }

    await Promise.all(hungUp);
    const whileWorking = await readStatusCode(app);
    await held.commit().execute();
    await finished.promise;
    const dropped = [...answered];
    const after = await fillPlaces(app);

    expect(isWaiting).toBe(true);
    expect(hungUp).toHaveLength(DEVICE_LOGINS_AT_ONCE);
    expect(whileWorking).toBe(429);
    expect(dropped).toEqual(everyPlace(204));
    expect(after).toEqual(everyPlace(204));
  });
});
