import type { Page } from "@playwright/test";
import type { TSyncSnapshot } from "@wrs/contract/sync";

import { expect, test } from "../support/test.ts";
import { MANALO_ID, MERCADO_ID, NAVARRO_ID, ROUND_REFILL_ID, TRIP_ID, pushFixture, pushedBatches } from "./support.ts";

const SNAPSHOT = "sync/snapshot-rider1";

const FAR_FUTURE = "2099-01-01T00:00:00.000Z";

function formUrl(customerId: string) {
  return `/rider/trip/${TRIP_ID}/deliver/${customerId}`;
}

function withoutDeliveryTo(customerId: string) {
  return (body: TSyncSnapshot): TSyncSnapshot => {
    if (body.trip == null) {
      return body;
    }

    return { ...body, trip: { ...body.trip, deliveries: body.trip.deliveries.filter((delivery) => delivery.customerId !== customerId) } };
  };
}

function withSpecial({ customerId, amount, effectiveFrom }: { customerId: string; amount: number; effectiveFrom: string }) {
  return (body: TSyncSnapshot): TSyncSnapshot => ({
    ...body,
    pricing: { ...body.pricing, customerPrices: [...body.pricing.customerPrices, { customerId, productId: ROUND_REFILL_ID, amount, effectiveFrom }] },
  });
}

async function addOne({ page, empties }: { page: Page; empties: boolean }) {
  await page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();

  if (empties) {
    await page.getByTestId(`deliver-empties-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
  }
}

test.describe("Rider delivery prices", () => {
  test.use({ user: "rider1" });

  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("a customer with a special price is charged it and the push sends it", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", { fixture: SNAPSHOT, transform: withoutDeliveryTo(MANALO_ID) });
    supa.rpc("push_ops", pushFixture("sync/push-delivery-applied"));

    await page.goto(formUrl(MANALO_ID));

    await expect(page.getByTestId("deliver-customer-name")).toHaveText("Estrella Manalo");
    await expect(page.getByTestId(`deliver-line-remaining-${ROUND_REFILL_ID}`)).toHaveText("3 left · ₱33.00 each");

    await addOne({ page, empties: true });

    await expect(page.getByTestId("deliver-amount")).toHaveText("₱33.00");
    await page.getByTestId("deliver-confirm").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText(
      "Estrella Manalo\nRound Container Refill × 1 at ₱33.00 · 1 empties\nTotal ₱33.00 · Cash"
    );

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Delivery saved");
    await expect(page).toHaveURL(/\/rider$/);

    const [batch] = pushedBatches(supa);

    expect(batch).toHaveLength(1);

    expect(batch?.[0]?.payload).toMatchObject({
      customerId: MANALO_ID,
      lines: [{ productId: ROUND_REFILL_ID, qty: 1, emptiesCollected: 1, unitPrice: 3300 }],
      paymentType: "cash",
    });
  });

  test("a wholesale customer gets the wholesale tier price from the first unit", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);
    supa.rpc("push_ops", pushFixture("sync/push-delivery-applied"));

    await page.goto(formUrl(MERCADO_ID));
    await addOne({ page, empties: true });

    await expect(page.getByTestId(`deliver-line-remaining-${ROUND_REFILL_ID}`)).toHaveText("3 left · ₱30.00 each");
    await expect(page.getByTestId("deliver-amount")).toHaveText("₱30.00");

    await addOne({ page, empties: true });

    await expect(page.getByTestId("deliver-amount")).toHaveText("₱60.00");

    await page.getByTestId("deliver-confirm").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText(
      "Eduardo Mercado\nRound Container Refill × 2 at ₱30.00 · 2 empties\nTotal ₱60.00 · Cash"
    );

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page).toHaveURL(/\/rider$/);

    const [batch] = pushedBatches(supa);

    expect(batch?.[0]?.payload).toMatchObject({
      customerId: MERCADO_ID,
      lines: [{ productId: ROUND_REFILL_ID, qty: 2, emptiesCollected: 2, unitPrice: 3000 }],
    });
  });

  test("a retail customer pays the normal price until the quantity reaches a tier minimum", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: (body) => ({
        ...body,
        pricing: {
          ...body.pricing,
          tiers: body.pricing.tiers.map((tier) => (tier.customerType == null && tier.productId === ROUND_REFILL_ID ? { ...tier, minQty: 2 } : tier)),
        },
      }),
    });

    await page.goto(formUrl(NAVARRO_ID));
    await addOne({ page, empties: true });

    await expect(page.getByTestId(`deliver-line-remaining-${ROUND_REFILL_ID}`)).toHaveText("3 left · ₱35.00 each");
    await expect(page.getByTestId("deliver-amount")).toHaveText("₱35.00");

    await addOne({ page, empties: true });

    await expect(page.getByTestId(`deliver-line-remaining-${ROUND_REFILL_ID}`)).toHaveText("3 left · ₱32.00 each");
    await expect(page.getByTestId("deliver-amount")).toHaveText("₱64.00");

    await page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-decrement").click();

    await expect(page.getByTestId(`deliver-line-remaining-${ROUND_REFILL_ID}`)).toHaveText("3 left · ₱35.00 each");
    await expect(page.getByTestId("deliver-amount")).toHaveText("₱35.00");
  });

  test("a customer without a special or tier price pays the product price", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(formUrl(NAVARRO_ID));
    await addOne({ page, empties: true });

    await expect(page.getByTestId(`deliver-line-remaining-${ROUND_REFILL_ID}`)).toHaveText("3 left · ₱35.00 each");
    await expect(page.getByTestId("deliver-amount")).toHaveText("₱35.00");
  });

  test("a special price wins over the wholesale tier even when it is higher", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: withSpecial({ customerId: MERCADO_ID, amount: 3400, effectiveFrom: "2025-12-31T16:00:00.000Z" }),
    });

    await page.goto(formUrl(MERCADO_ID));

    await expect(page.getByTestId(`deliver-line-remaining-${ROUND_REFILL_ID}`)).toHaveText("3 left · ₱34.00 each");

    await addOne({ page, empties: true });

    await expect(page.getByTestId("deliver-amount")).toHaveText("₱34.00");
  });

  test("a special price that starts in the future is not applied yet", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: (body) => ({
        ...withoutDeliveryTo(MANALO_ID)(body),
        pricing: {
          ...body.pricing,
          customerPrices: body.pricing.customerPrices.map((special) =>
            special.customerId === MANALO_ID ? { ...special, effectiveFrom: FAR_FUTURE } : special
          ),
        },
      }),
    });

    await page.goto(formUrl(MANALO_ID));
    await addOne({ page, empties: true });

    await expect(page.getByTestId(`deliver-line-remaining-${ROUND_REFILL_ID}`)).toHaveText("3 left · ₱35.00 each");
    await expect(page.getByTestId("deliver-amount")).toHaveText("₱35.00");
  });
});
