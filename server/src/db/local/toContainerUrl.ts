import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { ADMIN_DATABASE, LOOPBACK_IP } from "./resolveLocalDatabase.ts";

export const toContainerUrl = (container: StartedPostgreSqlContainer) => {
  const url = new URL(container.getConnectionUri());
  url.hostname = LOOPBACK_IP;
  url.pathname = ADMIN_DATABASE;

  return url.href;
};
