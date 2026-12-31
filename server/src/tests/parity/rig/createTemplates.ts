import { fileURLToPath } from "node:url";
import { sql } from "kysely";
import { ADMIN_DATABASE } from "../../../db/local/resolveLocalDatabase.ts";
import { toDatabaseUrl } from "../../../db/local/toDatabaseUrl.ts";
import { runSqlFile } from "../../../db/runSqlFile.ts";
import { openDb } from "../../db/support/openDb.ts";
import { toDatabaseName } from "../../db/support/toDatabaseName.ts";
import type { TTemplates } from "../types.ts";

const RIG_FILE = fileURLToPath(new URL("../sql/rig.sql", import.meta.url));

const createTemplate = async ({ sourceUrl, name }: { sourceUrl: string; name: string }) => {
  const admin = openDb(toDatabaseUrl({ url: sourceUrl, database: ADMIN_DATABASE }));

  try {
    await sql`create database ${sql.id(name)} template ${sql.id(toDatabaseName(sourceUrl))}`.execute(admin);
  } finally {
    await admin.destroy();
  }

  const template = openDb(toDatabaseUrl({ url: sourceUrl, database: name }));

  try {
    await template.transaction().execute((trx) => runSqlFile(trx, RIG_FILE));
  } finally {
    await template.destroy();
  }
};

export const createTemplates = async ({ oracleUrl, nodeUrl }: { oracleUrl: string; nodeUrl: string }): Promise<TTemplates> => {
  const templates = { oracle: "parity_oracle", node: "parity_node" };
  await createTemplate({ sourceUrl: oracleUrl, name: templates.oracle });
  await createTemplate({ sourceUrl: nodeUrl, name: templates.node });

  return templates;
};
