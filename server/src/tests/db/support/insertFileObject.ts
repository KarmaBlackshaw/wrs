import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertFileObjectOptions = {
  db: Kysely<TDatabase>;
  id: string;
  uploadedBy?: string | null;
  mime?: string;
  size?: number;
  createdAt?: string;
};

export const insertFileObject = async ({
  db,
  id,
  uploadedBy = null,
  mime = "image/png",
  size = 1,
  createdAt = "2026-01-01T00:00:00Z",
}: TInsertFileObjectOptions) => {
  await db.insertInto("file_objects").values({ id, uploaded_by: uploadedBy, mime, size, created_at: createdAt }).execute();
};
