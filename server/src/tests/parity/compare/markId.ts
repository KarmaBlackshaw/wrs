import { hashLabel } from "./hashLabel.ts";
import { refineLabels } from "./refineLabels.ts";
import type { TLabelledDocuments } from "./types.ts";

export const markId = ({ documents, labels }: TLabelledDocuments, id: string): TLabelledDocuments => {
  const markedLabels = new Map(labels).set(id, hashLabel(["marked", labels.get(id) ?? ""]));

  return refineLabels({ documents, labels: markedLabels });
};
