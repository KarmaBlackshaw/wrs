import type { Page } from "@playwright/test";

import { filePath, IS_NODE } from "../../support/backend.ts";
import { expect, test } from "../../support/test.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "./errors.ts";

const TINY_PDF =
  "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 72 72]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";

const HTML_BODY = "<script>alert(1)</script>";

async function captureBlobs(page: Page) {
  await page.addInitScript(() => {
    const blobs: Blob[] = [];
    const createObjectUrl = URL.createObjectURL.bind(URL);

    URL.createObjectURL = (source) => {
      if (source instanceof Blob) {
        blobs.push(source);
      }

      return createObjectUrl(source);
    };

    Reflect.set(window, "e2eBlobs", blobs);
  });
}

test.describe("Owner water quality", () => {
  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("shows the TDS trend, recent readings and lab tests", async ({ page, supa }) => {
    supa.rpc("list_water_readings", "water/readings");
    supa.rpc("list_lab_tests", "water/lab-tests");

    await page.goto("/owner/inventory/water-quality");
    await expect(page.getByTestId("water-chart-caption")).toBeVisible();

    const readings = supa.fixture("list_water_readings", "water/readings");
    const labTests = supa.fixture("list_lab_tests", "water/lab-tests");
    const [reading] = readings.items;
    const [labTest] = labTests.items;

    expect(reading).toBeDefined();
    expect(labTest).toBeDefined();

    await expect(page.getByTestId("water-chart-caption")).toHaveText(
      readings.total > readings.items.length
        ? `ppm by reading, showing latest ${readings.items.length} of ${readings.total}`
        : `ppm by reading, ${readings.total} entries in range`
    );

    await expect(page.getByTestId(`cell-${reading?.id}-tds`)).toHaveText(`${reading?.tds} ppm`);
    await expect(page.getByTestId(`cell-${reading?.id}-by`)).toHaveText(reading?.loggedByName ?? "");
    await expect(page.getByTestId(`cell-${labTest?.id}-type`)).toHaveText(labTest?.type ?? "");
    await expect(page.getByTestId(`cell-${labTest?.id}-result`)).toHaveText(labTest?.result ?? "");
    await expect(page.getByTestId("water-lab-test-add")).toBeVisible();
    expect(supa.calls("list_lab_tests")).toEqual([{ query: { page: 1, pageSize: 20 } }]);
    expect(supa.calls("list_water_readings")).toEqual([{ query: expect.objectContaining({ pageSize: 100 }) }]);
  });

  test("opening a lab result downloads the PDF from storage into a new tab", async ({ page, supa }) => {
    await captureBlobs(page);

    supa.rpc("list_water_readings", "water/readings");
    supa.rpc("list_lab_tests", "water/lab-tests");

    await page.goto("/owner/inventory/water-quality");
    await expect(page.getByTestId("water-chart-caption")).toBeVisible();

    const [labTest] = supa.fixture("list_lab_tests", "water/lab-tests").items;

    expect(labTest).toBeDefined();
    supa.file(labTest?.fileId ?? "", { contentType: "application/pdf", body: TINY_PDF });

    const pdfPath = filePath(labTest?.fileId);
    const requested = page.waitForRequest((request) => request.url().includes(pdfPath));
    const popup = page.waitForEvent("popup");

    await page.getByTestId(`water-lab-test-file-${labTest?.id}`).click();
    await requested;

    await popup;

    await expect
      .poll(() =>
        page.evaluate(async () => {
          const blobs = Reflect.get(window, "e2eBlobs");
          const [first] = Array.isArray(blobs) ? blobs : [];

          return first instanceof Blob ? { type: first.type, text: await first.text() } : undefined;
        })
      )
      .toEqual({ type: "application/pdf", text: TINY_PDF });
  });

  test("shows the empty states when there are no readings or lab tests", async ({ page, supa }) => {
    supa.rpc("list_water_readings", { fixture: "water/readings", transform: (body) => ({ ...body, items: [], total: 0 }) });
    supa.rpc("list_lab_tests", { fixture: "water/lab-tests", transform: (body) => ({ ...body, items: [], total: 0 }) });

    await page.goto("/owner/inventory/water-quality");

    await expect(page.getByTestId("water-chart-caption")).toHaveText("ppm by reading, 0 entries in range");
    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText(["No readings in this range", "No lab tests yet"]);
  });

  test("a failed readings load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_water_readings/ });
    supa.rpc("list_water_readings", SERVER_ERROR);
    supa.rpc("list_lab_tests", "water/lab-tests");

    await page.goto("/owner/inventory/water-quality");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true }).first()).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true }).first()).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_water_readings", "water/readings");
    await page.getByTestId("data-table-retry").click();

    const [reading] = supa.fixture("list_water_readings", "water/readings").items;

    await expect(page.getByTestId(`cell-${reading?.id}-tds`)).toBeVisible();
  });
});

test.describe("Node file download", () => {
  test.skip(!IS_NODE, "These checks cover the Node server transport");

  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("a file the server types as HTML is opened as application/octet-stream", async ({ page, supa }) => {
    await captureBlobs(page);

    supa.rpc("list_water_readings", "water/readings");
    supa.rpc("list_lab_tests", "water/lab-tests");

    await page.goto("/owner/inventory/water-quality");
    await expect(page.getByTestId("water-chart-caption")).toBeVisible();

    const [labTest] = supa.fixture("list_lab_tests", "water/lab-tests").items;

    expect(labTest).toBeDefined();
    supa.file(labTest?.fileId ?? "", { contentType: "text/html", body: HTML_BODY });

    const popup = page.waitForEvent("popup");

    await page.getByTestId(`water-lab-test-file-${labTest?.id}`).click();

    await popup;

    await expect
      .poll(() =>
        page.evaluate(async () => {
          const blobs = Reflect.get(window, "e2eBlobs");
          const [first] = Array.isArray(blobs) ? blobs : [];

          return first instanceof Blob ? { type: first.type, text: await first.text() } : undefined;
        })
      )
      .toEqual({ type: "application/octet-stream", text: HTML_BODY });
  });
});
