import type { TCustomerStatus } from "@wrs/contract/customer";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { previewDistribution } from "../../../../domain/customer/previewDistribution.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { setActive } from "../../support/setActive.ts";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let rider1Id: string;
let rider2Id: string;
let multiId: string;
let helperId: string;
let customerCount = 0;

const addCustomer = async ({ riderId, status }: { riderId?: string; status?: TCustomerStatus } = {}) => {
  customerCount += 1;
  const id = `7a1e0c52-0b0d-4c1e-9d3a-5f00000019${String(customerCount).padStart(2, "0")}`;
  await insertCustomer({ db: seeded.db, id, riderId, status });

  return id;
};

const preview = ({ customerIds, riderIds, actorId = ownerId }: { customerIds: string[]; riderIds: string[]; actorId?: string }) =>
  runHandler({ db: seeded.db, actorId, run: (ctx) => previewDistribution(ctx, { body: { customerIds, riderIds } }) });

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  rider1Id = await readEmployeeId({ db: seeded.db, username: "rider1" });
  rider2Id = await readEmployeeId({ db: seeded.db, username: "rider2" });
  multiId = await readEmployeeId({ db: seeded.db, username: "multi" });
  helperId = await readEmployeeId({ db: seeded.db, username: "helper" });
});

beforeEach(async () => {
  await seeded.db.updateTable("customers").set({ rider_id: null }).execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the rider with the fewest customers wins and the count grows", async () => {
  await addCustomer({ riderId: rider1Id });
  await addCustomer({ riderId: rider1Id });
  await addCustomer({ riderId: multiId });
  const customerIds = [await addCustomer(), await addCustomer(), await addCustomer()];

  const proposal = await preview({ customerIds, riderIds: [rider1Id, rider2Id, multiId] });

  expect(proposal.map(({ toRiderId }) => toRiderId)).toEqual([rider2Id, rider2Id, multiId]);
});

test("a tie goes to the first rider in the list, and a rider listed twice counts once", async () => {
  const customerIds = [await addCustomer(), await addCustomer(), await addCustomer(), await addCustomer()];

  const proposal = await preview({ customerIds, riderIds: [multiId, rider1Id, multiId] });

  expect(proposal.map(({ toRiderId }) => toRiderId)).toEqual([multiId, rider1Id, multiId, rider1Id]);
});

test("a customer never goes to the rider they have; with one rider it is refused with his name", async () => {
  const customerId = await addCustomer({ riderId: rider1Id });
  await addCustomer({ riderId: rider2Id });
  await addCustomer({ riderId: rider2Id });

  const proposal = await preview({ customerIds: [customerId], riderIds: [rider1Id, rider2Id] });
  const refused = preview({ customerIds: [customerId], riderIds: [rider1Id] });

  expect(proposal).toEqual([{ customerId, customerName: "Ana Cruz", fromRiderName: "Mario Cruz", toRiderId: rider2Id, toRiderName: "Ramil Bautista" }]);

  await expect(refused).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "reference.not_found", message: "Mario Cruz already has this customer.", details: { field: "riderIds", riderId: rider1Id } },
  });
});

test("the asker, in capitals, is refused before an unknown rider", async () => {
  const askerId = "7a1e0c52-0b0d-4c1e-9d3a-5fabcdef1901";
  const unknownId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001999";

  await insertEmployee({ db: seeded.db, id: askerId, roleId: BUILTIN_ROLE_IDS.owner });

  const call = preview({ customerIds: [unknownId], riderIds: [unknownId, askerId.toUpperCase()], actorId: askerId });

  await expect(call).rejects.toMatchObject({ statusCode: 422, body: { details: { field: "riderIds", riderId: askerId } } });
});

test("pending customers count", async () => {
  await addCustomer({ riderId: rider1Id, status: "pending" });
  await addCustomer({ riderId: rider1Id, status: "pending" });
  await addCustomer({ riderId: rider2Id, status: "active" });
  const customerId = await addCustomer();

  const proposal = await preview({ customerIds: [customerId], riderIds: [rider1Id, rider2Id] });

  expect(proposal.map(({ toRiderId }) => toRiderId)).toEqual([rider2Id]);
});

test("the old rider keeps the count, a repeated customer gets two proposals, and capitals are read", async () => {
  const riderId = "7a1e0c52-0b0d-4c1e-9d3a-5fabcdef1902";
  await insertEmployee({ db: seeded.db, id: riderId, roleId: BUILTIN_ROLE_IDS.rider });
  await setActive({ db: seeded.db, employeeId: helperId, isActive: false });
  const movedId = await addCustomer({ riderId });
  const freeId = await addCustomer();
  const leftId = await addCustomer({ riderId: helperId });

  const proposal = await preview({ customerIds: [movedId.toUpperCase(), freeId, freeId, leftId], riderIds: [rider2Id, riderId.toUpperCase()] });

  expect(proposal.map(({ customerId, fromRiderName, toRiderId }) => [customerId, fromRiderName, toRiderId])).toEqual([
    [movedId, "Asa King", rider2Id],
    [freeId, null, rider2Id],
    [freeId, null, riderId],
    [leftId, "Fernando Dela Cruz", rider2Id],
  ]);
});

test("a bad rider is refused before an unknown customer, and an unknown customer before the same rider", async () => {
  const firstUnknownId = "7a1e0c52-0b0d-4c1e-9d3a-5fffffff1903";
  const lowerUnknownId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001900";
  const takenId = await addCustomer({ riderId: rider1Id });
  const freeId = await addCustomer();

  const badRider = preview({ customerIds: [firstUnknownId], riderIds: [rider1Id, helperId] });
  await expect(badRider).rejects.toMatchObject({ statusCode: 422, body: { details: { field: "riderIds", riderId: helperId } } });
  const unknown = preview({ customerIds: [takenId, firstUnknownId, lowerUnknownId], riderIds: [rider1Id] });

  await expect(unknown).rejects.toMatchObject({
    statusCode: 422,
    body: { message: "The selected customer does not exist.", details: { field: "customerIds", customerId: firstUnknownId } },
  });

  const partly = preview({ customerIds: [freeId, takenId], riderIds: [rider1Id] });
  await expect(partly).rejects.toMatchObject({ statusCode: 422, body: { message: "Mario Cruz already has this customer." } });
});
