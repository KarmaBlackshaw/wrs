import { join } from "node:path";
import { UUID_PATTERN } from "../../constants/file.ts";

export const toFilePath = (filesDir: string, id: string) => {
  if (!UUID_PATTERN.test(id)) {
    throw new Error("The file id is not a lowercase uuid.");
  }

  return join(filesDir, id.slice(0, 2), id);
};
