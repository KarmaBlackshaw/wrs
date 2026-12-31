import { hashLabel } from "./hashLabel.ts";
import { replaceNewIds } from "./replaceNewIds.ts";
import { toCanonicalText } from "./toCanonicalText.ts";
import type { TLabelledDocuments } from "./types.ts";

export const refineLabels = ({ documents, labels }: TLabelledDocuments): TLabelledDocuments => {
  const next = new Map<string, string>();

  for (const [id, label] of labels) {
    const seenFromId = new Map(labels).set(id, "SELF");

    const texts = documents
      .filter(({ ids }) => ids.has(id))
      .map(({ value }) => toCanonicalText(value, (text) => replaceNewIds(text, seenFromId)))
      .sort();

    next.set(id, hashLabel([label, ...texts]));
  }

  const hasGrown = new Set(next.values()).size > new Set(labels.values()).size;

  return hasGrown ? refineLabels({ documents, labels: next }) : { documents, labels: next };
};
