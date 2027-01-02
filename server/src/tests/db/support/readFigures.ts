import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readPayLineFigures } from "../../../domain/payRun/readPayLineFigures.ts";
import { readEmployeeId } from "./readEmployeeId.ts";
import { runHandler } from "./runHandler.ts";

type TReadFiguresOptions = {
  db: Kysely<TDatabase>;
  employeeId: string;
  periodStart?: string;
  periodEnd?: string;
  runId?: string;
  now?: string;
};

export const readFigures = async ({
  db,
  employeeId,
  periodStart = "2026-06-01",
  periodEnd = "2026-06-07",
  runId = randomUUID(),
  now = "2026-06-15T04:00:00.000Z",
}: TReadFiguresOptions) => {
  const actorId = await readEmployeeId({ db, username: "owner" });

  return runHandler({
    db,
    actorId,
    now: new Date(now),
    run: (ctx) => readPayLineFigures(ctx, { run: { id: runId, frequency: "weekly", periodStart, periodEnd }, employeeId }),
  });
};
