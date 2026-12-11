import type { Page } from "@playwright/test";

import { hasQuery } from "../support/query.ts";
import { expect, test, type TSupabaseMock } from "../support/test.ts";

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1280, height: 900 },
];

const AQUAPACK = "00000000-0000-4000-8000-003600000001";

const SCREENS: { name: string; url: string; mock: (supa: TSupabaseMock) => void }[] = [
  { name: "suppliers", url: "/owner/inventory/suppliers", mock: (supa) => supa.rpc("list_suppliers", "suppliers/list") },
  {
    name: "receivable ledger",
    url: "/owner/receivables/00000000-0000-4000-8000-000300000002",
    mock: (supa) => supa.rpc("get_customer_ledger", "receivables/ledger"),
  },
  {
    name: "customers",
    url: "/owner/customers",
    mock: (supa) => {
      supa.rpc("list_employee_options", "employees/rider-options");
      supa.rpc("list_customers", "customers/list");
    },
  },
  {
    name: "handled approvals",
    url: "/owner/approvals/handled",
    mock: (supa) => {
      supa.rpc("list_approvals", { fixture: "approvals/pending", when: hasQuery({ status: "pending" }) });
      supa.rpc("list_approvals", { fixture: "approvals/handled", when: hasQuery({ status: "handled" }) });
    },
  },
  { name: "daily closing", url: "/owner/reports/daily-closing", mock: (supa) => supa.rpc("get_daily_closing_report", "daily-reports/closing-today") },
];

function sidewaysOverflow(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const tables = [...document.querySelectorAll<HTMLElement>('[data-qa="data-table-table"]')];

    return Math.max(root.scrollWidth - root.clientWidth, ...tables.map((table) => table.scrollWidth - table.clientWidth));
  });
}

test.describe("Shared data table fits its container", () => {
  for (const screen of SCREENS) {
    for (const viewport of VIEWPORTS) {
      test(`${screen.name} at ${viewport.width}px never scrolls sideways`, async ({ page, supa, capturedAt }) => {
        await page.clock.setFixedTime(capturedAt);
        screen.mock(supa);
        await page.setViewportSize(viewport);

        await page.goto(screen.url);
        await expect(page.locator('[data-qa^="data-table-row-"]').first()).toBeVisible();

        await expect.poll(() => sidewaysOverflow(page)).toBeLessThanOrEqual(0);
      });
    }
  }

  test("suppliers switch to cards when the table no longer fits and back when it does", async ({ page, supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto("/owner/inventory/suppliers");

    await expect(page.getByTestId("data-table-table")).toBeVisible();
    await expect(page.getByTestId(`cell-${AQUAPACK}-name`)).toHaveText("AquaPack Trading");

    await page.setViewportSize({ width: 768, height: 1024 });

    await expect(page.getByTestId("data-table-cards")).toBeVisible();
    await expect(page.getByTestId("data-table-table")).toHaveCount(0);
    await expect(page.getByTestId(`cell-${AQUAPACK}-name`)).toHaveText("AquaPack Trading");
    await expect.poll(() => sidewaysOverflow(page)).toBeLessThanOrEqual(0);

    await page.setViewportSize({ width: 1280, height: 900 });

    await expect(page.getByTestId("data-table-table")).toBeVisible();
    await expect(page.getByTestId("data-table-cards")).toHaveCount(0);
  });

  test("on a wide container the cards put each label above its value in a grid", async ({ page, supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
    await page.setViewportSize({ width: 768, height: 1024 });

    await page.goto("/owner/inventory/suppliers");

    const contact = page.getByTestId(`cell-${AQUAPACK}-contact`);
    const terms = page.getByTestId(`cell-${AQUAPACK}-terms`);

    await expect(contact).toBeVisible();

    const contactBox = await contact.boundingBox();
    const termsBox = await terms.boundingBox();

    expect(termsBox?.y).toBeCloseTo(contactBox?.y ?? 0, 0);
    expect(termsBox?.x ?? 0).toBeGreaterThan(contactBox?.x ?? 0);
  });

  test("on a phone the cards keep the label beside its value", async ({ page, supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
    await page.setViewportSize({ width: 375, height: 812 });

    await page.goto("/owner/inventory/suppliers");

    const contact = page.getByTestId(`cell-${AQUAPACK}-contact`);
    const terms = page.getByTestId(`cell-${AQUAPACK}-terms`);

    await expect(contact).toBeVisible();

    const contactBox = await contact.boundingBox();
    const termsBox = await terms.boundingBox();

    expect(termsBox?.x).toBeCloseTo(contactBox?.x ?? 0, 0);
    expect(termsBox?.y ?? 0).toBeGreaterThan(contactBox?.y ?? 0);
  });
});
