import { checkAccess } from "../../access/checkAccess.ts";
import { FILE_ACCESS } from "../../constants/file.ts";
import { runInTransaction } from "../../db/runInTransaction.ts";
import { makeCtx } from "../../lib/context/makeCtx.ts";
import { roleForbidden } from "../../lib/errors/roleForbidden.ts";
import type { TFileCall } from "./TFileCall.ts";

export const removeFile = ({ db, employeeId, id }: Omit<TFileCall, "filesDir">) =>
  runInTransaction({
    db,
    kind: "write",
    run: async (trx) => {
      const ctx = await makeCtx({ trx, actorId: employeeId });
      checkAccess(FILE_ACCESS, ctx);

      if (!ctx.can("receipts.manage")) {
        throw roleForbidden();
      }

      const locked = await trx.selectFrom("file_objects").select("id").where("id", "=", id).forUpdate().executeTakeFirst();

      if (!locked) {
        return;
      }

      const registered = await trx.selectFrom("files").select("id").where("id", "=", id).executeTakeFirst();

      if (registered) {
        return;
      }

      await trx.deleteFrom("file_objects").where("id", "=", id).execute();
    },
  });
