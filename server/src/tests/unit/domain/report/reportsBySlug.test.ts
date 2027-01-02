import { reportSlugSchema } from "@wrs/contract/report";
import { expect, test } from "vitest";
import { REPORTS_BY_SLUG } from "../../../../domain/report/reportsBySlug.ts";

test("has one report for each slug of the contract", () => {
  expect(Object.keys(REPORTS_BY_SLUG).toSorted()).toEqual(reportSlugSchema.options.toSorted());
});
