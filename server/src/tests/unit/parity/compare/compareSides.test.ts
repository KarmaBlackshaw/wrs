import type { TErrorEnvelope } from "@wrs/contract/common";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { compareSides } from "../../../parity/compare/compareSides.ts";
import type { TCompareSides, TObservation, TOutcome, TRowDiff } from "../../../parity/types.ts";

const ORACLE_TIME = "2026-12-30T10:00:00.123456+00:00";
const NODE_TIME = "2026-12-30T10:00:05.654321+00:00";
const BUSINESS_TIME = "2026-12-29 08:00:00+00";
const HASH = `$2a$06$${"a".repeat(53)}`;

const observe = (part: Partial<TObservation> = {}): TObservation => ({
  outcome: { kind: "ok", result: null },
  rows: [],
  locks: [],
  strayRows: [],
  isAborted: false,
  transactionTime: ORACLE_TIME,
  ...part,
});

const fail = (body: TErrorEnvelope, statusCode = 400): Partial<TObservation> => ({ outcome: { kind: "error", statusCode, body } });

const succeed = (result: Extract<TOutcome, { kind: "ok" }>["result"]): Partial<TObservation> => ({ outcome: { kind: "ok", result } });

const toRow = (cell: string): TRowDiff => ({ table: "public.payments", key: "p1", before: null, after: { value: cell } });

type TParts = Omit<Partial<TCompareSides>, "oracle" | "node"> & { oracle?: Partial<TObservation>; node?: Partial<TObservation> };

const compare = ({ oracle, node, ...options }: TParts) =>
  compareSides({
    fn: "create_payment",
    args: {},
    knownIds: new Set(),
    times: { oracle: [[ORACLE_TIME]], node: [[NODE_TIME]] },
    isPasswordMatch: async () => false,
    isLockChecked: true,
    ...options,
    oracle: observe(oracle),
    node: observe({ transactionTime: NODE_TIME, ...node }),
  });

const EQUAL = { differences: [], notes: [] };

