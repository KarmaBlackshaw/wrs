import { createHash } from "node:crypto";

export const hashLabel = (parts: readonly string[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
