import { expect, test } from "vitest";
import { toDeductionRoom } from "../../../../domain/payRun/toDeductionRoom.ts";

test.each([
  { gross: 20_000, capPct: "1.005", room: 201 },
  { gross: 200_000, capPct: "33.3", room: 66_600 },
  { gross: 10_003, capPct: "29", room: 2900 },
  { gross: 1_000_701, capPct: "12.75", room: 127_589 },
  { gross: 10_000, capPct: "30.00", room: 3000 },
  { gross: 201, capPct: "0.5", room: 1 },
  { gross: 777, capPct: "100", room: 777 },
  { gross: 10_000, capPct: "0", room: 0 },
  { gross: -5, capPct: "30", room: 0 },
  { gross: -100_000, capPct: "30", room: 0 },
  { gross: 6_400_000_000, capPct: "30", room: 1_920_000_000 },
])("$capPct percent of $gross is $room", ({ gross, capPct, room }) => {
  expect(toDeductionRoom({ gross, capPct })).toBe(room);
});
