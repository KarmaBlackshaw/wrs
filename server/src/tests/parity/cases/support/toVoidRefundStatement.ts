import { OWNER_ID } from "../../constants/employees.ts";
import { toVoidId } from "./toVoidId.ts";

type TVoidRefundSetup = { n: number; voidNumber: number; amount: number; createdAt: string };

export const toVoidRefundStatement = ({ n, voidNumber, amount, createdAt }: TVoidRefundSetup) =>
  `insert into public.void_refunds (id, created_at, updated_at, void_id, amount, method, drawer_session_id, created_by)
    values ('00000000-0000-4000-a791-${String(n).padStart(12, "0")}', '${createdAt}', '${createdAt}', '${toVoidId(voidNumber)}', ${amount}, 'e_wallet', null,
      '${OWNER_ID}')`;
