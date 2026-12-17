import type { TWriteCapture } from "../../support/writes.ts";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";
const SLIM_REFILL = "00000000-0000-4000-8000-000400000002";
const WATER_500 = "00000000-0000-4000-8000-000400000005";
const WATER_350 = "00000000-0000-4000-8000-004700000002";
const VILLARUEL = "00000000-0000-4000-8000-000300000002";

export const WRITES: TWriteCapture[] = [
  {
    fixture: "products/create-price",
    user: "owner",
    fn: "create_price",
    args: { product_id: ROUND_REFILL, body: { amount: 3600, effectiveFrom: "2026-12-19T16:00:00.000Z" } },
  },
  {
    fixture: "products/update",
    user: "owner",
    fn: "update_product",
    args: { id: ROUND_REFILL, body: { name: "Round Container Refill 2", kind: "refill", containerType: "round", active: true } },
  },
  {
    fixture: "products/update-variation-duplicate-label",
    user: "owner",
    fn: "update_product",
    args: { id: WATER_350, body: { variationLabel: "1L", kind: "bottled", containerType: null, active: true } },
  },
  {
    fixture: "products/create-variation",
    user: "owner",
    fn: "create_variation",
    args: { product_id: WATER_500, body: { label: "2L", price: 2000 } },
  },
  {
    fixture: "products/create-variation-duplicate",
    user: "owner",
    fn: "create_variation",
    args: { product_id: WATER_500, body: { label: "1L", price: 2500 } },
  },
  {
    fixture: "pricing/set-tier",
    user: "owner",
    fn: "set_price_tier",
    args: { product_id: ROUND_REFILL, body: { customerType: "wholesale", minQty: 5, amount: 2800 } },
  },
  {
    fixture: "pricing/remove-tier",
    user: "owner",
    fn: "remove_price_tier",
    args: { product_id: ROUND_REFILL, body: { customerType: "wholesale", minQty: 1 } },
  },
  {
    fixture: "pricing/remove-tier-not-found",
    user: "owner",
    fn: "remove_price_tier",
    args: { product_id: ROUND_REFILL, body: { customerType: "wholesale", minQty: 7 } },
  },
  {
    fixture: "customers/set-type-wholesale",
    user: "owner",
    fn: "set_customer_type",
    args: { customer_id: VILLARUEL, body: { customerType: "wholesale" } },
  },
  {
    fixture: "customers/set-price-add",
    user: "owner",
    fn: "set_customer_price",
    args: { customer_id: VILLARUEL, body: { productId: ROUND_REFILL, amount: 3300 } },
  },
  {
    fixture: "customers/set-price-change",
    user: "owner",
    fn: "set_customer_price",
    args: { customer_id: VILLARUEL, body: { productId: SLIM_REFILL, amount: 2700 } },
  },
  {
    fixture: "customers/remove-price",
    user: "owner",
    fn: "remove_customer_price",
    args: { customer_id: VILLARUEL, body: { productId: SLIM_REFILL } },
  },
  {
    fixture: "customers/remove-price-not-found",
    user: "owner",
    fn: "remove_customer_price",
    args: { customer_id: VILLARUEL, body: { productId: ROUND_REFILL } },
  },
];
