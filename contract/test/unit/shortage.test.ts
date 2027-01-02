import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { shortageRpc } from "../../src/rpc/shortage.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const OVER_INT = 2_147_483_648;
const SHORTAGE = { source: "trip", refId: ID, cash: 1, containers: 1 };

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("create_shortage", () => {
  const { args } = shortageRpc.create_shortage;

  it.each([
    { name: "cash and containers", body: SHORTAGE, fields: undefined },
    { name: "nothing short, which the handler refuses", body: { ...SHORTAGE, cash: 0, containers: 0 }, fields: undefined },
    { name: "the highest cash", body: { ...SHORTAGE, cash: OVER_INT - 1 }, fields: undefined },
    { name: "containers above their column, which the database refuses", body: { ...SHORTAGE, containers: OVER_INT }, fields: undefined },
    { name: "the drawer source", body: { ...SHORTAGE, source: "drawer" }, fields: ["body.source"] },
    { name: "an unknown source", body: { ...SHORTAGE, source: "owner" }, fields: ["body.source"] },
    { name: "no source", body: { refId: ID, cash: 1, containers: 1 }, fields: ["body.source"] },
    { name: "no trip", body: { source: "trip", cash: 1, containers: 1 }, fields: ["body.refId"] },
    { name: "a trip that is not a uuid", body: { ...SHORTAGE, refId: "trip" }, fields: ["body.refId"] },
    { name: "no cash", body: { source: "trip", refId: ID, containers: 1 }, fields: ["body.cash"] },
    { name: "cash of -1", body: { ...SHORTAGE, cash: -1 }, fields: ["body.cash"] },
    { name: "cash above its column", body: { ...SHORTAGE, cash: OVER_INT }, fields: ["body.cash"] },
    { name: "no containers", body: { source: "trip", refId: ID, cash: 1 }, fields: ["body.containers"] },
    { name: "containers of -1", body: { ...SHORTAGE, containers: -1 }, fields: ["body.containers"] },
    { name: "containers of 1.5", body: { ...SHORTAGE, containers: 1.5 }, fields: ["body.containers"] },
    { name: "a null body", body: null, fields: ["body"] },
    { name: "a list as the body", body: [], fields: ["body"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { body })).toEqual(fields);
  });

  it("names the fields in the order of the old checks", () => {
    const body = { source: "drawer", refId: "trip", cash: -1, containers: -1 };

    expect(toFields(args, { body })).toEqual(["body.source", "body.refId", "body.cash", "body.containers"]);
  });

  it("drops an extra key in the body", () => {
    expect(args.parse({ body: { ...SHORTAGE, extra: 1 } })).toEqual({ body: SHORTAGE });
  });
});
