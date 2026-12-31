import type { TOldObject } from "../types.ts";

const BODY_PATTERN = /^AS (\$\w*\$)([\s\S]*?)\1/gm;
const FOLLOWED_TABLE_SECTIONS = "\n[defaults]";

export const toFollowedText = ({ kind, source }: TOldObject) => {
  if (kind === "function") {
    return [...source.matchAll(BODY_PATTERN)].map(([, , body]) => body).join("\n");
  }

  if (kind === "view") {
    return source;
  }

  const start = kind === "table" ? source.indexOf(FOLLOWED_TABLE_SECTIONS) : -1;

  return start === -1 ? "" : source.slice(start);
};
