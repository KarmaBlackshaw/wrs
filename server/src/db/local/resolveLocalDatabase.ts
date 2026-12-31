import { Client } from "pg";
import { DATABASE_PROTOCOLS } from "../../constants/database.ts";

export type TLocalDatabase = { host: string; port: number; user?: string; password?: string; database: string };

export const LOOPBACK_IP = "127.0.0.1";
export const ADMIN_DATABASE = "postgres";

const LOCAL_HOSTS = ["localhost", LOOPBACK_IP, "::1"];
const SYSTEM_DATABASES = [ADMIN_DATABASE, "template0", "template1"];
const NOT_AN_ADDRESS = "Refused: this is not a database address.";

const readConnection = (url: string) => {
  try {
    const { host, port, user, password, database } = new Client({ connectionString: url });

    return { host, port, user, password: password ?? undefined, database };
  } catch {
    throw new Error(NOT_AN_ADDRESS);
  }
};

export const resolveLocalDatabase = (url: string): TLocalDatabase => {
  const address = URL.parse(url);

  if (address == null || !DATABASE_PROTOCOLS.includes(address.protocol)) {
    throw new Error(NOT_AN_ADDRESS);
  }

  if (address.pathname.length <= 1) {
    throw new Error("Refused: the address names no database.");
  }

  const { database, host, ...connection } = readConnection(url);

  if (!LOCAL_HOSTS.includes(host) && !host.startsWith("/")) {
    throw new Error(`Refused: database "${database}" on host "${host}" is not local.`);
  }

  if (!database || SYSTEM_DATABASES.includes(database)) {
    throw new Error(`Refused: "${database}" on host "${host}" is a system database.`);
  }

  return { ...connection, host, database };
};
