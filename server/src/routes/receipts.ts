import { rpcContract } from "@wrs/contract/rpc/index";
import { RPC_KINDS } from "@wrs/contract/rpc/kinds";
import type { FastifyPluginAsync } from "fastify";
import type { Kysely } from "kysely";
import type { TDatabase } from "../db/createDb.ts";
import { runInTransaction } from "../db/runInTransaction.ts";
import { canReadFile } from "../domain/file/canReadFile.ts";
import type { TReceiptReader } from "../domain/receipt/createReceiptReader.ts";
import { readScanFields } from "../domain/receipt/readScanFields.ts";
import { readScanImage } from "../domain/receipt/readScanImage.ts";
import { makeCtx } from "../lib/context/makeCtx.ts";
import { receiptPhotoUnreadable } from "../lib/errors/receiptPhotoUnreadable.ts";
import { receiptScanUnavailable } from "../lib/errors/receiptScanUnavailable.ts";
import { readWorkspace } from "../lib/http/readWorkspace.ts";
import { toAbandonSignal } from "../lib/http/toAbandonSignal.ts";
import { receiptRpc } from "../rpc/receipt.ts";
import { requireSession } from "./requireSession.ts";

type TReceiptRouteOptions = { db: Kysely<TDatabase>; filesDir: string; readReceipt?: TReceiptReader };

export const receiptRoutes: FastifyPluginAsync<TReceiptRouteOptions> = async (app, { db, filesDir, readReceipt }) => {
  app.post("/scan", async (request, reply) => {
    const signal = toAbandonSignal(reply.raw);
    const { employeeId } = await requireSession({ db, request });
    const workspace = readWorkspace(request);

    const { reader, photo, mime } = await runInTransaction({
      db,
      kind: RPC_KINDS.authorize_receipt_scan,
      run: async (trx) => {
        const call = { trx, actorId: employeeId, workspace };
        const grant = await receiptRpc.authorize_receipt_scan.run({ ...call, rawArgs: { body: request.body } });
        const { fileId, mime } = rpcContract.authorize_receipt_scan.result.parse(grant);

        if (!readReceipt) {
          throw receiptScanUnavailable("Receipt scanning isn't set up.");
        }

        const ctx = await makeCtx(call);
        const photo = await trx.selectFrom("file_objects").select(["id", "size", "uploaded_by"]).where("id", "=", fileId).executeTakeFirst();
        const isReadable = photo ? await canReadFile(ctx, { id: photo.id, uploadedBy: photo.uploaded_by }) : false;

        if (!photo || !isReadable) {
          throw receiptPhotoUnreadable();
        }

        return { reader: readReceipt, photo, mime };
      },
    });

    if (signal.aborted) {
      return undefined;
    }

    const image = await readScanImage({ filesDir, id: photo.id, size: photo.size, log: request.log });
    const fields = await readScanFields({ readReceipt: reader, image, mime, signal, log: request.log });

    return reply.send(fields);
  });
};
