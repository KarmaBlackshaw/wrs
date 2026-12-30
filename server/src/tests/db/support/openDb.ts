import { createDb } from "../../../db/createDb.ts";
import { createPool } from "../../../db/createPool.ts";

export const openDb = (url: string) => createDb(createPool(url));
