import type { TPayment } from "@wrs/contract/payment";
import type { TReceivablePaymentCreate } from "@wrs/contract/receivable";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { recordPayment } from "../payment/recordPayment.ts";

export const recordReceivablePayment = async (ctx: TCtx, { body }: { body: TReceivablePaymentCreate }): Promise<TPayment> =>
  recordPayment(ctx, { ...body, source: "owner" });
