import type { TErrorEnvelope } from "@wrs/contract/common";
import type { TWalkInSaleQuoteBody } from "@wrs/contract/sale";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { listContainerTypes } from "../containerType/listContainerTypes.ts";
import { creditViolation } from "../customer/creditViolation.ts";
import { lockCustomer } from "../customer/lockCustomer.ts";
import { readCustomer } from "../customer/readCustomer.ts";
import { toDepositLines } from "../deposit/toDepositLines.ts";
import { readSaleLines } from "./readSaleLines.ts";

const toSum = (amounts: readonly number[]) => amounts.reduce((sum, amount) => sum + amount, 0);

export const prepareSale = async (ctx: TCtx, input: TWalkInSaleQuoteBody) => {
  const { customerId = null, paymentType, deposit, depositMethod } = input;
  const productIds = new Set(input.lines.map(({ productId }) => productId));

  if (productIds.size !== input.lines.length) {
    throw new DomainError({
      statusCode: 422,
      code: "validation",
      message: "Each product can appear only once in a sale.",
      details: { field: "lines" },
    });
  }

  const lines = await readSaleLines(ctx, { lines: input.lines, customerId });
  const amount = toSum(lines.map(({ lineTotal }) => lineTotal));
  const violations: TErrorEnvelope[] = [];

  if (customerId === null) {
    if (paymentType === "credit" || deposit || lines.some(({ borrowed, returned }) => borrowed + returned > 0)) {
      throw new DomainError({
        statusCode: 422,
        code: "validation",
        message: "Pick a customer for a credit sale, a deposit or containers.",
        details: { field: "customerId" },
      });
    }

    return { customerId, lines, amount, depositDue: 0, depositLines: [], violations };
  }

  const locked = await lockCustomer(ctx.trx, customerId, () => referenceNotFound({ message: "Customer not found.", field: "customerId" }));
  const customer = await readCustomer(ctx, locked.id);
  const overCredit = paymentType === "credit" ? creditViolation(customer, amount) : undefined;

  if (overCredit) {
    violations.push(overCredit);
  }

  const containerTypes = await listContainerTypes(ctx);
  const borrowedByType = new Map<string, number>();

  for (const { containerType, borrowed, returned } of lines) {
    if (containerType !== null) {
      borrowedByType.set(containerType, (borrowedByType.get(containerType) ?? 0) + borrowed - returned);
    }
  }

  const depositLines = toDepositLines({ customer, containerTypes, borrowedByType });
  const depositDue = toSum(depositLines.map((line) => line.amount));
  const collectedLines = depositMethod && depositLines.length > 0 ? depositLines : (deposit?.lines ?? []);
  const collected = toSum(collectedLines.map((line) => line.amount));

  if (collected < depositDue && lines.some(({ borrowed }) => borrowed > 0)) {
    violations.push({ code: "deposit.required", message: "Collect the container deposit first.", details: { depositDue, collected } });
  }

  return { customerId: locked.id, lines, amount, depositDue, depositLines, violations };
};
