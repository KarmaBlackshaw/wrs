import type { selectSuppliers } from "./selectSuppliers.ts";

type TSupplierRow = Awaited<ReturnType<ReturnType<typeof selectSuppliers>["executeTakeFirstOrThrow"]>>;

export const toSupplier = ({ createdAt, updatedAt, ...row }: TSupplierRow) => ({
  ...row,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
