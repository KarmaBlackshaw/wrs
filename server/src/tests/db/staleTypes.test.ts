import { readFile } from "node:fs/promises";
import { expect, inject, onTestFinished, test } from "vitest";
import { generateTypes } from "../../db/local/generateTypes.ts";
import { TYPES_FILE } from "../../db/local/typesFile.ts";
import { openDb } from "./support/openDb.ts";

test("types.gen.ts matches the migrated schema", async () => {
  const db = openDb(inject("nodeUrl"));
  onTestFinished(() => db.destroy());

  const generated = await generateTypes(db);

  const committed = await readFile(TYPES_FILE, "utf8");
  expect(generated, "run npm run db:codegen -w server").toBe(committed);
});
