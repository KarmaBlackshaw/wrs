import { Client } from "pg";
import { DISPOSABLE_MARKER } from "./disposableMarker.ts";
import { isDisposable, MARK_QUERY, type TMarkRow } from "./isDisposable.ts";
import { ADMIN_DATABASE, resolveLocalDatabase } from "./resolveLocalDatabase.ts";

export const recreateDatabase = async (url: string) => {
  const { database, ...connection } = resolveLocalDatabase(url);
  const client = new Client({ ...connection, database: ADMIN_DATABASE });
  await client.connect();

  try {
    const { rows } = await client.query<TMarkRow>(MARK_QUERY, [database]);
    const [existing] = rows;

    if (existing != null && !isDisposable(existing)) {
      throw new Error(`Refused: database "${database}" on host "${connection.host}" is not marked "${DISPOSABLE_MARKER}".`);
    }

    const name = client.escapeIdentifier(database);
    await client.query(`drop database if exists ${name} with (force)`);
    await client.query(`create database ${name}`);
    await client.query(`comment on database ${name} is ${client.escapeLiteral(DISPOSABLE_MARKER)}`);
  } finally {
    await client.end();
  }
};
