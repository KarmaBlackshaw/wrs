import type { TOldObject } from "../types.ts";
import { blankSql } from "./blankSql.ts";
import { toFollowedText } from "./toFollowedText.ts";

const LOCK_PATTERN = /\bfor\s+(?:no\s+key\s+)?update\b|\bfor\s+(?:key\s+)?share\b|\bpg_(?:try_)?advisory_\w*lock/i;

export const isLockingObject = (object: TOldObject) => {
  const { code } = blankSql(toFollowedText(object));

  return object.kind === "function" && LOCK_PATTERN.test(code);
};
