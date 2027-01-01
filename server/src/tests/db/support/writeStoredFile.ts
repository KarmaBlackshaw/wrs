import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { toFilePath } from "../../../domain/file/toFilePath.ts";

type TWriteStoredFileOptions = { filesDir: string; id: string; bytes: Uint8Array };

export const writeStoredFile = async ({ filesDir, id, bytes }: TWriteStoredFileOptions) => {
  const path = toFilePath(filesDir, id);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
};
