import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { getCustomerPricing } from "../domain/pricing/getCustomerPricing.ts";
import { listPriceTiers } from "../domain/pricing/listPriceTiers.ts";
import { removeCustomerPrice } from "../domain/pricing/removeCustomerPrice.ts";
import { removePriceTier } from "../domain/pricing/removePriceTier.ts";
import { setCustomerPrice } from "../domain/pricing/setCustomerPrice.ts";
import { setCustomerType } from "../domain/pricing/setCustomerType.ts";
import { setPriceTier } from "../domain/pricing/setPriceTier.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const pricingRpc = {
  list_price_tiers: defineRpc(rpcContract.list_price_tiers, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listPriceTiers,
  }),
  set_price_tier: defineRpc(rpcContract.set_price_tier, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: setPriceTier,
  }),
  remove_price_tier: defineRpc(rpcContract.remove_price_tier, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: removePriceTier,
  }),
  get_customer_pricing: defineRpc(rpcContract.get_customer_pricing, {
    access: { kind: "anyOf", permissions: ["sales.customers_view"] },
    handle: getCustomerPricing,
  }),
  set_customer_price: defineRpc(rpcContract.set_customer_price, {
    access: { kind: "anyOf", permissions: ["sales.customers_manage"] },
    handle: setCustomerPrice,
  }),
  remove_customer_price: defineRpc(rpcContract.remove_customer_price, {
    access: { kind: "anyOf", permissions: ["sales.customers_manage"] },
    handle: removeCustomerPrice,
  }),
  set_customer_type: defineRpc(rpcContract.set_customer_type, {
    access: { kind: "anyOf", permissions: ["sales.customers_manage"] },
    handle: setCustomerType,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
