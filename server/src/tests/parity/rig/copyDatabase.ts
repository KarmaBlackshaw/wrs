import { randomUUID } from "node:crypto";
import { sql, type RawBuilder } from "kysely";
import { ADMIN_DATABASE } from "../../../db/local/resolveLocalDatabase.ts";
import { toDatabaseUrl } from "../../../db/local/toDatabaseUrl.ts";
import { openDb } from "../../db/support/openDb.ts";

export const copyDatabase = async ({ serverUrl, template }: { serverUrl: string; template: string }) => {
  const name = `parity_${randomUUID().replaceAll("-", "")}`;

  const runAsAdmin = async (statement: RawBuilder<unknown>) => {
    const admin = openDb(toDatabaseUrl({ url: serverUrl, database: ADMIN_DATABASE }));

    try {
      await statement.execute(admin);
    } finally {
      await admin.destroy();
    }
  };

  await runAsAdmin(sql`create database ${sql.id(name)} template ${sql.id(template)}`);

  return {
    url: toDatabaseUrl({ url: serverUrl, database: name }),
    drop: () => runAsAdmin(sql`drop database if exists ${sql.id(name)}`),
  };
};
