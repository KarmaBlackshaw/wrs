import { randomUUID } from "node:crypto";
import { chmod, mkdir, readdir, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { prepareFilesDir } from "../../../../domain/file/prepareFilesDir.ts";
import { listTree } from "../../support/listTree.ts";
import { makeTempDir } from "../../support/makeTempDir.ts";

const canNotRestrict = process.platform === "win32" || process.getuid?.() === 0;

const NOW = new Date("2030-06-15T12:00:00.000Z");

const DAY = 86_400_000;

const putTempFile = async ({ dir, name, ageMs }: { dir: string; name: string; ageMs: number }) => {
  const path = join(dir, "tmp", name);
  const mtime = new Date(NOW.getTime() - ageMs);
  await writeFile(path, "x");
  await utimes(path, mtime, mtime);
};

describe("prepareFilesDir", () => {
  test("makes tmp", async () => {
    const dir = await makeTempDir();

    const problem = await prepareFilesDir(dir, NOW);

    const stats = await stat(join(dir, "tmp"));
    expect(problem).toBeUndefined();
    expect(stats.isDirectory()).toBe(true);
  });

  test("a second call is fine when tmp exists", async () => {
    const dir = await makeTempDir();
    await prepareFilesDir(dir, NOW);

    const problem = await prepareFilesDir(dir, NOW);

    expect(problem).toBeUndefined();
  });

  test("removes only uuid .part files in tmp", async () => {
    const dir = await makeTempDir();
    await mkdir(join(dir, "tmp"));

    for (const name of [`${randomUUID()}.part`, "notes.txt", "x.part"]) {
      await putTempFile({ dir, name, ageMs: 2 * DAY });
    }

    const problem = await prepareFilesDir(dir, NOW);

    const tree = await listTree(join(dir, "tmp"));
    expect(problem).toBeUndefined();
    expect(tree).toEqual(["notes.txt", "x.part"]);
  });

  test("keeps a .part file younger than 24 hours and removes one that is 24 hours old", async () => {
    const dir = await makeTempDir();
    await mkdir(join(dir, "tmp"));
    const running = `${randomUUID()}.part`;
    await putTempFile({ dir, name: running, ageMs: DAY - 1 });
    await putTempFile({ dir, name: `${randomUUID()}.part`, ageMs: DAY });

    const problem = await prepareFilesDir(dir, NOW);

    const tree = await listTree(join(dir, "tmp"));
    expect(problem).toBeUndefined();
    expect(tree).toEqual([running]);
  });

  test("an old .part that cannot be removed does not stop the start or the removal of the others", async () => {
    const dir = await makeTempDir();
    const stuck = `${randomUUID()}.part`;
    const stuckPath = join(dir, "tmp", stuck);
    await mkdir(stuckPath, { recursive: true });
    await utimes(stuckPath, new Date(NOW.getTime() - 2 * DAY), new Date(NOW.getTime() - 2 * DAY));
    await putTempFile({ dir, name: `${randomUUID()}.part`, ageMs: 2 * DAY });

    const problem = await prepareFilesDir(dir, NOW);

    const names = await readdir(join(dir, "tmp"));
    expect(problem).toBeUndefined();
    expect(names).toEqual([stuck]);
  });

  test("leaves the id folders alone", async () => {
    const dir = await makeTempDir();
    await mkdir(join(dir, "ab"));
    const name = randomUUID();
    await writeFile(join(dir, "ab", name), "x");

    await prepareFilesDir(dir, NOW);

    const tree = await listTree(join(dir, "ab"));
    expect(tree).toEqual([name]);
  });

  test("leaves no proof file behind", async () => {
    const dir = await makeTempDir();

    await prepareFilesDir(dir, NOW);

    const tree = await listTree(join(dir, "tmp"));
    expect(tree).toEqual([]);
  });

  test("returns the does-not-exist line and creates nothing", async () => {
    const dir = await makeTempDir();
    const missing = join(dir, "missing");

    const problem = await prepareFilesDir(missing, NOW);

    const tree = await listTree(dir);
    expect(problem).toBe(`  FILES_DIR: the folder ${missing} does not exist. Create it, or connect the drive it is on.`);
    expect(tree).toEqual([]);
  });

  test("returns the cannot-write line when tmp is a regular file", async () => {
    const dir = await makeTempDir();
    await writeFile(join(dir, "tmp"), "x");

    const problem = await prepareFilesDir(dir, NOW);

    expect(problem).toBe(`  FILES_DIR: the server cannot write to ${dir}.`);
  });

  test.skipIf(canNotRestrict)("returns the cannot-write line for a read-only folder", async () => {
    const dir = await makeTempDir();
    await chmod(dir, 0o500);
    onTestFinished(() => chmod(dir, 0o700));

    const problem = await prepareFilesDir(dir, NOW);

    expect(problem).toBe(`  FILES_DIR: the server cannot write to ${dir}.`);
  });
});
