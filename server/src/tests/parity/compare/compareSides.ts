import type { TCompareResult, TCompareSides, TDifference } from "../types.ts";
import { acceptReportedField } from "./acceptReportedField.ts";
import { compareLocks } from "./compareLocks.ts";
import { compareObservations } from "./compareObservations.ts";
import { compareResultSchema } from "./compareResultSchema.ts";
import { describeRow } from "./describeRow.ts";
import { maskPasswordHashes } from "./maskPasswordHashes.ts";
import { maskTransactionTime } from "./maskTransactionTime.ts";
import { shortenDifference } from "./shortenDifference.ts";
import { toSide } from "./toSide.ts";

const ABORTED: TDifference = {
  path: "transaction",
  oracle: "can commit",
  node: "aborted: the handler swallowed a database error, a commit would save nothing",
};

export const compareSides = async (options: TCompareSides): Promise<TCompareResult> => {
  const { fn, oracle, node, args, knownIds, times, isPasswordMatch, argsSchema, resultSchema, isDerivedCase, isLockChecked } = options;
  const accepted = acceptReportedField({ oracle: oracle.outcome, node: node.outcome, args, argsSchema });
  const oracleSide = maskTransactionTime({ fn, side: toSide(oracle.outcome, oracle.rows), times: times.oracle });
  const nodeSide = maskTransactionTime({ fn, side: toSide(accepted.outcome, node.rows), times: times.node });
  const oracleRows = await maskPasswordHashes({ rows: oracleSide.rows, args, isPasswordMatch });
  const nodeRows = await maskPasswordHashes({ rows: nodeSide.rows, args, isPasswordMatch });

  const observed = compareObservations({ oracle: { ...oracleSide, rows: oracleRows }, node: { ...nodeSide, rows: nodeRows }, knownIds });
  const isEachOk = oracle.outcome.kind === "ok" && node.outcome.kind === "ok";
  const locks = isLockChecked && isEachOk ? compareLocks({ oracle: oracle.locks, node: node.locks }) : { differences: [], notes: [] };

  const fitted = compareResultSchema({ oracle: oracle.outcome, node: node.outcome, resultSchema, isDerivedCase });

  const differences = [
    ...observed.differences,
    ...fitted.differences,
    ...(node.isAborted ? [ABORTED] : []),
    ...node.strayRows.map((row) => ({
      path: `stray rows ${row.table} ${row.key}`,
      oracle: "<missing>",
      node: `${describeRow(row)}, committed by another connection`,
    })),
    ...locks.differences,
  ];

  return { differences: differences.map(shortenDifference), notes: [...accepted.notes, ...observed.notes, ...fitted.notes, ...locks.notes] };
};
