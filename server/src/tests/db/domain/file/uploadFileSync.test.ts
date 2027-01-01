import type * as FsPromises from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { uploadFile } from "../../../../domain/file/uploadFile.ts";
import { makeFilesDir } from "../../../unit/support/makeFilesDir.ts";
import { PNG_BYTES } from "../../../unit/support/sampleBytes.ts";
import { toSource } from "../../../unit/support/toSource.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000b03";

const synced = vi.hoisted((): string[] => []);

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();

  return {
    ...actual,
    open: async (path: string, flags: string) => {
      const handle = await actual.open(path, flags);
      const sync = handle.sync.bind(handle);

      vi.spyOn(handle, "sync").mockImplementation(async () => {
        await sync();
        synced.push(path);
      });

      return handle;
    },
  };
});

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("uploadFile durability", () => {
  test("syncs the .part and then the file at its target", async () => {
    const filesDir = await makeFilesDir();

    await uploadFile({ db: seeded.db, filesDir, employeeId: ownerId, id: ID, source: toSource(PNG_BYTES) });

    expect(synced).toEqual([expect.stringMatching(/\.part$/), join(filesDir, ID.slice(0, 2), ID)]);
  });
});
