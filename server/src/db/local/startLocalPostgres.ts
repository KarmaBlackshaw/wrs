import { POSTGRES_PORT, PostgresContainer } from "./PostgresContainer.ts";
import { toContainerUrl } from "./toContainerUrl.ts";

export const LOCAL_DATABASE = "wrs";

const CONTAINER_NAME = "wrs-postgres";
const HOST_PORT = 55432;
const LOCAL_PASSWORD = "postgres";

export const startLocalPostgres = async () => {
  const container = await new PostgresContainer()
    .withName(CONTAINER_NAME)
    .withExposedPorts({ container: POSTGRES_PORT, host: HOST_PORT })
    .withPassword(LOCAL_PASSWORD)
    .withReuse()
    .start();

  return toContainerUrl(container);
};
