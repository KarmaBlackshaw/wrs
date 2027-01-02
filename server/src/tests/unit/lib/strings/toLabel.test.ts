import { expect, test } from "vitest";
import { toLabel } from "../../../../lib/strings/toLabel.ts";

test.each([
  { value: "round", text: "Round" },
  { value: "jug", text: "jug" },
  { value: "Round", text: "Round" },
  { value: "", text: "" },
])("reads $value as $text", ({ value, text }) => {
  expect(toLabel({ round: "Round" }, value)).toBe(text);
});
