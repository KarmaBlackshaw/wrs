import type { BrowserContext, Page } from "@playwright/test";

import { API_URL_PATTERN, authPath, IS_NODE, rpcPath } from "../support/backend.ts";
import { expect, test, type TSupabaseMock } from "../support/test.ts";
import { addSupplier, clientNavigate } from "../offline/support.ts";

const PASSWORD = process.env.E2E_PASSWORD ?? "e2e-password";

const SESSION_EXPIRED = { code: "unauthorized", message: "Your session has expired. Log in again." };

const SERVER_FAILURE = { code: "internal", message: "Something went wrong." };

const INACTIVE = { code: "auth.inactive", message: "This account is inactive." };

const INACTIVE_LOGIN_TEXT = "This account is inactive";

const INACTIVE_LOGOUTS = [
  { name: "the logout succeeds", status: 204, body: undefined, toasts: [] },
  { name: "the logout request fails", status: 500, body: SERVER_FAILURE, toasts: [SERVER_FAILURE.message] },
];

const SUPPLIER = "[TEST] e2e late refusal supplier";

const LOGIN_REFUSALS = [
  { status: 429, message: "Too many attempts. Wait a moment." },
  { status: 503, message: "The server is busy. Try again." },
];

function mockOwnerHome(supa: TSupabaseMock) {
  supa.rpc("get_dashboard", "dashboard/owner");
  supa.rpc("list_report_summaries", "reports/summaries");
}

async function submitLogin(page: Page, username: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
}

async function logOutFromMenu(page: Page) {
  await page.getByTestId("account-menu-trigger").click();
  await page.getByTestId("account-logout").click();
}

async function openSecondTab(context: BrowserContext, supa: TSupabaseMock) {
  const second = await context.newPage();

  await second.route(
    (url) => API_URL_PATTERN.test(url.href),
    (route) => supa.handle(route)
  );

  await second.goto("/owner");
  await expect(second.getByTestId("dashboard-cash-sales")).toBeVisible();

  return second;
}

test.skip(!IS_NODE, "These checks cover the Node server transport");

test.describe("Node session", () => {
  test.beforeEach(({ supa }) => {
    mockOwnerHome(supa);
  });

  test("every POST is JSON, sends {} when it has no arguments and names the workspace on an RPC", async ({ page, supa }) => {
    supa.auth("logout", { status: 204 });

    const meRequest = page.waitForRequest(`**${rpcPath("get_me")}`);
    const dashboardRequest = page.waitForRequest(`**${rpcPath("get_dashboard")}`);

    await page.goto("/owner");

    const me = await meRequest;
    const dashboard = await dashboardRequest;

    expect(me.postData()).toBe("{}");
    expect(me.headers()["content-type"]).toBe("application/json");
    expect(dashboard.headers()["x-workspace"]).toBe("owner");

    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();

    const logoutRequest = page.waitForRequest(`**${authPath("logout")}`);

    await logOutFromMenu(page);

    const logout = await logoutRequest;

    expect(logout.postData()).toBe("{}");
    expect(logout.headers()["content-type"]).toBe("application/json");
  });

  test("a logout answered 401 opens the login form", async ({ page, supa, qaGuard }) => {
    supa.auth("logout", { status: 401, body: SESSION_EXPIRED });
    qaGuard.expect({ kind: "http", status: 401, url: /\/auth\/logout/ });

    await page.goto("/owner");
    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();
    await logOutFromMenu(page);

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId("login-title")).toHaveText("Log in");
  });

  test("a failed logout keeps the page, shows why and stays signed in after a reload", async ({ page, supa, qaGuard }) => {
    supa.auth("logout", { status: 500, body: SERVER_FAILURE });
    qaGuard.expect({ kind: "http", status: 500, url: /\/auth\/logout/ });

    await page.goto("/owner");
    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();
    await logOutFromMenu(page);

    await expect(page.getByTestId("toast-message")).toHaveText(SERVER_FAILURE.message);
    await expect(page).toHaveURL(/\/owner$/);

    await page.reload();

    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();
    await expect(page).toHaveURL(/\/owner$/);
  });
});

