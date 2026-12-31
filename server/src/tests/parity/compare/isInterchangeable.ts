import { findTie } from "./findTie.ts";
import { markId } from "./markId.ts";
import { toFullText } from "./toFullText.ts";
import type { TLabelledDocuments } from "./types.ts";

export const isInterchangeable = (side: TLabelledDocuments, tiedIds: readonly string[]) => {
  const texts = tiedIds.map((id) => {
    let marked = markId(side, id);

    for (let tie = findTie(marked.labels); tie?.ids[0] !== undefined; tie = findTie(marked.labels)) {
      marked = markId(marked, tie.ids[0]);
    }

    return toFullText(marked);
  });

  return new Set(texts).size === 1;
};
