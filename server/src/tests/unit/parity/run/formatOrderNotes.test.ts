import { expect, it } from "vitest";
import { formatOrderNotes } from "../../../parity/run/formatOrderNotes.ts";
import { portedEvidence } from "../report/support/portedEvidence.ts";

const note = "the old SQL gives more than one order here (1 replay)";

it("lists the cases and the races that pass in another order", () => {
  const [run] = portedEvidence.runs;

  if (!run) {
    throw new Error("The evidence has no runs.");
  }

  const text = formatOrderNotes({
    runs: [run, { ...run, orderNotes: [note] }],
    races: [...portedEvidence.races, { name: "two payments", fn: "pay", hasWaited: true, differences: [], notes: [note] }],
  });

  expect(text).toBe(["More than one right order: 2", `  pay, ${run.parityCase.name}: ${note}`, `  pay, race two payments: ${note}`].join("\n"));
});

it("says none when every order was the same", () => {
  expect(formatOrderNotes({ runs: portedEvidence.runs, races: portedEvidence.races })).toBe("More than one right order: none");
});
