import { selectDrawerSessions } from "../../drawer/selectDrawerSessions.ts";
import { toDrawerSession } from "../../drawer/toDrawerSession.ts";
import { defineReport } from "../defineReport.ts";

export const cashierVariance = defineReport({
  columns: {
    opened: { label: "Opened", format: "datetime" },
    cashier: { label: "Cashier", format: "text" },
    opening: { label: "Opening", format: "money" },
    expected: { label: "Expected", format: "money" },
    counted: { label: "Counted", format: "money" },
    variance: { label: "Variance", format: "money" },
  },
  readRows: async ({ trx }, { startsAt, endsAt }) => {
    const sessions = await selectDrawerSessions(trx)
      .where("s.opened_at", ">=", startsAt)
      .where("s.opened_at", "<", endsAt)
      .orderBy("s.opened_at", "desc")
      .orderBy("s.id", "desc")
      .execute();

    return sessions.map(toDrawerSession).map((session) => ({
      opened: session.openedAt,
      cashier: session.cashierName,
      opening: session.openingCash,
      expected: session.expectedCash,
      counted: session.countedCash,
      variance: session.variance,
    }));
  },
});
