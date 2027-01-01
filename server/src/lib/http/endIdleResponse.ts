import type { ServerResponse } from "node:http";

export const endIdleResponse = (response: ServerResponse, idleMs: number) => {
  response.setTimeout(idleMs, () => response.destroy());
};
