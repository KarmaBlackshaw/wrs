import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { insertFile } from "./insertFile.ts";
import { insertFileObject } from "./insertFileObject.ts";

type TInsertReceiptPhotoOptions = { db: Kysely<TDatabase>; id: string; uploadedBy: string; mime?: string };

export const insertReceiptPhoto = async ({ db, id, uploadedBy, mime }: TInsertReceiptPhotoOptions) => {
  await insertFileObject({ db, id, uploadedBy, mime });
  await insertFile({ db, id, uploadedBy, mime });
};
