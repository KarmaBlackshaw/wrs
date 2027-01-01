import { open } from "node:fs/promises";
import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";
import { fileTooLarge } from "../../lib/errors/fileTooLarge.ts";

export const writePartialFile = async (path: string, source: AsyncIterable<Uint8Array>) => {
  const handle = await open(path, "wx");
  let size = 0;

  try {
    for await (const chunk of source) {
      size += chunk.byteLength;

      if (size > MAX_FILE_BYTES) {
        throw fileTooLarge();
      }

      await handle.writeFile(chunk);
    }

    await handle.sync();
  } finally {
    await handle.close();
  }

  return size;
};
