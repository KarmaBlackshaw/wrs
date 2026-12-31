import { rpcContract } from "@wrs/contract/rpc/index";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { rpcRegistry } from "../../../../rpc/index.ts";
import { buildCases } from "../../../parity/build/buildCases.ts";
import { casesByFunction } from "../../../parity/cases/index.ts";
import { BASE_STATE_HASH } from "../../../parity/constants/parity.ts";
import { parityTarget } from "../../../parity/handlers.ts";
import type { TFunctionCases, TJson, TJsonObject, TParityCase, TPermission, TWrittenCase } from "../../../parity/types.ts";

const STARTED_AT = "2026-12-31T01:00:00.000Z";

const ACTOR_ID = "00000000-0000-4000-8000-000100000001";

const UUID = "0b9f7a52-3f3e-4a55-9a0c-7f0f7b8f9e11";

const ARGS = { p_id: UUID, count: 5, method: "cash", note: "ok", lines: ["a", "b", "c"], body: { amount: 100, memo: "m" } };

const argsSchema = z.object({
  p_id: z.uuid(),
  count: z.number().int().min(1).max(10),
  method: z.enum(["cash", "gcash"]),
  note: z.string().max(5).optional(),
  lines: z.array(z.string()).min(2).max(4),
  body: z.object({ amount: z.number().int().min(1), memo: z.string().optional() }),
});

const toRecorded = ({ name, kind, args = ARGS }: { name: string; kind: "ok" | "error"; args?: TJsonObject }): TParityCase => ({
  name,
  fn: "create_thing",
  source: "recorded",
  args,
  actorId: ACTOR_ID,
  workspace: "owner",
  now: "2026-12-30T10:00:00.000Z",
  stateHash: "state-1",
  sequences: { receipt_seq: 4 },
  recording: {
    now: "2026-12-30T10:00:00.000Z",
    transactionTime: "2026-12-30T10:00:00.000Z",
    mode: "strict",
    outcome: kind === "ok" ? { kind, result: null } : { kind, statusCode: 400, body: { code: "validation", message: "The request is invalid." } },
    changes: [],
    hasOwnTriggers: false,
    hasOrphanLogin: false,
  },
});

const toFunctionCases = (cases: readonly TWrittenCase[], args: z.ZodType = argsSchema): TFunctionCases => ({
  args,
  result: z.unknown(),
  cases,
  races: [],
});

const build = ({
  recorded = [toRecorded({ name: "file create_thing 1", kind: "ok" })],
  functionCases,
  defaultedArgs = [],
  permissions = [],
}: {
  recorded?: TParityCase[];
  functionCases?: TFunctionCases;
  defaultedArgs?: string[];
  permissions?: TPermission[];
}) => buildCases({ fn: "create_thing", recorded, functionCases, defaultedArgs, permissions, startedAt: STARTED_AT });

const bySource = (cases: readonly TParityCase[], source: TParityCase["source"]) => cases.filter((item) => item.source === source);

const toNames = (cases: readonly TParityCase[]) => cases.map((item) => item.name);

describe("access cases", () => {
  const { cases } = build({});
  const access = bySource(cases, "access");
  const byName = (name: string) => access.find((item) => item.name === `access: ${name}`);

  test("has the nine names", () => {
    expect(toNames(access)).toEqual(
      ["anonymous", "inactive", "washer in owner", "no workspace", "owner", "cashier", "rider", "washer", "helper"].map((name) => `access: ${name}`)
    );
  });

  test("sets actor, workspace and setup", () => {
    expect(byName("anonymous")?.actorId).toBeUndefined();
    expect(byName("anonymous")?.workspace).toBeUndefined();
    expect(byName("inactive")?.setup).toEqual([`update public.employees set active = false where id = '${ACTOR_ID}'`]);
    expect(byName("washer in owner")).toMatchObject({ actorId: "00000000-0000-4000-8000-000100000005", workspace: "owner" });
    expect(byName("no workspace")?.workspace).toBeUndefined();
    expect(byName("no workspace")?.actorId).toBe(ACTOR_ID);

    expect(byName("cashier")).toMatchObject({
      actorId: "00000000-0000-4000-8000-000100000002",
      workspace: "cashier",
      setup: ["update public.employees set active = true where id = '00000000-0000-4000-8000-000100000002'"],
      stateHash: "state-1",
      sequences: { receipt_seq: 4 },
      args: ARGS,
    });

    expect(byName("cashier")?.recording).toBeUndefined();
    expect(byName("washer")?.workspace).toBe("staff");
    expect(byName("helper")?.workspace).toBe("staff");
  });

  test("keeps the base setup first and skips deactivation without an actor", () => {
    const written = { name: "guest", args: {}, setup: ["select 1"] };
    const built = build({ recorded: [], functionCases: toFunctionCases([written]) }).cases;
    const anonymousBase = bySource(built, "access");

    expect(anonymousBase).toHaveLength(9);
    expect(anonymousBase[1]?.setup).toEqual(["select 1"]);

    expect(anonymousBase[4]?.setup).toEqual(["select 1", "update public.employees set active = true where id = '00000000-0000-4000-8000-000100000001'"]);
  });
});

