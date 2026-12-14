import type { TWorkspace } from "@wrs/contract/auth";

import { ROUTES } from "@/types/routes";

export type { TWorkspace };

export const WORKSPACE_HOME: Record<TWorkspace, string> = {
  owner: ROUTES.OWNER.INDEX,
  cashier: ROUTES.CASHIER.INDEX,
  rider: ROUTES.RIDER.INDEX,
  staff: ROUTES.STAFF.LOGS,
};

export const WORKSPACE_LABEL: Record<TWorkspace, string> = {
  owner: "Owner",
  cashier: "Cashier",
  rider: "Rider",
  staff: "Staff",
};
