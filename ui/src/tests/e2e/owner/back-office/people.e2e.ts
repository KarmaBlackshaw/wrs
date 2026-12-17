import type { TLoan } from "@wrs/contract/loan";
import type { TPayRunDetail } from "@wrs/contract/payroll";

import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { expect, test } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "./errors.ts";

test.describe("Owner employees", () => {
  test("lists the employees with their phone and status", async ({ page, supa }) => {
    supa.rpc("list_employees", "employees/list");
    supa.rpc("list_role_options", "roles/options");

    await page.goto("/owner/people");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const employees = supa.fixture("list_employees", "employees/list");
    const [first] = employees.items;

    expect(first).toBeDefined();
    await expect(page.getByTestId("panel-title")).toHaveText("People");
    await expect(page.getByTestId("panel-count")).toHaveText(`${employees.total} ${employees.total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`cell-${first?.id}-name`)).toHaveText(`${first?.firstName} ${first?.lastName}`);
    await expect(page.getByTestId(`cell-${first?.id}-phone`)).toHaveText(first?.phone ?? "—");
    await expect(page.getByTestId(`cell-${first?.id}-role`)).toHaveText(first?.role.name ?? "");
    await expect(page.getByTestId(`cell-${first?.id}-status`)).toHaveText(first?.active ? "Active" : "Inactive");
    expect(supa.calls("list_employees")).toEqual([{ query: { active: "active", page: 1, pageSize: 20 } }]);
  });

  test("filtering by inactive sends the filter and shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_employees", "employees/list");
    supa.rpc("list_role_options", "roles/options");

    await page.goto("/owner/people");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    supa.rpc("list_employees", { fixture: "employees/list", transform: (body) => ({ ...body, items: [], total: 0 }) });
    await page.getByTestId("segmented-control-inactive").click();

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No employees match");
    await expect.poll(() => supa.calls("list_employees").at(-1)).toEqual({ query: { active: "inactive", page: 1, pageSize: 20 } });
  });

  test("clicking an employee opens the detail page", async ({ page, supa }) => {
    supa.rpc("list_employees", "employees/list");
    supa.rpc("list_role_options", "roles/options");
    supa.rpc("get_employee", "employees/detail");
    supa.rpc("get_employee_access", "employees/access");
    supa.rpc("list_attachments", "attachments/employee-detail");

    await page.goto("/owner/people");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const [first] = supa.fixture("list_employees", "employees/list").items;

    await page.getByTestId(`row-open-${first?.id}`).click();

    await expect(page).toHaveURL(new RegExp(`/owner/people/employees/${first?.id}$`));
    await expect(page.getByTestId("page-header-title")).toHaveText(`${first?.firstName} ${first?.lastName}`);
    await expect(page.getByTestId("employee-access-card")).toBeVisible();
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_employees/ });
    supa.rpc("list_employees", SERVER_ERROR);
    supa.rpc("list_role_options", "roles/options");

    await page.goto("/owner/people");

    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_employees", "employees/list");
    await page.getByTestId("data-table-retry").click();

    const [first] = supa.fixture("list_employees", "employees/list").items;

    await expect(page.getByTestId(`data-table-row-${first?.id}`)).toBeVisible();
  });
});

test.describe("Owner employee detail", () => {
  test("shows the role, current pay plan, PTO and history", async ({ page, supa }) => {
    supa.rpc("list_employees", "employees/list");
    supa.rpc("list_role_options", "roles/options");
    supa.rpc("get_employee", "employees/detail");
    supa.rpc("get_employee_access", "employees/access");
    supa.rpc("list_attachments", "attachments/employee-detail");

    await page.goto("/owner/people");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const [first] = supa.fixture("list_employees", "employees/list").items;

    await page.goto(`/owner/people/employees/${first?.id}`);
    await expect(page.getByTestId("page-header-title")).toBeVisible();

    const employee = supa.fixture("get_employee", "employees/detail");

    await expect(page.getByTestId("page-header-title")).toHaveText(`${employee.firstName} ${employee.lastName}`);
    await expect(page.getByTestId("employee-access-role")).toHaveText(employee.role.name);
    await expect(page.getByTestId("employee-pto")).toContainText(`${employee.pto.remaining} of ${employee.pto.allowance} days remaining`);

    if (employee.currentPlan != null) {
      await expect(page.getByTestId("employee-current-plan")).toContainText(formatMoney(employee.currentPlan.baseRate));
    }

    expect(supa.calls("get_employee")).toEqual([{ id: first?.id }]);
  });
});

test.describe("Owner loans", () => {
  test("lists the loans with status and balance", async ({ page, supa }) => {
    supa.rpc("list_loans", "loans/list");

    await page.goto("/owner/people/loans");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const loans = supa.fixture("list_loans", "loans/list");
    const released = loans.items.find(({ status }) => status === "released");

    expect(released).toBeDefined();
    await expect(page.getByTestId("panel-count")).toHaveText(`${loans.total} ${loans.total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`cell-${released?.id}-employeeName`)).toContainText(released?.employeeName ?? "");
    await expect(page.getByTestId(`cell-${released?.id}-status`)).toHaveText("Released");
    await expect(page.getByTestId(`cell-${released?.id}-balance`)).toHaveText(formatMoney(released?.balance ?? 0));
    expect(supa.calls("list_loans")).toEqual([{ query: { page: 1 } }]);
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_loans/ });
    supa.rpc("list_loans", SERVER_ERROR);

    await page.goto("/owner/people/loans");

    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_loans", "loans/list");
    await page.getByTestId("data-table-retry").click();

    const [first] = supa.fixture("list_loans", "loans/list").items;

    await expect(page.getByTestId(`data-table-row-${first?.id}`)).toBeVisible();
  });

  test("rejecting a requested loan sends the reason and reloads the list", async ({ page, supa }) => {
    supa.rpc("list_loans", "loans/list");
    supa.rpc("reject_loan", "loans/reject");

    await page.goto("/owner/people/loans");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const requested = supa.fixture("list_loans", "loans/list").items.find(({ status }) => status === "requested");
    const rejected = supa.fixture("reject_loan", "loans/reject");

    expect(requested).toBeDefined();
    await expect(page.getByTestId(`cell-${requested?.id}-status`)).toHaveText("Requested");

    supa.rpc("list_loans", {
      fixture: "loans/list",
      transform: (body) => ({ ...body, items: body.items.map((loan): TLoan => (loan.id === rejected.id ? rejected : loan)) }),
    });

    await runRowAction(page.getByTestId(`data-table-row-${requested?.id}`), "reject");
    await expect(page.getByTestId("reason-sheet-submit")).toBeDisabled();
    await page.getByTestId("reason-sheet-reason").fill("Not this month");
    await page.getByTestId("reason-sheet-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Loan rejected");
    await expect(page.getByTestId(`cell-${requested?.id}-status`)).toHaveText("Rejected");
    expect(supa.calls("reject_loan")).toEqual([{ id: requested?.id, body: { reason: "Not this month" } }]);
  });

  test("shows the empty state when no loan matches", async ({ page, supa }) => {
    supa.rpc("list_loans", { fixture: "loans/list", transform: (body) => ({ ...body, items: [], total: 0 }) });

    await page.goto("/owner/people/loans");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No loans match your filter");
  });
});