test.describe("Node login", () => {
  test.use({ isSignedIn: false });

  test("logging in sends one login, reads get_me once and opens the home page", async ({ page, supa }) => {
    supa.auth("token", "auth/token-cashier");
    await supa.session("cashier");
    supa.rpc("get_current_drawer", "drawer/current-cashier");
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/login");
    await submitLogin(page, "cashier");

    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("drawer-status")).toBeVisible();
    expect(supa.authCalls("token")).toEqual([{ username: "cashier", password: PASSWORD }]);
    expect(supa.calls("get_me")).toHaveLength(1);
  });

  test("Back with a logout answered 401 returns to the login form", async ({ page, supa, qaGuard }) => {
    supa.auth("token", "auth/token-owner");
    await supa.session("owner");
    supa.auth("logout", { status: 401, body: SESSION_EXPIRED });
    qaGuard.expect({ kind: "http", status: 401, url: /\/auth\/logout/ });

    await page.goto("/login");
    await submitLogin(page, "owner");
    await expect(page.getByTestId("login-title")).toHaveText("Choose a workspace");
    await page.getByTestId("login-back").click();

    await expect(page.getByTestId("login-title")).toHaveText("Log in");
  });

  test("Back with a failed logout stays on the picker, shows why and stays signed in after a reload", async ({ page, supa, qaGuard }) => {
    supa.auth("token", "auth/token-owner");
    await supa.session("owner");
    supa.auth("logout", { status: 500, body: SERVER_FAILURE });
    qaGuard.expect({ kind: "http", status: 500, url: /\/auth\/logout/ });

    await page.goto("/login");
    await submitLogin(page, "owner");
    await expect(page.getByTestId("login-title")).toHaveText("Choose a workspace");
    await page.getByTestId("login-back").click();

    await expect(page.getByTestId("toast-message")).toHaveText(SERVER_FAILURE.message);
    await expect(page.getByTestId("login-title")).toHaveText("Choose a workspace");

    await page.reload();

    await expect(page.getByTestId("login-title")).toHaveText("Choose a workspace");
  });

  for (const { name, status, body, toasts } of INACTIVE_LOGOUTS) {
    test(`an inactive account logging in stays on the login form when ${name}`, async ({ page, supa, qaGuard }) => {
      qaGuard.expect({ kind: "http", status: 403, url: /\/rpc\/get_me/ });

      if (status >= 400) {
        qaGuard.expect({ kind: "http", status, url: /\/auth\/logout/ });
      }

      supa.auth("token", "auth/token-cashier");
      supa.rpc("get_me", { status: 403, body: INACTIVE });
      supa.auth("logout", { status, body });

      await page.goto("/login");
      await submitLogin(page, "cashier");

      await expect(page.getByTestId("login-error")).toHaveText(INACTIVE_LOGIN_TEXT);
      await expect(page.getByTestId("toast-message")).toHaveText(toasts);
      await expect(page).toHaveURL(/\/login$/);
      expect(supa.authCalls("logout")).toHaveLength(1);
    });
  }

  for (const { status, message } of LOGIN_REFUSALS) {
    test(`a login answered ${status} shows the server's text`, async ({ page, qaGuard }) => {
      qaGuard.expect({ kind: "http", status, url: /\/auth\/login/ });

      await page.route(`**${authPath("token")}`, (route) =>
        route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ code: "internal", message }) })
      );

      await page.goto("/login");
      await submitLogin(page, "owner");

      await expect(page.getByTestId("login-error")).toHaveText(message);
      await expect(page).toHaveURL(/\/login$/);
    });
  }
});

