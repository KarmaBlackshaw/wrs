import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { HASHES_FILE } from "../../../parity/oldSql/hashesFile.ts";
import { readHashes } from "../../../parity/oldSql/readHashes.ts";
import { writeHashes } from "../../../parity/oldSql/writeHashes.ts";

it("writes the hashes in the form of the committed file", async () => {
  const folder = await mkdtemp(join(tmpdir(), "hashes-"));

  try {
    const file = pathToFileURL(join(folder, "hashes.json"));
    const hashes = await readHashes();
    await writeHashes(hashes, file);
    const written = await readFile(file, "utf8");
    const committed = await readFile(HASHES_FILE, "utf8");
    expect(written).toBe(committed);
  } finally {
    await rm(folder, { recursive: true });
  }
});
