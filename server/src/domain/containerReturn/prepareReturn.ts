import type { TContainerReturnBody, TContainerReturnQuote } from "@wrs/contract/container";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { containerHoldings } from "../container/containerHoldings.ts";
import { listContainerTypes } from "../containerType/listContainerTypes.ts";
import { lockCustomer } from "../customer/lockCustomer.ts";

export const prepareReturn = async (ctx: TCtx, body: TContainerReturnBody): Promise<{ customerId: string; quote: TContainerReturnQuote }> => {
  const { trx } = ctx;
  const codes = new Set(body.lines.map(({ containerType }) => containerType));

  if (codes.size !== body.lines.length) {
    throw new DomainError({
      statusCode: 422,
      code: "validation",
      message: "Each container type can appear only once.",
      details: { field: "lines" },
    });
  }

  const customer = await lockCustomer(trx, body.customerId, () => referenceNotFound({ message: "Customer not found.", field: "customerId" }));

  const holdings = await trx
    .selectFrom(containerHoldings().as("h"))
    .select(["h.containerType", "h.full", "h.empty"])
    .where("h.locationKind", "=", "customer")
    .where("h.locationId", "=", customer.id)
    .execute();

  const files = await trx
    .selectFrom("deposit_entries as d")
    .select(({ ref }) => [
      "d.container_type as containerType",
      sql<number>`sum(case ${ref("d.kind")} when 'collected' then ${ref("d.amount")} when 'waived' then 0 else -${ref("d.amount")} end)`.as("amount"),
    ])
    .where("d.customer_id", "=", customer.id)
    .groupBy("d.container_type")
    .execute();

  const containerTypes = await listContainerTypes(ctx);

  const heldByType = new Map(holdings.map(({ containerType, full, empty }) => [containerType, full + empty]));
  const fileByType = new Map(files.map(({ containerType, amount }) => [containerType, Math.max(0, amount)]));
  const depositByType = new Map(containerTypes.map(({ code, depositAmount }) => [code, depositAmount]));

  const lines = body.lines.map(({ containerType, qty }) => {
    const held = heldByType.get(containerType) ?? 0;

    if (qty > held) {
      throw new DomainError({
        statusCode: 422,
        code: "validation",
        message: `Customer holds only ${held} ${containerType} container(s).`,
        details: { field: "lines", containerType, held },
      });
    }

    const refund = customer.depositWaived ? 0 : Math.min(qty * (depositByType.get(containerType) ?? 0), fileByType.get(containerType) ?? 0);

    return { containerType, qty, refund };
  });

  return {
    customerId: customer.id,
    quote: {
      lines,
      refund: lines.reduce((sum, { refund }) => sum + refund, 0),
      depositOnFile: lines.reduce((sum, { containerType }) => sum + (fileByType.get(containerType) ?? 0), 0),
      isWaived: customer.depositWaived,
    },
  };
};
