import type { TBuiltinRole } from "@wrs/contract/role";

export type { TBuiltinRole };

export const ROLE_LABEL: Record<TBuiltinRole, string> = {
  owner: "Owner",
  cashier: "Cashier",
  rider: "Rider",
  washer: "Washer",
  helper: "Helper",
};
