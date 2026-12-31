import type { TOldObject } from "../types.ts";

const READ_ONLY_PATTERN = /^ (?:.* )?(?:STABLE|IMMUTABLE)\b/m;

export const isApiWrite = ({ kind, name, source }: TOldObject) => {
  const [header = ""] = source.split("\nAS $", 1);

  return kind === "function" && name.startsWith("api.") && !READ_ONLY_PATTERN.test(header);
};
