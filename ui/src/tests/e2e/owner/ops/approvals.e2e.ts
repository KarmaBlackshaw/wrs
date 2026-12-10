import { expect, test, type TSupabaseMock } from "../../support/test.ts";
import { hasQuery } from "../../support/query.ts";

const CUSTOMER_ROW = "customer:cea12c0f-527e-4e97-8c48-68b26ada25bc";
const VOID_ROW = "void:7b8d83a4-dbb9-4703-983c-c5eb8e5ade0e";
const LOAN_ROW = "loan:f3db37e0-b2e5-4d70-92d0-fede4a7de301";
const WAIVER_ROW = "waiver:00000000-0000-4000-8000-003200000002";
const CONFLICT_ROW = "sync_conflict:2651d34c-9acc-40a2-9eaa-3c316fa02556";

function mockApprovals(supa: TSupabaseMock) {
  supa.rpc("list_approvals", { fixture: "approvals/pending", when: hasQuery({ status: "pending" }) });
  supa.rpc("list_approvals", { fixture: "approvals/handled", when: hasQuery({ status: "handled" }) });
}

function mockPendingWithout(supa: TSupabaseMock, rowId: string) {
  supa.rpc("list_approvals", {
    fixture: "approvals/pending",
    when: hasQuery({ status: "pending" }),
    transform: (body) => ({ ...body, total: body.total - 1, items: body.items.filter(({ id }) => id !== rowId) }),
  });
}

