import { hashLabel } from "./hashLabel.ts";
import type { TLabelledDocuments } from "./types.ts";

export const splitTie = ({ documents, labels }: TLabelledDocuments, tiedLabel: string): TLabelledDocuments => {
  const splitLabels = new Map(labels);
  const tiedIds = [...labels.keys()].filter((id) => labels.get(id) === tiedLabel);

  tiedIds.forEach((id, position) => splitLabels.set(id, hashLabel(["split", tiedLabel, String(position)])));

  return { documents, labels: splitLabels };
};
