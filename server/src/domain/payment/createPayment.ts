import type { TPayment, TPaymentCreate } from "@wrs/contract/payment";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockOpenDrawer } from "../drawer/lockOpenDrawer.ts";
import { lockOpenTrip } from "../trip/lockOpenTrip.ts";
import { recordPayment } from "./recordPayment.ts";

export const createPayment = async (ctx: TCtx, { body: { tripId, ...body } }: { body: TPaymentCreate }): Promise<TPayment> => {
  if (tripId === undefined) {
    const drawer = await lockOpenDrawer(ctx);

    return recordPayment(ctx, { ...body, source: "drawer", drawerSessionId: drawer.id });
  }

  const trip = await lockOpenTrip(ctx, tripId);

  return recordPayment(ctx, { ...body, source: "trip", tripId: trip.id });
};
