import { request, type IncomingHttpHeaders } from "node:http";

type TSendRawOptions = {
  port: number;
  method: "GET" | "POST" | "DELETE" | "HEAD";
  path: string;
  headers?: Record<string, string>;
  body?: Uint8Array;
};

type TRawResponse = { status: number; headers: IncomingHttpHeaders; body: Buffer };

export const sendRaw = ({ port, method, path, headers, body }: TSendRawOptions) =>
  new Promise<TRawResponse>((resolve, reject) => {
    const outgoing = request({ host: "127.0.0.1", port, method, path, headers, agent: false }, (response) => {
      const chunks: Buffer[] = [];

      response.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
      });

      response.on("end", () => {
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) });
      });

      response.on("error", reject);
    });

    outgoing.on("error", reject);
    outgoing.end(body);
  });
