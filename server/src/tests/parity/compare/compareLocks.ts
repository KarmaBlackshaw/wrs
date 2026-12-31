import type { TLock } from "../types.ts";
import { toLockStrengths } from "./toLockStrengths.ts";
import type { TFindings } from "./types.ts";

export const compareLocks = ({ oracle, node }: { oracle: TLock[]; node: TLock[] }): TFindings => {
  const oracleLocks = toLockStrengths(oracle);
  const nodeLocks = toLockStrengths(node);
  const findings: TFindings = { differences: [], notes: [] };

  for (const path of new Set([...oracleLocks.keys(), ...nodeLocks.keys()])) {
    const oracleLock = oracleLocks.get(path) ?? { mode: "none", strength: -1 };
    const nodeLock = nodeLocks.get(path) ?? { mode: "none", strength: -1 };

    if (nodeLock.strength < oracleLock.strength) {
      findings.differences.push({ path, oracle: oracleLock.mode, node: nodeLock.mode });
    }

    if (nodeLock.strength > oracleLock.strength) {
      findings.notes.push(`${path}: oracle ${oracleLock.mode}, node ${nodeLock.mode} (${oracleLock.strength === -1 ? "extra" : "stronger"})`);
    }
  }

  return findings;
};
