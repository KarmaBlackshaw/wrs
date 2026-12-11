import { expect, test } from "../support/test.ts";
import { runRowAction } from "../support/rowActions.ts";
import {
  MAGSINO_ID,
  MANALO_ID,
  MERCADO_ID,
  NAVARRO_ID,
  PENDING_CUSTOMER_ID,
  TRIP_ID,
  VILLARUEL_ID,
  AQUINO_ID,
  isRefresh,
  pushFixture,
  pushedBatches,
} from "./support.ts";

const SNAPSHOT = "sync/snapshot-rider1";

test.describe("Rider customers", () => {
  test.use({ user: "rider1" });

  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("Mine lists the rider's own customers and the ones they cover today", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider/customers");

    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    await expect(page.getByTestId(`cell-${NAVARRO_ID}-name`)).toContainText("Teresita Navarro");
    await expect(page.getByTestId(`cell-${NAVARRO_ID}-name`)).toContainText("09170000015 · 17 Adelfa St., Brgy. Poblacion, Cainta, Rizal");
    await expect(page.getByTestId(`cell-${NAVARRO_ID}-rider`)).toHaveText("Mario Cruz");
    await expect(page.getByTestId(`cell-${VILLARUEL_ID}-rider`)).toHaveText("Ramil Bautista");
    await expect(page.getByTestId(`cell-${VILLARUEL_ID}-name`)).toContainText("Covering for Ramil Bautista");
    await expect(page.getByTestId(`cell-${MERCADO_ID}-name`)).toContainText("Covering for Ramil Bautista");
    await expect(page.getByTestId(`cell-${NAVARRO_ID}-name`)).not.toContainText("Covering");
    await expect(page.getByTestId(`data-table-row-${AQUINO_ID}`)).toHaveCount(0);
    await expect(page.getByTestId(`data-table-row-${PENDING_CUSTOMER_ID}`)).toHaveCount(0);
  });

  test("All lists every customer, including open and pending ones", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider/customers");
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    await page.getByTestId("tabs-all").click();

    await expect(page).toHaveURL(/\/rider\/customers\/all$/);
    await expect(page.getByTestId("panel-count")).toHaveText("16 records");
    await expect(page.getByTestId(`data-table-row-${AQUINO_ID}`)).toBeVisible();
    await expect(page.getByTestId(`cell-${PENDING_CUSTOMER_ID}-name`)).toContainText("Pending");
    await expect(page.getByTestId(`cell-${PENDING_CUSTOMER_ID}-rider`)).toHaveText("Open");

    await page.getByTestId("tabs-mine").click();

    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
  });

  test("search narrows the list and keeps the term in the URL", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider/customers");
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    await page.getByTestId("rider-customer-search").fill("magsino");

    await expect(page).toHaveURL(/\/rider\/customers\?q=magsino$/);
    await expect(page.getByTestId("panel-count")).toHaveText("1 record");
    await expect(page.getByTestId(`data-table-row-${MAGSINO_ID}`)).toBeVisible();

    await page.getByTestId("rider-customer-search").fill("0917000001");

    await expect(page.getByTestId("panel-count")).toHaveText("2 records");
  });

  test("a search with no match shows the scope's empty copy", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider/customers");
    await page.getByTestId("rider-customer-search").fill("zzz");

    await expect(page.getByTestId("customers-empty").getByTestId("empty-state-title")).toHaveText("No customers found");

    await expect(page.getByTestId("customers-empty").getByTestId("empty-state-description")).toHaveText(
      "Add a customer, or switch to All when covering for another rider."
    );

    await page.getByTestId("tabs-all").click();

    await expect(page.getByTestId("rider-customer-search")).toHaveValue("zzz");
    await expect(page.getByTestId("customers-empty").getByTestId("empty-state-description")).toHaveText("Try a different name, phone, address, or rider.");
  });

  test("tapping a customer opens their delivery form", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider/customers");
    await page.getByTestId(`row-open-${NAVARRO_ID}`).click();

    await expect(page).toHaveURL(new RegExp(`/rider/trip/${TRIP_ID}/deliver/${NAVARRO_ID}$`));
    await expect(page.getByTestId("deliver-customer-name")).toHaveText("Teresita Navarro");
  });

  test("no open trip shows the empty state instead of the list", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", { fixture: SNAPSHOT, transform: (body) => ({ ...body, trip: null }) });

    await page.goto("/rider/customers");

    await expect(page.getByTestId("customers-empty").getByTestId("empty-state-title")).toHaveText("No open trip");

    await expect(page.getByTestId("customers-empty").getByTestId("empty-state-description")).toHaveText(
      "Open a trip from your cashier before delivering to a customer."
    );

    await expect(page.getByTestId("rider-customer-search")).toHaveCount(0);
  });

  test("only customers the rider owns have a Release action", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider/customers");
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");

    await expect(page.getByTestId(`data-table-row-${NAVARRO_ID}`).getByTestId("row-actions-item-release")).toBeAttached();
    await expect(page.getByTestId(`data-table-row-${MANALO_ID}`).getByTestId("row-actions-item-release")).toBeAttached();
    await expect(page.getByTestId(`data-table-row-${VILLARUEL_ID}`).getByTestId("row-actions-item-release")).toHaveCount(0);
    await expect(page.getByTestId(`data-table-row-${MERCADO_ID}`).getByTestId("row-actions-item-release")).toHaveCount(0);
  });

  test("releasing a customer asks first, pushes the op and drops them from Mine", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      when: isRefresh,
      transform: (body) => ({
        ...body,
        customers: body.customers.map((customer) => (customer.id === NAVARRO_ID ? { ...customer, riderId: null, riderName: null } : customer)),
      }),
    });

    supa.rpc("push_ops", pushFixture("sync/push-release-applied"));

    await page.goto("/rider/customers");
    await runRowAction(page.getByTestId(`data-table-row-${NAVARRO_ID}`), "release");

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("Release Teresita Navarro? They become open for any rider.");
    expect(supa.calls("push_ops")).toHaveLength(0);

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Teresita Navarro released");
    await expect(page.getByTestId(`data-table-row-${NAVARRO_ID}`)).toHaveCount(0);
    await expect(page.getByTestId("panel-count")).toHaveText("5 records");
    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    const [batch] = pushedBatches(supa);

    expect(supa.calls("push_ops")).toHaveLength(1);

    expect(batch).toEqual([
      expect.objectContaining({
        kind: "customer.release",
        payload: { customerId: NAVARRO_ID, confirmEarly: false },
        opId: expect.any(String),
        occurredAt: expect.any(String),
      }),
    ]);

    await expect(page.getByTestId(`data-table-row-${NAVARRO_ID}`)).toHaveCount(0);
  });

  test("cancelling the release confirmation changes nothing", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider/customers");
    await runRowAction(page.getByTestId(`data-table-row-${NAVARRO_ID}`), "release");
    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toBeHidden();
    await expect(page.getByTestId(`data-table-row-${NAVARRO_ID}`)).toBeVisible();
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    expect(supa.calls("push_ops")).toHaveLength(0);
  });

  test("releasing before the due date warns and flags confirmEarly", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: (body) => ({
        ...body,
        customers: body.customers.map((customer) => (customer.id === NAVARRO_ID ? { ...customer, nextDueOn: "2026-12-20" } : customer)),
      }),
    });

    supa.rpc("push_ops", pushFixture("sync/push-release-applied"));

    await page.goto("/rider/customers");
    await runRowAction(page.getByTestId(`data-table-row-${NAVARRO_ID}`), "release");

    await expect(page.getByTestId("confirm-dialog-message")).toContainText("Release Teresita Navarro anyway?");
    await expect(page.getByTestId("confirm-dialog-confirm")).toHaveText("Release anyway");

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Teresita Navarro released");
    await expect.poll(() => supa.calls("push_ops")).toHaveLength(1);
    expect(pushedBatches(supa)[0]?.[0]).toMatchObject({ kind: "customer.release", payload: { customerId: NAVARRO_ID, confirmEarly: true } });
  });

  test("Add customer needs every field and a delivery interval before it can be saved", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider/customers");
    await page.getByTestId("rider-customer-add").click();

    await expect(page.getByTestId("customer-add-block-reason")).toHaveText("Enter first name, last name, phone and address.");
    await expect(page.getByTestId("customer-add-submit")).toBeDisabled();

    await page.getByTestId("customer-add-first-name").fill("[TEST] Rider");
    await page.getByTestId("customer-add-last-name").fill("Added");
    await page.getByTestId("customer-add-phone").fill("09990001111");
    await page.getByTestId("customer-add-address").fill("1 Test St., Taytay, Rizal");

    await expect(page.getByTestId("customer-add-block-reason")).toHaveText("Delivery interval must be a whole number from 1 to 365 days.");
    await expect(page.getByTestId("customer-add-submit")).toBeDisabled();
  });

  test("adding a customer saves it on the device and pushes customer.create", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);
    supa.rpc("push_ops", pushFixture("sync/push-customer-create-applied"));

    await page.goto("/rider/customers");
    await page.getByTestId("rider-customer-add").click();
    await page.getByTestId("customer-add-first-name").fill("[TEST] Rider");
    await page.getByTestId("customer-add-last-name").fill("Added");
    await page.getByTestId("customer-add-phone").fill("09990001111");
    await page.getByTestId("customer-add-address").fill("1 Test St., Taytay, Rizal");
    await page.getByTestId("customer-add-interval").fill("7");
    await page.getByTestId("customer-add-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Customer added, pending owner approval");
    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    const batches = pushedBatches(supa);

    expect(batches).toHaveLength(1);

    expect(batches[0]).toEqual([
      {
        opId: expect.any(String),
        occurredAt: expect.any(String),
        kind: "customer.create",
        payload: {
          id: expect.any(String),
          firstName: "[TEST] Rider",
          lastName: "Added",
          phone: "09990001111",
          address: "1 Test St., Taytay, Rizal",
          deliveryIntervalDays: 7,
        },
      },
    ]);

    expect(batches[0]?.[0]?.payload).toMatchObject({ id: batches[0]?.[0]?.opId });
  });
});
