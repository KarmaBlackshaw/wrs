import { CASHIER_ID, HELPER_ID, RIDER_ID, WASHER_ID } from "./employeeIds.ts";

export const STAFF_ACTORS = [
  { role: "cashier", actor: { actorId: CASHIER_ID, workspace: "cashier" } },
  { role: "rider", actor: { actorId: RIDER_ID, workspace: "rider" } },
  { role: "washer", actor: { actorId: WASHER_ID, workspace: "staff" } },
  { role: "helper", actor: { actorId: HELPER_ID, workspace: "staff" } },
];
