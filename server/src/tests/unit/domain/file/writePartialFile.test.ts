import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";
import { describe, expect, test } from "vitest";
import { readHead } from "../../../../domain/file/readHead.ts";
import { writePartialFile } from "../../../../domain/file/writePartialFile.ts";
import { makeFilesDir } from "../../support/makeFilesDir.ts";
import { toSource } from "../../support/toSource.ts";

const toPartialPath = async () => {
  const dir = await makeFilesDir();

  return join(dir, "tmp", "a.part");
};

const FD_DIR = "/dev/fd";

const countOpenHandles = async () => {
  const names = await readdir(FD_DIR);

  return names.length;
};

describe("writePartialFile", () => {
  test("writes every chunk in order and returns the size", async () => {
    const path = await toPartialPath();

    const size = await writePartialFile(path, toSource(Uint8Array.of(1, 2), Uint8Array.of(3), Uint8Array.of(4, 5, 6)));

    expect(size).toBe(6);
    expect([...(await readFile(path))]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  test("an empty source returns 0 and leaves an empty file", async () => {
    const path = await toPartialPath();

    const size = await writePartialFile(path, toSource());

    expect(size).toBe(0);
    expect(await readFile(path)).toHaveLength(0);
  });

  test("exactly MAX_FILE_BYTES is accepted", async () => {
    const path = await toPartialPath();

    const size = await writePartialFile(path, toSource(new Uint8Array(MAX_FILE_BYTES)));

    expect(size).toBe(MAX_FILE_BYTES);
    expect(await readFile(path)).toHaveLength(MAX_FILE_BYTES);
  });

  test("one byte over throws fileTooLarge as soon as the count passes the limit and never pulls the next chunk", async () => {
    const path = await toPartialPath();
    let pulled = 0;
    let isClosed = false;

    async function* source() {
      try {
        pulled += 1;
        yield new Uint8Array(MAX_FILE_BYTES);
        pulled += 1;
        yield Uint8Array.of(1);
        pulled += 1;
        yield Uint8Array.of(2);
      } finally {
        isClosed = true;
      }
    }

    await expect(writePartialFile(path, source())).rejects.toMatchObject({ body: { code: "file.too_large" } });

    expect(pulled).toBe(2);
    expect(isClosed).toBe(true);
  });

  test("an existing path is refused", async () => {
    const path = await toPartialPath();
    await writeFile(path, "keep");

    await expect(writePartialFile(path, toSource(Uint8Array.of(1)))).rejects.toMatchObject({ code: "EEXIST" });

    expect(await readFile(path, "utf8")).toBe("keep");
  });

  test.skipIf(!existsSync(FD_DIR))("a throwing source rejects with its own error and the handle is closed", async () => {
    const path = await toPartialPath();
    const handlesBefore = await countOpenHandles();
    const failure = new Error("source broke");

    async function* source() {
      yield Uint8Array.of(7, 8);
      throw failure;
    }

    await expect(writePartialFile(path, source())).rejects.toBe(failure);

    const handlesAfter = await countOpenHandles();

    expect(handlesAfter).toBe(handlesBefore);
    expect([...(await readFile(path))]).toEqual([7, 8]);
  });
});

describe("readHead", () => {
  test.each([
    { name: "a 10 KB file", length: 10 * 1024, expected: 4096 },
    { name: "a 5-byte file", length: 5, expected: 5 },
    { name: "an empty file", length: 0, expected: 0 },
  ])("returns at most 4096 bytes for $name", async ({ length, expected }) => {
    const path = await toPartialPath();
    await writeFile(path, new Uint8Array(length).fill(9));

    const head = await readHead(path);

    expect(head).toHaveLength(expected);
  });

  test("returns the first bytes of the file", async () => {
    const path = await toPartialPath();
    await writeFile(path, Uint8Array.of(1, 2, 3));

    const head = await readHead(path);

    expect([...head]).toEqual([1, 2, 3]);
  });
});
