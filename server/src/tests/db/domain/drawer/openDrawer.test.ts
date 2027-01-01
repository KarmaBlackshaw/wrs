import { afterAll, beforeAll, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let cookies: Record<string, string>;

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  cookies = await logInCookies({ app, username: "owner" });
});

afterAll(async () => {
  await seeded.close();
});

test("two opens by one cashier leave one drawer", async () => {
  const { app, db } = seeded;
  const held = await holdTransaction(db);
  await held.selectFrom("employees").select("id").where("id", "=", ownerId).forUpdate().execute();
  const open = () => postRpc({ app, cookies, fn: "open_drawer", payload: { body: { openingCash: 500 } } });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: open, second: open });

  const sessions = await db.selectFrom("drawer_sessions").select("id").where("cashier_id", "=", ownerId).where("closed_at", "is", null).execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "drawer.open_exists", details: { drawerSessionId: sessions[0]?.id } });
  expect(sessions).toHaveLength(1);
});
