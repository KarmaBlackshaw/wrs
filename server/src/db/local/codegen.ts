import { writeFile } from "node:fs/promises";
import { createDb } from "../createDb.ts";
import { createPool } from "../createPool.ts";
import { migrateToLatest } from "../migrateToLatest.ts";
import { generateTypes } from "./generateTypes.ts";
import { PostgresContainer } from "./PostgresContainer.ts";
import { toContainerUrl } from "./toContainerUrl.ts";
import { TYPES_FILE } from "./typesFile.ts";

const container = await new PostgresContainer().start();
const db = createDb(createPool(toContainerUrl(container)));

try {
  await migrateToLatest(db);
  const types = await generateTypes(db);
  await writeFile(TYPES_FILE, types);
} finally {
  await db.destroy();
  await container.stop();
}
