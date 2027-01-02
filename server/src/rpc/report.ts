import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { z } from "zod";
import { getReport, type TReportCall } from "../domain/report/getReport.ts";
import { toReportCsv } from "../domain/report/csv/toReportCsv.ts";
import { parseArgs } from "../lib/validation/parseArgs.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

const reportCallSchema = z.strictObject({
  slug: z.union([z.string(), z.number().transform(String)]).nullable(),
  query: z.unknown().optional(),
});

const toReportCall = (raw: z.output<typeof reportCallSchema>): TReportCall => ({
  slug: raw.slug,
  readQuery: () => parseArgs(rpcContract.get_report.args, raw).query,
});

export const reportRpc = {
  get_report: defineRpc(
    { args: reportCallSchema, result: rpcContract.get_report.result },
    {
      access: { kind: "anyOf", permissions: ["reports.view"] },
      handle: (ctx, args) => getReport(ctx, toReportCall(args)),
    }
  ),
  report_csv: defineRpc(
    { args: reportCallSchema, result: rpcContract.report_csv.result },
    {
      access: { kind: "anyOf", permissions: ["reports.view"] },
      handle: async (ctx, args) => {
        const table = await getReport(ctx, toReportCall(args));

        return toReportCsv(table);
      },
    }
  ),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
