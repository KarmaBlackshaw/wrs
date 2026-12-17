import type {
  TCustomerCreate,
  TCustomerCreditBody,
  TCustomerListQuery,
  TCustomerOwnershipListQuery,
  TCustomerReleaseBody,
  TCustomerUpdate,
  TCustomerWaiverBody,
  TDistributeCommit,
  TDistributePreviewBody,
} from "@wrs/contract/customer";

import { supabase, unwrap } from "@/lib/supabase";

export function listCustomers(query: TCustomerListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_customers", { query }), signal);
}

export function getCustomer(id: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_customer", { id }), signal);
}

export function createCustomer(body: TCustomerCreate) {
  return unwrap(supabase.rpc("create_customer", { body }));
}

export function updateCustomer({ id, body }: { id: string; body: TCustomerUpdate }) {
  return unwrap(supabase.rpc("update_customer", { id, body }));
}

export function approveCustomer(id: string) {
  return unwrap(supabase.rpc("approve_customer", { id }));
}

export function setCustomerCredit({ id, body }: { id: string; body: TCustomerCreditBody }) {
  return unwrap(supabase.rpc("set_customer_credit", { id, body }));
}

export function setCustomerDepositWaiver({ id, body }: { id: string; body: TCustomerWaiverBody }) {
  return unwrap(supabase.rpc("set_customer_deposit_waiver", { id, body }));
}

export function releaseCustomer({ id, body }: { id: string; body: TCustomerReleaseBody }) {
  return unwrap(supabase.rpc("release_customer", { id, body }));
}

export function listCustomerOwnerships({ id, query, signal }: { id: string; query: TCustomerOwnershipListQuery; signal?: AbortSignal }) {
  return unwrap(supabase.rpc("list_customer_ownerships", { id, query }), signal);
}

export function previewDistribution(body: TDistributePreviewBody) {
  return unwrap(supabase.rpc("preview_distribution", { body }));
}

export function commitDistribution(body: TDistributeCommit) {
  return unwrap(supabase.rpc("commit_distribution", { body }));
}

export function getCreditAging(signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_credit_aging"), signal);
}
