import type { TCtx } from "../../lib/context/makeCtx.ts";
import { selectRoles } from "./selectRoles.ts";

export const listRoleOptions = ({ trx }: TCtx) => selectRoles(trx).clearSelect().select(["r.id", "r.name"]).execute();
