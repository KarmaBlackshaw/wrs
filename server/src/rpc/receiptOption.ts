import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { z } from "zod";
import { createReceiptBusiness } from "../domain/receiptOption/createReceiptBusiness.ts";
import { createReceiptCategory } from "../domain/receiptOption/createReceiptCategory.ts";
import { createReceiptTag } from "../domain/receiptOption/createReceiptTag.ts";
import { deleteReceiptBusiness } from "../domain/receiptOption/deleteReceiptBusiness.ts";
import { deleteReceiptCategory } from "../domain/receiptOption/deleteReceiptCategory.ts";
import { deleteReceiptTag } from "../domain/receiptOption/deleteReceiptTag.ts";
import { listReceiptOptions } from "../domain/receiptOption/listReceiptOptions.ts";
import { updateReceiptBusiness } from "../domain/receiptOption/updateReceiptBusiness.ts";
import { updateReceiptCategory } from "../domain/receiptOption/updateReceiptCategory.ts";
import { updateReceiptTag } from "../domain/receiptOption/updateReceiptTag.ts";
import { parseArgs } from "../lib/validation/parseArgs.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

const parentFirstArgs = z.looseObject({ body: rpcContract.create_receipt_category.args.shape.body.pick({ parentId: true }).loose() });

export const receiptOptionRpc = {
  list_receipt_options: defineRpc(rpcContract.list_receipt_options, {
    access: { kind: "anyOf", permissions: ["receipts.view"] },
    handle: listReceiptOptions,
  }),
  create_receipt_business: defineRpc(rpcContract.create_receipt_business, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: createReceiptBusiness,
  }),
  update_receipt_business: defineRpc(rpcContract.update_receipt_business, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: updateReceiptBusiness,
  }),
  delete_receipt_business: defineRpc(rpcContract.delete_receipt_business, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: deleteReceiptBusiness,
  }),
  create_receipt_category: defineRpc(
    { args: parentFirstArgs, result: rpcContract.create_receipt_category.result },
    {
      access: { kind: "anyOf", permissions: ["receipts.manage"] },
      handle: (ctx, raw) =>
        createReceiptCategory(ctx, { parentId: raw.body.parentId, readBody: () => parseArgs(rpcContract.create_receipt_category.args, raw).body }),
    }
  ),
  update_receipt_category: defineRpc(rpcContract.update_receipt_category, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: updateReceiptCategory,
  }),
  delete_receipt_category: defineRpc(rpcContract.delete_receipt_category, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: deleteReceiptCategory,
  }),
  create_receipt_tag: defineRpc(rpcContract.create_receipt_tag, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: createReceiptTag,
  }),
  update_receipt_tag: defineRpc(rpcContract.update_receipt_tag, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: updateReceiptTag,
  }),
  delete_receipt_tag: defineRpc(rpcContract.delete_receipt_tag, {
    access: { kind: "anyOf", permissions: ["receipts.manage"] },
    handle: deleteReceiptTag,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
