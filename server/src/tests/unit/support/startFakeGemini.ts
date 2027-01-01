import { once } from "node:events";
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import { buffer } from "node:stream/consumers";

type TFakeRequest = { method?: string; url?: string; headers: IncomingHttpHeaders; body: string };

export type TFakeAnswer = (response: ServerResponse, request: TFakeRequest) => void;

export const startFakeGemini = async () => {
  const requests: TFakeRequest[] = [];
  const waiting: ServerResponse[] = [];
  let abandonedCount = 0;
  let answer: TFakeAnswer = () => {};

  const server = createServer(async (incoming, response) => {
    response.once("close", () => {
      if (!response.writableFinished) {
        abandonedCount += 1;
      }
    });

    const body = await buffer(incoming);
    const received = { method: incoming.method, url: incoming.url, headers: incoming.headers, body: body.toString() };
    requests.push(received);
    waiting.push(response);
    answer(response, received);
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();

  if (address == null || typeof address === "string") {
    throw new Error("No port was given.");
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1beta/models`,
    requests,
    waiting,
    readAbandonedCount: () => abandonedCount,
    answerWith: (next: TFakeAnswer) => {
      answer = next;
    },
    reset: () => {
      requests.length = 0;
      waiting.length = 0;
      abandonedCount = 0;
      answer = () => {};
      server.closeAllConnections();
    },
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
};
