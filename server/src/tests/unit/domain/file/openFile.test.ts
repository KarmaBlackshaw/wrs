import type * as FsPromises from "node:fs/promises";
import { mkdir, writeFile, type FileHandle } from "node:fs/promises";
import { dirname } from "node:path";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { createDb } from "../../../../db/createDb.ts";
import { createPool } from "../../../../db/createPool.ts";
import { openFile } from "../../../../domain/file/openFile.ts";
import { toFilePath } from "../../../../domain/file/toFilePath.ts";
import { makeTempDir } from "../../support/makeTempDir.ts";
import { UNREACHABLE_DATABASE_URL } from "../../support/unreachableDatabaseUrl.ts";

const ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000001";

const handles = vi.hoisted((): FileHandle[] => []);

const disk = vi.hoisted(() => ({ isStatFailing: false }));

vi.mock("../../../../db/runInTransaction.ts", () => ({
  runInTransaction: async () => ({ id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000001", mime: "image/png", size: 1, uploaded_by: null }),
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();

  return {
    ...actual,
    open: async (path: string, flags: string) => {
      const handle = await actual.open(path, flags);

      if (disk.isStatFailing) {
        vi.spyOn(handle, "stat").mockRejectedValue(Object.assign(new Error("i/o error"), { code: "EIO" }));
      }

      handles.push(handle);

      return handle;
    },
  };
});

const openStored = async (content: string) => {
  handles.length = 0;
  const filesDir = await makeTempDir();
  const path = toFilePath(filesDir, ID);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
  const db = createDb(createPool(UNREACHABLE_DATABASE_URL));
  onTestFinished(() => db.destroy());

  return openFile({ db, filesDir, employeeId: ID, id: ID, log: { error: vi.fn() } });
};

describe("openFile closes the handle it does not stream", () => {
  test("when stat rejects, and rethrows", async () => {
    disk.isStatFailing = true;

    const opening = openStored("x");

    await expect(opening).rejects.toMatchObject({ code: "EIO" });
    expect(handles).toHaveLength(1);
    expect(handles[0]?.fd).toBe(-1);
  });

  test("when the size on disk differs from the row", async () => {
    disk.isStatFailing = false;

    const opening = openStored("xx");

    await expect(opening).rejects.toMatchObject({ statusCode: 404 });
    expect(handles).toHaveLength(1);
    expect(handles[0]?.fd).toBe(-1);
  });
});
