import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { TPasswordMatcher } from "../types.ts";

export const toPasswordMatcher =
  (oracle: Kysely<TDatabase>): TPasswordMatcher =>
  async ({ text, hash }) => {
    const { isMatch } = await oracle.selectNoFrom(sql<boolean>`extensions.crypt(${text}, ${hash}) = ${hash}`.as("isMatch")).executeTakeFirstOrThrow();

    return isMatch;
  };
