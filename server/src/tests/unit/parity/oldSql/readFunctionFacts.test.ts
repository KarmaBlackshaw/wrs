import { describe, expect, it } from "vitest";
import { readFunctionFacts } from "../../../parity/oldSql/readFunctionFacts.ts";
import type { TOldObject } from "../../../parity/types.ts";
import { toFunction } from "./support/toFunction.ts";

const base: TOldObject[] = [
  toFunction({ name: "app.require_permission", body: "select 1" }),
  toFunction({ name: "app.raise_error", body: "raise sqlstate 'PGRST' using message = code;" }),
  toFunction({ name: "app.violation", body: "select 1" }),
  { kind: "table", name: "public.employees", source: "" },
];

const readFacts = (body: string, objects: TOldObject[] = []) =>
  readFunctionFacts({ fn: "start", objects: [toFunction({ name: "api.start", body }), ...base, ...objects] });

describe("readFunctionFacts", () => {
  it("reads literal codes past nested calls, commas and quotes", () => {
    const body = "perform app.raise_error(coalesce(a, 4, 9), 'not_found', 'It''s gone, (sorry'); perform app.violation('validation', array[1, 2]);";
    expect(readFacts(body)).toMatchObject({ requiredCodes: ["not_found", "validation"], unreadableSites: [], isLocking: false });
  });

  it("reads the message of a site whose code and message are written out", () => {
    const body = [
      "perform app.raise_error(404, 'not_found', 'It''s gone.', null);",
      "perform app.violation('conflict', 'Already paid.'::text);",
      "perform app.raise_error(404, 'not_found', format('%s is gone.', name));",
      "block_code := 'credit.over_limit'; perform app.raise_error(409, block_code, 'Over.');",
    ].join("\n");

    expect(readFacts(body).raiseSites).toEqual([
      { code: "not_found", message: "It's gone." },
      { code: "conflict", message: "Already paid." },
    ]);
  });

  it("needs no code from a function that raises none", () => {
    expect(readFacts("select 1").requiredCodes).toEqual([]);
  });

  it("throws on a literal the contract does not know", () => {
    expect(() => readFacts("perform app.raise_error(409, 'no.such_code', 'x');")).toThrow("no.such_code");
  });

  it("reads a variable code as every dotted code in the body", () => {
    const body = "block_code := 'credit.over_limit'; other := 'setting.not_set'; plain := 'conflict'; perform app.raise_error(409, block_code, 'x');";
    expect(readFacts(body)).toMatchObject({ requiredCodes: ["credit.over_limit", "setting.not_set"], unreadableSites: [] });
  });

  it("reports a variable code it cannot resolve", () => {
    expect(readFacts("perform app.raise_error(409, some_code, 'x');").unreadableSites).toEqual(["api.start: app.raise_error(409, some_code, 'x')"]);
  });

  it("reports a permission check it cannot read", () => {
    expect(readFacts("perform app.require_permission(needed);")).toMatchObject({
      permissions: [],
      unreadablePermissions: [{ site: "api.start: app.require_permission(needed)", isCallerCheck: true }],
    });
  });

  it("maps a native errcode and reports any other raise", () => {
    expect(readFacts("raise exception using errcode = '22023', message = 'x';").requiredCodes).toEqual(["validation"]);
    expect(readFacts("raise exception 'boom';").unreadableSites).toEqual(["api.start: raise exception 'boom'"]);
    expect(readFacts("raise notice 'hi'; raise;").unreadableSites).toEqual([]);
  });

  it("needs the duplicate code only when the unique column is written", () => {
    const code = "employee.duplicate_username";
    expect(readFacts("insert into public.employees (id) values (1);").requiredCodes).toEqual([code]);
    expect(readFacts("update public.employees e set phone = f(1, 2), username = 'x' where id = 1;").requiredCodes).toEqual([code]);
    expect(readFacts("update public.employees e set phone = 'x' where active, username = 'x';").requiredCodes).toEqual([]);
  });

  it.each(["select 1 for update", "select 1 for no key update", "select 1 for share", "perform pg_advisory_xact_lock(1);"])("sees the lock in %s", (body) => {
    expect(readFacts(body).isLocking).toBe(true);
  });

  it("leaves codes and locks behind app.call_api out, but not its hash", () => {
    const callApi = toFunction({ name: "app.call_api", body: "execute 'x';" });
    const write = toFunction({ name: "api.write_it", body: "perform app.raise_error(404, 'not_found', 'x'); select 1 for update;" });
    const facts = readFacts("perform app.call_api();", [callApi, write]);
    const changed = readFacts("perform app.call_api();", [callApi, { ...write, source: `${write.source} ` }]);
    expect(facts).toMatchObject({ requiredCodes: [], isLocking: false });
    expect(changed.closureHash).not.toBe(facts.closureHash);
  });
});
