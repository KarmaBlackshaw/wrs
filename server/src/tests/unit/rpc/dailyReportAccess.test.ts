import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each(["get_daily_closing_report", "get_daily_sales_report"] as const)("%s allows exactly the permission of the old gate", (fn) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions: ["reports.view"] });
});
