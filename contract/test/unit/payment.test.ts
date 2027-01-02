import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { paymentRpc } from "../../src/rpc/payment.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const OVER_INT = 2_147_483_648;
const PAYMENT = { customerId: ID, amount: 1, method: "cash" };

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("create_payment", () => {
  const { args } = paymentRpc.create_payment;

  it.each([
    { name: "a cash payment", body: PAYMENT, fields: undefined },
    { name: "an e-wallet payment with its own id on a trip", body: { ...PAYMENT, method: "e_wallet", id: ID, tripId: ID }, fields: undefined },
    { name: "the highest amount", body: { ...PAYMENT, amount: OVER_INT - 1 }, fields: undefined },
    { name: "an id that is not a uuid", body: { ...PAYMENT, id: "payment" }, fields: ["body.id"] },
    { name: "a null id", body: { ...PAYMENT, id: null }, fields: ["body.id"] },
    { name: "no customer", body: { amount: 1, method: "cash" }, fields: ["body.customerId"] },
    { name: "a customer that is not a uuid", body: { ...PAYMENT, customerId: "customer" }, fields: ["body.customerId"] },
    { name: "a null customer", body: { ...PAYMENT, customerId: null }, fields: ["body.customerId"] },
    { name: "no amount", body: { customerId: ID, method: "cash" }, fields: ["body.amount"] },
    { name: "an amount of 0", body: { ...PAYMENT, amount: 0 }, fields: ["body.amount"] },
    { name: "an amount of -1", body: { ...PAYMENT, amount: -1 }, fields: ["body.amount"] },
    { name: "an amount of 1.5", body: { ...PAYMENT, amount: 1.5 }, fields: ["body.amount"] },
    { name: "an amount above its column", body: { ...PAYMENT, amount: OVER_INT }, fields: ["body.amount"] },
    { name: "an amount as text", body: { ...PAYMENT, amount: "1" }, fields: ["body.amount"] },
    { name: "a null amount", body: { ...PAYMENT, amount: null }, fields: ["body.amount"] },
    { name: "no method", body: { customerId: ID, amount: 1 }, fields: ["body.method"] },
    { name: "an unknown method", body: { ...PAYMENT, method: "card" }, fields: ["body.method"] },
    { name: "a trip that is not a uuid", body: { ...PAYMENT, tripId: "trip" }, fields: ["body.tripId"] },
    { name: "a null trip", body: { ...PAYMENT, tripId: null }, fields: ["body.tripId"] },
    { name: "no body", body: undefined, fields: ["body"] },
    { name: "a null body", body: null, fields: ["body"] },
    { name: "a list as the body", body: [], fields: ["body"] },
    { name: "a text as the body", body: "payment", fields: ["body"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { body })).toEqual(fields);
  });

  it("names the fields in the order of the old checks", () => {
    const body = { tripId: "trip", method: "card", amount: 0, customerId: "customer", id: "payment" };

    expect(toFields(args, { body })).toEqual(["body.id", "body.customerId", "body.amount", "body.method", "body.tripId"]);
  });

  it("drops extra keys in the body", () => {
    const body = { ...PAYMENT, source: "owner", collectedBy: ID, drawerSessionId: ID, reference: "R-1" };

    expect(args.parse({ body })).toEqual({ body: PAYMENT });
  });

  it("refuses an extra argument", () => {
    expect(toFields(args, { body: PAYMENT, extra: 1 })).toEqual([""]);
  });
});

describe("list_payments", () => {
  const { args } = paymentRpc.list_payments;

  it.each([
    { name: "no query", raw: {}, fields: undefined },
    { name: "a null query", raw: { query: null }, fields: undefined },
    { name: "every filter", raw: { query: { page: "2", pageSize: "100", q: "ana", customerId: ID } }, fields: undefined },
    { name: "a page of 0", raw: { query: { page: 0 } }, fields: ["query.page"] },
    { name: "a page size of 101", raw: { query: { pageSize: 101 } }, fields: ["query.pageSize"] },
    { name: "a search of 101 characters", raw: { query: { q: "a".repeat(101) } }, fields: ["query.q"] },
    { name: "a customer that is not a uuid", raw: { query: { customerId: "customer" } }, fields: ["query.customerId"] },
    { name: "an extra argument", raw: { extra: 1 }, fields: [""] },
  ])("$name", ({ raw, fields }) => {
    expect(toFields(args, raw)).toEqual(fields);
  });

  it("names the fields in the order of the old checks", () => {
    const query = { customerId: "customer", q: "a".repeat(101), pageSize: 0, page: 0 };

    expect(toFields(args, { query })).toEqual(["query.page", "query.pageSize", "query.q", "query.customerId"]);
  });

  it("takes an empty filter as no filter", () => {
    expect(args.parse({ query: { customerId: "", q: null } })).toEqual({ query: {} });
  });
});
