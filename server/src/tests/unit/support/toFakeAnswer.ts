import type { TFakeAnswer } from "./startFakeGemini.ts";

export const toFakeAnswer =
  (body: string, status = 200): TFakeAnswer =>
  (response) => {
    response.writeHead(status, { "content-type": "application/json" }).end(body);
  };
