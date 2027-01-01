import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";
import type { FastifyBaseLogger } from "fastify";
import { fileTooLarge } from "../../lib/errors/fileTooLarge.ts";
import { receiptPhotoUnreadable } from "../../lib/errors/receiptPhotoUnreadable.ts";
import { openStoredFile } from "../file/openStoredFile.ts";

type TReadScanImageOptions = { filesDir: string; id: string; size: number; log: Pick<FastifyBaseLogger, "error"> };

export const readScanImage = async ({ filesDir, id, size, log }: TReadScanImageOptions) => {
  const handle = await openStoredFile({ filesDir, id, size, log });

  if (handle === undefined) {
    throw receiptPhotoUnreadable();
  }

  try {
    if (size > MAX_FILE_BYTES) {
      throw fileTooLarge();
    }

    const image = await handle.readFile();

    return image;
  } finally {
    await handle.close();
  }
};
