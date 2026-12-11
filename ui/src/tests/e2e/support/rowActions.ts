import type { Locator } from "@playwright/test";

export async function openRowActions(row: Locator) {
  await row.getByTestId("row-actions-trigger").click();
}

export async function runRowAction(row: Locator, action: string) {
  await openRowActions(row);
  await row.getByTestId(`row-actions-item-${action}`).click();
}
