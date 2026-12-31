import { describe, expect, test } from "vitest";
import { toRecordedCases } from "../../../parity/run/toRecordedCases.ts";
import type { TRecordedCall } from "../../../parity/types.ts";

const ACTOR_ID = "00000000-0000-4000-8000-000100000001";

const toCall = (changes: Partial<TRecordedCall> = {}): TRecordedCall => ({
  file: "payments.test.sql",
  fn: "create_payment",
  args: { body: { amount: 100 } },
  actorId: ACTOR_ID,
  workspace: "owner",
  now: "2026-12-30T10:00:00.123456+00:00",
  transactionTime: "2026-12-30T11:00:00.654321+00:00",
  mode: "",
  sequences: { receipt_seq: 4 },
  hasOwnTriggers: false,
  hasOrphanLogin: false,
  isNested: false,
  stateHash: "state-1",
  outcome: { kind: "ok", result: { id: "x" } },
  changes: [{ table: "public.payments", before: null, after: "(1)" }],
  ...changes,
});

describe("toRecordedCases", () => {
  test("keeps what the call was made with and what it did", () => {
    expect(toRecordedCases([toCall({ hasOwnTriggers: true, hasOrphanLogin: true, mode: "record" })])).toEqual([
      {
        name: "payments.test.sql create_payment 1",
        fn: "create_payment",
        source: "recorded",
        args: { body: { amount: 100 } },
        actorId: ACTOR_ID,
        workspace: "owner",
        now: "2026-12-30T10:00:00.123Z",
        stateHash: "state-1",
        sequences: { receipt_seq: 4 },
        recording: {
          now: "2026-12-30T10:00:00.123456+00:00",
          transactionTime: "2026-12-30T11:00:00.654321+00:00",
          mode: "record",
          outcome: { kind: "ok", result: { id: "x" } },
          changes: [{ table: "public.payments", before: null, after: "(1)" }],
          hasOwnTriggers: true,
          hasOrphanLogin: true,
        },
      },
    ]);
  });

  test("counts the calls of one function in one file, nested ones included", () => {
    const calls = [toCall(), toCall({ fn: "push_ops" }), toCall({ isNested: true }), toCall({ file: "void.test.sql" }), toCall()];

    expect(toRecordedCases(calls).map(({ name }) => name)).toEqual([
      "payments.test.sql create_payment 1",
      "payments.test.sql push_ops 1",
      "payments.test.sql create_payment 2",
      "void.test.sql create_payment 1",
      "payments.test.sql create_payment 3",
    ]);
  });

  test.each([
    ["2026-12-30T10:00:00.123499+00:00", "2026-12-30T10:00:00.123Z"],
    ["2026-12-30T10:00:00.1235+00:00", "2026-12-30T10:00:00.124Z"],
    ["2026-12-31T15:59:59.9995+00:00", "2026-12-31T16:00:00.000Z"],
    ["2026-12-30T18:00:00+08:00", "2026-12-30T10:00:00.000Z"],
  ])("rounds the clock %s half up to %s", (now, expected) => {
    expect(toRecordedCases([toCall({ now })])[0]?.now).toBe(expected);
  });

  test("throws on a clock it cannot read", () => {
    expect(() => toRecordedCases([toCall({ now: "infinity" })])).toThrow('Not a recorded time: "infinity"');
  });

  test("keeps the SQLSTATE and the constraint of an error, and neither for a success", () => {
    const outcome = {
      kind: "error",
      error: { sqlstate: "23503", message: "insert or update on table employees violates a foreign key", constraint: "employees_id_fkey" },
    } as const;

    const oldErrors = toRecordedCases([toCall({ outcome }), toCall()]).map(({ recording }) => recording?.oldError);

    expect(oldErrors).toStrictEqual([{ sqlstate: "23503", constraint: "employees_id_fkey" }, undefined]);
  });

  test("maps an error by who calls", () => {
    const outcome = { kind: "error", error: { sqlstate: "42501", message: "permission denied for schema api" } } as const;
    const outcomes = toRecordedCases([toCall({ outcome }), toCall({ outcome, actorId: undefined })]).map(({ recording }) => recording?.outcome);

    expect(outcomes).toEqual([
      { kind: "error", statusCode: 403, body: { code: "auth.role_forbidden", message: "Your role can't do this." } },
      { kind: "error", statusCode: 401, body: { code: "unauthorized", message: "Your session has expired. Log in again." } },
    ]);
  });
});
