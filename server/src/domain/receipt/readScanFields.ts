import { receiptScanSchema } from "@wrs/contract/receipt";
import type { FastifyBaseLogger } from "fastify";
import { toManilaIsoDate } from "../../lib/dates/toManilaIsoDate.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { ReceiptReaderError } from "../../lib/errors/receiptReaderError.ts";
import { receiptScanUnavailable } from "../../lib/errors/receiptScanUnavailable.ts";
import type { TReceiptReader } from "./createReceiptReader.ts";
import { normalizeScan } from "./normalizeScan.ts";

type TReadScanFieldsOptions = Parameters<TReceiptReader>[0] & { readReceipt: TReceiptReader; log: Pick<FastifyBaseLogger, "error"> };

const askReader = async ({ readReceipt, log, ...input }: TReadScanFieldsOptions) => {
  try {
    const answer = await readReceipt(input);

    return answer;
  } catch (error) {
    if (!input.signal.aborted) {
      log.error(error instanceof ReceiptReaderError ? error.failure : {}, "The receipt reader failed.");
    }

    return null;
  }
};

export const readScanFields = async (options: TReadScanFieldsOptions) => {
  const answer = await askReader(options);

  if (answer == null) {
    throw receiptScanUnavailable("The scanner didn't respond.");
  }

  const fields = receiptScanSchema.parse(normalizeScan(answer, toManilaIsoDate(new Date())));

  if (Object.values(fields).every((value) => value == null)) {
    throw new DomainError({ statusCode: 422, code: "receipt.unreadable", message: "Couldn't read this receipt." });
  }

  return fields;
};
