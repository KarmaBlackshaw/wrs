import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";

export const listTree = async (dir: string) => {
  try {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile()).map((entry) => relative(dir, join(entry.parentPath, entry.name)));

    return files.map((file) => file.replaceAll("\\", "/")).sort();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }

    throw error;
  }
};
