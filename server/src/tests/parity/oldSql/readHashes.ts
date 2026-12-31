import { readFile } from "node:fs/promises";
import { z } from "zod";
import { HASHES_FILE } from "./hashesFile.ts";

const hashesSchema = z.record(z.string(), z.string());

export const readHashes = async (): Promise<Record<string, string>> => {
  const text = await readFile(HASHES_FILE, "utf8");

  return hashesSchema.parse(JSON.parse(text));
};
