import { z } from "zod";
import { pageOf } from "../common.ts";
import { labTestBodySchema, labTestListQuerySchema, labTestSchema } from "../water.ts";
import { queryArgs } from "./args.ts";

export const labTestRpc = {
  list_lab_tests: { args: queryArgs(labTestListQuerySchema), result: pageOf(labTestSchema) },
  create_lab_test: { args: z.strictObject({ body: labTestBodySchema }), result: labTestSchema },
};
