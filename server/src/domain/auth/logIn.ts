import type { TLoginBody } from "@wrs/contract/auth";
import { getRounds } from "bcryptjs";
import { sql, type Kysely } from "kysely";
import { PASSWORD_COST } from "../../constants/auth.ts";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import type { TLoginLimiter } from "./createLoginLimiter.ts";
import { createSession } from "./createSession.ts";
import { hashPassword } from "./hashPassword.ts";
import { verifyPassword } from "./verifyPassword.ts";

type TOpenSessionOptions = { db: Kysely<TDatabase>; employeeId: string; verifiedHash: string; upgradedHash: string | undefined };

const MAX_VERIFICATIONS = 2;

const selectAccounts = (db: Kysely<TDatabase>) =>
  db
    .selectFrom("employees")
    .innerJoin("employee_credentials", "employee_credentials.employee_id", "employees.id")
    .select(["employees.id", "employees.active", "employee_credentials.password_hash"]);

const toUpgradedHash = async (password: string, verifiedHash: string) => {
  if (getRounds(verifiedHash) >= PASSWORD_COST) {
    return undefined;
  }

  const upgradedHash = await hashPassword(password);

  return upgradedHash;
};

const openSession = ({ db, employeeId, verifiedHash, upgradedHash }: TOpenSessionOptions) =>
  db
    .transaction()
    .setIsolationLevel("read committed")
    .execute(async (trx) => {
      const account = await selectAccounts(trx).where("employees.id", "=", employeeId).forNoKeyUpdate().executeTakeFirst();

      if (account?.password_hash !== verifiedHash) {
        return { token: undefined, changedHash: account?.password_hash };
      }

      if (!account.active) {
        throw new DomainError({ statusCode: 403, code: "auth.inactive", message: "This account is inactive." });
      }

      if (upgradedHash != null) {
        await trx.updateTable("employee_credentials").set({ password_hash: upgradedHash }).where("employee_id", "=", employeeId).execute();
      }

      const token = await createSession(trx, employeeId);

      return { token, changedHash: undefined };
    });

export const logIn = async ({ db, limiter, address, username, password }: TLoginBody & { db: Kysely<TDatabase>; limiter: TLoginLimiter; address: string }) => {
  const name = username.trim().toLowerCase();

  const token = await limiter.attempt({ username: name, address }, async () => {
    const account = await selectAccounts(db)
      .where(sql<string>`lower(employees.username)`, "=", name)
      .executeTakeFirst();
    let storedHash = account?.password_hash;

    for (let verification = 0; verification < MAX_VERIFICATIONS; verification += 1) {
      const isValid = await verifyPassword({ password, hash: storedHash });

      if (!isValid || account == null || storedHash == null) {
        break;
      }

      const upgradedHash = await toUpgradedHash(password, storedHash);
      const session = await openSession({ db, employeeId: account.id, verifiedHash: storedHash, upgradedHash });

      if (session.token != null) {
        return session.token;
      }

      storedHash = session.changedHash;
    }

    throw new DomainError({ statusCode: 401, code: "auth.invalid_credentials", message: "Wrong username or password." });
  });

  return token;
};
