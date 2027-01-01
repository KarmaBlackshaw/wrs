import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectLabTests } from "./selectLabTests.ts";

type TLabTestRow = Awaited<ReturnType<ReturnType<typeof selectLabTests>["executeTakeFirstOrThrow"]>>;

export const toLabTest = ({ firstName, lastName, createdAt, updatedAt, ...row }: TLabTestRow) => ({
  ...row,
  createdByName: toFullName({ firstName, lastName }),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
