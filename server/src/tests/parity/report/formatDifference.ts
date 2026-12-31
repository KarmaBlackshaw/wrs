import type { TDifference } from "../types.ts";

export const formatDifference = ({ path, oracle, node }: TDifference) => `${path}: oracle ${oracle}, node ${node}`;
