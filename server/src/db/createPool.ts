import { Pool } from "pg";
import { typeOverrides } from "./typeOverrides.ts";

const CONNECTION_TIMEOUT_MS = 5_000;
const LOCK_TIMEOUT_MS = 5_000;

export const createPool = (connectionString: string) => {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: CONNECTION_TIMEOUT_MS, lock_timeout: LOCK_TIMEOUT_MS, types: typeOverrides });

  // pg-pool stops listening to a client it hands out, so a connection dropped then would end the process.
  pool.on("connect", (client) => client.on("error", () => {}));

  return pool;
};
