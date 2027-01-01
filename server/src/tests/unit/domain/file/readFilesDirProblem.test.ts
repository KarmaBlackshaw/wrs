import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { readFilesDirProblem } from "../../../../domain/file/readFilesDirProblem.ts";
import { listTree } from "../../support/listTree.ts";
import { makeTempDir } from "../../support/makeTempDir.ts";

const canNotRestrict = process.platform === "win32" || process.getuid?.() === 0;

describe("readFilesDirProblem", () => {
  test("an existing writable folder has no problem", async () => {
    const dir = await makeTempDir();

    const problem = await readFilesDirProblem(dir);

    expect(problem).toBeUndefined();
  });

  test("a missing folder", async () => {
    const dir = await makeTempDir();
    const missing = join(dir, "missing");

    const problem = await readFilesDirProblem(missing);

    expect(problem).toBe(`  FILES_DIR: the folder ${missing} does not exist. Create it, or connect the drive it is on.`);
  });

  test("a regular file", async () => {
    const dir = await makeTempDir();
    const file = join(dir, "plain.txt");
    await writeFile(file, "x");

    const problem = await readFilesDirProblem(file);

    expect(problem).toBe(`  FILES_DIR: ${file} is not a folder.`);
  });

  test.skipIf(canNotRestrict)("a folder without write rights", async () => {
    const dir = await makeTempDir();
    const locked = join(dir, "locked");
    await mkdir(locked);
    await chmod(locked, 0o500);
    onTestFinished(() => chmod(locked, 0o700));

    const problem = await readFilesDirProblem(locked);

    expect(problem).toBe(`  FILES_DIR: the server cannot write to ${locked}.`);
  });

  test("it writes nothing", async () => {
    const dir = await makeTempDir();
    await mkdir(join(dir, "ab"));
    await writeFile(join(dir, "ab", "keep"), "x");
    const before = await listTree(dir);

    await readFilesDirProblem(dir);

    const after = await listTree(dir);
    expect(after).toEqual(before);
  });
});
