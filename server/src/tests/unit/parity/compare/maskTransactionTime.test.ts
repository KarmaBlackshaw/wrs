import { describe, expect, test } from "vitest";
import { maskTransactionTime } from "../../../parity/compare/maskTransactionTime.ts";
import type { TJson } from "../../../parity/types.ts";

const TIME = "2026-12-30T10:00:00.123556+00:00";
const TOKEN = "<transaction time as dateTtime.sssZ>";

const maskResponse = ({ response, fn = "create_payment", times = [[TIME]] }: { response: TJson; fn?: string; times?: string[][] }) =>
  maskTransactionTime({ fn, side: { kind: "ok", response, rows: [] }, times }).response;

describe("maskTransactionTime", () => {
  test.each([
    ["exact, ISO", "2026-12-30T10:00:00.123556+00:00", "<transaction time as dateTtime+00:00>"],
    ["exact, Manila offset", "2026-12-30T18:00:00.123556+08:00", "<transaction time as dateTtime+08:00>"],
    ["cut", "2026-12-30T10:00:00.123Z", TOKEN],
    ["rounded half up", "2026-12-30T10:00:00.124Z", TOKEN],
  ])("replaces the time: %s", (_, text, token) => {
    expect(maskResponse({ response: { at: [`since ${text}, open`] } })).toStrictEqual({ at: [`since ${token}, open`] });
  });

  test.each([
    ["one millisecond later", "2026-12-30T10:00:00.125Z"],
    ["one millisecond earlier", "2026-12-30T10:00:00.122Z"],
    ["one microsecond off", "2026-12-30T10:00:00.123557+00:00"],
    ["cut to seconds", "2026-12-30T10:00:00Z"],
    ["same wall clock, other offset", "2026-12-30T10:00:00.123556+08:00"],
    ["no offset", "2026-12-30T10:00:00.123556"],
    ["date only", "2026-12-30"],
    ["30 seconds before", "2026-12-30T09:59:30.123Z"],
  ])("keeps any other time: %s", (_, text) => {
    expect(maskResponse({ response: text })).toBe(text);
  });

  test("does not round up below half a millisecond", () => {
    const times = [["2026-12-30T10:00:00.123499+00:00"]];

    expect(maskResponse({ response: "2026-12-30T10:00:00.124Z", times })).toBe("2026-12-30T10:00:00.124Z");
    expect(maskResponse({ response: "2026-12-30T10:00:00.124Z", times: [["2026-12-30T10:00:00.123500+00:00"]] })).toBe(TOKEN);
  });

  test("replaces the time in cells, also inside a jsonb cell", () => {
    const row = {
      table: "public.client_ops",
      key: "1",
      before: { created_at: null },
      after: { created_at: "2026-12-30 10:00:00.124+00", result: '{"paidAt": "2026-12-30T10:00:00.123Z"}' },
    };

    const { rows } = maskTransactionTime({ fn: "push_ops", side: { kind: "ok", response: null, rows: [row] }, times: [[TIME]] });

    expect(rows).toStrictEqual([{ ...row, after: { created_at: "<transaction time as date time+00>", result: `{"paidAt": "${TOKEN}"}` } }]);
  });

  test("gives each group its own token and the times of one group the same", () => {
    const times = [[TIME, "2026-12-30T11:00:00+00:00"], ["2026-12-30T12:00:00+00:00"]];

    expect(maskResponse({ response: ["2026-12-30T10:00:00.123Z", "2026-12-30T11:00:00.000Z", "2026-12-30T12:00:00.000Z"], times })).toStrictEqual([
      TOKEN,
      TOKEN,
      "<transaction time 2 as dateTtime.sssZ>",
    ]);
  });

  test("keeps both values when two keys become the same token", () => {
    const masked = maskResponse({ response: { "2026-12-30T10:00:00.123Z": 1, "2026-12-30T10:00:00.124Z": 2 } });

    expect(masked).toStrictEqual({ [TOKEN]: 1, "2026-12-30T10:00:00.124Z": 2 });
  });

  test("replaces the time minus 30 seconds only at the cursor of pull_snapshot", () => {
    const early = "2026-12-30T09:59:30.123Z";

    expect(maskResponse({ fn: "pull_snapshot", response: { cursor: early, orders: [{ cursor: early }] } })).toStrictEqual({
      cursor: "<transaction time - 30 s as dateTtime.sssZ>",
      orders: [{ cursor: early }],
    });

    expect(maskResponse({ fn: "list_orders", response: { cursor: early } })).toStrictEqual({ cursor: early });
  });

  test("stops on a transaction time it cannot read", () => {
    expect(() => maskResponse({ response: null, times: [["now"]] })).toThrow('Not a transaction time: "now"');
  });
});
