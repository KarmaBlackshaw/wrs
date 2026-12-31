import type { TIdLabels } from "./types.ts";

export const findTie = (labels: TIdLabels) => {
  const sortedLabels = [...labels.values()].sort();
  const tiedLabel = sortedLabels.find((label, index) => label === sortedLabels[index + 1]);

  if (tiedLabel === undefined) {
    return undefined;
  }

  return { label: tiedLabel, ids: [...labels.keys()].filter((id) => labels.get(id) === tiedLabel) };
};