test.describe("Owner payroll", () => {
  test("lists the pay runs with their totals", async ({ page, supa }) => {
    supa.rpc("list_pay_runs", "payroll/runs");

    await page.goto("/owner/people/payroll");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const runs = supa.fixture("list_pay_runs", "payroll/runs");
    const [first] = runs;

    expect(first).toBeDefined();
    await expect(page.getByTestId("panel-count")).toHaveText(`${runs.length} ${runs.length === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`cell-${first?.id}-netTotal`)).toHaveText(formatMoney(first?.netTotal ?? 0));
    await expect(page.getByTestId(`cell-${first?.id}-grossTotal`)).toHaveText(formatMoney(first?.grossTotal ?? 0));
  });

  test("clicking a run opens its detail", async ({ page, supa }) => {
    supa.rpc("list_pay_runs", "payroll/runs");
    supa.rpc("get_pay_run", "payroll/run");

    await page.goto("/owner/people/payroll");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const [first] = supa.fixture("list_pay_runs", "payroll/runs");

    await page.getByTestId(`row-open-${first?.id}`).click();

    await expect(page).toHaveURL(new RegExp(`/owner/people/payroll/${first?.id}$`));
    await expect(page.getByTestId("payroll-net-total")).toBeVisible();
  });

  test("shows the empty state when there are no runs", async ({ page, supa }) => {
    supa.rpc("list_pay_runs", { fixture: "payroll/runs", transform: () => [] });

    await page.goto("/owner/people/payroll");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No payroll runs yet");
  });
});

test.describe("Owner payroll run", () => {
  test("shows the run's lines and totals", async ({ page, supa }) => {
    supa.rpc("list_pay_runs", "payroll/runs");
    supa.rpc("get_pay_run", "payroll/run");

    await page.goto("/owner/people/payroll");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const [first] = supa.fixture("list_pay_runs", "payroll/runs");

    await page.goto(`/owner/people/payroll/${first?.id}`);
    await expect(page.getByTestId("payroll-net-total")).toBeVisible();

    const run = supa.fixture("get_pay_run", "payroll/run");
    const [line] = run.lines;

    await expect(page.getByTestId("payroll-net-total")).toHaveText(formatMoney(run.netTotal));
    await expect(page.getByTestId(`cell-${line?.employeeId}-net`)).toHaveText(formatMoney(line?.net ?? 0));
    expect(supa.calls("get_pay_run")).toEqual([{ id: first?.id }]);
  });

  test("editing a line's days sends the new count and shows it as edited", async ({ page, supa }) => {
    supa.rpc("list_pay_runs", "payroll/runs");
    supa.rpc("get_pay_run", "payroll/run");
    supa.rpc("update_pay_line_days", "payroll/update-days");

    await page.goto("/owner/people/payroll");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const [first] = supa.fixture("list_pay_runs", "payroll/runs");

    await page.goto(`/owner/people/payroll/${first?.id}`);
    await expect(page.getByTestId("payroll-net-total")).toBeVisible();

    const run = supa.fixture("get_pay_run", "payroll/run");
    const updated: TPayRunDetail = supa.fixture("update_pay_line_days", "payroll/update-days");
    const [line] = run.lines;
    const [updatedLine] = updated.lines;

    expect(run.status).toBe("draft");
    await expect(page.getByTestId(`cell-${line?.employeeId}-days`)).toHaveText(String(line?.daysWorked));

    supa.rpc("get_pay_run", "payroll/update-days");
    await runRowAction(page.getByTestId(`data-table-row-${line?.employeeId}`), "edit-days");
    await expect(page.getByTestId("payroll-days-input")).toHaveValue(String(line?.daysWorked));
    await page.getByTestId("payroll-days-input").fill("14");
    await page.getByTestId("payroll-days-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId(`cell-${line?.employeeId}-days`)).toHaveText(`${updatedLine?.daysWorked} (edited)`);
    await expect(page.getByTestId("payroll-net-total")).toHaveText(formatMoney(updated.netTotal));
    expect(supa.calls("update_pay_line_days")).toEqual([{ id: first?.id, employee_id: line?.employeeId, body: { daysWorked: 14 } }]);
  });

  test("Save days stays disabled for an empty or negative count", async ({ page, supa }) => {
    supa.rpc("list_pay_runs", "payroll/runs");
    supa.rpc("get_pay_run", "payroll/run");

    await page.goto("/owner/people/payroll");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const [first] = supa.fixture("list_pay_runs", "payroll/runs");

    await page.goto(`/owner/people/payroll/${first?.id}`);

    const [line] = supa.fixture("get_pay_run", "payroll/run").lines;

    await runRowAction(page.getByTestId(`data-table-row-${line?.employeeId}`), "edit-days");
    await page.getByTestId("payroll-days-input").fill("");
    await expect(page.getByTestId("payroll-days-save")).toBeDisabled();
    await page.getByTestId("payroll-days-input").fill("-1");
    await expect(page.getByTestId("payroll-days-save")).toBeDisabled();
    await page.getByTestId("payroll-days-input").fill("0");
    await expect(page.getByTestId("payroll-days-save")).toBeEnabled();
    expect(supa.calls("update_pay_line_days")).toEqual([]);
  });

  test("a finalized run is read-only", async ({ page, supa }) => {
    supa.rpc("list_pay_runs", "payroll/runs");
    supa.rpc("get_pay_run", { fixture: "payroll/run", transform: (body): TPayRunDetail => ({ ...body, status: "finalized", finalizedByName: "Demo Owner" }) });

    await page.goto("/owner/people/payroll");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const [first] = supa.fixture("list_pay_runs", "payroll/runs");

    await page.goto(`/owner/people/payroll/${first?.id}`);

    await expect(page.getByTestId("payroll-status")).toHaveText("Finalized");
    await expect(page.getByTestId("payroll-finalized-note")).toContainText("finalized and read-only (by Demo Owner)");
    await expect(page.getByTestId("payroll-run-recompute")).toBeHidden();
    await expect(page.getByTestId("row-actions-trigger")).toHaveCount(0);
  });
});
