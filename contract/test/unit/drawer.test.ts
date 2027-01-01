import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { drawerRpc } from "../../src/rpc/drawer.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const AT = "2026-01-01T00:00:00.000Z";
const OVER_INT = 2_147_483_648;

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("drawer cash", () => {
  const open = drawerRpc.open_drawer.args;
  const close = drawerRpc.close_drawer.args;

  it.each([
    { name: "an opening cash of -1", schema: open, body: { openingCash: -1 }, fields: ["body.openingCash"] },
    { name: "an opening cash of 0", schema: open, body: { openingCash: 0 }, fields: undefined },
    { name: "a counted cash of -1", schema: close, body: { countedCash: -1 }, fields: ["body.countedCash"] },
    { name: "a text body on open", schema: open, body: "500", fields: ["body.openingCash"] },
    { name: "a null body on open", schema: open, body: null, fields: ["body.openingCash"] },
    { name: "a list body on close", schema: close, body: [500], fields: ["body.countedCash"] },
  ])("$name", ({ schema, body, fields }) => {
    expect(toFields(schema, { body })).toEqual(fields);
  });
});

describe("drawer sums", () => {
  it("accepts expected cash and every summed part above the integer limit", () => {
    const current = {
      session: {
        id: ID,
        cashierId: ID,
        cashierName: "Ana Cruz",
        openedAt: AT,
        openingCash: 0,
        closedAt: null,
        countedCash: null,
        expectedCash: OVER_INT,
        variance: null,
        createdAt: AT,
        updatedAt: AT,
      },
      breakdown: {
        opening: 0,
        cashWalkIns: OVER_INT,
        cashDeposits: OVER_INT,
        cashPayments: OVER_INT,
        riderRemittances: OVER_INT,
        drawerExpenses: OVER_INT,
        depositRefunds: OVER_INT,
        voidRefunds: OVER_INT,
        expected: OVER_INT,
      },
      expenses: [],
    };

    expect(toFields(drawerRpc.get_current_drawer.result, current)).toBeUndefined();
  });
});

describe("drawer session list query", () => {
  it("names from, to and cashierId in that order", () => {
    const query = { cashierId: "x", to: "x", from: "x" };

    expect(toFields(drawerRpc.list_drawer_sessions.args, { query })).toEqual(["query.from", "query.to", "query.cashierId"]);
  });
});
