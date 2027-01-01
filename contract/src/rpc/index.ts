import type { z } from "zod";
import { attachmentRpc } from "./attachment.ts";
import { containerRpc } from "./container.ts";
import { containerTypeRpc } from "./containerType.ts";
import { customerRpc } from "./customer.ts";
import { employeeRpc } from "./employee.ts";
import { fileRpc } from "./file.ts";
import { identityRpc } from "./identity.ts";
import type { TRpcName } from "./kinds.ts";
import { payPlanRpc } from "./payPlan.ts";
import { pricingRpc } from "./pricing.ts";
import { productRpc } from "./product.ts";
import { receiptRpc } from "./receipt.ts";
import { receiptOptionRpc } from "./receiptOption.ts";
import { roleRpc } from "./role.ts";
import { settingRpc } from "./setting.ts";

export const rpcContract = {
  ...attachmentRpc,
  ...containerRpc,
  ...containerTypeRpc,
  ...customerRpc,
  ...employeeRpc,
  ...fileRpc,
  ...identityRpc,
  ...payPlanRpc,
  ...pricingRpc,
  ...productRpc,
  ...receiptRpc,
  ...receiptOptionRpc,
  ...roleRpc,
  ...settingRpc,
} satisfies Partial<Record<TRpcName, { args: z.ZodType; result: z.ZodType }>>;

export type TPortedRpcName = keyof typeof rpcContract;
export type TRpcInput<N extends TPortedRpcName> = z.input<(typeof rpcContract)[N]["args"]>;
export type TRpcResult<N extends TPortedRpcName> = z.output<(typeof rpcContract)[N]["result"]>;
