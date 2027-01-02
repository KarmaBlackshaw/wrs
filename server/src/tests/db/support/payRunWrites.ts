import type { toPayRunCalls } from "./toPayRunCalls.ts";

export type TPayRunWriteTarget = {
  calls: ReturnType<typeof toPayRunCalls>;
  id: string;
  employeeId: string;
  firstShortageId: string;
  secondShortageId: string;
};

export const PAY_RUN_WRITES = [
  {
    fn: "add_pay_adjustment",
    net: 55_642,
    send: ({ calls, id, employeeId }: TPayRunWriteTarget) => calls.addAdjustment(id, { employeeId, amount: 1300, reason: "Bonus" }),
  },
  {
    fn: "update_pay_line_days",
    net: 34_328,
    send: ({ calls, id, employeeId }: TPayRunWriteTarget) => calls.updateDays({ id, employeeId, body: { daysWorked: 4 } }),
  },
  {
    fn: "exclude_pay_run_shortage",
    net: 57_442,
    send: ({ calls, id, firstShortageId }: TPayRunWriteTarget) => calls.exclude({ id, shortageId: firstShortageId, body: { reason: "Wait" } }),
  },
  {
    fn: "dismiss_pay_run_shortage",
    net: 55_042,
    send: ({ calls, id, secondShortageId }: TPayRunWriteTarget) => calls.dismiss({ id, shortageId: secondShortageId, body: { reason: "Gone" } }),
  },
] as const;
