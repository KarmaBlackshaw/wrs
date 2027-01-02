import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { tripRpc } from "../../src/rpc/trip.ts";
import { tripSchema } from "../../src/trip.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const OVER_INT = 2_147_483_648;
const OVER_SAFE = 2 ** 53;
const LOAD_LINE = { productId: ID, loaded: 1 };
const LOAD_OUT = { riderId: ID, lines: [LOAD_LINE] };
const RECEIVE_LINE = { productId: ID, returnedFull: 0, returnedEmpty: 0 };
const RECEIVE = { lines: [RECEIVE_LINE], cashRemitted: 0 };

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("load_out_trip", () => {
  const { args } = tripRpc.load_out_trip;

  it.each([
    { name: "one line", body: LOAD_OUT, fields: undefined },
    { name: "a quantity above its column, which the database refuses", body: { ...LOAD_OUT, lines: [{ ...LOAD_LINE, loaded: OVER_INT }] }, fields: undefined },
    { name: "no rider", body: { lines: [LOAD_LINE] }, fields: ["body.riderId"] },
    { name: "a rider that is not a uuid", body: { ...LOAD_OUT, riderId: "rider" }, fields: ["body.riderId"] },
    { name: "a null rider", body: { ...LOAD_OUT, riderId: null }, fields: ["body.riderId"] },
    { name: "no lines", body: { riderId: ID }, fields: ["body.lines"] },
    { name: "null lines", body: { ...LOAD_OUT, lines: null }, fields: ["body.lines"] },
    { name: "lines as text", body: { ...LOAD_OUT, lines: "line" }, fields: ["body.lines"] },
    { name: "an empty list", body: { ...LOAD_OUT, lines: [] }, fields: ["body.lines"] },
    { name: "a line that is not an object", body: { ...LOAD_OUT, lines: [1] }, fields: ["body.lines"] },
    { name: "a bad second line", body: { ...LOAD_OUT, lines: [LOAD_LINE, { productId: "product", loaded: 1 }] }, fields: ["body.lines"] },
    { name: "a line without a product", body: { ...LOAD_OUT, lines: [{ loaded: 1 }] }, fields: ["body.lines"] },
    { name: "a line without a quantity", body: { ...LOAD_OUT, lines: [{ productId: ID }] }, fields: ["body.lines"] },
    { name: "a quantity of 0", body: { ...LOAD_OUT, lines: [{ ...LOAD_LINE, loaded: 0 }] }, fields: ["body.lines"] },
    { name: "a quantity of 1.5", body: { ...LOAD_OUT, lines: [{ ...LOAD_LINE, loaded: 1.5 }] }, fields: ["body.lines"] },
    { name: "a quantity as text", body: { ...LOAD_OUT, lines: [{ ...LOAD_LINE, loaded: "1" }] }, fields: ["body.lines"] },
    { name: "a quantity above the safe range", body: { ...LOAD_OUT, lines: [{ ...LOAD_LINE, loaded: OVER_SAFE }] }, fields: ["body.lines"] },
    { name: "a null body", body: null, fields: ["body"] },
    { name: "a list as the body", body: [], fields: ["body"] },
    { name: "a number as the body", body: 5, fields: ["body"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { body })).toEqual(fields);
  });

  it("names the rider before the lines", () => {
    expect(toFields(args, { body: { riderId: "rider", lines: [] } })?.[0]).toBe("body.riderId");
  });

  it("drops extra keys in the body and in a line", () => {
    const body = { ...LOAD_OUT, lines: [{ ...LOAD_LINE, extra: 1 }], extra: 1 };

    expect(args.parse({ body })).toEqual({ body: LOAD_OUT });
  });

  it("refuses an extra argument", () => {
    expect(toFields(args, { body: LOAD_OUT, extra: 1 })).toEqual([""]);
  });
});