test.describe("Owner approvals", () => {
  test("the pending tab lists every kind of request with its details", async ({ page, supa }) => {
    mockApprovals(supa);

    await page.goto("/owner/approvals");

    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    await expect(page.getByTestId(`cell-${LOAN_ROW}-request`)).toHaveText("Advance · Mario Cruz");
    await expect(page.getByTestId(`cell-${LOAN_ROW}-details`)).toContainText("Principal: ₱1,500.00");
    await expect(page.getByTestId(`cell-${CUSTOMER_ROW}-request`)).toHaveText("New customer · Estrella Manalo");
    await expect(page.getByTestId(`cell-${CUSTOMER_ROW}-requestedByName`)).toHaveText("Ligaya Santos");
    await expect(page.getByTestId(`cell-${CUSTOMER_ROW}-details`)).toContainText("22 Sampaguita St., Brgy. San Juan, Taytay, Rizal");
    await expect(page.getByTestId(`cell-${VOID_ROW}-request`)).toHaveText("Void walk-in sale · ₱600.00");
    await expect(page.getByTestId(`cell-${VOID_ROW}-details`)).toContainText("Reason: Entered twice by mistake");
    await expect(page.getByTestId(`cell-${WAIVER_ROW}-request`)).toHaveText("Deposit waiver · Mang Tomas Villaruel");
    await expect(page.getByTestId(`cell-${CONFLICT_ROW}-request`)).toHaveText("Delivery · Mario Cruz");
    await expect(page.getByTestId(`cell-${CONFLICT_ROW}-details`)).toContainText("Credit not enabled");
    await expect(page.getByTestId("tab-/owner/approvals")).toHaveAttribute("aria-current", "page");
  });

  test("the handled tab shows who decided and why", async ({ page, supa }) => {
    mockApprovals(supa);

    await page.goto("/owner/approvals");
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    await page.getByTestId("tab-/owner/approvals/handled").click();

    await expect(page).toHaveURL(/\/owner\/approvals\/handled$/);
    await expect(page.getByTestId("panel-count")).toHaveText("7 records");

    const rejectedVoid = page.getByTestId("row-void:aeaef6b4-32cf-4b79-bddc-cfe4876672a6");

    await expect(rejectedVoid.getByTestId("cell-void:aeaef6b4-32cf-4b79-bddc-cfe4876672a6-decision")).toHaveText("Rejected");
    await expect(rejectedVoid.getByTestId("cell-void:aeaef6b4-32cf-4b79-bddc-cfe4876672a6-decidedByName")).toHaveText("Demo Owner");
    await expect(rejectedVoid.getByTestId("cell-void:aeaef6b4-32cf-4b79-bddc-cfe4876672a6-decisionReason")).toHaveText("The sale went through, keep it");
    await expect(page.getByTestId("cell-loan:34a5aebe-419d-4508-bc76-cd6664458d5d-decision")).toHaveText("Approved");
    await expect(page.getByTestId("cell-sync_conflict:9e3143c9-57fb-4f8c-a208-7792911dafd9-decision")).toHaveText("Accepted");
    await expect(page.getByTestId("row-actions-trigger")).toHaveCount(0);
  });

  test("approving a new customer calls approve_customer and refreshes the list", async ({ page, supa }) => {
    mockApprovals(supa);
    supa.rpc("approve_customer", "approvals/approve-customer");

    await page.goto("/owner/approvals");
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    await page.getByTestId(`row-${CUSTOMER_ROW}`).getByTestId("row-actions-trigger").click();
    await page.getByTestId(`row-${CUSTOMER_ROW}`).getByTestId("row-action-approve").click();
    mockPendingWithout(supa, "cea12c0f-527e-4e97-8c48-68b26ada25bc");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Approved");
    await expect(page.getByTestId("panel-count")).toHaveText("5 records");
    await expect(page.getByTestId(`row-${CUSTOMER_ROW}`)).toHaveCount(0);
    expect(supa.calls("approve_customer")).toEqual([{ id: "cea12c0f-527e-4e97-8c48-68b26ada25bc" }]);
  });

  test("rejecting a void needs a reason and sends it", async ({ page, supa }) => {
    mockApprovals(supa);
    supa.rpc("reject_void", "approvals/reject-void");

    await page.goto("/owner/approvals");
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    await page.getByTestId(`row-${VOID_ROW}`).getByTestId("row-actions-trigger").click();
    await page.getByTestId(`row-${VOID_ROW}`).getByTestId("row-action-reject").click();

    await expect(page.getByTestId("reason-sheet-submit")).toBeDisabled();
    await page.getByTestId("reason-sheet-reason").fill("   ");
    await expect(page.getByTestId("reason-sheet-submit")).toBeDisabled();
    await page.getByTestId("reason-sheet-reason").fill("Sale was correct");
    mockPendingWithout(supa, "7b8d83a4-dbb9-4703-983c-c5eb8e5ade0e");
    await page.getByTestId("reason-sheet-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Rejected");
    await expect(page.getByTestId("panel-count")).toHaveText("5 records");
    await expect(page.getByTestId(`row-${VOID_ROW}`)).toHaveCount(0);
    expect(supa.calls("reject_void")).toEqual([{ id: "7b8d83a4-dbb9-4703-983c-c5eb8e5ade0e", body: { reason: "Sale was correct" } }]);
  });

  test("a request someone else already decided shows Already handled and refreshes", async ({ page, supa, qaGuard }) => {
    mockApprovals(supa);
    supa.rpc("approve_void", "approvals/approve-void-not-pending");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/approve_void/ });

    await page.goto("/owner/approvals");
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    await page.getByTestId(`row-${VOID_ROW}`).getByTestId("row-actions-trigger").click();
    await page.getByTestId(`row-${VOID_ROW}`).getByTestId("row-action-approve").click();
    mockPendingWithout(supa, "7b8d83a4-dbb9-4703-983c-c5eb8e5ade0e");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Already handled");
    await expect(page.getByTestId("panel-count")).toHaveText("5 records");
    expect(supa.calls("approve_void")).toEqual([{ id: "7b8d83a4-dbb9-4703-983c-c5eb8e5ade0e" }]);
  });

  test("cancelling the confirmation sends nothing", async ({ page, supa }) => {
    mockApprovals(supa);

    await page.goto("/owner/approvals");
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");
    await page.getByTestId(`row-${CUSTOMER_ROW}`).getByTestId("row-actions-trigger").click();
    await page.getByTestId(`row-${CUSTOMER_ROW}`).getByTestId("row-action-approve").click();
    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId(`row-${CUSTOMER_ROW}`)).toBeVisible();
    expect(supa.calls("approve_customer")).toEqual([]);
  });

  test("empty pending and handled tabs say so", async ({ page, supa }) => {
    supa.rpc("list_approvals", {
      fixture: "approvals/pending",
      when: hasQuery({ status: "pending" }),
      transform: (body) => ({ ...body, total: 0, items: [] }),
    });

    supa.rpc("list_approvals", {
      fixture: "approvals/handled",
      when: hasQuery({ status: "handled" }),
      transform: (body) => ({ ...body, total: 0, items: [] }),
    });

    await page.goto("/owner/approvals");

    await expect(page.getByTestId("empty-state-title")).toHaveText("No pending approvals");
    await page.getByTestId("tab-/owner/approvals/handled").click();
    await expect(page.getByTestId("empty-state-title")).toHaveText("Nothing handled yet");
  });
});
