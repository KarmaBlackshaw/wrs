import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { createLoginLimiter, type TLoginLimiter } from "../../../domain/auth/createLoginLimiter.ts";
import { logIn } from "../../../domain/auth/logIn.ts";
import { SEEDED_PASSWORD } from "./seededPassword.ts";

type TAttemptLogInOptions = { db: Kysely<TDatabase>; username: string; password?: string; limiter?: TLoginLimiter };

export const attemptLogIn = ({ db, username, password = SEEDED_PASSWORD, limiter = createLoginLimiter() }: TAttemptLogInOptions) =>
  logIn({ db, limiter, address: "127.0.0.1", username, password });
