import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectDrawerSessions } from "./selectDrawerSessions.ts";

type TDrawerSessionRow = Awaited<ReturnType<ReturnType<typeof selectDrawerSessions>["executeTakeFirstOrThrow"]>>;

export const toDrawerSession = ({ firstName, lastName, openedAt, closedAt, createdAt, updatedAt, ...row }: TDrawerSessionRow) => ({
  ...row,
  cashierName: toFullName({ firstName, lastName }),
  openedAt: openedAt.toISOString(),
  closedAt: closedAt?.toISOString() ?? null,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
