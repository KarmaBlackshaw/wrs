import { clearReportData } from "./clearReportData.ts";
import { openReportDesk } from "./openReportDesk.ts";
import { REPORT_EDGES } from "./reportEdges.ts";
import { runRpc } from "./runRpc.ts";

type TReadOptions = { slug: string | null; query?: unknown; now?: string; actorId?: string };

export type TReports = Awaited<ReturnType<typeof openReports>>;

export const openReports = async () => {
  const { db, ids } = await openReportDesk();
  await clearReportData(db);

  const toRead =
    (fn: "get_report" | "report_csv") =>
    ({ slug, query, now = REPORT_EDGES.now, actorId = ids.owner }: TReadOptions) =>
      runRpc({ db, fn, rawArgs: { slug, query }, actorId, now: new Date(now) });

  return { db, ids, read: toRead("get_report"), readCsv: toRead("report_csv") };
};
