import type { TReportColumn, TReportTable } from "@wrs/contract/report";
import { describe, expect, test } from "vitest";
import { toReportCsv } from "../../../../domain/report/csv/toReportCsv.ts";
import { toExpectedColumns } from "../../../db/support/toExpectedColumns.ts";

const TWO_COLUMNS = toExpectedColumns([
  ["a", "A", "text"],
  ["b", "B", "text"],
]);

const toCell = ({ format, value }: { format: TReportColumn["format"]; value: TReportTable["rows"][number][string] }) => {
  const text = toReportCsv({ columns: toExpectedColumns([["value", "Value", format]]), rows: [{ value }] });

  return text.slice("Value\r\n".length, -"\r\n".length);
};

describe("the lines", () => {
  test("quotes a header label and never guards it", () => {
    const columns = toExpectedColumns([
      ["a", 'Cups, "big"', "text"],
      ["b", "=x", "text"],
    ]);

    expect(toReportCsv({ columns, rows: [] })).toBe('"Cups, ""big""",=x\r\n');
  });

  test("leaves a missing key and a null empty", () => {
    expect(toReportCsv({ columns: TWO_COLUMNS, rows: [{ b: null }] })).toBe("A,B\r\n,\r\n");
  });

  test("takes the order of the columns and ignores other keys", () => {
    expect(toReportCsv({ columns: TWO_COLUMNS, rows: [{ b: "2", c: "3", a: "1" }, { a: "4" }] })).toBe("A,B\r\n1,2\r\n4,\r\n");
  });

  test("is one empty line without columns", () => {
    expect(toReportCsv({ columns: [], rows: [] })).toBe("\r\n");
  });
});

describe("the cells", () => {
  test.each([
    { value: 0, text: "0.00" },
    { value: 5, text: "0.05" },
    { value: -5, text: "-0.05" },
    { value: 100, text: "1.00" },
    { value: 123_456, text: "1234.56" },
    { value: 4_000_000_000, text: "40000000.00" },
  ])("writes $value centavos as $text", ({ value, text }) => {
    expect(toCell({ format: "money", value })).toBe(text);
  });

  test.each([
    { value: 10.001, text: "10.001" },
    { value: 15, text: "15" },
    { value: 0.5, text: "0.5" },
    { value: -3, text: "-3" },
    { value: -0, text: "0" },
    { value: 4_000_000_000, text: "4000000000" },
  ])("writes the number $text as it is", ({ value, text }) => {
    expect(toCell({ format: "number", value })).toBe(text);
  });

  test.each([
    { format: "date", value: "2026-06-10", text: "2026-06-10" },
    { format: "datetime", value: "2026-06-10T16:00:00.000Z", text: "2026-06-11 00:00" },
    { format: "datetime", value: "2026-06-10T15:59:59.999Z", text: "2026-06-10 23:59" },
    { format: "text", value: "2026-06-10T16:00:00.000Z", text: "2026-06-10T16:00:00.000Z" },
  ] as const)("writes $value of a $format column as $text", ({ format, value, text }) => {
    expect(toCell({ format, value })).toBe(text);
  });

  test.each(["=x", "+x", "-x", "@x", "\tx"])("guards the text %j with an apostrophe", (value) => {
    expect(toCell({ format: "text", value })).toBe(`'${value}`);
  });

  test("guards and quotes a text that starts with a carriage return", () => {
    expect(toCell({ format: "text", value: "\rx" })).toBe(`"'\rx"`);
  });

  test("only quotes a text that starts with a line feed", () => {
    expect(toCell({ format: "text", value: "\nx" })).toBe('"\nx"');
  });
});
