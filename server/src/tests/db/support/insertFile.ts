import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertFileOptions = {
  db: Kysely<TDatabase>;
  id: string;
  uploadedBy: string;
  originalName?: string;
  mime?: string;
  size?: number;
  createdAt?: string;
};

export const insertFile = async ({
  db,
  id,
  uploadedBy,
  originalName = "photo.png",
  mime = "image/png",
  size = 1,
  createdAt = "2026-01-01T00:00:00Z",
}: TInsertFileOptions) => {
  await db.insertInto("files").values({ id, uploaded_by: uploadedBy, original_name: originalName, mime, size, created_at: createdAt }).execute();
};
