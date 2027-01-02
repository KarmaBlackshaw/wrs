import type { TWalkInSaleBody, TWalkInSaleQuote } from "@wrs/contract/sale";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { priceFor } from "../pricing/priceFor.ts";

type TLineRow = { productId: string; qty: number; borrowed: number; returned: number; position: number };

type TSaleLine = TWalkInSaleQuote["lines"][number] & { containerType: string | null };

type TReadSaleLinesOptions = { lines: TWalkInSaleBody["lines"]; customerId: string | null };

export const readSaleLines = async ({ trx, now }: Pick<TCtx, "trx" | "now">, { lines, customerId }: TReadSaleLinesOptions): Promise<TSaleLine[]> => {
  const sentLines = sql<TLineRow>`unnest(
    ${lines.map(({ productId }) => productId)}::uuid[],
    ${lines.map(({ qty }) => qty)}::integer[],
    ${lines.map(({ borrowed }) => borrowed)}::integer[],
    ${lines.map(({ returned }) => returned)}::integer[]
  ) with ordinality`.as<"line">(sql`line ("productId", qty, borrowed, returned, position)`);

  const rows = await trx
    .selectFrom(sentLines)
    .leftJoin("products as p", (join) => join.onRef("p.id", "=", "line.productId").on("p.active", "=", true))
    .select((eb) => [
      "p.id as productId",
      "p.name as productName",
      "p.container_type as containerType",
      "line.qty",
      "line.borrowed",
      "line.returned",
      priceFor({ productId: eb.ref("line.productId"), customerId, qty: eb.ref("line.qty"), at: now }).as("unitPrice"),
    ])
    .orderBy("line.position")
    .execute();

  const checkedLines = lines.map(({ productId: sentId }, index) => {
    const row = rows[index];

    if (row?.productId == null || row.productName == null) {
      throw new DomainError({
        statusCode: 422,
        code: "reference.not_found",
        message: "Product not found.",
        details: { field: "productId", productId: sentId },
      });
    }

    const { productId, productName, containerType, qty, borrowed, returned, unitPrice } = row;

    if (containerType === null && borrowed + returned > 0) {
      throw new DomainError({
        statusCode: 422,
        code: "validation",
        message: `${productName} has no container to lend or return.`,
        details: { field: "lines" },
      });
    }

    if (borrowed > qty) {
      throw new DomainError({
        statusCode: 422,
        code: "validation",
        message: `Borrowed ${productName} containers can't exceed the quantity sold.`,
        details: { field: "lines" },
      });
    }

    return { productId, productName, containerType, qty, borrowed, returned, unitPrice };
  });

  return checkedLines.map(({ unitPrice, ...line }) => {
    if (unitPrice === null) {
      throw new DomainError({
        statusCode: 422,
        code: "reference.not_found",
        message: `${line.productName} has no price yet.`,
        details: { field: "productId", productId: line.productId },
      });
    }

    return { ...line, unitPrice, lineTotal: line.qty * unitPrice };
  });
};
