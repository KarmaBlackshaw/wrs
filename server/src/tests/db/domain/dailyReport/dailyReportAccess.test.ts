import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { keepOnlyPermissions } from "../../support/keepOnlyPermissions.ts";
import { openReportDesk } from "../../support/openReportDesk.ts";
import { runRpc } from "../../support/runRpc.ts";
import { toPermissionsWithout } from "../../support/toPermissionsWithout.ts";

const DATE = "2026-03-10";
const NOW = new Date("2026-06-15T04:00:00.000Z");

let desk: Awaited<ReturnType<typeof openReportDesk>>;

beforeAll(async () => {
  desk = await openReportDesk();
  const { db, ids } = desk;
  await keepOnlyPermissions({ db, employeeId: ids.cora, permissions: ["reports.view"] });
  await keepOnlyPermissions({ db, employeeId: ids.ben, permissions: toPermissionsWithout("reports.view") });
});

afterAll(async () => {
  await desk.db.destroy();
});

describe.each(["get_daily_sales_report", "get_daily_closing_report"] as const)("%s", (fn) => {
  const ask = (actorId: string) => runRpc({ db: desk.db, fn, rawArgs: { query: { date: DATE } }, actorId, now: NOW });

  test("opens with reports.view alone", async () => {
    const report = await ask(desk.ids.cora);

    expect(report).toMatchObject({ date: DATE });
  });

  test("stays closed with every permission but reports.view", async () => {
    await expect(ask(desk.ids.ben)).rejects.toMatchObject({
      statusCode: 403,
      body: { code: "auth.role_forbidden", message: "Your role can't do this." },
    });
  });
});
