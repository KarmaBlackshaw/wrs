import { loginBodySchema } from "@wrs/contract/auth";
import type { FastifyPluginAsync } from "fastify";
import type { Kysely } from "kysely";
import { z } from "zod";
import { LOGIN_BODY_LIMIT, SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from "../constants/auth.ts";
import type { TDatabase } from "../db/createDb.ts";
import type { TLoginLimiter } from "../domain/auth/createLoginLimiter.ts";
import { logIn } from "../domain/auth/logIn.ts";
import { logOut } from "../domain/auth/logOut.ts";
import { DomainError } from "../lib/errors/domainError.ts";
import { parseArgs } from "../lib/validation/parseArgs.ts";
import { requireSession } from "./requireSession.ts";

const LOGOUT_BODY_SCHEMA = z.strictObject({});

export const authRoutes: FastifyPluginAsync<{ db: Kysely<TDatabase>; limiter: TLoginLimiter }> = async (app, { db, limiter }) => {
  app.post("/login", { bodyLimit: LOGIN_BODY_LIMIT }, async (request, reply) => {
    const { username, password } = parseArgs(loginBodySchema, request.body);
    const token = await logIn({ db, limiter, address: request.ip, username, password });

    return reply.setCookie(SESSION_COOKIE, token, SESSION_COOKIE_OPTIONS).status(204).send();
  });

  app.post("/logout", async (request, reply) => {
    try {
      const { tokenHash } = await requireSession({ db, request });
      parseArgs(LOGOUT_BODY_SCHEMA, request.body);
      await logOut(db, tokenHash);
    } catch (error) {
      if (error instanceof DomainError && error.statusCode === 401) {
        reply.clearCookie(SESSION_COOKIE, SESSION_COOKIE_OPTIONS);
      }

      throw error;
    }

    return reply.clearCookie(SESSION_COOKIE, SESSION_COOKIE_OPTIONS).status(204).send();
  });
};
