import type { Page } from "@playwright/test";

import { expect, test, type TSupabaseMock } from "../support/test.ts";

async function pressDigits({ page, pad, digits }: { page: Page; pad: string; digits: string }) {
  for (const digit of digits) {
    await page.getByTestId(pad).getByTestId(`number-pad-key-${digit}`).click();
  }
}

function mockLists(supa: TSupabaseMock) {
  supa.rpc("list_water_readings", "water/list");
  supa.rpc("list_meter_readings", "meter/list");
}

test.describe("Readings as washer", () => {
  test.use({ user: "washer" });

  test("lists the day's water and meter readings", async ({ page, supa, capturedAt }) => {
    mockLists(supa);
    await page.clock.setFixedTime(capturedAt);

    await page.goto("/staff/logs");

    await expect(page).toHaveURL(/\/staff\/logs$/);
    await expect(page.getByTestId("water-table").getByTestId("panel-count")).toBeVisible();
    await expect(page.getByTestId("meter-table").getByTestId("panel-count")).toBeVisible();
    const water = supa.fixture("list_water_readings", "water/list");
    const meter = supa.fixture("list_meter_readings", "meter/list");
    await expect(page.getByTestId("water-table").getByTestId("panel-count")).toHaveText(`${water.total} ${water.total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId("meter-table").getByTestId("panel-count")).toHaveText(`${meter.total} ${meter.total === 1 ? "record" : "records"}`);

    for (const reading of water.items) {
      const status = reading.isOutOfRange ? "Out of range" : "OK";

      await expect(page.getByTestId(`cell-${reading.id}-tds`)).toHaveText(`${reading.tds} ppm`);
      await expect(page.getByTestId(`cell-${reading.id}-ph`)).toHaveText(reading.ph == null ? "-" : String(reading.ph));
      await expect(page.getByTestId(`cell-${reading.id}-loggedByName`)).toHaveText(reading.loggedByName);
      await expect(page.getByTestId(`cell-${reading.id}-status`)).toHaveText(status);
    }

    for (const reading of meter.items) {
      await expect(page.getByTestId(`cell-${reading.id}-liters`)).toHaveText(`${reading.liters.toLocaleString()} L`);
      await expect(page.getByTestId(`cell-${reading.id}-loggedByName`)).toHaveText(reading.loggedByName);
    }

    expect(supa.calls("list_water_readings")).toEqual([{ query: expect.objectContaining({ page: 1, pageSize: 20 }) }]);
  });

  test("/staff redirects to the readings", async ({ page, supa }) => {
    mockLists(supa);

    await page.goto("/staff");

    await expect(page).toHaveURL(/\/staff\/logs$/);
    await expect(page.getByTestId("water-table")).toBeVisible();
  });

  test("a day with no readings shows both empty states", async ({ page, supa, capturedAt }) => {
    supa.rpc("list_water_readings", { fixture: "water/list", transform: (body) => ({ ...body, items: [], total: 0 }) });
    supa.rpc("list_meter_readings", { fixture: "meter/list", transform: (body) => ({ ...body, items: [], total: 0 }) });
    await page.clock.setFixedTime(capturedAt);

    await page.goto("/staff/logs");

    await expect(page.getByTestId("water-table").getByTestId("empty-state-title")).toHaveText("No water readings for this day");
    await expect(page.getByTestId("water-table").getByTestId("empty-state-description")).toHaveText("Log a TDS or pH reading to get started.");
    await expect(page.getByTestId("meter-table").getByTestId("empty-state-title")).toHaveText("No meter readings for this day");
  });

  test("logs a TDS and pH reading and lists it after saving", async ({ page, supa, capturedAt }) => {
    const created = supa.fixture("create_water_reading", "water/create-washer");

    supa.rpc("list_meter_readings", "meter/list");
    supa.rpc("create_water_reading", "water/create-washer");

    supa.rpc("list_water_readings", {
      fixture: "water/list",
      transform: (body) => (supa.calls("create_water_reading").length > 0 ? { ...body, items: [created, ...body.items], total: body.total + 1 } : body),
    });

    await page.clock.setFixedTime(capturedAt);

    await page.goto("/staff/logs");
    await expect(page.getByTestId("water-table").getByTestId("panel-count")).toBeVisible();
    const before = supa.fixture("list_water_readings", "water/list");
    await expect(page.getByTestId("water-table").getByTestId("panel-count")).toHaveText(`${before.total} ${before.total === 1 ? "record" : "records"}`);
    await page.getByTestId("reading-open").click();
    await expect(page.getByTestId("reading-sheet")).toBeVisible();
    await pressDigits({ page, pad: "reading-tds-pad", digits: "8" });
    await page.getByTestId("reading-ph").fill("7.2");
    await page.getByTestId("reading-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("reading-sheet")).toBeHidden();
    await expect(page.getByTestId("water-table").getByTestId("panel-count")).toHaveText(`${before.total + 1} records`);
    await expect(page.getByTestId(`cell-${created.id}-tds`)).toHaveText("8 ppm");
    await expect(page.getByTestId(`cell-${created.id}-ph`)).toHaveText("7.2");
    await expect(page.getByTestId(`cell-${created.id}-loggedByName`)).toHaveText("Boyet Reyes");
    await expect(page.getByTestId(`cell-${created.id}-status`)).toHaveText("OK");
    expect(supa.calls("create_water_reading")).toEqual([{ body: { tds: 8, ph: 7.2 } }]);
    expect(supa.calls("create_meter_reading")).toEqual([]);
  });

  test("the sheet explains why Save is blocked", async ({ page, supa, capturedAt }) => {
    mockLists(supa);
    await page.clock.setFixedTime(capturedAt);

    await page.goto("/staff/logs");
    await page.getByTestId("reading-open").click();

    await expect(page.getByTestId("reading-block-reason")).toHaveText("Enter a TDS or meter reading.");
    await expect(page.getByTestId("reading-save")).toBeDisabled();

    await pressDigits({ page, pad: "reading-meter-pad", digits: "1" });
    await page.getByTestId("reading-ph").fill("7");
    await expect(page.getByTestId("reading-block-reason")).toHaveText("Enter the TDS that goes with the pH.");
    await expect(page.getByTestId("reading-save")).toBeDisabled();

    await pressDigits({ page, pad: "reading-tds-pad", digits: "8" });
    await page.getByTestId("reading-ph").fill("15");
    await expect(page.getByTestId("reading-block-reason")).toHaveText("pH must be between 0 and 14.");
    await expect(page.getByTestId("reading-save")).toBeDisabled();

    await page.getByTestId("reading-ph").fill("14");
    await expect(page.getByTestId("reading-block-reason")).toBeHidden();
    await expect(page.getByTestId("reading-save")).toBeEnabled();
    expect(supa.calls("create_water_reading")).toEqual([]);
  });
});

test.describe("Readings as helper", () => {
  test.use({ user: "helper" });

  test("lists the day's water and meter readings", async ({ page, supa, capturedAt }) => {
    mockLists(supa);
    await page.clock.setFixedTime(capturedAt);

    await page.goto("/staff/logs");

    await expect(page.getByTestId("water-table")).toBeVisible();
    await expect(page.getByTestId("meter-table").getByTestId("panel-count")).toBeVisible();
    const meter = supa.fixture("list_meter_readings", "meter/list");
    await expect(page.getByTestId("meter-table").getByTestId("panel-count")).toHaveText(`${meter.total} ${meter.total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId("account-menu-role")).toHaveText("Helper");

    for (const reading of meter.items) {
      await expect(page.getByTestId(`cell-${reading.id}-liters`)).toHaveText(`${reading.liters.toLocaleString()} L`);
    }
  });

  test("logs a meter reading and lists it after saving", async ({ page, supa, capturedAt }) => {
    const created = supa.fixture("create_meter_reading", "meter/create-helper");

    supa.rpc("list_water_readings", "water/list");
    supa.rpc("create_meter_reading", "meter/create-helper");

    supa.rpc("list_meter_readings", {
      fixture: "meter/list",
      transform: (body) => (supa.calls("create_meter_reading").length > 0 ? { ...body, items: [created, ...body.items], total: body.total + 1 } : body),
    });

    await page.clock.setFixedTime(capturedAt);

    await page.goto("/staff/logs");
    await expect(page.getByTestId("meter-table").getByTestId("panel-count")).toBeVisible();
    const before = supa.fixture("list_meter_readings", "meter/list");
    await expect(page.getByTestId("meter-table").getByTestId("panel-count")).toHaveText(`${before.total} ${before.total === 1 ? "record" : "records"}`);
    await page.getByTestId("reading-open").click();
    await pressDigits({ page, pad: "reading-meter-pad", digits: "150000" });
    await page.getByTestId("reading-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("reading-sheet")).toBeHidden();
    await expect(page.getByTestId("meter-table").getByTestId("panel-count")).toHaveText(`${before.total + 1} records`);
    await expect(page.getByTestId(`cell-${created.id}-liters`)).toHaveText("150,000 L");
    await expect(page.getByTestId(`cell-${created.id}-loggedByName`)).toHaveText("Fernando Dela Cruz");
    expect(supa.calls("create_meter_reading")).toEqual([{ body: { liters: 150000 } }]);
    expect(supa.calls("create_water_reading")).toEqual([]);
  });

  test("a meter reading below the last one stays in the sheet with the error", async ({ page, supa, capturedAt, qaGuard }) => {
    mockLists(supa);
    supa.rpc("create_meter_reading", "meter/below-last-helper");
    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/create_meter_reading/ });
    await page.clock.setFixedTime(capturedAt);

    await page.goto("/staff/logs");
    await page.getByTestId("reading-open").click();
    await pressDigits({ page, pad: "reading-meter-pad", digits: "1" });
    await page.getByTestId("reading-save").click();

    await expect(page.getByTestId("reading-error")).toHaveText("Meter reading can't be lower than the last one.");
    await expect(page.getByTestId("reading-sheet")).toBeVisible();
    await expect(page.getByTestId("toast-message")).toBeHidden();
    expect(supa.calls("create_meter_reading")).toEqual([{ body: { liters: 1 } }]);
    expect(supa.calls("list_meter_readings")).toHaveLength(1);
  });
});