describe("outcome", () => {
  const invalid: TErrorEnvelope = { code: "validation", message: "Some fields are invalid.", details: { field: "body.amount" } };

  test("accepts a void result and the same error on both sides", async () => {
    const empty = await compare({});
    const error = await compare({ oracle: fail(invalid), node: fail(invalid) });

    expect(empty).toStrictEqual(EQUAL);
    expect(error).toStrictEqual(EQUAL);
  });

  test("finds a call that should have failed, and lists its rows", async () => {
    const { differences } = await compare({
      oracle: fail({ code: "auth.role_forbidden", message: "Your role can't do this." }, 403),
      node: { rows: [toRow("5")] },
    });

    expect(differences.map(({ path }) => path)).toStrictEqual(["outcome", "rows public.payments p1"]);
    expect(differences[0]?.oracle).toContain("auth.role_forbidden");
    expect(differences[0]?.node).toBe("ok null");
  });

  test("finds a call that should have succeeded, even with the error as its result", async () => {
    const body = { statusCode: 400, code: "conflict", message: "Taken.", details: null };
    const { differences } = await compare({ oracle: succeed(body), node: fail({ code: "conflict", message: "Taken." }) });

    expect(differences.map(({ path }) => path)).toStrictEqual(["outcome"]);
  });

  test.each<[string, Partial<TObservation>, string]>([
    ["status", fail(invalid, 422), "outcome.statusCode"],
    ["code", fail({ ...invalid, code: "conflict" }), "outcome.code"],
    ["message", fail({ ...invalid, message: "Some fields are invalid" }), "outcome.message"],
    ["field", fail({ ...invalid, details: { field: "body.note" } }), "outcome.details.field"],
    ["no details", fail({ code: "validation", message: invalid.message }), "outcome.details"],
    ["more details", fail({ ...invalid, details: { field: "body.amount", max: 5 } }), "outcome.details.max"],
  ])("finds one wrong part of an error: %s", async (_, node, path) => {
    const { differences } = await compare({ oracle: fail(invalid), node });

    expect(differences.map((difference) => difference.path)).toStrictEqual([path]);
  });

  describe("another validation field", () => {
    const argsSchema = z.object({ body: z.object({ amount: z.number(), note: z.string(), lines: z.array(z.object({ qty: z.number() })) }) });
    const args = { body: { amount: "x", note: null, lines: [{ qty: "x" }] } };

    const failAt = (field: string) => fail({ ...invalid, details: { field } });

    test.each([
      ["body.amount", "body.note"],
      ["body.amount", "body.lines.0.qty"],
      ["amount", "note"],
      ["lines.0.qty", "amount"],
      ["other", "lines.0.qty"],
    ])("is accepted with a note when the schema reports it in the same form: %s, %s", async (old, field) => {
      const result = await compare({ oracle: failAt(old), node: failAt(field), args, argsSchema });

      expect(result).toStrictEqual({
        differences: [],
        notes: [`outcome.details.field: oracle "${old}", node "${field}" (the args schema reports it too)`],
      });
    });

    test.each([
      ["amount", "body.amount"],
      ["amount", "body.note"],
      ["lines.0.qty", "body.lines.0.qty"],
      ["body.amount", "amount"],
      ["body.amount", "note"],
    ])("fails when it is written in the other form: %s, %s", async (old, field) => {
      const { differences, notes } = await compare({ oracle: failAt(old), node: failAt(field), args, argsSchema });

      expect(differences).toStrictEqual([{ path: "outcome.details.field", oracle: `"${old}"`, node: `"${field}"` }]);
      expect(notes).toStrictEqual([]);
    });

    test("is accepted as the name of a whole argument, and the same field gives no note", async () => {
      const whole = { args: { id: "x", body: null }, argsSchema: z.object({ id: z.uuid(), body: z.object({}) }) };
      const other = await compare({ oracle: failAt("id"), node: failAt("body"), ...whole });
      const same = await compare({ oracle: failAt("id"), node: failAt("id"), ...whole });

      expect(other.differences).toStrictEqual([]);
      expect(other.notes).toHaveLength(1);
      expect(same).toStrictEqual(EQUAL);
    });

    test.each(["body.other", "lines", "qty", "body", ""])("fails when the schema does not report it: %s", async (field) => {
      const { differences } = await compare({ oracle: fail(invalid), node: fail({ ...invalid, details: { field } }), args, argsSchema });

      expect(differences.map(({ path }) => path)).toStrictEqual(["outcome.details.field"]);
    });

    test("fails when the arguments fit the schema", async () => {
      const fitting = { body: { amount: 5, note: "a", lines: [] } };
      const node = fail({ ...invalid, details: { field: "body.note" } });
      const { differences } = await compare({ oracle: fail(invalid), node, args: fitting, argsSchema });

      expect(differences.map(({ path }) => path)).toStrictEqual(["outcome.details.field"]);
    });

    test.each<[string, Partial<TObservation>, string]>([
      ["message", fail({ code: "validation", message: "Bad.", details: { field: "body.note" } }), "outcome.message"],
      ["status", fail({ ...invalid, details: { field: "body.note" } }, 422), "outcome.statusCode"],
      ["other details", fail({ ...invalid, details: { field: "body.note", max: 5 } }), "outcome.details.max"],
    ])("does not excuse a different %s", async (_, node, path) => {
      const { differences } = await compare({ oracle: fail(invalid), node, args, argsSchema });

      expect(differences.map((difference) => difference.path)).toStrictEqual([path]);
    });

    test("does not excuse an empty field when a whole argument is wrong", async () => {
      const node = fail({ ...invalid, details: { field: "" } });
      const { differences } = await compare({ oracle: fail(invalid), node, args: { body: "x" }, argsSchema });

      expect(differences.map(({ path }) => path)).toStrictEqual(["outcome.details.field"]);
    });

    test("does not excuse a reported field that the old details do not have", async () => {
      const oracle = fail({ ...invalid, details: { max: 5 } });
      const node = fail({ ...invalid, details: { field: "body.note", max: 5 } });
      const { differences } = await compare({ oracle, node, args, argsSchema });

      expect(differences.map(({ path }) => path)).toStrictEqual(["outcome.details.field"]);
    });

    test("does not excuse a field when the old error names none, nor another code", async () => {
      const bare = await compare({ oracle: fail({ code: "validation", message: invalid.message }), node: fail(invalid), args, argsSchema });

      const conflict = await compare({
        oracle: fail({ ...invalid, code: "conflict" }),
        node: fail({ ...invalid, code: "conflict", details: { field: "body.note" } }),
        args,
        argsSchema,
      });

      expect(bare.differences).toHaveLength(1);
      expect(conflict.differences).toHaveLength(1);
    });
  });
});

