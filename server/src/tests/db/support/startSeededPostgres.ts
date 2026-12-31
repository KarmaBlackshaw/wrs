import { randomUUID } from "node:crypto";
import { createDb } from "../../../db/createDb.ts";
import { createPool } from "../../../db/createPool.ts";
import { buildDatabase } from "../../../db/local/buildDatabase.ts";
import { buildOracle } from "../../../db/local/buildOracle.ts";
import { copyRows } from "../../../db/local/copyRows.ts";
import { PostgresContainer } from "../../../db/local/PostgresContainer.ts";
import { toContainerUrl } from "../../../db/local/toContainerUrl.ts";
import { toDatabaseUrl } from "../../../db/local/toDatabaseUrl.ts";

const DATA_DIR = "/var/lib/postgresql";
const DOCKER_HINT = "The db tests need Docker. Start it and run again, or run only the tests without it: npm run test:unit -w server";

const startContainer = async () => {
  try {
    const container = await new PostgresContainer()
      .withPassword(randomUUID())
      .withTmpFs({ [DATA_DIR]: "rw" })
      .withCommand(["postgres", "-c", "fsync=off"])
      .start();

    return container;
  } catch (error) {
    console.error(DOCKER_HINT);

    throw error;
  }
};

const buildDatabases = async ({ oracleUrl, nodeUrl }: { oracleUrl: string; nodeUrl: string }) => {
  await buildOracle({ url: oracleUrl });
  await buildDatabase(nodeUrl);
  const from = createDb(createPool(oracleUrl));
  const to = createDb(createPool(nodeUrl));

  try {
    await copyRows({ from, to });
  } finally {
    await from.destroy();
    await to.destroy();
  }
};

export const startSeededPostgres = async () => {
  const container = await startContainer();

  const stop = async () => {
    await container.stop();
  };

  try {
    const serverUrl = toContainerUrl(container);
    const oracleUrl = toDatabaseUrl({ url: serverUrl, database: "oracle" });
    const nodeUrl = toDatabaseUrl({ url: serverUrl, database: "node" });
    await buildDatabases({ oracleUrl, nodeUrl });

    return { serverUrl, oracleUrl, nodeUrl, stop };
  } catch (error) {
    await stop();

    throw error;
  }
};
