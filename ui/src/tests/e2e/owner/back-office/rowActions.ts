import type { Locator } from "@playwright/test";

export async function runRowAction(row: Locator, action: string) {
  const trigger = row.getByTestId("row-actions-trigger");
  const isCollapsed = (await trigger.count()) > 0;

  if (isCollapsed) {
    await trigger.click();
  }

  await row.getByTestId(`row-action-${action}`).click();
}
