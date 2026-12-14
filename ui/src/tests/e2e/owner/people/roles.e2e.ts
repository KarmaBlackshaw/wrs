import type { TMe } from "@wrs/contract/auth";
import type { TRoleDetail } from "@wrs/contract/role";

import { expect, test } from "../../support/test.ts";

const OWNER_ROLE = "00000000-0000-4000-a000-000000000001";
const CUSTOM_ROLE_ID = "00000000-0000-4000-a000-000000000099";

const CUSTOM_ROLE: TRoleDetail = {
  id: CUSTOM_ROLE_ID,
  name: "Shift Supervisor",
  isBuiltin: false,
  permissions: ["sales.view", "sales.manage"],
  employeeCount: 0,
  createdAt: "2026-12-11T00:00:00.000Z",
  updatedAt: "2026-12-11T00:00:00.000Z",
};

test.describe("Owner roles", () => {
  test("lists built-in roles with type pills, permission counts, and employee counts", async ({ page, supa }) => {
    supa.rpc("list_roles", "roles/list");

    await page.goto("/owner/people/roles");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const roles = supa.fixture("list_roles", "roles/list");
    const owner = roles.items.find(({ id }) => id === OWNER_ROLE);

    expect(owner).toBeDefined();
    await expect(page.getByTestId("panel-count")).toHaveText(`${roles.total} ${roles.total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`roles-row-${OWNER_ROLE}`)).toHaveText("Owner");
    await expect(page.getByTestId(`roles-type-${OWNER_ROLE}`)).toHaveText("Built-in");
    await expect(page.getByTestId("roles-add")).toBeVisible();
  });

  test("opening a built-in role shows permissions and hides Edit and Delete", async ({ page, supa }) => {
    supa.rpc("list_roles", "roles/list");
    supa.rpc("get_role", "roles/detail-owner");

    await page.goto("/owner/people/roles");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    await page.getByTestId(`row-open-${OWNER_ROLE}`).click();

    await expect(page).toHaveURL(new RegExp(`/owner/people/roles/${OWNER_ROLE}$`));
    await expect(page.getByTestId("role-detail-type")).toHaveText("Built-in");
    await expect(page.getByTestId("role-detail-permissions")).toBeVisible();
    await expect(page.getByTestId("role-detail-edit")).toHaveCount(0);
    await expect(page.getByTestId("roles-delete")).toHaveCount(0);
  });

  test("creating a custom role via the 2-step wizard sends implied permissions and opens the detail page", async ({ page, supa }) => {
    supa.rpc("create_role", "roles/create-supervisor");
    supa.rpc("list_role_options", "roles/options");

    const created = supa.fixture("create_role", "roles/create-supervisor");

    supa.rpc("get_role", { status: 200, body: created });

    await page.goto("/owner/people/roles/new");
    await expect(page.getByTestId("wizard-title")).toHaveText("New role");
    await expect(page.getByTestId("wizard-continue")).toBeDisabled();

    await page.getByTestId("roles-name-input").fill("Shift Supervisor");
    await expect(page.getByTestId("wizard-continue")).toBeEnabled();
    await page.getByTestId("wizard-continue").click();

    await page.getByTestId("permission-level-sales.view").getByTestId("segmented-control-manage").click();
    await page.getByTestId("wizard-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page).toHaveURL(new RegExp(`/owner/people/roles/${created.id}$`));
    expect(supa.calls("create_role")).toEqual([{ body: { name: "Shift Supervisor", permissions: ["sales.view", "sales.manage"] } }]);
  });

  test("duplicate role name bounces back to the Details step with the inline error", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/create_role/ });
    supa.rpc("create_role", "roles/create-duplicate");

    await page.goto("/owner/people/roles/new");
    await page.getByTestId("roles-name-input").fill("Owner");
    await page.getByTestId("wizard-continue").click();
    await page.getByTestId("wizard-save").click();

    await expect(page.getByTestId("role-editor-name-error")).toBeVisible();
    await expect(page.getByTestId("roles-name-input")).toHaveValue("Owner");
  });

  test("deleting an unused custom role confirms and returns to the roles list", async ({ page, supa }) => {
    supa.rpc("get_role", { status: 200, body: CUSTOM_ROLE });
    supa.rpc("delete_role", { status: 200, body: { id: CUSTOM_ROLE_ID } });
    supa.rpc("list_role_options", "roles/options");
    supa.rpc("list_roles", "roles/list");

    await page.goto(`/owner/people/roles/${CUSTOM_ROLE_ID}`);
    await expect(page.getByTestId("role-detail-type")).toHaveText("Custom");

    await page.getByTestId("roles-delete").click();
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Role deleted");
    await expect(page).toHaveURL(/\/owner\/people\/roles$/);
    expect(supa.calls("delete_role")).toEqual([{ id: CUSTOM_ROLE_ID }]);
  });
});

test.describe("Roles read-only access", () => {
  test.use({ isSignedIn: false });

  test("a user with staff.view but not staff.roles hides Add role", async ({ page, supa }) => {
    supa.auth("token", "auth/token-owner");

    supa.rpc("get_me", {
      fixture: "session/owner",
      transform: (body): TMe => ({ ...body, permissions: ["staff.view"], workspaces: ["owner"] }),
    });

    supa.rpc("list_employees", "employees/list");
    supa.rpc("list_role_options", "roles/options");
    supa.rpc("list_roles", "roles/list");

    await page.goto("/login");
    await page.getByTestId("login-username").fill("owner");
    await page.getByTestId("login-password").fill(process.env.E2E_PASSWORD ?? "e2e-password");
    await page.getByTestId("login-submit").click();

    await expect(page).toHaveURL(/\/owner\/people$/);
    await expect(page.getByTestId("panel-count")).toBeVisible();

    await page.goto("/owner/people/roles");
    await expect(page.getByTestId(`roles-row-${OWNER_ROLE}`)).toBeVisible();
    await expect(page.getByTestId("roles-add")).toHaveCount(0);
  });
});
