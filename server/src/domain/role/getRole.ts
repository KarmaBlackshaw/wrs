import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readRole } from "./readRole.ts";

export const getRole = ({ trx }: TCtx, { id }: { id: string | null }) => readRole(trx, id);
