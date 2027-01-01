import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createPrice } from "../domain/product/createPrice.ts";
import { createProduct } from "../domain/product/createProduct.ts";
import { createVariation } from "../domain/product/createVariation.ts";
import { listProductPrices } from "../domain/product/listProductPrices.ts";
import { listProducts } from "../domain/product/listProducts.ts";
import { updateProduct } from "../domain/product/updateProduct.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const productRpc = {
  list_products: defineRpc(rpcContract.list_products, {
    access: { kind: "activeEmployee", reason: "Every role reads the active products; listProducts checks inventory.view for the inactive ones." },
    handle: listProducts,
  }),
  list_product_prices: defineRpc(rpcContract.list_product_prices, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listProductPrices,
  }),
  create_product: defineRpc(rpcContract.create_product, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: createProduct,
  }),
  create_variation: defineRpc(rpcContract.create_variation, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: createVariation,
  }),
  update_product: defineRpc(rpcContract.update_product, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: updateProduct,
  }),
  create_price: defineRpc(rpcContract.create_price, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: createPrice,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
