import type { TPayPlan } from "@wrs/contract/employee";
import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectPayPlans } from "./selectPayPlans.ts";

type TPayPlanRow = Awaited<ReturnType<ReturnType<typeof selectPayPlans>["executeTakeFirstOrThrow"]>>;

export const toPayPlan = ({ firstName, lastName, createdAt, updatedAt, ...plan }: TPayPlanRow): TPayPlan => ({
  ...plan,
  employeeName: toFullName({ firstName, lastName }),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
