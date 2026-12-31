import { buildDatabase } from "./buildDatabase.ts";
import { LOCAL_DATABASE, startLocalPostgres } from "./startLocalPostgres.ts";
import { toDatabaseUrl } from "./toDatabaseUrl.ts";

const serverUrl = await startLocalPostgres();
const url = toDatabaseUrl({ url: serverUrl, database: LOCAL_DATABASE });
await buildDatabase(url);
process.stdout.write(`${url}\n`);
