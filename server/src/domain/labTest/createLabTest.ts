import { randomUUID } from "node:crypto";
import type { TLabTestBody } from "@wrs/contract/water";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { selectLabTests } from "./selectLabTests.ts";
import { toLabTest } from "./toLabTest.ts";

export const createLabTest = async ({ trx, actor, now }: TCtx, { body: { type, date, result, fileId, nextDue } }: { body: TLabTestBody }) => {
  const file = await trx.selectFrom("files").select("id").where("id", "=", fileId).executeTakeFirst();

  if (!file) {
    throw referenceNotFound({ message: "Referenced record not found.", field: "fileId" });
  }

  const id = randomUUID();

  await trx.insertInto("lab_tests").values({ id, created_at: now, type, date, result, file_id: fileId, next_due: nextDue, created_by: actor.id }).execute();

  const row = await selectLabTests(trx, now).where("l.id", "=", id).executeTakeFirstOrThrow();

  return toLabTest(row);
};
