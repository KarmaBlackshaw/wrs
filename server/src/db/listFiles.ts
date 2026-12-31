import { readdir } from "node:fs/promises";
import { join } from "node:path";

export const listFiles = async (dir: string, extension: string) => {
  const entries = await readdir(dir);

  return entries
    .filter((entry) => entry.endsWith(extension))
    .sort()
    .map((entry) => join(dir, entry));
};