describe("transaction time", () => {
  test("is equal at the same place on both sides, each with its own time", async () => {
    const result = await compare({
      oracle: { ...succeed({ at: "2026-12-30T10:00:00.123Z" }), rows: [toRow("2026-12-30 10:00:00.123456+00")] },
      node: { ...succeed({ at: "2026-12-30T10:00:05.654Z" }), rows: [toRow("2026-12-30 10:00:05.654+00")] },
    });

    expect(result).toStrictEqual(EQUAL);
  });

  const MILLISECONDS = "<transaction time as dateTtime.sssZ>";

  test.each([
    ["2026-12-30T10:00:05.654321Z", "<transaction time as dateTtime.ssssssZ>"],
    ["2026-12-30T10:00:05.654+00:00", "<transaction time as dateTtime+00:00>"],
    ["2026-12-30T10:00:05.654321+00:00", "<transaction time as dateTtime+00:00>"],
    ["2026-12-30T18:00:05.654+08:00", "<transaction time as dateTtime+08:00>"],
    ["2026-12-30 10:00:05.654+00", "<transaction time as date time+00>"],
  ])("in another written form is a difference in a response, an error and a stored JSON value: %s", async (at, token) => {
    const old = "2026-12-30T10:00:00.123Z";
    const toBody = (time: string): TErrorEnvelope => ({ code: "conflict", message: "Taken.", details: { at: time } });
    const response = await compare({ oracle: succeed({ at: old }), node: succeed({ at }) });
    const error = await compare({ oracle: fail(toBody(old)), node: fail(toBody(at)) });
    const stored = await compare({ oracle: { rows: [toRow(`{"at": "${old}"}`)] }, node: { rows: [toRow(`{"at": "${at}"}`)] } });

    expect(response.differences).toStrictEqual([{ path: "response.at", oracle: `"${MILLISECONDS}"`, node: `"${token}"` }]);
    expect(error.differences).toStrictEqual([{ path: "outcome.details.at", oracle: `"${MILLISECONDS}"`, node: `"${token}"` }]);
    expect(stored.differences).toStrictEqual([{ path: "rows public.payments p1 value", oracle: `{"at": "${MILLISECONDS}"}`, node: `{"at": "${token}"}` }]);
  });

  test.each([
    ["2026-12-30T10:00:05+00:00", "2026-12-30T10:00:05+00:00"],
    ["2026-12-30T10:00:05.6+00:00", "2026-12-30T10:00:05.6+00:00"],
    ["2026-12-30 10:00:05.65+00", "2026-12-30 10:00:05.65+00"],
    ["2026-12-30 10:00:05.654+00", "2026-12-30 10:00:05.654321+00"],
  ])("with a numeric offset is equal with any number of digits: %s", async (at, nodeTime) => {
    const oracleTime = at.includes("T") ? "2026-12-30T10:00:00.123456+00:00" : "2026-12-30 10:00:00.123456+00";
    const times = { oracle: [[ORACLE_TIME]], node: [[nodeTime]] };
    const result = await compare({ oracle: succeed({ at: oracleTime }), node: succeed({ at }), times });

    expect(result).toStrictEqual(EQUAL);
  });

  test("as Postgres text in a response differs from the ISO form, both ways", async () => {
    const iso = MILLISECONDS;
    const text = "<transaction time as date time+00>";

    const forward = await compare({
      oracle: succeed({ at: "2026-12-30T10:00:00.123Z" }),
      node: succeed({ at: "2026-12-30 10:00:05.654+00" }),
    });

    const backward = await compare({
      oracle: succeed({ at: "2026-12-30 10:00:00.123+00" }),
      node: succeed({ at: "2026-12-30T10:00:05.654Z" }),
    });

    expect(forward.differences).toStrictEqual([{ path: "response.at", oracle: `"${iso}"`, node: `"${text}"` }]);
    expect(backward.differences).toStrictEqual([{ path: "response.at", oracle: `"${text}"`, node: `"${iso}"` }]);
  });

  test("as Postgres text in the response of both sides is equal", async () => {
    const result = await compare({
      oracle: succeed({ at: "2026-12-30 10:00:00.123+00" }),
      node: succeed({ at: "2026-12-30 10:00:05.654+00" }),
    });

    expect(result).toStrictEqual(EQUAL);
  });

  test("as Postgres text at the cursor of pull_snapshot differs from the ISO form", async () => {
    const { differences } = await compare({
      fn: "pull_snapshot",
      oracle: succeed({ cursor: "2026-12-30T09:59:30.123Z" }),
      node: succeed({ cursor: "2026-12-30 09:59:35.654+00" }),
    });

    expect(differences.map(({ path }) => path)).toStrictEqual(["response.cursor"]);
  });

  test("leaves any other time in a response an exact text", async () => {
    const { differences } = await compare({ oracle: succeed({ at: "2026-12-29T08:00:00.000Z" }), node: succeed({ at: "2026-12-29T08:00:00+00:00" }) });

    expect(differences.map(({ path }) => path)).toStrictEqual(["response.at"]);
  });

  test("differs from a business date, both ways", async () => {
    const forward = await compare({ oracle: { rows: [toRow(BUSINESS_TIME)] }, node: { rows: [toRow("2026-12-30 10:00:05.654+00")] } });
    const backward = await compare({ oracle: { rows: [toRow("2026-12-30 10:00:00.123+00")] }, node: { rows: [toRow(BUSINESS_TIME)] } });
    const path = "rows public.payments p1 value";

    expect(forward.differences).toStrictEqual([{ path, oracle: BUSINESS_TIME, node: "<transaction time as date time+00>" }]);
    expect(backward.differences).toStrictEqual([{ path, oracle: "<transaction time as date time+00>", node: BUSINESS_TIME }]);
  });

  test("of the other side is no transaction time", async () => {
    const { differences } = await compare({ oracle: { rows: [toRow(ORACLE_TIME)] }, node: { rows: [toRow(ORACLE_TIME)] } });

    expect(differences).toHaveLength(1);
  });

  test("of the first call is not the time of the second", async () => {
    const times = { oracle: [[ORACLE_TIME], ["2026-12-30T10:00:01+00:00"]], node: [[NODE_TIME], ["2026-12-30T10:00:06+00:00"]] };

    const { differences } = await compare({
      oracle: { rows: [toRow("2026-12-30 10:00:01+00")] },
      node: { rows: [toRow("2026-12-30 10:00:05.654321+00")] },
      times,
    });

    expect(differences).toStrictEqual([
      { path: "rows public.payments p1 value", oracle: "<transaction time 2 as date time+00>", node: "<transaction time as date time+00>" },
    ]);
  });
});

