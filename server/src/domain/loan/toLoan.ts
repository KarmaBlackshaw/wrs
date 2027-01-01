import type { TLoan } from "@wrs/contract/loan";
import type { selectLoans } from "./selectLoans.ts";

type TLoanRow = Awaited<ReturnType<ReturnType<typeof selectLoans>["executeTakeFirstOrThrow"]>>;

export const toLoan = ({ releasedAt, decidedAt, createdAt, updatedAt, ...loan }: TLoanRow): TLoan => ({
  ...loan,
  releasedAt: releasedAt?.toISOString() ?? null,
  decidedAt: decidedAt?.toISOString() ?? null,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
