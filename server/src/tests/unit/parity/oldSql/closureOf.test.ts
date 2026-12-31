import { describe, expect, it } from "vitest";
import { closureOf } from "../../../parity/oldSql/closureOf.ts";
import type { TOldObject } from "../../../parity/types.ts";
import { toFunction } from "./support/toFunction.ts";

const guard = toFunction({ name: "app.admin_guard", body: "begin null; end;" });
const touch = toFunction({ name: "app.touch", body: "begin return new; end;" });
const other: TOldObject = { kind: "table", name: "public.other", source: "[columns]\nid uuid\n[defaults]\n[triggers]\n[policies]" };

const table: TOldObject = {
  kind: "table",
  name: "public.x",
  source:
    "[columns]\nid uuid\n[constraints]\nx_fkey FOREIGN KEY (id) REFERENCES public.other(id)\n[defaults]\n[triggers]\nCREATE TRIGGER t EXECUTE FUNCTION app.touch()\n[policies]",
};

const rows: TOldObject = { kind: "rows", name: "public.x", source: "{}" };

const readNames = ({ body, objects = [], isCallApiFollowed = true }: { body: string; objects?: TOldObject[]; isCallApiFollowed?: boolean }) => {
  const start = toFunction({ name: "api.start", body });
  const closure = closureOf({ name: "api.start", objects: [start, guard, touch, table, rows, other, ...objects], isCallApiFollowed });

  return closure.map(({ kind, name }) => `${kind} ${name}`).sort();
};

describe("closureOf", () => {
  it("does not follow names in literals and comments, apostrophes in comments included", () => {
    const body = "-- don't call app.gone\n/* it's app.gone */ perform 'app.admin_guard', E'it\\'s app.gone', $x$ app.gone $x$;";
    expect(readNames({ body })).toEqual(["function api.start"]);
  });

  it("still reads the code after a comment that holds an apostrophe", () => {
    expect(readNames({ body: "-- don't\nperform app.admin_guard();" })).toEqual(["function api.start", "function app.admin_guard"]);
  });

  it("follows a literal that is cast to an object, and a table's triggers but not its constraints", () => {
    expect(readNames({ body: "perform 'public.x'::regclass;" })).toEqual(["function api.start", "function app.touch", "rows public.x", "table public.x"]);
  });

  it("follows a view", () => {
    const view: TOldObject = { kind: "view", name: "app.x_v", source: " SELECT app.admin_guard() AS g;" };
    expect(readNames({ body: "select * from app.x_v;", objects: [view] })).toContain("function app.admin_guard");
  });

  it("throws on a name that matches no object", () => {
    expect(() => readNames({ body: "perform app.gone();" })).toThrow("api.start names app.gone");
  });

  it("throws on dynamic SQL in a function that is not on the list", () => {
    expect(() => readNames({ body: "execute 'select 1';" })).toThrow("api.start runs dynamic SQL");
  });

  it("takes app.call_api to every api write only when it is followed", () => {
    const objects = [
      toFunction({ name: "app.call_api", body: "execute format('select api.%I()', fn);" }),
      toFunction({ name: "api.write_it", body: "begin null; end;" }),
      toFunction({ name: "api.read_it", body: "select 1", header: " LANGUAGE sql\n STABLE SECURITY DEFINER" }),
    ];

    const body = "perform app.call_api();";
    expect(readNames({ body, objects })).toEqual(["function api.start", "function api.write_it", "function app.call_api"]);
    expect(readNames({ body, objects, isCallApiFollowed: false })).toEqual(["function api.start", "function app.call_api"]);
  });

  it("takes app.require_exists to the tables", () => {
    const objects = [toFunction({ name: "app.require_exists", body: "execute format('select 1 from public.%I', t);" })];
    expect(readNames({ body: "perform app.require_exists();", objects })).toContain("table public.other");
  });
});
