import { fileMimeSchema, type TFile, type TFileCreateBody } from "@wrs/contract/file";
import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { fileTooLarge } from "../../lib/errors/fileTooLarge.ts";
import { fileTypeNotAllowed } from "../../lib/errors/fileTypeNotAllowed.ts";
import { notFound } from "../../lib/errors/notFound.ts";
import { toFullName } from "../../lib/strings/toFullName.ts";

const MAX_NAME_CHARACTERS = 255;

export const createFile = async (ctx: TCtx, { body: { id, originalName } }: { body: TFileCreateBody }) => {
  const { trx, actor, now } = ctx;

  const object = await trx.selectFrom("file_objects").select(["id", "mime", "size"]).where("id", "=", id).forKeyShare().executeTakeFirst();

  if (!object) {
    throw notFound();
  }

  const parsed = fileMimeSchema.safeParse(object.mime);

  if (!parsed.success) {
    throw fileTypeNotAllowed();
  }

  if (object.size > MAX_FILE_BYTES) {
    throw fileTooLarge();
  }

  const name = Array.from(originalName).slice(0, MAX_NAME_CHARACTERS).join("");

  const { created_at: createdAt } = await trx
    .insertInto("files")
    .values({ id: object.id, original_name: name, mime: parsed.data, size: object.size, uploaded_by: actor.id, created_at: now })
    .returning(["created_at"])
    .executeTakeFirstOrThrow();

  const uploadedByName = toFullName(actor);

  return {
    id: object.id,
    originalName: name,
    mime: parsed.data,
    size: object.size,
    uploadedBy: actor.id,
    uploadedByName,
    createdAt: createdAt.toISOString(),
  } satisfies TFile;
};
