import type { TWriteCapture } from "../../support/writes.ts";

const AQUAPACK = "00000000-0000-4000-8000-003600000001";

const FILTERWORKS = "00000000-0000-4000-8000-003600000002";

const ORDERED_PO = "00000000-0000-4000-8000-003700000001";

const DRAFT_PO = "00000000-0000-4000-8000-003700000002";

const CANCELLED_PO = "00000000-0000-4000-8000-003700000003";

const CAP_LINE = "00000000-0000-4000-8000-003800000001";

const SEAL_LINE = "00000000-0000-4000-8000-003800000002";

const CONTAINER_LINE = "00000000-0000-4000-8000-003800000003";

const SEDIMENT_LINE = "00000000-0000-4000-8000-003800000004";

const CAP = "00000000-0000-4000-8000-000500000001";

const SEDIMENT = "00000000-0000-4000-8000-000500000003";

const CARBON = "00000000-0000-4000-8000-000500000004";

const ROUND_CONTAINER = "00000000-0000-4000-8000-000400000003";

export const WRITES: TWriteCapture[] = [
  {
    fixture: "suppliers/create-owner",
    user: "owner",
    fn: "create_supplier",
    args: {
      body: { name: "[TEST] e2e supplier", contactName: "Ana Reyes", phone: "09175550199", email: "ana@e2e-supplier.example", terms: "Net 30", active: true },
    },
  },
  {
    fixture: "suppliers/create-duplicate-owner",
    user: "owner",
    fn: "create_supplier",
    args: { body: { name: "AquaPack Trading", contactName: null, phone: null, email: null, terms: null, active: true } },
  },
  {
    fixture: "suppliers/update-owner",
    user: "owner",
    fn: "update_supplier",
    args: {
      id: AQUAPACK,
      body: { name: "AquaPack Trading", contactName: "Rhea Mendoza", phone: "09175550101", email: "sales@aquapack.example", terms: "Net 45", active: true },
    },
  },
  {
    fixture: "purchase-orders/create-owner",
    user: "owner",
    fn: "create_purchase_order",
    args: {
      body: {
        supplierId: AQUAPACK,
        expectedOn: "2026-12-20",
        notes: "[TEST] e2e restock",
        lines: [
          { consumableId: CAP, qty: 10, unitCost: 300 },
          { productId: ROUND_CONTAINER, qty: 5, unitCost: 18000 },
        ],
      },
    },
  },
  {
    fixture: "purchase-orders/create-qty-too-small-owner",
    user: "owner",
    fn: "create_purchase_order",
    args: { body: { supplierId: AQUAPACK, expectedOn: null, notes: null, lines: [{ consumableId: CAP, qty: 0.0004, unitCost: 300 }] } },
  },
  {
    fixture: "purchase-orders/update-owner",
    user: "owner",
    fn: "update_purchase_order",
    args: {
      id: DRAFT_PO,
      body: {
        supplierId: FILTERWORKS,
        expectedOn: "2026-12-31",
        notes: "Quarterly filter replacement, revised",
        lines: [
          { consumableId: SEDIMENT, qty: 6, unitCost: 85000 },
          { consumableId: CARBON, qty: 2, unitCost: 220000 },
        ],
      },
    },
  },
  { fixture: "purchase-orders/send-owner", user: "owner", fn: "send_purchase_order", args: { id: DRAFT_PO } },
  { fixture: "purchase-orders/send-invalid-status-owner", user: "owner", fn: "send_purchase_order", args: { id: CANCELLED_PO } },
  { fixture: "purchase-orders/cancel-owner", user: "owner", fn: "cancel_purchase_order", args: { id: ORDERED_PO } },
  { fixture: "purchase-orders/close-invalid-status-owner", user: "owner", fn: "close_purchase_order", args: { id: ORDERED_PO } },
  {
    fixture: "purchase-orders/receive-full-owner",
    user: "owner",
    fn: "receive_purchase_order",
    args: {
      id: ORDERED_PO,
      body: {
        notes: null,
        lines: [
          { lineId: CAP_LINE, qty: 1000, unitCost: 300 },
          { lineId: SEAL_LINE, qty: 1000, unitCost: 150 },
          { lineId: CONTAINER_LINE, qty: 20, unitCost: 18000 },
        ],
      },
    },
  },
  {
    fixture: "purchase-orders/receive-partial-owner",
    user: "owner",
    fn: "receive_purchase_order",
    args: { id: ORDERED_PO, body: { notes: "[TEST] first delivery", lines: [{ lineId: CAP_LINE, qty: 400, unitCost: 300 }] } },
  },
  {
    fixture: "purchase-orders/receive-over-owner",
    user: "owner",
    fn: "receive_purchase_order",
    args: { id: ORDERED_PO, body: { notes: null, lines: [{ lineId: CAP_LINE, qty: 1001, unitCost: 300 }] } },
  },
  {
    fixture: "purchase-orders/receive-draft-owner",
    user: "owner",
    fn: "receive_purchase_order",
    args: { id: DRAFT_PO, body: { notes: null, lines: [{ lineId: SEDIMENT_LINE, qty: 1, unitCost: 85000 }] } },
  },
];