describe("receive_trip", () => {
  const { args } = tripRpc.receive_trip;

  it.each([
    { name: "nothing returned and no cash", body: RECEIVE, fields: undefined },
    { name: "the highest cash", body: { ...RECEIVE, cashRemitted: OVER_INT - 1 }, fields: undefined },
    {
      name: "a returned quantity above its column, which the database refuses",
      body: { ...RECEIVE, lines: [{ ...RECEIVE_LINE, returnedFull: OVER_INT }] },
      fields: undefined,
    },
    { name: "no lines", body: { cashRemitted: 0 }, fields: ["body.lines"] },
    { name: "null lines", body: { ...RECEIVE, lines: null }, fields: ["body.lines"] },
    { name: "an empty list", body: { ...RECEIVE, lines: [] }, fields: ["body.lines"] },
    { name: "a line that is not an object", body: { ...RECEIVE, lines: [null] }, fields: ["body.lines"] },
    { name: "a line without a product", body: { ...RECEIVE, lines: [{ returnedFull: 0, returnedEmpty: 0 }] }, fields: ["body.lines"] },
    { name: "a line without the full ones", body: { ...RECEIVE, lines: [{ productId: ID, returnedEmpty: 0 }] }, fields: ["body.lines"] },
    { name: "a line without the empty ones", body: { ...RECEIVE, lines: [{ productId: ID, returnedFull: 0 }] }, fields: ["body.lines"] },
    { name: "a negative full quantity", body: { ...RECEIVE, lines: [{ ...RECEIVE_LINE, returnedFull: -1 }] }, fields: ["body.lines"] },
    { name: "a negative empty quantity", body: { ...RECEIVE, lines: [{ ...RECEIVE_LINE, returnedEmpty: -1 }] }, fields: ["body.lines"] },
    { name: "a full quantity of 1.5", body: { ...RECEIVE, lines: [{ ...RECEIVE_LINE, returnedFull: 1.5 }] }, fields: ["body.lines"] },
    { name: "an empty quantity of 1.5", body: { ...RECEIVE, lines: [{ ...RECEIVE_LINE, returnedEmpty: 1.5 }] }, fields: ["body.lines"] },
    { name: "a quantity above the safe range", body: { ...RECEIVE, lines: [{ ...RECEIVE_LINE, returnedEmpty: OVER_SAFE }] }, fields: ["body.lines"] },
    { name: "no cash", body: { lines: [RECEIVE_LINE] }, fields: ["body.cashRemitted"] },
    { name: "negative cash", body: { ...RECEIVE, cashRemitted: -1 }, fields: ["body.cashRemitted"] },
    { name: "cash of 1.5", body: { ...RECEIVE, cashRemitted: 1.5 }, fields: ["body.cashRemitted"] },
    { name: "cash above its column", body: { ...RECEIVE, cashRemitted: OVER_INT }, fields: ["body.cashRemitted"] },
    { name: "cash as text", body: { ...RECEIVE, cashRemitted: "0" }, fields: ["body.cashRemitted"] },
    { name: "a null body", body: null, fields: ["body"] },
    { name: "a list as the body", body: [], fields: ["body"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { id: ID, body })).toEqual(fields);
  });

  it("names the lines before the cash", () => {
    expect(toFields(args, { id: ID, body: { lines: [], cashRemitted: -1 } })?.[0]).toBe("body.lines");
  });

  it("drops extra keys in the body and in a line", () => {
    const body = { ...RECEIVE, lines: [{ ...RECEIVE_LINE, extra: 1 }], extra: 1 };

    expect(args.parse({ id: ID, body })).toEqual({ id: ID, body: RECEIVE });
  });
});

describe.each([
  { fn: "get_trip", args: tripRpc.get_trip.args, rest: {} },
  { fn: "receive_trip", args: tripRpc.receive_trip.args, rest: { body: RECEIVE } },
  { fn: "reconcile_trip", args: tripRpc.reconcile_trip.args, rest: {} },
])("the arguments of $fn", ({ args, rest }) => {
  it.each([
    { name: "a uuid", raw: { id: ID }, fields: undefined },
    { name: "a null id, which the handler answers as an unknown trip", raw: { id: null }, fields: undefined },
    { name: "an id that is not a uuid", raw: { id: "trip" }, fields: ["id"] },
    { name: "no id", raw: {}, fields: ["id"] },
    { name: "an extra argument", raw: { id: ID, extra: 1 }, fields: [""] },
  ])("$name", ({ raw, fields }) => {
    expect(toFields(args, { ...rest, ...raw })).toEqual(fields);
  });
});

describe("list_trips", () => {
  const { args } = tripRpc.list_trips;

  it.each([
    { name: "no query", query: null, fields: undefined },
    { name: "empty filters", query: { q: "", from: "", to: "", status: "", riderId: "" }, fields: undefined },
    {
      name: "every filter",
      query: { page: 1, pageSize: 100, q: "a", from: "2026-01-01", to: "2026-01-31", status: "returning", riderId: ID },
      fields: undefined,
    },
    { name: "a q of 100 characters between spaces", query: { q: ` ${"a".repeat(100)} ` }, fields: undefined },
    { name: "a q of 101 characters", query: { q: "a".repeat(101) }, fields: ["query.q"] },
    { name: "a from that is not a day", query: { from: "2026-02-30" }, fields: ["query.from"] },
    { name: "a to that is not a day", query: { to: "yesterday" }, fields: ["query.to"] },
    { name: "an unknown status", query: { status: "lost" }, fields: ["query.status"] },
    { name: "a rider that is not a uuid", query: { riderId: "rider" }, fields: ["query.riderId"] },
  ])("$name", ({ query, fields }) => {
    expect(toFields(args, { query })).toEqual(fields);
  });

  it("names the fields in the order of the old checks", () => {
    const query = { riderId: "rider", status: "lost", to: "to", from: "from", q: "a".repeat(101), pageSize: 0, page: 0 };

    expect(toFields(args, { query })).toEqual(["query.page", "query.pageSize", "query.q", "query.from", "query.to", "query.status", "query.riderId"]);
  });
});

describe("the cash sums of a trip", () => {
  const { expectedCash, cashVariance } = tripSchema.shape;

  it.each([OVER_INT, -OVER_INT])("allows %s, which is above the money column", (sum) => {
    expect(expectedCash.safeParse(sum).success).toBe(true);
    expect(cashVariance.safeParse(sum).success).toBe(true);
  });
});