test.describe("Node session across tabs and people", () => {
  test.beforeEach(({ supa }) => {
    mockOwnerHome(supa);
  });

  test("a logout in one tab sends the other tab to login", async ({ page, context, supa }) => {
    supa.auth("logout", { status: 204 });

    await page.goto("/owner");
    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();

    const second = await openSecondTab(context, supa);

    await logOutFromMenu(page);

    await expect(second).toHaveURL(/\/login\?redirect=\/owner$/);
    await expect(second.getByTestId("login-title")).toHaveText("Log in");

    await second.close();
  });

  test("a 401 on an RPC in one tab sends the other tab to login", async ({ page, context, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 401, url: /\/rpc\/list_suppliers/ });

    await page.goto("/owner");
    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();

    const second = await openSecondTab(context, supa);

    await page.route(`**${rpcPath("list_suppliers")}`, (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify(SESSION_EXPIRED) })
    );

    await clientNavigate(page, "/owner/inventory/suppliers");

    await expect(page).toHaveURL(/\/login\?redirect=\/owner\/inventory\/suppliers$/);
    await expect(second).toHaveURL(/\/login\?redirect=\/owner$/);
    await expect(second.getByTestId("login-title")).toHaveText("Log in");

    await second.close();
  });

  test("a late 401 from the previous person leaves the next one signed in", async ({ page, supa, qaGuard }) => {
    let answerSave = () => {};

    const saveGate = new Promise<void>((resolve) => {
      answerSave = resolve;
    });

    qaGuard.expect({ kind: "http", status: 401, url: /\/rpc\/create_supplier/ });
    supa.rpc("list_suppliers", "suppliers/list");
    supa.auth("logout", { status: 204 });
    supa.auth("token", "auth/token-cashier");
    supa.rpc("get_current_drawer", "drawer/current-cashier");
    supa.rpc("list_consumables", "consumables/list");

    await page.route(`**${rpcPath("create_supplier")}`, async (route) => {
      await saveGate;
      await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify(SESSION_EXPIRED) });
    });

    await page.goto("/owner/inventory/suppliers");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const save = page.waitForRequest(`**${rpcPath("create_supplier")}`);

    await addSupplier(page, SUPPLIER);
    await save;
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("supplier-form-submit")).toBeHidden();
    await logOutFromMenu(page);
    await expect(page.getByTestId("login-title")).toHaveText("Log in");

    await supa.session("cashier");
    await submitLogin(page, "cashier");
    await expect(page.getByTestId("drawer-status")).toBeVisible();

    answerSave();

    await expect(page.getByTestId("toast-message")).toHaveText(SESSION_EXPIRED.message);

    await page.reload();

    await expect(page.getByTestId("drawer-status")).toBeVisible();
    await expect(page).toHaveURL(/\/cashier$/);
  });

  for (const { name, status, body, toasts } of INACTIVE_LOGOUTS) {
    test(`an account found inactive on load returns to login when ${name}`, async ({ page, supa, qaGuard }) => {
      qaGuard.expect({ kind: "http", status: 403, url: /\/rpc\/get_me/ });
      qaGuard.expect({ kind: "console", text: /This account is inactive/ });

      if (status >= 400) {
        qaGuard.expect({ kind: "http", status, url: /\/auth\/logout/ });
      }

      supa.rpc("get_me", { status: 403, body: INACTIVE });
      supa.auth("logout", { status, body });

      await page.goto("/owner");

      await expect(page).toHaveURL(/\/login\?redirect=\/owner$/);
      await expect(page.getByTestId("login-title")).toHaveText("Log in");
      await expect(page.getByTestId("toast-message")).toHaveText(toasts);
      expect(supa.authCalls("logout")).toHaveLength(1);
    });
  }

  test("get_me answering with another person opens the login page", async ({ page, supa }) => {
    supa.rpc("get_me", "session/cashier");

    await page.goto("/owner");

    await expect(page).toHaveURL(/\/login\?redirect=\/owner$/);
    await expect(page.getByTestId("login-title")).toHaveText("Log in");
  });
});
