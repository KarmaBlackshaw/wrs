import { pressDigits } from "../../cashier/numberPad.ts";
import { expect, type TSupabaseMock } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { clientNavigate, type TQueuedCase } from "../support.ts";

const ROGELIO = "00000000-0000-4000-8000-000300000014";
const CAP = "00000000-0000-4000-8000-000500000001";
const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";
const RETURNING_TRIP = "c5d12325-bebc-4937-8cee-f27eccc315ba";
const RETURNED_TRIP = "cfde2a9c-f1f0-44f6-91c3-f6e8076f84d4";

function mockDrawer(supa: TSupabaseMock) {
  supa.rpc("get_current_drawer", "drawer/current-cashier");
  supa.rpc("list_consumables", "consumables/list");
  supa.rpc("list_expense_categories", "expenses/categories-cashier");
}

function mockClosedDrawer(supa: TSupabaseMock) {
  mockDrawer(supa);
  supa.rpc("get_current_drawer", { fixture: "drawer/current-cashier", transform: () => null });
}

function mockTripsHome(supa: TSupabaseMock) {
  supa.rpc("list_trips", "trips/list-cashier");
  supa.rpc("list_employee_options", "employees/riders-cashier");
}

function mockShortageTrip(supa: TSupabaseMock) {
  supa.rpc("get_trip", {
    fixture: "trips/detail-returned-cashier",
    transform: (trip) => ({
      ...trip,
      hasShortage: false,
      cashVariance: -500,
      lines: trip.lines.map((line) => ({ ...line, varianceFull: -1, returnedFull: (line.returnedFull ?? 0) - 1 })),
    }),
  });
}

