import type { TWalkInSaleQuoteBody } from "@wrs/contract/sale";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { prepareSale } from "./prepareSale.ts";

export const quoteWalkInSale = async (ctx: TCtx, { body }: { body: TWalkInSaleQuoteBody }) => {
  const { lines, amount, depositDue, depositLines, violations } = await prepareSale(ctx, body);
  const [violation] = violations;

  return {
    lines: lines.map(({ containerType: _, ...line }) => line),
    amount,
    depositDue,
    depositLines,
    blockReason: violation ? { code: violation.code, message: violation.message } : null,
  };
};
