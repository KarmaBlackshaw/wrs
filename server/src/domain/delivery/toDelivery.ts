import type { TDelivery } from "@wrs/contract/trip";
import type { selectDeliveries } from "./selectDeliveries.ts";

type TDeliveryRow = Awaited<ReturnType<ReturnType<typeof selectDeliveries>["executeTakeFirstOrThrow"]>>;

export const toDelivery = ({ voidedAt, createdAt, updatedAt, ...delivery }: TDeliveryRow): TDelivery => ({
  ...delivery,
  voidedAt: voidedAt?.toISOString() ?? null,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
