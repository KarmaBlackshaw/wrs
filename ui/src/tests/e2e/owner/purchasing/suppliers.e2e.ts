import type { TSupplier } from "@wrs/contract/supplier";

import { expect, test } from "../../support/test.ts";
import { hasQuery } from "../../support/query.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";

const AQUAPACK = "00000000-0000-4000-8000-003600000001";

function contactText({ contactName, phone, email }: TSupplier) {
  return [contactName, phone, email].filter((part) => part != null).join(" · ") || "—";
}

test.describe("Owner suppliers list", () => {
  test("lists the active suppliers with contact, terms and status", async ({ page, supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");

    await page.goto("/owner/inventory/suppliers");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const { items, total } = supa.fixture("list_suppliers", "suppliers/list");
    const [first] = items;

    expect(first).toBeDefined();
    await expect(page.getByTestId("panel-count")).toHaveText(`${total} ${total === 1 ? "record" : "records"}`);

    for (const supplier of items) {
      await expect(page.getByTestId(`cell-${supplier.id}-name`)).toHaveText(supplier.name);
      await expect(page.getByTestId(`cell-${supplier.id}-contact`)).toHaveText(contactText(supplier));
      await expect(page.getByTestId(`cell-${supplier.id}-terms`)).toHaveText(supplier.terms ?? "—");
      await expect(page.getByTestId(`cell-${supplier.id}-status`)).toHaveText(supplier.active ? "Active" : "Inactive");
    }

    expect(items.every(({ active }) => active)).toBe(true);
    expect(supa.calls("list_suppliers")).toEqual([{ query: { page: 1 } }]);
  });

  test("the All filter also lists inactive suppliers", async ({ page, supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
    supa.rpc("list_suppliers", { fixture: "suppliers/list-all", when: hasQuery({ includeInactive: "yes" }) });

    await page.goto("/owner/inventory/suppliers");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("filter-chip-show").click();
    await page.getByTestId("filter-panel-show").getByTestId("segmented-control-all").click();

    await expect(page).toHaveURL(/show=all/);
    await expect(page.getByTestId("filter-chip-show")).toContainText("All");
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");

    const { items } = supa.fixture("list_suppliers", "suppliers/list-all");
    const inactive = items.find(({ active }) => !active);

    expect(inactive).toBeDefined();
    await expect(page.getByTestId(`cell-${inactive?.id}-status`)).toHaveText("Inactive");
    await expect(page.getByTestId(`cell-${inactive?.id}-name`)).toHaveText(inactive?.name ?? "");
    expect(supa.calls("list_suppliers").at(-1)).toEqual({ query: { includeInactive: "yes", page: 1 } });

    await page.getByTestId("filter-chip-clear-show").click();
    await expect(page.getByTestId(`cell-${inactive?.id}-status`)).toHaveCount(0);
    expect(supa.calls("list_suppliers").at(-1)).toEqual({ query: { page: 1 } });
  });

  test("searching asks the server for that text", async ({ page, supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
    supa.rpc("list_suppliers", { fixture: "suppliers/search", when: hasQuery({ q: "Filter" }) });

    await page.goto("/owner/inventory/suppliers");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("suppliers-search").fill("Filter");
    await expect(page.getByTestId("panel-count")).toHaveText("1 record");

    const { items, total } = supa.fixture("list_suppliers", "suppliers/search");

    expect(items.length).toBeGreaterThan(0);
    await expect(page.getByTestId("panel-count")).toHaveText(`${total} ${total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`cell-${items[0]?.id}-name`)).toHaveText(items[0]?.name ?? "");
    expect(supa.calls("list_suppliers").at(-1)).toEqual({ query: { q: "Filter", page: 1 } });
  });

  test("shows the empty state when there are no suppliers", async ({ page, supa }) => {
    supa.rpc("list_suppliers", { fixture: "suppliers/list", transform: (body) => ({ ...body, items: [], total: 0 }) });

    await page.goto("/owner/inventory/suppliers");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No suppliers yet");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText("Add the businesses you buy containers and supplies from.");
    await expect(page.getByTestId("suppliers-add")).toBeVisible();
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_suppliers/ });
    supa.rpc("list_suppliers", SERVER_ERROR);

    await page.goto("/owner/inventory/suppliers");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_suppliers", "suppliers/list");
    await page.getByTestId("data-table-retry").click();

    const [first] = supa.fixture("list_suppliers", "suppliers/list").items;

    await expect(page.getByTestId(`cell-${first?.id}-name`)).toHaveText(first?.name ?? "");
    expect(supa.calls("list_suppliers")).toHaveLength(2);
  });

  test("the row menu offers Edit and Attachments", async ({ page, supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");

    await page.goto("/owner/inventory/suppliers");

    const [first] = supa.fixture("list_suppliers", "suppliers/list").items;
    const row = page.getByTestId(`data-table-row-${first?.id}`);

    await expect(row).toBeVisible();
    await row.getByTestId("row-actions-trigger").click();

    for (const action of ["edit", "attachments"]) {
      await expect(row.getByTestId(`row-actions-item-${action}`)).toBeAttached();
    }
  });
});

test.describe("Owner supplier form", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
  });

  test("Add supplier needs a name, saves the supplier and reloads the list", async ({ page, supa }) => {
    supa.rpc("create_supplier", "suppliers/create-owner");

    await page.goto("/owner/inventory/suppliers");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("suppliers-add").click();

    await expect(page.getByTestId("supplier-form-submit")).toBeDisabled();
    await expect(page.getByTestId("supplier-form-block-reason")).toHaveText("Enter a supplier name.");
    await expect(page.getByTestId("supplier-form-active")).toHaveCount(0);

    await page.getByTestId("supplier-form-name").fill("   ");
    await expect(page.getByTestId("supplier-form-submit")).toBeDisabled();

    await page.getByTestId("supplier-form-name").fill("[TEST] e2e supplier");
    await page.getByTestId("supplier-form-contact-name").fill("Ana Reyes");
    await page.getByTestId("supplier-form-phone").fill("09175550199");
    await page.getByTestId("supplier-form-email").fill("ana@e2e-supplier.example");
    await page.getByTestId("supplier-form-terms").fill("Net 30");

    await expect(page.getByTestId("supplier-form-block-reason")).toHaveCount(0);
    await page.getByTestId("supplier-form-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("supplier-form-submit")).toBeHidden();

    expect(supa.calls("create_supplier")).toEqual([
      {
        body: { name: "[TEST] e2e supplier", contactName: "Ana Reyes", phone: "09175550199", email: "ana@e2e-supplier.example", terms: "Net 30", active: true },
      },
    ]);

    await expect.poll(() => supa.calls("list_suppliers").length).toBe(2);
  });

  test("blank optional fields are sent as null", async ({ page, supa }) => {
    supa.rpc("create_supplier", "suppliers/create-owner");

    await page.goto("/owner/inventory/suppliers");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("suppliers-add").click();
    await page.getByTestId("supplier-form-name").fill("  [TEST] e2e supplier  ");
    await page.getByTestId("supplier-form-phone").fill("   ");
    await page.getByTestId("supplier-form-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");

    expect(supa.calls("create_supplier")).toEqual([
      { body: { name: "[TEST] e2e supplier", contactName: null, phone: null, email: null, terms: null, active: true } },
    ]);
  });

  test("a duplicate name keeps the sheet open with the typed values and the error", async ({ page, supa, qaGuard }) => {
    supa.rpc("create_supplier", "suppliers/create-duplicate-owner");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/create_supplier/ });

    await page.goto("/owner/inventory/suppliers");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("suppliers-add").click();
    await page.getByTestId("supplier-form-name").fill("AquaPack Trading");
    await page.getByTestId("supplier-form-terms").fill("Net 10");
    await page.getByTestId("supplier-form-submit").click();

    await expect(page.getByTestId("supplier-form-error")).toHaveText("A supplier with this name already exists.");
    await expect(page.getByTestId("toast-message")).toHaveText("A supplier with this name already exists.");
    await expect(page.getByTestId("supplier-form-name")).toHaveValue("AquaPack Trading");
    await expect(page.getByTestId("supplier-form-terms")).toHaveValue("Net 10");
    await expect(page.getByTestId("supplier-form-submit")).toBeEnabled();
    expect(supa.calls("list_suppliers")).toHaveLength(1);
  });

  test("Edit prefills the supplier, offers the Active toggle and saves the change", async ({ page, supa }) => {
    supa.rpc("update_supplier", "suppliers/update-owner");

    await page.goto("/owner/inventory/suppliers");

    const supplier = supa.fixture("list_suppliers", "suppliers/list").items.find(({ id }) => id === AQUAPACK);

    expect(supplier).toBeDefined();

    await runRowAction(page.getByTestId(`data-table-row-${AQUAPACK}`), "edit");

    await expect(page.getByTestId("supplier-form-name")).toHaveValue(supplier?.name ?? "");
    await expect(page.getByTestId("supplier-form-contact-name")).toHaveValue(supplier?.contactName ?? "");
    await expect(page.getByTestId("supplier-form-phone")).toHaveValue(supplier?.phone ?? "");
    await expect(page.getByTestId("supplier-form-email")).toHaveValue(supplier?.email ?? "");
    await expect(page.getByTestId("supplier-form-terms")).toHaveValue(supplier?.terms ?? "");
    await expect(page.getByTestId("supplier-form-active").getByRole("checkbox")).toBeChecked();

    await page.getByTestId("supplier-form-terms").fill("Net 45");
    await page.getByTestId("supplier-form-active").getByRole("checkbox").uncheck();
    await page.getByTestId("supplier-form-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");

    expect(supa.calls("update_supplier")).toEqual([
      {
        id: AQUAPACK,
        body: {
          name: supplier?.name,
          contactName: supplier?.contactName,
          phone: supplier?.phone,
          email: supplier?.email,
          terms: "Net 45",
          active: false,
        },
      },
    ]);

    await expect.poll(() => supa.calls("list_suppliers").length).toBe(2);
  });

  test("the Add sheet starts blank after an Edit was closed", async ({ page }) => {
    await page.goto("/owner/inventory/suppliers");
    await runRowAction(page.getByTestId(`data-table-row-${AQUAPACK}`), "edit");
    await expect(page.getByTestId("supplier-form-name")).not.toHaveValue("");
    await page.getByTestId("bottom-sheet-close").filter({ visible: true }).click();
    await expect(page.getByTestId("supplier-form-submit")).toBeHidden();

    await page.getByTestId("suppliers-add").click();

    await expect(page.getByTestId("supplier-form-name")).toHaveValue("");
    await expect(page.getByTestId("supplier-form-terms")).toHaveValue("");
    await expect(page.getByTestId("supplier-form-block-reason")).toHaveText("Enter a supplier name.");
  });
});