test("a hash of the wrong text is a difference, a hash of the right one is not", async () => {
  const nodeHash = `$2b$12$${"b".repeat(53)}`;
  const args = { body: { username: "ana", password: "s3cret" } };
  const sides = { oracle: { rows: [toRow(HASH)] }, node: { rows: [toRow(nodeHash)] }, args };

  const right = await compare({ ...sides, isPasswordMatch: async ({ text }) => text === "s3cret" });
  const wrong = await compare({ ...sides, isPasswordMatch: async ({ text, hash }) => text === (hash === HASH ? "s3cret" : "ana") });

  expect(right).toStrictEqual(EQUAL);

  expect(wrong.differences).toStrictEqual([
    { path: "rows public.payments p1 value", oracle: "<password args.body.password>", node: "<password args.body.username>" },
  ]);
});

test("a new hash that matches no argument fails even when both sides have one", async () => {
  const sides = { oracle: { rows: [toRow(HASH)] }, node: { rows: [toRow(`$2b$12$${"b".repeat(53)}`)] }, args: { password: "s3cret" } };
  const { differences } = await compare(sides);

  expect(differences).toStrictEqual([{ path: "rows public.payments p1 value (hash cannot be checked)", oracle: "<unknown hash>", node: "<unknown hash>" }]);
});

test("an unchanged hash is no reason to fail", async () => {
  const row = { table: "public.employees", key: "e1", before: { hash: HASH, name: "a" }, after: { hash: HASH, name: "b" } };
  const result = await compare({ oracle: { rows: [row] }, node: { rows: [row] } });

  expect(result).toStrictEqual(EQUAL);
});

