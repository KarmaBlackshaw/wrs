import { describe, expect, it } from "vitest";
import { readPermissions } from "../../../parity/oldSql/readPermissions.ts";
import type { TOldObject } from "../../../parity/types.ts";
import { toFunction } from "./support/toFunction.ts";

const toRows = (name: string, rows: object[]): TOldObject => ({ kind: "rows", name, source: rows.map((row) => JSON.stringify(row)).join("\n") });

const catalogue = toRows(
  "public.permissions",
  ["loans.manage", "loans.view", "sales.view", "trips.drive"].map((code) => ({ code, workspace: code === "trips.drive" ? "rider" : "owner", implies: null }))
);

const recordTypes = toRows("public.record_types", [
  { record_type: "loan", edit_permissions: ["loans.manage"] },
  { record_type: "sale", edit_permissions: ["sales.view"] },
]);

const read = (body: string, rows: TOldObject[] = []) => {
  const closure = [toFunction({ name: "app.start", body }), ...rows];
  const { permissions, unreadablePermissions } = readPermissions({ closure, objects: [...closure, catalogue] });

  return { codes: permissions.map(({ code }) => code), unreadablePermissions };
};

describe("readPermissions", () => {
  it.each([
    { form: "one code", body: "perform app.require_permission('loans.view');", codes: ["loans.view"] },
    { form: "more codes", body: "if app.has_permission('loans.manage', 'sales.view') then", codes: ["loans.manage", "sales.view"] },
    { form: "a list", body: "if app.has_permission(variadic array['loans.view'::text]) then", codes: ["loans.view"] },
    { form: "another employee", body: "where app.employee_has_permission(e.id, 'trips.drive')", codes: ["trips.drive"] },
    { form: "a comparison", body: "where 'loans.view' = any (viewer.codes)", codes: ["loans.view"] },
  ])("reads $form", ({ body, codes }) => {
    expect(read(body)).toEqual({ codes, unreadablePermissions: [] });
  });

  it("keeps the workspace of a permission", () => {
    const { permissions } = readPermissions({ closure: [toFunction({ name: "app.start", body: "x := 'trips.drive';" })], objects: [catalogue] });

    expect(permissions).toEqual([{ code: "trips.drive", workspace: "rider" }]);
  });

  it("reads the codes a check takes from the rows of a table", () => {
    const body = "return app.has_permission(variadic config.edit_permissions);";

    expect(read(body, [recordTypes])).toEqual({ codes: ["loans.manage", "sales.view"], unreadablePermissions: [] });
    expect(read(body).unreadablePermissions).toEqual([{ site: "app.start: app.has_permission(variadic config.edit_permissions)", isCallerCheck: true }]);
  });

  it("reports a code it cannot read, also beside one it can", () => {
    expect(read("perform app.require_permission('loans.view', needed);")).toEqual({
      codes: ["loans.view"],
      unreadablePermissions: [{ site: "app.start: app.require_permission('loans.view', needed)", isCallerCheck: true }],
    });

    expect(read("where app.employee_has_permission(e.id, wanted)").unreadablePermissions).toMatchObject([{ isCallerCheck: false }]);
  });

  it("throws on a code that is not a permission", () => {
    expect(() => read("perform app.require_permission('loans.veiw');")).toThrow("app.start checks loans.veiw");
  });
});
