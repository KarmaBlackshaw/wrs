import type { startServer } from "./startServer.ts";

export const waitForListening = ({ child, output }: ReturnType<typeof startServer>) =>
  new Promise<void>((resolve, reject) => {
    child.stdout.on("data", () => {
      if (output.stdout.includes("Server listening at")) {
        resolve();
      }
    });

    child.on("close", () => {
      reject(new Error(`The server closed before it listened.\n${output.stdout}${output.stderr}`));
    });
  });
