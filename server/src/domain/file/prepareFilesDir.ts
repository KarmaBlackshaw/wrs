import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LEFTOVER_MIN_AGE_MS, PART_NAME_PATTERN, TEMP_DIR } from "../../constants/file.ts";
import { readFilesDirProblem } from "./readFilesDirProblem.ts";
import { readStats } from "./readStats.ts";

export const prepareFilesDir = async (filesDir: string, now: Date) => {
  const problem = await readFilesDirProblem(filesDir);

  if (problem) {
    return problem;
  }

  const tempDir = join(filesDir, TEMP_DIR);

  try {
    await mkdir(tempDir, { recursive: true });

    const names = await readdir(tempDir);
    const leftovers = names.filter((name) => PART_NAME_PATTERN.test(name));

    const removeIfOld = async (path: string) => {
      const found = await readStats(path);

      if (found.kind === "found" && now.getTime() - found.stats.mtimeMs >= LEFTOVER_MIN_AGE_MS) {
        await Promise.allSettled([rm(path, { force: true })]);
      }
    };

    await Promise.all(leftovers.map((name) => removeIfOld(join(tempDir, name))));

    const proofPath = join(tempDir, `${randomUUID()}.part`);
    await writeFile(proofPath, "");
    await rm(proofPath);
  } catch {
    return `  FILES_DIR: the server cannot write to ${filesDir}.`;
  }

  return undefined;
};
