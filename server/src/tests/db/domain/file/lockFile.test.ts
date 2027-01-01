import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { lockFile } from "../../../../domain/file/lockFile.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000a01";

const OTHER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000a02";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

beforeAll(async () => {
  seeded = await openSeededDb();
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("lockFile", () => {
  test("a second transaction for the same id waits until the first one ends", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);
    await lockFile(held, ID);

    const second = startTracked(() => db.transaction().execute((trx) => lockFile(trx, ID)));
    const isWaiting = await waitForLockWait({ db, isSettled: second.isSettled });

    expect(isWaiting).toBe(true);
    expect(second.isSettled()).toBe(false);

    await held.commit().execute();
    await second.result;

    expect(second.isSettled()).toBe(true);
  });

  test("a different id does not wait", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);
    await lockFile(held, ID);

    const second = startTracked(() => db.transaction().execute((trx) => lockFile(trx, OTHER_ID)));
    await second.result;

    expect(second.isSettled()).toBe(true);
    await held.rollback().execute();
  });

  test("the lock ends with a rollback", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);
    await lockFile(held, ID);

    const second = startTracked(() => db.transaction().execute((trx) => lockFile(trx, ID)));
    const isWaiting = await waitForLockWait({ db, isSettled: second.isSettled });

    expect(isWaiting).toBe(true);

    await held.rollback().execute();
    await second.result;

    expect(second.isSettled()).toBe(true);
  });
});
