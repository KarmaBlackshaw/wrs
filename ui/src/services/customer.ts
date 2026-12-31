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

import { callRpc } from "@/lib/api/callRpc";

export function listCustomers(query: TCustomerListQuery, signal?: AbortSignal) {
  return callRpc("list_customers", { query }, { signal });
}

export function getCustomer(id: string, signal?: AbortSignal) {
  return callRpc("get_customer", { id }, { signal });
}

export function createCustomer(body: TCustomerCreate) {
  return callRpc("create_customer", { body });
}

export function updateCustomer({ id, body }: { id: string; body: TCustomerUpdate }) {
  return callRpc("update_customer", { id, body });
}

export function approveCustomer(id: string) {
  return callRpc("approve_customer", { id });
}

export function setCustomerCredit({ id, body }: { id: string; body: TCustomerCreditBody }) {
  return callRpc("set_customer_credit", { id, body });
}

export function setCustomerDepositWaiver({ id, body }: { id: string; body: TCustomerWaiverBody }) {
  return callRpc("set_customer_deposit_waiver", { id, body });
}

export function releaseCustomer({ id, body }: { id: string; body: TCustomerReleaseBody }) {
  return callRpc("release_customer", { id, body });
}

export function listCustomerOwnerships({ id, query, signal }: { id: string; query: TCustomerOwnershipListQuery; signal?: AbortSignal }) {
  return callRpc("list_customer_ownerships", { id, query }, { signal });
}

export function previewDistribution(body: TDistributePreviewBody) {
  return callRpc("preview_distribution", { body });
}

export function commitDistribution(body: TDistributeCommit) {
  return callRpc("commit_distribution", { body });
}

export function getCreditAging(signal?: AbortSignal) {
  return callRpc("get_credit_aging", {}, { signal });
}
