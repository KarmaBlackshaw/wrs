import { lookupIdSchema } from "@wrs/contract/rpc/args";
import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { z } from "zod";
import { authorizeReceiptScan } from "../domain/receipt/authorizeReceiptScan.ts";
import { createReceipt } from "../domain/receipt/createReceipt.ts";
import { deleteReceipt } from "../domain/receipt/deleteReceipt.ts";
import { getReceiptReport } from "../domain/receipt/getReceiptReport.ts";
import { listReceipts } from "../domain/receipt/listReceipts.ts";
import { readReceipt } from "../domain/receipt/readReceipt.ts";
import { updateReceipt } from "../domain/receipt/updateReceipt.ts";
import { toBodyReader } from "../lib/validation/toBodyReader.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

const createArgs = z.strictObject({ body: z.unknown().optional() });
const updateArgs = createArgs.extend({ id: lookupIdSchema });

export const receiptRpc = {
  list_receipts: defineRpc(rpcContract.list_receipts, {
    access: { kind: "anyOf", permissions: ["receipts.view"] },
    handle: listReceipts,
  }),
  get_receipt: defineRpc(rpcContract.get_receipt, {
    access: { kind: "anyOf", permissions: ["receipts.view"] },
    handle: ({ trx }, { id }) => readReceipt(trx, id),
  }),
  create_receipt: defineRpc(
    { args: createArgs, result: rpcContract.create_receipt.result },
    {
      access: { kind: "anyOf", permissions: ["receipts.manage"] },
      handle: (ctx, raw) => createReceipt(ctx, { readBody: toBodyReader(raw) }),
    }
  ),
  update_receipt: defineRpc(
    { args: updateArgs, result: rpcContract.update_receipt.result },
    {
      access: { kind: "anyOf", permissions: ["receipts.manage"] },
      handle: (ctx, raw) => updateReceipt(ctx, { id: raw.id, readBody: toBodyReader(raw) }),
    }
  ),
  delete_receipt: defineRpc(rpcContract.delete_receipt, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: deleteReceipt,
  }),
  authorize_receipt_scan: defineRpc(rpcContract.authorize_receipt_scan, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: authorizeReceiptScan,
  }),
  get_receipt_report: defineRpc(rpcContract.get_receipt_report, {
    access: { kind: "anyOf", permissions: ["receipts.view"] },
    handle: getReceiptReport,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
