import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectRoles = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("roles as r")
    .select((eb) => [
      "r.id",
      "r.name",
      "r.builtin_key as builtinKey",
      "r.created_at as createdAt",
      "r.updated_at as updatedAt",
      sql<string[]>`array(${eb
        .selectFrom("role_permissions as rp")
        .innerJoin("permissions as p", "p.code", "rp.permission")
        .select("p.code")
        .whereRef("rp.role_id", "=", "r.id")
        .orderBy("p.sort_order")})`.as("codes"),
      eb
        .selectFrom("employees as e")
        .select(eb.fn.countAll<number>().as("count"))
        .whereRef("e.role_id", "=", "r.id")
        .$asScalar()
        .$notNull()
        .as("employeeCount"),
    ])
    .orderBy("r.builtin_key", (order) => order.asc().nullsLast())
    .orderBy((eb) => eb.fn("lower", ["r.name"]))
    .orderBy("r.id");
