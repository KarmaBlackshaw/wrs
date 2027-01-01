import type { Dirent } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { TEMP_DIR, UUID_PATTERN } from "../../constants/file.ts";
import type { TFileFailure } from "./TFilesReport.ts";
import { toReason } from "./toReason.ts";

export type TStoredFile = { id: string };

const FOLDER_PATTERN = /^[0-9a-f]{2}$/;

export const listStoredFiles = async (filesDir: string) => {
  const stored: TStoredFile[] = [];
  const unknownNames: string[] = [];
  const unreadableFolders: TFileFailure[] = [];
  const entries = await readdir(filesDir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.name === TEMP_DIR) {
      continue;
    }

    if (!entry.isDirectory() || !FOLDER_PATTERN.test(entry.name)) {
      unknownNames.push(entry.name);
      continue;
    }

    let children: Dirent[];

    try {
      children = await readdir(join(filesDir, entry.name), { withFileTypes: true });
    } catch (error) {
      unreadableFolders.push({ id: entry.name, reason: toReason(error) });
      continue;
    }

    for (const child of children) {
      const isStoredFile = child.isFile() && UUID_PATTERN.test(child.name) && child.name.startsWith(entry.name);

      if (isStoredFile) {
        stored.push({ id: child.name });
      } else {
        unknownNames.push(`${entry.name}/${child.name}`);
      }
    }
  }

  return { stored: stored.toSorted((a, b) => (a.id < b.id ? -1 : 1)), unknownNames: unknownNames.toSorted(), unreadableFolders };
};
