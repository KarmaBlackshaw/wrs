import type { Locator } from "@playwright/test";

export async function pressDigits(pad: Locator, digits: string) {
  for (const digit of digits) {
    await pad.getByTestId(`number-pad-key-${digit}`).click();
  }
}
