import { randomUUID } from "node:crypto";
import type { TContainerCountBody } from "@wrs/contract/container";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { toManilaIsoDate } from "../../lib/dates/toManilaIsoDate.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { lockContainerType } from "../containerType/lockContainerType.ts";
import { selectCounts } from "./selectCounts.ts";
import { stationHoldings } from "./stationHoldings.ts";

export const createCounts = async ({ trx, actor, now }: TCtx, { body: { counts } }: { body: TContainerCountBody }) => {
  const containerTypes = [...new Set(counts.map(({ containerType }) => containerType))].toSorted();

  if (containerTypes.length !== counts.length) {
    throw new DomainError({
      statusCode: 422,
      code: "validation",
      message: "Each container type can appear only once.",
      details: { field: "counts" },
    });
  }

  for (const containerType of containerTypes) {
    await lockContainerType(trx, containerType);
  }

  const holdings = await trx
    .selectFrom(stationHoldings().as("h"))
    .select(["h.containerType", "h.full", "h.empty"])
    .where("h.containerType", "in", containerTypes)
    .execute();

  const date = toManilaIsoDate(now);

  const rows = counts.map(({ containerType, full, empty }) => {
    const held = holdings.find((holding) => holding.containerType === containerType);

    return {
      id: randomUUID(),
      created_at: now,
      date,
      container_type: containerType,
      full,
      empty,
      expected_full: held?.full ?? 0,
      expected_empty: held?.empty ?? 0,
      created_by: actor.id,
    };
  });

  await trx
    .insertInto("container_counts")
    .values(rows)
    .onConflict((conflict) =>
      conflict.columns(["date", "container_type"]).doUpdateSet(({ ref }) => ({
        full: ref("excluded.full"),
        empty: ref("excluded.empty"),
        expected_full: ref("excluded.expected_full"),
        expected_empty: ref("excluded.expected_empty"),
        created_by: ref("excluded.created_by"),
      }))
    )
    .execute();

  const saved = await selectCounts(trx)
    .where("k.date", "=", date)
    .where("k.container_type", "in", containerTypes)
    .orderBy("k.container_type")
    .orderBy("k.id")
    .execute();

  return saved;
};
