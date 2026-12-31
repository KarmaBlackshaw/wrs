import { describe, expect, it } from "vitest";
import { checkDrift } from "../../../parity/oldSql/checkDrift.ts";
import { hashOldObjects } from "../../../parity/oldSql/hashOldObjects.ts";
import type { TOldObject } from "../../../parity/types.ts";
import { toFunction } from "./support/toFunction.ts";

const bounds = toFunction({ name: "app.page_bounds", body: "select 1" });
const lister = toFunction({ name: "app.list", body: "select app.page_bounds();" });
const listSales = toFunction({ name: "api.list_sales", body: "select app.list();" });
const getMe = toFunction({ name: "api.get_me", body: "select 1" });
const objects: TOldObject[] = [bounds, lister, listSales, getMe];

describe("checkDrift", () => {
  it("is empty when nothing changed", () => {
    expect(checkDrift({ objects, hashes: hashOldObjects(objects) })).toEqual([]);
  });

  it("names a changed helper and the api functions that reach it", () => {
    const changed = { ...bounds, source: `${bounds.source} ` };
    const drift = checkDrift({ objects: [changed, lister, listSales, getMe], hashes: hashOldObjects(objects) });
    expect(drift).toEqual([{ object: "function app.page_bounds", change: "changed", functions: ["list_sales"] }]);
  });

  it("lists a new object", () => {
    const drift = checkDrift({ objects, hashes: hashOldObjects([bounds, lister, listSales]) });
    expect(drift).toEqual([{ object: "function api.get_me", change: "new", functions: ["get_me"] }]);
  });

  it("lists a missing object that is still named", () => {
    const drift = checkDrift({ objects: [lister, listSales, getMe], hashes: hashOldObjects(objects) });
    expect(drift).toEqual([{ object: "function app.page_bounds", change: "missing", functions: ["list_sales"] }]);
  });

  it("keeps a table and its rows apart", () => {
    const table: TOldObject = { kind: "table", name: "public.roles", source: "a" };
    const rows: TOldObject = { kind: "rows", name: "public.roles", source: "b" };
    const drift = checkDrift({ objects: [table, { ...rows, source: "c" }], hashes: hashOldObjects([table, rows]) });
    expect(drift).toEqual([{ object: "rows public.roles", change: "changed", functions: [] }]);
  });
});
