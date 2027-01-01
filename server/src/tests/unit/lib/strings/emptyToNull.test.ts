import { expect, test } from "vitest";
import { emptyToNull } from "../../../../lib/strings/emptyToNull.ts";

test.each([
  { text: "", stored: null },
  { text: null, stored: null },
  { text: undefined, stored: undefined },
  { text: "0", stored: "0" },
])("turns $text into $stored", ({ text, stored }) => {
  const result = emptyToNull(text);

  expect(result).toBe(stored);
});
