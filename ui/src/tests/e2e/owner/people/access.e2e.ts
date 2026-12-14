import type { TMe } from "@wrs/contract/auth";

import { expect, test } from "../../support/test.ts";

const RAMIL = "00000000-0000-4000-8000-000100000004";
const CASHIER_ROLE = "00000000-0000-4000-a000-000000000002";

test.describe("Employee access wizard", () => {
  test("opens Manage access from employee detail, shows overrides diff, and saves", async ({ page, supa }) => {
    supa.rpc("get_employee", "employees/detail");
    supa.rpc("get_employee_access", "employees/access");
    supa.rpc("list_attachments", "attachments/employee-detail");
    supa.rpc("list_role_options", "roles/options");
    supa.rpc("set_employee_access", "employees/set-access");

    await page.goto(`/owner/people/employees/${RAMIL}`);
    await expect(page.getByTestId("access-manage")).toBeVisible();

    await page.getByTestId("access-manage").click();

    await expect(page).toHaveURL(new RegExp(`/owner/people/employees/${RAMIL}/access$`));
    await expect(page.getByTestId("access-changes-empty")).toHaveText("No changes");

    await page.getByTestId("wizard-continue").click();

    await page.getByTestId("permission-toggle-inventory.logs").locator("input").click();

    await expect(page.getByTestId("permission-changed-inventory.logs")).toHaveText("Added");
    await expect(page.getByTestId("access-changes-added")).toContainText("Log meter and water readings");

    await page.getByTestId("wizard-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page).toHaveURL(new RegExp(`/owner/people/employees/${RAMIL}$`));

    expect(supa.calls("set_employee_access")).toEqual([
      {
        id: RAMIL,
        body: expect.objectContaining({
          permissions: expect.arrayContaining(["inventory.logs"]),
        }),
      },
    ]);
  });

  test("changing the role resets permissions to the new role baseline and shows the reset note", async ({ page, supa }) => {
    supa.rpc("get_employee_access", "employees/access");
    supa.rpc("list_role_options", "roles/options");
    supa.rpc("get_role", "roles/detail-cashier");

    await page.goto(`/owner/people/employees/${RAMIL}/access`);
    await expect(page.getByTestId("access-role-select")).toBeVisible();

    await page.getByTestId("access-role-select").click();
    await page.getByTestId(`select-option-${CASHIER_ROLE}`).filter({ visible: true }).click();

    await expect(page.getByTestId("access-role-reset-note")).toHaveText("Changing the role resets this person's extra permissions.");
    await expect(page.getByTestId("access-changes-empty")).toHaveText("No changes");
    expect(supa.calls("get_role")).toEqual([{ id: CASHIER_ROLE }]);
  });
});

test.describe("Employee detail read-only access", () => {
  test.use({ isSignedIn: false });

  test("hides Manage access when the user lacks staff.roles", async ({ page, supa }) => {
    supa.auth("token", "auth/token-owner");

    supa.rpc("get_me", {
      fixture: "session/owner",
      transform: (body): TMe => ({ ...body, permissions: ["staff.view"], workspaces: ["owner"] }),
    });

    supa.rpc("list_employees", "employees/list");
    supa.rpc("list_role_options", "roles/options");
    supa.rpc("get_employee", "employees/detail");
    supa.rpc("list_attachments", "attachments/employee-detail");

    await page.goto("/login");
    await page.getByTestId("login-username").fill("owner");
    await page.getByTestId("login-password").fill(process.env.E2E_PASSWORD ?? "e2e-password");
    await page.getByTestId("login-submit").click();

    await expect(page).toHaveURL(/\/owner\/people$/);
    await expect(page.getByTestId("panel-count")).toBeVisible();

    await page.goto(`/owner/people/employees/${RAMIL}`);
    await expect(page.getByTestId("employee-access-card")).toBeVisible();
    await expect(page.getByTestId("access-manage")).toHaveCount(0);
    expect(supa.calls("get_employee_access")).toHaveLength(0);
  });
});
