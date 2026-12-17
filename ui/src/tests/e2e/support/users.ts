import type { TWorkspace } from "@wrs/contract/auth";

export const E2E_USERS = {
  owner: "owner",
  cashier: "cashier",
  rider1: "rider",
  rider2: "rider",
  washer: "staff",
  helper: "staff",
  multi: "cashier",
} satisfies Record<string, TWorkspace>;

export type TE2EUser = keyof typeof E2E_USERS;
