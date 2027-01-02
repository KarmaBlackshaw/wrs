import type { TCtx } from "../../lib/context/makeCtx.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { readPayRunDetail } from "./readPayRunDetail.ts";

export const getPayRun = async ({ trx }: TCtx, { id }: { id: string | null }) => {
  if (id == null) {
    throw invalidField("id");
  }

  return readPayRunDetail(trx, id);
};
