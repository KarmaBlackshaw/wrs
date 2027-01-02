import { randomUUID } from "node:crypto";
import type { TContainerReturnBody } from "@wrs/contract/container";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { insertMovement } from "../container/insertMovement.ts";
import { lockContainerTypes } from "../containerType/lockContainerTypes.ts";
import { recordDeposit } from "../deposit/recordDeposit.ts";
import { lockOpenDrawer } from "../drawer/lockOpenDrawer.ts";
import { prepareReturn } from "./prepareReturn.ts";

export const commitContainerReturn = async (ctx: TCtx, { body }: { body: TContainerReturnBody }) => {
  const drawer = await lockOpenDrawer(ctx);
  const { customerId, quote } = await prepareReturn(ctx, body);
  const source = { refType: "container_return", refId: randomUUID() };
  await lockContainerTypes(ctx.trx, { drawn: [], touched: quote.lines.map(({ containerType }) => containerType) });

  for (const { containerType, qty } of quote.lines) {
    await insertMovement(ctx, { type: "returned", containerType, qty, isFull: false, from: "customer", to: "station", customerId, ...source });
  }

  const refunds = quote.lines.flatMap(({ containerType, qty, refund }) => (refund > 0 ? [{ containerType, qty, amount: refund }] : []));
  await recordDeposit(ctx, { customerId, kind: "refunded", method: "cash", drawerSessionId: drawer.id, lines: refunds, ...source });

  return quote;
};
