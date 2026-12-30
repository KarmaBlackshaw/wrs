import type { TPriceCreate, TProductCreate, TProductListQuery, TProductUpdate, TProductVariationCreate } from "@wrs/contract/product";

import { callRpc } from "@/lib/api/callRpc";

export function listProducts(query: TProductListQuery, signal?: AbortSignal) {
  return callRpc("list_products", { query }, { signal });
}

export function listProductPrices(productId: string, signal?: AbortSignal) {
  return callRpc("list_product_prices", { product_id: productId }, { signal });
}

export function createProduct(body: TProductCreate) {
  return callRpc("create_product", { body });
}

export function updateProduct({ id, body }: { id: string; body: TProductUpdate }) {
  return callRpc("update_product", { id, body });
}

export function createPrice({ productId, body }: { productId: string; body: TPriceCreate }) {
  return callRpc("create_price", { product_id: productId, body });
}

export function createVariation({ productId, body }: { productId: string; body: TProductVariationCreate }) {
  return callRpc("create_variation", { product_id: productId, body });
}