describe("node-only failures", () => {
  describe("a result that does not fit the schema", () => {
    const resultSchema = z.object({ total: z.number().max(10), other: z.number().max(10).optional() });
    const tooBig = succeed({ total: 11 });
    const TOO_BIG = "total: Too big: expected number to be <=10";

    test("fails in a recorded or written case where the old one does not fit either, and blames the contract", async () => {
      const result = await compare({ oracle: tooBig, node: tooBig, resultSchema });

      expect(result).toStrictEqual({
        differences: [{ path: "result schema", oracle: "a result that does not fit either: correct the schema in the contract", node: TOO_BIG }],
        notes: [],
      });
    });

    test("is a note in a case the tool derived where the old one has the same problem", async () => {
      const result = await compare({ oracle: tooBig, node: tooBig, resultSchema, isDerivedCase: true });

      expect(result).toStrictEqual({ differences: [], notes: [`result schema: the old result does not fit either: ${TOO_BIG}`] });
    });

    test.each([
      ["fits", { total: 5 }, "a result that fits the schema"],
      ["has a problem at another path", { total: 5, other: 11 }, "a result without these problems, but with others"],
      ["has another problem at the same path", { total: "x" }, "a result without these problems, but with others"],
    ])("fails in a derived case where the old one %s", async (_, old, text) => {
      const { differences, notes } = await compare({ oracle: succeed(old), node: tooBig, resultSchema, isDerivedCase: true });

      expect(differences).toContainEqual({ path: "result schema", oracle: text, node: TOO_BIG });
      expect(notes).toStrictEqual([]);
    });

    test("keeps the problem of Node apart from the shared one", async () => {
      const node = succeed({ total: 11, other: 12 });
      const { differences, notes } = await compare({ oracle: tooBig, node, resultSchema, isDerivedCase: true });

      expect(differences).toContainEqual({
        path: "result schema",
        oracle: "a result without these problems, but with others",
        node: expect.stringMatching(/^other: [^;]*$/),
      });

      expect(notes).toStrictEqual([`result schema: the old result does not fit either: ${TOO_BIG}`]);
    });

    test("names the first three problems and counts the rest", async () => {
      const both = succeed([11, 12, 13, 14, 15]);
      const { notes } = await compare({ oracle: both, node: both, resultSchema: z.array(z.number().max(10)), isDerivedCase: true });

      expect(notes).toStrictEqual([expect.stringMatching(/either: 0: [^;]*; 1: [^;]*; 2: [^;]*; 2 more$/)]);
    });

    test("does not say that the old result fits when the old function gives an error", async () => {
      const { differences } = await compare({ oracle: fail({ code: "conflict", message: "Taken." }, 409), node: tooBig, resultSchema });

      expect(differences).toContainEqual({ path: "result schema", oracle: "an error, which has no result", node: TOO_BIG });
    });
  });

  test("the schema is not asked about an error", async () => {
    const error = fail({ code: "conflict", message: "Taken." }, 409);
    const result = await compare({ oracle: error, node: error, resultSchema: z.object({}) });

    expect(result).toStrictEqual(EQUAL);
  });

  test("an aborted transaction", async () => {
    const { differences } = await compare({ node: { isAborted: true } });

    expect(differences.map(({ path }) => path)).toStrictEqual(["transaction"]);
  });

  test("a row committed by another connection, also after the right error", async () => {
    const error = fail({ code: "conflict", message: "Taken." }, 409);
    const { differences } = await compare({ oracle: error, node: { ...error, strayRows: [toRow("5")] } });

    expect(differences).toStrictEqual([
      { path: "stray rows public.payments p1", oracle: "<missing>", node: 'inserted {"value":"5"}, committed by another connection' },
    ]);
  });
});

describe("locks", () => {
  const lock: Partial<TObservation> = { locks: [{ kind: "row", table: "public.customers", key: "c1", mode: "update" }] };

  test("a missing lock fails and an extra one is a note", async () => {
    const missing = await compare({ oracle: lock });
    const extra = await compare({ node: lock });

    expect(missing).toStrictEqual({ differences: [{ path: "locks public.customers c1", oracle: "update", node: "none" }], notes: [] });
    expect(extra).toStrictEqual({ differences: [], notes: ["locks public.customers c1: oracle none, node update (extra)"] });
  });

  test("are not compared for a failed call or when the caller says so", async () => {
    const error = fail({ code: "conflict", message: "Taken." }, 409);
    const failed = await compare({ oracle: { ...error, ...lock }, node: error });
    const unchecked = await compare({ oracle: lock, isLockChecked: false });

    expect(failed).toStrictEqual(EQUAL);
    expect(unchecked).toStrictEqual(EQUAL);
  });
});

test("cuts long values around the place where they differ", async () => {
  const start = "a".repeat(5000);
  const { differences } = await compare({ oracle: { rows: [toRow(`${start}125`)] }, node: { rows: [toRow(`${start}124`)] } });

  expect(differences).toStrictEqual([{ path: "rows public.payments p1 value", oracle: `…${"a".repeat(38)}125`, node: `…${"a".repeat(38)}124` }]);
});
