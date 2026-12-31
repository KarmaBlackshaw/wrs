import type { blankSql } from "./blankSql.ts";

type TCallOptions = Pick<ReturnType<typeof blankSql>, "code" | "withLiterals"> & { name: string };

export const readCallArguments = ({ code, withLiterals, name }: TCallOptions) => {
  const pattern = new RegExp(`(?<![\\w.])${name.replace(".", "\\s*\\.\\s*")}\\s*\\(`, "gi");

  return [...code.matchAll(pattern)].map((match) => {
    const callArguments: string[] = [];
    let start = match.index + match[0].length;
    let depth = 0;

    for (let index = start; index < code.length; index += 1) {
      const character = code.charAt(index);

      if (depth === 0 && (character === "," || character === ")")) {
        callArguments.push(withLiterals.slice(start, index).trim());
        start = index + 1;
      }

      if (depth === 0 && character === ")") {
        break;
      }

      if (character === "(" || character === "[") {
        depth += 1;
      }

      if (character === ")" || character === "]") {
        depth -= 1;
      }
    }

    return callArguments;
  });
};