describe("permission cases", () => {
  const permissions = [
    { code: "payroll.manage", workspace: "owner" },
    { code: "inventory.logs", workspace: "staff" },
  ];
  const toPermissionCases = (recorded: TParityCase) => bySource(build({ recorded: [recorded], permissions }).cases, "access").slice(9);
  const recorded = toRecorded({ name: "file create_thing 1", kind: "ok" });

  test("takes each permission away and leaves only that one, for the active base employee", () => {
    const cases = toPermissionCases(recorded);

    expect(cases.map(({ name, actorId, workspace }) => ({ name, actorId, workspace }))).toEqual([
      { name: "access: all but payroll.manage", actorId: ACTOR_ID, workspace: "owner" },
      { name: "access: only payroll.manage", actorId: ACTOR_ID, workspace: "owner" },
      { name: "access: all but inventory.logs", actorId: ACTOR_ID, workspace: "owner" },
      { name: "access: only inventory.logs", actorId: ACTOR_ID, workspace: "staff" },
    ]);

    for (const { setup } of cases) {
      expect(setup).toEqual([
        `update public.employees set active = true where id = '${ACTOR_ID}'`,
        `delete from public.employee_permission_overrides where employee_id = '${ACTOR_ID}'`,
        expect.stringContaining("insert into public.employee_permission_overrides"),
      ]);
    }
  });

  test("works as a cashier where the base works as staff, because all other permissions include the cashier's", () => {
    const [allBut, only] = toPermissionCases({ ...recorded, workspace: "staff" });

    expect(allBut?.workspace).toBe("cashier");
    expect(only?.workspace).toBe("owner");
  });

  test("does the same from every written case, with the case each one comes from", () => {
    const functionCases = toFunctionCases([
      { name: "own", args: ARGS, actorId: ACTOR_ID, workspace: "owner" },
      { name: "other", args: { count: 2 }, actorId: ACTOR_ID, workspace: "owner", setup: ["select 1"] },
    ]);

    const toOrigins = (recordedCases: TParityCase[]) =>
      build({ recorded: recordedCases, functionCases, permissions: permissions.slice(0, 1) }).cases.flatMap(({ name, args, permission }) =>
        permission?.kept === "all but" ? [{ name, args, origin: permission.origin }] : []
      );

    const own = { name: "access: all but payroll.manage", args: ARGS, origin: "written: own" };
    const other = { name: "access: all but payroll.manage, from written: other", args: { count: 2 }, origin: "written: other" };

    expect(toOrigins([])).toEqual([own, other]);
    expect(toOrigins([recorded])).toEqual([{ ...own, origin: recorded.name }, { ...own, name: `${own.name}, from written: own` }, other]);
  });
});

describe("clock cases", () => {
  const toTimes = (now: string) => {
    const recorded = { ...toRecorded({ name: "file create_thing 1", kind: "ok" }), now };

    return bySource(build({ recorded: [recorded] }).cases, "clock").map((item) => [item.name, item.now]);
  };

  test("uses the first Manila midnight after the base clock", () => {
    expect(toTimes("2026-12-30T10:00:00.000Z")).toEqual([
      ["clock: before midnight", "2026-12-30T15:59:59.999Z"],
      ["clock: midnight", "2026-12-30T16:00:00.000Z"],
    ]);
  });

  test("takes the next day when the base is exactly at midnight", () => {
    expect(toTimes("2026-12-30T16:00:00.000Z")).toEqual([
      ["clock: before midnight", "2026-12-31T15:59:59.999Z"],
      ["clock: midnight", "2026-12-31T16:00:00.000Z"],
    ]);
  });
});

