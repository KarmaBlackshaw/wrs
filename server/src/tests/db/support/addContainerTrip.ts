import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { insertCustomer } from "./insertCustomer.ts";
import { insertDelivery } from "./insertDelivery.ts";
import { insertDeliveryLine } from "./insertDeliveryLine.ts";
import { insertTrip } from "./insertTrip.ts";

type TAddContainerTripOptions = { db: Kysely<TDatabase>; riderId: string; loadedAt: string; productId: string; qty: number };

export const addContainerTrip = async ({ db, riderId, loadedAt, productId, qty }: TAddContainerTripOptions) => {
  const customerId = randomUUID();
  const deliveryId = randomUUID();
  await insertCustomer({ db, id: customerId });
  const tripId = await insertTrip({ db, riderId, loadedAt, status: "reconciled" });
  await insertDelivery({ db, id: deliveryId, tripId, customerId, amount: 100, createdAt: loadedAt, paymentType: "cash" });
  await insertDeliveryLine({ db, deliveryId, productId, qty });

  return tripId;
};
