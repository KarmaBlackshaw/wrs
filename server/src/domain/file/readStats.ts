import type { Stats } from "node:fs";
import { stat } from "node:fs/promises";
import { hasErrorCode } from "../../lib/errors/hasErrorCode.ts";
import { toReason } from "./toReason.ts";

type TStatResult = { kind: "found"; stats: Stats } | { kind: "missing" } | { kind: "unreadable"; reason: string };

export const readStats = async (path: string): Promise<TStatResult> => {
  try {
    const stats = await stat(path);

    return { kind: "found", stats };
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) {
      return { kind: "missing" };
    }

    return { kind: "unreadable", reason: toReason(error) };
  }
};
