import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { SETTING_LABEL } from "../../../../types/labels/setting.ts";
import { expect, test } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "./errors.ts";

const GROUPS = [
  {
    path: "/owner/settings",
    title: "Riders & pay",
    keys: ["rider.dailyQuota", "rider.incentivePerContainer", "pay.frequency", "pay.baseRate", "pay.deductionCapPct", "pto.daysPerYear"],
  },
  { path: "/owner/settings/loans", title: "Loans", keys: ["loan.interestRatePct", "loan.interestMethod", "loan.maxAmount", "loan.maxTermMonths"] },
  { path: "/owner/settings/containers-credit", title: "Containers & credit", keys: ["customer.creditLimit", "void.approvalThreshold"] },
  { path: "/owner/settings/water-quality", title: "Water quality", keys: ["water.tdsRangePpm", "labTest.reminderDays"] },
  { path: "/owner/settings/digest", title: "Digest", keys: ["digest.sendTime"] },
] as const;

test.describe("Owner settings", () => {
  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  for (const group of GROUPS) {
    test(`${group.title} lists its settings`, async ({ page, supa }) => {
      supa.rpc("list_settings", "settings/list");
      supa.rpc("list_container_types", "containers/types");

      await page.goto(group.path);
      await expect(page.getByTestId("panel-title")).toHaveText(group.title);

      for (const key of group.keys) {
        await expect(page.getByTestId(`cell-${key}-setting`)).toContainText(SETTING_LABEL[key]);
      }
    });
  }

  test("shows each setting's current value", async ({ page, supa }) => {
    supa.rpc("list_settings", "settings/list");
    supa.rpc("list_container_types", "containers/types");

    await page.goto("/owner/settings");
    await expect(page.getByTestId("cell-rider.dailyQuota-value")).toBeVisible();

    const entries = supa.fixture("list_settings", "settings/list");
    const quota = entries.find(({ key }) => key === "rider.dailyQuota");
    const incentive = entries.find(({ key }) => key === "rider.incentivePerContainer");

    await expect(page.getByTestId("cell-rider.dailyQuota-value")).toContainText(quota?.value == null ? "Not set" : `${quota.value} containers`);

    await expect(page.getByTestId("cell-rider.incentivePerContainer-value")).toContainText(
      typeof incentive?.value === "number" ? formatMoney(incentive.value) : "Not set"
    );
  });

  test("the container deposits sit on the Containers & credit tab", async ({ page, supa }) => {
    supa.rpc("list_settings", "settings/list");
    supa.rpc("list_container_types", "containers/types");

    await page.goto("/owner/settings/containers-credit");

    const types = supa.fixture("list_container_types", "containers/types");

    expect(types.length).toBeGreaterThan(0);

    for (const containerType of types) {
      await expect(page.getByTestId(`cell-deposit.${containerType.code}-value`)).toHaveText(formatMoney(containerType.depositAmount));
    }
  });

  test("a setting with no value shows Not set", async ({ page, supa }) => {
    supa.rpc("list_settings", {
      fixture: "settings/list",
      transform: (body) => body.map((entry) => (entry.key === "rider.dailyQuota" ? { ...entry, value: null, effectiveFrom: null, history: [] } : entry)),
    });

    supa.rpc("list_container_types", "containers/types");

    await page.goto("/owner/settings");

    await expect(page.getByTestId("cell-rider.dailyQuota-value")).toHaveText("Not set");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_settings/ });
    supa.rpc("list_settings", SERVER_ERROR);
    supa.rpc("list_container_types", "containers/types");

    await page.goto("/owner/settings");

    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_settings", "settings/list");
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId("cell-rider.dailyQuota-value")).toBeVisible();
  });

  test("editing a setting sends the new value with today's date and shows it", async ({ page, supa, capturedAt }) => {
    supa.rpc("list_settings", "settings/list");
    supa.rpc("list_container_types", "containers/types");
    supa.rpc("create_setting", "settings/create-daily-quota");

    await page.goto("/owner/settings");
    await expect(page.getByTestId("cell-rider.dailyQuota-value")).toBeVisible();

    const saved = supa.fixture("create_setting", "settings/create-daily-quota");
    const today = new Date(capturedAt).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

    supa.rpc("list_settings", {
      fixture: "settings/list",
      transform: (body) => body.map((entry) => (entry.key === saved.key ? saved : entry)),
    });

    await runRowAction(page.getByTestId("data-table-row-rider.dailyQuota"), "edit");
    await page.getByTestId("setting-number").fill("120");
    await page.getByTestId("setting-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("cell-rider.dailyQuota-value")).toContainText("120 containers");
    expect(supa.calls("create_setting")).toEqual([{ body: { key: "rider.dailyQuota", value: 120, effectiveFrom: today } }]);
  });

  test("the edit sheet explains why Save is blocked", async ({ page, supa }) => {
    supa.rpc("list_settings", "settings/list");
    supa.rpc("list_container_types", "containers/types");

    await page.goto("/owner/settings");
    await runRowAction(page.getByTestId("data-table-row-rider.dailyQuota"), "edit");

    await page.getByTestId("setting-number").fill("");
    await expect(page.getByTestId("setting-block-reason")).toHaveText("Enter a value.");
    await expect(page.getByTestId("setting-save")).toBeDisabled();
    await page.getByTestId("setting-number").fill("-1");
    await expect(page.getByTestId("setting-block-reason")).toHaveText("Enter 0 or more.");
    await page.getByTestId("setting-number").fill("1.5");
    await expect(page.getByTestId("setting-block-reason")).toHaveText("Enter a whole number.");
    await page.getByTestId("setting-number").fill("90");
    await expect(page.getByTestId("setting-save")).toBeEnabled();
    expect(supa.calls("create_setting")).toEqual([]);
  });
});
