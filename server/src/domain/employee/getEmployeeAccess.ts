import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readEmployeeAccess } from "./readEmployeeAccess.ts";

export const getEmployeeAccess = ({ trx }: TCtx, { id }: { id: string | null }) => readEmployeeAccess(trx, id);
