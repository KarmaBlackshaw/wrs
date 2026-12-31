import { readFileSync, statSync } from "node:fs";

const PROOF_PATTERN = /^(.+):([1-9]\d*)$/;

export const hasProofLine = ({ proof, root }: { proof: string; root: URL }) => {
  const [, path = "", line] = PROOF_PATTERN.exec(proof) ?? [];
  const file = new URL(path, root);

  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
    return false;
  }

  const lines = readFileSync(file, "utf8").split("\n");

  return Boolean(lines[Number(line) - 1]?.trim());
};
