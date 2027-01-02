import type { TPayRun } from "@wrs/contract/payroll";

export type TPayPeriod = Pick<TPayRun, "periodStart" | "periodEnd">;
