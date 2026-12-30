import { createDb } from "../createDb.ts";
import { createPool } from "../createPool.ts";
import { buildDatabase } from "./buildDatabase.ts";
import { buildOracle } from "./buildOracle.ts";
import { copyRows } from "./copyRows.ts";
import { parseSeedNow } from "./parseSeedNow.ts";
import { LOCAL_DATABASE, startLocalPostgres } from "./startLocalPostgres.ts";
import { toDatabaseUrl } from "./toDatabaseUrl.ts";

const ORACLE_DATABASE = "wrs_oracle";

const seedNow = parseSeedNow(process.argv.slice(2));
const serverUrl = await startLocalPostgres();
const url = toDatabaseUrl({ url: serverUrl, database: LOCAL_DATABASE });
const oracleUrl = toDatabaseUrl({ url: serverUrl, database: ORACLE_DATABASE });
await buildDatabase(url);
await buildOracle({ url: oracleUrl, seedNow });
const from = createDb(createPool(oracleUrl));
const to = createDb(createPool(url));

try {
  await copyRows({ from, to });
} finally {
  await from.destroy();
  await to.destroy();
}

process.stdout.write(`${url}\n`);
