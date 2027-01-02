import { randomUUID } from "node:crypto";
import type { TLoadOutBody } from "@wrs/contract/trip";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { drawFull } from "../container/drawFull.ts";
import { lockContainerTypes } from "../containerType/lockContainerTypes.ts";
import { lockProducts } from "../product/lockProducts.ts";
import { lockTripRider } from "./lockTripRider.ts";
import { readLoadProducts } from "./readLoadProducts.ts";
import { readTrip } from "./readTrip.ts";

export const loadOutTrip = async (ctx: TCtx, { body }: { body: TLoadOutBody }) => {
  const { trx, actor, now } = ctx;
  const sentRiderId = body.riderId.toLowerCase();
  const sentLines = body.lines.map(({ productId, loaded }) => ({ productId: productId.toLowerCase(), loaded }));
  const productIds = sentLines.map(({ productId }) => productId);

  if (new Set(productIds).size !== productIds.length) {
    throw new DomainError({ statusCode: 422, code: "validation", message: "Each product can appear only once.", details: { field: "lines" } });
  }

  await lockProducts(trx, productIds);
  const products = await readLoadProducts(trx, productIds);
  await lockContainerTypes(trx, { drawn: products.flatMap(({ containerType }) => containerType ?? []), touched: [] });
  const riderId = await lockTripRider(trx, sentRiderId);

  const openTrip = await trx
    .selectFrom("trips")
    .select("id")
    .where("rider_id", "=", riderId)
    .where("status", "in", ["open", "returning"])
    .limit(1)
    .executeTakeFirst();

  if (openTrip) {
    throw new DomainError({
      statusCode: 409,
      code: "trip.open_exists",
      message: "This rider already has a trip in progress.",
      details: { tripId: openTrip.id },
    });
  }

  const lines = sentLines.map(({ productId, loaded }) => {
    const product = products.find(({ id }) => id === productId);

    if (!product?.isActive) {
      throw new DomainError({ statusCode: 422, code: "reference.not_found", message: "Product not found.", details: { field: "lines", productId } });
    }

    const { name, containerType, isDeliverable } = product;

    if (containerType === null || !isDeliverable) {
      throw new DomainError({ statusCode: 422, code: "product.not_deliverable", message: `${name} can't go on a trip.`, details: { productId } });
    }

    return { productId, containerType, loaded };
  });

  const tripId = randomUUID();

  await trx.insertInto("trips").values({ id: tripId, rider_id: riderId, created_by: actor.id, status: "open", loaded_at: now, created_at: now }).execute();

  await trx
    .insertInto("trip_lines")
    .values(lines.map(({ productId, loaded }) => ({ trip_id: tripId, product_id: productId, loaded })))
    .execute();

  const drawnLines = lines.toSorted((a, b) => (a.containerType < b.containerType ? -1 : Number(b.containerType < a.containerType)));

  for (const { containerType, loaded } of drawnLines) {
    await drawFull(ctx, { type: "to_rider", containerType, qty: loaded, to: "rider", riderId, refType: "trip", refId: tripId });
  }

  return readTrip(ctx, tripId);
};
