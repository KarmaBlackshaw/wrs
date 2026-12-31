import { pushFixture, pushedBatches } from "../rider/support.ts";
import { IS_NODE, rpcPath } from "../support/backend.ts";
import { expect, test } from "../support/test.ts";
import { addSupplier, QUEUED_TOAST, seedOfflineFunctions } from "./support.ts";

const SUPPLIERS = "/owner/inventory/suppliers";

const PASSWORD = process.env.E2E_PASSWORD ?? "e2e-password";

const SUPPLIER = "[TEST] e2e node supplier";

const BUSY = { code: "internal", message: "The server is busy. Try again." };

const NOT_PORTED = { code: "rpc.not_ported", message: "This is not available yet." };

const SESSION_EXPIRED = { code: "unauthorized", message: "Your session has expired. Log in again." };

const GATEWAY_STATUSES = [502, 503, 504];

const REFUSED_SAVES = [
  { name: "a 503 from the server", status: 503, body: BUSY },
  { name: "a function that is not ported", status: 501, body: NOT_PORTED },
];

test.skip(!IS_NODE, "These checks cover the Node server transport");

test.describe("Node transport and the outbox", () => {
  test.beforeEach(async ({ page, supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
    await seedOfflineFunctions(page, supa);
  });

  for (const status of GATEWAY_STATUSES) {
    test(`a save answered by an empty ${status} is queued as one pending item`, async ({ page, qaGuard }) => {
      qaGuard.expect({ kind: "http", status, url: /\/rpc\/create_supplier/ });
      qaGuard.expect({ kind: "http", status, url: /\/rpc\/push_ops/ });
      qaGuard.expect({ kind: "console", text: /Can't reach the server/ });
      await page.route(`**${rpcPath("create_supplier")}`, (route) => route.fulfill({ status, body: "" }));
      await page.route(`**${rpcPath("push_ops")}`, (route) => route.fulfill({ status, body: "" }));

      await page.goto(SUPPLIERS);
      await expect(page.getByTestId("panel-count")).toBeVisible();

      const pushed = page.waitForResponse(`**${rpcPath("push_ops")}`);

      await addSupplier(page, SUPPLIER);
      await pushed;

      await expect(page.getByTestId("toast-message")).toHaveText(QUEUED_TOAST);
      await expect(page.getByTestId("supplier-form-submit")).toBeHidden();
      await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");

      await page.getByTestId("sync-status").click();

      await expect(page.getByTestId("sync-op-label")).toHaveText(["Create supplier"]);
    });
  }

  for (const { name, status, body } of REFUSED_SAVES) {
    test(`a save answered by ${name} shows its text and queues nothing`, async ({ page, supa, qaGuard }) => {
      qaGuard.expect({ kind: "http", status, url: /\/rpc\/create_supplier/ });
      supa.rpc("create_supplier", { status, body });

      await page.goto(SUPPLIERS);
      await expect(page.getByTestId("panel-count")).toBeVisible();
      await addSupplier(page, SUPPLIER);

      await expect(page.getByTestId("toast-message")).toHaveText(body.message);
      await expect(page.getByTestId("supplier-form-submit")).toBeVisible();
      await expect(page.getByTestId("sync-status")).toHaveText("Synced");
      expect(supa.calls("create_supplier")).toHaveLength(1);
      expect(supa.calls("push_ops")).toHaveLength(0);
    });
  }

  test("a list that is not ported shows its text", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 501, url: /\/rpc\/list_suppliers/ });
    supa.rpc("list_suppliers", { status: 501, body: NOT_PORTED });

    await page.goto(SUPPLIERS);

    await expect(page.getByTestId("empty-state-description")).toHaveText(NOT_PORTED.message);
  });

  test("an expired session keeps unsent work and sends it after the same person logs in", async ({ page, context, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 401, url: /\/rpc\/push_ops/ });
    qaGuard.expect({ kind: "console", text: /Your session has expired/ });
    supa.auth("token", "auth/token-owner");
    supa.rpc("push_ops", { status: 401, body: SESSION_EXPIRED });

    await page.goto(SUPPLIERS);
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await context.setOffline(true);
    await addSupplier(page, SUPPLIER);
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");

    await context.setOffline(false);

    await expect(page).toHaveURL(/\/login\?redirect=/);
    await expect(page.getByTestId("login-title")).toHaveText("Log in");
    expect(pushedBatches(supa)).toHaveLength(1);

    supa.rpc("push_ops", pushFixture("sync/push-rpc-supplier-applied"));
    await page.getByTestId("login-username").fill("owner");
    await page.getByTestId("login-password").fill(PASSWORD);
    await page.getByTestId("login-submit").click();
    await page.getByTestId("login-workspace-owner").click();

    await expect(page).toHaveURL(/\/owner\/inventory\/suppliers$/);
    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    const [refused, sent] = pushedBatches(supa);

    expect(pushedBatches(supa)).toHaveLength(2);
    expect(sent).toEqual(refused);
    expect(sent).toEqual([expect.objectContaining({ payload: expect.objectContaining({ fn: "create_supplier", workspace: "owner" }) })]);
    expect(supa.authCalls("logout")).toHaveLength(0);
  });
});
