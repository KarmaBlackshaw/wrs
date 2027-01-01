import type { TAccess } from "../access/checkAccess.ts";

export const TEMP_DIR = "tmp";

export const UPLOAD_STALL_MS = 60_000;

export const UPLOAD_DRAIN_MS = 10_000;

export const DOWNLOAD_IDLE_MS = 60_000;

export const LEFTOVER_MIN_AGE_MS = 86_400_000;

export const HEAD_BYTES = 4096;

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const PART_NAME_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.part$/;

export const FILE_ACCESS = {
  kind: "activeEmployee",
  reason: "Any active employee can use files; who may read one is decided per file.",
} satisfies TAccess;
