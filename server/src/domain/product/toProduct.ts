import type { selectProducts } from "./selectProducts.ts";

type TProductRow = Awaited<ReturnType<ReturnType<typeof selectProducts>["executeTakeFirstOrThrow"]>>;

export const toProduct = ({ createdAt, updatedAt, ...row }: TProductRow) => ({
  ...row,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
