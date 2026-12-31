import { IS_NODE } from "../support/backend.ts";
import { expect, test, type TSupabaseMock } from "../support/test.ts";

function isPassword(password: string) {
  return (body: unknown) => typeof body === "object" && body != null && "password" in body && body.password === password;
}

function mockCashierHome(supa: TSupabaseMock, fixture = "drawer/current-cashier") {
  supa.rpc("get_current_drawer", fixture);
  supa.rpc("list_consumables", "consumables/list");
}

test.describe("Login", () => {
  test.use({ isSignedIn: false });

  test("a single-role user lands on their home", async ({ page, supa }) => {
    supa.auth("token", "auth/token-cashier");
    await supa.session("cashier");
    mockCashierHome(supa);

    await page.goto("/login");
    await page.getByTestId("login-username").fill(" Cashier ");
    await page.getByTestId("login-password").fill(process.env.E2E_PASSWORD ?? "e2e-password");
    await page.getByTestId("login-submit").click();

    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("account-menu-role")).toHaveText("Cashier");
    await expect(page.getByTestId("drawer-status")).toBeVisible();
    const credentials = IS_NODE ? { username: " Cashier " } : { email: "cashier@wrs.invalid" };

    expect(supa.authCalls("token")).toEqual([expect.objectContaining(credentials)]);
  });

  test("a wrong password shows the error and stays on the form", async ({ page, supa, qaGuard }) => {
    supa.auth("token", { fixture: "auth/token-invalid", when: isPassword("wrong-password") });
    qaGuard.expect({ kind: "http", status: IS_NODE ? 401 : 400, url: /\/auth\/(v1\/token|login)/ });

    await page.goto("/login");
    await page.getByTestId("login-username").fill("cashier");
    await page.getByTestId("login-password").fill("wrong-password");
    await page.getByTestId("login-submit").click();

    await expect(page.getByTestId("login-error")).toHaveText("Incorrect username or password");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("a multi-workspace user picks a workspace, and Back returns to the form", async ({ page, supa }) => {
    supa.auth("token", "auth/token-owner");
    supa.auth("logout", { status: 204 });
    await supa.session("owner");
    mockCashierHome(supa, "drawer/current-owner");

    await page.goto("/login");
    await page.getByTestId("login-username").fill("owner");
    await page.getByTestId("login-password").fill(process.env.E2E_PASSWORD ?? "e2e-password");
    await page.getByTestId("login-submit").click();

    await expect(page.getByTestId("login-title")).toHaveText("Choose a workspace");
    await expect(page.getByTestId("login-workspace-owner")).toBeVisible();
    await expect(page.getByTestId("login-workspace-cashier")).toBeVisible();
    await expect(page.getByTestId("login-workspace-rider")).toBeVisible();

    await page.getByTestId("login-back").click();

    await expect(page.getByTestId("login-title")).toHaveText("Log in");
    await expect(page.getByTestId("login-password")).toHaveValue("");
    expect(supa.authCalls("logout")).toHaveLength(1);

    await page.getByTestId("login-password").fill(process.env.E2E_PASSWORD ?? "e2e-password");
    await page.getByTestId("login-submit").click();
    await page.getByTestId("login-workspace-cashier").click();

    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("drawer-status")).toBeVisible();
  });
});

test.describe("Session", () => {
  test("switching workspace from the account menu opens that workspace's home", async ({ page, supa }) => {
    supa.rpc("get_dashboard", "dashboard/owner");
    supa.rpc("list_report_summaries", "reports/summaries");
    mockCashierHome(supa, "drawer/current-owner");

    await page.goto("/owner");
    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();
    await page.getByTestId("account-menu-trigger").click();
    await page.getByTestId("account-switch-workspace").click();
    await page.getByTestId("select-option-cashier").click();

    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("account-menu-role")).toHaveText("Owner");
    await expect(page.getByTestId("drawer-status")).toBeVisible();
  });

  test("logging out returns to the login form", async ({ page, supa }) => {
    supa.auth("logout", { status: 204 });
    supa.rpc("get_dashboard", "dashboard/owner");
    supa.rpc("list_report_summaries", "reports/summaries");

    await page.goto("/owner");
    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();
    await page.getByTestId("account-menu-trigger").click();
    await page.getByTestId("account-logout").click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId("login-title")).toHaveText("Log in");
    expect(supa.authCalls("logout")).toHaveLength(1);
  });

  test("an expired session sends the user to login and back after", async ({ page, supa, qaGuard }) => {
    supa.rpc("get_dashboard", { status: 401, body: { code: "PGRST303", message: "JWT expired", details: null, hint: null } });
    supa.rpc("list_report_summaries", { status: 200, body: [] });

    supa.auth("user", {
      status: 401,
      body: { code: "bad_jwt", message: "invalid JWT: unable to parse or verify signature, token has invalid claims: token is expired" },
    });

    supa.auth("logout", { status: 204 });
    qaGuard.expect({ kind: "http", status: 401, url: /\/rpc\/get_dashboard/ });

    if (!IS_NODE) {
      qaGuard.expect({ kind: "http", status: 401, url: /\/auth\/v1\/user/ });
    }

    await page.goto("/owner");

    await expect(page).toHaveURL(/\/login\?redirect=\/owner$/);
    await expect(page.getByTestId("login-title")).toHaveText("Log in");
  });
});

test.describe("Signed in", () => {
  test.use({ user: "cashier" });

  test("opening /login sends the user to their home", async ({ page, supa }) => {
    mockCashierHome(supa);

    await page.goto("/login");

    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("drawer-status")).toBeVisible();
  });
});
