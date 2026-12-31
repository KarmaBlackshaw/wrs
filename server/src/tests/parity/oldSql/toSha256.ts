import { createHash } from "node:crypto";

export const toSha256 = (text: string) => createHash("sha256").update(text).digest("hex");
