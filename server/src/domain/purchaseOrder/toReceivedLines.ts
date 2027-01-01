import { idSchema } from "@wrs/contract/common";
import { purchaseReceiptLineInputSchema } from "@wrs/contract/purchaseOrder";
import { z } from "zod";
import { DomainError } from "../../lib/errors/domainError.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { invalidLine } from "../../lib/errors/invalidLine.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import type { readReceivableLines } from "./readReceivableLines.ts";

export type TReceivableLine = Awaited<ReturnType<typeof readReceivableLines>>[number];

const lineShapeSchema = purchaseReceiptLineInputSchema.extend({ lineId: z.unknown().optional() });

export const toReceivedLines = ({ rawLines, orderLines }: { rawLines: readonly unknown[]; orderLines: TReceivableLine[] }) => {
  const seenIds = new Set<string>();

  return rawLines.map((rawLine, index) => {
    const shape = lineShapeSchema.safeParse(rawLine);

    if (!shape.success) {
      throw invalidLine({ index });
    }

    const parsedId = idSchema.safeParse(shape.data.lineId);

    if (!parsedId.success) {
      throw invalidField("lines");
    }

    const lineId = parsedId.data.toLowerCase();

    if (seenIds.has(lineId)) {
      throw invalidLine({ index });
    }

    seenIds.add(lineId);

    const line = orderLines.find((orderLine) => orderLine.id === lineId);

    if (!line) {
      throw referenceNotFound({ message: "Purchase order line not found.", field: "lines", index });
    }

    const { qty, unitCost } = shape.data;

    if (qty > line.remainingQty) {
      throw new DomainError({
        statusCode: 422,
        code: "purchase_order.over_receipt",
        message: `Only ${line.remainingQty} left to receive on this line.`,
        details: { field: "lines", index, remaining: line.remainingQty },
      });
    }

    if (line.containerType !== null && !Number.isInteger(qty)) {
      throw invalidLine({ index, message: "Containers are received in whole units." });
    }

    return { line, qty, unitCost: unitCost ?? line.unitCost };
  });
};
