import { randomUUID } from "node:crypto";
import type { TWalkInSaleBody } from "@wrs/contract/sale";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { drawFull } from "../container/drawFull.ts";
import { insertMovement } from "../container/insertMovement.ts";
import { lockContainerTypes } from "../containerType/lockContainerTypes.ts";
import { recordDeposit } from "../deposit/recordDeposit.ts";
import { lockOpenDrawer } from "../drawer/lockOpenDrawer.ts";
import { deductUsage } from "../stock/deductUsage.ts";
import { prepareSale } from "./prepareSale.ts";
import { readWalkInSale } from "./readWalkInSale.ts";

export const createWalkInSale = async (ctx: TCtx, { body }: { body: TWalkInSaleBody }) => {
  const { trx, now } = ctx;
  const drawer = await lockOpenDrawer(ctx);
  const { customerId, lines, amount, violations } = await prepareSale(ctx, body);
  const [violation] = violations;

  if (violation) {
    throw new DomainError({ statusCode: 422, ...violation });
  }

  const saleId = randomUUID();

  await trx
    .insertInto("walk_in_sales")
    .values({ id: saleId, created_at: now, drawer_session_id: drawer.id, customer_id: customerId, amount, payment_type: body.paymentType })
    .execute();

  await trx
    .insertInto("walk_in_sale_lines")
    .values(
      lines.map(({ productId, qty, unitPrice, borrowed, returned }) => ({
        sale_id: saleId,
        product_id: productId,
        qty,
        unit_price: unitPrice,
        borrowed,
        returned,
      }))
    )
    .execute();

  const drawn = lines.flatMap(({ containerType, borrowed }) => (borrowed > 0 ? (containerType ?? []) : []));
  const returnedTypes = lines.flatMap(({ containerType, returned }) => (returned > 0 ? (containerType ?? []) : []));
  const depositTypes = body.deposit?.lines.map(({ containerType }) => containerType) ?? [];
  await lockContainerTypes(trx, { drawn, touched: [...returnedTypes, ...depositTypes] });

  const source = { refType: "walk_in_sale", refId: saleId };

  const sortedLines = lines
    .map((line) => ({ ...line, sortCode: line.containerType ?? "" }))
    .toSorted((a, b) => (a.sortCode < b.sortCode ? -1 : Number(b.sortCode < a.sortCode)));

  for (const { productId, containerType, qty, borrowed, returned } of sortedLines) {
    if (customerId !== null && containerType !== null && returned > 0) {
      await insertMovement(ctx, { type: "returned", containerType, qty: returned, isFull: false, from: "customer", to: "station", customerId, ...source });
    }

    if (customerId !== null && containerType !== null && borrowed > 0) {
      await drawFull(ctx, { type: "to_customer", containerType, qty: borrowed, to: "customer", customerId, ...source });
    }

    await deductUsage(ctx, { productId, qty, ...source });
  }

  if (customerId !== null && body.deposit) {
    const { method, lines: depositLines } = body.deposit;
    await recordDeposit(ctx, { customerId, kind: "collected", method, drawerSessionId: drawer.id, lines: depositLines, ...source });
  }

  return readWalkInSale(trx, saleId);
};
