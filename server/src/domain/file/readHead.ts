import { open } from "node:fs/promises";
import { HEAD_BYTES } from "../../constants/file.ts";

export const readHead = async (path: string) => {
  const handle = await open(path, "r");

  try {
    const buffer = new Uint8Array(HEAD_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, HEAD_BYTES, 0);

    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
};
