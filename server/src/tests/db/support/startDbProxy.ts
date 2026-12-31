import { connect, type Socket } from "node:net";
import { listenOnFreePort } from "../../unit/support/listenOnFreePort.ts";

export const startDbProxy = async (databaseUrl: string) => {
  const target = new URL(databaseUrl);
  const { holder, port } = await listenOnFreePort();
  const clients = new Set<Socket>();
  const held: { resolve?: () => void } = {};

  holder.on("connection", (client) => {
    const upstream = connect(Number(target.port), target.hostname);
    clients.add(client);

    client.on("data", (chunk) => {
      if (held.resolve != null) {
        held.resolve();

        return;
      }

      upstream.write(chunk);
    });

    upstream.pipe(client);
    client.on("error", () => upstream.destroy());
    client.on("close", () => upstream.destroy());
    upstream.on("error", () => client.destroy());
  });

  const url = new URL(databaseUrl);
  url.host = `127.0.0.1:${port}`;

  // From this call on, nothing the server sends reaches the database, until the connections are cut.
  const holdNextQuery = () =>
    new Promise<void>((resolve) => {
      held.resolve = resolve;
    });

  const cut = () => {
    held.resolve = undefined;

    for (const client of clients) {
      client.destroy();
    }

    clients.clear();
  };

  const close = () => {
    cut();
    holder.close();
  };

  return { url: url.href, holdNextQuery, cut, close };
};
