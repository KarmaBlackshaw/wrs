import { replaceNewIds } from "./replaceNewIds.ts";
import { toCanonicalText } from "./toCanonicalText.ts";
import type { TLabelledDocuments } from "./types.ts";

export const toFullText = ({ documents, labels }: TLabelledDocuments) => {
  const [response, ...rows] = documents.map(({ value }) => toCanonicalText(value, (text) => replaceNewIds(text, labels)));

  return [response, ...rows.sort()].join("\n");
};
