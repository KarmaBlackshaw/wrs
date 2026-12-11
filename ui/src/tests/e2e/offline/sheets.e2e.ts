import { test } from "../support/test.ts";
import { CASHIER_CASES } from "./cases/cashier.ts";
import { CUSTOMER_CASES } from "./cases/customers.ts";
import { INVENTORY_CASES, READING_CASES } from "./cases/inventory.ts";
import { LOAN_REQUEST_CASES, PEOPLE_CASES } from "./cases/people.ts";
import { MONEY_CASES } from "./cases/money.ts";
import { PURCHASING_CASES } from "./cases/purchasing.ts";
import { runQueuedCase } from "./support.ts";

test.describe("Offline sheets", () => {
  test.use({ user: "cashier" });

  for (const queued of CASHIER_CASES) {
    test(queued.name, async ({ page, context, supa, capturedAt, qaShot }) => {
      await runQueuedCase({ page, context, supa, capturedAt, qaShot, queued });
    });
  }
});

test.describe("Offline sheets", () => {
  test.use({ user: "washer" });

  for (const queued of [...READING_CASES, ...LOAN_REQUEST_CASES]) {
    test(queued.name, async ({ page, context, supa, capturedAt, qaShot }) => {
      await runQueuedCase({ page, context, supa, capturedAt, qaShot, queued });
    });
  }
});

test.describe("Offline sheets", () => {
  for (const queued of [...CUSTOMER_CASES, ...INVENTORY_CASES, ...PURCHASING_CASES, ...PEOPLE_CASES, ...MONEY_CASES]) {
    test(queued.name, async ({ page, context, supa, capturedAt, qaShot }) => {
      await runQueuedCase({ page, context, supa, capturedAt, qaShot, queued });
    });
  }
});
