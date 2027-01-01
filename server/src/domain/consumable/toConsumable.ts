import type { selectConsumables } from "./selectConsumables.ts";

type TConsumableRow = Awaited<ReturnType<ReturnType<typeof selectConsumables>["executeTakeFirstOrThrow"]>>;

export const toConsumable = ({ createdAt, updatedAt, ...row }: TConsumableRow) => ({
  ...row,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
