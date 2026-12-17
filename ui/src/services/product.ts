import type { TPriceCreate, TProductCreate, TProductListQuery, TProductUpdate, TProductVariationCreate } from "@wrs/contract/product";

import { supabase, unwrap } from "@/lib/supabase";

export function listProducts(query: TProductListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_products", { query }), signal);
}

export function listProductPrices(productId: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_product_prices", { product_id: productId }), signal);
}

export function createProduct(body: TProductCreate) {
  return unwrap(supabase.rpc("create_product", { body }));
}

export function updateProduct({ id, body }: { id: string; body: TProductUpdate }) {
  return unwrap(supabase.rpc("update_product", { id, body }));
}

export function createPrice({ productId, body }: { productId: string; body: TPriceCreate }) {
  return unwrap(supabase.rpc("create_price", { product_id: productId, body }));
}

export function createVariation({ productId, body }: { productId: string; body: TProductVariationCreate }) {
  return unwrap(supabase.rpc("create_variation", { product_id: productId, body }));
}
