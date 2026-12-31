import { isRpcName, RPC_KINDS } from "@wrs/contract/rpc/kinds";
import type { FastifyPluginAsync } from "fastify";
import type { Kysely } from "kysely";
import type { TDatabase } from "../db/createDb.ts";
import { runInTransaction } from "../db/runInTransaction.ts";
import { DomainError } from "../lib/errors/domainError.ts";
import type { TRpcRegistry } from "../rpc/index.ts";
import { requireSession } from "./requireSession.ts";

export const rpcRoutes: FastifyPluginAsync<{ db: Kysely<TDatabase>; registry: TRpcRegistry }> = async (app, { db, registry }) => {
  app.post<{ Params: { fn: string } }>("/:fn", async (request, reply) => {
    const { employeeId } = await requireSession({ db, request });
    const { fn } = request.params;

    if (!isRpcName(fn)) {
      throw new DomainError({ statusCode: 404, code: "not_found", message: "Not found." });
    }

    const entry = registry[fn];

    if (!entry) {
      throw new DomainError({ statusCode: 501, code: "rpc.not_ported", message: "This is not available yet." });
    }

    const header = request.headers["x-workspace"];
    const workspace = typeof header === "string" ? header : undefined;

    const result = await runInTransaction({
      db,
      kind: RPC_KINDS[fn],
      run: (trx) => entry.run({ trx, actorId: employeeId, workspace, rawArgs: request.body }),
    });

    return reply.type("application/json; charset=utf-8").send(JSON.stringify(result ?? null));
  });
};
