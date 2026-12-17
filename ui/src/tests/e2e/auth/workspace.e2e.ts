import type { TMe } from "@wrs/contract/auth";

import { expect, test } from "../support/test.ts";

test.describe("Workspace entry", () => {
  test.use({ isSignedIn: false });

  test("a user with zero workspaces sees the no-workspace message and can go back", async ({ page, supa }) => {
    supa.auth("token", "auth/token-cashier");
    supa.auth("logout", { status: 204 });

    supa.rpc("get_me", {
      fixture: "session/cashier",
      transform: (body): TMe => ({ ...body, permissions: [], workspaces: [] }),
    });

    await page.goto("/login");
    await page.getByTestId("login-username").fill("cashier");
    await page.getByTestId("login-password").fill(process.env.E2E_PASSWORD ?? "e2e-password");
    await page.getByTestId("login-submit").click();

    await expect(page.getByTestId("login-no-workspace")).toHaveText("Your role doesn't open any screen yet. Ask the owner.");
    await expect(page).toHaveURL(/\/login$/);

    await page.getByTestId("login-back").click();

    await expect(page.getByTestId("login-title")).toHaveText("Log in");
    expect(supa.authCalls("logout")).toHaveLength(1);
  });

  test("a restricted owner-workspace user only sees permitted routes and gets redirected off forbidden pages", async ({ page, supa }) => {
    supa.auth("token", "auth/token-owner");

    supa.rpc("get_me", {
      fixture: "session/owner",
      transform: (body): TMe => ({
        ...body,
        role: { id: "00000000-0000-4000-a000-000000000099", name: "Sales Clerk" },
        permissions: ["sales.view"],
        workspaces: ["owner"],
      }),
    });

    supa.rpc("list_sales", "sales/list");

    await page.goto("/login");
    await page.getByTestId("login-username").fill("owner");
    await page.getByTestId("login-password").fill(process.env.E2E_PASSWORD ?? "e2e-password");
    await page.getByTestId("login-submit").click();

    await expect(page).toHaveURL(/\/owner\/sales$/);
    await expect(page.getByTestId("account-menu-role")).toHaveText("Sales Clerk");
    await expect(page.getByTestId("sales-totals-count")).toBeVisible();

    await page.goto("/owner/people");

    await expect(page).toHaveURL(/\/owner\/sales$/);
    await expect(page.getByTestId("sales-totals-count")).toBeVisible();
  });
});

test.describe("Workspace switching", () => {
  test("switching to cashier workspace persists across reload", async ({ page, supa }) => {
    supa.rpc("get_dashboard", "dashboard/owner");
    supa.rpc("list_report_summaries", "reports/summaries");
    supa.rpc("get_current_drawer", "drawer/current-owner");
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/owner");
    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();

    await page.getByTestId("account-menu-trigger").click();
    await page.getByTestId("account-switch-workspace").click();
    await page.getByTestId("select-option-cashier").click();

    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("drawer-status")).toBeVisible();

    await page.reload();

    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("account-menu-role")).toHaveText("Owner");
    await expect(page.getByTestId("drawer-status")).toBeVisible();
  });
});
