import type { TVoidRefType, TVoidStatus } from "@wrs/contract/void";
import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";

type TVoidSetup = { n: number; refType: TVoidRefType; refId: string; status: TVoidStatus };

export const toVoidStatement = ({ n, refType, refId, status }: TVoidSetup) =>
  `insert into public.voids (id, created_at, updated_at, ref_type, ref_id, reason, requested_by, status, amount)
    values ('00000000-0000-4000-b540-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${refType}', '${refId}', 'Wrong item',
      '${OWNER_ID}', '${status}', 1)`;
