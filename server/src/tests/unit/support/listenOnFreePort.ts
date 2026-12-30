import { once } from "node:events";
import { createServer } from "node:net";

export const listenOnFreePort = async () => {
  const holder = createServer();
  holder.listen(0, "127.0.0.1");
  await once(holder, "listening");
  const address = holder.address();

  if (address == null || typeof address === "string") {
    throw new Error("No port was given.");
  }

  return { holder, port: address.port };
};
