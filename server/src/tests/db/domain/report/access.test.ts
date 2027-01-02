import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { keepOnlyPermissions } from "../../support/keepOnlyPermissions.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { toPermissionsWithout } from "../../support/toPermissionsWithout.ts";

const FORBIDDEN = { statusCode: 403, body: { code: "auth.role_forbidden", message: "Your role can't do this." } };

let reports: TReports;

beforeAll(async () => {
  reports = await openReports();
  const { db, ids } = reports;
  await keepOnlyPermissions({ db, employeeId: ids.cora, permissions: ["reports.view"] });
  await keepOnlyPermissions({ db, employeeId: ids.ben, permissions: toPermissionsWithout("reports.view") });
});

afterAll(async () => {
  await reports.db.destroy();
});

describe.each([
  { fn: "get_report", reader: "read", answer: { rows: [] } },
  { fn: "report_csv", reader: "readCsv", answer: "Date,Type,Customer,Amount,Payment,Status\r\n" },
] as const)("$fn", ({ reader, answer }) => {
  test("opens with reports.view alone", async () => {
    const result = await reports[reader]({ slug: "sales", actorId: reports.ids.cora });

    if (typeof answer === "string") {
      expect(result).toBe(answer);
    } else {
      expect(result).toMatchObject(answer);
    }
  });

  test.each([
    { title: "a report", slug: "sales", query: undefined },
    { title: "an unknown report", slug: "nope", query: undefined },
    { title: "a bad query", slug: "sales", query: "x" },
  ])("stays closed for $title with every permission but reports.view", async ({ slug, query }) => {
    await expect(reports[reader]({ slug, query, actorId: reports.ids.ben })).rejects.toMatchObject(FORBIDDEN);
  });
});
