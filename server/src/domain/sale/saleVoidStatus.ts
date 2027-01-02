import type { TVoidStatus } from "@wrs/contract/sale";
import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

type TSaleVoidStatusOptions = { id: Expression<string>; refType: Expression<string>; voidedAt: Expression<Date | null> };

export const saleVoidStatus = ({ id, refType, voidedAt }: TSaleVoidStatusOptions) => {
  const eb = expressionBuilder<TDatabase, never>();

  return eb
    .case()
    .when(voidedAt, "is not", null)
    .then(sql<TVoidStatus>`'voided'`)
    .when(eb.exists(eb.selectFrom("voids as v").select("v.id").where("v.ref_type", "=", refType).where("v.ref_id", "=", id).where("v.status", "=", "pending")))
    .then(sql<TVoidStatus>`'pending'`)
    .else(sql<TVoidStatus>`'none'`)
    .end();
};
