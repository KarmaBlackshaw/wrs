import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { loanRpc } from "../../src/rpc/loan.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const OVER_INT = 2_147_483_648;
const LOAN = { type: "loan", principal: 1, termMonths: 1 };
const REASON = { reason: "No" };
const RELEASE = { authorizationFileId: ID };

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("request_loan", () => {
  const { args } = loanRpc.request_loan;

  it.each([
    { name: "a loan of the smallest amount and term", body: LOAN, fields: undefined },
    { name: "the highest principal", body: { ...LOAN, principal: OVER_INT - 1 }, fields: undefined },
    { name: "an advance without a term", body: { type: "advance", principal: 1 }, fields: undefined },
    { name: "a principal of 0", body: { ...LOAN, principal: 0 }, fields: ["body.principal"] },
    { name: "a principal of 1.5", body: { ...LOAN, principal: 1.5 }, fields: ["body.principal"] },
    { name: "a principal above its column", body: { ...LOAN, principal: OVER_INT }, fields: ["body.principal"] },
    { name: "a principal as text", body: { ...LOAN, principal: "1" }, fields: ["body.principal"] },
    { name: "a term of 0", body: { ...LOAN, termMonths: 0 }, fields: ["body.termMonths"] },
    { name: "a term of 1.5", body: { ...LOAN, termMonths: 1.5 }, fields: ["body.termMonths"] },
    { name: "a null term", body: { ...LOAN, termMonths: null }, fields: ["body.termMonths"] },
    { name: "an unknown type", body: { ...LOAN, type: "gift" }, fields: ["body.type"] },
    { name: "a null body", body: null, fields: ["body"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { body })).toEqual(fields);
  });

  it("refuses an extra argument", () => {
    expect(toFields(args, { body: LOAN, extra: 1 })).toEqual([""]);
  });

  it("drops an extra key in the body", () => {
    expect(args.parse({ body: { ...LOAN, extra: 1 } })).toEqual({ body: LOAN });
  });
});

describe.each([
  { fn: "get_loan_schedule", args: loanRpc.get_loan_schedule.args, rest: {} },
  { fn: "reject_loan", args: loanRpc.reject_loan.args, rest: { body: REASON } },
  { fn: "release_loan", args: loanRpc.release_loan.args, rest: { body: RELEASE } },
])("the arguments of $fn", ({ args, rest }) => {
  it.each([
    { name: "a uuid", raw: { id: ID }, fields: undefined },
    { name: "a null id, which the handler answers as an unknown loan", raw: { id: null }, fields: undefined },
    { name: "an id that is not a uuid", raw: { id: "loan" }, fields: ["id"] },
    { name: "no id", raw: {}, fields: ["id"] },
    { name: "an extra argument", raw: { id: ID, extra: 1 }, fields: [""] },
  ])("$name", ({ raw, fields }) => {
    expect(toFields(args, { ...rest, ...raw })).toEqual(fields);
  });
});

describe("reject_loan body", () => {
  const { args } = loanRpc.reject_loan;

  it.each([
    { name: "a reason of 255 characters between spaces", body: { reason: ` ${"a".repeat(255)} ` }, fields: undefined },
    { name: "an empty reason", body: { reason: "" }, fields: ["body.reason"] },
    { name: "a reason of spaces", body: { reason: "   " }, fields: ["body.reason"] },
    { name: "a reason of 256 characters", body: { reason: "a".repeat(256) }, fields: ["body.reason"] },
    { name: "a null reason", body: { reason: null }, fields: ["body.reason"] },
    { name: "a null body", body: null, fields: ["body"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { id: ID, body })).toEqual(fields);
  });

  it("drops an extra key in the body", () => {
    expect(args.parse({ id: ID, body: { ...REASON, extra: 1 } })).toEqual({ id: ID, body: REASON });
  });
});

describe("release_loan body", () => {
  const { args } = loanRpc.release_loan;

  it.each([
    { name: "no file id", body: {}, fields: ["body.authorizationFileId"] },
    { name: "a null file id", body: { authorizationFileId: null }, fields: ["body.authorizationFileId"] },
    { name: "a file id that is not a uuid", body: { authorizationFileId: "iou" }, fields: ["body.authorizationFileId"] },
    { name: "a null body", body: null, fields: ["body"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { id: ID, body })).toEqual(fields);
  });

  it("drops an extra key in the body", () => {
    expect(args.parse({ id: ID, body: { ...RELEASE, extra: 1 } })).toEqual({ id: ID, body: RELEASE });
  });
});

describe("list_loans", () => {
  const { args } = loanRpc.list_loans;

  it.each([
    { name: "no query", raw: {}, fields: undefined },
    { name: "a status, a page and a search of 100 characters", raw: { query: { status: "released", page: 1, q: "a".repeat(100) } }, fields: undefined },
    { name: "an unknown status", raw: { query: { status: "open" } }, fields: ["query.status"] },
    { name: "a search of 101 characters", raw: { query: { q: "a".repeat(101) } }, fields: ["query.q"] },
    { name: "page 0", raw: { query: { page: 0 } }, fields: ["query.page"] },
    { name: "an extra argument", raw: { extra: 1 }, fields: [""] },
  ])("$name", ({ raw, fields }) => {
    expect(toFields(args, raw)).toEqual(fields);
  });

  it("drops an extra key in the query", () => {
    expect(args.parse({ query: { extra: "1" } })).toEqual({ query: {} });
  });
});
