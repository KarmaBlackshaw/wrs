import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { ADMIN_DATABASE, LOOPBACK_IP } from "./resolveLocalDatabase.ts";

export const POSTGRES_PORT = 5432;

const POSTGRES_IMAGE = "postgres:18.7";
const POSTGRES_USER = "postgres";
const PORT_KEY = `${POSTGRES_PORT}/tcp`;
const INITDB_ARGS = "--encoding=UTF8 --locale-provider=icu --icu-locale=en-US";

export class PostgresContainer extends PostgreSqlContainer {
  constructor() {
    super(POSTGRES_IMAGE);
    this.withUsername(POSTGRES_USER).withDatabase(ADMIN_DATABASE).withEnvironment({ POSTGRES_INITDB_ARGS: INITDB_ARGS });
  }

  // testcontainers publishes on every interface and has no option against it.
  protected override async beforeContainerCreated() {
    const bindings: Record<string, { HostPort?: string }[]> | undefined = this.hostConfig.PortBindings;
    const [binding] = bindings?.[PORT_KEY] ?? [];
    this.hostConfig.PortBindings = { [PORT_KEY]: [{ ...binding, HostIp: LOOPBACK_IP }] };
  }
}
