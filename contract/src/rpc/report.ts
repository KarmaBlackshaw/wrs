import { z } from "zod";
import { reportQuerySchema, reportTableSchema } from "../report.ts";

const rangeTextSchema = z
  .string()
  .nullish()
  .transform((text) => text || undefined);

const reportArgsSchema = z.strictObject({
  slug: z.string().nullable(),
  query: z
    .object({ from: rangeTextSchema, to: rangeTextSchema })
    .nullish()
    .transform((query) => query ?? {})
    .pipe(reportQuerySchema),
});

export const reportRpc = {
  get_report: { args: reportArgsSchema, result: reportTableSchema },
  report_csv: { args: reportArgsSchema, result: z.string() },
};
