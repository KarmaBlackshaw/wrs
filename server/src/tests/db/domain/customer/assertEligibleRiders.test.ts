import { afterAll, beforeAll, expect, test } from "vitest";
import { assertEligibleRiders } from "../../../../domain/customer/assertEligibleRiders.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { setActive } from "../../support/setActive.ts";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let rider1Id: string;
let rider2Id: string;
let cashierId: string;
let helperId: string;

const check = (riderIds: string[]) =>
  runHandler({ db: seeded.db, actorId: ownerId, run: (ctx) => assertEligibleRiders(ctx.trx, { riderIds, field: "riderIds" }) });

const toRefusal = (riderId: string) => ({ statusCode: 422, body: { code: "reference.not_found", details: { field: "riderIds", riderId } } });

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  rider1Id = await readEmployeeId({ db: seeded.db, username: "rider1" });
  rider2Id = await readEmployeeId({ db: seeded.db, username: "rider2" });
  cashierId = await readEmployeeId({ db: seeded.db, username: "cashier" });
  helperId = await readEmployeeId({ db: seeded.db, username: "helper" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the first rider who cannot drive is named, in list order: inactive, without the permission, unknown", async () => {
  const unknownId = "7a1e0c52-0b0d-4c1e-9d3a-5fabcdef2001";

  await expect(check([rider1Id, rider2Id])).resolves.toBeUndefined();
  await expect(check([rider1Id, helperId, cashierId])).rejects.toMatchObject(toRefusal(helperId));
  await expect(check([unknownId.toUpperCase(), cashierId])).rejects.toMatchObject(toRefusal(unknownId));

  await setActive({ db: seeded.db, employeeId: rider2Id, isActive: false });

  await expect(check([rider1Id, rider2Id, cashierId])).rejects.toMatchObject(toRefusal(rider2Id));

  await seeded.db.insertInto("employee_permission_overrides").values({ employee_id: rider1Id, permission: "trips.drive", effect: "remove" }).execute();

  await expect(check([rider1Id])).rejects.toMatchObject(toRefusal(rider1Id));
});
