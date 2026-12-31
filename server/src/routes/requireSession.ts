import type { FastifyRequest } from "fastify";
import type { Kysely } from "kysely";
import { SESSION_COOKIE } from "../constants/auth.ts";
import type { TDatabase } from "../db/createDb.ts";
import { findSession } from "../domain/auth/findSession.ts";
import { sessionExpired } from "../lib/errors/sessionExpired.ts";

export const requireSession = async ({ db, request }: { db: Kysely<TDatabase>; request: FastifyRequest }) => {
  const token = request.cookies[SESSION_COOKIE];
  const session = token ? await findSession(db, token) : undefined;

  if (!session) {
    throw sessionExpired();
  }

  return session;
};
