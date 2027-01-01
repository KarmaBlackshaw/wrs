import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { TEMP_DIR } from "../../../constants/file.ts";
import { makeTempDir } from "./makeTempDir.ts";

export const makeFilesDir = async () => {
  const dir = await makeTempDir();
  await mkdir(join(dir, TEMP_DIR));

  return dir;
};
