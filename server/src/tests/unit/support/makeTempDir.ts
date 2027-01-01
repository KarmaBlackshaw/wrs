import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";

export const makeTempDir = async () => {
  const dir = await mkdtemp(join(tmpdir(), "wrs-files-"));

  onTestFinished(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  return dir;
};
