import type { TAbsence } from "@wrs/contract/employee";
import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectAbsences } from "./selectAbsences.ts";

type TAbsenceRow = Awaited<ReturnType<ReturnType<typeof selectAbsences>["executeTakeFirstOrThrow"]>>;

export const toAbsence = ({ firstName, lastName, creatorFirstName, creatorLastName, createdAt, ...absence }: TAbsenceRow): TAbsence => ({
  ...absence,
  employeeName: toFullName({ firstName, lastName }),
  createdByName: toFullName({ firstName: creatorFirstName, lastName: creatorLastName }),
  createdAt: createdAt.toISOString(),
});
