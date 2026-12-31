import { UUID_PATTERN } from "../constants/parity.ts";
import { toCanonicalText } from "./toCanonicalText.ts";
import type { TLabelledDocuments, TSide } from "./types.ts";

const START_LABEL = "new";

export const toIdDocuments = ({ response, rows }: TSide, knownIds: ReadonlySet<string>): TLabelledDocuments => {
  const values = [response, ...rows.map(({ table, key, before, after }) => [table, key, before, after])];

  const documents = values.map((value) => {
    const ids = toCanonicalText(value).match(UUID_PATTERN) ?? [];

    return { value, ids: new Set(ids.filter((id) => !knownIds.has(id))) };
  });

  return { documents, labels: new Map(documents.flatMap(({ ids }) => [...ids].map((id) => [id, START_LABEL]))) };
};
