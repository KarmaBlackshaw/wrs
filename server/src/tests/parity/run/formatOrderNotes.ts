import { formatSection } from "../report/formatSection.ts";
import type { TRaceResult } from "../types.ts";
import type { TNotedRun } from "./types.ts";

export const formatOrderNotes = ({ runs, races }: { runs: readonly TNotedRun[]; races: readonly TRaceResult[] }): string =>
  formatSection({
    title: "More than one right order",
    lines: [
      ...runs.flatMap(({ parityCase, orderNotes = [] }) => orderNotes.map((note) => `  ${parityCase.fn}, ${parityCase.name}: ${note}`)),
      ...races.flatMap(({ fn, name, notes }) => notes.map((note) => `  ${fn}, race ${name}: ${note}`)),
    ],
  });
