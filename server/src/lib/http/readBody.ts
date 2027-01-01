import type { IncomingMessage } from "node:http";
import { RequestTimeoutError } from "../errors/requestTimeoutError.ts";

export async function* readBody(request: IncomingMessage, stallMs: number): AsyncGenerator<Uint8Array> {
  request.setTimeout(stallMs, () => {
    request.destroy(new RequestTimeoutError());
  });

  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      yield chunk;
    }
  } finally {
    request.setTimeout(0);
  }
}
