import { z } from "zod";
import { absenceCreateSchema, absencePreviewBodySchema, absenceSchema, coverageProposalSchema } from "../employee.ts";

export const absenceRpc = {
  create_absence: { args: z.strictObject({ body: absenceCreateSchema }), result: absenceSchema },
  preview_absence: { args: z.strictObject({ body: absencePreviewBodySchema }), result: coverageProposalSchema },
};
