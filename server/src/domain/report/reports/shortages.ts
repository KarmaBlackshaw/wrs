import { SHORTAGE_SOURCE_LABEL } from "@wrs/contract/labels/shortage";
import { toManilaIsoDate } from "../../../lib/dates/toManilaIsoDate.ts";
import { toFullName } from "../../../lib/strings/toFullName.ts";
import { toLabel } from "../../../lib/strings/toLabel.ts";
import { defineReport } from "../defineReport.ts";

type TShortageMarks = { deductedRunId: string | null; dismissedAt: Date | null; excludedRunId: string | null };

const toStatusText = ({ deductedRunId, dismissedAt, excludedRunId }: TShortageMarks) => {
  if (deductedRunId != null) {
    return "Deducted";
  }

  if (dismissedAt != null) {
    return "Dismissed";
  }

  return excludedRunId != null ? "Excluded" : "Pending";
};

export const shortages = defineReport({
  columns: {
    date: { label: "Date", format: "date" },
    employee: { label: "Employee", format: "text" },
    source: { label: "Source", format: "text" },
    cash: { label: "Cash", format: "money" },
    containers: { label: "Containers", format: "number" },
    status: { label: "Status", format: "text" },
  },
  readRows: async ({ trx }, { startsAt, endsAt }) => {
    const records = await trx
      .selectFrom("shortages as s")
      .innerJoin("employees as e", "e.id", "s.employee_id")
      .select([
        "s.created_at as createdAt",
        "e.first_name as firstName",
        "e.last_name as lastName",
        "s.source",
        "s.cash",
        "s.containers",
        "s.deducted_run_id as deductedRunId",
        "s.dismissed_at as dismissedAt",
        "s.excluded_run_id as excludedRunId",
      ])
      .where("s.created_at", ">=", startsAt)
      .where("s.created_at", "<", endsAt)
      .orderBy("s.created_at", "desc")
      .orderBy("s.id", "desc")
      .execute();

    return records.map((record) => ({
      date: toManilaIsoDate(record.createdAt),
      employee: toFullName(record),
      source: toLabel(SHORTAGE_SOURCE_LABEL, record.source),
      cash: record.cash,
      containers: record.containers,
      status: toStatusText(record),
    }));
  },
});
