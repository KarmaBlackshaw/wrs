import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeScan } from "../../functions/scan-receipt/normalize.ts";

const TODAY = "2026-12-11";

describe("normalizeScan", () => {
  it("converts pesos to centavos", () => {
    const result = normalizeScan(
      { merchant: " Jollibee ", date: "2026-03-10", total: 450.5, tax: 48.27 },
      TODAY,
    );

    assert.deepEqual(result, {
      merchant: "Jollibee",
      date: "2026-03-10",
      total: 45050,
      tax: 4827,
    });
  });

  it("reads amounts printed as text", () => {
    const result = normalizeScan(
      { merchant: "A", date: null, total: "₱1,234.50", tax: "0.00" },
      TODAY,
    );

    assert.equal(result.total, 123450);
    assert.equal(result.tax, 0);
  });

  it("drops dates that do not exist, lie in the future or are too old", () => {
    assert.equal(
      normalizeScan({ date: "2026-02-30", total: 1 }, TODAY).date,
      null,
    );
    assert.equal(
      normalizeScan({ date: "2027-01-01", total: 1 }, TODAY).date,
      null,
    );
    assert.equal(
      normalizeScan({ date: "1999-12-31", total: 1 }, TODAY).date,
      null,
    );
    assert.equal(
      normalizeScan({ date: "10/03/2026", total: 1 }, TODAY).date,
      null,
    );
  });

  it("drops a tax larger than the total and a total of zero", () => {
    assert.equal(normalizeScan({ total: 10, tax: 11 }, TODAY).tax, null);
    assert.deepEqual(
      normalizeScan({ merchant: "A", total: 0, tax: 0 }, TODAY),
      { merchant: "A", date: null, total: null, tax: null },
    );
  });

  it("drops totals too large to store", () => {
    assert.equal(normalizeScan({ total: 99_999_999_999 }, TODAY).total, null);
  });

  it("returns only nulls for anything that is not an object", () => {
    assert.deepEqual(normalizeScan("nope", TODAY), {
      merchant: null,
      date: null,
      total: null,
      tax: null,
    });
    assert.deepEqual(normalizeScan({ merchant: "   " }, TODAY).merchant, null);
  });
});
