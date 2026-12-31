import { writeFile } from "node:fs/promises";
import { HASHES_FILE } from "./hashesFile.ts";

export const writeHashes = async (hashes: Record<string, string>, file = HASHES_FILE): Promise<void> => {
  const sorted = Object.fromEntries(
    Object.keys(hashes)
      .sort()
      .map((key) => [key, hashes[key]])
  );
  await writeFile(file, `${JSON.stringify(sorted, null, 2)}\n`);
};
