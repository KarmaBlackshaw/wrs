import type { TReceiveBody } from "@wrs/contract/trip";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { insertMovement } from "../container/insertMovement.ts";
import { lockContainerTypes } from "../containerType/lockContainerTypes.ts";
import { lockOpenDrawer } from "../drawer/lockOpenDrawer.ts";
import { lockTrip } from "./lockTrip.ts";
import { readTrip } from "./readTrip.ts";

export const receiveTrip = async (ctx: TCtx, { id, body: { lines, cashRemitted } }: { id: string | null; body: TReceiveBody }) => {
  const { trx, actor, now } = ctx;
  const trip = await lockTrip(trx, id);

  if (trip.status !== "returning") {
    throw new DomainError({
      statusCode: 409,
      code: "trip.not_returning",
      message: "Only a trip the rider has ended can be received.",
      details: { status: trip.status },
    });
  }

  const tripLines = await trx
    .selectFrom("trip_lines as tl")
    .innerJoin("products as p", "p.id", "tl.product_id")
    .select(["tl.product_id as productId", "p.container_type as containerType"])
    .where("tl.trip_id", "=", trip.id)
    .execute();

  const returnedLines = lines.map(({ productId, returnedFull, returnedEmpty }) => {
    const tripLine = tripLines.find((line) => line.productId === productId.toLowerCase());

    if (!tripLine) {
      throw referenceNotFound({ message: "Product is not on this trip.", field: "lines" });
    }

    return { ...tripLine, returnedFull, returnedEmpty };
  });

  const drawer = cashRemitted > 0 ? await lockOpenDrawer(ctx) : undefined;

  const touched = returnedLines.flatMap(({ containerType, returnedFull, returnedEmpty }) =>
    returnedFull > 0 || returnedEmpty > 0 ? (containerType ?? []) : []
  );
  await lockContainerTypes(trx, { drawn: [], touched });

  await trx
    .updateTable("trips")
    .set({
      status: "returned",
      returned_at: now,
      cash_remitted: cashRemitted,
      received_by: actor.id,
      received_drawer_session_id: drawer?.id ?? null,
    })
    .where("id", "=", trip.id)
    .execute();

  for (const { productId, containerType, returnedFull, returnedEmpty } of returnedLines) {
    await trx
      .updateTable("trip_lines")
      .set({ returned_full: returnedFull, returned_empty: returnedEmpty })
      .where("trip_id", "=", trip.id)
      .where("product_id", "=", productId)
      .execute();

    if (containerType === null) {
      continue;
    }

    const returns = [
      { qty: returnedFull, isFull: true },
      { qty: returnedEmpty, isFull: false },
    ].filter(({ qty }) => qty > 0);

    for (const { qty, isFull } of returns) {
      await insertMovement(ctx, {
        type: "returned",
        containerType,
        qty,
        isFull,
        from: "rider",
        to: "station",
        riderId: trip.riderId,
        refType: "trip",
        refId: trip.id,
      });
    }
  }

  return readTrip(ctx, trip.id);
};