describe("generated cases", () => {
  const { cases } = build({ functionCases: toFunctionCases([]), defaultedArgs: ["note", "count"] });
  const generated = bySource(cases, "generated");
  const argsOf = (change: string) => generated.find((item) => item.name === `generated: ${change}`)?.args;

  test("makes every change once per node", () => {
    const changesByPath = {
      p_id: ["null", "wrong type", "bad uuid", "unknown uuid"],
      count: ["null", "wrong type", "below minimum", "at minimum", "at maximum", "above maximum", "not whole"],
      method: ["null", "wrong type", "value gcash", "unknown value"],
      note: ["left out", "null", "wrong type", "at maxLength", "above maxLength", "too long", "only spaces"],
      lines: ["null", "wrong type", "below minItems", "at minItems", "at maxItems", "above maxItems", "empty list", "too long"],
      "lines.0": ["null", "wrong type", "too long", "only spaces"],
      body: ["null", "wrong type"],
      "body.amount": ["null", "wrong type", "below minimum", "at minimum", "not whole"],
      "body.memo": ["left out", "null", "wrong type", "too long", "only spaces"],
    };

    expect(toNames(generated)).toEqual(Object.entries(changesByPath).flatMap(([path, changes]) => changes.map((change) => `generated: ${path} ${change}`)));
  });

  test("changes exactly one value", () => {
    expect(argsOf("body.amount below minimum")).toEqual({ ...ARGS, body: { amount: 0, memo: "m" } });
    expect(argsOf("body.memo left out")).toEqual({ ...ARGS, body: { amount: 100 } });
    expect(argsOf("lines.0 null")).toEqual({ ...ARGS, lines: [null, "b", "c"] });
    expect(argsOf("lines above maxItems")).toEqual({ ...ARGS, lines: ["a", "a", "a", "a", "a"] });
    expect(argsOf("note above maxLength")).toEqual({ ...ARGS, note: "aaaaaa" });
    expect(argsOf("p_id wrong type")).toEqual({ ...ARGS, p_id: 1 });
  });

  test("adds a fraction inside the limits and a text of only spaces, for a value that may be null too", () => {
    const schema = z.object({
      count: z.int().min(1).max(5).nullable(),
      missing: z.int().positive().optional(),
      note: z.string().min(3).nullable(),
      code: z.string().regex(/^[A-Z]+$/),
      day: z.iso.date(),
      rate: z.number(),
    });

    const args = { count: 5, note: "abc", code: "A", day: "2026-01-01", rate: 1 };
    const recorded = [toRecorded({ name: "file create_thing 1", kind: "ok", args })];

    const added = bySource(build({ recorded, functionCases: toFunctionCases([], schema) }).cases, "generated").filter(({ name }) =>
      /not whole|only spaces/.test(name)
    );

    expect(added.map((item) => [item.name, item.args])).toEqual([
      ["generated: count not whole", { ...args, count: 4.5 }],
      ["generated: missing not whole", { ...args, missing: 1.5 }],
      ["generated: note only spaces", { ...args, note: "   " }],
    ]);
  });

  test("adds zero and many decimals inside the limits, unless another change has that value", () => {
    const schema = z.object({
      money: z.int().min(-50).max(50),
      count: z.int().min(0).max(5),
      rate: z.number(),
      percent: z.number().min(0).max(100),
      share: z.number().gt(0).lt(0.5),
      level: z.union([z.literal(0), z.literal(2)]),
      limit: z.union([z.number().max(9), z.int().min(0)]),
      kind: z.enum(["a"]),
    });

    const args = { money: 5, count: 2, rate: 1.5, percent: 100, share: 0.4, level: 2, limit: 4, kind: "a" };
    const recorded = [toRecorded({ name: "file create_thing 1", kind: "ok", args })];
    const added = bySource(build({ recorded, functionCases: toFunctionCases([], schema) }).cases, "generated");

    expect(added.filter(({ name }) => /zero|decimals/.test(name)).map((item) => [item.name, item.args])).toEqual([
      ["generated: money zero", { ...args, money: 0 }],
      ["generated: rate zero", { ...args, rate: 0 }],
      ["generated: rate many decimals", { ...args, rate: 1.623456789 }],
      ["generated: percent many decimals", { ...args, percent: 99.876543211 }],
      ["generated: share many decimals", { ...args, share: 0.276543211 }],
      ["generated: level many decimals", { ...args, level: 2.123456789 }],
      ["generated: limit many decimals", { ...args, limit: 4.123456789 }],
    ]);
  });

  test("leaves a top-level argument out only when it has a default", () => {
    const names = toNames(build({ functionCases: toFunctionCases([]) }).cases);

    expect(names).not.toContain("generated: note left out");
    expect(names).toContain("generated: body.memo left out");
  });

  test("skips paths under an absent parent and changes equal to the base", () => {
    const recorded = [toRecorded({ name: "file create_thing 1", kind: "ok", args: { note: null } })];
    const names = toNames(build({ recorded, functionCases: toFunctionCases([]) }).cases);

    expect(names).not.toContain("generated: note null");
    expect(names.some((name) => name.startsWith("generated: body."))).toBe(false);
    expect(names.some((name) => name.startsWith("generated: lines.0"))).toBe(false);
  });

  test("walks every non-null branch of a union", () => {
    const schema = z.object({
      value: z.union([z.string().min(2), z.number().gt(0).lt(10)]).nullable(),
      tree: z.json(),
      entry: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("in"), amount: z.number().max(5) }),
        z.object({ kind: z.literal("out"), amount: z.number().max(9) }),
      ]),
    });

    const recorded = [toRecorded({ name: "file create_thing 1", kind: "ok", args: { value: "abc", tree: [1], entry: { kind: "in", amount: 1 } } })];
    const names = toNames(build({ recorded, functionCases: toFunctionCases([], schema) }).cases);

    expect(names).toEqual(
      expect.arrayContaining([
        "generated: value wrong type",
        "generated: value below minLength",
        "generated: value at exclusive minimum",
        "generated: value above exclusive maximum",
        "generated: tree null",
        "generated: tree.0 null",
        "generated: entry.kind value out",
        "generated: entry.kind unknown value",
        "generated: entry.amount above maximum",
        "generated: entry.amount above maximum 2",
      ])
    );

    expect(names).not.toContain("generated: tree wrong type");
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("buildCases", () => {
  test("orders the sources and builds written cases on the base state", () => {
    const functionCases = toFunctionCases([{ name: "cheap", args: ARGS, setup: ["select 1"] }]);
    const { cases, hasBaseCase } = build({ functionCases });

    expect(hasBaseCase).toBe(true);
    expect([...new Set(cases.map((item) => item.source))]).toEqual(["recorded", "written", "access", "clock", "generated"]);

    expect(cases[1]).toEqual({
      name: "written: cheap",
      fn: "create_thing",
      source: "written",
      args: ARGS,
      now: STARTED_AT,
      stateHash: BASE_STATE_HASH,
      sequences: {},
      setup: ["select 1"],
    });
  });

  test("builds from the first recorded success", () => {
    const recorded = [
      toRecorded({ name: "file create_thing 1", kind: "error", args: { count: 0 } }),
      toRecorded({ name: "file create_thing 2", kind: "ok", args: { count: 2 } }),
    ];
    const { cases } = build({ recorded });

    expect(cases.slice(0, 2)).toEqual(recorded);
    expect(bySource(cases, "clock")[0]?.args).toEqual({ count: 2 });
  });

  test("builds from the success with the most values, and from the first of two equal ones", () => {
    const withResult = (n: number, result: TJson, hasOwnTriggers = false): TParityCase => {
      const { recording, ...parityCase } = toRecorded({ name: `file create_thing ${n}`, kind: "ok", args: { count: n } });

      return { ...parityCase, recording: recording && { ...recording, hasOwnTriggers, outcome: { kind: "ok", result } } };
    };

    const toBaseArgs = (recorded: TParityCase[]) => bySource(build({ recorded }).cases, "clock")[0]?.args;
    const empty = withResult(1, { rows: [], total: 0 });
    const long = withResult(2, { rows: ["a much longer text than all the others together"], total: 1, note: null, day: null });
    const rich = withResult(3, { rows: [{ id: 1, isOpen: false }], total: 1 });
    const equal = withResult(4, { rows: [{ id: 2, isOpen: true }], total: 1 });

    expect(toBaseArgs([empty, long, rich, equal])).toEqual({ count: 3 });
    expect(toBaseArgs([empty, long, equal, rich])).toEqual({ count: 4 });
    expect(toBaseArgs([empty, withResult(5, [1, 2, 3, 4], true)])).toEqual({ count: 1 });
  });

  test("has only recorded, access and clock cases without function cases", () => {
    const { cases } = build({});

    expect([...new Set(cases.map((item) => item.source))]).toEqual(["recorded", "access", "clock"]);
    expect(cases).toHaveLength(1 + 9 + 2);
  });

  test("has no base case without a recorded success or a written case", () => {
    const recorded = [toRecorded({ name: "file create_thing 1", kind: "error" })];

    expect(build({ recorded, functionCases: toFunctionCases([]) })).toEqual({ cases: recorded, hasBaseCase: false });
    expect(build({ recorded: [] })).toEqual({ cases: [], hasBaseCase: false });
  });

  test("keeps names unique", () => {
    const written = { name: "twice", args: ARGS };
    const names = toNames(build({ recorded: [], functionCases: toFunctionCases([written, written]) }).cases);

    expect(names.slice(0, 2)).toEqual(["written: twice", "written: twice 2"]);
  });

  test("has a handler and cases for exactly the ported functions", () => {
    const ported = Object.keys(rpcContract).sort();

    expect(Object.keys(rpcRegistry).sort()).toEqual(ported);
    expect([...parityTarget.keys()].sort()).toEqual(ported);
    expect(Object.keys(casesByFunction).sort()).toEqual(ported);
  });
});
