import type { TErrorEnvelope } from "@wrs/contract/common";
import { describe, expect, test } from "vitest";
import { toReceivedLines, type TReceivableLine } from "../../../../domain/purchaseOrder/toReceivedLines.ts";

const CONSUMABLE_LINE: TReceivableLine = {
  id: "00000000-0000-4000-ac00-00000000000a",
  consumableId: "00000000-0000-4000-a800-000000000001",
  containerType: null,
  unitCost: 250,
  remainingQty: 2.5,
};

const CONTAINER_LINE: TReceivableLine = {
  id: "00000000-0000-4000-ac00-00000000000b",
  consumableId: null,
  containerType: "slim",
  unitCost: 900,
  remainingQty: 10,
};

const ORDER_LINES = [CONSUMABLE_LINE, CONTAINER_LINE];
const UNKNOWN_ID = "00000000-0000-4000-ac00-0000000000ff";

const toReceived = (rawLines: unknown[]) => toReceivedLines({ rawLines, orderLines: ORDER_LINES });

const toError = (statusCode: number, body: TErrorEnvelope) => expect.objectContaining({ statusCode, body });

const toBadLine = (index: number, message = "Some fields are invalid.") => toError(400, { code: "validation", message, details: { field: "lines", index } });

const BAD_ID = toError(400, { code: "validation", message: "Some fields are invalid.", details: { field: "lines" } });

const GOOD = { lineId: CONSUMABLE_LINE.id, qty: 1 };

describe("toReceivedLines", () => {
  test("keeps the sent order and takes the order cost when none is sent", () => {
    const received = toReceived([
      { lineId: CONTAINER_LINE.id, qty: 10 },
      { lineId: CONSUMABLE_LINE.id.toUpperCase(), qty: 2.5, unitCost: null },
    ]);

    expect(received).toEqual([
      { line: CONTAINER_LINE, qty: 10, unitCost: 900 },
      { line: CONSUMABLE_LINE, qty: 2.5, unitCost: 250 },
    ]);
  });

  test.each([0, 300])("takes a sent cost of %s", (unitCost) => {
    const received = toReceived([{ ...GOOD, unitCost }]);

    expect(received).toMatchObject([{ unitCost }]);
  });

  test.each([
    { name: "a line that is not an object", line: "x" },
    { name: "a list as a line", line: [] },
    { name: "a missing quantity", line: { lineId: CONSUMABLE_LINE.id } },
    { name: "a quantity of zero", line: { ...GOOD, qty: 0 } },
    { name: "a quantity with four decimals", line: { ...GOOD, qty: 1.0005 } },
    { name: "a negative cost", line: { ...GOOD, unitCost: -1 } },
    { name: "a cost with a fraction", line: { ...GOOD, unitCost: 1.5 } },
    { name: "a bad quantity before a bad id", line: { lineId: "x", qty: 0 } },
  ])("refuses $name with its index", ({ line }) => {
    expect(() => toReceived([{ lineId: CONTAINER_LINE.id, qty: 1 }, line])).toThrow(toBadLine(1));
  });

  test.each([undefined, null, 5, "not-a-uuid"])("refuses the line id %s without an index", (lineId) => {
    expect(() =>
      toReceived([
        { lineId: CONTAINER_LINE.id, qty: 1 },
        { lineId, qty: 1 },
      ])
    ).toThrow(BAD_ID);
  });

  test.each([
    { name: "the same letters", lineId: CONSUMABLE_LINE.id },
    { name: "another letter case", lineId: CONSUMABLE_LINE.id.toUpperCase() },
  ])("refuses a repeated line in $name", ({ lineId }) => {
    expect(() => toReceived([GOOD, { lineId, qty: 1 }])).toThrow(toBadLine(1));
  });

  test("refuses a line that is not on the order", () => {
    const error = toError(422, { code: "reference.not_found", message: "Purchase order line not found.", details: { field: "lines", index: 0 } });

    expect(() => toReceived([{ lineId: UNKNOWN_ID, qty: 1 }])).toThrow(error);
  });

  test.each([
    { line: CONSUMABLE_LINE, qty: 2.501 },
    { line: CONTAINER_LINE, qty: 10.5 },
  ])("refuses $qty when $line.remainingQty is left", ({ line, qty }) => {
    const error = toError(422, {
      code: "purchase_order.over_receipt",
      message: `Only ${line.remainingQty} left to receive on this line.`,
      details: { field: "lines", index: 0, remaining: line.remainingQty },
    });

    expect(() => toReceived([{ lineId: line.id, qty }])).toThrow(error);
  });

  test("refuses a sum of fractions as a bad line and not as over receipt", () => {
    const orderLines = [{ ...CONSUMABLE_LINE, remainingQty: 0.3 }];

    expect(() => toReceivedLines({ rawLines: [{ lineId: CONSUMABLE_LINE.id, qty: 0.30000000000000004 }], orderLines })).toThrow(toBadLine(0));
  });

  test("refuses a part of a container", () => {
    expect(() => toReceived([{ lineId: CONTAINER_LINE.id, qty: 1.5 }])).toThrow(toBadLine(0, "Containers are received in whole units."));
  });

  test("finishes the first line before it reads the second", () => {
    expect(() => toReceived([{ ...GOOD, qty: 3 }, "x"])).toThrow(expect.objectContaining({ statusCode: 422 }));
  });
});
