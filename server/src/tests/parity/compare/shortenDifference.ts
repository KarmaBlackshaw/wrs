import type { TDifference } from "../types.ts";

const MAX_LENGTH = 200;
const LEAD_LENGTH = 40;

export const shortenDifference = ({ path, oracle, node }: TDifference): TDifference => {
  if (oracle.length <= MAX_LENGTH && node.length <= MAX_LENGTH) {
    return { path, oracle, node };
  }

  let equalLength = 0;

  while (equalLength < oracle.length && oracle[equalLength] === node[equalLength]) {
    equalLength += 1;
  }

  const start = Math.max(0, equalLength - LEAD_LENGTH);
  const cut = (text: string) => `${start > 0 ? "…" : ""}${text.slice(start, start + MAX_LENGTH)}${text.length > start + MAX_LENGTH ? "…" : ""}`;

  return { path, oracle: cut(oracle), node: cut(node) };
};
