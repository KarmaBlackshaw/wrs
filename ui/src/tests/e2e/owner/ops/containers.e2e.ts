import { expect, test } from "../../support/test.ts";
import { hasQuery } from "../../support/query.ts";

const MOVEMENT_ROW = "row-d6dcc4e0-3dd0-44b3-83b7-9031d853c61e";

test.describe("Owner containers", () => {
  test("holdings list where the containers are", async ({ page, supa }) => {
    supa.rpc("list_holdings", "containers/holdings");

    await page.goto("/owner/containers");

    await expect(page.getByTestId("panel-count")).toHaveText("19 records");
    await expect(page.getByTestId("cell-station-null-round-label")).toHaveText("Station");
    await expect(page.getByTestId("cell-station-null-round-containerType")).toHaveText("Round");
    await expect(page.getByTestId("cell-station-null-round-full")).toHaveText("4");
    await expect(page.getByTestId("cell-station-null-round-empty")).toHaveText("126");
    await expect(page.getByTestId("cell-rider-00000000-0000-4000-8000-000100000003-round-label")).toHaveText("Mario Cruz");
    await expect(page.getByTestId("tab-/owner/containers")).toHaveAttribute("aria-current", "page");
  });

  test("filtering holdings by location asks for that location", async ({ page, supa }) => {
    supa.rpc("list_holdings", "containers/holdings");
    supa.rpc("list_holdings", { fixture: "containers/holdings-rider", when: hasQuery({ locationKind: "rider" }) });

    await page.goto("/owner/containers");
    await expect(page.getByTestId("panel-count")).toHaveText("19 records");
    await page.getByTestId("filter-chip-location").click();
    await page.getByTestId("filter-panel-location").getByTestId("segmented-option-rider").click();

    await expect(page).toHaveURL(/locationKind=rider/);
    await expect(page.getByTestId("panel-count")).toHaveText("2 records");
    await expect(page.getByTestId("cell-rider-00000000-0000-4000-8000-000100000003-round-label")).toHaveText("Mario Cruz");
    await expect(page.getByTestId("cell-station-null-round-label")).toHaveCount(0);
    expect(supa.calls("list_holdings").at(-1)).toEqual({ query: { locationKind: "rider", page: 1, pageSize: 20 } });
  });

  test("no holdings match shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_holdings", { fixture: "containers/holdings", transform: (body) => ({ ...body, total: 0, items: [] }) });

    await page.goto("/owner/containers");

    await expect(page.getByTestId("empty-state-title")).toHaveText("No holdings match these filters");
  });

  test("the movement log lists each movement", async ({ page, supa }) => {
    supa.rpc("list_holdings", "containers/holdings");
    supa.rpc("list_movements", "containers/movements");

    await page.goto("/owner/containers");
    await expect(page.getByTestId("panel-count")).toHaveText("19 records");
    await page.getByTestId("tab-/owner/containers/movements").click();

    await expect(page.getByTestId("panel-count")).toHaveText("1387 records");

    const movement = page.getByTestId(MOVEMENT_ROW);

    await expect(movement).toContainText("To customer");
    await expect(movement).toContainText("Round");
    await expect(movement).toContainText("Station");
    await expect(movement).toContainText("Renato Gonzales");
    await expect(movement.getByTestId("cell-d6dcc4e0-3dd0-44b3-83b7-9031d853c61e-qty")).toHaveText("2");
  });

  test("recording a movement sends it and refreshes the log", async ({ page, supa }) => {
    supa.rpc("list_movements", "containers/movements");
    supa.rpc("create_movement", "containers/create-movement");

    await page.goto("/owner/containers/movements");
    await expect(page.getByTestId("panel-count")).toHaveText("1387 records");
    await page.getByTestId("movements-record").click();

    await expect(page.getByTestId("movement-submit")).toBeDisabled();
    await page.getByTestId("movement-reason").fill("   ");
    await expect(page.getByTestId("movement-submit")).toBeDisabled();
    await page.getByTestId("movement-reason").fill("Cracked handle");
    await page.getByTestId("movement-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Container movement saved");
    await expect(page.getByTestId("movement-reason")).toBeHidden();
    expect(supa.calls("create_movement")).toEqual([{ body: { type: "damaged", containerType: "round", qty: 1, full: false, reason: "Cracked handle" } }]);
    expect(supa.calls("list_movements")).toHaveLength(2);
  });

  test("no movements match shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_movements", { fixture: "containers/movements", transform: (body) => ({ ...body, total: 0, items: [] }) });

    await page.goto("/owner/containers/movements");

    await expect(page.getByTestId("empty-state-title")).toHaveText("No movements match these filters");
  });

  test("count variances show what is off", async ({ page, supa }) => {
    supa.rpc("list_holdings", "containers/holdings");
    supa.rpc("list_counts", "containers/counts");

    await page.goto("/owner/containers");
    await expect(page.getByTestId("panel-count")).toHaveText("19 records");
    await page.getByTestId("tab-/owner/containers/counts").click();

    await expect(page.getByTestId("panel-count")).toHaveText("90 records");
    await expect(page.getByTestId("cell-d9fb8339-31aa-4d60-bf69-cd0abd7341ca-expected")).toHaveText("154");
    await expect(page.getByTestId("cell-d9fb8339-31aa-4d60-bf69-cd0abd7341ca-variance")).toHaveText("Matches");
    await expect(page.getByTestId("cell-d9fb8339-31aa-4d60-bf69-cd0abd7341ca-countedByName")).toHaveText("Ligaya Santos");
    await expect(page.getByTestId("cell-789835aa-47f0-418d-855f-76c719b49621-variance")).toHaveText("-1 off");
  });

  test("filtering counts by date asks for that range", async ({ page, supa }) => {
    supa.rpc("list_counts", "containers/counts");
    supa.rpc("list_counts", { fixture: "containers/counts-from", when: hasQuery({ from: "2026-12-09" }) });

    await page.goto("/owner/containers/counts");
    await expect(page.getByTestId("panel-count")).toHaveText("90 records");
    await page.getByTestId("filter-chip-from").click();
    await page.getByTestId("filter-panel-from").getByTestId("counts-from").fill("2026-12-09");

    await expect(page).toHaveURL(/from=2026-12-09/);
    await expect(page.getByTestId("panel-count")).toHaveText("4 records");
    expect(supa.calls("list_counts").at(-1)).toEqual({ query: { from: "2026-12-09", page: 1, pageSize: 20 } });
  });

  test("no counts match shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_counts", { fixture: "containers/counts", transform: (body) => ({ ...body, total: 0, items: [] }) });

    await page.goto("/owner/containers/counts");

    await expect(page.getByTestId("empty-state-title")).toHaveText("No counts match these filters");
  });
});
