import type { TRole } from "@wrs/contract/auth";

export const E2E_USERS = {
  owner: "owner",
  cashier: "cashier",
  rider1: "rider",
  rider2: "rider",
  washer: "washer",
  helper: "helper",
  multi: "cashier",
} satisfies Record<string, TRole>;

export type TE2EUser = keyof typeof E2E_USERS;
