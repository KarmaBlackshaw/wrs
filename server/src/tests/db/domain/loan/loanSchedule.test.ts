import type { TLoanMethod } from "@wrs/contract/loan";
import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { loanSchedule } from "../../../../domain/loan/loanSchedule.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";

type TTerms = { principal: number; ratePct: number; method: TLoanMethod | null; termMonths: number | null };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

const readSchedule = async ({ principal, ratePct, method, termMonths }: TTerms) => {
  const schedule = loanSchedule({
    principal: sql<number>`${principal}::integer`,
    ratePct: sql<number>`${ratePct}::numeric`,
    method: sql<TLoanMethod | null>`${method}::loan_method`,
    termMonths: sql<number | null>`${termMonths}::integer`,
  });
  const rows = await seeded.db.selectFrom(schedule.as("s")).select(["s.seq", "s.principalPart", "s.interestPart"]).orderBy("s.seq").execute();

  return rows;
};

beforeAll(async () => {
  seeded = await openSeededDb();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test.each<TTerms & { parts: number[]; interest: number[] }>([
  { principal: 625, ratePct: 9.04, method: "flat", termMonths: 1, parts: [625], interest: [57] },
  { principal: 1875, ratePct: 9.04, method: "diminishing", termMonths: 3, parts: [625, 625, 625], interest: [170, 113, 57] },
  { principal: 101, ratePct: 2.5, method: "flat", termMonths: 3, parts: [33, 33, 35], interest: [3, 3, 3] },
  { principal: 101, ratePct: 50, method: "diminishing", termMonths: 3, parts: [33, 33, 35], interest: [51, 34, 18] },
  {
    principal: 100_001,
    ratePct: 2.35,
    method: "diminishing",
    termMonths: 6,
    parts: [16_666, 16_666, 16_666, 16_666, 16_666, 16_671],
    interest: [2350, 1958, 1567, 1175, 783, 392],
  },
  { principal: 5, ratePct: 2, method: "flat", termMonths: 6, parts: [0, 0, 0, 0, 0, 5], interest: [0, 0, 0, 0, 0, 0] },
  { principal: 101, ratePct: 0, method: "flat", termMonths: 2, parts: [50, 51], interest: [0, 0] },
  {
    principal: 2_147_483_647,
    ratePct: 1.25,
    method: "flat",
    termMonths: 12,
    parts: [...Array<number>(11).fill(178_956_970), 178_956_977],
    interest: Array<number>(12).fill(26_843_546),
  },
])("$principal at $ratePct percent, $method, $termMonths months", async ({ parts, interest, ...terms }) => {
  const rows = await readSchedule(terms);

  expect(rows).toEqual(parts.map((principalPart, index) => ({ seq: index + 1, principalPart, interestPart: interest[index] })));
  expect(rows.reduce((sum, { principalPart }) => sum + principalPart, 0)).toBe(terms.principal);
});

test.each<Pick<TTerms, "method" | "termMonths">>([
  { method: null, termMonths: 3 },
  { method: "flat", termMonths: null },
])("method $method and term $termMonths give one payment without interest", async (terms) => {
  const rows = await readSchedule({ principal: 500, ratePct: 5, ...terms });

  expect(rows).toEqual([{ seq: 1, principalPart: 500, interestPart: 0 }]);
});

test("interest above the integer limit is refused", async () => {
  const schedule = readSchedule({ principal: 2_147_483_647, ratePct: 999.99, method: "flat", termMonths: 1 });

  await expect(schedule).rejects.toMatchObject({ code: "22003" });
});
