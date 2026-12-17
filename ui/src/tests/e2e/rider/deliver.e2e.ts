import { expect, test } from "../support/test.ts";
import { HERNANDEZ_ID, MANALO_ID, NAVARRO_ID, ROUND_REFILL_ID, TRIP_ID, isRefresh, pushFixture, pushedBatches } from "./support.ts";

const SNAPSHOT = "sync/snapshot-rider1";

const FORM_URL = `/rider/trip/${TRIP_ID}/deliver/${NAVARRO_ID}`;

test.describe("Log delivery", () => {
  test.use({ user: "rider1" });

  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("shows the customer, the stock left and an empty order", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(FORM_URL);

    await expect(page.getByTestId("page-header-subtitle")).toHaveText("Teresita Navarro");
    await expect(page.getByTestId("deliver-customer-name")).toHaveText("Teresita Navarro");
    await expect(page.getByTestId("deliver-customer-address")).toHaveText("17 Adelfa St., Brgy. Poblacion, Cainta, Rizal");
    await expect(page.getByTestId("deliver-credit-balance")).toHaveText("-₱100.00");
    await expect(page.getByTestId(`deliver-line-remaining-${ROUND_REFILL_ID}`)).toHaveText("3 left · ₱35.00 each");
    await expect(page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-value")).toHaveText("0");
    await expect(page.getByTestId("deliver-amount")).toHaveText("₱0.00");
    await expect(page.getByTestId("deliver-block-reason")).toHaveText("Enter a delivered quantity before confirming.");
    await expect(page.getByTestId("deliver-confirm")).toBeDisabled();
    await expect(page.getByTestId("deliver-collect-payment")).toHaveCount(0);
  });

  test("records a delivery: confirms the summary, pushes the op and returns to the trip", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);
    supa.rpc("push_ops", pushFixture("sync/push-delivery-applied"));

    await page.goto(FORM_URL);
    await page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
    await page.getByTestId(`deliver-empties-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();

    await expect(page.getByTestId("deliver-amount")).toHaveText("₱35.00");
    await expect(page.getByTestId("deliver-block-reason")).toHaveCount(0);

    await page.getByTestId("deliver-confirm").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText(
      "Teresita Navarro\nRound Container Refill × 1 at ₱35.00 · 1 empties\nTotal ₱35.00 · Cash"
    );

    expect(supa.calls("push_ops")).toHaveLength(0);

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Delivery saved");
    await expect(page).toHaveURL(/\/rider$/);
    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    const batches = pushedBatches(supa);

    expect(batches).toHaveLength(1);

    expect(batches[0]).toEqual([
      {
        opId: expect.any(String),
        occurredAt: expect.any(String),
        kind: "delivery.create",
        payload: {
          id: expect.any(String),
          tripId: TRIP_ID,
          customerId: NAVARRO_ID,
          lines: [{ productId: ROUND_REFILL_ID, qty: 1, emptiesCollected: 1, unitPrice: 3500 }],
          paymentType: "cash",
        },
      },
    ]);

    expect(batches[0]?.[0]?.payload).toMatchObject({ id: batches[0]?.[0]?.opId });
  });

  test("the trip page reflects the delivery once the server snapshot includes it", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);
    supa.rpc("push_ops", pushFixture("sync/push-delivery-applied"));

    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      when: isRefresh,
      transform: (body) => {
        const [first] = body.trip?.deliveries ?? [];

        if (body.trip == null || first == null) {
          return body;
        }

        const delivery = { ...first, id: "00000000-0000-4000-8000-00e2e0000001", customerId: NAVARRO_ID, customerName: "Teresita Navarro" };

        return {
          ...body,
          trip: {
            ...body.trip,
            deliveries: [...body.trip.deliveries, delivery],
            lines: body.trip.lines.map((line) => ({
              ...line,
              delivered: line.delivered + 1,
              remaining: line.remaining - 1,
              expectedFull: line.expectedFull - 1,
            })),
          },
        };
      },
    });

    await page.goto(FORM_URL);
    await page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
    await page.getByTestId(`deliver-empties-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
    await page.getByTestId("deliver-confirm").click();
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("sync-status")).toHaveText("Synced");
    await expect(page.getByTestId("trip-delivered")).toHaveText("Delivered6");
    await expect(page.getByTestId("trip-left")).toHaveText("Left2");
    await expect(page.getByTestId(`cell-${NAVARRO_ID}-status`)).toHaveText(/^Due\s*Delivered$/);
  });

  test("the quantity stops at what is left on the trip", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(FORM_URL);

    const qty = page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`);

    await expect(qty.getByTestId("stepper-decrement")).toBeDisabled();

    for (let step = 0; step < 5; step += 1) {
      await qty.getByTestId("stepper-increment").click({ force: true });
    }

    await expect(qty.getByTestId("stepper-value")).toHaveText("3");
    await expect(qty.getByTestId("stepper-increment")).toBeDisabled();
    await expect(page.getByTestId("deliver-amount")).toHaveText("₱105.00");
  });

  test("lending a container without the deposit blocks the delivery until it is collected", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);
    supa.rpc("push_ops", pushFixture("sync/push-delivery-deposit-applied"));

    await page.goto(FORM_URL);
    await page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();

    await expect(page.getByTestId("deliver-deposit-due")).toHaveText("₱200.00");
    await expect(page.getByTestId("deliver-block-reason")).toHaveText("Collect the container deposit first.");
    await expect(page.getByTestId("deliver-confirm")).toBeDisabled();
    await expect(page.getByTestId("deliver-request-waiver")).toBeVisible();

    await page.getByTestId("deliver-collect-deposit").click();
    await page.getByTestId("deposit-sheet-submit").click();

    await expect(page.getByTestId("deliver-deposit-collected")).toHaveText("Deposit collected ₱200.00");
    await expect(page.getByTestId("deliver-block-reason")).toHaveCount(0);

    await page.getByTestId("deliver-confirm").click();

    await expect(page.getByTestId("confirm-dialog-message")).toContainText("Deposit ₱200.00 · Cash");

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page).toHaveURL(/\/rider$/);

    const [batch] = pushedBatches(supa);

    expect(batch?.[0]?.payload).toMatchObject({
      customerId: NAVARRO_ID,
      lines: [{ productId: ROUND_REFILL_ID, qty: 1, emptiesCollected: 0, unitPrice: 3500 }],
      deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 20000 }] },
    });
  });

  test("credit is refused for a customer without credit", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(FORM_URL);
    await page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
    await page.getByTestId(`deliver-empties-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
    await page.getByTestId("deliver-payment").getByTestId("segmented-control-credit").click();

    await expect(page.getByTestId("deliver-block-reason")).toHaveText("Credit is not enabled for this customer, take cash.");
    await expect(page.getByTestId("deliver-confirm")).toBeDisabled();

    await page.getByTestId("deliver-payment").getByTestId("segmented-control-cash").click();

    await expect(page.getByTestId("deliver-confirm")).toBeEnabled();
  });

  test("cancelling the confirmation keeps the form and sends nothing", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(FORM_URL);
    await page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
    await page.getByTestId(`deliver-empties-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
    await page.getByTestId("deliver-confirm").click();
    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page).toHaveURL(new RegExp(`${FORM_URL}$`));
    await expect(page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-value")).toHaveText("1");
    expect(supa.calls("push_ops")).toHaveLength(0);
  });

  test("a customer already delivered to on this trip cannot be delivered to again", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(`/rider/trip/${TRIP_ID}/deliver/${HERNANDEZ_ID}`);

    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-title")).toHaveText("Already delivered");

    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-description")).toHaveText(
      "You delivered to Aling Rosa Hernandez on this trip. You can still collect a payment."
    );

    await expect(page.getByTestId("deliver-collect-payment")).toBeVisible();
    await expect(page.getByTestId("deliver-confirm")).toHaveCount(0);
  });

  test("collecting a payment on an already delivered customer pushes payment.create", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);
    supa.rpc("push_ops", pushFixture("sync/push-payment-applied"));

    await page.goto(`/rider/trip/${TRIP_ID}/deliver/${MANALO_ID}`);
    await page.getByTestId("deliver-collect-payment").click();

    await expect(page.getByTestId("payment-sheet-balance")).toContainText("Credit balance for Estrella Manalo");
    await expect(page.getByTestId("payment-sheet-balance")).toContainText("₱70.00");
    await expect(page.getByTestId("payment-sheet-block-reason")).toHaveText("Enter the amount collected.");
    await expect(page.getByTestId("payment-sheet-submit")).toBeDisabled();

    await page.getByTestId("money-pad-suggestion").click();

    await expect(page.getByTestId("money-pad-value")).toHaveText("₱70.00");
    await expect(page.getByTestId("payment-sheet-block-reason")).toHaveCount(0);

    await page.getByTestId("payment-sheet-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Payment saved");
    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    const batches = pushedBatches(supa);

    expect(batches).toHaveLength(1);

    expect(batches[0]).toEqual([
      {
        opId: expect.any(String),
        occurredAt: expect.any(String),
        kind: "payment.create",
        payload: { id: expect.any(String), customerId: MANALO_ID, tripId: TRIP_ID, amount: 7000, method: "cash" },
      },
    ]);
  });

  test("without a customer in the URL the rider picks one from the list", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(`/rider/trip/${TRIP_ID}/deliver`);
    await page.getByTestId(`row-open-${NAVARRO_ID}`).click();

    await expect(page).toHaveURL(new RegExp(`${FORM_URL}$`));
    await expect(page.getByTestId("deliver-customer-name")).toHaveText("Teresita Navarro");
  });

  test("Back from a customer's form returns to the customer list, and from the list to the trip", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(FORM_URL);
    await page.getByTestId("page-header-back").click();

    await expect(page).toHaveURL(new RegExp(`/rider/trip/${TRIP_ID}/deliver$`));
    await expect(page.getByTestId(`row-open-${NAVARRO_ID}`)).toBeVisible();

    await page.getByTestId("page-header-back").click();

    await expect(page).toHaveURL(/\/rider$/);
  });

  test("a customer that is not on the device is reported", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(`/rider/trip/${TRIP_ID}/deliver/00000000-0000-4000-8000-0000000000ff`);

    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-title")).toHaveText("Customer not on this device");
    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-description")).toHaveText("Sync when online, or choose another customer.");
  });

  test("a trip id that is not the open trip shows No open trip", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(`/rider/trip/00000000-0000-4000-8000-0000000000aa/deliver/${NAVARRO_ID}`);

    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-title")).toHaveText("No open trip");
    await expect(page.getByTestId("deliver-confirm")).toHaveCount(0);
  });

  test("an ended trip locks deliveries", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: (body) => ({ ...body, trip: body.trip != null ? { ...body.trip, status: "returning" } : null }),
    });

    await page.goto(FORM_URL);

    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-title")).toHaveText("Trip ended");
    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-description")).toHaveText("Deliveries are locked after you end the trip.");
    await expect(page.getByTestId("deliver-confirm")).toHaveCount(0);
  });

  test("a trip with nothing left to deliver says so", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: (body) => ({
        ...body,
        trip:
          body.trip != null
            ? { ...body.trip, lines: body.trip.lines.map((line) => ({ ...line, remaining: 0, delivered: line.loaded, expectedFull: 0 })) }
            : null,
      }),
    });

    await page.goto(FORM_URL);

    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-title")).toHaveText("Nothing left to deliver");
    await expect(page.getByTestId("deliver-confirm")).toHaveCount(0);
  });

  test("a device with no snapshot asks the rider to connect once", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: (body) => ({ ...body, trip: null, customers: [], products: [], containerTypes: [] }),
    });

    await page.goto(FORM_URL);

    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-title")).toHaveText("No route on this device");

    await expect(page.getByTestId("deliver-empty").getByTestId("empty-state-description")).toHaveText(
      "Connect to the internet once to download your trip and customers."
    );
  });
});
