import { expect, onTestFinished, test } from "vitest";
import { holdConsumable } from "../../support/holdConsumable.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000351";

test("an update waits for an entry that is being added", async () => {
  const { app, db, close } = await openSeededApp();
  onTestFinished(close);
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Cap" });
  const cookies = await logInCookies({ app, username: "owner" });
  const held = await holdConsumable({ db, id: CONSUMABLE_ID });

  const call = startTracked(() => postRpc({ app, cookies, fn: "update_consumable", payload: { id: CONSUMABLE_ID, body: { name: "Lid" } } }));

  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  const response = await call.result;

  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(200);
});
