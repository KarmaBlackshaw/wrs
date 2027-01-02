import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each(["get_report", "report_csv"] as const)("%s allows exactly the permission of the old gate", (fn) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions: ["reports.view"] });
});
