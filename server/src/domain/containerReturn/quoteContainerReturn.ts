import type { TContainerReturnBody } from "@wrs/contract/container";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { prepareReturn } from "./prepareReturn.ts";

export const quoteContainerReturn = async (ctx: TCtx, { body }: { body: TContainerReturnBody }) => {
  const { quote } = await prepareReturn(ctx, body);

  return quote;
};