export const CASHIER_CASES: TQueuedCase[] = [
  {
    name: "collect payment says saved offline and resets the amount",
    fns: ["create_payment"],
    mock: (supa) => {
      supa.rpc("get_current_drawer", "drawer/current-cashier");
      supa.rpc("list_customers", "customers/owing-cashier");
    },
    open: async ({ page }) => {
      await page.goto("/cashier/collect");
      await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();
      await expect(page.getByTestId("collect-customer")).toContainText("Rogelio Pascual");
    },
    act: async ({ page }) => {
      await pressDigits(page.getByTestId("collect-pad"), "10000");
      await expect(page.getByTestId("collect-pad").getByTestId("money-pad-value")).toHaveText("₱100.00");
      await page.getByTestId("collect-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("collect-pad").getByTestId("money-pad-value")).toHaveText("₱0.00");
      await expect(page.getByTestId("collect-submit")).toBeDisabled();
      await expect(page.getByTestId("collect-balance")).toHaveText("₱420.00");
    },
  },
  {
    name: "daily count goes back to the drawer and says saved offline",
    fns: ["create_counts"],
    mock: (supa) => {
      mockDrawer(supa);
      supa.rpc("list_container_types", "container-types/list-cashier");
      supa.rpc("list_holdings", "holdings/station-cashier");
    },
    open: async ({ page }) => {
      await page.goto("/cashier");
      await expect(page.getByTestId("drawer-status")).toHaveText("Open");
      await clientNavigate(page, "/cashier/count");
      await expect(page.getByTestId("count-expected-round")).toHaveText("Expected 4 full, 126 empty");
    },
    act: async ({ page }) => {
      await page.getByTestId("count-full-round").getByTestId("stepper-increment").click();
      await page.getByTestId("count-submit").click();
    },
    after: async ({ page }) => {
      await expect(page).toHaveURL(/\/cashier$/);
      await expect(page.getByTestId("drawer-status")).toHaveText("Open");
    },
  },
  {
    name: "drawer open closes and says saved offline",
    fns: ["open_drawer"],
    mock: mockClosedDrawer,
    open: async ({ page }) => {
      await page.goto("/cashier");
      await expect(page.getByTestId("drawer-status")).toHaveText("Closed");
    },
    act: async ({ page }) => {
      await page.getByTestId("drawer-open").click();
      await pressDigits(page.getByTestId("drawer-open-pad"), "50000");
      await page.getByTestId("drawer-open-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("drawer-open-sheet")).toBeHidden();
      await expect(page.getByTestId("drawer-status")).toHaveText("Closed");
    },
  },
  {
    name: "drawer expense closes and says saved offline",
    fns: ["create_expense"],
    shot: "cashier-drawer-queued",
    mock: mockDrawer,
    open: async ({ page }) => {
      await page.goto("/cashier");
      await expect(page.getByTestId("drawer-status")).toHaveText("Open");
      await page.getByTestId("cashier-drawer-record-expense").click();
      await expect(page.getByTestId("drawer-expense-category")).toHaveText("Consumables");
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("drawer-expense-sheet")).toBeHidden();
    },
    act: async ({ page }) => {
      await page.getByTestId("cashier-drawer-record-expense").click();
      await pressDigits(page.getByTestId("drawer-expense-pad"), "1234");
      await page.getByTestId("drawer-expense-note").fill("[TEST] e2e drawer expense");
      await page.getByTestId("drawer-expense-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("drawer-expense-sheet")).toBeHidden();
      await expect(page.getByTestId("drawer-expenses")).toContainText("None recorded yet.");
    },
  },
  {
    name: "drawer close closes and says saved offline",
    fns: ["close_drawer"],
    mock: mockDrawer,
    open: async ({ page }) => {
      await page.goto("/cashier");
      await expect(page.getByTestId("drawer-status")).toHaveText("Open");
    },
    act: async ({ page }) => {
      await page.getByTestId("cashier-drawer-close").click();
      await page.getByTestId("drawer-close-pad").getByTestId("money-pad-suggestion").click();
      await page.getByTestId("drawer-close-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("drawer-close-sheet")).toBeHidden();
      await expect(page.getByTestId("drawer-status")).toHaveText("Open");
    },
  },
  {
    name: "cashier restock closes and says saved offline",
    fns: ["create_stock_entry"],
    mock: (supa) => supa.rpc("list_consumables", "consumables/list"),
    open: async ({ page }) => {
      await page.goto("/cashier/stock");
      await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1863 pc");
    },
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${CAP}`), "restock");
      await pressDigits(page.getByTestId("stock-restock-pad"), "50");
      await page.getByTestId("stock-restock-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("stock-restock-sheet")).toBeHidden();
      await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1863 pc");
    },
  },
  {
    name: "stock take closes and says saved offline",
    fns: ["create_stock_entry"],
    mock: (supa) => supa.rpc("list_consumables", "consumables/list"),
    open: async ({ page }) => {
      await page.goto("/cashier/stock");
      await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1863 pc");
    },
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${CAP}`), "stock-take");
      await page.getByTestId("stock-take-counted").fill("1800");
      await page.getByTestId("stock-take-reason").fill("Monthly count");
      await page.getByTestId("stock-take-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("stock-take-sheet")).toBeHidden();
      await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1863 pc");
    },
  },
  {
    name: "load-out says saved offline and does not say loaded",
    fns: ["load_out_trip"],
    mock: (supa) => {
      mockTripsHome(supa);
      supa.rpc("list_employee_options", "employees/riders-available-cashier");
      supa.rpc("list_products", "products/list-cashier");
      supa.rpc("list_container_types", "container-types/list-cashier");
      supa.rpc("list_holdings", "holdings/station-cashier");
    },
    open: async ({ page }) => {
      await page.goto("/cashier/trips");
      await expect(page.getByTestId("trips-table")).toBeVisible();
      await clientNavigate(page, "/cashier/trips/new");
      await expect(page.getByTestId("trip-new-rider")).toHaveText("Demo Owner");
    },
    act: async ({ page }) => {
      await page.getByTestId(`trip-new-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();
      await page.getByTestId("trip-new-submit").click();
      await page.getByTestId("confirm-dialog-confirm").click();
    },
    after: async ({ page }) => {
      await expect(page).toHaveURL(/\/cashier\/trips$/);
      await expect(page.getByTestId("trips-table")).toBeVisible();
    },
  },
  {
    name: "trip receive says saved offline without the Saved toast",
    fns: ["receive_trip"],
    mock: (supa) => {
      mockTripsHome(supa);
      supa.rpc("get_trip", "trips/detail-returning-cashier");
    },
    open: async ({ page }) => {
      await page.goto("/cashier/trips");
      await expect(page.getByTestId("trips-table")).toBeVisible();
      await clientNavigate(page, `/cashier/trips/${RETURNING_TRIP}/receive`);
      await expect(page.getByTestId("trip-receive-status")).toHaveText("Returning");
    },
    act: async ({ page }) => {
      await page.getByTestId("trip-receive-pad").getByTestId("money-pad-suggestion").click();
      await page.getByTestId("trip-receive-submit").click();
    },
    after: async ({ page }) => {
      await expect(page).toHaveURL(/\/cashier\/trips$/);
      await expect(page.getByTestId("trips-table")).toBeVisible();
    },
  },
  {
    name: "reconcile says saved offline without the Saved toast",
    fns: ["reconcile_trip"],
    mock: (supa) => {
      mockTripsHome(supa);
      supa.rpc("get_trip", "trips/detail-returned-cashier");
    },
    open: async ({ page }) => {
      await page.goto("/cashier/trips");
      await expect(page.getByTestId("trips-table")).toBeVisible();
      await clientNavigate(page, `/cashier/trips/${RETURNED_TRIP}/reconcile`);
      await expect(page.getByTestId("trip-reconcile-status")).toHaveText("Returned");
    },
    act: async ({ page }) => {
      await page.getByTestId("trip-reconcile-submit").click();
    },
    after: async ({ page }) => {
      await expect(page).toHaveURL(/\/cashier\/trips$/);
      await expect(page.getByTestId("trips-table")).toBeVisible();
    },
  },
  {
    name: "trip shortage closes and says saved offline",
    fns: ["create_shortage"],
    mock: mockShortageTrip,
    open: async ({ page }) => {
      await page.goto(`/cashier/trips/${RETURNED_TRIP}/reconcile`);
      await expect(page.getByTestId("trip-reconcile-record-shortage")).toBeVisible();
    },
    act: async ({ page }) => {
      await page.getByTestId("trip-reconcile-record-shortage").click();
      await page.getByTestId("trip-shortage-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("trip-shortage-submit")).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`${RETURNED_TRIP}/reconcile$`));
    },
  },
  {
    name: "void request closes and says saved offline",
    fns: ["create_void"],
    mock: (supa) => supa.rpc("get_trip", "trips/detail-returned-cashier"),
    open: async ({ page }) => {
      await page.goto(`/cashier/trips/${RETURNED_TRIP}/reconcile`);
      await expect(page.getByTestId("trip-reconcile-deliveries")).toContainText("Nenita Ocampo");
    },
    act: async ({ page, supa }) => {
      const [delivery] = supa.fixture("get_trip", "trips/detail-returned-cashier").deliveries;

      await runRowAction(page.getByTestId(`data-table-row-${delivery?.id}`), "request-void");
      await page.getByTestId("void-request-reason").fill("[TEST] wrong customer");
      await page.getByTestId("void-request-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("void-request-submit")).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`${RETURNED_TRIP}/reconcile$`));
    },
  },
  {
    name: "sell customer picker closes and says saved offline",
    fns: ["create_customer"],
    mock: (supa) => {
      supa.rpc("get_current_drawer", "drawer/current-cashier");
      supa.rpc("list_products", "products/list-cashier");
      supa.rpc("list_customers", "customers/list-cashier");
    },
    open: async ({ page }) => {
      await page.goto("/cashier/sell");
      await expect(page.getByTestId(`sell-price-${ROUND_REFILL}`)).toHaveText("₱35.00");
    },
    act: async ({ page }) => {
      await page.getByTestId("sell-select-customer").click();
      await page.getByTestId("customer-picker-quick-add").click();
      await page.getByTestId("customer-picker-first-name").fill("[TEST] Offline");
      await page.getByTestId("customer-picker-last-name").fill("Customer");
      await page.getByTestId("customer-picker-phone").fill("09175550199");
      await page.getByTestId("customer-picker-address").fill("1 Test St., Taytay, Rizal");
      await page.getByTestId("customer-picker-add-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("customer-picker")).toBeHidden();
      await expect(page.getByTestId("sell-select-customer")).toBeVisible();
      await expect(page.getByTestId("sell-customer")).toHaveCount(0);
    },
  },
];
