import type { TLabelledDocuments } from "./types.ts";

export const isIndependentTie = ({ documents, labels }: TLabelledDocuments, tiedLabel: string) => {
  const seen = new Set<string>();
  const repeated = new Set<string>();

  for (const label of labels.values()) {
    (seen.has(label) ? repeated : seen).add(label);
  }

  return documents.every(({ ids }) => {
    const documentLabels = [...ids].map((id) => labels.get(id) ?? "");
    const shared = documentLabels.filter((label) => label === tiedLabel || repeated.has(label));

    return !documentLabels.includes(tiedLabel) || shared.length === 1;
  });
};
