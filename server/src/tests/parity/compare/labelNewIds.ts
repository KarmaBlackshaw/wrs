import { applyLabels } from "./applyLabels.ts";
import { findTie } from "./findTie.ts";
import { isIndependentTie } from "./isIndependentTie.ts";
import { isInterchangeable } from "./isInterchangeable.ts";
import { markId } from "./markId.ts";
import { refineLabels } from "./refineLabels.ts";
import { splitTie } from "./splitTie.ts";
import { toIdDocuments } from "./toIdDocuments.ts";
import type { TSides } from "./types.ts";

type TLabelNewIds = TSides & { knownIds: ReadonlySet<string> };

export const labelNewIds = ({ oracle, node, knownIds }: TLabelNewIds): TSides & { isAmbiguous: boolean } => {
  let oracleIds = refineLabels(toIdDocuments(oracle, knownIds));
  let nodeIds = refineLabels(toIdDocuments(node, knownIds));
  let isAmbiguous = false;

  for (let tie = findTie(oracleIds.labels); tie !== undefined; tie = findTie(oracleIds.labels)) {
    const { label, ids } = tie;

    if (isIndependentTie(oracleIds, label) && isIndependentTie(nodeIds, label)) {
      oracleIds = splitTie(oracleIds, label);
      nodeIds = splitTie(nodeIds, label);
      continue;
    }

    const [oracleId] = ids;
    const nodeId = [...nodeIds.labels.keys()].find((id) => nodeIds.labels.get(id) === label);
    isAmbiguous = !isInterchangeable(oracleIds, ids);

    if (isAmbiguous || oracleId === undefined || nodeId === undefined) {
      break;
    }

    oracleIds = markId(oracleIds, oracleId);
    nodeIds = markId(nodeIds, nodeId);
  }

  return { oracle: applyLabels(oracle, oracleIds.labels), node: applyLabels(node, nodeIds.labels), isAmbiguous };
};
