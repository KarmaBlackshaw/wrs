import { once } from "node:events";
import { listenOnFreePort } from "./listenOnFreePort.ts";

export const findFreePort = async () => {
  const { holder, port } = await listenOnFreePort();
  holder.close();
  await once(holder, "close");

  return port;
};
