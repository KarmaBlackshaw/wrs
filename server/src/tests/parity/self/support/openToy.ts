import { fileURLToPath } from "node:url";
import { sql } from "kysely";
import { inject } from "vitest";
import { runSqlFile } from "../../../../db/runSqlFile.ts";
import { openDb } from "../../../db/support/openDb.ts";
import { toDatabaseName } from "../../../db/support/toDatabaseName.ts";
import { copyDatabase } from "../../rig/copyDatabase.ts";
import type { TTemplates } from "../../types.ts";

const TOY_FILE = fileURLToPath(new URL("../toy.sql", import.meta.url));

export type TToy = { templates: TTemplates; hashPassword: (password: string) => Promise<string>; close: () => Promise<void> };

export const openToy = async (): Promise<TToy> => {
  const oracleUrl = inject("oracleUrl");
  const templates = inject("parityTemplates");
  const { url, drop } = await copyDatabase({ serverUrl: oracleUrl, template: templates.oracle });
  const toy = openDb(url);

  try {
    await runSqlFile(toy, TOY_FILE);
  } finally {
    await toy.destroy();
  }

  const oracle = openDb(oracleUrl);

  const hashPassword = async (password: string) => {
    const hashed = sql<string>`extensions.crypt(${password}, extensions.gen_salt('bf'))`;
    const { hash } = await oracle.selectNoFrom(hashed.as("hash")).executeTakeFirstOrThrow();

    return hash;
  };

  const close = async () => {
    await oracle.destroy();
    await drop();
  };

  return { templates: { ...templates, oracle: toDatabaseName(url) }, hashPassword, close };
};
