import type { TWorkspace } from "@wrs/contract/auth";

export type { TWorkspace };

export const WORKSPACE_LABEL: Record<TWorkspace, string> = {
  owner: "Owner",
  cashier: "Cashier",
  rider: "Rider",
  staff: "Staff",
};
