import type { TContainerReturnBody } from "@wrs/contract/container";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { countCounterRows } from "../../support/countCounterRows.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { insertContainerLoan } from "../../support/insertContainerLoan.ts";
import { openCounter } from "../../support/openCounter.ts";
import { postRpc } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";

const UNKNOWN_ID = "abcdef00-0b0d-4c1e-9d3a-5f0000000001";

let counter: Awaited<ReturnType<typeof openCounter>>;

const send = (fn: "quote_container_return" | "commit_container_return", body: TContainerReturnBody) =>
  postRpc({ app: counter.app, cookies: counter.owner.cookies, fn, payload: { body } });

beforeAll(async () => {
  counter = await openCounter();
});

beforeEach(async () => {
  await resetCounter(counter);
});

afterAll(async () => {
  await counter.close();
});

test("a quote and its save give the same answer, and the quote writes nothing", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 2 });
  await insertContainerLoan({ db, customerId, containerType: "slim", qty: 1, isFull: false });
  await insertDepositEntry({ db, customerId, amount: 30_000 });
  await insertDepositEntry({ db, customerId, amount: 20_000, containerType: "slim" });

  const body: TContainerReturnBody = {
    customerId,
    lines: [
      { containerType: "slim", qty: 1 },
      { containerType: "round", qty: 2 },
    ],
  };
  const before = await countCounterRows(db);

  const quoted = await send("quote_container_return", body);

  const after = await countCounterRows(db);
  const saved = await send("commit_container_return", body);

  expect(quoted.json()).toEqual({
    lines: [
      { containerType: "slim", qty: 1, refund: 15_000 },
      { containerType: "round", qty: 2, refund: 30_000 },
    ],
    refund: 45_000,
    depositOnFile: 50_000,
    isWaived: false,
  });

  expect(after).toEqual(before);
  expect(saved.json()).toEqual(quoted.json());
});

test("a quote needs no drawer", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });

  await db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-01-01T00:00:00Z") })
    .where("closed_at", "is", null)
    .execute();

  const response = await send("quote_container_return", { customerId, lines: [{ containerType: "round", qty: 1 }] });

  expect(response.statusCode).toBe(200);
});

test.each([
  { name: "a refunded one is taken off", kind: "refunded", refund: 13_000 },
  { name: "a forfeited one is taken off", kind: "forfeited", refund: 13_000 },
  { name: "a waived one does not count", kind: "waived", refund: 20_000 },
  { name: "another collected one counts", kind: "collected", refund: 27_000 },
] as const)("the file of a type: $name", async ({ kind, refund }) => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 2 });
  await insertDepositEntry({ db, customerId, amount: 20_000 });
  await insertDepositEntry({ db, customerId, amount: 7000, kind });

  const response = await send("quote_container_return", { customerId, lines: [{ containerType: "round", qty: 2 }] });

  expect(response.json()).toMatchObject({ refund, depositOnFile: refund });
});

test("the file of a type that is not returned, or that is below 0, counts for nothing", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  await insertContainerLoan({ db, customerId, containerType: "slim", qty: 1 });
  await insertDepositEntry({ db, customerId, amount: 800, kind: "refunded" });
  await insertDepositEntry({ db, customerId, amount: 5000, containerType: "slim" });
  const round = { containerType: "round", qty: 1 } as const;
  const slim = { containerType: "slim", qty: 1 } as const;

  const onlyRound = await send("quote_container_return", { customerId, lines: [round] });
  const both = await send("quote_container_return", { customerId, lines: [round, slim] });

  expect(onlyRound.json()).toMatchObject({ refund: 0, depositOnFile: 0 });
  expect(both.json()).toMatchObject({ lines: [{ refund: 0 }, { refund: 5000 }], refund: 5000, depositOnFile: 5000 });
});

test("the holding adds full and empty ones, and takes off what came back", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  const otherId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 3 });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1, isFull: false });
  await insertContainerLoan({ db, customerId, containerType: "slim", qty: 5 });
  await insertContainerLoan({ db, customerId: otherId, containerType: "round", qty: 9 });
  await send("commit_container_return", { customerId, lines: [{ containerType: "round", qty: 2 }] });

  const exact = await send("quote_container_return", { customerId, lines: [{ containerType: "round", qty: 2 }] });
  const above = await send("quote_container_return", { customerId, lines: [{ containerType: "round", qty: 3 }] });

  expect(exact.statusCode).toBe(200);
  expect(above.statusCode).toBe(422);

  expect(above.json()).toEqual({
    code: "validation",
    message: "Customer holds only 2 round container(s).",
    details: { field: "lines", containerType: "round", held: 2 },
  });
});

test("what another customer holds or has on file does not count", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  const otherId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  await insertContainerLoan({ db, customerId: otherId, containerType: "slim", qty: 1 });
  await insertDepositEntry({ db, customerId: otherId, amount: 20_000 });

  const round = await send("quote_container_return", { customerId, lines: [{ containerType: "round", qty: 1 }] });
  const slim = await send("quote_container_return", { customerId, lines: [{ containerType: "slim", qty: 1 }] });

  expect(round.json()).toMatchObject({ refund: 0, depositOnFile: 0 });
  expect(slim.json()).toMatchObject({ details: { containerType: "slim", held: 0 } });
});

test.each([
  {
    name: "a type twice comes before an unknown customer",
    lines: [
      { containerType: "round", qty: 1 },
      { containerType: "round", qty: 1 },
    ],
    error: { code: "validation", message: "Each container type can appear only once.", details: { field: "lines" } },
  },
  {
    name: "an unknown customer",
    lines: [{ containerType: "round", qty: 1 }],
    error: { code: "reference.not_found", message: "Customer not found.", details: { field: "customerId" } },
  },
] as const)("$name, in the quote and in the save", async ({ lines, error }) => {
  const body: TContainerReturnBody = { customerId: UNKNOWN_ID, lines: [...lines] };

  const quoted = await send("quote_container_return", body);
  const saved = await send("commit_container_return", body);

  expect([quoted.statusCode, saved.statusCode]).toEqual([422, 422]);
  expect(quoted.json()).toEqual(error);
  expect(saved.json()).toEqual(error);
});
